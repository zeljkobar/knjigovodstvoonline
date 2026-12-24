import { redirect } from "next/navigation";
import { rawPrisma } from "@/lib/prisma";
import { factorCookie, trustDays } from "@/lib/two-factor";
import { cancelLogin, confirmLogin } from "./actions";
import styles from "@/components/account-security/security.module.css";

export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ greska?: string }> }) {
  const token_hash = await factorCookie("challenge");
  const challenge = token_hash && await rawPrisma.provjeraPrijave.findFirst({
    where: { token_hash, expires_at: { gt: new Date() } }, select: { faktor: { select: { agencija_id: true } } }
  });
  if (!challenge) redirect("/?greska=provjera");

  return <main className={styles.center}>
    <section className={styles.card}>
      <p className="eyebrow">Summa Summarum · Korak 2 od 2</p>
      <h1>Potvrdi prijavu</h1>
      <p>Unesi šestocifreni kod iz aplikacije Authenticator. Za potvrdu imaš pet minuta od unosa lozinke.</p>
      {(await searchParams).greska === "kod" && <p className={styles.error} role="alert">Kod nije ispravan ili je već korišćen. Sačekaj novi kod pa pokušaj ponovo.</p>}
      <form action={confirmLogin}>
        <label>Kod za prijavu<input autoFocus required className={styles.otp} name="kod" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="000000" /></label>
        {challenge.faktor.agencija_id && <><label className={styles.check}><input type="checkbox" name="povjerenje" value="da" /> Zapamti ovaj preglednik {trustDays(challenge.faktor.agencija_id)} dana</label>
        <small>Koristi samo na svom uređaju. Lozinka će i dalje biti obavezna.</small></>}
        <button>Potvrdi prijavu</button>
      </form>
      <details>
        <summary>Nemam telefon · Koristi rezervni kod</summary>
        <p>Rezervni kod važi jednom. Njegovom upotrebom odjavićeš druge sesije i opozvati povjerenje svim uređajima.</p>
        <form action={confirmLogin}>
          <label>Rezervni kod<input name="kod" autoComplete="off" maxLength={40} required /></label>
          <button>Prijavi se rezervnim kodom</button>
        </form>
      </details>
      <form action={cancelLogin}><button className={styles.secondary}>Odustani i vrati se na prijavu</button></form>
    </section>
  </main>;
}
