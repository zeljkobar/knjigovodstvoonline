import "server-only";
import { isIP } from "node:net";
import type { Prisma } from "@prisma/client";
import { alertHeading } from "./security-alerts";
import { browserName } from "./two-factor";
import { deploySites } from "./deploy-status";

export const alertFields = {
  modul: true, akcija: true, created_at: true, ip_adresa: true, user_agent: true, nova_vrijednost: true
} as const;

export function alertMessage(event: Prisma.AuditLogGetPayload<{ select: typeof alertFields }>) {
  const heading = alertHeading(event.modul, event.akcija);
  if (!heading) return null;
  const time = event.created_at.toLocaleString("sr-Latn-ME", {
    timeZone: "Europe/Podgorica", dateStyle: "short", timeStyle: "medium"
  });
  const ip = event.ip_adresa && isIP(event.ip_adresa) ? event.ip_adresa : "nije dostupna";
  const site = event.akcija === "deploy_accepted"
    ? deploySites.find(item => item.id === (event.nova_vrijednost as { site?: string } | null)?.site) : null;
  const local = process.env.NODE_ENV === "development";
  return {
    subject: (local ? "[Summa Summarum · lokalno] " : "[Summa Summarum] ") + heading,
    text: [
      heading,
      local ? "Administratorski nalog platforme · lokalna aplikacija" : "Administratorski nalog platforme",
      ...(site ? ["Sajt · " + site.name] : []),
      ...(["login_failed", "2fa_failed"].includes(event.akcija)
        ? ["Najmanje tri neuspješna pokušaja u posljednjih 15 minuta. Podaci ispod odnose se na posljednji pokušaj."] : []),
      "",
      "Vrijeme · " + time + " (Podgorica)",
      "IP adresa · " + ip,
      "Preglednik · " + browserName(event.user_agent),
      "",
      "Ako ne prepoznaješ ovu aktivnost, otvori aplikaciju direktno i provjeri Bezbjednost naloga. Odjavi ostale sesije i promijeni lozinku ako sumnjaš da neko ima pristup.",
      "Ne šalji nikome lozinku, kod iz aplikacije Authenticator ili rezervne kodove."
    ].join("\n")
  };
}
