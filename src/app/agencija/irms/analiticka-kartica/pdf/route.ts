import { NextRequest, NextResponse } from "next/server";
import { getIrmsCompany } from "@/lib/irms-context";
import { downloadIrmsAnalyticalCard, IrmsError } from "@/lib/irms-client";
import { validateIrmsCardPeriod } from "@/lib/irms-card";
import { decryptSepCredentials } from "@/lib/sep-secrets";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { auditLog } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
const running = new Set<string>();
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Cross-Origin-Resource-Policy": "same-origin" };
const failure = (message: string, status: number) => new NextResponse(message, { status, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return failure("Otvorite karticu iz aplikacije.", 403);
  const params = request.nextUrl.searchParams, expected = params.get("firma_id") ?? "";
  if (!/^[a-f0-9-]{36}$/i.test(expected)) return failure("Izaberite firmu u aplikaciji.", 400);
  let period;
  try { period = validateIrmsCardPeriod({ from: params.get("od") ?? "", to: params.get("do") ?? "", dueTo: params.get("dospijece_do") ?? "" }); }
  catch (e) { return failure(e instanceof Error ? e.message : "Neispravan period.", 400); }
  const context = await getIrmsCompany(expected, "live").catch(() => null);
  if (!context || !await hasPermission(context.user, { firmaId: context.firm.id, modul: "izvjestaji", akcija: "export" })) return failure("Firma ili pristup su promijenjeni. Vratite se na analitičku karticu.", 403);
  const disposition = params.get("download") === "1" ? "attachment" : "inline";
  const key = `${context.scope}:${disposition}`;
  if (running.has(key)) return failure("Preuzimanje kartice je već u toku. Sačekajte završetak i pokušajte ponovo.", 429);
  running.add(key);
  let credentials: ReturnType<typeof decryptSepCredentials> | undefined;
  try {
    const cert = await prisma.agencijaSepSertifikat.findFirst({ where: { agencija_id: context.agencyId, korisnik_id: context.user.id, is_deleted: false } });
    if (!cert?.sifrovani_podaci) return failure("Prvo sačuvajte svoj sertifikat u Podešavanja → SEP sertifikat.", 400);
    credentials = decryptSepCredentials(cert.sifrovani_podaci, context.scope);
    const pdf = await downloadIrmsAnalyticalCard(credentials, context.firm.pib, period);
    const fresh = await getIrmsCompany(expected, "live");
    const active = await prisma.agencijaSepSertifikat.count({ where: { id: cert.id, agencija_id: context.agencyId, korisnik_id: context.user.id, updated_at: cert.updated_at, is_deleted: false } });
    if (fresh.scope !== context.scope || fresh.firm.pib !== context.firm.pib || !active || !await hasPermission(fresh.user, { firmaId: fresh.firm.id, modul: "izvjestaji", akcija: "export" })) return failure("Firma, pristup ili sertifikat su promijenjeni. Ponovite pregled.", 409);
    await auditLog({ korisnikId: context.user.id, agencijaId: context.agencyId, firmaId: context.firm.id, modul: "irms", akcija: "EXPORT_ANALYTICAL_CARD_PDF", tipEntiteta: "Firma", entitetId: context.firm.id,
      novaVrijednost: { pib: context.firm.pib, od: period.from, do: period.to, dospijece_do: period.dueTo || null, bytes: pdf.bytes.length } });
    return new NextResponse(new Uint8Array(pdf.bytes), { headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename="IRMS-kartica-${context.firm.pib}-${period.from}-${period.to}.pdf"` } });
  } catch (error) {
    const messages: Record<string, string> = {
      NOT_AUTHORIZED: "IRMS nije potvrdio ovlašćenje sertifikata za karticu ove firme.",
      TIMEOUT: "IRMS nije odgovorio na vrijeme. Pokušajte ponovo ili izaberite kraći period.",
      LOGIN_FAILED: "IRMS prijava nije uspjela. Provjerite sačuvani sertifikat.",
      INVALID_PDF: "IRMS nije vratio ispravan PDF analitičke kartice.",
      PDF_UNAVAILABLE: "IRMS trenutno nije omogućio PDF kartice za izabrani period.",
    };
    return failure(error instanceof IrmsError ? messages[error.code] ?? "IRMS trenutno nije dostupan. Pokušajte ponovo." : "Kartica nije preuzeta. Provjerite pristup i pokušajte ponovo.", 502);
  } finally { running.delete(key); if (credentials) { credentials.pfx = ""; credentials.password = ""; credentials.jmbg = ""; } }
}
