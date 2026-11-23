import { accountingPdfResponse } from "@/lib/accounting-print-pdf";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return accountingPdfResponse(request, "nalozi", (await params).id);
}
