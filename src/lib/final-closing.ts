import "server-only";
import { autoClosing, checkClosingPeriod, hasNextOpening, type ClosingScope } from "./closing-guards";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { activeScheme, type Db } from "./posting-schemes";
import { planIdFor, postingAccount } from "./chart-period";
import { closingAccounts, closingEnabled, closingFields } from "./closing-accounts";
import { calculateClosing, type ClosingLine } from "./closing-calculation";
import { decimal } from "./chart-allocation";
import { journalTypeScope } from "./journal-type-scope";
import { formatJournalCode } from "./journals";

export const closingErrors: Record<string, string> = {
  zr_porez: "Unesite ukupan porez na dobit sa najviše dvije decimale. Ako nema poreza, unesite 0. Već knjiženi porez mora se slagati sa unosom.",
  zr_iznos: "Iznos je izvan dozvoljenog raspona.",
  zr_postoji: "Završni nalog već postoji. Prije ispravke otvorite postojeći nalog.",
  zr_promjena: "Promijenjen je promet, nacrt ili šema. Pregledajte novi obračun.",
  zr_plan: "Provjerite plan i različita analitička konta u šemi zaključnih knjiženja.",
  zr_rucno: "Pronađeno je ranije knjiženje prenosa, klase 7 ili poreza. Provjerite salda prije automatskog zatvaranja.",
  zr_ps: "Početno stanje naredne godine već postoji. Prvo provjerite prenos.",
  zr_kontekst: "Provjerite izabranu firmu i godinu.",
  pdv_period_zakljucan: "PDV period je zaključan.",
  nalog_nebalansiran: "Provjerite ravnotežu glavne knjige i salda klasa 0–4.",
  stavke_obavezne: "Nema salda za zatvaranje.",
  godina_zakljucena: "Poslovna godina je zaključana.",
  konto_nevalidno: "Provjerite dostupnost i analitiku konta u kontnom planu firme.",
  nalog_obavezno: "Provjerite vrstu naloga Završni račun.",
};

export async function closingMode(tx: Db, firm: string, date: Date) {
  const plan = await planIdFor(tx, date);
  const scheme = await activeScheme(tx, firm, plan);
  return { plan, enabled: closingEnabled(plan, scheme), accounts: closingAccounts(scheme) };
}

type Balance = {
  code: string; plan: number; partner: string | null; unit: string | null;
  saldo: bigint; currentCredit: bigint;
};

export async function closingPreview(tx: Db, scope: ClosingScope) {
  const { companyId, agencyId, yearId } = scope;
  const year = await tx.poslovnaGodina.findFirst({
    where: { id: yearId, firma_id: companyId, firma: { agencija_id: agencyId, aktivan: true, is_deleted: false } },
    select: { godina: true, datum_do: true, zakljucena: true },
  });
  if (!year) throw Error("zr_kontekst");
  const { plan, enabled, accounts: a } = await closingMode(tx, companyId, year.datum_do);
  if (!enabled || closingFields.some(([key,,,prefix]) => !a[key]?.startsWith(prefix)) ||
      new Set(Object.values(a)).size !== closingFields.length) throw Error("zr_plan");

  const owner = { firma_id: companyId, poslovna_godina_id: yearId, firma: { agencija_id: agencyId } };
  const existing = await tx.nalog.findMany({
    where: { ...owner, is_deleted: false, OR: [{ vrsta_naloga: { sifra: "FINAL_ACCOUNT" } }, { source_type: "FINAL_ACCOUNT" }] },
    select: { id: true, sifra: true, status: true, updated_at: true, source_sync_status: true,
      stavke: { where: { firma_konto: { firma_id: companyId, sifra: a.tax } }, select: { potrazuje: true } } },
  });
  if (existing.length > 1) throw Error("zr_postoji");
  const current = existing[0];
  const previousTax = current?.stavke.reduce((total, line) => total + line.potrazuje.mul(100).toNumber(), 0) ?? 0;

  // Keep mandatory subledgers on each closing line. Aggregate in PostgreSQL
  // so memory depends on the number of balances, not on all invoices in a year.
  const rows = await tx.$queryRaw<Balance[]>`
    SELECT k.sifra AS code, k.plan_id AS plan,
      CASE WHEN k.analitika_obavezna THEN s.komitent_id END AS partner,
      CASE WHEN k.koristi_radnu_jedinicu THEN s.poslovna_jedinica_id END AS unit,
      (SUM(s.duguje - s.potrazuje) * 100)::bigint AS saldo,
      (SUM(CASE WHEN v.sifra='OPENING_BALANCE' THEN 0 ELSE s.potrazuje END) * 100)::bigint AS "currentCredit"
    FROM stavke_naloga s JOIN nalozi n ON n.id=s.nalog_id
    JOIN firme f ON f.id=n.firma_id AND f.agencija_id=${agencyId}::uuid
    JOIN vrste_naloga v ON v.id=n.vrsta_naloga_id
    JOIN firma_konta k ON k.id=s.konto_id AND k.firma_id=n.firma_id
    WHERE n.firma_id=${companyId}::uuid AND n.poslovna_godina_id=${yearId}::uuid
      AND (n.agencija_id=f.agencija_id OR n.agencija_id IS NULL)
      AND n.status='POSTED' AND NOT n.is_deleted AND v.sifra <> 'FINAL_ACCOUNT'
      AND k.sifra ~ '^[0-7]'
    GROUP BY 1,2,3,4 ORDER BY 1,2,3,4`;
  const sources: ClosingLine[] = [];
  let income = 0, expenses = 0, bookedTax = 0, payableCredit = 0, opening = BigInt(0);
  for (const row of rows) {
    const { code, partner, unit } = row;
    if (code === a.payable) payableCredit = Number(row.currentCredit);
    if (/^[0-4]/.test(code)) { opening += row.saldo; continue; }
    if (!row.saldo) continue;
    if (row.plan !== plan) throw Error("zr_plan");
    const cents = Number(row.saldo);
    if (!Number.isSafeInteger(cents)) throw Error("zr_iznos");
    if (code === a.tax) { bookedTax = cents; continue; }
    if (code === a.expense || code === a.income || code.startsWith("7")) throw Error("zr_rucno");
    if (code.startsWith("5")) expenses += cents;
    else income -= cents;
    sources.push({ code, partner, unit, cents, description: "Zatvaranje salda " + code });
  }
  if (bookedTax < 0 || bookedTax !== payableCredit) throw Error("zr_rucno");
  if (![income, expenses, bookedTax].every(Number.isSafeInteger)) throw Error("zr_iznos");
  if (opening !== BigInt(income) - BigInt(expenses) - BigInt(bookedTax)) throw Error("nalog_nebalansiran");
  const data = { accounts: a, sources, income, expenses, bookedTax };
  const revision = createHash("sha256").update(JSON.stringify([scope, year, plan, data, current?.id, current?.updated_at])).digest("hex");
  return { ...data, plan, year, current, previousTax, revision };
}

export async function saveClosing(tx: Db, scope: ClosingScope, user: string, tax: number, revision: string, draft: string) {
  const { companyId, yearId, agencyId } = scope;
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${yearId}::uuid AND firma_id=${companyId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM kontni_planovi ORDER BY id FOR SHARE`;
  const preview = await closingPreview(tx, scope);
  const { year, current, plan } = preview;
  if (year.zakljucena) throw Error("godina_zakljucena");
  if ((current?.id ?? "") !== draft || (current && (current.status !== "DRAFT" || current.source_sync_status !== autoClosing)))
    throw Error("zr_postoji");
  if (preview.revision !== revision) throw Error("zr_promjena");
  if (await hasNextOpening(tx, scope, year.godina)) throw Error("zr_ps");
  await checkClosingPeriod(tx, companyId, year.datum_do);
  const calculation = calculateClosing(preview, tax);
  if (!calculation.lines.length) throw Error("stavke_obavezne");
  const types = await tx.vrstaNaloga.findMany({
    where: { ...journalTypeScope(agencyId, companyId), sifra: "FINAL_ACCOUNT", aktivan: true }, take: 2,
  });
  if (types.length !== 1) throw Error("nalog_obavezno");
  const owner = { firma_id: companyId, poslovna_godina_id: yearId, agencija_id: agencyId };
  const accounts = new Map<string, NonNullable<Awaited<ReturnType<typeof postingAccount>>>>();
  const lines: Prisma.StavkaNalogaCreateManyNalogInput[] = [];
  for (const line of calculation.lines) {
    const account = accounts.get(line.code) ?? await postingAccount(tx, companyId, line.code, plan);
    if (!account || (account.analitika_obavezna && !line.partner) || (account.koristi_radnu_jedinicu && !line.unit))
      throw Error("konto_nevalidno");
    accounts.set(line.code, account);
    lines.push({
      konto_id: account.id, komitent_id: line.partner, poslovna_jedinica_id: line.unit,
      duguje: decimal(Math.max(line.cents, 0)), potrazuje: decimal(Math.max(-line.cents, 0)),
      opis: line.description, redni_broj: lines.length + 1, created_by: user, updated_by: user,
    });
  }
  const data = { datum: year.datum_do, opis: "Zaključna knjiženja za " + year.godina + ". godinu",
    updated_by: user, source_type: "FINAL_ACCOUNT", source_module: "zavrsni_racun", source_sync_status: autoClosing };
  const select = { id: true, sifra: true, status: true };
  if (current) {
    const journal = await tx.nalog.update({
      where: { ...owner, id: current.id, status: "DRAFT", is_deleted: false, updated_at: current.updated_at,
        vrsta_naloga_id: types[0].id, source_type: "FINAL_ACCOUNT" },
      data: { ...data, stavke: { deleteMany: {}, createMany: { data: lines } } }, select,
    });
    return { journal, calculation, previousTax: preview.previousTax };
  }
  const last = await tx.nalog.aggregate({ where: { firma_id: companyId, poslovna_godina_id: yearId,
    vrsta_naloga_id: types[0].id }, _max: { broj: true } });
  const broj = (last._max.broj ?? 0) + 1;
  const journal = await tx.nalog.create({ data: {
    ...owner, ...data, broj, sifra: formatJournalCode(types[0].prefiks, year.godina, broj),
    vrsta_naloga_id: types[0].id, status: "DRAFT", created_by: user, kreirao_korisnik_id: user,
    stavke: { createMany: { data: lines } },
  }, select });
  return { journal, calculation, previousTax: null };
}

// Called with year and draft locked. Recalculate using the actual ledger, not
// client-supplied amounts or the revision from the preview screen.
export async function verifyClosingDraft(tx: Db, scope: ClosingScope, id: string, date: Date, lines: {
  redni_broj: number; firma_konto: { sifra: string; plan_id: number };
  komitent_id: string | null; poslovna_jedinica_id: string | null;
  duguje: Prisma.Decimal; potrazuje: Prisma.Decimal;
}[]) {
  try {
    const preview = await closingPreview(tx, scope);
    if (preview.current?.id !== id || +date !== +preview.year.datum_do) return "zr_promjena";
    if (await hasNextOpening(tx, scope, preview.year.godina)) return "zr_ps";
    const expected = calculateClosing(preview, preview.previousTax).lines;
    if (lines.length !== expected.length || lines.some(row => {
      const line = expected[row.redni_broj - 1];
      return !line || line.code !== row.firma_konto.sifra || row.firma_konto.plan_id !== preview.plan ||
        row.komitent_id !== line.partner || row.poslovna_jedinica_id !== line.unit ||
        !row.duguje.equals(decimal(Math.max(0, line.cents))) || !row.potrazuje.equals(decimal(Math.max(0, -line.cents)));
    })) return "zr_promjena";
    return null;
  } catch (error) {
    if (error instanceof Error && Object.hasOwn(closingErrors, error.message)) return "zr_promjena";
    throw error;
  }
}
