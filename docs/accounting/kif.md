# KIF — Knjiga izlaznih faktura

### Prodaja osnovnih sredstava

U aktivnoj šemi prodaju povezuje korisnik sa kartice. U istom pregledu dodaje sva sredstva i unosi cijene bez PDV-a. Zbir ne smije preći osnovicu. Kod već knjiženog SEP računa izvor su samo stavke te fakture. Korektivni nalog OS stornira pripadajući prihod negativnom potražnom stavkom. Ostatak prihoda, kupac i PDV ostaju netaknuti. Kod direktne prodaje kroz neknjiženi KIF stavke sredstava zamjenjuju taj dio prihoda. Poništavanje vraća prvobitni prihod i sve kartice bez brisanja fakture.

> Sažetak iz [`zadaci/06_KIF_KUF...`](../../zadaci/06_KIF_KUF_Knjige_Ulaznih_Izlaznih_Faktura.md).
> Vezano: [`kuf.md`](kuf.md), [`pdv.md`](pdv.md).

## Otpis robe

KIF → PDV na manjkove i otpise prikazuje i `kif_otpisi` po datumu OTP-a, sa osnovicom i porezom po stopi. Izvor je aktivan proknjiženi dokument. Nema dodatne fakture, kupca, prihoda ili pazara. Ispravke idu kroz otpis. Poslije promjene osvježiti prijavu.

## Manjkovi po popisu

Evidencija `kif_manjkovi` vezana je za izvorni popis i stopu. Prikazuje se u KIF-u i izlaznoj PDV evidenciji za mjesec popisa, bez kupca, prihoda od prodaje i pazara. Ispravka se radi kroz popis. Poništeni popis ne ulazi u obračun.

## Standardna šema CG 2027.

Početna konta prihoda za stope 21%, 15%, 7% i 0% su redom 6123, 6124, 6125 i 6126. Oslobođeni promet koristi 6127, promet van PDV-a 6128, a izvoz 6130. Dokument određuje vrstu prometa, dok status kupca određuje konto kupca. Šema važi za ručni unos i fakture koje se knjiže kroz zajednički nalog. Roba, proizvodi i usluge iste stope i tretmana koriste isto konto prihoda. Nabavna vrijednost robe ostaje zasebna.

## Periodično razduženje robe

U **Završni račun → Obračun zaliha** prije prodaje izaberite režim za firmu i godinu. Faktura u periodičnom režimu knjiži kupca, prihod i eventualni izlazni PDV. Zbirni pazar u redovnom KIF-u duguje na 2419 za cijelu traku. Knjiga KIF_TRAKA za račune već uključene u pazar knjiži samo 2020 duguje i 2419 potražuje.

- Maloprodaja koristi dugovni promet 2419 za izabrane mjesece bez početnog stanja. Uplate sa izvoda i kupci iz trake na potražnoj strani ne umanjuju iznos. Kod nepovezanih ručnih stavki unesite PDV sa traka. Ako traka uključuje usluge, izdvojite promet i PDV robe uz obrazloženje.
- Prosječna stopa je potražni saldo 1349 podijeljen razlikom dugovnog salda 1340 i potražnog salda 1344 na kraju perioda prije obračuna. Stopa se primjenjuje na promet bez PDV-a. Iznos razlike u cijeni zaokružuje se na cent. Duguju 5010 za nabavnu vrijednost, 1349 za razliku u cijeni i 1344 za uključen PDV. Potražuje 1340 za vrijednost po maloprodajnim cijenama.
- Veleprodaja razdužuje razliku salda 1320 i popisa po nabavnoj vrijednosti. Duguje 5010 i potražuje 1320.
- Pregledajte nalog prije knjiženja. Ako se naknadno promijene knjiženja u obračunatom periodu, poništite zavisne obračune iste vrste od posljednjeg prema prvom i ponovite ih hronološki. Nalog obračuna ne dodaje dokumente u KIF ili KUF.

## Šta je KIF
Evidencija **izlaznih** faktura firme po firmi i poslovnoj godini. KIF nije isto
što i faktura: faktura je poslovni dokument, KIF je knjiga/evidencija za
računovodstvo, PDV, kontrole i izvještaje. Jedna izlazna faktura najčešće kreira
jedan KIF zapis.

> Naziv „KIR” se NE koristi — KIF za izlazne, KUF za ulazne.

## Brisanje cijele KIF knjige i pripadajućeg naloga

U **KIF/KUF → Pregled KIF** izaberite **Obriši** u redu knjige. Provjerite broj računa, ukupan iznos računa, oznaku i status naloga i broj stavki. Unesite razlog, označite potvrdu i izaberite **Obriši knjigu i nalog**. Za knjigu bez naloga dugme glasi **Obriši knjigu**. Ako želite ukloniti samo jedan račun, prvo otvorite knjigu.

- Potrebno je pravo brisanja izlaznih računa. Ako knjiga ima zajednički nalog, potrebno je i pravo brisanja naloga, a za proknjiženi zajednički nalog i pravo izmjene. Zaključana godina ili PDV period, prenos u početno stanje, veze između poslovnih godina i evidentirano plaćanje bez odgovarajuće veze blokiraju brisanje. Prodaje osnovnih sredstava i POS obrade su zaštićene. Ne šalje se storno. Ako SEP automatika ponovo obrađuje isti period, može ponovo uvesti obrisani SEP račun.
- Potvrda prikazuje broj aktivnih zatvaranja na zajedničkom nalogu i broj raspodjela uplata koje će se ukloniti. Ista uplata može imati i zatvaranje i raspodjelu. Brojevi se ne sabiraju.
- Ručna i automatska zatvaranja zajedničkog naloga se poništavaju. Uklanjaju se samo pripadajuće raspodjele, uključujući predloge na nacrtima izvoda. Za to su potrebna prava pregleda i izmjene izvoda. Izvod, njegov nalog i veze sa drugim računima ostaju sačuvani. Oslobođeni iznos možete ponovo povezati u **Nalozi → Zatvaranje stavki**.
- Aplikacija pri potvrdi ponovo provjerava veze. Poništenja i raspodjele ulaze u istoriju brisanja. Greška u bilo kojem koraku poništava cijeli postupak.
- Zatvaranja na zasebnim nalozima faktura ostaju aktivna. Raspodjele ostaju uz stari zapis dok je faktura u **Čeka KIF**. Pri ponovnom preuzimanju prelaze na novi zapis i aplikacija obnavlja status plaćanja iz postojećih veza. Ako jedno zatvaranje direktno povezuje zajednički nalog s nalogom fakture koju treba sačuvati, prije brisanja provjerite tu vezu.
- Kod starijih naloga bez veze po stavci provjerava se pripadnost cijelog naloga knjizi. Više zajedničkih naloga, pogrešne veze, neizbalansiran nalog ili promjena podataka poslije pregleda zaustavljaju postupak.
- Za redovne fiskalizovane OFFICE fakture pregled prikazuje koliko ih se vraća u **Čeka KIF** i sve posebne naloge nastale pri izradi faktura. Briše se samo zajednički nalog knjige. Posebni nalozi ostaju povezani s fakturama, sa svim stavkama i postojećim statusom. Izdate fakture zadržavaju broj, IKOF, JIKR i promet zaliha. Ako se neki račun ne može vratiti u red za preuzimanje ili je neki nalog zaštićen, odustaje se od cijele operacije.
- Knjiga, njeni računi i zajednički nalog uklanjaju se zajedno. Proknjiženi nalog dobija status DELETED i više ne ulazi u izvještaje. Stavke se čuvaju uz obrisani nalog. Brisanje se bilježi sa korisnikom, razlogom i prethodnim stanjem. Knjiga sastavljena samo od nepovezanih nacrta bez istorije brisanja fizički se briše.

## Brisanje jednog računa iz KIF knjige

U **KIF/KUF → Pregled KIF** otvorite knjigu i u koloni **Akcija** izaberite kanticu uz račun. Ista opcija postoji u prikazu za unos računa. Provjerite kupca i broj, unesite razlog i potvrdite brisanje. Brisanje u redu same knjige je zasebna radnja za cijelu knjigu.

- Potrebno je pravo brisanja izlaznih računa i, ako postoji nalog, pravo brisanja naloga. Godina, knjiga i odgovarajući PDV periodi moraju biti otvoreni.
- Za račun u zajedničkom nalogu aplikacija provjerava vlasništvo svih stavki i ravnotežu izabranih i preostalih stavki. U istoj transakciji evidentira prethodno stanje i razlog, fizički uklanja samo njegove stavke i označava račun obrisanim. Nalog zadržava status osim ako ostane prazan, kada se označava obrisanim. Nacrt računa bez naloga se fizički briše.
- Uplate, raspodjele na izvodu, aktivna zatvaranja, prenos u početno stanje i veze sa osnovnim sredstvima mogu blokirati brisanje. Nema automatskog poništavanja uplata. Izvorne fakture i zbirne POS obrade ostaju zaštićene. Brisanje KIF zapisa ne šalje storno niti mijenja izdate fakture.
- Od migracije `20261231212000_kif_journal_line_link` aplikacija upisuje `stavke_naloga.kif_entry_id` pri knjiženju ili dopuni. Za starije naloge bez te veze brisanje pojedinačnog knjiženja je blokirano. Prvo provjerite ručne izmjene i veze plaćanja. Ako je bezbjedno obnoviti nalog iz knjige, vratite ga u nacrt i obrišite samo nacrt naloga. U KIF-u uklonite pogrešan račun i ponovo proknjižite preostale račune.

## Fakture klijenata sa portala

U **Pregled KIF** uz otvorenu knjigu izaberite **Preuzmi fakture**.
Broj na linku je broj kandidata za mjesec, zajednički svim vrstama KIF-a za taj mjesec.
Ako još nema knjige, prvo otvorite odgovarajući mjesec u **Novi KIF**.
U odjeljku **Preuzmi fiskalizovane račune** provjerite izbor i pritisnite **Preuzmi označene u KIF**.

- **Ima svoj nalog** zadržava postojeći nalog i njegov stvarni status, uključujući nacrt.
- **Čeka knjiženje kroz KIF** znači da će se nakon prenosa račun knjižiti kroz **Proknjiži KIF** ili **Dodaj na nalog**.
  Za robu se koristi sačuvana nabavna vrijednost originalnog izlaza sa lagera. Nema novog kretanja robe.
- **Prenesena u KIF** potvrđuje vezu s knjigom. Status knjiženja provjerava se na nalogu.

Ručni prenos obuhvata i ranije uredno fiskalizovane redovne OFFICE fakture firmi agencije.
Za fakture bez naloga potrebni su potvrda produkcione fiskalizacije, poreske stavke i važeći kupac.
Posebni tokovi za avanse, storna, POS i samostalnu fiskalizaciju ostaju odvojeni.
Mogući duplikat ili neispravna stavka zaustavlja cijeli izbor. Potrebno je provjeriti
broj, IKOF, kupca i postojeće naloge prije ponavljanja. Prenos ne šalje račun na fiskalizaciju.
Poslije brisanja cijele knjige vraćene fakture možete ponovo preuzeti u odgovarajuću knjigu za isti mjesec. Za fakturu sa oznakom **Ima svoj nalog** dovoljan je prenos u novu knjigu. **Proknjiži KIF** je preskače. Ako je njen nalog bio u nacrtu, ostaje u nacrtu.

## Veze (obavezno)
Svaki zapis vezan za: `agencija_id`, `firma_id`, `poslovna_godina_id`,
`partner_id` (kupac), i `PDV period` ako je firma u PDV sistemu.

## Podaci KIF zapisa
Agencija, firma, poslovna godina, PDV period, izvorni dokument, broj fakture,
interni broj, datum fakture, datum prometa, datum dospijeća, kupac + PIB, valuta,
kurs (ako nije EUR), ukupna osnovica, izlazni PDV, ukupno sa PDV-om, status
naplate, status knjiženja, nalog za knjiženje, napomena, korisnik, datum
kreiranja, audit.

## Razrada po PDV stopama
KIF ima posebnu tabelu razrade po stopama:

| PDV stopa | Osnovica | PDV | Ukupno |
|---:|---:|---:|---:|
| 21% | 1.000,00 | 210,00 | 1.210,00 |
| 7% | 500,00 | 35,00 | 535,00 |
| 0% | 200,00 | 0,00 | 200,00 |

## Tip PDV prometa (`vat_transaction_type`)
> Implementirano u `src/lib/vat-transaction.ts`.

KIF dokument čuva konačni tip prometa. Dozvoljene vrijednosti za KIF:
`DOMESTIC` (domaći), `EXPORT` (izvoz), `EXEMPT` (oslobođeno), `NON_TAXABLE`
(van PDV-a). (`REVERSE_CHARGE` nije u MVP-u.)

- Ako je kupac ino (`komitent.is_foreign = true`) sistem **predlaže** `EXPORT`,
  inače `DOMESTIC`. Korisnik može promijeniti predlog; **konačna vrijednost
  ostaje na dokumentu**.
- PDV modul koristi `vat_transaction_type` sa dokumenta, NE zaključuje izvoz na
  osnovu oznake kupca.
- **PDV stopa 0% nije isto što i izvoz.** Dokument ima i `vat_rate` (procenat) i
  `vat_transaction_type` (mjesto u PDV prijavi).
- Izvoz (`EXPORT`): izlazni PDV = 0, promet se posebno agregira u PDV prijavi.
  Dodatna polja (kasnije): broj/datum izvozne deklaracije, država odredišta,
  valuta, kurs, iznos u stranoj valuti / EUR.

## Knjige i unos
- Knjige se otvaraju po mjesecu, datumu knjige i vrsti knjige; vrste su
  dinamičke (ne fiksirane na virmani/kartica/gotovina).
- Šema kontiranja je odvojena po vrsti knjige: za svako polje se bira D/P,
  izvor konta i konto. KIF šema ne smije se prelivati u KUF vrste.
- Podešavanja se mogu uvesti iz druge firme iste agencije, da nova firma ne
  mora ručno podešavati iste vrste knjiga i šeme.
- Unos/import: kupac, broj računa, ukupno, razrada po stopama.
- Import izvori: MAPR QR/link i batch import linkova; **SEP Excel import** (iz
  SEP fajla se prave MAPR linkovi i puni KIF).
- Normalizacija fiskalnog broja: `pt385eg871/1/2026/dl426pc243` → `1/2026`.

## Automatski SEP uvoz

Konfiguracija firmi/sertifikata/KIF vrste nalazi se u Podešavanja → SEP automatika.

MAPR zahtjev šalje datum na nivou sekunde: MAPR odbija milisekunde iz
`Date.toISOString()` sa HTTP 404. Zajednički `mapr-request.ts` uklanja ih samo
pri slanju (KIF/KUF import, preview i kalkulacije); izvorni link i kanonski
fiskalni identitet/keš ostaju isti. Greške navode HTTP status; nakon ispravke
neuspjela obrada ponavlja se iz pregleda, bez ručnog mijenjanja istorije.
Poslije izmjena pozadinskog SEP koda restartovati aplikaciju i u razvoju:
instrumentation timer može zadržati staru funkciju i poslije HMR osvježavanja.

- Administrator uključuje samo odabrane firme i bira sertifikat i KIF vrstu.
- U 04:00 počinje redna obrada. Od 1. u mjesecu do juče; prvog dana novog
  mjeseca cijeli prethodni mjesec. Excel je samo privremeni memorijski sadržaj.
- Kada SEP na prvoj strani potvrdi direktan izvoz, preuzimamo jedan Excel za
  cijeli period. Provjeravamo broj računa, datume fiskalizacije, jedinstvenost
  JIKR-a i IKOF-a i podudarnost sa prvom stranom. Ako SEP ne nudi direktan
  izvoz, čitamo po 10 računa po strani za isti period.
- Kod nedosljednih strana, promjene spiska, pogrešnog broja redova u Excelu
  ili ponovljenih oznaka uvoz se zaustavlja prije upisa. Noćna obrada ponavlja
  isti period u sljedećem terminu (04:15, 05:00, 06:00, 07:00 ili 08:00 po
  vremenu u Podgorici). Ručno preuzimanje prikazuje razlog greške.
- IKOF + agencija + firma štite duplikate prije MAPR-a i pri upisu. Stari zapisi
  bez IKOF-a prvo se provjeravaju; nejasno poklapanje ili različit iznos traži provjeru.
- Jedna mjesečna knjiga izabrane vrste koristi jedan nalog: automatski prvi
  upis je POSTED, kasniji računi ga dopunjavaju. Ručno ostavljen nacrt se ne
  završava automatski. Računi sa lokalnim izvornim dokumentom koriste postojeći
  SOURCE_DOCUMENT tok, bez drugog knjiženja kroz SEP.
- Zatvorene godine/PDV periodi, prava, dimenzije, konta i ravnoteža provjeravaju
  se prije promjena. Izvještaj i ponavljanje su u Dashboard → Automatski obrađena dokumenta; rezultat
  pojedinačne firme ne zaustavlja red ostalih firmi.

### Prelazak na ugrađeni raspored

Prije prelaska sa spoljnog rasporeda provjeriti nezavršene poslove i KIF,
isključiti stari raspored i sačekati završetak aktivne obrade. Jedini pokretač
je `startSepAutomation` u aplikaciji. Isti PostgreSQL ključ zaključava sve procese.
U režimu `PORTAL_BACKGROUND_DISABLED=true` samo SEP može biti izuzet sa
`SEP_IN_PORTAL=true` i `SEP_AUTOMATION_ENABLED=true`. Opcioni `SEP_FIRST_DAY`
u formatu YYYY-MM-DD odlaže početak do 04:00 tog dana po vremenu Podgorice.
Ne uklanja prethodno zakazane poslove. Pri prelasku treba provjeriti pristup
i SEP-u i MAPR-u. Očekivani zapis pri startu je `SEP_PORTAL_TIMER_READY`.
Pri nepotpunom izvozu, ručnim unosima bez IKOF-a uz nove račune ili neispravnoj
vezi sa nalogom provjeriti izvještaj prije ponavljanja. Ne pokretati paralelni tajmer.

## Računi već uključeni u traku

Za pojedinačne kupce čiji je promet već obuhvaćen zbirnim pazarom koristi se **KIF – računi u traci**. Sistemska vrsta KIF_TRAKA nudi se i u izboru vrste knjige u SEP automatici firme. Izbor važi za sve račune koje SEP prenosi u tu knjigu.

Knjiži se samo ukupan iznos, duguje 2020 uz kupca i potražuje 2419. Kupac ostaje otvoren do naplate. Zbirni pazar unosi se u redovni KIF. Računi u traci izuzeti su iz poreske evidencije, ukupnog prometa, štampe i Excel izvoza zbirne KIF knjige. Ostaju vidljivi u pregledu svoje knjige.

## Pazar

KIF može sadržati i zbirni pazar za firme koje promet evidentiraju preko
fiskalne kase, bez pojedinačnih izlaznih faktura za svaki promet.

- Pazar je poseban KIF zapis (`entry_kind = PAZAR`), a ne izlazna faktura.
- Period je dnevni, mjesečni ili od–do (RANGE) i mora pripadati mjesecu otvorene KIF knjige.
- Čuvaju se broj izvještaja, opciona kasa/poslovna jedinica, ukupan iznos,
  osnovice i izlazni PDV po aktivnim stopama.
- Ukupan pazar se automatski raspoređuje na najveću aktivnu stopu. Kada
  korisnik ručno unese osnovicu te stope, preostali bruto iznos prelazi na
  narednu stopu opadajućim redom sve do 0%, a izlazni PDV se računa automatski.
- Načini naplate su gotovina, kartice, virman i ostalo. Njihov zbir mora biti
  tačno jednak ukupnom pazaru.
- Dnevni i mjesečni zapisi iste kase ne smiju se vremenski preklapati. Ako kasa
  nije navedena, zapis predstavlja sve kase i blokira svako preklapanje.
- Pazar koristi tehničkog kupca `KRAJNJI POTROŠAČI – PAZAR`, označen je kao
  naplaćen i zato ne ulazi među otvorene kupčeve fakture.
- Poreske stavke pazara ulaze u KIF, izlazni PDV, PDV prijavu, štampu i Excel
  izvoz na isti način kao poreske stavke izlazne fakture.

### Uvoz izvještaja u formu pazara

KIF/KUF → Podešavanja → Fiskalni portali čuva aktivnog provajdera po firmi:
VG eFiskal ili Summa Fiskal. Administrator uređuje povezivanje; preuzimanje
traži prava izlazni_racuni create/export i stvarni scope firme/godine.
Lozinka VG-a šifrovana je AES-256-GCM sa AAD agencija/firma/nalog; ključ
FISCAL_PORTAL_ENCRYPTION_KEY ostaje van baze. Promjena korisničkog imena traži
ponovni unos lozinke. Poslije čuvanja provjera veze učitava kase i omogućava
izbor podrazumijevane kase. Ovi podaci se ne kopiraju kroz template firmu.

Na formi Unesi pazar dugme Uvezi izvještaj otvara kasu i mjesec knjige ili
datume u tom mjesecu. Za tekući mjesec kraj je najviše današnji Podgorica datum.
VG koristi originalni Periodični fiskalni izvještaj; Summa sabira samo lokalne
fiskalizovane POS račune/storna, bez OFFICE faktura, VG-a ili MAPR-a. Preuzimanje
popunjava postojeću formu i pokreće download Excela na korisnikov računar.
Excel/kolačići i plaintext lozinka su samo u memoriji zahtjeva; fajl i report
JSON se nikad ne arhiviraju na serveru ili u bazi. Summa Excel je napravljen
iz istog obračuna koji puni formu; VG download je originalan fajl provajdera.

PIB, period, razrada poreza i zbir naplate moraju odgovarati izvještaju.
Mora postojati jednoznačna aktivna PDV stopa za svaki korišćeni procenat.
Uvezeni PDV se zadržava tačno, bez ponovnog računanja iz mjesečne osnovice;
korisnik ga može provjeriti/korigovati uz postojeću kontrolu ukupnog iznosa.
Oslobođeni promet iz VG-a ulazi u postojeći 0% red KIF-a. Metode naplate se
mapiraju na postojeću šemu gotovina/kartice/virman/ostalo; negativna komponenta
neto naplate je dozvoljena. Ukupno negativan izvještaj se odbija uz objašnjenje.

Preuzimanje nije poslovni upis: korisnik zatim potvrđuje Unesi pazar u KIF,
pa posebno knjiži postojeću knjigu. Potpis uvoza važi dva sata i vezan je za
korisnika, kontekst, kasu, period i verziju povezivanja. Pri potvrdi provjeravaju
se zaključavanja, duplikati/preklapanja i izvor; Summa odbija već prenesen ili
knjižen POS promet i promjene nakon preuzimanja. Upis i audit su atomski pod
lockom firme/godine. Kasa/period uvezenog zapisa ne mijenjaju se naknadno.
Sačuvani pazar drži samo izvor/kasu/period/hash; njegovo brisanje prati postojeća
pravila, a ponovno preuzimanje bez prethodnog čuvanja ne rezerviše period.

Prvi deploy, uz zaustavljenu aplikaciju: primijeniti migracije pomoću
`npx prisma migrate deploy`, zatim `npx prisma generate`, `npm run fiscal-portals:key`,
build i restart. CLI ne prikazuje niti prepisuje postojeći ključ; kod postojećih
povezivanja bez ključa potrebno je vratiti prvobitni ključ iz backupa.
Sačuvati ključ uz sigurnu rezervnu kopiju baze. Regresije: npm test,
scripts/check-pazar-import.cjs i check-pazar-import-concurrency.cjs (izolovana testna baza).
Preknjižavanje pazara na kupce nije dio ovog uvoza.

## Knjiženje
- Cijela knjiga se knjiži **odjednom u jedan nalog** po šemi.
- Naknadno dodati računi dopunjavaju **samo neproknjižene** račune na isti nalog, i kada je nalog već POSTED. Dopuna čuva status i prethodne stavke; zahtijeva i `nalozi:post`, otvorenu godinu/PDV period, validna konta/dimenzije i ravnotežu. Firma/nalog se zaključavaju; audit bilježi dodate račune.
- Zaključan PDV period na pregledu knjige skriva dodavanje računa i prikazuje objašnjenje; direktna forma je onemogućena.
- Statusi (srpski): **otvorena → djelimično knjižena → knjižena**.
- Edit/delete moguć za neproknjižene račune.
- Kod pazara prihod i izlazni PDV koriste šemu aktivne KIF knjige, dok se
  dugujuća konta za gotovinu, kartice, virman i ostalo podešavaju po firmi u
  `Računi / Podešavanja`. Knjiženje je blokirano ako korišćeni način naplate
  nema podešeno aktivno analitičko konto.

## Štampa
Čista HTML/CSS print stranica knjige bez menija.


## Storno izlazne fakture (OFFICE)

Potvrđeni potpuni storno je poseban negativni dokument sa vezom na original.
Poslije lokalne obrade ulazi u isti red za preuzimanje fiskalnih računa u KIF,
za mjesec datuma storna. Originalni KIF zapis se ne mijenja niti briše.
Poreske stavke i ukupan iznos korekcije su negativni; KIF referencira već kreirani
korektivni nalog i ne kreira drugo knjiženje. Korektivni nalog je nacrt za pregled
u Nalozima, kao i nalog standardne OFFICE fakture.

## Template firma za knjiženje — 2026-10-18

Administrator bira template u Podešavanja → Agencija. Lokalna podešavanja imaju
prednost; ono što nedostaje dinamički se čita iz aktivne template firme iste
agencije. Šeme se ne kopiraju i raniji nalozi se ne prepravljaju. Konta se
razrješavaju u ciljnoj firmi uz postojeća prava, ravnotežu i zaključavanja.
Vrste knjiga se uparuju po tipu i šifri. Pravila po polju i lokalna vrsta naloga
imaju prednost; KIF import i SEP automatika koriste iste efektivne šeme.

## Avansni računi i negativna umanjenja

Robno priprema zaseban nalog AV po šemi ADVANCE_INVOICE. U aktivnoj šemi CG 2027
duguje kupac 2020 ili 2030 za bruto iznos. Potražuju 4350 za osnovicu po kupcu
i 4720 za 21%, 4731 za 15% ili 4730 za 7%. Fiskalno potvrđeno
umanjenje ima zaseban nalog AV, negativne poreske iznose i koristi snimak
konta izvornog avansa. Konačni račun IR zadržava punu prodaju i PDV.

Avans i umanjenje ulaze u KIF mjeseca svog datuma kroz SOURCE_DOCUMENT sa već
pripremljenim nalogom. KIF ne kontira te iznose drugi put. Nalozi se pregledaju
i knjiže kroz Nalozi; samo POSTED ulazi u glavnu knjigu. Primjer: avans 242,00
(osnovica 200,00 + PDV 42,00), konačni 363,00 (300,00 + 63,00), umanjenje
−242,00 (−200,00 −42,00): KIF ukupno osnovica 300,00 i PDV 63,00. Ako su avans
i konačni račun iz različitih mjeseci, svaki dokument ostaje u svom periodu.
Nedostajuća šema ili zaključan period blokira lokalno knjiženje; fiskalni rezultat
ostaje sačuvan za nastavak bez novog slanja. Kontrolisani storno/obnova je zaseban tok.

## Domaće / ino konto partnera — 2026-10-25

Na redu Ukupan iznos šema ima Domaći partner i Ino partner. Konto se bira prema
`komitent.is_foreign`, dok `vat_transaction_type` dokumenta ostaje mjerodavan
za PDV. Postojeće ukupno konto je domaće; ino konto treba posebno podesiti.
Nedostajuće ino konto zaustavlja knjiženje cijelog pokušaja uz jasnu poruku.
Ista pravila važe pri dopuni naloga i za negativne iznose; stare stavke ostaju.

`UKUPAN_IZNOS_INO` je samo prateće pravilo konta u postojećoj tabeli; ne dodaje
još jedan bruto iznos. D/P se uzima iz osnovnog reda Ukupan iznos. Template i
kopiranje šeme uključuju oba konta; prazno lokalno ino konto vraća nasljeđivanje.
Čuvanje provjerava aktivna analitička konta i upisuje audit u transakciji.
Pazar i SOURCE_DOCUMENT zapisi zadržavaju svoje tokove, a carinski KUF uvoz
koristi postojeću posebnu šemu za uvoz. Nema migracije.
