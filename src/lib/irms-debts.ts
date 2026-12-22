import "server-only";
import { prisma } from "./prisma";
import { getIrmsCompany } from "./irms-context";
import { downloadIrmsDebts, IrmsError } from "./irms-client";
import { decryptSepCredentials } from "./sep-secrets";
import { auditLog } from "./audit";
import { validateIrmsCardPeriod } from "./irms-card";

const running = new Set<string>();
export async function readIrmsDebts(expectedFirm: string, date: string) {
  validateIrmsCardPeriod({ from: date, to: date, dueTo: "" });
  const context = await getIrmsCompany(expectedFirm, "live");
  if (running.has(context.scope)) throw new IrmsError("BUSY");
  running.add(context.scope);
  let credentials: ReturnType<typeof decryptSepCredentials> | undefined;
  try {
    const cert = await prisma.agencijaSepSertifikat.findFirst({ where: { agencija_id: context.agencyId, korisnik_id: context.user.id, is_deleted: false } });
    if (!cert?.sifrovani_podaci) throw new IrmsError("CERTIFICATE_MISSING");
    credentials = decryptSepCredentials(cert.sifrovani_podaci, context.scope);
    const rows = await downloadIrmsDebts(credentials, context.firm.pib, date);
    const fresh = await getIrmsCompany(expectedFirm, "live");
    const active = await prisma.agencijaSepSertifikat.count({ where: { id: cert.id, agencija_id: context.agencyId, korisnik_id: context.user.id, updated_at: cert.updated_at, is_deleted: false } });
    if (fresh.scope !== context.scope || fresh.firm.pib !== context.firm.pib || !active) throw new IrmsError("ACCESS_CHANGED");
    await auditLog({ korisnikId: context.user.id, agencijaId: context.agencyId, firmaId: context.firm.id, modul: "irms", akcija: "READ_REAL_TIME_DEBTS", tipEntiteta: "Firma", entitetId: context.firm.id,
      novaVrijednost: { pib: context.firm.pib, obaveze_do: date, broj_prihoda: rows.length } });
    return { rows, fetchedAt: new Date().toISOString() };
  } finally { running.delete(context.scope); if (credentials) { credentials.pfx = ""; credentials.password = ""; credentials.jmbg = ""; } }
}
