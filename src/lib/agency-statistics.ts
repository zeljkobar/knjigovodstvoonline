import "server-only";
import type { Korisnik } from "@prisma/client";
import { prisma } from "./prisma";
type User = Pick<Korisnik,"id"|"rola"|"agencija_id">;
const modules = ["nalozi","ulazni_racuni","izlazni_racuni","izvodi","plate"] as const;
export const statisticLabels = {
  journals:"Proknjiženi nalozi",incoming:"Ulazni računi · KUF",outgoing:"Izlazni računi · KIF",
  statements:"Proknjiženi izvodi",payroll:"Obračuni plata",service:"Obračuni ugovora o djelu",rent:"Obračuni zakupa",other:"Obračuni ostalih ugovora"
};
export type Metric = keyof typeof statisticLabels;
const empty = ():Record<Metric,number>=>({journals:0,incoming:0,outgoing:0,statements:0,payroll:0,service:0,rent:0,other:0});
export async function statisticCompanies(user:User) {
  if(!user.agencija_id || !["admin_agencije","korisnik_agencije"].includes(user.rola))return [];
  return prisma.firma.findMany({where:{agencija_id:user.agencija_id,is_deleted:false,aktivan:true,...(user.rola==="admin_agencije"?{}:{korisnici:{some:{korisnik_id:user.id,is_deleted:false}},prava:{some:{agencija_id:user.agencija_id,korisnik_id:user.id,modul:{in:[...modules]},akcija:"view",dozvoljeno:true}}})},select:{id:true,naziv:true,poslovne_godine:{select:{id:true,godina:true}}},orderBy:{naziv:"asc"}});
}
export async function loadAgencyStatistics(user:User,requestedYear:number|undefined,month:number|null,firmId?:string,currentYearId?:string|null) {
  const companies=await statisticCompanies(user);
  const year = requestedYear ?? companies.flatMap(c => c.poslovne_godine)
    .find(y => y.id === currentYearId)?.godina ?? new Date().getFullYear();
  const selected=companies.filter(c=>!firmId||c.id===firmId);
  const ids=selected.map(c=>c.id);
  const agency=user.agencija_id ?? "00000000-0000-0000-0000-000000000000";
  const admin=user.rola==="admin_agencije";
  const rights=admin?[]:await prisma.korisnikPravo.findMany({where:{agencija_id:agency,korisnik_id:user.id,firma_id:{in:ids},akcija:"view",dozvoljeno:true},select:{firma_id:true,modul:true}});
  const granted = new Set(rights.map(r => r.modul + "/" + r.firma_id));
  const moduleIds = new Map(modules.map(module => [
    module as string, ids.filter(id => admin || granted.has(module + "/" + id))
  ]));
  const allowed = (module: string) => moduleIds.get(module) ?? [];
  const yearIds = selected.flatMap(c => c.poslovne_godine.filter(y => y.godina === year).map(y => y.id));
  const scope = { agencija_id: agency, is_deleted: false, poslovna_godina_id: { in: yearIds } };

  // Only count documents linked to an actual posted journal in the same company and year.
  // Module access is independent of the right to view journals themselves.
  type Monthly = { firma_id: string; metric: Metric; month: number; count: number };
  const monthly = yearIds.length ? prisma.$queryRaw<Monthly[]>`
    WITH posted AS (
      SELECT id, firma_id, poslovna_godina_id, datum FROM nalozi
      WHERE agencija_id = ${agency}::uuid AND firma_id = ANY(${ids}::uuid[])
        AND poslovna_godina_id = ANY(${yearIds}::uuid[]) AND status = 'POSTED' AND NOT is_deleted
    ), activity AS (
      SELECT firma_id, 'journals' AS metric, datum FROM posted
      WHERE firma_id = ANY(${allowed("nalozi")}::uuid[])
      UNION ALL
      SELECT d.firma_id, 'incoming', d.invoice_date FROM kuf_entries d
      JOIN posted n ON n.id = d.journal_id AND n.firma_id = d.firma_id AND n.poslovna_godina_id = d.poslovna_godina_id
      WHERE d.agencija_id = ${agency}::uuid AND d.firma_id = ANY(${allowed("ulazni_racuni")}::uuid[])
        AND d.posting_status = 'POSTED' AND NOT d.is_deleted
      UNION ALL
      SELECT d.firma_id, 'outgoing', d.invoice_date FROM kif_entries d
      JOIN posted n ON n.id = d.journal_id AND n.firma_id = d.firma_id AND n.poslovna_godina_id = d.poslovna_godina_id
      WHERE d.agencija_id = ${agency}::uuid AND d.firma_id = ANY(${allowed("izlazni_racuni")}::uuid[])
        AND d.posting_status = 'POSTED' AND NOT d.is_deleted
      UNION ALL
      SELECT d.firma_id, 'statements', d.statement_date FROM bank_statements d
      JOIN posted n ON n.id = d.journal_id AND n.firma_id = d.firma_id AND n.poslovna_godina_id = d.poslovna_godina_id
      WHERE d.agencija_id = ${agency}::uuid AND d.firma_id = ANY(${allowed("izvodi")}::uuid[])
        AND d.status = 'POSTED' AND NOT d.is_deleted
    )
    SELECT firma_id, metric, EXTRACT(MONTH FROM datum)::int AS month, COUNT(*)::int AS count
    FROM activity WHERE EXTRACT(YEAR FROM datum) = ${year}
    GROUP BY 1, 2, 3
  ` : [];
  const [counts,payroll,workers,agencyWorkers,contracts]=await Promise.all([
    monthly,
    prisma.plateObracun.groupBy({
      by:["firma_id","mjesec","kategorija"],
      where:{...scope,firma_id:{in:allowed("plate")},status:{in:["CALCULATED","REVIEWED","POSTED","LOCKED"]},godina:year},
      _count:{_all:true}
    }),
    prisma.plateRadnik.groupBy({by:["firma_id"],where:{agencija_id:agency,firma_id:{in:allowed("plate")},is_deleted:false,aktivan:true,zaposlen:true},_count:{_all:true}}),
    admin?prisma.korisnik.count({where:{agencija_id:agency,rola:"korisnik_agencije",is_deleted:false,aktivan:true}}):Promise.resolve(null),
    admin?prisma.firmaUgovor.findMany({where:{agencija_id:agency,firma_id:{in:ids}},select:{firma_id:true}}):Promise.resolve(null)
  ]);
  const metricModule:Record<Metric,string>={journals:"nalozi",incoming:"ulazni_racuni",outgoing:"izlazni_racuni",statements:"izvodi",payroll:"plate",service:"plate",rent:"plate",other:"plate"};
  const totals=empty();
  const months=Array.from({length:12},(_,i)=>({month:i+1,counts:empty()}));
  const visibleCompanies = new Map([...moduleIds].map(([key, list]) => [key, new Set(list)]));
  const workerCounts = new Map(workers.map(w => [w.firma_id, w._count._all]));
  const contracted = new Set(contracts?.map(c => c.firma_id));
  const rows = selected.map(company => ({
    id: company.id, naziv: company.naziv, counts: empty(),
    visible: Object.fromEntries(Object.entries(metricModule).map(([key, module]) =>
      [key, visibleCompanies.get(module)?.has(company.id) ?? false])) as Record<Metric, boolean>,
    workers: visibleCompanies.get("plate")?.has(company.id) ? workerCounts.get(company.id) ?? 0 : null,
    contract: admin ? contracted.has(company.id) : null
  }));
  const byId = new Map(rows.map(row => [row.id, row]));
  const add = (id: string, key: Metric, m: number, count: number) => {
    const row = byId.get(id);
    if (!row || m < 1 || m > 12 || !row.visible[key]) return;
    months[m - 1].counts[key] += count;
    if (month !== null && m !== month) return;
    totals[key] += count;
    row.counts[key] += count;
  };
  for (const c of counts) add(c.firma_id, c.metric, c.month, c.count);
  const payrollMetrics: Record<string,Metric> = {REDOVAN_RAD:"payroll",UGOVOR_O_DJELU:"service",ZAKUP:"rent",OSTALI_UGOVORI:"other"};
  for(const p of payroll){const key=payrollMetrics[p.kategorija];if(key)add(p.firma_id,key,p.mjesec,p._count._all);}
  rows.sort((a,b)=>(b.counts.incoming+b.counts.outgoing+b.counts.statements)-(a.counts.incoming+a.counts.outgoing+a.counts.statements)||a.naziv.localeCompare(b.naziv,"sr-Latn"));
  return {year,companies,rows,totals,months,agencyWorkers,contracts:contracts?.length??null,workers:allowed("plate").length?workers.reduce((n,w)=>n+w._count._all,0):null,visible:Object.fromEntries(Object.entries(metricModule).map(([key,module])=>[key,admin||allowed(module).length>0])) as Record<Metric,boolean>};
}
