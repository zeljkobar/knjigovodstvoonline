import type { Prisma, NivelacijaCijena, StavkaNivelacijeCijena, CijenaArtikla } from "@prisma/client";
import { inventoryLedgerAccount, planIdFor } from "./chart-period";
import { journalTypeScope } from "./journal-type-scope";
import { effectiveDefaultAccounts } from "./posting-template";
import { itemPriceTypes } from "./inventory";
import { decimalToScaled, roundDivision } from "./inventory-calculation";
import {
  calculatePriceAdjustment,
  belowCost,
  cents,
  money,
  changes,
  changeTotals,
  inventoryPriceAdjustmentPostingFields,
} from "./inventory-price-adjustment";
import { formatJournalCode } from "./journals";
import { StockError } from "./stock-ledger";

type Db = Prisma.TransactionClient;
export type Adjustment = NivelacijaCijena & { stavke: StavkaNivelacijeCijena[] };
export function fail(message: string): never {
  throw new StockError(message);
}
const scopeOf = (doc: NivelacijaCijena) => ({
  agencija_id: doc.agencija_id,
  firma_id: doc.firma_id,
  poslovna_godina_id: doc.poslovna_godina_id,
});
function priceKey(doc: NivelacijaCijena, artikal_id: string) {
  return {
    agencija_id: doc.agencija_id,
    firma_id: doc.firma_id,
    magacin_id: doc.magacin_id,
    artikal_id,
    komitent_id: null,
    tip: doc.vrsta === "WHOLESALE" ? itemPriceTypes.wholesale : itemPriceTypes.retail,
    is_deleted: false,
  };
}
// Ignore timestamps so that undoing a newer NIV restores the preceding one.
function priceStamp(p: CijenaArtikla) {
  return [
    p.id,
    p.cijena_bez_pdv.toString(),
    p.cijena_sa_pdv.toString(),
    p.pdv_stopa_procenat.toString(),
    p.valuta,
    p.vazi_od?.toISOString() ?? "",
    p.vazi_do?.toISOString() ?? "",
    p.napomena ?? "",
  ].join("|");
}

export async function snapshot(tx: Db, doc: NivelacijaCijena, artikal_id: string, gross: bigint, payer: boolean) {
  const magacin_id = doc.magacin_id;
  if (!magacin_id || gross <= BigInt(0)) fail("stavka");
  const key = { ...scopeOf(doc), magacin_id, artikal_id };
  const price = priceKey(doc, artikal_id);
  const [item, stock, prices] = await Promise.all([
    tx.artikal.findFirst({
      where: {
        agencija_id: doc.agencija_id,
        firma_id: doc.firma_id,
        id: artikal_id,
        aktivan: true,
        is_deleted: false,
        usluga: false,
        prati_zalihe: true,
      },
      select: { sifra: true, pdv_stopa: { select: { procenat: true } } },
    }),
    tx.stanjeZaliha.findFirst({ where: key }),
    tx.cijenaArtikla.findMany({ where: { ...price, aktivna: true }, orderBy: { id: "asc" } }),
  ]);
  if (!item) fail("artikal");
  if (prices.some((p) => p.valuta !== "EUR" || (p.vazi_od && p.vazi_od > doc.datum)))
    fail("Provjerite kasnije cijene i valutu u cjenovniku.");
  const vat = payer ? cents(item.pdv_stopa?.procenat ?? "0") : BigInt(0);
  const quantity = decimalToScaled(stock?.kolicina ?? "0", 3);
  const wholesale = doc.vrsta === "WHOLESALE";
  const base = {
    knjigovodstvena_kolicina: stock?.kolicina.toString() ?? "0",
    nabavna_vrijednost: stock?.nabavna_vrijednost.toString() ?? "0",
    pdv_stopa_procenat: money(vat),
    nova_prodajna_cijena_sa_pdv: money(gross),
    samo_cjenovnik: wholesale,
    snimak_cijena: { before: prices.map(priceStamp) },
  };
  if (wholesale) {
    if (prices.length > 1 || quantity < BigInt(0))
      fail("Provjerite stanje i aktivne veleprodajne cijene artikla.");
    const old = prices[0]?.cijena_sa_pdv.toString() ?? "0";
    if (cents(old) === gross) fail("bez_promjene");
    return {
      ...base,
      stara_prodajna_cijena_sa_pdv: old,
      stara_maloprodajna_vrijednost: "0",
      nova_maloprodajna_vrijednost: "0",
      promjena_maloprodajne_vrijednosti: "0",
      stara_razlika_u_cijeni: "0",
      nova_razlika_u_cijeni: "0",
      promjena_razlike_u_cijeni: "0",
      stari_ukalkulisani_pdv: "0",
      novi_ukalkulisani_pdv: "0",
      promjena_ukalkulisanog_pdv: "0",
    };
  }
  if (!stock || quantity <= BigInt(0)) fail("bez_stanja");
  const includedVatCents = cents(stock.ukalkulisani_pdv);
  if (!payer && includedVatCents !== BigInt(0))
    fail("Firma je van PDV-a, a na lageru postoji ukalkulisani PDV. Prvo usaglasite stanje.");
  let a;
  try {
    a = calculatePriceAdjustment({
      stock: {
        quantityMilli: quantity,
        costCents: cents(stock.nabavna_vrijednost),
        retailCents: cents(stock.maloprodajna_vrijednost),
        marginCents: cents(stock.razlika_u_cijeni),
        includedVatCents,
      },
      newGrossUnitCents: gross,
      vatPercentHundred: vat,
    });
  } catch {
    fail("neispravan_lager");
  }
  if (!a.retailChangeCents) fail("bez_promjene");
  return {
    ...base,
    stara_prodajna_cijena_sa_pdv: money(a.oldGrossUnitCents),
    stara_maloprodajna_vrijednost: money(a.oldRetailCents),
    nova_maloprodajna_vrijednost: money(a.newRetailCents),
    promjena_maloprodajne_vrijednosti: money(a.retailChangeCents),
    stara_razlika_u_cijeni: money(a.oldMarginCents),
    nova_razlika_u_cijeni: money(a.newMarginCents),
    promjena_razlike_u_cijeni: money(a.marginChangeCents),
    stari_ukalkulisani_pdv: money(a.oldIncludedVatCents),
    novi_ukalkulisani_pdv: money(a.newIncludedVatCents),
    promjena_ukalkulisanog_pdv: money(a.includedVatChangeCents),
  };
}

async function checkLater(tx: Db, doc: NivelacijaCijena, item: string, created?: Date) {
  const later = await tx.$queryRaw<{ id: string }[]>`SELECT p.id FROM prometi_zaliha p
 WHERE p.agencija_id=${doc.agencija_id}::uuid AND p.firma_id=${doc.firma_id}::uuid AND p.magacin_id=${doc.magacin_id}::uuid AND p.artikal_id=${item}::uuid
 AND (p.datum_prometa>${doc.datum} OR p.created_at>${created ?? null}::timestamp)
 AND NOT EXISTS (SELECT 1 FROM otpisi_robe o WHERE o.id=p.dokument_id AND o.is_deleted AND p.tip_dokumenta IN ('WRITE_OFF','WRITE_OFF_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM popisi_robe c WHERE c.id=p.dokument_id AND c.is_deleted AND p.tip_dokumenta IN ('STOCK_COUNT_SURPLUS','STOCK_COUNT_SHORTAGE','STOCK_COUNT_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM prenosi_robe t WHERE p.tip_dokumenta IN ('WAREHOUSE_TRANSFER_OUT','WAREHOUSE_TRANSFER_IN','TRANSFER_REVERSE_IN','TRANSFER_REVERSE_OUT') AND t.id=p.dokument_id AND t.is_deleted)
    AND NOT EXISTS (SELECT 1 FROM nivelacije_cijena n WHERE n.id=p.dokument_id AND n.is_deleted AND p.tip_dokumenta IN ('PRICE_ADJUSTMENT_UP','PRICE_ADJUSTMENT_DOWN','PRICE_ADJUSTMENT_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM povrati_dobavljacu r WHERE r.id=p.dokument_id AND r.is_deleted AND p.tip_dokumenta IN ('SUPPLIER_RETURN','SUPPLIER_RETURN_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM kalkulacije k WHERE k.id=p.kalkulacija_id AND k.is_deleted) LIMIT 1`;
  if (later.length) fail("Postoji kasniji promet artikla. Prvo provjerite zavisne dokumente.");
}

async function applyItem(
  tx: Db,
  doc: Adjustment,
  l: StavkaNivelacijeCijena,
  payer: boolean,
  user: string,
  confirmed: boolean,
) {
  const artikal_id = l.artikal_id,
    magacin_id = doc.magacin_id!;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`stock:${doc.firma_id}:${doc.poslovna_godina_id}:${artikal_id}`}))`;
  const gross = cents(l.nova_prodajna_cijena_sa_pdv);
  const data = await snapshot(tx, doc, artikal_id, gross, payer);
  // Recheck every value displayed in the draft, including the old price list.
  for (const k of Object.keys(data) as (keyof typeof data)[]) {
    if (
      k === "snimak_cijena"
        ? JSON.stringify(data[k]) !== JSON.stringify(l[k])
        : k === "samo_cjenovnik"
          ? data[k] !== l[k]
          : !l[k].equals(data[k])
    )
      fail("Stanje, stopa ili cjenovnik su promijenjeni. Osvježite početne vrijednosti.");
  }
  if (belowCost(l) && !confirmed) fail("Potvrdite prodaju ispod nabavne cijene.");
  const key = { ...scopeOf(doc), magacin_id, artikal_id };
  if (!l.samo_cjenovnik) {
    await checkLater(tx, doc, artikal_id);
    const stock = await tx.stanjeZaliha.findFirstOrThrow({ where: key });
    await tx.stanjeZaliha.update({
      where: { id: stock.id },
      data: {
        maloprodajna_vrijednost: l.nova_maloprodajna_vrijednost,
        razlika_u_cijeni: l.nova_razlika_u_cijeni,
        ukalkulisani_pdv: l.novi_ukalkulisani_pdv,
      },
    });
    const up = l.promjena_maloprodajne_vrijednosti.gt(0);
    const factor = up ? 1 : -1;
    await tx.prometZaliha.create({
      data: {
        ...key,
        tip_dokumenta: up ? "PRICE_ADJUSTMENT_UP" : "PRICE_ADJUSTMENT_DOWN",
        dokument_id: doc.id,
        stavka_dokumenta_id: l.id,
        datum_prometa: doc.datum,
        smjer: up ? "IN" : "OUT",
        kolicina: 0,
        jedinicna_nabavna_cijena: stock.prosjecna_nabavna_cijena,
        nabavna_vrijednost: 0,
        prodajna_cijena_sa_pdv: l.nova_prodajna_cijena_sa_pdv,
        prodajna_vrijednost: l.promjena_maloprodajne_vrijednosti.mul(factor),
        razlika_u_cijeni: l.promjena_razlike_u_cijeni.mul(factor),
        ukalkulisani_pdv: l.promjena_ukalkulisanog_pdv.mul(factor),
        prosjecna_cijena_nakon: stock.prosjecna_nabavna_cijena,
        kolicina_nakon: stock.kolicina,
        created_by: user,
      },
    });
  }
  const price = priceKey(doc, artikal_id);
  await tx.cijenaArtikla.updateMany({
    where: { ...price, aktivna: true },
    data: { aktivna: false, updated_by: user },
  });
  const current = await tx.cijenaArtikla.create({
    data: {
      ...price,
      cijena_bez_pdv: money(roundDivision(gross * BigInt(10000), BigInt(10000) + cents(l.pdv_stopa_procenat))),
      cijena_sa_pdv: money(gross),
      pdv_stopa_procenat: l.pdv_stopa_procenat,
      valuta: "EUR",
      vazi_od: doc.datum,
      aktivna: true,
      napomena: "Nivelacija " + doc.interni_broj,
      created_by: user,
      updated_by: user,
    },
  });
  await tx.stavkaNivelacijeCijena.update({
    where: { id: l.id },
    data: { snimak_cijena: { ...data.snimak_cijena, after: priceStamp(current) }, updated_by: user },
  });
}

// The original chart (id 1) keeps the pre-period template. Later plans
// use the retail account instead of carrying the old 1310 warehouse default.
// Explicit new settings and activated plan overrides always take precedence.
export async function adjustmentAccounts(tx: Db, firm: string, period: Date | number) {
  const plan = typeof period === "number" ? period : await planIdFor(tx, period);
  const settings = await effectiveDefaultAccounts(
    tx,
    {
      where: { firma_id: firm, dokument_tip: "PRICE_ADJUSTMENT", podvrsta: "RETAIL", pdv_stopa_sifra: "GENERAL" },
    },
    plan,
  );
  return inventoryPriceAdjustmentPostingFields.map((field, index) => {
    const row = settings.find((r) => r.namjena === field.purpose);
    const legacy =
      plan !== 1 &&
      index === 0 &&
      row?.sifra_konta === "1310" &&
      row.napomena?.includes("smjer se automatski obrće");
    return {
      namjena: field.purpose,
      smjer: row?.smjer ?? field.defaultDirection,
      sifra_konta: legacy || !row ? ["1340", "1349", "1344"][index] : row.sifra_konta,
    };
  });
}

async function makeJournal(tx: Db, doc: Adjustment, payer: boolean, user: string, year: number) {
  const scope = scopeOf(doc);
  const fields = inventoryPriceAdjustmentPostingFields.slice(0, payer ? 3 : 2);
  const settings = await adjustmentAccounts(tx, doc.firma_id, doc.datum);
  const type = await tx.vrstaNaloga.findFirst({
    where: { sifra: "PRICE_ADJUSTMENT", aktivan: true, ...journalTypeScope(doc.agencija_id, doc.firma_id) },
    orderBy: { sistemska: "desc" },
  });
  if (!type) fail("vrsta_naloga");
  const rows: Prisma.StavkaNalogaCreateWithoutNalogInput[] = [];
  const parts = changes(doc);
  let balance = BigInt(0);
  const codes = new Set<string>();
  for (const [index, field] of fields.entries()) {
    const setting = settings.find((s) => s.namjena === field.purpose);
    if (setting && setting.smjer !== field.defaultDirection) fail("smjer");
    const code = setting?.sifra_konta;
    if (!code || codes.has(code)) fail("podesavanja");
    codes.add(code);
    const account = await inventoryLedgerAccount(tx, doc.firma_id, code, doc.datum);
    if (!account) fail("konto");
    const debit = field.defaultDirection === "D";
    // Keep the red reversal even if the total movement on this account is zero.
    for (const negative of [false, true]) {
      const amount = parts
        .map((x) => [x.retail, x.margin, x.vat][index])
        .filter((x) => x < BigInt(0) === negative)
        .reduce((s, n) => s + n, BigInt(0));
      if (!amount) continue;
      balance += debit ? amount : -amount;
      rows.push({
        firma_konto: { connect: { id: account.id } },
        ...(doc.poslovna_jedinica_id ? { poslovna_jedinica: { connect: { id: doc.poslovna_jedinica_id } } } : {}),
        duguje: debit ? money(amount) : "0",
        potrazuje: debit ? "0" : money(amount),
        opis: field.label + " — " + doc.interni_broj,
        broj_dokumenta: doc.interni_broj,
        datum_dokumenta: doc.datum,
        redni_broj: rows.length + 1,
        created_by: user,
        updated_by: user,
      });
    }
  }
  if (!rows.length || balance) fail("neizbalansiran");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`journal-number:${doc.firma_id}:${doc.poslovna_godina_id}:${type.id}`}))`;
  const last = await tx.nalog.findFirst({
    where: { ...scope, vrsta_naloga_id: type.id },
    orderBy: { broj: "desc" },
    select: { broj: true },
  });
  const broj = (last?.broj ?? 0) + 1;
  return tx.nalog.create({
    data: {
      ...scope,
      poslovna_jedinica_id: doc.poslovna_jedinica_id,
      vrsta_naloga_id: type.id,
      broj,
      sifra: formatJournalCode(type.prefiks, year, broj),
      datum: doc.datum,
      opis: (doc.zbirna ? "Zbirna finansijska nivelacija " : "Nivelacija cijena ") + doc.interni_broj,
      status: "POSTED",
      proknjizen_at: new Date(),
      proknjizen_by: user,
      source_type: "PRICE_ADJUSTMENT",
      source_module: "agencija.robno.nivelacija",
      izvorni_dokument_id: doc.id,
      kreirao_korisnik_id: user,
      created_by: user,
      updated_by: user,
      stavke: { create: rows },
    },
  });
}

export async function postAdjustment(
  tx: Db,
  doc: Adjustment,
  payer: boolean,
  user: string,
  year: number,
  confirmed: boolean,
) {
  if (doc.nalog_id || doc.status !== "DRAFT") fail("nije_nacrt");
  const parts = changes(doc);
  if (!parts.length) fail("bez_stavki");
  if (doc.zbirna && (doc.stavke.length || (!payer && parts.some((r) => r.vat))))
    fail("Provjerite PDV status i zbirne iznose.");
  for (const line of doc.stavke) await applyItem(tx, doc, line, payer, user, confirmed);
  const journal = doc.vrsta === "WHOLESALE" ? null : await makeJournal(tx, doc, payer, user, year);
  const t = changeTotals(parts);
  return tx.nivelacijaCijena.update({
    where: { id: doc.id, status: "DRAFT", is_deleted: false },
    data: {
      status: "POSTED",
      nalog_id: journal?.id,
      ukupna_promjena_maloprodajne_vrijednosti: money(t.retail),
      ukupna_promjena_razlike_u_cijeni: money(t.margin),
      ukupna_promjena_ukalkulisanog_pdv: money(t.vat),
      posted_at: new Date(),
      posted_by: user,
      updated_by: user,
    },
  });
}

async function restoreItem(tx: Db, doc: Adjustment, l: StavkaNivelacijeCijena, user: string, reason: string) {
  const magacin_id = doc.magacin_id!,
    artikal_id = l.artikal_id;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`stock:${doc.firma_id}:${doc.poslovna_godina_id}:${artikal_id}`}))`;
  const snap = l.snimak_cijena as { before: string[]; after: string } | null;
  if (!snap?.after || !Array.isArray(snap.before))
    fail("Za staru nivelaciju nedostaje snimak cjenovnika. Potrebna je ručna provjera.");
  const price = priceKey(doc, artikal_id);
  const ids = snap.before.map((p) => p.split("|")[0]);
  const prices = await tx.cijenaArtikla.findMany({
    where: { ...price, OR: [{ aktivna: true }, { id: { in: ids } }] },
    orderBy: { id: "asc" },
  });
  const active = prices.filter((p) => p.aktivna);
  if (
    active.length !== 1 ||
    priceStamp(active[0]) !== snap.after ||
    JSON.stringify(prices.filter((p) => !p.aktivna).map(priceStamp)) !== JSON.stringify(snap.before)
  )
    fail("Cjenovnik je naknadno promijenjen. Provjerite kasnije cijene.");
  if (doc.vrsta === "RETAIL") {
    const key = { ...scopeOf(doc), magacin_id, artikal_id };
    const m = await tx.prometZaliha.findFirst({
      where: {
        ...key,
        dokument_id: doc.id,
        stavka_dokumenta_id: l.id,
        tip_dokumenta: { in: ["PRICE_ADJUSTMENT_UP", "PRICE_ADJUSTMENT_DOWN"] },
      },
    });
    if (!m) fail("Nedostaje promet nivelacije.");
    await checkLater(tx, doc, artikal_id, m.created_at);
    const stock = await tx.stanjeZaliha.findFirst({
      where: {
        ...key,
        kolicina: l.knjigovodstvena_kolicina,
        nabavna_vrijednost: l.nabavna_vrijednost,
        maloprodajna_vrijednost: l.nova_maloprodajna_vrijednost,
        razlika_u_cijeni: l.nova_razlika_u_cijeni,
        ukalkulisani_pdv: l.novi_ukalkulisani_pdv,
      },
    });
    if (!stock) fail("Lager je promijenjen poslije nivelacije.");
    await tx.stanjeZaliha.update({
      where: { id: stock.id },
      data: {
        maloprodajna_vrijednost: l.stara_maloprodajna_vrijednost,
        razlika_u_cijeni: l.stara_razlika_u_cijeni,
        ukalkulisani_pdv: l.stari_ukalkulisani_pdv,
      },
    });
    await tx.prometZaliha.create({
      data: {
        ...key,
        dokument_id: doc.id,
        stavka_dokumenta_id: l.id,
        datum_prometa: doc.datum,
        tip_dokumenta: "PRICE_ADJUSTMENT_REVERSAL",
        smjer: m.smjer,
        kolicina: 0,
        jedinicna_nabavna_cijena: m.jedinicna_nabavna_cijena,
        nabavna_vrijednost: 0,
        prodajna_cijena_sa_pdv: l.stara_prodajna_cijena_sa_pdv,
        prodajna_vrijednost: m.prodajna_vrijednost.negated(),
        razlika_u_cijeni: m.razlika_u_cijeni.negated(),
        ukalkulisani_pdv: m.ukalkulisani_pdv.negated(),
        prosjecna_cijena_nakon: stock.prosjecna_nabavna_cijena,
        kolicina_nakon: stock.kolicina,
        created_by: user,
      },
    });
  }
  await tx.cijenaArtikla.update({
    where: { id: active[0].id },
    data: {
      aktivna: false,
      is_deleted: true,
      deleted_at: new Date(),
      deleted_by: user,
      delete_reason: reason,
      updated_by: user,
    },
  });
  await tx.cijenaArtikla.updateMany({
    where: { ...price, id: { in: ids } },
    data: { aktivna: true, updated_by: user },
  });
}

export async function removeAdjustment(tx: Db, doc: Adjustment, user: string, reason: string) {
  const scope = scopeOf(doc);
  const deleted = {
    status: "DELETED",
    is_deleted: true,
    deleted_at: new Date(),
    deleted_by: user,
    delete_reason: reason,
    updated_by: user,
  };
  if (doc.status === "POSTED") {
    if (!reason || reason.length > 300) fail("Unesite razlog poništavanja do 300 znakova.");
    if (doc.vrsta !== "WHOLESALE") {
      const id = doc.nalog_id;
      if (
        !id ||
        !(await tx.nalog.findFirst({
          where: {
            ...scope,
            id,
            status: "POSTED",
            is_deleted: false,
            source_type: "PRICE_ADJUSTMENT",
            izvorni_dokument_id: doc.id,
            datum: doc.datum,
          },
        }))
      )
        fail("Provjerite povezani nalog nivelacije.");
      const owner = { firma_id: doc.firma_id, agencija_id: doc.agencija_id };
      if (
        (await tx.zatvaranjeStavki.count({
          where: {
            ...owner,
            is_deleted: false,
            OR: [{ duguje_stavka: { nalog_id: id } }, { potrazuje_stavka: { nalog_id: id } }],
          },
        })) ||
        (await tx.prenosOtvorenihStavki.count({ where: { ...owner, izvorna_stavka: { nalog_id: id } } }))
      )
        fail("Stavke naloga su zatvorene ili prenesene.");
      await tx.nalog.update({ where: { id }, data: deleted });
    } else if (doc.nalog_id) fail("Provjerite nalog veleprodaje.");
    for (const l of doc.stavke) await restoreItem(tx, doc, l, user, reason);
  } else if (doc.status !== "DRAFT" || doc.nalog_id) fail("nije_nacrt");
  return tx.nivelacijaCijena.update({ where: { id: doc.id, is_deleted: false }, data: deleted });
}
