import { accountingPdfResponse } from "@/lib/accounting-print-pdf";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return accountingPdfResponse(request, "dnevnik-knjizenja");
}
