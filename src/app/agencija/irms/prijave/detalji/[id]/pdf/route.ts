import { NextRequest, NextResponse } from "next/server";
import { getIrmsDocument } from "@/lib/irms-document";
import { getIrmsCompany } from "@/lib/irms-context";
import { downloadIrmsPdf, IrmsError } from "@/lib/irms-client";
import { decryptSepCredentials } from "@/lib/sep-secrets";
import { prisma } from "@/lib/prisma";
import { auditLog } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
const running = new Set<string>();
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Cross-Origin-Resource-Policy": "same-origin" };
const failure = (message: string, status: number) => new NextResponse(message, { status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return failure("Otvorite prijavu iz aplikacije.", 403);
  const { id } = await params;
  const context = await getIrmsDocument(id, request.nextUrl.searchParams.get("firma_id") ?? "", true).catch(() => null);
  if (!context) return failure("Prijava nije dostupna u aktivnoj firmi. Vratite se na listu prijava i provjerite izbor firme.", 404);
  const key = `${context.scope}:${request.nextUrl.searchParams.get("download") === "1" ? "download" : "preview"}`;
  if (running.has(key)) return failure("Preuzimanje PDF-a je već u toku. Sačekajte završetak i pokušajte ponovo.", 429);
  running.add(key);
  let credentials: ReturnType<typeof decryptSepCredentials> | undefined;
  try {
    const cert = await prisma.agencijaSepSertifikat.findFirst({ where: { agencija_id: context.agencyId, korisnik_id: context.user.id, is_deleted: false } });
    if (!cert?.sifrovani_podaci) return failure("Prvo sačuvajte svoj sertifikat u Podešavanja → SEP sertifikat.", 400);
    credentials = decryptSepCredentials(cert.sifrovani_podaci, context.scope);
    const pdf = await downloadIrmsPdf(credentials, context.firm.pib, id);
    const fresh = await getIrmsCompany(context.firm.id);
    const active = await prisma.agencijaSepSertifikat.count({ where: { id: cert.id, agencija_id: context.agencyId, korisnik_id: context.user.id, updated_at: cert.updated_at, is_deleted: false } });
    if (fresh.scope !== context.scope || fresh.firm.pib !== context.firm.pib || !active) return failure("Pristup, firma ili sertifikat su promijenjeni. Osvježite listu prijava.", 409);
    // Recheck document scope/export permission after the remote operation too.
    await getIrmsDocument(id, context.firm.id, true);
    await auditLog({ korisnikId: context.user.id, agencijaId: context.agencyId, firmaId: context.firm.id, modul: "irms", akcija: "EXPORT_PDF", tipEntiteta: "IrmsPrijava", entitetId: context.documentId,
      novaVrijednost: { irms_id: id, pib: context.firm.pib, vrsta: pdf.row.type, bytes: pdf.bytes.length } });
    const disposition = request.nextUrl.searchParams.get("download") === "1" ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(pdf.bytes), { headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename="IRMS-${context.firm.pib}-${id}.pdf"` } });
  } catch (error) {
    const messages: Record<string, string> = {
      NOT_AUTHORIZED: "IRMS nije potvrdio vaše ovlašćenje za ovu prijavu.",
      WRONG_COMPANY: "IRMS je vratio podatke druge firme. PDF nije preuzet.",
      WRONG_RETURN: "IRMS nije vratio traženu prijavu. PDF nije preuzet.",
      PDF_UNAVAILABLE: "IRMS trenutno nema dostupan PDF za ovu prijavu.",
      INVALID_PDF: "IRMS nije vratio ispravan PDF. Pokušajte ponovo kasnije.",
      TIMEOUT: "IRMS nije odgovorio na vrijeme. Pokušajte ponovo.",
      LOGIN_FAILED: "IRMS prijava sertifikatom nije uspjela. Provjerite sačuvani sertifikat.",
    };
    return failure(error instanceof IrmsError ? messages[error.code] ?? "IRMS trenutno nije dostupan. Pokušajte ponovo." : "PDF nije preuzet. Provjerite pristup i pokušajte ponovo.", 502);
  } finally { running.delete(key); if (credentials) { credentials.pfx = ""; credentials.password = ""; credentials.jmbg = ""; } }
}
