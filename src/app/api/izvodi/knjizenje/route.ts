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
    !(body.mode === "ready" || (body.mode === "selected" && Array.isArray(body.ids) &&
      body.ids.length <= 25000 && body.ids.every((id: unknown) => typeof id === "string" && uuid.test(id))))) {
    return new Response(null, { status: 400 });
  }

  const post = await prepareBankStatementPosting(body.companyId, body.yearId,
    body.mode === "ready" ? null : [...new Set<string>(body.ids)]);
  if (!post) return new Response(null, { status: 409 });

  const encoder = new TextEncoder();
  let connected = true;
  const stream = new ReadableStream({
    async start(controller) {
      // Losing the browser connection must not abort an accounting transaction.
      function send(event: object) {
        if (connected) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      }
      try {
        const result = await post((processed, total) => send({ processed, total }));
        send(result);
      } catch {
        send({ unconfirmed: true });
      } finally {
        if (connected) controller.close();
      }
    },
    cancel() { connected = false; }
  });
  return new Response(stream, { headers: {
    "Content-Type": "application/x-ndjson",
    "Cache-Control": "private, no-store, no-transform",
    "X-Accel-Buffering": "no"
  } });
}
