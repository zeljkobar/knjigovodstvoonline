import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAnyRole } from "@/lib/auth";
import { adminGuides } from "@/lib/admin-guides";
import "@/app/agencija/accounting-ui.css";
import styles from "@/app/pomoc/pomoc.module.css";

export const metadata = { title: "Administratorska uputstva", robots: { index: false, follow: false } };

export default async function AdminGuidePage({ searchParams }: { searchParams: Promise<{ oznaka?: string }> }) {
  const user = await requireAnyRole(["admin", "admin_agencije"]);
  const guides = adminGuides(user.rola);
  const { oznaka } = await searchParams;
  const guide = guides.find(item => item.code === oznaka);
  if (oznaka !== undefined && !guide) notFound();
  const file = "/uputstva-administratora/fajl?oznaka=" + guide?.code;
  return <main className={user.rola === "admin_agencije" ? `${styles.page} ${styles.agencyGuides} accounting-ui` : styles.page}>
    <nav className={styles.nav}>
      <Link href={user.rola === "admin" ? "/admin" : "/agencija"}>← Povratak u program</Link>
      {guide && <Link href="/uputstva-administratora">Sva administratorska uputstva</Link>}
    </nav>
    {guide ? <>
      <header className={styles.readerHeader}>
        <p className="eyebrow">{guide.code} · Administratorska uputstva</p>
        <h1>{guide.title}</h1>
        <div className={styles.actions}>
          <a className="primary-button" href={file + "&preuzmi=1"}>Preuzmi PDF</a>
          <a href={file} target="_blank" rel="noreferrer">Otvori PDF u novoj kartici ↗</a>
        </div>
      </header>
      <iframe className={styles.reader} title={guide.title} src={file + "&format=html"} sandbox="" />
    </> : <>
      <header className={styles.hero}><h1>Administratorska uputstva</h1>
        <p>Izaberite postupak za čitanje ili preuzimanje PDF-a.</p></header>
      <div className={styles.grid}>{guides.map(item =>
        <Link key={item.code} className={styles.card} href={"/uputstva-administratora?oznaka=" + item.code} prefetch={false}>
          <strong>{item.code}</strong><h2>{item.title}</h2><p>{item.description}</p>
        </Link>)}</div>
    </>}
  </main>;
}
