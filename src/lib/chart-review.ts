import "server-only";
import type { Prisma } from "@prisma/client";
import { parseTaxAccountRules } from "./corporate-tax-accounts";
import type { ChartMap } from "./chart-mapping";
import { companyPostingTemplate, effectiveBankRules, effectiveDefaultAccounts, effectiveInvoiceType, effectiveTravelSettings } from "./posting-template";

export const settings = {
  "Podrazumijevana konta": "podesavanja/podrazumijevana-konta",
  "KIF/KUF i fakture": "racuni/podesavanja",
  "Putni nalozi": "blagajna/putni-nalozi/podesavanja",
  "Izvodi": "izvodi/podesavanja",
  "Plate": "plate/podesavanja",
  "PDV": "pdv/podesavanja",
  "Osnovna sredstva": "osnovna-sredstva/podesavanja",
  "KUF po partneru": "nalozi/partneri",
  "Porez na dobit": "zavrsni-racun/porez-na-dobit",
  "Obrasci": "zavrsni-racun/podesavanja"
};
type Module = keyof typeof settings;
export async function reviewSchemes(db:Prisma.TransactionClient, agency:string, firm:string, map:ChartMap) {
  const where={agencija_id:agency,firma_id:firm};
  if(!await db.firma.findFirst({where:{id:firm,agencija_id:agency,aktivan:true,is_deleted:false},select:{id:true}}))
    throw Error("Nedostupna firma.");
  const template=await companyPostingTemplate(db,firm);
  const inherited={agencija_id:agency,firma_id:{in:template?[firm,template.id]:[firm]}};
  const [defaults, types, travel, banks, bankSettings, payroll, vat, groups, assets, accounts, reports, partners, tax]=await Promise.all([
    effectiveDefaultAccounts(db,{where:{firma_id:firm}},map.from),
    db.racunVrsta.findMany({where:{...where,aktivna:true}}),
    effectiveTravelSettings(db,firm,map.from),
    effectiveBankRules(db,agency,firm,map.from),
    db.bankStatementAccountSetting.findMany({where:{...inherited,plan_id:map.from}}),
    db.plateKontiranjePravilo.findMany({where:{aktivan:true,podesavanje:inherited},include:{podesavanje:{include:{poslovna_godina:{select:{godina:true}}}}}}),
    db.pdvPodesavanja.findMany({where:inherited,include:{pravila:true,poslovna_godina:{select:{godina:true}}}}),
    db.osKategorija.findMany({where:{...where,aktivna:true}}),
    db.osParametar.findMany({where,include:{sredstvo:{select:{naziv:true}}}}),
    db.firmaKonto.findMany({where:{firma_id:inherited.firma_id},select:{id:true,sifra:true,plan_id:true}}),
    db.finansijskiIzvjestajSablon.findMany({where:{firma_id:null,OR:[{agencija_id:agency,sistemski:false},{agencija_id:null,sistemski:true}]},include:{pozicije:true}}),
    db.firmaKomitent.groupBy({by:["default_kuf_konto_sifra"],where:{firma_id:firm,aktivan:true,default_kuf_konto_sifra:{not:null}},_count:{_all:true}}),
    db.agencija.findUniqueOrThrow({where:{id:agency},select:{porez_dobit_konta:true}})
  ]);
  const byId=new Map(accounts.map(a=>[a.id,a]));
  const issues=new Map<string,{module:Module;field:string;code:string;target:string;reason:string}>();
  let checked=0;
  function check(module:Module,field:string,code?:string|null,linked=false) {
    if(!code) return;
    checked++;
    const hint=map.hint(code);
    const prefix=module==="Obrasci"||module==="Porez na dobit";
    // Formulas select a prefix. A change within that prefix leaves its sum intact.
    // Flag both sides when a rule moves amounts into or out of a position.
    if(prefix) {
      const matches=(value:string)=>value.startsWith(code)||code.startsWith(value);
      const affected=[...map.effective.values()].filter(r=>{
        const inside=matches(r.sifra);
        return inside ? !r.ciljevi.length || r.ciljevi.some(t=>!matches(t)) ||
          (code.length>r.sifra.length && !r.automatski) : r.ciljevi.some(matches);
      });
      const present=map.accounts.some(a=>a.code.startsWith(code));
      if(present && !affected.length) return;
      const reason=present?"Provjerite obuhvat pozicije i izuzetke.":"U ciljnom planu nema aktivne analitike sa ovom šifrom ili prefiksom.";
      const target=affected.map(r=>r.sifra+" → "+(r.ciljevi.join(", ")||"ukinuto")).join(" · ")||"Provjeriti";
      issues.set(JSON.stringify([module,field,code]),{module,field,code,reason,target});
      return;
    }
    if(!linked && hint.code===code) return;
    const reason=linked&&hint.code===code?"Veza sa kontom izvornog plana":hint.explanation;
    issues.set(JSON.stringify([module,field,code]),{module,field,code,reason,target:hint.code||hint.choices.join(", ")||"Provjeriti"});
  }
  function reference(module:Module,field:string,id?:string|null) {
    const a=id&&byId.get(id);
    if(a && a.plan_id===map.from) check(module,field,a.sifra,true);
  }
  for(const r of defaults) check("Podrazumijevana konta",[r.namjena,r.dokument_tip,r.podvrsta,r.pdv_stopa_sifra].filter(Boolean).join(" · "),r.sifra_konta);
  for(const type of types) {
    const invoice=await effectiveInvoiceType(db,firm,type.id,map.from);
    for(const r of invoice?.kontiranjePravila??[]) check("KIF/KUF i fakture",type.sifra+" · "+r.polje_naziv,r.sifra_konta);
  }
  const posting=(travel?.podaci as {knjizenje?:Record<string,string>}|null)?.knjizenje;
  for(const key of ["dnevnice","kilometraza","ostalo","obaveza"]) check("Putni nalozi",key,posting?.[key]);
  for(const b of banks) check("Izvodi",b.rule_type,b.account_code||b.account?.sifra);
  for(const b of bankSettings) reference("Izvodi","Bankovni račun",b.bank_account_konto_id);
  for(const r of payroll) {
    const label=[r.podesavanje.poslovna_godina.godina,r.podesavanje.kategorija,r.komponenta].join(" · ");
    reference("Plate",label+" D",r.duguje_konto_id);
    reference("Plate",label+" P",r.potrazuje_konto_id);
  }
  for(const r of vat) {
    for(const [key,id] of Object.entries(r)) if(key.endsWith("_konto_id") && typeof id==="string")
      reference("PDV",r.poslovna_godina.godina+" · "+key.replace("_konto_id",""),id);
    for(const rule of r.pravila) reference("PDV",r.poslovna_godina.godina+" · pravilo",rule.konto_id);
  }
  for(const r of [...groups,...assets]) for(const [key,id] of Object.entries(r))
    if(key.startsWith("konto_") && key.endsWith("_id") && typeof id==="string")
      reference("Osnovna sredstva",("sredstvo" in r?r.sredstvo.naziv:r.naziv)+" · "+key.slice(6,-3),id);
  for(const r of partners) check("KUF po partneru","Broj partnera · "+r._count._all,r.default_kuf_konto_sifra);
  if(tax.porez_dobit_konta) for(const rule of parseTaxAccountRules(tax.porez_dobit_konta,true))
    for(const field of ["accounts","exclude"] as const) for(const code of rule[field].split(/[,;\s]+/))
      check("Porez na dobit",rule.key+(field==="exclude"?" · izuzmi":""),code);
  for(const report of reports) {
    if(report.sistemski && reports.some(r=>!r.sistemski&&r.tip_sifra===report.tip_sifra)) continue;
    for(const p of report.pozicije) for(const field of ["konto","preskoci_konta"] as const)
      for(const code of (p[field]??"").split(/[,;\n]+/)) check("Obrasci",[report.tip_sifra,p.aop,field].join(" · "),code.trim().replace(/\s*[DP]$/i,""));
  }
  return {checked,issues:[...issues.values()]};
}
