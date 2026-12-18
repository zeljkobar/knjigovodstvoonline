# Naziv stavke za fiskalizaciju: najviše 50 znakova

Namjena: uputstvo za izmjenu aplikacije koja koristi Summa Fiscal API. Ovo je zahtjev za implementaciju, ne potvrda da su opisane provjere i nova polja već dodati.

## 1. Potvrđeno pravilo Poreske uprave

Zvanična EFI v5 XML šema propisuje da naziv stavke, atribut `N`, koristi tip `String50SType`:

```xml
<attribute name="N" type="me:String50SType" use="required" />

<simpleType name="String50SType">
  <restriction base="string">
    <minLength value="1" />
    <maxLength value="50" />
  </restriction>
</simpleType>
```

Izvor u Fiscal API projektu: `docs/official_pu_v5/FiscalService_v5_official.xsd`, definicija naziva stavke i tipa `String50SType`.

Dozvoljeno je **od 1 do 50 znakova, uključujući razmake**. Tačno 50 je dozvoljeno. Ograničenje je iz šeme PU, a ne proizvoljno ograničenje naše aplikacije. XML `N` nije broj dokumenta, nego naziv pojedinačne stavke.

Primjer koji je zaustavljen lokalnom XSD provjerom:

```text
AUTOCAD lisp routine for automatic creation of TROP table contours
```

Ovaj naziv ima 66 znakova. Mogući kraći naziv, koji korisnik treba da potvrdi:

```text
AUTOCAD LISP routine - TROP table contours
```

## 2. Obavezna provjera u aplikaciji

- Provjeravati svaku stavku prije slanja nacrta u Fiscal API, na backendu i u formi. Obuhvatiti fakture, POS, avanse, korekcije i uvoz koji kreira fiskalne stavke, gdje su ti tokovi podržani.
- Provjeravati stvarnu vrijednost koja će se poslati kao `items[index].name`, a ne samo naziv u šifarniku ili naziv vidljiv na PDF-u.
- Ne prihvatati prazan naziv ili naziv sastavljen samo od razmaka.
- Za duži naziv zaustaviti slanje i označiti konkretnu stavku. Prikazati poruku: „Naziv stavke za fiskalizaciju može imati najviše 50 znakova, uključujući razmake.“
- Prikazati brojač znakova. Ne koristiti samo HTML `maxlength`: uvoz i direktni API pozivi moraju imati istu serversku provjeru.
- Ako se uklanjaju početni/završni razmaci ili uvodi Unicode normalizacija, usaglasiti obradu na oba kraja. Provjeravati i prikazati istu konačnu vrijednost koja se čuva i šalje. Ne prepravljati unutrašnje razmake ili sadržaj bez potvrđenog pravila.
- Dužina znači broj Unicode znakova, ne broj UTF-8 bajtova ili dužinu XML zapisa poslije escape-ovanja. JavaScript `[...value].length` i C# `value.EnumerateRunes().Count()` broje Unicode kodne tačke. Slovo sa kombinovanim akcentom može zauzimati više od jedne; ponašanje potvrditi XSD testom. XML nedozvoljeni znakovi ostaju zasebna validacija.

## 3. Puni opis i kraći fiskalni naziv

Preporučeno rješenje za aplikaciju koja mora čuvati duge nazive:

1. Sačuvati puni naziv/opis stavke u aplikaciji.
2. Omogućiti poseban „Naziv za fiskalizaciju“ sa najviše 50 znakova.
3. Ako puni naziv zadovoljava ograničenje, može se koristiti bez dodatnog unosa. Ako ne zadovoljava, tražiti kraći naziv i potvrdu korisnika.
4. U postojeće API polje `items[index].name` slati odobreni kraći naziv. On se u Fiscal API-ju čuva kao naziv fiskalne stavke i prenosi u XML atribut `N`.
5. Na računu/PDF-u prikazati fiskalni naziv, a puni opis može ostati dodatna opisna informacija u aplikaciji i štampi. Ne tvrditi da je dodatni opis poslat ili potvrđen kod PU.
6. Čuvati snapshot oba podatka uz lokalni dokument. Naknadna izmjena šifarnika ne smije promijeniti istorijski račun ili njegovu ponovnu štampu.

„Puni opis“ i „Naziv za fiskalizaciju“ su prijedlog lokalnih polja aplikacije. Ne dodavati izmišljeno XML polje niti očekivati da postojeći Fiscal API prihvata novo polje opisa bez zasebnog ugovora.

**Ne skraćivati automatski na prvih 50 znakova.** To može promijeniti značenje ili učiniti različite usluge nerazlučivim. Dozvoljen je prijedlog kraćeg naziva koji korisnik pregleda i potvrđuje.

## 4. Potrebna zaštita u Fiscal API-ju

Provjera samo u sajtu nije dovoljna jer Fiscal API koriste i druge aplikacije. Zasebno dodati istu validaciju u Application sloj Fiscal API-ja, prije prihvatanja fiskalnog nacrta i ponovo prije slanja starijih sačuvanih dokumenata.

Predloženi strukturisani odgovor je HTTP 400 sa `VALIDATION_ERROR` i detaljem `ITEM_NAME_TOO_LONG`, vezanim za `items[index].name`. To je prijedlog dopune ugovora, ne trenutno garantovani kod greške. Sačuvati Correlation ID i bezbjedan audit bez ključeva ili sirovog XML-a u korisničkoj poruci.

XSD validacija prije transporta ostaje obavezna. Poznata greška korisničkog podatka ne treba da se prikazuje kao generički HTTP 500. Ne mijenjati zvanični XSD da bi duži naziv prošao.

U istoj šemi kod stavke (`C`, kada je prisutan) i jedinica mjere (`U`) takođe koriste `String50SType`. Provjeriti njihovo stvarno mapiranje i validaciju, bez mijenjanja značenja postojećih polja.

## 5. Postojeći račun i bezbjedno ponavljanje

Kod dijagnostikovanog pokušaja greška je nastala prije PU transporta. To ne znači da svaki HTTP 500 dokazuje da račun nije poslat.

Prije ispravke postojećeg dokumenta provjeriti sve ranije pokušaje, IKOF, JIKR i sačuvane odgovore. Ne mijenjati fiskalizovan ili nerazriješen dokument i ne kreirati novi pokušaj ako postoji uspješan odgovor koji treba oporaviti.

Za dokument za koji je potvrđeno da nije poslat koristiti podržani tok izmjene nacrta ili otkazivanja neposlatog dokumenta i pripreme zamjene. Ne mijenjati bazu ručno, ne brisati fiskalne dokumente i ne zaobilaziti postojeća pravila idempotency ključa. Sama izmjena šifarnika možda ne mijenja već sačuvani snapshot fiskalnog nacrta.

Ova ispravka naziva ne smije promijeniti količine, cijene, poreze, plaćanja ili predznake storna. Ne slati produkcioni račun bez pregleda i eksplicitne potvrde korisnika.

## 6. Testovi prihvatanja

- Prazan naziv i naziv samo od razmaka: blokirano, uz jasno označenu stavku.
- Naziv od 49 i 50 znakova: prolazi provjeru dužine i zvaničnu XSD provjeru naziva.
- Naziv od 51 i 66 znakova: strukturisana validaciona greška prije transporta, bez poziva PU.
- Više stavki: greška tačno označava predugačak naziv, ostale stavke nijesu prepravljene.
- Provjeriti slova č/ć/š/đ/ž, znak `&`, Unicode znak izvan osnovne ravni i kombinovani akcenat. Brojanje i XML escape-ovanje ne smiju tiho promijeniti naziv.
- Uvoz i direktni API poziv ne mogu zaobići provjeru forme.
- Sačuvani stariji nacrt sa predugim nazivom takođe se zaustavlja prije transporta.
- Puni opis ostaje sačuvan, korisnik potvrđuje kratki naziv, a snapshot i štampa koriste odgovarajuće podatke.
- Postojeći fiskalizovani računi, iznosi i negativne korekcije ostaju nepromijenjeni.
- Testovi koriste simulirani PU transport i zvanični lokalni XSD. Nijesu odobrenje za stvarno slanje.

Očekivana isporuka: implementacija provjere i potrebnih lokalnih polja, testovi, dokumentovano mapiranje i jasan postupak za postojeće neposlate nacrte. API/sajt deploy i eventualna migracija novih lokalnih polja zasebni su koraci; ovaj dokument ih ne izvršava.
