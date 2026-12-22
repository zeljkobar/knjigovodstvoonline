import { capacityUsage } from "@/lib/agency-capacity";
import { accountingChecksEnabled } from "@/lib/accounting-restriction";
import { prisma } from "@/lib/prisma";

export async function AgencyCapacity({ agency, resource }: {
  agency: string | null; resource: "firms" | "users";
}) {
  if (!agency || !accountingChecksEnabled()) return null;
  const { count, limit } = await capacityUsage(prisma, agency, resource);
  if (limit === undefined) return null;
  const firms = resource === "firms";
  const full = limit !== null && count >= limit;
  return <p className={full ? "admin-message" : "muted-text"} role="status">
    <strong>{firms ? "Aktivne firme" : "Administratori i radnici"} · {count} / {limit ?? "bez limita"}</strong>
    {!firms && " · Klijenti i fiskalni operateri ne zauzimaju mjesta."}
    {full && <> {count > limit ? "Limit je prekoračen." : "Dostignut je limit."} Za novo mjesto
      {firms ? " arhivirajte firmu koju više ne vodite" : " deaktivirajte nalog koji se više ne koristi"} ili
      zatražite povećanje limita od administratora platforme. Nema automatske doplate.</>}
  </p>;
}
