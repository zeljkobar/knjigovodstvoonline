import "server-only";
import { autoClosing, hasNextOpening, checkClosingPeriod } from "./closing-guards";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { requireAccountingAgency } from "./accounting-restriction";
import { auditLogInTransaction } from "./audit";
import { refreshSettlementInvoices, settlementAccess, type SettlementScope } from "./settlements";

const line = { select: {
  id: true, nalog_id: true, konto_id: true, komitent_id: true, broj_dokumenta: true,
  komitent: { select: { naziv: true } },
  nalog: { select: { sifra: true, datum: true, poslovna_godina_id: true } }
} } as const;

export async function journalSettlementLinks(tx: Prisma.TransactionClient, scope: SettlementScope, journalId: string) {
  const owner = { agencija_id: scope.agencyId, firma_id: scope.companyId };
  const source = { nalog_id: journalId, nalog: { ...owner, poslovna_godina_id: scope.yearId } };
  const edges = await tx.zatvaranjeStavki.findMany({
    where: { ...owner, is_deleted: false, duguje_stavka: { nalog: owner }, potrazuje_stavka: { nalog: owner },
      OR: [{ duguje_stavka: source }, { potrazuje_stavka: source }] },
    orderBy: { id: "asc" },
    select: { id: true, nacin: true, iznos: true, datum: true, created_at: true, poslovna_godina_id: true,
      duguje_stavka: line, potrazuje_stavka: line }
  });
  const links = edges.map(({ duguje_stavka: debit, potrazuje_stavka: credit, ...edge }) => ({
    ...edge, own: debit!.nalog_id === journalId ? debit! : credit!,
    other: debit!.nalog_id === journalId ? credit! : debit!
  }));
  const revision = links.length ? createHash("sha256").update(JSON.stringify(links)).digest("hex") : "";
  return { links, revision };
}

type ReopenRequest = { journalId: string; version: string; confirmed: boolean; revision: string };

// Called inside a single transaction. All refusals precede the first write.
// After that point any error must throw, including a failed audit or payment refresh.
export async function reopenJournalInTransaction(tx: Prisma.TransactionClient, scope: SettlementScope, input: ReopenRequest) {
  const { journalId } = input;
  const owner = { agencija_id: scope.agencyId, firma_id: scope.companyId };
  await tx.$queryRaw`SELECT id FROM firme WHERE id=${scope.companyId}::uuid AND agencija_id=${scope.agencyId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${scope.yearId}::uuid AND firma_id=${scope.companyId}::uuid FOR UPDATE`;
  const year = await settlementAccess(tx, scope, true);
  if (year.zakljucena) return "godina_zakljucena";
  await requireAccountingAgency(tx, scope.agencyId, scope.companyId, "NALOZI");
  await tx.$queryRaw`SELECT id FROM nalozi WHERE id=${journalId}::uuid AND firma_id=${scope.companyId}::uuid FOR UPDATE`;
  const journal = await tx.nalog.findFirst({
    where: { ...owner, id: journalId, poslovna_godina_id: scope.yearId, status: "POSTED", is_deleted: false,
      bankStatements: { none: {} }, osPromjene: { none: { status: "CONFIRMED", is_deleted: false } } }
  });
  if (!journal || ["IZVODI","PLATE","OSNOVNA_SREDSTVA","PUTNI_NALOZI","SUPPLIER_RETURN","STOCK_SETTLEMENT"].includes(journal.source_module ?? "")
      || ["BANK_STATEMENT","PAYROLL","WRITE_OFF","STOCK_COUNT","WAREHOUSE_TRANSFER","PRICE_ADJUSTMENT"].includes(journal.source_type)) return "nalog_greska";
  if (journal.source_type === "FINAL_ACCOUNT" && journal.source_sync_status === autoClosing) {
    await requireAccountingAgency(tx, scope.agencyId, scope.companyId, "ZAVRSNI_RACUN");
    const source = await tx.poslovnaGodina.findUniqueOrThrow({where:{ id:scope.yearId }, select:{ godina:true }});
    if (await hasNextOpening(tx, scope, source.godina)) return "zr_ps";
    try {
      await checkClosingPeriod(tx, scope.companyId, journal.datum);
    } catch (error) {
      if (error instanceof Error && error.message === "pdv_period_zakljucan") return error.message;
      throw error;
    }
  }
  if (journal.updated_at.toISOString() !== input.version) return "veze_promijenjene";
  if (await tx.prenosOtvorenihStavki.findFirst({ where: { ...owner, izvorna_stavka: { nalog_id: journalId } }, select: { id: true } }))
    return "stavke_prenesene";

  const { links, revision } = await journalSettlementLinks(tx, scope, journalId);
  if (links.some(link => link.poslovna_godina_id !== scope.yearId || link.other.nalog.poslovna_godina_id !== scope.yearId))
    return "stavke_prenesene";
  if (revision !== input.revision) return "veze_promijenjene";
  if (links.length && !input.confirmed) return "veze_potvrda";

  // Earlier bank allocations still count until imported, even without a live edge.
  const allocations = await tx.bankStatementLineAllocation.findMany({
    where: { ...owner, OR: [{ kif_entry: { journal_id: journalId } }, { kuf_entry: { journal_id: journalId } }],
      bank_statement_line: { bank_statement: { status: "POSTED", is_deleted: false, journal: { status: "POSTED", is_deleted: false } } } },
    select: { id: true }
  });
  if (allocations.length && await tx.zatvaranjeStavki.count({ where: { ...owner,
    izvor_ref: { in: allocations.map(a => a.id) } } }) !== allocations.length) return "veze_uskladi";

  // Use the database's VAT rules for the journal, linked books and returns.
  await tx.$executeRaw`SELECT pdv_guard_record('nalozi', to_jsonb(n)) FROM nalozi n WHERE n.id=${journalId}::uuid AND n.firma_id=${scope.companyId}::uuid`;
  const now = new Date();
  const audit = { korisnikId: scope.userId, agencijaId: scope.agencyId, firmaId: scope.companyId, modul: "agencija.nalozi" };
  for (const link of links) {
    const data = { is_deleted: true, ponisteno_datum: link.datum, deleted_at: now, deleted_by: scope.userId };
    await tx.zatvaranjeStavki.update({ where: { ...owner, id: link.id, is_deleted: false }, data });
    await auditLogInTransaction(tx, { ...audit, akcija: "ponisti_zatvaranje_rasknjizavanje", tipEntiteta: "ZatvaranjeStavki",
      entitetId: link.id, staraVrijednost: link, novaVrijednost: { ...data, nalog_id: journalId } });
  }
  const draft = await tx.nalog.update({
    where: { ...owner, id: journalId, status: "POSTED", osPromjene: { none: { status: "CONFIRMED", is_deleted: false } } },
    data: { status: "DRAFT", datum_knjizenja: null, proknjizen_at: null, proknjizen_by: null,
      vracen_u_nacrt_at: now, vracen_u_nacrt_by: scope.userId, updated_by: scope.userId }
  });
  const ids = links.map(link => link.id);
  if (ids.length) await refreshSettlementInvoices(tx, scope, ids);
  await auditLogInTransaction(tx, { ...audit, akcija: "reopen", tipEntiteta: "Nalog", entitetId: journalId,
    staraVrijednost: journal, novaVrijednost: { ...draft, ponistena_zatvaranja: ids } });
  return ids.length ? "nalog_nacrt_veze" : "nalog_nacrt";
}
