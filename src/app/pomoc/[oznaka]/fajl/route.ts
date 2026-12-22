import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { findUserGuide } from "@/lib/user-guides";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ oznaka: string }> }) {
  const guide = findUserGuide((await params).oznaka);
  const query = new URL(request.url).searchParams;
  const format = query.get("format") ?? "pdf";
  if (!guide || !["pdf", "html"].includes(format)) return new Response("Uputstvo nije pronađeno.", { status: 404 });
  // Only a completed, allowlisted document can select a path. No user-supplied filesystem paths.
  try {
    const root = await realpath(path.join(process.cwd(), "upustva"));
    const filename = await realpath(path.resolve(process.cwd(), guide.pdf.replace(/\.pdf$/, `.${format}`)));
    if (!filename.startsWith(root + path.sep) || filename.startsWith(path.join(root, "admin") + path.sep)) {
      return new Response("Uputstvo nije pronađeno.", { status: 404 });
    }
    const file = await readFile(filename);
    const headers: Record<string, string> = { "Content-Type": format === "pdf" ? "application/pdf" : "text/html; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache", "Content-Disposition": `${query.get("preuzmi") === "1" ? "attachment" : "inline"}; filename="${guide.code}.${format}"` };
    if (format === "html") {
      headers["Content-Security-Policy"] = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox";
      const responsive = "<style>@media screen{html,body{margin:0;background:#eef3f8}.page{width:100%;max-width:210mm;height:auto;min-height:0;margin:0 auto 18px;padding:clamp(18px,5vw,64px);overflow:visible}.page footer{position:static;margin-top:40px}figure img{max-width:100%}h1{overflow-wrap:anywhere}}</style>";
      return new Response(file.toString("utf8").replace(/<\/head>|<body>/i, match => responsive + match), { headers });
    }
    return new Response(new Uint8Array(file), { headers });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Response("Uputstvo trenutno nije dostupno.", { status: 404 });
    throw error;
  }
}
