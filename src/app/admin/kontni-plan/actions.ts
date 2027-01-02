"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";
import { chartPaths, checkChartActor, ChartError, field, saveChartRow, scheduleRevision } from "@/lib/chart-management";
import { accountFields } from "@/lib/chart-period";

export async function saveGlobalAccount(form: FormData) {
  return saveChartRow("global", form);
}

function date(value: string) {
  const d = new Date(value+"T00:00:00Z");
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(+d) || d.toISOString().slice(0,10)!==value)
    throw new ChartError("datum");
  return d;
}

export async function saveSchedule(form: FormData) {
  const user = await requireRole("admin");
  const metadata = await auditRequestMetadata();
  const creating = field(form,"radnja")==="kopija";
  const params = new URLSearchParams({plan:field(form,"plan")});
  try {
    if (!creating && field(form,"radnja")!=="periodi") throw new ChartError("datum");
    const selected = await prisma.$transaction(async tx => {
      // Journal writes lock their applicable edition FOR SHARE. The date
      // checks below see any entries committed while this edit was waiting.
      await tx.$queryRaw`SELECT id FROM kontni_planovi ORDER BY id FOR UPDATE`;
      await checkChartActor(tx,user,"global");
      const before = await tx.kontniPlan.findMany({orderBy:{id:"asc"}});
      if (field(form,"raspored")!==scheduleRevision(before)) throw new ChartError("staro");
      const original = before.find(p=>p.id===Number(field(form,"plan")));
      if (!original) throw new ChartError("plan");
      const proposed = before.map(p=>({...p}));
      let selected = original.id;
      if (creating) {
        const datum_od = date(field(form,"od"));
        const naziv = field(form,"naziv");
        const previous = proposed.find(p=>(!p.datum_od || p.datum_od < datum_od) && (!p.datum_do || datum_od <= p.datum_do));
        if (!previous || !naziv || naziv.length>100 || before.some(p=>p.naziv===naziv)) throw new ChartError("datum");
        const copy = await tx.kontniPlan.create({data:{naziv,datum_od,datum_do:previous.datum_do}});
        previous.datum_do = new Date(+datum_od-86400000);
        const rows = await tx.konto.findMany({where:{plan_id:original.id}});
        await tx.konto.createMany({data:rows.map(k=>({...accountFields(k),klasa:k.klasa,plan_id:copy.id}))});
        selected = copy.id;
      } else {
        for (const p of proposed) {
          const start=field(form,"od_"+p.id), end=field(form,"do_"+p.id);
          p.datum_od=start?date(start):null;
          p.datum_do=end?date(end):null;
        }
        proposed.sort((a,b)=>(a.datum_od?.getTime()??-Infinity)-(b.datum_od?.getTime()??-Infinity));
        if (proposed[0].datum_od || proposed[proposed.length-1].datum_do) throw new ChartError("datum");
        for (const [index,p] of proposed.entries()) {
          const prev=proposed[index-1];
          if ((p.datum_od && p.datum_do && p.datum_od>p.datum_do) ||
              (prev && (!prev.datum_do || !p.datum_od || +prev.datum_do+86400000!==+p.datum_od))) throw new ChartError("datum");
        }
      }
      for (const p of proposed) {
        const old=before.find(r=>r.id===p.id)!;
        if (old.datum_od?.getTime()===p.datum_od?.getTime() && old.datum_do?.getTime()===p.datum_do?.getTime()) continue;
        const used = await tx.nalog.findFirst({where:{
          datum:{gte:old.datum_od ?? undefined,lte:old.datum_do ?? undefined},
          OR:[...(p.datum_od?[{datum:{lt:p.datum_od}}]:[]),...(p.datum_do?[{datum:{gt:p.datum_do}}]:[])],
          stavke:{some:{}}
        },select:{id:true}});
        if (used) throw new ChartError("istorija");
        await tx.kontniPlan.update({where:{id:p.id},data:{datum_od:p.datum_od,datum_do:p.datum_do}});
      }
      const after=await tx.kontniPlan.findMany({orderBy:{id:"asc"}});
      await auditLogInTransaction(tx,{korisnikId:user.id,modul:"admin.kontni_plan",
        akcija:creating?"novi_plan":"periodi",tipEntiteta:"KontniPlan",
        staraVrijednost:before,novaVrijednost:{plan:selected,izvor:original.id,raspored:after}},metadata);
      return selected;
    },{timeout:30000});
    params.set("plan",String(selected));
    params.set("poruka","sacuvano");
    for (const path of Object.values(chartPaths)) revalidatePath(path);
  } catch (error) {
    if (!(error instanceof ChartError)) throw error;
    params.set("poruka",error.message);
  }
  redirect(chartPaths.global+"?"+params);
}
