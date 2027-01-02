import type {
  OtpisRobe,
  PopisRobe,
  Prisma,
  StanjeZaliha,
  PrenosRobe,
  Magacin,
  StavkaPrenosaRobe,
} from "@prisma/client";
import { isDeepStrictEqual } from "node:util";
import { decimalToScaled, scaledToDecimal, roundDivision } from "./inventory-calculation";
import {
  calculateTransferSlice,
  inventoryTransferPostingFields,
  money,
  retailValue,
  financialValue,
  transferEntries,
  type FinancialTransfer,
  type TransferValue,
  type TransferEntry,
} from "./inventory-transfer";
import { inventoryLedgerAccount } from "./chart-period";
import { effectiveDefaultAccounts } from "./posting-template";
import { journalTypeScope } from "./journal-type-scope";
import { formatJournalCode } from "./journals";
import { StockError } from "./stock-ledger";
import { itemPriceTypes } from "./inventory";

type Db = Prisma.TransactionClient;
type Doc = PrenosRobe & {
  izvorni_magacin: Magacin | null;
  odredisni_magacin: Magacin | null;
  stavke: StavkaPrenosaRobe[];
};
const zero = BigInt(0),
  one = BigInt(1);
const cents = (n: { toString(): string }) => decimalToScaled(n, 2);
const scope = (doc: Doc | PopisRobe | OtpisRobe) => ({
  agencija_id: doc.agencija_id,
  firma_id: doc.firma_id,
  poslovna_godina_id: doc.poslovna_godina_id,
});
export function fail(msg: string): never {
  throw new StockError(msg);
}
export async function transferSettings(tx: Db, firm: string, date?: Date) {
  const rows = await effectiveDefaultAccounts(
    tx,
    {
      where: {
        firma_id: firm,
        dokument_tip: "WAREHOUSE_TRANSFER",
        podvrsta: "GENERAL",
        pdv_stopa_sifra: "GENERAL",
      },
    },
    date,
  );
  return inventoryTransferPostingFields.map((f) => {
    const row = rows.find((r) => r.namjena === f.purpose);
    return {
      namjena: f.purpose,
      smjer: row?.smjer ?? f.defaultDirection,
      sifra_konta: row ? row.sifra_konta : f.defaultCode,
    };
  });
}
export function state(s: StanjeZaliha | null) {
  return {
    kolicina: s?.kolicina.toFixed(3) ?? "0.000",
    prosjecna_nabavna_cijena: s?.prosjecna_nabavna_cijena.toFixed(4) ?? "0.0000",
    nabavna_vrijednost: s?.nabavna_vrijednost.toFixed(2) ?? "0.00",
    maloprodajna_vrijednost: s?.maloprodajna_vrijednost.toFixed(2) ?? "0.00",
    razlika_u_cijeni: s?.razlika_u_cijeni.toFixed(2) ?? "0.00",
    ukalkulisani_pdv: s?.ukalkulisani_pdv.toFixed(2) ?? "0.00",
  };
}
type State = ReturnType<typeof state>;
function amounts(s: State): TransferValue {
  return {
    cost: cents(s.nabavna_vrijednost),
    gross: cents(s.maloprodajna_vrijednost),
    margin: cents(s.razlika_u_cijeni),
    vat: cents(s.ukalkulisani_pdv),
  };
}
export function after(s: State, v: TransferValue, qty: bigint, sign: bigint): State {
  const q = decimalToScaled(s.kolicina, 3) + sign * qty;
  const a = amounts(s);
  const cost = a.cost + sign * v.cost;
  const avg = !q
    ? zero
    : sign < zero
      ? decimalToScaled(s.prosjecna_nabavna_cijena, 4)
      : roundDivision(cost * BigInt(100000), q);
  return {
    kolicina: scaledToDecimal(q, 3),
    prosjecna_nabavna_cijena: scaledToDecimal(avg, 4),
    nabavna_vrijednost: money(cost),
    maloprodajna_vrijednost: money(a.gross + sign * v.gross),
    razlika_u_cijeni: money(a.margin + sign * v.margin),
    ukalkulisani_pdv: money(a.vat + sign * v.vat),
  };
}
const wholesale = (cost: bigint): TransferValue => ({ cost, gross: zero, margin: zero, vat: zero });
function leg(s: StanjeZaliha | null, v: TransferValue, qty: bigint, sign: bigint) {
  const before = state(s);
  return {
    existed: !!s,
    before,
    after: after(before, v, qty, sign),
    gross: money(v.gross),
    margin: money(v.margin),
    vat: money(v.vat),
  };
}
type Leg = ReturnType<typeof leg>;
const mp = (m: Magacin) => m.tip_prodaje === "RETAIL";
function checkStock(v: TransferValue, retail: boolean, payer: boolean) {
  if (retail ? v.gross !== v.cost + v.margin + v.vat || (!payer && v.vat !== zero) : v.gross || v.vat || v.margin)
    fail("Provjerite usklađenost nabavne i prodajne vrijednosti, RUC-a i PDV-a na lageru.");
}
export async function prepareLine(
  tx: Db,
  doc: Doc,
  artikal_id: string,
  qty: bigint,
  price: bigint | null,
  payer: boolean,
  negative: boolean,
) {
  const src = doc.izvorni_magacin,
    dst = doc.odredisni_magacin;
  if (!src || !dst || qty <= zero) fail("Provjerite magacine i količinu.");
  const owner = { agencija_id: doc.agencija_id, firma_id: doc.firma_id };
  const item = await tx.artikal.findFirst({
    where: { ...owner, id: artikal_id, aktivan: true, is_deleted: false, usluga: false, prati_zalihe: true },
    select: {
      sifra: true,
      oslobodjeno: true,
      pdv_stopa: { select: { procenat: true, agencija_id: true, aktivna: true, vazi_od: true, vazi_do: true } },
    },
  });
  if (!item) fail("Artikal nije dostupan.");
  const tax = item.pdv_stopa;
  const taxable = payer && !item.oslobodjeno;
  const rate = taxable && tax ? cents(tax.procenat) : zero;
  const get = (magacin_id: string) =>
    tx.stanjeZaliha.findFirst({ where: { ...scope(doc), magacin_id, artikal_id } });
  const [source, destination] = await Promise.all([get(src.id), get(dst.id)]);
  const s = state(source),
    d = state(destination);
  const available = decimalToScaled(s.kolicina, 3);
  if (available <= zero || (qty > available && !(src.dozvoli_negativan_lager ?? negative)))
    fail("Nema dovoljno robe za artikal " + item.sifra + ".");
  const avg = decimalToScaled(s.prosjecna_nabavna_cijena, 4);
  if (avg <= zero || decimalToScaled(d.kolicina, 3) < zero)
    fail("Provjerite nabavnu cijenu i stanje artikla " + item.sifra + ".");
  const original = amounts(s);
  checkStock(original, mp(src), payer);
  checkStock(amounts(d), mp(dst), payer);
  const slice = calculateTransferSlice(
    {
      quantityMilli: available,
      averageCostTenThousand: avg,
      costCents: original.cost,
      retailCents: original.gross,
      marginCents: original.margin,
      includedVatCents: original.vat,
    },
    qty,
  );
  const cost = slice.costCents;
  if (cost <= zero || (qty <= available && cost > original.cost))
    fail("Provjerite nabavnu vrijednost artikla " + item.sifra + ".");
  const out = mp(src)
    ? {
        cost,
        gross: slice.retailCents,
        vat: slice.includedVatCents,
        margin: slice.retailCents - cost - slice.includedVatCents,
      }
    : wholesale(cost);
  const sourceUnit = roundDivision(original.gross * BigInt(100000), available);
  const autoPrice = mp(dst) && price === null;
  let incoming = wholesale(cost);
  let unit = sourceUnit;
  if (mp(dst)) {
    if (price === null) {
      const lookup = (magacin_id: string | null) =>
        tx.cijenaArtikla.findFirst({
          where: {
            ...owner,
            artikal_id,
            magacin_id,
            tip: itemPriceTypes.retail,
            komitent_id: null,
            valuta: "EUR",
            aktivna: true,
            is_deleted: false,
            AND: [
              { OR: [{ vazi_od: null }, { vazi_od: { lte: doc.datum } }] },
              { OR: [{ vazi_do: null }, { vazi_do: { gte: doc.datum } }] },
            ],
          },
          orderBy: [{ vazi_od: { sort: "desc", nulls: "last" } }, { updated_at: "desc" }],
        });
      const listed = await lookup(dst.id);
      const dq = decimalToScaled(d.kolicina, 3);
      if (listed) price = decimalToScaled(listed.cijena_sa_pdv, 4);
      else if (dq > zero) price = roundDivision(cents(d.maloprodajna_vrijednost) * BigInt(100000), dq);
      else price = decimalToScaled((await lookup(null))?.cijena_sa_pdv ?? "0", 4) || sourceUnit;
    }
    if (price <= zero) fail("Unesite maloprodajnu cijenu za artikal " + item.sifra + ".");
    unit = price;
    const gross = roundDivision(unit * qty, BigInt(100000));
    if (!gross) fail("Maloprodajna vrijednost mora biti pozitivna.");
    incoming = mp(src) && (sourceUnit === price || gross === out.gross) ? out : retailValue(cost, gross, rate);
    if (
      incoming !== out &&
      taxable &&
      (!tax ||
        tax.agencija_id !== owner.agencija_id ||
        !tax.aktivna ||
        (tax.vazi_od && tax.vazi_od > doc.datum) ||
        (tax.vazi_do && tax.vazi_do < doc.datum))
    )
      fail("Provjerite PDV stopu za artikal " + item.sifra + ".");
  }
  const value = mp(dst) ? incoming : out;
  return {
    kolicina: scaledToDecimal(qty, 3),
    jedinicna_nabavna_cijena: scaledToDecimal(slice.unitCostTenThousand, 4),
    nabavna_vrijednost: money(cost),
    prodajna_cijena_sa_pdv: scaledToDecimal(unit, 4),
    prodajna_vrijednost: money(value.gross),
    razlika_u_cijeni: money(value.margin),
    ukalkulisani_pdv: money(value.vat),
    obracun: {
      out: leg(source, out, qty, -one),
      incoming: leg(destination, incoming, qty, one),
      autoPrice,
      sourceUnit: scaledToDecimal(sourceUnit, 4),
      source: src.tip_prodaje,
      target: dst.tip_prodaje,
      payer,
      rate: money(rate),
    },
  };
}
type Snapshot = Awaited<ReturnType<typeof prepareLine>>["obracun"];
export function transferPrice(line: StavkaPrenosaRobe, retail: boolean) {
  if (!retail || (line.obracun as Snapshot | null)?.autoPrice || !line.prodajna_cijena_sa_pdv.gt(0)) return null;
  return decimalToScaled(line.prodajna_cijena_sa_pdv, 4);
}

export async function checkLater(
  tx: Db,
  doc: Doc | PopisRobe | OtpisRobe,
  warehouse: string,
  item: string | null,
  created?: Date,
) {
  const later = await tx.$queryRaw<{ id: string }[]>`SELECT p.id FROM prometi_zaliha p
 WHERE p.agencija_id=${doc.agencija_id}::uuid AND p.firma_id=${doc.firma_id}::uuid AND p.magacin_id=${warehouse}::uuid AND (${item}::uuid IS NULL OR p.artikal_id=${item}::uuid)
 AND (p.datum_prometa>${doc.datum} OR p.created_at>${created ?? null}::timestamp)
 AND NOT EXISTS (SELECT 1 FROM otpisi_robe o WHERE o.id=p.dokument_id AND o.is_deleted AND p.tip_dokumenta IN ('WRITE_OFF','WRITE_OFF_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM popisi_robe c WHERE c.id=p.dokument_id AND c.is_deleted AND p.tip_dokumenta IN ('STOCK_COUNT_SURPLUS','STOCK_COUNT_SHORTAGE','STOCK_COUNT_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM prenosi_robe t WHERE t.id=p.dokument_id AND t.is_deleted AND p.tip_dokumenta IN ('WAREHOUSE_TRANSFER_OUT','WAREHOUSE_TRANSFER_IN','TRANSFER_REVERSE_IN','TRANSFER_REVERSE_OUT'))
 AND NOT EXISTS (SELECT 1 FROM nivelacije_cijena n WHERE n.id=p.dokument_id AND n.is_deleted AND p.tip_dokumenta IN ('PRICE_ADJUSTMENT_UP','PRICE_ADJUSTMENT_DOWN','PRICE_ADJUSTMENT_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM povrati_dobavljacu r WHERE r.id=p.dokument_id AND r.is_deleted AND p.tip_dokumenta IN ('SUPPLIER_RETURN','SUPPLIER_RETURN_REVERSAL'))
 AND NOT EXISTS (SELECT 1 FROM kalkulacije k WHERE k.id=p.kalkulacija_id AND k.is_deleted) LIMIT 1`;
  if (later.length) fail("Postoji kasniji promet artikla. Prvo poništite zavisne dokumente.");
}

async function move(tx: Db, doc: Doc, l: StavkaPrenosaRobe, info: Snapshot, user: string, reverse: boolean) {
  for (const direction of ["OUT", "IN"] as const) {
    const out = direction === "OUT";
    const magacin_id = out ? doc.izvorni_magacin_id : doc.odredisni_magacin_id;
    if (!magacin_id) fail("Nedostaje magacin.");
    const key = { ...scope(doc), magacin_id, artikal_id: l.artikal_id };
    const data = out ? info.out : info.incoming;
    const values = reverse ? data.before : data.after;
    const ref = { ...key, dokument_id: doc.id, stavka_dokumenta_id: l.id };
    const type = "WAREHOUSE_TRANSFER_" + direction;
    if (reverse) {
      const prior = await tx.prometZaliha.findFirst({ where: { ...ref, tip_dokumenta: type } });
      const current = await tx.stanjeZaliha.findFirst({ where: key });
      if (!prior || !current || !isDeepStrictEqual(state(current), data.after))
        fail("Lager je promijenjen poslije prenosa.");
      await checkLater(tx, doc, magacin_id, l.artikal_id, prior.created_at);
      if (data.existed) await tx.stanjeZaliha.update({ where: { id: current.id }, data: values });
      else await tx.stanjeZaliha.delete({ where: { id: current.id } });
    } else {
      await checkLater(tx, doc, magacin_id, l.artikal_id);
      await tx.stanjeZaliha.upsert({
        where: {
          firma_id_poslovna_godina_id_magacin_id_artikal_id: {
            firma_id: doc.firma_id,
            poslovna_godina_id: doc.poslovna_godina_id,
            magacin_id,
            artikal_id: l.artikal_id,
          },
        },
        create: { ...key, ...values },
        update: values,
      });
    }
    const signed = (v: string) => money(cents(v) * (reverse ? -one : one));
    await tx.prometZaliha.create({
      data: {
        ...ref,
        tip_dokumenta: reverse ? "TRANSFER_REVERSE_" + direction : type,
        datum_prometa: doc.datum,
        smjer: direction,
        kolicina: reverse ? l.kolicina.negated() : l.kolicina,
        jedinicna_nabavna_cijena: l.jedinicna_nabavna_cijena,
        nabavna_vrijednost: reverse ? l.nabavna_vrijednost.negated() : l.nabavna_vrijednost,
        prodajna_cijena_sa_pdv: out ? info.sourceUnit : info.target === "RETAIL" ? l.prodajna_cijena_sa_pdv : "0",
        prodajna_vrijednost: signed(data.gross),
        razlika_u_cijeni: signed(data.margin),
        ukalkulisani_pdv: signed(data.vat),
        prosjecna_cijena_nakon: values.prosjecna_nabavna_cijena,
        kolicina_nakon: values.kolicina,
        created_by: user,
      },
    });
  }
}

export async function stockJournal(
  tx: Db,
  doc: Doc | PopisRobe | OtpisRobe,
  parts: TransferEntry[],
  year: number,
  user: string,
) {
  const pop = "magacin_id" in doc;
  const otp = "razlog" in doc;
  const kind = otp ? "WRITE_OFF" : pop ? "STOCK_COUNT" : "WAREHOUSE_TRANSFER";
  const title =
    (doc.zbirni ? "Zbirni " : "") +
    (otp ? "Otpis robe " : pop ? "Popis robe " : "Prenos robe ") +
    doc.interni_broj;
  if (!parts.length) return null;
  const rows = new Map<string, TransferEntry>();
  for (const part of parts) {
    const key = [part.unit, part.side, part.code, part.amount < zero].join("/");
    const old = rows.get(key);
    rows.set(key, { ...part, amount: (old?.amount ?? zero) + part.amount });
  }
  const type = await tx.vrstaNaloga.findFirst({
    where: { sifra: kind, aktivan: true, ...journalTypeScope(doc.agencija_id, doc.firma_id) },
    orderBy: { sistemska: "desc" },
  });
  if (!type) fail("Nedostaje aktivna vrsta naloga " + (otp ? "OTP." : pop ? "POP." : "PRN."));
  let balance = zero;
  const entries: Prisma.StavkaNalogaUncheckedCreateWithoutNalogInput[] = [];
  for (const row of rows.values()) {
    const account = await inventoryLedgerAccount(tx, doc.firma_id, row.code, doc.datum);
    if (!account || (account.koristi_radnu_jedinicu && !row.unit))
      fail("Provjerite konto i poslovnu jedinicu za " + row.code + ".");
    const debit = row.side === "D";
    balance += debit ? row.amount : -row.amount;
    entries.push({
      konto_id: account.id,
      poslovna_jedinica_id: row.unit,
      duguje: debit ? money(row.amount) : "0",
      potrazuje: debit ? "0" : money(row.amount),
      opis: title,
      broj_dokumenta: doc.interni_broj,
      datum_dokumenta: doc.datum,
      redni_broj: entries.length + 1,
      created_by: user,
      updated_by: user,
    });
  }
  if (balance !== zero) fail("Nalog nije izbalansiran.");
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`journal-number:${doc.firma_id}:${doc.poslovna_godina_id}:${type.id}`}))`;
  const last = await tx.nalog.findFirst({
    where: { ...scope(doc), vrsta_naloga_id: type.id },
    orderBy: { broj: "desc" },
    select: { broj: true },
  });
  const broj = (last?.broj ?? 0) + 1;
  return tx.nalog.create({
    data: {
      ...scope(doc),
      poslovna_jedinica_id: pop
        ? doc.poslovna_jedinica_id
        : doc.izvorna_poslovna_jedinica_id === doc.odredisna_poslovna_jedinica_id
          ? doc.izvorna_poslovna_jedinica_id
          : null,
      vrsta_naloga_id: type.id,
      broj,
      sifra: formatJournalCode(type.prefiks, year, broj),
      datum: doc.datum,
      opis: title,
      status: "POSTED",
      proknjizen_at: new Date(),
      proknjizen_by: user,
      source_type: kind,
      source_module: otp
        ? doc.zbirni
          ? "agencija.zavrsni-racun.otpis"
          : "agencija.robno.otpis"
        : pop
          ? doc.zbirni
            ? "agencija.zavrsni-racun.popis"
            : "agencija.robno.popis"
          : doc.zbirni
            ? "agencija.zavrsni-racun.prenos"
            : "agencija.robno.prenos",
      izvorni_dokument_id: doc.id,
      kreirao_korisnik_id: user,
      created_by: user,
      updated_by: user,
      stavke: { create: entries },
    },
  });
}

async function lockItem(tx: Db, doc: Doc, l: StavkaPrenosaRobe) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`stock:${doc.firma_id}:${doc.poslovna_godina_id}:${l.artikal_id}`}))`;
  await tx.$queryRaw`SELECT id FROM stanja_zaliha WHERE firma_id=${doc.firma_id}::uuid AND poslovna_godina_id=${doc.poslovna_godina_id}::uuid AND artikal_id=${l.artikal_id}::uuid AND magacin_id IN (${doc.izvorni_magacin_id}::uuid,${doc.odredisni_magacin_id}::uuid) ORDER BY id FOR UPDATE`;
}

export async function postTransfer(
  tx: Db,
  doc: Doc,
  payer: boolean,
  negative: boolean,
  user: string,
  year: number,
) {
  if (doc.status !== "DRAFT" || doc.nalog_id || doc.snimak) fail("nije_nacrt");
  const form = doc.zbirni as FinancialTransfer | null;
  const src = doc.izvorni_magacin,
    dst = doc.odredisni_magacin;
  const settings = await transferSettings(tx, doc.firma_id, doc.datum);
  const codes = settings.map((s) => s.sifra_konta ?? "");
  const [retail, wholesale, margin, vat] = codes;
  const end = (m: Magacin | null, isRetail: boolean) => ({
    mp: isRetail,
    code: m?.konto_prenosa || (isRetail ? retail : wholesale),
    unit: m?.poslovna_jedinica_id ?? null,
  });
  const from = end(src, src ? mp(src) : form?.smjer === "MP_VP");
  const to = end(dst, dst ? mp(dst) : form?.smjer === "VP_MP");
  const usingMp = from.mp || to.mp;
  const checked = [...new Set([from.code, to.code])];
  if (usingMp) checked.push(margin, ...(payer ? [vat] : []));
  if (
    (from.mp !== to.mp && from.code === to.code) ||
    new Set(checked).size !== checked.length ||
    checked.some((code) => !code.startsWith("13")) ||
    settings.some(
      (r, i) => checked.includes(codes[i]) && r.smjer !== inventoryTransferPostingFields[i].defaultDirection,
    )
  )
    fail("Provjerite konta robe, razlike u cijeni i ukalkulisanog PDV-a.");
  const parts: TransferEntry[] = [];
  let total = zero;
  if (form) {
    if (doc.stavke.length || (!payer && form.stope.some((r) => r.stopa !== 0)))
      fail("Provjerite PDV status i iznose po stopama.");
    const value = financialValue(form);
    total = value.cost;
    parts.push(...transferEntries(from, to, value, value, margin, vat));
  } else {
    if (!src || !dst || !doc.stavke.length) fail("Dodajte artikle za prenos.");
    if (
      src.poslovna_jedinica_id !== doc.izvorna_poslovna_jedinica_id ||
      dst.poslovna_jedinica_id !== doc.odredisna_poslovna_jedinica_id
    )
      fail("Promijenjena je poslovna jedinica magacina. Ponovo sačuvajte zaglavlje.");
    for (const l of doc.stavke) {
      await lockItem(tx, doc, l);
      const data = await prepareLine(
        tx,
        doc,
        l.artikal_id,
        decimalToScaled(l.kolicina, 3),
        transferPrice(l, to.mp),
        payer,
        negative,
      );
      if (
        !isDeepStrictEqual(data.obracun, l.obracun) ||
        !l.prodajna_cijena_sa_pdv.eq(data.prodajna_cijena_sa_pdv) ||
        !l.nabavna_vrijednost.eq(data.nabavna_vrijednost) ||
        !l.prodajna_vrijednost.eq(data.prodajna_vrijednost)
      )
        fail("Promijenjeno je stanje, cijena ili stopa artikla. Osvježite stavke i provjerite prenos.");
      const cost = cents(data.nabavna_vrijednost);
      const value = (leg: Leg) => ({
        cost,
        gross: cents(leg.gross),
        margin: cents(leg.margin),
        vat: cents(leg.vat),
      });
      parts.push(...transferEntries(from, to, value(data.obracun.out), value(data.obracun.incoming), margin, vat));
      total += cost;
      await move(tx, doc, l, data.obracun, user, false);
    }
  }
  const j = await stockJournal(tx, doc, parts, year, user);
  return tx.prenosRobe.update({
    where: { id: doc.id, status: "DRAFT", is_deleted: false },
    data: {
      status: "POSTED",
      nalog_id: j?.id,
      ukupna_nabavna_vrijednost: money(total),
      snimak: { from, to, margin, vat, payer, journal: j?.id ?? null },
      posted_at: new Date(),
      posted_by: user,
      updated_by: user,
    },
  });
}

export async function removeTransfer(tx: Db, doc: Doc, user: string, reason: string) {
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
    if (!doc.snimak || (doc.snimak as { journal: string | null }).journal !== doc.nalog_id)
      fail("Nedostaje snimak prenosa ili je izmijenjena veza sa nalogom.");
    if (doc.nalog_id) {
      const id = doc.nalog_id;
      const owner = { agencija_id: doc.agencija_id, firma_id: doc.firma_id };
      if (
        !(await tx.nalog.findFirst({
          where: {
            ...scope(doc),
            id,
            source_type: "WAREHOUSE_TRANSFER",
            izvorni_dokument_id: doc.id,
            datum: doc.datum,
            is_deleted: false,
            status: "POSTED",
          },
        }))
      )
        fail("Provjerite povezani nalog PRN.");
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
        fail("Stavke naloga su već zatvorene ili prenesene.");
      await tx.nalog.update({ where: { id }, data: deleted });
    }
    if (!doc.zbirni && !doc.stavke.length) fail("Nedostaju stavke prenosa.");
    for (const l of doc.stavke) {
      if (!l.obracun) fail("Nedostaje snimak stanja.");
      await lockItem(tx, doc, l);
      await move(tx, doc, l, l.obracun as Snapshot, user, true);
    }
  } else if (doc.status !== "DRAFT" || doc.nalog_id) fail("nije_nacrt");
  return tx.prenosRobe.update({ where: { id: doc.id, is_deleted: false }, data: deleted });
}
