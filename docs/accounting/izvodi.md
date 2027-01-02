# Izvodi

> Sažetak iz [`zadaci/07_Izvodi_i_Automatsko_Knjizenje_FINAL.md`](../../zadaci/07_Izvodi_i_Automatsko_Knjizenje_FINAL.md).

## Izvodi u šemi CG 2027

U Izvodi → Podešavanja svaka banka ima sopstveni konto i vrstu naloga. Prva četiri računa po vremenu dodavanja koriste predloge 2410/IZV, 24101/IZV2, 24102/IZV3 i 24103/IZV4. Deaktivacija ne premješta ostale račune. Za dodatne račune izabrati slobodan par. Izmjene u šemi važe za naslijeđene vrijednosti. Sačuvana podešavanja firme važe za izabrani plan.

Na izvodu banke koja šalje novac duguje 24192 i potražuje banka. Na izvodu banke primaoca duguje banka i potražuje 24192. Program prepoznaje drugi aktivni račun iste firme prije obrade pravila. Oba izvoda zajedno zatvaraju prelazni konto kada se iznosi poklope.

Uplata pazara koristi 2419. POS priliv u cijelom iznosu sa izvoda koristi 24191. Provizija se iz priliva ne izdvaja automatski. Posebna stavka provizije ili ručni obračun koristi 5530. Podizanje gotovine i polaganje iz blagajne koriste 2430, a trošenje biznis karticom 2421. Predlozi prema opisu čekaju potvrdu. Zapamćena pravila firme, agencije i šablonske firme važe u okviru plana povezanog konta.

Za odliv na 820-30000-74 program predlaže dugovno konto poreza i doprinosa iz šeme plata (početno 4519) i traži potvrdu. Prepoznaje i broj računa dopunjen nulama. Prenos između sopstvenih računa i ranije zapamćena pravila imaju prednost. I djelimična uplata tereti isti konto u iznosu sa izvoda.

## Putni nalozi

Za isplatu akontacije i preostale razlike zadužuje se konto obaveze iz šeme PN, početno 4632. Za povrat viška se odobrava isti konto. U putnom nalogu odabrati proknjiženu stavku izvoda odgovarajućeg iznosa i smjera. Povezivanje ne kreira drugi nalog. Za ispravku izvoda prvo ukloniti vezu u putnom nalogu. Gotovinska isplata se posebno knjiži kroz BLG samo ako taj iznos nije plaćen bankom.

## Svrha
Modul izvoda služi za uvoz, obradu, povezivanje i automatsko knjiženje
bankovnih izvoda. Osnovni tok je:

```text
Bankovni izvod → import/parsiranje → preview → povezivanje stavki → preview naloga → knjiženje → bruto bilans/kartice
```

Važna odluka: običan ručni unos izvoda ne treba duplirati kao poseban modul ako
se već može knjižiti kroz `Novi nalog` sa vrstom naloga `Izvodi (IZV)`. Modul
izvoda treba da bude evidencijski/import sloj koji čuva zaglavlje izvoda,
stavke, import sesiju, kontrole, povezivanje sa fakturama i generiše jedan nalog.

## MVP
- Implementirano u prvom MVP prolazu:
  - tabele `bank_statements`, `bank_statement_lines`, `partner_bank_accounts`,
  - stranica `/agencija/izvodi` sa uvozom, gornjom listom izvoda i donjim
    tabovima `Stavke izvoda` / `Predlog naloga`,
  - detalj režim za otvoreni izvod, sa povratkom na spisak bez skrolovanja kroz
    cijelu listu izvoda,
  - unos zaglavlja izvoda, izbor bankovnog računa firme i konta banke,
  - batch upload XML/HTM/PDF fajlova ili paste teksta,
  - NLB XML parser za format iz `zadaci/nlb izvodi xml`, uključujući UTF-16
    dekodiranje, zaglavlje i debit/credit stavke,
  - NLB PDF parser za format iz `zadaci/nlb`, preko `pdfjs-dist`; čita broj
    izvoda, račun firme, datum, početno/krajnje stanje i stavke po koordinatama,
  - Erste HTML parser za format iz `zadaci/erste banka`, uključujući
    `windows-1250` dekodiranje, broj izvoda iz oblika `002/2026`, zaglavlje,
    kontrolu stanja i stavke iz tabele prometa,
  - CKB PDF parser za format iz `zadaci/ckb`, preko `pdfjs-dist`; čita broj
    izvoda, račun firme, datum, početno stanje, novo stanje i stavke po
    koordinatama, a ukupan priliv i odliv uzima iz zaglavlja izvoda,
  - Hipotekarna, Lovćen i Prva banka PDF parseri preko `pdfjs-dist`; Lovćen i
    Hipotekarna podržavaju PDF izvode sa kartičnim stavkama bez žiro računa,
  - izbor bankovnog računa firme određuje preferirani redosljed parsera: za NLB
    se prvo probaju NLB parseri, za Erste prvo Erste parseri, za CKB prvo CKB
    parseri, a zatim opšti fallback redosljed,
  - fallback parser za stabilan tekstualni format
    `datum; opis; žiro račun; odliv; priliv` i običan tekst,
  - automatski predlog komitenta po normalizovanom žiro računu,
  - ručno podešavanje partnera i duguje/potražuje konta u preview-u naloga,
  - pravila knjiženja po smjeru, žiro računu, opisu, šifri plaćanja i pozivu
    na broj mogu zadati konto i partnera za aktivnu firmu ili cijelu agenciju,
  - između pravila firme i agencije odlučuje prvo veći prioritet, zatim
    preciznost uslova, pa prednost firme i broj upotreba,
  - pravila čuvaju šifru konta (`account_code`), pa se zajedničko pravilo može
    primijeniti na drugu firmu automatskim povezivanjem na `firma_konta`,
  - postojeći neproknjiženi izvod može ručno ponovo primijeniti trenutno važeća
    pravila bez ponovnog uvoza fajla; ručno izabrano konto se ne prepisuje,
  - preview prikazuje tačan razlog za svaku blokiranu stavku i zbirnu listu
    razloga zbog kojih izvod još nije spreman za knjiženje,
  - izmjena zajedničkog pravila može se sačuvati kao override za aktivnu firmu,
    bez mijenjanja zajedničkog šablona,
  - promjena partnera na stavci ne upisuje automatski zajednički kartični
    račun u registar partnera. Privatni partner može se zadati samo u pravilu
    njegove firme,
  - prenos između dva bankovna računa iste firme prepoznaje se kao interni prenos
    i u aktivnoj šemi koristi prelazni konto. Bez aktivne šeme koristi konto druge banke iz podešavanja izvoda,
  - ignorisanje stavki,
  - čuvanje konta preko šifre i automatsko povezivanje globalnog konta na
    `firma_konta`, da isti kontni plan radi za novu firmu bez ručnog linkovanja,
  - kontrola `početno stanje + prilivi - odlivi = krajnje stanje`,
  - knjiženje selektovanih `READY` izvoda u posebne proknjižene naloge `IZV`,
  - banka se u nalogu knjiži zbirno: ukupan priliv duguje banku, ukupan odliv
    potražuje banku; pojedinačne stavke izvoda knjiže se samo na kontra konta,
  - broj naloga za izvod uzima se iz broja izvoda u okviru vrste naloga podešene
    za bankovni račun firme,
  - podstranice menija: obrada neriješenih stavki, statistika parsera,
    kandidati za pravila, žiro računi komitenata, kartica banke i kontrole.

- Još otvoreno za pun MVP:
  - parseri za ostale banke,
  - split alokacije kada jedna stavka izvoda zatvara više KIF/KUF računa,
  - dodatni tipovi pravila po specifičnim formatima banaka i dalja UX dorada.

## Spremnost i grupna obrada — 2026-11-01

U AUTO režimu READY zahtijeva i tačnu matematičku kontrolu: stanje zaglavlja, zbir aktivnih
priliva/odliva jednak zaglavlju i smjer svake stavke saglasan njenim iznosima.
Stavka ne može istovremeno sadržati priliv i odliv. Ignorisanje nenultog prometa
koje kvari zbir takođe blokira knjiženje. Kontrola je zajednička pri importu,
čuvanju predloga, primjeni pravila, prikazu i backend knjiženju.

Istorijski READY zapis sa neispravnim iznosima prikazuje se **Za provjeru** uz
tačne razlike; čitanje ne mijenja bazu. **Proknjiži spremne** preskače takve
zapise i knjiži ispravne, uz poruku o preskočenima. Kada su svi sporni, nema
knjiženja. Direktno odabrani neispravan izvod blokira se i otvara njegov detalj.
Pogrešno parsiran iznos ne prepravlja se automatski prema očekivanom saldu.
Provjeriti originalni izvod i tek zatim kontrolisano ponoviti uvoz neproknjiženog dokumenta.

**Proknjiži spremne** uzima spisak spremnih izvoda iz aktivne firme i godine
na početku obrade. **Proknjiži izabrane** uzima označene izvode. Obje akcije
zaključavaju dugmad i izbor. Ostavite stranicu otvorenu dok obrada traje.
Preglednik šalje po najviše 10 izvoda. Za svaku grupu sistem ponovo provjerava
pristup, firmu, godinu, period i stanje dokumenata. Svaka grupa ima zasebnu
transakciju i rok od 30 sekundi. Brojač i procenat prate samo potvrđena knjiženja.

Svaka aktivna stavka automatskog predloga mora biti uparena i sačuvana sa
odgovarajućim kontom. Partner je obavezan ako konto traži analitiku po partneru.
Uparena provizija na kontu bez tog zahtjeva može se knjižiti bez partnera.
Za ručno uređen nalog provjeravaju se sačuvane stavke tog naloga.

Greška provjere pojedinačnog izvoda poništava njegove izmjene unutar grupe.
Ostali ispravni izvodi mogu se knjižiti. Izvještaj razdvaja proknjižene,
preskočene i izvode sa greškom, uz razlog i vezu do dostupnog izvoda.
Kod gubitka prava, zatvaranja godine ili tehničke greške zaustavlja se dalja
obrada. Samo potvrđen sukob transakcija automatski se ponavlja do dva puta.
Ako se prekine veza, izaberite **Osvježi pregled** da provjerite posljednju
grupu. Ponovni klik na **Proknjiži spremne** izostavlja već proknjižene izvode.

## Ručni konačni nalog — 2026-11-01

**Predlog naloga → Edituj nalog** otvara puni nalog na
`/agencija/izvodi/[id]/nalog`. Isti ulaz postoji na detalju povezanog naloga.
Ako je nalog proknjižen, prvo **Vrati u nacrt**. Mogu se mijenjati datum,
opis i poslovna jedinica, svaka konto/partner/opis/dokument/datum/duguje/potražuje
vrijednost, uključujući zbirnu banku, te dodavati i brisati stavke.

**Sačuvaj nalog (F8)** čuva isti ID/broj postojećeg naloga ili pravi prvi nacrt.
Postavlja `bank_statements.journal_mode=MANUAL` (postojeći izvodi su AUTO).
Otvaranje editora ne upisuje ništa. Dok nije ručno sačuvan, novi predlog se
popunjava iz importa, a postojeći iz svojih stvarnih stavki naloga.

Poslije čuvanja konačni nalog određuje knjiženje. Matematičke greške izvornog
uvoza ostaju upozorenja i ne blokiraju ispravan ručni nalog. Izvorni iznosi i
smjerovi se ne mijenjaju. Primjena pravila i stari AUTO obrasci ne mogu ga
prepisati. **Proknjiži nalog (F9)**, potvrda na nalogu i grupno knjiženje koriste
iste sačuvane stavke bez regeneracije. Mail automatika ga ne preuzima.

Nacrt može biti neizbalansiran; za post su obavezni jednak pozitivan zbir u
centima, jedna pozitivna strana po stavci, aktivna analitička konta, obavezni
partneri/jedinica, prava view/update/post u oba modula prema akciji, scope,
otvorena godina/PDV i ispravne veze naloga. Revizija izvoda i naloga odbija
zastarjele obrasce i konkurentno prepisivanje. Greška ne briše unesene podatke;
izmijenjen nesnimljen obrazac mora prvo biti sačuvan. F10 popunjava razliku.
Samo fokus/Enter ne čine snimljen nalog izmijenjenim. Neupotrijebljen red sa
samim automatskim opisom ne ulazi u nalog; bilo koje drugo uneseno polje
zahtijeva validnu stavku. Greške čuvanja prikazuju se uz dugme Sačuvaj.

Postojeće alokacije faktura se zadržavaju samo ako stvarni ručni nalog podržava
isti račun, partnera, smjer i neto iznos za pokriće. Neusklađene veze blokiraju
Save uz poruku; **Ukloni postojeća povezivanja sa fakturama** eksplicitno ih
uklanja u istoj transakciji. Post/reopen osvježavaju plaćanja. Audit
`manual_journal_save`/`manual_journal_post` čuva prije/poslije i uklonjene veze.

Deploy: `20261101120000_bank_manual_journal`, Prisma generate i restart.
Nema nove `.env` postavke. Mode je kolona postojeće tabele; company purge
zadržava isti redoslijed brisanja, provjeren rollback testom.

## CBCG za nepoznatog partnera — 2026-10-31

Na neproknjiženom izvodu u otvorenoj godini korisnik sa izvodi/update ima
**CBCG** uz nepovezan domaći račun u tabu Stavke izvoda ili Predlog naloga.
Za potvrdu u Stavkama izvoda potrebno je podešeno konto banke. Koristi postojeći
IRMS Chrome/Edge pomoćnik proširen na 1.1.0; poslije ažuriranja uraditi Reload
ekstenzije i osvježiti program (detalji u njenom README-u).

Novi tab popunjava račun i pokreće redovnu CBCG pretragu. Ako se pojavi poruka
o reCAPTCHA provjeri, korisnik potvrđuje OK ili završava regularnu potvrdu;
čitač nastavlja do stvarnog rezultata. Vraća samo jednog nosioca pod traženim
računom sa ispravnim PIB-om, nazivom, adresom i sjedištem. Nejasan/prazan rezultat
ne popunjava partnera. Rok je pet minuta, uz Odustani. Po provjerenom prijemu
zatvara se samo njegov pomoćni tab i aktivira program.

Jedan dostupan partner po tačnom PIB-u ulazi u izbor; kod više korisnik bira,
a za novog se otvara popunjen modal koji korisnik provjerava i čuva. Zatim u
Stavkama potvrđuje **Poveži partnera**, odnosno u Predlogu bira **Sačuvaj predlog
naloga**. Potvrda koristi postojeće scope/prava/godina/PDV/version/audit provjere.
Ostali redovi i postojeće konto se ne prepisuju. Korisnik pri čuvanju
kontiranog reda odlučuje da li želi zapamtiti pravilo. Pretraga sama ne knjiži,
ne zaobilazi zaključavanja i ne arhivira CBCG fajl/rezultat. Nema migracije ni
promjene `.env`; korisnički upisi koriste postojeće tabele partnera i izvoda.

## Rasknjižavanje i ispravke — 2026-10-31

Stari zapis sa POSTED izvodom i njegovim neobrisanim DRAFT nalogom ima
kontrolisani oporavak (01.11.2026). Prikazuje se **Nalog u nacrtu**, a
**Uskladi sa nacrtom**, čuvanje predloga ili primjena pravila usklađuju status
u istoj transakciji sa auditom. Potrebna su izvodi/update i izvodi/post prava,
otvorena godina/PDV i ispravne veze izvoda/naloga bez drugih zavisnosti.
Verzija se provjerava prije usklađivanja pri Save-u. Čitanje ne mijenja bazu.
Stare oznake knjiženja se čiste, datum ranijeg vraćanja u nacrt se čuva;
iznosi, partneri, konta i stavke nijesu dio automatske korekcije. Matematički
ispravan sačuvan predlog daje READY, neispravan ostaje za provjeru. Istinski
POSTED nalog ne može da se uređuje ovom putanjom. Preview banke koristi
zaglavlje izvoda i sabira duguje/potražuje odvojeno, pa ne prikriva neravnotežu.

Na detalju proknjiženog izvoda dostupno je **Vrati u nacrt**. Ista akcija na
povezanom nalogu koristi isti backend tok. Potrebna su prava izvodi/update i
izvodi/post; ulaz sa naloga traži i nalozi/update. Administrator ima ova prava,
a radnik mora imati aktivnu dodjelu firme i eksplicitna prava.

Jedna transakcija vraća nalog u DRAFT, izvod u NEEDS_REVIEW (Za provjeru),
uklanja datume/korisnike knjiženja i preračunava statuse plaćanja povezanih
KIF/KUF računa. Nalog i njegov broj ostaju, kao i konta, partneri i izbori
faktura. Alokacije na nacrtu ostaju kao predlog, ali ne zatvaraju fakture:
plaćanja obuhvataju samo neobrisane POSTED izvode sa neobrisanim POSTED nalogom.
Uplate sa drugih proknjiženih izvoda i dalje važe.

U AUTO režimu korisnik u tabu Predlog naloga ispravi konta/partnere/povezivanje, zatim bira
**Sačuvaj predlog naloga**. Kada je izvod spreman, **Proknjiži izvod** ponovo
popunjava stavke istog naloga i aktivira plaćanja. Zadržavaju se ID, broj, šifra
i vrsta naloga. Stare stavke nacrta se zamjenjuju u istoj transakciji, uz audit
snimak; nema fizičkog brisanja naloga niti proknjiženih dokumenata. Direktno
uređivanje AUTO naloga generičkim obrascem i brisanje nijesu dozvoljeni.
Za puni ručni unos koristi se Edituj nalog; MANUAL nalog podržava i knjiženje
sa svog detalja uz iste zaštite.
Na nalogu postoji Otvori izvod sa odgovarajućim kontekstom firme/godine.

Zaključana godina ili PDV period, promjena prava, neispravna veza naloga ili
njegove druge zavisnosti blokiraju izmjenu. Firma, godina, izvod i nalog se
zaključavaju istim redom pri izmjeni/rasknjižavanju/knjiženju; stara revizija
obrasca se odbija. Audit je dio transakcije. Ponovljen povrat ne pravi dupli
audit, a ponovljeno knjiženje ne pravi novi nalog. Mail automatika preuzima
samo READY izvode bez naloga, pa rasknjižen izvod zahtijeva ručnu potvrdu.
Sam reopen nema migracije. MANUAL proširenje ima migraciju navedenu iznad;
purge redoslijed ostaje isti.

## Zamjena konta na proknjiženim izvodima

Nalozi → Zamjena konta može ispraviti sve stavke određenog konta u jednoj
vrsti naloga, za aktivnu firmu/godinu i opcioni period (npr. 4140 → 4147,
vrsta Izvodi). Pregled prethodi potvrdi. Konto se mijenja u istim nalozima i
istovremeno u odgovarajućim aktivnim stavkama izvoda, odnosno zaglavlju za
zbirno konto banke. Nakon vraćanja u nacrt i ponovnog knjiženja novo konto
ostaje. AUTO izvodi moraju tačno odgovarati svojim nalozima; odstupanja traže
prethodno usklađivanje kroz postojeći draft/edit/post tok. Ignorisane stavke,
kontiranje budućih izvoda i podešavanja banke se ne prepisuju. Za cijelu grupu
važe prava, zaključavanja, ravnoteža, obavezna analitika i atomski audit.
Kod MANUAL izvoda zamjena mijenja samo konačni nalog i njegovu reviziju, bez
izmjene uvoza; zadržane alokacije moraju odgovarati i novom kontu.

## Kasnije
- CSV/Excel import za dodatne banke.
- OCR ako bude potrebno za skenirane PDF izvode.
- Napredna pravila knjiženja i automatsko zatvaranje faktura sa visokim
  confidence score-om.

## Statusi
Statusi izvoda koje trenutni kod aktivno koristi:

```text
IMPORTED → NEEDS_REVIEW → READY → POSTED
```

Neproknjiženi izvod se trenutno fizički briše; `DELETED` status se ne koristi u
akciji brisanja. Stavke odvojeno čuvaju status prepoznavanja partnera i status
spremnosti za knjiženje:

```text
match_status:   UNMATCHED | MATCHED_PARTNER
posting_status: NEEDS_REVIEW | READY | IGNORED
```

## Prepoznavanje
Naziv iz banke je pomoćni signal. Primarni identifikator je
`normalized_account_number`.

Redosljed prepoznavanja:

1. Žiro račun komitenta.
2. Poziv na broj / broj fakture.
3. PIB iz opisa.
4. Tačan broj fakture u opisu.
5. Iznos otvorene fakture.
6. Naziv komitenta kao pomoćni signal.

Komitent može imati više žiro računa. Ako korisnik ručno poveže nepoznati račun
sa komitentom, sistem treba ponuditi da zapamti račun za sljedeći import.

## Knjiženje
Primjeri knjiženja:

```text
Uplata kupca:        Duguje: Banka       Potražuje: Kupac
Plaćanje dobavljaču: Duguje: Dobavljač   Potražuje: Banka
Bankarska provizija: Duguje: Trošak      Potražuje: Banka
Kamata prihod:       Duguje: Banka       Potražuje: Prihod
Porez/doprinos:      Duguje: Obaveza     Potražuje: Banka
```

Za ručno kontiranje stavka mora podržati konto duguje, konto potražuje, partner
ako je potreban i opis.

## Fakture
Izvod zatvara KIF/KUF fakture kroz alokacije. Implementirana je osnovna veza:

```text
bank_statement_line ↔ KIF/KUF faktura
```

U tabu `Predlog naloga` korisnik za stavku izvoda bira otvoreni račun istog
partnera. Za priliv se nude KIF računi kupca, a za odliv KUF računi dobavljača.
Prva verzija UI-a podržava jednu alokaciju po stavci izvoda; tabela i statusi su
spremni za kasnije proširenje na više računa po jednoj uplati.

Status plaćanja faktura:

```text
UNPAID
PARTIALLY_PAID
PAID
OVERPAID
```

## Pravila
Pravila knjiženja treba da podrže:

```text
BANK_ACCOUNT
DESCRIPTION_CONTAINS
DESCRIPTION_REGEX
AMOUNT_EQUALS
AMOUNT_RANGE
REFERENCE_CONTAINS
PARTNER
```

Pravila izvoda sada podržavaju osnovne uslove:

```text
BANK_ACCOUNT
DESCRIPTION_CONTAINS
PAYMENT_CODE
REFERENCE_CONTAINS
PRIORITY
```

Pri izmjeni konta ili partnera u izvodu ili u ručnom nalogu izvoda iz **Pregleda
naloga** korisnik bira šta da se zapamti za svaki izmijenjeni red.

- **Samo ova stavka** je početni izbor. Pravila ostaju ista.
- **Izaberi uslove** omogućava zaseban izbor žiro računa, opisa, šifre
  plaćanja, poziva na broj i smjera. Početno su označeni dostupni račun,
  opis, šifra i smjer. Poziv na broj se uključuje po potrebi. Za opis i poziv
  može se izdvojiti dio izvornog teksta. Za podudaranje su potrebni svi
  označeni uslovi, bez razlikovanja velikih i malih slova u tekstu.
  Bez oznake smjera pravilo važi i za prilive i za odlive (`BOTH`).
  Neophodan je makar jedan uslov osim smjera. Nedostupna polja se ne mogu
  uključiti. Sistem provjerava da li uslovi odgovaraju izvornoj stavci i
  pri čuvanju. Svaka promjena izbora zahtijeva novu provjeru prije potvrde.
- **Ovog trgovca** koristi smjer, izabrani dio izvornog opisa i, kad postoje,
  kontra žiro račun i šifru plaćanja. Na primjer, odliv sa opisom
  `PODGORICA ONE` i šifrom `220` može dobiti 4330, dok za ostala plaćanja
  karticom ostaje opšte pravilo 2421.
- **Cijeli žiro račun u ovom smjeru** pamti konto i eventualnog partnera za
  sve transakcije s istim kontra računom i smjerom. Mogu postojati jača pravila.
- Za Lovćen `M02` bez kontra računa može se izričito zapamtiti samo smjer
  i šifra plaćanja, bez partnera i naziva prodavnice.

Pravilo se podrazumijevano pamti za aktivnu firmu. Korisnik može izabrati sve
firme agencije. Isti uslovi u istom obuhvatu ažuriraju postojeće pravilo.
Suprotne odluke za isti ključ u jednom čuvanju se odbijaju. Stavka, pravilo
i evidencija izmjena čuvaju se u istoj transakciji. U ručnom nalogu pamćenje
zahtijeva pouzdanu vezu sa izvornom stavkom. Za postojeće redove bez direktne
veze opis, smjer i iznos moraju dati jednoznačno podudaranje. Zbirni redovi
banke ne uče pravila.

Prije potvrde pregled prikazuje preklapanja, prednost i rezultat simulacije
za aktivnu firmu i godinu, čak i za pravilo cijele agencije. Simulacija koristi
postojeće stavke kao uzorak za novi uvoz, bez izmjene izvoda. Interni prenosi
imaju poseban tretman. **Zašto ovaj izbor?** prikazuje sačuvan razlog iz
evidencije uvoza, ponovne primjene ili ručne odluke. Za stare stavke bez
zapisa prikazuje se samo procjena prema današnjim pravilima.

Automatska pravila se primjenjuju pri uvozu. Za ranije uvezen, neproknjižen
izvod korisnik može izabrati `Ponovo primijeni pravila`. Ta radnja obrađuje samo
stavke koje su još `NEEDS_REVIEW`, ne prepisuje ručno izabrano konto i može
dopuniti konto ili partnera iz trenutno najboljeg pravila. Proknjiženi izvodi se
ne mijenjaju ovim postupkom.

Na stranici **Izvodi → Obrada stavki** dugme **Ponovo primijeni pravila na sve stavke**
provjerava neriješene stavke svih neproknjiženih izvoda aktivne firme i godine.
Zadržava postojeći izbor konta i partnera, preskače ručne naloge i zaključane
PDV periode. Svaki izvod se obrađuje u zasebnoj transakciji sa provjerom
prava i evidencijom izmjena. Ako se obrada prekine, moguće je ponoviti postupak.
Knjiženje se pokreće posebno. Pri novom uvozu pravilo može dati partnera i
kada izvod ne sadrži kontra račun. Ako više trgovaca koristi isti račun,
u pravilo treba uključiti i prepoznatljivi dio opisa.

Predloženi prioritet počinje od 10 i raste za 10 za svaki popunjeni dodatni
uslov (opis, šifra plaćanja i poziv na broj). Moguća je ručna izmjena.
Veći broj ima prednost. Pri jednakom prioritetu sabiraju se bodovi za uslove
(opis 30, šifra 25, račun 20, poziv 20). Ograničenje na jedan smjer dodaje
jedan bod, pa inače jednako pravilo za odliv ima prednost nad pravilom za oba smjera. Kod daljeg izjednačenja prednost ima
pravilo firme, potom češće korišćeno pravilo, a na kraju odlučuje stabilan
redosljed uslova i identifikatora. Naslijeđeni šabloni dolaze poslije pravila
firme i agencije. Postojeći prioriteti se ne preračunavaju prilikom čitanja.

## Tabele
Implementirane su:

- `bank_statements`
- `bank_statement_lines`
- `partner_bank_accounts`
- `bank_statement_line_allocations`
- `bank_posting_rules`

Specifikacija predviđa i zasebne import sesije/redove i istoriju primjene
pravila (`bank_statement_imports`, `bank_statement_import_lines`,
`bank_rule_applications`), ali te tabele još nisu u Prisma šemi.

## Validacije
- Izvod mora imati firmu, poslovnu godinu, bankovni račun, broj i datum izvoda.
- AUTO knjiženje traži ispravnu kontrolu početnog/krajnjeg stanja; MANUAL
  knjiženje provjerava konačni nalog, a izvorne greške prikazuje kao upozorenja.
- Stavka ne može imati istovremeno priliv i odliv.
- AUTO izvorna stavka mora biti riješena; MANUAL koristi kompletne stavke naloga.
- Preview mora prikazati konkretan razlog blokade: nedostajuće konto, obavezan
  partner za analitičko konto, nesnimljenu izmjenu ili neispravnu kontrolu
  početnog i krajnjeg stanja.
- Alokacije ne smiju preći iznos stavke osim ako se svjesno vodi preplata.
- Zaključana poslovna godina blokira izmjene i knjiženje.

## Audit
Audit log mora pokriti upload, parsiranje, ručne izmjene, povezivanje
komitenta/fakture, ručno kontiranje, ignorisanje stavke, učenje žiro računa,
pravila knjiženja, knjiženje, vraćanje u nacrt i brisanje.

## Mail nalozi agencije i provjera IMAP veze — 2026-10-29

Administrator sa izvodi:manage otvara Podešavanja → Mail nalozi
(`/agencija/podesavanja/mail-nalozi`). Agencija može imati više naloga;
svaka firma u Izvodi → Podešavanja bira jedan nalog i svoje foldere/pravila.
Drugi tenant, radnik i klijent nemaju pristup. Test veze postoji i uz nalog
na Mailovi stranici. Ne zavisi od godine niti mijenja poslovne podatke.

Server, korisničko ime, port 993 i šifrovana lozinka su u
`agencija_mail_nalozi`. AES-256-GCM koristi MAIL_ENCRYPTION_KEY (32 bajta,
base64) iz environmenta i AAD agencija+nalog. Ključ se trajno čuva uz backup;
lozinka/ciphertext se ne prikazuju niti auditiraju. Prazna lozinka pri izmjeni
zadržava postojeću. Promjena servera/adrese traži novi nalog radi identiteta
istorije. Novi nalozi podrazumijevano nemaju automatsko knjiženje.

Runtime ne učitava IMAP_* iz .env. Veza na nalog u firmi i istoriji obrade ima
kompozitni isto-agencijski FK. Učitavanje naloga provjerava aktivnost agencije,
naloga i, za sadržaj firme, postojeći izbor aktivnog naloga te firme.

ImapFlow otvara direktni TLS uz provjeru lanca sertifikata i naziva servera,
minimum TLS 1.2, pa `EXAMINE INBOX` (read-only). Vraća samo broj poruka i
zatvara vezu. Ne poziva FETCH/STORE niti parsere izvoda. Logging biblioteke je
isključen; greške se mapiraju na fiksne bezbjedne poruke. Audit pamti isključivo
ishod i korisnika, bez parametara veze, serverskog odgovora ili lozinke.

Veza/greeting/socket imaju rok 10 sekundi, cijela provjera 25 sekundi.
Nema automatskih retry prijava. Ograničenje jednog istovremenog testa i pauze
15 sekundi važi po nalogu/agenciji u Node procesu. Lokalni operator koristi `npm run imap:check` (ako ih je više, dodati `-- ID_NALOGA`);
regresione provjere su `npm run test:imap`. Sam test veze ne preuzima sadržaj.


## Pregled mailova

Ista stranica prikazuje INBOX po 25 poruka, po opadajućem redoslijedu prijema
u sanduče. Učitavaju se samo zaglavlja, oznake i veličine. Poruka se otvara po
UID-u uz provjeru UIDVALIDITY, pomoću BODY.PEEK u read-only sesiji. Otvaranje
ne označava poruku pročitanom. Paginacija se računa prema trenutnom sandučetu;
novopristigle/obrisane poruke mogu pomjeriti granice stranica.

Detalj dekodira MIME preko mailparser-a, prikazuje običan tekst (HTML se
pretvara u tekst), podatke pošiljaoca/primaoca i priloge. Nema aktivnog HTML-a,
skripti ili spoljnih slika. Prilozi se preuzimaju samo na zahtjev korisnika,
sa Content-Disposition attachment, application/octet-stream, no-store i
nosniff zaglavljima. Svaki zahtjev ponovo provjerava admina povezane agencije.
Audit čuva tip radnje i ishod, bez naslova, sadržaja, adresa ili tajni.

Cijela poruka, uključujući priloge, ograničena je na 10 MB; prikaz teksta na
200.000 znakova. Detalj i preuzimanje ponovo čitaju poruku u memoriju, bez
čuvanja na disk ili u bazu. IMAP operacija ima rok 30 sekundi i najviše tri
paralelne veze po Node procesu. Poruke iznad limita ostaju za mail klijent.
Uvoz izvoda je opisan u nastavku; pregled ne šalje/čuva oznake niti briše mailove.


## Mail podešavanja firme i filtrirani pregled

Od 2026-09-26 pregled iznad proširen je na aktivnu firmu i njene izvore.
Izvodi → Podešavanja → Preuzimanje iz maila čuva folder, uključivanje
podfoldera, INBOX-a, aktivnost i pravila u `firma_mail_podesavanja`. Veza i
šifrovana lozinka su u agencijskom nalogu u bazi. Bez aktivnog naloga i podešavanja nema liste.

Pravilo ima tri opciona polja: tačnu adresu pošiljaoca, subject sadrži i naziv
priloga sadrži. Poređenje ne razlikuje veličinu slova, normalizuje Unicode i
ignoriše rubne razmake. Subject/naziv su doslovni podnizovi bilo gdje, ne regex.
Svi popunjeni uslovi reda moraju važiti, a dovoljan je jedan odgovarajući red.
Prazni redovi se odbacuju; ako nema uslova, prolaze mailovi iz foldera firme,
a INBOX se preskače čak i kada je uključen ili izabran kao folder firme.
Za INBOX je potreban bar jedan popunjen uslov. Forma to eksplicitno prikazuje.
Pravila se primjenjuju na sve izvore.

Lista koristi IMAP SEARCH po pošiljaocu kao početno sužavanje, zatim konačno
poredi dekodirane envelope i BODYSTRUCTURE podatke. Sadržaj poruka se ne čita
pri filtriranju; naziv priloga dolazi iz MIME strukture. Obrađuje do 20.000
kandidata i rok 30 sekundi; preko limita javlja da treba suziti pravila, bez
neprimjetnog izostavljanja rezultata. Stranice imaju po 25 rezultata sortiranih
po prijemu. Provjeravaju se samo pravila izabrane firme; pravila drugih firmi
ne utiču na prikaz i ne izazivaju upozorenja o preklapanju.

Detalj/download nose firmu, ID mail naloga, folder, UID i UIDVALIDITY i ponovo provjeravaju
sesiju, aktivnu firmu i njena pravila prije čitanja sadržaja. Sačuvana podešavanja
su na nivou firme; izmjena traži otvorenu aktivnu godinu, pravo i audit.
Uvoz na klik, deduplikacija i opciona dnevna automatika opisani su u nastavku.


## Uvoz priloga na klik — 2026-09-27

Dugme „Uvezi nove izvode iz maila“ otkriva sve mailove iz podešenih izvora
aktivne firme, nezavisno od trenutne stranice liste. Klijent obrađuje red po
red serverskim akcijama; napuštanje stranice prekida dalje zahtjeve, a dugme
Zaustavi završava tekuću poruku. Svaki zahtjev ponavlja provjeru IMAP agencije,
aktivne firme/godine i prava izvodi:create. Otvaranje i čitanje ne mijenja
IMAP oznake i ne premješta poruke.

PDF, XML i HTM/HTML prilozi prolaze postojeći parser i isti postupak stvaranja
izvoda/stavki i primjene pravila kao ručni uvoz. Račun iz sadržaja mora
jednoznačno pripadati firmi; skraćeni račun i puni zapis sa nulama porede se
u istom 18-cifrenom obliku. Konto banke dolazi iz podešavanja računa, a datum
izvoda mora pripadati aktivnoj poslovnoj godini. Nečitljiv format, nepoznat
račun, nedostajući broj/datum/stanja/stavke ili nepodešen konto zahtijevaju
provjeru. Ručni klik ne knjiži automatski; zakazani tok je odvojen.

`bank_statements.sadrzaj_hash` pamti SHA-256 izvornog priloga i pri ručnom
uvozu. Unikatni indeks po firmi sprečava dupliranje istog sadržaja. Transakcija
zaključava firmu i godinu i provjerava postojeći identitet izvoda, zbog ranijih
ručnih uvoza bez hash-a i različitih formata istog izvoda. Mail sa istim
identitetom, a različitim datumom/iznosima ili obrisanim izvodom, traži provjeru.
Ne prepisuje postojeći izvod. Neuspjeh baze se ne proglašava duplikatom.

`mail_izvod_obrade` je tehnička evidencija pokušaja, sa scope-om agencija/firma/
godina, ID-jem naloga i hash-em reference folder+UIDVALIDITY+UID, indeksom/nazivom/hash-em priloga,
statusom i opcionom vezom na izvod. Binarni prilozi ostaju samo u memoriji.
Parsiran tekst i stavke čuvaju se kao kod postojećeg ručnog uvoza. Audit bilježi
ishode, korisnika i firmu, bez lozinki ili sadržaja maila. Ponovni pokušaj
provjerava duplikate; premještanje daje novu referencu ali ne novi izvod.

Evidencija nema soft-delete jer predstavlja tehnički rezultat koji se ažurira
pri ponavljanju. Uspješno čitanje uklanja prethodnu privremenu grešku čitanja
poruke. Brisanje neproknjiženog izvoda postavlja vezu na NULL, uz moguć ponovni
uvoz. Purge firme briše evidenciju prije izvoda; tabela nema podređene tabele.
Regresije: `npm run test:imap`, `npm run test:mail-import-db` (privremena firma,
rollback svih izmjena), `npm run db:check-company-purge`.

### Preskakanje završenih mailova (2026-10-01)

Red uvoza izostavlja poznate završene poruke prije preuzimanja zaglavlja/priloga.
Identitet je mail nalog + folder + UIDVALIDITY + UID, uz agenciju, firmu i godinu. Svi zapisi
moraju biti završeni (IMPORTED/DUPLICATE sa neobrisanim izvodom ili SKIPPED), uz
bar jedan uspješan izvod. ERROR/REVIEW, marker nezavršene obrade i obrisana veza
ostavljaju poruku za retry. Server action ponavlja provjeru prije download-a.
IMAP SEARCH i dalje otkriva UID-ove; red i progres sadrže samo nezavršene poruke.
Premještena poruka sa novim identitetom i dalje koristi zaštitu po hash-u priloga.

### Automatska dnevna obrada (2026-10-01)

Produkcijski Node server preko `src/instrumentation.ts` pokreće minutnu provjeru
rasporeda. `BANK_AUTOMATION_ENABLED=true` uključuje posao; `false` ga isključuje.
`deploy_knjigovodstvo.sh` podrazumijevano uključuje flag pri PM2 restartu, nakon
builda. Za isključen deploy: `BANK_AUTOMATION_ENABLED=false ./deploy_knjigovodstvo.sh`.
Kod ručnog deploya postaviti flag u serverskom okruženju i restartovati PM2 sa
`--update-env`. Razvojni server i build ne izvršavaju posao. Potreban je stalno
pokrenut Node/PM2 server; raspored nije namijenjen serverless hostingu.

U 10:00 Europe/Podgorica (uz automatski ljetnji/zimski pomak) prolazi kroz aktivne
mail konfiguracije agencija čiji nalog ima `automatska_obrada=true`, uz
aktivnog administratora iste agencije kao audit izvršioca. Firme bez izvora, neaktivne firme i isključen mail se preskaču.
Bira otvorenu godinu koja obuhvata današnji datum; druga godina izvoda ostaje za
ručnu provjeru. Uvozi nezavršene poruke i knjiži samo READY izvode sa mail porijeklom.
Ručni nacrti se ne knjiže ovim poslom. Izolovana greška knjiženja ne zaustavlja
naredni izvod/firmu. Nema automatskog otključavanja, izmjene konta ili knjiženja
izvoda koji zahtijevaju provjeru.

Advisory lock po firmi sprečava paralelne procese. Završni AUTO_BANK_RUN audit
sprečava ponavljanje istog dana; nedovršen posao poslije pada pokušava ponovo uz
postojeću zaštitu duplikata. Obrada firme ograničena je na oko 20 minuta; ostatak
ostaje za sljedeći dan/ručni uvoz. Ako je server ugašen u 10:00, pokretanje istog
dana poslije 10:00 nadoknađuje obradu. AUTO_POST audit se čuva u transakciji naloga.
Dashboard → Automatski obrađena dokumenta (`/agencija/automatski-obradjena-dokumenta`)
objedinjuje izvode i SEP rezultate uz filtere firme/izvora/statusa/datuma i linkove
do izvoda/mailova. Mail rezultati ostaju ograničeni na ovlašćenu IMAP agenciju i
izvodi:manage. Stari `/agencija/izvodi/automatska-obrada` preusmjerava na taj pregled.


## Kontinuitet brojeva — Upozorenja

`/agencija/upozorenja` kontroliše sve dostupne firme za izabranu godinu, posebno
po bankovnom računu. Računa preskoke od 1 do najvećeg broja iz neobrisanih izvoda,
uključujući IMPORTED/NEEDS_REVIEW/READY/POSTED. Prepoznaje cijele pozitivne brojeve
i broj/godina za izabranu godinu. Neprepoznate oznake prikazuje za ručnu provjeru;
prazan račun nije potvrda uredne evidencije. Nema pretpostavke o brojevima nakon
posljednjeg evidentiranog. Radnik mora imati i dodjelu firme i izvodi/view.

## Template firma za knjiženje — 2026-10-18

Administrator bira template u Podešavanja → Agencija. Lokalna podešavanja imaju
prednost; ono što nedostaje dinamički se čita iz aktivne template firme iste
agencije. Šeme se ne kopiraju i raniji nalozi se ne prepravljaju. Konta se
razrješavaju u ciljnoj firmi uz postojeća prava, ravnotežu i zaključavanja.
Bankovna mapa koristi samo istu banku i jednoznačnu šemu; bankovni računi i
mail izvori ostaju sopstveni. Lokalna pravila imaju prednost; isključeni lokalni
red maskira isto naslijeđeno pravilo.

## Prenos postojećeg serverskog maila iz .env u bazu

Lokalni prenos je završen. Produkciju odraditi poslije objavljivanja ovih
izmjena, koristeći postojeći serverski .env i njegovu bazu. Prije prelaska
sačuvati sigurnu rezervnu kopiju baze i .env; novi ključ se čuva uz buduće backup-e.

U folderu projekta na serveru, uz zaustavljen aplikacijski proces:

```bash
pm2 stop knjigovodstvoonline
git pull --ff-only origin main
npm ci
npx prisma migrate deploy
npx prisma generate
BANK_AUTOMATION_ENABLED=true npm run mail:migrate-env
```

Za ranije isključenu automatiku koristiti `BANK_AUTOMATION_ENABLED=false` i pri
prenosu i pri restartu. Vrijednost `true` prati podrazumijevani postojeći deploy.

Komanda sama generiše MAIL_ENCRYPTION_KEY ako ga nema i nema ranijih šifrovanih
naloga. Čuva ga u .env bez ispisa, šifruje postojeći IMAP nalog, povezuje postavke
firmi, dodaje isti ID istorijskim ključevima i radi EXAMINE INBOX. Tek kada
read-only veza uspije uklanja IMAP_AGENCY_ID/HOST/PORT/SECURE/USER/PASS/FOLDER.
Ako je provjera neuspješna stari podaci ostaju, a ista komanda se bezbjedno
ponavlja. Postojeći šifrovani nalog sa drugom lozinkom ili nedostajući ključ
zaustavlja prenos; postojeći ključ se nikad automatski prepisuje.

Prije builda potvrditi da je prenos uspješan, pa završiti u istom folderu:

```bash
npm run build
BANK_AUTOMATION_ENABLED=true PORT=3004 pm2 restart knjigovodstvoonline --update-env
pm2 save
```

Runtime flag postaviti na prethodno korišćenu vrijednost ako automatika treba
ostati isključena. Pri prenosu oznaka automatike naloga preuzima raniji flag;
novi nalozi zahtijevaju zasebno uključivanje u UI. Provjeriti Podešavanja →
Mail nalozi, izbor naloga/foldera u Izvodi → Podešavanja i read-only test veze.
Nema potrebe za ručnim prepisivanjem lozinke niti prikazivanjem ključa u terminalu.
Lokalni i serverski prenos izvršavaju se nezavisno, svaki nad svojim podacima.

Regresija: `scripts/check-mail-accounts.cjs` uz izolovani TEST_DATABASE_URL,
postojeći check-mail-import i npm test. Purge firme briše njene postavke i obrade;
agencijski mail nalog se zadržava za druge firme.

## Zatvaranje otvorenih stavki i bankovni predlozi — 2026-11-02

Nalozi → Zatvaranje stavki vodi odvojene veze proknjiženih D/P stavki.
Ručno i automatsko povezivanje ne mijenjaju saldo ni glavnu knjigu. Datum
zatvaranja ne može prethoditi datumima oba naloga. Poništavanje ima efektivni
datum i audit, pa kasnija korekcija ne prepravlja raniji presjek.

Na izvodu predlog prepoznaje partnera/konto i jedinstvenu referencu, zatim
jedinstven tačan otvoreni iznos. Nejasni iznosi ostaju za izbor. Pri knjiženju
se stanje ponovo provjerava pod zaključavanjem firme i izvora. Prijedlog nije
obavezna veza: bez sigurnog para uplata se knjiži neraspoređena. Na ručnom
konačnom nalogu poštuju se korisnički dokumenti, uključujući podjelu na više
računa. Proknjižen KIF račun sa ranijim datumom dokumenta i kasnijim datumom
knjige može biti predložen; efektivno zatvaranje koristi kasniji datum naloga.

Stare eksplicitne alokacije ne dupliraju novu evidenciju. Uskladi veze izvoda
prenosi jednoznačne veze jednom; nejasna identifikacija traži pregled izvoda.
Poništena veza se ne aktivira samo pri čitanju. Rasknjižavanje izvoda poništava
aktivne veze i osvježava plaćanja, a novo knjiženje radi nov predlog. Uplata na
već potpuno plaćen račun ostaje neraspoređena. Korisnik bez nalozi view prava
nastavlja postojeće bankovno knjiženje bez novih predloga otvorenih stavki.

Zbirno početno stanje ima prateće veze na izvorne stavke, ne dodatna GL knjiženja.
Čuvaju se i protivstavke radi kasnijeg poništavanja. Detaljni zbir mora odgovarati
zbirnom saldu po kontu/partneru; neispravno početno stanje blokira pregled i
zatvaranje. Automatski prenos čuva razradu, raniji automatski prenos može je
preuzeti iz prethodne godine. Ručni zbir bez izvora ostaje nerazrađen.

Za deploy primijeniti `20261102120000_zatvaranje_stavki` i
`20261102123000_zatvaranja_datum_ponistavanja`, generisati Prisma i restartovati
aplikaciju. Nema novih env varijabli. `scripts/check-settlements.cjs` radi
rollback lifecycle; concurrency test traži zaseban TEST_DATABASE_URL sa _test.
