BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL search_path = pg_catalog, public;

-- Exactly one owner. No inference or conversion of legacy rows during upgrade.
ALTER TABLE public.vrste_naloga
  ADD CONSTRAINT vlasnik_vrste CHECK (
    (sistemska AND agencija_id IS NULL AND firma_id IS NULL) OR
    (NOT sistemska AND num_nonnulls(agencija_id, firma_id) = 1)
  ),
  ADD CONSTRAINT agencija_vrste_fk FOREIGN KEY (agencija_id) REFERENCES public.agencije(id),
  ADD CONSTRAINT firma_vrste_fk FOREIGN KEY (firma_id) REFERENCES public.firme(id);

-- Older pazar entries only stored the private company. Fill its exact agency.
-- Never overwrite an existing value or change a partner's scope.
UPDATE public.komitenti k SET agencija_id=f.agencija_id FROM public.firme f
  WHERE k.scope='COMPANY' AND k.agencija_id IS NULL AND k.firma_id=f.id;
ALTER TABLE public.komitenti ADD CONSTRAINT vlasnik_komitenta CHECK (
  (scope = 'GLOBAL' AND agencija_id IS NULL AND firma_id IS NULL) OR
  (scope = 'AGENCY' AND agencija_id IS NOT NULL AND firma_id IS NULL) OR
  (scope = 'COMPANY' AND firma_id IS NOT NULL AND agencija_id IS NOT NULL)
);
-- No existing company data is reassigned. Historical deleted assignments have
-- no active owner. Reactivation derives the current owner before both FK checks.
CREATE UNIQUE INDEX korisnici_agencija_id_id_key ON public.korisnici(agencija_id, id);
ALTER TABLE public.korisnik_firma ADD COLUMN agencija_pristupa_id uuid;
UPDATE public.korisnik_firma k SET agencija_pristupa_id = f.agencija_id
  FROM public.firme f WHERE k.firma_id = f.id AND NOT k.is_deleted;
ALTER TABLE public.korisnik_firma
  ADD CONSTRAINT aktivna_dodjela CHECK (is_deleted = (agencija_pristupa_id IS NULL)),
  ADD CONSTRAINT korisnik_agencija_fk FOREIGN KEY (agencija_pristupa_id, korisnik_id)
    REFERENCES public.korisnici(agencija_id, id) DEFERRABLE INITIALLY IMMEDIATE,
  ADD CONSTRAINT dodjela_firme_fk FOREIGN KEY (agencija_pristupa_id, firma_id)
    REFERENCES public.firme(agencija_id, id) ON UPDATE CASCADE;
ALTER TABLE public.korisnik_prava ADD CONSTRAINT korisnik_agencija_fk FOREIGN KEY (agencija_id, korisnik_id)
  REFERENCES public.korisnici(agencija_id, id) DEFERRABLE INITIALLY IMMEDIATE;
CREATE FUNCTION public.agencija_dodjele() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  NEW.agencija_pristupa_id := CASE WHEN NEW.is_deleted THEN NULL ELSE
    (SELECT agencija_id FROM public.firme WHERE id=NEW.firma_id) END;
  RETURN NEW;
END $$;
CREATE TRIGGER agencija_dodjele BEFORE INSERT OR UPDATE OF firma_id,is_deleted ON public.korisnik_firma
FOR EACH ROW EXECUTE FUNCTION public.agencija_dodjele();

-- These checks extend existing single-column FKs. Original delete actions stay in force.
-- Company transfers defer only the shared agency constraint until both sides have moved.
CREATE UNIQUE INDEX firma_bankovni_racuni_id_firma_id_key ON public.firma_bankovni_racuni(id, firma_id);
CREATE UNIQUE INDEX poslovne_godine_id_firma_id_key ON public.poslovne_godine(id, firma_id);
CREATE UNIQUE INDEX firma_konta_id_firma_id_key ON public.firma_konta(id, firma_id);
CREATE UNIQUE INDEX racun_vrste_id_firma_id_key ON public.racun_vrste(id, firma_id);
CREATE UNIQUE INDEX grupe_artikala_id_firma_id_key ON public.grupe_artikala(id, firma_id);
CREATE UNIQUE INDEX poslovne_jedinice_id_firma_id_key ON public.poslovne_jedinice(id, firma_id);
CREATE UNIQUE INDEX magacini_id_firma_id_key ON public.magacini(id, firma_id);
CREATE UNIQUE INDEX artikli_id_firma_id_key ON public.artikli(id, firma_id);
CREATE UNIQUE INDEX kalkulacije_id_firma_id_key ON public.kalkulacije(id, firma_id);
CREATE UNIQUE INDEX kuf_entries_id_firma_id_key ON public.kuf_entries(id, firma_id);
CREATE UNIQUE INDEX kuf_books_id_firma_id_key ON public.kuf_books(id, firma_id);
CREATE UNIQUE INDEX kif_entries_id_firma_id_key ON public.kif_entries(id, firma_id);
CREATE UNIQUE INDEX fiskalni_izlazni_racuni_id_firma_id_key ON public.fiskalni_izlazni_racuni(id, firma_id);
CREATE UNIQUE INDEX pos_kif_batches_id_firma_id_key ON public.pos_kif_batches(id, firma_id);
CREATE UNIQUE INDEX kif_books_id_firma_id_key ON public.kif_books(id, firma_id);
CREATE UNIQUE INDEX nalozi_id_firma_id_key ON public.nalozi(id, firma_id);
CREATE UNIQUE INDEX os_kategorije_id_firma_id_key ON public.os_kategorije(id, firma_id);
CREATE UNIQUE INDEX osnovna_sredstva_id_firma_id_key ON public.osnovna_sredstva(id, firma_id);
CREATE UNIQUE INDEX os_parametri_id_firma_id_key ON public.os_parametri(id, firma_id);
CREATE UNIQUE INDEX os_promjene_id_firma_id_key ON public.os_promjene(id, firma_id);
CREATE UNIQUE INDEX bank_statements_id_firma_id_key ON public.bank_statements(id, firma_id);
CREATE UNIQUE INDEX pdv_periodi_id_firma_id_key ON public.pdv_periodi(id, firma_id);
CREATE UNIQUE INDEX plate_radnici_id_firma_id_key ON public.plate_radnici(id, firma_id);
CREATE UNIQUE INDEX plate_obracuni_id_firma_id_key ON public.plate_obracuni(id, firma_id);
CREATE UNIQUE INDEX plate_obracun_radnici_id_firma_id_key ON public.plate_obracun_radnici(id, firma_id);
CREATE UNIQUE INDEX os_obracuni_id_firma_id_key ON public.os_obracuni(id, firma_id);
CREATE UNIQUE INDEX os_poreske_godine_id_firma_id_key ON public.os_poreske_godine(id, firma_id);
CREATE UNIQUE INDEX os_poreski_obracuni_id_firma_id_key ON public.os_poreski_obracuni(id, firma_id);
CREATE UNIQUE INDEX primljeni_dokumenti_id_firma_id_key ON public.primljeni_dokumenti(id, firma_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'irms_prijave', 'irms_sinhronizacije', 'fiscal_company_links',
    'firma_odgovorna_lica', 'firma_bankovni_racuni', 'virmani',
    'firma_ugovori', 'korisnik_prava', 'aktivnost_dogadjaji',
    'komitenti', 'racun_vrste', 'grupe_artikala',
    'poslovne_jedinice', 'magacini', 'artikli',
    'cijene_artikala', 'kalkulacije', 'dobavljac_artikal_veze',
    'stanja_zaliha', 'prometi_zaliha', 'prenosi_robe',
    'popisi_robe', 'otpisi_robe', 'povrati_dobavljacu',
    'nivelacije_cijena', 'kuf_entries', 'kuf_books',
    'kif_entries', 'fiskalni_izlazni_racuni', 'pos_registers',
    'pos_smjene', 'pos_podesavanja', 'pos_kif_batches',
    'pos_accounting_batches', 'kif_books', 'nalozi',
    'os_kategorije', 'osnovna_sredstva', 'os_parametri',
    'os_promjene', 'mail_izvod_obrade', 'bank_statements',
    'izvodi_arhiva_folderi', 'bank_statement_account_settings', 'bank_posting_rules',
    'bank_statement_line_allocations', 'partner_bank_accounts', 'pdv_periodi',
    'pdv_prijave', 'pdv_podesavanja', 'finansijski_izvjestaj_sabloni',
    'finansijski_izvjestaj_korekcije', 'finansijski_izvjestaj_arhive', 'plate_sifre_primanja',
    'plate_radnici', 'plate_m4_podesavanja', 'plate_m4_mjesecne_uplate',
    'plate_kontiranje_podesavanja', 'plate_obracuni', 'plate_obracun_radnici',
    'plate_obracun_stavke', 'firma_mail_podesavanja', 'os_ucinci',
    'os_obracuni', 'os_obracun_stavke', 'os_obracun_pokrice',
    'os_poreske_godine', 'os_poreski_obracuni', 'firma_rok_planovi',
    'firma_rok_zadaci', 'ugovori_o_radu', 'otkazi_o_radu',
    'putni_nalozi', 'putni_podesavanja', 'mapr_import_podaci',
    'sep_automatika_podesavanja', 'sep_automatika_obrade', 'zatvaranja_stavki',
    'prenosi_otvorenih_stavki', 'dokumenta_folderi', 'primljeni_dokumenti',
    'fiskalni_kontakti', 'fiskalne_dostave', 'mail_dokument_prijemi'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT firma_agencija_fk FOREIGN KEY (agencija_id, firma_id) REFERENCES public.firme(agencija_id, id) DEFERRABLE INITIALLY IMMEDIATE', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY[
    'virmani', 'kalkulacije', 'stanja_zaliha',
    'prometi_zaliha', 'prenosi_robe', 'popisi_robe',
    'otpisi_robe', 'povrati_dobavljacu', 'nivelacije_cijena',
    'kuf_entries', 'kuf_books', 'kif_entries',
    'fiskalni_izlazni_racuni', 'pos_smjene', 'pos_kif_batches',
    'pos_accounting_batches', 'kif_books', 'nalozi',
    'os_promjene', 'mail_izvod_obrade', 'bank_statements',
    'izvodi_arhiva_folderi', 'bank_statement_line_allocations', 'pdv_periodi',
    'pdv_prijave', 'pdv_podesavanja', 'finansijski_izvjestaj_korekcije',
    'finansijski_izvjestaj_arhive', 'plate_m4_podesavanja', 'plate_m4_mjesecne_uplate',
    'plate_kontiranje_podesavanja', 'plate_obracuni', 'os_ucinci',
    'os_obracuni', 'os_obracun_stavke', 'os_obracun_pokrice',
    'os_poreske_godine', 'os_poreski_obracuni', 'putni_nalozi',
    'mapr_import_podaci', 'zatvaranja_stavki', 'prenosi_otvorenih_stavki',
    'primljeni_dokumenti', 'fiskalne_dostave', 'mail_dokument_prijemi'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT godina_firma_fk FOREIGN KEY (poslovna_godina_id, firma_id) REFERENCES public.poslovne_godine(id, firma_id)', t);
  END LOOP;
END $$;

ALTER TABLE public.komitenti ADD CONSTRAINT firma_ima_vlasnika_fk FOREIGN KEY (firma_id) REFERENCES public.firme(id);
ALTER TABLE public.finansijski_izvjestaj_sabloni ADD CONSTRAINT firma_ima_vlasnika_fk FOREIGN KEY (firma_id) REFERENCES public.firme(id);
ALTER TABLE public.plate_sifre_primanja ADD CONSTRAINT firma_ima_vlasnika_fk FOREIGN KEY (firma_id) REFERENCES public.firme(id);

-- Validate both directions on INSERT and UPDATE.
ALTER TABLE public.magacini ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.artikli ADD CONSTRAINT grupa_artikla_id_firma_fk FOREIGN KEY (grupa_artikla_id, firma_id) REFERENCES public.grupe_artikala(id, firma_id);
ALTER TABLE public.cijene_artikala ADD CONSTRAINT artikal_id_firma_fk FOREIGN KEY (artikal_id, firma_id) REFERENCES public.artikli(id, firma_id);
ALTER TABLE public.cijene_artikala ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.kalkulacije ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.kalkulacije ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.dobavljac_artikal_veze ADD CONSTRAINT artikal_id_firma_fk FOREIGN KEY (artikal_id, firma_id) REFERENCES public.artikli(id, firma_id);
ALTER TABLE public.stanja_zaliha ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.stanja_zaliha ADD CONSTRAINT artikal_id_firma_fk FOREIGN KEY (artikal_id, firma_id) REFERENCES public.artikli(id, firma_id);
ALTER TABLE public.prometi_zaliha ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.prometi_zaliha ADD CONSTRAINT artikal_id_firma_fk FOREIGN KEY (artikal_id, firma_id) REFERENCES public.artikli(id, firma_id);
ALTER TABLE public.prometi_zaliha ADD CONSTRAINT kalkulacija_id_firma_fk FOREIGN KEY (kalkulacija_id, firma_id) REFERENCES public.kalkulacije(id, firma_id);
ALTER TABLE public.prenosi_robe ADD CONSTRAINT izvorni_magacin_id_firma_fk FOREIGN KEY (izvorni_magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.prenosi_robe ADD CONSTRAINT odredisni_magacin_id_firma_fk FOREIGN KEY (odredisni_magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.prenosi_robe ADD CONSTRAINT izvorna_poslovna_jedinica_id_firma_fk FOREIGN KEY (izvorna_poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.prenosi_robe ADD CONSTRAINT odredisna_poslovna_jedinica_id_firma_fk FOREIGN KEY (odredisna_poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.prenosi_robe ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.popisi_robe ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.popisi_robe ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.popisi_robe ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.otpisi_robe ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.otpisi_robe ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.otpisi_robe ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.povrati_dobavljacu ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.povrati_dobavljacu ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.povrati_dobavljacu ADD CONSTRAINT kalkulacija_id_firma_fk FOREIGN KEY (kalkulacija_id, firma_id) REFERENCES public.kalkulacije(id, firma_id);
ALTER TABLE public.povrati_dobavljacu ADD CONSTRAINT originalni_kuf_id_firma_fk FOREIGN KEY (originalni_kuf_id, firma_id) REFERENCES public.kuf_entries(id, firma_id);
ALTER TABLE public.povrati_dobavljacu ADD CONSTRAINT kuf_book_id_firma_fk FOREIGN KEY (kuf_book_id, firma_id) REFERENCES public.kuf_books(id, firma_id);
ALTER TABLE public.povrati_dobavljacu ADD CONSTRAINT kuf_entry_id_firma_fk FOREIGN KEY (kuf_entry_id, firma_id) REFERENCES public.kuf_entries(id, firma_id);
ALTER TABLE public.povrati_dobavljacu ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.nivelacije_cijena ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.nivelacije_cijena ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.nivelacije_cijena ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.kuf_entries ADD CONSTRAINT kuf_book_id_firma_fk FOREIGN KEY (kuf_book_id, firma_id) REFERENCES public.kuf_books(id, firma_id);
ALTER TABLE public.kuf_entries ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.kuf_entries ADD CONSTRAINT expense_account_id_firma_fk FOREIGN KEY (expense_account_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.kuf_books ADD CONSTRAINT racun_vrsta_id_firma_fk FOREIGN KEY (racun_vrsta_id, firma_id) REFERENCES public.racun_vrste(id, firma_id);
ALTER TABLE public.kif_entries ADD CONSTRAINT kif_book_id_firma_fk FOREIGN KEY (kif_book_id, firma_id) REFERENCES public.kif_books(id, firma_id);
ALTER TABLE public.kif_entries ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.kif_entries ADD CONSTRAINT revenue_account_id_firma_fk FOREIGN KEY (revenue_account_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.fiskalni_izlazni_racuni ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.fiskalni_izlazni_racuni ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.fiskalni_izlazni_racuni ADD CONSTRAINT pos_register_id_firma_fk FOREIGN KEY (pos_register_id, firma_id) REFERENCES public.pos_registers(id, firma_id);
ALTER TABLE public.fiskalni_izlazni_racuni ADD CONSTRAINT kif_entry_id_firma_fk FOREIGN KEY (kif_entry_id, firma_id) REFERENCES public.kif_entries(id, firma_id);
ALTER TABLE public.fiskalni_izlazni_racuni ADD CONSTRAINT original_invoice_id_firma_fk FOREIGN KEY (original_invoice_id, firma_id) REFERENCES public.fiskalni_izlazni_racuni(id, firma_id);
ALTER TABLE public.fiskalni_izlazni_racuni ADD CONSTRAINT avansni_racun_id_firma_fk FOREIGN KEY (avansni_racun_id, firma_id) REFERENCES public.fiskalni_izlazni_racuni(id, firma_id);
ALTER TABLE public.pos_registers ADD CONSTRAINT magacin_id_firma_fk FOREIGN KEY (magacin_id, firma_id) REFERENCES public.magacini(id, firma_id);
ALTER TABLE public.pos_smjene ADD CONSTRAINT pos_register_id_firma_fk FOREIGN KEY (pos_register_id, firma_id) REFERENCES public.pos_registers(id, firma_id);
ALTER TABLE public.pos_podesavanja ADD CONSTRAINT podrazumijevana_kasa_id_firma_fk FOREIGN KEY (podrazumijevana_kasa_id, firma_id) REFERENCES public.pos_registers(id, firma_id);
ALTER TABLE public.pos_kif_batches ADD CONSTRAINT kif_entry_id_firma_fk FOREIGN KEY (kif_entry_id, firma_id) REFERENCES public.kif_entries(id, firma_id);
ALTER TABLE public.pos_accounting_batches ADD CONSTRAINT pos_kif_batch_id_firma_fk FOREIGN KEY (pos_kif_batch_id, firma_id) REFERENCES public.pos_kif_batches(id, firma_id);
ALTER TABLE public.pos_accounting_batches ADD CONSTRAINT journal_id_firma_fk FOREIGN KEY (journal_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.kif_books ADD CONSTRAINT racun_vrsta_id_firma_fk FOREIGN KEY (racun_vrsta_id, firma_id) REFERENCES public.racun_vrste(id, firma_id);
ALTER TABLE public.nalozi ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.os_kategorije ADD CONSTRAINT konto_sredstva_id_firma_fk FOREIGN KEY (konto_sredstva_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.os_kategorije ADD CONSTRAINT konto_ispravke_id_firma_fk FOREIGN KEY (konto_ispravke_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.os_kategorije ADD CONSTRAINT konto_troska_id_firma_fk FOREIGN KEY (konto_troska_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.os_kategorije ADD CONSTRAINT konto_neotpisane_vrijednosti_id_firma_fk FOREIGN KEY (konto_neotpisane_vrijednosti_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.osnovna_sredstva ADD CONSTRAINT kategorija_id_firma_fk FOREIGN KEY (kategorija_id, firma_id) REFERENCES public.os_kategorije(id, firma_id);
ALTER TABLE public.osnovna_sredstva ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.os_parametri ADD CONSTRAINT sredstvo_id_firma_fk FOREIGN KEY (sredstvo_id, firma_id) REFERENCES public.osnovna_sredstva(id, firma_id);
ALTER TABLE public.os_parametri ADD CONSTRAINT konto_sredstva_id_firma_fk FOREIGN KEY (konto_sredstva_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.os_parametri ADD CONSTRAINT konto_ispravke_id_firma_fk FOREIGN KEY (konto_ispravke_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.os_parametri ADD CONSTRAINT konto_troska_id_firma_fk FOREIGN KEY (konto_troska_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.os_parametri ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.os_promjene ADD CONSTRAINT sredstvo_id_firma_fk FOREIGN KEY (sredstvo_id, firma_id) REFERENCES public.osnovna_sredstva(id, firma_id);
ALTER TABLE public.os_promjene ADD CONSTRAINT izvorni_nalog_id_firma_fk FOREIGN KEY (izvorni_nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.os_promjene ADD CONSTRAINT original_promjena_id_firma_fk FOREIGN KEY (original_promjena_id, firma_id) REFERENCES public.os_promjene(id, firma_id);
ALTER TABLE public.mail_izvod_obrade ADD CONSTRAINT izvod_id_firma_fk FOREIGN KEY (izvod_id, firma_id) REFERENCES public.bank_statements(id, firma_id);
ALTER TABLE public.bank_statements ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.bank_statements ADD CONSTRAINT company_bank_account_id_firma_fk FOREIGN KEY (company_bank_account_id, firma_id) REFERENCES public.firma_bankovni_racuni(id, firma_id);
ALTER TABLE public.bank_statements ADD CONSTRAINT bank_account_konto_id_firma_fk FOREIGN KEY (bank_account_konto_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.bank_statements ADD CONSTRAINT journal_id_firma_fk FOREIGN KEY (journal_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.izvodi_arhiva_folderi ADD CONSTRAINT bankovni_racun_id_firma_fk FOREIGN KEY (bankovni_racun_id, firma_id) REFERENCES public.firma_bankovni_racuni(id, firma_id);
ALTER TABLE public.bank_statement_account_settings ADD CONSTRAINT company_bank_account_id_firma_fk FOREIGN KEY (company_bank_account_id, firma_id) REFERENCES public.firma_bankovni_racuni(id, firma_id);
ALTER TABLE public.bank_statement_account_settings ADD CONSTRAINT bank_account_konto_id_firma_fk FOREIGN KEY (bank_account_konto_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.bank_posting_rules ADD CONSTRAINT account_id_firma_fk FOREIGN KEY (account_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.bank_statement_line_allocations ADD CONSTRAINT kif_entry_id_firma_fk FOREIGN KEY (kif_entry_id, firma_id) REFERENCES public.kif_entries(id, firma_id);
ALTER TABLE public.bank_statement_line_allocations ADD CONSTRAINT kuf_entry_id_firma_fk FOREIGN KEY (kuf_entry_id, firma_id) REFERENCES public.kuf_entries(id, firma_id);
ALTER TABLE public.pdv_prijave ADD CONSTRAINT pdv_period_id_firma_fk FOREIGN KEY (pdv_period_id, firma_id) REFERENCES public.pdv_periodi(id, firma_id);
ALTER TABLE public.pdv_prijave ADD CONSTRAINT journal_id_firma_fk FOREIGN KEY (journal_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.pdv_podesavanja ADD CONSTRAINT izlazni_pdv_konto_id_firma_fk FOREIGN KEY (izlazni_pdv_konto_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.pdv_podesavanja ADD CONSTRAINT ulazni_pdv_konto_id_firma_fk FOREIGN KEY (ulazni_pdv_konto_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.pdv_podesavanja ADD CONSTRAINT obaveza_pdv_konto_id_firma_fk FOREIGN KEY (obaveza_pdv_konto_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.pdv_podesavanja ADD CONSTRAINT pdv_kredit_konto_id_firma_fk FOREIGN KEY (pdv_kredit_konto_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.pdv_podesavanja ADD CONSTRAINT neodbitni_pdv_konto_id_firma_fk FOREIGN KEY (neodbitni_pdv_konto_id, firma_id) REFERENCES public.firma_konta(id, firma_id);
ALTER TABLE public.plate_obracuni ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.plate_obracuni ADD CONSTRAINT poslovna_jedinica_id_firma_fk FOREIGN KEY (poslovna_jedinica_id, firma_id) REFERENCES public.poslovne_jedinice(id, firma_id);
ALTER TABLE public.plate_obracun_radnici ADD CONSTRAINT obracun_id_firma_fk FOREIGN KEY (obracun_id, firma_id) REFERENCES public.plate_obracuni(id, firma_id);
ALTER TABLE public.plate_obracun_stavke ADD CONSTRAINT obracun_id_firma_fk FOREIGN KEY (obracun_id, firma_id) REFERENCES public.plate_obracuni(id, firma_id);
ALTER TABLE public.os_ucinci ADD CONSTRAINT sredstvo_id_firma_fk FOREIGN KEY (sredstvo_id, firma_id) REFERENCES public.osnovna_sredstva(id, firma_id);
ALTER TABLE public.os_ucinci ADD CONSTRAINT parametar_id_firma_fk FOREIGN KEY (parametar_id, firma_id) REFERENCES public.os_parametri(id, firma_id);
ALTER TABLE public.os_obracuni ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.os_obracun_stavke ADD CONSTRAINT obracun_id_firma_fk FOREIGN KEY (obracun_id, firma_id) REFERENCES public.os_obracuni(id, firma_id);
ALTER TABLE public.os_obracun_stavke ADD CONSTRAINT sredstvo_id_firma_fk FOREIGN KEY (sredstvo_id, firma_id) REFERENCES public.osnovna_sredstva(id, firma_id);
ALTER TABLE public.os_obracun_pokrice ADD CONSTRAINT obracun_id_firma_fk FOREIGN KEY (obracun_id, firma_id) REFERENCES public.os_obracuni(id, firma_id);
ALTER TABLE public.os_obracun_pokrice ADD CONSTRAINT sredstvo_id_firma_fk FOREIGN KEY (sredstvo_id, firma_id) REFERENCES public.osnovna_sredstva(id, firma_id);
ALTER TABLE public.os_poreske_godine ADD CONSTRAINT prethodni_obracun_id_firma_fk FOREIGN KEY (prethodni_obracun_id, firma_id) REFERENCES public.os_poreski_obracuni(id, firma_id);
ALTER TABLE public.os_poreski_obracuni ADD CONSTRAINT poreska_godina_id_firma_fk FOREIGN KEY (poreska_godina_id, firma_id) REFERENCES public.os_poreske_godine(id, firma_id);
ALTER TABLE public.ugovori_o_radu ADD CONSTRAINT radnik_id_firma_fk FOREIGN KEY (radnik_id, firma_id) REFERENCES public.plate_radnici(id, firma_id);
ALTER TABLE public.otkazi_o_radu ADD CONSTRAINT radnik_id_firma_fk FOREIGN KEY (radnik_id, firma_id) REFERENCES public.plate_radnici(id, firma_id);
ALTER TABLE public.putni_nalozi ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.sep_automatika_podesavanja ADD CONSTRAINT racun_vrsta_id_firma_fk FOREIGN KEY (racun_vrsta_id, firma_id) REFERENCES public.racun_vrste(id, firma_id);
ALTER TABLE public.prenosi_otvorenih_stavki ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.primljeni_dokumenti ADD CONSTRAINT kuf_entry_id_firma_fk FOREIGN KEY (kuf_entry_id, firma_id) REFERENCES public.kuf_entries(id, firma_id);
ALTER TABLE public.kalkulacije ADD CONSTRAINT kuf_book_id_firma_fk FOREIGN KEY (kuf_book_id, firma_id) REFERENCES public.kuf_books(id, firma_id);
ALTER TABLE public.kalkulacije ADD CONSTRAINT kuf_entry_id_firma_fk FOREIGN KEY (kuf_entry_id, firma_id) REFERENCES public.kuf_entries(id, firma_id);
ALTER TABLE public.kalkulacije ADD CONSTRAINT nalog_id_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id);
ALTER TABLE public.plate_obracun_radnici ADD CONSTRAINT radnik_id_firma_fk FOREIGN KEY (radnik_id, firma_id) REFERENCES public.plate_radnici(id, firma_id);
ALTER TABLE public.plate_obracun_stavke ADD CONSTRAINT radnik_id_firma_fk FOREIGN KEY (radnik_id, firma_id) REFERENCES public.plate_radnici(id, firma_id);
ALTER TABLE public.plate_obracun_stavke ADD CONSTRAINT obracun_radnik_id_firma_fk FOREIGN KEY (obracun_radnik_id, firma_id) REFERENCES public.plate_obracun_radnici(id, firma_id);
ALTER TABLE public.primljeni_dokumenti ADD CONSTRAINT dopuna_za_id_firma_fk FOREIGN KEY (dopuna_za_id, firma_id) REFERENCES public.primljeni_dokumenti(id, firma_id);

-- Journal pointers are also written directly by posting services. The service
-- may clear the pointer and remove the draft in either order in one transaction.
ALTER TABLE public.kif_entries ADD CONSTRAINT kif_nalog_firma_fk FOREIGN KEY (journal_id, firma_id) REFERENCES public.nalozi(id, firma_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE public.kuf_entries ADD CONSTRAINT kuf_nalog_firma_fk FOREIGN KEY (journal_id, firma_id) REFERENCES public.nalozi(id, firma_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE public.fiskalni_izlazni_racuni ADD CONSTRAINT faktura_nalog_firma_fk FOREIGN KEY (nalog_id, firma_id) REFERENCES public.nalozi(id, firma_id) DEFERRABLE INITIALLY DEFERRED;

-- Stable owners for the references below. Moving a whole company never changes
-- its UUID. Prevent changing just one side of a relationship after validation.
CREATE FUNCTION public.zabrani_promjenu_vlasnika() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'Promjena vlasnika zapisa nije dozvoljena.' USING ERRCODE='23514';
END $$;
CREATE TRIGGER vlasnik_vrste BEFORE UPDATE ON public.vrste_naloga
FOR EACH ROW WHEN ((OLD.sistemska, OLD.agencija_id, OLD.firma_id) IS DISTINCT FROM
                   (NEW.sistemska, NEW.agencija_id, NEW.firma_id))
EXECUTE FUNCTION public.zabrani_promjenu_vlasnika();
CREATE TRIGGER vlasnik_komitenta BEFORE UPDATE ON public.komitenti
FOR EACH ROW WHEN (OLD.scope IS DISTINCT FROM NEW.scope OR
  (OLD.firma_id IS NULL AND OLD.agencija_id IS DISTINCT FROM NEW.agencija_id))
EXECUTE FUNCTION public.zabrani_promjenu_vlasnika();

-- Items without a company column derive ownership through their document.
-- Compile fixed, schema-qualified checks once. No dynamic SQL on business writes.
DO $$
DECLARE
  r record;
  t text;
  condition text;
  test_sql text;
  invalid boolean;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('stavke_kalkulacije','kalkulacija_id','kalkulacije','artikal_id','artikli'),
    ('stavke_prenosa_robe','prenos_robe_id','prenosi_robe','artikal_id','artikli'),
    ('stavke_popisa_robe','popis_robe_id','popisi_robe','artikal_id','artikli'),
    ('stavke_otpisa_robe','otpis_robe_id','otpisi_robe','artikal_id','artikli'),
    ('stavke_povrata_dobavljacu','povrat_dobavljacu_id','povrati_dobavljacu','artikal_id','artikli'),
    ('stavke_nivelacije_cijena','nivelacija_cijena_id','nivelacije_cijena','artikal_id','artikli'),
    ('stavke_izlaznih_faktura','izlazna_faktura_id','fiskalni_izlazni_racuni','artikal_id','artikli'),
    ('pos_kif_batch_invoices','pos_kif_batch_id','pos_kif_batches','fiskalni_izlazni_racun_id','fiskalni_izlazni_racuni'),
    ('bank_statement_lines','bank_statement_id','bank_statements','debit_account_id','firma_konta'),
    ('bank_statement_lines','bank_statement_id','bank_statements','credit_account_id','firma_konta'),
    ('pdv_podesavanja_pravila','pdv_podesavanja_id','pdv_podesavanja','konto_id','firma_konta'),
    ('plate_kontiranje_pravila','podesavanje_id','plate_kontiranje_podesavanja','duguje_konto_id','firma_konta'),
    ('plate_kontiranje_pravila','podesavanje_id','plate_kontiranje_podesavanja','potrazuje_konto_id','firma_konta'),
    ('stavke_naloga','nalog_id','nalozi','konto_id','firma_konta'),
    ('stavke_naloga','nalog_id','nalozi','poslovna_jedinica_id','poslovne_jedinice'),
    ('stavke_naloga','nalog_id','nalozi','kuf_entry_id','kuf_entries')
  ) AS x(child, doc_key, doc, ref_key, parent) LOOP
    condition := format('d.id = NEW.%I AND p.id = NEW.%I AND d.firma_id = p.firma_id', r.doc_key,r.ref_key);
    test_sql := format('SELECT 1 FROM public.%I d, public.%I p WHERE %s',r.doc,r.parent,condition);
    EXECUTE format('SELECT EXISTS(SELECT FROM public.%I c WHERE c.%I IS NOT NULL AND NOT EXISTS (%s))',
      r.child,r.ref_key,replace(test_sql,'NEW.','c.')) INTO invalid;
    IF invalid THEN RAISE EXCEPTION 'Neusaglašena veza %.%',r.child,r.ref_key; END IF;
    t := 'firma_' || r.child || '_' || r.ref_key;
    EXECUTE format($fn$
      CREATE FUNCTION public.%I() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $body$
      BEGIN
        IF NEW.%I IS NOT NULL AND NOT EXISTS (%s FOR KEY SHARE OF d,p) THEN
          RAISE EXCEPTION 'Stavka nije u firmi dokumenta.' USING ERRCODE='23503';
        END IF;
        RETURN NEW;
      END $body$
    $fn$,t,r.ref_key,test_sql);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF %I,%I ON public.%I FOR EACH ROW EXECUTE FUNCTION public.%I()',
      t,r.doc_key,r.ref_key,r.child,t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY[
    'kalkulacije','prenosi_robe','popisi_robe','otpisi_robe','povrati_dobavljacu','nivelacije_cijena',
    'fiskalni_izlazni_racuni','pos_kif_batches','bank_statements','pdv_podesavanja','plate_kontiranje_podesavanja',
    'nalozi','artikli','firma_konta','poslovne_jedinice','kuf_entries','komitenti','poslovne_godine'
  ] LOOP
    EXECUTE format('CREATE TRIGGER vlasnik_firma BEFORE UPDATE ON public.%I FOR EACH ROW
      WHEN (OLD.firma_id IS DISTINCT FROM NEW.firma_id) EXECUTE FUNCTION public.zabrani_promjenu_vlasnika()',t);
  END LOOP;
END $$;

-- A settlement or allocation references an item, not its document. Keep the
-- item's parent stable as long as that item may itself be referenced.
CREATE TRIGGER stavka_dokument BEFORE UPDATE OF nalog_id ON public.stavke_naloga
FOR EACH ROW WHEN (NEW.nalog_id IS DISTINCT FROM OLD.nalog_id)
EXECUTE FUNCTION public.zabrani_promjenu_vlasnika();
CREATE TRIGGER stavka_dokument BEFORE UPDATE OF bank_statement_id ON public.bank_statement_lines
FOR EACH ROW WHEN (NEW.bank_statement_id IS DISTINCT FROM OLD.bank_statement_id)
EXECUTE FUNCTION public.zabrani_promjenu_vlasnika();

DO $$
DECLARE
  r record;
  t text;
  lookup text;
  invalid boolean;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('zatvaranja_stavki','duguje_stavka_id','stavke_naloga','nalog_id','nalozi'),
    ('zatvaranja_stavki','potrazuje_stavka_id','stavke_naloga','nalog_id','nalozi'),
    ('prenosi_otvorenih_stavki','izvorna_stavka_id','stavke_naloga','nalog_id','nalozi'),
    ('bank_statement_line_allocations','bank_statement_line_id','bank_statement_lines','bank_statement_id','bank_statements')
  ) AS x(child, ref_key, item, doc_key, doc) LOOP
    lookup := format('SELECT 1 FROM public.%I i JOIN public.%I d ON d.id=i.%I
      WHERE i.id=NEW.%I AND d.firma_id=NEW.firma_id',r.item,r.doc,r.doc_key,r.ref_key);
    EXECUTE format('SELECT EXISTS(SELECT FROM public.%I c WHERE c.%I IS NOT NULL AND NOT EXISTS (%s))',
      r.child,r.ref_key,replace(lookup,'NEW.','c.')) INTO invalid;
    IF invalid THEN RAISE EXCEPTION 'Neusaglašena stavka %.%',r.child,r.ref_key; END IF;
    t := 'veza_' || r.ref_key;
    EXECUTE format($fn$
      CREATE FUNCTION public.%I() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $body$
      BEGIN
        IF NEW.%I IS NOT NULL AND NOT EXISTS (%s FOR KEY SHARE OF i,d) THEN
          RAISE EXCEPTION 'Stavka nije u izabranoj firmi.' USING ERRCODE='23503';
        END IF;
        RETURN NEW;
      END $body$
    $fn$,t,r.ref_key,lookup);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF firma_id,%I ON public.%I FOR EACH ROW EXECUTE FUNCTION public.%I()',
      t,r.ref_key,r.child,t);
  END LOOP;
END $$;

-- An agency-wide rule uses the code of a sample company account. That
-- company must still belong to the agency, even though the rule has no firm.
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.bank_posting_rules r
      JOIN public.firma_konta k ON k.id=r.account_id JOIN public.firme f ON f.id=k.firma_id
      WHERE r.firma_id IS NULL AND r.agencija_id<>f.agencija_id) THEN
    RAISE EXCEPTION 'Agencijsko pravilo koristi konto druge agencije.';
  END IF;
END $$;
CREATE FUNCTION public.konto_pravila_agencije() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.firma_id IS NULL AND NOT EXISTS (
    SELECT FROM public.firma_konta k JOIN public.firme f ON f.id=k.firma_id
    WHERE k.id=NEW.account_id AND f.agencija_id=NEW.agencija_id FOR KEY SHARE OF k,f
  ) THEN
    RAISE EXCEPTION 'Konto pravila ne pripada agenciji.' USING ERRCODE='23503';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER konto_pravila_agencije BEFORE INSERT OR UPDATE OF firma_id,agencija_id,account_id
ON public.bank_posting_rules FOR EACH ROW EXECUTE FUNCTION public.konto_pravila_agencije();

-- Shared catalogs cannot use a simple (id, firma_id) FK: agency and global
-- entries legitimately have no company. A private entry always wins over agency.
DO $$
DECLARE
  r record;
  t text;
  doc text;
  transfer_checks text := '';
  lookup text;
  invalid boolean;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('nalozi','vrsta_naloga_id','vrste_naloga'),
    ('racun_vrste','vrsta_naloga_id','vrste_naloga'),
    ('bank_statement_account_settings','journal_type_id','vrste_naloga'),
    ('pdv_podesavanja','vrsta_naloga_id','vrste_naloga'),
    ('plate_kontiranje_podesavanja','vrsta_naloga_id','vrste_naloga'),
    ('firma_komitent','komitent_id','komitenti'),
    ('firma_podrazumijevana_konta','komitent_id','komitenti'),
    ('cijene_artikala','komitent_id','komitenti'),
    ('kalkulacije','dobavljac_id','komitenti'),
    ('dobavljac_artikal_veze','dobavljac_id','komitenti'),
    ('povrati_dobavljacu','dobavljac_id','komitenti'),
    ('kuf_entries','dobavljac_id','komitenti'),
    ('kif_entries','kupac_id','komitenti'),
    ('fiskalni_izlazni_racuni','kupac_id','komitenti'),
    ('osnovna_sredstva','dobavljac_id','komitenti'),
    ('os_parametri','komitent_id','komitenti'),
    ('bank_posting_rules','partner_id','komitenti'),
    ('partner_bank_accounts','partner_id','komitenti'),
    ('bank_statement_lines','partner_id','komitenti'),
    ('stavke_naloga','komitent_id','komitenti')
  ) AS x(child, ref_key, parent) LOOP
    doc := CASE r.child
      WHEN 'bank_statement_lines' THEN 'SELECT firma_id FROM public.bank_statements WHERE id=NEW.bank_statement_id'
      WHEN 'stavke_naloga' THEN 'SELECT firma_id FROM public.nalozi WHERE id=NEW.nalog_id'
      ELSE 'SELECT NEW.firma_id' END;
    lookup := format('SELECT 1 FROM public.%I p WHERE p.id=NEW.%I AND
      (p.firma_id=(%s) OR (p.firma_id IS NULL AND (p.agencija_id IS NULL OR p.agencija_id=(%s))))',
      r.parent,r.ref_key,doc,
      CASE WHEN r.child IN ('bank_posting_rules','partner_bank_accounts') THEN 'SELECT NEW.agencija_id'
      ELSE 'SELECT agencija_id FROM public.firme WHERE id=('||doc||') FOR KEY SHARE' END);
    -- Company transfers must not retain references to the previous agency's
    -- private catalogs, including indirect references without agencija_id.
    transfer_checks := transfer_checks || format($guard$
      IF EXISTS (SELECT FROM public.%I c JOIN public.%I p ON p.id=c.%I
          WHERE (%s)=NEW.id AND p.firma_id IS NULL AND p.agencija_id <> NEW.agencija_id) THEN
        RAISE EXCEPTION 'Firma koristi šifarnik prethodne agencije.' USING ERRCODE='23503';
      END IF;
    $guard$,r.child,r.parent,r.ref_key,replace(doc,'NEW.','c.'));
    EXECUTE format('SELECT EXISTS(SELECT FROM public.%I c WHERE c.%I IS NOT NULL AND NOT EXISTS (%s))',
      r.child,r.ref_key,replace(lookup,'NEW.','c.')) INTO invalid;
    IF invalid THEN RAISE EXCEPTION 'Neusaglašen šifarnik %.%',r.child,r.ref_key; END IF;
    t := 'sifarnik_' || r.child;
    EXECUTE format($fn$
      CREATE FUNCTION public.%I() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $body$
      BEGIN
        IF NEW.%I IS NOT NULL AND NOT EXISTS (%s FOR SHARE OF p) THEN
          RAISE EXCEPTION 'Šifarnik ne pripada firmi ili agenciji.' USING ERRCODE='23503';
        END IF;
        RETURN NEW;
      END $body$
    $fn$,t,r.ref_key,lookup);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.%I()',t,r.child,t);
  END LOOP;
  EXECUTE format($fn$
    CREATE FUNCTION public.provjeri_sifarnike_prenosa() RETURNS trigger LANGUAGE plpgsql
    SET search_path=pg_catalog,public AS $body$
    BEGIN
      IF EXISTS (SELECT FROM public.bank_posting_rules r JOIN public.firma_konta k ON k.id=r.account_id
        WHERE k.firma_id=NEW.id AND r.firma_id IS NULL AND r.agencija_id<>NEW.agencija_id) THEN
        RAISE EXCEPTION 'Konto koristi pravilo prethodne agencije.' USING ERRCODE='23503';
      END IF;
      %s
      RETURN NEW;
    END $body$
  $fn$, transfer_checks);
END $$;
CREATE TRIGGER sifarnici_prenosa AFTER UPDATE OF agencija_id ON public.firme
FOR EACH ROW WHEN (OLD.agencija_id IS DISTINCT FROM NEW.agencija_id)
EXECUTE FUNCTION public.provjeri_sifarnike_prenosa();

COMMIT;
