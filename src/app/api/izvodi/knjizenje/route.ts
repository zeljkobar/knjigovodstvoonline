import { postingBatchSize } from "@/lib/bank-posting-batch";
import { accountingWriteDenied } from "@/lib/accounting-write";
import { prepareBankStatementPosting } from "@/lib/bank-statement-service";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? new URL(request.url).host;
  if (origin !== `https://${host}` && origin !== `http://${host}`) {
    return new Response(null, { status: 403 });
  }
  const denied = await accountingWriteDenied("IZVODI", "NALOZI");
  if (denied) return denied;
  if (request.headers.get("content-type") !== "application/json") return new Response(null, { status: 415 });
  if (Number(request.headers.get("content-length")) > 1048576) return new Response(null, { status: 413 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.companyId !== "string" || !uuid.test(body.companyId) ||
    typeof body.yearId !== "string" || !uuid.test(body.yearId) ||
    !(body.mode === "plan" || ((body.mode === "batch" || body.mode === "preview") && Array.isArray(body.ids) &&
      body.ids.length > 0 && body.ids.length <= postingBatchSize &&
      body.ids.every((id: unknown) => typeof id === "string" && uuid.test(id))))) {
    return new Response(null, { status: 400 });
  }
  const posting = await prepareBankStatementPosting(body.companyId, body.yearId);
  if (!posting) return new Response(null, { status: 409 });
  const ids = body.mode === "plan" ? [] : [...new Set<string>(body.ids)];
  const result = body.mode === "plan"
    ? { ids: await posting.readyIds() }
    : body.mode === "preview" ? await posting.preview(ids) : await posting.post(ids);
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
