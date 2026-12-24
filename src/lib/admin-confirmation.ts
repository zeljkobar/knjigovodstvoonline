import "server-only";
import { redirect } from "next/navigation";
import { lockActiveIdentity } from "./access-lock";
import { auditLogInTransaction } from "./audit";
import { rawPrisma } from "./prisma";
import { accessRequestMetadata, reserveFactor } from "./rate-limit";
import { readSession } from "./session";
import { validStep } from "./two-factor";

const invalid = "Radnja nije potvrđena. Unesi novi šestocifreni kod iz aplikacije Authenticator.";
const limited = "Previše pokušaja. Sačekaj 15 minuta prije nove potvrde.";

// Call after requireRole("admin"). No reusable elevation cookie or recovery code.
// Consumption is committed before any side effect, including a remote service call.
export async function checkAdminCode(id: string, form: FormData, operation: string) {
  const code = form.get("admin_otp");
  form.delete("admin_otp");
  const metadata = await accessRequestMetadata();
  return rawPrisma.$transaction(async tx => {
    if (!await lockActiveIdentity(tx, id, null)) return invalid;
    const session = await readSession(tx);
    if (session?.korisnikId !== id || session.rola !== "admin" || session.agencijaId !== null) return invalid;
    const audit = (akcija: string) => auditLogInTransaction(tx, {
      korisnikId: id, modul: "admin.potvrde", akcija, tipEntiteta: "AdminAction",
      novaVrijednost: { operation }, upisiAktivnost: false
    }, metadata);
    const attempt = await reserveFactor(tx, id);
    if (!attempt) {
      await audit("admin_2fa_limited");
      return limited;
    }
    const factor = await tx.drugiFaktor.findFirst({
      where: { korisnik_id: id, agencija_id: null, aktivirano_at: { not: null } }
    });
    const step = factor && typeof code === "string" ? validStep(factor, code.trim()) : null;
    if (step === null) {
      await audit("admin_2fa_failed");
      return invalid;
    }
    await tx.drugiFaktor.update({ where: { korisnik_id: id }, data: { zadnji_korak: step } });
    await tx.pokusajiPrijave.deleteMany({ where: attempt });
    await audit("admin_2fa_verified");
    return null;
  });
}

export async function requireAdminCode(id: string, form: FormData, operation: string) {
  const error = await checkAdminCode(id, form, operation);
  if (error) redirect("/admin?potvrda=" + (error === limited ? "limit" : "kod"));
}
