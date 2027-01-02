import { requireRole } from "@/lib/auth";
import { Chart, chartData, type ChartParams } from "@/components/chart/Chart";
import { saveAgencyAccount } from "./actions";

export default async function AgencyChart({searchParams}:{searchParams:Promise<ChartParams>}) {
  const user = await requireRole("admin_agencije");
  if (!user.agencija_id) return null;
  const props = { level:"agency" as const, params:await searchParams, agency:user.agencija_id, action:saveAgencyAccount };
  return <Chart props={props} data={await chartData(props)}/>;
}
