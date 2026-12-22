import type { AgencijaPretplata } from "@prisma/client";
import { periodState } from "@/lib/subscription-policy";
import { Decision, type Target } from "./Forms";
import css from "../catalog.module.css";
import styles from "./subscription.module.css";

export const states = {
  ACTIVE: "Aktivna", EXPIRED: "Istekla", NOT_STARTED: "Zakazana", READ_ONLY: "Samo pregled",
  UNCONFIGURED: "Nepotvrđeni uslovi", INVALID_TERMS: "Provjerite uslove"
};

type Contract = Pick<AgencijaPretplata, "paket_id" | "pocinje_at" | "istice_at" | "samo_pregled" | "status" | "vrsta">;

export function RenewalOptions({ target }: { target: Target }) {
  return <div className={styles.actions}>
    <Decision target={target} operation="month" label="Produži mjesec"/>
    <Decision target={target} operation="year" label="Produži godinu"/>
  </div>;
}

export function SubscriptionStatus({ contract, day, target, agencyActive }: {
  contract: Contract | null; day: Date; target: Target; agencyActive: boolean
}) {
  const state = contract?.paket_id ? periodState(contract, day, "ACCOUNTING") : "UNCONFIGURED";
  const manual = contract?.samo_pregled;
  const suspended = contract && ["PAUZIRANA", "BLOKIRANA", "DEAKTIVIRANA"].includes(contract.status);
  return <div className={styles.access}>
    <strong className={styles.badge} data-state={state}>{contract ? states[state] : "Bez paketa"}</strong>
    {state === "EXPIRED" ? <details className={styles.renew}>
      <summary className={css.secondary}>Produži pretplatu</summary>
      <p>Obnova počinje danas, bez retroaktivne naplate pauze.</p>
      {manual && <p>Ručno ograničenje ostaje uključeno i poslije obnove.</p>}
      <RenewalOptions target={target}/>
    </details> : state === "UNCONFIGURED" ? <a href="#dodjela" className={css.secondary}>Dodijeli paket</a>
      : state === "READ_ONLY" && (!agencyActive || suspended) ? <small>
        {agencyActive ? "Provjerite status ugovora." : "Agencija je deaktivirana."}
      </small> : (state === "ACTIVE" || state === "READ_ONLY") &&
        <Decision target={target} operation="review" label={manual ? "Aktiviraj pristup" : "Ograniči pristup"}/>}
  </div>;
}
