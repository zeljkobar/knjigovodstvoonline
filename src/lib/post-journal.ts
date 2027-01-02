import "server-only";
import { autoClosing, unclosedResultAccounts } from "./closing-guards";
import { Prisma } from "@prisma/client";
import { requireAccountingAgency } from "./accounting-restriction";
import { auditLogInTransaction } from "./audit";
import { prisma } from "./prisma";
import { journalStatuses } from "./journals";

// The caller checks posting permission and handles document-specific workflows first.
export async function postJournalInTransaction(tx: Prisma.TransactionClient,
  user: { id: string; agencija_id: string | null }, scope: Prisma.NalogWhereInput & { id: string }, yearId: string) {
  const nalogId = scope.id;
  // Re-read all posting preconditions under locks; two requests cannot post twice.
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${yearId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM nalozi WHERE id=${nalogId}::uuid FOR UPDATE`;
  const journal = await tx.nalog.findFirst({ where: scope, include: {
    poslovna_godina: true, stavke: { include: { firma_konto: true } }
  } });
  if (!journal || journal.status !== journalStatuses.draft || ["IZVODI", "OSNOVNA_SREDSTVA", "PUTNI_NALOZI", "SUPPLIER_RETURN"].includes(journal.source_module ?? "")) return "nalog_greska";
  if (journal.poslovna_godina.zakljucena) return "godina_zakljucena";
  if (journal.datum < journal.poslovna_godina.datum_od || journal.datum > journal.poslovna_godina.datum_do) return "nalog_datum";
  const transferred = journal.source_type === "OPENING_BALANCE" && journal.izvorni_dokument_id;
  if (transferred) {
    const year = await tx.$queryRaw<{id: string}[]>`SELECT id FROM poslovne_godine
      WHERE id=${transferred}::uuid AND firma_id=${journal.firma_id}::uuid
      AND godina=${journal.poslovna_godina.godina - 1} FOR UPDATE`;
    if (!user.agencija_id || !year.length || +journal.datum !== +journal.poslovna_godina.datum_od ||
        (await unclosedResultAccounts(tx, user.agencija_id, journal.firma_id, transferred)).length)
      return "ps_promjena";
  }
  const periods = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${journal.firma_id}::uuid AND datum_od<=${journal.datum.toISOString().slice(0,10)}::date AND datum_do>=${journal.datum.toISOString().slice(0,10)}::date FOR UPDATE`;
  if (periods.some(period => period.status === "LOCKED")) {
    if (transferred || journal.source_type === "FINAL_ACCOUNT") return "pdv_period_zakljucan";
    const protectedJournal = await tx.$queryRaw<Array<{ protected: boolean }>>`SELECT
      EXISTS(SELECT 1 FROM stavke_naloga s WHERE s.nalog_id=${journal.id}::uuid AND pdv_account_protected(${journal.firma_id}::uuid,s.konto_id))
      OR EXISTS(SELECT 1 FROM kif_entries WHERE journal_id=${journal.id}::uuid)
      OR EXISTS(SELECT 1 FROM kuf_entries WHERE journal_id=${journal.id}::uuid)
      OR EXISTS(SELECT 1 FROM pdv_prijave WHERE journal_id=${journal.id}::uuid) AS protected`;
    if (protectedJournal[0]?.protected) return "pdv_period_zakljucan";
  }
  if (journal.source_type === "FINAL_ACCOUNT" && journal.source_sync_status === autoClosing) {
    if (!user.agencija_id || journal.poslovna_godina_id !== yearId) return "nalog_greska";
    await requireAccountingAgency(tx, user.agencija_id, journal.firma_id, "ZAVRSNI_RACUN", "NALOZI");
    await tx.$queryRaw`SELECT id FROM kontni_planovi ORDER BY id FOR SHARE`;
    const { verifyClosingDraft } = await import("./final-closing");
    const reason = await verifyClosingDraft(tx, {
      agencyId: user.agencija_id, companyId: journal.firma_id, yearId,
    }, journal.id, journal.datum, journal.stavke);
    if (reason) return reason;
  }
  const totalDebit = journal.stavke.reduce((sum, line) => sum.add(line.duguje), new Prisma.Decimal(0));
  const totalCredit = journal.stavke.reduce((sum, line) => sum.add(line.potrazuje), new Prisma.Decimal(0));
  if (totalDebit.isZero() || !totalDebit.equals(totalCredit)) return "nalog_nije_balansiran";
  for (const line of journal.stavke) {
    if (line.firma_konto.firma_id !== journal.firma_id || !line.firma_konto.aktivan || line.firma_konto.override_type === "DEACTIVATED" || (line.firma_konto.tip_konta !== "analiticko" || line.firma_konto.sifra.trim().length < 4)) return "konto_nevalidno";
    if (line.firma_konto.analitika_obavezna && !line.komitent_id) return "partner_obavezan";
    if (!line.duguje.isZero() && !line.potrazuje.isZero()) return "stavka_iznos";
    if (line.komitent_id && !await tx.komitent.findFirst({ where: { id: line.komitent_id, OR: [
      { agencija_id: null }, { agencija_id: user.agencija_id, firma_id: null },
      { agencija_id: user.agencija_id, firma_id: journal.firma_id }
    ] } })) return "partner_obavezan";
    if (line.firma_konto.koristi_radnu_jedinicu && (!line.poslovna_jedinica_id || !await tx.poslovnaJedinica.findFirst({ where: {
      id: line.poslovna_jedinica_id, firma_id: journal.firma_id, agencija_id: user.agencija_id!, aktivna: true, is_deleted: false
    } }))) return "poslovna_jedinica_obavezna";
  }
  await requireAccountingAgency(prisma, user.agencija_id!);
  const posted = await tx.nalog.update({ where: { id: journal.id, firma_id: journal.firma_id, agencija_id: user.agencija_id!, status: journalStatuses.draft }, data: {
    status: journalStatuses.posted, datum_knjizenja: new Date(), proknjizen_at: new Date(), proknjizen_by: user.id, updated_by: user.id
  }, select: { id: true, firma_id: true, status: true } });
  await tx.posAccountingBatch.updateMany({ where: { journal_id: journal.id }, data: { status: "POSTED" } });
  await auditLogInTransaction(tx, { korisnikId: user.id, agencijaId: user.agencija_id, firmaId: journal.firma_id,
    modul: "agencija.nalozi", akcija: "post", tipEntiteta: "Nalog", entitetId: journal.id, novaVrijednost: posted });
  return null;
}
