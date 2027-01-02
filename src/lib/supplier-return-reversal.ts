import type { Prisma } from "@prisma/client";
import { auditLogInTransaction } from "./audit";
import { decimalToScaled, scaledToDecimal } from "./inventory-calculation";
import { returnFail } from "./supplier-return";
import { guardReturn, returnScope, type ReturnContext } from "./supplier-return-service";

// Caller runs serializably. The original OUT and the reversing OUT remain visible in the stock ledger.
export async function reverseSupplierReturn(
  tx: Prisma.TransactionClient,
  c: ReturnContext,
  id: string,
  reason: string,
) {
  if (!reason.trim() || reason.length > 300) returnFail("Unesite razlog brisanja do 300 znakova.");
  const scope = returnScope(c);
  await guardReturn(tx, c, "delete", [], true);
  await tx.$queryRaw`SELECT id FROM povrati_dobavljacu WHERE id=${id}::uuid AND firma_id=${c.companyId}::uuid FOR UPDATE`;
  const doc = await tx.povratDobavljacu.findFirst({
    where: { ...scope, id, status: "POSTED", is_deleted: false },
    include: { stavke: true },
  });
  if (!doc || !doc.kuf_entry_id || !doc.nalog_id || !doc.kuf_book_id)
    returnFail("Povrat nije proknjižen ili je već obrisan.");
  const journal = await tx.nalog.findFirst({
    where: {
      ...scope,
      id: doc.nalog_id,
      is_deleted: false,
      status: "POSTED",
      source_type: "SUPPLIER_RETURN",
      izvorni_dokument_id: id,
    },
  });
  const entry = await tx.kufEntry.findFirst({
    where: {
      ...scope,
      id: doc.kuf_entry_id,
      source_type: "SUPPLIER_RETURN",
      source_id: id,
      posting_mode: "SOURCE_DOCUMENT",
      is_deleted: false,
      journal_id: doc.nalog_id,
      kuf_book_id: doc.kuf_book_id,
    },
    include: { kuf_book: true },
  });
  if (
    !journal ||
    !entry?.kuf_book ||
    entry.kuf_book.is_deleted ||
    (await tx.kufEntry.count({ where: { journal_id: journal.id, is_deleted: false, id: { not: entry.id } } }))
  )
    returnFail("Provjerite vezu povrata, naloga i KUF-a.");
  await guardReturn(
    tx,
    c,
    "delete",
    [doc.datum, journal.datum, entry.invoice_date, entry.receipt_date, entry.kuf_book.kuf_date],
    true,
  );
  if (
    (await tx.bankStatementLineAllocation.count({ where: { kuf_entry_id: entry.id } })) ||
    (await tx.zatvaranjeStavki.count({
      where: {
        firma_id: c.companyId,
        agencija_id: c.agencyId,
        is_deleted: false,
        OR: [{ duguje_stavka: { nalog_id: journal.id } }, { potrazuje_stavka: { nalog_id: journal.id } }],
      },
    })) ||
    (await tx.prenosOtvorenihStavki.count({
      where: { firma_id: c.companyId, agencija_id: c.agencyId, izvorna_stavka: { nalog_id: journal.id } },
    }))
  )
    returnFail("Povrat je plaćen, zatvoren ili prenesen. Prvo uklonite povezano zatvaranje ili prenos.");
  const moves = await tx.prometZaliha.findMany({
    where: {
      ...scope,
      magacin_id: doc.magacin_id,
      dokument_id: id,
      tip_dokumenta: "SUPPLIER_RETURN",
      smjer: "OUT",
    },
    orderBy: { artikal_id: "asc" },
  });
  if (!moves.length || moves.length !== doc.stavke.length) returnFail("Nedostaju prometi zaliha.");
  const before = doc.snimak_lagera as Record<string, Record<string, string>> | null;
  for (const m of moves) {
    const line = doc.stavke.find((l) => l.id === m.stavka_dokumenta_id && l.artikal_id === m.artikal_id);
    if (!line || !line.kolicina.equals(m.kolicina) || !line.nabavna_vrijednost.equals(m.nabavna_vrijednost))
      returnFail("Promet ne odgovara povratu.");
    const later = await tx.$queryRaw<{ id: string }[]>`SELECT p.id FROM prometi_zaliha p
    WHERE p.firma_id=${c.companyId}::uuid AND p.agencija_id=${c.agencyId}::uuid AND p.magacin_id=${m.magacin_id}::uuid AND p.artikal_id=${m.artikal_id}::uuid
    AND p.id<>${m.id}::uuid AND (p.created_at>${m.created_at} OR p.datum_prometa>${m.datum_prometa})
    AND NOT EXISTS (SELECT 1 FROM otpisi_robe o WHERE o.id=p.dokument_id AND o.is_deleted AND p.tip_dokumenta IN ('WRITE_OFF','WRITE_OFF_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM popisi_robe c WHERE c.id=p.dokument_id AND c.is_deleted AND p.tip_dokumenta IN ('STOCK_COUNT_SURPLUS','STOCK_COUNT_SHORTAGE','STOCK_COUNT_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM prenosi_robe t WHERE p.tip_dokumenta IN ('WAREHOUSE_TRANSFER_OUT','WAREHOUSE_TRANSFER_IN','TRANSFER_REVERSE_IN','TRANSFER_REVERSE_OUT') AND t.id=p.dokument_id AND t.is_deleted)
    AND NOT EXISTS (SELECT 1 FROM nivelacije_cijena n WHERE p.tip_dokumenta IN ('PRICE_ADJUSTMENT_UP','PRICE_ADJUSTMENT_DOWN','PRICE_ADJUSTMENT_REVERSAL') AND n.id=p.dokument_id AND n.is_deleted)
    AND NOT EXISTS (SELECT 1 FROM povrati_dobavljacu r WHERE p.tip_dokumenta IN ('SUPPLIER_RETURN','SUPPLIER_RETURN_REVERSAL') AND r.id=p.dokument_id AND r.is_deleted)
    AND NOT EXISTS (SELECT 1 FROM kalkulacije k WHERE p.kalkulacija_id=k.id AND k.is_deleted) LIMIT 1`;
    if (later.length) returnFail("Postoji naknadni promet iste robe. Prvo poništite zavisne dokumente.");
    await tx.$queryRaw`SELECT id FROM stanja_zaliha WHERE firma_id=${c.companyId}::uuid AND poslovna_godina_id=${c.yearId}::uuid AND magacin_id=${m.magacin_id}::uuid AND artikal_id=${m.artikal_id}::uuid FOR UPDATE`;
    const state = await tx.stanjeZaliha.findFirst({
      where: { ...scope, magacin_id: m.magacin_id, artikal_id: m.artikal_id },
    });
    if (
      !state ||
      !state.kolicina.equals(m.kolicina_nakon) ||
      !state.prosjecna_nabavna_cijena.equals(m.prosjecna_cijena_nakon)
    )
      returnFail("Stanje lagera je promijenjeno.");
    const qty = state.kolicina.plus(m.kolicina),
      cost = state.nabavna_vrijednost.plus(m.nabavna_vrijednost);
    const retail = state.maloprodajna_vrijednost.plus(m.prodajna_vrijednost),
      margin = state.razlika_u_cijeni.plus(m.razlika_u_cijeni),
      vat = state.ukalkulisani_pdv.plus(m.ukalkulisani_pdv);
    const prior = before?.[m.artikal_id];
    if (
      prior &&
      (decimalToScaled(qty, 3).toString() !== prior.quantityMilli ||
        decimalToScaled(cost, 2).toString() !== prior.costCents ||
        decimalToScaled(retail, 2).toString() !== prior.retailCents ||
        decimalToScaled(margin, 2).toString() !== prior.marginCents ||
        decimalToScaled(vat, 2).toString() !== prior.includedVatCents)
    )
      returnFail("Vrijednosti lagera se razlikuju od snimka prije povrata.");
    const avg = prior ? scaledToDecimal(BigInt(prior.averageCostTenThousand), 4) : m.jedinicna_nabavna_cijena;
    await tx.stanjeZaliha.update({
      where: { id: state.id },
      data: {
        kolicina: qty,
        nabavna_vrijednost: cost,
        prosjecna_nabavna_cijena: avg,
        maloprodajna_vrijednost: retail,
        razlika_u_cijeni: margin,
        ukalkulisani_pdv: vat,
      },
    });
    await tx.prometZaliha.create({
      data: {
        ...scope,
        magacin_id: m.magacin_id,
        artikal_id: m.artikal_id,
        tip_dokumenta: "SUPPLIER_RETURN_REVERSAL",
        dokument_id: id,
        stavka_dokumenta_id: m.id,
        datum_prometa: m.datum_prometa,
        smjer: "OUT",
        kolicina: m.kolicina.negated(),
        jedinicna_nabavna_cijena: m.jedinicna_nabavna_cijena,
        nabavna_vrijednost: m.nabavna_vrijednost.negated(),
        prodajna_vrijednost: m.prodajna_vrijednost.negated(),
        razlika_u_cijeni: m.razlika_u_cijeni.negated(),
        ukalkulisani_pdv: m.ukalkulisani_pdv.negated(),
        prosjecna_cijena_nakon: avg,
        kolicina_nakon: qty,
        created_by: c.userId,
      },
    });
  }
  const deleted = {
    is_deleted: true,
    deleted_at: new Date(),
    deleted_by: c.userId,
    delete_reason: reason,
    updated_by: c.userId,
  };
  await tx.kufEntry.update({ where: { id: entry.id, is_deleted: false }, data: deleted });
  await tx.nalog.update({ where: { id: journal.id, is_deleted: false }, data: { ...deleted, status: "DELETED" } });
  await tx.povratDobavljacu.update({ where: { id, is_deleted: false }, data: { ...deleted, status: "DELETED" } });
  await auditLogInTransaction(tx, {
    korisnikId: c.userId,
    agencijaId: c.agencyId,
    firmaId: c.companyId,
    modul: "robno",
    akcija: "reverse_supplier_return",
    tipEntiteta: "PovratDobavljacu",
    entitetId: id,
    staraVrijednost: { doc, journal, entry },
    novaVrijednost: { ...deleted, movements: moves.map((m) => m.id) },
  });
}
