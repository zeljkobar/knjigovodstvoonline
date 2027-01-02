import { requireRole } from "@/lib/auth";
import { Chart, chartData, type ChartParams } from "@/components/chart/Chart";
import { saveGlobalAccount } from "./actions";

export default async function GlobalChart({searchParams}:{searchParams:Promise<ChartParams>}) {
  await requireRole("admin");
  const props = { level:"global" as const, params:await searchParams, action:saveGlobalAccount };
  return <Chart props={props} data={await chartData(props)}/>;
}
