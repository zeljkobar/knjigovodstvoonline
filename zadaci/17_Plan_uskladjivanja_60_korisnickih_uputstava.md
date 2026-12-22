# SUMMA — Plan usklađivanja svih 60 korisničkih uputstava

**Stanje 22.12.2026.** Koraci 01–11 završeni su lokalno. U koraku 12 verzija [8ce1a62](https://github.com/zeljkobar/knjigovodstvoonline/commit/8ce1a626906e40ba8ff985d2a4c8039586accac4) poslata je na GitHub granu `main`. Objava i provjera na produkciji još čekaju. Polazna verzija je `ce8097c`. [Zbirni plan](../upustva/plan/Plan_korisnickih_uputstava.pdf) · [Pregled pokrivenosti](../upustva/plan/Pregled_pokrivenosti_uputstava.pdf) · [Rezultati](#zapisnik-po-koraku).

**Cilj** je da korisnik prepozna svoj ekran, utvrdi da li ima pravo na radnju, završi postupak i provjeri rezultat. Kada postupak stane, uputstvo mora objasniti šta je već sačuvano, šta čeka i kako nastaviti bez duplog knjiženja, izdavanja ili slanja.

[Redosljed rada](#redosljed-rada) · [Pristup](#02-pristup-uputstvima) · [Oblasti 01–04](#03-oblasti-01-do-04) · [Oblasti 05–08](#04-oblasti-05-do-08) · [Oblasti 09–12](#05-oblasti-09-do-12) · [Nova uputstva](#06-devet-novih-uputstava) · [Nedostaci](#registar-nedostataka-i-predloga) · [Zapisnik](#zapisnik-po-koraku)

## Redosljed rada

Broj **koraka** određuje redosljed izvršavanja. Broj **oblasti** označava grupu tema iz zajedničkog pregleda. Trajna oznaka **UP** pripada samo jednom uputstvu, čak i kada se ono preimenuje ili premjesti. Zadržati postojeće cjeline u evidenciji i koristiti oblasti ispod za organizaciju revizije.

| Korak | Šta radimo | Uslov za završetak koraka |
|---|---|---|
| 01 | Popis i priprema evidencije | 51 postojeće i 9 planiranih oznaka, bez duplikata |
| 02 | Pristup i vidljivost | Zaštićen UP-050, očuvan UP-051, pripremljen pristup za nove vodiče |
| 03 | Oblasti 01–04 | Pregledana i dopunjena 22 postojeća teksta |
| 04 | Oblasti 05–08 | Pregledano i dopunjeno 15 postojećih tekstova |
| 05 | Oblasti 09–12 | Pregledano i dopunjeno 14 postojećih tekstova |
| 06 | Nova uputstva | Devet novih postupaka UP-052 do UP-060 |
| 07 | Slike i demonstracioni primjeri | Provjereni prikazi za svih 60 uputstava |
| 08 | HTML, PDF i štampa | 60 odgovarajućih parova, pregledana svaka stranica |
| 09 | Ekrani, poruke i posebne situacije | Svaka aktuelna ruta pregledana, provjera pokrivenosti prolazi |
| 10 | Evidencije i zbirni dokumenti | Lokalna evidencija, Notion i planer usklađeni |
| 11 | Završno testiranje | Provjereni pristup, pretraga, preuzimanja i postupci po ulogama |
| 12 | Isporuka nakon odobrenja | Objavljena i provjerena odobrena verzija ili zabilježen povratak |

Raditi po jedan traženi korak. Poslije svakog upisati rezultat u [zapisnik](#zapisnik-po-koraku) i stati ako je tražen samo taj korak. Kućice uz uputstva označavaju završetak sadržaja u tom koraku. Konačan status „Završeno“ zahtijeva pregledan HTML i PDF, tačnu evidenciju i provjeren pristup. Postojeće završeno izdanje ostaje dostupno svojoj dozvoljenoj publici dok se priprema nova verzija. UP-050 treba zaštititi već u koraku 02.

**Granica posla.** Prilagođavanje pristupa Pomoći, prikaza uputstava i njihovih generatora pripada ovom planu. Izmjene poslovnih funkcija iz registra ostaju za poseban dogovor. Dok je funkcija ograničena, opisati stvarni put i ograničenje. Ne uslovljavati završetak svih uputstava izradom budućih modula.

## 01. Popis i priprema evidencije

### Polazno stanje

| Provjera | Zatečeno u projektu | Cilj |
|---|---|---|
| [Evidencija](../upustva/plan/evidencija.json) i datoteke | 51 završena oznaka, 51 HTML i 51 PDF na navedenim putanjama | 60 završenih oznaka sa odgovarajućim datotekama |
| Vidljivost | UP-001 do UP-050 javno, UP-051 samo admin platforme | 55 javnih, 2 zajednička administratorska, 3 samo za admina platforme |
| [Veze sa Notion evidencijom](../upustva/plan/notion-veze.json) | 51 lokalna veza | 60 provjerenih veza bez duplih stranica |
| [Posebne situacije](../upustva/plan/posebne-situacije.json) i [manifest dopuna](../upustva/plan/dopune-manifest.json) | Po 50 oznaka, zaključno sa UP-050 | Obuhvatiti i UP-051 do UP-060 |
| [Pregled pokrivenosti](../upustva/plan/pokrivenost.json) | 309 ranije pregledanih ruta, 536 zabilježenih izvora, 203 teme | Ponovo izračunati stvarne brojeve poslije revizije |
| [Provjera pokrivenosti](../scripts/check-user-guide-coverage.cjs) | 316 ruta u kodu, 7 novih ekrana i 109 promijenjenih izvora | Bez nepregledanih izmjena i bez automatskog prihvatanja |

Broj 109 označava izmijenjene izvorne fajlove. Među njima su provjere prava i pretplate koje mogu uticati na više ekrana, kao i tehničke promjene bez uticaja na tekst. Popis ne potvrđuje da je svaki postupak izvršen u pregledniku ili na spoljnom servisu.

### Zadaci

- [x] Ponoviti popis na verziji na kojoj počinje rad. Zabilježiti verziju, datum i rezultate provjere prije promjena. Sačuvati pregled nepovezanih lokalnih fajlova.
- [x] Za svaku postojeću oznaku provjeriti naziv, publiku, pristup, modul, putanju, verziju, broj stranica, datum, povezane ekrane i Notion vezu. Čitati i tijelo uputstva i kasnije dodatke.
- [x] Unijeti UP-052 do UP-060 kao planirane u odgovarajuće cjeline. Odmah navesti ciljnu publiku i ograničenja. Bez lažnog datuma završetka, aktivnog linka ili izmišljenog broja stranica.
- [x] Provjeriti da generisanje plana i učitavanje Pomoći podnose planirane stavke bez datoteka. Očuvati stare oznake i postojeće veze pri promjeni naziva UP-017.
- [x] Povezati svaku uočenu razliku sa oznakom, ekranom, ulogom i očekivanim ishodom. Zasebno voditi ispravke teksta, promjene pristupa i buduće poslovne zadatke.
- [x] Uskladiti planirane statuse u lokalnom planu i postojećoj Notion evidenciji. Zabilježiti stvarni ishod sinhronizacije.

**Provjera** — zbir postojećih tekstova je 22 + 15 + 14 = 51. Dodavanjem devet planiranih oznaka dobija se 60. Nijedna planirana stavka ne smije postati dostupna korisnicima samo zato što postoji u evidenciji.

## 02. Pristup uputstvima

| Grupa | Oznake | Gost, klijent, fiskalni korisnik i radnik agencije | Administrator agencije | Administrator platforme |
|---|---|---|---|---|
| Javna pomoć, 55 | UP-001 do UP-049 i UP-054 do UP-059 | Da | Da | Da |
| Zajednička administratorska, 2 | UP-052 i UP-053 | Ne | Da | Da |
| Samo platforma, 3 | UP-050, UP-051 i UP-060 | Ne | Ne | Da |
| Ukupno dostupnih nakon završetka | 60 | **55** | **57** | **60** |

Javni katalog ostaje na 55 uputstava za sve. Dodatne oznake računaju se preko zaštićenih menija. Mogućnost čitanja javnog objašnjenja ne daje poslovna prava, pristup tuđoj firmi ili licencu za prodaju.

- [x] Prvo zatvoriti javni pristup UP-050. Promijeniti oznaku pristupa i putanju HTML-a i PDF-a, ukloniti javne kopije i provjeriti stare linkove, pretragu i keš. Ne pretpostavljati da se ranije preuzete kopije mogu povući.
- [x] Zadržati postojeću privatnu stranicu UP-051 u meniju **Pretplate → Uputstvo za pretplate**. Predvidjeti objedinjenu stavku **Administratorska uputstva** za svih pet privatnih vodiča platforme i odgovarajuće dvije stavke za administratora agencije u Podešavanjima.
- [x] Razdvojiti opis publike od obavezne serverske kontrole. Za stranice, HTML prikaz, PDF i preuzimanje provjeriti aktivnu sesiju i ulogu `admin` ili, samo za UP-052/053, `admin_agencije`. Nepoznatu privatnu oznaku ili nevažeće pravilo odbiti.
- [x] Polazne tačke su [javni katalog](../src/lib/user-guides.ts), [javna ruta fajla](../src/app/pomoc/%5Boznaka%5D/fajl/route.ts), [privatna stranica](../src/app/admin/pretplate/uputstvo/page.tsx) i [zaštićena datoteka](../src/app/admin/pretplate/uputstvo/fajl/route.ts). Provjeriti stvarnu putanju, dozvoljeni format i vezu oznake sa fajlom. Sačuvati zaštitu HTML prikaza, `private, no-store` za privatne fajlove i uključivanje potrebnih datoteka u [Next konfiguraciji](../next.config.ts).
- [x] Pregledati i javne UP-004, UP-032, UP-048 i UP-049 koji su ranije povezani sa ekranima platforme. Zadržati objašnjenje kome se korisnik obraća, a osjetljive administratorske korake i slike izdvojiti u odgovarajući privatni dodatak. Posebno provjeriti rezervne kopije i objavu sajta.
- [x] Provjeriti da zbirni izvještaji, linkovi između vodiča, PDF prilozi, pretraga i Notion ne otvaraju privatni sadržaj javnosti. Koristiti samo dozvoljene metapodatke u evidencijama.
- [x] Testirati prelazak sa prijavljenog admina na gosta i promjenu uloge u istoj sesiji. Potvrditi da stari link do UP-050 više ne vraća fajl i da privatni UP-051 ostaje čitljiv aktivnom adminu platforme.

**Provjera** — prije izrade novih vodiča javno ostaje 49 postojećih oznaka. Dva postojeća privatna vodiča vidi samo platforma. Za planirane privatne vodiče provjeriti pravilo pristupa bez objavljivanja praznih fajlova.

## Pravilo za svaki tekst u koracima 03–06

1. Otvoriti izvorni HTML i PDF, odgovarajući meni, stranicu i serversku radnju. Kada se tekst i ponašanje razlikuju, provjeriti konkretan slučaj i evidentirati spornu poruku.
2. Na početku navesti korisnika, potrebna prava, firmu, godinu, status perioda, paket, modul i licencu samo gdje su bitni. Dati tačnu putanju kroz meni.
3. Prikazati jedan uobičajen primjer od početka do kraja. Koristiti nazive dugmadi sa ekrana i pokazati gdje se vidi rezultat, broj dokumenta, status ili iznos.
4. Obraditi najmanje jednu relevantnu prepreku. Razlikovati istek, ručno ograničenje, manjak prava, popunjenu kvotu, zaključan period, nedovršeno podešavanje i prekid spoljnog servisa.
5. Objasniti šta korisnik može sam da uradi, kada treba da stane i kome da se obrati. Ne nuditi ponavljanje već uspjele radnje. Za grešku bez razjašnjenog ishoda prvo provjeriti istoriju.
6. Povezati srodna uputstva u okviru dozvoljene publike. Javni tekst mora biti razumljiv i bez pristupa privatnom linku. Ukloniti stare tvrdnje i iz osnovnog teksta, slika i dodataka.
7. Pratiti [pravila projekta](../AGENTS.md), [arhitekturu](../docs/architecture.md), [računovodstvene tokove](../docs/accounting/) i [pravila pretplata](16A_Plan_implementacije_prve_faze_pretplata.md). Provjeriti stvarni ekran prije označavanja koraka.

## 03. Oblasti 01 do 04

### Oblast 01 — Početak rada, firme, korisnici i podešavanja

- [x] **UP-001 — Prvi ulazak i snalaženje u programu.** Pokazati prijavu, izbor firme i godine, Dashboard, traku „Samo pregled“, razlog ograničenja i kontakt. Na istom dokumentu uporediti čitanje, štampu i izvoz sa blokiranim unosom, uređivanjem, brisanjem i knjiženjem. Objasniti povratak pristupa poslije obnove i nezavisnost fiskalne prodaje.
- [x] **UP-003 — Otvaranje firme i poslovne godine.** Pokazati provjeru slobodnog mjesta, unos firme, prvu godinu, račun banke i dodjelu pristupa. Objasniti aktivne firme, arhivu, ponovnu aktivaciju i posebno označenu demonstracionu firmu. Primjer sa 10 od 10 mjesta mora objasniti zašto postojeći podaci ostaju dostupni.
- [x] **UP-048 — Korisnici i prava pristupa.** Razdvojiti aktivne administratore i radnike koji troše mjesto od klijenata i naloga samo za fiskalizaciju. Prikazati poziv, aktivaciju, pristup konkretnoj firmi, modulu i radnji. Uporediti korisnika bez prava knjiženja sa korisnikom čijoj agenciji modul nije uključen.
- [x] **UP-049 — Podešavanja i održavanje rada.** Razgraničiti šablon firme, lokalna podešavanja, upozorenja i pregled aktivnosti. Pokazati kada administrator agencije vidi „Moja pretplata“ i „Automatizacije i kvote“. Za radnika objasniti kome prijavljuje problem. Provjeriti javne slike platformskih poslova.

**Provjera oblasti** — radnik razumije zašto je unos blokiran. Administrator zna gdje da provjeri potrošnju mjesta i kome da se obrati za izmjenu ugovora. Detaljno podešavanje ide u UP-052.

### Oblast 02 — Dokumentacija, mail, OneDrive i automatizacije

- [x] **UP-006 — Prijem i obrada dokumenata.** Pratiti jedan prilog od „Primljeno“ preko dopune podataka i prenosa u KUF do knjiženja i arhive. Pokazati nepotpun prilog, duplikat i slučaj kada je račun proknjižen, a premještanje fajla čeka. Ponavlja se samo nedovršeni dio.
- [x] **UP-007 — Mail i OneDrive: podešavanja i tok.** Razlikovati četiri usluge — SEP za izlazne račune, automatske izvode, prijem dokumenata mejlom i OneDrive arhivu. Za svaku odvojiti pravo, dodjelu firmi i tehničku vezu. Prikazati mapiranje foldera, provjeru naloga, obradu priloga i grešku arhiviranja. Pokazati zajedničko mjesto za prijem i knjiženje izvoda, kao i jedno OneDrive mjesto za obje podržane arhive iste firme.
- [x] **UP-017 — Automatska obrada i kontrole.** Promijeniti naslov u **Automatsko preuzimanje i knjiženje bankovnih izvoda**. Objasniti dodjelu mjesta, uključivanje obrade, račun banke, pravila i preduslove. Prikazati termin u 10:00, moguće čekanje na SEP, razlog za ručnu provjeru i kontrolu kartice banke nakon knjiženja.

**Provjera oblasti** — korisnik razlikuje prijem fajla, unos u knjigu, knjiženje i arhiviranje. Dodijeljeno mjesto samo po sebi ne potvrđuje uspješno izvršavanje. Noćni SEP dobija zaseban UP-053.

### Oblast 03 — Knjigovodstvo, KIF/KUF i bankovni izvodi

- [x] **UP-002 — Tok rada i mjesečne kontrole.** Složiti kontrolnu listu od prijema i zaostalih automatizacija do KIF/KUF, izvoda, neproknjiženih stavki, PDV-a, bilansa i zaključavanja. Uključiti provjeru fiskalizovanih računa koji čekaju knjiženje prije zatvaranja perioda.
- [x] **UP-004 — Partneri i poslovne jedinice.** Pokazati pretragu po nazivu i identifikatoru prije dodavanja, razliku između globalnog i lokalnog zapisa, izbor jedinice i ispravku dozvoljenih podataka. Na ino primjeru odvojiti podatke partnera od izbora vrste prometa na dokumentu.
- [x] **UP-005 — Kontni plan i šeme knjiženja.** Uporediti globalni konto, izmjenu za firmu, analitički konto sa partnerom i preuzimanje šeme od šablona. Provjeriti rezultat na predlogu knjiženja. Za ranije proknjižene stavke uputiti na UP-054.
- [x] **UP-008 — Početno stanje i uvoz.** Prikazati pripremu Excel fajla, kolone, identifikaciju partnera, analitiku i kontrolu zbira prije knjiženja. Objasniti ispravku nepoznatog konta i neuravnoteženog uvoza. Prije ponavljanja provjeriti postoji li početno stanje.
- [x] **UP-009 — Unos i knjiženje naloga.** Prikazati nacrt, iznos duguje i potražuje, partnera, provjeru ravnoteže, knjiženje i štampu. Na kartici i bruto bilansu pokazati da ulaze samo važeći proknjiženi nalozi. Navesti ograničenja ispravke naloga nastalog iz drugog modula.
- [x] **UP-010 — Otvorene stavke i glavna knjiga.** Uskladiti naziv „Predloži po starosti“. Prikazati tačan iznos, ručno povezivanje i provjeru preostalog salda na kartici. Za više računa i poništavanje povezivanja uputiti na UP-055.
- [x] **UP-011 — Ulazni računi i KUF.** Ispraviti tvrdnju da je dopuna moguća samo dok je nalog nacrt. Pokazati naknadni račun u istoj knjizi i „Dodaj na nalog“ kada su dozvoljeni knjigovodstveni upisi, korisnik ima prava, periodi su otvoreni i knjiženje je uravnoteženo. Provjeriti isti broj naloga, samo nove stavke i ispravan zbir.
- [x] **UP-012 — Uvoz računa i rad sa MAPR-om.** Prikazati QR, grupni uvoz, kontiranje i rezultat sa uspješnim računom, duplikatom i greškom. Prije ponovnog pokušaja provjeriti koje su stavke već unesene i izdvojiti samo neuspjele.
- [x] **UP-013 — Izlazni računi i KIF.** Uporediti ručni unos, preuzimanje iz prodaje i SEP. Pokazati „Čekaju knjiženje“ → „Završi knjiženje“ za već fiskalizovan račun po obnovi knjigovodstva. Provjeriti vezu sa KIF i nalogom bez ponovne fiskalizacije.
- [x] **UP-014 — Ispravke i brisanje u KIF/KUF.** Razdvojiti brisanje nacrta, dozvoljenu ispravku, postupak sa proknjiženim računom i fiskalni storno. Prikazati provjeru zavisnosti, godine, PDV perioda, promjene zajedničkog naloga i preostalih računa. Brisanje knjigovodstvenog zapisa ne predstavljati kao fiskalnu korekciju.
- [x] **UP-015 — Uvoz i kontrola izvoda.** Uporediti ručni uvoz, preuzeti fajl i automatsku obradu. Prikazati račun, broj izvoda, datum, početno i završno stanje, promet i duplikate. Pokazati kada se obrada mora zaustaviti zbog pogrešnog zbira ili nečitljivog fajla.
- [x] **UP-016 — Pravila i knjiženje izvoda.** Pokazati primjenu pravila, partnera, vezu sa računom, pregled i knjiženje naloga. Objasniti ograničenje standardnog ekrana na jednu raspodjelu po stavci i odvojeni postupak povezivanja više stavki u UP-055. Provjeriti posljedice vraćanja izvoda u nacrt.

**Provjera oblasti** — na demonstracionom primjeru uskladiti dokument, knjigu, nalog, karticu i saldo. Provjeriti zaključanu godinu i PDV period. Za spornu poruku vidjeti N03, za raspodjelu uplate N04.

### Oblast 04 — Blagajna, virmani i putni nalozi

- [x] **UP-018 — Pregled blagajne i dostupne cjeline.** Pokazati da ulaz u Blagajnu vodi na putne naloge. Navesti dostupne relacije i podešavanja. Izostaviti korake za blagajnički dnevnik, uplatnice i isplatnice dok ne budu dostupni.
- [x] **UP-019 — Virmani i nalozi za plaćanje.** Prikazati izradu, provjeru primaoca i računa, razliku između „Koristi“ i „Otvori“, štampu i ponovnu štampu. Objasniti da štampanje ne izvršava uplatu. Posebno provjeriti nacrt u režimu „Samo pregled“ prije obećanja da se može odštampati.
- [x] **UP-020 — Putni nalozi.** Proći podešavanja, relaciju, domaće i ino putovanje, dnevnice, troškove, obračun, knjiženje i štampu. Pokazati punu knjiženu obavezu i zasebnu akontaciju. Objasniti šta preuzima šablon, posebno šemu knjiženja, i provjeriti put preko kraja godine.

**Provjera oblasti** — za obavezu od 150 € i akontaciju od 50 € objasniti knjiženje pune obaveze i zasebno poravnanje od 50 €, uz preostalih 100 €. U ovoj oblasti zasad nema novog uputstva.

## 04. Oblasti 05 do 08

### Oblast 05 — OFFICE fiskalizacija

- [x] **UP-021 — Izdavanje izlazne fakture.** Odvojiti OFFICE licencu firme od pretplate agencije. Pratiti kupca, stavke, nacrt, provjeru, fiskalizaciju, štampu i knjigovodstveni rezultat. Pokazati uspješnu prodaju uz odloženo knjiženje kada računovodstvo istekne.
- [x] **UP-022 — Ino kupci i poreski podaci fakture.** Na domaćem i stranom primjeru pokazati državu, vrstu i vrijednost identifikatora, uključujući strani PDV broj. Odvojiti podatke kupca od poreskog tretmana dokumenta. Pokazati provjeru greške prije ponavljanja slanja.
- [x] **UP-023 — Avansi i konačni računi.** Primjer fakture od 1.000 € sa avansom od 300 € voditi kroz izdavanje, izbor avansa, rezervaciju, korišćenje i konačni obračun. Pokazati 700 € preostalo za plaćanje i posebno koliko avansa ostaje raspoloživo. Objasniti nedovršeno poravnanje.
- [x] **UP-024 — Neuspjela fiskalizacija i storno.** Razlikovati odbijanje, nepoznat ishod, potvrđen račun i naknadnu korekciju. Prije ponavljanja tražiti provjeru statusa i istorije. Pokazati kada se nastavlja postojeći pokušaj, kada se radi storno i šta ostaje moguće nakon isteka licence.
- [x] **UP-025 — Dostava računa i fiskalni promet.** Prikazati PDF, adresu primaoca, pregled i slanje, istoriju i ponavljanje neuspjele dostave. Uskladiti fiskalni pregled, filtere i izvoz. Neuspjela dostava već izdatog računa ne zahtijeva njegovo ponovno izdavanje.

**Provjera oblasti** — pokazati četiri nezavisna ishoda na istom računu, odnosno fiskalizaciju, knjiženje, dostavu i naplatu u granicama podržanog prikaza. Nema dodatnog OFFICE vodiča.

### Oblast 06 — Robno poslovanje i zalihe

- [x] **UP-026 — Artikli i magacini.** Pokazati razliku robe i usluge, grupu, jedinicu mjere, cijenu, stopu i magacin. Razjasniti pristup šifarniku za fiskalnu prodaju kada puni robni modul nije ugovoren. Provjeriti firmu i magacin prije rada.
- [x] **UP-027 — Nabavka i domaća kalkulacija.** Proći ručni unos i MAPR, troškove i završavanje. Na 100 komada sa nabavnom vrijednošću od 1.000 € i 100 € zavisnih troškova pokazati 11 € po komadu prije drugih korekcija. Provjeriti lager i postojeću vezu sa KUF prije novog unosa.
- [x] **UP-028 — Promet robe i povrat dobavljaču.** Razdvojiti prenos između magacina, popis, otpis, nivelaciju i povrat dobavljaču. Pokazati posljedicu po količinu ili vrijednost i odvojene statuse robnog dokumenta i nacrta naloga. Povrat kupca tretirati zasebno.
- [x] **UP-029 — Zalihe i robni izvještaji.** Uskladiti filtere za datum, magacin i artikal. Na istoj robi uporediti lager, promet na kartici i vrijednost zaliha. Ako postoji razlika, provjeriti datum, status i izvorni robni dokument.

**Provjera oblasti** — do svakog opisanog postupka mora se moći doći konkretnim podmenijem. Razlikovati pripremljene naslovne ekrane i funkcionalne postupke u podmenijima.

### Oblast 07 — POS kase i smjene

- [x] **UP-030 — Priprema kase i prodaja.** Pokazati licencu za svaku kasu, izbor uređaja i ENU, operatera, magacina, smjene i načina plaćanja. Razdvojiti testni depozit od ograničenja produkcijskog obrasca. Prikazati dvije kase iste firme sa različitim rokovima.
- [x] **UP-031 — POS ispravke i pregledi.** Prikazati završetak započetog slanja, povrat i korekciju ranijeg računa i zatvaranje smjene poslije isteka. Nova prodaja i nova smjena ostaju blokirane. Razlikovati posljednjih 200 računa od **POS → Fiskalni računi → Čekaju obradu**, pojedinačnu obradu virmana, zbirnu obradu gotovine i kartica i režim bez knjigovodstva.

**Provjera oblasti** — istek jedne kase ne zaustavlja drugu aktivnu kasu. Odvojiti poslove kasira iz UP-056 od naknadne obrade pazara u agenciji.

### Oblast 08 — Radnici, plate i ugovori

- [x] **UP-032 — Radnici i podešavanja obračuna.** Razlikovati zaposlenog na platnom spisku od naloga korisnika programa koji troši mjesto. Pokazati zaposlenje, radno mjesto, vrijeme, osnovice, konta i period važenja. Objasniti granice trenutno dostupnih podešavanja.
- [x] **UP-033 — Mjesečni obračun i knjiženje plata.** Prikazati mjesec, sate, izmjene, ponovni obračun, kontrole i knjiženje. Za kopiranje objasniti „Samo pojedinačno“, prava za masovni rad i razliku između „Kopirano i obračunato“ i proknjiženog obračuna.
- [x] **UP-034 — Platne liste i obrasci.** Pokazati provjeru platne liste prema rekapitulaciji, virmanima i dostupnim obrascima IOPPD, OPP-ND i M-4. Razdvojiti štampu, izvoz XML-a i prenos prema IRMS-u. Navesti koji problem treba otkloniti prije ponovnog izvoza.
- [x] **UP-035 — Ugovori i povezivanje sa IRMS-om.** Prikazati pripremu ugovora, nacrt, poređenje postojećeg radnika i selektivni uvoz. Na primjeru dva radnika pokazati kako odabrati samo potrebnu promjenu i izbjeći duplikat.

**Provjera oblasti** — korisnik prepoznaje preskočenu firmu i može provjeriti svaki rezultat prije knjiženja. Posebno navesti šta još nije podržano za obustave, arhivu i rasknjižavanje. Masovni tok ide u UP-057.

## 05. Oblasti 09 do 12

### Oblast 09 — Osnovna sredstva, PDV i završni račun

- [x] **UP-036 — Registar i obračun amortizacije.** Pratiti sredstvo od nabavke i aktiviranja do obračuna, knjiženja i kartice. Pokazati ograničenja vraćanja posljednjeg zavisnog obračuna u nacrt, provjeru otvorene godine i posljedicu za automatski nalog.
- [x] **UP-037 — Prodaja i poreska amortizacija.** Pokazati provjeru prethodnih obračuna, prodaju ili otuđenje i preostalu vrijednost. Razdvojiti knjigovodstveni i poreski pregled i navesti kako provjeriti iznos nakon promjene.
- [x] **UP-038 — Periodi i kontrola PDV-a.** Pratiti dokument od KIF/KUF do odgovarajućeg perioda. Provjeriti vrstu prometa na dokumentu, račune koji čekaju knjiženje i razlog odstupanja. Razlikovati otvaranje postojećeg pregleda od stvaranja novog perioda u režimu „Samo pregled“.
- [x] **UP-039 — PDV prijava i zaključavanje.** Proći pripremu, kontrolu, ispravku, knjiženje, XML, štampu, zaključavanje i arhivu. Pokazati posljedice zaključavanja za povezani dokument i kako se razlikuju lokalno sačuvana prijava i postupak na IRMS-u.
- [x] **UP-040 — Priprema i zaključna knjiženja.** Redom provjeriti otvorene dokumente, privremene naloge, odložena knjiženja, bruto bilans, predlog zatvaranja i zaključavanje godine. Objasniti kada treba stati zbog razlike, a kada preći na UP-058.
- [x] **UP-041 — Obrasci i izvoz završnog računa.** Uskladiti prikaz bilansa stanja i uspjeha, statističkog aneksa, poreza na dobit, ručnih korekcija, XML-a i arhive. Razlikovati ponovno računanje od pregleda sačuvane verzije. Lokalni izvoz sam po sebi ne potvrđuje prihvat na portalu.

**Provjera oblasti** — jedan demonstracioni dokument pratiti kroz knjigu, period i izvještaj. Prije prelaska godine moraju se prepoznati preostale prepreke i duplo početno stanje.

### Oblast 10 — Izvještaji i IRMS

- [x] **UP-042 — Finansijski i partnerski izvještaji.** Pokazati filter firme, godine, datuma, konta i partnera. Uporediti karticu, bruto bilans, pregled kupaca ili dobavljača i IOS. Navesti kada su štampa, PDF i Excel dostupni prema pravima.
- [x] **UP-043 — Pregledi po oblastima i jedinicama.** Pokazati PDV, plate, lager, karticu artikla i rezultat po jedinici na istom periodu. Objasniti razliku između praznog rezultata, neodgovarajućeg filtera i nedostupnog modula.
- [x] **UP-044 — Pristup i pregledi na IRMS-u.** Pokazati firmu, ovlašćenje i sertifikat. Razlikovati ranije sačuvane prijave od novog očitavanja obaveza, analitičke kartice i osiguranika. Za preuzimanje originalnog PDF-a objasniti zavisnost od servisa i sertifikata.
- [x] **UP-045 — Prenos PDV i IOPPD prijava.** Odvojeno prikazati pripremu, provjeru, prenos, validaciju, čuvanje i ponovno čitanje. Prije zamjene postojeće nepotpisane prijave provjeriti period i sadržaj. Jasno navesti da čuvanje nije dokaz potpisa ili konačne predaje.

**Provjera oblasti** — uz svaki spoljni rezultat razlikovati posljednje lokalno stanje i potvrdu servisa. Ne upisivati da je stvarni prenos testiran dok se to ne provjeri u dozvoljenom okruženju.

### Oblast 11 — Pristup klijenta i direktna fiskalizacija

- [x] **UP-046 — Klijentski portal.** Pokazati prijavu, izbor firme, slanje priloga, preglede i štampu uz dodijeljena prava. Kada pretplata računovodstva istekne, objasniti zadržani pregled postojećih podataka i blokadu novog slanja dokumentacije.
- [x] **UP-047 — Direktni fiskalni portal.** Pokazati kupce, artikle, OFFICE, POS, dostavu i izvještaje prema ovlašćenjima. Uporediti firmu samo sa OFFICE licencom, firmu samo sa POS kasom i firmu sa obje usluge. Objasniti šta se dešava sa prodajom i knjiženjem kada agenciji istekne paket.

**Provjera oblasti** — korisnik prepoznaje da li je na klijentskom ili fiskalnom portalu, koju uslugu ima i kome prijavljuje problem. Kratki vodič za prvi rad ide u UP-059.

### Oblast 12 — Administracija platforme

- [x] **UP-050 — Platformska fiskalna administracija.** Poslije zaštite u koraku 02 uskladiti firmu, profil, jedinicu, operatera, sertifikat, ENU, dodjelu uređaja i dijagnostiku. Ukloniti zastarjelo pravilo o fiksnoj oznaci „KASA-1“. Prikazati jedinstvene oznake za dvije kase, zauzet uređaj, zaštitu postojećih veza i razliku između podešene firme i aktivne licence svake kase.
- [x] **UP-051 — Upravljanje pretplatama i licencama.** Sačuvati nedavno pripremljen vodič i dopuniti samo utvrđene razlike. Provjeriti obojeni status i dugme pored njega, ručno ograničenje i uklanjanje, obnovu, privremeni i trajni GRATIS, paket, limite, izuzetke, dugmad + i −, obračun, platioca, istoriju i zasebne OFFICE/POS rokove. Dodati pokrivenost i primjere. Potpunu deaktivaciju agencije odvojiti od isteka i objasniti provjeru nezavisnog pristupa aktivnih fiskalnih korisnika.

**Provjera oblasti** — admin zna provjeriti razliku između ugovorene cijene i iznosa za naplatu, privremenog i trajnog prava, ručnog ograničenja i isteka. Za postupak od otvaranja do provjere korisničkog naloga uputiti na UP-060.

## 06. Devet novih uputstava

Svaku oznaku povezati sa navedenom oblašću, ciljnom publikom, polaznim ekranom i srodnim vodičima. Pisati kao samostalan postupak. U privatnim vodičima koristiti isključivo demonstracione podatke.

### UP-052 — Moja pretplata, limiti i automatizacije

**Oblast 01 · administrator platforme i administrator agencije · veze sa UP-001, UP-003, UP-048, UP-049 i UP-053.**

1. Otvoriti „Moja pretplata“ iz Dashboarda ili Podešavanja. Prikazati paket, status, posljednji dan, upozorenja i dostupne module.
2. Objasniti šta zauzima mjesto za firmu i korisnika. Prikazati potrošnju, dodatna mjesta i primjer kada su sva mjesta zauzeta.
3. Otvoriti „Automatizacije i kvote“. Za četiri automatizacije odvojiti ugovoreni broj, dodatke, posebnu dozvolu, dodjelu i tehničku postavku.
4. Pokazati dodjelu i oslobađanje mjesta. Objasniti šta mijenja administrator agencije, a šta samo platforma. Odvojiti ovaj ekran od cjenovnika i naplate.

- [x] **Provjera UP-052** — na primjeru 2 od 2 zauzeta SEP mjesta objasniti mogućnosti za treću firmu i kako potvrditi da je izabrana prava firma.

### UP-053 — Automatsko preuzimanje i knjiženje izlaznih računa sa SEP portala

**Oblast 02 · administrator platforme i administrator agencije · veze sa UP-007, UP-013, UP-017 i UP-052.**

1. Provjeriti pretplatu, dodijeljeno mjesto, uključenu automatizaciju, sertifikat, firmu, KIF knjigu i šemu knjiženja.
2. Prikazati planirani termin u 04:00. Za 15. mart objasniti obuhvat od 1. do 14. marta, a za 1. mart cijeli februar. Razlikovati noćnu obradu izlaznih računa i ručni uvoz.
3. Pokazati rezultate preuzimanja i knjiženja, duplikate, zaključan period, nedostajuću šemu i prekid servisa. Navesti gdje se vidi posljednji pokušaj u granicama postojećeg prikaza.
4. Prije ponavljanja uporediti već primljene račune i KIF. Objasniti uticaj nedovršenog SEP-a na automatske izvode.

- [x] **Provjera UP-053** — korisnik razlikuje „nije pokrenuto“, „preuzeto“ i „proknjiženo“ čak i kada ekran nema jedinstven zbirni status. Ne pripisivati ovaj raspored ulaznom KUF-u.

### UP-054 — Zamjena konta na proknjiženim nalozima

**Oblast 03 · javno · veze sa UP-005 i UP-009.**

1. Otvoriti [zamjenu konta](../src/app/agencija/nalozi/zamjena-konta/page.tsx). Provjeriti aktivnu firmu, godinu, prava i zaključavanja.
2. Odabrati trenutni i novi aktivni konto, vrstu naloga i raspon datuma. Kliknuti „Prikaži stavke“ i provjeriti obuhvat i analitiku.
3. Prije potvrde provjeriti broj stavki, partnera i eventualne zabrane. Poslije promjene kriterijuma ponoviti pregled.
4. Poslije zamjene provjeriti kartice oba konta i ravnotežu naloga. Odvojiti promjenu ranijih stavki od izmjene šeme za buduća knjiženja.

- [x] **Provjera UP-054** — demonstrirati ispravan pregled i primjer u kojem korisnik treba odustati zbog pogrešnog obuhvata ili zaključavanja.

### UP-055 — Zatvaranje otvorenih stavki kupaca i dobavljača

**Oblast 03 · javno · veze sa UP-010 i UP-016.**

1. Na [zatvaranju stavki](../src/app/agencija/nalozi/zatvaranje-stavki/page.tsx) izabrati datum, konto i partnera. Objasniti dugovnu i potražnu stranu.
2. Prikazati „Zatvori po tačnom iznosu“, „Predloži po starosti“ i „Poveži označene stavke“. Uporediti jednu uplatu za više računa i više uplata za jedan račun.
3. Povezati uplatu od 250 € sa starijim računom od 100 € i novijim od 200 €. Provjeriti zatvoreni prvi račun i preostalih 50 € na drugom.
4. Prikazati poništavanje jedne veze i obim grupnog poništavanja. Provjeriti karticu bez ponovnog knjiženja izvoda.

- [x] **Provjera UP-055** — poslije poništavanja korisnik može objasniti otvoreni saldo i razliku između zatvaranja stavki i raspodjele direktno na izvodu.

### UP-056 — Svakodnevni rad kasira

**Oblast 07 · javno · veze sa UP-030 i UP-031.**

1. Napraviti kratak vodič za rad uz kasu. Prije smjene provjeriti firmu, kasu, operatera, magacin i status licence.
2. Pokazati otvaranje smjene, izbor artikla, količinu, provjeru korpe, jedan podržan način plaćanja, izdavanje i ponovnu štampu.
3. Za prekid veze prvo provjeriti postojeći pokušaj. Pokazati kako pronaći raniji račun i kada tražiti ovlašćenog korisnika za korekciju.
4. Prikazati provjeru pazara, zatvaranje smjene i postupak kada licenca istekne tokom rada.

- [x] **Provjera UP-056** — kasir može završiti smjenu i pronaći postojeći račun bez pokretanja nove prodaje. Ukloniti administratorske i knjigovodstvene detalje iz brzog vodiča.

### UP-057 — Kopiranje i masovna obrada plata

**Oblast 08 · javno · veze sa UP-032, UP-033 i UP-034.**

1. Prikazati izbor izvornog i ciljnog mjeseca, pristup firmama, modul i pravo na masovne radnje.
2. Na tri demonstracione firme prikazati spremnu firmu, oznaku „Samo pojedinačno“ i firmu sa preprekom, na primjer postojećim obračunom.
3. Objasniti rezultate za svaku firmu, naknadnu kontrolu sati, zaposlenih, iznosa i eventualno preskočenih obračuna.
4. Pokazati šta je kopirano i ponovo obračunato, šta još treba proknjižiti i kako izbjeći ponavljanje uspješnog dijela.

- [x] **Provjera UP-057** — poslije djelimičnog uspjeha korisnik zna koju firmu otvoriti, kako riješiti prepreku i gdje potvrditi status knjiženja.

### UP-058 — Prelazak u novu poslovnu godinu

**Oblast 09 · javno · veze sa UP-003, UP-008, UP-038 do UP-041.**

1. Na prelazu 2026/2027. pripremiti kontrolu neproknjiženih dokumenata, PDV perioda, otvorenih stavki, amortizacije i bruto bilansa.
2. Odvojiti otvaranje nove godine, zaključna knjiženja i zaključavanje stare godine. Provjeriti aktivnu godinu prije svake radnje.
3. Uporediti automatski pripremljeno početno stanje sa ručnim unosom ili uvozom. Objasniti kako se prepoznaje postojeći nalog i šta se provjerava prije ponovne pripreme.
4. Uporediti završna salda prenosivih konta sa početnim stanjem i analitikom po partnerima. Navesti kada zaustaviti postupak zbog razlike.

- [x] **Provjera UP-058** — korisnik zna otvoriti staru godinu za pregled i utvrditi da početno stanje nije uneseno dva puta.

### UP-059 — Prvi koraci za korisnike fiskalizacije

**Oblast 11 · javno · veze sa UP-021, UP-024, UP-030, UP-047 i UP-056.**

1. Od prijave do prepoznavanja aktivne firme pokazati razliku između klijentskog i direktnog fiskalnog portala.
2. Prikazati kratko grananje za OFFICE, samo POS ili obje usluge. Provjeriti dodijeljeni pristup, spremnost i odgovarajuću kasu.
3. Na demonstracionom primjeru korisnika usmjeriti do prve fakture ili prve smjene, provjere rezultata i štampe. Jasno označiti demo režim.
4. Za nedostupan meni, istek licence ili nejasan ishod navesti šta korisnik može provjeriti i koje bezbjedne podatke poslati podršci.

- [x] **Provjera UP-059** — novi korisnik bira odgovarajući postupak bez pristupa administraciji i razumije zašto istek računovodstva ne mora prekinuti fiskalnu prodaju.

### UP-060 — Aktivacija novog korisnika od početka do kraja

**Oblast 12 · samo administrator platforme · veze sa UP-050, UP-051, UP-052, UP-053 i UP-059.**

1. Prvo pronaći postojeću agenciju, firmu i korisnika. Odabrati scenario — nova agencija, direktna OFFICE firma, firma sa više kasa ili postojeći klijent agencije koji dobija fiskalni pristup.
2. Za agenciju prikazati administratora, paket, trajanje, limite, module, mjesta i dodjelu po firmama. Za novu fiskalnu firmu pratiti profil, ovlašćenja, sertifikat, jedinicu, ENU, operatera i kasu prema potrebnoj usluzi.
3. Odvojeno provjeriti OFFICE i svaku POS licencu, platioca, cijenu, početak i kraj. Pokazati primjer trajnog GRATIS sa iznosom za naplatu od 0 € i bez krajnjeg datuma. Provjeriti da nije izmijenjen opšti cjenovnik.
4. Pregledati pristup iz ugla krajnjeg korisnika, aktivne menije, ograničenja i istoriju. Pokazati kako se prepoznaje nepotpuna aktivacija, zauzet uređaj ili već postojeća veza.
5. Završiti kontrolnom listom za predaju korisniku i izborom odgovarajućeg javnog vodiča. Objasniti zaštitu nezavisnog fiskalnog pristupa prije deaktivacije agencije.

- [x] **Provjera UP-060** — svi scenariji imaju očekivanu ulogu, firmu, platioca i prava. Primjer dvije kase mora prikazati zasebnu provjeru svake licence, bez stvarne prodaje ili promjene produkcijskih uslova.

## 07. Slike i demonstracioni primjeri

- [x] Napraviti spisak slika za zamjenu, zadržavanje i dodavanje. Za svaki prikaz odrediti ulogu, putanju, aktivnu firmu, godinu, status i korak koji slika objašnjava.
- [x] Koristiti izmišljenu agenciju, firme, radnike, račune i iznose. Ne preuzimati stvarne podatke iz produkcije, lozinke, tokene, sertifikate, privatne adrese ili identifikatore. Bez upisa probnih poslovnih dokumenata u bazu, fiskalizacije, slanja mejla i podnošenja prijava.
- [x] Obnoviti slike tamo gdje su promijenjeni nazivi, meniji ili statusi. Posebno prikazati „Samo pregled“, kvote, odloženo knjiženje, izbor kase, „Samo pojedinačno“ i administratorski status. U javnim vodičima prikazivati samo primjereni dio ekrana.
- [x] Prikazati i očekivani rezultat, ne samo mjesto klika. Uz sliku dodati kratak opis, čitljiv tekst i napomenu kad je u pitanju simulacija. Upozorenje mora biti razumljivo i bez boje.
- [x] Ugraditi slike u odgovarajući HTML. Provjeriti prikaz bez lokalnih privremenih putanja i spoljnih resursa. Privremene slike ukloniti tek poslije provjere odgovarajućeg PDF-a u koraku 08.

**Provjera** — isti naziv firme, datum, iznos i status moraju se slagati u tekstu i na slikama jednog primjera. Nema izlaganja stvarnih podataka ili privatnog ekrana pogrešnoj publici.

## 08. HTML, PDF i štampa

- [x] Čuvati svaki par u [upustva/](../upustva/) po postupku i pristupu. Koristiti istu oznaku i osnovno ime za HTML i PDF. Izdvojiti privatne datoteke iz javno dostupnih putanja.
- [x] Prije grupne obrade pregledati [skriptu za dopune](../upustva/plan/dopuni-uputstva.py). Uskladiti fiksne datume, verzije, broj ruta, posebne situacije i različit izgled UP-051. Spriječiti da ponovljena obrada duplira dodatke ili obriše ručno pripremljeni sadržaj.
- [x] Pripremiti nove HTML izvore sa ugrađenim slikama, naslovom, oznakom, verzijom, datumom i brojevima stranica. PDF izvesti iz konačnog HTML-a. Uporediti sadržaj, raspored i stvarni broj stranica.
- [x] Pregledati svaku stranicu svakog PDF-a i HTML prikaz u Pomoći. Posebno provjeriti tabele, sitan tekst, podnožja, prelom slike, prazne stranice, prelivanje i slova č, ć, š, ž i đ. Provjeriti čitljivost i na užem ekranu.
- [x] Provjeriti internu navigaciju, preuzimanje, štampu i otvaranje bez prijavljenog korisnika prema pravilima pristupa. Očistiti samo sopstvene privremene slike nakon provjere.
- [x] Za svaki dovršen par ažurirati lokalnu i Notion evidenciju sa stvarnim datumom, putanjom, verzijom i brojem stranica. Pri izmjenama iz koraka 09 ponoviti izvoz i provjeru pogođenih parova.

**Provjera** — postoji 60 jedinstvenih parova za uputstva. Zbirni plan i izvještaj o pokrivenosti su odvojeni dokumenti i ne ulaze u tih 60.

## 09. Pokrivenost ekrana, poruka i posebnih situacija

Prvo obraditi sedam ruta koje nedostaju u ranijem pregledu.

| Ruta | Predloženo uputstvo | Šta provjeriti |
|---|---|---|
| `/admin/pretplate` | UP-051 | Pregled i isteci, filteri i cjenovnik |
| `/admin/pretplate/[agencijaId]` | UP-051, UP-060 | Aktivacija, status, cijena, kvote, obnova i istorija |
| `/admin/pretplate/licence` | UP-051, UP-060 | OFFICE i pojedinačne kase, period, platilac i GRATIS |
| `/admin/pretplate/uputstvo` | UP-051 | Zaštićena stranica i dostupnost fajlova |
| `/agencija/podesavanja/pretplata` | UP-052 | Paket agencije, trajanje, iskorišćenost i obavještenja |
| `/agencija/podesavanja/automatizacije` | UP-052, UP-053 | Raspoloživa mjesta, dodjela firmi i tehnički preduslovi |
| `/agencija/samo-pregled` | UP-001, UP-052 | Razlog, dozvoljene radnje, kontakt i obnova |

- [x] Ponoviti brojanje svih `page.tsx` poslije promjena menija i ruta. Uključiti i nove privatne ulaze. Za API, preuzimanje i serverske radnje koje nijesu stranice voditi zasebne provjere.
- [x] Pregledati svih 109 polaznih razlika i svaku naknadnu. Uz svaku zabilježiti da li mijenja ekran, prava, poslovni tok ili nema uticaja na uputstvo. Pregledati i komponente koje koristi više postupaka.
- [x] Provjeriti dinamičke stranice, štampu, preusmjerenja i pripremljene prazne ekrane. Zadržati razliku između funkcionalnog podmenija i neizgrađene naslovne stranice.
- [x] Uskladiti `pokrivenost.json`, `posebne-situacije.json` i `dopune-manifest.json`. Za svaku rutu navesti obrazloženje pregleda i povezane oznake. Kod novih vodiča dodati odgovarajuće situacije. Ukloniti zastarjele poruke i provjeriti tačne upute za nastavak.
- [x] Potvrditi da je svaka povezana ruta stvarno obrađena u HTML-u i da `data-coverage-review` odgovara datumu pregleda. Privatne administrativne postupke povezati sa privatnim vodičima. Ne dopisivati nevidljiv tekst samo radi prolaska testa.
- [x] Obnoviti kontrolne zbirove izvora tek nakon sadržajnog pregleda. Ponoviti korake 07 i 08 za izmijenjene stranice. Pokrenuti `node scripts/check-user-guide-coverage.cjs` i upisati stvarni rezultat.

**Provjera** — sve aktuelne rute imaju odgovarajuće završeno uputstvo i zapis o pregledu. Broj poslije dodavanja stranica može biti veći od 316. Prolaz skripte sam po sebi ne potvrđuje ispravnost sadržaja ili prava.

## 10. Evidencija, Notion, zbirni plan i planer

- [x] Po oznaci UP uporediti naziv, status, publiku, pravilo pristupa, verziju, putanju, datum izrade ili dopune i broj stranica. Sačuvati prvobitni datum izrade kod dopune. Prebrojati 60 različitih oznaka i provjeriti 55 + 2 + 3.
- [x] Uskladiti [Notion evidenciju](https://app.notion.com/p/43bee1fcb95881aa8cbdff58d0220f96) i lokalne veze. Ažurirati postojeće stranice po trajnoj oznaci, kreirati samo nedostajuće. Privatne vodiče evidentirati bez priloga ili javnih linkova koji zaobilaze prijavu.
- [x] U [generatoru plana](../upustva/plan/generisi-plan.py) i [generatoru pregleda](../upustva/plan/generisi-pregled.py) provjeriti stare datume, fiksne brojeve, verzije, paginaciju, status nedovršenih stavki i linkove ka privatnim datotekama.
- [x] Pokrenuti `python3 upustva/plan/generisi-plan.py` i `python3 upustva/plan/generisi-pregled.py`. Obnoviti i vizuelno provjeriti HTML i PDF za **Plan korisničkih uputstava** i **Pregled pokrivenosti uputstava**.
- [x] Po završenim većim izmjenama uskladiti [trenutno stanje](../CURRENT_STATE.md), [naredne korake](../NEXT_STEPS.md), [dnevnik](../SESSION_LOG.md) i [CSV izvore planera](planer/). Pokrenuti `npm run planer:build`. Ne uređivati generisani Excel ručno. Odvojeni pregled funkcionalnosti nije izvor planera.
- [x] Ako pojedinačna sinhronizacija nije uspjela, navesti tačnu oznaku, razlog i šta još čeka. Status dokumentacije ne koristiti za automatsko zatvaranje razvojnih zadataka.

**Provjera** — zbirni dokumenti i evidencije daju iste brojeve, datume i obim pristupa. Otvoriti uzorak iz svake grupe i provjeriti da link vodi na ispravnu oznaku ili na zaštićeni ulaz.

## 11. Završno testiranje

| Scenario | Očekivani ishod |
|---|---|
| Gost, klijent, fiskalni korisnik, radnik agencije | Dostupno 55 javnih. Privatni sadržaj nije dostupan preko pretrage, direktne adrese, HTML-a, PDF-a ili preuzimanja. |
| Aktivan administrator agencije | Pored javnih otvara samo UP-052 i UP-053. Nema pristupa UP-050, UP-051 i UP-060. |
| Aktivan administrator platforme | Otvara svih 60, uključujući raniji link za UP-051. |
| Odjava, deaktiviran nalog, promijenjena uloga | Novi zahtjev ne vraća prethodno dozvoljenu privatnu datoteku. Provjeriti i ugrađeni prikaz. |
| Stara javna adresa UP-050, druga oznaka ili putanja do privatnog fajla | Javni servis ne vraća privatni sadržaj. Nevažeći i nedovršeni zapisi se odbijaju. |
| Pretraga i navigacija | Oznaka, novi naziv UP-017, pojmovi SEP, KUF, POS, GRATIS i „Samo pregled“ daju samo dozvoljene rezultate. Provjeriti povratak u program. |
| Istek računovodstva uz aktivne licence | Uputstva ostaju dostupna prema ulozi. Tekst pravilno vodi kroz čitanje, odloženo knjiženje i zasebnu prodaju. |
| Dvije kase, različiti rokovi | Tekst razlikuje aktivnu i isteklu kasu, raniji račun, završetak smjene i novu prodaju. |
| Zaključan period, popunjena kvota, djelimičan uspjeh, prekid servisa | Korisnik prepoznaje razlog i sljedeću dozvoljenu radnju bez ponavljanja uspješnog dijela. |

- [x] Proširiti [testove uputstava](../tests/user-guides.test.cjs) prema matrici i pokrenuti `node --test tests/user-guides.test.cjs`.
- [x] Ponoviti `node scripts/check-user-guide-coverage.cjs`, `npx tsc --noEmit`, ciljanu ESLint provjeru promijenjenih izvora i `git diff --check`. Ako je za provjeru pakovanja potreban `npm run build`, izvoditi ga samo kada razvojni server ne radi.
- [x] Provjeriti svih 60 oznaka i oba formata, uključujući zabrane za svaku privatnu oznaku. Za svaku oblast pratiti najmanje jedan primjer od ulaza do provjere rezultata, koristeći demonstracione prikaze ili izdvojene testove.
- [x] Evidentirati šta je provjereno čitanjem koda, šta automatskim testom, šta u pregledniku i šta tek čeka stvarni servis. Ne slati probne poslovne dokumente radi provjere uputstava.

**Provjera** — sve provjere pristupa moraju proći. Za svaku razliku vratiti se na odgovarajući korak, obnoviti zahvaćene datoteke i ponoviti test. Zadaci za razvoj koji ne utiču na tačnost uputstva ostaju otvoreni.

## 12. Isporuka poslije posebne potvrde

- [x] Pripremiti pregled izmjena, rezultate testiranja, broj uputstava po publici i otvorena ograničenja. Provjeriti da u izmjenama nema lokalnih podataka, privremenih slika, kopija ili nepovezanih fajlova.
- [x] Nakon provjere tipova poslati dogovorene izmjene na main. Potvrđeno da lokalna i udaljena grana sadrže `8ce1a62`.
- [ ] Produkcijsku objavu izvršiti po potvrdi za sajt Knjigovodstvo.
- [ ] Prije objave provjeriti sadržaj isporuke, paket privatnih fajlova i postupak vraćanja prethodne verzije. Poslije objave ponoviti provjere pristupa za goste i obje administratorske uloge, posebno stare UP-050 adrese i prikaz UP-051.
- [ ] Ako se privatni vodič može otvoriti javno, odmah ograničiti pristup i obustaviti isporuku dok se problem ne otkloni. Povratak na staru verziju mora zadržati zaštitu UP-050. Kod drugih problema provjeriti prethodnu stabilnu verziju, vratiti je po potrebi i ponoviti provjere.
- [ ] Upisati odvojeno šta je završeno lokalno, šta je poslato u repozitorijum i šta je stvarno provjereno na produkciji.

**Završni kriterijum** — korisnik dobija tačan vodič za svoju ulogu. Svih 60 oznaka ima provjeren par datoteka, evidenciju i vezu sa stvarnim postupkom. Razvojne stavke ostaju odvojene od isporuke uputstava.

## Registar nedostataka i predloga

Ovdje su objedinjeni nalazi iz pregleda svih 12 oblasti. Oznake **N** čuvaju 14 pojedinačno izdvojenih tema iz dogovora. Oznake **D** prate održavanje dokumentacije. Oznake **F** upućuju na postojeće razvojne stavke u [NEXT_STEPS.md](../NEXT_STEPS.md). Isti problem sa dvije oznake vodi se kao jedan zadatak. Redosljed je preporuka za provjeru, bez roka ili odobrenja razvoja.

**Kako čitati nalaze.** „Potvrđeno“ označava stanje u pregledanim fajlovima ili kodu. „Provjeriti“ označava mogući problem koji treba ponoviti u radu. „Ograničenje“ je granica trenutnog postupka. „Predlog“ je moguća buduća funkcija. Kod svake ispravke kasnije provjeriti navedeni ishod i obnoviti povezana uputstva.

### 14 izdvojenih tema

| ID i vrsta | Nalaz i povezano uputstvo | Sljedeća provjera ili uslov za zatvaranje |
|---|---|---|
| N01 · potvrđeno, prioritet za pristup | **UP-050 je javno dostupan** iako opisuje administraciju platforme. | Riješiti u koraku 02. Provjeriti stare i nove linkove, pretragu i preuzimanja. Samo aktivni admin platforme dobija sadržaj. |
| N02 · predlog | **Status automatizacija** nije dovoljno jasan kada postoji dodjela bez spremne konfiguracije. UP-007, 017, 052, 053. | Na jednom mjestu razlikovati ugovorenu kvotu, dodjelu, uključivanje, spremnost, posljednji pokušaj, uspjeh, čekanje i razlog greške. |
| N03 · potvrđena poruka | [Neproknjiženi KIF/KUF](../src/app/agencija/racuni/neproknjizeno/page.tsx) sadrži opštu poruku da se proknjižen nalog ne može dopuniti. Za dozvoljenu dopunu novim računima to može zavesti korisnika. UP-011, 013, 014. | Provjeriti kada se poruka prikazuje. Uputstvo uskladiti odmah u koraku 03, a u programu kasnije prikazati stvarnu prepreku. Testirati dozvoljenu dopunu i stvarno zaključan period. |
| N04 · ograničenje, F65 | **Jedna uplata za više računa direktno na izvodu.** Standardni ekran nema punu raspodjelu po više računa. UP-016, 055. | Omogućiti kontrolu ukupne raspodjele, preostalog iznosa i poništavanja. Do tada objasniti zasebno zatvaranje otvorenih stavki. |
| N05 · provjeriti | **Štampa nacrta virmana u režimu „Samo pregled“.** [Radnja štampe](../src/app/agencija/virmani/actions.ts) može preskočiti promjenu statusa, dok [stranica štampe](../src/app/stampa/virmani/page.tsx) očekuje štampan nalog. UP-019. | Ponoviti sa nacrtom, ranije štampanim i mješovitim izborom. Potvrditi ispravnu štampu dozvoljenih dokumenata bez promjene podataka u režimu pregleda. |
| N06 · provjeriti | **Promjena podrazumijevane kase** u [podešavanjima portala](../src/app/portal/podesavanja/page.tsx) možda prenosi magacin ili način plaćanja prethodne kase. UP-030, 047, 050, 056. | Pripremiti dvije različito podešene kase i provjeriti izbor, čuvanje i ponovno otvaranje. Promjena izbora mora očuvati zasebne vrijednosti obje kase. |
| N07 · ograničenje | **Početni gotovinski depozit u produkciji.** Postojeći obrazac ima ograničenje za stvarnu prijavu. UP-030, 050, 056. | Prije proširenja provjeriti podršku fiskalnog servisa, potvrdu, grešku i ponavljanje bez duplog depozita. Ne predstavljati test kao produkcijsku potvrdu. |
| N08 · ograničenje, F40 | **Blagajna** vodi na putne naloge. Nedostaju dnevnik, uplatnice i isplatnice. UP-018. | Zasebno definisati dokumente, saldo, knjiženje i štampu. Tek po izradi razmotriti novi vodič. |
| N09 · predlog | **Akontacija putnog naloga** i poravnanje vode se odvojeno od knjiženja pune obaveze. UP-020. | Predvidjeti vezu sa isplatom, povratom i poravnanjem. Provjeriti da nema dvostrukog umanjenja obaveze. |
| N10 · potvrđeno u pregledu | **Robno → Nabavka, Prodaja i Zalihe.** Naslovni ulazi mogu prikazati pripremni ekran iako konkretni podmeniji rade. UP-026 do UP-029. | Povezati ih sa stvarnim pregledima ili postojećim odredištima. Odvojiti ovaj zadatak od funkcija F122–F125. |
| N11 · predlog | **Storno putnog naloga** zahtijeva poseban kontrolisan postupak. UP-020. | Definisati statuse, zavisnosti, nalog za knjiženje, zaključavanja, prava i trag promjene. |
| N12 · predlog | **Putovanje kroz više država** zahtijeva razradu po dionicama. UP-020. | Utvrditi način unosa vremena, država i dnevnica. Testirati prelazak granice i godine prije opisa postupka. |
| N13 · predlog | **Priprema virmana iz KUF računa** nije zaokružen tok. UP-011, 019. | Prenijeti provjerene podatke dobavljača, iznos, račun i poziv na broj. Kontrolisati ranije pripremljen virman i ostatak za plaćanje. |
| N14 · predlog | **Grupna priprema virmana** iz više obaveza. UP-019. | Razlikovati buduću pripremu više naloga od postojeće štampe odabranih naloga. Prikazati ispravne, preskočene, duplikate i greške po nalogu. |

N01 ulazi u plan pristupa. N02–N14 ostaju za kasniji razvoj ili provjeru. Ako se sumnja iz N05 ili N06 ne potvrdi, upisati uslove i stvarni rezultat umjesto otvaranja nepotrebne ispravke.

### Nedostaci dokumentacije i evidencije

| ID | Nalaz | Gdje se rješava |
|---|---|---|
| D01 | Raniji tekstovi ne razdvajaju dosljedno pretplatu, dozvolu modula, pravo korisnika, poslovno zaključavanje i nezavisne licence. | Koraci 03–06, posebno UP-001, 021, 030, 046–053. |
| D02 | Naziv UP-017 je preširok. U UP-010 treba tačan naziv dugmeta. U UP-011 treba ukloniti ograničenje na nacrt. U UP-050 treba ukloniti pretpostavku o jednoj fiksnoj kasi. | Koraci 03 i 05, uključujući stare slike i dodatke. |
| D03 | Nedostaje devet zasebnih postupaka. Nisu sve teme prikladne za javnu pomoć. | Koraci 01, 02 i 06. |
| D04 | Pojedini javni vodiči upućuju i na administrativne ekrane. Potrebna je provjera sadržaja i slika, naročito UP-048 i UP-049. | Korak 02 i ponovna provjera u koraku 11. |
| D05 | Sedam nepregledanih ruta i 109 razlika u izvorima. UP-051 postoji u evidenciji, ali izostaje iz ranijeg pregleda pokrivenosti, manifesta i posebnih situacija. | Koraci 08 i 09. |
| D06 | Generatori sadrže ranije datume, verzije i broj ruta. Skripta dopuna očekuje postojeće podatke za svaku oznaku. Pregled pokrivenosti pravi direktne veze ka PDF-ovima. | Koraci 01, 08–10. Provjeriti uvođenje novih oznaka, privatnih fajlova i ponovljenog generisanja. |
| D07 | Završeno uputstvo ne potvrđuje spremnost funkcije ili dostupnost spoljnog servisa. Ranije provjere više kasa treba uskladiti sa starim opisom F144. | Koraci 09–11. Posebno evidentirati lokalnu provjeru i provjeru poslije objave. |

### Ostala poznata ograničenja po oblastima

Ovo su povezane stavke iz ranijeg pregleda programa koje utiču na sadržaj uputstava. Ne zatvarati ih prilikom uređivanja dokumentacije. Za puni razvojni spisak i ranije odluke koristiti [NEXT_STEPS.md](../NEXT_STEPS.md).

| Oblast | Šta još nedostaje ili traži provjeru | Kako postupiti u uputstvu |
|---|---|---|
| 01 | F21 dodatne vrste odgovornih lica, F28 pregled arhiviranog poslovanja i česte zamjene aktivnih firmi. | Opisati stvarna polja i pravila aktiviranja. Ne obećavati kompletan rad u arhivi. |
| 02 | F68 OCR skeniranih izvoda, F70 noćni ulazni KUF, F73 raniji predlog razdvajanja prijema i knjiženja izvoda, F77 širenje arhive, F85 prodaja prostora, F86 čitanje proizvoljnih fotografija faktura. | Zadržati aktuelnu zajedničku uslugu izvoda. Razlikovati SEP za KIF, podržane priloge i povezani OneDrive. |
| 03 i 05 | F49 pripremljeni ulazi [Fakture](../src/app/agencija/fakture/page.tsx) i [KIF/KUF](../src/app/agencija/racuni/page.tsx). F141 zaseban predračun, F142 pregled naplate OFFICE faktura i preostalog duga. | Koristiti funkcionalne podmenije. Razlikovati nacrt fakture, fiskalni promet i evidenciju naplate. |
| 06 | F122 uvozna kalkulacija, F123 zasebno razduženje lagera, F124 povrat kupca, F125 objedinjene kontrole zaliha i odstupanja. F126 proizvodnja nije uvedena. | Dokumentovati domaću kalkulaciju, stvarno kretanje zaliha i povrat dobavljaču. |
| 07 | F144 stari opis više kasa je djelimično zastario nakon prve faze licenci. F148 kombinovano plaćanje, F151 djelimičan POS povrat po stavkama i F152 POS avansi ostaju otvoreni. | Ponovo provjeriti dvije kase, uređaje, smjene, promet i izbor kase. Razdvojiti puni povrat i djelimičan povrat, kao i OFFICE i POS avanse. |
| 08 | F100 posebne osnovice i minuli rad, F101 provjera pravila za 2027, F105 obustave i F106 arhiva plata imaju nedovršene djelove, F107 kontrolisano rasknjižavanje obračuna i naloga. | Ne opisivati pripremne ekrane kao gotove postupke. Primjere vezati za provjereni period i dostupnu verziju obračuna. |
| 09 | Provjeriti povrat posljednjeg zavisnog obračuna amortizacije, stvarni prelaz godine, izvezene obrasce, prihvat XML-a i Windows XSD provjeru. | Razdvojiti podržan lokalni tok od provjere na drugom sistemu. |
| 10 | F58 dodatne menadžerske analize, F78 periodična IRMS sinhronizacija, F79 dodatne masovne radnje, F80 automatske opomene i izvještaji, F94 stvarna provjera IOPPD prenosa i F95 potpis i konačno podnošenje. | Uputiti na postojeće izvještaje i dozvoljene radnje. Ne poistovjećivati lokalni izvoz, čuvanje na IRMS-u i podnošenje. |
| 11 | F132 rezervna pripremna stranica za nepodržane adrese portala. F133 brendiranje portala i F134 javni API za druge programere nisu uvedeni. | Navesti samo stvarne ulaze i korisničke postupke. Za nepodržane putanje kasnije odlučiti o preusmjerenju ili 404. |
| 12 | F163 automatske promocije, F164 provjera obračuna dodataka i kompleta, F168 promjena naplate unaprijed ili unazad, F169 mjesečni nacrti, F170 uplate, dugovi, opomene i obnove, F171 partneri i provizije. | Opisati sadašnju ručnu kontrolu, ugovorene cijene i GRATIS. Automatsko fakturisanje i slanje nisu dio prve faze. |

### Provjere zavisne od okruženja

- [ ] Na odgovarajućem testnom okruženju potvrditi zakazane poslove SEP u 04:00 i izvode u 10:00, čekanje, IMAP i OneDrive. Razlikovati zakazano vrijeme od stvarnog vremena uspješnog završetka.
- [ ] Zasebno potvrditi fiskalni servis, dostavu mejlom, termalnu štampu, štampu virmana na obrascu i ponašanje dvije kase. Za provjeru vodiča koristiti demonstracione rezultate.
- [ ] Provjeriti aktuelni IRMS prikaz, dozvoljeni prenos, validaciju, čuvanje i ponovno čitanje PDV i IOPPD prijava, dostupnost originalnog PDF-a i XML/XSD provjere. Ne potpisivati niti podnositi stvarne prijave u sklopu ovog plana.
- [ ] Za svaki rezultat zapisati verziju, okruženje, ulogu, očekivani i stvarni ishod. Ako pristup servisu nije obezbijeđen, označiti „čeka provjeru“ i izostaviti nepotvrđenu tvrdnju.

## Zapisnik po koraku

Provjera pokrivenosti i testovi koriste lokalni kod. Obrađeno je svih 109 polaznih izmjena izvora. Provjere upisa i prava utiču na pristup i nastavak rada, a promjene prikaza posebno na POS, fiskalne račune, kvote i plate. Uz sedam polaznih ruta uključen je i novi katalog. Pregledane su veze sa šifarnicima i administracijom, rezervne kopije i objava izdvojene su iz javnog UP-049.

Sačuvani su postojeći odgovarajući prikazi. Dodate su ilustracije postupaka i prikazi aktuelnih komponenti za izbor kase, pretplatu, dodjelu mjesta, noćni SEP i kopiranje plata. Upotrijebljeni su demonstracioni podaci. Poslovni tokovi su pregledani prema kodu i primjerima. Testovi uloga koriste simulirane sesije, dok su lokalni preglednik i zahtjevi bez sesije provjereni zasebno. Bez stvarne fiskalizacije, slanja pošte ili predaje obrazaca. Provjere spoljnih servisa iz registra ostaju otvorene.

| Korak | Status | Datum | Rezultat provjere | Preostalo |
|---|---|---|---|---|
| 01 · Popis | Završeno lokalno | 22.12.2026. | 51 postojeća oznaka i 9 novih, ukupno 60 jedinstvenih | — |
| 02 · Pristup | Završeno lokalno | 22.12.2026. | Javno 55, administratori agencije 57, platforma 60 | — |
| 03 · Oblasti 01–04 | Završeno lokalno | 22.12.2026. | Dopunjena 22 postojeća vodiča | — |
| 04 · Oblasti 05–08 | Završeno lokalno | 22.12.2026. | Dopunjeno 15 postojećih vodiča | — |
| 05 · Oblasti 09–12 | Završeno lokalno | 22.12.2026. | Dopunjeno 14 postojećih vodiča | — |
| 06 · Nova uputstva | Završeno lokalno | 22.12.2026. | Završeni UP-052 do UP-060 | — |
| 07 · Slike | Završeno lokalno | 22.12.2026. | Ugrađene slike i obrađeni primjeri za svih 60 | — |
| 08 · HTML i PDF | Završeno lokalno | 22.12.2026. | 60 HTML/PDF parova, 613 stranica, provjeren prikaz na 390 px i štampa | — |
| 09 · Pokrivenost | Završeno lokalno | 22.12.2026. | 317 ruta, 568 izvora, 230 posebnih situacija. Provjera prolazi | — |
| 10 · Evidencije | Završeno lokalno | 22.12.2026. | Notion 60/60, CSV i Excel planer, plan 12 i pregled 48 stranica | — |
| 11 · Testiranje | Završeno lokalno | 22.12.2026. | 11 testova uputstava, lokalni HTTP i preglednik, provjere tipova i lint. npm test 561 prošao, 1 preskočen | Windows XSD i spoljni servisi |
| 12 · Isporuka | U toku | 22.12.2026. | GitHub main · 8ce1a62. Objava na produkciji čeka potvrdu. | Poslije objave provjeriti pristup, javni UP-050 mora vratiti 404. |
