import Link from "next/link";

const steps = [
  ["kontrole", "Kontrole", "Provjerite greške i otvorene stavke prije zaključivanja."],
  ["bruto-bilans", "Bruto bilans", "Pregledajte promet i salda po kontima."],
  ["obracun-zaliha", "Obračun zaliha", "Podesite razduženje robe i provjerite nabavnu vrijednost prodaje."],
  ["zakljucna-knjizenja", "Zaključna knjiženja", "Pregledajte predlog stavki i pripremite nacrt naloga."],
  ["obrasci", "Obrasci", "Provjerite bilanse i statistički aneks i unesite korekcije."],
  ["porez-na-dobit", "Porez na dobit", "Pripremite prijavu PD sa dodacima PG1 i PG2."],
  ["arhiva", "Arhiva završnih računa", "Otvorite ranije sačuvane verzije obrazaca."]
];

export default function ZavrsniRacunPage() {
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Završni račun</p>
          <h2>Priprema završnog računa</h2>
          <p>Pregledi i obrasci odnose se na izabranu firmu i poslovnu godinu.</p>
        </div>
      </header>
      <nav className="final-links" aria-label="Priprema završnog računa">
        {steps.map(([path, title, description]) => (
          <Link className="admin-card" key={path} href={`/agencija/zavrsni-racun/${path}`}>
            <div><h3>{title}</h3><p>{description}</p></div>
            <span aria-hidden="true">›</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
