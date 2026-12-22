import Link from "next/link";
import { requireRole } from "@/lib/auth";
import styles from "@/app/pomoc/pomoc.module.css";

const file = "/admin/pretplate/uputstvo/fajl";

export default async function SubscriptionGuide() {
  await requireRole("admin");
  return <section>
    <Link href="/admin/pretplate">← Pregled i isteci</Link>
    <header className={styles.readerHeader}>
      <p className="eyebrow">UP-051 · Samo za administratora platforme</p>
      <h2>Upravljanje pretplatama i licencama</h2>
      <div className={styles.actions}>
        <a className="primary-button" href={file + "?format=pdf&preuzmi=1"}>Preuzmi PDF</a>
        <a href={file} target="_blank" rel="noreferrer">Otvori PDF u novoj kartici ↗</a>
      </div>
    </header>
    <iframe className={styles.reader} src={file + "?format=html"} title="Upravljanje pretplatama i licencama" sandbox="" />
  </section>;
}
