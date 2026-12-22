# Modul 16 — Pretplate, paketi i naplata

**Poslovna specifikacija za buduću implementaciju · SUMMA**

Dokument objedinjuje dogovor o prodaji računovodstvenog programa, OFFICE fiskalizacije i POS licenci. Opisuje željeno ponašanje. Sam po sebi ne uvodi pakete, ne pokreće obračun i ne mijenja postojeće korisničke ugovore.

**Glavna odluka** je da platformski admin može za svaku agenciju posebno podesiti paket, cijene, limite, module i svaku automatizaciju. Za firme posebno ugovara OFFICE i svaku POS kasu. **Istek jedne usluge ograničava samo tu uslugu.** Ovlašćeni korisnici zadržavaju pregled, štampu i izvoz podataka.

| Kako čitati dokument | Značenje |
|---|---|
| Dogovorena pravila | Poslovne odluke koje budući sistem treba da podrži |
| Usvojeni početni uslovi | Osnovne cijene, promocije, način ugovaranja PDV-a, OFFICE, POS, partnerstvo, automatizacije, robno poslovanje, probni period agencije i trajno besplatna demonstraciona firma. Admin ih može prilagoditi pojedinačnom ugovoru. |
| Prijedlog za razgovor | Otvorena pitanja iz odjeljka 13. |
| Primjer | Ilustracija obračuna ili ponašanja na demonstracionim podacima |
| Otvorena pitanja | Detalji za koje još treba odabrati tačno pravilo |

## Plan rada po fazama

**Prva faza je dovoljna za rad sa prvim klijentima.** Platformski admin ručno odobrava period rada i produžava ga nakon provjere uplate. Program automatski ograničava samo uslugu kojoj je istekao odobreni period. U nastavku su sačuvani i dogovori za kasniji razvoj. Ova podjela određuje redoslijed rada.

### Prva faza — upravljanje pristupom i licencama

[Detaljan plan implementacije prve faze](16A_Plan_implementacije_prve_faze_pretplata.md) sadrži 12 koraka u šest cjelina, kontrolne liste, veze ka postojećem kodu i provjere za svaki korak.

| Šta radimo odmah | Kako treba da radi |
|---|---|
| Aktivacija agencije | Admin bira agenciju, status, paket, vrstu pretplate, ugovorenu cijenu i datum početka. Unosi posljednji dan važenja osim za trajni GRATIS. Može dodati napomenu. |
| GRATIS | Platformski admin može odobriti besplatno korišćenje do izabranog datuma ili trajno. Uslove mijenja za svaku agenciju, firmu, uslugu i POS kasu posebno. |
| Paketi i limiti | Admin uređuje pakete i može posebno za svaku agenciju mijenjati cijene, broj aktivnih firmi i korisnika, module i dozvoljene automatizacije sa kvotama. Ostale agencije zadržavaju svoje uslove. |
| Kontrola automatizacija | Postojeći poslovi, uključujući noćni SEP, provjeravaju ima li agencija pravo na rad i da li je automatizacija odobrena i uključena za tu firmu. |
| OFFICE i POS | Admin za OFFICE po firmi i za svaku kasu posebno bira cijenu, platioca (firma ili agencija), početak, istek i status. Svaku licencu zasebno aktivira, produžava ili ograničava. |
| Pregled isteka | Admin vidi aktivne i istekle pretplate i one koje ističu u narednih 7, 15 ili 30 dana. Uz svaku vidi kome pripada, na koju se uslugu odnosi i do kada važi. |
| Ručne akcije | Aktiviraj, produži za mjesec ili godinu, promijeni datum isteka, prebaci u „Samo pregled“, deaktiviraj ili ponovo aktiviraj agenciju. Evidentirati ko je, kada i kome promijenio uslove. |
| Računi i uplate | Admin ručno izdaje račune za pretplate, provjerava uplate i produžava odgovarajuće licence. U prvoj fazi pristup zavisi od odobrenog perioda i statusa. |

#### GRATIS u prvoj fazi

**Paket i način naplate biraju se odvojeno.** Platformski admin može dodijeliti bilo koji paket uz GRATIS. Redovna cijena ostaje vidljiva radi poređenja, a za odobrenu uslugu i period iznos za naplatu je **0 €**. Za taj period nema fakturisanja pretplate, zaduženja ni opomena za plaćanje.

| Vrsta pretplate | Iznos za naplatu | Važenje |
|---|---|---|
| Redovna | Ugovorena cijena | Do ugovorenog datuma |
| Probna za knjigovodstvo | 0 € | Do isteka probnog perioda iz odjeljka 3.4 |
| GRATIS na određeno vrijeme | 0 € | Do datuma koji odredi admin, uključujući taj dan |
| GRATIS trajno | 0 € | Bez datuma isteka i bez potrebe za obnovom. Važi dok ga platformski admin ne promijeni ili ukine. |

**Šta platformski admin može podesiti pojedinačno**

- **Za agenciju** može odobriti GRATIS za cijeli paket, dodatnu firmu, dodatnog korisnika, robno poslovanje ili pojedinačnu automatizaciju. Zasebno određuje paket, module, limite i kvote, uključujući neograničeno korišćenje.
- **Za firmu** može odobriti GRATIS za OFFICE, robno poslovanje ili odabrane automatizacije, uključujući noćni SEP, bankovne izvode, prijem dokumentacije i OneDrive arhiviranje.
- **Za svaku POS kasu** može posebno odrediti početak i trajanje GRATIS-a. Ostale kase i OFFICE zadržavaju svoje cijene, platioce i periode. Za stvarnu fiskalizaciju i dalje važe redovne fiskalne kontrole.

Admin može dodijeliti, produžiti ili ukinuti GRATIS, promijeniti ga iz vremenski ograničenog u trajni i obrnuto, kao i prebaciti pojedinačnu uslugu sa redovne pretplate na GRATIS ili sa GRATIS-a na redovnu. Za svaku promjenu čuvaju se korisnik koji ju je odobrio, vrijeme, datum primjene, agencija, firma ili kasa na koju se odnosi, usluga, prethodni i novi uslovi i interna napomena.

U pregledu pretplata admin vidi paket, vrstu pretplate, iznos za naplatu i datum isteka ili oznaku **„Trajno“**. Trajni GRATIS se ne prikazuje među predstojećim istecima. Po isteku vremenski ograničenog GRATIS-a bez nastavka primjenjuju se pravila isteka za tu uslugu, bez automatskog prelaska na naplatu.

**Primjer.** Agencija koristi PREMIUM uz trajni GRATIS. Redovna mjesečna cijena je 149 €, a agencija za paket plaća 0 €. Njeni klijenti i dalje plaćaju OFFICE i POS po svojim ugovorima. Ako admin jednoj firmi odobri i besplatan OFFICE, cijene njenih kasa ostaju iste.

#### Šta se dešava po isteku

1. Ako agencija ima odobren rad do 31. januara uključivo, od 1. februara automatski prelazi u **„Samo pregled“**. Korisnici zadržavaju prijavu, pregled, štampu i izvoz u okviru svojih prava. Svi podaci ostaju sačuvani.
2. Server blokira poslovni unos, izmjene, brisanje, knjiženje, rasknjižavanje, uvoz i automatizovane upise u svim računovodstvenim modulima. Pravilo važi i za ranije otvorene obrasce, direktne zahtjeve i zakazane poslove.
3. Klijent može i dalje izdavati račune preko aktivnog OFFICE-a i aktivnih kasa. Istek samo jedne kase zaustavlja novu prodaju na toj kasi. Ostale licence zadržavaju svoj status. Za svaku isteklu uslugu ostaju pregled, štampa i izvoz.
4. Kada admin produži period, rad se nastavlja sa postojećim podacima, dodijeljenim pravima i važećim zaključavanjima. Potpuna deaktivacija agencije je zasebna ručna odluka koja blokira prijavu njenih korisnika.

Detalji su u odjeljcima 1–7. Za provjeru prve faze koristi se [lista provjera iz odjeljka 12.1](#121-provjere-prve-faze).

### Kasnije — automatizacija naplate i dodatne funkcije

| Šta ostavljamo za kasnije | Sačuvani dogovor ili prijedlog |
|---|---|
| Obračun i fakturisanje pretplata | Priprema pojedinačnih i zbirnih nacrta prvog u mjesecu, specifikacije, potvrda admina prije fiskalizacije i slanja emailom, praćenje dostave (odjeljak 9). |
| Obračun po periodima | Automatska primjena naplate unaprijed ili unazad, proporcionalna naplata nepotpunog mjeseca uz sljedeći račun, promocije i korekcije (odjeljci 3.2 i 8). |
| Rokovi i opomene | Automatski podsjetnici, tolerancija i odluke o ograničenju na osnovu duga. Rokovi i raspored opomena još su otvoreni (odjeljci 8.3 i 13). |
| Uplate i obnova | Prepoznavanje uplata iz izvoda, povezivanje sa računima, raspodjela djelimičnih uplata i automatsko produženje po uplati (odjeljak 9.4). |
| Partnerstvo | Praćenje nivoa, partnerski obračuni, provizije, saldo i isplate (odjeljci 7.4–7.8). U prvoj fazi admin može ručno ugovoriti pojedinačnu cijenu i platioca. |
| Finansijska kontrolna tabla | Pregled prihoda, fakturisanih iznosa, naplate i dugovanja po platiocu i usluzi (odjeljak 10). |

**Probni rad i DEMO.** Za početak admin može ručno odobriti agenciji besplatan period i odrediti datum isteka. Predloženo je da automatski početak probe, pripremu i vraćanje DEMO firme i fiskalne simulacije ostavimo za kasnije. Raniji uslovi ostaju zapisani u odjeljcima 3.4, 3.5 i 7.1.1. Stvarna fiskalizacija nema automatski probni period.

## Sadržaj

[Prva faza](#prva-faza--upravljanje-pristupom-i-licencama) · [GRATIS](#gratis-u-prvoj-fazi) · [Kasniji razvoj](#kasnije--automatizacija-naplate-i-dodatne-funkcije)

1. [Tri nezavisne pretplate](#1-tri-nezavisne-pretplate)
2. [Šta platformski admin može ugovoriti za svaku agenciju](#2-šta-platformski-admin-može-ugovoriti-za-svaku-agenciju)
3. [Računovodstveni paketi](#3-računovodstveni-paketi)
   - [Probni period za agencije](#34-probni-period-za-agencije)
   - [Demonstraciona firma](#35-demonstraciona-firma)
4. [Šta se računa u limit](#4-šta-se-računa-u-limit)
5. [Automatizacije i noćna obrada](#5-automatizacije-i-noćna-obrada)
   - [Usvojene cijene automatizacija i robnog poslovanja](#53-automatizacije-po-firmi)
6. [Istek, obnova i deaktivacija](#6-istek-obnova-i-deaktivacija)
7. [OFFICE, POS i izbor platioca](#7-office-pos-i-izbor-platioca)
   - [Besplatan DEMO režim i aktivacija fiskalnih licenci](#711-besplatan-demo-režim-i-aktivacija-fiskalnih-licenci)
   - [Cijene OFFICE i POS licenci](#73-redovne-cijene-office-i-pos-licenci)
   - [Partnerstvo, cijene i provizije](#74-dva-modela-partnerstva)
8. [Periodi, rokovi i način naplate](#8-periodi-rokovi-i-način-naplate)
   - [Naplata nepotpunog mjeseca](#82-naplata-nepotpunog-mjeseca)
9. [Mjesečni obračun i izdavanje računa za pretplate](#9-mjesečni-obračun-i-izdavanje-računa-za-pretplate)
10. [Administracija i izvještaji](#10-administracija-i-izvještaji)
11. [Veza sa postojećim projektom](#11-veza-sa-postojećim-projektom)
12. [Provjere za buduću implementaciju](#12-provjere-za-buduću-implementaciju)
13. [Detalji koji još traže odluku](#13-detalji-koji-još-traže-odluku)

## 1. Tri nezavisne pretplate

| Usluga | Za koga važi | Šta se ugovara | Ko plaća |
|---|---|---|---|
| Knjigovodstvo | Agencija | Paket, moduli, limiti, dodatne licence i automatizacije | Agencija |
| OFFICE | Firma, prepoznatljiva po PIB-u | Izdavanje bezgotovinskih faktura i pripadajuće fiskalne funkcije | Firma direktno ili agencija za nju |
| POS | Pojedinačna kasa određene firme i poslovne jedinice | Licenca, cijena i period rada te kase | Firma direktno ili agencija za nju |

Firma može koristiti samo OFFICE, samo POS ili oboje. Može imati više kasa sa različitim cijenama, periodima i platiocima. Može koristiti fiskalne usluge i bez knjigovodstvene agencije. Promjena knjigovođe ne prekida plaćeni period fiskalne usluge.

**Korisnik usluge** je firma ili agencija koja je koristi. **Platilac** je primalac računa za pretplatu. Plaćanje za drugu firmu samo po sebi ne daje pravo uvida u njene knjige, izdavanja fiskalnih računa ili upravljanja korisnicima.

### 1.1. Primjeri pristupa

U tabeli se podrazumijevaju važeća korisnička prava i ispunjeni tehnički uslovi za rad. „Pregled“ uključuje štampu i izvoz postojećih podataka.

| Situacija | Knjigovodstvo | OFFICE | Kasa 1 | Kasa 2 |
|---|---|---|---|---|
| Sve usluge aktivne | Rad | Izdavanje | Prodaja | Prodaja |
| Isteklo samo knjigovodstvo | Pregled | Izdavanje | Prodaja | Prodaja |
| Istekao samo OFFICE | Rad | Pregled | Prodaja | Prodaja |
| Istekla samo prva kasa | Rad | Izdavanje | Pregled | Prodaja |
| Istekle obje kase | Rad | Izdavanje | Pregled | Pregled |
| Sve pretplate istekle | Pregled | Pregled | Pregled | Pregled |
| Direktni fiskalni klijent bez agencije | Nema agencijskog pristupa | Izdavanje ako je ugovoreno | Prodaja ako je ugovorena | Prodaja ako je ugovorena |

Isto pravilo važi kada agencija plaća više usluga na jednom zbirnom računu. Dug za njeno knjigovodstvo ne ukida plaćeni OFFICE ili POS njenih klijenata. Dug po jednoj kasi ne zaustavlja ostale kase.

## 2. Šta platformski admin može ugovoriti za svaku agenciju

### 2.1. Katalog paketa i pojedinačni ugovor

Admin kreira i mijenja pakete preko administracije, bez izmjene programa. Bira naziv, cijene po periodima, uključene module, kvote, automatizacije i cijene doplata. Paket služi kao polazna ponuda.

Za konkretnu agenciju admin može zadržati uslove paketa, promijeniti bilo koju pojedinačnu stavku ili ugovoriti potpuno individualne uslove. Promjena jedne agencije ne utiče na druge korisnike istog paketa.

| Grupa | Šta se podešava za odabranu agenciju |
|---|---|
| Paket i trajanje | Paket, početak, vrsta pretplate, datum isteka ili trajni GRATIS, produženje, status i napomena |
| Cijene | Ugovorena cijena po periodu, popust, partnerske cijene, besplatni dodaci i cijene po dodatnoj jedinici |
| Limiti | Aktivne firme, aktivni korisnici agencije i kvote za pojedine automatizacije |
| Moduli | Uključeni moduli, dodatni moduli, pojedinačni izuzeci i trajanje dodatka |
| Automatizacije | Za svaku vrstu posebno, dostupnost, uključena količina, dodatne licence, cijena i firme kojima je dodijeljena |
| Naplata | Unaprijed ili unazad, period, rok plaćanja, tolerancija, opomene, pravilo ograničenja i adrese za račun |
| Evidencija | Razlog izuzetka, datum primjene, ko je izmjenu odobrio, zadnja obnova i istorija prethodnih uslova |

Za svaku stavku admin treba da vidi šta paket podrazumijeva, šta je ugovoreno za agenciju, koliko je iskorišćeno i koliko se obračunava. Pojedinačno ugovorena vrijednost ima prednost nad cjenovnikom. Admin može vratiti pojedinu stavku na uslove paketa.

Cijena od **0 €** znači da je usluga besplatna. Kvota od **0 uključenih jedinica** znači da paket ne uključuje tu količinu. Neograničeno korišćenje i potpuno isključena usluga moraju se razlikovati od obje vrijednosti.

Promjena opšteg cjenovnika ne mijenja postojeće ugovorene cijene. Kod promjene ugovora čuvaju se datum primjene i prethodni uslovi. Već izdati računi ostaju nepromijenjeni.

### 2.2. Primjer individualnog PRO ugovora

| Stavka | Početna ponuda PRO | Agencija A | Agencija B |
|---|---:|---:|---:|
| Mjesečna cijena | 69 € | 55 € | 69 € |
| Aktivne firme | 40 | 60 | 40 |
| Korisnici agencije | 5 | 8 | 5 |
| Noćni SEP | 15 firmi | Sve ugovorene firme | 15 firmi |
| Robno poslovanje | Doplata | Uključeno bez doplate | Doplata |

Za agenciju A admin ne mora kreirati novi paket. Agencija B nastavlja po redovnim uslovima. Pravo na noćni SEP za sve firme agencije A ne pokreće obradu dok administrator agencije ne podesi konkretne firme.

### 2.3. Ko donosi koju odluku

- **Platformski admin** uređuje katalog i komercijalne uslove, dodjeljuje licence, odobrava izuzetke, produžava ili suspenduje uslugu i potvrđuje račune za pretplate.
- **Administrator agencije** vidi svoj paket, potrošnju i rokove. U okviru kupljenih prava dodjeljuje firme radnicima i bira firme za automatizaciju. Ne može sam sebi povećati limit ili promijeniti ugovorenu cijenu.
- **Radnik agencije i klijentski korisnik** rade samo u dodijeljenim firmama i u okviru svojih prava. Aktivna pretplata ne proširuje njihova ovlašćenja.
- **Fiskalni korisnik** koristi dodijeljene OFFICE i POS funkcije prema zasebnim fiskalnim pravima. Pristup klijentskom portalu sam po sebi ne uključuje izdavanje računa.

Upravljanje pretplatama ne daje platformskom adminu podrazumijevani uvid u poslovne dokumente agencije.

### 2.4. Ugovaranje cijene sa PDV-om ili bez njega

**Usvojena je opcija C.** Admin podrazumijevano unosi cijenu bez PDV-a. Za svaki paket, pojedinačnu uslugu ili ugovor može izabrati cijenu sa PDV-om. Izbor važi i za dodatne licence, automatizacije, partnerske cijene i promocije. Sve tabele cijena u ovom dokumentu prikazuju iznose bez PDV-a, osim kada je drugačije označeno.

| Način unosa | Šta se čuva kao ugovorena vrijednost | Ako se promijeni primjenjiva stopa |
|---|---|---|
| Bez PDV-a | Neto cijena | Osnovica ostaje ista, mijenja se iznos za plaćanje |
| Sa PDV-om | Bruto cijena | Iznos za plaćanje ostaje isti, preračunavaju se osnovica i PDV |

Admin vidi osnovicu, PDV i ukupno prije izdavanja računa. Primjer sa ilustrativnom stopom od 21% za ugovorenih **100 € sa PDV-om** daje 82,64 € osnovice i 17,36 € PDV-a. Način unosa cijene ne određuje poreski tretman. Pri izdavanju se koristi tretman primjenjiv na konkretnu isporuku.

## 3. Računovodstveni paketi

### 3.1. Zajedničko jezgro

Sva tri standardna paketa omogućavaju kompletan osnovni računovodstveni rad. Knjigovođa može završiti redovni mjesečni i godišnji posao i sa najmanjim paketom.

- Kontni plan, komitenti, nalozi, glavna knjiga, analitičke kartice i bruto bilans.
- KIF i KUF, PDV evidencije i prijave, bankovni izvodi i blagajna.
- Plate, zaposleni, osnovna sredstva i amortizacija.
- Poreske prijave, završni računi, poslovne godine i zaključavanje perioda.
- Ručni uvoz, ručno pokretanje SEP i IRMS sinhronizacije, izvještaji, štampa i izvoz.
- Osnovni klijentski portal, korisnička prava i evidencija aktivnosti.

### 3.2. Usvojeni početni cjenovnik paketa

Admin može mijenjati svaku cijenu, kvotu i uključenu mogućnost za pojedinačnu agenciju. Posebne doplate izvan uključenih usluga razrađuju se u odjeljku 5.

| Stavka | START | PRO | PREMIUM |
|---|---:|---:|---:|
| Namjena | Samostalne knjigovođe i male agencije | Agencije sa više radnika | Veće agencije i intenzivna automatizacija |
| Mjesečno | 29 € | 69 € | 149 € |
| Godišnje | 290 € | 690 € | 1.490 € |
| Aktivne firme | 10 | 40 | 100 |
| Aktivni korisnici agencije | 2 | 5 | 15 |
| Noćni SEP za KIF, uključene firme | 0 | 15 | 100 |
| Prijem i knjiženje bankovnih izvoda | Doplata | Uključeno | Uključeno |
| Automatski prijem ostale dokumentacije | Doplata | Uključeno | Uključeno |
| Automatsko arhiviranje na OneDrive | Doplata | Uključeno | Uključeno |
| Robno poslovanje po firmi | Doplata | Doplata | Doplata |
| Masovne operacije za više firmi | Nije uključeno | Uključeno | Uključeno |
| Prioritetna podrška | Nije uključeno | Nije uključeno | Uključeno |
| Dodatna aktivna firma mjesečno | 3 € | 2 € | 1,50 € |
| Dodatni korisnik mjesečno | 5 € | 5 € | 5 € |
| Dodatna firma sa noćnim SEP-om mjesečno | 2 € | 2 € | 2 € |

Godišnja cijena iznosi deset mjesečnih pretplata. **ENTERPRISE** se ugovara pojedinačno. Admin može mijenjati nazive, broj paketa i datum početka primjene novih cijena.

**Promotivne cijene i trajni popusti.** Admin određuje kome promocija važi, početak, trajanje, promotivnu cijenu i ugovorenu cijenu poslije promocije. Sljedeća tabela prikazuje usvojeni početni primjer za prvih šest mjeseci mjesečne naplate.

| Paket | Prvih šest mjeseci, mjesečno | Od sedmog mjeseca, mjesečno |
|---|---:|---:|
| START | 19 € | 29 € |
| PRO | 49 € | 69 € |
| PREMIUM | 99 € | 149 € |

Prije isteka promocije korisnik dobija obavještenje. Nakon isteka primjenjuje se ugovorena redovna cijena. Admin može pojedinoj agenciji umjesto vremenski ograničene promocije odobriti trajnu posebnu cijenu, na primjer za učešće u ranom testiranju.

**Primjer doplate za START.** Agencija je ugovorila 12 firmi, tri korisnika i noćni SEP za pet firmi. Mjesečno plaća 29 € za paket, 6 € za dvije dodatne firme, 5 € za dodatnog korisnika i 10 € za SEP. Ukupno plaća **50 €**. Može zadržati START. Program može preporučiti povoljniji paket, a prelazak traži prihvatanje novih uslova.

### 3.3. Dodatni moduli

Usvojene doplate za automatizacije i robno poslovanje opisane su u odjeljcima 5.3 i 5.4.

**Izvan ponude i obračuna.** Proizvodnja, API pristup za druge programere i brendirani klijentski portal nijesu razvijeni. Za njih se ne određuju cijene. Osnovni klijentski portal ostaje uključen u sve standardne pakete.

### 3.4. Probni period za agencije

**Pitanje 1.6 — usvojeno.** Platformski admin može promijeniti sve uslove probnog rada za svaku agenciju posebno. Pojedinačno podešavanje ima prednost nad početnim uslovima i ne utiče na druge agencije.

| Stavka | Početni uslovi |
|---|---|
| Cijena i trajanje | **0 € za 30 kalendarskih dana**, bez platne kartice |
| Početak | Dan prve uspješne prijave administratora agencije računa se kao prvi dan. Kreiranje agencije, pozivnica i postavljanje lozinke ne pokreću rok. Sljedeće prijave ga ne pomjeraju. |
| Firme | Do **5 aktivnih stvarnih firmi** i **1 dodatna demonstraciona firma** koja ne zauzima mjesto stvarne firme |
| Korisnici | Do **3 aktivna korisnika agencije**, uključujući administratora. Klijentski nalozi se računaju prema odjeljku 4. |
| Moduli | Svi postojeći računovodstveni moduli iz odjeljka 3.1, uključujući završne račune i porez na dobit, zatim robno poslovanje, osnovni klijentski portal, štampa i izvoz |
| Automatizacije | Sve četiri na **istoj jednoj stvarnoj firmi** koju odabere administrator agencije. Uključeni su noćni SEP za KIF, prijem i knjiženje spremnih bankovnih izvoda, prijem ostale dokumentacije i OneDrive arhiviranje. DEMO simulacije ne troše ovu kvotu. |

Svaka automatizacija traži zasebno uključivanje, potrebna ovlašćenja i ispravne postavke. Za sve module važe dodjele firmi, korisnička prava i zaključavanja poslovne godine i PDV perioda.

**Primjer računanja roka.** Agencija je otvorena i pozivnica poslata 01.02.2027. Administrator postavlja lozinku 03.02.2027. i prvi put se uspješno prijavljuje 05.02.2027. Posljednji, trideseti dan je 06.03.2027. Ako nema nastavka, od 07.03.2027. važi „Samo pregled“.

#### Podešavanja platformskog admina

- Za pojedinačnu agenciju admin određuje način i datum početka, trajanje, posljednji dan, broj stvarnih i demonstracionih firmi, broj korisnika, module, automatizacije, izbor firmi i kvote. Može prilagoditi i rokove i kanale obavještavanja.
- Može produžiti probni rad za **7, 15 ili 30 dana** ili do proizvoljnog datuma, završiti ga ranije, odobriti dalji besplatan rad ili aktivirati izričito ugovoreni plaćeni paket.
- Podrazumijeva se jedan besplatan probni period po agenciji. Prije odobravanja provjeravaju se PIB, email administratora, raniji nalozi i prethodni probni periodi. Moguće ponavljanje označava se za provjeru platformskom adminu. On može odobriti izuzetak uz razlog.
- Za svaku promjenu evidentiraju se agencija, ko je izvršio promjenu, vrijeme, prethodne i nove vrijednosti i razlog odobrenog izuzetka.

#### Obavještenja i istek

Obavještenja se prikazuju u aplikaciji, a po izboru se šalju i emailom. Rokovi prate posljednji odobreni datum, uključujući produženja.

| Kada | Šta se prikazuje agenciji |
|---|---|
| Još 15 dana | Podsjetnik sa datumom isteka |
| Još 7 dana | Ponuda paketa za nastavak rada |
| Još 3 dana | Upozorenje o skorom isteku i ograničenjima nakon isteka |
| Još 1 dan | Posljednji podsjetnik |
| Po isteku bez nastavka | Obavještenje o prelasku na „Samo pregled“ |

Od prvog dana poslije isteka bez nastavka čuvaju se svi podaci. Ovlašćeni korisnici zadržavaju prijavu, pregled, štampu i izvoz. Blokiraju se unos, izmjene, brisanje, knjiženje, uvoz i računovodstvene automatizacije prema odjeljku 6.2. Po aktivaciji ugovorenog paketa agencija nastavlja rad sa istim podacima.

**Nema automatskog prelaska na plaćeni paket.** Za besplatni probni period i uključene dodatke ne priprema se nacrt računa, nema naplate ni partnerske provizije. Sam probni rad ne ulazi u obračun partnerskog nivoa. Zasebno plaćene OFFICE i POS licence nastavljaju da važe i obračunavaju se po svojim ugovorima, nezavisno od probnog perioda agencije.

### 3.5. Demonstraciona firma

**Pitanje 1.7 — usvojeno.** Svaka agencija po pravilu dobija jednu **trajno besplatnu demonstracionu firmu (0 €)** za upoznavanje sa programom, obuku zaposlenih i vježbanje. Agencija zadržava istu firmu i svoje vježbe nakon kupovine ili promjene paketa. Demonstraciona firma ne zauzima licencu stvarne firme, ne troši kvote automatizacija i ne ulazi u obračun pretplate, partnerskog nivoa ili provizije.

| Status agencije | Podrazumijevani pristup demonstracionoj firmi |
|---|---|
| Probni period ili aktivni START, PRO ili PREMIUM | Pun rad u okviru dodijeljenih prava, bez doplate |
| Poseban ugovor | Prema podešavanjima platformskog admina za tu agenciju |
| Istek probnog perioda ili pretplate bez nastavka | „Samo pregled“ uz štampu i izvoz. Podaci ostaju sačuvani, a izmjene i vraćanje na početno stanje su blokirani. |
| Administrativno deaktivirana agencija | Bez pristupa do ponovne aktivacije |

#### Podešavanja po agenciji

**Platformski admin može za svaku agenciju posebno** uključiti ili isključiti demonstracionu firmu, odrediti broj kopija, automatsko ili ručno kreiranje, šablon, period dostupnosti i zadržavanje nakon probnog perioda. Može birati module, dozvoljene simulacije, korisnike sa pristupom i osobe ovlašćene za vraćanje na početno stanje. Promjene se evidentiraju sa prethodnim i novim vrijednostima i važe samo za odabranu agenciju.

Pri prvoj prijavi administratora agencije po pravilu nastaje zasebna kopija centralnog šablona. Ponovna prijava ne pravi novu kopiju. Platformski admin može ažurirati šablon za buduće kopije bez prepisivanja postojećih vježbi. Podaci se ne dijele između agencija niti se demonstraciona firma može pretvoriti u stvarnu.

#### Početni šablon i vježbe

Za početak je predviđen jedan šablon **DEMO TRGOVINA I USLUGE DOO**, izmišljena firma iz Podgorice u sistemu PDV-a sa dvije poslovne jedinice, dva magacina i dva bankovna računa. Svi podaci i prilozi su izmišljeni. Sljedeće količine su primjeri za pripremu šablona.

| Oblast | Pripremljeni podaci i poslovi za vježbu |
|---|---|
| Finansije | Kontni plan, 30 kupaca, 20 dobavljača, proknjiženo početno stanje, 100–150 naloga i otvorena potraživanja i obaveze za zatvaranje |
| KIF, KUF i PDV | 80 izlaznih i 60 ulaznih računa, od toga po pet neproknjiženih za vježbu. Prethodni PDV periodi su obračunati, a jedan je otvoren. |
| Banka i blagajna | 40 izvoda, od kojih dva čekaju knjiženje, neidentifikovana uplata za povezivanje sa komitentom i primjeri blagajničkih uplata i isplata |
| Zarade i osnovna sredstva | Osam zaposlenih, prethodni obračuni i tekući mjesec za vježbu. Deset sredstava sa obračunatom amortizacijom i primjer novog sredstva. |
| Robno poslovanje | 50 artikala, ulazi, izlazi, stanje zaliha i prijemnica za knjiženje |
| Godišnji izvještaji | Završena prethodna godina sa završnim računom i primjerom obračuna poreza na dobit, otvorena tekuća godina |
| Dokumentacija i portal | Primjeri PDF računa, izvoda i priloga i pregled iz ugla klijenta |

Knjige, izvještaji i prilozi moraju odgovarati pripremljenim dokumentima. U bruto bilans i kartice ulaze samo proknjiženi nalozi. Korisnici mogu unositi, mijenjati, brisati, knjižiti i rasknjižavati u okviru svojih prava i redovnih računovodstvenih kontrola, uključujući zaključavanja perioda i godina.

#### Simulacije i vraćanje na početno stanje

- Oznaka **DEMO** mora biti vidljiva tokom rada, na štampi i u izvezenim dokumentima. Vježbe nemaju uticaja na evidencije i izvještaje stvarnih firmi.
- Blokirani su stvarna fiskalizacija, slanje emailova i poreskih prijava, stvarni sertifikati, povezivanje sa SEP-om, IRMS-om i OneDrive-om i prijem stvarne pošte. Ova ograničenja važe i za zakazane poslove.
- Simulacije koriste isključivo pripremljene podatke. Na primjer, korisnik može simulirati prijem deset SEP računa, provjeriti duplikate i proknjižiti račune u demonstracioni KIF. Isti princip važi za izvode, ostale priloge i arhiviranje.
- Opcija **„Vrati demonstracionu firmu na početno stanje“** podrazumijevano pripada administratoru agencije. Prije potvrde prikazuju se naziv odabrane DEMO firme i upozorenje da će svi unosi i izmjene u toj kopiji biti uklonjeni. Odustajanje čuva sve podatke. Potvrda vraća početne primjere samo u toj kopiji i bilježi ko je i kada izvršio radnju.

Za kasniju fazu mogu se razmotriti dodatni šabloni za uslužnu djelatnost, maloprodaju sa simulacijom POS-a, veleprodaju, preduzetnika i firmu sa 50 zaposlenih.

## 4. Šta se računa u limit

| Resurs | Pravilo | Kada je limit dostignut |
|---|---|---|
| Firme | Broje se aktivne firme, uključujući novoosnovane. Arhivirane, obrisane, demonstracione firme platforme i firme kojima je završeno vođenje knjiga ne zauzimaju aktivnu licencu. | Zaustavlja se dodavanje ili reaktivacija iznad limita. Postojeće aktivne firme nastavljaju rad. |
| Korisnici agencije | Broje se aktivni nalozi administratora i radnika agencije. Svaki radnik koristi svoj nalog. | Zaustavlja se aktivacija dodatnog naloga. |
| Klijentski portal | Osnovni klijentski korisnici ne zauzimaju radnička mjesta agencije. Broj njihovih naloga se ne ograničava paketom. | Ostaju na snazi dodjele firmi i korisnička prava. |
| Zaposleni za koje se obračunavaju plate | Broj zaposlenih u firmama klijentima nije ograničen paketom. | Obračun plata ne troši korisničke licence. |
| Dokumenti i knjiženja | Bez količinskog limita za godine, komitente, konta, naloge, stavke, KIF/KUF račune, izvode, sredstva i obračune plata. | Nema naplate po redovnom knjiženju. |
| Prostor | Trenutna ponuda ne sadrži kvote platforme u GB. Povezani OneDrive koristi prostor vlasnika naloga. | Ne obračunava se doplata za prostor. |
| Automatizacija | Za svaku vrstu posebno broje se firme za koje je ugovorena i uključena. | Zaustavlja se uključivanje dodatne firme za tu automatizaciju. |

Arhivirana firma ostaje dostupna ovlašćenim korisnicima za pregled, štampu i izvoz. Arhiviranje ne prenosi prava pristupa na drugu agenciju. Pratiti često arhiviranje i reaktiviranje radi zaobilaženja limita.

Prekoračenje jedne kvote ne zaustavlja cijelu agenciju. Kod prelaska na manji paket admin i agencija usklađuju aktivne firme, korisnike i dodijeljene usluge. Podaci se ne brišu. **Nema automatskog zaduživanja za prekoračenje bez prethodno prihvaćenih uslova.**

## 5. Automatizacije i noćna obrada

### 5.1. Tri načina rada

| Način rada | Primjeri | Komercijalno pravilo |
|---|---|---|
| Pomoć tokom unosa | Prepoznavanje komitenta i stavki izvoda, prijedlog konta, PDV obračun, šabloni, kopiranje obračuna plata, kontrole i upozorenja | Uključeno u sve standardne pakete |
| Korisnik pokreće obradu | Ručni SEP i IRMS, učitavanje PDF izvoda, obrada jednog izvoda, pojedinačni uvoz i pokretanje obračuna | Osnovne ručne funkcije uključene u sve standardne pakete |
| Program radi bez prijavljenog korisnika | Noćni SEP za KIF, bankovni izvodi, prijem ostale dokumentacije i OneDrive arhiviranje | Prava i doplate po odjeljku 5.3 |

### 5.2. SEP u 04:00 po vremenu u Podgorici

1. Platformski admin određuje ima li agencija pravo na noćni SEP, koliko je firmi uključeno, koliko može dokupiti i po kojoj cijeni. Može posebno odobriti sve firme određene agencije.
2. Administrator agencije u okviru limita bira konkretne firme, odgovarajući sertifikat i KIF postavke. Nova firma ne uključuje se automatski samim dodavanjem u agenciju.
3. Noćna obrada počinje u **04:00**, u vremenskoj zoni `Europe/Podgorica`. Firme se obrađuju kontrolisano, redom ili po grupama, uz evidenciju rezultata, grešaka i ponovljenih pokušaja.
4. Prije obrade provjeravaju se aktivnost agencije i firme, pretplata, pravo na automatizaciju i izbor firme. Prije poslovnog upisa ponovo se provjeravaju dozvole, zaključavanja i zaštita od duplih dokumenata ili knjiženja.
5. Ako je istekao samo dodatak za noćni SEP, automatski rad staje za pogođene firme. Ručno preuzimanje ostaje dostupno dok traje pravo na knjigovodstveni rad.
6. Ako je isteklo knjigovodstvo, ne pokreću se uvoz i knjiženje ni ručno ni automatski. Raniji rezultati ostaju dostupni za pregled. Ponavljanje obrade ne smije zaobići ograničenje.

**Primjer.** PRO agencija vodi 40 firmi i ima 15 uključenih noćnih sinhronizacija. Može birati tih 15 firmi, a za ostalih 25 ručno preuzimati dokumente. Ako ugovori još tri licence, može uključiti ukupno 18 firmi. Doplata se obračunava samo za tri dodatne licence.

### 5.3. Automatizacije po firmi

**Usvojeno 21.12.2026.** Cijene su mjesečne po odabranoj firmi, podrazumijevano bez PDV-a. Ovo su uslovi za buduću naplatu. Pregled koda i dalje čini osnovu za provjeru dostupnosti svake usluge.

| Automatizacija | Cijena | Šta se dobija |
|---|---:|---|
| Noćni SEP | 2,00 € | Preuzimanje i knjiženje izlaznih računa u KIF u ciklusu od 04:00 |
| Bankovni izvodi | 3,00 € | Preuzimanje iz maila i knjiženje spremnih izvoda u ciklusu od 10:00. Neriješeni ostaju za provjeru. |
| Prijem ostale dokumentacije | 1,00 € | Automatski prijem ostalih priloga iz maila u dokumentaciju firme |
| OneDrive arhiviranje | 1,00 € | Arhiviranje podržanih dokumenata vezanih za KUF i originalnih priloga bankovnih izvoda |
| Komplet četiri automatizacije | **5,00 €** | Najviša mjesečna doplata za ove četiri automatizacije jedne firme |

**Platformski admin može za svaku agenciju posebno** promijeniti pojedinačne cijene, cijenu kompleta, uključene automatizacije, kvote i izbor firmi. Može odobriti besplatne jedinice, neograničenu kvotu ili poseban popust sa datumom primjene. Važe pravila pojedinačnog ugovora iz odjeljka 2.1.

Prvo se isključe usluge već pokrivene paketom, kvotom ili besplatnim odobrenjem. Za svaku firmu zasebno obračunava se manji iznos između zbira preostalih ugovorenih automatizacija i ugovorene cijene kompleta. Prijem i knjiženje bankovnih izvoda čine jednu uslugu. Bankovni prilog se ne naplaćuje ponovo kao ostala dokumentacija.

| Primjer za jednu firmu | Obračun automatizacija | Doplata |
|---|---|---:|
| START, samo SEP i prijem ostalih priloga | 2 € + 1 € | 3,00 € |
| START, sve četiri | Zbir od 7 € ograničen na cijenu kompleta | 5,00 € |
| PRO, sve četiri unutar kvote | Uključeno | 0,00 € |
| PRO ili PREMIUM, sve četiri uz odobreni SEP iznad kvote | Samo dodatni SEP | 2,00 € |
| Individualni ugovor, sve četiri izvan kvote uz dogovoreni komplet od 4 € | Primjenjuje se cijena te agencije | 4,00 € |

### 5.4. Robno poslovanje

**Usvojeno je 5,00 € mjesečno po odabranoj firmi** kao jedan dodatak za START, PRO i PREMIUM. Platformski admin za svaku agenciju može promijeniti cijenu, uključiti robno u osnovni paket ili odobriti besplatan rad za odabrane firme.

U dodatak ulaze postojeće kalkulacije, zavisni troškovi, povrat dobavljaču, prenos, popis, otpis, nivelacija, lager, kartica artikla, vrijednost zaliha i postojeće kontrole. Ne obračunava se posebna doplata za „napredne zalihe“. Šifarnici i prodaja dostupni po fiskalnoj licenci ostaju dostupni bez kupovine cijelog robnog modula.

Robno se obračunava van kompleta automatizacija. Na primjer, START za dvije firme sa robnim modulom i svim automatizacijama samo na jednoj firmi ima mjesečnu doplatu od **15 €** (2 × 5 € za robno i 5 € za automatizacije). Sa osnovnim paketom od 29 € ukupno je **44 €** prije PDV-a.

### 5.5. Šta se ne naplaćuje

- Ručni IRMS ostaje u osnovnim paketima. Zakazana IRMS sinhronizacija i noćni SEP za KUF nijesu dio kompleta.
- Za OneDrive se ugovara automatizacija arhiviranja. Nema prodaje dodatnih GB prostora platforme.
- Dodatni menadžerski izvještaji, OCR i AI obrada nemaju zasebnu cijenu. Standardni izvještaji ostaju uključeni.
- Nedovršeni postupci i budući moduli prate se u [planu rada do kraja 2026.](../NEXT_STEPS.md). Samo evidentiranje zadatka ne uključuje ga u ponudu.

## 6. Istek, obnova i deaktivacija

### 6.1. Statusi i posljedice

| Stanje | Ponašanje |
|---|---|
| Aktivna redovna ili GRATIS usluga | Rad u okviru odobrenih mogućnosti i korisničkih prava. Trajni GRATIS nema automatski istek. |
| Probna pretplata za knjigovodstvo | Za agenciju važe pojedinačni uslovi iz odjeljka 3.4. Po isteku bez nastavka slijedi „Samo pregled“. |
| Pred istekom | Rad se nastavlja uz upozorenje. Modul 01 predviđa upozorenje 15 dana prije isteka. |
| Odobren dodatni rok | Usluga ostaje dostupna do odobrenog datuma |
| Istekla ili komercijalno suspendovana usluga | Samo pregled, štampa i izvoz u okviru te usluge |
| Obnovljena usluga | Ponovo su dostupne ugovorene funkcije u okviru važećih prava |
| Administrativno deaktivirana agencija | Posebna odluka platformskog admina koja blokira pristup korisnicima te agencije bez brisanja podataka |

**Neplaćanje ili istek ne pokreću administrativnu deaktivaciju agencije.** Potpuna deaktivacija ostaje posebna mjera, na primjer zbog zloupotrebe ili sigurnosnog incidenta. Admin može ponovo aktivirati agenciju. Pri povratku se primjenjuje stvarno stanje svake pretplate.

Prije potpune deaktivacije program upozorava na važeće i zakazane licence i zaustavlja deaktivaciju dok se tim firmama ne obezbijedi nezavisan pristup. Deaktivirana agencija zadržava zabranu prijave.

Po isteku licence za OFFICE ili pojedinačnu kasu blokira se nova prodaja na toj usluzi. Dozvoljeno je zatvoriti smjenu, dovršiti započeto slanje, izvršiti povrat i korigovati raniji račun. Sam nacrt bez započetog slanja ne daje pravo na izdavanje nakon isteka.

### 6.2. Knjigovodstvo u režimu „Samo pregled“

| Ostaje dostupno u okviru ranijih prava | Blokirano je i za administratora agencije |
|---|---|
| Prijava, odabir dodijeljene firme i poslovne godine | Kreiranje firmi i korisnika, promjena prava i poslovnih podešavanja |
| Pregled naloga, kartica, bruto bilansa, knjiga, PDV prijava i izvoda | Unos, čuvanje nacrta, izmjena, brisanje, storno, knjiženje i rasknjižavanje |
| Pregled računa, plata, osnovnih sredstava, obračuna i izvještaja | Novi poslovni dokumenti, računovodstvene fakture, obračuni plata i amortizacije |
| Pretraga, filtriranje i izvještaji iz postojećih podataka bez poslovnog upisa | Otvaranje godine, zaključavanje i otključavanje godina ili perioda |
| Štampa, preuzimanje PDF i Excel dokumenata, izvoz postojećih podataka | Uvoz dokumenata i izvoda, masovne izmjene, sinhronizacije i automatike koje upisuju podatke |
| Klijentski portal za pregled, detalji pretplate i kontakt podrške | Poslovne izmjene kroz portal, direktne zahtjeve, zakazane poslove ili ponavljanje neuspjelog zadatka |

Ograničenje važi za sve postojeće i buduće računovodstvene module, čak i ako je korisnik otvorio obrazac prije isteka. Server provjerava pravo pri izvršenju svake poslovne izmjene. Skrivena ili onemogućena dugmad samo pomažu korisniku da prepozna ograničenje.

Aplikacija tokom ograničenja može stalno prikazivati sljedeću poruku.

> Pretplata za knjigovodstvo istekla je 15.12.2026. Podatke i dalje možete pregledati, štampati i preuzimati. Za unos i knjiženje potrebno je obnoviti pretplatu.
>
> **Detalji pretplate** · **Kontaktirajte podršku**

### 6.3. Prodaja tokom prekida knjigovodstvene pretplate

Ako je OFFICE ili konkretna kasa aktivna, ovlašćeni klijent nastavlja prodaju, izdavanje i fiskalizaciju računa. U okviru aktivne usluge ostaju dostupne pripadajuće funkcije kao što su avansi, storno, artikli i cijene, smjene i izvještaji. To ne daje pravo upisa u zaključano ili isteklo knjigovodstvo.

**Primjer sa 500 računa.** Agenciji je knjigovodstvo isteklo 1. decembra. Klijent sa važećom fiskalnom pretplatom izda 500 računa tokom decembra. Računi se sačuvaju i ostaju vidljivi ovlašćenim korisnicima. Ne upisuju se automatski u knjigovodstvo i agencija ih ne može ručno proknjižiti dok ne obnovi pretplatu.

Poslije obnove agencija može pregledati šta čeka, preuzeti dokumente koji nedostaju i proknjižiti ih uz redovne kontrole duplikata, prava, poslovne godine i PDV perioda. Obnova ne otključava zaključani period i ne smije izazvati ponovno fiskalizovanje ili dvostruko knjiženje.

## 7. OFFICE, POS i izbor platioca

### 7.1. Pojedinačni uslovi po firmi i kasi

Za OFFICE admin bira firmu, cijenu, period, početak, istek, status, platioca, eventualni popust ili besplatan rad, uslove obnove i napomenu. Za svaku POS licencu dodatno bira poslovnu jedinicu i konkretnu kasu. Može ugovoriti samo ljetnju sezonu za jednu kasu, a ostale kase ostaviti aktivnim cijele godine.

Kod direktne naplate vlasnik platforme izdaje račun firmi. Kod partnerske naplate izdaje račun agenciji koja plaća za firmu. Agencija može imati posebnu partnersku cijenu i sama dogovara svoju naknadu sa klijentom.

**Primjer mješovite naplate za istu firmu**

| Firma | Usluga | Platilac | Mjesečno |
|---|---|---|---:|
| ALFA DOO | OFFICE | Agencija | 8 € |
| ALFA DOO | Kasa 1 | ALFA DOO | 15 € |
| ALFA DOO | Kasa 2 | ALFA DOO | 12 € |
| ALFA DOO | Kasa 3 | ALFA DOO | 12 € |

Agenciji se obračunava **8 €**, a firmi **39 €**. Ukupno je obračunato **47 €**. Svaka stavka pripada samo jednom platiocu za isti period.

#### 7.1.1. Besplatan DEMO režim i aktivacija fiskalnih licenci

**Pitanje 1.8 — usvojeno.** Za OFFICE, prvu POS kasu i svaku dodatnu kasu **nema probnog perioda sa stvarnom fiskalizacijom**. Samo je DEMO režim podrazumijevano besplatan. Probni period knjigovodstva agencije ne daje njenim klijentima pravo na besplatnu fiskalizaciju.

| Režim | Šta korisnik može da radi | Naplata |
|---|---|---|
| DEMO OFFICE i DEMO POS | Vježba izdavanje računa, prodaju, rad sa smjenama i štampu na izmišljenim podacima, bez stvarnog sertifikata i slanja fiskalnom servisu | Trajno besplatno, bez aktivacije stvarne licence |
| OFFICE | Izdaje stvarne bezgotovinske račune uz aktivnu licencu firme, odgovarajuća prava i ispunjene fiskalne uslove | Od ugovorenog datuma aktivacije OFFICE licence |
| Prva i svaka dodatna POS kasa | Obavlja stvarnu prodaju uz aktivnu licencu konkretne kase, odgovarajuća prava i ispunjene fiskalne uslove | Za svaku kasu posebno od njenog ugovorenog datuma aktivacije |

Svaki demonstracioni račun na ekranu, štampi i u izvozu nosi oznaku **„DEMO — NIJE FISKALNI RAČUN“**. Simulacije su odvojene od stvarnog prometa, numeracije računa, fiskalnih evidencija i knjigovodstva. Korišćenje DEMO režima ne pokreće naplatu. Za stvarnu licencu datum prvog izdatog računa ne pomjera ugovoreni početak obračuna.

**Platformski admin može za svaku firmu i svaku kasu posebno** podesiti dostupnost DEMO režima, aktivaciju, cijenu, platioca, trajanje i obnovu licence. Može odobriti popust, besplatan period sa određenim datumima ili trajno besplatnu stvarnu licencu. Takvo odobrenje važi samo za odabranu uslugu i evidentira se sa prethodnim i novim uslovima. Za stvarnu fiskalizaciju i dalje važe sve redovne provjere.

Po isteku bez obnove ovlašćeni korisnici zadržavaju pregled, štampu i izvoz podataka istekle usluge. Izdavanje novih računa po toj licenci prestaje. Ostale aktivne licence rade nezavisno od nje i od statusa knjigovodstvene pretplate agencije.

### 7.2. Promjena platioca

Admin može prenijeti buduće obaveze sa firme na agenciju, sa agencije na firmu ili sa jedne agencije na drugu. Za svaku obuhvaćenu uslugu bira datum primjene. Promjena platioca nije prenos knjigovodstvenih podataka ili korisničkih prava.

Stara zaduženja, uplate, raniji platioci, cijene i izdati računi ostaju u istoriji. Već pokriveni period ne zadužuje se ponovo. Ako firma preuzme plaćanje nakon isteka, admin može produžiti samo odabrane usluge.

### 7.3. Redovne cijene OFFICE i POS licenci

**Usvojene početne cijene** važe za direktnu prodaju. Admin za svaku firmu i svaku kasu može posebno odrediti cijenu, količinski popust, promotivni ili besplatni period i trajanje licence. Može svim kasama firme dodijeliti istu cijenu.

| Usluga | Mjesečno | Godišnje |
|---|---:|---:|
| OFFICE po firmi | 10 € | 100 € |
| Prva POS kasa | 15 € | 150 € |
| Druga i treća POS kasa, svaka | 12 € | 120 € |
| Četvrta i svaka naredna POS kasa | 10 € | 100 € |

Količinski popust računa se po kasama iste firme kroz sve poslovne jedinice. Cijena za četvrtu kasu odnosi se na tu i svaku narednu kasu. Gašenje jedne kase ne povećava automatski ugovorenu cijenu preostalih. OFFICE i pet kasa po redovnom cjenovniku koštaju **69 € mjesečno** (10 + 15 + 12 + 12 + 10 + 10).

**Sezonski primjer.** Jedna cjelogodišnja kasa košta 150 €. Dvije dodatne kase rade od maja do septembra po 12 € mjesečno, po 60 € za sezonu. Ukupno je 270 € godišnje. Poslije sezone klijent zadržava pregled i istoriju. Pri ponovnoj aktivaciji zadržavaju se podešavanja.

Planirani sadržaj licenci obuhvata sljedeće funkcije, uz redovne fiskalne i korisničke kontrole.

- **OFFICE** uključuje bezgotovinske fakture, predračune, avansne i konačne račune, storno, kupce, artikle i usluge, slanje mailom, PDF, pregled naplate i dugovanja i izvještaje o prodaji.
- **POS** obuhvata prodaju, gotovinska, kartična i kombinovana plaćanja, storno, povrat, avanse, artikle i cijene, barkod čitač, termalnu štampu, smjene, operatere i izvještaje o prometu po kasi i operateru.
- Broj izdatih računa, artikala, kupaca, poslovnih godina i operatera na istoj kasi ne povećava cijenu. Osnovni izvještaji, pregled arhive, ponovna štampa, redovna ažuriranja i povezivanje sa knjigovodstvom uključeni su u uslugu.

### 7.4. Dva modela partnerstva

> **Kasnije.** Odjeljci 7.4–7.8 opisuju budući partnerski program. U prvoj fazi admin ručno bira platioca i određuje pojedinačnu cijenu.

**Platformski admin za svaku agenciju posebno** može uključiti ili isključiti partnerstvo, izabrati jedan ili oba modela, odrediti početak i kraj saradnje, nivo i pragove, cijene, vrstu i trajanje provizija, način izmirenja, prelazak između nivoa i pojedinačne izuzetke po firmi ili kasi. Izmjene važe od odabranog datuma i ne mijenjaju uslove drugih agencija.

| Model | Kome platforma izdaje račun | Kako agencija ostvaruje prihod |
|---|---|---|
| A — agencija plaća | Agenciji po partnerskoj cijeni | Agencija sama određuje cijenu klijentu, uključuje uslugu u svoju naknadu ili je poklanja |
| B — preporuka | Firmi direktno | Partner ostvaruje proviziju po naplaćenoj usluzi koju je preporučio |
| Direktna prodaja bez provizije | Firmi direktno | Nema partnerske naknade |

Model se bira za svaku uslugu i period. Ista agencija može plaćati OFFICE za firmu i ostvarivati proviziju za POS koji ta firma plaća direktno. **Za istu uslugu i isti period ne mogu se istovremeno priznati partnerska nabavna cijena i provizija.**

### 7.5. Nivoi i uslovi promjene

Partnerski nivo je nezavisan od računovodstvenog paketa. Agencija na START paketu može imati GOLD partnerstvo, a agencija na PREMIUM paketu može biti bez partnerstva.

| Nivo | Aktivne firme sa fiskalizacijom | Podrazumijevano trajanje provizije za preporuku |
|---|---:|---:|
| BRONZE | 1–20 | 12 mjeseci |
| SILVER | 21–50 | 18 mjeseci |
| GOLD | 51–100 | 24 mjeseca |
| PLATINUM | 101 i više | 36 mjeseci |
| INDIVIDUAL | Poseban ugovor | Po dogovoru, uključujući trajnu proviziju |

Za nivo se broje različite firme sa najmanje jednom aktivnom komercijalnom OFFICE ili POS pretplatom, u oba partnerska modela. Firma sa OFFICE uslugom i pet kasa broji se jednom. Firme koje koriste samo DEMO režim i firme kojima su sve usluge istekle ne ulaze u zbir.

- **Viši nivo.** Čim se ispuni prag, sistem predlaže promjenu od prvog dana narednog mjeseca. Admin može potvrditi, odložiti, promijeniti datum ili za tu agenciju odobriti automatski prelazak.
- **Niži nivo.** Početno pravilo je prijedlog nakon tri uzastopna mjeseca ispod praga i potvrda admina. Admin uređuje toleranciju i automatsku promjenu za svaku agenciju.
- **Obuhvat.** Admin određuje da li uslovi važe samo za nove klijente ili i za postojeće, od narednog perioda ili po obnovi ugovora. Izdati računi i već ostvarene provizije ostaju nepromijenjeni.

### 7.6. Model A — usvojene partnerske cijene

Mjesečni iznosi su po firmi za OFFICE i po pojedinačnoj kasi za POS. Partnerska nabavna cijena važi dok traje ugovorena saradnja. Rokovi provizija iz odjeljka 7.5 odnose se samo na model B.

| Usluga | Redovna | BRONZE | SILVER | GOLD | PLATINUM |
|---|---:|---:|---:|---:|---:|
| OFFICE | 10 € | 7 € | 6,50 € | 6 € | 5 € |
| Prva POS kasa | 15 € | 12 € | 11 € | 10 € | 9 € |
| Druga i treća POS kasa, svaka | 12 € | 9 € | 8,50 € | 8 € | 7 € |
| Četvrta i svaka naredna POS kasa | 10 € | 8 € | 7,50 € | 7 € | 6 € |

**Primjer.** SILVER agencija za 50 OFFICE licenci mjesečno plaća platformi 325 €. Ako ih klijentima naplaćuje po 10 €, razlika iznosi 175 € mjesečno prije ostalih troškova agencije.

### 7.7. Model B — usvojene provizije za preporuke

Podrazumijevana provizija je fiksni mjesečni iznos po naplaćenoj usluzi. Za INDIVIDUAL partnera admin ugovara sve iznose posebno.

| Usluga | BRONZE | SILVER | GOLD | PLATINUM |
|---|---:|---:|---:|---:|
| OFFICE | 1,50 € | 2 € | 2,50 € | 3 € |
| Prva POS kasa | 2 € | 2,50 € | 3 € | 4 € |
| Druga i treća POS kasa, svaka | 1,50 € | 2 € | 2,50 € | 3 € |
| Četvrta i svaka naredna POS kasa | 1 € | 1,50 € | 2 € | 2,50 € |

**Primjer.** GOLD partner sa 60 naplaćenih OFFICE usluga, 20 prvih kasa i 10 drugih ili trećih kasa ostvaruje 150 € + 60 € + 25 € = **235 € mjesečno**. Ako ugovor dozvoljava korišćenje salda za PREMIUM od 149 €, ostaje 86 €.

Admin može izabrati fiksnu, procentualnu, jednokratnu ili kombinovanu naknadu, kao i saradnju bez provizije. Procentualna provizija računa se na stvarno naplaćenu neto vrijednost poslije popusta. Fiksna provizija za uslugu ne može biti veća od njene naplaćene neto vrijednosti.

**Početak i trajanje prava**

- Rok teče od prvog plaćenog perioda konkretne usluge. Besplatno testiranje ne troši taj rok. Ako prvi plaćeni period počinje 1. februara 2027, pravo od 12 mjeseci traje zaključno sa 31. januarom 2028.
- Admin može odabrati jednokratnu naknadu, 3, 6, 12, 18, 24 ili 36 mjeseci, proizvoljan broj mjeseci, trajnu proviziju ili trajanje vezano za knjigovodstvenu saradnju.
- Za neplaćenu stavku provizija čeka uplatu. Ako je pravo važilo za obračunski period, kasnija uplata omogućava priznavanje pripadajuće provizije. Ista uplata ne smije dva puta povećati saldo.
- Za godišnju pretplatu po cijeni deset mjeseci obračunava se deset mjesečnih provizija kada pravo pokriva cijeli period. SILVER partner za naplaćeni godišnji OFFICE od 100 € ostvaruje **20 €**. Dva besplatna mjeseca ne stvaraju proviziju. Pri obračunu provjeriti preostali rok prava, storna i povrate.

### 7.8. Promjena agencije i partnerski saldo

Trenutna knjigovodstvena agencija i partner koji je doveo klijenta vode se odvojeno. Ako klijent poslije šest mjeseci pređe iz agencije A u B, A može zadržati preostalih šest mjeseci ugovorene dvanaestomjesečne provizije. Ako je trajanje izričito vezano za vođenje knjiga, pravo prestaje sa tom saradnjom. B ne preuzima proviziju automatski.

Admin može promijeniti primaoca i datum prestanka prava. Prethodna agencija gubi pristup poslovnim podacima kada joj prestane ovlašćenje, čak i kada još ostvaruje proviziju.

Partner vidi samo svoj ugovor, nivo, sljedeći prag, firme i usluge obuhvaćene partnerstvom, provizije na čekanju, ostvarene iznose, istoriju korišćenja, isplate i raspoloživi saldo. Ugovorom se mogu dozvoliti korišćenje za pretplatu, dodatne licence i automatizaciju, prenos salda ili dokumentovana isplata.

**Primjer salda.** Od 2.450 € ostvarenih provizija, 1.490 € iskorišćenih za pretplate i 500 € isplaćenih partneru ostaje **460 €**. Saldo se računa iz evidentiranih obračuna, korišćenja, isplata i odobrenih korekcija. Promjene imaju istoriju. Način dokumentovanja i poreski tretman izmirenja treba posebno definisati.

## 8. Periodi, rokovi i način naplate

> **Kasnije.** Odjeljci 8 i 9 uređuju automatizaciju obračuna i naplate. U prvoj fazi admin ručno prati naplatu i određuje do kada usluga važi.

### 8.1. Pravila za svakog platioca

**Podrazumijevana je naplata unaprijed.** Platformski admin za svaku agenciju i svaku firmu koja direktno plaća može odabrati naplatu unazad. Izbor se primjenjuje na usluge koje se fakturišu tom platiocu. Kada dvije usluge iste firme imaju različite platioce, mogu biti obračunate u različitim mjesecima.

Podržani periodi su mjesečni, tromjesečni, polugodišnji, godišnji i sezonski sa proizvoljnim datumima. Probni period iz odjeljka 3.4 važi samo za knjigovodstvo. Pojedinačno odobreni besplatni periodi za OFFICE i POS uređeni su u odjeljku 7.1.1. Prvog u mjesecu obračunavaju se samo stavke kojima je došao red za fakturisanje. Godišnja usluga ne ulazi u svaki mjesečni obračun.

| Primjer obračuna 1. februara 2027. | Način naplate | Period na računu |
|---|---|---|
| Agencija A | Mjesečno unaprijed | 1–28. februar 2027. |
| Agencija B | Mjesečno unazad | 1–31. januar 2027. |
| Firma A za svoje kase | Mjesečno unaprijed | 1–28. februar 2027. |
| Firma B na početku godišnjeg ugovora | Godišnje unaprijed | 1. februar 2027. – 31. januar 2028. |

Kod prelaska sa naplate unaprijed na naplatu unazad ili obrnuto čuvaju se datum promjene, već fakturisani period, plaćeni period i sljedeći period za obračun. Ako je februar već fakturisan unaprijed, ne ulazi ponovo u martovski obračun unazad. Nijedan nepokriveni period ne smije se preskočiti.

### 8.2. Naplata nepotpunog mjeseca

**Pitanje 1.9 — usvojeno.** Nepotpuni mjesec se po pravilu naplaćuje **proporcionalno broju aktivnih dana, kao zasebna stavka na sljedećem redovnom računu platioca**. Uz stavku se prikazuju usluga, period od–do, broj obračunatih dana, ukupan broj dana u mjesecu, ugovorena mjesečna cijena i iznos. Pri aktivaciji se po pravilu ne priprema poseban nacrt.

**Iznos stavke = ugovorena mjesečna cijena × broj naplativih dana ÷ broj kalendarskih dana u tom mjesecu.** Računaju se dan aktivacije i posljednji aktivni dan. Isključuju se besplatni i već obračunati dani. Mjesec ima 28, 29, 30 ili 31 dan. Konačni iznos svake stavke zaokružuje se na cent, bez prethodnog zaokruživanja dnevne cijene.

Pravilo važi za mjesečne pakete agencija, dodatne firme i korisnike, OFFICE, svaku POS kasu, module i automatizacije. Za godišnje i sezonske licence sa posebno ugovorenom cijenom i periodom važe uslovi tog ugovora.

**Primjer za prvu POS kasu od 15 € mjesečno bez PDV-a.** Aktivacija 20. januara 2027. daje 12 naplativih dana do 31. januara. Iznos je 15 € × 12 ÷ 31 = **5,81 €**.

| Ugovoreni način naplate | Stavke u nacrtu 1. februara 2027. | Ukupno bez PDV-a |
|---|---|---:|
| Unaprijed | 20–31. januar (5,81 €) i 1–28. februar (15,00 €) | **20,81 €** |
| Unazad | 20–31. januar (5,81 €). Februar ide u nacrt 1. marta. | **5,81 €** |

Kod naplate unaprijed prvi nepotpuni mjesec predstavlja izuzetak. Redovni mjeseci se i dalje naplaćuju unaprijed. Kod promjene platioca svaka stavka pripada platiocu koji je ugovoren za taj period prema odjeljku 7.2.

**Platformski admin može promijeniti pravila za svakog platioca i svaku uslugu posebno.** Može za konkretnu agenciju, firmu, kasu, modul ili automatizaciju izabrati proporcionalnu cijenu, puni mjesec ili besplatan ostatak mjeseca. Može prilagoditi period i način obračuna, pripremiti zaseban nacrt odmah po aktivaciji ili pridružiti stavku narednom redovnom računu. Pojedinačno podešavanje ima prednost nad opštim pravilom i ne mijenja druge ugovore.

Iznos koji čeka sljedeći račun ostaje vidljiv adminu i ako usluga prestane prije narednog obračuna. Već pripremljena ili fakturisana stavka ne dodaje se ponovo. Za svaki nacrt važi pregled i potvrda admina prije izdavanja, fiskalizacije i slanja emailom. Prije implementacije treba provjeriti kada je objedinjavanje perioda na istom računu dozvoljeno.

### 8.3. Rok plaćanja i tolerancija

Admin za platioca može podesiti rok plaćanja, dodatne dane tolerancije, popust, opomene, automatsko ograničenje po isteku odobrenog roka, adresu za prijem računa, dodatnu adresu i internu napomenu. Može odobriti individualno produženje ili izuzetak.

Datum dospijeća računa, datum do kojeg je usluga odobrena i datum prelaska u pregled prate se odvojeno. Posebno je važno da naplata unazad dozvoljava ugovoreni rad prije izdavanja računa.

**Ilustrativan raspored za januar**

| Datum | Događaj |
|---|---|
| 1. januar | Sistem priprema nacrte za januar za platioce koji plaćaju unaprijed |
| 2. januar | Admin pregleda i potvrđuje odabrane nacrte |
| 10. januar | Ugovoreni rok za uplatu |
| 11. januar | Podsjetnik platiocima sa otvorenim dugom |
| 15. januar | Posljednje upozorenje i kraj odobrene tolerancije |
| 16. januar | Za nepodmirene usluge bez dodatnog odobrenja primjenjuje se ugovoreno ograničenje |

Ovi datumi su primjer. Samo priprema redovnih nacrta prvog u mjesecu predstavlja dogovoreni fiksni mjesečni događaj.

## 9. Mjesečni obračun i izdavanje računa za pretplate

> **Kasnije.** U prvoj fazi račune za pretplate izdaje admin ručno.

Račune za pretplate izdaje firma vlasnika platforme kroz sopstveni program. Ovaj postupak je odvojen od svakodnevnog izdavanja prodajnih računa klijenata na OFFICE-u i kasama.

### 9.1. Prvog u mjesecu program priprema nacrte

1. Utvrđuje koje usluge i periodi dospijevaju za obračun, uključujući prethodni period kod naplate unazad i neobračunate dijelove mjeseca iz odjeljka 8.2 kod oba načina naplate.
2. Za svaku stavku utvrđuje važećeg platioca, redovnu, promotivnu ili partnersku cijenu, način unosa PDV-a, količinu, uključene licence, doplate, popuste i eventualni besplatni period. Kod direktne naplate provizija partnera prati se zasebno i čeka naplatu.
3. Provjerava već pripremljene i fakturisane periode. Ponovljeno pokretanje za isti mjesec ne smije napraviti dupli nacrt ili stavku.
4. Grupiše stavke po platiocu. Za firmu priprema pojedinačni račun, a za agenciju zbirni račun sa specifikacijom firmi, usluga, kasa, perioda, količina i cijena.
5. Prikazuje broj i vrijednost nacrta, broj spremnih za potvrdu i stavke kojima nedostaju podaci, na primjer email, cijena ili platilac.
6. Završava u statusu **NACRT**. Bez potvrde platformskog admina nema izdavanja, fiskalizacije ni slanja mailom.

**Primjer zbirne specifikacije jedne agencije za isti mjesec**

| Korisnik usluge | OFFICE | POS | Knjigovodstvo | Ukupno |
|---|---:|---:|---:|---:|
| Firma A | 8 € | — | — | 8 € |
| Firma B | 8 € | 20 € | — | 28 € |
| Firma C | 8 € | 10 € | — | 18 € |
| Firma D | 8 € | — | — | 8 € |
| Firma E | 8 € | 30 € | — | 38 € |
| Sama agencija | — | — | 50 € | 50 € |
| **Ukupno** | **40 €** | **60 €** | **50 €** | **150 €** |

U specifikaciju ulaze samo usluge koje ova agencija plaća. Kase koje firma A plaća direktno prikazuju se na računu firme A. Iznosi u primjerima prikazuju zbir ugovorenih stavki bez definisanja poreskog tretmana.

### 9.2. Admin pregleda i potvrđuje

Admin može otvoriti nacrt, provjeriti specifikaciju, korigovati cijenu, dodati popust ili napomenu, izuzeti pojedinu uslugu i odložiti fakturisanje. Odložene stavke ostaju vidljive za narednu provjeru. Jednokratna korekcija nacrta sama po sebi ne mijenja budući ugovor.

Potvrđuje pojedinačni račun, više označenih računa ili sve ispravne nacrte. Neispravni ili odloženi nacrti ostaju na pregledu. Potvrda mora biti vezana za sadržaj koji je admin pregledao. Izmijenjeni nacrt traži novu potvrdu.

### 9.3. Poslije potvrde

Za potvrđene račune slijede izdavanje i fiskalizacija, priprema PDF-a i pripadajuće specifikacije, dostava na ugovorene adrese i praćenje potraživanja. Neuspjela dostava ne poništava uspješno izdati račun ili obavezu plaćanja.

| Događaj | Očekivani rezultat |
|---|---|
| Nacrt još nije potvrđen | Ostaje na pregledu, čak i ako je počeo novi mjesec |
| Fiskalizacija nije uspjela | Prikaz greške, bez slanja računa |
| Ishod fiskalizacije nije poznat | Prvo provjeriti stanje prethodnog pokušaja da se izbjegne duplo izdavanje |
| Fiskalizacija uspjela, mail nije dostavljen | Ponoviti samo dostavu postojećeg računa |
| Ponovljena potvrda ili obrada | Bez duplog računa, zaduženja ili fiskalizacije |

### 9.4. Evidencija uplata i produženja

Za svaki račun prate se tri odvojene grupe statusa.

| Evidencija | Moguće vrijednosti |
|---|---|
| Izdavanje | Nacrt, potvrđen, fiskalizovan, greška fiskalizacije, storniran |
| Dostava | Nije poslato, poslato, greška pri slanju |
| Naplata | Neplaćeno, djelimično plaćeno, plaćeno, sa oznakom prekoračenog roka za otvoreni dug |

Admin vidi iznos računa, pojedinačne uplate, preostali dug, rok i pokrivene usluge. Produženje čuva prethodni i novi period, ko ga je odobrio, kada i po kom osnovu. U kasnijoj fazi povezivanje sa bankovnim izvodima može prepoznati uplatu, predložiti povezivanje sa računom i produženje odgovarajućih usluga.

Kod djelimične uplate zbirnog računa mora se znati koje su stavke podmirene prije ograničavanja pojedinih usluga. Pravilo raspodjele iznosa još treba odabrati.

## 10. Administracija i izvještaji

> **Prva faza** obuhvata uređivanje pretplata, paketa, cijena, limita, prava, platioca i pregled isteka. Ostale stavke u tabeli opisuju kasniji razvoj.

| Dio administracije | Sadržaj |
|---|---|
| Kontrolna tabla | Aktivne agencije, OFFICE pretplate i POS kase, nacrti za potvrdu, greške, predstojeći isteci i dugovanja |
| Paketi i cjenovnik | Knjigovodstveni paketi, OFFICE, POS, dodaci, automatizacije, partnerske cijene i popusti |
| Pretplate agencija | Paket, pojedinačni uslovi, stvarna potrošnja prema limitima, firme sa automatizacijama, dodatne licence i istorija |
| Pretplate firmi | Firma i PIB, OFFICE, poslovne jedinice i pojedinačne kase sa cijenom, platiocem, periodom i statusom |
| Platioci | Direktna i partnerska naplata, ugovorni uslovi, kontakti i istorija promjena |
| Partnerski program | Nivoi, pragovi, promjene i izuzeci po agenciji, cijene i provizije po usluzi, trajanje prava, obračuni, korišćenje salda i isplate |
| Obračun pretplata | Mjesečni nacrti, pojedinačni i zbirni obračuni, specifikacije, korekcije, odlaganje i potvrda |
| Računi i naplata | Izdati računi, fiskalizacija, dostava, uplate, otvorene stavke, opomene i produženja |
| Izvještaji | Očekivani mjesečni i godišnji prihod, fakturisano, naplaćeno, nenaplaćeno, pregledi po platiocu i usluzi |
| Isteci | Pretplate koje ističu u narednih 7, 15 i 30 dana, istekle, suspendovane i probne usluge |

Na kartici agencije treba biti moguće objasniti iznos svakog računa prema paketu, ugovorenim izuzecima, dodacima i periodu. Na kartici firme mora biti jasno ko plaća OFFICE i svaku kasu, do kada važe i zbog čega je pojedina usluga eventualno ograničena.

## 11. Veza sa postojećim projektom

- [Master specifikacija, odjeljak 7.4](00_MASTER_SPEC_Racunovodstveni_Program_AZURIRAN_KIF_KUF.md) i [Modul 01, odjeljak 9](01_Korisnici_Agencije_Prava.md) ostavljaju izbor politike po isteku. Ovdje je izabran režim **samo za pregled**. Administrativna deaktivacija ostaje zasebna.
- [Prisma šema](../prisma/schema.prisma) već poznaje `AgencijaPretplata`, paket, datume, status, limite firmi i korisnika i podatke o obnovi. [Admin akcije](../src/app/admin/actions.ts) i [provjera pristupa](../src/lib/auth.ts) već poznaju aktivaciju i deaktivaciju agencije. To je polazno stanje za budući rad.
- [Arhitektura sistema](../docs/architecture.md) opisuje postojeću noćnu SEP obradu. Komercijalna prava treba primijeniti i na postojeće automatizacije, uz očuvanje pojedinačnog uključivanja firmi, evidencije rezultata i zaštite od duplikata.
- [Direktni fiskalni portal](fiskalizacija/DIRECT_FISCAL_CLIENT_PORTAL_SPEC.md) i [POS modul](fiskalizacija/SUMMA_POS_MODULE_SPEC.md) ostaju osnova za operativna prava i fiskalne kontrole. Komercijalni istek jedne licence ne smije pokrenuti globalnu fiskalnu suspenziju firme.
- Za sve promjene uslova, cijena, limita, statusa, platioca, potvrde računa, uplate i obnove potrebna je evidencija ko je, kada i za koga izvršio radnju, sa starim i novim vrijednostima. Zadržavaju se izolacija agencija i firmi, korisnička prava, revizijski trag i računovodstvene kontrole.
- Novčani obračuni slijede [projektna pravila](../AGENTS.md) za računanje u centima. Ugovorena prava ne mogu zaobići zaključavanje godine i PDV perioda, pravila knjiženja ili postojeću fiskalnu zaštitu.

## 12. Provjere za buduću implementaciju

### 12.1. Provjere prve faze

| Slučaj | Očekivani rezultat |
|---|---|
| Admin aktivira agenciju do 31. januara | Agencija može raditi 31. januara. Od 1. februara bez intervencije admina ostaju prijava, pregled, štampa i izvoz. |
| Admin provjerava predstojeće isteke | Iz liste se vidi da li uskoro ističe knjigovodstvo, OFFICE ili određena kasa. |
| Admin produži isteklo knjigovodstvo | Dozvoljeni upisi ponovo rade nad sačuvanim podacima. Zaključani periodi i datumi fiskalnih licenci ostaju nepromijenjeni. |
| Admin ručno prebaci agenciju u „Samo pregled“, a zatim je deaktivira | U prvom stanju prijava je moguća. Tek posebna deaktivacija blokira prijavu korisnika agencije. |
| Dvije agencije imaju PRO, a samo prvoj se promijene cijena, kvote i SEP | Druga agencija i osnovni PRO ostaju nepromijenjeni |
| Admin dodijeli jednoj agenciji PREMIUM uz trajni GRATIS | Paket ostaje PREMIUM, iznos za naplatu je 0 €, nema roka obnove ni opomena. Licence klijenata zadržavaju svoje uslove. |
| Firmi istekne GRATIS za OFFICE bez nastavka | OFFICE prelazi u „Samo pregled“ bez novog zaduženja. Aktivne kase i knjigovodstvo nastavljaju rad. |
| Admin prebaci samo jednu kasu sa trajnog GRATIS-a na redovnu pretplatu | Ugovorena cijena važi od datuma promjene. Istorija čuva oba stanja, a ostale kase zadržavaju svoje uslove. |
| Admin odobri besplatan mjesec samo drugoj kasi | Za taj period nema zaduženja za drugu kasu. Cijene i periodi prve kase i OFFICE licence ostaju isti. |
| Admin odobri besplatan dodatak jednoj agenciji | Usluga radi bez zaduženja, čak i ako se kasnije promijeni opšti cjenovnik |
| Limit firmi je dostignut | Postojeće firme nastavljaju rad, nova aktivna firma zahtijeva slobodnu licencu |
| U jednoj firmi postoji 150 zaposlenih i više klijentskih naloga | Ne troše korisničke licence radnika agencije |
| Noćni SEP istekne, a knjigovodstvo traje | Noćni posao preskače firmu, ručni SEP ostaje dostupan |
| Knjigovodstvo istekne dok je otvorena forma ili zakazan posao | Upis je odbijen, pregled i izvoz ostaju dostupni |
| Poslije isteka klijent izda 500 računa | Prodaja radi, računovodstveni upisi čekaju obnovu, naknadna obrada ne pravi duplikate |
| Istekla samo jedna POS kasa | Ostale plaćene kase i OFFICE mogu nastaviti izdavanje |

### 12.2. Provjere za kasniji razvoj

| Slučaj | Očekivani rezultat |
|---|---|
| Administrator postavi lozinku, a nekoliko dana kasnije se prvi put prijavi | Rok počinje prvom uspješnom prijavom i ne počinje ponovo pri sljedećoj prijavi |
| Agencija ima pet stvarnih firmi i jednu demonstracionu | Limit stvarnih firmi je popunjen. Sve četiri probne automatizacije mogu se uključiti na jednoj istoj izabranoj firmi. |
| Agencija poslije probe kupi START i kasnije pređe na PRO | Zadržava istu DEMO kopiju sa vježbama bez doplate i bez zauzimanja licence stvarne firme |
| Platformski admin promijeni pristup i pravo vraćanja za jednu agenciju | Prava drugih agencija i njihove kopije ostaju nepromijenjeni |
| Korisnik simulira SEP i ponovi prijem istih računa | Nema stvarnog poziva, duplih dokumenata ni potrošnje ugovorene kvote |
| Ovlašćeni korisnik potvrdi vraćanje jedne DEMO firme | Vraćaju se samo njeni početni podaci. Ostale kopije, stvarne firme i centralni šablon ostaju netaknuti. |
| Pretplata istekne dok je otvoren dijalog za vraćanje DEMO firme | Potvrda ne mijenja podatke. Ostaju pregled, štampa i izvoz. |
| Admin produži probu i poveća kvote samo jednoj agenciji | Za nju se usklađuju rokovi obavještenja i prava. Ostale agencije zadržavaju svoje uslove. |
| Probni period istekne bez ugovora dok firma ima plaćeni POS | Knjigovodstvo prelazi na „Samo pregled“, automatizacije staju, POS radi, a za probni rad nema nacrta računa. |
| Firma u DEMO režimu izda i odštampa račun | Račun nosi DEMO oznaku. Nema stvarne fiskalizacije, zauzimanja stvarnog broja, knjiženja ni zaduženja. |
| Firma aktivira OFFICE i dvije kase dok je agencija na probi | Svaka stvarna licenca ulazi u obračun od svog ugovorenog datuma, čak i ako prvi račun izda kasnije. |
| Istekne ugovorena šestomjesečna promocija za START | Nakon upozorenja primjenjuje se ugovorena redovna cijena, bez promjene ranijih računa |
| Promijeni se primjenjiva stopa PDV-a | Kod neto ugovora ostaje osnovica, kod bruto ugovora ostaje konačna cijena |
| Jedna firma koristi OFFICE i pet kasa preko istog partnera | Za nivo se broji jednom, za obračun se provjerava svaka usluga |
| BRONZE partner dođe do 21. aktivne firme | Predlaže se SILVER, uz pravila prelaska te agencije |
| Partner je dva mjeseca ispod praga uz standardnu toleranciju | Nivo se još ne spušta |
| Ista firma ima OFFICE po partnerskoj cijeni i POS sa preporukom | Provizija se obračunava samo za naplaćeni POS |
| Firma promijeni agenciju dok traje pravo na proviziju | Stari partner nema pristup knjigama, a provizija prati ugovor |
| Uplata godišnjeg OFFICE računa evidentira se ponovo | SILVER provizija za punu godinu ostaje 20 €, bez duplog priznanja |
| Firma promijeni platioca ili raspored naplate | Nema duplog perioda, praznine ili prepravljanja izdatog računa |
| Redovni obračun se pokrene dva puta | Za istu uslugu i period ostaje samo jedno zaduženje u pripremi |
| POS od 15 € aktiviran je 20. januara uz naplatu unaprijed | Nacrt 1. februara sadrži 5,81 € za januar i 15 € za februar. U martu se januar ne ponavlja. |
| OFFICE od 10 € aktiviran je 29. februara 2028. uz naplatu unazad | Nacrt 1. marta sadrži 0,34 € za jedan od 29 dana februara. |
| Admin odobri besplatan ostatak mjeseca samo drugoj kasi | Ostale kase zadržavaju ugovoreni obračun. Za drugu kasu nema doplate za taj dio mjeseca. |
| Admin potvrdi samo dio nacrta | Samo potvrđeni računi smiju biti fiskalizovani i poslati |
| Dostava fiskalizovanog računa ne uspije | Ponovno slanje koristi već izdati račun |

## 13. Detalji koji još traže odluku

1. **Rokovi i opomene.** Odrediti početne rokove, računanje roka kada admin kasnije potvrdi nacrt i raspored obavještenja.
2. **Djelimična uplata i provizije.** Odrediti raspodjelu uplate po stavkama zbirnog računa, priznavanje provizije na djelimičnu uplatu, obračun kada pravo prestaje tokom godišnje pretplate, korekcije za povrate, dokumentovanje i poreski tretman izmirenja sa partnerom i uslove automatske obnove.
3. **Promjene tokom rada.** Precizirati datume promjene paketa i prekida usluge, korekcije već obračunatih iznosa i učestale zamjene aktivnih firmi.

Ovaj dokument predstavlja poslovni dogovor i podlogu za naredni razgovor. Implementacija zahtijeva poseban nalog vlasnika platforme.
