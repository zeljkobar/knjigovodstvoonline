# Arhitektura sistema

### Isknjiženja osnovnih sredstava

Jedan zapis u `os_isknjizenja` povezuje nalog i više promjena na karticama, uz opcioni KIF, ugovor i vezu na storno. Djelimični jedinstveni indeksi štite aktivnu vezu fakture i isknjiženje kartice. Server provjerava pregled ponovo unutar transakcije. Polje `os_obracuni.obuhvat` razdvaja redovni obračun od obračuna prije pojedinačnih isknjiženja. Pokrića sprečavaju ponovni obračun.

### Nasljeđivanje šema knjiženja

`scheme-catalog.ts` definiše poslovne namjene i početne vrijednosti. `seme_knjizenja` čuva razlike po planu, agenciji, firmi i ključu. Globalna oznaka `@active` uključuje primjenu za plan nakon provjera. `posting-schemes.ts` razrješava prvo izuzetak firme, zatim agenciju, globalno podešavanje i početnu vrijednost. Konto se povezuje sa firmom po šifri i važećem planu. Nalog dobija konkretne veze na konta u trenutku knjiženja.

Administratorska akcija zaključava red plana, ponavlja provjeru uloge i verzije i u istoj transakciji upisuje audit. Prenos iz druge firme u agenciji koristi samo označene razlike. Za PDV i plate učitavaju se posljednje dostupne šifre, a lokalni partneri, identifikatori, poslovni dokumenti i bankarska pravila se ne prenose. Aktivacija ostavlja ranija podešavanja dostupnim za stare periode, posebne knjige i povratak nakon pauziranja. Brisanje firme uklanja njene izuzetke, dok složeni strani ključ prati prenos firme između agencija.

`posting-template.ts` bira aktivnu šemu na datum knjige, dokumenta, obračuna ili završetka perioda. Za prikaz bez datuma koristi se početak poslovne godine. Posebni računi banke, naučena pravila i parametri pojedinačnog sredstva ostaju lokalni. Poseban nalog fakture zadržava šemu faktura. Zajednički KIF provjerava osnovice po stopi prema izvoru i knjiži prema vrsti prometa i stopi, zajedno za robu, proizvode i usluge. Kod uvoza KUF koristi iznos PDV-a po 7% i 15%, a ostatak pripada stopi 21%.

Na uvoznom računu `carinska_obaveza` određuje direktno plaćanje carini (CARINA) ili plaćanje špediteru (SPEDITER). Složeni strani ključ iz `kuf_entries` na `firma_komitent` povezuje firmu i špeditera. Unos i knjiženje provjeravaju dostupnost partnera. Pri brisanju firme računi se uklanjaju prije veza firme sa partnerima. Računi bez izbora koriste ranije pravilo za carinsku obavezu.

KUF čuva opcionu razradu na računu u `razrada_troskova` kao šifre i iznose u centima. Prvi red odgovara glavnom kontu. Validacija zbira ponavlja se pri knjiženju, a nalozi koriste konkretna konta firme. Polje `automatski_placen` razlikuje plaćanje direktno iz knjige od raspodjele izvoda. Stari računi ostaju nepromijenjeni. Oba polja se uklanjaju sa računom bez dodatnih zavisnih tabela.

### Otpis robe

Dokument otpisa ima magacin i stavke ili zbirni unos iz finansija. Stavka pamti stanje prije i poslije otpisa, poresku stopu i tretman. Zbirni dokument pamti salda i obračun iz finansija. OTP, promet zaliha, KIF redovi po stopama i audit nastaju zajedno u serijskoj transakciji. Poništavanje provjerava zaključavanja i zavisnosti, vraća prethodni lager i čuva istoriju. Prilikom trajnog brisanja firme FK veze sa otpisa uklanjaju i stavke i poreske redove.

### Popis robe

Za popis po artiklima čuvaju se magacin, stavke i snimci lagera. Za zbirni popis u periodičnom režimu čuvaju se ulazne razlike, salda i obračun u polju `zbirni`. Knjiženje ponavlja obračun, provjerava zaključavanja i u jednoj transakciji čuva POP, eventualne promjene lagera, `kif_manjkovi` po stopama i audit. Bez razlika nema naloga. Poništavanje koristi snimke, provjerava zavisnosti i čuva istoriju. Trajno brisanje firme preko `popisi_robe` kaskadno uklanja podređene stavke i poreske redove.

### Prenos robe

Robni prenos ima oba magacina i obračun po artiklu. Zbirni prenos ima samo smjer, nabavnu vrijednost i bruto iznose po stopama u polju zbirni. Pristup zbirnom prenosu provjerava prava za završni račun i naloge. Potvrda u jednoj transakciji provjerava godinu, PDV period, naknadne promete i stanje, upisuje izlaz i ulaz kada postoje artikli i knjiži PRN kada se mijenjaju finansijske vrijednosti. Ako se cijena unese na stavci prenosa, cjenovnik se ne mijenja.

Konta iz šeme na datum prenosa mogu se za robu zamijeniti kontom magacina iz polja konto_prenosa. Za poništenje se koristi sačuvani snimak, a zavisni promet ili zaključani period blokira promjenu. Poništavanje ostavlja negativne prometne stavke na istim stranama, vraća oba prethodna stanja i označava povezani nalog i prenos kao obrisane.

### Nivelacija

\`nivelacije_cijena.vrsta\` razlikuje RETAIL, WHOLESALE i FINANCIAL. Prve dvije vrste imaju magacin i stavke sa snimkom cjenovnika. Finansijska ima samo zbirne bruto promjene po stopama, bez magacina i artikala. Završni račun dozvoljava samo FINANCIAL uz prava za obračun zaliha i naloge. Nacrt i knjiženje zahtijevaju periodično razduženje. Pregled, korekcija i štampa koriste istu raspodjelu u centima.

\`price-adjustment-service.ts\` provjerava snimke i čuva izmjene u transakciji akcije. Greška prekida cijelu transakciju. Za maloprodaju i zbirnu nivelaciju NIV je odmah proknjižen. Iznosi različitog predznaka ostaju odvojeni na istim stranama. Ne nastaju računi ni promjene prijave PDV-a. Poništenje vraća prethodne cijene, dodaje suprotan vrijednosni promet za RETAIL i označava povezani nalog i dokument obrisanim. Kasniji promet, izmijenjena cijena ili zavisni obračun štite postojeće stanje.

### Kontni planovi po periodima
`kontni_planovi` sadrži uključive datume. Prvi početak i posljednji kraj su otvoreni. Administratorska akcija serijalizuje promjene rasporeda, provjerava kontinuitet i odbija pomjeranje postojećih naloga sa stavkama u drugi plan. PostgreSQL dodatno provjerava preklapanje perioda, plan i firmu konta na stavci, promjenu datuma i knjiženje naloga.

Globalna šifra je jedinstvena u planu. Ista šifra u agenciji ili firmi ima prednost nad naslijeđenom, uključujući deaktivaciju. Veze `BASE_LINK` nastaju pri prvoj upotrebi, a `AGENCY_LINK` samo za izmjene agencije. Okidači osvježavaju naslijeđena polja postojećih veza bez zamjene identifikatora i bez prepisivanja izmjena firme. Kreiranje firme preuzima aktuelne izmjene njene agencije. Kopiranje u drugi period kopira samo globalna konta.

`src/lib/chart-period.ts` razrješava datum ili početak poslovne godine. Ručni nalog mijenja izbor sa datumom, a stavke se provjeravaju pri upisu. Istorijski izvještaji koriste veze knjiženih stavki. Pravila u `preslikavanja_konta` odnose se na uređeni par planova. Za konkretnu šifru prednost ima firma, zatim agencija, zatim globalno pravilo. Pretraga prvo uzima punu šifru, zatim sintetiku i grupu. Prazan skup ciljeva u izričitom pravilu blokira automatsku zamjenu.

Dopuna `20270101150000_dopuna_analitike_cg2027` koristi pregledan spisak analitika i postojeće aktivne sintetike plana 2. Kolizije šifara ostaju netaknute. Izmjena četiri naziva PDV konta uslovljena je prvobitnim nazivom i odgovarajućim roditeljem. Kod više analitika u prelazu 1 → 2, tačno podudaranje aktivnih globalnih šifara ostaje predlog ako nema lokalne izmjene ni posebne podjele kursnih razlika. Izričita pravila i dalje imaju prednost.

Primatech i Epsilon koriste potpisani pregled sa verzijom pravila. Prenos stanja ponovo izračunava saldo i verziju raspodjele u transakciji. Različiti ciljevi jedne stavke moraju pokriti izvorni iznos do centa. Prenos između planova zahtijeva ravnotežu i potvrdu. `prenosi_otvorenih_stavki.ciljno_konto_id` povezuje novi konto sa izvornom razradom partnera. Zatvaranje i dalje kontroliše ID i iznos prvobitne stavke.

Pregled šema čita podešavanja i pokazuje gdje je potrebna provjera. `uporedne_raspodjele` čuvaju raspored za odredišnu godinu, par planova i izvornu šifru. Bilans uspjeha koristi promet bez zaključnog naloga, statistički aneks uključuje početno stanje, a bilans stanja uključuje i zaključni nalog. Izmjena iznosa ili relevantnog pravila zahtijeva ponovnu provjeru ručne raspodjele. Izvorna knjiženja ostaju sačuvana.

### Pregled izolacije po modulima

Lokalna provjera od 23.12.2026. koristi dvije agencije i tri firme. Administrator prve agencije ima pravo na dvije firme, radnik i klijent na jednu. Administrator druge agencije ima treću firmu. Odvojeno su provjereni izbor godine i pravo na dokument. Zajednički šifarnici imaju svoja pravila. Partner jedne firme može biti vidljiv u više njenih godina.

**Vrste naloga.** Prethodni probni primjer s dva vlasnika otkrivao je naziv privatne vrste u filteru druge firme. [Zajednički uslov](../src/lib/journal-type-scope.ts) dopušta sistemsku vrstu bez vlasnika, vrstu samo te agencije ili privatnu vrstu samo iz izabranih dozvoljenih firmi. Agencijska vrsta nema firmu, a privatna vrsta nema posebno upisanu agenciju. Kod šablona se prefiks traži samo u odobrenoj firmi iste agencije. Koristi se ID odgovarajuće vrste iz ciljnog konteksta.

**Zaštita u PostgreSQL-u.** [Migracija 164](../prisma/migrations/20261223210000_izolacija_firmi/migration.sql) provjerava i postojeće redove u transakciji. Neusaglašena veza zaustavlja migraciju. Ograničenja i okidači su ručni SQL. Pri promjeni modela u Prismi treba ih očuvati.

- Složeni strani ključevi povezuju agenciju s firmom u 84 tabele i godinu s firmom u 45 tabela. Brojevi se preklapaju. Dodatni ključevi povezuju dokumente iste firme, uključujući knjige, izvode, obračune i robu. Kod pojedinih veza naloga provjera se obavlja na kraju transakcije da bi raspolaganje nacrtom i uklanjanje veze mogli biti jedna cjelina.
- Aktivna dodjela firme dobija agenciju iz firme. Dodjela i prava moraju odgovarati agenciji korisnika. Prije odobrenja prenosa firme baza ponovo provjerava obje veze. Prenos firme sa vezama na privatni šifarnik prethodne agencije ili sa kontom koji koristi njeno zajedničko bankarsko pravilo se odbija. Prvo treba uskladiti te veze. Istorijske ugovorene stavke ostaju izvornoj agenciji.
- Za stavke bez sopstvenog polja firme okidači provjeravaju dokument, konto, artikal ili partnera. Za zatvaranja i prenos otvorenih stavki te raspoređivanje izvoda provjerava se firma izvornog dokumenta. Zaštićeno je i naknadno mijenjanje vlasnika šifarnika.
- Privatni partner ima firmu i njenu agenciju. Za dva lokalna partnera bez agencije dopunjena je agencija postojeće firme bez promjene firme i opsega. Pazar sada odmah upisuje obje vrijednosti. Učenje računa privatnog partnera na izvodu i brzi unos ne mijenjaju zajednički račun agencije.
- Ograničenja čuvaju ispravnost veza pri upisu. Aplikacijska uloga i dalje radi sa podacima više agencija. PostgreSQL ne filtrira rezultate prema krajnjem korisniku putem RLS-a. Pristup pri čitanju i pravo na svaku radnju provjerava backend. Svaka nova ruta mora primijeniti iste provjere.

[Provjera upisa](../scripts/check-company-constraints.cjs) ulazi u `npm run test:db`. U izdvojenoj bazi 34 neispravna upisa odbijena su uz provjeru SQL stanja. Test briše probnu firmu i provjerava opstanak tuđih i zajedničkih vrsta, a zatim poništava transakciju.

| Modul | Šta je provjereno | Ishod |
|---|---|---|
| Firme, sesija, korisnici i dodjele | Izbor firme i godine, istekla, buduća i ukinuta dodjela, neaktivna firma, prava radnika i klijenta. Za 19 modula provjeren je pregled dodijeljene firme i odbijanje osam radnji izvan dozvoljenih firmi. | Prošlo |
| Poslovne jedinice i partneri | Administratorski prikaz po firmi, odbijanje radnika, pretraga partnera i odvojena podešavanja agencija. | Prošlo |
| Nalozi, početna stanja, kartice, dnevnik i bruto bilans | Lista, detalj i štampa naloga, sadržaj PDF-a, ograničenja izvoza, razrada i zatvaranje stavki. | Prošlo, uključujući privatne vrste naloga. |
| KIF i KUF | Pregledi knjiga, sadržaj deset XLSX fajlova za tri firme i dvije godine, tekst oba PDF-a. | Prošlo |
| PDV i IOPPD | Iznosi u pet PDV XML fajlova, odbijen izvoz bez važeće firme, periodi, prava i obračun plata. | Prošlo u aplikaciji. XSD posebno provjeren lokalnim alatom xmllint. |
| Izvodi i virmani | Brojevi izvoda na listi, prikaz naloga izvoda, izbor firme za IMAP, primalac virmana i brisanje probnog nacrta samo u dozvoljenoj firmi. | Prošlo |
| Plate, zaposleni i ugovori | Imena zaposlenih na prikazu, obračuni i prenos plata, prava, radna mjesta i ugovori. | Prošlo |
| Blagajna i putni nalozi | Računanje, izmjene, ovlašćenja, štampa i knjiženje putnih naloga u postojećim integracionim testovima. | Prošlo za putne naloge |
| Robno, fakture i zalihe | Magacini agencije i klijenta, kalkulacije, povrat dobavljaču, fakture, avansi i storno. | Prošlo |
| Osnovna sredstva | Lista i detalj sredstva, prava knjiženja, obračuni i poreska amortizacija. | Prošlo |
| Završni račun i porez na dobit | Odvojena arhiva, šabloni agencije, odbijen XML za pogrešnu firmu ili godinu, provjere obračuna i izvoza poreza. | Prošlo |
| Dokumentacija | Pristup originalima i pošiljaocu, zabrana pripreme i obrade u tuđem kontekstu, povezivanje s KUF-om. | Prošlo lokalno |
| POS, fiskalni portal i dostava | Izbor firme, prava portala i istek dodjele, izvoz prometa, 16 provjera sadržaja i zabrane čitanja probnih priloga po portalu, firmi i godini. | Prošlo lokalno |
| SEP, IRMS, pazar i pošta | Odbijanje neusklađenih firmi prije preuzimanja prijava, kartica, priloga i podataka o uređajima. Testovi odvajanja mail naloga i obrade dokumenata. | Prošlo bez živih servisa |
| Rokovi, upozorenja, statistika i pretplate | Zasebne provjere dodjela, prava, ograničenja upisa i obnove pristupa u otvorenoj sesiji. | Prošlo |

**Ponovljivost.** [Test izolacije](../scripts/check-tenant-isolation.cjs) uključuje [provjere po modulima](../tests/helpers/company-modules.cjs). Koristiti svježu lokalnu migriranu bazu sa oznakom `_test` u `DATABASE_URL` i `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT=false`. Pokrenuti `node scripts/check-tenant-isolation.cjs`. U redovnom prolazu pregleda se HTML namijenjen PDF-u. Sa `TEST_SCOPE_PDF=true` lokalni Chromium generiše tri PDF-a, a PDF.js provjerava njihov tekst. Probni podaci poništavaju se na kraju transakcije. Pozvane su serverske funkcije stranica i ruta uz testne sesije. Nije izvršen svaki tok kroz interfejs svih 320 stranica i 51 rute. Nije bilo komunikacije sa stvarnim sistemima za fiskalizaciju, banke, IRMS, SEP, poštu i OneDrive.

**Provjera u Chromiumu.** [Skripta za preglednik](../scripts/check-company-browser.cjs) traži praznu lokalnu migriranu bazu čiji je naziv oblika `scope_test_browser_1` i čija je adresa u `TEST_DATABASE_URL`. Za svaki prolaz koristiti novu probnu bazu i ukloniti je poslije testa. Za razgovor sa zasebnim Next serverom potrebni su potvrđeni upisi. Skripta koristi privremenu kopiju koda bez lokalnih tajni, ograničenu ulogu kada je navedena u konekciji i Chromium iz Puppeteera.

- `node scripts/check-company-browser.cjs` prijavljuje administratora agencije, radnika i klijenta. Provjerava promjenu firme, vrste naloga u tri prikaza, sadržaj 18 dokumenata za dvije firme (PDF, XLSX, XML), 12 provjera priloga sa dva portala, pretragu partnera, ukidanje pristupa i odbijanje zahtjeva za pogrešnu firmu kod IRMS-a, SEP-a, IMAP-a, pazara i godišnjeg XML-a. Probni prilozi imaju kontrolisani sadržaj i ne šalju se.
- Opcija `--pages` dodaje pregled putanja agencije i klijenta bez dinamičkih segmenata. `--pages-only` radi samo taj dio. Preglednik u prijavljenoj sesiji traži HTML stranica u grupama, prati preusmjeravanja i provjerava status odgovora i oznake probnih podataka druge agencije. Za klijenta dodatno provjerava i drugu firmu iste agencije. Svaka grupa ima novu sesiju. Provjera ne potvrđuje svaku interakciju, niti da je svaka putanja dostupna bez preusmjeravanja.

**Veze u bazi.** `node --env-file=.env --env-file-if-exists=.env.local scripts/check-company-relations.mjs` koristi lokalnu aplikacijsku ulogu i transakciju samo za čitanje. [Skripta](../scripts/check-company-relations.mjs) je poslije migracije 164 u lokalnoj bazi izvršila 302 provjere bez neslaganja. Obuhvaćeno je 98 tabela sa `firma_id` i upoređene su veze kod 12 modela stavki bez te kolone. Ispisuju se samo brojevi i nazivi veza. Kontrola provjerava usklađenost postojećih podataka. Ovlašćenja se testiraju posebno.

### Bezbjednosna obavještenja vlasnika

Migracija 163 dodaje `admin_obavjestenja`. Upozorenja se bilježe za vlasnika platforme u produkciji i u razvojnom režimu uz lokalnu bazu. Produkcija koristi samo `PLATFORM_ADMIN_ID`. Ista transakcija upisuje audit događaj i red za obavještenje. Aplikacijska uloga može čitati i dodavati redove i ažurirati samo stanje isporuke, broj pokušaja i vremena slanja. Red sadrži vezu na audit i za slanje koristi otisak adrese primaoca. Promjena adrese ne preusmjerava ranije poruke. Red nema podatke firme ni agencije.

- Nakon uspješne 2FA prijave aplikacija obilježava preglednik na 90 dana. Nedostatak oznake ili promjena IP adrese ili preglednika pokreće upozorenje. Oznaka ne daje pristup i ne preskače 2FA. Prijava rezervnim kodom dobija jedno upozorenje o upotrebi koda.
- Tri uzastopne greške lozinke ili drugog faktora unutar 15 minuta pokreću jedno upozorenje. Za isti nalog i primaoca šalje se najviše jedno takvo upozorenje u 15 minuta.
- Ostali povodi su upotreba rezervnog koda, promjena lozinke, prihvaćen zahtjev za backup ili deploy i uspješno kreiranje ili zamjena API ključa. Tekst poruke izostavlja tajne i podatke firmi.

Podrazumijevan je pregled u panelu bez slanja. Za slanje postaviti `ADMIN_SECURITY_EMAIL_MODE=smtp`, jednu adresu u `ADMIN_SECURITY_EMAIL` i ispravna SMTP podešavanja u privatno okruženje servisa ili lokalnu `.env.local`. Potom ponovo pokrenuti servis. Adresa se ne preuzima iz profila. Raniji pregledi ostaju samo za pregled. Servis zahtijeva TLS. Ne pokreće se pri gradnji ni u produkciji uz `PORTAL_BACKGROUND_DISABLED=true`. U razvojnom režimu može raditi nezavisno od ostalih pozadinskih poslova. Nakon prolazne greške ponavlja slanje poslije 1, 5, 15, 60 i 180 minuta. Odbijena SMTP prijava pauzira slanje do ispravke `SMTP_USER` i `SMTP_PASS` i ponovnog pokretanja servera. Prijem na SMTP serveru i dostavu u sanduče provjeriti odvojeno. Na stranici `/admin/bezbjednost` vlasnik vidi posljednjih deset poruka i status nakon osvježavanja.

### Lokalna prava baze i potvrda administratorskih radnji

Na razvojnom računaru `DATABASE_URL` u `.env` koristi `knjigovodstvo_app`. Aplikacijska uloga nema članstva, vlasništvo, pravo kreiranja šeme ili trajnih tabela, administriranja uloga, uređivanja okidača, pražnjenja tabela ni pristupa istoriji migracija. Ima pravo rada sa poslovnim tabelama u šemi public. Brisanje korisnika i agencija je uskraćeno. Izmjena audita je ograničena na kolonu agencije radi prenosa firme. Fizičko brisanje stavki audita firme potrebno je za postojeće trajno brisanje firme. Migracija 162 dodatno sprečava izmjene i brisanje događaja iz modula `auth` i `admin.*` bez firme.

**Lokalne migracije.** Za ovu konfiguraciju pokrenuti `npm run db:migrate:local` iz korijena projekta. [Skripta](../scripts/db-migrate-local.mjs) provjerava lokalnu adresu i ciljnu bazu, čita izdvojenu vlasničku konekciju iz `~/.config/knjigovodstvoonline/migrations.env` (0600), pokreće Prisma migrate deploy, primjenjuje [prava](../scripts/db-runtime-grants.sql) i generiše klijent. Poslije migracije restartovati razvojni server i pokrenuti `npm run db:check-runtime`. Nova tabela ne dobija prava automatski mimo tog postupka. Buduće sekvence i tabele s posebnim režimom zahtijevaju zasebnu procjenu. Za svježu testnu bazu migracije i pripremu testnog admina obavlja vlasnička uloga.

Za ovu bazu lokalne konekcije kroz socket i loopback koriste SCRAM-SHA-256. Nova uloga je ograničena na ovu bazu. Kopija prethodnog pg_hba.conf čuva se van projekta u direktorijumu konfiguracije migracija. Ostale baze na instanci imaju svoja ranija pravila, uključujući trust. Ovo je razvojna podjela PostgreSQL prava. Aplikacija i operater lokalno koriste isti nalog operativnog sistema. Za produkciju su potrebni zaseban sistemski nalog aplikacije bez čitanja migracionih tajni, zaseban vlasnik šeme sa ograničenim ovlašćenjima i provjera svih pravila prijave na instanci. Lokalna skripta ne mijenja produkcijske uloge.

**Potvrda.** [Serverska provjera](../src/lib/admin-confirmation.ts) nakon provjere uloge zaključava korisnika i ponovo provjerava važeću sesiju, ID vlasnika i aktivni faktor. Prihvata samo svjež kod iz aplikacije Authenticator. Rezervni kod ostaje za oporavak pristupa. Ograničenje od pet pokušaja u 15 minuta zajedničko je s prijavom i upravljanjem 2FA. Kod i audit se potvrđuju u jednoj transakciji prije radnje. Sljedeća radnja zahtijeva novi kod čak i kad je servis poslije potvrde nedostupan. U događaj potvrde ulazi naziv radnje, bez koda i drugih polja obrasca. Ishod same radnje evidentira se odvojeno.

Obuhvaćeni su pokretanje ručnog backupa i deploya, kreiranje i promjena statusa agencija, administratorske pozivnice i statusi, masovni uvoz partnera, katalog i potvrde pretplata, prenos firmi, fiskalni pristup, API ključevi, sertifikati, POS, promjene fiskalnog identiteta, uređaja i režima rada. Pregled i osvježavanje statusa te pregled pretplate prije potvrde ostaju dostupni bez dodatnog koda. Stvarne produkcijske poslove lokalna aplikacija ne pokreće.

### Jedini administrator platforme i izolacija firmi

Migracija `20261223180000_jedini_admin_platforme` uvodi parcijalni jedinstveni indeks na ulogu `admin` za sve zapise, uključujući obrisane. Za postojeći nalog traži se aktivna 2FA i aktivan korisnik bez agencije. Migracija se prekida ako postoje suprotni podaci. Prazna baza može ostati bez admina do kontrolisane inicijalizacije koju radi vlasnik tabele. Poslije inicijalizacije okidači čuvaju identitet, ulogu i aktivni faktor. Brisanje, deaktiviranje, promjena ID-a, korisničkog imena, e-maila, agencije, dodjela uloge drugom nalogu i pražnjenje tabela identiteta su zabranjeni. Demo skripta traži zasebnu `DEMO_SEED_PASSWORD` za nove demo korisnike i ne kreira admina.

Server zahtijeva `PLATFORM_ADMIN_ID`. U razvoju se bez te postavke koristi postojeći `LOCAL_2FA_ADMIN_ID`. Provjera važi za prijavu, potvrdu i čitanje sesije. Bez podudaranja i aktivnog faktora nema pristupa. Svaka nova prijava traži kod. Promjena lozinke i zamjena rezervnih kodova traže trenutnu lozinku i svjež TOTP ili jednokratni rezervni kod. Za odjavu jedne ili svih drugih sesija vlasnik potvrđuje radnju novim kodom iz aplikacije Authenticator. Promjena opoziva prethodne sesije i izdaje novu. Lozinka i kodovi ne ulaze u audit. Okidači ne mogu utvrditi ko kontroliše privilegovani pristup serveru ili bazi.

**Prije objave** provjeriti ID na ciljnoj bazi i pripremiti aktivnu 2FA prije migracije 161. Pripremiti odvojenu zaštićenu kopiju ključa za 2FA, rezervne kodove kod vlasnika i kontrolisani postupak oporavka. Za promjenu telefona prenijeti Authenticator prije uklanjanja starog uređaja. Interfejs ne uklanja niti zamjenjuje faktor platforme. Prije prelaska probati prijavu i oporavak u izdvojenom okruženju. Za aplikaciju koristiti ograničenu baznu ulogu odvojenu od vlasnika šeme i migracija. Lokalno je razdvajanje sprovedeno uz migraciju 162.

**Izbor firme.** `readWorkContext` koristi sesiju i provjerava aktivnu firmu iz iste agencije. Radnik i klijent moraju imati važeću dodjelu na poslovni datum u Podgorici. Zadati ID godine mora pripadati firmi. Neispravan kontekst vraća prazan izbor. Svaki modul i dalje posebno provjerava radnju, pravo i pripadnost zapisa. Za originale dokumenata dodatno se filtrira dodjela firme, a za klijenta i pošiljalac. KIF/KUF XLSX i PDV/IOPPD XML označeni su kao privatni bez keširanja.

**Provjere.** `scripts/check-tenant-isolation.cjs` pokreće stvarne funkcije i odabrane rute uz testne sesije na PostgreSQL-u. Koristi dvije agencije, tri firme, odvojene godine i poništavanje transakcije. Provjerava partnere, preuzimanje originala, izvještaje, KIF/KUF, PDV, IOPPD, kontekste SEP, IRMS i IMAP, ukidanje prava i neaktivnu firmu. Za `npm run test:db` koristiti svježu lokalnu migriranu bazu sa oznakom `_test` u `TEST_DATABASE_URL`. Osnovni podaci nemaju ugovore pa za taj proces postaviti `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT=false`. Aktivne kontrole pretplate imaju zasebne provjere u skriptama `check-accounting-read-only`, `check-subscription-access` i `check-subscription-modules`.

Zbirna kontrola 23.12.2026. bez izmjene lokalnih podataka nije pokazala neslaganja kod popunjenih direktnih veza agencije i firme u 92 tabele, firme i godine u 45 tabela, aktivnih dodjela firmama i dozvoljenih prava prema agenciji korisnika. Brojevi su obuhvat veza i mogu uključivati iste tabele. Ova provjera ne pokriva svaku posrednu vezu ili stvarni udaljeni servis.

### Dvofaktorska prijava

Stranici `/admin/bezbjednost` u produkciji i lokalno pristupa samo administrator platforme bez agencije koji odgovara podešenom ID-u vlasnika i ima aktivnu 2FA. Dobrovoljno uključivanje na `/agencija/podesavanja/bezbjednost` dostupno je administratorima aktivnih agencija samo u razvojnom režimu uz lokalnu bazu. Stranice i akcije provjeravaju ulogu i identitet iz sesije. Zaštita naloga dostupna je i u režimu „Samo pregled“. Zaseban `TOTP_ENCRYPTION_KEY` sadrži 32 nasumična bajta u heksadecimalnom zapisu, izvan baze i repozitorijuma. Ključ treba čuvati uz odvojene zaštićene kopije konfiguracije. Uklanjanje oznake pilota ne preskače provjeru već aktivnog faktora. Prije eventualnog prenosa naloga ili promjene uloge urediti njegov drugi faktor.

Za administratora agencije lozinka pokreće desetominutnu pripremu vezanu za trenutnu sesiju. QR se generiše lokalno. Tajna se šifruje pomoću AES-256-GCM sa identifikatorom korisnika kao dodatnim autentifikovanim podatkom. Potvrda TOTP koda aktivira zaštitu i prikazuje deset jednokratnih kodova, čiji se sažeci čuvaju u bazi. Promjene zaštite zamjenjuju sesiju i odjavljuju ostale uređaje.

Za aktivan faktor poslije lozinke slijedi petominutna provjera na `/potvrda-prijave`, osim za preglednik koji administrator agencije izričito zapamti do 30 dana. Prije potvrde nema poslovne sesije. Pokušaji su ograničeni na pet tokom 15 minuta po nalogu, uključujući nove zahtjeve za prijavu. TOTP korak mora biti noviji od prethodno prihvaćenog. Zaključavanje korisnika serijalizuje potvrde. Prijava rezervnim kodom opoziva ostale sesije i povjerenje. Za zamjenu kodova ili isključivanje zaštite agencijskog naloga traže se lozinka i novi TOTP ili dodatni rezervni kod. Ako je telefon izgubljen, potrebno je sačuvati barem dva rezervna koda za prijavu i promjenu zaštite.

Migracije 159 i 160 vezuju faktor za korisnika i njegovu agenciju. Platformski faktor ima prazno polje agencije. Zahtjevi i pouzdani uređaji pripadaju faktoru. Drugi korak pod zaključavanjem ponovo provjerava identitet, ulogu, agenciju i rok. Promjena statusa agencije briše nedovršene aktivacije i prijave i opoziva povjerenje samo za tu agenciju. Audit njene prijave nosi oznaku agencije. Promjena identiteta opoziva povjerenje i nedovršene zahtjeve, ali zadržava aktivan faktor. Test `scripts/check-two-factor.cjs` koristi zasebnu lokalnu bazu sa oznakom _test.

### Prijava i pozivnice (23.12.2026.)

Kolačić `sso_session` nosi nasumičnu vrijednost. Baza čuva HMAC sažetak, vezu na korisnika i apsolutni rok od osam sati. Provjera čita važeću sesiju i status naloga i agencije. Prava i izbor firme provjeravaju se zasebno. Odjava uklanja samo odgovarajuću sesiju. Istečene sesije se uklanjaju pri narednoj uspješnoj prijavi.

Migracija `20261223161500_zastita_pristupa` dodaje okidače za opoziv sesija i otvorenih pozivnica pri promjeni lozinke, identiteta, uloge, agencije ili statusa korisnika i pri promjeni statusa agencije. Nema veze sa pojedinačnom firmom. Obnova i korišćenje pozivnice zaključavaju aktivnu agenciju pa korisnika. Samo posljednja pozivnica može promijeniti lozinku. Provjera roka i jednokratne upotrebe, izmjena lozinke i audit su u istoj transakciji. Ponovno slanje poništava stari link i ako isporuka novog naknadno ne uspije. Tada treba poslati novu pozivnicu.

Brojači prijave u PostgreSQL-u koriste zasebne sažetke korisničkog imena i IP adrese. Prije bcrypt provjere rezerviše se pokušaj u prozoru od 15 minuta, do 5 po imenu i 30 po adresi. Uspjeh briše brojač imena i oslobađa vlastito mjesto za adresu. Ako nedostaje valjana IP adresa, koristi se zajednički brojač. Ulazni proxy mora prepisati X-Real-IP stvarnom adresom klijenta ili ukloniti to zaglavlje i postaviti stvarnu adresu na kraj X-Forwarded-For. Aplikacija ne smije biti izložena mimo proxyja. Za /postavi-lozinku izostaviti parametre upita iz pristupnih logova. Politika strict-origin sprečava slanje putanje i tokena u Referer zaglavlju i zadržava Origin za slanje forme bez JavaScripta.

Pri objavi primijeniti migraciju, regenerisati Prisma klijent i zamijeniti sve instance aplikacije bez paralelnog rada sa starim formatom sesija. Sve instance koriste isti SESSION_SECRET. Stari kolačići zahtijevaju novu prijavu. Poslije vraćanja kopije baze opozvati obnovljene sesije prije ponovnog otvaranja pristupa. Test `scripts/check-access-security.cjs` koristi zasebnu lokalnu bazu sa oznakom _test i upisuje sintetičke podatke.

### Katalog uputstava i ovlašćenja (22.12.2026.)

Javni katalog ima 55 završenih uputstava, UP-001 do UP-049 i UP-054 do UP-059.
Javna ruta odbija privatne oznake i stvarne putanje unutar `upustva/admin/`.
Ne izlagati direktorijum `upustva/` preko statičkog web servera.

Na `/uputstva-administratora` i podruti `fajl` zasebno se provjerava trenutna
uloga. `admin` može otvoriti UP-050, UP-051, UP-052, UP-053 i UP-060.
`admin_agencije` vidi samo UP-052 i UP-053. Filter u `admin-guides.ts` traži
podudaranje oznake, statusa, pristupa i imena datoteke. `admin-guide-file.ts`
provjerava sesiju i stvarnu putanju i šalje privatne fajlove uz `private, no-store`.
Stara adresa `/admin/pretplate/uputstvo` i dalje služi samo UP-051 platformi.
Nova izdanja moraju imati usklađene oznake u katalogu, pravila pristupa, evidenciju,
HTML i PDF i provjeru kroz `tests/user-guides.test.cjs`.

### Javni centar za pomoć (19.12.2026.)

`/pomoc` koristi `user-guides.ts` i lokalni `upustva/plan/evidencija.json`.
Prikazuju se samo završena uputstva sa putanjom PDF-a. Javna dokumentacija
sadrži demonstracione podatke; nema pristupa poslovnim dokumentima.
`/pomoc/[oznaka]/fajl` bira samo allowlisted HTML/PDF preko oznake, provjerava
realpath unutar `upustva/` i postavlja nosniff. HTML ima sandbox CSP i prikazuje
se u sandbox iframe-u bez skripti i formi. Next output file tracing uključuje
HTML/PDF datoteke; JSON evidencija ulazi kroz import. `/pomoc/povratak` koristi
postojeći resolver početnog prostora i relativni redirect, ili prijavu za gosta.


### Fiskalni identitet kupca — lokalna dopuna 18.12.2026.

`fiscal-buyer.ts` je zajednička izlazna granica za fakture/avanse i POS,
uključujući retry. Domaći PIB/JMBG: Tin; strani PDV broj: Vat; drugi strani
poreski broj: Tax. Koristi `pdv_broj`, `foreign_tax_number`, odnosno postojeći
`pib`. Prepoznatljiv VAT prefiks/format u legacy polju nije isto što i samo
`is_foreign`; običan strani poreski broj se ne pretvara u VAT. Sintaksno
prepoznavanje ne potvrđuje važenje broja ili registraciju u VIES-u.

Država se uzima iz `country_code`, pa `country_name`, pa poznatog stranog
teksta `drzava`; alpha-2 se prevodi u alpha-3. Stari tekstualni default Crna
Gora ne nadjačava eksplicitnu stranu šifru. Kada eksplicitne države nema,
prepoznatljiv VAT prefiks može dati državu. Eksplicitni konflikt, nepoznata
država, nedostajući ino identifikator ili neispravan format daju jasne
`BUYER_COUNTRY_*` / `BUYER_ID_*` greške bez create/slanja računa. Domaći
anonimni POS ostaje bez Buyer elementa. Ne mijenjaju se stvarni partner,
lokalni istorijski snapshot, iznosi, PDV obračun, prava niti tenant scope.

Prije ponovnog slanja ReadyForFiscalization/FiscalizationFailed dokumenta
provjeravaju se tri polja već sačuvanog udaljenog kupca. Ako se razlikuju od
očekivanog mapiranja, `FISCAL_BUYER_SNAPSHOT_MISMATCH` zaustavlja slanje uz
postojeći audit greške. Ne kreira se zamjena i ne mijenja se stari API ID.
Pending/već uspješni odgovori ostaju u postojećem toku provjere/oporavka;
storno preuzima istorijskog kupca originala u Fiscal API-ju. Promjena partnera
ne smije retroaktivno mijenjati prihvaćen račun.

Za raniji odbijeni nacrt prvo provjeriti lokalne pokušaje, sve povezane API
ID-jeve i XML arhivu/odgovore. Tek zasebno odobren podržani postupak može
riješiti stari nacrt; ne mijenjati bazu ručno, ne brisati fiskalne dokumente,
ne oslobađati idempotency vezu niti automatski ponavljati slanje. Ova dopuna
nema migraciju i nije produkcioni deployment.

> Sažetak iz [`PROJEKAT_PLAN.md`](../PROJEKAT_PLAN.md) i
> [`zadaci/00_MASTER_SPEC_Racunovodstveni_Program_AZURIRAN_KIF_KUF.md`](../zadaci/00_MASTER_SPEC_Racunovodstveni_Program_AZURIRAN_KIF_KUF.md).
> Implementacioni status ciljano usklađen 2026-08-31.

### Agencijski prikaz globalnih partnera (2026-11-18)

`agencija_komitent_izmjene` veže agenciju i kanonskog GLOBAL komitenta, sa jedinstvenim
parom, punim prikaznim podacima i optimističkom revizijom. Poslovni FK ostaje na
`komitenti.id`; ne kreira se duplikat partnera i ne prepisuju se drugi tenant-i.
Save koristi raw Prisma transakciju, scope/dodjelu/prava, row lock i audit.

`agency-partner-client.ts` proširuje samo Prisma čitanja. Prema validiranoj sesiji
ili eksplicitnom `withPartnerAgency` kontekstu dodaje jednu scoped relaciju u isti
upit i projektuje izabrana polja direktnih/nested partnera. Efektivni WHERE koristi
izmjenu te agencije, ili globalni red kada ona ne postoji. ID, stvarno vlasništvo,
status i JSON snapshoti dokumenata ostaju izvorni. Prikazni scope u pretrazi/UI-ju
je AGENCY za prilagođeni globalni red. Platformski admin i `rawPrisma` čitaju
kanonske podatke. Pozadinski MAPR i bankovni tokovi koriste AsyncLocalStorage.run,
bez dijeljenja konteksta paralelnih poslova. Nema keširanja izmjena među zahtjevima.
Tabela nema firma_id ili firmine podređene FK; purge jedne firme je čuva za ostale
firme iste agencije. Regresija `check-agency-partner-overrides.cjs` potvrđuje to
stvarnim purge-om testne firme unutar rollback transakcije.

## Tehnološki stek

Ugovori o radu koriste `employment-contract-readiness.ts` za precizne nedostajuće
podatke zaposlenog/firme. Serverski pregled šalje samo imena polja i opcije
zaposlenih klijentskom obrascu; isti helper blokira čuvanje nepotpunog nacrta.
Promjena izbora odmah prikazuje spisak i linkove, bez upisa poslovnih podataka.
- **Frontend/Backend:** Next.js 15 (App Router, server komponente, server
  actions) + React 19, TypeScript.
- **ORM:** Prisma 6. **Baza:** PostgreSQL.
- **Auth:** sesije + bcrypt (`src/lib/auth.ts`, `session.ts`).
- **Mejl:** nodemailer. **Excel:** xlsx. **PDF čitanje:** pdfjs-dist.
- Fiskalizacija ide preko zasebnog Summa Fiscal API-ja; ovaj sajt koristi samo
  serverske klijente i ne implementira PU XML/potpis u Next.js aplikaciji.
- Za postojeći OFFICE račun sa nepoznatim ishodom provjera čita isti udaljeni
  dokument. Poziv `POST /api/v1/fiscal/invoices/{id}/check-fiscalization` može
  obnoviti sačuvani JIKR. Ne šalje račun Poreskoj upravi. Samo provjereni prekid
  TLS veze prije slanja redovnog bankovnog računa omogućava novi pokušaj.
  Korisnik posebno potvrđuje ponavljanje. API provjerava identitet razmjene
  pod zaključavanjem prije slanja. Broj, vrijeme izdavanja, IKOF, sadržaj
  računa i ključ za kreiranje ostaju isti. Nejasan ishod blokira novo slanje.
- SEP preuzimanje je nezavisno od fiskalizacije: `/agencija/podesavanja/sep` podešava lični
  sertifikat, a `/agencija/racuni/sep` preuzima Excel. Servis koristi lični
  sertifikat administratora agencije, direktni mTLS prema `sep.tax.gov.me` i
  privremene sesije samo u memoriji. Vraća Excel bez arhiviranja računa/JSON-a.
  `SEP_ENCRYPTION_KEY` šifruje PFX, lozinku i JMBG u `agencija_sep_sertifikati`,
  sa AAD scope-om agencije i korisnika. Pri deployu sačuvati i obezbijediti ključ
  nezavisno od baze; njegova zamjena zahtijeva ponovni upload ili re-enkripciju.

### Uvoz početnog stanja iz drugih programa

`/agencija/nalozi/pocetno-stanje/uvoz` dijeli izbor programa, pregled i
povezivanje konta/partnera. Primatech čita izvorni početni nalog; opcioni
zbirni partneri služe samo za PIB, a zaključni list za kontrolu. Epsilon
formira stavke iz izabranih C/D početnih ili I/J završnih salda; zbirni
partneri zamjenjuju saldo izvornog konta uz kontrolu zbira. Epsilon I.D.
nije PIB; datum/firma se potvrđuju jer ih dati format ne sadrži.

`opening-import.ts` ponavlja DB pristup, prava view/create, godinu/PDV i
ispravnost veza. HMAC pregled čuva izvorne stavke i hash fajlova, vezan za
korisnika/agenciju/firmu/godinu na 30 minuta. Company/year/advisory lock
sprečava drugi početni nalog. Nalog DRAFT, stavke, BASE_LINK i audit su
jedna transakcija. Nema nove tabele/migracije. Knjiženje je odvojeno;
ne kreiraju se KIF/KUF/PDV niti istorijska razrada starih računa.

### Ručni nalog izvoda

`bank_statements.journal_mode` razlikuje AUTO i MANUAL. Novi editor
`/agencija/izvodi/[id]/nalog` koristi postojeće JournalEntryForm/JournalLinesEditor
komponente i stvarne stavke vezanog naloga, bez upisa pri GET-u. Save čuva isti
nalog/broj ili pravi prvi nacrt i prebacuje source u MANUAL. Sve izvorne
stavke/zaglavlje ostaju. Parser greške postaju upozorenja; AUTO save/rules i
zastarjeli obrasci ne mogu prepisati korisnički nalog.

`bank-manual-journal.ts` koristi zajednički lifecycle lock redoslijed i prava
oba modula, DB scope, vlasništvo/zavisnosti, godinu/PDV i optimistic revizije
source/naloga. DRAFT smije biti neizbalansiran; post provjerava stvarne redove,
analitiku/jedinicu i pozitivan balans u centima, bez regeneracije. Direktni i
grupni post delegiraju istom servisu. Reopen zadržava mode i nalog. Postojeće
alokacije provjeravaju se prema neto kontu/partneru/smjeru/iznosu ili eksplicitno
uklanjaju sa auditom. Payment statusi se osvježavaju atomski. Grupna zamjena
konta kod MANUAL mijenja samo ledger, uz istu provjeru zadržanih alokacija.

Migracija `20261101120000_bank_manual_journal` dodaje postojeću kolonu sa
AUTO defaultom i CHECK AUTO/MANUAL. Nema novog FK/tabele; company purge
zadržava redoslijed. UI čuva vrijednosti nakon odbijenog Save-a i blokira
post dok su prikazane izmjene nesnimljene. Fokus/pretraga bez promjene ne
aktiviraju dirty stanje, a neupotrijebljen red samo sa opisom preskače se
pri parsiranju. Istovremeni Save/Post testiran je
u zasebnoj bazi, lifecycle pod rollback-om, a cijeli browser tok na privremenoj
firmi. Stvarni korisnički nalog nije automatski korigovan niti knjižen.

### Stari izvod uz DRAFT nalog

`bank-statement-lifecycle.ts` podržava istorijski par source POSTED / njegov
nalog DRAFT. `syncLegacyBankStatementDraft` poziva se tek poslije lockova,
ownership/dependency, prava, godine/PDV i version provjera u transakciji Save-a
ili primjene pravila; koristi ga i eksplicitni reopen/sync tok. Čisti stare
posted oznake, vraća izvod u NEEDS_REVIEW i osvježava payment statuse uz atomski
audit. Datum originalnog vraćanja u nacrt, ID/broj i izvorne/nalog stavke ostaju.
UI čita stvarni DRAFT status bez upisa i ne prikazuje Proknjižen. Save može dati
READY u AUTO režimu tek nakon zajedničke matematičke kontrole; ponovno AUTO
knjiženje gradi isti nalog. MANUAL režim provjerava i knjiži stvarni ledger. Preview koristi banku iz zaglavlja i posebno zbira kontra redove.

### Browser pomoćnik za IRMS i CBCG

IOPPD lokalna integracija koristi isti transport nacrta kroz `IrmsDraftCodec` u
`irms-vat-client.ts`; PDV podrazumijevani codec ostaje v6. IOPPD servis okuplja
iste mjesečne obračune kao izvoz i koristi `buildIoppdXml`. Ograničeni XML parser
dozvoljava samo strukturu izvoza, bez DTD-a/eksternih entiteta; JMB ostaje tekst,
Unos uvijek niz. Vraćena šema mora zadržati iste podatke, inače se ne čuva.
IOPPD provjerava Plate export+update, IRMS view, firm/year/cert i fingerprint
XML-a i revizija obračuna. Audit namjere ide prije uzimanja user/year/calculation
lockova; završni audit je u istom SQL tx. Ne mijenja obračune/status podnošenja.
Stvarni format/čuvanje IOPPD-a još nijesu potvrđeni zbog IRMS nedostupnosti i
nedostatka gotovog obračuna. Prije stvarne upotrebe provjeriti šemu i po potrebi
uskladiti adapter; runtime odbija nepoznate strukture/registre/različite podatke.

Direktni PDV prenos: `pdv-xml.ts` je zajednički builder izvoza/serverskog prenosa.
`irms-vat-client.ts` dopušta samo normal/create, data-entry, schema validation,
PUT save i read-back. Nema submit/sign endpointa. Provjerava cijelu listu za
period, jednu aktivnu normal prijavu, nepodpisano stanje i v6/XML root; hash
udaljenog stanja štiti od prepisivanja promjene od pripreme. Čuva isti XML iznos.
`irms-vat.ts` ponavlja PDV/IRMS scope, export+update prava, cert reviziju i lokalni
hash prije mutacija. Godina/period/prijava i advisory lock serijalizuju naše
prenose. Audit namjere se potvrđuje prije mrežnog upisa; završni audit je uz DB
transakciju. IRMS upis nije moguće rollbackovati lokalnim SQL-om: greška/timeout
zahtijeva čitanje stanja i novu pripremu, bez automatskog ponavljanja mutacije.
Lokalni status podnošenja/knjiženja se ne mijenja. UI šalje samo sačuvani obrazac.

Pri novom uvozu municipality je samo početni predlog za opštinu, poresku opštinu
i mjesto rada. Klijentski obrazac prikazuje sva tri za provjeru/izmjenu/brisanje;
server provjerava dužine i upisuje potvrđene vrijednosti. Ne ažurira postojeće.

`workScheduleFromIrmsHours` mapira isključivo poznate sedmične sate na postojeći
raspored iz `workSchedules`, bez zaključivanja mjesečnog fonda. Mapiranje koristi
samo novi uvoz; ne postoji akcija ažuriranja rasporeda postojećih radnika.

Selektivni uvoz iz Plate poređenja koristi `payroll-irms-import.ts`: create
pravo, svježa kompletna IRMS lista, ponovna provjera identiteta/firme/godine i
jedno aktivno osiguranje po punom JMB-u. U transakciji locks godina pa firma,
ponovna provjera otvorene godine i postojeći normalizovani JMB svih radnika
(uključujući obrisane). Ručni save radnika koristi isti redoslijed lockova.
Uvoz samo kreira i atomski auditira nove; ne ažurira postojeće. Korisnik potvrđuje
ime/prezime i procenat, početak osiguranja je početni datum rada za provjeru.
Obračunski podaci zahtijevaju dopunu. Sam pregled ostaje bez upisa.

`/agencija/plate/irms-poredjenje` poredi scoped lokalne radnike i puni IRMS
registar po 13-cifrenom JMB-u, bez trajne veze ili upisa. Provjerava Plate view
i IRMS prava/kontekst prije i poslije mreže. Grupisana istorija daje prednost
aktivnom osiguranju; nejasni identifikatori/dupli lokalni JMB idu na provjeru.
Za ovaj izričito read-only pregled `readIrmsInsured({audit:false})` preskače
audit upis; podrazumijevani audit ostalih poziva ostaje uključen. Pretraga i
paginacija ostaju u React memoriji. Sedmični sati se ne porede sa mjesečnim.

`/agencija/irms/osiguranici` čita kompletni `/tp/{id}/taxpayer/{id}/employees`
registar. Lookup `/insured-persons` za obrasce nije izvor istorijskog pregleda.
Statusi hasInsurance=1/2 mapiraju se na Aktivni/Neaktivni, uz nefiltrirani Svi
radnici. DTO čuva samo kolone prikaza, sa IRMS nazivima i ID-jem zapisa osiguranja;
ne spaja se istorija prema JMB-u. Backend ponavlja scope/PIB, prava i reviziju
sertifikata nakon potpune validirane paginacije. Audit sadrži samo zbirne brojeve.
Imena i JMB nijesu u logu/URL-u/localStorage-u; lokalni filteri i paginacija
rade nad dozvoljenim DTO-om u React memoriji. Nema uvoza u Plate ili nove tabele.

`/agencija/irms/obaveze` serverski čita cijelu listu obaveza preko
`/tp/{taxpayerId}/taxpayer/{taxpayerId}/real-time-debits?dateTo=...` uz postojeću
sertifikatsku sesiju i ovlašćenje firme. Datum je obavezan, početno danas u
Europe/Podgorica. Otvaranje/Preračunaj dobavlja novi odgovor bez trajnog keša.
`irms-debts.ts` ponavlja scope/PIB, prava i cert reviziju nakon mreže, pa audit
čitanja. DTO sadrži samo prihod i četiri novčana iznosa; oni se konvertuju u
sigurne cijele cente. Greške ne prikazuju lažnu praznu ili djelimičnu listu.
Saldo se ne čuva i nema poziva za plaćanje niti knjigovodstvenih upisa.

`/agencija/irms/analiticka-kartica` prikazuje originalni PDF izvještaj za izabrani
period, bez browser portala. Isti autorizovani serverski transport šalje JSON
POST na `/tp/{taxpayerId}/reports/download-report`, sa PIB-om iz aktivne firme,
svim prihodima (-1), validiranim datumima i PDF formatom. Za knjiženja prije 2026.
period ostaje u istoj godini, kao u portalu. Podrazumijeva se aktivna godina i
današnje dospijeće u Europe/Podgorica; prazno dospijeće znači bez tog filtera.
Lokalni `/pdf` endpoint ponavlja scope/pravo export i cert reviziju nakon mreže,
upisuje audit i isporučuje provjereni PDF inline ili attachment/no-store.
Nema arhiviranja fajlova ili novih tabela.

Poreske prijave na `/agencija/irms/prijave` koriste serverski `irms-client.ts`,
odvojeno od browser ekstenzije.

Pregled ima podmeni po vrstama na `/agencija/irms/prijave/[vrsta]`; zajedničko
mapiranje `irms-categories.ts` koristi IOPPD, PR-PDV2, FI i PD, a ostale šifre
svrstava u Ostalo. Sve zadržava cijelu listu. Filter ne mijenja obim preuzimanja.

Lični šifrovani SEP sertifikat administratora agencije koristi se samo na tačnom
IRMS mTLS hostu, uz normalnu TLS provjeru.
OIDC code/PKCE S256, potvrda sertifikata, Bearer i posebni taxpayer authorization
cookie postoje samo u izolovanoj memoriji zahtjeva. Firma se bira po PIB-u iz
ovlašćenih firmi portala. Zahtjevi/odgovori su ograničeni vremenom, veličinom
i najviše 10.000 prijava; svaka strana mora odgovarati firmi, ukupnom broju i
jedinstvenim ID-jevima.

POST `/agencija/irms/prijave/preuzmi` provjerava origin, prijavu, admin ulogu,
aktivnu agenciju/firmu, očekivani firma ID i izvjestaji/view/create. Poslije mreže
ponavlja kontekst; transakcija zaključava firmu, provjerava aktivnog vlasnika
i verziju sertifikata, odbija rezultat stariji od novije sinhronizacije i radi
upsert u `irms_prijave` uz audit starih/novih prikaznih vrijednosti.
Jedinstveni ključ je agencija/firma/PIB/IRMS ID. `irms_sinhronizacije` čuva
posljednji uspješni datum i broj, uključujući potvrđenu praznu listu.
Prethodni redovi se ne brišu ako ih portal više ne vrati. Greška vraća transakciju;
stari pregled ostaje dostupan. Obje tabele su obuhvaćene company purge-om,
bez podređenih tabela; agencijski lični sertifikat ostaje sačuvan.

Pregled čita trajne podatke i sve godine bez izmjena naloga, PDV-a ili podnošenja.
Zato zaključane godine ne blokiraju osvježavanje ovog spoljnog registra.

Broj dokumenta otvara `/agencija/irms/prijave/detalji/[id]?firma_id=...`.
Pripadajući GET `/pdf` provjerava sačuvani scope, aktivni kontekst i export prava,
ponavlja IRMS prijavu i provjerava stvarni detalj prije originalnog PDF zahtjeva.
Odgovor mora biti PDF MIME i počinjati sa %PDF-, do 16 MB. Svježe provjere
sertifikata/pristupa i audit prethode inline/attachment odgovoru, sa no-store i
same-origin zaštitom. Fajl/tokeni se ne arhiviraju; greške ne mijenjaju sačuvanu listu.

Stari SUMMA_RETURNS browser prototip uklonjen je u paketu pomoćnika 1.2.2;
javna IRMS pretraga i CBCG su zadržani.

Postojeća MV3 Chrome/Edge ekstenzija `browser-extensions/irms-helper` od 1.1.0
ima zaseban CBCG protokol uz IRMS. `cbcg-browser-bridge.ts` provjerava source/
origin/request ID/račun i DTO, pa ACK-om potvrđuje prijem. Worker veže zahtjev
za pokretački tab i dokument, čuva samo privremenu session evidenciju i poslije
ACK-a zatvara kreirani tab. Alarm i otkaz čiste zahtjev; postojeći tabovi se ne
preuzimaju. Čitač koristi vidljivu CBCG Pretragu, čeka i poslije error dijaloga
i traži jednog nosioca pod odgovarajućim brojem računa. CAPTCHA potvrđuje korisnik.

`BankStatementPartnerInput` traži dostupnog komitenta preko postojećeg exactPib
API-ja. Više pogodaka zahtijeva izbor, a bez pogodaka predlaže brzi unos sa
podacima CBCG-a. Čuvanje reda ide postojećom `updateBankStatementLines` action
(na Stavkama izvoda samo jedan red; u Predlogu naloga cijela forma), sa istim
backend provjerama, verzijom i auditom. Nema nove tabele, server CAPTCHA proksija
ni čuvanja registarskog izvještaja.

### Fiskalni portali i uvoz pazara

`fiskalni_portali_firmi` ima jedan provajder po firmi i složeni FK na
agencija/firma scope. VG kredencijali šifrovani su posebnim ključem i AAD-om;
public projekcije/audit ih ne iznose. Settings su u KIF/KUF podešavanjima,
uvoz na postojećoj KifPazarForm. `vg-fiscal-client.ts` šalje samo dozvoljene
HTTPS login/list/export zahtjeve uz privremeni cookie jar/CSRF, bez browsera.
`pazar-import.ts` daje isti form DTO za VG Excel i lokalni Summa POS obračun.
Summa koristi samo POS_RECEIPT/POS_RETURN i Podgorica granice dana.

Excel se vraća browseru u memoriji uz podatke forme; nema diska, fajl arhive
ni report cache tabele. KIF zapis dobija izvor/kasu/hash tek poslije korisničke
potvrde. HMAC dokaz veže scope, period, kasu, verziju i rok; potvrda ponovo
provjerava izvor i postojeće pazare pod DB lockom. Već prenesen/knjižen Summa
POS promet blokira se, a stari POS batch prepoznaje novouvezene izvještaje.
Purge uklanja portal credentials prije firme; KIF metapodaci nemaju potomke.
`npm run fiscal-portals:key` inicijalizuje ključ bez ispisa/rotiranja postojeće
vrijednosti. Serverske rute nikada ne vraćaju kredencijale ni kolačiće browseru.

### OneDrive arhiva mail izvoda

`izvodi_arhiva_folderi` veže odredište za firmu, godinu i bankovni račun.
`mail_izvod_obrade` čuva referencu originalnog IMAP priloga i ishod arhive.
`bank-statement-archive.ts` iz Node instrumentacije traži proknjižene izvode
sa proknjiženim nalogom, ponovo preuzima isti prilog i provjerava SHA-256.
Graph upload sesija odbija prepisivanje. Na koliziji se poredi sadržaj
postojećeg fajla i bilježi provjera ako se razlikuje. Pozadinski posao
ponavlja privremene greške nezavisno od transakcije knjiženja.
Brisanje firme uklanja evidenciju i konfiguraciju iz baze, a originali
ostaju na OneDrive-u.

### SEP automatika

Konfiguracija je na `/agencija/podesavanja/sep-automatika`, dok Dashboard
`/agencija/automatski-obradjena-dokumenta` objedinjuje SEP dnevne rezultate i
AUTO_BANK_RUN audit uz filtere i ponavljanje SEP-a. Oba ekrana su administratorska;
svaki upit je scoped po agenciji, a mail rezultati dodatno po agencijskom
mail scope-u i izvodi:manage. Stare adrese preusmjeravaju.

`sep-automation.ts` pokreće server-side instrumentacija u 04:00 Europe/Podgorica,
uz opt-in postavke `sep_automatika_podesavanja` i trajni dnevni red/rezultat
`sep_automatika_obrade`. Globalni transakcioni advisory lock drži cijeli red
svih agencija, dok se poslovni upisi nezavisno potvrđuju. Firme se await-uju
redom, sa zasebnim ograničenjem trajanja; PENDING/RUNNING se oporavljaju, DONE/REVIEW
ne ponavljaju bez izričitog retry-a. Provjera aktivne lease konekcije prethodi
upisima. Nema mrežnog poziva u poslovnoj transakciji niti čuvanja Excel fajlova.

`invoice-import-service.ts` i `invoice-book-posting.ts` služe HTTP/server action
adapterima i automatici; eksplicitni `InvoiceExecution` nije browser argument.
Servis ponovo provjerava stvarnog aktivnog korisnika i scope. KIF čuva IKOF uz
parcijalni unique indeks za aktivne zapise; prije MAPR-a provjeravaju se poznati
IKOF-i i lokalni izvorni dokumenti. Legacy povezivanje zahtijeva jednoznačan
broj/kupca/datum/iznos; nejasni slučajevi prijavljuju se bez novog upisa.
Automatika završava samo svoje redove: prvi nalog je atomarno POSTED, dopuna
čuva isti nalog i ranije stavke; postojeći ručni nacrt zahtijeva intervenciju.
Konfiguracija i certifikat se ponovo provjeravaju nakon udaljenog čitanja.

Od lokalne migracije 165 privremeni neuspjeh SEP preuzimanja ostavlja PENDING
sa vremenom narednog pokušaja. Raspored koristi Europe/Podgorica i preskače
propuštene termine. AUTO_SEP_RUN čuva početak, kraj, način pokretanja, rezultat
i korak greške u istoj transakciji sa dnevnim rezultatom. Slanje upozorenja
vlasniku izabranog sertifikata poslije konačnog neuspjeha ima odvojene
pokušaje na istom dnevnom zapisu. Prekid nakon prihvatanja SMTP poruke a prije
upisa potvrde može dovesti do ponovne isporuke sa istim Message-ID.

Ručni prenos redovnih produkcionih OFFICE faktura agencijskih firmi u KIF koristi
`src/lib/office-kif.ts`. Uključuje WAITING_KIF bez naloga i ranije FINALIZED sa
NOT_REQUIRED ili ACCOUNTING_PENDING. Izbor se ponovo provjerava pod zaključavanjem.
Opcija office_bez_naloga kontroliše samo SEP automatiku za WAITING_KIF bez naloga
i ranije FINALIZED sa NOT_REQUIRED. Automatika provjerava podudaranje firme,
godine, PDV perioda, IKOF-a, broja, kupca, datuma i iznosa. Veza sa KIF redom,
poreske stavke i audit nastaju zajedno. KIF_RULES knjiži red kroz zajednički
nalog knjige. WAITING_KIF sa sopstvenim nalogom ostaje u SOURCE_DOCUMENT toku.
Rezultati/audit čuvaju brojače, IKOF reference i bezbjedne greške bez tajni ili
JSON sadržaja računa. Purge briše obrade i postavke prije KIF vrsta/firme;
agencijski administratorski sertifikat se zadržava.

### Grupna zamjena konta u postojećim nalozima

`journal-account-replacement.ts` opslužuje Nalozi → Zamjena konta. Preview čita
POSTED stavke aktivne firme/godine, tačne vrste i opcionog perioda iz jednog
RepeatableRead snimka. Nema upisa poslovnih podataka pri pregledu. HMAC dokaz
koristi postojeći SESSION_SECRET sa zasebnim purpose prefiksom; nosi korisnika,
scope/filtere, hash punog snimka, nonce i rok od 20 minuta. U browser ide DTO,
spisak svih naloga i do 250 detaljnih redova uz broj/zbir kompletnog skupa.

Potvrda ponovo provjerava kontekst/prava i snimak pod lockovima firma → godina
→ izvodi → nalozi → PDV periodi, u Serializable transakciji. Konto se mijenja
na tačnim ID-jevima stavki; interni draft/edit/post nije vidljiv drugim čitaocima.
Sve ostale poslovne vrijednosti i izvorno vrijeme knjiženja ostaju. Audit snima
stare naloge/izvode i novi konto, ID-jeve i broj promjena; nonce sprečava replay.

Bankovni journal/source redovi moraju se jednoznačno poklapati, uključujući
zbirne bankovne redove i aktivne kontra redove. Konto se sinhronizuje na tim
izvornim poljima, tako da ponovno knjiženje zadrži ispravku. Pravila/template
šeme budućeg knjiženja se ne mijenjaju. Drugi modulski izvori, zavisnosti,
zaključavanja i neispravna analitika blokiraju cijeli posao, uz razlog u pregledu.
Nema nove tabele/ključa niti dodatnih purge veza.

### Template firme za kontiranje

`agencija_knjizenje_template` čuva najviše jedan izbor po agenciji. Složeni FK
(agencija_id, firma_id) referencira istu agenciju u firmi. Samo aktivni administrator
bira aktivnu firmu, uz zaključavanje, provjeru verzije i audit. Brisanje firme uklanja
izbor; prenos firme u drugu agenciju ne prenosi taj izbor.

`posting-template.ts` razrješava živo nasljeđivanje: lokalno pravilo istog ključa
ima prednost, a nedostajuće dolazi iz aktivne template firme iste agencije. Nema
rekurzije niti kopiranja šema. KIF/KUF se uparuju po dokument tipu i šifri; konta
po šifri u ciljnom planu, nikada po ID-ju izvorne firme. Godišnje šeme koriste istu
godinu, a ako nije podešena posljednju dostupnu konfiguraciju templatea. Privatni
partneri druge firme se izostavljaju, nedostupna/deaktivirana konta blokiraju
postojeće kontrole knjiženja. Vrsta naloga mora biti dozvoljena ciljnoj firmi.

KIF/KUF ukupno konto razdvaja domaćeg i ino partnera prema `is_foreign`.
Prateći ključ `UKUPAN_IZNOS_INO` čuva samo dodatno konto u istim pravilima;
iznos se ne udvostručava, a D/P koristi glavno pravilo. Resolver nasljeđuje
prateći ključ po istim pravilima kao osnovni; čuvanje praznog lokalnog ino
konta uklanja taj lokalni override. Standardni servis knjiženja (i SEP) traži
ino konto za ino partnera, uz postojeće transakcije, prava, period i balans.
PDV tip računa i carinski KUF tok ostaju nezavisni. Nema promjene šeme baze.

Resolver koristi i serverska automatika. Read-only forme prikazuju efektivne
vrijednosti; čuvanje kreira/mijenja samo lokalna podešavanja. Lokalni identiteti
KIF/KUF vrsta i OS kategorija ne zamrzavaju šeme. Bankovni računi se ne prenose;
mapa konta/vrste naloga nasljeđuje se samo za istu banku sa jednoznačnom šemom.
Poslovni dokumenti, fiskalni/SEP/mail pristupi i obračunske/poreske postavke nijesu
template podaci. Regresija: `npm run test:posting-template-db` (stvarni PostgreSQL,
privremeni zapisi i rollback).

### Izgled po korisniku

`ThemeProvider` dobija validiranu paletu/režim iz server-renderovanog korijenskog
layouta. `ThemePicker` uz korisnika koristi native popover i mijenja samo CSS
atribute; `saveTheme` prihvata allowlist vrijednosti i upisuje isključivo nalog
iz aktivne sesije uz audit. Nema kolačića sa tuđim preferencijama niti browser
parametra korisnik_id. `themes.css` definiše boje samo za screen media, a stare
print deklaracije i fallback boje ostaju nezavisne. Ne pravi se API/poslovni
zahtjev pri svakom renderovanju kontrole; čuvanje ide samo na izbor palete/režima.
Tema nema FK veze na firmu: company purge zadržava nalog i njegove preference.

## Okruženje i baza
- PostgreSQL na `127.0.0.1:5432`, baza `knjigovodstvoonline`.
- Konekcija preko `.env` → `DATABASE_URL`. `.env` ne ide u git (postoji
  `.env.example`).
- Lokalni razvoj sa više računara koristi **SSH tunel** do serverske baze
  (npr. `ssh -L 5433:127.0.0.1:5432 ...`, pa `DATABASE_URL` na port `5433`).
- Produkcija: aplikacija na serveru koristi lokalni port `5432`.

### Odluka o zajedničkoj bazi i selektivnoj obnovi

Vlasnik je 14.11.2026. potvrdio zadržavanje jedne zajedničke baze za sve
agencije. Posebna baza po agenciji nije planirani pravac. Izolacija agencija,
firmi i poslovnih godina ostaje obavezna.

Za kasnije je obavezno planirana selektivna obnova jedne agencije
(`F-OPS-AGENCY-RESTORE`, NEXT_STEPS.md). Postojeći backup je kopija cijele
baze; selektivna obnova još nije implementirana. Planirani tok prvo vraća
kopiju u privremenu izolovanu bazu, a zatim nakon provjera i potvrde prenosi
samo podatke izabrane agencije. Podaci drugih agencija i zajednički šifarnici
ne smiju se prepisivati. Potrebni su potpuni obuhvat povezanih zapisa i priloga,
provjera šeme, sigurnosna kopija trenutnog stanja, blokada upisa izabrane
agencije, audit i testovi obnove/povratka pri grešci.

### Admin sajta nakon obnove 22.12.2026.

Za portal se koristi Next.js `standalone`. Oba panela koriste lokalne Unix
sockete na produkcijskom Linux serveru. Pristup zahtijeva administratora
platforme. Serverske akcije evidentiraju zahtjeve za pokretanje.

- `/run/summa-backup.sock` prihvata `status` i `start`. Noćni termin je 03:00
  po vremenu u Podgorici. Kopiraju se PostgreSQL baze `knjigovodstvoonline`,
  `summa_fiscal` i `spedicija` i MariaDB baza `summaweb`. Turizam je pauziran.
- `/run/summa-deploy.sock` prihvata `catalog-v3` i `start`. Pet projekata su
  Knjigovodstvo, Summa Summarum, Špedicija, Royal Services i Fiskalni API.
  Migracije i promjene zaštićenih fajlova zahtijevaju posebnu provjeru.
  Prije objave aplikacije sa bazom servis traži provjerenu OneDrive kopiju.

#### Knjigovodstvo — potpisana objava i migracije

**CG 2027** ima poseban prelaz sa 171 na 193 migracije. Validator u
`portal_database.py` provjerava otisak prvih 171 migracija, nazive, redosljed i
SHA-256 svake od 22 naredne. Paket se izvršava samo u cjelini. Servis preuzima
upravljanje transakcijom, provjerava pouzdanost šeme public, blokira postojeće
stavke naloga od 01.01.2027. koje traže mapiranje i dodjeljuje prava aplikaciji
na osam novih tabela i sekvencu. Ne uključuje automatski šeme knjiženja.

Na server se zasebno instaliraju pregledani `portal_database.py` i `release.py`.
Proba `python3 -IBu /usr/local/lib/summa-objave/release.py --check-portal PUNI_COMMIT`
provjerava rezervnu kopiju, potpis, paket i migracije na privatnoj kopiji, a
zatim ponovo provjerava aktivnu verziju, proces i istoriju baze. Probom se
ne pokreće objava. Pri stvarnom deployu servis prije upisa ovog paketa
zaustavlja staru aplikaciju zbog promjene jedinstvenosti šifara konta. Ako
je potvrđena stara istorija, može je ponovo pokrenuti. Ako je baza već prešla
na novi plan ili ishod nije siguran, ostavlja `pending` i zaustavljen servis.
Operator tada provjerava istoriju i komplet nove aplikacije. Povratak starog
koda zahtijeva i odgovarajuće stanje baze. Ovo je izuzetak od redovnog postupka
povratka opisanog ispod.

Vlasnik pokreće Deploy u administratorskom panelu uz postojeću 2FA potvrdu.
Socket prihvata samo identitet, projekat i oznaku zahtjeva. Panel nema polje
za SQL, naziv grane, putanju do programa ili izbor druge baze.

Prije objave osjetljivih izmjena vlasnik na Macu pregleda promjene od aktivnog
commita do vrha grane main, posebno migracije, dozvole i kompatibilnost
prethodne aplikacije. Iz provjerene kopije alata pokreće
`python3 -IB scripts/ops/panel/approve.py PUNI_COMMIT` i potvrđuje oznaku.
Alat koristi [OpenSSH potpisivanje](https://man.openbsd.org/ssh-keygen.1)
sa posebnom namjenom potpisa. Javni potpis je u anotiranoj Git oznaci
`summa-approved-<commit>`. Pristup GitHub-u i prijava na sajt sami ne daju
potpis za novu verziju. Privatni ključ za potpisivanje ostaje na Macu.
Ako se main promijeni prije objave osjetljivih fajlova, potreban je pregled
novog commita. Ne premještati oznaku. Server uz uspješnu verziju veže
odobrene otiske u vlastitoj evidenciji. Naredne objave bez promjene
zaštićenih fajlova koriste već odobrene otiske.

Izolovana izgradnja provjerava Git stablo i odobrenje, generiše Prisma klijent
i gradi aplikaciju bez pristupa produkcijskoj bazi. Servis ponovo provjerava
potpis, sadržaj svih migracija i odnos sa aktivnom verzijom. Nepotpuna migracija,
odstupanje kontrolne sume, uklanjanje ili umetanje ranije migracije prekida posao.
Servis podržava dodavanje kolona ograničenog skupa tipova uz literalne
podrazumijevane vrijednosti i jednostavne CHECK uslove na novim kolonama.

Raniji izuzetak [servisa za bazu](../scripts/ops/panel/portal_database.py)
odnosi se na plate. Migracije `20261227124000_payroll_brackets_and_surtax`
i `20261227125500_payroll_missing_surtax_accounts` moraju biti uzastopne,
odmah iza `20261226093000_sep_ponavljanje`. Primjenjuju se obje zajedno.
Ako SEP još čeka, ulazi u istu transakciju. Druge istovremene promjene nijesu
dozvoljene. Servis nezavisno od potpisa provjerava nazive i SHA-256 izvornih
bajtova iz Gita pri planiranju i ponovo pri svakoj primjeni. Samo za ovaj par
kvalifikuje reference na dvije javne tabele i uklanja unutrašnji transakcijski
omotač prve migracije. Opšte pravilo i dalje odbija izmjene podataka.

Pod zaključavanjem provjerava tip i vlasništvo tabela, okidače, pravila,
porezne razrede i veze šifara sa opštinama. Poslije izmjena traži očekivane
razrede i popunjene račune za svih 15 ciljanih opština. Dvosmislene evidencije,
nepotpun rezultat ili greška prekidaju transakciju prije potvrde. Izuzetak
zahtijeva zasebnu instalaciju pregledanog servisa. Aplikacija ne instalira
servis i ne šalje SQL.

Nakon provjere svježe kopije na OneDrive-u za probu se koristi dodatni privremeni
pg_dump sa istog servera. [Obnova](https://www.postgresql.org/docs/16/app-pgrestore.html)
ide u novu bazu bez prava pristupa za aplikaciju. Istorija i migracije se
provjeravaju na kopiji prije stvarnog upisa. Kopija se briše na kraju probe.
Pod zaključavanjem SEP obrade ponovo se provjeravaju main i stanje aktivnih
fajlova. DDL i Prisma istorija se potvrđuju jednom PostgreSQL transakcijom pod
ulogom vlasnika baze. Aplikacijska uloga ostaje ograničena. Potom slijede zamjena
aplikacije i generisanog klijenta i provjera zdravlja. Neuspjeh pri primjeni
migracije ne ostavlja djelimične izmjene. Ako poslije uspješnog upisa zakaže
nova aplikacija, vraćaju se prethodni kod i klijent. Potvrđene promjene kolona i šifarnika ostaju
sačuvane. Ponovni pokušaj provjerava evidenciju i preskače već primijenjen SQL.
Prekinutu zamjenu sa oznakom pending mora pregledati operator. Prije uklanjanja
oznake provjeriti aplikaciju, klijent, bazu i sačuvanu prethodnu verziju.

Za **Summa Summarum** panel preuzima i
`public/summasummarum/downloads/bank-statement-downloader.zip` iz odobrene
Git verzije. To je jedina ZIP arhiva dozvoljena u paketu. Izmjena ili brisanje
arhive, kontrolera prijave ili administratorskih ruta zahtijeva prethodnu
provjeru i usklađivanje odobrenih otisaka u `policy.json`. Paket uključuje
i domene mojradnik.me i prijaviradnika.com.

Za **Špediciju** panel gradi frontend sa `VITE_API_URL=/api` i objavljuje
`backend/src` bez fajlova `*.test.js`. Promjene prijave, zaključanih zavisnosti
(uključujući `runtime/`), Prisma šeme i migracija zahtijevaju zaseban pregled.
Instalirane biblioteke i generisani Prisma klijent ostaju na VPS-u.

Izbor **Fiskalni API** pokriva i Worker. Panel šalje jedan zahtjev za
`fiscal-api`. Servis provjerava oba kontejnera i čita `main` repozitorijuma
`fiskalizacija_API`. Ako je verzija ista, nema zamjene kontejnera. Sačekati
da se završi izdavanje računa prije objave nove verzije.

Za novu reviziju oba Docker cilja koriste isti izvor. Priprema mijenja samo
dvije oznake slika u kopiji aktivnog Compose fajla. Automatske migracije
moraju ostati isključene. Poslije provjerenog backupa servis pokreće oba
kontejnera i provjerava slike, Docker status API-ja i odgovor lokalnog API-ja.
Worker trenutno nema Docker `HEALTHCHECK`. Servis provjerava da Worker radi
i da je posljednji pregled isteka sertifikata od pokretanja tog procesa
uspješno završen. Greška pri zamjeni pokreće povratak
prethodne konfiguracije i oba kontejnera. Ako ni povratak ne uspije, naredna
objava je blokirana do provjere zapisa `pending`.

Izvori postojećeg servisa su u `scripts/ops/panel/`. Verzije odobrenih
fajlova i konfiguracija rasporeda ostaju na serveru. Panel nema pravo da
ažurira sopstveni sistemski servis. Opcija `--check-fiscal` instaliranog
`release.py` gradi dvije privremene slike za aktivnu reviziju kada se ona
poklapa sa GitHub-om. Ne zamjenjuje kontejnere. Stari fiskalni
`deploy/deploy-production.sh` koristi prethodni raspored direktorijuma,
zaseban backup kontejner i automatske migracije. Ne pokretati ga na ovom VPS-u.

Za obnovu VPS-a potrebni su i zasebni serverski servisi, pravila objave
i zaštićene postavke. Sljedeća dva odjeljka i raniji alati u `scripts/ops/`
opisuju prethodnu instalaciju. Ne koristiti ih za podešavanje novih panela.

### Noćni backup produkcijskih baza (prije obnove)

Serverski `summa-backup.timer` pokreće `summa-backup.service` svakog dana u
03:00 `Europe/Podgorica`, uz nadoknadu propuštenog termina poslije pokretanja
servera. Ovo je Linux systemd posao, nezavisan od Next.js aplikacije i Codex-a.
Izvor skripte, konfiguracije i jedinica je u `scripts/ops/`; instalacija je
`/usr/local/sbin/summa-backup`, `/etc/summa-backup/config.json` i
`/etc/systemd/system/summa-backup.{service,timer}`.

Obuhvat je eksplicitan: `knjigovodstvoonline`, `summa_fiscal`, `spedicija`,
`turizam_prod`. Baza `postgres`, templates i odvojena staging instanca nijesu
u obuhvatu. `pg_dump` 16 pravi komprimovane custom kopije preko lokalne peer
prijave kao postgres. Arhiva sadrži dump i JSON metapodatke sa SHA256;
knjigovodstvena kopija uključuje i serverski `.env` potreban za obnovu
šifrovanih podataka, a fiskalna sertifikate, razmjene i ključ certificate vault-a.
Ovi sadržaji se ne loguju niti upisuju u repozitorijum.

Prije čuvanja/slanja tar arhiva se šifruje pomoću `age`. Lokalni završeni
fajlovi su u `/var/backups/summa-offsite/<baza>/` (root:deploy 0750/0640);
privremeni nešifrovani fajlovi su root-only i brišu se po završetku. OneDrive
remote `summa_onedrive` koristi `/home/deploy/.config/rclone/rclone.conf`
(deploy 0600, direktorijum 0700); cilj je `Summa backup` i zasebni podfolderi
`knjigovodstvoonline`, `fiskal-api`, `spedicija`, `turizam_prod`. Rclone radi kao
deploy, dok systemd posao kao root čita materijal za obnovu i delegira dump
korisniku postgres. Postojeći lokalni Fiscal API Docker backup ostaje zaseban.

Slanje koristi `copyto --immutable`; svaka poslata šifrovana kopija se ponovo
preuzima i provjerava po veličini i SHA256. Tek poslije uspješne provjere iste
baze slijedi zadržavanje 30 dana, na serveru i OneDrive-u. Brišu se pojedinačni
fajlovi sa tačnim formatom `summa-<baza>-<UTC datum>-<id>.tar.age`, po datumu
iz naziva. Aktuelna kopija, nepoznati fajlovi, poddirektorijumi i ostali
OneDrive podaci su izuzeti. Nema `sync`/`purge` niti brisanja na neuspjeh.
OneDrive brisanje koristi podrazumijevanu korpu, bez trajnog hard-delete-a.

Status po bazi i posljednjem prolazu je u `/var/lib/summa-backup/`; greške
ostaju u systemd journal-u i statusu servisa. Neuspjeh jedne baze ne preskače
ostale; servis pokušava ponovo poslije 15 minuta, najviše tri pokretanja u
tri sata. Nema automatskog slanja email/chat obavještenja.

Privatni ključ je root-only `/etc/summa-backup/recovery.agekey`, uz odvojenu
kopiju kod vlasnika na Macu u `Desktop/Summa backup - kljuc/`. Javni primalac
za šifrovanje je u `recipients.txt`. Ključ se nikad ne stavlja u git ili
OneDrive folder sa kopijama. Za ručno otvaranje kopije koristi se
`age --decrypt --identity /putanja/do/kljuca --output backup.tar kopija.tar.age`;
iz arhive se uzima `database.dump` i vraća pomoću PostgreSQL 16 `pg_restore` u
novu bazu. Aplikacijske ključeve treba vratiti zajedno sa bazom; automatski
backup nije kopija svih serverskih konfiguracija ili kompletnog servera.

Operativne provjere:

```bash
systemctl list-timers summa-backup.timer
sudo journalctl -u summa-backup.service --since today
sudo cat /var/lib/summa-backup/last-run.json
sudo systemctl start summa-backup.service
sudo /usr/local/sbin/summa-backup-restore-check
```

Posljednja komanda preuzima kopije sa OneDrive-a, provjerava SHA256/dešifrovanje
i radi puni restore u nove `summa_restore_check_*` baze, pa ih uklanja. Ne
prepisuje produkcijske baze. Izvor je `scripts/ops/check-summa-backup-restore.py`.
Regresije retention opsega i zabrane brisanja poslije greške pokreću se sa
`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_summa_backup*.py'`.

Admin meni **Admin sajta** (`/admin/sajt`) ima podmeni Backup baze i Deploy
sajta. Ulaz otvara `/admin/sajt/backup`; stari `/admin/backup` preusmjerava na
novu putanju. `/admin/sajt/deploy` nudi izbor jednog od osam sajtova i
pokretanje njegovog deploy postupka, uz admin provjeru i audit prije pokretanja.

Admin ruta `/admin/sajt/backup` koristi isključivo lokalni serverski helper:
`/usr/bin/sudo -n /usr/local/sbin/summa-backup-control status|start`.
`src/lib/backup-control.ts` dozvoljava izvršavanje samo u produkciji na Linuxu;
nema SSH transporta, konekcije na udaljenu bazu niti OneDrive tokena u web
aplikaciji. Razvojni ekran prikazuje da će funkcija biti dostupna nakon deploya.
Server actions svaki put provjeravaju glavnog administratora; pokretanje
upisuje audit namjeru prije slanja zahtjeva i audit ishoda poslije prihvatanja.

Helper `scripts/ops/summa-backup-control.py` instalira se kao root-owned 0755
`/usr/local/sbin/summa-backup-control`; `scripts/ops/summa-backup-ui.sudoers`
kao root-owned 0440 `/etc/sudoers.d/summa-backup-ui`, uz `visudo -cf` provjeru
prije instalacije. Pravilo dozvoljava deploy korisniku isključivo ove dvije
tačne komande, bez proizvoljnog izvršavanja. Na postojećem serveru je već
instalirano. Za ovaj ekran nijesu potrebne Prisma migracije.

`status` vraća provjerenu projekciju četiri baza i systemd rasporeda, bez
konfiguracije, sirovih logova, tokena ili ključeva. `current-run.json` prati
faze dump/šifrovanje/slanje/provjera/retention. Posljednji uspješan backup i
posljednji pokušaj su odvojeni; kopija starija od 26 sati je upozorenje.
`start` prihvata samo UUID zahtjeva i UUID administratora, uz root fcntl lock,
trajni zapis zahtjeva, deduplikaciju i 120 s razmaka. Koristi fiksni systemd
servis; ako je već u radu ne pokreće novi. Tokom odloženog ponavljanja koristi
restart neaktivnog posla kako bi ručni zahtjev počeo odmah. Noćni timer se ne
mijenja. Eksplicitan evidentiran ručni zahtjev resetuje systemd brojač ranijih
neuspjelih pokušaja, da ga prethodni StartLimit ne blokira; automatski retry
i dalje ima ograničenje jedinice. UI osvježava status svakih 5 s tokom rada /
30 s inače u vidljivom tabu.
Regresije web dozvola/audita/projekcije su `tests/admin-backup.test.cjs` i dio
`npm test`; Python regresije pokrivaju opseg, retention i serverski helper.

### Deploy iz admin panela (prije obnove)

`src/lib/deploy-control.ts` dopušta poziv samo u Linux produkciji, preko
`sudo -n /usr/local/sbin/summa-deploy-control catalog-v3|start`. Nema SSH veze
iz lokalne aplikacije. Browser šalje samo izabrani identifikator sajta;
backend i helper prihvataju isključivo knjigovodstvoonline/rahmetli/dokumenta/
royalservices/spedicija/fiscal-api/turizam/summasummarum, UUID zahtjeva i UUID admina.
Putanje, argumenti, HTTP adrese i komande su fiksne u root-owned helperu.
`catalog-v3` vraća osam statusa. Stari `catalog` v2 i dalje vraća sedam,
uz globalni busy i activeSite=null ako je osmi cilj aktivan. Legacy `status` zadržava
raniji ugovor za knjigovodstvo dok novi web ekran ne bude objavljen. Auth/audit greška blokira slanje. Status je
projekcija poznatih polja; sirovi logovi i konfiguracija ne idu u browser.

Izvori u `scripts/ops/`: `summa-deploy-control.py` → root:root 0755
`/usr/local/sbin/summa-deploy-control`, `summa-deploy.service` → root:root
0644 `/etc/systemd/system/summa-deploy.service`, `summa-deploy-ui.sudoers`
→ root:root 0440 `/etc/sudoers.d/summa-deploy-ui`. Provjeriti `visudo -cf`
prije instalacije, `systemd-analyze verify`, zatim `systemctl daemon-reload`.
Sudo dopušta samo tačne status/catalog/catalog-v3/start operacije; `run` pokreće root servis.
Na serveru su instalirani 13.11.2026, bez pokretanja deploya/migracija.

Zahtjevi se serijalizuju i deduplikuju, uz 120 s razmaka i trajni zapis u
root-only `/var/lib/summa-deploy/requests.jsonl`. `state.json` čuva posljednji globalni zahtjev, a `<site>.json` fazu,
posljednji pokušaj i posljednji uspjeh svakog sajta. Stari state se čita kao
istorija knjigovodstva; uspjeh se nikad ne prenosi na drugi sajt. Jedan posao
je aktivan ukupno, pa različiti sajtovi ne mogu pokrenuti paralelne build-ove.
Reset-failed se poziva samo kad je jedinica zaista failed; inactive oneshot
može biti uklonjen iz systemd memorije i reset bi pogrešno blokirao prvi start.
Oneshot servis preživljava
restart PM2 aplikacije/zatvaranje taba; nema automatskog ponavljanja deploya.
Prekinuti posao ne prikazuje se kao uspješan. Privatni log po zahtjevu je
ograničen na 5 MB; UI prikazuje samo poznate faze i greške.

Prije promjena `summa-deploy-backup` pravi novu, provjerenu lokalnu kopiju
samo baze izabranog sajta. Neuspjeh lokalne kopije prekida deploy, a slanje na
OneDrive je odvojeni posao i ne uslovljava deploy. Zatim izvršava snimak skripte izabranog sajta kao korisnik
deploy, sa fiksnim Node 22.18.0 PATH-om i PM2_HOME. Root ne izvršava kod
repozitorijuma sa svojim pravima. `deploy_knjigovodstvo.sh` zahtijeva Linux,
tačan produkcijski direktorijum, korisnika deploy i čistu main granu. Flock
sprječava istovremene CLI/UI deploy skripte; git koristi fast-forward pull.
Redoslijed: npm ci (sa dev alatima), Prisma migrate deploy, Prisma generate,
Next build (bank/SEP automatizacija ugašena samo za build), PM2 restart/save
i HTTP provjera na 3004. Ovo ostaje postojeći deploy u istom direktorijumu;
moguć je prekid dostupnosti tokom pripreme. Već primijenjene migracije se
ne vraćaju automatski ako kasniji korak padne.

Pre-deploy backup helper `scripts/ops/summa-deploy-backup.py` instalira se
kao root:root 0755 `/usr/local/sbin/summa-deploy-backup`. Učitava samo postojeći
root-owned `/usr/local/sbin/summa-backup`, ponovo koristi provjeren pg_dump,
age, recovery materijal i rclone konfiguraciju. Nema izvršavanja koda projekta
kao root. Dodatna MySQL mapiranja su fiksna: rahmetli→rahmetli_me i
dokumenta→dokumenta_portal i summasummarum→summasum_, preko lokalne root
socket autentikacije. Provjera
InnoDB tabela je uslov za single-transaction snapshot; SQL mora imati završni
marker. Royal Services nema bazu, što je potvrđeno u backend kodu/konfiguraciji.
Knjigovodstvo/Fiscal/Špedicija/Turizam mapirani su na svoje postojeće PG baze.

Lokalne kopije su odvojene u `/var/backups/summa-deploy/<baza>` (root:deploy,
0750/0640). `CREATE_LOCK` štiti kreiranje/čišćenje samo sopstvenih privremenih
direktorijuma; noćni helper ih nikad ne čisti. Provjera dešifruje arhivu u
root-only privremeni direktorijum, provjerava veličinu i SHA256 izvornog dump-a,
za PG i pg_restore --list, a zatim uklanja plaintext. Ovo provjerava integritet;
puni test vraćanja ostaje zaseban operativni postupak.

Tek poslije fsync kopije i zapisa u `/var/lib/summa-deploy-backup/<UUID>.json`
smatra se da je lokalni korak uspio. UUID ne smije ponovo koristiti staru kopiju.
Uploader ne mijenja deploy istoriju; status helper povezuje kopiju samo sa
istim sajtom i zahtjevom. Stari deploy zapisi nemaju ovu novu potvrdu.
`summa-deploy-upload.service` pokreće fiksni helper `upload`, nezavisno od
`summa-deploy.service`. `summa-deploy-upload.timer` ponavlja red na 5 minuta
(OnBootSec=1min/OnUnitInactiveSec=5min); oba izvora u scripts/ops instalirati
root:root 0644 u /etc/systemd/system, daemon-reload i enable --now timer.
Nema nove sudo dozvole za web korisnika. Prekinuto uploading stanje ponavlja
se iz trajnog reda; queued/warning nikad ne znači da je OneDrive potvrđen.

Cilj je `summa_onedrive:Summa backup/deploy/<baza>`. Tek poslije ponovnog
preuzimanja i SHA256/veličine stanje postaje verified; greška je warning uz
sačuvanu lokalnu kopiju i automatski retry. Retention koristi samo tačna imena
iz potvrđenih zapisa, 30 dana, čuva najnoviju potvrđenu kopiju i sve neposlate.
Ne dira noćne kopije, druge OneDrive fajlove niti kompletne foldere. UI prikazuje
lokalnu kopiju i cloud rezultat nezavisno od uspjeha deploya.

Noćni raspored i postojeći admin backup status za četiri PostgreSQL baze
ostaju isti. Tri MySQL baze sada imaju pre-deploy kopije; nisu automatski
dodate u noćni raspored. Stvarnih šest kopija provjereno lokalno i na OneDrive-u
13.11.2026, bez izvršavanja deploya/migracija i bez novog punog restore testa.

Prva objava zahtijeva odobreni commit/push, ručni git pull na serveru i
pokretanje nove deploy skripte. Za knjigovodstvo helper odbija staru skriptu bez
`SUMMA_DEPLOY_PROTOCOL=1` oznake; status do tada vraća `ready=false`.
Poslije prve objave sljedeći deploy može preko panela. Root helper se ne
ažurira iz web procesa; promjene njegovog protokola traže zasebnu root
instalaciju. Stvarni produkcijski deploy nije pokrenut u ovoj sesiji.
Prošireni helper je instaliran uz kompatibilni legacy status; produkcijska
aplikacija je uspješno objavljena na `2b1b47d`; dodavanje glavnog sajta kao
osmog cilja čeka narednu objavu weba, uz već instaliran serverski dio.
Spremnost svakog sajta provjerava postojeću skriptu, očekivanu granu i čistoću
praćenih fajlova. Lokalna master grana Dokumenta je eksplicitno podržana;
postojeći pull sa origin/main je ograničen na fast-forward. Špedicija ima dvije
postojeće lockfile izmjene i ostaje blokirana dok se ne usklade. UI prikazuje
razlog blokade. Posljednji neuspjeh jednog sajta ne mijenja uspjeh drugog.

Regresije: `tests/admin-deploy.test.cjs` (dio npm test) i
`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_summa_deploy*.py'`.
Shell tok se izvršava sa izolovanim zamjenama spoljašnjih komandi: provjerava
redoslijed migracija i prekid nakon greške pull/install/migrate/build/health,
bez pristupa bazi. TSC, ciljani ESLint, lokalni ekran i stvarni serverski
status su provjereni; puni produkcijski deploy ostaje prva operativna proba.

Skripte ostalih sajtova provjerene 13.11.2026, bez njihovog izvršavanja:

| Sajt | Stvarna putanja | Povezani tok |
| --- | --- | --- |
| Summasummarum.me | `/home/deploy/deploy.sh` | Projekat /var/www/app, main, PM2 moj-sajt, HTTP 3000. Pin izvornog hash-a; pre-deploy MySQL summasum_; zaštita ZIP-a opisana ispod. |
| Rahmetli | `/var/www/rahmetli.me/deploy.sh` | `deploy-rahmetli` je shell alias; direktna skripta, fast-forward pull/install/build/PM2/HTTP. |
| Dokumenta | `/var/www/dokumenta/deploy_dokumenta.sh` | Lokalni master, origin/main fast-forward; backend install/PM2 i /api/health. |
| Royal Services | `/home/deploy/deploy-royal.sh` | `deploy-royal` je alias; snapshot provjerene skripte bez sudo/chown/chmod. Postojeće deploy vlasništvo i dozvole ostaju; završni /health. |
| Špedicija | `/var/www/spedicija/deploy_spedicija.sh` | Već migrira; u provjerenom snapshotu izostavljen sudo, root helper poslije uspjeha radi samo fiksni nginx test/reload. /api/health; nema duplog migrate_server.sh. Trenutno blokirana zbog lokalnih izmjena. |
| Fiscal API | `/home/deploy/apps/summa-fiscal/deploy/deploy-production.sh` | `/home/deploy/bin/deploy-summa-fiscal` je symlink; compose backup/build/up/health. API Program.cs sadrži MigrateAsync pri startup-u; migracije se ne pokreću dodatno iz panela. |
| Turizam | `/var/www/turizam/scripts/deploy/update.sh` | Bash sa `/etc/turizam/deploy.conf`; poziva update.mjs, backup/migracije/release/PM2/health već uključeni. |

Vlasnik je za glavni sajt izričito izuzeo
`public/summasummarum/downloads/bank-statement-downloader.zip`. Samo ova
putanja se preskače u status provjeri; lokalne izmjene ostalih praćenih
fajlova i dalje blokiraju. Originalni deploy.sh ostaje netaknut, a snapshot
umjesto git pull koristi fetch, provjeru da je nova verzija potomak HEAD-a,
i git diff za tačan ZIP prije fast-forward merge-a bez autostash-a.
Ako bi nova verzija promijenila/obrisala ZIP, posao staje prije merge-a.
Fajl se nikad ne sklanja, prepisuje, vraća ili briše, niti se mijenjaju
skip-worktree/assume-unchanged flagovi. Ovo pravilo važi za tok iz panela;
ručno pokretanje originalnog deploy.sh zadržava njegovo prethodno ponašanje.
Regresija koristi pravi izolovani Git update i provjerava bajtove, inode i
mtime zaštićenog fajla, kao i odbijanje upstream brisanja.

Svi sajtovi su povezani; njihove originalne skripte nijesu mijenjane.
Royal i Špedicija adaptiraju se samo u memoriji nakon tačnog SHA256 poređenja
sa pregledanom skriptom; promjena izvora blokira pokretanje do ponovne provjere.
Nema opšte sudo dozvole za git/chown/chmod/nginx. Samo helper za izabranu
Špediciju radi root nginx -t i systemctl reload nginx; projektni kod uvijek
radi kao deploy. PrivateTmp=false čuva postojeći Fiscal /tmp lock zajedničkim
za ručni CLI i panel. Turizam zadržava sopstveni release/DB/revision health tok.
Za ostale ciljeve helper provjerava njihove fiksne lokalne HTTP adrese.
Izvorni snapshot čuva stvarni $0 radi relativnih putanja i BASH_SOURCE launcher-a.
Konfiguracije sa tajnama nijesu kopirane u dokumentaciju ili repozitorijum.

## Nivoi pristupa
- **admin** — vlasnik platforme; vidi sve agencije, firme, korisnike.
- **agencija** — vidi samo svoje firme; kreira firme i klijentske naloge.
  Podjela na `admin_agencije` i `korisnik_agencije` (radnik).
- **klijent** — vezan za jednu firmu, u osnovi read-only.
- **direktni fiskalni korisnik** — tehnički korisnik u skrivenom sistemskom
  tenant kontejneru, vezan za jednu firmu preko `KorisnikFirma`; implementirani
  `/portal` daje mu POS i klasične bezgotovinske fakture bez računovodstvene i
  fiskalno-administratorske konfiguracije.

Prava se uvijek provjeravaju na backendu: prijava → agencija → firma → modul →
akcija (`src/lib/permissions.ts`, `auth.ts`, `work-context.ts`).

## Globalni kontekst rada
Agencija, firma i poslovna godina se biraju u gornjoj traci; svi moduli rade nad
tim izborom (`src/lib/work-context.ts`, `src/app/agencija/kontekst/`).
Gornji birači traže potvrdu u nativnom modalu prije navigacije; Odustani/Escape
zadržavaju trenutnu firmu/godinu. Backend provjere kontekst rute ostaju obavezne.
Agencija je vezana za trenutnu sesiju. Birač firme pretražuje naziv, skraćeni
naziv i PIB u rezultatu `accessibleCompanies`. Podaci za širi pregled sa kartice
firme dolaze samo administratoru agencije, a za direktora se bira samo ime
aktivnog izvršnog direktora iz iste agencije. U pregledaču su po nalogu i agenciji
sačuvani samo identifikatori omiljenih i najviše 12 nedavnih firmi. Ti spiskovi
filtriraju dostupne firme i ne određuju pravo pristupa. Pregled firme ne mijenja
kontekst. Potvrda izbora ili Enter u pretrazi koristi postojeću rutu za promjenu.
Direktni `/portal` ne prikazuje birače: backend automatski bira jedinu
dozvoljenu firmu i važeću poslovnu godinu, ali ih ponovo provjerava pri svakom
zahtjevu.

Poslovna jedinica je opciona organizaciona dimenzija unutar firme. Magacin nije
isto što i poslovna jedinica: više magacina može pripadati jednoj jedinici.
Kalkulacija, izlazna faktura i POS račun snimaju jedinicu iz magacina; njihovi
nalozi je nasljeđuju, čime istorijski izvještaji ostaju stabilni i kada se
magacin kasnije preveže. Ručni KIF/KUF, izvod, obračun plate i ručni nalog mogu
izabrati jedinicu direktno. Dimenzija se čuva i na `stavke_naloga`, jer jedan
zbirni KIF/KUF nalog može sadržati dokumente više jedinica. Izvještaji zato
filtriraju po `stavke_naloga.poslovna_jedinica_id`.

## Jezik i konvencije baze
- Tabele i polja na **srpskom** (`agencije`, `firme`, `korisnici`,
  `korisnik_firma`, `komitenti`, `konta`, `nalozi`, `stavke_naloga`,
  `pdv_stope`, `banke`, `izvodi`, ...).
- Tehnička polja: `id`, `created_at`, `updated_at`.
- Soft delete je standard (`is_deleted`, `deleted_at`, `deleted_by`,
  `delete_reason`). Trenutni tokovi fizički brišu samo određene neproknjižene
  nacrte bez aktivnog naloga (nacrti naloga, KIF/KUF zapisi/knjige i izvodi),
  nakon statusnih, scope i audit provjera, da oslobode redni broj.
- Izolacija: svaki zapis ima `agencija_id`, gdje treba i `firma_id` /
  `poslovna_godina_id`.
- Aplikacijska logika računa novac u centima (cijeli broj) i koristi helper
  funkcije za parsiranje/zaokruživanje. Prisma/PostgreSQL novčana polja su
  `Decimal(14, 2)`; upis ide pretvaranjem centi u decimalni string.

## Struktura koda (skraćeno)
```text
prisma/
  schema.prisma            # modeli i indeksi
  migrations/              # ručno pisane migracije
src/
  app/
    admin/                 # admin platforme
    agencija/              # glavni rad agencije (nalozi, racuni, firme, ...)
    klijent/               # klijentski portal (read-only)
    portal/                # direktni fiskalni portal (POS + fakture + izvještaji)
    api/                   # API rute (npr. partners/search)
    stampa/                # čiste HTML/CSS print stranice
  components/              # UI komponente (forme, editori, pretrage)
  lib/                     # auth, prisma, work-context, permissions, audit,
                           # PDV, izvodi, finansijski izvještaji, plate, ...
```

## Trajno brisanje testne firme

Kontrolisano trajno brisanje testne firme nalazi se u
`src/lib/company-purge.ts`. Izvodi se u jednoj backend transakciji, uz provjeru
agencijskog scope-a, potvrdu punog naziva firme i audit zapis. Brisanje obuhvata
i lokalne fiskalne i POS podatke povezane sa firmom. Ne briše podatke koji su
već poslati u zasebni Fiscal API ili Poresku upravu.

Svaka promjena Prisma šeme ili migracija koja dodaje ili mijenja tabelu povezanu
sa firmom mora istovremeno uskladiti ovaj tok. Komanda
`npm run db:check-company-purge` automatski provjerava sve tabele koje imaju
direktni `firma_id`. Podređene tabele bez `firma_id` moraju se dodatno ručno
provjeriti kroz FK veze i uvrstiti u ispravan redoslijed brisanja.

## Glavni moduli
1. Korisnici, agencije, prava
2. Firme / poslovne godine / kontni plan / partneri
3. Nalozi za knjiženje
4. Robno knjigovodstvo (zalihe, lager, kalkulacije)
5. Izlazne fakture i razduženje magacina
6. **KIF i KUF** (knjige ulaznih/izlaznih faktura)
7. Izvodi i automatsko knjiženje
8. PDV evidencije i PDV prijava
9. Plate i zaposleni
10. Završni račun
11. Izvještaji i dashboard
12. Import / Export
13. Integracije (IRMS, MAPR/SEP)
14. Podešavanja, 15. Audit/sigurnost, 16. Pretplate, 17. Obavještenja,
    18. Klijentski portal, 19. Osnovna sredstva i amortizacija

Osnovna sredstva trenutno imaju registar i read-only računovodstveni preview.
Kartica traje kroz poslovne godine. Datirani parametri hrane `MONTHLY_RATE_V2`
kalkulator za linearnu, degresivnu i funkcionalnu metodu; postojeći parametri
zadržavaju `ACTUAL_DAYS_LIFE_V1`. `os_ucinci` čuva količine i periode funkcionalne
amortizacije sa auditom, soft-delete i verzijom. Nova procjena računa dotadašnji
otpis; kasnija procjena štiti raniji učinak od izmjena. Nacrt ne utiče na glavnu knjigu. `os_obracuni` čuva snapshot/hash i reviziju,
`os_obracun_stavke` iznose, a `os_obracun_pokrice` proknjižene intervale.
Knjiženje kreira POSTED nalog i intervalna pokrića u jednoj transakciji.
SQL exclusion i zaključavanje godine štite preklapanje; kontrola kontinuiteta
sprečava preskakanje ranijeg perioda. Generički nalog ne može mijenjati ovaj
izvor. Posljednji zavisni obračun vraća se u nacrt samo kroz OS modul: u jednoj
auditiranoj transakciji fizički se brišu njegov automatski AM nalog, stavke i
pokrića. Nacrt se zatim može ponovo knjižiti ili trajno izbrisati; kasniji
obračun ili potvrđena prodaja blokiraju vraćanje.
Početni presjek je dan prije početka godine, dok se događaj i novi obračun
vezuju za prvi dan aktivne godine. Potvrda traži create/post; forme provjeravaju
izvorni kontekst. Finansijske mutacije zaključavaju red godine i pogođene PDV
periode. Zemljište se isključuje, nepodržane vrste se označavaju za provjeru.
Registar ima paginaciju i nezavisne zbirove cijelog filtriranog skupa, u centima.
DB regresija `npm run test:fixed-assets-db` koristi privremene podatke i rollback.

## Tokovi knjiženja (visok nivo)
```text
Izlazna faktura → KIF → PDV prijava
Ulazna faktura  → KUF → PDV prijava
Kalkulacija robe → KUF + lager + nalog
Uvozna kalkulacija → lager + nacrt UK → KUF mjeseca JCI (SOURCE_DOCUMENT po ino fakturi)
Domaći i ino povrat dobavljaču → OUT lager + POSTED nalog POV sa crvenim stornom + negativan KUF (SOURCE_DOCUMENT)
Obračun plate/ugovora/zakupa → kategorijska D/P šema → PAYROLL nalog
POSTED salda prethodne godine (klase 0–4) → DRAFT nalog početnog stanja
```

Za IMPORT zapis kalkulacije polje uvoz čuva JCI, fakture, kurseve, raspodjelu i snimak partnera i artikala. Svaka faktura ima jedinstven source_id u KUF-u. Prva koristi ID kalkulacije, a sve dijele journal_id naloga UK. Poništavanje provjerava sve veze u istoj transakciji.

Automatsko početno stanje radi u scope-u aktivne agencije, firme i ciljne
poslovne godine. Salda se grupišu po kontu i partneru, klase 5/6 se ne prenose,
a transakcijska zaštita sprečava dva aktivna naloga početnog stanja za istu
firmu i godinu.

Podešavanje kontiranja plata je višestruko izolovano: jedna šema pripada
agenciji, firmi, poslovnoj godini i kategoriji obračuna. Zaglavlje bira vrstu
naloga, a pravila povezuju svaku obračunsku komponentu sa duguje/potražuje
kontom firme. Akcija `Proknjiži` iz obrađenog obračuna transakcijski kreira
izbalansiran i odmah `POSTED` `PAYROLL` nalog, povezuje ga sa obračunom i blokira
duplo knjiženje. Akcija `Vrati u nacrt` za PLATE delegira u
`payroll-journal.ts`: uz prava plate/post i nalozi/update, otvorenu godinu/PDV
period i odsustvo zavisnog mjesečnog obračuna atomski vraća nalog u DRAFT i
obračun u CALCULATED. Veza i broj ostaju. Ponovno `Proknjiži` sa liste plata
ili naloga koristi istu payroll akciju, provjerava poresku istoriju i šemu,
pa obnavlja stavke i status postojećeg naloga. Direktno uređivanje/brisanje
payroll naloga je blokirano; audit i promjena oba statusa su jedna transakcija.

## Štampa
PDF izvještaji se prave kao čiste HTML/CSS print stranice bez menija
(`src/app/stampa/`). M-4 koristi pojedinačni A4 portretni obrazac, A4 pejzažnu
Tabelu 1 i A4 portretnu Tabelu 2 prema službenim uzorcima. `pdfjs-dist` se
koristi samo za čitanje PDF-a (izvodi). OPP-ND je A4 portretna mjesečna prijava
prireza, računata iz poreza obrađenih plata/ugovora/zakupa i važeće opštinske
stope firme.

## Statusi dokumenata
Tipični statusi (ne moraju svi dokumenti imati sve):
`DRAFT`, `POSTED`, `DELETED`, `LOCKED`, `SUBMITTED`, `CANCELLED`. KIF/KUF
dodatno imaju statuse na srpskom: otvorena, djelimično knjižena, knjižena.

## Trenutni status razvoja
- **Core funkcionalno:** korisnici/agencije, firme, kontni plan, partneri,
  nalozi, bruto bilans, analitičke kartice i KIF/KUF.
- **Prva puna/MVP implementacija postoji:** robni šifarnici i domaća
  kalkulacija, izlazne fakture, mobile-first POS, fiskalizacija preko Fiscal
  API-ja, puni POS storno, lager tok, PDV prijava i XML, izvodi sa
  parserima više banaka, plate sa IOPPD štampom/XML-om i godišnjim M-4
  obrascima i podesivom šemom kontiranja po kategoriji, te završni račun sa
  obrascima, korekcijama, objedinjenim kontrolama spremnosti (uključujući nulti
  saldo izvornih PDV konta i prirodu salda klasa 5/6), zaključnim knjiženjem i
  arhivom, kao i direktni
  fiskalni `/portal` sa POS-om, OFFICE fakturama, računima, izvještajima,
  šifarnicima i operativnim podešavanjima.
- **Djelimično ili otvoreno:** potpuna primjena prava na svakom backend toku,
  testovi, zaključavanje PDV perioda, napredne alokacije izvoda, obustave i
  storno knjiženja plata i portal QA XML-a završnog računa.
- **Nije implementirano:** klijentski unos i dio dodatnih pregleda, dio naprednog
  robnog toka, dashboard podstranice i većina zbirnih izvještaja. Direktni
  fiskalni portal je implementiran u obimu
  [`../zadaci/fiskalizacija/DIRECT_FISCAL_CLIENT_PORTAL_SPEC.md`](../zadaci/fiskalizacija/DIRECT_FISCAL_CLIENT_PORTAL_SPEC.md),
  uz preostali ručni live/E2E QA.

## XML završnog računa

`financial-report-xml.ts` koristi verzionisani šablon iz korisnikovog praznog
XML primjera. Serializer čuva redoslijed/nazive iz XSD-a, provjerava vrijednosti
i potpuno AOP mapiranje. BS/BU/SA dolaze iz istih kalkulatora kao pregled (POSTED
izvor, korekcije i uporedne kolone); ostale sekcije su nulte uz potvrdu korisnika.
`npm run test:financial-xml` i `npm test` provjeravaju izvoz prema
`tests/fixtures/financial-statements.xsd`. Na macOS-u i Linuxu potreban je
`xmllint` (paket `libxml2-utils` na Debianu i Ubuntuu). Windows koristi
PowerShell i .NET. Test provjerava i da validator odbije pogrešan iznos u polju
`Iznos1`. Ako validator nedostaje, test prijavljuje grešku. Aplikacija pri
izvozu koristi kontrolisanu strukturu i validaciju vrijednosti.
POST ruta provjerava ulogu, oba prava view/export, tenant i firmu/godinu iz sesije,
odbija promijenjen kontekst i ne prihvata iznose ili naziv firme iz browsera.
Izvoz ne mijenja dokumente/status prijave; audit ne sadrži JMBG/e-mail.

### Poreska amortizacija (2026-09-29)

`os_poreske_godine` čuva samostalne godišnje poreske ulaze i verziju; JSON
sadrži validirane cente, klasifikacije i dokumentovane promjene. Immutable
`os_poreski_obracuni` čuva numerisanu reviziju, snapshot i hash. Firma/godina
su FK i backend scope; potvrda i prenos se serijalizuju zaključavanjem firme.
Jedna potvrđena revizija po godini garantovana je parcijalnim unique indeksom.
Potvrda ne pravi GL nalog. Čista štampa je `/stampa/osnovna-sredstva/poreska-amortizacija/[id]`.

### Mail nalozi u bazi (2026-10-29)

`agencija_mail_nalozi` je agencijski registar IMAP identiteta; lozinka koristi
AES-256-GCM i MAIL_ENCRYPTION_KEY, uz AAD agencija+ID naloga. UI i audit imaju
samo javne metadata. `firma_mail_podesavanja.mail_nalog_id` bira jedan nalog,
uz isto-agencijski FK. Runtime resolver ponavlja scope/aktivnost i izbor firme
prije dešifrovanja; nema IMAP_* fallback-a. Port je 993/TLS uz provjeru sertifikata.

Identitet poruke je ID naloga + prethodni SHA-256 folder/UIDVALIDITY/UID.
`mail_izvod_obrade` čuva vezu na isti nalog. Jednokratni idempotentni CLI prenosi
stare reference i postavke, potvrđuje read-only prijavu i čisti stare .env
ključeve tek nakon uspjeha. Purge firme uklanja samo njene veze i istoriju;
agencijsko sanduče ostaje za druge firme. Automatika traži eksplicitni opt-in
naloga uz postojeći globalni runtime flag i prava. Lokalni prenos je završen;
produkcijski postupak je u accounting/izvodi.md.

### Dnevni mail izvodi (2026-10-01)

`bank-statement-service.ts` je zajednički server-only servis ručnih akcija i
zakazane obrade. Samo tanke server action funkcije su dostupne browseru; eksplicitni
serverski kontekst nije njihov argument. `bank-automation.ts` pokreće produkcijska
instrumentacija uz runtime flag, lokalni raspored, advisory lock i audit po firmi/danu.
Nema dodatnih tabela; evidencija koristi postojeći audit i postojeći company purge.

### Ostali mail prilozi → Dokumentacija (2026-12-12)

`firma_mail_podesavanja.prijem_dokumenata/dokumenti_od` čuvaju eksplicitni firmni
opt-in i početni datum; postojeći nalog/folder/podfolderi i pravila izvoda ostaju
na istom ekranu. Prijem ne koristi zajednički INBOX. Preklop foldera sa drugom
firmom se odbija pri čuvanju i u runtime-u. Prijem dokumenata je nezavisan od
`agencija_mail_nalozi.automatska_obrada` (knjiženje izvoda u 10:00).

`mail-document-reception.ts` koristi read-only IMAP i zasebni firmni folder bez
bankovnog message filtera. Po prilogu se provjerava izričito pravilo naziva i
prepoznati bankovni sadržaj; ostali podržani prilozi idu u Dokumentaciju.
`bank-statement-service.ts` primjenjuje pravila po pojedinačnom prilogu i, uz
uključen prijem dokumenata, preskače obične račune umjesto finansijskog uvoza.
Novi servis nikad ne poziva import/post računa, izvoda ili naloga.

Odredište je `[osnovni folder firme]/[IMAP godina prijema Europe/Podgorica]/primljeno`.
Datum računa nije automatski poreski period. Nedostajući IMAP datum ili zatvorena/
nepostojeća godina ostavlja prijem za provjeru. Podržani su PDF/TIFF/JPG/PNG/XML/
HTML/XLS/XLSX/CSV/DOC/DOCX/TXT/ODS/ODT. Ugrađene slike potpisa i nepodržani
prilozi se preskaču; originali se ne izvršavaju i ne renderuju kao aktivni HTML.
Postojeći maksimum cijelog mejla je 10 MB; najviše 100 priloga/poruci i 25 poruka
po ciklusu, sa vremenskim budžetom. Folder godine greškom izabran kao osnovni
OneDrive folder odbija se prije kreiranja upload namjere.

`primljeni_dokumenti.mail_kljuc/mail_podaci` čuvaju stabilnu firmnu/mailnu referencu,
Message-ID/folder/UID/UIDVALIDITY/indeks/hash i pošiljaoca/naslov/datum. MAIL je
posebna vrijednost SQL CHECK-a za izvor. Dokument ima trajnu UPLOAD namjeru,
jedinstveni cloud naziv i roditelja prije slanja bajtova. Zatim se šalje uz
zabranu prepisivanja i provjeru SHA-256 na koliziji, a tek nakon potvrde postaje
PRIMLJENO. Retry koristi isti dokument/fajl; arhivirani i uklonjeni zapisi ostaju
tombstones. Postojeći OneDrive sync može dovršiti potvrdu prekinutog slanja.

`mail_dokument_prijemi` čuva firmni ishod poruke DONE/RETRY i brojeve primljenih,
bankovnih i preskočenih priloga. PostgreSQL advisory lock koordinira isti izvor.
Aktuelni admin, aktivna firma/agencija/nalog, verzija podešavanja, prava izvodi/manage
i dokumentacija/create i otvorena godina provjeravaju se prije upisa i cloud slanja.
Potvrda dokumenta i audit su jedna DB transakcija; namjera ostaje za oporavak ako
cloud uspije a kasniji upis ne uspije. Tajne i bajtovi nijesu u evidenciji prijema.
Purge briše novu tabelu prije firme/godine i postojeće dokumente; nema nove
podređene tabele bez firma_id ili brisanja cloud originala/zajedničkog sandučeta.

Node instrumentacija u produkciji pokreće provjeru svakih 60 sekundi samo za firme
sa uključenim prijemom. `MAIL_DOCUMENTS_ENABLED=false` isključuje pozadinu, a
lokalno je za nju potreban true. Greške automatski čekaju 10 minuta prije retry-ja;
ručno „Preuzmi dokumente sada“ pokušava odmah. Dokumenti ostaju PRIMLJENO dok
korisnik ne pokrene postojeći tok obrade i knjiženja; kasnija KUF arhiva je postojeća.
Migracija: `20261212160000_mail_documents_incoming`. Provjere:
`npm run test:mail-documents`, `npm run test:imap`,
`npm run test:mail-documents-db` (obavezan izolovani TEST_DATABASE_URL), postojeći
mail-import/mail-accounts/dokumentacija DB testovi i standardni test runner.

### Klijentska dokumentacija na OneDrive-u

Microsoft OAuth aplikacija treba podržati tip naloga agencije i imati delegirana prava `Files.ReadWrite` i `offline_access`. Callback je `/api/dokumentacija/callback`. Vrijednosti su opisane u `.env.example`. Ključ za šifrovanje tokena je 32 nasumična bajta u base64 i čuva se odvojeno od baze. Nastavak pristupa nakon obnove baze zahtijeva isti ključ. Admin agencije povezuje disk i folder aktivne firme, a pristup klijentima dodjeljuje kroz matricu Dokumentacija.

Original se šalje direktno na OneDrive u `firma/godina/primljeno`. Potvrda na serveru provjerava disk, roditeljski folder, jedinstveni naziv i veličinu. Otvaranje originala koristi provjeru prava i tok podataka sa OneDrive-a bez lokalne datoteke. Folder se periodično čita i preko akcije Osvježi iz OneDrive-a. Aplikacijska baza čuva samo veze i metapodatke.

Node proces pokreće periodičnu provjeru kada je podešen OAuth client ID. Ona iz potvrđenih stanja KUF računa i naloga izvodi koji fajl treba premjestiti ili vratiti. Provjera po ID-u fajla i ciljnog foldera omogućava ponavljanje i oporavak nakon prekida između premještanja i upisa u bazu. Jedan pozadinski posao po dokumentu zaštićen je PostgreSQL zaključavanjem. Trajno brisanje firme briše evidenciju i mapiranje foldera u bazi. Originalima na OneDrive-u upravlja vlasnik diska.

### Standardni klijentski portal (2026-10-01)

`client-portal.ts` provjerava standardnu klijentsku ulogu, aktivne dodjele firmi,
agenciju i pripadajuću poslovnu godinu. Cookies se porede sa dozvoljenim skupom;
nisu dokaz pristupa. Svaki loader/stranica provjerava module sa view pravom.
`PartnerBalanceReportPage` ima serverski client režim; partner kartica ne prima
konto već ga određuje iz četiri postojeće namjene firme. Izvor je POSTED GL.
Lager i kartica artikla dijele postojeći renderer i upite uz zaseban klijentski
guard. Ostali robni dokumenti imaju read-only adaptere sa scope-om agencije,
firme, godine i soft-delete filterom. Nema novih poslovnih server actions.
PDV čita sačuvane prijave bez kreiranja perioda i označava nacrte. Postojeći
`/portal` za fiskalizaciju zadržava svoje guardove i tokove.


## Pokretanje regresionih testova (2026-10-02)

- `npm test`: svi `tests/*.test.ts`, brisanje nacrta fakture, matrica prava i
  pokrivenost purge-a. Ne treba baza niti pristup fiskalnom ili mail servisu.
- `npm run test:accounting`: samo novi PDV/početni saldo unit testovi.
- `npm run test:db`: nalozi/KIF/KUF/PDV/izvodi, konkurentnost, puni OFFICE tok,
  storno, klijentski portal, osnovna sredstva i mail uvoz.
- `npm run test:all`: oba skupa, prekida se na prvoj grešci.

Za integracione testove napraviti posebnu PostgreSQL bazu čiji naziv sadrži
`_test`, postaviti `TEST_DATABASE_URL` na njenu konekciju i primijeniti migracije:

```bash
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
npm run prisma:generate
npm run test:all
```

Ne koristiti produkcijsku bazu. Runner preusmjerava DATABASE_URL samo u testnim
procesima; ne mijenja `.env`. Nije potreban seed: testovi prave vlastite podatke.
Većina skripti radi rollback, a test stvarne konkurentnosti koristi dvije
transakcije i uklanja isključivo svoje fixture zapise u finally bloku.
Sesije su simulirane; poslovne akcije i ORM izvršavaju se stvarno. Fiscal API
odgovori i mailbox su simulirani, pa ovo nije potvrda stvarne fiskalizacije.

GitHub Actions koristi privremeni PostgreSQL 16, primjenjuje migracije i pokreće
isti skup na Linuxu. Zasebno pokreće testove XML izvoza i XSD validaciju
na Windowsu i macOS-u. Browser interakcije i prijava nisu obuhvaćene
ovim runnerom. Nema izmjene zahtjeva da se TypeScript provjeri prije commita.


### Profil agencije i ugovorne strane

`/agencija/podesavanja/agencija` uređuje agenciju iz sesije, nezavisno od work
konteksta; dozvoljen je samo admin_agencije. Akcije zaključavaju agenciju,
provjeravaju verziju i upisuju audit u istoj transakciji. Aktivni bankovni računi
imaju parcijalne unique indekse za broj i jedan glavni račun; brisanje je soft.
FirmaUgovor čuva JSON podatke obje strane, uključujući glavni račun agencije.
Štampa čita snapshot; eksplicitni checkbox pri snimanju ugovora preuzima nove
podatke. Migracioni backfill čuva stanje u trenutku migracije, ne istorijsko stanje.
Trajno brisanje firme briše ugovor sa snapshot-ima, ali čuva račune agencije.


Predložak štampe ugovora je `accounting-contract-template.ts` (13 članova iz
korisničkog Word-a), a promjenljive vrijednosti renderuje `AccountingContractDocument`.
Ne koristi HTML iz baze, pa su unijete vrijednosti React-escaped. Datum zaključenja
je zaseban od početka primjene. Plaćanje je ili `dan_placanja` u mjesecu ili
`rok_placanja_dana` od fakture; akcija briše neizabranu varijantu. `nadlezni_sud`
je uneseni tekst, ne izvodi se iz grada. Klijentski snapshot uključuje samo ime
aktivnog izvršnog direktora, bez njegovog JMBG-a. Starim snapshot-ima ne dodaje se
trenutni direktor bez eksplicitnog osvježavanja ugovora. Dodatna polja su u istoj
tabeli firma_ugovori, pa postojeći purge briše i njih.


### Statistika rada agencije

Statistika se računa čitanjem postojećih evidencija, bez posebnih zbirnih tabela.
Godina dolazi iz globalnog konteksta uz filter godine/mjeseca/firme. Firma scope
je agencija + aktivne/neobrisane firme, za radnika i dodjela + prava pojedinačnih
modula. Mjesečni dokumenti i obračuni odvojeni su od trenutnog stanja ljudi i
ugovora. Broj naloga ne sabira se sa brojem izvora. Za KIF/KUF i izvode provjerava
se POSTED status i veza sa važećim POSTED nalogom; obračuni obuhvataju CALCULATED,
REVIEWED, POSTED i LOCKED. Test `check-agency-statistics.cjs` je dio DB runnera.


### Rokovi obaveza po firmama
`firma_rok_planovi` čuva admin izbor obaveza i početni mjesec; zadaci se računaju
za traženu godinu roka, a `firma_rok_zadaci` čuva ručne potvrde/napomene.
Jedinstveni ključ je firma + vrsta + godina/mjesec roka. Firma se zaključava
u transakciji, provjerava se verzija i piše audit. Radnici imaju pravo potvrde
za aktivne dodijeljene firme; klijenti nemaju pristup. Dokazi o obračunima
poštuju dodatna prava modula. Zadaci ne mijenjaju računovodstvene dokumente.
Bez emailova; početak postojećih planova je mjesec migracije u Europe/Podgorica.

Tabovi rokova biraju period obaveze, koji helper prevodi u godinu/mjesec roka.
Pregled učitava i prethodne godine od početka plana ili najstarijeg sačuvanog
zadatka; raniji dospjeli nezavršeni zadaci ostaju dostupni. `kontrola` je niz
ključeva godišnje kontrolne liste u `firma_rok_zadaci`, bez podređenih tabela.
Akcija kontrolne liste čuva potvrdu predaje; predaja čuva kontrolnu listu.
Obje koriste postojeće scope, transakcioni audit i provjeru verzije.


### Radna mjesta i ugovori o radu
Data migracija `20261101140000_globalne_pozicije_summa` nosi statički snimak
27 naziva/punih opisa sa postojećeg sajta (01.11.2026). Ažurira samo opis
istoimenog globalnog reda uz očuvanje ID-ja i aktivacije, ili dodaje nedostajući
red; poređenje koristi lower/btrim naziva. Ne mijenja agencijske redove/override,
zaposlene ili sačuvane ugovore. Jedna transakcija uz table lock i audit
`import_global_job` čuva prije/poslije; ponavljanje je no-op. Lokalno 23 nova,
četiri dopunjena i zadržani Knjigovođa: 28 globalnih. Migracija ne traži
kredencijale, spoljni pristup ili promjenu `.env`; struktura i purge ostaju isti.

`radna_mjesta` ima globalni red (agencija null), agencijski red ili override preko
`globalno_id`; unique agencija/globalno sprečava duple verzije. Zaposleni referencira
osnovni identitet, čitanje razrješava agencijsku verziju. Šifarnik nema firma_id i
ostaje poslije purge firme. `ugovori_o_radu` referencira zaposlenog i firmu; purge
briše ugovore prije zaposlenih. Snapshot čuva podatke i bezbjedno renderovan HTML
predloška, pa promjene šifarnika/zarade/firme ne mijenjaju već sačuvane dokumente.
Raspored određuje procenat na serveru; ugovoreni istek ne mijenja datum odjave niti
automatski zaustavlja obračun. Prava i zaključavanja važe na backendu, promjene
podataka zaposlenog/ugovora i audit se izvršavaju u jednoj transakciji.

### Dokumenti prestanka radnog odnosa
`otkazi_o_radu` je vezan za agenciju, firmu i postojećeg `plate_radnici` radnika. Snapshot (verzija predloška, podaci i escaped HTML) se snima zajedno sa odjavom u transakciji koja zaključava godinu i radnika. Sačuvani dokument nije elektronski potpis niti podnesena odjava. Reaktivacija ne briše istorijske dokumente; company-purge briše otkaze prije radnika. Štampa `/stampa/plate/otkazi/[id]` ponovo provjerava scope firme, dodjelu i pravo pregleda plata.


### Blagajna i putni nalozi
`putni_nalozi` pripada agenciji, firmi i poslovnoj godini. JSON čuva validirane
stavke, cente i snapshot podataka firme/zaposlenog bez JMBG-a. `putni_podesavanja`
pripada firmi; `putne_relacije` je zajednički agencijski override nad početnim
relacijama iz Excel GRADOVI lista. Kanonski ključ uključuje državu svakog grada
(`ME:BAR|RS:NOVI SAD`) i radi u oba smjera. Stari nepoznati gradovi ostaju bez
klasifikacije do ručne korekcije. Novi grad
nastaje unosom relacije; nema spoljnog servisa ni poziva naplate.
Zvanične strane dnevnice su statički prilog sa izvorom u `travel-countries.ts`;
firmine korekcije i domaća dnevnica su u JSON podešavanjima. Dokument čuva izabranu
državu i iznos. Gorivo je u centima, stopa sopstvenog vozila je gorivo × 25 u
jedinicama 1/10000 EUR/km, službenog 0; zaokružuje se tek iznos stavke. Nema
slobodnog teksta za vrstu vozila. Stari JSON obračuni se ne preračunavaju pri čitanju.
Mutacije zaključavaju firmu, relevantne godine i po potrebi agenciju za šifarnik;
provjeravaju izvorni kontekst, prava i reviziju. Audit je dio iste transakcije.
Purge uklanja dokumente i podešavanja prije firme/godine, a relacije ostaju.
Šema knjiženja je u firmi (`podaci.knjizenje`): šifre konta za dnevnice,
kilometražu i ostale troškove D, obavezu P i ID vrste naloga. Firmin override ima
prednost nad globalnim kontom. Knjiženje materijalizuje konta, validira partnera
(async izbor zaposlenog kao komitenta), jedinicu i period, i u istoj transakciji
kreira POSTED `TRAVEL_ORDER` / `PUTNI_NALOZI` nalog i jedinstveni FK `nalog_id`.
Godina naloga se određuje po datumu knjiženja od povratka nadalje; izvor zadržava
svoju poslovnu godinu. Puna obaveza se knjiži bez oduzimanja akontacije. Knjiženje
zahtijeva i `nalozi:post` i `putni_nalozi:post`. Povezani dokument/nalog je zaštićen
od direktnih izmjena i vraćanja u nacrt. Purge uklanja putne naloge prije naloga
za knjiženje. Putni nalog ne generiše KUF ni PDV. Aktivna šema knjiženja ima prednost nad lokalnim starim podešavanjima.
Označeni troškovi KUF-a ostaju u snimku. Isti obračun ih izuzima u obrascu i na serveru, a prije knjiženja se iznosi ponovo provjeravaju.
Tabela `putne_isplate` povezuje putni nalog sa stavkom obaveze u BLG ili izvodu.
Dozvoljena je jedna aktivna veza za akontaciju i jedna za razliku. Negativna razlika je povrat.
Firma i godina se zaključavaju prije promjene. Uklanjanje veze izvoda ostavlja knjiženje izvoda i audit ranije veze.
Pri trajnom brisanju firme isplate se uklanjaju prije putnih naloga i stavki glavne knjige.


### Sačuvani MAPR podaci KUF batch importa
`mapr_import_podaci` čuva uspješan normalizovan serverski odgovor po agenciji,
firmi, godini i fiskalnom identitetu (IIC/PIB/vrijeme). Snapshot se upisuje prije
pokušaja KUF kreiranja, pa izbor konta ili popravka PDV postavki ne ponavlja mrežni
poziv. Neuspjeli odgovori se ne pamte. Jedinstveni ključ i createMany skipDuplicates
čuvaju prvi odgovor pri konkurentnim upisima, sa transakcionim auditom.
Čitanje je iza postojećih scope/prava/year/book provjera; browser šalje linkove
i konta, nikada pouzdane podatke računa. Keš nije poslovni dokument i nema
uobičajeni tok poslovnog brisanja. Uspješan KUF upis u istoj transakciji fizički
uklanja snapshot, a rollback ga zadržava. Duplicate putanja čisti ranije zaostatke.
Audit čuva broj uklonjenih redova bez payload-a. Purge briše preostale redove prije
firme/godine. Nema djece/FK prema KUF zapisu. Ponovni uvoz nakon brisanja KUF
nacrta zahtijeva novo MAPR čitanje jer je privremeni snapshot već potrošen.

### Datirana pravila plata — Euro model 2027

Porez i doprinosi ostaju u postojećim globalnim tabelama `plate_porez_razredi`,
`plate_doprinos_stope` i `plate_osnova_stope`. Migracija `20261212120000_payroll_euro_2027`
zatvara prethodne razrede/PIO/ZZZ redove 31.12.2026. i dodaje predložene stope
od 01.01.2027: porez 0% do 700 EUR, 9% iznad, PIO/ZZZ 0%. Ostala davanja i
porezi posebnih osnova ostaju prethodni. Nema novih tabela niti promjena company-purge FK redoslijeda.

`payrollRuleDate` bira prvi dan mjeseca zarade koji aplikacija izričito šalje u
`calculatePayrollLine`, uključujući kopiranje. Datum obračuna/isplate i IOPPD
period ostaju posebna postojeća polja; ovim paketom nije promijenjena logika
izvještajnog perioda. Direktni pozivi bez perioda zadržavaju eksplicitni datum
radi kompatibilnosti. `detalji.ruleSelection` čuva period, datum izbora, datum
obračuna, poreske razrede i stope doprinosa/prireza; posebna osnova već ima
snapshot pravila/stope. Ranije sačuvani rezultati se ne prepisuju. Nulta stopa
ne znači nedostajući red. Konfiguracija sa prazninom/preklopljenim razredima ili
nedostajućim/duplim potrebnim globalnim doprinosom odbija se prije računanja.
Opisna osnovica bez nenulte obaveze ne zahtijeva pretpostavku o iznosu.

Podešavanja → Pravila po periodima imaju pregled globalnih redova sa datumima
važenja. `npm run test:payroll-euro-db` zahtijeva izolovani `TEST_DATABASE_URL`.
Provjerava stvarnu migraciju, ponavljanje i posebne osnove 047/048/065/066/079;
postojeći payroll lifecycle i copy DB testovi provjeravaju tokove aplikacije.

Izvori provjereni 12.12.2026: [EPA 1275](https://zakoni.skupstina.me/akta/a-26938495-50a3-486a-904b-12398647adb4)
i [EPA 1278](https://zakoni.skupstina.me/akta/a-0f1e0ef8-201e-48c8-b946-e3aa2f1ed8d3), oba u proceduri.
Izbor prema mjesecu je izričit zahtjev korisnika za ovu pripremu. Prije
produkcijske primjene potvrditi konačne zakone, datum i zakonski prelaz po
svakoj obavezi. Kontrola minimalca je dodata zasebnom migracijom `20261212140000_payroll_minimum_control`.
`radna_mjesta.kvalifikacije` je datirana JSON istorija zahtijevanog nivoa, sa agencijskim
override-om kroz postojeći šifarnik i audit. `plate_obracun_radnici.minimalac_podaci`
čuva potvrdu odgovorne osobe i pravni/dokumentarni osnov; `minimalac_kontrola` čuva
primijenjeni nivo/datum, zaštitu, fond/sate, relevantni neto, isplatu i razliku.
Nema novih tabela/FK; postojeći purge briše podatke obračunskog radnika.

`payroll-minimum.ts` računa minimum u centima. Standardni relevantni neto je osnovna
zarada 001 uz prethodne POSTED iznose istog mjeseca; dodaci po podšiframa se ne uključuju
automatski. Sastav se eksplicitno potvrđuje; relevantni neto se može dodatno umanjiti
za potvrđene isključene komponente, ali ne povećati iznad stvarne osnovne zarade 001. Zaštita koristi veći od trenutnog i
potvrđenog istorijskog nivoa iz 31.08.2026, uz potvrdu istih poslova/ponovnog zaposlenja,
i prestaje u kontroli poslije 2027. Proporcija koristi postojeći raspored radnika i fond
tek poslije potvrde. Naknade zahtijevaju poseban potvrđen minimum/neto/osnov; relevantni
neto ne može preći stvarni obračunati mjesečni neto. Refundacija se ne određuje automatski.
Promjena kvalifikacije unutar mjeseca blokira automatsku kontrolu.

`payroll-minimum-control.ts` učitava firmni scope i efektivno agencijsko radno mjesto.
Obračun sa nedostatkom/manjkom ostaje DRAFT; iznosi ostaju za pregled i korekciju.
Knjiženje ponavlja kontrolu pod zaključavanjima, pa ne vjeruje ranijem statusu/snapshotu.
Potvrda zahtijeva plate/update, verziju, otvorenu godinu/PDV i audit u istoj transakciji.
POSTED/LOCKED prikaz koristi sačuvani snapshot. Kopiranje ne nasljeđuje mjesečnu potvrdu,
pa ciljni obračuni od 2027. čekaju novu kontrolu. `npm run test:payroll-minimum-db`
izvršava stvarne akcije i purge sintetičke firme uz rollback na izolovanoj bazi.

Konačni IOPPD zahtjevi i zakonski prelaz i dalje ostaju za potvrdu prije produkcije.

### Grupno kopiranje plata

`/agencija/plate/kopiranje` koristi izričite mjesece i servis `payroll-copy.ts`,
bez čitanja ili promjene aktivnog firma/godina konteksta. Scope je agencija i
presjek dodjela/prava plate view/create/update. Jedna označena firma je jedna
transakcija sa ponovnim provjerama, zaključavanjem godine/izvora/perioda,
verzijom izvora i auditom. Postojeći ciljni redovni obračun blokira duplikat.
Preuzeti ulazi računaju se postojećim `calculatePayrollLine` algoritmom kroz
istu DB transakciju; kopije odmah imaju CALCULATED i nemaju izvorni nalog.
Više izvora iste firme dijeli mjesečnu poresku istoriju. Datum se pomjera prema
ciljnom mjesecu uz kraj mjeseca i relativni pomak datuma isplate. Fond sati i
ulazne stavke preuzimaju se jer korisnik izričito bira nepromijenjene plate.
Nema novih tabela. Regresije su `check-payroll-copy.cjs` (rollback) i
`check-payroll-copy-concurrency.cjs` (zaseban TEST_DATABASE_URL), uz postojeći
payroll lifecycle i testove algoritma.

### Zatvaranja otvorenih stavki (2026-11-02)

`settlements.ts` upravlja vezama D/P stavki naloga, a `settlement-plan.ts` čistim
predlozima. `zatvaranja_stavki` čuva pozitivni iznos, efektivni datum i datum
poništavanja, izvor, snapshot i izvršioca. Firma i izvorni nalozi/stavke se
zaključavaju; scope/prava i preostala kapaciteta provjeravaju se u transakciji.
Zatvaranja su dozvoljena u zaključanoj godini jer ne mijenjaju GL. `EXACT`
traži mutual-unique par; `OLDEST` se potvrđuje uz fingerprint stanja.

`prenosi_otvorenih_stavki` referencira zbirni opening nalog i kanonske izvorne
stavke. U novoj godini razrada zamjenjuje zbirni red u pomoćnoj evidenciji;
kontrola po kontu/partneru sprečava dupliranje ili pogrešan zbir. Preneseni izvor
je zaštićen od izmjene. Poništeni nepreneseni izvor može nestati pri brisanju
nacrta, uz SET NULL na istorijskoj vezi i sačuvan snapshot.

`bank-settlements.ts` pravi read-only predloge i potvrđuje veze u transakciji
POSTED izvoda. Ručni nalog ima prednost nad parserom. Legacy alokacije imaju
projekciju i jedinstveni izvor_ref pri prenosu; KIF/KUF plaćanje ne sabira oba
izvora. Reopen poništava veze uz audit i refresh statusa. Company purge prvo
uklanja prenose i zatvaranja, zatim izvore. IOS renderer ostaje naredni korak.

### Prijava poreza na dobit (2026-11-08)

`/agencija/zavrsni-racun/porez-na-dobit` je ručni PD/PG1/PG2 obrazac.
`corporate-tax.ts` je zajednički čisti obračun u centima; server prihvata samo
ulazna polja i ponovo računa rezultat. Računovodstveni kapitalni 3/4 i poreski
42/43 su nezavisni. PG prenos ograničen je dobiti; poreske stope računaju se
po pragovima uz cjelobrojno zaokruživanje. Prevelike olakšice se odbijaju.

`corporate-tax-service.ts` provjerava agenciju/dodjelu firme i prava modula
zavrsni_racun za view/create/update/export. JSON snapshot pravila/ulaza/vrste
prijave i revizija žive na poslovne_godine, uz migraciju
20261108120000_porez_dobit_prijava. Save zaključava firmu/godinu i kontroliše
reviziju i zaključanu godinu, sa auditom u istoj transakciji. XML izvoz koristi
sačuvanu verziju i stvarni period godine; izvoz je dozvoljen i nakon zaključavanja.
Purge uklanja snapshot postojećim brisanjem godine. Nema novih poslovnih tabela.

XML struktura prenosi format starog korisničkog modula (PD + Iznos1–59 i PG1/PG2),
uz popunjen period i ponovljen obračun. Vrsta prijave i obveznik potvrđuju se
na portalu; stvarni portal uvoz/XSD nijesu verifikovani. Podržano 2025–2026;
2027 je blokirana do usklađivanja verzije pravila. Nema automatskog knjiženja,
podnošenja prijave. Nova prijava dobija redove 1/2 iz tekućeg AOP A244
bilansa uspjeha (rezultat prije poreza), uključujući ručne korekcije i cente.
A260 se ne koristi jer sadrži porez i ostali rezultat. Sačuvani ulazi imaju
prednost; eksplicitno preuzimanje mijenja samo 1/2 i traži novo čuvanje. Testovi: corporate-tax.test.cjs i
rollback check-corporate-tax.cjs, uključujući API/SSR i stvarni purge.

PD red 5 koristi tekući A210a bilansa uspjeha, uključujući sačuvane korekcije.
Red 6 koristi snapshot jedine potvrđene OA revizije sa istim agencija/firma/godina
scope-om i periodom. Preuzima result.total + result.extraWriteOff u centima,
kao ukupan iznos OA; ne preuzima istorijsku amortizaciju niti taxableIncome.
Za OA se dodatno provjerava osnovna_sredstva/view. Nacrt, nedostajući, nepotpun
ili neispravan snapshot nijesu automatska nula: izvor je označen nedostupnim
i moguć je ručni unos. Nova prijava inicijalizuje dostupne 5/6, a sačuvana
zadržava sve unose dok korisnik ne izabere posebno preuzimanje amortizacije.

### OS kontrole završnog računa (2026-11-08)

`fixed-assets-final-controls.ts` daje read-only grupu Osnovna sredstva za
Kontrole. Stranica prvo provjerava agenciju/dodjelu firme/godinu i pravo
zavrsni_racun/view; novi izvori se čitaju samo uz osnovna_sredstva/view.
Bez tog prava rezultat je upozorenje, bez poslovnih detalja. Upiti su scope-ovani.

Par čine POSTED OS obračun sa aktivnim POSTED nalogom ili legitimnim ZERO_AMOUNT
(ili neto konto 540 iz POSTED GL bez početnih/završnih naloga) i potvrđeni OA
sa validnim snapshot periodom/rezultatom. Iznosi se ne porede, potvrđen nulti
OA je važeći obračun; nacrti nijesu završeni obračuni. Godišnji buildAssetBatch
određuje stvarno obračunljiva sredstva sa istim pravilima kao OS modul.
Za njihove intervale traži se potpuno aktivno POSTED pokriće, bez rupa;
računovodstvena i poreska amortizacija moraju postojati. Zemljište/neaktivirana
sredstva/vanperiodska sredstva se preskaču; nulti godišnji obračun ne traži novi
trošak. Neispravni parametri dobijaju grešku. Ove kontrole utiču na prikazani
ukupni status, bez izmjene server actions za zaključivanje/arhiviranje.

### Šema konta PD prijave (2026-11-08)

Agencija.porez_dobit_konta + porez_dobit_konta_verzija čuvaju JSON agencijske
šeme za 3/4/7/8/9/11/12/13/15a/15b/19/20/25/31/49a/49b. Pozicija ima prefikse,
izuzetke i DEBIT/CREDIT neto smjer; prazna nema automatski iznos. Stroga validacija
odbija druge/duple pozicije i formule. Save samo aktivni admin_agencije unutar
iste aktivne agencije, row lock/revizija/audit u transakciji. Podešavanja nijesu
vezana za godinu i ne mijenjaju postojeće prijave, uključujući zaključane godine.

corporate-tax-accounts.ts računa cente i neto prihode klase 6 (P−D, minimum nula).
Preklopljeni prefiksi se računaju jednom, izuzeci imaju prednost. Za 19 je limit
1%, za 20 0,1% prihoda; limit se zaokružuje half-up na cent, a ulaz je max(trošak
− limit, 0). Ostale pozicije uzimaju nenegativan neto iznos podešenih konta.
Reader u corporate-tax-accounts-service.ts grupiše POSTED promet po kontu,
bez obrisanih, početnih i završnih naloga; agency scope ide i preko firme kako
bi se obuhvatili stari nalozi sa null agencija_id. Caller prvo provjerava
work-context/dodjelu/pravo pregleda završnog računa. Nema učitavanja partnera.

Nova prijava inicijalizuje podešene ulaze; sačuvana ostaje nepromijenjena dok
korisnik ne izabere Preuzmi iz podešenih konta i novo čuvanje. UI prikazuje
verziju šeme, prihode, trošak, limit i višak. Migracija 20261108140000 dodaje
samo agencijske kolone; company purge čuva šemu bez firmi/FK. Testovi uključuju
pragove/cente/prefikse/status/scope/prava/audit rollback/reviziju/SSR i purge.

Dopuna 2026-11-13: JSON šema ima jedan zajednički ključ `x16_37` za konta
obaveza klase 4; odvojeni `x16`/`x37` ključevi podešavanja se odbijaju.
Legacy čitanje dopunjava prazan zajednički red, upis traži novu kompletnu šemu.
Nema nove kolone/migracije niti promjene company purge toka.

`calculateTaxLiabilities` iz POSTED glavne knjige sabira početni P−D saldo,
tekuće obaveze i stvarne isplate odvojeno po kontu. Isplate prvo pokrivaju
početni dug: `x37 = min(početni dug, isplate)`, a
`x16 = max(tekuće obaveze − max(isplate − početni dug, 0), 0)` po kontu.
Početni dug na izabranim kontima predstavlja ranije poreski nepriznate iznose,
što je navedeno uz podešavanje. Ne prati se šema rashoda niti se stari dug
ponovo dodaje u 16. Obračun koristi cente i ne prelama salda između konta.

Reader obuhvata samo aktivne POSTED naloge iste firme/agencije/godine i
datume unutar njenog perioda, uključuje OPENING_BALANCE, izostavlja FINAL_ACCOUNT.
Za isplate prepoznaje BANK_STATEMENT/CASH_REGISTER uz pokriće protivstavkama
grupe 24, kao i ručne naloge čije su sve ostale protivstavke grupa 24.
Povraćaji/crvena storna umanjuju isplate; negativni potražni obračuni koriguju
tekuće obaveze. Dugovna knjiženja bez jasne isplate, preknjiženja obaveza,
avansi i negativni/neusaglašeni saldi ostavljaju 16/37 bez automatskog predloga
i prikazuju nalog/konto za provjeru. Ostale pozicije nastavljaju preuzimanje.
Nova prijava dobija dostupne 16/37, postojeća ih preuzima samo eksplicitno;
pregled prikazuje početni/tekući dug, isplate i oba preostala dijela po kontima.
Sačuvani snapshot, XML, prava, zaključavanje i audit ostaju postojeći tok.

### PDF i fiskalna e-mail dostava (2026-11-20)

Puppeteer/Chrome generiše PDF iz lokalnog escapovanog HTML-a, bez JavaScript-a i bez mrežnih zahtjeva renderera. Izvještaji i XLSX dijele `fiscalReportSheets` i jedan učitani bounded snapshot. PDF limit je 2.000 računa/10.000 stavki, HTML 8 MB i izlaz 10 MB; veći obuhvat se eksplicitno odbija. Konačni PDF računa ponovo čita potvrđeni Fiscal API detalj, provjerava firmu/okruženje/ID/IKOF/JIKR i iznose, koristi istorijski issuer snapshot i tačan API QR URL. Ne zove create/fiscalize/retry.

`fiskalne_dostave` čuva pripremljene nepromjenjive bajtove, SHA-256, izvor/filtere, firmu/godinu/autora, primaoce i status. POST priprema prilog (DRAFT), poseban POST potvrđuje slanje (QUEUED). Atomskim uslovnim update-om sprečava se dupli klik. Worker iz instrumentation na 15 sekundi preuzima jedan posao, provjerava aktuelnu agenciju/firmu/korisnika/dodjelu/prava i hash, pa šalje baš pregledani prilog. SMTP ima fiksni sistemski From i TLS. ACCEPTED znači prihvaćeno od SMTP servisa, ne isporučeno/pročitano; djelimičan ili nejasan ishod je UNKNOWN. Prekinut SENDING nakon 10 minuta ostaje UNKNOWN bez automatskog retry-ja. Svjesno ponovno slanje pravi novi DRAFT sa istim bajtovima i novim auditom. Kontakti su isključivo firmni, opšti ili vezani za kupca dokumenta; nema izmjene globalnog komitenta. Brisanje kontakata je soft delete.

Prilozi pripreme ističu za 24 sata; nakon potvrde čuvaju se do 30 dana, zatim worker uklanja bajtove uz zadržavanje istorije dostave. Preuzimanje uvijek ponavlja scope/prava; nema javnih linkova. Limit 100 priprema/100 potvrđenih dostava dnevno po firmi i 500 aktivnih kontakata. Granice kontakata i dostave važe nezavisno od zaključavanja knjigovodstvenih dokumenata; slanje nikad ne mijenja račun ili knjiženje.

Operativno: `npm ci` preuzima Puppeteer Chrome (ne preskakati njegov install script), ili podesiti `PUPPETEER_EXECUTABLE_PATH` na sistemski Chrome/Chromium. Linux mora imati Chrome sistemske biblioteke, sandbox i Unicode fontove. Nije dodat `--no-sandbox`. Podesiti postojeći SMTP sa dozvolom za sistemsku adresu `admin@summasummarum.me`; fiskalna dostava je dodatno opt-in preko `FISCAL_MAIL_ENABLED=true`. `.env.example` ostavlja false. Worker radi unutar dugotrajnog Node procesa; nije predviđen za serverless bez zasebnog trajnog workera. Pri više procesa claim/CAS sprečava duplu obradu. Bez podešenog slanja UI i dalje omogućava pripremu i preuzimanje priloga, ali ne potvrdu u red. Stvarni SMTP nije testiran u ovoj sesiji; testni transport je simuliran.

Nova migracija je `20261120120000_fiscal_delivery`; obje tabele uklanjaju se prije firme u company purge-u i obuhvaćene su postojećim transferom agencije po firma_id. Uloga klijenta dobija odvojene platformske grupe za mail faktura, mail izvještaja i uređivanje adresara. Postojećim nalozima prava se ne proširuju automatski. Agencijski radnik dobija odgovarajuće module/akcije kroz postojeću matricu; admin agencije koristi svoje postojeće pravo unutar svoje firme.

Provjere: `npm run test:fiscal-pdf` generiše sintetičke PDF-ove i rastere u `/tmp/fiscal-pdf-qa`; `node scripts/check-fiscal-delivery.cjs` provjerava bazu uz potpuni rollback i bez SMTP/API-ja. Nije potrebno dijeliti stvarne račune radi regresija.

- Brisanje neuspjelog fiskalnog nacrta: `outgoing-invoice-delete.ts` provjerava
  scope, godinu/PDV period i zavisnosti pod advisory/year lock-om. Failed bez
  JIKR-a nije dovoljan: koristi postojeći read-only ključ za detalj i **sve**
  stranice razmjena bez outcome/vremenskog filtera. Odbijanje se dokazuje samo
  stabilnim `Complete/Rejected/Completed` zapisima za isti invoice/company/env.
  Svaki Accepted (čak i kada je lokalni završetak Failed), timeout, nepoznat ili
  nepotpun pokušaj, prazan/dupliran/skraćen/promijenjen skup blokira brisanje.
  Dva prolaza istorije i ponovni detalj otkrivaju promjenu tokom provjere;
  to nije tvrdnja o distribuiranoj transakciji sa Fiscal API-jem. Ograničenje
  provjere je 500 zapisa/20 stranica; prekoračenje zahtijeva zasebnu provjeru.
  Ako je coverage.partial, traže se validna Live granica, CreatedAt dokumenta
  poslije nje i isključivo Live porijeklo. Stariji/nepotvrđeni dokaz ne daje
  dozvolu. Odsutan read ključ ili `invoices:read`/`exchanges:read` takođe blokira
  brisanje, bez fallback-a na write ključ ili automatske promjene prava.
  Bez udaljenog ID-ja dozvoljene su samo poznate greške prije kreiranja;
  generička greška/timeout nije dokaz. Soft delete i transakcioni audit čuvaju
  broj, API ID, pokušaje i provjerene exchange ID-jeve. XML, fiskalni dokument
  i arhiva na API-ju se ne brišu. Lista vodi na potvrdu u detaljima.
