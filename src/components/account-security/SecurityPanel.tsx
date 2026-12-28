"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { manageSecurity, type SecurityResult } from "./actions";
import { AdminCode } from "./AdminCode";
import styles from "./security.module.css";

type Device = { id: string; name: string; expires: string; current: boolean };
type Props = { platform: boolean; enabled: boolean; remaining: number; recovery: boolean; sessions: Device[]; devices: Device[] };

function Password() {
  return <label>Trenutna lozinka<input name="lozinka" type="password" required autoComplete="current-password" /></label>;
}

export function SecurityPanel({ platform, enabled, remaining, recovery, sessions, devices }: Props) {
  const [result, setResult] = useState<SecurityResult>({});
  const [pending, start] = useTransition();
  function submit(data: FormData) {
    start(async () => {
      const response = await manageSecurity(data);
      setResult(previous => response.error ? { qr: previous.qr, error: response.error } : response);
    });
  }
  function deviceList(list: Device[], trusted: boolean) {
    return list.map(item => <div key={item.id} className={styles.row}>
      <div><strong>{item.name}</strong>{item.current && " · Trenutni"}<small>Važi do {item.expires}</small></div>
      {(trusted || !item.current) && <form data-review-allowed action={submit}>
        <input type="hidden" name="radnja" value={trusted ? "revoke" : "signout"} />
        <input type="hidden" name="id" value={item.id} />
        {platform && <AdminCode disabled={pending} />}
        <button className={styles.secondary} disabled={pending}>{trusted ? "Ukloni" : "Odjavi"}</button>
      </form>}
    </div>);
  }

  return <>
    <section className={styles.card}>
      <div className={styles.heading}>
        <h3>Dvofaktorska prijava</h3>
        <strong className={enabled ? styles.active : styles.inactive}>{enabled ? "Uključena" : "Nije uključena"}</strong>
      </div>
      {result.error && <p className={styles.error} role="alert">{result.error}</p>}
      {result.message && <p role="status">{result.message}</p>}
      {pending && <small role="status">Provjera je u toku…</small>}

      {result.codes ? <div>
        <h3>Sačuvaj rezervne kodove</h3>
        <p>Svaki kod možeš koristiti jednom ako nemaš telefon. Kodovi su prikazani samo sada. Čuvaj ih na sigurnom mjestu odvojeno od telefona i lozinke.</p>
        <div className={styles.codes}>{result.codes.map(code => <code key={code}>{code}</code>)}</div>
        <div className={styles.buttons}>
          <button type="button" className={styles.secondary} onClick={() => {
            const url = URL.createObjectURL(new Blob([result.codes!.join("\n")], { type: "text/plain" }));
            const anchor = document.createElement("a");
            anchor.download = "rezervni-kodovi.txt";
            anchor.href = url;
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}>Preuzmi kodove</button>
          <button type="button" onClick={() => setResult({})}>Sačuvao sam kodove</button>
        </div>
      </div> : result.qr && !enabled ? <div className={styles.setup}>
        <Image unoptimized src={result.qr} width={280} height={280} alt="QR kod za povezivanje Authenticator aplikacije" />
        <div>
          <h3>Poveži telefon</h3>
          <p>U aplikaciji Google Authenticator ili Microsoft Authenticator dodaj nalog i skeniraj QR kod. Ne dijeli ga ni sa kim.</p>
          <p>Unesi šestocifreni kod u roku od 10 minuta. Nakon potvrde odjavićemo ostale sesije.</p>
          <form data-review-allowed action={submit}>
            <input type="hidden" name="radnja" value="confirm" />
            <label>Kod iz aplikacije<input className={styles.otp} name="kod" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" placeholder="000000" maxLength={6} required /></label>
            <button disabled={pending}>Uključi zaštitu</button>
          </form>
          <form data-review-allowed action={submit}>
            <input type="hidden" name="radnja" value="cancel" />
            <button disabled={pending} className={styles.secondary}>Odustani</button>
          </form>
        </div>
      </div> : !enabled ? <>
        <p>Pri prijavi ćeš uz lozinku unositi i kod sa telefona. Pripremi Google Authenticator ili Microsoft Authenticator, pa potvrdi lozinku za prikaz QR koda.</p>
        <form data-review-allowed action={submit}>
          <input type="hidden" name="radnja" value="begin" />
          <Password />
          <button disabled={pending}>Prikaži QR kod</button>
        </form>
        <small>Zaštita se uključuje tek nakon potvrde koda sa telefona.</small>
      </> : <>
        {platform && <p>Svaka nova prijava traži lozinku i kod. Prije zamjene telefona prenesi nalog kroz aplikaciju Authenticator i provjeri prijavu na novom telefonu.</p>}
        {recovery && !platform && <p role="status">Ako si izgubio telefon, za povezivanje novog isključi zaštitu pomoću lozinke i drugog rezervnog koda, pa je odmah ponovo uključi.</p>}
        <p>Preostalo rezervnih kodova <strong>{remaining} od 10</strong>. Za novu prijavu sačekaj da se kod na telefonu promijeni.</p>
        {platform && <details>
          <summary>Promijeni administratorsku lozinku</summary>
          <p>Koristi jedinstvenu lozinku od najmanje 16 znakova i najviše 72 bajta. Promjena odjavljuje ostale sesije.</p>
          <form data-review-allowed action={submit}>
            <input type="hidden" name="radnja" value="password" />
            <Password />
            <label>Nova lozinka<input name="nova" type="password" required minLength={16} maxLength={72} autoComplete="new-password" /></label>
            <label>Ponovi novu lozinku<input name="potvrda" type="password" required minLength={16} maxLength={72} autoComplete="new-password" /></label>
            <label>Novi kod sa telefona ili rezervni kod<input name="kod" autoComplete="one-time-code" required maxLength={40} /></label>
            <button disabled={pending}>Promijeni lozinku</button>
          </form>
        </details>}
        {(platform ? ["regenerate"] : ["regenerate", "disable"]).map(action => {
          const disable = action === "disable";
          return <details key={action}>
            <summary>{disable ? "Isključi zaštitu ili promijeni telefon" : "Generiši nove rezervne kodove"}</summary>
            <p>{disable ? "Nakon isključivanja za prijavu će biti dovoljna lozinka. Za povezivanje novog telefona ponovo uključi zaštitu." : "Svih deset ranijih kodova prestaće da važe."} Ostale sesije i povjerenje uređajima biće opozvani.</p>
            <form data-review-allowed action={submit}>
              <input type="hidden" name="radnja" value={action} />
              <Password />
              <label>Novi kod sa telefona ili rezervni kod<input name="kod" autoComplete="one-time-code" required maxLength={40} /></label>
              <button disabled={pending} className={disable ? styles.danger : undefined}>{disable ? "Isključi zaštitu" : "Zamijeni kodove"}</button>
            </form>
          </details>;
        })}
      </>}
    </section>
    {!result.codes && !result.qr && <section className={styles.card}>
      <h3>Aktivne sesije</h3>
      {deviceList(sessions, false)}
      {enabled && !platform && <>
        <h3>Pouzdani uređaji</h3>
        <p>Uklanjanjem povjerenja ponovo se traži kod pri sljedećoj prijavi. Aktivnu sesiju možeš odjaviti iznad.</p>
        {devices.length ? deviceList(devices, true) : <small>Nema zapamćenih uređaja.</small>}
      </>}
      {(devices.length > 0 || sessions.length > 1) && <form data-review-allowed action={submit}>
        <input type="hidden" name="radnja" value="revokeAll" />
        {platform && <AdminCode disabled={pending} />}
        <button disabled={pending} className={styles.secondary}>Odjavi ostale sesije i ukloni sva povjerenja</button>
      </form>}
    </section>}
  </>;
}
