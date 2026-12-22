import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { periodFields, periodState, podgoricaBusinessDate, relevantPeriod } from "./subscription-policy";

// Enable only after the agreements of existing tenants have been reconciled (step 12).
import { accountingChecksEnabled, moduleDenied } from "./module-access";
import { type ModuleCode, moduleNames } from "./module-policy";
export { accountingChecksEnabled };

export async function accountingPeriod(db: Prisma.TransactionClient, agency: string) {
  const day = podgoricaBusinessDate();
  const current = await relevantPeriod(day, (period, orderBy) => db.agencijaPretplata.findFirst({
    where: { agencija_id: agency, ...period }, orderBy, select: { ...periodFields, paket_id: true }
  }));
  return { state: periodState(current?.paket_id ? current : null, day, "ACCOUNTING"), current } as const;
}

export async function accountingRestriction(db: Prisma.TransactionClient, agency: string): Promise<string | null> {
  if (!accountingChecksEnabled()) return null;
  const { state, current } = await accountingPeriod(db, agency);
  return accountingReason(state, current);
}

export function accountingReason(state: ReturnType<typeof periodState>, current: Parameters<typeof periodState>[0]) {
  const date = (value: Date) => value.toLocaleDateString("sr-Latn-ME", { timeZone: "UTC" });
  switch (state) {
    case "ACTIVE": return null;
    case "EXPIRED": return "Pretplata za knjigovodstvo istekla je " + date(current!.istice_at!);
    case "NOT_STARTED": return "Pretplata za knjigovodstvo počinje " + date(current!.pocinje_at);
    case "READ_ONLY": return "Administrator je ograničio knjigovodstvo na pregled.";
    default: return "Nema potvrđene aktivne pretplate za knjigovodstvo.";
  }
}

export class AccountingReadOnly extends Error {
  constructor(reason: string) { super("Samo pregled. " + reason); }
}

export async function requireAccountingAgency(db: Prisma.TransactionClient, agency: string, company: string | null = null, ...codes: ModuleCode[]) {
  if (!accountingChecksEnabled()) return;
  const disabled = await moduleDenied(db, agency, company, codes);
  if (codes.length && !disabled) return;
  const reason = await accountingRestriction(db, agency);
  if (reason) throw new AccountingReadOnly(reason);
  if (disabled) throw new AccountingReadOnly(moduleNames[disabled] + " nije uključeno u ugovorene usluge.");
}

// Workers have no cookie. Recheck ownership and activation for each company, even
// when a queue was populated yesterday or an agency owns several companies.
export async function companyCanWrite(db: Prisma.TransactionClient, agency: string, company: string, code?: ModuleCode) {
  if (!accountingChecksEnabled()) return true;
  return !!await db.firma.findFirst({
    where: { id: company, agencija_id: agency, aktivan: true, is_deleted: false,
      agencija: { aktivan: true, is_deleted: false, is_fiscal_direct_container: false } },
    select: { id: true }
  }) && !(code ? await moduleDenied(db, agency, company, [code]) : await accountingRestriction(db, agency));
}

// Skip paused companies before filling a batch. Otherwise their untouched rows
// would occupy every slot on every retry. Workers check again at execution time.
export type CompanyJob = { id: string; agencija_id: string; firma_id: string; archive?: boolean };
export async function accountingJobs(db: Prisma.TransactionClient, size: number,
  page: (offset: number, limit: number) => Promise<CompanyJob[]>, code?: ModuleCode,
  eligible?: (row: CompanyJob) => Promise<boolean>) {
  const jobs: CompanyJob[] = [];
  const allowed = new Map<string, boolean>();
  for (let offset = 0; jobs.length < size; offset += size) {
    const rows = await page(offset, size);
    if (!accountingChecksEnabled()) return rows;
    for (const row of rows) {
      const key = row.agencija_id + "/" + row.firma_id + "/" + row.archive;
      if (!allowed.has(key)) {
        const ok = eligible ? await eligible(row) : true;
        allowed.set(key, ok && await companyCanWrite(db, row.agencija_id, row.firma_id, code));
      }
      if (allowed.get(key)) jobs.push(row);
      if (jobs.length === size) break;
    }
    if (rows.length < size) break;
  }
  return jobs;
}

const reads = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"]);
// Only the sales services use this set. Accounting writes inside a fiscal flow
// (journals, KIF, batches, accounts) still pass through the accounting check.
const sales = new Set([
  "FiskalniIzlazniRacun", "StavkaIzlazneFakture", "FiskalniIzlazniRacunPorez", "SalesDocumentPayment",
  "FiscalizationAttempt", "StanjeZaliha", "PrometZaliha", "Komitent", "FirmaKomitent",
  "Firma", "FirmaBankovniRacun", "PartnerBankAccount", "KomitentZiroRacun", "Magacin",
  "Artikal", "GrupaArtikla", "CijenaArtikla", "PosSmjena", "PosRegister", "PosPodesavanje",
  "FiskalnaDostava", "FiskalniKontakt"
]);

function technical(model: string, operation: string, args: unknown) {
  if (operation === "create" && ["AuditLog", "AktivnostDogadjaj"].includes(model)) return true;
  if (model === "DokumentaOneDrive" && operation === "updateMany") {
    return Object.keys((args as { data: object }).data).join() === "refresh_token";
  }
  if (model !== "Korisnik" || operation !== "update") return false;
  const keys = Object.keys((args as { data?: object }).data ?? {});
  return keys.length > 0 && keys.every(k => ["tema_paleta", "tema_rezim", "zadnja_prijava_at"].includes(k));
}

// Recheck document writes against the actual company, including a single-ID
// update from a form opened before the end of an add-on. Child rows and raw
// operations use the owning service's scope and its transaction checks.
const documentModules: Partial<Record<Prisma.ModelName, ModuleCode>> = {
  FirmaKonto: "NALOZI", FirmaPodrazumijevanoKonto: "NALOZI",
  Nalog: "NALOZI", ZatvaranjeStavki: "NALOZI", PrenosOtvorenihStavki: "NALOZI",
  KifEntry: "IZLAZNI_RACUNI", KifBook: "IZLAZNI_RACUNI", PosKifBatch: "IZLAZNI_RACUNI",
  KufEntry: "ULAZNI_RACUNI", KufBook: "ULAZNI_RACUNI",
  BankStatement: "IZVODI", BankStatementAccountSetting: "IZVODI", BankPostingRule: "IZVODI",
  PdvPrijava: "PDV", PdvPodesavanja: "PDV", Virman: "VIRMANI", PutniNalog: "PUTNI_NALOZI",
  PrimljeniDokument: "DOKUMENTACIJA", IrmsPrijava: "IRMS", IrmsSinhronizacija: "IRMS",
  FinansijskiIzvjestajArhiva: "ZAVRSNI_RACUN", FinansijskiIzvjestajKorekcija: "ZAVRSNI_RACUN",
  OsnovnoSredstvo: "OSNOVNA_SREDSTVA", OsObracun: "OSNOVNA_SREDSTVA", OsPromjena: "OSNOVNA_SREDSTVA",
  PlateRadnik: "PLATE", PlateObracun: "PLATE", UgovorORadu: "PLATE", OtkazORadu: "PLATE",
  Magacin: "ROBNO", Artikal: "ROBNO", GrupaArtikla: "ROBNO", CijenaArtikla: "ROBNO",
  Kalkulacija: "ROBNO", StanjeZaliha: "ROBNO", PrometZaliha: "ROBNO", PrenosRobe: "ROBNO",
  PopisRobe: "ROBNO", OtpisRobe: "ROBNO", PovratDobavljacu: "ROBNO", NivelacijaCijena: "ROBNO"
};

type CompanyRow = { firma_id?: string };
async function documentCompanies(base: PrismaClient, model: Prisma.ModelName, args: unknown) {
  const { where, data, create } = args as {
    where?: CompanyRow & { id?: string }; data?: CompanyRow | CompanyRow[]; create?: CompanyRow
  };
  const ids = new Set<string>();
  for (const row of [where, create, ...(Array.isArray(data) ? data : [data])]) {
    if (typeof row?.firma_id === "string") ids.add(row.firma_id);
  }
  if (typeof where?.id === "string" && !where.firma_id) {
    const delegate = (model[0].toLowerCase() + model.slice(1)) as Uncapitalize<Prisma.ModelName>;
    const table = base[delegate] as typeof base.nalog;
    const record = await table.findUnique({ where: { id: where.id }, select: { firma_id: true } });
    if (record?.firma_id) ids.add(record.firma_id);
  }
  return ids;
}

type Actor = { agency: string } | { platform: true } | null;

// Use a fresh committed read even inside a long-running interactive transaction.
// Never cache the subscription in the session or infer the actor from posted IDs.
export function protectAccountingWrites(base: PrismaClient, actor: () => Promise<Actor>, fiscal = false) {
  if (!accountingChecksEnabled()) return base;
  async function check(model?: Prisma.ModelName, args?: unknown) {
    const owner = await actor();
    if (!owner) throw new AccountingReadOnly("Nedostaje kontekst agencije.");
    if (!("agency" in owner)) return;
    const code = model && documentModules[model];
    if (model && code) {
      const companies = await documentCompanies(base, model, args);
      if (companies.size) {
        for (const company of companies) {
          await requireAccountingAgency(base, owner.agency, company, code);
        }
        return;
      }
    }
    await requireAccountingAgency(base, owner.agency);
  }
  return base.$extends({ name: "accounting-write-access", query: {
    async $allOperations({ model, operation, args, query }) {
      if (model) {
        if (!reads.has(operation) && !technical(model, operation, args) && !(fiscal && sales.has(model))) await check(model as Prisma.ModelName, args);
      } else {
        // Includes DML with RETURNING via $queryRaw. Plain reads and advisory locks remain available.
        const first = Array.isArray(args) ? args[0] : args;
        const sql = typeof first === "string" ? first : first?.sql ?? first?.text ?? first?.strings?.join("?") ?? "";
        if (!/^\s*(?:SELECT|WITH)\b/i.test(sql) || /\b(?:INSERT\s+INTO|UPDATE\s+["\w.]+\s+(?:\w+\s+)?SET|DELETE\s+FROM|TRUNCATE)\b/i.test(sql)) await check();
      }
      return query(args);
    }
  } }) as unknown as PrismaClient;
}
