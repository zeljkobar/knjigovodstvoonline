import { rawPrisma } from "@/lib/prisma";
import { alertRecipient, alertOwner } from "@/lib/security-alerts";
import { alertFields, alertMessage } from "@/lib/security-alert-message";
import { ownerEmailPaused } from "@/lib/security-alert-worker";
import styles from "./security.module.css";

const stateNames: Record<string, string> = {
  PREGLED: "Samo pregled", CEKA: "Čeka slanje", SLANJE: "Slanje u toku",
  POSLATO: "SMTP prihvatio", GRESKA: "Slanje nije uspjelo"
};

export async function OwnerAlerts({ ownerId }: { ownerId: string }) {
  if (alertOwner() !== ownerId) return null;
  const recipient = alertRecipient();
  const paused = !!recipient && ownerEmailPaused();
  const alerts = await rawPrisma.adminObavjestenje.findMany({
    where: { audit: { korisnik_id: ownerId, firma_id: null, agencija_id: null } },
    select: { audit_id: true, status: true, primalac_hash: true, audit: { select: alertFields } },
    orderBy: { created_at: "desc" }, take: 10
  });
  return <section className={styles.card}>
    <div className={styles.heading}>
      <h3>Bezbjednosna obavještenja</h3>
      <span className={styles.inactive}>{paused ? "Slanje pauzirano" : recipient ? "Email" : "Samo pregled"}</span>
    </div>
    {recipient && <p>Primalac · {recipient.email}</p>}
    {!recipient && <small>{process.env.ADMIN_SECURITY_EMAIL_MODE === "smtp"
      ? "Slanje nije dostupno. Provjeri adresu primaoca, SMTP podešavanja i pozadinske poslove na serveru."
      : "Obavještenja se bilježe ovdje. Slanje emailom nije uključeno."}</small>}
    {recipient && !paused && !alerts.some(item => item.status === "POSLATO" && item.primalac_hash === recipient.hash) &&
      <small>SMTP još nije potvrdio prijem nijednog upozorenja prikazanog u ovoj listi.</small>}
    {paused && <p className={styles.error} role="alert">
      SMTP server je odbio prijavu. Poruke čekaju ispravku podešavanja i ponovno pokretanje servera.
    </p>}
    <p>Obavještenje se bilježi za novi preglednik ili promjenu IP adrese, tri neuspješne prijave u 15 minuta,
      upotrebu rezervnog koda, promjenu lozinke, pokretanje backupa ili deploya i kreiranje ili zamjenu API ključa.</p>
    {!alerts.length && <small>Još nema obavještenja. Prikaz statusa se ažurira kad osvježiš stranicu.</small>}
    {alerts.map(item => {
      const message = alertMessage(item.audit);
      return message && <details key={item.audit_id}>
        <summary>{stateNames[item.status]} · {message.subject}</summary>
        <p style={{ whiteSpace: "pre-line" }}>{message.text}</p>
      </details>;
    })}
  </section>;
}
