# PDV

> Sažetak iz [`zadaci/00_MASTER_SPEC...`](../../zadaci/00_MASTER_SPEC_Racunovodstveni_Program_AZURIRAN_KIF_KUF.md)
> i [`zadaci/06_KIF_KUF...`](../../zadaci/06_KIF_KUF_Knjige_Ulaznih_Izlaznih_Faktura.md).
> Vezano: [`kif.md`](kif.md), [`kuf.md`](kuf.md).

## PDV na otpis

Knjigovođa bira PDV tretman i obrazlaže izuzeće. Kod djelimičnog otpisa u robnom se upisuje oporeziva količina po artiklu. U zbirnom unosu upisuju se ukupna i oporeziva vrijednost po stopi u istim jedinicama (nabavna u VP, maloprodajna u MP). Program primjenjuje udio na nabavnu vrijednost stavke i zaokružuje osnovicu na cent. Porez računa jednom na zbir osnovica po stopi i dokumentu. Ukalkulisani PDV iz MP razdužuje se na 1344 odvojeno od izlaznog PDV-a.

Od 500 € nabavne vrijednosti, kod 100 € oporezivog dijela po stopi 21%, trošak je 521 €, KIF osnovica 100 € i PDV 21 €. Za preostalih 400 € nema dodatnog prometa u prijavi. OTP i POP mogu zatvarati isti konto po stopi. Nedozvoljen je izvoz zastarjele prijave.

## PDV na manjak robe

Oporezivi manjak na teret firme koristi zbir nabavnih vrijednosti po stopi kao osnovicu. Stope 21%, 15% i 7% imaju zasebna konta 4740, 4751 i 4750. POP evidentira trošak uvećan za izlazni PDV. U MP se ukalkulisani PDV razdužuje na 1344. Zbirna MP računa RUC na neto vrijednost razlike primjenom omjera salda 1349 i razlike salda 1340 i 1344.

KIF evidencija manjka puni redove 10–12 sa PDV-om i 16–18 za sam porez. Zatvaranje koristi konta stvarnog naloga POP. Nakon promjene izvora osvježiti prijavu prije izvoza. Neobveznik, višak i dokumentovano izuzeće ne stvaraju izlazni PDV.

## Princip

Direktni IRMS prenos šalje isti XML kao izvoz posljednje sačuvane prijave.
Kreiranje, učitavanje, validacija i čuvanje na IRMS-u nijesu podnošenje: nema
digitalnog potpisa, knjiženja ili promjene lokalnog statusa predaje. UI prije
upisa potvrđuje firmu/period/iznose i eventualno prepisivanje nepotpisanog nacrta.
PDV prijava se **ne formira iz pojedinačnih dokumenata**, nego iz evidencija:
- **KIF** — knjiga izlaznih faktura → izlazni PDV
- **KUF** — knjiga ulaznih faktura → ulazni / odbitni / neodbitni PDV
- dodatne PDV evidencije ako budu potrebne

KIF i KUF su zato poseban modul i osnova PDV-a, a ne dio PDV modula.

## Kontrola uvoznog PDV-a

Polje 20 preuzima ukupan carinski PDV iz KUF-a. Polje 25 ga već sadrži, a polje 27 se obračunava kao razlika 25 i 26 u centima. Za prijave sa uvozom koje imaju različite iznose u polju 27 i razlici 25 i 26 prikazuje se upozorenje. Knjiženje, zaključavanje, izvoz tekućeg XML-a i prenos u IRMS zahtijevaju usaglašavanje. Ranije arhivirane verzije ostaju neizmijenjene.

## PDV stope
- Definišu se **dinamički** u podešavanjima (nisu hardkodovane).
- Svaki KIF/KUF zapis ima razradu po stopama (osnovica, PDV, ukupno).

## Firma u PDV sistemu
- KIF ulazi u izlazni PDV, KUF u ulazni PDV.
- KUF mora znati koji dio ulaznog PDV-a je **odbitan**, a koji **neodbitan**.
- Fakture moraju imati **PDV period**.
- Period KIF/KUF računa određuje se po datumu knjige: KIF po `kif_date`, KUF po
  `kuf_date`. Datum fakture ne pomjera račun u drugi PDV period. Primjer: račun
  dobavljača iz maja unesen u KUF knjigu sa datumom `30.06.` ulazi u jun.

## Firma van PDV sistema
- Fakture se i dalje evidentiraju, ali se PDV ne tretira kao odbitni/izlazni za
  PDV prijavu.

## Tip prometa (`vat_transaction_type`)
- Konačna vrijednost se čuva na KIF/KUF **dokumentu** (vidi [`kif.md`](kif.md),
  [`kuf.md`](kuf.md)); PDV modul mora koristiti tu vrijednost, NE smije sam
  zaključivati uvoz/izvoz na osnovu komitenta.
- `KUF IMPORT` → posebna pozicija ulaznog PDV-a / carinski PDV.
- `KIF EXPORT` → posebna pozicija prometa izvoza, PDV 0.

## Status implementacije
- ✅ PDV stope (dinamičke) i KIF/KUF osnova sa razradom po stopama.
- ✅ `vat_transaction_type` na KIF/KUF sa automatskim predlogom (ino → IMPORT/EXPORT).
- ✅ PDV periodi po mjesecu za aktivnu firmu i poslovnu godinu.
- ✅ Ulazna i izlazna PDV evidencija iz KUF/KIF knjiga po datumu knjige.
- ✅ PDV prijava sa automatskim obračunom, ručnim korekcijama i arhivskim
  pregledom.
- ✅ Podešavanja knjiženja po firmi/godini i dinamičkim PDV stopama.
- ✅ Knjiženje prijave u zbirni `POSTED` nalog i vraćanje prijave u nacrt ako
  se povezani nalog soft-delete obriše.
- ✅ XML izvoz `PR_PDV_2025` preko `/api/pdv/xml`.
- ✅ Kontrole neproknjiženih KIF/KUF računa i poređenje evidencije sa glavnom
  knjigom po kontima PDV šeme.
- ✅ Zaključavanje i kontrolisano otključavanje sa nepromjenjivim verzijama, auditom i DB zaštitom.
- ⛔ Završni ručni QA XML-a na IRMS portalu ostaje otvoren.

## Sljedeći koraci
Vidi [`NEXT_STEPS.md`](../../NEXT_STEPS.md): štampa prijave i ručni QA XML upload-a na IRMS portalu. Tok knjiženja i zaključavanja pokriven je izolovanim DB testovima.

---

# Implementirani PDV modul i preostali ciljevi

## PDV period
Period ima firmu, poslovnu godinu, mjesec, datum od, datum do, status, polja za
datum/korisnika predaje i zaključavanja i napomenu.

Model podržava statuse `OPEN`, `READY`, `SUBMITTED`, `LOCKED` i `REOPENED`;
tok koristi OPEN/LOCKED/REOPENED. Predaja se evidentira isključivo kroz Rokove; zaključavanje nije oznaka predaje.

U UI se ne bira firma/godina na PDV ekranima jer to već dolazi iz globalnog
konteksta u gornjoj traci. Na PDV ekranima se bira samo **mjesec / PDV period**.

## Meni PDV modula
- **PDV pregled** — lista mjeseci iz aktivne poslovne godine, status perioda i
  zbirni iznosi (izlazni PDV, ulazni PDV, odbitni, neodbitni, obaveza/kredit).
- **Ulazni PDV** — dokazna evidencija svih KUF računa koji ulaze u izabrani
  period po `kuf_date`.
- **Izlazni PDV** — dokazna evidencija svih KIF računa koji ulaze u izabrani
  period po `kif_date`.
- **PDV prijava** — forma kao na IRMS portalu, automatski popunjena iz KIF/KUF,
  ali ručno izmjenjiva uz čuvanje razlike i razloga.
- **Kontrole** — provjere prije predaje/zaključavanja i knjiženja.
- **Arhiva** — predate/zaključane prijave, štampa/XML/snapshot.
- **Podešavanja** — vrsta naloga i konta za knjiženje PDV prijave.

## Ulazni PDV (iz KUF-a)
Razlikovati: ukupni ulazni PDV, odbitni PDV, neodbitni PDV, carinski PDV iz uvoza.

Stranica **Ulazni PDV** prikazuje račune iz KUF-a za izabrani mjesec:
KUF knjiga, `kuf_date`, broj računa, dobavljač, tip prometa, osnovica, ulazni
PDV, odbitni/neodbitni PDV, carinski/JCI podaci za uvoz i link na KUF račun.

## Izlazni PDV (iz KIF-a)
Razlikovati: domaći izlazni PDV, izvoz, oslobođeni promet, promet van PDV-a.

Stranica **Izlazni PDV** prikazuje račune iz KIF-a za izabrani mjesec:
KIF knjiga, `kif_date`, broj računa, kupac, tip prometa, osnovica, izlazni PDV i
link na KIF račun.

## PDV prijava / obračun
```text
PDV za uplatu = izlazni PDV - odbitni ulazni PDV
```
Pozitivno → obaveza za uplatu; negativno → pretplata / poreski kredit.

Stranica **PDV prijava** prati obrazac IRMS/poreskog portala:
- bira se samo mjesec, firma/godina dolaze iz globalnog konteksta;
- redovi prijave imaju redni broj, opis, izlazni PDV i/ili ulazni PDV kolonu;
- sistem automatski puni vrijednosti iz KIF/KUF evidencija;
- korisnik može ručno izmijeniti polja; forma automatski preračunava PDV po
  stopama i zbirne redove;
- ako korisnik u red oporezivog prometa po 21% unese bruto iznos `1210,00`,
  red izlaznog PDV-a po 21% se popunjava sa `210,00`;
- redovi 24 i 25 sabiraju izlazni/ulazni PDV, red 27 računa odbitni PDV, a
  redovi 28/29 se popunjavaju obostrano isključivo: ili PDV za uplatu ili PDV
  kredit;
- implementirane akcije: **Osvježi iz KIF/KUF**, **Sačuvaj nacrt**,
  **XML izvoz** i **Proknjiži**;
- **Zaključaj PDV period**, admin-only **Otključaj PDV period** i **Vrati prijavu u pripremu** dostupni su na istoj stranici. Predaja se označava u Rokovima.

`XML izvoz` nije posebna osnovna stranica u MVP-u; to je akcija na PDV prijavi
i u arhivi već napravljenih prijava. Export generiše XML format
`PR_PDV_2025` po uzorku `zadaci/pdv izvoz.xml`, sa elementima
`BezTransakcija`, `Iznos10`-`Iznos29` i `ZahtjevamPovracaj`.

## Knjiženje PDV prijave

### Šema CG 2027

Vrsta naloga PDV na posljednji dan mjeseca zatvara promet evidentiran za taj mjesec. Obaveza iz polja 28 knjiži se na 4790 potražno, a kredit iz polja 29 na 4790 dugovno. Raniji saldo i uplate preko izvoda ne mijenjaju iznos prijave. Isti konto može se izabrati za obavezu i kredit. Ta konta se ne mogu koristiti za PDV iz evidencija.

| Izvor | 21% | 15% | 7% | Zatvaranje |
|---|---|---|---|---|
| KIF i pazar | 4700 | 4711 | 4710 | D |
| Primljeni avansi | 4720 | 4731 | 4730 | D |
| Oporezivi manjak i otpis | 4740 | 4751 | 4750 | D |
| KUF dobavljači | 2700 | 2711 | 2710 | P |
| Dati avansi | 2720 | 2731 | 2730 | P |
| Uvoz | 2740 | 2751 | 2750 | P |

Za dati avans u posebnoj vrsti KUF-a treba podesiti odgovarajuća PDV konta po stopama. Veza stavke proknjiženog naloga sa računom određuje na koje konto ide odbitni dio iz KUF-a. Iznos se u polje 19 uključuje jednom. Ako je za 86 € ulaznog PDV-a neodbitni dio 1 €, uz nulti izlazni PDV zatvara se 85 € i knjiži 85 € dugovno na 4790.

Polja 21 i 22 se dopunjavaju ručno. Za polje 21 isti se iznos prikazuje na obje strane i sabira u poljima 24 i 25. Prije knjiženja potrebna su podešena konta i odgovarajući proknjiženi iznosi. Bez prometa ta podešavanja nijesu obavezna. Izostavljen ili neusklađen iznos prijavljuje se kroz PDV → Kontrole.

### Tok knjiženja

Svaka PDV prijava se nakon pripreme izvozi u XML i knjiži u nalog. Cilj
knjiženja je da kartice tekućih PDV konta na kraju mjeseca dođu na nulu
prebacivanjem salda na obavezu ili potraživanje/kredit PDV-a.

Podešavanja PDV-a za aktivnu firmu/godinu imaju:
- vrstu naloga na koju se knjiži PDV prijava;
- šemu knjiženja po stavkama kao kod KIF/KUF: za svaku stavku bira se smjer
  **Duguje/Potražuje** i konto;
- stavke šeme za izlazni i ulazni PDV se generišu iz aktivnih `pdv_stope`
  (npr. izlazni PDV 21%, ulazni PDV 21%, itd.), stope se ne hardkodiraju;
- posebne stavke šeme: carinski PDV, paušalni PDV, obaveza za PDV i
  potraživanje / PDV kredit;
- izbor konta prikazuje cijeli spojeni kontni plan firme (globalni kontni plan
  plus firmine izmjene); ako se izabere globalni konto koji firma još nema kao
  `firma_konta`, pri čuvanju se kreira firmi link na taj konto;
- pravilo opisa naloga.

Knjiženje ne koristi samo zbirni red prijave za ulazni PDV. Za razbijanje po
kontima koristi KUF/KIF poresku razradu (`*_entry_tax_lines`) po stopama, tako
da se npr. ukupan ulazni PDV razdvaja na konta po 21%, 15%, 7% ili drugim
aktivnim stopama iz baze.

Prijava pamti `journal_id` kada je proknjižena. Ponovno knjiženje nije dozvoljeno
bez posebnog toka storniranja/ponovnog knjiženja.

Ako se nalog PDV prijave soft-delete obriše, prijava se vraća u nacrt i veza na
nalog se čisti. PDV prikazi ne smiju smatrati prijavu proknjiženom ako je
povezani nalog obrisan.

## Kontrole
Trenutno su implementirane kontrole koje:

- upozoravaju na KIF/KUF račune u periodu koji nisu proknjiženi ili su
  rasknjiženi (`posting_status != POSTED` ili bez aktivnog `journal_id`);
- porede ulazni/izlazni PDV iz KIF/KUF evidencije sa `POSTED` glavnom knjigom
  po kontima iz PDV šeme, uključujući nulte KIF/KUF iznose; konta obaveze/kredita
  i closing nalozi `PDV_RETURN` izuzeti su iz ovog poređenja.

Knjiženje i zaključavanje ponavljaju kontrole pod transakcionim zaključavanjem godine: PDV obveznik, knjiženi računi i aktivni nalozi, računi bez knjige, promijenjeni izvori, izvoz sa PDV-om, uvoz bez JCI, validna konta i balans, slaganje evidencije sa glavnom knjigom i naloga sa prijavom. Detaljna validacija poreske razrade ostaje u unosu KIF/KUF.

## Zaključavanje i kontrolisano otključavanje — 2026-10-07
- Zaključavanje zahtijeva `pdv/update`, potvrdu i uspješne kontrole. Prijava sa iznosima mora imati odgovarajući POSTED nalog; nulta prijava ne pravi prazan nalog.
- DB okidači štite knjige, račune, poreske stavke, prijavu i povezane naloge, uključujući pomjeranje iz/u period. Svi ovi pisci i zaključavanje koriste isti lock poslovne godine.
- Zaključan je PDV, ne cijeli računovodstveni mjesec: nepovezani nalozi i statusi plaćanja računa ostaju dostupni. Plaćanje na kontu PDV obaveze/kredita je dozvoljeno; konta ulaznog/izlaznog PDV-a su zaštićena.
- Pri zaključavanju `pdv_verzije` čuva prijavu, izvorne evidencije i nalog. Verzije imaju pregled i XML; izmjena/brisanje je blokirano osim u potvrđenom trajnom brisanju firme.
- Samo administrator agencije može otključati, uz razlog i potvrdu. U istoj transakciji stari PDV nalog postaje DELETED, prijava DRAFT, period REOPENED, uz audit. Zaključana godina blokira otključavanje.
- Proknjižena prijava se može vratiti u pripremu i prije zaključavanja, uz isti kontrolisani tok i čuvanje verzije. Poslije ispravki obavezno osvježavanje, ponovno knjiženje i zaključavanje.
- Osvježavanje uklanja ručne korekcije; ručna korekcija traži razlog, a zbirovi se računaju na serveru.
- Rokovi čuvaju prvobitnu potvrdu predaje. Ako se period naknadno otključa, prikazuju upozorenje da treba provjeriti predatu prijavu; ne brišu datum ni korisnika predaje.
- Migracije: `20261007120000_pdv_period_lock`, `20261007123000_pdv_lock_integrity`, `20261007124500_pdv_account_guard`. Testovi: `check-pdv-periods.cjs` i `check-pdv-concurrency.cjs`.

## Ručne korekcije
Svaki red prijave čuva sistemsku vrijednost, opcionu ručnu vrijednost i razlog
korekcije. Zbirni redovi se ponovo računaju iz efektivnih vrijednosti obrasca.

## Ne raditi u prvoj verziji
Automatsku predaju portalu, elektronsko potpisivanje, kompleksan XML, fiskalizaciju.

## Primljeni avansi i konačni račun

KIF je izvor iznosa prijave. Program koristi povezana dokumenta za provjeru
kupca, iznosa i veze sa avansom te za izbor konta pri zatvaranju PDV-a.
Konačni račun i pripadajuće umanjenje moraju biti u KIF-u istog perioda.
Izvorni avans može biti u istom periodu ili ranije. Ako nedostaje dokument,
otvoriti PDV → Kontrole, provjeriti KIF i osvježiti prijavu prije izvoza.

Za januarski avans od 242 € prijava prikazuje 42 € izlaznog PDV-a.
U februaru konačna faktura od 363 € nosi 63 € PDV-a, a umanjenje od −242 €
nosi −42 €. U polju 16 ostaje 21 €. Nalog februarske prijave zatvara
63 € na 4700 i −42 € na izvornom kontu 4720. Za djelimično korišćenje
uzima se potvrđena poreska razrada iskorišćenog dijela.
