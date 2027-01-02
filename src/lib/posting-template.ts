import { isTapeBook, tapeRules } from "./kif-pazar";
import { activeScheme, filterDefaults, journal, schemeDefaults, taxRates, type Period } from "./posting-schemes";
import { invoicePostingFields, invoicePostingForeignTotalField } from "./account-plan";
import { managedPdvPostingFields, historicalAdvancePrefix, shortagePrefix } from "./pdv";
import { bankSlots, books, categories, payrollGroups } from "./scheme-catalog";
import { managedPayrollComponents } from "./payroll-posting";
import { creditKey } from "./payroll-liabilities";
import { planIdFor, workPlanId, postingAccount } from "@/lib/chart-period";
import { journalTypeScope } from "./journal-type-scope";
import "server-only";
import type { Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient;

/** Only settings may cross this boundary, never documents, account IDs or access rights. */
export async function companyPostingTemplate(db: Db, companyId: string) {
  const company = await db.firma.findFirst({
    where: { id: companyId, aktivan: true, is_deleted: false, agencija: { aktivan: true, is_deleted: false } },
    select: { agencija_id: true, agencija: { select: { knjizenjeTemplate: { select: { firma: { select: { id: true, naziv: true, agencija_id: true, aktivan: true, is_deleted: true } } } } } } }
  });
  const source = company?.agencija?.knjizenjeTemplate?.firma;
  return source && source.id !== companyId && source.agencija_id === company?.agencija_id && source.aktivan && !source.is_deleted ? source : null;
}

const defaultKey = (row: { namjena: string; dokument_tip: string; podvrsta: string; pdv_stopa_sifra: string }) =>
  JSON.stringify([row.namjena, row.dokument_tip, row.podvrsta, row.pdv_stopa_sifra]);

/** Local rows (including deliberately empty/disabled choices) win by their full business key. */
export async function effectiveDefaultAccounts<T extends Prisma.FirmaPodrazumijevanoKontoFindManyArgs>(db: Db, args: Prisma.SelectSubset<T, Prisma.FirmaPodrazumijevanoKontoFindManyArgs>, period?:Period, retail=false): Promise<Prisma.FirmaPodrazumijevanoKontoGetPayload<T>[]> {
  const target=args.where?.firma_id;
  if(typeof target==="string"){
    const s=await activeScheme(db,target,period);
    if(s){
      const rows=filterDefaults(schemeDefaults(s,target,await taxRates(db,s),retail),args.where!);
      const imports=rows.filter(r=>r.namjena.startsWith("IMPORT_"));
      if(imports.length){
        const legacy=await db.firmaPodrazumijevanoKonto.findMany({where:{firma_id:target,dokument_tip:"GENERAL",podvrsta:"GENERAL",pdv_stopa_sifra:"GENERAL",namjena:{in:imports.map(r=>r.namjena)},komitent_id:{not:null}}});
        const ids=imports.map(r=>s.get("@partner."+r.namjena)||(!s.byKey.has("@partner."+r.namjena)&&legacy.find(l=>l.namjena===r.namjena)?.komitent_id)||null);
        const allowed=await db.firmaKomitent.findMany({where:{firma_id:target,aktivan:true,komitent_id:{in:ids.filter((id):id is string=>!!id)},komitent:{aktivan:true,OR:[
          {scope:"GLOBAL"},{scope:"AGENCY",agencija_id:s.agency},{scope:"COMPANY",agencija_id:s.agency,firma_id:target}
        ]}},select:{komitent_id:true}});
        imports.forEach((r,i)=>{r.komitent_id=allowed.find(a=>a.komitent_id===ids[i])?.komitent_id??null;});
      }
      return rows as unknown as Prisma.FirmaPodrazumijevanoKontoGetPayload<T>[];
    }
  }
  const local = await db.firmaPodrazumijevanoKonto.findMany(args);
  const companyId = args.where?.firma_id;
  if (typeof companyId !== "string") return local;
  const source = await companyPostingTemplate(db, companyId);
  if (!source) return local;
  // Full keys must be read even when a caller selects just account code/name.
  const baseArgs: Prisma.FirmaPodrazumijevanoKontoFindManyArgs = args;
  const query: Prisma.FirmaPodrazumijevanoKontoFindManyArgs = { ...baseArgs, select: baseArgs.select ? { ...baseArgs.select, namjena: true, dokument_tip: true, podvrsta: true, pdv_stopa_sifra: true, komitent_id: true } : undefined };
  const [own, inherited] = await Promise.all([
    db.firmaPodrazumijevanoKonto.findMany(query),
    db.firmaPodrazumijevanoKonto.findMany({ ...query, where: { ...baseArgs.where, firma_id: source.id } })
  ]);
  const rows = new Map(own.map(row => [defaultKey(row), row]));
  for (const row of inherited) {
    if (rows.has(defaultKey(row))) continue;
    if (row.komitent_id && !await db.komitent.findFirst({ where: { id: row.komitent_id, OR: [{ scope: "GLOBAL" }, { scope: "AGENCY", agencija_id: source.agencija_id }, { scope: "COMPANY", agencija_id: source.agencija_id, firma_id: companyId }] }, select: { id: true } })) continue;
    rows.set(defaultKey(row), { ...row, firma_id: companyId });
  }
  return [...rows.values()] as unknown as Prisma.FirmaPodrazumijevanoKontoGetPayload<T>[];
}
export async function effectiveDefaultAccount<T extends Prisma.FirmaPodrazumijevanoKontoFindManyArgs>(db: Db, args: Prisma.SelectSubset<T, Prisma.FirmaPodrazumijevanoKontoFindManyArgs>, period?:Period, retail=false) {
  return (await effectiveDefaultAccounts(db, args,period,retail))[0] ?? null;
}

export async function templateJournalType(db: Db, id: string | null, agencyId: string, companyId: string) {
  if (!id) return null;
  const scope = journalTypeScope(agencyId, companyId);
  const local = await db.vrstaNaloga.findFirst({ where: { id, aktivan: true, ...scope } });
  if (local) return local;
  // Only the approved template can supply a prefix. Never return its private type.
  const template = await companyPostingTemplate(db, companyId);
  if (!template || template.agencija_id !== agencyId) return null;
  const source = await db.vrstaNaloga.findFirst({
    where: { id, aktivan: true, sistemska: false, firma_id: template.id, agencija_id: null },
    select: { prefiks: true }
  });
  if (!source?.prefiks) return null;
  return db.vrstaNaloga.findFirst({ where: { aktivan: true, prefiks: source.prefiks, ...scope }, orderBy: { sifra: "asc" } });
}

/** Resolve inherited account codes in the TARGET chart; never return a template account ID. */
export async function templateAccount(db: Db, companyId: string, code?: string | null, materialize = false, period?: Period) {
  if (!code) return null;
  return postingAccount(db, companyId, code, period ?? await workPlanId(db), materialize);
}

export async function effectiveInvoiceType(db: Db, companyId: string, typeId: string, period?:Period) {
  const own = await db.racunVrsta.findFirst({ where: { id: typeId, firma_id: companyId }, include: { kontiranjePravila: { orderBy: { redosljed: "asc" } } } });
  if (!own) return null;
  const s=await activeScheme(db,companyId,period);
  if (isTapeBook(own)) {
    const kind = s ? await journal(db, s, "KIF") : await db.vrstaNaloga.findFirst({
      where: { sistemska: true, aktivan: true, firma_id: null, agencija_id: null, sifra: "OUTGOING_INVOICE" }
    });
    const rules = tapeRules.map((rule, i) => ({
      ...rule, id: own.id + rule.polje_sifra, racun_vrsta_id: own.id, konto_izvor: "FIXED",
      pdv_stopa_sifra: null, redosljed: i + 1, aktivno: true, created_by: null,
      updated_by: null, created_at: own.created_at, updated_at: own.updated_at
    }));
    return { ...own, managed: true, vrsta_naloga_id: kind?.id ?? null, kontiranjePravila: rules, inherited: false, templateName: null };
  }
  const kif=own.dokument_tip==="KIF";
  if(s && (kif?own.sifra==="KIF":books.includes(own.sifra))){
    const prefix=kif?"KIF":"KUF."+own.sifra;
    const kind=await journal(db,s,prefix);
    const rates=await taxRates(db,s);
    const fields=invoicePostingFields(own.dokument_tip,rates);
    const rules=fields.map(f=>{
      const rate=String(Number(rates.find(r=>r.sifra===f.vatRateCode)?.procenat));
      const code=f.code==="UKUPAN_IZNOS"?s.get(prefix+".total"):
        f.code.startsWith("PDV_")?s.get("VAT."+(kif?"out.":"in.")+rate):kif?s.get("KIF."+rate):null;
      return {id:own.id+f.code,racun_vrsta_id:own.id,polje_sifra:f.code,polje_naziv:f.label,
        smjer:f.direction,konto_izvor:f.accountSource,sifra_konta:code,pdv_stopa_sifra:f.vatRateCode,
        redosljed:f.order,aktivno:true,created_by:null,updated_by:null,created_at:own.created_at,updated_at:own.updated_at};
    });
    rules.push({...rules[0],polje_sifra:invoicePostingForeignTotalField,polje_naziv:"Ino partner",
      sifra_konta:s.get(prefix+".foreign"),redosljed:11});
    return {...own,managed:true,vrsta_naloga_id:kind?.id??null,kontiranjePravila:rules,inherited:true,templateName:null};
  }
  const source = await companyPostingTemplate(db, companyId);
  const inherited = source ? await db.racunVrsta.findFirst({ where: { firma_id: source.id, agencija_id: own.agencija_id, dokument_tip: own.dokument_tip, sifra: own.sifra, aktivna: true }, include: { kontiranjePravila: { orderBy: { redosljed: "asc" } } } }) : null;
  const rules = new Map(own.kontiranjePravila.map(row => [row.polje_sifra, row]));
  for (const row of inherited?.kontiranjePravila ?? []) if (!rules.has(row.polje_sifra)) rules.set(row.polje_sifra, row);
  const kind = own.vrsta_naloga_id ? null : await templateJournalType(db, inherited?.vrsta_naloga_id ?? null, own.agencija_id, companyId);
  return { ...own, managed:false, vrsta_naloga_id: own.vrsta_naloga_id ?? kind?.id ?? null,
    kontiranjePravila: [...rules.values()].filter(row => row.aktivno), inherited: Boolean(inherited), templateName: source?.naziv ?? null };
}

export async function effectivePayrollSettings(db: Db, companyId: string, yearId: string, category: string, materialize = false, date?: Date) {
  const include = { vrsta_naloga: true, pravila: { include: { duguje_konto: true, potrazuje_konto: true }, orderBy: { redosljed: "asc" as const } } };
  const own = await db.plateKontiranjePodesavanje.findUnique({ where: { firma_id_poslovna_godina_id_kategorija: { firma_id: companyId, poslovna_godina_id: yearId, kategorija: category } }, include });
  const s=await activeScheme(db,companyId,date??yearId);
  if(s && Object.hasOwn(payrollGroups,category)){
    const key="PAY."+category;
    const kind=await journal(db,s,key);
    const rules=[];
    for(const c of managedPayrollComponents(category)){
      const prefix=key+"."+c.code;
      const active=s.get(prefix+".enabled")==="1";
      const debit=await postingAccount(db,companyId,s.get(prefix+".D"),s.plan,active&&materialize);
      const credit=await postingAccount(db,companyId,s.get(creditKey(category, c.code)),s.plan,active&&materialize);
      rules.push({id:prefix,inherited:true,komponenta:c.code,naziv:c.label,grupa:c.group,izvorno_polje:c.sourceField,
        redosljed:c.order,aktivan:active,duguje_konto_id:debit?.id??null,potrazuje_konto_id:credit?.id??null,
        duguje_konto:debit,potrazuje_konto:credit,napomena:null});
    }
    return {managed:true as const,planId:s.plan,firma_id:companyId,poslovna_godina_id:yearId,kategorija:category,inherited:true,
      opis_naloga:own?.opis_naloga??"Obračun {kategorija} za {mjesec}/{godina}",vrsta_naloga_id:kind?.id??null,vrsta_naloga:kind,pravila:rules};
  }
  const source = await companyPostingTemplate(db, companyId);
  const year = source ? await db.poslovnaGodina.findFirst({ where: { id: yearId, firma_id: companyId }, select: { godina: true } }) : null;
  const inherited = source && year ? (
    await db.plateKontiranjePodesavanje.findFirst({ where: { firma_id: source.id, agencija_id: source.agencija_id, kategorija: category, poslovna_godina: { godina: year.godina } }, include })
    ?? await db.plateKontiranjePodesavanje.findFirst({ where: { firma_id: source.id, agencija_id: source.agencija_id, kategorija: category }, include, orderBy: { poslovna_godina: { godina: "desc" } } })
  ) : null;
  if (!inherited) return own ? { ...own, inherited: false, pravila: own.pravila.map(rule => ({ ...rule, inherited: false })) } : null;
  const rules = new Map((own?.pravila ?? []).map(row => [row.komponenta, { ...row, inherited: false }]));
  for (const rule of inherited.pravila) {
    if (rules.has(rule.komponenta)) continue;
    const debit = await templateAccount(db, companyId, rule.duguje_konto?.sifra, materialize, yearId);
    const credit = await templateAccount(db, companyId, rule.potrazuje_konto?.sifra, materialize, yearId);
    rules.set(rule.komponenta, { ...rule, inherited: true, duguje_konto_id: debit?.id ?? null, duguje_konto: debit, potrazuje_konto_id: credit?.id ?? null, potrazuje_konto: credit });
  }
  const kind = own?.vrsta_naloga ?? await templateJournalType(db, inherited.vrsta_naloga_id, source!.agencija_id, companyId);
  return { ...(own ?? inherited), firma_id: companyId, poslovna_godina_id: yearId, inherited: true, vrsta_naloga_id: own?.vrsta_naloga_id ?? kind?.id ?? null, vrsta_naloga: kind, pravila: [...rules.values()] };
}

export async function effectivePdvSettings(db: Db, companyId: string, yearId: string, materialize = false, date?: Date) {
  const include = { vrsta_naloga: true, izlazni_pdv_konto: true, ulazni_pdv_konto: true, pravila: { include: { konto: true }, orderBy: { redosljed: "asc" as const } } };
  const own = await db.pdvPodesavanja.findUnique({ where: { firma_id_poslovna_godina_id: { firma_id: companyId, poslovna_godina_id: yearId } }, include });
  const s=await activeScheme(db,companyId,date??yearId);
  if(s){
    const rates=await taxRates(db,s);
    const kind=await journal(db,s,"PDV");
    const rules=[];
    const fields=managedPdvPostingFields(rates);
    for(const f of fields){
      const rate=String(Number(rates.find(r=>r.sifra===f.rateCode)?.procenat));
      const key=f.code.startsWith("ADVANCE_VAT_")?"ADVANCE_INVOICE.vat."+rate:
        f.code.startsWith("IMPORT_VAT")?"VAT.import."+(f.code.split("_")[2]??"21"):
        f.rateCode?"VAT."+(f.code.startsWith("OUTPUT")?"out.":"in.")+rate:"PDV."+f.code;
      const konto=await postingAccount(db,companyId,s.get(key),s.plan,materialize);
      rules.push({id:f.code,inherited:true,polje_sifra:f.code,polje_naziv:f.label,smjer:f.defaultDirection,
        pdv_stopa_sifra:f.rateCode,aktivno:true,redosljed:f.order,konto,konto_id:konto?.id??null});
    }
    return {firma_id:companyId,poslovna_godina_id:yearId,inherited:true,vrsta_naloga:kind,vrsta_naloga_id:kind?.id??null,
      opis_naloga:own?.opis_naloga??"PDV prijava za period {period}",pravila:rules,izlazni_pdv_konto:null,ulazni_pdv_konto:null};
  }
  const source = await companyPostingTemplate(db, companyId);
  const year = source ? await db.poslovnaGodina.findFirst({ where: { id: yearId, firma_id: companyId }, select: { godina: true } }) : null;
  const inherited = source && year ? (
    await db.pdvPodesavanja.findFirst({ where: { firma_id: source.id, agencija_id: source.agencija_id, poslovna_godina: { godina: year.godina } }, include })
    ?? await db.pdvPodesavanja.findFirst({ where: { firma_id: source.id, agencija_id: source.agencija_id }, include, orderBy: { poslovna_godina: { godina: "desc" } } })
  ) : null;
  const rules = new Map((own?.pravila ?? []).map(rule => [rule.polje_sifra, { ...rule, inherited: false }]));
  for (const rule of inherited?.pravila ?? []) {
    if (rules.has(rule.polje_sifra)) continue;
    const account = await templateAccount(db, companyId, rule.konto?.sifra, materialize, yearId);
    rules.set(rule.polje_sifra, { ...rule, inherited: true, konto_id: account?.id ?? null, konto: account });
  }
  if (!own && !inherited) return null;
  const kind = own?.vrsta_naloga ?? await templateJournalType(db, inherited?.vrsta_naloga_id ?? null, source?.agencija_id ?? own?.agencija_id ?? "", companyId);
  return { ...(own ?? inherited!), firma_id: companyId, poslovna_godina_id: yearId, inherited: Boolean(inherited), vrsta_naloga_id: own?.vrsta_naloga_id ?? kind?.id ?? null, vrsta_naloga: kind, pravila: [...rules.values()].filter(rule => rule.aktivno) };
}

export async function effectiveTravelSettings(db: Db, companyId: string, period?:Period) {
  const own = await db.putniPodesavanje.findUnique({ where: { firma_id: companyId } });
  const s=await activeScheme(db,companyId,period);
  if(s){
    const { travelDefaults }=await import("./travel-orders");
    const kind=await journal(db,s,"TRAVEL");
    const podaci={...travelDefaults,...(own?.podaci as object??{}),knjizenje:{vrstaNaloga:kind?.id??"",
      ino:s.get("TRAVEL.ino"),smjestaj:s.get("TRAVEL.smjestaj"),prevoz:s.get("TRAVEL.prevoz"),blagajna:s.get("TRAVEL.blagajna"),
      dnevnice:s.get("TRAVEL.dnevnice"),kilometraza:s.get("TRAVEL.kilometraza"),ostalo:s.get("TRAVEL.ostalo"),obaveza:s.get("TRAVEL.obaveza")}};
    return {firma_id:companyId,podaci:podaci as unknown as Prisma.JsonValue};
  }
  const source = await companyPostingTemplate(db, companyId);
  const inherited = source ? await db.putniPodesavanje.findFirst({ where: { firma_id: source.id, agencija_id: source.agencija_id } }) : null;
  if (!inherited) return own;
  const raw = inherited.podaci as Record<string, Prisma.JsonValue>;
  const local = (own?.podaci ?? {}) as Record<string, Prisma.JsonValue>;
  const posting = raw.knjizenje as Record<string, string> | undefined;
  const ownPosting = local.knjizenje as Record<string, string> | undefined;
  const kind = await templateJournalType(db, posting?.vrstaNaloga ?? null, source!.agencija_id, companyId);
  // Only the posting scheme is inherited; rates, location and travel policies stay local.
  const { travelDefaults } = await import("./travel-orders");
  const podaci = { ...travelDefaults, ...local, knjizenje: { ...posting, vrstaNaloga: kind?.id ?? "", ...ownPosting } };
  return { ...(own ?? inherited), firma_id: companyId, podaci: podaci as unknown as Prisma.JsonValue };
}

function bankRuleKey(rule: { rule_type: string; direction: string; counterparty_account_number_normalized: string | null; description_contains: string | null; reference_contains: string | null; payment_code: string | null }) {
  return JSON.stringify([rule.rule_type, rule.direction, rule.counterparty_account_number_normalized, rule.description_contains?.trim().toLowerCase(), rule.reference_contains?.trim().toLowerCase(), rule.payment_code]);
}
export async function effectiveBankRules(db: Db, agencyId: string, companyId: string, period: Period) {
  const plan_id = typeof period === "number" ? period : await planIdFor(db, period);
  const include = { account: { select: { id: true, sifra: true, analitika_obavezna: true } } };
  const own = await db.bankPostingRule.findMany({ where: { agencija_id: agencyId, account: { plan_id }, OR: [{ firma_id: companyId }, { firma_id: null }] }, include });
  const source = await companyPostingTemplate(db, companyId);
  const inherited = source?.agencija_id === agencyId ? await db.bankPostingRule.findMany({ where: { agencija_id: agencyId, account: { plan_id }, firma_id: source.id, active: true, auto_apply: true }, include }) : [];
  const localKeys = new Set(own.filter(rule => rule.firma_id === companyId).map(bankRuleKey));
  const rows = own.map(rule => ({ ...rule, inherited: false }));
  for (const rule of inherited) {
    if (localKeys.has(bankRuleKey(rule))) continue;
    if (rule.partner_id && !await db.komitent.findFirst({ where: { id: rule.partner_id, OR: [{ scope: "GLOBAL" }, { scope: "AGENCY", agencija_id: agencyId }, { scope: "COMPANY", agencija_id: agencyId, firma_id: companyId }] }, select: { id: true } })) continue;
    rows.push({ ...rule, firma_id: null, inherited: true });
  }
  return rows.filter(rule => rule.active && rule.auto_apply);
}

export async function effectiveBankSetting(db: Db, companyId: string, bankId: string, materialize = false, period?: Period) {
  const plan_id = typeof period === "number" ? period : period ? await planIdFor(db, period) : await workPlanId(db);
  const include = { bank_account_konto: true, journal_type: true };
  const own = await db.bankStatementAccountSetting.findUnique({
    where: { firma_id_plan_id_company_bank_account_id: { firma_id: companyId, plan_id, company_bank_account_id: bankId } }, include
  });
  const s = await activeScheme(db, companyId, plan_id);
  if (s) {
    // Keep slots reserved even when a bank is renamed, deactivated or soft-deleted.
    const banks = await db.firmaBankovniRacun.findMany({
      where: { firma_id: companyId, agencija_id: s.agency },
      orderBy: [{ created_at: "asc" }, { id: "asc" }],
      select: { id: true, aktivan: true, is_deleted: true,
        bankStatementSettings: { where: { plan_id }, select: { bank_account_konto: { select: { sifra: true } }, journal_type: { select: { sifra: true } } } } }
    });
    const index = banks.findIndex(b => b.id === bankId && b.aktivan && !b.is_deleted);
    if (index < 0) return null;
    const slot = bankSlots[index];
    const code = own?.bank_account_konto?.sifra ?? (slot && s.get(slot + ".account"));
    const type = own?.journal_type?.sifra ?? (slot && s.get(slot + ".kind"));
    const conflict = banks.some((b, i) => {
      if (i === index || b.is_deleted || !b.aktivan) return false;
      const local = b.bankStatementSettings[0];
      const key = bankSlots[i];
      return (code && code === (local?.bank_account_konto?.sifra ?? (key && s.get(key + ".account")))) ||
        (type && type === (local?.journal_type?.sifra ?? (key && s.get(key + ".kind"))));
    });
    const reserved = ["transfer", "pos", "pazar", "cash", "card", "fee", "tax"].some(k => s.get("BANK." + k) === code);
    const account = !conflict && !reserved ? await postingAccount(db, companyId, code, plan_id, materialize) : null;
    const valid = account && !account.analitika_obavezna && !account.koristi_radnu_jedinicu ? account : null;
    const kind = conflict ? null : own?.journal_type_id
      ? await db.vrstaNaloga.findFirst({ where: { ...journalTypeScope(s.agency, companyId), id: own.journal_type_id, aktivan: true } })
      : slot ? await journal(db, s, slot) : null;
    return { id: "scheme-" + bankId, agencija_id: s.agency, last_used_at: null, created_by: null, updated_by: null,
      created_at: new Date(0), updated_at: new Date(0), ...own, plan_id, firma_id: companyId, company_bank_account_id: bankId,
      bank_account_konto_id: valid?.id ?? null, bank_account_konto: valid, journal_type_id: kind?.id ?? null, journal_type: kind,
      inherited: !own?.bank_account_konto && !own?.journal_type, managed: true,
      schemeDefaults: slot ? { account: s.get(slot + ".account"), kind: s.get(slot + ".kind") } : null };
  }
  const source = await companyPostingTemplate(db, companyId);
  if (!source || (own?.bank_account_konto_id && own.journal_type_id)) return own ? { ...own, inherited: false } : null;
  const bank = await db.firmaBankovniRacun.findFirst({ where: { id: bankId, firma_id: companyId, agencija_id: source.agencija_id, aktivan: true, is_deleted: false } });
  if (!bank) return own ? { ...own, inherited: false } : null;
  const rows = await db.bankStatementAccountSetting.findMany({ where: { plan_id, firma_id: source.id, agencija_id: source.agencija_id, company_bank_account: { firma_id: source.id, agencija_id: source.agencija_id, aktivan: true, is_deleted: false } }, include: { ...include, company_bank_account: true } });
  const normal = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  const matches = rows.filter(row => normal(row.company_bank_account.naziv_banke) === normal(bank.naziv_banke));
  // Multiple accounts at one bank may use different schemes: ambiguity requires local setup.
  const signatures = new Set(matches.map(row => JSON.stringify([row.bank_account_konto?.sifra ?? null, row.journal_type_id])));
  if (signatures.size !== 1) return own ? { ...own, inherited: false } : null;
  const { company_bank_account: sourceBank, ...inherited } = matches[0];
  if (sourceBank.firma_id !== source.id) return own ? { ...own, inherited: false } : null;
  const account = own?.bank_account_konto ?? await templateAccount(db, companyId, inherited.bank_account_konto?.sifra, materialize, plan_id);
  const kind = own?.journal_type ?? await templateJournalType(db, inherited.journal_type_id, source.agencija_id, companyId);
  return { ...(own ?? inherited), inherited: true, firma_id: companyId, company_bank_account_id: bankId, bank_account_konto_id: account?.id ?? null, bank_account_konto: account, journal_type_id: kind?.id ?? null, journal_type: kind };
}

export async function effectiveAssetCategories(db: Db, agencyId: string, companyId: string,period?:Period) {
  const include = { konto_sredstva: true, konto_ispravke: true, konto_troska: true, konto_neotpisane_vrijednosti: true };
  const own = await db.osKategorija.findMany({ where: { agencija_id: agencyId, firma_id: companyId }, include, orderBy: { sifra: "asc" } });
  const source = await companyPostingTemplate(db, companyId);
  const inherited = source?.agencija_id === agencyId ? await db.osKategorija.findMany({ where: { agencija_id: agencyId, firma_id: source.id, aktivna: true, is_deleted: false }, include, orderBy: { sifra: "asc" } }) : [];
  const rows = new Map(own.map(row => [row.sifra, { ...row, inherited: false }]));
  for (const row of inherited) {
    const local = rows.get(row.sifra);
    if (local && (!local.aktivna || local.is_deleted)) continue;
    rows.set(row.sifra, { ...row, ...local, inherited: true,
      konto_sredstva: local?.konto_sredstva ?? row.konto_sredstva,
      konto_ispravke: local?.konto_ispravke ?? row.konto_ispravke,
      konto_troska: local?.konto_troska ?? row.konto_troska,
      konto_neotpisane_vrijednosti: local?.konto_neotpisane_vrijednosti ?? row.konto_neotpisane_vrijednosti });
  }
  const s=await activeScheme(db,companyId,period);
  if(s && s.agency===agencyId)for(const [code,name] of Object.entries(categories)){
    const local=own.find(r=>r.sifra===code);
    if(local&&(!local.aktivna||local.is_deleted))continue;
    const account=(key:string)=>postingAccount(db,companyId,s.get("ASSET."+code+"."+key),s.plan,false);
    const [a,b,c,d]=await Promise.all(["asset","accumulated","expense","disposal"].map(account));
    rows.set(code,{id:"scheme-"+code,sifra:code,naziv:name,agencija_id:agencyId,firma_id:companyId,
      aktivna:true,is_deleted:false,created_at:new Date(0),updated_at:new Date(0),created_by:null,updated_by:null,
      deleted_at:null,deleted_by:null,delete_reason:null,predlozeni_korisni_vijek_mjeseci:null,
      ...local,inherited:true,konto_sredstva:a,konto_ispravke:b,konto_troska:c,konto_neotpisane_vrijednosti:d,
      konto_sredstva_id:a?.id??null,konto_ispravke_id:b?.id??null,konto_troska_id:c?.id??null,konto_neotpisane_vrijednosti_id:d?.id??null});
  }
  return [...rows.values()].filter(row => row.aktivna && !row.is_deleted).sort((a,b) => a.sifra.localeCompare(b.sifra));
}

export async function resolveTemplateAssetCategory(db: Db, agencyId: string, companyId: string, categoryId: string, userId: string, period?: string | Date) {
  const category = (await effectiveAssetCategories(db, agencyId, companyId,period)).find(row => row.id === categoryId);
  if (!category) return null;
  const local = category.firma_id === companyId && !category.id.startsWith("scheme-") ? category : await db.osKategorija.upsert({ where: { firma_id_sifra: { firma_id: companyId, sifra: category.sifra } }, update: {}, create: { agencija_id: agencyId, firma_id: companyId, sifra: category.sifra, naziv: category.naziv, created_by: userId, updated_by: userId } });
  if (!local.aktivna || local.is_deleted) return null;
  const [asset, accumulated, expense] = await Promise.all([
    templateAccount(db, companyId, category.konto_sredstva?.sifra, true, period),
    templateAccount(db, companyId, category.konto_ispravke?.sifra, true, period),
    templateAccount(db, companyId, category.konto_troska?.sifra, true, period)
  ]);
  return { ...local, konto_sredstva_id: asset?.id ?? null, konto_ispravke_id: accumulated?.id ?? null, konto_troska_id: expense?.id ?? null };
}

// Closing and the controls page use exactly the same extra accounts when an
// earlier advance was posted with settings that no longer apply this month.
export async function historicalAdvanceRules(db: Db, firm: string, date: Date,
  amounts: Map<string,number>, materialize: boolean) {
  const rules = [];
  for (const key of amounts.keys()) {
    const shortage=key.startsWith(shortagePrefix);
    if (!shortage&&!key.startsWith(historicalAdvancePrefix)) continue;
    const code = key.slice(shortage?shortagePrefix.length:historicalAdvancePrefix.length);
    const konto = await postingAccount(db,firm,code,date,materialize);
    rules.push({polje_sifra:key,polje_naziv:(shortage?"PDV na manjak i otpis · ":"PDV na avanse · ")+code,smjer:"D",konto,konto_id:konto?.id ?? null});
  }
  return rules;
}
