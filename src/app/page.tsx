import Image from "next/image";
import Link from "next/link";
import styles from "./home.module.css";
import { login } from "./actions";

type HomeProps = {
  searchParams?: Promise<{
    greska?: string;
  }>;
};

const errorMessages: Record<string, string> = {
  prazno: "Unesite korisničko ime i lozinku.",
  prijava: "Korisničko ime ili lozinka nijesu ispravni.",
  provjera: "Potvrda je istekla. Prijavite se ponovo.",
  sesija: "Sesija je istekla. Prijavite se ponovo.",
  lozinka_postavljena: "Lozinka je postavljena. Možete se prijaviti.",
  previse_pokusaja: "Previše neuspješnih pokušaja. Pokušajte ponovo za 15 minuta."
};

export default async function Home({ searchParams }: HomeProps) {
  const params = await searchParams;
  const errorMessage = params?.greska ? errorMessages[params.greska] : null;

  return (
    <main className={`home ${styles.page}`}>
      <nav className={styles.topbar} aria-label="Početna navigacija"><span>Knjigovodstveni portal</span><Link href="/pomoc">Pomoć i uputstva ↗</Link></nav>
      <section className="login-screen">
        <div className="login-intro">
          <Image
            className="brand-logo"
            src="/summasummarum_logo.svg"
            alt="Summa Summarum"
            width={420}
            height={125}
            priority
          />
          <p className="eyebrow">Summa Summarum</p>
          <h1>Vaše poslovanje.<br />Na jednom mjestu.</h1>
          <p className="lead">
            Dokumentacija, knjiženje i izvještaji u jednom radnom prostoru.
            Prijavite se svojim korisničkim nalogom.
          </p>
          <p className={styles.audience}>Za knjigovodstvene agencije i njihove klijente</p>
          <Link className={styles.help} href="/pomoc"><strong>Pomoć i uputstva →</strong><span>Pronađite postupak po modulu, pratite korake ili preuzmite PDF.</span></Link>
        </div>

        <form className="login-form" action={login}>
          <div className="form-header">
            <h2>Dobro došli</h2>
            <p>Unesite korisničko ime i lozinku.</p>
          </div>

          {errorMessage ? (
            <p className="form-error" role="alert">
              {errorMessage}
            </p>
          ) : null}

          <label className="field">
            <span>Korisničko ime</span>
            <input
              type="text"
              name="korisnicko_ime"
              autoComplete="username"
              placeholder="Vaše korisničko ime"
              required
            />
          </label>

          <label className="field">
            <span>Lozinka</span>
            <input
              type="password"
              name="lozinka"
              autoComplete="current-password"
              placeholder="Unesite lozinku"
              required
            />
          </label>

          <button type="submit">Prijava</button>

        </form>
      </section>
      <p className={styles.footer}>Summa Summarum · Knjigovodstveni portal</p>
    </main>
  );
}
