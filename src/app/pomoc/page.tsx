import Link from "next/link";
import { searchUserGuides, userGuides } from "@/lib/user-guides";
import "@/app/agencija/accounting-ui.css";
import styles from "./pomoc.module.css";

export const metadata = { title: "Pomoć i uputstva | Summa Summarum" };

export default async function HelpPage({ searchParams }: { searchParams?: Promise<{ q?: string; cjelina?: string }> }) {
  const query = await searchParams;
  const q = typeof query?.q === "string" ? query.q : "";
  const selected = typeof query?.cjelina === "string" ? query.cjelina : "";
  const sections = [...new Set(userGuides.map(guide => guide.section))];
  const guides = searchUserGuides(q, selected);
  return <main className={`${styles.page} ${styles.help} accounting-ui`}>
    <nav className={styles.nav} aria-label="Navigacija pomoći"><Link href="/">Summa Summarum</Link><Link href="/pomoc/povratak" prefetch={false}>Povratak u program / prijava →</Link></nav>
    <header className={styles.hero}><p className="eyebrow">Korisnička podrška</p><h1>Pomoć i uputstva</h1><p>Pronađite postupak, pratite korake i provjerite rezultat.</p><span>Dostupna uputstva: {userGuides.length} · čitanje i PDF preuzimanje</span></header>
    <form className={styles.search} action="/pomoc" role="search">
      <label>Šta želite da uradite?<input name="q" defaultValue={q} placeholder="Npr. putni nalozi, KUF, faktura…" type="search" /></label>
      <label>Cjelina<select name="cjelina" defaultValue={selected}><option value="">Sve cjeline</option>{sections.map(section => <option key={section}>{section}</option>)}</select></label>
      <button className="primary-button" type="submit">Pretraži</button>
      {(q || selected) && <Link href="/pomoc">Poništi filtere</Link>}
    </form>
    <p className={styles.results} role="status">Prikazano {guides.length} od {userGuides.length} uputstava</p>
    {!guides.length && <div className={styles.empty}><h2>Nema rezultata za ovu pretragu</h2><p>Pokušajte sa kraćim pojmom ili izaberite sve cjeline.</p><Link href="/pomoc">Prikaži sva uputstva</Link></div>}
    {sections.map(section => { const entries = guides.filter(guide => guide.section === section); return entries.length ? <section key={section} className={styles.section}><h2>{section} <span>{entries.length}</span></h2><div className={styles.grid}>{entries.map(guide => <article key={guide.code} className={styles.card}><span className={styles.code}>{guide.code}</span><h3><Link href={`/pomoc/${guide.code}`}>{guide.title}</Link></h3><p>{guide.description}</p><div className={styles.actions}><Link className={styles.read} href={`/pomoc/${guide.code}`}>Pročitaj uputstvo →</Link><a href={`/pomoc/${guide.code}/fajl?format=pdf&preuzmi=1`}>Preuzmi PDF</a></div></article>)}</div></section> : null; })}
    <footer className={styles.footer}>Uputstva se dopunjavaju po cjelinama. Slike koriste demonstracione podatke; dostupne radnje zavise od vaših prava i podešavanja.</footer>
  </main>;
}
