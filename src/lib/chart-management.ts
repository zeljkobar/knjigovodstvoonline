import "server-only";
import type { Konto, AgencijaKonto, FirmaKonto, KontniPlan, Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "./prisma";
import { getCurrentUser, requireRole } from "./auth";
import { requireAccountingAgency } from "./accounting-restriction";
import { auditLogInTransaction, auditRequestMetadata } from "./audit";
import { normalBalanceForAccountCode } from "./account-plan";
import { accountFields } from "./chart-period";

export const chartPaths = {
  global: "/admin/kontni-plan",
  agency: "/agencija/podesavanja/kontni-plan",
  company: "/agencija/firme/kontni-plan"
};
export type Level = keyof typeof chartPaths;
export type ChartRow = Konto | AgencijaKonto | FirmaKonto;
export const levelNames = { global: "Globalni plan", agency: "Agencija", company: "Firma" };

export function chartRevision(row: ChartRow) {
  return row.id + "/" + row.updated_at.toISOString();
}
export function scheduleRevision(plans: KontniPlan[]) {
  return [...plans].sort((a,b) => a.id-b.id).map(p => p.id + "/" + p.updated_at.toISOString()).join(",");
}
export class ChartError extends Error {}
export const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function checkChartActor(tx: Prisma.TransactionClient, user: Awaited<ReturnType<typeof requireRole>>, level: Level) {
  const current = await getCurrentUser(tx);
  if (!current || current.id !== user.id || current.agencija_id !== user.agencija_id ||
    (level === "global" ? current.rola !== "admin" || current.agencija_id !== null
      : current.rola !== "admin_agencije" || !current.agencija_id)) throw new ChartError("prava");
}

function formFields(form: FormData, sifra: string, current?: ChartRow) {
  const naziv = field(form, "naziv");
  const tip = field(form, "tip_konta");
  const parent = field(form, "sinteticki_konto") || null;
  const saldo = field(form, "normalni_saldo");
  if (!naziv || naziv.length > 500 || !["D","P",""].includes(saldo)) throw new ChartError("podaci");
  if (tip !== "analiticko" && tip !== "sinteticko" || tip === "analiticko" && sifra.length < 4)
    throw new ChartError("tip");
  if (parent && (parent === sifra || !sifra.startsWith(parent))) throw new ChartError("roditelj");
  return { sifra, naziv, tip_konta: tip, analitika_obavezna: form.get("analitika_obavezna") === "on",
    sinteticki_konto: parent, normalni_saldo: saldo || (current ? null : normalBalanceForAccountCode(sifra)),
    koristi_radnu_jedinicu: form.get("koristi_radnu_jedinicu") === "on", aktivan: current?.aktivan ?? true } satisfies ReturnType<typeof accountFields>;
}

// Level comes only from separate server actions, never from the submitted form.
export async function saveChartRow(level: Level, form: FormData) {
  const user = await requireRole(level === "global" ? "admin" : "admin_agencije");
  const plan_id = Number(field(form,"plan"));
  const firma_id = level === "company" ? field(form,"firma_id") : "";
  const agencija_id = user.agencija_id;
  const sifra = field(form,"sifra");
  const op = field(form,"radnja");
  const params = new URLSearchParams({plan:String(plan_id),q:field(form,"q").slice(0,100)});
  if (firma_id) params.set("firma",firma_id);
  if (field(form,"strana")) params.set("strana",field(form,"strana"));
  const path = chartPaths[level];
  try {
    if (!Number.isSafeInteger(plan_id) || plan_id < 1 || !/^\d{1,16}$/.test(sifra) ||
        !["novo","izmjena","status","vrati"].includes(op)) throw new ChartError("podaci");
    if (level !== "global" && !agencija_id || level === "company" && !/^[0-9a-f-]{36}$/i.test(firma_id))
      throw new ChartError("prava");
    const metadata = await auditRequestMetadata();
    await prisma.$transaction(async tx => {
      const [plan] = await tx.$queryRaw<{id:number}[]>`SELECT id FROM kontni_planovi WHERE id=${plan_id} FOR SHARE`;
      if (!plan) throw new ChartError("plan");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('kontni-plan'),hashtext(${plan_id + "/" + sifra}))`;
      await checkChartActor(tx,user,level);
      if (firma_id && !await tx.firma.findFirst({where:{id:firma_id,agencija_id:agencija_id!,aktivan:true,is_deleted:false},select:{id:true}}))
        throw new ChartError("prava");
      if (agencija_id) await requireAccountingAgency(tx,agencija_id,firma_id || null,"NALOZI");
      const find = async (sifra: string) => {
        const base = await tx.konto.findUnique({where:{plan_id_sifra:{plan_id,sifra}}});
        const agency = agencija_id ? await tx.agencijaKonto.findFirst({where:{plan_id,sifra,agencija_id,naslijedi_globalno:false}}) : null;
        const own = firma_id ? await tx.firmaKonto.findFirst({where:{plan_id,sifra,firma_id}}) : null;
        const local = own && !["BASE_LINK","AGENCY_LINK"].includes(own.override_type) ? own : null;
        return {base,agency,own,local,current:local ?? agency ?? base};
      };
      const {base,agency,own,local,current} = await find(sifra);
      if (op === "novo" && current) throw new ChartError("duplikat");
      if (op !== "novo" && (!current || chartRevision(current) !== field(form,"verzija"))) throw new ChartError("staro");
      const parent = level === "company" ? agency ?? base : base;
      if (op === "vrati" && (!parent || !(level === "company" ? local : level === "agency" && agency))) throw new ChartError("podaci");
      const data = op === "vrati" ? accountFields(parent!) : op === "status"
        ? { ...accountFields(current!), aktivan: !current!.aktivan } : formFields(form,sifra,current ?? undefined);
      if (["novo","izmjena"].includes(op) && data.sinteticki_konto &&
          (await find(data.sinteticki_konto)).current?.tip_konta !== "sinteticko") throw new ChartError("roditelj");
      if (current && current.tip_konta !== data.tip_konta) {
        const used = await tx.firmaKonto.findFirst({where:{plan_id,sifra,
          ...(agencija_id ? {firma:{agencija_id}} : {}), ...(firma_id ? {firma_id} : {}),
          stavke_naloga:{some:{}}}, select:{id:true}});
        if (used) throw new ChartError("koriscen");
      }
      let saved: ChartRow;
      if (level === "global") {
        saved = base ? await tx.konto.update({where:{id:base.id,plan_id},data})
          : await tx.konto.create({data:{...data,plan_id,klasa:sifra[0]}});
      } else if (level === "agency") {
        const scope = {agencija_id:agencija_id!,plan_id,sifra};
        const values = {...data,konto_id:base?.id ?? null,naslijedi_globalno:op==="vrati"};
        saved = await tx.agencijaKonto.upsert({where:{agencija_id_plan_id_sifra:scope},create:{...values,...scope},update:values});
      } else {
        const scope = {firma_id,plan_id,sifra};
        const values = {...data,konto_id:base?.id ?? null,agencija_konto_id:agency?.id ?? null,
          override_type:op==="vrati" ? (agency ? "AGENCY_LINK":"BASE_LINK") : parent ? "MODIFIED":"CUSTOM",
          napomena:op==="vrati"?null:op==="status"?own?.napomena:field(form,"napomena") || null};
        saved = await tx.firmaKonto.upsert({where:{firma_id_plan_id_sifra:scope},create:{...values,...scope},update:values});
      }
      await auditLogInTransaction(tx,{korisnikId:user.id,agencijaId:agencija_id,firmaId:firma_id || null,
        modul:level === "global" ? "admin.kontni_plan" : "agencija.kontni_plan",
        akcija:level+"_"+op,tipEntiteta:level==="global"?"Konto":level==="agency"?"AgencijaKonto":"FirmaKonto",
        entitetId:saved.id,staraVrijednost:current,novaVrijednost:saved},metadata);
    },{timeout:30000});
    if (op === "novo") { params.set("q",sifra); params.delete("strana"); }
    params.set("poruka","sacuvano");
    for (const route of Object.values(chartPaths)) revalidatePath(route);
  } catch (e) {
    if (!(e instanceof ChartError)) throw e;
    params.set("poruka",e.message);
  }
  redirect(path+"?"+params);
}
