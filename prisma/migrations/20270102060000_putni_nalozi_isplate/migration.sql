BEGIN;
INSERT INTO vrste_naloga (sifra,naziv,opis,sistemska,prefiks,aktivan,updated_at)
VALUES ('TRAVEL_ORDER','Putni nalozi','Obračun službenog puta',true,'PN',true,now());
INSERT INTO konta (plan_id,sifra,naziv,klasa,tip_konta,sinteticki_konto,normalni_saldo,analitika_obavezna,updated_at)
SELECT plan_id,'5298','Dnevnice za službeno putovanje u inostranstvu',klasa,'analiticko',sifra,normalni_saldo,false,now()
FROM konta WHERE plan_id=2 AND sifra='529'
ON CONFLICT (plan_id,sifra) DO NOTHING;

CREATE TABLE putne_isplate (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agencija_id uuid NOT NULL REFERENCES agencije(id),
 firma_id uuid NOT NULL REFERENCES firme(id),
 poslovna_godina_id uuid NOT NULL REFERENCES poslovne_godine(id),
 putni_nalog_id uuid NOT NULL REFERENCES putni_nalozi(id),
 nalog_id uuid REFERENCES nalozi(id),
 stavka_id uuid UNIQUE REFERENCES stavke_naloga(id),
 vrsta text NOT NULL CHECK (vrsta IN ('AKONTACIJA','RAZLIKA')),
 blagajna boolean NOT NULL,
 datum date NOT NULL,
 iznos numeric(14,2) NOT NULL CHECK (iznos <> 0 AND (vrsta='RAZLIKA' OR iznos>0)),
 created_at timestamp(3) NOT NULL DEFAULT now(),
 created_by uuid NOT NULL,
 is_deleted boolean NOT NULL DEFAULT false,
 deleted_at timestamp(3), deleted_by uuid,
 CHECK ((NOT is_deleted AND nalog_id IS NOT NULL AND stavka_id IS NOT NULL)
   OR (is_deleted AND NOT blagajna AND nalog_id IS NULL AND stavka_id IS NULL AND deleted_at IS NOT NULL AND deleted_by IS NOT NULL))
);
CREATE UNIQUE INDEX putne_isplate_aktivna ON putne_isplate(putni_nalog_id,vrsta) WHERE NOT is_deleted;
CREATE INDEX putne_isplate_firma_idx ON putne_isplate(firma_id,poslovna_godina_id);
CREATE INDEX putne_isplate_nalog_idx ON putne_isplate(nalog_id);
COMMIT;
