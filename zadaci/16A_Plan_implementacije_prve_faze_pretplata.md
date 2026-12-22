# SUMMA — Plan implementacije prve faze pretplata i licenci

**Svih 12 koraka završeno je lokalno 22.12.2026.** Lokalno su provjereni [baza](#01-dopuna-baze-podataka), [centralna provjera](#02-centralna-provjera-pristupa), [paketi](#03-paketi-i-cjenovnik), [pretplata agencije](#04-pretplata-agencije-i-gratis), [fiskalne licence](#05-office-i-pojedinačne-pos-kase), [režim „Samo pregled“](#06-istek-i-režim-samo-pregled), [limiti firmi i korisnika](#07-limiti-firmi-i-korisnika), [dostupnost modula](#08-dostupnost-modula), [automatizacije i kvote](#09-automatizacije-i-kvote), [pregled isteka](#10-pregled-pretplata-i-isteka) i [obavještenja](#11-obavještenja-u-programu). [Kontrole su uključene na localhostu](#12-testiranje-i-puštanje-u-rad). Produkcijski server nije mijenjan.

[Poslovna specifikacija modula 16](16_Pretplate_Paketi_i_Naplata.md) · [GRATIS](16_Pretplate_Paketi_i_Naplata.md#gratis-u-prvoj-fazi) · [Provjere prve faze](16_Pretplate_Paketi_i_Naplata.md#121-provjere-prve-faze) · [Projektna pravila](../AGENTS.md)

## Cilj i način rada

Platformski admin ugovara paket i pojedinačne uslove, ručno izdaje račun, provjerava uplatu i produžava uslugu. Program automatski ograničava samo uslugu kojoj je istekao odobreni period. Ovlašćeni korisnici zadržavaju pregled, štampu i izvoz postojećih podataka. Aktivna prodaja preko OFFICE-a ili POS-a nastavlja se i kada knjigovodstvo istekne.

Raditi redom, po jedan korak. Kućicu označiti tek nakon provjere rezultata. Uz završeni korak u ovom dokumentu dopisati datum, obavljene provjere i eventualna preostala ograničenja. Poslije svake cjeline provjeriti da ranije funkcije i dalje rade. Nazivi novih tabela, pomoćnih fajlova i putanja ekrana su prijedlozi za implementaciju.

| Cjelina | Korak | Prioritet | Složenost |
|---|---|---|---|
| A · Osnova | [01. Dopuna baze podataka](#01-dopuna-baze-podataka) | Obavezno | Srednja |
| A · Osnova | [02. Centralna provjera pristupa](#02-centralna-provjera-pristupa) | Obavezno | Veća |
| B · Administracija | [03. Paketi i cjenovnik](#03-paketi-i-cjenovnik) | Obavezno | Srednja |
| B · Administracija | [04. Pretplata agencije i GRATIS](#04-pretplata-agencije-i-gratis) | Obavezno | Srednja |
| C · Fiskalne licence | [05. OFFICE i pojedinačne POS kase](#05-office-i-pojedinačne-pos-kase) | Obavezno | Veća |
| D · Zaštita pristupa | [06. Istek i režim „Samo pregled“](#06-istek-i-režim-samo-pregled) | Obavezno | Velika |
| E · Limiti i prava | [07. Limiti firmi i korisnika](#07-limiti-firmi-i-korisnika) | Visok | Srednja |
| E · Limiti i prava | [08. Dostupnost modula](#08-dostupnost-modula) | Visok | Srednja |
| E · Limiti i prava | [09. Automatizacije i kvote](#09-automatizacije-i-kvote) | Visok | Veća |
| F · Završetak | [10. Pregled pretplata i isteka](#10-pregled-pretplata-i-isteka) | Visok | Srednja |
| F · Završetak | [11. Obavještenja u programu](#11-obavještenja-u-programu) | Redovan | Manja |
| F · Završetak | [12. Testiranje i puštanje u rad](#12-testiranje-i-puštanje-u-rad) | Obavezno | Velika |

**Redosljed uključivanja.** Provjere pristupa prvo razviti i ispitati na testnim podacima. Uključivanje ograničenja za postojeće korisnike predviđeno je u koraku 12, nakon provjere njihovih početnih uslova i nezavisnosti fiskalne prodaje.

## 01. Dopuna baze podataka

**Završeno lokalno 21.12.2026.** [Dopuna šeme](../prisma/schema.prisma#L595) i [migracija koraka 01](../prisma/migrations/20261221153000_pretplate_faza1_osnova/migration.sql) proširuju [izvornu tabelu](../prisma/migrations/20260611011000_modul_01_prava_pretplate_audit/migration.sql#L45). [Ugovor agencije sa njenom firmom](../src/app/agencija/actions.ts#L1056) ostaje zasebna evidencija.

- [x] Na kopiji baze utvrditi koje agencije imaju pretplatu, koje nemaju zapis i postoje li periodi koji se preklapaju. Popisati direktne fiskalne klijente, povezane firme i kase. Sačuvati postojeće cijene, prava i fiskalna podešavanja.
- [x] Nadograditi `agencija_pretplate`. Povezati paket sa katalogom i sačuvati ranije ugovorene vrijednosti. Dodati vrstu pretplate, obračunski period, redovnu i ugovorenu cijenu, unos sa PDV-om ili bez njega i ručno ograničenje pristupa.
- [x] Omogućiti izostanak datuma isteka za trajni GRATIS. Za ostale vrste provjeriti oba datuma i njihov redosljed. Spriječiti istovremeno važenje suprotnih uslova za istu uslugu.
- [x] Razdvojiti ugovorenu cijenu, iznos za naplatu, ograničenu kvotu, neograničenu kvotu i isključenu uslugu. Podržati novčane iznose u centima prema projektnim pravilima.
- [x] Definisati veze agencije, firme, poslovne jedinice, kase i platioca. Sačuvati prethodne periode i uslove kada se promijene cijena, paket ili platilac.
- [x] Za promjene koristiti [postojeći audit](../src/lib/audit.ts#L27) u istoj transakciji. Evidentirati izvršioca, vrijeme, datum primjene, pogođenu uslugu, prethodne i nove vrijednosti i napomenu.
- [x] Uskladiti ručno pisanu SQL migraciju, Prisma šemu i [trajno brisanje testne firme](../src/lib/company-purge.ts). Provjeriti i posredno povezane tabele bez `firma_id`, strane ključeve i redosljed brisanja.
- [x] Pregledati [prenos firme](../src/lib/company-agency-transfer.ts#L6). Postojeći postupak automatski mijenja agenciju u tabelama sa `firma_id` i `agencija_id`. Posebno zaštititi istorijske podatke o platiocu i važenje licenci.

| Dodata tabela | Šta čuva |
|---|---|
| `pretplata_paketi` | Naziv, status i početne cijene paketa |
| `pretplata_paket_stavke` | Module, dodatke, automatizacije, cijene i kvote paketa |
| `agencija_pretplata_stavke` | Ugovorene izuzetke po agenciji i firmi, periode i GRATIS za dodatke |
| `firma_office_licence` | OFFICE licencu firme, period, cijenu, status i platioca |
| `pos_licence` | Licencu pojedinačne kase, period, cijenu, status i platioca |

**Rezultat provjere.** Prije migracije lokalno je postojala jedna agencija bez pretplate, devet firmi, tri fiskalne veze, bez direktnih fiskalnih klijenata i kasa. Nije bilo preklapanja. Provjereni su obnova kopije iz rezervnog snimka i prenos simuliranog starog zapisa bez dodjeljivanja cijene ili prava. Kontrolni zbirovi postojećih podataka, prava, ugovora i fiskalnih veza ostali su isti. Nema novih zaduženja ili dodijeljenih licenci.

[Test sa poništavanjem transakcije](../scripts/check-subscriptions-db.cjs) provjerava periode, GRATIS, kvote, platioca, izolaciju, audit, prenos i brisanje testne firme sa dvije kase. Pokretati ga samo uz `DATABASE_URL` lokalne testne kopije sa oznakom `_test` ili `_check` u nazivu baze. Provjereni su Prisma klijent, tipovi, ciljani ESLint, 97 direktno povezanih tabela, strani ključevi i pokretanje razvojnog servera.

**Granica koraka.** Nema novih pravila pristupa. Stare pretplate bez veze sa katalogom zahtijevaju potvrdu uslova pri prvoj izmjeni. Prije uključivanja ograničenja posebno usaglasiti stvarne ugovore, uključujući agencije bez pretplate. Produkcijska migracija nije pokrenuta.

## 02. Centralna provjera pristupa

**Polazno stanje.** [Prijava](../src/app/actions.ts#L83) i [provjera sesije](../src/lib/auth.ts#L84) blokiraju korisnike neaktivne agencije. [Korisnička prava](../src/lib/permissions.ts#L61) provjeravaju ulogu i firmu. [Radni kontekst](../src/lib/work-context.ts) daje izbor firme i godine. Fiskalni portal ima [posebne dozvole](../src/lib/direct-portal.ts#L40).

- [x] U `subscription-policy.ts` objediniti pravila datuma, isteka, probnog rada, GRATIS-a i ručnog ograničenja. Koristiti poslovni datum u zoni `Europe/Podgorica` po uzoru na [postojeću funkciju](../src/lib/direct-portal-policy.ts#L153).
- [x] U `subscription-access.ts` utvrditi kojoj usluzi pripada tražena radnja i vratiti dozvolu ili razlog ograničenja. Za kvote predvidjeti `subscription-limits.ts`, a za OFFICE i POS `fiscal-license-access.ts`.
- [x] Provjeriti identitet, dodjelu firme, uslugu, paket ili licencu, modul, akciju i postojeća poslovna zaključavanja. Primijeniti komercijalna ograničenja i na administratora agencije. Administracija pretplate sama po sebi ne daje uvid u poslovne podatke.
- [x] Važenje izračunati pri zahtjevu i ponovo provjeriti pri osjetljivom upisu. Izbjeći oslanjanje na status upisan prilikom prijave ili na izvršenje ponoćnog posla.
- [x] Razlikovati agenciju bez evidentiranih početnih uslova od istekle pretplate. Prije uključivanja obaveznih provjera uskladiti postojeće naloge u koracima 01 i 12.
- [x] Pripremiti testove za početak važenja, posljednji dan, ponoć, ručno ograničenje, trajni GRATIS i obnovu u otvorenoj sesiji.

| Stanje knjigovodstva | Prijava i pregled | Poslovne izmjene |
|---|---|---|
| Aktivna redovna, probna ili GRATIS pretplata | Da | Prema dodijeljenim pravima |
| Istek bez nastavka ili ručno „Samo pregled“ | Da, uz štampu i izvoz | Blokirane |
| Administrativno deaktivirana agencija | Blokirana prijava korisnika te agencije | Blokirane |

**Provjera završetka.** Agencija radi do 31. januara uključivo. Od 1. februara u 00:00 poslovni upis je odbijen i u postojećoj sesiji. Aktivna OFFICE licenca ostaje važeća. Produženje vraća ugovorena prava bez promjene zaključavanja godine ili PDV perioda.

**Završeno lokalno 21.12.2026.** [Centralna provjera](../src/lib/subscription-access.ts) vraća uslugu, dozvolu i razlog. Server sastavlja zahtjev iz radnje i pogođenih zapisa. Za pregled koristi `view`, a za izvoz i štampu odgovarajuće postojeće pravo. Za upis dokumenata prosleđuje firmu, godinu i sve pogođene datume, uključujući stari i novi period. `requireSubscriptionWrite` u transakciji ponovo provjerava sesiju, dodjelu, prava, važenje i zaključavanja. Posebne provjere dokumenta ostaju u njegovom servisu.

[Pravila perioda](../src/lib/subscription-policy.ts) razlikuju nepotvrđene uslove (`UNCONFIGURED`), budući početak, istek i ručno ograničenje. Bez potvrđenih uslova centralna provjera dozvoljava ovlašćeno čitanje i odbija upis. Za knjigovodstvo se čitaju ugovorene stavke, prvo za firmu pa za agenciju. Podrazumijeva se zajedničko jezgro iz odjeljka 3.1, a robno i kalkulacije traže stavku `ROBNO`. Pri kasnijoj dodjeli paketa potrebno je sačuvati odstupanja od jezgra na pretplati. [OFFICE i POS](../src/lib/fiscal-license-access.ts) čitaju svoje licence i tehničku spremnost. [Provjera kvota](../src/lib/subscription-limits.ts) pripremljena je za kasniju primjenu kod povećanja potrošnje.

**Provjere.** Prošli su `node --test tests/subscription-policy.test.cjs`, `npm run test:portal`, TypeScript i ciljani ESLint. [Test pristupa](../scripts/check-subscription-access.cjs) pokreće se komandom `node --test scripts/check-subscription-access.cjs` uz `DATABASE_URL` lokalne testne baze sa oznakom `_test` ili `_check`. Na privremenoj kopiji šeme sa izmišljenim podacima provjereni su ponoć 1. februara, obnova u istoj sesiji, prava i opoziv, ručno ograničenje, zaključavanja, OFFICE i dvije kase. Test poništava transakciju.

**Granica koraka.** Postojeće rute i pozadinski poslovi još ne pozivaju novu provjeru. Početne uslove postojećih naloga treba usaglasiti prije uključivanja u koraku 12. Potpuna deaktivacija agencije i dalje prekida pristup po postojećem pravilu prijave. Zaštita pristupa kod deaktivacije definisana je u koraku 05.

## 03. Paketi i cjenovnik

Proširiti [administratorski meni](../src/app/admin/layout.tsx) grupom **Pretplate**. Predvidjeti pregled, pakete i cijene, agencije, OFFICE, POS i istoriju promjena.

- [x] Omogućiti kreiranje, uređivanje i povlačenje paketa iz ponude za nove klijente. Podržati pojedinačni ENTERPRISE ugovor.
- [x] Postaviti [usvojeni početni cjenovnik](16_Pretplate_Paketi_i_Naplata.md#32-usvojeni-početni-cjenovnik-paketa) i omogućiti izmjenu mjesečnih i godišnjih cijena, uključenih modula, automatizacija, kvota i doplata.
- [x] Prikazati koje agencije koriste paket i koje imaju izuzetke. Pri dodjeli sačuvati ugovorene uslove. Promjena kataloga ne prepisuje postojeće ugovore.
- [x] Omogućiti vraćanje pojedine stavke na vrijednost iz paketa uz pregled promjene prije potvrde.

| Početna vrijednost | START | PRO | PREMIUM |
|---|---:|---:|---:|
| Mjesečno bez PDV-a | 29 € | 69 € | 149 € |
| Godišnje bez PDV-a | 290 € | 690 € | 1.490 € |
| Aktivne firme | 10 | 40 | 100 |
| Aktivni korisnici agencije | 2 | 5 | 15 |
| Uključene firme za noćni SEP | 0 | 15 | 100 |
| Automatski izvodi, prijem dokumentacije i OneDrive | Doplata | Uključeno | Uključeno |
| Robno poslovanje po firmi | Doplata | Doplata | Doplata |

**Provjera završetka.** Nakon promjene kataloške cijene PRO sa 69 € na 79 €, postojeće agencije zadržavaju ranije ugovorene cijene i kvote. Nova ponuda koristi 79 €.

**Završeno lokalno 21.12.2026.** U meniju **Admin → Pretplate** dostupan je [panel za pakete, agencije i izuzetke i istoriju promjena](../src/app/admin/pretplate/page.tsx). Pristup stranici i svim akcijama ograničen je na platformskog admina. [Migracija cjenovnika](../prisma/migrations/20261221155000_pretplate_cjenovnik/migration.sql) uvodi datum primjene i vezu pojedinačne ponude sa agencijom. Važeća verzija određuje se po šifri i poslovnom datumu u Podgorici. Povlačenje važi za izabranu verziju. Ranija cijena se ne aktivira ponovo, a zakazane verzije ostaju zasebne.

**Početne vrijednosti.** Lokalno su dodati START, PRO i PREMIUM, po 25 stavki i ukupno 78 zapisa u auditu. Na praznoj instalaciji dugme „Dodaj početne pakete“ dodaje samo šifre koje nedostaju. [Početni cjenovnik](../src/lib/subscription-catalog.ts) koristi iznose bez PDV-a. Način unosa može se promijeniti po paketu i pojedinačnoj stavci. Prazan limit je neograničen. Prazna godišnja doplata zadržava mjesečnu tarifu. ENTERPRISE je ponuda za jednu agenciju bez unaprijed određene cijene.

**Ugovoreni uslovi.** [Servis kataloga](../src/lib/subscription-catalog-service.ts) priprema cijenu, način unosa PDV-a, limite i stavke za snimanje uz ugovor. Uključene stavke čuvaju jediničnu tarifu uz nulti ugovoreni iznos za uključeno korišćenje. Pri dodjeli u koraku 04 koristiti `prepareCatalogAssignment` i snimiti sve stavke unutar iste transakcije sa pretplatom. Pregled razlika poredi ugovor sa današnjom ponudom. Vraćanje jedne stavke zahtijeva prethodni prikaz vrijednosti i potvrdu. Ako su se podaci promijenili, potvrda se odbija.

**Provjera rezultata.** Na privremenoj lokalnoj bazi [test kataloga](../scripts/check-subscription-catalog.cjs) potvrdio je da promjena PRO ponude sa 69 € na 79 € ne mijenja stari ugovor od 69 €, 40 firmi i 15 SEP mjesta. Poslije potvrde samo SEP kvote ona je povećana na 20, a cijena i limit firmi ostali su isti. Provjereni su i datum buduće cijene, povlačenje, ENTERPRISE, audit i zastarjela potvrda. Test pokretati na lokalnoj testnoj bazi sa praznim katalogom, uz `DATABASE_URL` sa oznakom `_test` ili `_check`. U Chromeu su provjereni prijava, pregled, izmjena PRO cijene, pojedinačna ponuda i istorija. Prošli su testovi koraka 01 i 02, provjera brisanja firme, Prisma, TypeScript i ciljani ESLint. Server je restartovan.

**Granica koraka.** Nijedna agencija nije dobila pretplatu. Aktivacija, produženje i GRATIS su u koraku 04, licence u 05, zbirni pregled isteka u 10. Primjena ograničenja i produkcijsko puštanje ostaju za kasnije.

## 04. Pretplata agencije i GRATIS

Proširiti [listu agencija](../src/app/admin/agencije/page.tsx) dugmetom „Pretplata“. Zadržati postojeću [aktivaciju i deaktivaciju](../src/app/admin/actions.ts#L68) kao zasebnu administrativnu radnju.

- [x] Prikazati paket, vrstu, status, početak, posljednji dan ili „Trajno“, period, redovnu cijenu, ugovorenu cijenu, iznos za naplatu i internu napomenu.
- [x] Uporedo prikazati početne uslove paketa, posebne uslove agencije i iskorišćene kvote. Omogućiti pojedinačnu izmjenu svake stavke.
- [x] Dodati akcije „Aktiviraj“, „Produži mjesec“, „Produži godinu“, „Promijeni datum“, „Dodijeli GRATIS“ i „Samo pregled“. Prije potvrde prikazati prethodni i novi datum. Provjeriti kraj mjeseca i prestupnu godinu.
- [x] Omogućiti ručno odobravanje [probnog rada agencije](16_Pretplate_Paketi_i_Naplata.md#34-probni-period-za-agencije). Početne vrijednosti su 30 dana, pet stvarnih firmi, tri korisnika i četiri automatizacije na jednoj odabranoj firmi. Admin ih može promijeniti.
- [x] Omogućiti privremeni i trajni GRATIS za paket, dodatnu firmu, korisnika, modul, automatizaciju, OFFICE ili izabranu kasu. Evidentirati dodjelu, produženje, ukidanje i prelazak sa redovne pretplate na GRATIS i obrnuto.
- [x] Prikazati iznos od 0 € uz zadržavanje redovne cijene. Za odobreni period nema fakturisanja, duga ni opomena. Po isteku privremenog GRATIS-a bez nastavka ograničiti samo tu uslugu. Trajni GRATIS nema automatski istek.
- [x] Ograničiti izmjene komercijalnih uslova na platformskog admina. Prikazati istoriju sa datumom primjene svake odluke.

**Provjera završetka.** Jedna PRO agencija ima 55 €, 60 firmi i osam korisnika. Druga zadržava 69 €, 40 firmi i pet korisnika. Treća koristi PREMIUM uz trajni GRATIS, bez naplate i roka obnove. Cijene njenih klijenata ostaju nepromijenjene.

**Završeno lokalno 21.12.2026.** Otvoriti **Admin → Agencije → Pretplata**. [Kartica agencije](../src/app/admin/pretplate/%5BagencijaId%5D/page.tsx) prikazuje uslove, periode, kvote, posebne stavke i istoriju. Platformski admin pregleda promjenu prije potvrde. [Serverska akcija](../src/app/admin/pretplate/%5BagencijaId%5D/actions.ts) ponovo provjerava ulogu i stanje podataka. [Servis](../src/lib/agency-subscription.ts) snima ugovorene vrijednosti i stavke u istoj transakciji. Raniji period se zaključi dan ranije ili poništi kod zamjene istog dana, uz trag u auditu. Administrativna deaktivacija agencije ostaje odvojena od opcije „Samo pregled“.

**Radno pravilo obnove.** [Računanje datuma](../src/lib/agency-subscription-policy.ts) koristi poslovni dan u Podgorici. Aktivnoj pretplati pomjera se posljednji dan za mjesec ili godinu. Kraj mjeseca ostaje kraj mjeseca. Ako odgovarajući dan ne postoji, koristi se posljednji dan ciljnog mjeseca. Nakon isteka novi period počinje danas, bez popunjavanja pauze. Primjer je obnova 5. februara do 4. marta uključivo. Administrator može zadati drugi posljednji dan. Ručno ograničenje ostaje na snazi do posebnog ukidanja.

**Probni rad i GRATIS.** Ručna proba predlaže 30 dana, pet firmi, tri korisnika, robno i četiri automatizacije na odabranoj firmi. Ako još nema aktivnih firmi, automatizacije se dodjeljuju naknadno. Provjerava se prethodni probni rad agencije i podudaranje PIB-a ili emaila administratora. Ponovljena proba traži razlog. Moguće je produženje za 7, 15 ili 30 dana i promjena datuma. Privremeni i trajni GRATIS zadržavaju redovnu cijenu i prikazuju nulu za naplatu. [Oznaka trajanja stavke](../prisma/migrations/20261221161500_pretplata_trajanje_stavke/migration.sql) razdvaja stavke preuzete iz paketa od pojedinačno ugovorenih rokova. Kod postojećih OFFICE i POS licenci dostupna je samo promjena između redovnog i besplatnog korišćenja uz očuvanje cijena, platioca i tehničkih veza.

**Kvote i granice.** Prikaz stvarnih firmi koristi aktivan status, brisanje i datum prestanka vođenja knjiga. Broje se aktivni administratori i radnici agencije. Za automatizacije prikazuje se broj firmi sa odobrenom uslugom i aktivnim podešavanjem, za OneDrive prema povezanim folderima. Kontrola novih aktivacija i rad automatizacija dolaze u kasnijim koracima. Nema automatskog početka probe, naplate, aktivacije pristupnih ograničenja, novih fiskalnih licenci ni upravljanja kasama.

**Provjere.** [Test koraka 04](../scripts/check-agency-subscription.cjs) koristi samo lokalnu bazu sa oznakom `_test` ili `_check` i poništava testnu transakciju. Potvrđeni su primjeri PRO 55 €/60/8, PRO 69 €/40/5 i trajni PREMIUM GRATIS, istorija cijena, nezavisni rokovi, izolacija, proba, obnova, prestupna godina, zastarjela potvrda i nezavisne licence. Prošlo je 12 testova pretplata, dodatni test prenosa i brisanja, provjera 97 tabela, TypeScript, ciljani ESLint i Prisma. U izdvojenom Chrome testu provjeren je put kroz listu agencija do potvrde izmjena. Glavni lokalni server je restartovan. Na razvojnoj bazi nije dodijeljena nijedna pretplata niti licenca.

## 05. OFFICE i pojedinačne POS kase

**Polazno stanje.** [Fiskalna veza firme](../prisma/schema.prisma#L417) ima zajedničku suspenziju. [POS kasa](../prisma/schema.prisma#L2324) ima svoj identitet i tehnički status. [Administracija fiskalizacije](../src/app/admin/fiskalizacija/actions.ts) i [prava fiskalnih korisnika](../src/lib/platform-fiscal-access-policy.ts) već postoje.

### Licence i više kasa

- [x] Dodati karticu OFFICE licence po firmi i karticu za svaku POS kasu unutar poslovne jedinice. Prikazati cijenu, platioca, početak, posljednji dan ili „Trajno“, vrstu, status i napomenu.
- [x] Omogućiti pojedinačnu aktivaciju, produženje, ograničenje, dogovorenu sezonsku licencu i GRATIS. Firma može plaćati direktno ili agencija za nju. Platilac se ugovara po usluzi i periodu. Promjena platioca ne daje korisnička prava.
- [x] Primijeniti [redovne cijene OFFICE-a i POS-a](16_Pretplate_Paketi_i_Naplata.md#73-redovne-cijene-office-i-pos-licenci) kao početnu ponudu uz pojedinačne izmjene. Stvarna fiskalizacija nema automatski probni period.
- [x] Proširiti [podešavanje POS-a](../src/lib/platform-pos-setup.ts#L38) koje pri kreiranju koristi fiksnu šifru `KASA-1`. Omogućiti drugu i svaku narednu kasu, jedinstvenu šifru u firmi, naziv, poslovnu jedinicu, fiskalni uređaj i izbor aktivne kase za prodaju.
- [x] Posebno provjeriti direktne fiskalne klijente bez knjigovodstvene agencije i klijente povezane sa agencijom. Za istek knjigovodstva ne mijenjati `Agencija.aktivan`. Za istek samo jedne licence ne koristiti zajedničku suspenziju fiskalne veze.
- [x] Na isteku OFFICE-a blokirati nove OFFICE račune. Na isteku kase blokirati novu prodaju na toj kasi. Za ranije dokumente zadržati pregled, izvoz i ponovnu štampu. Sačuvati tehničke i fiskalne provjere i za GRATIS.

### Prodaja dok knjigovodstvo čeka obnovu

Polazne tačke su [OFFICE servis](../src/lib/outgoing-invoice-service.ts#L1324), [POS prodaja](../src/lib/pos-sale-service.ts#L710), [obrada bezgotovinske POS prodaje](../src/lib/pos-transfer-accounting.ts) i režim `FISCAL_ONLY` na portalima za [fakture](../src/app/portal/fakture/actions.ts) i [POS](../src/app/portal/pos/actions.ts).

- [x] Razdvojiti izdavanje i čuvanje fiskalnog računa od naknadnog računovodstvenog upisa. Kada knjigovodstvo istekne, sačuvati prodaju i evidentirati dokumente koji čekaju obradu.
- [x] Razlikovati privremeno odloženo knjiženje od slučaja `NOT_REQUIRED` kada računovodstvena obrada firmi uopšte nije potrebna. Ne mijenjati već potvrđeni fiskalni rezultat zbog prekida računovodstvene obrade.
- [x] Nakon obnove omogućiti pregled i obradu nedostajućih dokumenata. Provjeriti postojeće veze sa KIF-om, pazarom i nalogom prije svakog upisa. Poštovati zaključane godine i PDV periode.
- [x] Prije uključivanja ograničenja usaglasiti [odluke](#odluke-prije-uključivanja-ograničenja) za smjene, fiskalne postupke i potpunu deaktivaciju.

**Provjera završetka.** Na jednoj testnoj firmi koristiti OFFICE i dvije kase. Istek prve kase ostavlja drugu i OFFICE aktivnim. Istek knjigovodstva i dalje dozvoljava aktivnu prodaju. Nakon obnove ponovna obrada ne pravi novu fiskalizaciju, dupli KIF ili dupli nalog.

**Završeno lokalno 21.12.2026.** U meniju **Admin → Pretplate → OFFICE i POS licence** izabrati firmu. [Kartice](../src/app/admin/pretplate/licence/page.tsx) prikazuju OFFICE i kase po poslovnim jedinicama. [Serverska odluka](../src/lib/fiscal-license-admin.ts) provjerava firmu, kasu, period i verziju pri pregledu i potvrdi. Promjena uslova čuva istoriju. Produženje prati kalendarsko pravilo koraka 04. Za sezonski period admin unosi dogovoreni iznos i rok. Početni prijedlog odgovara jednom mjesecu i 30 dana. Nova kasa dobija prijedlog cijene po redosljedu kreiranja kasa firme kroz sve jedinice. Tehnička aktivacija i izbor podrazumijevane kase dostupni su u fiskalnim podešavanjima.

**Izdavanje i obrada.** [Provjera prodaje](../src/lib/fiscal-sale-subscription.ts) odvaja licencu od pretplate agencije. Direktni fiskalni klijent i POS bez uključene računovodstvene integracije imaju `NOT_REQUIRED`. Za dokumente kojima je potrebno knjiženje tokom prekida pretplate koristi se `SUBSCRIPTION_DEFERRED`. Nakon obnove otvoriti **Robno → Izlazne fakture** ili **Avansni računi** za završavanje knjiženja. U **POS → Fiskalni računi → Čekaju obradu** završiti virmane, a gotovinu i kartice preuzeti preko zbirne obrade. Nalog se priprema u nacrtu. Račun sa nalogom preuzima se u otvorenu KIF knjigu postojećim postupkom.

**Provjereno na testnim podacima.** [Test licenci](../scripts/check-fiscal-licenses.cjs) koristi lokalnu bazu sa oznakom `_check` ili `_test`, simulira fiskalni servis i poništava transakciju. Testirane su dvije kase iste firme, direktni klijent, samostalni istek, GRATIS, promjena platioca, sezona, obnova, prekid slanja, povrat, storno, zaštita deaktivacije i zaključavanja. Za OFFICE, gotovinu i virman ponavljanje obrade ostavlja tri fiskalna slanja, tri KIF stavke uključujući jedan pazar i dva naloga bez ponovnog razduženja lagera. U Chromeu su provjereni pregled, potvrda i upozorenje za deaktivaciju.

**Granica koraka.** `SUBSCRIPTION_FISCAL_ENFORCEMENT=true` korišćen je u izolovanom testu. Na glavnom serveru ograničenja ostaju isključena do usaglašavanja postojećih uslova u koraku 12. Administracija licenci i zaštita od potpune deaktivacije su dostupne. Nema nove migracije, dodjele licenci postojećim firmama ni opšte zabrane računovodstvenih izmjena.

## 06. Istek i režim „Samo pregled“

**Završeno lokalno 21.12.2026.** [Serverska provjera](../src/lib/accounting-restriction.ts) koristi datum u Podgorici. Posljednji ugovoreni dan važi do kraja dana. Nakon isteka, prije početka ugovora, bez potvrđenog paketa ili uz ručno ograničenje dostupno je čitanje. Važeći probni rad i GRATIS zadržavaju pravo rada. Potpuna deaktivacija agencije i dalje sprečava prijavu.

**Uključivanje.** U izdvojenoj bazi i na testnom serveru korišćeno je `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT=true`. Ova postavka uključuje i provjeru fiskalnih licenci iz koraka 05. Podrazumijevano je isključena. Za postojeće korisnike ostaje provjera ugovora i uključivanje u koraku 12.

**Preduslov.** Korak 05 mora razdvojiti prava na prodaju i računovodstvene upise. Koristiti [dogovorena pravila isteka](16_Pretplate_Paketi_i_Naplata.md#62-knjigovodstvo-u-režimu-samo-pregled).

- [x] Popisati mjesta koja mijenjaju poslovne podatke u [agenciji](../src/app/agencija), [portalu](../src/app/portal), [API rutama](../src/app/api), servisima i pozadinskim poslovima. Za svaki tok odrediti uslugu i radnju koju zahtijeva.
- [x] Dodati serversku provjeru neposredno prije poslovne izmjene, uključujući [knjiženje naloga](../src/app/agencija/nalozi/actions.ts#L687), uvoz, masovne radnje i operacije započete prije isteka. Kod obrade više firmi provjeriti svaku zasebno.
- [x] Ostaviti prijavu, izbor dodijeljene firme i godine, pretragu, filtriranje, čitanje priloga, izvještaje bez poslovnog upisa, štampu i izvoz. Sačuvati evidenciju aktivnosti i tehničke upise potrebne za pregled.
- [x] Prikazati upozorenje i razlog ograničenja. Nedozvoljene kontrole sakriti ili onemogućiti. Istu radnju odbiti i pri direktnom zahtjevu serveru.
- [x] Poslije produženja omogućiti nastavak rada sa istim podacima i postojećim pravima. Ručnu deaktivaciju i druga nezavisna ograničenja provjeriti zasebno.

| Oblast | Šta se blokira u isteklom knjigovodstvu |
|---|---|
| Firme, korisnici, komitenti, konta i postavke | Kreiranje, izmjene, dodjela prava, arhiviranje i brisanje |
| Nalozi, KIF, KUF, PDV | Nacrti, unos, izmjene, brisanje, knjiženje, rasknjižavanje, poslovno storno i novi obračuni |
| Izvodi, blagajna i dokumentacija | Novi prijem i uvoz, obrada, povezivanje, promjene i knjiženje |
| Zaposleni, plate i osnovna sredstva | Promjene evidencija, obračuni, amortizacija i knjiženje |
| Robno poslovanje | Novi poslovni dokumenti, promjene i knjiženja u računovodstvu. Za artikle i kupce koje koristi aktivna prodaja provjeriti potrebna fiskalna prava. |
| SEP, IRMS i drugi prenosi | Ručni i zakazani prenosi koji mijenjaju poslovne podatke |
| Završni računi, porez na dobit i poslovne godine | Izrada i izmjena obračuna, otvaranje godine, zaključavanje i otključavanje perioda |

### Popis tokova i usluga

| Ulaz u program | Usluga i radnja | Provjera pri izvršenju |
|---|---|---|
| Agencija i klijentski pregled | Knjigovodstvo za upise iz prethodne tabele | [Provjera akcije](../src/lib/accounting-write.ts) prije obrade obrasca i [provjera pri upisu](../src/lib/prisma.ts) za promjene preko Prisma klijenta i SQL upite koji mijenjaju podatke. Isti uslovi važe za administratora i radnika agencije. |
| API i uvoz | Knjigovodstvo za uvoz početnog stanja i računa, brzi unos artikla i partnera, dokumentaciju, OneDrive autorizaciju, preuzimanje prijava u evidenciju i čuvanje poreza na dobit | Direktan zahtjev za zabranjenu izmjenu vraća HTTP 403. Pretraga, provjera datoteke i pregled prije uvoza ostaju dostupni. |
| Knjiženja i obračuni u servisima | Knjigovodstvo za naloge, KIF/KUF, PDV, zarade, robno, avanse, ručno i zbirno knjiženje fiskalnih dokumenata | Ponovna provjera pri izmjeni važi i za otvorene transakcije, masovne radnje i ranije pokrenute postupke. Zaključane godine i periodi ostaju zaključani. |
| SEP, izvodi, mail, dokumentacija i IRMS | Knjigovodstvo za obradu i upis, arhiviranje i prenos koji mijenja evidenciju | Provjera opsega i pretplate po firmi i ponovna provjera prije izmjene. Arhiva preskače ograničene firme pri izboru sljedeće grupe poslova. |
| Portal i prodaja iz agencije | OFFICE za novu SUMMA fakturu, licenca izabrane kase za novu POS prodaju, otvaranje smjene i depozit | [Provjera prodaje](../src/lib/fiscal-sale-subscription.ts) je odvojena od knjigovodstva. Ovlašćeni portal može održavati prodajni katalog uz aktivnu licencu. Završetak započetog slanja, povrat, korekcija i zatvaranje smjene zadržavaju pravila koraka 05. Knjiženje čeka obnovu. |
| Pregled i izvoz | Postojeća prava na pregled, štampu ili izvoz | Prijava, izbor firme i godine, prilozi, filteri, PDF, Excel i XML ostaju dostupni. Štampa virmana i izvoz PDV XML-a ne mijenjaju status ni vrijeme generisanja u ovom režimu. Pregled ne otvara nove knjige ili PDV periode. Ostaju audit, evidencija prijave, tema i obnova pristupnog tokena za čitanje. |

[Upozorenje](../src/components/AccountingNotice.tsx) prikazuje razlog i osvježava se pri navigaciji, povratku u prozor i svakih 30 sekundi u vidljivom prozoru. Server provjerava pravo na upis odmah. Nakon obnove ponovo važe ranija prava bez automatskog knjiženja.

[Popis serverskih akcija i ruta](../tests/accounting-writes.test.cjs) provjerava pokrivenost i izdvojene tokove. [Test isteka](../scripts/check-accounting-read-only.cjs) koristi privremenu lokalnu PostgreSQL bazu i provjerava prelazak preko ponoći, poništenje transakcije, zabranu direktnih upisa, pozadinske poslove i obnovu. U Chromeu su na probnim podacima provjereni otvoren nalog, istek, odbijanje uvoza, štampa, PDF i obnova u istoj sesiji.

**Provjera završetka.** Otvoriti nacrt prije isteka i pokušati čuvanje poslije isteka. Provjeriti odbijanje kroz obrazac, direktan zahtjev i pozadinski posao. Ovlašćeni korisnik i dalje može otvoriti dokument, odštampati ga i izvesti. Provjeriti i administratora agencije.

## 07. Limiti firmi i korisnika

- [x] Ujednačiti brojanje za administraciju i serverske provjere prema [pravilima limita](16_Pretplate_Paketi_i_Naplata.md#4-šta-se-računa-u-limit). Brojati aktivne stvarne firme, uključujući novoosnovane. Izuzeti arhivirane, obrisane, demonstracione i firme kojima je završeno vođenje knjiga.
- [x] Provjeriti [kreiranje firme](../src/app/agencija/actions.ts#L295), [promjenu statusa](../src/app/agencija/actions.ts#L463), reaktivaciju, unos kroz fiskalnu administraciju i [prenos u agenciju](../src/lib/company-agency-transfer.ts#L7).
- [x] Brojati aktivne administratore i radnike agencije. Izuzeti klijente, operatere koji koriste samo fiskalni portal, zaposlene u obračunu zarada i platformskog admina.
- [x] Povezati provjeru sa [dodavanjem administratora](../src/app/admin/actions.ts#L102), [kreiranjem korisnika](../src/app/agencija/actions.ts#L2322), [reaktivacijom](../src/app/agencija/actions.ts#L2419) i promjenom uloge koja troši licencu.
- [x] U istoj transakciji provjeriti raspoloživo mjesto i izvršiti aktivaciju. Zaštititi posljednje mjesto pri istovremenim zahtjevima.
- [x] Na dostignutom limitu zaustaviti samo novo povećanje broja licenci. Prikazati potrošnju i mogućnost promjene limita. Ne stvarati automatsku doplatu i ne brisati podatke.

**Završeno lokalno 21.12.2026.** [Brojanje i provjera limita](../src/lib/agency-capacity.ts) koriste ugovorene vrijednosti za današnji datum u Podgorici. [Kartica pretplate agencije](../src/app/admin/pretplate/[agencijaId]/page.tsx) prikazuje zauzeta i ukupna mjesta. U dijelu „Uredi cijenu, limite i napomenu“ admin mijenja osnovni limit. Zasebno se dodaju važeće uključene stavke za dodatne firme i korisnike, uključujući GRATIS. Stavka vezana za firmu doprinosi ukupnom limitu dok je ta firma u obračunu agencije. Prazan limit znači neograničeno, a nula označava da nema mjesta u osnovnom paketu.

| Situacija | Primjena |
|---|---|
| Nova stvarna firma | Zauzima mjesto odmah, čak i bez ugovora ili prometa. Posljednji dan vođenja knjiga se računa. [Obnova vođenja knjiga](../src/app/agencija/actions.ts#L1075) ponovo provjerava limit. |
| Arhiviranje i aktiviranje | Arhiviranje oslobađa mjesto. Ponovna aktivacija i prenos provjeravaju raspoloživa mjesta. Promjene statusa se bilježe u postojećem auditu firme. |
| Demonstraciona firma | [Migracija](../prisma/migrations/20261221193000_pretplate_demo_firma/migration.sql) dodaje oznaku `is_platform_demo`. Početna vrijednost je `false`. Naziv, PIB i unos iz obrasca ne daju oslobođenje. Automatska priprema demonstracionih kopija ostaje za kasnije. |
| Korisnici | Aktivni administrator i radnik troše po jedno mjesto. Nalog kome je dodijeljen samo fiskalni pristup, klijenti i zaposleni na platnom spisku ne ulaze u broj. Promjena dodjele ili uloge koja povećava broj prolazi istu provjeru. |
| Fiskalna administracija | Direktni fiskalni klijent je izuzet. Uključivanje fiskalizacije postojećoj firmi ne otvara novu firmu. Kod prenosa provjerava se ciljna agencija i raniji fiskalni korisnici prelaze kao klijenti. |
| Posljednje mjesto ili manji paket | Transakcija zaključava red agencije, mjeri potrošnju prije i poslije izmjene i poništava nedozvoljeno povećanje zajedno sa zavisnim upisima. Postojeća evidencija ostaje dostupna. Nema automatske doplate. |

[Regresioni test koraka 07](../scripts/check-agency-capacity.cjs) zahtijeva izdvojenu lokalnu PostgreSQL bazu `summa_step07_test_<broj>` bez stvarnih podataka. Koristi zasebne transakcije i ostavlja probne zapise za provjeru. Pokrenuti u posebnoj bazi jer testovi fiskalnih licenci zasebno prave jedinstveni kontejner direktnih klijenata. U Chromeu provjereni prikaz potrošnje, odbijanje unosa i otvaranje izmjene limita na kartici agencije.

**Uključivanje.** Serverska ograničenja i [poruke agenciji](../src/components/AgencyCapacity.tsx) koriste postojeću postavku `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT`. Uključeni su samo u izdvojenom testu. Prije primjene u koraku 12 potvrditi početne limite, dodatna mjesta i eventualne platformske demo firme.

**Provjera završetka.** START sa deset aktivnih firmi odbija jedanaestu. Arhiviranje jedne oslobađa mjesto. Od dvije istovremene aktivacije prolazi samo jedna. Firma sa 150 zaposlenih i više klijentskih naloga ne troši dodatne licence radnika agencije.

## 08. Dostupnost modula

- [x] Povezati paket i ugovorene izuzetke sa [korisničkim pravima](../src/lib/permissions.ts) i [navigacijom](../src/lib/navigation.ts). Administrator agencije može dalje raspodijeliti samo odobrena prava.
- [x] Omogućiti uključivanje i isključivanje modula za cijelu agenciju i odabrane firme. Odvojeno podesiti cijenu, GRATIS, početak i istek dodatka.
- [x] Obuhvatiti računovodstveno jezgro, robno poslovanje, masovne radnje i klijentski portal prema paketu. Provjeriti zavisnosti KIF/KUF, PDV-a, izvoda i naloga.
- [x] Kod isteka dodatka sačuvati korisnička podešavanja i pregled istorijskih podataka. Ponovnim uključivanjem vratiti samo ranije dozvoljene radnje.
- [x] Na kartici agencije prikazati šta paket uključuje, šta je posebno ugovoreno i kojim firmama dodatak pripada.

**Provjera završetka.** Jedna firma ima besplatno robno poslovanje, druga ga nema. Po isteku prvog dodatka sačuvani dokumenti ostaju čitljivi, novi upis se odbija, a ostali odobreni moduli i aktivna fiskalna prodaja rade.

**Završeno lokalno 22.12.2026.** U meniju **Admin → Pretplate** otvoriti karticu agencije i odjeljak **Moduli**. Pregled poredi izabrani paket, današnju dostupnost za agenciju i stavke po firmama. Kroz **Uredi stavke** odabrati cijelu agenciju ili firmu, uslugu, uključenje, vrstu, cijenu i period. Pregledati i potvrditi izmjenu. Sama promjena cjenovnika ne mijenja ranije ugovorena prava.

- [Pravila modula](../src/lib/module-policy.ts) primjenjuju važeći izuzetak firme prije stavke agencije. Posljednji dan je uključen. Po isteku izuzetka ponovo važi stavka agencije. Ako stari ugovor nema stavke, podrazumijeva se osnovno knjigovodstvo bez robnog i masovnih radnji.
- [Prava](../src/lib/module-delegation.ts) se uređuju samo za dostupne usluge. Čuvanje matrice ne briše zaključana prava. Za knjiženje su potrebni Nalozi, a za PDV obje knjige. Rad sa više firmi provjerava se pri kopiranju plata za svaku odabranu firmu. Obrada više dokumenata iste firme ostaje pojedinačni rad.
- Ovlašćeni korisnik zadržava istoriju, štampu i izvoz. Ručna preuzimanja novih podataka sa SEP-a i IRMS-a zahtijevaju odgovarajući modul. Fiskalna prodaja ostaje pod licencom OFFICE-a ili konkretne POS kase. Ako KIF ili Nalozi nijesu dostupni, računovodstvena obrada čeka.
- [Provjera pravila](../tests/module-access.test.cjs) i [provjera u bazi](../scripts/check-subscription-modules.cjs) obuhvataju period, dvije firme, besplatan dodatak, zabranu upisa, čuvanje ranijih ovlašćenja, zavisnosti i portal. Za test baze koristiti zasebnu lokalnu bazu `summa_step08_test_<broj>` sa šemom bez poslovnih podataka jer test potvrđuje transakcije. U Chrome-u su provjereni kartica, oznaka u meniju, dostupnost unosa i pretraga.

Primjena ograničenja ostaje vezana za `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT` i pripremu postojećih ugovora u koraku 12.

## 09. Automatizacije i kvote

[Pokretanje pozadinskih poslova](../src/instrumentation.ts) već postoji. Svaka obrada treba da provjeri pravo na uslugu i operativna podešavanja konkretne firme.

| Obrada | Postojeći kod | Posebna provjera |
|---|---|---|
| Noćni SEP u 04:00 | [SEP automatizacija](../src/lib/sep-automation.ts#L152) | Istek automatizacije zaustavlja noćni rad. Ručni SEP ostaje moguć uz aktivno knjigovodstvo i prava. |
| Bankovni izvodi | [Automatska obrada](../src/lib/bank-automation.ts) | Prijem i knjiženje spremnih izvoda pripadaju jednoj usluzi. Neriješeni izvodi ostaju za provjeru. |
| Ostala dokumentacija | [Prijem priloga](../src/lib/mail-document-reception.ts) | Provjeriti odvojeno pravo prijema ostalih priloga i izbjegavati duple dokumente. |
| OneDrive | [Izvodi](../src/lib/bank-statement-archive.ts) i [arhiva dokumenata](../src/lib/dokumentacija-arhiva.ts) | Razdvojiti ugovoreno arhiviranje i tehničko održavanje postojećih dokumenata. |

- [x] Platformski admin odobrava vrstu automatizacije, kvotu, dodatne jedinice, cijenu, period i GRATIS po agenciji ili firmi. Administrator agencije bira konkretne firme i podešava naloge i sertifikate.
- [x] Pri uključivanju firme provjeriti preostalu kvotu. U prikazu odvojiti ugovorenu i iskorišćenu količinu svake automatizacije.
- [x] Prije pokretanja provjeriti agenciju, firmu, knjigovodstvenu pretplatu, dodatak, dodjelu firme i važeću konfiguraciju. Provjeru ponoviti prije poslovnog upisa, uključujući ponovljene pokušaje.
- [x] Preskočiti samo pogođenu firmu ili uslugu i evidentirati razlog. Sačuvati postojeće zaštite od duplog uvoza i knjiženja.

**Provjera završetka.** PRO sa 15 odobrenih firmi za SEP ne prihvata šesnaestu bez proširenja kvote. Kada istekne samo SEP dodatak, druge automatizacije sa važećim pravima nastavljaju rad. Ako istekne knjigovodstvo, zaustavljaju se svi njegovi poslovni upisi, a fiskalni tokovi se provjeravaju prema sopstvenim licencama.

**Završeno lokalno 22.12.2026.** [Pravila kvota](../src/lib/automation-policy.ts) i [provjera pristupa](../src/lib/automation-access.ts) koriste aktuelni ugovor, dodjelu mjesta firmi i postavke konkretne obrade.

- Platformski admin otvara **Agencije → Pretplata → Automatizacije**. Dugmad **−** i **+** mijenjaju broj dodatnih mjesta iznad osnovne kvote. **Pregledaj izmjene mjesta** prikazuje uslove za sve izmijenjene usluge. Tek **Potvrdi promjenu** upisuje ih zajedno u bazu. Ograničenje „Samo pregled“ ostaje na snazi. U **Stavkama i kvotama** admin može posebno podesiti osnovnu kvotu, period, cijenu, GRATIS i izuzetke po firmi.
- **Dopuna 22.12.2026.** Za postojeći dodatak važe njegova cijena, period i vrsta. Novi dodatak koristi redovnu cijenu osnovne usluge iz ugovora, njen obračunski period i PDV, uz vrstu i istek pretplate. Redovna doplata za dodatna mjesta je količina × ugovorena cijena. Neograničena kvota koristi jednu paušalnu cijenu. GRATIS, probni rad i isključene stavke daju nulu. Tabela razdvaja periode i tretman PDV-a. Prikazani zbir uključuje paket i automatizacije prije eventualnog popusta za komplet po firmi. Naplata nije pokrenuta.
- Provjereni su tabelarni i pojedinačni pregled, upis u izdvojenoj bazi i promjena količine nakon pregleda. START 29 € uz dva dodatna SEP mjesta po 2 € prikazuje doplatu 4 € i zbir 33 € mjesečno bez PDV-a.
- Administrator agencije bira firmu u gornjoj traci, zatim **Podešavanja → Automatizacije i kvote**. Dodjela rezerviše mjesto i dok se dovršavaju operativna podešavanja. Zajednički mail nalog ili folder sami ne dodjeljuju mjesto. Kada je kontrola uključena, uključivanje SEP-a i prijema ostalih priloga kroz njihove postavke provjerava kvotu u istoj transakciji. Za izvode i OneDrive mjesto se dodjeljuje na stranici automatizacija.
- Zajednička kvota je zbir osnovnih i dodatnih mjesta. Zasebno mjesto firme ne troši zajedničku kvotu i ne može ga koristiti druga firma. Po isteku posebnog odobrenja ponovo važe uslovi agencije. Kod smanjenja kvote ranije dodjele imaju prednost. Preostale čekaju slobodno mjesto. Oslobađanje mjesta ne briše postavke.
- Jedno mjesto za izvode pokriva prijem i knjiženje. Aktivni izvodi ne čekaju istekli noćni SEP. Ručni SEP ima zasebnu provjeru. Jedno mjesto za OneDrive pokriva oba toka arhiviranja. Pregled originala i tehničko vraćanje nakon rasknjižavanja ne traže dodatak za novo arhiviranje.
- Preskakanje se bilježi u auditu po firmi, usluzi i razlogu. Ponavljanje se provjerava ponovo. [Test pravila](../tests/automation-quotas.test.cjs) i [test PostgreSQL](../scripts/check-automation-quotas.cjs) pokrivaju PRO 15 + 3, konkurentne dodjele, GRATIS, istek, obnovu i nezavisnost drugih obrada. Test PostgreSQL zahtijeva lokalnu bazu `summa_step09_test_<broj>` sa šemom bez poslovnih podataka jer potvrđuje transakcije.

Lokalna migracija dodaje `firma_automatizacije` bez automatske dodjele postojećim firmama. Do usklađivanja u koraku 12 provjere se uključuju samo za test preko `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT`.

## 10. Pregled pretplata i isteka

Stranica je `/admin/pretplate`, dostupna iz [administracije](../src/app/admin/page.tsx). Cilj je da admin može provjeriti rok i produžiti licencu iz jedne liste.

- [x] Prikazati sažetak aktivnih, isteklih, GRATIS i pretplata koje uskoro ističu. Jasno označiti da je GRATIS vrsta pretplate koja može biti aktivna.
- [x] Za svaki red prikazati agenciju ili firmu, uslugu, paket ili kasu, platioca, vrstu, cijenu, datum isteka ili „Trajno“ i stanje pristupa.
- [x] Omogućiti pretragu po nazivu i PIB-u i filtere po agenciji, firmi, platiocu, usluzi, paketu, statusu, probnom radu i vrsti GRATIS-a.
- [x] Dodati preglede isteka u narednih 7, 15 i 30 dana, već isteklih i ručno ograničenih usluga. Izuzeti trajni GRATIS iz predstojećih isteka.
- [x] Dodati brze akcije za produženje, promjenu datuma, dodjelu GRATIS-a, ručno ograničenje, detalje i istoriju. Prikazati tačno na koju se uslugu promjena odnosi.
- [x] Proći ručni tok naplate. Admin kroz postojeći program izdaje račun za ugovorenu uslugu, provjerava uplatu i produžava odabranu licencu. Promjena se vidi u listi i istoriji.

**Provjera završetka.** Po PIB-u pronaći firmu sa OFFICE-om i dvije kase. Produžiti samo izabranu kasu. Prikaz, filter isteka i istorija odgovaraju novom datumu, a ostali periodi i cijene ostaju isti.

**Završeno lokalno 22.12.2026.** Otvoriti **Admin → Pretplate → Pregled i isteci**. [Lista](../src/app/admin/pretplate/Overview.tsx) prikazuje zasebne redove za paket, posebno odobrene dodatke, OFFICE i svaku kasu. Stavke koje prate paket ne ponavljaju se. Cjenovnik je u istom meniju pod **Paketi i cjenovnik**.

- [Pravila pregleda](../src/lib/subscription-overview.ts) koriste poslovni datum u Podgorici. U listi ostaju posljednji započeti i zakazani periodi, bez poništenih i zamijenjenih perioda. Rok od 7, 15 ili 30 dana uključuje danas i posljednji izabrani datum. Privremeni GRATIS može ući u preglede isteka. Trajni nema datum isteka.
- Sažetak broji ugovorene periode po usluzi. Dodatna ograničenja zbog paketa, deaktivacije ili fiskalnih podešavanja prikazana su uz status. Ručno ograničenje knjigovodstva ne prenosi se na fiskalne licence. Pregled ne uključuje automatsku primjenu ograničenja.
- Na kartici agencije gore desno zelena oznaka **Aktivna** ima dugme **Ograniči pristup**. Kod ručno postavljenog narandžastog statusa **Samo pregled** dugme **Aktiviraj pristup** uklanja ručno ograničenje. Kod crvenog statusa **Istekla** opcija **Produži pretplatu** otvara izbor mjeseca ili godine. Ručno ograničenje ostaje na snazi i poslije obnove dok ga admin ne ukloni.
- **Uredi i produži** otvara [radnje za izabrani red](../src/app/admin/pretplate/OverviewActions.tsx), posljednjih 20 odluka za tu uslugu i vezu do kartice. Admin provjerava predmet promjene i novi rok prije potvrde. Lista zadržava filtere, pa obnovljena usluga može izaći iz izabranog roka.
- Račun izdaje ovlašćeni korisnik u firmi izdavaoca kroz postojeće izlazne fakture. Po ulasku računa u KIF povezuje uplatu iz izvoda, knjiži je i provjerava status plaćanja. Platformski admin potom ručno produžava odabranu uslugu. Nema automatske naplate ili automatskog produženja.
- [Test rokova i filtera](../tests/subscription-overview.test.cjs), [test dodataka](../scripts/check-agency-subscription.cjs) i [provjera licenci i ručne naplate](../scripts/check-fiscal-licenses.cjs) prošli su lokalno. Na izdvojenoj bazi sa simuliranim fiskalnim servisom testni račun je izdat, preuzet u KIF i plaćen preko knjiženog izvoda. Po PIB-u su pronađeni OFFICE i dvije kase. Obnovljena je samo K1, provjereni su rok i istorija, a OFFICE i K2 su ostali nepromijenjeni. Testne transakcije su poništene. U Chrome-u su provjereni pretraga, rokovi, istorija, pregled i odustajanje bez upisa. Bez nove migracije.

## 11. Obavještenja u programu

- [x] Administratoru agencije omogućiti „Moja pretplata“ sa paketom, statusom, datumom važenja, preostalim danima, brojem firmi i korisnika i iskorišćenim kvotama.
- [x] Prikazati upozorenje pred istek, po dostizanju limita i po isteku pojedinačnog dodatka. U poruci navesti pogođenu uslugu i dostupne radnje.
- [x] U režimu „Samo pregled“ stalno prikazivati razlog, dostupne mogućnosti i kontakt za produženje. Poslije obnove osvježiti stanje i ukloniti upozorenje.
- [x] Trajni GRATIS prikazati bez odbrojavanja. Radnicima i operaterima prikazivati operativne informacije bez povjerljivih cijena, popusta i partnerskih uslova.

**Primjer poruke nakon isteka**

> Pretplata za računovodstveni program je istekla. Vaši podaci su sačuvani. Možete ih pregledati, štampati i izvoziti. Za nastavak unosa i knjiženja potrebno je produžiti pretplatu.

**Provjera završetka.** Provjeriti prikaz za administratora agencije, radnika, klijenta i operatera kase na računaru i telefonu. Po isteku pojedinačnog dodatka poruka se odnosi samo na taj dodatak.

**Završeno lokalno 22.12.2026.** Administrator agencije otvara **Dashboard → Moja pretplata** ili **Podešavanja → Moja pretplata**. [Stranica](../src/app/agencija/podesavanja/pretplata/page.tsx) prikazuje paket, vrstu, status, važenje, zauzeta mjesta za firme i korisnike, četiri kvote automatizacija i vezu do dodjela. Posebno se vide rezervisana mjesta i dodjele bez mjesta.

- [Obavještenja](../src/lib/subscription-notices.ts) počinju 15 dana prije isteka. Za probni rad administrator dobija podsjetnik da izabere paket sedam dana prije isteka. Posljednja tri dana su posebno istaknuta, uključujući preostali jedan dan i posljednji dan važenja. Trajni GRATIS nema odbrojavanje. Odobreni nastavak od prvog narednog dana uklanja podsjetnik za obnovu.
- Poruka o dodatku navodi uslugu, a za POS i konkretnu kasu. Fiskalni portal provjerava licence odvojeno od knjigovodstva. Radnicima, klijentima i operaterima prikazuju se informacije u okviru njihovog pristupa bez komercijalnih uslova.
- [Traka u programu](../src/components/AccountingNotice.tsx) prikazuje razlog ograničenja, dostupne postupke i kontakt. [Provjera](../src/app/api/pretplata/stanje/route.ts) se ponavlja svakih 30 sekundi na vidljivoj kartici i po povratku u program. Za kontakt se koristi `SUBSCRIPTION_SUPPORT_EMAIL` ili postojeća sistemska adresa. Nema automatskog slanja poruka.
- [Test rokova i osvježavanja](../tests/subscription-notices.test.cjs) i [provjera na izdvojenoj bazi](../scripts/check-subscription-notices.cjs) pokrili su uloge, istek, ručno ograničenje, obnovu, GRATIS i dvije odvojene kase. Chromium je provjerio širine 390 i 1440 px na prikazima komponenti za četiri uloge. Testna transakcija je poništena. Postojećim korisnicima nijesu uključena ograničenja.

## 12. Testiranje i puštanje u rad

**Obim provjere 22.12.2026.** Lokalna instalacija i izdvojene PostgreSQL baze. Fiskalni servis i preuzimanje sa SEP-a simulirani su u regresionim provjerama. Nije izdat stvarni račun, poslata poruka ili promijenjeno produkcijsko okruženje.

Testirati svaku cjelinu tokom razvoja i ponoviti povezane scenarije prije uključivanja ograničenja. Koristiti demonstracione podatke i testno fiskalno okruženje. Ne izdavati stvarne produkcijske račune radi provjere.

### Poslovne provjere

- [x] Izvršiti sve [provjere prve faze iz modula 16](16_Pretplate_Paketi_i_Naplata.md#121-provjere-prve-faze) i provjere završetka koraka 01–11. Za svaku zabilježiti očekivani i stvarni rezultat.
- [x] Ispitati dvije odvojene agencije na istom paketu, direktnog fiskalnog klijenta i firmu povezanu sa agencijom. Provjeriti da podaci i individualni uslovi ostaju izolovani.
- [x] Provjeriti prelazak preko ponoći, otvorenu sesiju i obrazac, zakazani posao u toku, ručno ograničenje, potpunu deaktivaciju, ponovnu aktivaciju i obnovu uz zaključanu godinu ili PDV period.
- [x] Provjeriti trajni i privremeni GRATIS, prelazak na redovnu pretplatu od izabranog datuma, posebne uslove po firmi i kasi i zadržavanje istorije cijena.
- [x] Provjeriti kvote kod istovremene aktivacije i reaktivacije. Potvrditi da jedna istekla automatizacija ne prekida ostale.
- [x] Ispitati svaku kombinaciju pristupa iz [tabele nezavisnih licenci](16_Pretplate_Paketi_i_Naplata.md#11-primjeri-pristupa), uključujući dvije kase sa različitim datumima isteka.
- [x] Na testnim podacima pripremiti 500 prodajnih računa tokom isteka knjigovodstva. Po obnovi provjeriti cjelovitost, veze sa KIF-om i nalozima, ponovljenu obradu bez duplikata i poštovanje zaključanih perioda.

### Tehničke provjere i prelazak

- [x] Proširiti testove [fiskalnog pristupa](../tests/platform-fiscal-access.test.cjs), [portala](../tests/direct-portal-policy.test.ts), [POS podešavanja](../tests/platform-pos-setup.test.cjs) i [SEP automatizacije](../tests/sep-automation.test.cjs). Dodati testove centralnih pravila, server actions, API ruta i obrade sa testnom bazom.
- [x] Pokrenuti `npx tsc --noEmit`, ESLint, odgovarajuće regresione testove i `npm run db:check-company-purge`. Provjeriti trajno brisanje samo na namjenskoj testnoj firmi.
- [x] Pregledati administratorske ekrane i portal na računaru i telefonu. Provjeriti datume, iznose u centima, sve promjene preko brzih akcija i evidenciju izmjena.
- [x] Na kopiji baze provjeriti migraciju i oporavak iz rezervne kopije. Uskladiti početne uslove postojećih korisnika, uključujući one bez pretplate, prije uključivanja ograničenja.
- [x] Pripremiti i provjeriti lokalnu rezervnu kopiju i postupak povratka. Za produkciju je potrebna posebna kopija prije prelaska. Poslije migracije obnoviti Prisma klijent i restartovati odgovarajuće servise prema projektnom postupku.
- [x] Provjeriti postojeće prijave, nezavisnu prodaju, produženje i pozadinske obrade prije i nakon uključivanja kontrole. Ako je nekome pogrešno uskraćen pristup, zaustaviti uvođenje i otkloniti uzrok bez gubitka novih poslovnih zapisa.
- [x] Poslije većih implementiranih cjelina ažurirati stanje projekta, naredne korake, dnevnik sesija i planer prema [projektnim pravilima](../AGENTS.md). Označiti samo stvarno završene funkcije.

**Prva faza je završena kada** admin samostalno uređuje pakete i pojedinačne uslove, ručno produžava licence i vidi isteke. Istekla usluga zadržava pregled podataka, blokira nedozvoljene upise i ne prekida drugu važeću uslugu. Rezultati provjera su evidentirani.

### Zapisnik provjera na dan 22.12.2026.

| Korak i slučaj iz modula 16 | Očekivano | Utvrđeno |
|---|---|---|
| 01 · [Baza i brisanje](../scripts/check-subscriptions-db.cjs) | Ispravni periodi, izolacija, prenos licenci, brisanje testne firme | Svih 157 migracija primijenjeno na praznoj bazi. Obnovljena kopija nema migracija na čekanju. Preklapanja i pogrešan obuhvat odbijeni. Prenos i brisanje namjenske firme sa dvije kase prošli u poništenoj transakciji. Provjera pokriva 98 tabela sa direktnim firma_id. |
| 02 · [31. januar i 1. februar](../scripts/check-subscription-access.cjs) | Važenje do kraja dana u Podgorici, zatim pregled i izvoz | U istoj sesiji u 23.59.59 upis je dozvoljen, u 00.00 odbijen. Pregled i izvoz dozvoljeni. Aktivne fiskalne licence ostale dostupne. |
| 03 · [Novi cjenovnik](../scripts/check-subscription-catalog.cjs) | Promjena ponude ne mijenja postojeći ugovor | Nova ponuda PRO 79 €, ugovor 69 €, 40 firmi i 15 SEP mjesta do izričite izmjene. |
| 04 · [Dva PRO ugovora](../scripts/check-agency-subscription.cjs) | Cijena, broj firmi, radnika i SEP podešavaju se nezavisno | Prva agencija 55 €, 60 firmi, 8 korisnika i 17 SEP mjesta. Druga 69 €, 40 firmi, 5 korisnika i 15 mjesta. Osnovni PRO ostao 69 € prije posebne izmjene kataloga. |
| 04 · PREMIUM i besplatan dodatak | Trajni GRATIS bez iznosa i roka. Izmjena cjenovnika ne ukida besplatan dodatak. | PREMIUM 0 €, bez datuma isteka. Dva dodatna SEP mjesta ostala su 0 € nakon izmjene ponude. Produženje paketa nije produžilo zaseban dodatak. |
| 05 · [Nezavisnost licenci](../scripts/check-fiscal-licenses.cjs) | Svaka kombinacija iz tabele 1.1 prati uslugu i kasu | Prošlo svih 16 kombinacija važenja knjigovodstva, OFFICE i dvije kase. Direktnom klijentu odobrene OFFICE i sopstvena kasa bez knjigovodstvenog ugovora. Tuđa kasa odbijena. |
| 05 · GRATIS za OFFICE i drugu kasu | Istek besplatnog OFFICE ostavlja kase dostupne. Prelazak jedne kase na redovnu i besplatan mjesec ne utiču na ostale. | U matrici je istekao privremeni OFFICE. Kasa B sa trajnog GRATIS prešla na 11,00 € od 15.10.2026, pa na privremeni GRATIS do 14.11.2026. Istorija zadržana. Kasa A i OFFICE nepromijenjeni. |
| 05 · [Obnova i odložena obrada](../scripts/check-fiscal-licenses.cjs) | Izdavanje tokom isteka, bez duplikata i zaobilaženja zaključavanja | Sa opcijom `--500` izdato je 500 simuliranih POS računa sa prenosom na račun i još jedan kontrolni OFFICE račun. Prije obnove 0 naloga i 0 KIF stavki. Godina i PDV period zasebno su zaustavili obradu i nakon obnove. Nakon otključavanja 500 različitih JIKR, 500 povezanih KIF unosa i 500 uravnoteženih naloga. Ponovljena obrada svih 500 nije promijenila broj unosa, slanja ni stanje zaliha. Kontrolni OFFICE račun izuzet je iz te serije knjiženja. |
| 06 · [Otvorena forma i posao u toku](../scripts/check-accounting-read-only.cjs) | Nema izmjena po isteku. Podaci ostaju čitljivi. | Transakcija preko ponoći poništena. Server akcije za nacrt i knjiženje odbijene za radnika i administratora. API vratio 403. Original sačuvan. Provjereni pregled, prava štampe i izvoza. [SEP](../tests/sep-automation.test.cjs) zaustavljen po gubitku prava tokom preuzimanja. |
| 06 · Ručno ograničenje i deaktivacija | Pregled zadržava prijavu. Deaktivacija je prekida. | Probna prijava prošla prije i poslije isteka i tokom ručnog ograničenja. Deaktivacija odbila novu prijavu i postojeću sesiju. Ponovna aktivacija zadržala prethodno ograničenje do uklanjanja. Za firmu sa važećim licencama deaktivacija je odbijena. |
| 07 · [Kapacitet i konkurentni zahtjevi](../scripts/check-agency-capacity.cjs) | Nema prekoračenja limita. Klijenti i zaposleni ne zauzimaju mjesta radnika. | START odbio 11. firmu, arhiviranje oslobodilo mjesto. Od dvije konkurentne reaktivacije prošla jedna. Ispitani radnici, klijenti, kasir i 150 zaposlenih. |
| 08 · [Robno po firmi](../scripts/check-subscription-modules.cjs) | Privremeni dodatak važi samo odabranoj firmi | Provjereni izuzetak, istek, pregled, odbijanje direktnog upisa, ostali moduli i obnova. Licencirana prodaja provjerena nezavisno. |
| 09 · [Kvote i SEP](../scripts/check-automation-quotas.cjs) | PRO ima 15 mjesta, istek SEP ne zaustavlja ostale usluge | Šesnaesta dodjela odbijena do povećanja. Provjereni +3, konkurentne dodjele, ručni SEP, preskakanje noćnog posla i nezavisan prijem izvoda. |
| 10 · [Istek, brze akcije i istorija](../scripts/check-fiscal-licenses.cjs) | Pretraga i obnova jedne kase čuvaju druge usluge | Po PIB-u pronađeni OFFICE i dvije kase. Promijenjena samo K1. Provjereni rokovi 7, 15 i 30 dana, cijene u centima, mjesec, godina, datum, ručno ograničenje, GRATIS i istorija. Prošao ručni tok računa, KIF-a i knjižene uplate. |
| 11 · [Obavještenja i ekrani](../scripts/check-subscription-notices.cjs) | Odvojene poruke prema ulozi, usluzi i kasi. Obnova uklanja upozorenje. | Chromium na širinama 390 i 1440 px provjerio je četiri uloge, fiskalni portal, pregled isteka i radnje obnove. Istek K1 ne označava K2. Trajni GRATIS nema odbrojavanje. Provjerena ponovna provjera otvorene stranice. |

### Lokalno uključivanje i povratak

- Prije promjene napravljena je privatna lokalna kopija u PostgreSQL formatu `pg_dump -Fc`. Obnovljena je pomoću `pg_restore --exit-on-error --single-transaction` u zasebnoj bazi. Brojevi migracija, firmi, korisnika, naloga, ugovora i stavki poklopili su se. Kopija je izvan Git evidencije. Privremene baze su uklonjene.
- Pregledom je utvrđena jedna aktivna agencija sa važećim START paketom, devet firmi, dva korisnička mjesta u paketu i četiri aktivna naloga ukupno. Nije bilo aktivne fiskalne prodaje, direktnih fiskalnih klijenata ili kasa kojima nedostaje važeća licenca. Nijesu dodijeljene nove fiskalne licence.
- Po potvrdi administratora na kopiji, pa lokalno, sačuvano je jedno od dva SEP mjesta i svih pet postojećih OneDrive veza. Četiri dodatna OneDrive mjesta i robno za dvije firme su privremeni GRATIS do 21.01.2027. Masovne radnje ostaju prema START paketu. Evidentirano šest izuzetaka i šest dodjela. Zbir 2.900 + 400 + 900 + 100 + 100 centi ostao je 4.400 centi mjesečno bez PDV-a.
- Obnovljen Prisma klijent. Lokalni Next server pokrenut je sa `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT=true` u lokalnoj konfiguraciji. Ova postavka obuhvata i fiskalne licence. Nakon restarta provjerena su prava svih postojećih naloga i dodjele po firmama. Aktivna admin sesija u Chrome-u prikazala je 11 aktivnih stavki, šest GRATIS, nula isteklih. Bez sesije zaštićene stranice preusmjeravaju na prijavu, a API stanja vraća 403. Ponovljeni su testovi obnove, fiskalne prodaje i automatizacija sa kontrolama. Provjere pozadinskog rada nisu pokretale stvarni uvoz ni slanje.
- Prošli su TypeScript, provjera trajnog brisanja, 50 ciljanih testova, 10 testova portala i izdvojene provjere baze. ESLint je prijavio pet postojećih upozorenja i nula grešaka.
- **Ako je pristup pogrešno ograničen**, zaustaviti dalje uključivanje, vratiti prethodne vrijednosti obje `SUBSCRIPTION_*_ENFORCEMENT` postavke i restartovati web i pozadinske procese. Lokalno su obje prethodno bile isključene. Provjeriti prijavu, radna prava i prodaju. Ispraviti ugovor ili dodjelu uz revizijski trag i ponoviti provjere. Zadržati sve nove poslovne zapise. U slučaju oštećenja podataka obnoviti arhivu u zasebnoj bazi, uporediti nove račune, JIKR, naloge i KIF i uskladiti razlike prije promjene aktivne baze.
- **Zasebna produkcijska objava** zahtijeva provjeru stvarnih korisnika, licenci i automatizacija na tom serveru, zaseban svjež backup i probnu obnovu, potvrđenu verziju i redovni [postupak objave](../deploy_knjigovodstvo.sh). Kontrole uključiti tek nakon usklađivanja tih ugovora. Ponoviti provjere prije i poslije restarta. Lokalni uslovi se ne prenose automatski u produkciju.

### Produkcijska objava 22.12.2026.

- [x] Popis samo čitanjem na verziji `1801d26`. Jedna aktivna agencija, dvije aktivne firme u produkcijskoj fiskalizaciji i po jedna aktivna kasa za svaku. Nema ranijih pretplata. Svih 151 primijenjenih migracija odgovara fajlovima na serveru.
- [x] Na praznoj lokalnoj bazi primijeniti svih 157 migracija i provjeriti predložena prava na izmišljenim podacima. Potvrđeni su puni moduli, neograničene kvote, četiri automatizacije za svaku firmu, dvije OFFICE i dvije POS licence, izolacija kasa i ukupno 0,00 €. Transakcija je poništena.
- [x] Svježa kopija provjerena kontrolnim zbirom i probnom obnovom na izdvojenoj instanci bez mrežnog pristupa. Na obnovljenoj kopiji provjerene migracije i dodjele sa verzijom `e3b560f`. Ponovljen popis prije objave. Nakon objave ukupno 157 migracija.
- [x] Dok su kontrole isključene, samo popisanoj agenciji dodijeliti trajni GRATIS od dana aktivacije. Ugovoriti PREMIUM bez limita firmi i korisnika, uključiti ROBNO i ukloniti limit za noćni SEP. Provjeriti da su ostale tri automatizacije bez limita. Zadržati standardni cjenovnik i lokalne ugovore.
- [x] Za obje popisane firme dodijeliti po četiri mjesta za automatizacije, OFFICE i po jednu POS licencu na postojeću kasu, sve trajno besplatno. Sačuvati postavke integracija, sertifikate i korisnička ovlašćenja. Provjeriti revizijski trag, iznos, dostupnost i razdvojenost kasa prije uključivanja kontrola i poslije restarta.

**Rezultat nakon restarta.** Pri uključenim kontrolama provjereni su puni pristup agencije, osam dodjela automatizacija, dvije OFFICE i dvije POS licence. Ukupno za naplatu 0,00 €. Prava se dodjeljuju zasebno za nove firme i kase. Postojeći noćni SEP i veza za OneDrive imaju potrebna prava. Nije pokretano slanje dokumenata van sistema.

## Odluke prije uključivanja ograničenja

Ova pitanja treba riješiti uz odgovarajući korak. Ne odlažu početak rada na bazi i centralnim provjerama.

| Korak | Šta treba utvrditi |
|---|---|
| 01 i 12 | Lokalni uslovi potvrđeni 22.12.2026. Spisak na drugom serveru provjeriti zasebno sa platformskim adminom. |
| 04 | Za agenciju je primijenjeno [radno pravilo obnove](#04-pretplata-agencije-i-gratis) uz pregled datuma prije potvrde. Isto pravilo se primjenjuje na licence u koraku 05. |
| 05 | Nakon isteka blokirati novu prodaju. Dozvoliti zatvaranje smjene, dovršetak započetog slanja, povrat i korekciju ranijeg računa uz postojeće provjere prava i fiskalnog postupka. |
| 05 | Potpuna deaktivacija zadržava zabranu prijave. Upozoriti i zaustaviti deaktivaciju dok firme sa važećim ili zakazanim licencama ne dobiju nezavisan pristup prenosom iz te agencije. Istek pretplate ne deaktivira agenciju. |

## Šta ostaje za kasnije

U ovoj fazi nema automatskog mjesečnog obračuna i pripreme nacrta, proporcionalnog obračuna, automatske primjene promocija, fiskalizacije i slanja računa za pretplate, finansijskih opomena, tolerancije na kašnjenje, povezivanja uplata, automatske obnove po uplati, partnerskih nivoa, provizija, salda ili finansijske kontrolne table.

Za kasnije ostaju i automatski početak probnog perioda, priprema i vraćanje demonstracione firme i DEMO simulacije fiskalizacije. [Dogovori za kasniji razvoj](16_Pretplate_Paketi_i_Naplata.md#kasnije--automatizacija-naplate-i-dodatne-funkcije) ostaju u poslovnoj specifikaciji.
