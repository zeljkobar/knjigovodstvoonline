import { AdjustmentPrint } from "@/app/stampa/robno/nivelacija/AdjustmentPrint";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return AdjustmentPrint({ params, financialOnly: false });
}
