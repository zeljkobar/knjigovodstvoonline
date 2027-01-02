import { Prisma } from "@prisma/client";

// Minimalac: JSON podaci/kontrola pripadaju plate_obracun_radnici i brišu se
// postojećim korakom prije plate_obracuni. Datirane kvalifikacije radna_mjesta
// su globalni/agencijski šifarnik, bez nove firmne tabele ili podređenog FK.

export type CompanyPurgeErrorCode =
  | "COMPANY_NOT_FOUND"
  | "COMPANY_NAME_MISMATCH";

export class CompanyPurgeError extends Error {
  readonly code: CompanyPurgeErrorCode;

  constructor(code: CompanyPurgeErrorCode) {
    super(code);
    this.name = "CompanyPurgeError";
    this.code = code;
  }
}

type PurgeCompanyInput = {
  agencijaId: string;
  firmaId: string;
  potvrdaNaziva: string;
  korisnikId: string;
};

type LockedCompany = {
  id: string;
  naziv: string;
  pib: string | null;
  is_platform_demo: boolean;
};

/**
 * Trajno briše firmu i podatke koji pripadaju isključivo toj firmi.
 *
 * Pozivalac mora ovu funkciju izvršiti unutar jedne transakcije. Firma se prvo
 * zaključava i ponovo provjerava kroz agencijski scope, pa tek onda počinje
 * brisanje. Zajednički korisnici, kontni planovi i globalni/agencijski partneri
 * ostaju sačuvani. AgencijaKomitentIzmjena takođe ostaje: veže agenciju za
 * globalnog partnera, nema firma_id niti podređene firme/FK. Brisanje jedne firme
 * ne smije ukloniti agencijski prikaz zajedničkog partnera.
 * Migracija 164 provjerava i firmu preko postojećih veza. Stavke se uklanjaju
 * prije dokumenata, obračunske stavke prije radnika, a privatne vrste naloga
 * tek poslije naloga i podešavanja. Zajedničke vrste ostaju sačuvane.
 * AdminObavjestenje referencira samo događaje vlasnika bez firme ili agencije.
 * Audit pristupa i administracije bez firma_id je zaštićen i ostaje izvan ovog brisanja.
 * Identitet administratora platforme i njegova obavezna 2FA ostaju van brisanja firme.
 * DrugiFaktor je vezan za korisnika i njegovu agenciju, bez veze sa firmom.
 * Provjere prijave i pouzdani uređaji ostaju uz faktor.
 * Sesije i pozivnice pripadaju korisniku, pokušaji prijave nemaju vezu sa firmom.
 * AgencijaSepSertifikat je lični pristup administratora na nivou agencije,
 * bez FK ka firmi/godini ili podređenih tabela. Ne briše se sa jednom firmom.
 */
export async function purgeCompanyData(
  tx: Prisma.TransactionClient,
  {
    agencijaId,
    firmaId,
    potvrdaNaziva,
    korisnikId
  }: PurgeCompanyInput
) {
  // Prekidač automatsko_zatvaranje_izvoda briše se sa redom firme, bez dodatnih FK.
  const firme = await tx.$queryRaw<LockedCompany[]>(
    Prisma.sql`
      SELECT id, naziv, pib, is_platform_demo
      FROM firme
      WHERE id = ${firmaId}::uuid
        AND agencija_id = ${agencijaId}::uuid
        AND is_deleted = false
      FOR UPDATE
    `
  );
  const firma = firme[0];

  if (!firma) {
    throw new CompanyPurgeError("COMPANY_NOT_FOUND");
  }

  if (potvrdaNaziva !== firma.naziv) {
    throw new CompanyPurgeError("COMPANY_NAME_MISMATCH");
  }

  // Scoped bypass only for the explicitly authorised permanent company purge.
  await tx.$queryRaw(Prisma.sql`SELECT set_config('app.purge_company', ${firmaId}, true)`);
  // periodicno_razduzenje and razduzenje_od are removed with their year and journal.
  // porez_dobit_podaci/porez_dobit_verzija belong to poslovne_godine and
  // disappear with the year below; no child tables/files.
  // Agencija.porez_dobit_konta is agency-wide configuration without company FKs;
  // it survives company purge and remains available to the agency's other firms.
  const obrisano: Record<string, number> = {};
  const izvrsi = async (tabela: string, query: Prisma.Sql) => {
    obrisano[tabela] = await tx.$executeRaw(query);
  };

  // Verzije cjenovnika i pojedinačne ENTERPRISE ponude pripadaju platformi
  // ili agenciji. Nemaju vezu sa firmom i ne brišu se sa njom.
  // POS licence zavise i od kase. Ostaju katalog, pretplate agencije i
  // stavke koje nijesu vezane za ovu firmu. Audit firme se uklanja niže.
  await izvrsi("pos_licence", Prisma.sql`DELETE FROM pos_licence WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("firma_office_licence", Prisma.sql`DELETE FROM firma_office_licence WHERE firma_id = ${firmaId}::uuid`);
  // Uklanjamo samo stavke firme. Dodatna mjesta automatizacija i njihov
  // generisani iznos ostaju na agenciji (firma_id IS NULL).
  await izvrsi("agencija_pretplata_stavke", Prisma.sql`DELETE FROM agencija_pretplata_stavke WHERE firma_id = ${firmaId}::uuid`);

  // IRMS register/sync metadata have no children; the agency-owned certificate stays.
  await izvrsi("irms_prijave", Prisma.sql`DELETE FROM irms_prijave WHERE firma_id=${firmaId}::uuid`);
  await izvrsi("irms_sinhronizacije", Prisma.sql`DELETE FROM irms_sinhronizacije WHERE firma_id=${firmaId}::uuid`);

  // Company portal credentials have no child tables; report files are never stored.
  // Delivery attachments and company-scoped address book have no child FK; remove before company/partners.
  await izvrsi("fiskalne_dostave", Prisma.sql`DELETE FROM fiskalne_dostave WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("fiskalni_kontakti", Prisma.sql`DELETE FROM fiskalni_kontakti WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("fiskalni_portali_firmi", Prisma.sql`DELETE FROM fiskalni_portali_firmi WHERE firma_id=${firmaId}::uuid`);

  // SEP run summaries/configuration have no children. Remove config before its KIF type;
  await izvrsi("seme_knjizenja", Prisma.sql`DELETE FROM seme_knjizenja WHERE firma_id=${firmaId}::uuid`);
  // Removing a template company clears the agency selection; no child tables.
  await izvrsi("agencija_knjizenje_template", Prisma.sql`DELETE FROM agencija_knjizenje_template WHERE firma_id=${firmaId}::uuid`);
  // administrator certificates remain agency-owned. IKOF columns disappear with KIF rows.
  await izvrsi("firma_automatizacije", Prisma.sql`DELETE FROM firma_automatizacije WHERE firma_id=${firmaId}::uuid`);
  // Remove scheduled SEP attempts and pending email together with their daily row.
  await izvrsi("sep_automatika_obrade", Prisma.sql`DELETE FROM sep_automatika_obrade WHERE firma_id=${firmaId}::uuid`);
  await izvrsi("sep_automatika_podesavanja", Prisma.sql`DELETE FROM sep_automatika_podesavanja WHERE firma_id=${firmaId}::uuid`);

  // Pending MAPR snapshots have no children; consumed snapshots are already removed.
  // Delete remaining staging data before company/year.
  await izvrsi("mapr_import_podaci", Prisma.sql`DELETE FROM mapr_import_podaci WHERE firma_id = ${firmaId}::uuid`);

  // Kontrolna lista je dio reda zadatka; nema dodatnih zavisnih tabela.
  // Razrada i istorija zatvaranja referenciraju stavke iz više poslovnih godina.
  await izvrsi("uporedne_raspodjele", Prisma.sql`DELETE FROM uporedne_raspodjele WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("preslikavanja_konta", Prisma.sql`DELETE FROM preslikavanja_konta WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("prenosi_otvorenih_stavki", Prisma.sql`DELETE FROM prenosi_otvorenih_stavki WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("zatvaranja_stavki", Prisma.sql`DELETE FROM zatvaranja_stavki WHERE firma_id = ${firmaId}::uuid`);

  // Putni nalozi imaju FK nalog_id: uklanjaju se prije nalozi/stavke_naloga.
  // Relacije su zajedničke agenciji; stavke putnog naloga su u njegovom JSON-u.
  // Isplate referenciraju putni nalog i stavku naloga iz blagajne ili izvoda.
  await izvrsi("putne_isplate", Prisma.sql`DELETE FROM putne_isplate WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("putni_nalozi", Prisma.sql`DELETE FROM putni_nalozi WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("putni_podesavanja", Prisma.sql`DELETE FROM putni_podesavanja WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("firma_rok_zadaci", Prisma.sql`DELETE FROM firma_rok_zadaci WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("firma_rok_planovi", Prisma.sql`DELETE FROM firma_rok_planovi WHERE firma_id = ${firmaId}::uuid`);

  // agencija_bankovni_racuni su zajednički podaci agencije i namjerno ostaju.
  // Snapshot-i ugovornih strana, datum zaključenja, dan plaćanja i sud
  // su kolone firma_ugovori i brišu se sa ugovorom; nema novih zavisnih tabela.
  // Raspodjele povezuju izvode sa KIF/KUF računima i moraju prve nestati.
  await izvrsi(
    "firma_agency_transfer_requests",
    Prisma.sql`DELETE FROM firma_agency_transfer_requests WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "bank_statement_line_allocations",
    Prisma.sql`DELETE FROM bank_statement_line_allocations WHERE firma_id = ${firmaId}::uuid`
  );

  // pdv_verzije belongs indirectly to the company through pdv_periodi; remove before periods.
  await izvrsi("pdv_verzije", Prisma.sql`DELETE FROM pdv_verzije WHERE pdv_period_id IN (SELECT id FROM pdv_periodi WHERE firma_id=${firmaId}::uuid)`);
  // PDV prijave i podešavanja imaju sopstvene podređene stavke sa CASCADE vezom.
  await izvrsi(
    "pdv_prijave",
    Prisma.sql`DELETE FROM pdv_prijave WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "pdv_podesavanja",
    Prisma.sql`DELETE FROM pdv_podesavanja WHERE firma_id = ${firmaId}::uuid`
  );

  await izvrsi("izvodi_arhiva_folderi", Prisma.sql`DELETE FROM izvodi_arhiva_folderi WHERE firma_id = ${firmaId}::uuid`);
  // Mail prijem ima direktne FK ka firmi/godini; briše se prije obje.
  // Provenijencija na primljeni_dokumenti je JSON/ključ, bez dodatnih FK.
  await izvrsi("mail_dokument_prijemi", Prisma.sql`DELETE FROM mail_dokument_prijemi WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("mail_izvod_obrade", Prisma.sql`DELETE FROM mail_izvod_obrade WHERE firma_id = ${firmaId}::uuid`);

  // Agencijski mail nalozi ostaju; njihove veze i obrade firme su uklonjene iznad.
  // Izvodi brišu svoje linije kaskadno. Podešavanja i pravila se brišu posebno.
  // journal_mode is an inline AUTO/MANUAL flag; no new children/FKs. Both
  // modes' allocations/lines are removed above, before their linked journals.
  await izvrsi(
    "bank_statements",
    Prisma.sql`DELETE FROM bank_statements WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "firma_mail_podesavanja",
    Prisma.sql`DELETE FROM firma_mail_podesavanja WHERE firma_id = ${firmaId}::uuid`
  );
  // Sve verzije podešavanja po planu ukloniti prije žiro računa i konta firme.
  await izvrsi(
    "bank_statement_account_settings",
    Prisma.sql`DELETE FROM bank_statement_account_settings WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "bank_posting_rules",
    Prisma.sql`
      DELETE FROM bank_posting_rules
      WHERE firma_id = ${firmaId}::uuid
         OR account_id IN (
           SELECT id FROM firma_konta WHERE firma_id = ${firmaId}::uuid
         )
    `
  );

  // Robni promet i stanja moraju nestati prije dokumenata i šifarnika.
  // Povrat ima CASCADE stavke bez firma_id i RESTRICT veze prema kalkulaciji,
  // njenim stavkama, KUF knjizi/računima, artiklu i stopi. Briše se prije njih.
  // Korekcija carine i snimak lagera su u povratu. Povrat se briše prije oba KUF zapisa i naloga.
  await izvrsi("povrati_dobavljacu", Prisma.sql`DELETE FROM povrati_dobavljacu WHERE firma_id = ${firmaId}::uuid`);
  // Kalkulacija je povezana sa KUF zapisom i nalogom, pa se briše prije njih.
  // POS zbirne obrade povezuju KIF, naloge i fiskalne racune. Clanstva i
  // racunovodstvene obrade moraju nestati prije batch-eva i racuna.
  await izvrsi(
    "pos_kif_batch_invoices",
    Prisma.sql`
      DELETE FROM pos_kif_batch_invoices
      WHERE pos_kif_batch_id IN (
        SELECT id FROM pos_kif_batches WHERE firma_id = ${firmaId}::uuid
      )
         OR fiskalni_izlazni_racun_id IN (
           SELECT id FROM fiskalni_izlazni_racuni
           WHERE firma_id = ${firmaId}::uuid
         )
    `
  );
  await izvrsi(
    "pos_accounting_batches",
    Prisma.sql`DELETE FROM pos_accounting_batches WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "pos_kif_batches",
    Prisma.sql`DELETE FROM pos_kif_batches WHERE firma_id = ${firmaId}::uuid`
  );

  await izvrsi(
    "prometi_zaliha",
    Prisma.sql`DELETE FROM prometi_zaliha WHERE firma_id = ${firmaId}::uuid`
  );
  // CASCADE removes stavke_popisa_robe and the KIF shortage register (kif_manjkovi).
  await izvrsi(
    "popisi_robe",
    Prisma.sql`DELETE FROM popisi_robe WHERE firma_id = ${firmaId}::uuid`
  );
  // FK CASCADE uklanja stavke_otpisa_robe i kif_otpisi zajedno sa otpisom.
  await izvrsi(
    "otpisi_robe",
    Prisma.sql`DELETE FROM otpisi_robe WHERE firma_id = ${firmaId}::uuid`
  );
  // Uključuje zbirne dokumente bez magacina. Stavke i snimci cijena se brišu preko CASCADE.
  await izvrsi(
    "nivelacije_cijena",
    Prisma.sql`DELETE FROM nivelacije_cijena WHERE firma_id = ${firmaId}::uuid`
  );
  // I zbirni prenosi bez magacina. Stavke, obračuni i snimci se brišu sa dokumentom.
  await izvrsi(
    "prenosi_robe",
    Prisma.sql`DELETE FROM prenosi_robe WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "stanja_zaliha",
    Prisma.sql`DELETE FROM stanja_zaliha WHERE firma_id = ${firmaId}::uuid`
  );
  // JCI and original invoice snapshots are in kalkulacije.uvoz. The existing
  // CASCADE removes the item rows before the linked KUF and journal purge.
  await izvrsi(
    "kalkulacije",
    Prisma.sql`DELETE FROM kalkulacije WHERE firma_id = ${firmaId}::uuid`
  );

  // Lokalni fiskalni/POS dokumenti imaju podredjene tabele i veze prema
  // artiklima, magacinima, KIF-u i drugim racunima. Brisu se prije sifarnika.
  await izvrsi(
    "sales_document_payments",
    Prisma.sql`
      DELETE FROM sales_document_payments
      WHERE fiskalni_izlazni_racun_id IN (
        SELECT id FROM fiskalni_izlazni_racuni
        WHERE firma_id = ${firmaId}::uuid
      )
    `
  );
  await izvrsi(
    "fiscalization_attempts",
    Prisma.sql`
      DELETE FROM fiscalization_attempts
      WHERE fiskalni_izlazni_racun_id IN (
        SELECT id FROM fiskalni_izlazni_racuni
        WHERE firma_id = ${firmaId}::uuid
      )
    `
  );
  await izvrsi(
    "fiskalni_izlazni_racun_porezi",
    Prisma.sql`
      DELETE FROM fiskalni_izlazni_racun_porezi
      WHERE fiskalni_izlazni_racun_id IN (
        SELECT id FROM fiskalni_izlazni_racuni
        WHERE firma_id = ${firmaId}::uuid
      )
    `
  );
  await izvrsi(
    "stavke_izlaznih_faktura",
    Prisma.sql`
      DELETE FROM stavke_izlaznih_faktura
      WHERE izlazna_faktura_id IN (
        SELECT id FROM fiskalni_izlazni_racuni
        WHERE firma_id = ${firmaId}::uuid
      )
    `
  );
  await izvrsi(
    // Avansni kontni and fiscal_context_snapshot are JSON on this row; neither adds a child FK.
    // Deleting fiskalni_izlazni_racuni below also deletes their first-send context.
    "fiskalni_izlazni_racuni_reference_cleanup",
    Prisma.sql`
      UPDATE fiskalni_izlazni_racuni
      SET original_invoice_id = NULL, avansni_racun_id = NULL, iznos_avansa = 0
      WHERE firma_id = ${firmaId}::uuid
        AND (avansni_racun_id IS NOT NULL OR original_invoice_id IN (
          SELECT id FROM fiskalni_izlazni_racuni
          WHERE firma_id = ${firmaId}::uuid
        ))
    `
  );
  await izvrsi(
    "fiskalni_izlazni_racuni",
    Prisma.sql`DELETE FROM fiskalni_izlazni_racuni WHERE firma_id = ${firmaId}::uuid`
  );

  await izvrsi(
    "pos_smjene",
    Prisma.sql`DELETE FROM pos_smjene WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "pos_registers",
    Prisma.sql`DELETE FROM pos_registers WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "pos_podesavanja",
    Prisma.sql`DELETE FROM pos_podesavanja WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "fiscal_company_links",
    Prisma.sql`DELETE FROM fiscal_company_links WHERE firma_id = ${firmaId}::uuid`
  );

  // Tek sada se mogu obrisati robni sifarnici koje koriste stavke faktura.
  await izvrsi(
    "dobavljac_artikal_veze",
    Prisma.sql`DELETE FROM dobavljac_artikal_veze WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "cijene_artikala",
    Prisma.sql`DELETE FROM cijene_artikala WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "artikli",
    Prisma.sql`DELETE FROM artikli WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "magacini",
    Prisma.sql`DELETE FROM magacini WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "grupe_artikala",
    Prisma.sql`DELETE FROM grupe_artikala WHERE firma_id = ${firmaId}::uuid`
  );

  // Stavke s kif_entry_id ili FK na KUF račun brišu se prije obje knjige i naloga.
  await izvrsi(
    "stavke_naloga",
    Prisma.sql`
      DELETE FROM stavke_naloga
      WHERE nalog_id IN (
        SELECT id FROM nalozi WHERE firma_id = ${firmaId}::uuid
      )
    `
  );

  // Includes soft-removed UKLONJENO and pending BRISANJE records; no cloud DELETE during purge.
  await izvrsi(
    "primljeni_dokumenti",
    Prisma.sql`DELETE FROM primljeni_dokumenti WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "dokumenta_folderi",
    Prisma.sql`DELETE FROM dokumenta_folderi WHERE firma_id = ${firmaId}::uuid`
  );

  // KIF/KUF poreske stavke se brišu kaskadno zajedno sa računima.
  await izvrsi(
    "os_promjene",
    Prisma.sql`DELETE FROM os_promjene WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi("os_isknjizenja", Prisma.sql`DELETE FROM os_isknjizenja WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi(
    "kif_entries",
    Prisma.sql`DELETE FROM kif_entries WHERE firma_id = ${firmaId}::uuid`
  );
  // Složeni FK (firma_id, spediter_id) zahtijeva brisanje KUF računa prije firma_komitent.
  // Razrada troškova i oznaka automatskog plaćanja dio su samog računa.
  await izvrsi(
    "kuf_entries",
    Prisma.sql`DELETE FROM kuf_entries WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "kif_books",
    Prisma.sql`DELETE FROM kif_books WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "kuf_books",
    Prisma.sql`DELETE FROM kuf_books WHERE firma_id = ${firmaId}::uuid`
  );

  await izvrsi(
    "finansijski_izvjestaj_arhive",
    Prisma.sql`DELETE FROM finansijski_izvjestaj_arhive WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "finansijski_izvjestaj_korekcije",
    Prisma.sql`DELETE FROM finansijski_izvjestaj_korekcije WHERE firma_id = ${firmaId}::uuid`
  );
  // Shared agency templates have firma_id NULL and survive company deletion.
  // Legacy company templates and their cascading positions can still be purged.
  await izvrsi(
    "finansijski_izvjestaj_sabloni",
    Prisma.sql`DELETE FROM finansijski_izvjestaj_sabloni WHERE firma_id = ${firmaId}::uuid`
  );

  // M-4 i obračuni plata nijesu svi vezani Prisma relacijom za firmu.
  await izvrsi(
    "plate_m4_mjesecne_uplate",
    Prisma.sql`DELETE FROM plate_m4_mjesecne_uplate WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "plate_m4_podesavanja",
    Prisma.sql`DELETE FROM plate_m4_podesavanja WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "plate_kontiranje_podesavanja",
    Prisma.sql`DELETE FROM plate_kontiranje_podesavanja WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "plate_obracun_stavke",
    Prisma.sql`DELETE FROM plate_obracun_stavke WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "plate_obracun_radnici",
    Prisma.sql`DELETE FROM plate_obracun_radnici WHERE firma_id = ${firmaId}::uuid`
  );
  // Mjesečni doprinos i oznaka zbirnih virmana uklanjaju se zajedno sa njim.
  await izvrsi(
    "plate_obracuni",
    Prisma.sql`DELETE FROM plate_obracuni WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi("otkazi_o_radu", Prisma.sql`DELETE FROM otkazi_o_radu WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("ugovori_o_radu", Prisma.sql`DELETE FROM ugovori_o_radu WHERE firma_id = ${firmaId}::uuid`);
  // Globalna/agencijska radna mjesta (i uvezeni katalog) ostaju zajednička svim
  // firmama; brisanje radnika uklanja samo njihove reference na taj šifarnik.
  await izvrsi(
    "plate_radnici",
    Prisma.sql`DELETE FROM plate_radnici WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "plate_sifre_primanja",
    Prisma.sql`DELETE FROM plate_sifre_primanja WHERE firma_id = ${firmaId}::uuid`
  );

  await izvrsi(
    "virmani",
    Prisma.sql`DELETE FROM virmani WHERE firma_id = ${firmaId}::uuid`
  );

  // Evidencija osnovnih sredstava referencira naloge, konta, partnere i
  // poslovne jedinice, pa se briše prije svih tih zajedničkih šifarnika.
  // Prekini prenos prije brisanja poreskih revizija i godišnjih ulaza.
  await tx.$executeRaw(Prisma.sql`UPDATE os_poreske_godine SET prethodni_obracun_id=NULL WHERE firma_id=${firmaId}::uuid`);
  await izvrsi("os_poreski_obracuni", Prisma.sql`DELETE FROM os_poreski_obracuni WHERE firma_id=${firmaId}::uuid`);
  await izvrsi("os_poreske_godine", Prisma.sql`DELETE FROM os_poreske_godine WHERE firma_id=${firmaId}::uuid`);
  await izvrsi("os_obracun_pokrice", Prisma.sql`DELETE FROM os_obracun_pokrice WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("os_obracun_stavke", Prisma.sql`DELETE FROM os_obracun_stavke WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("os_obracuni", Prisma.sql`DELETE FROM os_obracuni WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi("os_ucinci", Prisma.sql`DELETE FROM os_ucinci WHERE firma_id = ${firmaId}::uuid`);
  await izvrsi(
    "os_parametri",
    Prisma.sql`DELETE FROM os_parametri WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "osnovna_sredstva",
    Prisma.sql`DELETE FROM osnovna_sredstva WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "os_kategorije",
    Prisma.sql`DELETE FROM os_kategorije WHERE firma_id = ${firmaId}::uuid`
  );

  await izvrsi(
    "nalozi",
    Prisma.sql`DELETE FROM nalozi WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "poslovne_jedinice",
    Prisma.sql`DELETE FROM poslovne_jedinice WHERE firma_id = ${firmaId}::uuid`
  );

  // Vrste računa kaskadno brišu svoja pravila kontiranja.
  // Izbor fiskalni_kif_vrsta_id pripada samo ovoj firmi i uklanja se sa njenim redom ispod.
  await izvrsi(
    "racun_vrste",
    Prisma.sql`DELETE FROM racun_vrste WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "firma_podrazumijevana_konta",
    Prisma.sql`DELETE FROM firma_podrazumijevana_konta WHERE firma_id = ${firmaId}::uuid`
  );
  // Uklanja i BASE_LINK / AGENCY_LINK ove firme. Izvorna konta i
  // agencija_konta ostaju dostupna drugim firmama iste agencije.
  await izvrsi(
    "firma_konta",
    Prisma.sql`DELETE FROM firma_konta WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "vrste_naloga",
    Prisma.sql`DELETE FROM vrste_naloga WHERE firma_id = ${firmaId}::uuid`
  );

  // Brišu se računi partnera vezani samo za ovu firmu. Agencijski i globalni
  // partneri ostaju; partneri čiji je vlasnik ova firma brišu se niže.
  await izvrsi(
    "partner_bank_accounts",
    Prisma.sql`
      DELETE FROM partner_bank_accounts
      WHERE firma_id = ${firmaId}::uuid
         OR (
           firma_id IS NULL
           AND partner_id IN (
             SELECT id FROM komitenti WHERE firma_id = ${firmaId}::uuid
           )
         )
    `
  );
  await izvrsi(
    "firma_komitent",
    Prisma.sql`DELETE FROM firma_komitent WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "komitent_kontakti",
    Prisma.sql`
      DELETE FROM komitent_kontakti
      WHERE komitent_id IN (
        SELECT id FROM komitenti WHERE firma_id = ${firmaId}::uuid
      )
    `
  );
  await izvrsi(
    "komitent_ziro_racuni",
    Prisma.sql`
      DELETE FROM komitent_ziro_racuni
      WHERE komitent_id IN (
        SELECT id FROM komitenti WHERE firma_id = ${firmaId}::uuid
      )
    `
  );
  await izvrsi(
    "komitenti",
    Prisma.sql`DELETE FROM komitenti WHERE firma_id = ${firmaId}::uuid`
  );

  await izvrsi(
    "pdv_periodi",
    Prisma.sql`DELETE FROM pdv_periodi WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "firma_bankovni_racuni",
    Prisma.sql`DELETE FROM firma_bankovni_racuni WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "firma_odgovorna_lica",
    Prisma.sql`DELETE FROM firma_odgovorna_lica WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "firma_ugovori",
    Prisma.sql`DELETE FROM firma_ugovori WHERE firma_id = ${firmaId}::uuid`
  );
  // Platform-managed fiscal access is stored on this assignment; no extra child FK.
  await izvrsi(
    "korisnik_firma",
    Prisma.sql`DELETE FROM korisnik_firma WHERE firma_id = ${firmaId}::uuid`
  );
  // Korisnički nalog i njegova tema ostaju: paleta/režim nijesu podaci firme.
  await izvrsi(
    "korisnik_prava",
    Prisma.sql`DELETE FROM korisnik_prava WHERE firma_id = ${firmaId}::uuid`
  );

  // Stari audit zapisi vezani FK-om za firmu se uklanjaju, a na kraju se
  // ostavlja jedan agencijski zapis o trajnom brisanju.
  await izvrsi(
    "aktivnost_dogadjaji",
    Prisma.sql`DELETE FROM aktivnost_dogadjaji WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "audit_log",
    Prisma.sql`DELETE FROM audit_log WHERE firma_id = ${firmaId}::uuid`
  );

  await izvrsi(
    "poslovne_godine",
    Prisma.sql`DELETE FROM poslovne_godine WHERE firma_id = ${firmaId}::uuid`
  );
  await izvrsi(
    "firme",
    Prisma.sql`
      DELETE FROM firme
      WHERE id = ${firmaId}::uuid
        AND agencija_id = ${agencijaId}::uuid
    `
  );

  if (obrisano.firme !== 1) {
    throw new CompanyPurgeError("COMPANY_NOT_FOUND");
  }

  await tx.auditLog.create({
    data: {
      korisnik_id: korisnikId,
      agencija_id: agencijaId,
      firma_id: null,
      modul: "agencija.firme",
      akcija: "purge",
      tip_entiteta: "Firma",
      entitet_id: firma.id,
      stara_vrijednost: {
        id: firma.id,
        naziv: firma.naziv,
        pib: firma.pib,
        is_platform_demo: firma.is_platform_demo,
        obrisano
      },
      nova_vrijednost: {
        trajno_obrisana: true
      },
      napomena: "Firma i svi podaci koji pripadaju firmi trajno su obrisani."
    }
  });
  await tx.aktivnostDogadjaj.create({
    data: {
      korisnik_id: korisnikId,
      agencija_id: agencijaId,
      firma_id: null,
      modul: "agencija.firme",
      akcija: "purge",
      tip_entiteta: "Firma",
      entitet_id: firma.id,
      activity_date: new Date()
    }
  });

  return {
    firma,
    obrisano
  };
}
