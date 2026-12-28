import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { rawPrisma as db } from "@/lib/prisma";
import { currentDigest } from "@/lib/session";
import { factorCookie, canManageSecurity } from "@/lib/two-factor";
import { OwnerAlerts } from "./OwnerAlerts";
import { SecurityPanel } from "./SecurityPanel";
import styles from "./security.module.css";

const labels = {
  admin_2fa_verified: "Potvrđena administratorska radnja", admin_2fa_failed: "Odbijena potvrda administratorske radnje",
  admin_2fa_limited: "Previše pokušaja potvrde administratorske radnje",
  password_changed: "Promijenjena lozinka",
  login: "Uspješna prijava", logout: "Odjava", login_failed: "Neuspješna prijava",
  "2fa_enabled": "Zaštita uključena", "2fa_disabled": "Zaštita isključena",
  "2fa_failed": "Pogrešan ili iskorišćen kod", "2fa_recovery": "Prijava rezervnim kodom",
  "2fa_codes_replaced": "Zamijenjeni rezervni kodovi", "2fa_device_trusted": "Zapamćen uređaj",
  "2fa_device_revoked": "Ukinuto povjerenje", "2fa_revoke_all": "Opozvane druge sesije i povjerenje",
  "2fa_settings_failed": "Neuspješna potvrda izmjene", "2fa_limited": "Ograničeni pokušaji",
  "2fa_trusted_login": "Prijava na pouzdanom uređaju", session_revoked: "Sesija odjavljena na daljinu"
};

function date(value: Date) {
  return value.toLocaleString("sr-Latn-ME", { timeZone: "Europe/Podgorica", dateStyle: "short", timeStyle: "short" });
}

export async function AccountSecurity({ role, recovery }: {
  role: "admin" | "admin_agencije";
  recovery: boolean;
}) {
  const user = await requireRole(role);
  if (!canManageSecurity(user)) notFound();
  const where = { korisnik_id: user.id, expires_at: { gt: new Date() } };
  const select = { id: true, token_hash: true, opis: true, expires_at: true };
  const [factor, sessions, devices, events, session, trusted] = await Promise.all([
    db.drugiFaktor.findUnique({ where: { korisnik_id: user.id, agencija_id: user.agencija_id }, select: { aktivirano_at: true, rezervni_kodovi: true } }),
    db.korisnickaSesija.findMany({ where, select, orderBy: { expires_at: "desc" } }),
    db.pouzdaniUredjaj.findMany({ where, select, orderBy: { expires_at: "desc" } }),
    db.auditLog.findMany({
      where: { korisnik_id: user.id, agencija_id: user.agencija_id, modul: { in: role === "admin" ? ["auth", "admin.potvrde"] : ["auth"] }, akcija: { in: Object.keys(labels) } },
      orderBy: { created_at: "desc" }, take: 10, select: { id: true, akcija: true, created_at: true }
    }),
    currentDigest(), factorCookie("trusted")
  ]);
  if (role === "admin" && !factor?.aktivirano_at) notFound();
  const rows = (items: typeof sessions, digest: string | null) => items.map(item => ({
    id: item.id, name: item.opis, expires: date(item.expires_at), current: item.token_hash === digest
  }));
  return <div className={styles.stack}>
    <header><p className="eyebrow">Moj profil · {user.korisnicko_ime}</p><h2>Bezbjednost naloga</h2></header>
    <SecurityPanel platform={role === "admin"} enabled={!!factor?.aktivirano_at} remaining={factor?.rezervni_kodovi.length ?? 0}
      recovery={recovery} sessions={rows(sessions, session)} devices={rows(devices, trusted)} />
    {role === "admin" && <OwnerAlerts ownerId={user.id} />}
    <section className={styles.card}>
      <h3>Posljednje aktivnosti</h3>
      {events.map(event => <div className={styles.row} key={event.id}>
        <span>{labels[event.akcija as keyof typeof labels]}</span><small>{date(event.created_at)}</small>
      </div>)}
    </section>
  </div>;
}
