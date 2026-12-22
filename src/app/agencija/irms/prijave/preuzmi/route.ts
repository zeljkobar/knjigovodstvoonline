import { accountingWriteDenied } from "@/lib/accounting-write";
import { NextRequest, NextResponse } from "next/server";
import { getPublicAppUrl } from "@/lib/app-url";
import { getIrmsCompany } from "@/lib/irms-context";
import { downloadIrmsReturns, IrmsError } from "@/lib/irms-client";
import { saveIrmsReturns } from "@/lib/irms-store";
import { decryptSepCredentials } from "@/lib/sep-secrets";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 180;
const running = new Set<string>();
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
export async function POST(request: NextRequest) {
  const denied = await accountingWriteDenied("IRMS");
  if (denied) return denied;
  const origin = process.env.NODE_ENV === "production" ? getPublicAppUrl() : new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return reply({ error: "Zahtjev mora doći sa ovog sajta." }, 403);
  let context: Awaited<ReturnType<typeof getIrmsCompany>>;
  const expected = request.headers.get("x-firma-id") ?? "";
  if (!/^[a-f0-9-]{36}$/i.test(expected)) return reply({ error: "Osvježite stranicu i izaberite firmu." }, 400);
  try { context = await getIrmsCompany(expected, "import"); } catch { return reply({ error: "Firma ili pristup su promijenjeni. Osvježite stranicu." }, 403); }
  const key = context.agencyId + ":" + context.firm.id;
  if (running.has(key)) return reply({ error: "Preuzimanje za ovu firmu je već u toku." }, 429);
  running.add(key);
  const startedAt = new Date();
  let credentials: ReturnType<typeof decryptSepCredentials> | undefined;
  try {
    const cert = await prisma.agencijaSepSertifikat.findFirst({ where: { agencija_id: context.agencyId, korisnik_id: context.user.id, is_deleted: false } });
    if (!cert?.sifrovani_podaci) return reply({ error: "Prvo sačuvajte svoj sertifikat u Podešavanja → SEP sertifikat." }, 400);
    credentials = decryptSepCredentials(cert.sifrovani_podaci, context.scope);
    const result = await downloadIrmsReturns(credentials, context.firm.pib);
    const fresh = await getIrmsCompany(expected, "import");
    if (fresh.scope !== context.scope || fresh.firm.pib !== context.firm.pib) return reply({ error: "Pristup ili PIB su promijenjeni. Ponovite preuzimanje." }, 409);
    const saved = await saveIrmsReturns(context, cert, result, startedAt);
    return reply(saved);
  } catch (error) {
    const messages: Record<string, string> = {
      LOGIN_FAILED: "IRMS nije prihvatio sertifikat. Provjerite njegovo važenje i pristup portalu.",
      NOT_AUTHORIZED: "IRMS nije potvrdio ovlašćenje vašeg sertifikata za izabranu firmu.",
      TIMEOUT: "IRMS nije odgovorio na vrijeme. Pokušajte ponovo.",
      INCOMPLETE_LIST: "Lista se promijenila ili nije potpuna. Pokušajte ponovo.",
      WRONG_COMPANY: "IRMS je vratio podatke druge firme. Podaci nijesu sačuvani.",
    };
    return reply({ error: error instanceof IrmsError ? messages[error.code] ?? "IRMS trenutno nije omogućio preuzimanje. Pokušajte ponovo." : "Preuzimanje nije završeno. Provjerite sertifikat i pokušajte ponovo. Ranije sačuvane prijave ostaju dostupne." }, 502);
  } finally { running.delete(key); if (credentials) { credentials.pfx = ""; credentials.password = ""; credentials.jmbg = ""; } }
}
