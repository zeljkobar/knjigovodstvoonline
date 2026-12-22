import { readFile } from "node:fs/promises";
import path from "node:path";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Frame-Options": "SAMEORIGIN"
  });
  const missing = () => new Response("Uputstvo nije pronađeno.", { status: 404, headers });
  // A direct file request never goes through the admin layout.
  if ((await getCurrentUser())?.rola !== "admin") return missing();
  const query = new URL(request.url).searchParams;
  const format = query.get("format") ?? "pdf";
  if (format !== "pdf" && format !== "html") return missing();
  const filename = "UP-051_Upravljanje_pretplatama." + format;
  try {
    const bytes = await readFile(path.join(process.cwd(), "upustva", "admin", filename));
    headers.set("Content-Type", format === "pdf" ? "application/pdf" : "text/html; charset=utf-8");
    headers.set("Content-Disposition", (query.get("preuzmi") === "1" ? "attachment" : "inline") +
      '; filename="' + filename + '"');
    if (format === "html") {
      headers.set("Content-Security-Policy", "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox");
    }
    return new Response(new Uint8Array(bytes), { headers });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return missing();
    throw error;
  }
}
