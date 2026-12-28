import Link from "next/link";
import type { ReactNode } from "react";
import { capacityUsage } from "@/lib/agency-capacity";
import { accountingChecksEnabled } from "@/lib/accounting-restriction";
import { prisma } from "@/lib/prisma";

export function CapacityWarning({ children, closeHref }: { children: ReactNode; closeHref: string }) {
  return <aside className="accounting-notice capacity-warning" role="alert">
    <span>{children}</span>
    <Link href="/agencija/podesavanja/pretplata">Moja pretplata</Link>
    <Link href={closeHref} replace scroll={false} aria-label="Zatvori upozorenje">Zatvori</Link>
  </aside>;
}

export async function AgencyCapacity({ agency, resource, closeHref }: {
  agency: string | null; resource: "firms" | "users"; closeHref: string;
}) {
  if (!agency || !accountingChecksEnabled()) return null;
  const { count, limit } = await capacityUsage(prisma, agency, resource);
  const firms = resource === "firms";
  return <CapacityWarning closeHref={closeHref}>
    {limit != null && count >= limit ? <>
      <strong>{firms ? "Nema slobodnog mjesta za dodatnu aktivnu firmu." : "Nema slobodnog mjesta za dodatnog radnika."}</strong>{" "}
      {firms ? "Aktivne firme" : "Administratori i radnici"} · {count} / {limit}.{" "}
      {firms
        ? "Arhivirajte firmu koju više ne vodite ili zatražite dodatno mjesto."
        : "Deaktivirajte nalog koji više ne koristite ili zatražite dodatno mjesto za radnika."}
    </> : "Promjena nije sačuvana. Provjerite raspoloživa mjesta prije ponovnog pokušaja."}
  </CapacityWarning>;
}
