import { Chart, chartData, type ChartParams } from "@/components/chart/Chart";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { saveCompanyAccount } from "../../podesavanja/kontni-plan/actions";

export default async function CompanyChart({searchParams}:{searchParams:Promise<ChartParams>}) {
  const user=await requireRole("admin_agencije");
  if (!user.agencija_id) return null;
  const params=await searchParams;
  const firms=await prisma.firma.findMany({
    where:{agencija_id:user.agencija_id,aktivan:true,is_deleted:false},
    select:{id:true,naziv:true,pib:true}, orderBy:{naziv:"asc"}
  });
  const selectedId=params.firma || (await readWorkContext()).firmaId;
  const selected=firms.find(f=>f.id===selectedId);
  const props={level:"company" as const,params,agency:user.agencija_id,selected,firms,action:saveCompanyAccount};
  return <Chart props={props} data={selected ? await chartData(props) : null}/>;
}
