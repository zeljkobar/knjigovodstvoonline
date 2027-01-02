# KUF — Knjiga ulaznih faktura

### Troškovi službenog puta

Za račun koji je firma već knjižila u KUF-u ručno uključite „Već knjiženo kroz KUF“ na odgovarajućoj stavci putnog naloga. Broj KUF računa služi za pregled. Oznaka isključuje cijeli iznos stavke iz rashoda PN, obaveze i isplate. Ako je samo dio troška već u KUF-u, unesite dva odvojena iznosa i označite samo taj dio. Ako su svi iznosi isključeni, nema knjiženja praznog PN.

### Nabavka osnovnih sredstava

Prenos u registar koristi proknjižene stavke klase 0 povezane sa konkretnim računom. Kartice dijele iznos na istom kontu do raspoloživog salda računa i naloga. Prenos ne stvara novu obavezu, PDV ili nalog.

> Sažetak iz [`zadaci/06_KIF_KUF...`](../../zadaci/06_KIF_KUF_Knjige_Ulaznih_Izlaznih_Faktura.md)
> i [`zadaci/KIF_KUF_Uvoz_Izvoz_Preko_Komitenata.md`](../../zadaci/KIF_KUF_Uvoz_Izvoz_Preko_Komitenata.md).
> Vezano: [`kif.md`](kif.md), [`pdv.md`](pdv.md).

## Carinska obaveza po uvoznom računu

Faktura i carinska deklaracija unose se zajedno. Aktivna šema traži izbor primaoca uplate na svakom novom uvozu. Carina se knjiži dugovno na 5556, a inostranom dobavljaču se potražno knjiži samo iznos fakture na 4340. Redovni uvoz kroz KUF ostaje odvojen od uvozne kalkulacije.

- Kod direktnog plaćanja zbir carine i carinskog PDV-a knjiži se potražno na 4823 bez partnera. Na izvodu se odliv knjiži dugovno na isto konto.
- Kada je dažbine platio špediter, zbir ide potražno na 4330 uz obaveznu analitiku izabranog špeditera. Špediter se bira za svaki račun.
- Kod obveznika PDV-a razrada koristi 2740, 2751 i 2750. Kod firme van PDV-a carinski PDV se dodaje vrijednosti na izabranom kontu robe ili troška. Iznos obaveze prema ino dobavljaču ostaje isti.

## Standardne šeme i razrada troškova od 2027.

U planu CG 2027 gotovina koristi nalog BLG, a virmani i kartica UR. Migracija dodaje globalnu postavku za gotovinu samo ako nedostaje. Izuzeci agencije i firme imaju prednost. Ako admin ukloni globalnu postavku za gotovinu, osnovna vrijednost je UR. Virmani koriste 4330 za domaćeg i 4340 za ino dobavljača. Gotovina koristi 2430, a kartica 2421 za obje vrste dobavljača. Tip prometa Uvoz pokreće posebnu šemu carine. Dokumenti već knjiženi na izvornom nalogu ostaju u svom toku.

Novi direktni gotovinski i kartični računi i redovni MAPR uvoz u te knjige dobijaju automatsku oznaku plaćanja. Ona sama ne sprečava brisanje računa ili knjige. Stvarna raspodjela izvoda, zaključavanja i ostale veze provjeravaju se posebno.

Glavni konto se bira na računu. Korisnik može isključiti pamćenje glavnog konta i stope za dobavljača. Razrada dijeli trošak na različita aktivna analitička konta. Zbir iznosa u centima mora biti jednak bruto iznosu umanjenom za odbitni PDV. Firma van PDV-a zadržava podatke sa računa, a čitav iznos ide na trošak bez posebne stavke ulaznog PDV-a.

## Šta je KUF
Evidencija **ulaznih** faktura firme po firmi i poslovnoj godini. KUF nije isto
što i ulazna faktura: faktura je dokument dobavljača, KUF je knjiga/evidencija za
računovodstvo, PDV, kontrole i izvještaje. Jedna ulazna faktura najčešće kreira
jedan KUF zapis. Kalkulacija robe može automatski kreirati KUF zapis.

## Veze (obavezno)
Svaki zapis vezan za: `agencija_id`, `firma_id`, `poslovna_godina_id`,
`partner_id` (dobavljač), i `PDV period` ako je firma u PDV sistemu.

## Podaci KUF zapisa
Agencija, firma, poslovna godina, PDV period, dobavljač + PIB, broj fakture
dobavljača, interni broj, datum fakture, datum prijema, datum dospijeća, valuta,
kurs (ako nije EUR), ukupna osnovica, ulazni PDV, **odbitni PDV**, **neodbitni
PDV**, ukupno sa PDV-om, status plaćanja, status knjiženja, veze sa
kalkulacijom / uvoznom kalkulacijom / carinskom deklaracijom, nalog za
knjiženje, napomena, korisnik, datum kreiranja, audit.

## Razrada po PDV stopama i pravu na odbitak
KUF razlikuje ukupni ulazni PDV, odbitni i neodbitni:

| PDV stopa | Osnovica | Ulazni PDV | Odbitni PDV | Neodbitni PDV | Ukupno |
|---:|---:|---:|---:|---:|---:|
| 21% | 1.000,00 | 210,00 | 210,00 | 0,00 | 1.210,00 |
| 21% | 300,00 | 63,00 | 0,00 | 63,00 | 363,00 |
| 7% | 500,00 | 35,00 | 35,00 | 0,00 | 535,00 |

## Knjige i unos
- Knjige se otvaraju po mjesecu, datumu knjige i vrsti knjige (dinamičke vrste).
- Šema kontiranja je odvojena po vrsti knjige: za svako polje D/P, izvor konta
  i konto. KUF virmani, kartica, gotovina i druge vrste čuvaju zasebna pravila.
- Podešavanja se mogu uvesti iz druge firme iste agencije, uključujući vrste
  knjiga, šeme po poljima i šemu za uvoz.
- Unos: dobavljač, broj računa, datumi, konto knjiženja, ukupno, razrada po
  stopama.
- Na unosu se MAPR QR kod može pročitati direktno iz PDF, TIFF, JPG ili PNG
  računa. Obrada se radi lokalno u pregledniku; originalni fajl se ne šalje i
  ne čuva na serveru. Izdvojeni link nastavlja kroz postojeću MAPR provjeru i
  popunjavanje KUF forme, a korisnik potvrđuje unos. Za male QR kodove čitač
  renderuje PDF u visokoj rezoluciji i pokušava preklopljene zone stranice,
  uvećavanje, automatski kontrast i invertovanu sliku; isti višestruki postupak
  primjenjuje se na JPG, PNG i TIFF.
- Na `Računi / Import` isti čitač prihvata više PDF/TIFF/JPG/PNG fajlova
  odjednom. Obrađuje ih redom u pregledniku, dopisuje jedinstvene MAPR linkove
  u polje `Linkovi` i prikazuje status po fajlu; tek naknadni klik na
  `Importuj račune` šalje linkove u postojeći KUF/KIF import.
- Import šalje serveru grupe od pet linkova i nakon svake grupe osvježava
  progres i rezultate. Za KUF se fiskalni IIC, PIB prodavca i datum prvo čitaju
  iz samog linka; ako isti fiskalni račun već postoji u firmi, označava se kao
  duplikat bez poziva MAPR servisu.
- Greške se izdvajaju u poseban izvještaj sa izvornim fajlom kada je poznat,
  identifikatorima iz linka, razlogom i punim MAPR linkom. Neuspjeli MAPR pozivi
  mogu se grupno ponoviti, a izvještaj se može preuzeti kao CSV. Dokument iz
  kojeg QR uopšte nije pročitan ostaje evidentiran po nazivu fajla.
- Kada MAPR import pronađe dobavljača bez podrazumijevanog KUF konta, ne traži
  ručni unos svakog računa. Neuspjeli računi se grupišu po PIB-u dobavljača,
  konto se bira jednom za cijelu grupu, a ponovni import ga primjenjuje na sve
  račune i pamti kao `default_kuf_konto_sifra` za firmu i dobavljača.
- Uspješan MAPR odgovor se čuva u `mapr_import_podaci` prije provjera konta.
  Ponovni uvoz poslije izbora konta koristi sačuvane podatke, bez MAPR poziva;
  provjere prava, firme/godine, otvorene knjige, konta, PDV razrade i duplikata
  ostaju. Identitet je IIC + PIB + fiskalni datum; promjena zapisa URL-a ne
  znači novi račun. Snapshot je server-side, ne uzima iznose iz browsera.
  Neuspjeli MAPR odgovori se ne čuvaju. Cache preživljava osvježavanje stranice;
  uspješan KUF upis fizički ga uklanja u istoj transakciji. Greška zadržava podatke
  za nastavak, a duplikat čisti zaostali snapshot. Audit ne kopira payload.
  Migracija čisti ranije duplirane podatke; purge briše preostale privremene podatke.
  Ranije preuzimanje koje nije
  imalo snapshot zahtijeva još jedan poziv. Import ne knjiži knjigu automatski.

## Tip PDV prometa (`vat_transaction_type`)
> Implementirano u `src/lib/vat-transaction.ts`.

KUF dokument čuva konačni tip prometa. Dozvoljene vrijednosti za KUF:
`DOMESTIC` (domaći), `IMPORT` (uvoz), `EXEMPT` (oslobođeno), `NON_TAXABLE`
(van PDV-a). (`REVERSE_CHARGE` nije u MVP-u.)

- Ako je dobavljač ino (`komitent.is_foreign = true`) sistem **predlaže**
  `IMPORT`, inače `DOMESTIC`. Korisnik može promijeniti predlog; **konačna
  vrijednost ostaje na dokumentu**.
- PDV modul koristi `vat_transaction_type` sa dokumenta, NE zaključuje uvoz na
  osnovu oznake dobavljača.
- Uvoz (`IMPORT`): faktura ino dobavljača nema domaći ulazni PDV; ulazni PDV
  dolazi iz carinske deklaracije i vodi se posebno (carinski PDV na posebno
  konto i posebnu poziciju PDV prijave). Ako firma nije PDV obveznik, carinski
  PDV nije odbitan i ide u trošak / nabavnu vrijednost.

## Uvozna kalkulacija iz robnog

- U Robno → Nabavka → Uvozne kalkulacije unijeti JCI jednom. Dodati svaku ino fakturu sa dobavljačem, brojem, datumom, valutom, kursom u EUR za jedinicu valute i stavkama nakon rabata. Fakture mogu biti iz ranijeg mjeseca. Datum kalkulacije mora biti u mjesecu JCI i od datuma JCI nadalje.
- Za uključivanje carine u nabavku izabrati raspodjelu srazmjerno vrijednosti robe u EUR ili ručni iznos po stavci. Ručni zbir mora odgovarati JCI. Alternativa je direktan trošak na 5556. Zavisne troškove već knjižene na trošak u KUF-u ostaviti prazne. Polja za uključivanje u nabavku koriste prelazni konto 1300.
- Završavanje ažurira lager i kreira nacrt UK. Svaki dobavljač na 4340 dobija samo svoju fakturu. Dažbine se evidentiraju jednom na 4823 ili na 4330 uz špeditera. Kod obveznika su konta carinskog PDV-a 2740, 2751 i 2750 za 21%, 15% i 7%. Kod firme van PDV-a carinski PDV povećava nabavnu vrijednost.
- U knjizi mjeseca JCI preuzeti cijelu kalkulaciju. Svaka faktura dobija svoj red SOURCE_DOCUMENT sa istim nalogom UK. Osnovica i PDV po stopama dijele se prema vrijednosti faktura u EUR uz raspodjelu ostatka do centa. Zbir odgovara JCI. Iznos za plaćanje dobavljaču isključuje dažbine. Za glavnu knjigu potrebno je proknjižiti UK u Nalozima.
- Poništavanje polazi od kalkulacije i obuhvata sve njene fakture, UK i lager. Zaključan period, povezana plaćanja i kasniji zavisni prometi blokiraju poništavanje.

## Knjiženje
- Cijela knjiga se knjiži **odjednom u jedan nalog** po šemi.
- Naknadni računi dopunjavaju **samo neproknjižene** na isti nalog, i kada je nalog već POSTED. Dopuna čuva status i prethodne stavke, zahtijeva i `nalozi:post`, otvorenu godinu/PDV period, validna konta/dimenzije i ravnotežu. Firma i nalog se zaključavaju; audit bilježi dodate račune.
- Balans se kontroliše po svakom KUF računu, ne samo zbirno za knjigu. Ako
  osnovice i PDV zbog zaokruživanja odstupaju od ukupnog iznosa za tačno
  `0,01 EUR`, razlika se koriguje na najvećoj stavci troška tog računa. Razlika
  veća od jednog centa nije dozvoljena: cijelo knjiženje se zaustavlja, a
  poruka navodi interni KUF broj, dobavljača, broj računa i iznos razlike.
- Statusi (srpski): **otvorena → djelimično knjižena → knjižena**.
- Edit/delete za neproknjižene račune.
- Kalkulacija prvo zadužuje lager i kreira svoj nalog, a zatim se iz
  odgovarajuće mjesečne KUF knjige bira **Preuzmi kalkulacije**.
- Preuzeti zapis je označen **Knjiženo kroz kalkulaciju**: ulazi u KUF i PDV,
  ali se ne knjiži ponovo po pravilima KUF knjige i ne može se uređivati ili
  brisati kao običan troškovni račun.

- Zaključan PDV period na pregledu knjige skriva dodavanje računa i prikazuje objašnjenje; direktna forma je onemogućena.
- Otvaranje nove KUF/KIF knjige označava zaključane mjesece, prikazuje razlog
  i onemogućava potvrdu za izabrani zaključani mjesec. Server ponavlja provjeru
  godine i PDV perioda pod zaključavanjem, uključujući posljednji dan mjeseca,
  te vraća poruku na formu umjesto Prisma greške. Datum mora odgovarati mjesecu/godini.

## Povrat dobavljaču

U Robno → Nabavka → Povrat dobavljaču izabrati knjigu mjeseca povrata. Količina i cijena odobrenja se unose pozitivno. Program kreira negativan KUF sa vezom na proknjiženi POV u istoj transakciji sa izlazom robe. KUF koristi SOURCE_DOCUMENT i ne pravi drugi nalog za taj račun.

- Kod domaće nabavke izabrati izvorni KUF ili povezanu kalkulaciju. Po stopi se koriste preostala osnovica, PDV i pravo na odbitak uz prethodna odobrenja. Za samostalan povrat bez izvornog računa program pretpostavlja pun odbitak kod obveznika i nulti kod firme van PDV-a.
- Za ino dobavljača cijene su u EUR i domaća stopa je nula. Samo odobrenje umanjuje obavezu za robu. Ako postoji carinska isprava, izabrati originalnu uvoznu fakturu, uključiti korekciju i unijeti broj, datum, osnovicu i smanjenja carine i PDV-a po stopama. Unosi se dio koji pripada izabranoj fakturi. Isprava je iz mjeseca povrata i mora biti izdata najkasnije na datum povrata. Obaveza se umanjuje prema izabranoj carini ili špediteru sa izvornog uvoza. Tretman carine preuzima se iz UK.
- Crveni storno ima negativne iznose na istim stranama kao nabavka. Dobavljač, RUC i ukalkulisani PDV su potražno, roba i odbitni PDV dugovno. Kod razlike odobrenja i lagera provjeriti prikazani iznos rashoda ili prihoda i potvrditi ponovno knjiženje. Do potvrde nema promjene na lageru, nalogu ili KUF-u.
- Za poništavanje otvoriti proknjiženi povrat i unijeti razlog. Potrebna su prava brisanja za robno, naloge i KUF. Poništavanje vraća robu, čuva trag u kartici, uklanja nalog i negativan račun iz aktivnih evidencija. Izvorni račun ostaje nepromijenjen. Osvježiti obračun PDV-a. Zaključan period, naknadni promet iste robe, plaćanje, zatvaranje ili prenos sprečavaju brisanje.

## Štampa
Čista HTML/CSS print stranica knjige bez menija.

## Brisanje cijele KUF knjige i pripadajućeg naloga

U **KIF/KUF → Pregled KUF** izaberite **Obriši** u redu knjige. Provjerite broj računa, ukupan iznos računa, oznaku i status naloga i broj stavki. Unesite razlog, označite potvrdu i izaberite **Obriši knjigu i nalog**. Za knjigu bez naloga dugme glasi **Obriši knjigu**. Ako želite ukloniti samo jedan račun, prvo otvorite knjigu.

- Potrebno je pravo brisanja ulaznih računa. Za povezani nalog potrebno je i pravo brisanja naloga, a za proknjiženi i pravo izmjene. Zaključana godina ili PDV period, prenos u početno stanje, veze između poslovnih godina i evidentirano plaćanje bez odgovarajuće veze blokiraju brisanje. Kalkulacije, povrati dobavljačima i povezana primljena dokumenta blokiraju brisanje knjige. Izvorni dokumenti se ne brišu.
- Potvrda prikazuje broj aktivnih zatvaranja na zajedničkom nalogu i broj raspodjela uplata koje će se ukloniti. Ista uplata može imati i zatvaranje i raspodjelu. Brojevi se ne sabiraju.
- Ručna i automatska zatvaranja zajedničkog naloga se poništavaju. Uklanjaju se samo pripadajuće raspodjele, uključujući predloge na nacrtima izvoda. Za to su potrebna prava pregleda i izmjene izvoda. Izvod, njegov nalog i veze sa drugim računima ostaju sačuvani. Oslobođeni iznos možete ponovo povezati u **Nalozi → Zatvaranje stavki**.
- Aplikacija pri potvrdi ponovo provjerava veze. Poništenja i raspodjele ulaze u istoriju brisanja. Greška u bilo kojem koraku poništava cijeli postupak.
- Kod starijih naloga bez veze po stavci provjerava se pripadnost cijelog naloga knjizi. Više naloga, pogrešne veze, neizbalansiran nalog ili promjena podataka poslije pregleda zaustavljaju postupak.
- Knjiga, njeni računi i zajednički nalog uklanjaju se zajedno. Proknjiženi nalog dobija status DELETED i više ne ulazi u izvještaje. Stavke se čuvaju uz obrisani nalog. Brisanje se bilježi sa korisnikom, razlogom i prethodnim stanjem. Knjiga sastavljena samo od nepovezanih nacrta bez istorije brisanja fizički se briše.

## Direktno brisanje KUF računa — 2026-10-11

- Kantica u redu računa otvara modal sa razlogom i potvrdom. Zaključana godina ili PDV period prikazuju objašnjenje zabrane. Backend ponavlja provjere.
- Nova veza `stavke_naloga.kuf_entry_id` tačno određuje stavke računa. U jednoj transakciji uklanjaju se samo njegove stavke; preostali nalog mora biti izbalansiran. Posljednji račun soft-deleteuje prazan nalog. Proknjiženi račun je soft-deleted, neproknjiženi bez naloga fizički obrisan. Audit čuva prethodni račun i uklonjene stavke.
- Plaćanja/raspodjele i veze osnovnih sredstava blokiraju brisanje. Računi preuzeti iz kalkulacije brišu se kroz kalkulaciju. Potrebna prava ulazni_racuni/delete i za povezani nalog nalozi/delete.
- Stariji nalozi bez pouzdanih veza ne brišu se prepoznavanjem teksta ili iznosa: jednom ih vratiti u nacrt, obrisati nacrt naloga i ponovo knjižiti KUF.
- Migracija `20261011120000_kuf_journal_line_link`; purge redoslijed usklađen. Izolovana DB regresija provjerava stvarno knjiženje, scope/prava, zaključavanja, ravnotežu, audit rollback, očuvanje drugih računa i idempotentnost.

### Filteri unutar KUF knjige — 2026-10-12
- Pregled pojedinačne KUF knjige ima kombinovane URL/GET filtere po dobavljaču iz te knjige, dobavljačevom/internom broju računa, kontu (uključujući bez konta), knjiženju, datumu računa ili prijema od/do i bruto iznosu od/do. Negativni iznosi podržavaju storno.
- Zbirne kartice i broj redova prate filtrirane račune; status knjige ostaje status cijele knjige. Poništi filtere vraća cijelu knjigu. Nevalidni rasponi imaju poruku. Scope/prava ostaju nepromijenjeni; nema masovnog učitavanja globalnih partnera.

## Template firma za knjiženje — 2026-10-18

Administrator bira template u Podešavanja → Agencija. Lokalna podešavanja imaju
prednost; ono što nedostaje dinamički se čita iz aktivne template firme iste
agencije. Šeme se ne kopiraju i raniji nalozi se ne prepravljaju. Konta se
razrješavaju u ciljnoj firmi uz postojeća prava, ravnotežu i zaključavanja.
Vrste knjiga se uparuju po tipu i šifri. Pravila po polju i lokalna vrsta naloga
imaju prednost; KIF import i SEP automatika koriste iste efektivne šeme.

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
