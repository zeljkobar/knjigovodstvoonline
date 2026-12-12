# SUMMA — priprema obračuna zarada za Euro model 2027.

**Zadatak za Codex** · **Crna Gora** · **Stanje izvora: 12.12.2026.**

Pripremi u projektu SUMMA obračun prema predloženom Euro modelu, kontrolu minimalne neto zarade po radnom mjestu i testove prelaza između 2026. i 2027. Isporuči kod, potrebne migracije, testove i kratku bilješku o nalazima iz provjere. Priprema treba da se može probati na sintetičkim podacima. Produkcijsku primjenu veži za potvrđenu verziju propisa i pravila prelaza.

## 1. Provjera izvora prije implementacije i aktivacije

Skupštinska evidencija korišćena za ovu specifikaciju vodi ključne akte kao **u proceduri**. Datum **01.01.2027.** je datum primjene iz predloga. U njima je stupanje na snagu predviđeno osmog dana od objave. Prije aktivacije evidentiraj broj i datum Službenog lista, stvarni datum primjene, razlike između usvojenog teksta i ove specifikacije i eventualno uputstvo Poreske uprave. Ponovo provjeri status i ako implementacija počne kasnije.

| Oblast | Primarni izvor | Šta provjeriti |
|---|---|---|
| Porez na zaradu | [EPA 1275 — status](https://zakoni.skupstina.me/akta/a-26938495-50a3-486a-904b-12398647adb4) · [Tekst predloga, čl. 1 i 2](https://zakoni.skupstina.me/download/622d96df-968a-4e48-8ba6-fbb7c5da745d#page=2) | Obuhvat prihoda, stope, datume primjene |
| PIO i nezaposlenost | [EPA 1278 — status](https://zakoni.skupstina.me/akta/a-0f1e0ef8-201e-48c8-b946-e3aa2f1ed8d3) · [Tekst predloga, čl. 1–5](https://zakoni.skupstina.me/download/71a5d76c-a724-4572-b006-ac188ba8008a#page=2) | Koje vrste doprinosa i osnove obuhvata 0% |
| Minimalna zarada | [EPA 1277 — status](https://zakoni.skupstina.me/akta/a-d15bef8d-188d-4075-8164-f978fb5b0b7f) · [Tekst predloga, čl. 1–5](https://zakoni.skupstina.me/download/e6ed3e7c-610b-4384-8934-9b0d960f3925#page=2) | Nivoi kvalifikacije radnog mjesta, prelazna zaštita, vremenski obuhvat |
| Porodiljsko i roditeljsko odsustvo | [Ministarstvo rada, 10.12.2026.](https://www.gov.me/clanak/povecanje-minimalnih-zarada-odnosice-se-i-na-zaposlene-na-porodiljskom-i-roditeljskom-odsustvu) | Obuhvat odsustava koja već traju, način računanja i primjenjiva pravila naknade |
| Prirez | [EPA 1276 — tekst predloga](https://zakoni.skupstina.me/download/30967ccc-5ceb-453d-919d-92a1565514e8#page=2) · [Odluka Opštine Bar](https://investin.bar.me/wp-content/uploads/2024/08/Odluka-o-prirezu-porezu-na-dohodak-fizickih-lica.pdf#page=1) | Razlikovati ustupljeni dio državnog poreza od opštinske stope prireza |
| Stupanje na snagu i obrasci | [Službeni list](https://www.sluzbenilist.me/) · [Poreska uprava](https://www.gov.me/poreskauprava) · [Javne objave IRMS-a](https://irms.tax.gov.me/public/posts) | Konačni propis, koje pravilo važi za decembar isplaćen u januaru, varijante korekcija, IOPPD i prelazne validacije |

Za decembarsku platu isplaćenu u januaru, naknadne isplate i korekcije ovom provjerom nije potvrđeno posebno prelazno uputstvo. Ako poseban akt ne postoji, utvrdi odgovor iz usvojenog teksta i primjenjivih odredbi, pa zapiši osnov za svaku mjeru. Potvrdu poreza, doprinosa, minimalca i IOPPD perioda vodi odvojeno, jer mogu koristiti različite datume.

## 2. Gdje raditi u projektu

Prije izmjene pročitaj važeći `AGENTS.md`, `CURRENT_STATE.md`, `NEXT_STEPS.md` i relevantnu dokumentaciju. Putevi ispod su potvrđeni u prethodnoj provjeri grane `main`, commit `72299a2` od 23.11.2026. Provjeri stanje na grani koju mijenjaš.

| Putanja | Uloga |
|---|---|
| `src/lib/payroll.ts` | Glavni obračun, porez, prirez, doprinosi, posebne osnove, bruto/neto i izbor stopa po datumu |
| `src/app/agencija/plate/actions.ts`, `src/lib/payroll-copy.ts` | Obračun iz aplikacije i kopiranje u novi mjesec. U pregledanoj verziji obračun bira poreske stope po `datum_obracuna`. |
| `src/lib/payroll-monthly-tax.ts`, `src/lib/payroll-hours.ts` | Mjesečna istorija osnovice i proporcionalni obračun radnog vremena |
| `src/app/agencija/plate/radna-mjesta/`, `prisma/schema.prisma` | Postojeći šifarnik radnih mjesta, odnos zaposlenog i radnog mjesta i tabele pravila |
| `src/lib/payroll-ioppd.ts`, `src/lib/payroll-ioppd-xml.ts`, `src/lib/payroll-oppnd.ts` | Obrasci i izvoz. Provjeriti i rekapitulaciju, knjiženje i naloge za plaćanje. |
| `tests/payroll-calculation.test.cjs`, `tests/payroll-hours.test.ts`, `scripts/check-payroll-lifecycle.cjs` | Postojeći testovi računanja i toka |

Referentni početni podaci za standardnu šifru 001 imaju PIO zaposlenog 10%, nezaposlenost 0,5% + 0,5% i poreske razrede 0% / 9% / 15%, sa početkom važenja 01.01.2026. U prethodnoj izolovanoj provjeri isti obračun 001 za 31.12.2026. i 01.01.2027. dao je iste iznose. Posebne IOPPD osnove mogu čitati stope iz svojih pravila, mimo globalnih stopa.

## 3. Poreske stope i doprinosi

| Parametar | Postojeća referenca za 001 | Predložena verzija od 01.01.2027. |
|---|---:|---:|
| PIO, zaposleni | 10% | 0% |
| PIO, poslodavac za redovnu zaradu | 0% | 0% |
| Dodatni PIO za staž sa uvećanim trajanjem | Prema primjenjivoj osnovi | 0% |
| Nezaposlenost, zaposleni | 0,5% | 0% |
| Nezaposlenost, poslodavac | 0,5% | 0% |
| Porez na zaradu | 0% do 700 €, 9% na dio od 700 € do 1.000 €, 15% iznad 1.000 € | 0% do 700 €, 9% na cio dio iznad 700 € |
| Prirez | Stopu i obračun uzimati iz opštinskog pravila | Izračunati na novi iznos poreza, sa primjenjivom opštinskom stopom |

- Iskoristi postojeće datirane tabele za poreske razrede, doprinose i posebne osnove. Za svaki datum i šifru treba da postoji jedno primjenjivo pravilo, odnosno jedan skup nepreklopljenih poreskih razreda. Ako važenje koristi inkluzivno `valid_to`, stari red završava dan prije početka novog tek kad se potvrdi datum primjene. Testiraj da novi red sa stopom **0%** pretegne nad starim pravilom i da se razlikuje od nedostajuće konfiguracije.
- Predlog širi stopu od 0% na propisane osnovice PIO i nezaposlenosti. Provjeri posebne osnove koje nose te doprinose, uključujući 048 i 079, prema konačnom zakonu i IOPPD specifikaciji. Poresku skalu za zaradu primijeni samo na prihode koje obuhvata izmijenjeni čl. 10 st. 1 tač. 1. Obračune za ugovor o djelu, zakup i kapital testiraj zasebno.
- Fond rada, Komoru, sindikat, eventualne druge obaveze i opštinske stope provjeri prema njihovim izvorima i postojećim podešavanjima. Predlozi u gornjoj tabeli ne daju osnov da se sve te stavke automatski postave na 0%. Raspodjela prihoda opštinama iz EPA 1276 nije formula prireza.
- Koristi isti obračun za bruto → neto, neto → bruto, koeficijent i preračun kod kopiranja obračuna. Sačuvaj postojeći način primjene minulog rada i fonda sati, uz posebne provjere gdje novi propis utiče na minimalac ili naknadu. Porez i prirez računaj u centima, uz postojeći način zaokruživanja dok potvrđeno pravilo ne zahtijeva drugačije.
- Evidentiraj verziju pravila i datume koje je obračun stvarno koristio. Za ranije proknjižene iznose i obrasce koristi sačuvane rezultate. Ako trenutni model nema gdje evidentirati podatak potreban za ponovljivost, dopuni model prema pravilima repozitorijuma.

### Probni iznosi za sam obračun

Za sintetički obračun iznosi bruto su u eurima. Redovi sa bruto 700 € služe za test poreske funkcije, nezavisno od kontrole minimalne zarade.

| Bruto 001 | Porez po režimu 2026. | Porez po predlogu | Prirez po predlogu uz 13% |
|---:|---:|---:|---:|
| 699,99 | 0,00 | 0,00 | 0,00 |
| 700,00 | 0,00 | 0,00 | 0,00 |
| 700,01 | 0,00 | 0,00 | 0,00 |
| 700,06 | 0,01 | 0,01 | 0,00 |
| 1.000,00 | 27,00 | 27,00 | 3,51 |
| 1.010,00 | 28,50 | 27,90 | 3,63 |
| 1.200,00 | 57,00 | 45,00 | 5,85 |

Za 1.200 € bruto, stara verzija daje PIO zaposlenog 120,00 €, nezaposlenost 6,00 € + 6,00 €, a predložena verzija za te stavke 0,00 €. Provjeri i prirez od 15% kao drugi testni parametar. Na 45 € poreza daje 6,75 €. Očekivani neto i ukupni trošak u testu izvedi uz izričito navedene postavke o teretu prireza i ostalim davanjima. Kalkulator treće strane može poslužiti za poređenje prikaza. Za poresko pravilo koristi potvrđeni izvor.

## 4. Minimalna neto zarada po radnom mjestu

| Nivo kvalifikacije utvrđen za radno mjesto | Predloženi minimalni neto za standardni učinak i puno radno vrijeme |
|---|---:|
| I ili II | 1.000,00 € |
| III ili IV | 1.250,00 € |
| V ili viši | 1.400,00 € |

1. Koristi postojeće radno mjesto i njegovu vezu sa zaposlenim. Evidentiraj nivo kvalifikacije koji se **zahtijeva za radno mjesto**, uz datum važenja. Lično obrazovanje zaposlenog vodi se odvojeno. Ako je podatak za radno mjesto nepotpun, prikaži koji podatak treba dopuniti i zadrži obračun u pripremi dok se uslov ne može provjeriti.
2. Za privatni sektor provjeri prelaznu zaštitu iz predloženog člana 101a za zaposlene koji su bili u radnom odnosu kod poslodavca **31.08.2026.** i nastavljaju iste ili pretežno iste poslove. Istorijski nivo vezuj za sistematizaciju ili ugovor koji je važio tog dana. Obuhvati i ponovno zaposlenje kod istog poslodavca na istim ili pretežno istim poslovima. Član 101a je predložen za period **01.01–31.12.2027.** Zaključak da su poslovi isti ili pretežno isti traži potvrdu odgovorne osobe, posebno kada se promijeni naziv radnog mjesta.
3. Prikaži primijenjenu kategoriju, obračunati neto relevantan za provjeru, potrebni minimum i eventualnu razliku. Omogući unos korekcije kroz postojeći tok obračuna i ponovnu kontrolu na serveru prije potvrde. Razdvoji neto relevantan za minimalac od iznosa koji se isplaćuje poslije administrativnih obustava. Sastav primanja za poređenje sa minimumom potvrdi prema primjenjivim pravilima. Kontrola ne mijenja automatski ugovorenu platu ili istorijske podatke.
4. Obradi nepuno radno vrijeme, početak ili prestanak tokom mjeseca, radno vrijeme izjednačeno sa punim i naknade. Za proporcionalne iznose koristi postojeći fond sati tek nakon potvrde koje slučajeve i koju osnovicu propis obuhvata. Za porodiljsko i roditeljsko odsustvo testiraj odsustvo započeto prije 01.01.2027. Način obračuna naknade i refundacije potvrdi zasebno.
5. Podrži pregled po firmi prije prvog januarskog obračuna. Dovoljan je postojeći ekran obračuna sa listom radnika kojima fali nivo ili kojima je neto ispod utvrđenog minimuma.

## 5. Prelaz decembar → januar

Zadrži odvojeno **period na koji se zarada odnosi**, **datum obračuna**, **datum isplate** i **izvještajni period IOPPD-a**. Odabir propisa za porez, doprinose i minimalac izvedi iz potvrđenih pravila za svaki od tih aspekata. Koristi istu funkciju za redovni obračun, kopiranje i korekcije. Evidentiraj svaki odabrani režim uz konkretan obračun.

| ID | Scenarij | Šta test mora dokazati |
|---|---|---|
| P01 | Decembar 2026. obračunat i isplaćen u decembru | Stari porez i doprinosi daju isti rezultat kao prije izmjene. Regresiono provjeri i knjiženje i izlazni XML. |
| P02 | Decembar obračunat 31.12.2026, isplaćen 05.01.2027. | U pripremi provjeri oba moguća scenarija sa sintetičkim pravilima. Kad se potvrdi prelaz, dodaj tačan očekivani rezultat po obavezi i IOPPD periodu. |
| P03 | Decembarska zarada prvi put obračunata i isplaćena u januaru | Period zarade ostaje decembar. Režim po pojedinačnoj obavezi i izvještajni period biraju se prema potvrđenom prelaznom pravilu. |
| P04 | Januar obračunat i isplaćen u januaru | Uz simuliranu aktivaciju od 01.01.2027. primjenjuju se novi razredi, nulti doprinosi iz predloga i januarska kontrola minimalca. |
| P05 | Januar obračunat u januaru, isplaćen u februaru | Test pokriva izbor verzije i izvještajnog perioda, uključujući eventualnu promjenu relevantnih parametara između ta dva datuma. |
| P06 | Decembarska plata podijeljena na dvije isplate, u decembru i januaru | Porez i doprinosi prate potvrđeno pravilo za obje isplate. Kumulativni prag se ne koristi dvaput za jedno lice u istom propisanom periodu. |
| P07 | Januarska ispravka decembra, pa novo generisanje obrasca | Original ostaje reproduktivan. Korekcija koristi potvrđen režim i odgovarajući tip ili period izvještaja. Nema dupliranja iznosa. |
| P08 | Dvije isplate istom radniku u istom januarskom poreskom periodu | Zbir osnovica i poreza u centima izjednačen je sa očekivanim kumulativnim rezultatom. Pokrij prekovremeni, noćni ili praznični rad kao dodatnu stavku. |
| P09 | Kopiranje decembarskog obračuna u januar | Prenose se ulazi iz postojećeg toka kopiranja. Stope, minimum i ukupni iznosi se svježe određuju za novi obračun. |
| P10 | Predlog je instaliran, ali nije aktiviran | Pravila dostupna za simulaciju. Zvanični obračun zadržava važeći režim prema konfiguraciji. Nepotvrđeni prelaz ne bira se na osnovu sistemskog sata. |

Za P02, P03, P06 i P07 test može unaprijed dokazati da aplikacija primjenjuje eksplicitno definisano pravilo i prijavljuje nedostajuću potvrdu za sporni slučaj. Označi gdje očekivani rezultat zavisi od konačnog izvora. Kad je pravilo poznato, popuni fiksne očekivane iznose iz nezavisnog računa, umjesto da test kopira rezultat testirane funkcije.

## 6. Dodatni kriterijumi prihvatanja

- **Minimalac:** I, II, III, IV, V i viši nivo. Za svaki prag provjeri iznos tačno na pragu i 0,01 € ispod. Dodaj nedostajući nivo, višu ličnu stručnu spremu od zahtijevane, promijenjen naziv radnog mjesta, zaštićeni istorijski nivo, ponovno zaposlenje, 50% radnog vremena i dio mjeseca. Provjeri da se relevantni neto i isplata poslije obustave prikazuju odvojeno.
- **Posebni slučajevi:** Dodatni PIO sa nultom stopom, osnovi 047/048/079, zakup 065, kapital 066, više radnika i firmi, porodiljsko otpočeto prije januara. Potvrdi čitanje postojećih obračuna i datiranih pravila. Provjeri neto → bruto na obje strane poreskog praga, bruto → neto i obračun po koeficijentu sa i bez minulog rada.
- **Dokumenti i knjiženje:** Na istom obračunu uporedi rekapitulaciju, platnu listu, knjiženje, virmane, OPP-ND i IOPPD. Porez i prirez ostaju odvojeni iznosi. Nulti doprinosi ne smiju proizvesti virmane za uplatu niti lažne obaveze. IOPPD XML validiraj prema potvrđenoj specifikaciji, uključujući polja za nulte obaveze, izvještajni period i zbir poreza. Za lokalne testove koristi sintetičke podatke.
- **Postojeći rizik u IOPPD-u:** Prethodna proba na commitu `72299a2` pokazala je upis 0,00 € poreza u XML redove 047/048 i formiranje zasebnog 097 po oporezovanom redu 001. Na aktuelnom kodu ponovi probu sa sintetičkim podacima i uporedi je sa službenim pravilima. Raniji nalaz o osnovici PIO za šifru 048 provjeri posebno jer red stope može nadjačati osnovicu definisanu za šifru. Za 097 koristi [uputstvo iz Poreske prakse](https://wapi.gov.me/download/e3e0610d-cbec-480c-8ec2-e95ce8450a78?version=1.0#page=11) i važeću IOPPD specifikaciju. Ako se potvrdi postojeći problem, prijavi ga odvojeno od promjene stopa i pokrij regresionim testom tamo gdje utiče na prelaz.
- **Testovi:** Pokreni najmanje `npm run test:payroll`, povezane testove izvoza i knjiženja i provjeru tipova koju koristi projekat. Ako mijenjaš migracije ili odnose među podacima, provjeri i migraciju na testnoj bazi, uključujući ponovno pokretanje u podržanom toku. Zabilježi šta je stvarno provjereno i koje provjere zavise od dopune propisa ili obrasca.

## 7. Redosljed isporuke

1. Potvrdi gdje se u važećoj grani čuvaju stope, radna mjesta i obračunski datumi. Sačuvaj početne regresione rezultate za 2026.
2. Pripremi datiranu verziju pravila, kontrolu minimalca i simulaciju prelaza, sa testovima iz odjeljaka 3–6. Uskladi dokumentaciju prema pravilima repozitorijuma.
3. Prije produkcijske primjene provjeri objavljene propise, službeni prelaz decembar/januar i format IOPPD-a. Zamijeni probne pretpostavke potvrđenim očekivanjima. Ponovi test prelaza, izvoza i knjiženja na testnoj bazi.
4. U završnom izvještaju navedi verzije pravila, izvor za svaki relevantni datum, rezultate testova, obuhvaćene IOPPD šifre i eventualne uslove koji su još otvoreni za aktivaciju.
