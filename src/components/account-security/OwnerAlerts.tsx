import { rawPrisma } from "@/lib/prisma";
import { alertRecipient, localAlertOwner } from "@/lib/security-alerts";
import { alertFields, alertMessage } from "@/lib/security-alert-message";
import { ownerEmailPaused } from "@/lib/security-alert-worker";
import styles from "./security.module.css";

const stateNames: Record<string, string> = {
  PREGLED: "Lokalni pregled", CEKA: "Čeka slanje", SLANJE: "Slanje u toku",
  POSLATO: "SMTP prihvatio", GRESKA: "Slanje nije uspjelo"
};

export async function OwnerAlerts({ ownerId }: { ownerId: string }) {
  if (localAlertOwner() !== ownerId) return null;
  const recipient = alertRecipient();
  const alerts = await rawPrisma.adminObavjestenje.findMany({
    where: { audit: { korisnik_id: ownerId, firma_id: null, agencija_id: null } },
    select: { audit_id: true, status: true, audit: { select: alertFields } },
    orderBy: { created_at: "desc" }, take: 10
  });
  return <section className={styles.card}>
    <div className={styles.heading}>
      <h3>Bezbjednosna obavještenja</h3>
      <span className={styles.inactive}>{recipient ? "Lokalni email" : "Samo pregled"}</span>
    </div>
    {recipient && <p>Primalac · {recipient.email}</p>}
    {recipient && !ownerEmailPaused() && !alerts.some(item => item.status === "POSLATO") &&
      <small>SMTP još nije potvrdio prijem nijednog upozorenja prikazanog u ovoj listi.</small>}
    {ownerEmailPaused() && <p className={styles.error} role="alert">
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
