"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { requireAccountingAgency } from "@/lib/accounting-restriction";
import { checkChartActor, field, ChartError } from "@/lib/chart-management";
import { mappingData } from "@/lib/chart-mapping";
import { auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";

export async function saveGlobalMapping(form:FormData) { return save("global",form); }
export async function saveAgencyMapping(form:FormData) { return save("agency",form); }
export async function saveFirmMapping(form:FormData) { return save("company",form); }

async function save(level:"global"|"agency"|"company",form:FormData) {
  const global=level==="global";
  const user=await requireRole(global?"admin":"admin_agencije");
  if(!global) await requireAccountingWrite("NALOZI");
  const agency=global?undefined:user.agencija_id ?? undefined;
  const firm=level==="company"?(await readWorkContext()).firmaId ?? undefined:undefined;
  const from=Number(field(form,"iz")), to=Number(field(form,"u"));
  const sifra=field(form,"sifra"), opis=field(form,"opis");
  const params=new URLSearchParams({iz:String(from),u:String(to),nivo:level,q:sifra});
  const path=global?"/admin/mapiranje-konta":"/agencija/podesavanja/mapiranje-konta";
  const metadata=await auditRequestMetadata();
  try {
    if ((!global&&!agency) || (level==="company" && (!firm || firm!==field(form,"firma")))) throw new ChartError("kontekst");
    if (![from,to].every(v=>Number.isSafeInteger(v)&&v>0&&v<2147483648) || from===to ||
        !/^\d{2,16}$/.test(sifra)) throw new ChartError("podaci");
    await prisma.$transaction(async tx=>{
      const plans=await tx.$queryRaw`SELECT id FROM kontni_planovi WHERE id IN (${from},${to}) ORDER BY id FOR UPDATE`;
      if (!Array.isArray(plans)||plans.length!==2) throw new ChartError("podaci");
      await checkChartActor(tx,user,level);
      if (agency) await requireAccountingAgency(tx,agency,firm??null,"NALOZI");
      const map=await mappingData(tx,from,to,{agency,firm});
      if(map.revision!==field(form,"verzija")) throw new ChartError("staro");
      const where={iz_plan_id:from,u_plan_id:to,sifra,agencija_id:agency??null,firma_id:firm??null};
      const old=await tx.preslikavanjeKonta.findFirst({where});
      const before=map.effective.get(sifra);
      const reset=field(form,"radnja")==="vrati";
      const ciljevi=[...new Set(field(form,"ciljevi").split(/[,\s]+/).filter(Boolean))];
      const automatski=field(form,"nacin")==="auto";
      if(reset) {
        if(!old?.aktivno || old.stranica) throw new ChartError("podaci");
      } else if (!opis || opis.length>900 || !ciljevi.length || ciljevi.length>50 ||
          ciljevi.some(t=>!/^\d{2,16}$/.test(t)||!map.accounts.some(a=>t.length<4?a.code.startsWith(t):a.code===t)) ||
          (automatski && (ciljevi.length!==1 || map.accounts.filter(a=>ciljevi[0].length<4?a.code.startsWith(ciljevi[0]):a.code===ciljevi[0]).length!==1))) throw new ChartError("podaci");
      const data={ciljevi,automatski,opis,aktivno:true,naziv:before?.naziv||field(form,"naziv").slice(0,250),
        vrsta:before?.vrsta??"Prilagođeno"};
      const saved=old?await tx.preslikavanjeKonta.update({where:{id:old.id},data:reset?{aktivno:false}:data})
        :await tx.preslikavanjeKonta.create({data:{...data,...where}});
      await auditLogInTransaction(tx,{korisnikId:user.id,agencijaId:agency,firmaId:firm,modul:global?"admin.kontni_plan":"agencija.kontni_plan",
        akcija:reset?"vrati_mapiranje":"sacuvaj_mapiranje",tipEntiteta:"PreslikavanjeKonta",entitetId:saved.id,
        staraVrijednost:before,novaVrijednost:saved},metadata);
    });
    revalidatePath(path);
    params.set("poruka","ok");
  } catch (e) {
    if (!(e instanceof ChartError)) throw e;
    params.set("poruka",e.message);
  }
  redirect(path+"?"+params);
}
