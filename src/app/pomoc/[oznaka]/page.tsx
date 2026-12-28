import Link from "next/link";
import { notFound } from "next/navigation";
import { findUserGuide } from "@/lib/user-guides";
import "@/app/agencija/accounting-ui.css";
import styles from "../pomoc.module.css";

export default async function GuidePage({ params }: { params: Promise<{ oznaka: string }> }) {
  const guide = findUserGuide((await params).oznaka);
  if (!guide) notFound();
  return <main className={`${styles.page} ${styles.help} accounting-ui`}>
    <nav className={styles.nav} aria-label="Navigacija pomoći"><Link href="/pomoc">← Sva uputstva</Link><Link href="/pomoc/povratak" prefetch={false}>Povratak u program / prijava →</Link></nav>
    <header className={styles.readerHeader}><p className="eyebrow">{guide.section} / {guide.code}</p><h1>{guide.title}</h1><p>{guide.description}</p><div className={styles.actions}><a className="primary-button" href={`/pomoc/${guide.code}/fajl?format=pdf&preuzmi=1`}>Preuzmi PDF</a><a href={`/pomoc/${guide.code}/fajl?format=pdf`} target="_blank" rel="noreferrer">Otvori PDF u novoj kartici ↗</a></div></header>
    <iframe className={styles.reader} src={`/pomoc/${guide.code}/fajl?format=html`} title={`Uputstvo: ${guide.title}`} sandbox="" />
  </main>;
}
