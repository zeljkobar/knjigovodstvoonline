import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import styles from "./settings.module.css";

function Setting({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}
function EditLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link className="table-button" href={href} prefetch={false}>{children}</Link>;
}

export default async function PodesavanjaFirmePage() {
  const user = await requireRole("admin_agencije");
  const work = await readWorkContext();
  const firma = user.agencija_id && work.firmaId ? await prisma.firma.findFirst({
    where: { id: work.firmaId, agencija_id: user.agencija_id, is_deleted: false, aktivan: true },
    select: {
      id: true, naziv: true, pib: true, email: true, pdv_obveznik: true, dozvoli_negativan_lager: true,
      fiskalno_auto_knjizenje: true, fiskalni_kif_vrsta_id: true,
      bankovni_racuni: {
        where: { agencija_id: user.agencija_id, is_deleted: false, aktivan: true },
        orderBy: [{ glavni: "desc" }, { naziv_banke: "asc" }], take: 1,
        select: { broj_racuna: true, naziv_banke: true, glavni: true }
      },
      _count: { select: { konta: { where: { aktivan: true } }, podrazumijevanaKonta: true } }
    }
  }) : null;
  if (!firma || !user.agencija_id) return <section className="admin-panel">
    <h1>Podešavanja firme</h1><p>Izaberite dostupnu aktivnu firmu u gornjoj traci.</p>
    <Link className="table-button" href="/agencija/firme">Lista firmi</Link>
  </section>;

  const scope = { agencija_id: user.agencija_id, firma_id: firma.id };
  const [folder, drive, mail, sep, agency, template] = await Promise.all([
    prisma.dokumentaFolder.findFirst({ where: scope, select: { folder_id: true } }),
    prisma.dokumentaOneDrive.findUnique({ where: { agencija_id: user.agencija_id }, select: { drive_id: true } }),
    prisma.firmaMailPodesavanje.findFirst({ where: { ...scope, is_deleted: false }, select: {
      aktivno: true, folder: true, prijem_dokumenata: true, ukljuci_inbox: true,
      mail_nalog: { select: { naziv: true, aktivan: true, is_deleted: true, automatska_obrada: true } }
    } }),
    prisma.sepAutomatikaPodesavanje.findFirst({ where: scope, select: { aktivna: true } }),
    prisma.agencija.findFirst({ where: { id: user.agencija_id, is_deleted: false }, select: { email_reply_to: true } }),
    prisma.agencijaKnjizenjeTemplate.findUnique({ where: { agencija_id: user.agencija_id }, select: { firma_id: true } })
  ]);
  const mailboxActive = Boolean(mail?.mail_nalog?.aktivan && !mail.mail_nalog.is_deleted);
  const mailActive = Boolean(mail?.aktivno && mailboxActive);
  const documentReception = Boolean(mailActive && mail?.prijem_dokumenata && mail.folder && folder && drive);
  const bank = firma.bankovni_racuni[0];
  const missing = [
    !drive && "Povežite OneDrive nalog agencije ako koristite prijem dokumentacije.",
    !folder && "Odaberite OneDrive folder firme ako koristite prijem dokumentacije.",
    !bank && "Dodajte aktivan bankovni račun firme.",
    !agency?.email_reply_to && "Podesite adresu agencije za odgovore na poslate poruke."
  ].filter(Boolean);

  return <div className="admin-stack">
    <header className="admin-header"><div><h1>Podešavanja firme</h1>
      <p className="muted-text">{firma.naziv}{firma.pib ? ` · PIB ${firma.pib}` : ""}</p></div>
      <EditLink href={`/agencija/firme/${firma.id}`}>Kartica firme</EditLink></header>
    <p className="muted-text">Pregled sačuvanih postavki izabrane firme. Dugmad vode na mjesto gdje ih uređujete.
      Za rad u modulima izaberite i poslovnu godinu u gornjoj traci.</p>
    <section className="admin-panel" aria-labelledby="settings-status"><h2 id="settings-status">Šta treba provjeriti</h2>
      {missing.length ? <ul>{missing.map(item => <li key={String(item)}>{item}</li>)}</ul>
        : <p>OneDrive veza, folder firme, aktivan bankovni račun i adresa za odgovore su sačuvani.</p>}
      <p className="muted-text">Statusi prikazuju sačuvana podešavanja. Dostupnost servisa provjerava se u odgovarajućem modulu.</p>
    </section>
    <div className={styles.grid}>
      <section className={`admin-panel ${styles.card}`}><h2>Dokumentacija i OneDrive</h2>
        <dl className={styles.values}>
          <Setting label="OneDrive nalog agencije">{drive ? "Povezan" : "Nije povezan"}</Setting>
          <Setting label="Folder ove firme">{folder ? "Odabran" : "Nije odabran"}</Setting>
        </dl><p>Računi i ostali dokumenti primaju se u Primljeno. Knjiženje pokrećete iz Dokumentacije.</p>
        <div className={styles.actions}><EditLink href="/agencija/dokumentacija">Izmijeni folder / otvori dokumentaciju</EditLink></div>
      </section>
      <section className={`admin-panel ${styles.card}`}><h2>Prijem iz maila</h2>
        <dl className={styles.values}>
          <Setting label="Pregled mailova firme">{mailActive ? "Uključen" : "Isključen ili nalog nije aktivan"}</Setting>
          <Setting label="Mail nalog agencije">{mailboxActive ? mail?.mail_nalog?.naziv : "Nije odabran aktivan nalog"}</Setting>
          <Setting label="Folder firme">{mail?.folder || "Nije odabran"}</Setting>
          <Setting label="Provjera INBOX-a za izvode">{mail?.ukljuci_inbox ? "Uključena" : "Isključena"}</Setting>
          <Setting label="Prijem ostalih priloga u Primljeno">{documentReception ? "Uključen" : mail?.prijem_dokumenata ? "Uključen izbor — provjerite nalog, foldere i OneDrive" : "Isključen"}</Setting>
          <Setting label="Automatska obrada mail naloga">{mailActive && mail?.mail_nalog?.automatska_obrada ? "Uključena" : "Isključena"}</Setting>
        </dl><p>Pravila prepoznaju izvode. Ostali podržani prilozi iz foldera firme idu u Primljeno kada je prijem uključen; računi se time ne knjiže.</p>
        <div className={styles.actions}><EditLink href="/agencija/izvodi/podesavanja">Izmijeni prijem i pravila</EditLink>
          <EditLink href="/agencija/podesavanja/mail-nalozi">Mail nalozi agencije</EditLink></div>
      </section>
      <section className={`admin-panel ${styles.card}`}><h2>Knjiženje</h2>
        <dl className={styles.values}>
          <Setting label="Aktivne lokalne stavke kontnog plana">{firma._count.konta}</Setting>
          <Setting label="Lokalne postavke podrazumijevanih konta">{firma._count.podrazumijevanaKonta}</Setting>
          <Setting label="Knjiženje fiskalizovanih računa">{firma.fiskalno_auto_knjizenje ? "Automatsko" : "Ručno"}</Setting>
          <Setting label="Prenos fiskalizovanih računa u KIF">{firma.fiskalni_kif_vrsta_id ? "Automatski" : "Ručni"}</Setting>
          <Setting label="Šablon knjiženja agencije">{template ? template.firma_id === firma.id ? "Ova firma je šablon" : "Odabran — pregledajte naslijeđene postavke u modulu" : "Nije odabran"}</Setting>
        </dl><p>Brojevi označavaju lokalne zapise; potpunost i naslijeđena konta provjerite u šemama odgovarajućeg modula.</p>
        <div className={styles.actions}><EditLink href="/agencija/firme/kontni-plan">Kontni plan firme</EditLink>
          <EditLink href="/agencija/podesavanja/podrazumijevana-konta">Podrazumijevana konta</EditLink>
          <EditLink href="/agencija/racuni/podesavanja#fiskalna-automatika">Fiskalizovani računi i KIF</EditLink>
          <EditLink href="/agencija/racuni/podesavanja">KIF/KUF šeme</EditLink>
          <EditLink href="/agencija/robno/podesavanja">Robne šeme</EditLink></div>
      </section>
      <section className={`admin-panel ${styles.card}`}><h2>Automatska obrada SEP računa</h2>
        <dl className={styles.values}><Setting label="Noćni uvoz i knjiženje">{sep?.aktivna ? "Uključeni za ovu firmu" : "Isključeni za ovu firmu"}</Setting></dl>
        <p>SEP automatika uvozi račune i knjiži ih. Raspored, sertifikat, vrstu KIF knjige i uslove pokretanja provjerite u podešavanjima automatike.</p>
        <div className={styles.actions}><EditLink href="/agencija/podesavanja/sep-automatika">Izmijeni SEP automatiku</EditLink>
          <EditLink href="/agencija/automatski-obradjena-dokumenta">Pregled obrada</EditLink></div>
      </section>
      <section className={`admin-panel ${styles.card}`}><h2>Fakture i podaci za štampu</h2>
        <dl className={styles.values}>
          <Setting label="PDV status">{firma.pdv_obveznik ? "PDV obveznik" : "Nije PDV obveznik"}</Setting>
          <Setting label="Aktivan račun za provjeru">{bank ? `${bank.naziv_banke} · ${bank.broj_racuna}${bank.glavni ? " · glavni" : " · nije označen kao glavni"}` : "Nije unesen"}</Setting>
          <Setting label="Negativan lager">{firma.dozvoli_negativan_lager ? "Dozvoljen" : "Blokiran"}</Setting>
        </dl><p>Podaci firme i bankovni računi uređuju se na kartici firme. Rok plaćanja i napomenu provjerite na konkretnom računu prije izdavanja.</p>
        <div className={styles.actions}><EditLink href={`/agencija/firme/${firma.id}`}>Izmijeni podatke firme</EditLink>
          <EditLink href="/agencija/firme/bankovni-racuni">Izmijeni bankovne račune</EditLink>
          <EditLink href="/agencija/robno/izlazne-fakture">Izlazne fakture</EditLink></div>
      </section>
      <section className={`admin-panel ${styles.card}`}><h2>Email i obavještenja</h2>
        <dl className={styles.values}>
          <Setting label="Kontakt email firme">{firma.email || "Nije unesen"}</Setting>
          <Setting label="Adresa agencije za odgovore (Reply-To)">{agency?.email_reply_to || "Nije podešena"}</Setting>
        </dl><p>Reply-To važi za cijelu agenciju. Prije slanja dokumenta provjerite primaoca u obrascu za dostavu.</p>
        <div className={styles.actions}><EditLink href="/agencija/podesavanja/email">Izmijeni email agencije</EditLink>
          <EditLink href={`/agencija/firme/${firma.id}`}>Izmijeni kontakt firme</EditLink></div>
      </section>
    </div>
    <section className="admin-panel"><h2>Ostala podešavanja firme</h2>
      <p>Podešavanja ostaju u svojim modulima i koriste firmu i godinu iz gornje trake.</p>
      <div className={styles.actions}><EditLink href="/agencija/plate/podesavanja">Plate</EditLink>
        <EditLink href="/agencija/pdv/podesavanja">PDV</EditLink>
        <EditLink href="/agencija/pos/podesavanja">POS i fiskalizacija</EditLink>
        <EditLink href="/agencija/osnovna-sredstva/podesavanja">Osnovna sredstva</EditLink>
        <EditLink href="/agencija/blagajna/putni-nalozi/podesavanja">Putni nalozi</EditLink>
        <EditLink href="/agencija/zavrsni-racun/podesavanja">Završni račun</EditLink></div>
    </section>
  </div>;
}
