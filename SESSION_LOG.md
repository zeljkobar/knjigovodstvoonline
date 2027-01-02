# SESSION_LOG.md — bilješke poslije većih sesija

### 2027-01-02 — Provjera objave CG 2027

- Dodat obavezan postupak u AGENTS.md. Servis prepoznaje samo kompletan pregledani paket 22 migracije od 171 do 193. Proba na izolovanom PostgreSQL-u uključuje privatnu obnovu, očuvanje konta 2430, prava aplikacije i grešku na posljednjem upisu u istoriju uz poništenje cijelog paketa. Simuliran je prekid pri zamjeni klijenta. Serverska proba i stvarni deploy su odvojeni koraci.

### 2027-01-02 — KUF Gotovina na BLG

- Migracija `20270102070000_kuf_gotovina_blg` dodaje globalni izbor CASH_REGISTER za CG 2027 kada nedostaje. Postojeća globalna postavka, izuzeci agencija i firmi i status aktivacije ostaju sačuvani. Nema promjena strukture tabela.
- Provjeren je prazan sistem, ponovni upis, čuvanje ranijeg izbora, knjiženje i brisanje za domaćeg i ino dobavljača te povratak na UR pri uklanjanju globalnog izuzetka. Migracija je primijenjena i lokalno uz obnovu Prisma klijenta, provjeru prava i restart razvojnog servera.

### 2027-01-02 — Lokalna aktivacija i provjera nasljeđivanja

- Lokalno aktiviran CG 2027 uz revizijski trag i postojeći BLG za KUF Gotovinu. Provjereni su prelaz iz 2026. i svih 2.970 vrijednosti za devet firmi. Lokalno nisu otvarane godine niti knjiženi probni dokumenti.
- Na izdvojenom PostgreSQL-u provjerene su dvije agencije i četiri firme, uključujući firmu dodatu nakon izmjene šeme. Dodata je provjera svih 20 grupa, izuzetaka, resetovanja, prava i revizijskog traga. Proširena provjera se pokreće opcijom `--all-fields` skripte `scripts/check-scheme-inheritance.cjs` na zasebnoj testnoj bazi.
- Ispravljeni su nezavisno nasljeđivanje konta i vrsta naloga banaka i identifikator obrisanog izuzetka u revizijskom tragu. Provjerene su kolizije konta za NIV, POP i OTP i knjiženje i brisanje gotovinskih računa sa BLG i UR.
- Prošlo je 645 testova, 69 integracionih provjera na novoj bazi sa 192 migracije i proširena provjera sa 2.147 uspješnih akcija i odgovarajućim revizijskim zapisima. Lokalna aplikacijska uloga nema pristup istoriji migracija. Poređenje 2.833 kolone prema tabeli, nazivu, tipu i dozvoli za NULL nije pokazalo razlike.

### 2027-01-02 — Grupa 20, ZR i prenos rezultata

- Dodat pregled prihoda, rashoda, ručnog poreza i neto rezultata. Jedan nacrt ZR uz ponovnu provjeru salda, kontrolu duplog poreza, audit, obnovu i zaštitu prenosa. PS objedinjuje rezultate sa ranijim saldima. Kontrole prikazuju naknadni promet.
- Na izdvojenom PostgreSQL-u provjereni su 2026 → 2027 uz mapiranje i 2027 → 2028 uz dobit, gubitak, nulu, razliku od centa, već knjižen porez, obavezne partnere i jedinice, izmjene šeme, zaključavanja i promjene prometa. Tri paralelna zahtjeva dala su po jedan ZR i PS i po jedno knjiženje. Provjereni su i prikazi ZR, kontrola i PS.
- Prošlo je 645 testova iz npm test i 68 poziva paketa za bazu prema docs/architecture.md na svježoj testnoj bazi. Stariji testovi van grupe 20 nemaju svi pripremljene pretplate za režim uključene provjere. Posebni test scripts/check-final-closing.cjs prolazi i sa uključenom provjerom. Završne ciljane provjere ponovljene su nakon odvajanja provjera ZR od učitavanja šema.

### 2027-01-02 — Grupa 19, putni nalozi

- Dodati PN i 5298, raspored troškova po vrsti, isključenje KUF-a, obračun akontacije i ostatka, povrat viška, povezivanje banke, blagajnički nalozi i štampa. Postojeći redosljed sistemskih vrsta očuvan zbog čitanja završnog naloga u izvještajima.
- Test u izdvojenoj bazi je potvrdio da se hotel 100 € + 21 € PDV-a iz KUF-a ne ponavlja u PN i da PDV ostaje isti. Provjereni domaći i strani put, zbirna obaveza, gotovina, izvod, kontrola perioda i ponovljenih isplata, nasljeđivanje, štampa i trajno brisanje. Provjerena rezervna kopija, lokalna migracija i restart.

### 2027-01-02 — Grupa 18, osnovna sredstva

- Dodati nalog OS, grupna prodaja i rashodovanje, ugovor, štampa, storno, amortizacija do dana prije isknjiženja, povezivanje KUF-a i uvoz početnog stanja.
- U izdvojenoj bazi provjerene dvije kartice iz zajedničkog SEP naloga, pojedinačni dobitak i gubitak, mješovita prodaja uz nepromijenjenu PDV prijavu, direktna prodaja iz kartice, zaključavanja, poništavanje, KUF, razlika od centa u PS i trajno brisanje firme. Lokalna baza je sačuvana prije migracije i server ponovo pokrenut.

### 2027-01-01 — Grupa 17, plate

- Povezana šema knjiženja plata sa virmanima i predlogom za odliv na 820-30000-74. Provjereni su iznosi po obavezama, gotovina, dva mjesta uplate prireza, dupli mjesečni doprinos, odstupanje od centa, sačuvane ispravke štampe i uplata 200 € na izvodu.
- U izdvojenoj bazi nova šema je u transakciji provjerena na potvrđenom periodu 2026. Za redovan rad zbirni virman iznosio je 164,17 € sa doprinosom od 25,17 €. Za tri vrste ugovora korišćene su kontrolne stavke od 1.000 € po obračunu. Testovi šeme i izvoda obuhvataju i 2027. godinu.
- Prošla su 644 testa i 66 provjera baze, TypeScript, ESLint izmijenjenih fajlova i provjera pokrivenosti brisanja firme.
- Nakon rezervne kopije lokalne baze primijenjena je migracija, obnovljen Prisma klijent i ponovo pokrenut lokalni server. Produkcija i aktivacija plana ostaju odvojeni koraci.

### 2027-01-01 — Grupa 16, izvodi

- Dodata posebna numeracija po banci i odvojena pravila po planovima. Lokalna migracija poslije provjerene kopije sačuvala je svih šest podešavanja u starom planu. Lokalni server je ponovo pokrenut.
- U izdvojenoj bazi provjerena dva XML izvoda istog broja, prenos 123,45 u oba smjera i zatvaranje 24192, ponovni uvoz, POS bez razdvajanja, zasebna provizija, pazar, gotovina i zabrana duplih konta i vrsta. Prošli su testovi kontnih planova, prethodne godine, šema, kompletni npm test i test:db, provjera tipova i ESLint za izmijenjene fajlove.

### 2027-01-01 — Grupa 15, PDV prijava

- Nalog PDV zatvara izvorna konta po stopama. Obaveza i kredit koriste 4790. Za dati avans koristi se konto povezanog KUF knjiženja, uz posebnu analitiku 2731 za 15%. Dodata je provjera ručnih polja 21 i 22.
- U testu redovne nabavke i datog avansa šest konta je zatvoreno na nulu, a kredit na 4790 je 85 €. Provjereni su i različiti mjeseci avansa i konačne fakture, uvoz, POP i OTP, XML, zabrana ponavljanja, otključavanje, uplata na 4790 i zaštita ulaznog PDV-a.
- Prošlo je 640 testova i svih 66 provjera baze u čistom testnom okruženju. TypeScript, ESLint izmijenjenih fajlova i pokrivenost brisanja firme su prošli. Napravljena je lokalna rezervna kopija, primijenjene su dvije migracije, obnovljeni Prisma klijent, prava i razvojni server. Aktivacija CG 2027 ostaje za kasnije.

### 2027-01-01 — Grupa 14, otpis robe

- Dodati robni i zbirni OTP, puni, djelimičan i neoporeziv tretman, zapisnik sa komisijom i kontrolisano poništavanje kroz dokument.
- Na izdvojenoj bazi provjereni su 500 € otpisa sa 100 € osnovice, tri stope u prijavi i XML-u, zajedničko zatvaranje sa POP, poništavanje, promjena lagera na drugoj stavci, snimci, štampa i brisanje firme. Prošlo je 636 testova i 66 provjera baze.
- Sačuvana je rezervna kopija lokalne baze, primijenjena migracija 20270102010000_otpis_robe i obnovljeni Prisma klijent, prava i razvojni server. Aktivacija šema ostaje za kasnije.

### 2027-01-01 — Grupa 13, popis robe

- Dodati POP za MP i VP, zbirne razlike bez artikala, posebna evidencija KIF-a i izdvojena konta izlaznog PDV-a na manjak.
- Na izdvojenom PostgreSQL-u provjereni su lager, prosječna stopa, višak, izuzeće, neobveznik, štampa, PDV redovi i XML, redovni KIF i manjak u istom mjesecu, zaključavanje, ponovno otvaranje, poništavanje i trajno brisanje firme. Prošlo je 630 testova i 66 provjera baze.
- Poslije provjere rezervne kopije primijenjena je lokalna migracija 20270102001000_popis_robe, obnovljena prava i Prisma klijent i ponovo pokrenut server. Globalna aktivacija ostaje za poslije pregleda grupa.

### 2027-01-01 — Grupa 12, prenos robe

- Uvedeno direktno knjiženje PRN između VP i MP, crveni storno povrata, prenos po jedinicama i kontima, obračun promjene MP cijene i zbirni prenos bez robnog.
- U izdvojenoj bazi provjereni su nasljeđivanje, cijene, sva četiri smjera, djelimičan i puni prenos, zaključavanja, odbijanje ponovljenog knjiženja i greške na drugoj stavci, vraćanje oba lagera, zbirna knjiženja bez modula Robno, nepromijenjena PDV prijava i trajno brisanje firme. Prošlo je 625 testova i 66 provjera baze.
- Lokalna baza je sačuvana prije migracije 20270101234500_prenos_robe. Poslije migracije obnovljeni su klijent i prava i pokrenut razvojni server. Aktivacija šema ostaje za kasnije.

### 2027-01-01 — Grupa 11, nivelacija i cjenovnik

- Uvedeni su crveni storno sniženja, direktno knjiženje NIV, potvrda ispod nabavne, izmjena veleprodajnog cjenovnika, zbirni obračun bez robnog i poništavanje uz kontrolu zavisnosti. Svi upisi i audit su u istoj transakciji.
- U izdvojenoj bazi provjereni su mješoviti iznosi, zaključavanja, greška na drugom artiklu, vraćanje ranije cijene, PDV prije i poslije, salda za obračun zaliha, zaštita naloga, štampa i trajno brisanje firme. Ugovor bez modula Robno provjeren je uz uključenu kontrolu pretplate. Prošli su 621 test i 66 provjera baze. Test administratorske pošte prošao je zasebno i u ponovljenom kompletnom prolazu poslije dva neuspjeha.
- Poslije rezervne kopije lokalno su primijenjeni migracija i prava, obnovljen je klijent i pokrenut razvojni server. Broj postojećih naloga, KUF računa i nivelacija ostao je isti.

### 2027-01-01 — Grupa 10 i crveni storno POV

- Usklađene strane povrata sa kalkulacijama. Uvedeni su potvrda razlike, odbitak prema izvornom KUF-u, ino povrat uz opcionu carinsku korekciju i kontrolisano brisanje sa obnovom lagera. Ispravljen prikaz negativnog prometa u Bilansima.
- Primijenjena lokalna migracija 20270101230000_povrat_crveni_storno poslije rezervne kopije, obnovljen Prisma klijent i restartovan server. Provjereni su iznosi po stranama naloga, saldo dobavljača, bruto bilans, PDV u drugom mjesecu, špediter i direktna carina, povrat po drugoj fakturi UK, prava, zaključavanja, zavisni promet, audit i trajno brisanje firme u testnoj bazi.

### 2027-01-01 — Grupa 9 i nalozi UK

- Dodata je uvozna kalkulacija sa više ino faktura po JCI, izborom tretmana carine i primaoca uplate, zaduženjem lagera, jednim nalogom UK i grupnim prenosom u KUF. Usklađeni su tretman firme van PDV-a i konto 1300 u šemi kalkulacija CG 2027.
- Lokalna migracija 20270101220000_uvozne_kalkulacije poslije rezervne kopije, regenerisan klijent i ponovo pokrenut razvojni server. Na izdvojenom PostgreSQL-u provjereni su obračuni, štampa, različiti mjeseci fakture i JCI, zaključavanje, duplikati, PDV, poništavanje i brisanje firme. Prošli su npm test i test:db.

### 2027-01-01 — Grupa 8 i nalozi AV

- Uveden je AV za avans i umanjenje uz IR za punu prodaju. Lokalna kopija baze sačuvana je prije migracije 20270101210000_avansi_av. Broj naloga ostao je 252. Razvojni server je restartovan, a aktivacija globalnih šema čeka završetak pregleda grupa.
- Na izdvojenom PostgreSQL serveru provjereni su domaći i ino kupac, tri stope, isti mjesec, djelimično korišćenje, zaključan januar, februarsko umanjenje uz promijenjenu šemu i nedostajući dokumenti. Za račun 363 € i avans 242 € prijave i XML daju 42 € u januaru i 21 € u februaru. Provjerene su kartice 4350, 4700 i 4720, jednokratni prihod i kontrola zastarjelog XML-a.
- Prošlo je 619 testova i 66 skripti provjere baze, provjera tipova, ESLint izmijenjenog koda i pokrivenost brisanja firme. Fiskalni servis i prenos u IRMS simulirani su bez slanja stvarnih dokumenata.

### 2027-01-01 — Grupa 7 i obračun zaliha

- Napravljena je lokalna kopija baze, primijenjena migracija i ponovo pokrenut razvojni server. Bez izmjena postojećih naloga i bez aktivacije šema.
- Na zasebnom PostgreSQL serveru provjerene su stvarne akcije fakture uz domaćeg i ino kupca, MP uz popust, VP, faktura bez lagera, traka, kupac iz trake i uplata po izvodu. Provjereni su iznosi naloga, nepromijenjena PDV prijava, ručna dopuna traka, popis, preklapanje, zaključavanje, zastarjeli pregled i poništavanje.

- Kod tri istovremena zahtjeva za isti godišnji obračun veleprodaje nastao je jedan nalog od 750 €. Odbijeno pravo knjiženja i simulirani prekid audita ostavili su bazu bez naloga obračuna. Prošlo je 619 testova, provjera tipova, ESLint izmijenjenih modula i pokrivenost brisanja firme. Test slanja obavještenja administratoru povremeno pada na provjeri pauziranja poslije simulirane SMTP greške. U uspješnom prolazu istog testa korišćena je svježa izdvojena baza.

### 2027-01-01 — KIF_TRAKA

- Provjeren prikaz šeme, ručni unos i izmjena, nalog za pazar i kupca, simulirani SEP i ponovni uvoz na izdvojenom PostgreSQL serveru. Račun 121 € u traci ostavlja prihod 100 € i PDV 21 € samo na pazaru. Bez migracije i bez promjene izabrane SEP knjige.

### 2027-01-01 — Carinska obaveza i odbitak uvoznog PDV-a

- Ispravljena dva obračuna. U aktivnoj šemi na računu se bira direktno plaćanje carini ili izabrani špediter firme. Provjerena kopija lokalne baze, primijenjena migracija i restartovan server. Istorijski podaci ostali su sačuvani.
- U izolovanoj bazi testirani unos i izmjena uvoza, provjera partnera, obje vrste obaveza sa i bez prava na odbitak, izvod, PDV prijava, XML, nalog, blokada neusaglašene prijave i trajno brisanje firme. Preglednik je provjerio 301 stavku u 20 grupa i promjenu izbora na KUF računu.

### 2027-01-01 — Dogovorene grupe 1–4

- Provjerena lokalna kopija, primijenjena migracija za 6128, automatsko plaćanje i razradu KUF-a, obnovljen Prisma klijent i restartovan server. Nema aktivacije šema ni promjena prethodnih knjiženja.
- Na odvojenom PostgreSQL serveru provjereni redovni virmani, gotovina i kartica za obje vrste dobavljača, MAPR, izmjena razrade, odbitak PDV-a, brisanje i KIF po vrsti prometa. Chrome je provjerio nasljeđivanje, 20 grupa, 300 stavki i opcioni prikaz razrade.

### 2027-01-01 — Globalne šeme i izuzeci

- Prije lokalne migracije provjerena kopija. Dodate šeme na tri nivoa, pregled izvora i preuzimanje razlika iz firme. Artikli i fakture razlikuju robu, proizvod i uslugu. Knjiženja razdvajaju stopu 0% i oslobođenje, kao i carinski PDV po stopama.
- Izdvojeni PostgreSQL i Chrome provjerili su aktivaciju, promjene, povratak, izolaciju, nevažeće verzije, različite periode, 20 grupa i 298 stavki. Provjereni su knjiženje mješovite KIF fakture, KUF, carina sa tri stope i odvojenim partnerom, konta kalkulacije i avansa, prenos izuzetaka i trajno brisanje firme. Prošli su paket od 611 testova, 66 provjera baze i dopunske ciljane provjere. Na lokalnoj radnoj bazi nema aktivnih šema ni novih naloga iz provjera.

### 2027-01-01 — Dopuna CG 2027 prema dogovoru o osam šifara
- Poslije provjerene sigurnosne kopije lokalno primijenjena migracija `20270101160000_konta_pdv_i_prihodi`. Dodato 25 analitičkih konta i precizirana dva naziva uvoznog PDV-a. Uz 98 pravila Priloga 2 dodato je šest predloga i dva ručna izbora. Šifre 6112 i 6113 mogu se razdijeliti prema stvarnoj vrsti i stopi prometa.
- Provjera devet firmi potvrdila je da su 0231 i 2421 dostupni. U šemama još 19 veza koristi stare šifre 274, 4398, 522 i 5507 sa predloženom zamjenom, a sedam veza koristi 6112 ili 6113. Zajedničke šeme nijesu prepisane. Kontrolni zbirovi CG 2026, starih veza, obrazaca, šema, pravila Priloga 2, naloga i 3.690 stavki su nepromijenjeni.
- Prošlo 611 testova i 66 provjera baze, uključujući probni uvoz iz Primatecha, odbijanje pogrešnog izbora i raspodjelu do centa. Provjereni i prikaz u Chromiumu, probne šeme faktura i storna, ponovna migracija sa prilagođavanjima, tipovi, Prisma i obuhvat brisanja firme. ESLint prijavljuje tri ranija upozorenja u IRMS proširenju. Razvojni server je ponovo pokrenut. Bez objave.

### 2027-01-01 — Dopuna analitike CG 2027
- Upoređeno svih 1.559 starih stavki. Dodato 591 četvorocifreno analitičko konto i precizirana četiri generisana naziva PDV konta. CG 2027 sada ima 1.433 stavke. Pravila iz Priloga 2 ostala su sačuvana. Pri više mogućnosti lična prilagođavanja i drugačija podjela kursnih razlika zahtijevaju provjeru.
- U devet lokalnih firmi broj različitih šifara bez aktivne analitike u podešavanjima smanjen je sa 47 na 8. Ostaju 0231, 2421, 274, 4398, 522, 5507, 6112 i 6113. Šeme i raniji obrasci nijesu mijenjani.
- Prošlo 611 testova, 65 provjera baze, test izbora PDV konta u Chromiumu, ponovna primjena na probnoj bazi sa prilagođenim nazivom i isključenim kontom, provjera tipova, Prisma šeme i trajnog brisanja firme. ESLint ima tri ranija upozorenja u IRMS proširenju.
- Lokalna migracija je primijenjena nakon provjere kopije. Potvrđeni su svi dodati nazivi i roditelji, kontrolni zbirovi starog plana i veza firmi, sintetike CG 2027, pravila, šablona, pozicija, podrazumijevanih konta i 3.690 stavki naloga. Razvojni server ponovo je pokrenut. Bez objave.

### 2027-01-01 — Prilog 2, prenos i uporedni podaci
- Dopunjen CG 2027 na 842 stavke. Uvezeno 98 pravila. Dodata prilagođavanja po agenciji i firmi, kontrola raspodjele, veza sa izvornim dokumentima, pregled šema i preračun uporednih podataka.
- Izdvojeni PostgreSQL i Chromium pokrivaju izmjenu pravila, prava, izolaciju, zastarjeli pregled, pogrešan cent, prenos 2010 na 2011, razdvajanje 4300 na 4300 i 4350, obrasce, blokade, audit i trajno brisanje. Test brisanja puni obje nove tabele i provjerava svih 100 direktnih tabela.
- Prošlo je 611 testova, 65 provjera baze, Chromium sa probnim 2FA nalogom, provjera tipova, Prisma šeme, prava i pokrivenosti brisanja. Ponovljeni puni prolaz baze nakon generisanja klijenta je čist. ESLint prijavljuje tri ranija upozorenja IRMS proširenja.
- Nakon provjerene kopije primijenjena lokalna migracija i obnovljena prava. Kontrolni zbirovi 3.690 stavki naloga i starog plana ostali su isti. Pregled 9 aktivnih lokalnih firmi je samo čitao podatke. Stvarni Primatech izvoz i produkcijska objava ostaju otvoreni.

### 2027-01-01 — Planovi po periodima i nasljeđivanje
- Uveden globalni registar sa pravima administratora, provjerom verzije, auditom, odvojenim izmjenama agencije i firme te zaštitom na stavkama i nalozima. Aktivni plan se bira prema datumu dokumenta, a u postavkama prema početku izabrane godine.
- U izolovanom PostgreSQL-u upoređeno svih 812 šifara i naziva sa izvodom iz Priloga 1. Testirani granice perioda, prenos sa otvorenim stavkama, kopiranje, zabrana izmjene istorije i aplikacijska uloga. Pokrenuti `npm test`, `npm run test:db`, provjera brisanja firme i `scripts/check-company-browser.cjs --chart-only` sa testnim 2FA nalogom. Bez izmjena produkcije.

### 2027-01-01 — Zaštita nacrta pri istovremenom knjiženju
- Prije izmjene ponovo potvrđeni nestanak proknjiženog naloga i razlika 45,00 € nakon izmjene. Izmjena i brisanje sada u istoj transakciji zaključavaju godinu pa nalog, provjeravaju status, verziju, prava, izvore i PDV veze i čuvaju audit zajedno sa promjenom. Obrasci za redovno knjiženje, izmjenu i brisanje šalju verziju prikazanog nacrta.
- U redovni paket za bazu uključen je test sa dvije PostgreSQL konekcije. Dodatnih 10 ponavljanja uz ograničenu aplikacijsku ulogu i uključenu provjeru pretplate prošlo je u oba redosljeda. Odbijeni su izmjena i brisanje poslije knjiženja čak i bez verzije iz obrasca. Provjereni su izvorne stavke, jedan audit knjiženja, duplo brisanje, zaključavanje godine, opoziv prava tokom čekanja i vraćanje podataka pri grešci audita.
- U dvije Chromium sesije provjereni su stara izmjena i brisanje poslije knjiženja, odbijanje brisanja zastarjelog nacrta i uredno brisanje osvježenog nacrta. Posebno su provjereni zaštita KIF/KUF veza u zaključanom PDV periodu i pravilno razvezivanje pri brisanju u otvorenom periodu.
- Prošlo je 611 osnovnih testova i svih 64 provjere na svježoj bazi sa 171 migracijom i isključenom kontrolom pretplate prema uputstvu za taj paket. Pristup po pretplati, moduli, režim samo za čitanje i računovodstveno jezgro prošli su i zasebne provjere. Obnova testne kopije dala je jednake brojeve redova i kontrolne zbirove u svih 157 tabela. Trajno brisanje pokriva svih 98 tabela sa firma_id. TypeScript i provjera razlika su čisti, ESLint ima tri ranija upozorenja u irms-reader.js. Bez novih migracija, objave ili izmjena stvarnih podataka.

### 2027-01-01 — Provjera prije stvarnog rada
- **Dva neuspjela slučaja na dvije PostgreSQL konekcije.** Dok se knjiženje potvrđuje, drugi zahtjev pročita stari nacrt. U prvom slučaju `deleteJournal` obrisao je nalog i stavke poslije knjiženja. U drugom je `updateDraftJournalLines` ostavio POSTED nalog sa 100,00 € duguje i 55,00 € potražuje. Sekvencijalno brisanje proknjiženog naloga pravilno je odbijeno. Oba slučaja ponavlja posebna provjera `node scripts/check-accounting-concurrency.cjs --draft-race` uz TEST_DATABASE_URL izdvojene baze. Nije dio prolaznog paketa.
- Primijenjena je 171 migracija na praznom PostgreSQL-u 17. Prošlo je 611 osnovnih testova i 63 dotadašnje integracione provjere na svježoj bazi sa `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT=false` prema docs/architecture.md. Prvi pokušaj sa uključenom kontrolom stao je zbog nepotpune simulacije prijave u testu brisanja kalkulacije. Ponovno pokretanje cijelog paketa traži praznu bazu zbog jedinstvenog administratora. Pristup po pretplati, kvote, moduli i režim samo za čitanje provjereni su zasebno.
- Novi test firme uključen je u `npm run test:db` i zasebno je prošao uz uključenu provjeru pretplate i ograničenu aplikacijsku ulogu. Račun 1.234,56 € umanjen za uplatu 234,55 € dao je otvorenih 1.000,01 € u 2027. Provjereni su pogrešna prava, zaključavanje, odbijanje neizbalansiranog prenosa, nacrt izvan salda, ponovno formiranje i zabrana promjene prenesenog izvora. Dva paralelna prenosa napravila su jedan nalog.
- Maloprodajna kalkulacija za dva komada po 100,00 € i nacrt fakture za 181,50 € prošli su kroz serverske akcije. Brisanje nacrta čuva zalihe, brisanje kalkulacije vraća ih na nulu. Zasebno su prošli izdavanje sa simuliranom fiskalizacijom, KIF, PDV i storno uz povrat zaliha i salda. Za 2026. provjereni su priprema, obračun, knjiženje, ponovno knjiženje i brisanje obračuna plata sa nacrtom. Za 2027. potvrđena je blokada redovne plate. Knjiženje poslije te blokade u testu minimalne zarade koristi simuliranu potvrdu propisa.
- Provjereno je svih 98 tabela sa firma_id i pregledano 27 dodatnih tabela sa dolaznim vezama prema tom skupu ili firmi. U novom scenariju 19 direktnih tabela sadržalo je podatke prije brisanja i nijedna poslije. Provjereni su i podređeni redovi naloga, kalkulacije i fakture. Kontrolna firma, druga godina te firme i zajednički partner su očuvani. Pogrešan naziv i tuđa agencija su odbijeni, greška završnog upisa aktivnosti vraća podatke, dva istovremena brisanja daju jedan uspjeh i jedan audit. Poslije pg_dump i pg_restore sintetičke baze broj redova i kontrolni zbirovi sadržaja svih 157 tabela bili su jednaki.
- Chromium je provjerio prijavu, izbor dvije firme, 18 preuzimanja, 12 provjera priloga, opoziv prava i 34 odabrane stranice. Test koristi kopiju zavisnosti zbog greške konteksta kolačića sa simboličkom vezom. Spoljni servisi, stvarna fiskalizacija, živi IRMS i produkcijska obnova nijesu provjeravani.
- Na postojećoj lokalnoj bazi prošle su 302 kontrole veza i provjera aplikacijske uloge. Nije otkriven nebalansiran aktivni POSTED nalog, nedostajući obavezni partner ili knjiženje van godine. U odnosu na svježu šemu poklopilo se 2.708 kolona sa tipovima i obaveznošću, 678 FK i 105 naziva i statusa korisničkih okidača. TypeScript je čist, ESLint ima tri ranija upozorenja u irms-reader.js. Bez objave i izmjena poslovnih podataka.

### 2027-01-01 — Uplate pri brisanju cijelog KIF-a i KUF-a
- Prošlo je 611 testova i svih 63 provjere sa bazom u testnom okruženju. Ciljane provjere ponovljene su i uz uključenu kontrolu pretplate. Za provjeru podijeljenih uplata test bira analitičku stavku kupca ili dobavljača.
- Odvojene transakcije potvrdile su odbijanje stare potvrde nakon novog zatvaranja, samo jedno brisanje pri dvostrukom zahtjevu i ponovno otvaranje povezanog knjižnog odobrenja.
- U privremenoj PostgreSQL bazi provjerena je podijeljena uplata, ručno i automatsko zatvaranje, starija raspodjela, prava, promjena veza nakon pregleda i povrat pri grešci završnog audita. Izvod i nalog ostali su isti. Ponovni uvoz fakture sa zasebnim nalogom sačuvao je plaćanje bez dvostrukog zatvaranja.
- U Chromiumu provjeren dijalog za obje knjige na širinama 390 i 1440 px uz simulirane serverske odgovore. Test nacrta na portalu koristi poslovnu godinu po Podgorici i u satu prelaska na novu godinu.

### 2026-12-31 — Fiskalizovane fakture pri brisanju cijelog KIF-a
- U jednoj transakciji provjeravaju se vlasništvo i veze svih naloga, vraćaju fakture u Čeka KIF i čuva snimak prethodnih veza. Obrisani zapisi oslobađaju jedinstvenu vezu ka fakturi i ne blokiraju ponovni uvoz.
- Brisanje obuhvata samo nalog same knjige. Veza fakture i njenog naloga, datum i korisnik knjiženja ostaju nepromijenjeni. Na izolovanoj bazi provjereni su poseban nalog u nacrtu, proknjiženi nalog u mješovitoj knjizi, zatvaranje stavki, zastarjela potvrda i greška audita. Ponovno knjiženje uključilo je samo dvije fakture bez naloga, bez dodatnog fiskalnog zahtjeva ili skidanja robe.

### 2026-12-31 — KIF i KUF knjiga sa nalogom
- Pregled i potvrda koriste iste provjere. Pri potvrdi se zaključavaju podaci i ponovo provjeravaju prava, verzija knjige i naloga, PDV periodi, vlasništvo i zavisnosti. Uklanjanje i audit su jedna transakcija. Ručni unos i uvoz ponovo provjeravaju da je knjiga otvorena.
- Lokalno je prošlo 611 testova i 63 provjere sa bazom. Dodatno su provjereni stvarni dijalozi u Chromiumu, dva istovremena zahtjeva, izmjena iznosa dok zahtjev čeka zaključavanje i povrat svih podataka pri grešci audita.

### 2026-12-31 — Brisanje pojedinačnog KIF računa
- Zajednički dijalog za KIF i KUF. KIF čuva identifikator računa na svakoj novoj stavci. Brisanje i evidentiranje prethodnog stanja su jedna transakcija.
- Na izolovanom PostgreSQL-u provjereni su oba KIF prikaza, jednaki brojevi i iznosi, dopuna zajedničkog naloga, posljednji račun, nacrt, PDV, prava, zaključavanje, zatvaranja, prenos i poništavanje brisanja pri grešci audita. Provjereno i postojeće brisanje KUF računa i firme.

### 2026-12-31 — XSD provjera XML izvoza finansijskih iskaza
- Test na macOS-u i Linuxu koristi xmllint, a na Windowsu PowerShell i .NET. GitHub Actions instalira libxml2-utils na Ubuntuu i zasebno pokreće XML paket na Windowsu i macOS-u.
- Na Macu je prošlo 6/6 provjera XML-a i 611/611 testova glavnog paketa. Provjereno je da neispravan iznos pada na XSD provjeri i da nedostupan validator izaziva grešku. Prošli su TypeScript i ESLint za izmijenjeni test. Rezultate drugih sistema provjeriti poslije push-a.

### 2026-12-31 — Zatvaranja po izvodima i rasknjižavanje
- Lokalna implementacija i provjera u izdvojenom PostgreSQL-u sa 170 migracija. Automatsko povezivanje prati postavku firme pri pojedinačnom, grupnom i zakazanom knjiženju. Pregled predloga se ponovo provjerava pri knjiženju.
- Probni nalog sa 36 stavki, četiri veze AUTO_BANK i dodatnom podijeljenom uplatom. Provjereni su zastarjela potvrda, zaključan PDV, prava, oba smjera KIF/KUF, ranije raspodjele, poništavanje samo veza izabranog naloga, povrat cijele transakcije pri grešci upisa istorije i ponovno knjiženje. Dva istovremena zahtjeva dala su jedno rasknjižavanje.
- Prošlo 610 testova uz jedan preskočen XSD i svih 63 integracionih provjera u NODE_ENV=test. Posebno je provjereno knjiženje 1.000 izvoda u grupama sa dvije namjerno neispravne stavke i naknadnom ispravkom. Lokalni Chromium sa simuliranim API odgovorima provjerio je odustajanje i potvrdu pregleda za dvije grupe.
- Prošli su TypeScript, ESLint za izmijenjene fajlove, provjera brisanja firme i lokalna provjera SQL formata za objavu. Produkcija nije mijenjana.

### 2026-12-31 — Zajednička provjera šest faza prije objave

- Lokalni PostgreSQL na privatnom soketu, 169 migracija, 610 prošlih testova i jedan preskočeni XSD. Na čistoj bazi prošla su sva 63 integraciona scenarija sa podrazumijevanim postavkama iz .env.example. Sve 24 provjere panela prošle su sa Pythonom 3.14. Build, TypeScript i pokriće brisanja firme prošli su bez grešaka.
- Test obavještenja provjerava broj novih probnih poruka nezavisno od ranijih testova. Početno stanje, MAPR i putni nalozi imaju aktivne probne pretplate. Dodatna provjera sa uključenom kontrolom licenci zahtijevala je posebne privremene testne podatke i simulacije korisnika za starije scenarije. Kod aplikacije i pravila pretplate ostali su isti.
- Objava traži potpis vlasnika, usklađen servis za migracije, provjeru postojeće istorije baze i pg_trgm. Pokretanje i 2FA ostaju u administratorskom panelu.

### 2026-12-31 — PostgreSQL i server, šesta faza

U razvojnoj bazi je 66.198 partnera. Kumulativna statistika je pokazala oko 149 miliona redova pročitanih sekvencijalno za komitente i 13,4 miliona za stavke naloga. Ranija pretraga je provjeravala agencijske izmjene za veliki broj kandidata. Dvije odvojene grane upita omogućavaju upotrebu indeksa i isključuju izvorni zapis kada ga agencija promijeni. Podešavanja firme pridružuju se poslije ograničenja liste.

Lokalni PostgreSQL 17.10, ista probna građa za obje verzije, 100.000 partnera, 5.000 naloga, 100.000 stavki, 200 konta. Prije je stanje poslije pete faze bez tri nova indeksa. Produkcijski Next.js na 127.0.0.1, odvojene prijavljene sesije, GET /api/partners/search sa provjerama prava. Jedan korisnik traži naziv, grupe imaju pola pretraga po nazivu i pola po tačnom PIB-u. Dva zagrijavanja pa devet mjerenja po grupi. Vremena do posljednjeg odgovora u ms. Svi odgovori HTTP 200, potpuno jednak sadržaj. Mjerenje ne uključuje internet i prikaz u browseru.

| Korisnici | Medijana prije | Medijana poslije | Maksimum prije | Maksimum poslije |
|---|---:|---:|---:|---:|
| 1 | 279,84 | 14,17 | 285,33 | 21,76 |
| 4 | 822,95 | 23,69 | 1.045,71 | 30,17 |
| 12 | 4.115,09 | 62,88 | 4.197,80 | 116,30 |

Zasebno mjerenje funkcija pretrage sa simuliranom autorizacijom i upita kartica i bruto bilansa. Tri zagrijavanja pa 15 mjerenja, medijane u ms. Provjereni su sadržaj, redosljed, brojevi stavki i zbirovi.

| Operacija | Prije | Poslije |
|---|---:|---:|
| Pretraga po nazivu | 257,35 | 1,00 |
| Tačan PIB | 124,85 | 0,27 |
| Sedam cifara bez rezultata | 257,19 | 1,19 |
| Naziv na portalu | 256,13 | 0,67 |
| Kratka pretraga Ta | 255,09 | 14,24 |
| Kartica konta, 479 stavki | 19,24 | 8,33 |
| Kartica partnera, 96 stavki | 19,22 | 6,45 |
| Bruto bilans, 200 konta | 37,06 | 37,03 |

- Samo izmjena upita spustila je pretragu po nazivu na 15,06 ms. GIN za PIB dopunjava postojeći indeks naziva. Sa indeksima stavki po kontu i partneru dodato je oko 3,33 MiB na probnom skupu. Potencijalni duplikati uz jedinstvene indekse za PIB i fiskalni portal firme ostavljeni su do provjere konkretne instalacije. Nema promjene FK veza ni redosljeda brisanja firme.
- Probni shared_buffers/work_mem/effective_cache_size od 128 MB/4 MB/4 GB i 512 MB/8 MB/8 GB dali su 13,26 i 13,05 ms za 12 paralelnih mješovitih operacija, pet mjerenja. Sa ograničenjem Prisma konekcija na 4, 8 i 12 rezultat je bio 20,07, 16,36 i 17,96 ms. Poslije oba HTTP testa očitano je 19 klijentskih konekcija bez konekcije mjerenja. Autovacuum je uključen lokalno. Nema osnova za povećanje memorije ili promjenu limita na osnovu uzorka.
- Produkcija, samo očitavanje u jednom trenutku. Šest procesorskih jezgara dostupno, prosječno opterećenje 0,00, RAM 15.992 MiB od čega 14.080 raspoloživo, swap bez potrošnje. Servis aplikacije oko 430 MiB, PostgreSQL oko 267 MiB, 16 konekcija u mirovanju. Konfiguracioni fajl navodi max_connections 100 i shared_buffers 128 MB. Direktan SQL pristup odbijen, aktivne postavke i spori produkcijski upiti ostaju za provjeru. Nginx već koristi automatski broj radnika, sendfile i gzip. Javni CSS od 191.552 bajta prenosi se u 32.682 sa gzip, keširanje godinu dana uz immutable.
- Na razvojnoj bazi 54/54 poređenja pretrage kroz obje rute imaju isti rezultat i redosljed. Prošli su testovi izmjena partnera, izolacije agencija, ograničenja firme, računovodstva i konkurentnih upisa. npm test 610 prošlo, jedan XSD preskočen. Osam provjera panela sa PostgreSQL-om prošlo, uključujući odbijanje izmijenjenog SQL-a. Prisma validacija, migracije i generisanje na izolovanoj bazi, build, tsc i pokriće brisanja svih 98 tabela prošli. Ostaju tri lint upozorenja za IRMS i CSS upozorenja pri buildu.
- Migracija 20261231163000_pretraga_partneri_i_kartice je dozvoljena po tačnom nazivu i SHA-256 u portal_database.py. Postojeći panel na serveru treba zasebno ažurirati prije deploya. Potreban je potpis vlasnika za konačnu verziju. Indeksi se kreiraju unutar transakcije uz ograničenje čekanja na zaključavanje i trajanja SQL-a. Planirati miran termin. Bez objave i promjena na produkciji ili redovnoj razvojnoj bazi.

### 2026-12-31 — Plate, robno, portal i automatske obrade, peta faza

Poređenje radne kopije poslije četvrte faze i izmjena pete faze. Lokalna razvojna baza samo za čitanje, simulirana sesija i kontekst portala, produkcijski React. Tri zagrijavanja i 15 naizmjeničnih mjerenja po verziji. Medijane uključuju upite i serverski HTML ili pripremu podataka za platne liste. Mreža, prijava, zajednički okvir, browser i stvarne eksterne usluge nijesu uključeni. Uzorci imaju do 28 obračuna, dva zaposlena, 31 artikal i tri fakture. Sadržaj je jednak u svih 12 osnovnih i 25 dodatnih poređenja sa filterima, formama i stranicama.

| Prikaz | Prije (ms) | Poslije (ms) | SQL prije → poslije |
|---|---:|---:|---:|
| Zaposleni | 12,7 | 10,2 | 20 → 16 |
| Ugovori | 9,1 | 6,1 | 25 → 19 |
| Lista obračuna | 14,4 | 5,7 | 18 → 15 |
| Otvoren obračun | 16,1 | 12,0 | 21 → 20 |
| Obrasci | 3,0 | 3,0 | 7 → 7 |
| Podaci za platne liste | 2,6 | 2,6 | 7 → 7 |
| Artikli | 6,4 | 5,9 | 16 → 16 |
| Lager | 6,5 | 6,5 | 13 → 13 |
| Izlazne fakture | 7,6 | 4,8 | 13 → 12 |
| Kasa bez aktivne konfiguracije | 7,7 | 6,0 | 14 → 14 |
| Portal, fakture | 2,3 | 1,1 | 5 → 2 |
| Portal, artikli | 4,3 | 2,9 | 6 → 5 |

Na sintetičkim podacima, uz isti redosljed mjerenja i jednake rezultate, osam uzastopnih pretraga kroz 10.000 artikala sa pripremom naziva traje 52,42 → 17,56 ms. Izbor cijene 10.000 puta između 16 kandidata traje 2,20 → 0,66 ms. To je mjerenje funkcije za cijenu, bez naplate. Poreska istorija i kontrolni ključevi za 500 radnika sa 2.500 stavki traju 28,23 → 0,87 ms. Priprema zajedničkog HTML-a za štampu i PDF nacrta sa 100 stavki traje 12,28 → 0,56 ms. Generisanje PDF-a i rasterizacija provjereni su odvojeno za fakture na jednoj i pet strana i izvještaj na 15 strana.

U privremenom PostgreSQL-u sa svim migracijama, probnim Excelom i simuliranim MAPR-om, dva zagrijavanja i devet naizmjeničnih mjerenja po verziji. Uvoz i knjiženje deset novih računa 522,5 → 475,7 ms, 1.324 → 1.206 SQL komandi sa testnim SAVEPOINT komandama. Ponovljena obrada 57,8 → 57,7 ms, po 107 komandi i bez novih MAPR poziva. Provjereni prelazak granice grupe sa 12 računa, promjena sertifikata kod drugog računa, povratak poslije prekida, OFFICE, duplikati, zaključavanja, audit, knjiženje na isti nalog i serijski rad dvije firme. Nema izmjena perioda preuzimanja, broja računa po stranici ili rasporeda ponavljanja.

Prema konfiguraciji, backup počinje u 03 h po Podgorici sa smanjenim prioritetom, SEP od 04 h i izvodi od 10 h. SEP koristi globalnu PostgreSQL bravu i obrađuje firme redom. Izvodi imaju zasebno zaključavanje i provjeru nedovršenog SEP posla. Zadržani su postojeći intervali i ograničenja poslova. U sedam lokalnih parova na novoj verziji uvoz je trajao 480,5 ms samostalno i 474,8 ms uz istovremeni pg_dump probne baze (medijana dumpa 196 ms, kompresija 6, izlaz odbačen). Razlika je mala. Ovaj test ne obuhvata upis arhive na disk, prenos u oblak ni obim produkcije. Stvarno preklapanje i opterećenje servera treba mjeriti poslije objave.

Prošli TypeScript, build, 610 testova (jedan preskočen XSD), provjere pristupa, izolovane DB provjere plata sa konkurentnim knjiženjem i kopiranjem, SEP, brisanje nacrta na portalu, PDF i pokrivenost brisanja firme. Lint ima tri ranija upozorenja u IRMS dodatku, build ranije CSS upozorenje u administraciji pretplata. Testovi plata koriste važeću testnu pretplatu i čuvaju nepromjenjivi audit u izolovanoj bazi. Bez migracije, commita, potpisa ili objave.

### 2026-12-31 — Finansijski izvještaji i Dashboard, četvrta faza

Poređenje lokalne radne kopije poslije treće faze i nove verzije na istim podacima. Po tri zagrijavanja i 15 mjerenja svake verzije u naizmjeničnom redosljedu. Medijane obuhvataju upite i serverski prikaz u produkcijskom režimu Reacta ili pripremu podataka za završne izvještaje. Razvojna baza samo za čitanje, simulirana sesija administratora agencije. Izostavljeni su mreža, zajednički okvir, browser i eksterne kartice. Štampa mjeri pripremu HTML-a. Nema migracija, objave ni izmjena na produkciji.

| Prikaz | ms prije → poslije | SQL prije → poslije |
|---|---|---|
| Bruto bilans, 1.012 stavki | 34,3 → 13,7 | 13 → 10 |
| Štampa bruto bilansa | 32,0 → 8,5 | 12 → 9 |
| Kartica konta, 263 → 100 redova | 40,4 → 19,4 | 16 → 20 |
| Sva konta, 1.012 → 100 redova | 130,3 → 22,5 | 15 → 19 |
| Kartica partnera, 146 → 100 redova | 26,7 → 19,4 | 16 → 20 |
| Štampa kartice, svih 263 reda | 38,0 → 20,5 | 13 → 13 |
| Salda kupaca i dobavljača | 13,9 → 6,6 | 11 → 9 |
| Potraživanja, 33 reda | 15,6 → 9,6 | 14 → 12 |
| Obaveze, 25 redova | 12,0 → 7,9 | 14 → 12 |
| Zatvaranje stavki | 27,8 → 24,2 | 21 → 20 |
| IOS | 38,7 → 27,1 | 22 → 22 |
| Bilans uspjeha | 16,5 → 11,6 | 7 → 6 |
| Bilans stanja | 18,4 → 9,1 | 8 → 7 |
| Statistički aneks | 17,0 → 8,5 | 8 → 7 |
| Statistika agencije | 11,5 → 8,2 | 16 → 11 |
| Dashboard | 12,9 → 12,1 | 18 → 15 |

Za potraživanja i obaveze uzeti su najveći dostupni neprazni prikazi. Kartice koriste dodatne upite za konzistentne ukupne iznose i prenos. Za sva konta druga stranica traje 28,3 ms, a jedanaesta 17,7 ms. Poređenje spojenih stranica sa starim prikazom pokrilo je redosljed, iznose i salda svih 1.012, 263 i 146 redova. Prošlo je 127 poređenja na devet kombinacija firme i godine, uz poređenje novčanih iznosa u centima i izjednačavanje prikaza negativne nule sa nulom.

Excel KUF sa 234 reda podataka trajao je 42,0 → 38,0 ms, a KIF sa 103 reda 17,0 → 15,8 ms. Probna tabela sa 2.000 redova i 19 kolona trajala je 56,0 → 31,6 ms. Ponovno čitanje XLSX potvrdilo je sadržaj, tipove i širine kolona.

Prošli su TypeScript, lokalni build, lint i osam integracionih provjera u izdvojenom PostgreSQL-u. Pokriveni su knjiženje, početni i završni nalozi, korekcije, zatvaranja i konkurentne izmjene, izvodi, izolacija, statistika i šabloni. npm test ima 608 uspješnih i jednu preskočenu Windows XSD provjeru. Dodatna provjera pomoću xmllint prihvatila je ispravan i odbila neispravan XML. Postojeća upozorenja su u IRMS dodatku i CSS-u administracije.

### 2026-12-31 — KIF, KUF, PDV i nalozi, treća faza

Lokalno poređenje radne kopije poslije druge faze i nove verzije. Za svaku stranicu verzije su se smjenjivale na istim podacima uz tri zagrijavanja i po 15 mjerenja. Medijana obuhvata Prisma upite i serverski prikaz do HTML-a u produkcijskom režimu Reacta. Razvojna baza je bila samo za čitanje, uz simuliranu sesiju administratora agencije. HTTP, zajednički okvir i browser nijesu mjereni.

| Prikaz | ms prije → poslije | SQL prije → poslije |
|---|---|---|
| Unos KIF, 63 → 50 redova | 33,8 → 17,9 | 29 → 33 |
| Unos KUF, 192 → 50 redova | 40,5 → 34,4 | 22 → 25 |
| Pregled KIF knjige, 63 → 50 redova | 25,0 → 13,1 | 15 → 19 |
| Pregled KUF knjige, 192 → 50 redova | 57,6 → 17,1 | 16 → 22 |
| Spisak KIF knjiga | 10,4 → 9,1 | 14 → 14 |
| Spisak KUF knjiga | 9,9 → 6,7 | 12 → 12 |
| PDV periodi | 6,0 → 4,7 | 10 → 10 |
| Izlazni PDV | 14,6 → 7,7 | 12 → 10 |
| Ulazni PDV | 52,8 → 18,2 | 12 → 10 |
| PDV kontrole | 24,3 → 22,1 | 23 → 23 |
| Nalozi | 17,3 → 11,3 | 20 → 19 |
| Dnevnik knjiženja | 19,8 → 18,6 | 17 → 16 |
| Proknjiženi nalog sa 685 stavki | 68,3 → 41,1 | 21 → 21 |

Pretraga, broj i zbir za knjigu koriste dosljedan snimak podataka. Otvaranje jedne knjige pravi više upita uz manji prenos. HTML za pregled KUF knjige pao je sa 130.580 na 38.598 bajtova. Sastavljeni redovi svih stranica za 25, 50 i 100 redova, zbir, pretraga posljednjeg računa, prazan rezultat, uređivanje i devet kombinacija KUF filtera provjereni su u odnosu na prethodni prikaz. Isti HTML u dodatnom 71 poređenju spiskova knjiga, PDV perioda, naloga i dnevnika. Za 96 perioda i 636 računa stavke prijave, ukupni iznosi i iznosi knjiženja PDV-a slažu se do centa.

Na izdvojenoj PostgreSQL bazi izmjereno je kreiranje nacrta naloga iz 100 računa sa 300 stavki. Poslije jednog zagrijavanja medijana pet pokušaja sa poništavanjem izmjena za KIF je 220,6 → 113,2 ms i 348 → 49 upita, a za KUF 243,9 → 134,3 ms i 345 → 46 upita. Redosljed, konta, iznosi, opisi i brojevi dokumenata su isti.

Prošlo je devet integracionih skripti za knjiženje, PDV, zaključavanja, konkurentne upise, šablone, brisanje KUF-a, ino partnere i izolaciju. Testni podaci sada uključuju aktivnu pretplatu. Čišćenje poslije konkurentnih upisa čuva nepromjenjivi audit. Dodate provjere za 543 stavke po nalogu, obaveznu radnu jedinicu, dopunu, duplikat i ponovni pristup neizmijenjenim vrstama računa. Prošli su TypeScript, lokalni build i 607 testova iz npm test. Jedan XSD test je preskočen. Ostala su tri ranija lint upozorenja u IRMS dodatku i CSS upozorenje u administraciji pretplata. Bez migracije i objave.

### 2026-12-31 — Izvodi i zatvaranje računa, druga faza
Lokalno su naizmjenično pokrenute verzija nakon prve faze i nova verzija. Na istoj razvojnoj bazi samo za čitanje mjereni su Prisma upiti i serverski prikaz stranice izvoda do HTML-a u produkcijskom režimu Reacta. Korisnik je administrator agencije sa simuliranom sesijom i izabranom firmom i godinom. Svaka verzija je imala tri zagrijavanja i 15 mjerenja po prikazu. Vrijeme je medijana bez HTTP-a, zajedničkog okvira stranice i rada browsera.

| Prikaz | ms prije → poslije | SQL prije → poslije |
|---|---|---|
| Lista od 50 izvoda | 38,8 → 30,8 | 26 → 26 |
| Stavke, 17 redova | 39,6 → 19,9 | 43 → 29 |
| Stavke, 5 redova i 37 mogućih računa prije filtriranja po smjeru | 75,0 → 20,0 | 198 → 31 |
| Predlog naloga, 17 redova | 81,5 → 57,2 | 43 → 30 |
| Predlog naloga, 5 redova i 37 mogućih računa | 85,8 → 52,0 | 198 → 36 |

Isti HTML u 402 poređenja za 195 izvoda u šest konteksta firme i godine, uključujući liste i povratak na listu za nepostojeći izvod. Isti plaćeni i preostali iznosi na 138 KIF i 498 KUF računa. Samo dva su imala plaćanja. Za već učitanih 100 KUF računa provjera plaćanja je sa 401 SQL upita i 78,59 ms prešla na 3 upita i 9,34 ms. Broj zavisi od prisustva starijih veza i zatvaranja, a računi se obrađuju u grupama do 500.

U zasebnoj testnoj bazi provjerena su djelimična i višestruka plaćanja, knjižna odobrenja, prenos između godina, stari izvodi, poništavanje veza, ručni nalog, konkurentne izmjene, zaključavanja, prava, izolacija i povrat transakcije pri grešci audita. Testovi provjeravaju broj upita na granici od 500 i 501 računa. Dopunjene su probne pretplate i čišćenje probne firme čuva zaštićenu istoriju pristupa. Glavni paket ima 604 prolazna testa i jednu preskočenu provjeru XSD-a za Windows.

Lokalni build, TypeScript i lint su prošli. Izdvojena provjera tests/accounting-writes.test.cjs i dalje traži provjeru upisa za pregled pravila previewBankPostingRule. Akcija i funkcija pregleda su identične verziji 112661a. Integracioni test pregleda pravila prošao je bez upisa novog pravila.

### 2026-12-31 — Mjerenje prve faze optimizacije
Upoređeni su lokalni Next produkcijski buildovi prije (112661a) i poslije na istom privremenom PostgreSQL-u 17 sa 50 proknjiženih naloga, 100 stavki i 5 nacrta. Komanda `npm run measure:workspace` koristi zasebnu bazu sa `pg_stat_statements` (TEST_DATABASE_URL), lokalni port (TEST_WORKSPACE_PORT) i kolačiće probne sesije i konteksta (TEST_WORKSPACE_COOKIE). Mjeri preuzimanje HTML-a bez rada browsera. Baza tokom mjerenja treba da bude bez drugih poslova.

Za svaku ulogu redosljed je bio stara, nova, nova, stara verzija. Poslije tri zagrijavanja po ekranu uzeto je 15 uzoraka u svakoj seriji. Prosjek dvije medijane u milisekundama i broj SQL poziva po zahtjevu dati su ispod. Kontrolne vrijednosti teksta po ekranu i ulozi su jednake.

| Uloga | Ekran | ms prije → poslije | SQL prije → poslije |
|---|---|---|---|
| Administrator agencije | Dashboard | 32,40 → 27,75 | 50 → 36 |
| Administrator agencije | Nalozi | 31,80 → 28,35 | 46 → 35 |
| Administrator agencije | Dnevnik | 60,60 → 44,55 | 42 → 33 |
| Radnik | Dashboard | 27,25 → 23,65 | 47 → 30 |
| Radnik | Nalozi | 28,55 → 23,75 | 38 → 23 |
| Radnik | Dnevnik | 60,00 → 42,25 | 38 → 27 |

Chromium je pri otvaranju i šest prelazaka prije prvog intervala zabilježio 7 → 0 dodatnih poziva za pretplatu. Provjereni su paralelni zahtjevi za dvije firme i dvije godine, pogrešan par firme i godine, ukidanje i vraćanje prava i ukidanje sesije. Dodatna lokalna provjera serverskih komponenti obuhvatila je KIF, KUF, izvode, plate i portal. Glavni paket ima 603 prolazna testa i jednu provjeru XSD-a samo za Windows. Izdvojena provjera u tests/accounting-writes.test.cjs za previewBankPostingRule pada i na 112661a. Nije izmijenjena.

### 2026-12-31 — Brisanje nacrta na portalu
Klijentski portal koristi postojeću transakciju za brisanje, bez udaljenog otkazivanja. U izdvojenom PostgreSQL-u provjereni su korisnik i firma, nacrt sa stavkom, avans, zabrane, ponovljeni zahtjev, zastarjeli podaci, povratak na listu i poništavanje brisanja pri grešci evidencije. U Chromiumu je provjerena potvrda na širinama 375 i 1440 px. Testovi portala i OFFICE provjera prošli su sa kontrolom licence. Stariji check-invoice-lifecycle bez probne licence prošao je sa isključenom kontrolom pretplate samo za taj test.

### 2026-12-31 — Brzi unos artikla u stavci fakture
Lista je prekrivala dugme ispod tabele. Brzi unos sada je dostupan i unutar liste. U lokalnom Chromeu sa simuliranim čuvanjem provjereni su portal i agencija, izbor reda, zadržavanje količine i rabata, šifra sa početnim nulama, odustajanje, greška, dodavanje na popunjenu fakturu i dodir na uskom ekranu.

### 2026-12-31 — Direktni SEP Excel
Lokalno provjereni izvorni SEP Excel i simulirani odgovori sa različitim brojem računa, redosljedom, pogrešnim datumima i ponovljenim oznakama. Na izdvojenom PostgreSQL-u nepotpun izvoz je zaustavljen prije upisa. Naredni pokušaj dopunio je isti nalog sa 25 novih računa uz dva postojeća. Ponovna obrada nije dodala račune. SEP i MAPR su simulirani. Bez izmjena šeme ili produkcije.

### 2026-12-30 — Rasknjižene plate
Razdvojene su poruke za stari format obračuna i promjene mjesečne poreske istorije. Na izdvojenoj PostgreSQL bazi provjereni su ponovna obrada, pregled iznosa za dva radnika, razlika od jednog centa, zaštita od zastarjelog knjiženja, paralelni zahtjevi, brisanje uz potvrdu i poništavanje izmjena pri grešci audita. Bez izmjena produkcije ili šeme baze.

### 2026-12-30 — Usklađena štampa i PDF izlazne fakture
Štampa i izvoz dijele prikaz dokumenta. Lokalno provjereni isti HTML fakture, iznosi, QR kod, avans, storno, testna oznaka i odbijanje nepodudarnih podataka. Chromium i PDF.js potvrdili su jednu A4 stranicu za probnu fakturu i pet stranica za 64 stavke. Bez poziva produkciji, fiskalizacije ili slanja mejla.

### 2026-12-30 — Izbor artikla u fakturi
Uvedeno polje za pretragu na stavkama fakture. U Chromiumu na širinama 1440 i 390 px sa 103 probna artikla provjereni su šifra, više riječi, kvačice, izbor mišem i tastaturom, količina, obračun, novi red, nevažeći unos i F8. Bez upisa fakture ili izmjene baze.

### 2026-12-30 — Fiskalizovane fakture agencije
Dodata su dva izbora po firmi. Provjerene su sve kombinacije na PostgreSQL 17 preko simuliranog fiskalnog servisa, sa uključenom i isključenom kontrolom pretplate. Pet istovremenih zahtjeva za završetak istog računa dalo je jedan proknjižen nalog i jednu stavku KIF-a. Provjerene su zatvorene i višestruke knjige, nedostupna konta, zaključani periodi, prava, prenos sa istim nalogom i nastavak bez novog fiskalnog zahtjeva. Lokalni validator panela prihvatio je SQL migracije 168. Bez objave ili stvarne fiskalizacije.

### 2026-12-30 — Prekid TLS veze pri slanju računa
Dodata je provjera arhive i posebno potvrđivanje ponavljanja na istom OFFICE računu. PostgreSQL i simulirani transport potvrdili su jedno ponavljanje pri osam istovremenih zahtjeva, oporavak iz arhive bez slanja, blokiranje nepoznatog ishoda i zaštitu firme, iznosa i fiskalnog profila. Provjereni su i prikazi u agenciji i na portalu, lokalno knjiženje i KIF. Bez slanja stvarnog računa i bez objave.

### 2026-12-29 — Fakture sa portala i mjesečna KIF knjiga
Uvedeni su prikaz „Čeka KIF“, ručni izbor u mjesečnoj knjizi i zaštita prenesenih dokumenata od brisanja knjige. Lokalne provjere sa simuliranim fiskalnim servisom obuhvatile su stare i nove dokumente, odbijanje cijelog neispravnog izbora, zaključavanja, postojeće naloge, robu, usluge, oba redosljeda sa SEP-om i dva paralelna zahtjeva. Provjeren je HTML pregleda i unosa KIF-a. Zbirni test baze stao je na brojaču probnih admin poruka iz prethodnih testova. Ta provjera je zasebno prošla u čistoj bazi. Bez produkcionih izmjena.

### 2026-12-29 — Pamćenje pravila iz izvoda i Pregleda naloga
Dodat je izbor pet uslova po izmijenjenom redu. Provjerene su 32 kombinacije, izbor oba smjera, podudaranje dijela opisa i poziva, odbijanje nevažećih podataka i sukoba, te jedno čuvanje ponovljenog pravila. U izolovanom PostgreSQL-u uvezeno je 500 priliva i 500 odliva iz jednog XML-a. Simulacija je uključila i tri ranije podudarne stavke. U Chromiumu su provjereni Enter, Escape, F8, promjena izbora poslije pregleda i čuvanje na oba ekrana uz simulirane odgovore servera.

Lokalno su povezani izbor konta i partnera, potvrda obuhvata, simulacija i prikaz razloga odluke. Provjereni su odvojeno ONE i ostala kartična plaćanja, granice firme i agencije, ručna izmjena, zaključavanja i poništavanje cijelog upisa pri grešci u evidenciji. U privremenom PostgreSQL-u prošle su dvije serije po 1.000 izvoda, uključujući nastavak nakon ispravke dvije neispravne stavke. U Chromiumu su provjerene komponente sa simuliranim serverskim odgovorima. Bez migracije ili objave.

### 2026-12-29 — Knjiženje spremnih i izabranih izvoda u grupama
Knjiženje potvrđuje po 10 izvoda i prikazuje napredak tek nakon potvrde grupe. Provjerava sve stavke i obaveznog partnera prema kontu. Greška pojedinačnog izvoda ostavlja taj izvod neproknjiženim, a greška baze ili evidencije poništava tekuću grupu. Na izolovanom lokalnom PostgreSQL-u 1.000 izvoda sa 4.000 stavki prošlo je kroz 100 grupa za 59,1 s. Druga serija obuhvatila je ponavljanje poslije konflikta, prekid nakon 130 izvoda, izostavljenog obaveznog partnera i razliku od jednog centa. Poslije ispravke samo dva izvoda potvrđeno je 1.000 uravnoteženih naloga i 1.000 pojedinačnih zapisa u evidenciji bez duplikata. U Chromiumu su sa simuliranim odgovorima provjereni napredak, dvoklik, Enter, prekid veze i prikaz rezultata.

### 2026-12-29 — Napredak grupnog knjiženja izvoda
Pregled izvoda prima broj obrađenih izvoda tokom postojeće grupne transakcije. Lokalno su provjereni dvoklik, Enter, prekid veze i čekanje potvrde u Chromiumu sa simuliranim odgovorima. PostgreSQL provjere obuhvatile su obje akcije, ručne naloge, prava, izolaciju i poništavanje pri grešci. Probni zapisi su poništeni.

### 2026-12-29 — Pravila za neriješene stavke izvoda
Pojedinačna i grupna obrada koriste istu primjenu pravila. U lokalnoj PostgreSQL transakciji provjereni su učenje, grupna obrada, ponovljeni klik, novi uvoz, očuvanje ručnog konta, prava, zaključavanja i poništavanje izmjene pri grešci audita. Probni zapisi su poništeni.

### 2026-12-29 — Slanje upozorenja vlasniku
Poslije provjere SMTP prijave sa servera sačuvana je privatna kopija konfiguracije i uključeno slanje na jednu adresu. Poslije restarta provjereni su servis, SEP i HTTP 200. Potvrđen je prijem jedne direktne SMTP probe u Gmailu. Proba nije kreirala bezbjednosni događaj u aplikaciji.

### 2026-12-28 — Bezbjednost vlasnika u produkcijskom režimu
Lokalno su omogućeni stranica vlasnika i evidencija upozorenja. U dvije izdvojene baze provjereni su prijava, oporavak, promjena lozinke, potvrda odjave drugih sesija, izolacija agencija i simulirana SMTP isporuka. Na serveru su samo pročitani statusi podešavanja i zbirni brojevi. Nije bilo slanja poruka, izmjena produkcije ni objave.

### 2026-12-28 — Dizajn centralne administracije
Usklađeni su gornja traka, kartice, forme, tabele, akcije i administratorska uputstva. U Chromeu sa probnim administratorom i izdvojenom lokalnom bazom provjereni su prikazi na 1470, 820 i 390 px, mobilni meni na Enter i Esc te svijetla i tamna tema Fiskalne platforme. Prošlo je 45 testova, TypeScript i ciljani ESLint. Bez produkcijskih radnji.

### 2026-12-28 — Potvrda produkcijske objave
Vlasnik je pokrenuo objavu `808f0a3` iz panela. Servis je u 10:39 CET prijavio uspjeh uz potvrđenu lokalnu i udaljenu rezervnu kopiju. Provjerom samo za čitanje potvrđene su kontrolne sume svih 167 migracija, šest SEP polja i dvije kontrole, tri poreska razreda od januara 2027. i popunjeni računi za 15 obuhvaćenih opština. Sajt odgovara, a zaštićene stranice traže prijavu.

### 2026-12-28 — Priprema objave na serveru
Za `808f0a3` potvrđeno je podudaranje grane main i potpisane oznake na GitHubu. Nakon nadogradnje zaštićenog validatora prošle su izolovana gradnja i proba migracija 165–167 na privatnoj kopiji baze. Produkcijski proces, verzija `2b3f400` i istorija od 164 migracije ostali su nepromijenjeni. Deploy pokreće vlasnik iz panela uz 2FA.

### 2026-12-28 — Provjera objave plata i prireza
U izolovanom PostgreSQL 17 klasteru iz migracija su napravljene dvije početne baze, do 164 i do 165. Provjereni su obnova, proba i primjena do 167, podudaranje sa direktnom primjenom originalnih migracija, očuvanje ručno upisanog računa i poništavanje izmjena pri grešci. Prošla su 23 testa panela i 94 testa administracije, pristupa i plata, provjera tipova, ciljani ESLint i provjera pokrivenosti brisanja firme. Potpis je testiran privremenim ključem. Bez pristupa produkciji, instalacije i objave.

### 2026-12-28 — Završna provjera agencije i F9
Usklađeni prozori, pretrage, virmani i aktivne stavke menija. Ispravljen prolazak F9 do KUF obrasca dok se dodaje partner. U Chromiumu na 390, 940 i 1430 px provjereni su prozori, vraćanje fokusa, tastatura i kartice virmana. Posebno su provjereni Enter, Shift+Enter i F8–F10 u virmanima. Korišćeni su probni podaci i presretnuto slanje. Prošlo je 120 testova, provjera tipova i ciljani ESLint.

### 2026-12-28 — Pomoćne stranice agencije
Lokalno provjereni dostava i adresar, bruto bilans i obavještenje o ograničenju izmjena u Chromiumu sa probnim podacima na četiri širine. Slanje obrasca je presretnuto bez mejla i upisa. Na lokalnom serveru provjereni su pretraga Pomoći i otvaranje uputstva. Prošlo je 27 testova, ESLint i provjera tipova.

### 2026-12-28 — Prečice na virmanima
F8, F9 i F10 koriste postojeća dugmad. Provjereni su dostupnost po pravima i zaključavanju godine, redosljed unosa i zadržani taster u lokalnom Chromiumu sa probnim podacima i presretnutim slanjem obrasca.

### 2026-12-28 — Virmani
Vraćeni su prethodni izgled kreditnog naloga, kartice i ponašanje tastature. Odvojeni obrasci za štampu i brisanje ostaju. Ostalih pet podstranica zadržava novi izgled.

### 2026-12-28 — Izgled šest podstranica Dashboarda
U Chromiumu su provjereni prikazi sa simuliranim podacima na 390, 940, 1430 i 1470 px, uključujući tamnu temu. Provjereni su Enter, Shift + Enter, filteri perioda i odvajanje ID-jeva za grupnu štampu i brisanje virmana. Nije bilo upisa poslovnih podataka, stvarne štampe ili brisanja. Prethodno prijavljeni test izvoza iz kalkulatora plata sada prolazi.

### 2026-12-28 — Izgled POS-a agencije
U lokalnom Chromiumu na 390, 940 i 1430 px sa izdvojenom PostgreSQL bazom provjereni su prodaja, računi, izvještaji, podešavanja i povezane stranice. Provjereni su Enter, Esc, šifra, barkod, količina, izbor plaćanja i unos kupca bez stvarne naplate, storna ili fiskalizacije. Prošla su 62 ciljana testa. Zasebni test accounting-writes prijavljuje authorizeSimulationExport u kalkulatoru plata.

### 2026-12-28 — Izgled Administracije agencije
Usklađeni su fontovi, forme, dugmad i tabele. Sistem sada vodi do postojećih podešavanja. U lokalnom Chromiumu na 390, 940 i 1430 px otvorena je svaka od 21 stavke uz izdvojenu PostgreSQL bazu. Provjereni su unos pozivnice bez slanja, filteri, matrica prava i prozori za izmjenu. Prošlo je 45 testova prikaza, navigacije, prava, pretplate i uputstava.

### 2026-12-28 — Izgled IRMS-a
Ujednačeni su fontovi, filteri, dugmad i tabele. U lokalnom Chromiumu na 390, 940 i 1430 px provjereni su svi prikazi, Enter i listanje stranica. Korišćena je izdvojena PostgreSQL baza sa 55 probnih prijava, simulirani odgovori za obaveze i 56 zapisa osiguranja. PDF je provjeren u stanju bez sertifikata. Nije bilo preuzimanja sa stvarnog IRMS-a. Prošlo je 55 automatizovanih testova.

### 2026-12-27 — Izgled Izvještaja
Usklađeni su fontovi, forme, dugmad i tabele sa Završnim računom. U Chromiumu na 390, 940 i 1430 px sa izdvojenom PostgreSQL bazom provjereno je svih 12 stavki, uključujući prelaz na finansijske obrasce. Provjereni su Enter pri unosu perioda i pretrazi, strelice i Esc pri izboru konta te razmaknica za IOS. Prošlo je 14 testova prikaza, štampe i računovodstvenih pravila.

### 2026-12-27 — Izgled Završnog računa
Usklađeni su zaglavlja, forme, tabele, kartice i dugmad. U Chromiumu na 390, 940 i 1430 px i u privremenoj PostgreSQL bazi provjereni su unos, korekcije, nacrt zaključnog naloga, čuvanje PD, arhiva i zaključana godina. Enter preskače povrat pojedinačne korekcije. Testovi kontrola, poreza, naloga i XML-a su prošli. Windows provjera XSD-a zamijenjena je lokalnom provjerom ispravnog i neispravnog primjera pomoću xmllint.

### 2026-12-27 — Izgled Osnovnih sredstava
Usklađeni su fontovi, forme, dugmad i tabele u sve četiri stavke menija. U Chromiumu su provjereni prikazi na 1430, 940 i 390 px, Enter, Shift+Enter i F8. Prošao je 51 test, a na izdvojenoj lokalnoj PostgreSQL bazi provjereni su i knjiženje, prodaja, poreski prenos i zaključani periodi. Pravila obračuna ostala su ista.

### 2026-12-27 — Obavezna polja zaposlenog
Na spisku zaposlenih dodati su pojedinačni linkovi za dopunu kartice, kvalifikacije i računa za virman. Provjereni su probni IRMS uvoz, prava, zaključana godina i nestanak upozorenja nakon dopune u Chromiumu. IRMS uvoz ostaje nepromijenjen.

Dodata je serverska provjera kartice zaposlenog sa pojedinačnim porukama, fokusom na prvo neispravno polje i vezom za dopunu kvalifikacije za administratora agencije. Na izdvojenoj lokalnoj bazi i u Chromiumu provjereni su odbijanje nepotpunog unosa, čuvanje ispravnog unosa, izmjena, Enter i F8. Bez izmjena šeme i IRMS uvoza.

### 2026-12-27 — Lokalni obračun zarada i prireza
Primijenjene su dvije lokalne migracije podataka za poreske razrede, četiri opštine i nedostajuće račune prireza. Usklađeni su obračun, kopiranje, knjiženje, platna lista, virmani i OPP-ND. Na izdvojenoj PostgreSQL bazi provjereni su granice poreza, sjedište i poslovna jedinica, minimalac, doplata, zaštita knjiženja, IOPPD XML i konkurentno kopiranje. Chromium je provjerio kalkulator, simulaciju firme, mobilni prikaz i dvije tabele u Excel izvozu. Bez produkcijske objave.

### 2026-12-26 — Izgled modula Plate
Usklađeni su obrasci, tabele, dugmad i podešavanja. Na izdvojenoj lokalnoj PostgreSQL bazi u Chromiumu provjereni su meni, izmjena zaposlenog, novi obračun, priprema radnika, izmjena stavke preko F8 i obrada. Testovi prikaza obuhvataju i prava za odjavu, zaključanu godinu i redosljed polja sa poslovnom jedinicom i bez nje. Pravila obračuna i šema baze su nepromijenjeni. Bez objave.

### 2026-12-26 — Izgled Robnog
Usklađeni su pregledi, obrasci, tabele i komande sa Blagajnom. U Chromiumu na izdvojenoj lokalnoj PostgreSQL bazi provjereni su meni na 1470 i 390 px, pretraga artikala, unos stavke kalkulacije i čuvanje nacrta fakture preko F8 nakon prelaska u novi red. Dodati su testovi navigacije kroz grupe, prava pregleda i validacije praznog reda. Bez izmjena šeme ili objave.

### 2026-12-26 — Fakturisanje kroz računovodstvo
Uklonjeno je upozorenje za Robno sa izlaznih faktura. Agencija može otvoriti i mijenjati običan nacrt, dodati artikal ili uslugu iz tog nacrta i koristiti OFFICE licencu povezane firme. Na izdvojenoj PostgreSQL bazi i u Chromiumu provjereni su usluge, mješovita faktura, nacrt naloga i dostupnost fiskalizacije. Ponovno završavanje ne razdužuje robu drugi put. Bez slanja stvarnih računa i izmjena šeme.

### 2026-12-26 — Blagajna
Usklađeni su prikaz putnih naloga, obračuna, relacija i podešavanja sa Izvodima. Na izdvojenoj lokalnoj bazi u Chromiumu provjereni su prikazi na sedam širina od 320 do 1470 px, pretraga, unos sa povratnom relacijom i dodatnim troškom, čuvanje preko F8, rad sa zatvorenom i otvorenom tabelom dnevnica i zaključana godina. Bez izmjena obračuna, štampe ili produkcije.

### 2026-12-26 — Izvodi
Lokalno su usklađene forme i tabele za svih devet stavki menija, uvoz, predlog i ručni nalog izvoda. Na izdvojenoj bazi u Chromiumu provjereni su prelazak na sljedeće polje i red, popunjavanje razlike, čuvanje nacrta, blokada knjiženja nesačuvanih izmjena i knjiženje probnog naloga. Prikaz pošte i OneDrive fajlova provjeren je na simuliranim podacima.

### 2026-12-26 — PDV
Usklađen je izgled sedam stavki PDV menija i detalja arhivske verzije sa KIF/KUF-om. U Chromiumu na izdvojenoj lokalnoj bazi provjereni su prikazi u svijetloj i tamnoj temi od 320 do 1470 px, prazna i zaključana prijava, preračunavanje pri unosu i pretraga konta. Bez slanja na IRMS i bez izmjena obračuna.

### 2026-12-26 — KIF/KUF
Usklađene forme i tabele sa Nalozima. Početni ekran prikazuje dozvoljene preglede knjiga. Import ima dugme ispod linkova. Chromium na izdvojenoj bazi provjerio je prikaz na sedam širina, Enter i poziv za slanje forme preko F9 bez upisa računa. Bez izmjena knjiženja, šeme baze, štampe ili produkcije.

### 2026-12-26 — Nalozi
Usklađeno svih 12 stavki, uvoz početnog stanja i detalj naloga. Nacrti su označeni u meniju i kad je uključen filter statusa. Ispravljen je prikaz ukupnih iznosa poslije F10. Enter zadržava postojeću navigaciju. Chromium je na izdvojenoj probnoj bazi provjerio sedam širina, obaveznu analitiku, oba smjera popunjavanja razlike, čuvanje nacrta i knjiženje. Bez izmjena šeme, štampe i produkcije.

### 2026-12-26 — Aktivna firma u obrascima i Dokumentacija
Bankovni račun vezan je za aktivnu firmu i pri upisu. Ugovor, kontni plan i podrazumijevana konta više ne biraju prvu firmu po abecedi. Usklađen je početni izbor pri otvaranju godine i dodjeli firme korisnicima. Chromium je na izdvojenoj lokalnoj bazi provjerio promjene firme, odbijanje zastarjelog unosa, uspješan upis i prikaz Dokumentacije na računaru i telefonu. Prošli su TypeScript, ciljani ESLint i 11 testova. Bez izmjena šeme i produkcije.

### 2026-12-26 — Firme
Forme, tabele i naslovi usklađeni su sa dashboardom. Forma bankovnog računa na širini od 1470 px sada zauzima 211 px. IRMS pretraga je uz PIB. Ispravljen je prikaz ugovorenog dana plaćanja na kartici firme. Chromium je na izdvojenoj lokalnoj bazi provjerio 10 stranica na po sedam širina. Prošli su TypeScript, ciljani ESLint i osam testova. Bez izmjena šeme ili produkcije.

### 2026-12-26 — Zajednički gornji meni
Oba nivoa agencijskih podmenija koriste stil dashboarda. Chromium je provjerio 81 prikaz komponente u 16 modula na širinama 1470, 390 i 320 px. Prošli su TypeScript, ciljani ESLint i 21 test navigacije, tema i dashboarda. Izmjene su lokalne.

### 2026-12-26 — Dashboard agencije
Usklađeni su podmeni, kartice agencije, prečice za obradu i liste naloga i dokumenata. Na izdvojenoj PostgreSQL bazi u Chromiumu provjereni su administrator i radnik, širine od 320 do 1470 px, svijetla i tamna tema i sklopljeni meni. Dva testa automatskih obrada usklađena su sa prikazom po karticama i odvojenim čitanjem SEP istorije i izvoda. Prošli su TypeScript, ciljani ESLint i 27 testova. Produkcija i poslovni podaci nisu mijenjani.

### 2026-12-26 — Upozorenja o limitima pretplate
Na izdvojenoj PostgreSQL bazi provjerene su kvote za firme, radnike i automatizacije. U Chromium prikazu sa svim mjestima zauzetim pregled agencije je bez poruke o limitima. Odbijena pozivnica i dodjela OneDrive mjesta daju zasebne poruke koje korisnik može zatvoriti. Broj naloga, pozivnica i dodjela ostao je nepromijenjen. Produkcija nije mijenjana.

### 2026-12-26 — Izbor firme i poslovne godine
U Chromium prikazu provjereni su pretraga, tastatura, odustajanje, prikaz greške, svijetla i tamna tema i širine od 320 do 1470 px. Prva izolovana Next proba sa simboličkom vezom na zavisnosti imala je grešku konteksta kolačića. Ponovljena proba sa sopstvenim zavisnostima i privremenom PostgreSQL bazom prošla je za dvije agencije, devet demo firmi i dvije godine. Potvrđeni su izbor i poništavanje firme, omiljene i nedavne, zaključana godina poslije osvježavanja i prikaz za radnika sa jednom dodjelom. Prošli su TypeScript, ciljani ESLint i testovi navigacije i tema. Produkcija nije mijenjana.

### 2026-12-26 — Lokalni dizajn bočnog menija
Usklađeni fontovi, znak, ikonice, razmaci i oznaka aktivne stavke u agenciji i administraciji. U Chromium prikazu komponenti sa demo podacima provjereni su prošireni i sklopljeni meni, mobilno otvaranje i zatvaranje, vidljivost aktivne stavke i podmeni Pretplate. Prošli su testovi navigacije i tema, TypeScript i ciljani ESLint. Bez izmjena baze i produkcije.

### 2026-12-26 — Potpis i proba objave bez produkcijskog deploya
Provjeren je potpis verzije 14476bd. Prošlo je 20 testova panela sa izdvojenom PostgreSQL instancom, devet testova administracije, TypeScript i ciljani ESLint. Administrator je odobrio jednokratnu instalaciju servisa pomoću Terminala. Sačuvana je kopija prethodnog servisa. Na VPS-u prošli su izolovana izgradnja, provjera uloga i istorije, obnova probne baze i proba migracije 165. Aktivna verzija, PID i svih 164 zapisa istorije produkcijske baze ostali su isti. Stvarni deploy pokreće vlasnik.

### 2026-12-26 — SEP ponavljanje i zaštita od duplog knjiženja
Lokalna migracija 165, provjere šest termina i SMTP ponavljanja, istorija u pregledu i dobrovoljan OFFICE prenos. Lokalni PostgreSQL testovi sa poništavanjem transakcija provjerili su dvije firme, prenos, ravnotežu naloga, sertifikate i trajno brisanje probne firme. Spoljni servisi su simulirani. Prikaz istorije provjeren na 390 i 1140 piksela. Bez izmjena na produkciji.

### 2026-12-24 — Priprema produkcije bez objave aplikacije

Potvrđeni stari aktivni paket, main 2b3f400, jedan administrator i 157 ranijih migracija. Probna izgradnja i priprema paketa prošle su na izdvojenom servisu. Prva proba na kopiji prepoznala je nasljeđivanje prava na aplikacijskoj ulozi. Usklađeni su NOINHERIT i prava na poslovnim tabelama. Ponovna proba na obnovljenoj kopiji prošla je uz provjeru faktora i jednokratnog rezervnog koda. Prvi neprikladno prikazan QR odbačen je prije aktivacije. Vlasnik je potvrdio novi produkcijski unos i čuvanje rezervnih kodova.

Poslije svježe šifrovane kopije primijenjene su SQL migracije 158–164 u jednoj transakciji uz evidenciju izvornih kontrolnih suma u Prisma istoriji. Pripremljeni su produkcijska konfiguracija, Prisma klijent i pravila za Knjigovodstvo. Provjereni broj migracija, prava, zaštićeni faktor, otisak prethodnog paketa i dostupnost portala. Aplikacija nije objavljena niti restartovana. Poslije objave treba provjeriti prijavu sa telefonom.

### 2026-12-23 — Lokalna migracija 164 i prošireni testovi izolacije

Usklađene vrste naloga, šabloni, unos pazara i čuvanje privatnih računa partnera. Dva postojeća privatna partnera dobila su nedostajuću agenciju svoje firme. Nakon probne transakcije s poništavanjem primijenjena migracija 164 samo na lokalnu bazu, obnovljen Prisma klijent i restartovan server. Potvrđeni ograničena uloga, 302 provjere veza bez neslaganja i pokrivenost svih 98 direktnih tabela kod brisanja firme. Na izdvojenim bazama odbijena 34 neispravna upisa, potvrđeni prenos firme, privatne vrste, promjena agencije dodjele i brisanje probne firme uz očuvanje tuđih podataka.

Prošlo 59 integracionih skripti, dodatne provjere pretplata, 567 testova, TypeScript, Prisma i ciljani ESLint. XSD test predviđen za Windows provjeren odvojeno sa xmllint na macOS-u, uključujući odbijanje neispravnog XML-a. Chromium provjerio 18 dokumenata, 12 pristupa prilozima, portale i odbijanje pogrešnog konteksta prije poziva spoljnih servisa. Pregledano 175 putanja agencije i 6 klijenta. Jedini izuzetak u grupnom prolazu bila je stranica bezbjednosti bez konfigurisanog ključa (404). Prošla je zasebno s privremenim 2FA ključem i provjerom identiteta probnog korisnika. [Postupak i granice provjere](docs/architecture.md#pregled-izolacije-po-modulima). Bez objave.

### 2026-12-23 — Provjera izolacije po modulima

Proširen test za dvije agencije, tri firme i dvije godine. Prošli testovi prikaza, ovlašćenja, priloga i izvoza, uključujući lokalni Chromium i ograničenu aplikacijsku ulogu. Poslije vraćanja transakcije u probnoj bazi nema firmi. Lokalna baza pregledana samo zbirno uz zabranu upisa. Prošlo 297 provjera veza, 58 postojećih integracionih skripti, dodatne provjere pretplata, 567 testova, provjera tipova i ciljani ESLint. Preskočen jedan XSD test. [Obuhvat i nalaz za šifarnik](docs/architecture.md#pregled-izolacije-po-modulima). Bez objave i poziva spoljnih servisa.

### 2026-12-23 — Lokalna email upozorenja vlasnika

Primijenjena migracija 163 i ograničena prava za red obavještenja. Na izdvojenoj bazi provjerene prijave, rezervni kodovi, promjena lozinke, backup, deploy i API ključevi, odvajanje agencija, paralelna obrada, ponovni pokušaji i pauza pri neispravnoj SMTP prijavi. Prošlo 58 integracionih skripti, 567 testova, provjera prava, pokrivenosti brisanja firme, tipova i ciljani ESLint. Jedan XSD test preskočen. Stvarni SMTP odbio je provjeru prijave greškom 535. Nakon ispravke SMTP prijave poslata je jedna testna poruka kroz funkciju za slanje upozorenja i potvrđen je prijem u sandučetu vlasnika. Produkcija nije mijenjana.

### 2026-12-23 — Razdvajanje PostgreSQL prava i potvrda administratorskih radnji

Lokalna migracija 162 i zasebna aplikacijska uloga sa SCRAM prijavom. Potvrđene obje konekcije i sačuvana sesija vlasnika. U izdvojenoj bazi provjerena ograničenja za aplikaciju, uključujući prijavu, knjiženje, izolaciju firmi, pristup pretplatama, potvrdu i status agencije. U testu konkurentnog pokretanja backupa i deploya samo je jedan simulirani servis prihvatio zahtjev. Provjereni limit, odbijanje rezervnog i ponovljenog koda i zaštita audita. Prošlo 57 integracionih skripti, 567 testova, provjera tipova i ciljani ESLint. Jedan XSD test preskočen. Produkcija nije mijenjana.

### 2026-12-23 — Jedini admin i provjera izolacije

Lokalna migracija 161 primijenjena poslije provjere ID-a i aktivne 2FA. Postojeća sesija sačuvana. Demo skripta više ne postavlja lozinke postojećim korisnicima. Uvedena provjera konteksta na serveru, važenja dodjele i pristupa originalima. Zbirna kontrola lokalne baze prošla bez neslaganja za provjerene veze. Na odvojenim bazama prošlo svih 57 integracionih skripti sa osnovnim postavkama testnih podataka. Posebno provjereni aktivni režim pretplate, prenos firme i ograničenje upisa. Prošli TSC, ciljani ESLint i 567 automatskih testova uz jedan preskočeni XSD test. Bez objave.

### 2026-12-23 — Dobrovoljna 2FA za administratore agencija

Potvrđene prijave i odbijanje pogrešnog koda lokalnog administratora. Primijenjena lokalna migracija 160. U izdvojenoj bazi provjerene dvije agencije, povjerenje na 30 dana, oporavak, opoziv, reaktivacija i zabrana za radnike i klijente. Chromium je potvrdio kompletan tok i uz režim „Samo pregled“. Provjeren prikaz na 390 px sa dugim korisničkim imenom. Prošli TSC, ciljani ESLint i 567 testova, uz jedan preskočeni test za Windows. Bez objave i automatskog uključivanja.

### 2026-12-23 — Lokalni pilot 2FA

Dodata zaštita Authenticator kodom, rezervni kodovi, opcionalno povjerenje na sedam dana, sesije i istorija pristupa za jednog administratora. Primijenjena lokalna migracija 159. U zasebnoj bazi testirane su konkurentne provjere, istek, opoziv, jednokratnost, ograničenje pokušaja i promjena zaštite. Chromium je provjerio QR, uključivanje, prijavu, opoziv i oporavak sa sintetičkim nalogom. Stvarni nalog čeka potvrdu sa korisnikovog telefona. Produkcija nije mijenjana.

### 2026-12-23 — Prijava, sesije i pozivnice

Migracija 158 primijenjena lokalno, Prisma obnovljena. U zasebnom PostgreSQL-u provjereni istovremeni zahtjevi, opoziv, reaktivacija, vraćanje transakcije pri grešci audita, pretplate i fiskalna prava. Lokalno je provjereno preusmjeravanje gosta i slanje forme bez tokena u Chromiumu sa i bez JavaScripta. TSC, redovni testovi i provjera brisanja firme prošli. Test XSD-a predviđen samo za Windows je preskočen. Bez slanja pošte i produkcijskih izmjena.

### 2026-12-23 — Špedicija

Pravila panela sada izostavljaju testove iz produkcijskog API-ja Špedicije i
zadržavaju provjeru oba fajla za prijavu nakon usklađivanja s GitHub-om.
Testovi izbora fajlova su u `tests/test_panel_summa.py`.

### 2026-12-22 — Summa Summarum

Revizija `db3db92330645f7af042ca1ac4c3f9e737cb80b3` projekta `moj-sajt`
sadrži sedam produkcijskih izmjena. Nova pravila panela dopuštaju samo
odobreni ZIP za preuzimanje izvoda. Testovi u `tests/test_panel_summa.py`
provjeravaju izbor fajlova i blokadu izmjena bez pregleda. Probno sastavljen
paket poklapa se sa aktivnim kodom na VPS-u.

### 2026-12-22 — Fiskalni API i Worker

Sačuvani su izvori servisa koji prima zahtjeve panela. Ažuriran je fiskalni
dio objave. Testovi u `tests/test_panel_fiscal.py` koriste privremene fajlove
i simulirani Docker. Provjeravaju pripremu, blokadu migracija, provjeru kopije
i povratak oba servisa pri grešci. Pokreću se sa Python 3.11 ili novijim.

### 2026-12-22 — Usklađivanje sa obnovljenim portalom

Preneseno devet postojećih produkcijskih fajlova za izgradnju i panele.
Testovi provjeravaju tačne projekte i baze, uključujući vezu glavnog sajta
sa bazom `summaweb`. Šema i poslovna logika ostaju iste.

### 2026-12-22 — SEP u aplikaciji

Dopunjene provjere noćne obrade, ograničen prvi termin za prelazak i testiran paralelni pokušaj uz stvarno PostgreSQL zaključavanje na privremenoj bazi. Bez promjene šeme.

### 2026-12-22 — Usklađivanje uputstava, koraci 01–11

Pregledano je 12 oblasti. Urađeni su UP-001 do UP-060, privatni katalog i zaštita HTML/PDF datoteka po ulozi. Iz javnog UP-049 premještene su administratorske teme o kopijama i objavi. Ponovljena generacija dala je isti HTML. Provjerene su 673 PDF stranice sa zbirnim dokumentima, pretraga, prikaz na uskom ekranu i lokalni pristup gosta i platforme. Uloge su provjerene i na testnim sesijama. Prošli su provjera pokrivenosti, TypeScript, ciljani ESLint i lokalni npm test (561 prošao, jedan XSD test preskočen). Notion i lokalne oznake su upoređene. Nema stvarne fiskalizacije, novih poslovnih upisa ili prenosa na IRMS. Produkcijska isporuka vodi se odvojeno u [planu](zadaci/17_Plan_uskladjivanja_60_korisnickih_uputstava.md).

### 2026-12-22 — UP-051, upravljanje pretplatama i licencama

Pripremljeni su HTML i PDF, obnovljen je plan i upisana je samo evidencija u Notion. Provjereni su prikaz svih stranica i odbijanje javnih linkova. Testovi provjeravaju stranicu i datoteke za gosta, klijenta, radnika, administratora agencije, aktivnog i deaktiviranog administratora platforme. Bez izmjena baze i objave.

## 2026-12-22 — Produkcijsko uključivanje pretplata i licenci

- Obnovljena privatna kopija u izdvojenom PostgreSQL-u na serveru. Na kopiji i potom u produkciji prošlo šest migracija i provjera prava. Nakon uključivanja kontrola ponovljena je provjera režima rada, nulte naplate, odvojenih licenci i dostupnosti aplikacije. Nijedan stvarni račun nije izdat radi testa.
- Lokalno je prošlo 555 testova, uz jedan XSD test predviđen za Windows, i 54 integracione provjere. Usklađene provjere matrice prava, ugovora o radu i OFFICE storna. Pri nastavku storna prikazuje se odgovarajući razlog zaključavanja godine ili PDV perioda.
- Prvi pokušaj objave zaustavljen je prije migracija zbog nepristupačnog privremenog direktorijuma za Chrome. Provjera je ponovljena u privatnom direktorijumu i dodata je rezervna putanja u skriptu.

## 2026-12-22 — Lokalno uključivanje pretplata i licenci

- Završene provjere [koraka 12](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#12-testiranje-i-puštanje-u-rad). Testna fiskalizacija je simulirana. Provjereno svih 16 kombinacija licenci, 500 POS računa uz kontrolni OFFICE, ponovna obrada, zaključavanja, deaktivacija i dva prikaza ekrana.
- Poslije probne obnove kopije i potvrde administratora usklađene su lokalne dodjele i privremeni GRATIS. Obnovljen Prisma klijent i restartovan lokalni Next server. Nema nove migracije ni izmjene produkcije.

## 2026-12-22 — Obavještenja u programu, korak 11

- Dodata stranica „Moja pretplata“ za administratora agencije i obavještenja prema ulozi, firmi i usluzi. Za kontakt služi sistemska adresa ili `SUBSCRIPTION_SUPPORT_EMAIL`.
- Provjereni rokovi, obnova otvorene stranice, ručno ograničenje, GRATIS, popunjenost mjesta i istek jedne od dvije kase. Izdvojena PostgreSQL baza i Chromium sa širinama 390 i 1440 px za četiri uloge. Bez promjena šeme, slanja emaila ili uključivanja ograničenja za postojeće korisnike.

## 2026-12-22 — Kartica agencije, dopuna koraka 10

Obojeni status i radnja pristupa su u zaglavlju paketa. Kod isteka se bira mjesec ili godina, uz pregled prije potvrde. Test prikaza pokriva aktivnu, ručno ograničenu i isteklu pretplatu i trajni GRATIS. U Chrome-u je provjeren zeleni status i prikaz pregleda promjene. Bez novih pravila pristupa ili promjene podataka od strane agenta.

## 2026-12-22 — Pretplate, korak 10

Dodat je pregled isteka sa pretragom po nazivu i PIB-u, filterima, brzim akcijama i istorijom usluge. U testu je račun prošao simuliranu fiskalizaciju, KIF i knjiženu uplatu. Produžena je samo K1, uz kontrolu filtera, istorije i nepromijenjenih uslova za OFFICE i K2. Provjereni su i promjena datuma, ručno ograničenje, GRATIS i obnova dodataka. Prošli su TypeScript, ciljani ESLint, 18 testova i izdvojene PostgreSQL provjere. U lokalnom Chrome-u nije potvrđena nijedna promjena.

## 2026-12-22 — Dopuna koraka 09

Admin mijenja dodatna mjesta u tabeli, uz pregled i potvrdu više izmjena odjednom. Ispravljeni su pregled pojedinačne stavke i generisani iznos u PostgreSQL-u. Migracija je primijenjena lokalno i razvojni server restartovan. Izdvojena baza pokriva sve četiri doplate, posebnu cijenu, GRATIS, smanjenje na nulu i zastarjelu potvrdu. U Chrome-u je provjeren START sa 0, 1 i 2 SEP mjesta (29, 31 i 33 € mjesečno bez PDV-a) bez čuvanja izmjena. TypeScript, ciljani ESLint i provjera trajnog brisanja firme prošli su uredno.

## 2026-12-22 — Pretplate, korak 09

Dodate su dodjele automatizacija po firmi i provjere pri zauzimanju mjesta, pokretanju, ponavljanju i poslovnim upisima. Usklađeni su prenos i trajno brisanje firme. Nova tabela nema zavisnih podređenih tabela. Lokalni server je restartovan nakon migracije. U izdvojenom PostgreSQL-u provjereni su konkurentna dodjela, PRO 15 + 3, GRATIS, obnova i rad izvoda poslije isteka SEP-a. Chrome provjera obuhvatila je potvrdu proširenja i dodjelu i oslobađanje mjesta. Spoljni servisi su simulirani. Korak 10 nije započet.

## 2026-12-22 — Pretplate, korak 08

Povezani su paket, vremenski ograničeni izuzeci firme i prava korisnika. Kartica agencije prikazuje stavke i razlike po firmama. Na izdvojenom PostgreSQL-u provjereni su GRATIS, istek i obnova, čuvanje prava, direktni zahtjevi, zavisnosti i nezavisne licence sa simuliranim fiskalnim servisom. U Chrome-u su provjereni meni, unos, filteri i kartica agencije. Bez migracije i bez uključivanja ograničenja za postojeće korisnike. Korak 09 nije započet.

## 2026-12-21 — Pretplate, korak 07

Ujednačeno brojanje i uvedena provjera dodatnih mjesta u istoj transakciji sa promjenom. Na izdvojenom PostgreSQL-u provjereni START 10/10, obnova ugovora, dvije istovremene aktivacije firmi i radnika, 150 zaposlenih, fiskalni operater, klijenti, prenos, GRATIS i smanjenje limita. U Chromeu provjerene obje uloge administratora. Lokalna migracija oznake demo firme i Prisma klijent primijenjeni, server ponovo pokrenut, trajno brisanje pokriva svih 97 tabela sa firma_id. Ograničenja postojećim korisnicima ostaju isključena.

## 2026-12-21 — Pretplate, korak 06

Dodat režim „Samo pregled“ sa provjerama poslovnih upisa i upozorenjem u otvorenoj sesiji. Na izdvojenom PostgreSQL-u provjereni prelazak preko ponoći, poništavanje transakcije, direktni zahtjevi, poslovi po firmi, fiskalne licence i obnova. U Chromeu potvrđeni blokada otvorenog naloga, štampa, preuzimanje PDF-a i ponovni rad poslije obnove. Bez migracije i uključivanja ograničenja postojećim korisnicima.

## 2026-12-21 — Pretplate, korak 05

Dodate kartice OFFICE i pojedinačnih POS licenci, podešavanje više kasa, zaštita deaktivacije agencije i nastavak obrade nakon obnove. U Chromeu provjerene potvrde i upozorenje, a u izdvojenoj PostgreSQL bazi sa simuliranim fiskalnim servisom provjereni istek, prodaja, nastavak slanja, povrat, korekcija, KIF i lager. Prošlo 36 ciljanih testova, 9 testova portala, 8 provjera na bazi i TypeScript. Ciljani ESLint bez grešaka, uz ranije upozorenje za neiskorišćeni parametar u uvozu partnera. Glavna baza ostala bez dodijeljenih pretplata i licenci. Ograničenja za postojeće korisnike ostaju isključena.

## 2026-12-21 — Pretplate, korak 04

Dodata kartica pretplate sa potvrdom izmjena, obnovom, pojedinačnim uslovima, ručnom probom, GRATIS-om, režimom pregleda i istorijom. Na izdvojenoj bazi provjerena tri primjera iz plana, zaštita samostalnog GRATIS-a, periodi i izolacija. U Chromeu otklonjeno resetovanje iznosa između pregleda i potvrde. Prošli su testovi pretplata, prenosa i brisanja firme, Prisma, TypeScript i ciljani ESLint. Lokalna migracija primijenjena i server restartovan. Nema dodijeljenih pretplata ni uključenja ograničenja.

## 2026-12-21 — Pretplate, korak 03

Dodat admin meni Pretplate i panel za pakete, cijene, izuzetke i istoriju. Lokalno primijenjena migracija cjenovnika, obnovljen Prisma klijent, dodata tri standardna paketa i restartovan razvojni server. Na izdvojenoj bazi provjereni su čuvanje ranije ugovorenih vrijednosti, promjena pojedine kvote, buduća cijena, ENTERPRISE, povlačenje i audit. U Chromeu provjereni prijava i rad sa ponudama. Prošli su TypeScript, ciljani ESLint, testovi baze i pristupa i provjera brisanja firme. Nema dodjele pretplata ni produkcijskih izmjena.

## 2026-12-21 — Pretplate, korak 02

Dodata centralna provjera pretplate, ugovorenih stavki i nezavisnih licenci. Postojeće provjere korisnika i prava mogu koristiti istu Prisma transakciju. Prošli su TypeScript, ciljani ESLint, sedam testova pravila, devet testova portala i PostgreSQL test sa poništavanjem transakcije. U jednoj sesiji provjereni su istek u ponoć, obnova, opoziv prava, zaključavanja, OFFICE i dvije kase. Nema promjena šeme, aktivacije ograničenja ni administracije paketa.

## 2026-12-21 — Pretplate, korak 01

Proširena evidencija pretplata i dodato pet tabela za katalog, stavke i licence. Migracija provjerena na obnovljenoj kopiji i primijenjena na lokalnoj razvojnoj bazi. Testiran prenos sa očuvanim platiocem i istorijom, trajno brisanje testne firme i poništavanje transakcije. Prošli su Prisma validate/generate/status, provjera brisanja (97 tabela), TypeScript, ciljani ESLint i lokalni HTTP 200. Pristup i produkcija nijesu mijenjani.

## 2026-12-19 — Završena sva planirana korisnička uputstva (50/50)

- Dodato deset PDF/HTML uputstava UP-041 do UP-050: završni obrasci i XML,
  finansijski i oblasni izvještaji, IRMS pregledi/prenos, klijentski i direktni
  fiskalni portal, korisnici/prava, održavanje i platformska fiskalna administracija.
- UP-041 i UP-050 imaju po šest stranica; ostala po četiri. Još 44 stranice
  sa ugrađenim demonstracionim slikama, bez poslovnih upisa ili stvarnih slanja.
- Ukupan početni plan: 18 cjelina, 50 uputstava, 212 stranica. PDF i samostalni
  HTML su u `upustva/`; nova uputstva ulaze u lokalnu Pomoć kroz evidenciju.
- Test Pomoći radi i kada nema planiranih stavki; zaseban primjer provjerava
  da nezavršeno uputstvo sa postojećim fajlom ostaje nedostupno.
- Notion potvrđen na 50/50 sa putanjama i datumima; obnovljen i pregledan
  zbirni plan od 11 stranica. Prolaze pet testova pomoći, provjera tipova i
  ciljani ESLint. Planer regenerisan; privremene PNG slike uklonjene.

## 2026-12-19 — Uputstva UP-033 do UP-040

- Završeno osam PDF/HTML uputstava: mjesečne plate, platne liste i obrasci,
  ugovori i IRMS, registar i amortizacija, prodaja i poreska amortizacija,
  PDV periodi i prijava, priprema i zaključna knjiženja završnog računa.
- Svako ima četiri stranice; ukupno 32 nove stranice i 32 ugrađene slike.
  PDF-ovi renderovani i vizuelno pregledani; provjereni prelom, znakovi i
  numeracija. Zasebnih privremenih slika nema u projektu.
- Ekrani postojećih komponenti koriste memorijske demonstracione podatke,
  bez upisa probnih poslovnih dokumenata ili slanja na IRMS.
- Plan i evidencija: 40 završeno / 10 planirano; sljedeće UP-041 — Obrasci
  i izvoz završnog računa. Nova uputstva dostupna kroz lokalnu Pomoć.
- Notion usklađen na 40/50; zbirni plan obnovljen i vizuelno pregledan.
  Četiri testa pomoći i `npx tsc --noEmit` prolaze; planer regenerisan.

## 2026-12-19 — Uputstva UP-023 do UP-032

- Završeno deset PDF/HTML uputstava sa ugrađenim demonstracionim slikama:
  avansi, fiskalne ispravke/storno, dostava i promet, artikli/magacini,
  domaća kalkulacija, promet robe/povrat, zalihe, POS prodaja/ispravke,
  zaposleni i priprema plata. UP-028 ima šest stranica; ostala po četiri.
- Ukupno 42 nove stranice renderovane i vizuelno pregledane, bez preklapanja;
  provjereni znakovi, numeracija i 42 ugrađene slike. Zasebnih PNG nema u projektu.
- Ekrani postojećih komponenti koriste memorijske demonstracione podatke;
  bez poslovnih upisa, stvarnih fiskalnih API poziva ili slanja mejlova.
- Evidencija, zbirni plan i Notion: 32 završeno / 18 planirano; sljedeće
  UP-033 — Mjesečni obračun i knjiženje plata. Nova uputstva ulaze u Pomoć
  kroz postojeću lokalnu evidenciju. Bez produkcionog deploya ili commita.
- Test centra za pomoć bira prvu nezavršenu stavku iz evidencije, umjesto
  fiksne oznake UP-023, pa ostaje primjenjiv nakon dodavanja uputstava.


## 2026-12-19 — Početna stranica i centar za pomoć

- Kompaktnija responzivna prijava, jasni nazivi polja i link Pomoć i uputstva.
- Javni `/pomoc` prikazuje samo završena uputstva iz lokalne evidencije;
  pretraga bez dijakritike, filter cjeline, čitanje HTML-a i PDF preuzimanje.
- Čitač koristi sandbox iframe i CSP bez skripti, formi i spoljnih izvora.
  Fajlovi se biraju isključivo preko oznake završenog uputstva, uz realpath
  provjeru granice `upustva/`. Plan i proizvoljni putevi nijesu dostupni.
- Pomoć u toolbarima agencije, admina i oba portala otvara novu karticu.
  Povratak koristi postojeći izbor radnog prostora prema prijavljenom korisniku.
- Next file tracing uključuje HTML/PDF izvore za produkcioni paket; pri izradi
  novih uputstava ažurirati postojeću evidenciju i isporučiti datoteke.
- Provjereni desktop/mobilni prikazi, pretraga i čitač bez JS grešaka;
  testirani svi objavljeni PDF/HTML fajlovi, odbijanje nedozvoljenih putanja
  i povratak za gosta/korisnika. Bez migracije, commita ili deploya.


## 2026-12-19 — Uputstva UP-012 do UP-019 i UP-021/022

- Završeno sljedećih deset PDF uputstava po četiri stranice (još 40 stranica),
  sa samostalnim HTML izvorima i ugrađenim slikama u `upustva/`.
- Obuhvat: MAPR uvoz; KIF; ispravke i brisanje KIF/KUF; uvoz izvoda;
  pravila i knjiženje; automatika i kontrole; dostupni obuhvat Blagajne;
  virmani; izdavanje fakture; ino kupci i fiskalni identifikatori.
- UP-020 preskočen jer je ranije završen. Blagajna opisana u trenutnom
  obuhvatu (preusmjeravanje na putne naloge), bez izmišljenog dnevnika.
- Ekrani postojećih komponenti sa demonstracionim memorijskim podacima;
  bez poslovnih upisa, API poziva ili fiskalnog slanja. Svih 40 stranica je
  renderovano, vizuelno pregledano i provjereno za prelom, znakove i brojeve.
- Plan i Notion evidencija: 22 završeno / 28 planirano. Sljedeće UP-023.
  Aplikacijski kod i baza bez izmjena; bez commita ili deploya.


## 2026-12-19 — Uputstva UP-002 do UP-011

- Završeno deset PDF uputstava po četiri stranice (ukupno 40) sa HTML
  izvorima i ugrađenim screenshotovima u `upustva/`, po cjelinama.
- Obuhvat: mjesečni tok; firme/godine; partneri/jedinice; kontni plan/šablon;
  dokumentacija; mail/OneDrive; početno stanje; unos naloga; otvorene stavke/
  glavna knjiga; KUF. Opisi provjereni prema aktuelnim komponentama i docs.
- Slike postojeće aplikacije sa sintetičkim memorijskim podacima, bez mrežnih
  servisa, prijave ili poslovnih upisa. Nema zasebnih PNG fajlova u projektu.
- Svih 40 stranica renderovano i vizuelno pregledano; 40 ugrađenih slika,
  provjera znakova, numeracije i odsustva preklapanja. Posebno ispravljeni
  kadrovi mail/KUF forme i demonstracioni prelaz početnog stanja 2025→2026.
- Lokalni i Notion plan: 12 završeno / 38 planirano. Sljedeće UP-012.
  Aplikacijski kod i baza ostaju bez izmjena; bez commita ili deploya.



## 2026-12-19 — UP-001 Prvi ulazak i snalaženje

- PDF od sedam stranica i samostalni HTML sa ugrađenim screenshotovima u
  `upustva/pocetak-rada/`. Prijava, radni prostor, potvrda firme/godine,
  Dashboard, podmeniji, filteri/statusi i odjava; razlike po ulozi objašnjene.
- Ekrani su renderovani iz aktuelnih React komponenti sa demonstracionim
  podacima i zamjenom spoljne infrastrukture; bez upisa u bazu ili prijave.
- PDF renderovan i sve stranice vizuelno pregledane; ispravljen kadar odjave.
  Nema zasebnih PNG fajlova u projektu. UP-001 završen u lokalnoj i Notion
  evidenciji; plan obnovljen na 2 završena / 48 planiranih. Sljedeće UP-002.


## 2026-12-19 — Plan i Notion evidencija korisničkih uputstava

- `upustva/plan/`: PDF od 11 stranica, HTML i JSON evidencija 18 cjelina / 50
  uputstava (UP-001–UP-050), sa obuhvatom, publikom, prioritetom i statusom.
  UP-020 Putni nalozi završeno; preostalih 49 planirano. Prioriteti su prijedlog.
- Kreirana privatna Notion stranica sa inline bazom i svih 50 zapisa; pregledi
  Po cjelinama, Napredak i Prvo radimo - P1. ID stranice:
  43bee1fc-b958-81aa-8cbd-ff58d0220f96. Lokalni JSON čuva veze na svaki zapis.
- Provjereno 50 redova bez dodatne paginacije; statusi i obuhvat odgovaraju
  lokalnom planu. PDF ima svih 50 oznaka, Unicode tekst i funkcionalne linkove;
  svih 11 stranica renderovano i vizuelno pregledano bez preklapanja.
- Nema automatske sinhronizacije; buduće promjene evidentirati u oba mjesta.
  Poslovna baza, aplikacijski kod i postojeći PDF putnih naloga nijesu mijenjani.


## 2026-12-19 — PDF uputstvo za putne naloge

- Po zahtjevu korisnika otvoren `upustva/` za sva buduća korisnička uputstva.
- `upustva/putni-nalozi/` sadrži PDF od sedam stranica, samostalni HTML izvor
  sa ugrađenim screenshotovima postojećih React ekrana sa sintetičkim podacima. Obuhvaćeni
  podešavanja, unos, dnevnice/relacije, troškovi, knjiženje, štampa i korekcije.
- Po potvrdi korisnika zasebne PNG slike uklonjene; slike ostaju ugrađene u
  PDF i HTML izvor, pa dodatni folder slika nije potreban.
- Nema izmjena aplikacije, baze ili stvarnih naloga. PDF renderovan i vizuelno
  pregledan; opis i primjer upoređeni sa aktuelnim komponentama i obračunom.

## Zaštita brisanja: prva odbijena razmjena i neposlati nacrt

- Zajednička transakcijska provjera za sajt i pregled prije uklanjanja.
  Posebna potvrda administratora važi samo za otkazivanje neposlatog nacrta.
  Dva lokalna uklanjanja i audit u jednoj transakciji. Bez fizičkog brisanja.
- Lokalno prošlo 544/544 testova, 95 provjera brisanja i TypeScript.
  ESLint bez grešaka, pet ranijih upozorenja. Privatna komanda izvan repoa
  testirana simulacijom pregleda, primjene, promjene pokušaja, pojave JIKR-a
  i pada audita. Bez deploya, izmjene produkcije ili slanja računa.

## Lokalna ispravka testnih zavisnosti

- Reprodukovano 8 padova u grupi od 48. Ispravljene Windows putanje u
  testnom loaderu, izolovano učitavanje Puppeteera i prilagođen test
  računovodstvene štampe za Node 20.10. U narednoj grupi riješeno još
  pet padova CSV/XLSX testova zbog iste zavisnosti od Puppeteera.
- Lokalni `npm test`: 544/544 bez preskakanja, sve dodatne skripte prolaze.
  Ciljano na Node 24: 66/66. ESLint: 0 grešaka, 5 ranijih upozorenja.
  Mijenjani su samo testovi i dokumentacija; bez produkcionih radnji.

## 2026-12-18 — Ispravka navigacionog očekivanja i IRMS meni testovi

- Ranije dodat IRMS povećao je admin meni sa 16 na 17 stavki. Usklađeno
  očekivanje i provjereno odsustvo duplikata; produkcijski kod nije mijenjan.
- Dodata provjera IRMS linka, četiri admin podmenija i njihovih kategorija.
  Posebne regresije uskraćuju meni/podmenije radniku i klijentu i kada imaju
  prava izvještaja ili proslijeđena IRMS/wildcard prava. Backend autorizacija
  ostaje nezavisna i nepromijenjena.
- Svih 15 ciljanih navigacionih testova, kompletna TypeScript grupa 173/173,
  `tsc --noEmit` i ESLint testa prolaze. `npm test` nije potpuno zelen:
  kasnija grupa ima 40/48 prolaznih (5 Node 20/Puppeteer ESM padova,
  2 mocka osnovnih sredstava i 1 mail mock); runner tu staje.
  Nema produkcionih upisa,
  migracije, deploymenta niti ponovnog slanja fiskalnog računa.

## Brisanje neuspjelog fiskalnog nacrta

- Dodata vidljiva akcija u listi i proširena potvrda u detaljima. Postojeća prava, scope, zaključavanja, zavisnosti i transakcioni audit ostaju obavezni.
- Na pregledu otkriveno da Failed bez JIKR-a ne dokazuje odsustvo uspješnog PU
  odgovora. Zatvoreno provjerom read-only detalja i svih stranica razmjena;
  Accepted/LocalCompletion Failed, raniji Accepted iza kasnijeg Rejected,
  nepotpuna istorija, nepoznat ishod i promjena dokaza zaustavljaju brisanje.
- Pozitivna odluka traži stabilnu Complete/Rejected istoriju, odgovarajući
  company/invoice/environment, završeno lokalno čuvanje i dokazanu pokrivenost.
  Globalno partial istorija dozvoljena samo za dokument poslije Live granice
  sa isključivo Live dokazima; stariji zapisi ostaju za ručnu provjeru.
- Soft delete čuva broj i fiskalnu istoriju; audit dobija provjerene exchange
  ID-jeve. 71 lokalna provjera pokriva i paginaciju, nedostupne dozvole,
  vremenske/tenant konflikte, promjenu stanja i simulirani audit rollback.
  CommonJS lint je označen odgovarajućim pravilom za regresioni harness.
- Koristi se postojeći odvojeni read ključ, bez promjene dozvola ili write
  ključa. Bez produkcionih upisa, stvarnog brisanja, slanja ili deploya.
- Završne provjere: 71 deletion provjera, 13 buyer/name testova, `tsc --noEmit`
  i ciljani ESLint prolaze; cijeli `npm run lint` nema grešaka (pet postojećih
  upozorenja). `npm test` potvrđuje nove grupe i 55 početnih regresija, ali
  šira TS grupa ostaje 169/170 zbog navigacije 17/16. Ostali problemi nijesu
  prepravljani. Planer regenerisan iz CSV-a i provjeren; 42 lista.

## 2026-12-18 — Strani kupac: VAT/TAX i stvarna država

- Prvo povučen čist origin/main `a750653`. Uklonjeno ručno Tin/MNE mapiranje
  iz faktura i POS-a; zajednički čisti mapper uzima postojeće poreske/PDV
  podatke i ISO šifru države. VAT prepoznavanje je sintaksno, ne registracija.
- Dodata zaštita starog udaljenog buyer snapshot-a i reuse postojećeg API ID-ja
  na POS retry akciji; nema automatskog prepisivanja ili novog nacrta.
- Direktni SSH BatchMode pristup odbijen; korisnik je dostavio read-only
  arhivski i READ ONLY Prisma izlaz. Potvrđen jedan odbijeni pokušaj za
  IF-2026-0002, jedan API ID, Tin/SK2120282813/MNE i bez JIKR-a. Prvi dijagnostički
  UUID bio je pogrešno prepisan; ispravljen na a4dd0234 i upit ponovljen.
- Dodati testovi mapiranja, domaće regresije, anonimnog POS-a, nejasnih podataka,
  starog snapshot-a i stvarnog invoice/advance servisa sa simuliranim API-jem.
- Nema produkcionih upisa, deploya, novog slanja, migracije ili rješavanja
  stvarnog udaljenog nacrta. Commit/push ove lokalne isporuke odvojen je od deploya.
- TypeScript i ESLint čisti. Ciljani buyer/name testovi prolaze. Širi suite
  nije zelen zbog navigacionog očekivanja 16 naspram 17; dodatne stare CJS
  grupe imaju ESM/Prisma mock probleme na Windows-u. Tokom rada pojavile su
  se tuđe paralelne izmjene brisanja/prikaza fakture; ostavljene netaknute.

## 2026-12-18 — Automatski fiskalni naziv do 50 znakova

- Puni naziv artikla/usluge ostaje u lokalnom dokumentu i svim postojećim
  štampama. Samo izlazna kopija `items[].name` za Fiscal API skraćuje se do
  posljednje cijele riječi unutar 50 Unicode kodnih tačaka; jedna predugačka
  riječ skraćuje se na 50. Prazna imena blokiraju zahtjev uz broj stavke.
- Zajednička granica pokriva fakture/POS, storno payload i avansna poravnanja;
  udaljeni fiskalni nacrt čuva poslati kraći naziv. Nema novih polja/migracije,
  izmjene lokalnih snapshot-a, cijena, poreza ili idempotency ključeva.
- Regresije provjeravaju 49/50/51 znak, Unicode, granice riječi i simulirane API
  zahtjeve bez mreže. Postojeći udaljeni nacrt ne mijenja se ovim kodom;
  produkcijski deploy i rješavanje ranijeg neuspjelog nacrta ostaju odvojeni.


## 2026-12-14 — IOPPD lokalni tok bez podnošenja

- Korisnik tražio isti direktni uvoz kao PDV; za stvarnu probu nema obračun.
  Dodati mjesečni pregled/potvrda u Plate obrascima, server actions i servis sa
  istim export XML builderom. Transport PDV-a parametrizovan samo za PR-PDV2 i
  IOPPD; nema submit/sign ruta. Postojeći PDV testovi nastavljaju da prolaze.
- XML adapter ograničen na postojeću strukturu izvoza; čuva vodeće nule JMB-a,
  escape imena, niz i poreski red 097. Poslije schema validacije i čuvanja traži
  iste podatke, nepotpisanu prijavu i SUBMITTEDVALID. Ne izvršava kod iz definicije.
- Prava export+update, svježi scope/cert/izvorni obračuni, godina i redoslijed
  user/year/calculation lockova; intent audit prije locks i završni audit u tx.
  Prazni podaci, nepotpun JMB i nepodržan disability dio ne idu na IRMS.
- 55 regresija i TypeScript prolaze. Aktuelni IRMS IOPPD format nije utvrđen:
  read-only sertifikatska provjera i env.js timeout; nije napravljen stvarni
  IOPPD zapis. Stvarna proba i eventualno usklađivanje adaptera ostaju obavezni.
  Bez migracije, commita i deploya.

## 2026-12-14 — PR-PDV2 serverski XML i sačuvano bez greške

- Potvrđeni stvarni API: normal sa šifrom tipa (javni Zod schema ID je zastario),
  data-entry, validate-xml-schema i PUT return-sheet. Nema potpisivanja/submit-a.
  PR_PDV_2025 builder dijele izvoz i direktan prenos bez lokalnog XML fajla.
- Dodata dvostepena UI potvrda sa firmom/periodom/iznosima i jasnim upozorenjem
  kada se prepisuje postojeća nepotpisana prijava. Hash provjere, prava i scope,
  cert revizija, zaključavanja i audit intent/outcome. Ne ponavlja mutacije na
  timeout; nepotvrđen ishod zahtijeva prvo čitanje stanja. Nova tabela nije dodata.
- Stvarna proba: prethodna ručna BR-78333 je u međuvremenu odbačena na portalu;
  ne koristi se. Odbijeni API pokušaji nijesu kreirali zapise. Ispravljeni poziv
  kreirao BR-78334/2026 za SUMMA 2611 i sačuvao bez greške, 898,80 €, bez potpisa
  ili podnošenja. Ponovna priprema bira isti zapis; potvrda zatvorena bez upisa.
- 50 regresija, TypeScript i ESLint čisti. Bez migracije, commita ili deploya.

## 2026-12-13 — IRMS opština kao predlog pri uvozu

- Dodat predlog opštine, poreske opštine i mjesta rada iz municipality aktivnog
  osiguranja. U obrascu su izmjenjivi i mogu se isprazniti. UI označava potrebu
  provjere, jer izvor nije potvrda poreske opštine ili stvarnog mjesta rada.
- Server validira dužinu i čuva potvrđena polja samo za nove. Testirani izvorni
  predlog, izmjene i brisanje. Bez ažuriranja postojećih, migracije ili deploya.

## 2026-12-13 — Automatski raspored iz IRMS-a

- Mapiranje poznatih sedmičnih sati koristi samo novi uvoz. Korisnik je tražio
  uklanjanje naknadne dopune: uklonjeni dugme, server action i servis ažuriranja.
  Test uvoza pokriva poznate/nepoznate sate i procente bez mjesečnog fonda.
  Postojeći radnici se ne ažuriraju. Bez migracije i deploya.

## 2026-12-13 — Ugovor: konkretni nedostajući podaci

- Zamijenjena opšta poruka spiskom za izabranog radnika i firmu. Prazna polja,
  radno mjesto, određeni rok, neto i raspored provjerava zajednički helper na
  serveru i u prikazu. Izbor sačuvan nakon greške, linkovi vode na kartice.
- Tri regresije prolaze; Chrome potvrdio konkretan spisak i blokiran nacrt.
  Bez čuvanja ugovora, izmjena poslovnih podataka, migracije ili deploya.

## 2026-12-13 — Selektivni IRMS uvoz u Plate

- Izbor novih aktivnih u pregledu, provjera imena/prezimena i procenta. Svježa
  provjera IRMS-a i create prava, firm/godina/PIB scope, otvorena godina i
  transakcijski locks godine/firme. Ručno čuvanje koristi isti firm lock.
- Normalizovani JMB svih postojećih (i obrisanih) blokira duplikate bez updatea.
  Audit u istoj transakciji bilježi ID novog radnika/IRMS izvora bez JMB-a/imena.
  Ne pravi obračune i ne nagađa porez, mjesečne sate ili ugovor; zarada ostaje 0.
- 38 regresija i TypeScript/ESLint čisti. Stvarni PostgreSQL test kroz rollback
  provjerio upis/default, deduplikaciju, tuđu firmu, zaključavanje godine i
  audit failure rollback. Chrome izbor/polja i poništenje izbora rade; stvarni
  radnici nijesu uvezeni tokom provjere. Bez migracije, commita ili deploya.

## 2026-12-13 — Read-only poređenje radnika sa IRMS-om

- Dodat pregled u Plate sa lokalnom pretragom, grupama i istorijom osiguranja.
  Identitet se poredi samo punim JMB-om; duplikati i nedostajući JMB idu na
  provjeru. Istorijska odjava bez lokalnog para nije predlog za novog radnika.
- Servis provjerava Plate i IRMS scope prije i poslije preuzimanja. Po izričitom
  zahtjevu bez upisa, ovaj pregled preskače audit čitanja; ostali IRMS tokovi
  zadržavaju postojeći audit. Ne mijenja radnike, obračune ili trajne veze.
- 33 testa prolaze, TypeScript i ESLint čisti. Živa proba: 0 lokalnih, 60 IRMS
  zapisa (5 novih aktivnih, 55 odjavljenih); snapshot radnika i broj obračuna/
  IRMS audit zapisa nepromijenjeni. UI kategorije potvrđene u Chrome-u.
  Bez migracije, commita i deploya.

## 2026-12-13 — Osiguranici: puni registar i statusni prikazi

- Javnim kodom i živom probom razdvojeni lookup insured-persons i glavni employees
  API. Prvi je za obrasce i za L GROUP vraća samo 5 aktivnih; glavni registar
  vraća 60 redova, 5 aktivnih/55 neaktivnih. Konačna implementacija koristi samo
  glavni employees API, hasInsurance=1/2 i prikazne nazive koje sam portal vraća.
- IRMS → Osiguranici sa Svi radnici/Aktivni/Neaktivni, filteri ime/JMB/opština/
  osnov i 25 redova po strani. Dnevni datumi prikazuju se u Europe/Podgorica.
  Kompletna lista prolazi provjere ukupnog broja, ID-jeva i taxpayer scope-a.
  Istorijski zapisi iste osobe ostaju odvojeni; nema upisa u Plate, arhive ili
  browser storage. Audit čuva samo broj zapisa/aktivnih, bez imena i JMB-a.
- Stvarna UI proba L GROUP potvrdila je 60=5+55, statuse Da/Ne, paginaciju
  istorije, opštinu/osnov i prazan rezultat pretrage. Filteri ne ulaze u URL.
  27 IRMS regresija prolazi: 101 zapisa/paginacija, istorija iste osobe, nepoznat
  status, strani scope, promjena konteksta/sertifikata i audit greška. Bez deploya.

## 2026-12-13 — IRMS obaveze u stvarnom vremenu

- Potvrđen GET /tp/{id}/taxpayer/{id}/real-time-debits?dateTo=..., odgovor je
  cijela lista po šifri prihoda. Dodata stavka IRMS menija sa datumom i Preračunaj;
  nova čitanja sertifikatom pri otvaranju i promjeni datuma, bez IRMS taba.
- Scope/PIB i cert revizija ponovo se provjeravaju poslije mreže, audit prethodi
  prikazu i čuva samo datum/broj prihoda. Iznosi u centima, bez float množenja,
  neispravan/dupli odgovor odbija se. Nema arhiviranja salda, migracije ili plaćanja.
- Stvarna Chrome proba SUMMA SUMMARUM: 11 prihoda, sve tražene kolone i svježi
  preračun za 12. i 13.12.2026; vraćen današnji datum. 24 IRMS regresije prolaze,
  uključujući praznu listu, pogrešan scope, invalid/negative novac i audit/cert
  grešku. Dokumentacija i planer ažurirani. Bez commita i deploya.
  Završni TypeScript, ciljani ESLint i diff check čisti.

## 2026-12-13 — IRMS analitička kartica firme

- Javni kod portala potvrdio POST reports/download-report i JSON parametre:
  PIB, prihod -1, datumi knjiženja/dospijeća i PDF format. Implementiran serverski
  klijent na postojećoj X509/OIDC sesiji bez IRMS taba, uz limit i provjeru PDF-a.
- Nova stavka IRMS → Analitička kartica, godina iz radnog konteksta, obavezni
  datumi knjiženja i opciono dospijeće. Server validira datume i portalovo pravilo
  stare godine, scope/prava i očekivanu firmu, ponavlja pristup i cert reviziju,
  zatim audit prije inline/attachment isporuke. Nema baze/migracije ili knjiženja.
- Stvarna proba: SUMMA SUMMARUM 2026, originalni PDF 64.013 bajtova, tri strane,
  Chrome pregled i download. Download atribut sprečava napuštanje stranice i
  dodat je i dugmetu pojedinačne prijave. Pomoćna aplikacijska kartica zatvorena.
- 21 IRMS regresija prolazi: nov report payload vezan za autorizovani PIB,
  prazno dospijeće, kalendar/legacy pravilo, prava, cert revizija i audit rollback.
  TypeScript i ciljani ESLint čisti; dokumentacija i planer usklađeni.
  Bez commita i deploya.

## 2026-12-13 — Pojedinačna IRMS prijava i originalni PDF

- Javni kod portala potvrdio je GET return-sheet-module/{id}/taxpayer/{taxpayer}
  i return-sheet/download-returnsheet-pdf/{id}. Izdvojena zajednička izolovana
  autentifikacija/transport; binarni odgovor ostaje netaknut. Provjeravaju se
  IRMS detalj, ID, taxpayer/PIB, MIME i PDF potpis, uz limit 16 MB i PDF timeout 60s.
- Broj dokumenta otvara lokalni detalj, sa PDF iframe-om i Preuzmi PDF.
  Endpoint provjerava očekivanu aktivnu firmu i sačuvani scoped zapis, export
  pravo, svježi kontekst/verziju sertifikata i audit prije odgovora. Nema upisa
  fajlova u bazu/repo, podnošenja ili izmjena prijava, migracije ili deploya.
- Stvarni Chrome: IOPPD original prikazan; PDV PDF uspješno preuzet u Downloads
  (82.739 bajtova), bez otvaranja IRMS taba. Pomoćna aplikacijska kartica zatvorena.
  28 IRMS/CBCG regresija prolazi, uključujući stranu firmu/prijavu, neispravan PDF,
  opozvan sertifikat, audit grešku, cross-site zahtjev i inline/attachment odgovore.
- Završna direktna proba novijih PR-PDV2/IOPPD/FI/PD prijava potvrdila je sva
  četiri originalna PDF-a. Prva proba pojedinih starijih prijava je istekla na
  20s; PDF timeout podignut na 60s uz ukupni rok 120s. Portal i dalje može biti
  privremeno nedostupan, pa se greška prikazuje bez arhiviranja neispravnog fajla.

## 2026-12-13 — Podmeni IRMS prijava po vrstama

- Ispod Poreske prijave dodati Sve, IOPPD, PDV, Završni računi, Porez na dobit
  i Ostalo. Kategorije imaju zasebne adrese i filtriraju postojeće podatke;
  prikazuju broj u kategoriji/ukupno i poruku za prazan pregled. Preuzimanje
  ostaje kompletno, bez nove migracije ili upisa tokom ove provjere.
- Chrome proba svih stavki za L GROUP: Sve 364, IOPPD 154, PDV 186, FI 13,
  PD 11, Ostalo 0. Aktivna stavka je samo izabrani podmeni; povratak na Sve
  vraća cijelu listu. TypeScript i ciljani ESLint čisti. Bez commita i deploya.

## 2026-12-13 — IRMS kao zasebna stavka menija

- Pregled i endpoint premješteni u `/agencija/irms/prijave` i pripadajući
  `/preuzmi`; glavni meni IRMS otvara podmeni Poreske prijave. KIF/KUF prečica
  uklonjena, stara stranica preusmjerava; stari POST delegira istom zaštićenom
  handleru radi već otvorenih kartica. Sačuvani podaci i pristupna prava ostaju.
- Dokumentacija i planer usklađeni. Bez migracije, commita i deploya.
  U Chrome-u potvrđeni glavni meni IRMS, podmeni Poreske prijave i nova adresa;
  sačuvane prijave prikazane. Devet IRMS regresija i ciljani ESLint prolaze.

## 2026-12-13 — IRMS dugme i trajno čuvanje

- Serverski X509/OIDC klijent povezan sa postojećim dugmetom; firmu pronalazi po
  PIB-u kroz ovlašćenja, tokeni i sertifikat ostaju na serveru u memoriji.
  Ručno dodate dvije firmne tabele, jedinstveni scope/PIB/IRMS ID, atomski upsert
  i audit, kontrole konteksta/sertifikata i zaštita od starijeg paralelnog rezultata.
- Lokalna migracija primijenjena, Prisma regenerisan, dev restartovan. Purge
  obuhvata obje nove tabele (94 ukupno). Sintetička PostgreSQL provjera rollback-om
  potvrđuje scope, duplikate/status, cert reviziju, audit rollback i stvarni purge
  bez brisanja sertifikata ili druge firme. 20 ciljanih IRMS/CBCG testova prolazi.
- Stvarna UI proba: sačuvano 459; refresh zadržava 459; ponovni uvoz vraća 0 novih
  i 0 izmijenjenih. Druga firma ima odvojen prazan pregled; povratak vraća 459.
  Popravljen različit Intl prikaz datuma servera/Chrome-a eksplicitnim formatom.
- Uklonjen suvišni browser čitač poreskih prijava i pripadajuće stare regresije;
  javna IRMS i CBCG pretraga ostaju, paket 1.2.2 bez scripting dozvole.
  Postojeća Chrome kopija osvježena preko Reload-a; potvrđena 1.2.2 uključena.
  Dokumentacija i planer usklađeni. Bez commita, finansijskih upisa ili deploya.

## 2026-12-13 — Direktni IRMS API sa SEP sertifikatom

- Uz odobrenje korisnika pokrenuta read-only serverska dijagnostika postojećim
  šifrovanim sertifikatom. X509 OIDC PKCE i potvrda „Nastavi” rade bez Chrome-a.
  Bearer sam vraća 404; javni kod portala otkrio je regularni dodatni GET za
  ovlašćenje firme i pripadajući cookie. Nakon tog koraka svi pozivi vraćaju 200.
- Preuzeto i validirano svih 459 jedinstvenih prijava odgovarajućeg PIB-a kroz
  pet API stranica: 232 PR-PDV2, 197 IOPPD, 17 PD i 13 FI. Bez upisa u bazu,
  čuvanja odgovora/tokena/sertifikata na disk ili deploya. Produkcijski tok
  aplikacije nije promijenjen; trajno čuvanje ostaje naredni korak.

## 2026-12-13 — IRMS čitanje prijava bez trajnog čuvanja

- Nastavak stvarne probe: prvo čitanje je stiglo do 459, ali završni DTO je
  odbijen jer MessageSender.url zadržava početnu SPA adresu. Ispravljeno na
  provjeru trenutne kartice uz iste origin/document/request/PIB kontrole.
  Reader traži eksplicitnu potvrdu START/RESULT; `scripting` učitava samo dva
  priložena izolovana čitača na IRMS domen nakon Reload-a bez novog login-a.
  Povratak sa kraja duge liste sada koristi dostupne prethodne stranice kada 1 nije vidljivo.
- Stvarni helper 1.2.1 → aplikacija: 459 prijava u korisnikovoj kartici, potvrda
  potpunosti, 50 redova na strani, 10 strana; provjereni Sljedeća/Prethodna,
  statusi i negativni iznosi. Dodatna prazna probna kartica zatvorena radi jasnoće.
  18 ciljanih regresija, TSC/ESLint i diff check prolaze. Nema upisa redova u bazu,
  commita ili deploya. Podaci ostaju u otvorenom aplikacijskom pregledu u memoriji.

- Nakon odobrenja primijenjena 21 ranije neprimijenjena lokalna migracija;
  svih 150 je ažurno, Prisma generisan, purge coverage 92 tabele. Nema deploya.
- Pregled živog portala potvrdio je PDV/IOPPD PDF/Excel/XML opcije i 459
  jedinstvenih prijava kroz 5 stranica (232 PDV, 197 IOPPD, 17 PD, 13 FI).
  Bez preuzimanja fajlova ili čuvanja poslovnih podataka. Direktni GET iz
  instaliranog helper workera sa cookies/include vraća 404; javna stranica 200.
- Napravljen odvojeni DOM protokol za helper 1.2.0 i scoped admin pregled
  /agencija/racuni/irms samo u memoriji. Provjere identiteta/kolona/opsega/ukupnog
  broja/duplikata, dokumenta pokretača, otkaza/roka/ACK-a; postojeći IRMS tab se čuva.
- 17 ciljanih novih i postojećih helper testova, ciljani ESLint i TSC prolaze.
  Nedostajuće zavisnosti usklađene npm ci iz postojećeg lock-a bez instalacionih
  skripti/Chrome downloada; Prisma regenerisan, dev restartovan. Package/lock
  nijesu promijenjeni. Node 20.10 ima engine upozorenja za ranije deklarisane pakete.
- Uz posebno odobrenje učitana nova ekstenzija 1.2.0, stara iz moj-sajt privremeno
  isključena. Aktivna lokalna firma SUMMA SUMMARUM, nova stranica i handshake
  aplikacija/worker/reader potvrđeni porukom čekanja ispravnog PIB-a. IRMS reload
  vratio javnu stranicu; puni stvarni prenos čeka korisnikovu ponovnu prijavu.
  Nema migracije za ovu funkciju, commita, pusha ili deploya.

## 2026-12-12 — Mail prilozi kao ulaz Dokumentacije

- Dodata zasebna postavka po firmi i početni datum, uz ručni prijem i produkcijsku pozadinu. Bankovna pravila se čuvaju; svaki prilog ima svoju klasifikaciju. PDF/slike i kartice/ostali dokumenti idu u godinu IMAP prijema/primljeno i čekaju ručnu obradu. Prijem je nezavisan od automatskog knjiženja izvoda.
- Trajna namjera i stabilni ključ sprečavaju dupliranje nakon retry-ja, pomjeranja mejla ili audit/DB greške. Očuvani tombstones, porijeklo dokumenta i pregled grešaka. Dodata zaštita od pogrešnog foldera godine i preklopa firmi. Bez kreiranja finansijskih zapisa u novom toku.
- Migracija 20261212160000 (uključujući SQL CHECK za MAIL) provjerena od početka na izolovanoj bazi, pa lokalno primijenjena; Prisma generisan i dev restartovan. Sedam policy/MIME i 28 IMAP testova, standardni npm test, ciljane DB regresije izvoda/mail naloga/Dokumentacije/prijema i purge prolaze; TSC/ESLint čisti. Purge 92 tabele, stvarno testiran uz rollback i simulirani cloud.
- Nijednoj stvarnoj firmi prijem nije uključen. Stvarni mejlovi/cloud dokumenti i Trans Cargo mapiranje nijesu mijenjani. Produkcija/commit/push nijesu dio ove sesije. Planer dopunjen iz CSV-a.

## 2026-12-12 — Minimalac i završna regresiona kontrola

- Dodata datirana kvalifikacija radnog mjesta i mjesečni osnov/snapshot minimalca. I–II 1.000 EUR, III–IV 1.250 EUR, V+ 1.400 EUR; zaštita istorijskog nivoa samo u 2027. Nepuno vrijeme/dio mjeseca i naknade traže potvrđen osnov. Relevantni neto i isplata su odvojeni; korekcija ide postojećim ulazima bez promjene ugovorene plate.
- Nedostajući podaci/manjak zadržavaju DRAFT; backend ponavlja kontrolu prije knjiženja. Potvrde se ne prenose automatski u kopirani mjesec. Proknjižen snapshot je nepromjenjiv za naknadne izmjene šifarnika.
- 71 ciljnih payroll testova; standardni npm test; DB missing/below/correction/post/XML, prava/scope/verzija/godina/audit rollback, stari lifecycle i kopiranje prolaze. Stvarni purge sintetičke firme briše JSON kontrole; nema novih FK. Lokalna migracija 20261212140000 primijenjena, Prisma generisan, dev restartovan. Bez produkcije/commita. Planer regenerisan iz CSV-a.
- Otvoreno za produkciju: konačni propisi i zakonski prelaz, IOPPD potvrda, naknade/refundacije; automatska obrada promjene nivoa unutar mjeseca nije podržana.

## 2026-12-12 — Pravila plata za Euro model 2027

- Provjeren postojeći izbor po datumu obračuna i lokalni šifarnici od 2026. Dodata datirana migracija novih razreda i nultih PIO/ZZZ stopa, uključujući posebne osnove. Po zahtjevu korisnika obračun i kopiranje biraju mjesec zarade; stope i datum ostaju u snapshotu. Dodat pregled perioda u podešavanjima.
- Migracija prošla na svježoj izolovanoj bazi, zatim lokalno; Prisma regenerisan i dev restartovan. Prolaze 46 payroll i 2 copy testa, TSC/ESLint/purge, DB posebne osnove i ponavljanje migracije, postojeći lifecycle/izvoz/knjiženje/kopiranje. Nema poslovnih obračuna tokom lokalne primjene, produkcijske objave ili commita.
- Predlozi EPA 1275/1278 i dalje u proceduri; zakonski prelaz i IOPPD nijesu potvrđeni. Minimalac/istorijska zaštita nijesu dio ove izmjene stopa. Planer ažuriran iz CSV izvora.

## 2026-11-21 — Ispravka SQL ograničenja brisanja dokumentacije

- Uzrok produkcione greške je propuštena migracija CHECK ograničenja statusa. Ranija tvrdnja „bez migracije“ nije bila tačna. Migracija `20261121120000_incoming_document_removal_status` dozvoljava BRISANJE i UKLONJENO uz sve stare statuse; obavezna je pri deploy-u.
- Stvarni PostgreSQL rollback test sada izvršava lokalno uklanjanje, cloud namjeru, neuspjeli simulirani DELETE, ponovni pokušaj i završetak, te provjerava da sync ne vraća uklonjeno. Stvarni OneDrive nije mijenjan. Obje ciljane testne grupe uključene su u standardni test runner.


## 2026-11-21 — Opcionalno brisanje originala sa OneDrive-a

- Uz lokalno uklanjanje dodato eksplicitno potvrđeno premještanje originala u OneDrive korpu. Backend provjerava scope/pravo izmjene, otvorenu godinu, nepovezan PRIMLJENO dokument bez dopuna, stvarni folder firma/godina/primljeno i eTag kroz If-Match. Nema permanentDelete poziva.
- Trajan auditirani status BRISANJE prethodi mrežnom pozivu i blokira obradu. Timeout ili DB/audit greška ostavljaju ručni ponovni pokušaj; potvrđen nestanak fajla dovršava meko uklanjanje. OneDrive sync ne oživljava uklonjen zapis. Bez migracije i stvarnog cloud brisanja tokom razvoja. Dvanaest ciljnih testova, TSC i ESLint prolaze; objava i kontrolisana cloud proba ostaju.

## 2026-11-21 — Uklanjanje testne primljene dokumentacije

- Agencija može uz postojeće pravo izmjene ukloniti nepovezan dokument statusa PRIMLJENO iz otvorene godine. Potvrda jasno ostavlja OneDrive fajl. Status UKLONJENO predstavlja meko brisanje; zapis i atomski audit ostaju. KUF veze, dopune i namjera arhiviranja blokiraju radnju, uz isti redoslijed zaključavanja firme/godine kao KUF import i provjeru konteksta forme.
- Uklonjeno se ne prikazuje agenciji/klijentu, ne broji na dashboardu i ne otvara originalnom rutom; povezivanje/arhiviranje ga odbija. OneDrive sync čuva postojeći zapis pa se fajl ne vraća u listu. Nema migracije ili cloud brisanja. Šest ciljanih regresija prolazi.

## 2026-11-21 — Mobilna navigacija fiskalnog portala

- Meni „Više“ zatvara se pri izboru linka, promjeni putanje i pritisku Escape. POS portala ima povratak „← Portal“; neprazna korpa traži potvrdu odbacivanja, bez zatvaranja smjene ili odjave. Agencijski POS ostaje bez tog dodatnog linka.
- TSC i ciljani ESLint prolaze. Bez promjena baze, fiskalizacije ili slanja mejlova.

## 2026-11-20 — Deploy lint za puni ulaz u fiskalni portal

- Produkcijski build je odbio namjerne native anchor linkove pravilom no-html-link-for-pages. Dodato usko izuzeće tog pravila samo u dva klijentska ulazna fajla, sa razlogom: document navigacija kroz cookie-setting rutu bez Link prefetch-a. Ostali lint/type/build guardovi ostaju uključeni. GitHub test job sada pokreće i npm run lint prije TSC-a, da ova klasa greške ne čeka produkcijski deploy.

## 2026-11-20 — Ulaz iz klijentskog u fiskalni portal

- Dugme i bočni link Fiskalizacija sada rade punu browser navigaciju na postojeći /portal/kontekst prije /portal. Time se aktivna firma/godina postave prije učitavanja fiskalnog layout-a, bez Next Link prefetch-a i klijentskog redirect lanca kroz cookie-mutating rutu. Isti backend provjerava sesiju, fiskalnu dodjelu i firmu; prava/statusi se ne mijenjaju.
- Prijavljena produkciona prazna stranica nastaje na ovom prelasku; browser produkcijska potvrda ispravke ostaje nakon objave.

## 2026-11-20 — GitHub DB regresija pazara

- Run 44712733287: TSC i npm test prolaze; DB test check-pazar-import pada jer stare POS fixture nemaju SUMMA režim i Production okruženje koje novi potvrđeni promet zahtijeva. Pad 0,00 / 108,90 reprodukovan lokalno.
- Fixture eksplicitno označene; dodati Test, null okruženje i drugi fiskalni sistem kao negativni slučajevi. Isti stvarni rollback test sada prolazi, bez ublažavanja produkcionih filtera i bez trajnih upisa/SMTP/fiskalizacije.

## Završna provjera paketa prije commit-a — 2026-11-20

- `npm test`: 411 uspješnih testova, bez padova; jedan ranije označen preskočen test. Produkcijski `npm run build` i zasebni `tsc --noEmit` prolaze. Build ima postojeća CSS kompatibilnost/lint upozorenja, bez grešaka.
- Lokalna baza ima svih 146 migracija. Ponovljeni rollback testovi dostave, fiskalnog pristupa i POS aktivacije prolaze; testni zapisi nijesu sačuvani i nema stvarnih SMTP/API operacija. Purge pokriva 91 tabelu.
- Usklađene zastarjele otvorene PDF/mail stavke plana. Za objavu ostaju ciljni Chrome runtime, SMTP konfiguracija/eksplicitno uključivanje i kontrolisani stvarni browser/API/SMTP test; to nije dokazano lokalnim mock testovima. API saldo avansa, istorija gotovine i širi tokovi usaglašavanja ostaju zasebne faze.
- Ova provjera ne uključuje commit, push ili produkcijski deploy.

## 2026-11-20 — Direktni PDF, adresar i eksplicitna e-mail dostava

- Dodat Chromium/Puppeteer renderer bez JS-a/mrežnih zahtjeva. Izvještaji/PDF/XLSX dijele podatke; konačni račun čita potvrđeni Fiscal API detalj, validira identitet/firma/env/iznose i čuva issuer/QR/identifikatore. Vizuelno provjereni generisani sintetički PDF-ovi preko PDF.js rastera; bez stvarnih dokumenata.
- Dva scoped ekrana dostave sa pregledom PDF/XLSX, adresarom, zasebnim pravima i istorijom. Priprema ne šalje; queue je atomski; SMTP worker koristi iste nepromjenjive bajtove i aktuelna prava. Nejasan/partial SMTP ishod ostaje UNKNOWN; samo eksplicitno ponovno slanje sa novim evidentiranim poslom. Fiksni From i TLS, privatni prilozi i definisani rokovi čuvanja.
- Ručna migracija `20261120120000_fiscal_delivery` lokalno primijenjena, Prisma regenerisan, server restartovan. Purge novih tabela provjeren u stvarnom rollback testu. 73 relevantne regresije + DB rollback + realni PDF render prolaze; TSC/ESLint čisti uz ranija upozorenja. Planer ažuriran. Nema commit-a, objave, pravog slanja ni fiskalizacije.
- Automatska provjera odobravanja odbila je default-on e-mail, pa je sigurna opt-in varijanta ostala (`FISCAL_MAIL_ENABLED=true` kao eksplicitna serverska konfiguracija, bez promjene .env). Preostaje kontrolisani SMTP/browser end-to-end test pri odobrenoj objavi; API saldo avansa i šire usaglašavanje nijesu dio ovog paketa.

## 2026-11-20 — Dovršeno platformsko povezivanje POS kase

- Dodata admin ruta POS/Kasa uz fiskalni pristup. Eksplicitni izbor jedinice/registrovanog ENU-a/operatera iz API-ja; provjera spremnosti/okruženja/firme, lokalna kasa i default settings sa auditom u istoj transakciji. Nema registracije uređaja, depozita ili izdavanja računa.
- Aktivaciju radi samo platforma; uklonjena stara agencijska aktivacija i portal create-active fallback. Izdate isprave, magacin, integracija i podaci kase ostaju. Isključivanje radi bez fiskalnog API poziva.
- Pet novih regresija; DB rollback sa simuliranim API-jem potvrđuje uspješno čuvanje i atomski rollback na audit failure. Postojećih 12 access/help regresija prolaze. TSC/ESLint/purge provjereni. Bez objave ili stvarnih aktivacija.

## 2026-11-20 — Stranica Pomoć

- Implementiran `/portal/pomoc`: status firme preveden u konkretno objašnjenje, kratki vodiči i FAQ za fakture/račune/izvještaje/prava. Prečice samo za odobrene sekcije; kopiranje podataka aktivne firme uz jasno razlikovanje setup ID-a i ID-a greške računa. Bez kontakt podataka koji nijesu konfigurisani i bez slanja zahtjeva. Dvije SSR regresije prolaze; TSC i ciljani ESLint provjereni.

## 2026-11-20 — Platformski fiskalni pristup na istom klijentskom nalogu

- Dovršen nedostajući admin ekran za postojeću fiskalnu firmu: izbor klijenta iste agencije ili kreiranje novog klijenta sa dodjelom firme i pozivnicom. Admin agencije vidi taj nalog i uređuje knjigovodstvena prava; fiskalna prava ostaju platformska, odvojena od `korisnik_prava`.
- Dodata platform-managed polja dodjele; migracija čuva eksplicitne stare fiskalne dodjele. Portal auth/context koristi samo te grantove. Backend blokira posredno ukidanje preko agencijske deaktivacije/uklanjanja/druge firme; pravo scope provjerava se unutar transakcije sa zajedničkim lock-om. Revoke ostavlja računovodstveni nalog/dodjelu.
- Primijenjena lokalna migracija i restart 3000. 58 ciljnih regresija prošlo; DB rollback potvrđuje kreiranje klijenta, vidljivost agenciji, odvojena prava, zabranu deaktivacije, revoke i atomski rollback na neuspjeli audit. TSC čist; ESLint bez grešaka uz 5 ranijih upozorenja; purge 89. Bez pravih mejlova, API poziva, produkcionih promjena ili commit-a. Browser i transfer end-to-end QA ostaju.

## 2026-11-19 — Kontrolisana dopuna null okruženja

- Pregledan postojeći persist/recovery izlaznih faktura: uključuje i poslovnu finalizaciju, pa nije ponovno korišćen kao generički repair. Implementiran uzak postupak za jedan metapodatak, uz svjež API read i eksplicitnu potvrdu u admin aplikaciji.
- Provjere identiteta/iznosa/vremena/statusa i računovodstvenih veza; konkurentna verzija/zaključavanja, atomski audit. Read API ne kontaktira PU i nema fiscalize/recovery poziva.
- Simulirane regresije pokrivaju dozvoljenu dopunu, zabrane, ponavljanje, stale preview, period zaključan između čitanja, audit rollback i admin guard. Nijedan stvarni račun/baza ili API fiskalni rezultat nije mijenjan.


## 2026-11-19 — Read-only fiskalno usaglašavanje

- Pregledan trenutni Fiscal API izvor preko GitHub konektora na ec94031; provjereni SalesNet kategorije, potvrda JIKR/statusa, period i coverage pravila. Nije mijenjan API repozitorijum.
- Implementirana platform-admin kontrola po povezanom API ID-u i prodajnom obuhvatu. Poređenje provjerava stranice, granice perioda, promjenu API zbira, novčane vrijednosti i tenant identitet; istorijska nepotpunost ostaje vidljiva.
- Regresije pokrivaju cent iznose, razlike koje se međusobno poništavaju u zbiru, nedostajuće veze, status/okruženje, tuđi tenant, duplikate, prevelik/promijenjen skup i admin guard. Nema live API fiskalizacije, podataka upisanih u bazu ili automatske korekcije.


## 2026-11-19 — Portal Excel, podfaza 3c

- XLSX dodat na promet/artikle/plaćanja direktnog portala uz postojeće pravo izvoza. Zajednički snapshot/limiti za portal CSV/Excel/A4 i agencijske izvoze.
- Workbook regresije pokrivaju zasebne artikle/plaćanja i doprinos filteru naspram pune vrijednosti računa. Route regresije pokrivaju pravo, firmu, format, period, prevelik rezultat i audit. Nema fiskalnih ili mail slanja.


## 2026-11-19 — Fiskalni promet, A4 podfaza 3b

- Dodata čista A4 landscape stranica i dugme na pregledu, sa zajedničkim export loaderom za Excel i štampu. Isti period, kanal, okruženje, prava i limiti, uz read-only audit.
- SSR provjere pokrivaju test oznaku, negativnu korekciju, kompletan obuhvat, filter linkove i zabranu nedozvoljenog prikaza. Browser Save as PDF podržan kroz PrintButton; serverski PDF ostaje otvoren. Nije bilo live fiskalizacije ili slanja e-maila.


## 2026-11-19 — Fiskalni promet, Excel podfaza 3a

- Dodati XLSX writer i zaštićena agencijska export ruta. Tipizirane vrijednosti, tekstualni PIB i brojevi, odvojene stavke, granice veličine i audit.
- Regresije čitaju generisani XLSX i provjeravaju sume, početne nule, korisnički tekst nalik formuli; rute provjeravaju prava, kanal, period, limit i privatno preuzimanje. Ne šalje e-mail niti zove Fiscal API.


## 2026-11-19 — Fiskalni promet, podfaza 2c

- Read-only bočni detalj sa istorijskim snapshotima i provjerom istog filtriranog scope-a; zatvaranje čuva listu. Filter POS kase koristi opcije iste firme/agencije.
- Regresije pokrivaju neispravan ID bez upita, scope detalja, scoped opcije, SSR istorijskih podataka i escapovanje teksta; ukupno 10 fokusiranih provjera. Nema fiskalizacije, e-mailova ili deploya.


## 2026-11-19 — Fiskalni promet, podfaza 2b

- SQL zbir prodaje/korekcija i poreskih kategorija sa ograničenom dokumentnom stranicom; zajednički snapshot kroz RepeatableRead. Istorija nije mijenjana i nema fiskalnih zahtjeva.
- Fokusirane regresije: ukupan zbir za 122 dokumenta uz čitanje jedne stranice, ograničenje velikog broja stranice, tenant/query i snapshot, plus postojeće kanalne/DST provjere. TSC i ESLint čisti. Nema deploya.


## 2026-11-19 — Zajednički agencijski fiskalni promet (2a)

- Dodata ruta zajedničke OFFICE/POS prodaje i ulazi iz POS-a i Robnog. Dijeljeni tip report konteksta uklanja zavisnost obračuna od isključivo direktnog portala.
- Backend zasebno provjerava kanalna prava i dodjelu. Iznosi koriste postojeći obračun u centima, okruženje i uključivi poslovni datum. SSR regresija provjerava zabranu OFFICE query-ja korisniku sa POS pravom.
- Bez upisa poslovnih podataka, fiskalizacije, slanja ili deploya. Preostali ENU/bočni pregled/server-side paging i API usaglašavanje evidentirani u planu.


## 2026-11-19 — Fiskalni izvještaji, faza 1a

- Na osnovu korisnikovog plana prvo usklađen lokalni obuhvat prodaje: zajednička politika tenant/godina/status/režim/okruženje/EUR/tip, uključujući OFFICE_STORNO na portalu. Produkcija i test razdvojeni u pregledu i izvozu/štampi. POS uvoz pazara podrazumijevano produkcioni.
- Portal dobio odvojene iznose pozitivne prodaje/korekcija i preciznije oznake; nema izmjena fiskalnih/KIF zapisa. Dodato pet regresija stvarnih readera/politike; zajedno sa pazar testovima 9/9 prolazi. TSC i ciljani ESLint čisti. Nije bilo live fiskalizacije, slanja maila, migracije ili deploya.
- Faza 1 ostaje djelimična: API poređenje/sinhronizacija i potpuna mapa workflow-a tek slijede.

## 2026-11-18 — Globalni fiskalni pregledi

- Admin lista otvara detalj računa, zvanični QR i istoriju PU pokušaja. Dodati
  promet/PDV sa dokumentima iza zbirova i dijagnostika povezana preko Correlation ID-a.
- Svi novi pozivi koriste samo odvojeni serverski ključ za čitanje. Nema novih
  migracija, izmjene postojećih ključeva ili produkcionog deploya.

## 2026-11-18 — Uredi globalnog partnera za moju agenciju

- Dodata agencija/komitent tabela sa punim agencijskim podacima i revizijom. Save provjerava prava, firmu/dodjelu, globalni scope i dupli efektivni PIB, zaključava kanonski red i čuva izmjene + firmina podešavanja + audit u istoj transakciji. Original i identitet ne mijenjaju se.
- Prisma read projekcija obuhvata direktne i ugniježđene partnere, pretragu i count. Zasebni provjereni session/async konteksti izolovani su po agenciji; platform admin ostaje na originalu. Ne dira JSON dokumentarne snapshote. UI označava agencijsku verziju i zaključava vidljivost na agenciju.
- Migracija primijenjena lokalno; Prisma/dev restart. Prošli npm test, tri nove unit regresije, stvarni rollback agencijskog sloja sa purge-om testne firme, MAPR cache i bank warnings DB regresije, TSC/ESLint/purge checker. Stranica se kompajlira i bez sesije vraća 307. Browser host je ranije bio nedostupan; vizuelni QA ostaje. Nema izmjene stvarnih partnera, commita ili deploya.


## 2026-11-18 — Pretraga partnera i labele brzog unosa

- Dopuna: stilizovani filteri i dugme Pretraži; Obriši uz potvrdu i povratni filter Obrisani. Status koristi postojeći aktivan flag; istorijske reference ostaju, globalni partneri zaštićeni. Transakcioni audit/row lock i prava delete/update; tri nove regresije prolaze i uključene su u npm test. Korisnikov partner nije automatski obrisan.

- CSS pravilo izvoda suženo na neposrednu labelu pretrage, tako da više ne skriva nazive polja u modalu novog partnera.
- Nalozi → Partneri dobija GET pretragu i scope/domaći-ino filtere, 50 redova po stranici, stabilno sortiranje, count i navigaciju koja čuva filtere. Globalni su read-only; edit čuva kontekst liste i vodi na obrazac ispod nje.
- TSC/ESLint i simulirani upiti potvrđuju paginaciju, agencijski/firmin scope, pretragu i nevažeće filtere. Nema migracije ni izmjene partnera u bazi. Browser host nije dostupan za vizuelnu probu.


## 2026-11-18 — MAPR/SEP računi bez PDV-a

- Uzrok odbijanja DIGITELLA računa: ispravan odgovor sa `issuerInVat=false`, `taxFreeAmt=350` i `sameTaxes=null`; import je bezuslovno zahtijevao poreske redove. Zajedničko mapiranje sada rekonstruiše 0% red samo uz eksplicitni status i usaglašene iznose. Primijenjeno u KIF/KUF batch-u, preview ruti i robnom MAPR čitaču.
- Četiri regresije provjeravaju pozitivan/negativan iznos, nedostajuće dokaze, neispravne iznose i postojeći oporezivi tok. TSC čist. Nema migracije, upisa poslovnih računa ili automatskog ponavljanja uvoza.


## 2026-11-17 — Preuzimanje podešavanja iz oba SEP okruženja

- Prvi korak traži sertifikat klijenta i lozinku jednom, prijavljuje se direktno kao korisnik bez unosa PIB-a u oba SEP okruženja i provjerava da se otvorila izabrana firma. Dostupni podaci popunjavaju postojeće obrasce uz pregled i čuvanje koje pokreće admin.
- Novi profili imaju unaprijed popunjene podatke softvera Summa Fiscal: testna verzija 0.1.0 i sertifikovana produkciona 1.0.1. Popunjavanje iz SEP-a ne mijenja podatke o softveru.
- Uz izbor admina i potvrdu firme u produkcionom SEP-u isti sertifikat i lozinka mogu da se sačuvaju u šifrovanom trezoru Fiscal API-ja za potpisivanje. Aktivacija sertifikata je poseban korak. Audit prijave sadrži samo ishod čitanja. Nema migracije ni promjene Fiscal API-ja. Regresije simuliraju prijavu i slanje u trezor; stvarna prijava ostaje za provjeru.

## 2026-11-17 — Vođeno podešavanje fiskalizacije

- Admin dobija deset koraka od provjere firme do aktivacije. Napredak se računa iz sačuvanog stanja; greška ili čuvanje vraćaju na odgovarajući korak. Produkcioni ENU može da se poveže ili registruje u vodiču. Postojeći prikaz svih podešavanja ostaje dostupan za održavanje. Nema migracije.

## 2026-11-16 — Status fiskalizacije i poruke EFI-ja

- Provjera spremnosti koristi aktivaciju iz Fiscal API-ja da zadrži ispravan status firme. Neuspjeli kontrolni račun u adminu prikazuje EFI razlog uz Correlation ID. Provjereni su simulirani EFI odgovori, TypeScript, lint i regresioni testovi.

## 2026-11-16 — Povezivanje postojećeg produkcionog ENU-a

- Na detalju fiskalne firme platformski admin može povezati produkcioni kod i internu oznaku iz SEP-a. Ako je isti ENU ranije unesen kao neaktivan u testu, koristi se postojeći zapis i može se ponoviti aktivacija poslije prekida. Testni uređaj koji je u upotrebi ostaje netaknut.

## 2026-11-15 — OneDrive izvodi i dokumenti na početnom pregledu

- Dodat pregled povezanog foldera, poređenje sa evidencijom izvoda, uvoz izabranih ili svih novih i link na postojeće knjiženje. Početni pregled dodaje dva OneDrive brojača uz prava aktivne firme i poslovne godine.

## 2026-11-14 — OneDrive arhiviranje mail izvoda

- Dodat izbor OneDrive foldera po bankovnom računu i godini. Zajednički pozadinski tok čuva original tek poslije potvrđenog knjiženja izvoda i naloga, ponavlja privremene greške i prikazuje kolizije naziva. Migracija dodaje referencu IMAP priloga i odredište, a purge uklanja pripadajuće zapise iz baze.

## 2026-11-14 — KUF uvoz tokom navigacije

- Red uvoza, rezultati i konta za dopunu ostaju u radnom prostoru agencije. Prelazak između firmi osvježava kontekst unutar aplikacije. Zahtjevi za uvoz provjeravaju izvornu firmu i godinu.

## 2026-11-14 — Zbirno premještanje proknjiženih računa

- Dodata zbirna akcija u Dokumentaciji uz provjeru konteksta i prikaz rezultata. Jedan stvarni račun 3L COMPANY uspješno je premješten pri dijagnozi. Regresija provjerava izbor isključivo proknjiženih dokumenata za aktivnu firmu i godinu.

## 2026-11-14 — Zbirni KUF uvoz iz Dokumentacije

- Dodato dugme Uvezi sve račune uz zajedničku knjigu, uz pojedinačne izbore, napredak i postojeći unos konta kod računa koji ga traže.

## 2026-11-14 — Klijentska dokumentacija i arhiva KUF-a na OneDrive-u

- Dodat prijem klijentskih fajlova i skenova iz OneDrive-a, mobilni PDF i QR, zahtjev za dopunu, postojeći MAPR i ručni KUF unos, otvaranje originala iz KUF-a i naloga.
- Dodata migracija za šifrovanu OneDrive vezu, folder firme i evidenciju dokumenata. Pozadinska provjera premješta original prema stvarno proknjiženoj KUF knjizi i vraća ga pri poništavanju. Purge uklanja zapise testne firme iz baze, a udaljeni originali ostaju u OneDrive-u.
- Izolovani PostgreSQL, simulirani OneDrive, KUF brisanje i MAPR regresija prolaze. Stvarno povezivanje, slanje i kamera ostaju za probu na testnoj firmi.

## 2026-11-14 — Zadržavanje zajedničke baze i plan selektivne obnove

- Vlasnik je odlučio da sve agencije ostanu u jednoj bazi; posebne baze po
  agencijama se ne uvode.
- Dodat obavezni budući zadatak F-OPS-AGENCY-RESTORE za obnovu samo jedne
  agencije: privremena baza, potpun obuhvat veza, potvrda perioda, sigurnosna
  kopija prije obnove, blokada upisa te agencije, zaštita drugih/globalnih
  podataka, audit i izolovani testovi uspjeha/neuspjeha.
- Ažurirani CURRENT_STATE, NEXT_STEPS, arhitektura i CSV planer (funkcionalnost
  i odluka O-032); Excel regenerisan. Status je planirano za kasnije, bez
  implementacije, promjene baze ili pristupa serveru.

## 2026-11-13 — Glavni sajt i zaštita serverskog ZIP-a

- Pronađena korisnikova skripta /home/deploy/deploy.sh: /var/www/app, main,
  npm install i PM2 restart moj-sajt. Nginx domen summasummarum.me vodi na
  port 3000; HTTP 200. MySQL summasum_ ima 27 InnoDB tabela.
- Dodat osmi cilj u panelu/backendu/root helperu i pre-deploy backup mapiranju.
  Novi catalog-v3/sudo čuva kompatibilnost ranijeg catalog v2 sa sedam sajtova.
  Lokalna age kopija summasum_ (19.215.128 bajtova) i OneDrive SHA256 provjereni;
  prvo slanje je dalo warning, ponovljeni pokušaj je uspješan. Nije rađen puni restore.
- Vlasnik je izričito zabranio diranje bank-statement-downloader.zip.
  Izuzeta samo tačna putanja iz status provjere glavnog sajta. Snapshot
  umjesto pull radi fetch, provjeru fast-forward odnosa i diff za ZIP; nova
  verzija koja ga mijenja/uklanja se odbija prije merge. Nema stash/reset/
  restore, izmjene originalne skripte ili trajnih promjena Git index flagova.
- Helperi/sudo instalirani uz SHA256/visudo provjeru i prethodnu kopiju u
  /var/lib/summa-deploy/install-main-site. Stvarni ZIP nepromijenjen po SHA256,
  inode-u i mtime-u; main ready=true. Novi izbor u webu čeka commit/push/deploy.
- Prošlo 30 Python deploy/shell, 16 JS deploy/backup, TSC i ESLint; test sa
  stvarnim izolovanim Git repozitorijumima potvrđuje očuvanje ZIP-a tokom
  update-a drugih fajlova i odbijanje njegovog upstream brisanja.
- Produkcijsko knjigovodstvo je korisnik uspješno deployovao na 2b1b47d u
  12:00:56 UTC. Ova sesija nije pokrenula deploy/migracije bilo kog sajta.
  Dokumentacija/CSV planer ažurirani; noćni backup raspored nije mijenjan.

## 2026-11-13 — Deploy bez blokiranja zbog OneDrive-a

- Korisnik je odobrio novu lokalnu kopiju samo baze izabranog sajta prije
  deploya; neuspjeh lokalne kopije blokira, cloud greška samo upozorava.
- Prethodni pokušaj 11:26 UTC zaustavio se nakon rclone grešaka sve četiri
  baze; migracije nijesu počele. Kasnija provjera veze/kopiranja je uspješna;
  istorijski precizan uzrok rclone greške nije utvrđen iz sačuvanog loga.
- Zaseban root-owned helper/queue/uploader i timer 5 min; noćni helper,
  raspored i status četiri baze ostaju netaknuti. Scope po sajtu/UUID;
  originalne deploy skripte i poslovni podaci nijesu mijenjani.
- Pregled konfiguracija potvrdio četiri PG baze, dvije lokalne MySQL baze
  (Rahmetli/Dokumenta) i Royal bez baze. MySQL dump koristi transakcijski
  snapshot, rutine/trigere/evente i čuva .env unutar šifrovane arhive.
- Lokalna provjera: dump, age dešifrovanje, sadržaj/SHA256; PG dodatno
  pg_restore list. Ovo nije novi puni restore test. Cloud potvrda zahtijeva
  ponovno preuzimanje šifrovanih bajtova i isti SHA256/veličinu. Retention
  dira samo potvrđene deploy zapise, čuva neposlate i najnoviju kopiju.
- Instalirano na serveru uz kopiju prethodnog helpera, provjeru SHA256 i
  systemd jedinica. Šest stvarnih lokalnih kopija i šest OneDrive kopija
  uspješno provjereni; nije pokrenut deploy niti migracija. Upload timer aktivan;
  noćni termin ostaje 14.11.2026. u 03:00 CET.
- UI prikazuje odvojene rezultate lokalne i cloud kopije. Prošlo 27 Python
  deploy/shell + 13 backup, 16 JS, TSC i ciljani ESLint. Dokumentacija i
  CSV/Excel planer ažurirani. Bez nove migracije, commit/push ili web deploya.

## 2026-11-13 — Izbor svih sedam sajtova za deploy

- Dopunjen raniji preuski obuhvat: selector za knjigovodstvo, rahmetli,
  dokumenta, royalservices, spedicija, fiscal-api i turizam. Naziv dugmeta,
  opis i istorija se mijenjaju zajedno sa izborom; zahtjev auditira tačan sajt.
- Fiksni serverski katalog v2, odvojeni state fajlovi i zajednički lock/busy
  guard. Legacy status ostaje kompatibilan sa produkcijskim ekranom 28178c0.
- Provjerene sve stvarne skripte i HTTP dostupnost. Royal snapshot bez
  nepotrebnog sudo/chown/chmod; Špedicija samo fiksni nginx test/reload kroz
  helper. Hash pin blokira promijenjenu skriptu dok se ne pregleda. Originalni
  projekti nijesu mijenjani. PrivateTmp isključen da Fiscal CLI/UI dijele lock.
- Helper/service/sudoers instalirani uz SHA256/visudo/systemd provjere i
  prethodnu kopiju u root-only install-v1. Svi sajtovi spremni osim Špedicije:
  dva postojeća package-lock fajla izmijenjena; ostavljena netaknuta.
- Prošlo 8 JS deploy + 7 backup, 17 Python/shell testova, TSC/ESLint;
  browser potvrđuje sedam opcija i promjenu cilja. Produkcijski deploy i
  migracije nijesu pokrenuti, nema nove migracije niti commit/push-a.
- Otkriven i ispravljen raniji start_failed: reset-failed nad nikad aktivnim
  oneshot servisom vraća Unit not loaded. Reset se sada radi samo za failed
  servis; stvarna start funkcija uspješno je provjerena izolovanom true
  jedinicom bez deploya. Probna jedinica i podaci uklonjeni poslije provjere.
- Dokumentacija i CSV/Excel planer usklađeni. Web izbor čeka objavu.

## 2026-11-13 — Deploy sa migracijama iz Admin sajta

- Povezan deploy knjigovodstva: admin audit → root helper → nezavisni
  systemd posao → provjeren backup → fiksna skripta kao deploy korisnik.
  Skripta sada uključuje migrate deploy prije generate/build/PM2/HTTP provjere.
  Zaštite: lokalni guard bez SSH, fiksni sajt/komanda, deduplikacija, 120 s,
  zaključavanje CLI/UI, ograničeni privatni logovi i javna projekcija statusa.
- Helper/service/uski sudoers instalirani uz SHA256, visudo i systemd
  provjeru. Status pod korisnikom deploy radi; ready=false jer server još ima
  staru skriptu/commit fbba327. Servis nije startovan i produkcijske migracije
  nijesu izvršavane. Prvo objaviti ovu verziju redovnim ručnim postupkom.
- Sve skripte koje je vlasnik naveo pronađene. Rahmetli/Royal su aliasi,
  Fiscal komanda symlink; Špedicija i Turizam već migriraju. Royal i
  Špedicija traže prilagođavanje neinteraktivnih sudo koraka prije dugmadi.
  Druge projekte nijesmo mijenjali niti pokretali njihove deploy skripte.
- Prošlo 6 JS deploy + 7 postojećih backup JS regresija, 11 Python/shell
  deploy regresija, TSC i ciljani ESLint. Browser prikazuje novi ekran i
  onemogućeno lokalno dugme. Nema nove migracije; nema commit/push-a.
- CURRENT_STATE, NEXT_STEPS, arhitektura i CSV/Excel planer usklađeni.

## 2026-11-13 — Podmeni Admin sajta

- Na zahtjev vlasnika prvo izdvojena stavka Admin sajta sa dva taba:
  Backup baze i Deploy sajta. Backup komponenta/actions premješteni pod
  `/admin/sajt/backup`; stari URL preusmjerava, revalidacija koristi novu putanju.
- Deploy stranica je placeholder. Potvrđeno jedno buduće dugme za deploy i
  migracije zajedno; serversko izvršavanje za sada odloženo. Postojeća deploy
  skripta je samo pročitana, bez izmjena i bez deploya/migracija.
- Provjeren prelazak između tabova, admin zaštita i postojeće backup regresije.
  Dokumentacija i CSV/Excel planer usklađeni; nema nove migracije.

## 2026-11-13 — Admin ekran Backup i ručno pokretanje na serveru

- Dodati admin-only ekran/status/server action, četiri kartice baza, faze
  procesa, raspored, OneDrive provjera/veličina i datum restore testa.
- Root helper iz `scripts/ops/summa-backup-control.py` izlaže samo javnu
  projekciju statusa i pokretanje fiksnog servisa; instaliran sa uskim sudoers
  pravilom. Audit prije akcije, jedinstven zahtjev, zaključavanje i 2 min
  razmaka; nema novih tabela/migracija ili pristupa tajnama iz browsera.
- Browser proba potvrdila je audit i napredak. Slanje prvog probnog prolaza
  nije uspjelo; stare uspješne kopije i retention zaštita su ostali netaknuti.
  Ponovljeni serverski servis završio je sve četiri provjerene OneDrive kopije.
  Ispravljeno je ručno pokretanje dok systemd čeka automatski retry.
- Vlasnik je precizirao da lokalni program ne smije upravljati produkcijom.
  Uklonjeni SSH transport i .env podešavanja, opozvan samo novonapravljeni
  ključ na serveru i obrisan njegov par sa Maca. Production/Linux guard;
  lokalni ekran je informativan i ima onemogućeno pokretanje.
- Provjere: 7 JS + 13 Python regresija, kompletni npm test bez pada, TSC i
  ciljani ESLint; sudoers sintaksa i stvarni server proces. Web aplikacija
  nije deployovana niti je napravljen commit/push; čeka redovni deploy.
- Tačan kompajlirani Node bridge provjeren pod serverskim deploy korisnikom
  sa NODE_ENV=production: status četiri baze i prihvaćeno ručno pokretanje.
  Četiri prazna OneDrive fajla nastala tokom neuspjelog probnog slanja
  uklonjena su tek poslije provjerenog uspješnog prolaza; postojeće ispravne
  kopije nijesu brisane. Privremeni instalacioni/test fajlovi su uklonjeni.
- Provjera ponovljenog ručnog zahtjeva otkrila je systemd StartLimit iz ranijih
  pokušaja. Evidentiran ručni zahtjev sada resetuje taj brojač prije pokretanja;
  automatsko ponavljanje ostaje ograničeno i noćni raspored je nepromijenjen.
- Završna proba iz deploy korisnika završena 13.11.2026. u 04:12 CET:
  sve četiri baze ponovo poslate/preuzete i provjerene; servis bez greške,
  timer aktivan, naredni termin 14.11.2026. u 03:00 CET. SHA256 instaliranih
  serverskih skripti odgovara verzionisanim izvorima.

## 2026-11-13 — Aktiviran noćni backup četiri produkcijske baze

- Na izričit zahtjev vlasnika aktiviran systemd timer u 03:00 Europe/Podgorica
  za knjigovodstvoonline, summa_fiscal, spedicija i turizam_prod. Nadoknada
  propuštenog termina; retry poslije 15 minuta, do tri pokretanja u tri sata.
- Dodati verzionisani izvori u `scripts/ops/`: backup, konfiguracija, service,
  timer i ručna provjera vraćanja. Na serveru instaliran age iz Ubuntu paketa;
  postojeći rclone i Fiscal API Docker backup su zadržani. Aplikacije/baze
  nijesu mijenjane, osim izolovanih privremenih restore baza koje su uklonjene.
- Komprimovani pg_dump, SHA256 metapodaci i potreban materijal za obnovu
  (knjigovodstveni .env; fiskalni sertifikati/razmjene/vault ključ) šifruju se
  prije lokalnog čuvanja i slanja. Tajne nijesu ispisane niti upisane u git.
  Zasebna kopija age ključa sačuvana na Macu uz 0600; upoređena sa serverom.
- Svaka kopija provjerena ponovnim preuzimanjem. Retention 30 dana obrađuje
  samo tačne nazive backup-a iste baze poslije njenog uspjeha; nepoznati
  fajlovi/putanje i aktuelna kopija su izuzeti. Neuspjeh jedne baze ne
  zaustavlja ostale. Status/journal postoje; email/chat slanje nije podešeno.
- Sedam regresija prošlo: opseg/stari fajlovi/granični datum/aktuelna kopija,
  izostanak brisanja nakon neuspjelog dump-a/upload-a/provjere i nastavak
  ostalih baza nakon greške. TSC čist; systemd jedinice provjerene.
- Završni puni backup: 6.392.096 šifrovanih bajtova na OneDrive-u; puni
  restore sa OneDrive-a potvrđen za 133/20/11/31 tabela u četiri baze.
  Privremene baze uklonjene (preostalih 0). Timer enabled/active; sljedeće
  izvršavanje 14.11.2026. 03:00 CET. Dokumentacija i CSV/Excel planer usklađeni.

## 2026-11-13 — Povezivanje produkcijskog servera sa OneDrive-om

- Na zahtjev korisnika instaliran rclone v1.76.0 iz zvaničnog izdanja uz
  provjeru SHA256; bez izmjena aplikacije, baze ili postojećeg backup servisa.
- Korisnik je sam završio Microsoft prijavu i odobrenje. Konfigurisan remote
  `summa_onedrive`, lični OneDrive, scope `Files.ReadWrite offline_access`.
  Token se čuva samo na serveru uz 0600/0700 prava; nije kopiran u dokumentaciju.
- Kreirani `Summa backup/knjigovodstvoonline` i `Summa backup/fiskal-api`.
  Probni fajl od 105 bajtova poslat i preuzet, uz identičan sadržaj/SHA256.
- Korisnik je zatim potvrdio da obuhvat uključuje i `spedicija` i
  `turizam_prod`; dodati su njihovi OneDrive podfolderi. Automatski backup
  treba da obuhvati sve četiri produkcijske baze.
- Veza je završena; automatski backup, slanje stvarnih baza, šifrovanje,
  zadržavanje i restore test nijesu dio ovog koraka. CSV planer ažuriran.

## 2026-11-13 — Zajednička konta i obračun PD pozicija 16/37

- Dodato jedno podešavanje konta obaveza za obje pozicije, bez konta rashoda.
  Legacy šeme ostaju čitljive; različite šeme za 16 i 37 backend ne prihvata.
- Isplate po kontu prvo zatvaraju ranije nepriznati početni dug (37), pa
  tekuće obaveze; njihov neisplaćeni dio ide u 16. Preostali stari dug se
  ne uključuje ponovo. Samo POSTED, scope i period; bez zaključnih naloga.
- Banka/blagajna i jasne ručne isplate uz grupu 24; povraćaji/crvena storna
  se računaju neto. Nejasne korekcije/preknjiženja i avansi daju provjeru
  umjesto automatskih 16/37. Pregled prikazuje razradu i zbirove po kontima.
- Unit i stvarni PostgreSQL rollback provjerili djelimično/puno zatvaranje,
  odvajanje konta, legacy šemu, scope/statuse/period, korekcije, SSR, čuvanje,
  sačuvane prijave, XML i purge. Korisnička konta i prijave nijesu mijenjani.
  Nema migracije. Browser sesija istekla; interaktivni pregled ostaje.
  TSC, ciljani ESLint i npm test prošli. Dokumentacija i CSV planer dopunjeni;
  Excel regenerisan iz CSV izvora.

## 2026-11-01 — Uvoz 27 globalnih radnih mjesta

- Po izričitom zahtjevu vlasnika preuzet autorizovani read-only snimak svih
  27 pozicija/naziva/punih opisa sa `summasummarum.me/pozicije.html`. Kreirana
  statička data migracija `20261101140000_globalne_pozicije_summa`; kredencijali
  i sesija nijesu upisivani u repozitorijum ili dokumentaciju. Izvorni sajt
  nije mijenjan i ne poziva se tokom migracije.
- Globalni naziv se poredi case-insensitive i bez spoljnih razmaka. Ažuriraju
  se samo puni opisi postojećih globalnih redova, uz očuvanje ID/naziva/aktivnosti;
  nedostajući se dodaju kao globalni. Agencijske verzije i custom redovi,
  podaci zaposlenih i snapshot ugovora se ne mijenjaju. Transakcija/table lock,
  audit prije/poslije, ponovljena primjena bez novih izmjena ili duplog audita.
- Lokalno dopunjeni Administrativni radnik, Konobar, Prodavac i Vozač; dodata
  23 nova. Knjigovođa ostaje: ukupno 28 globalnih. Byte-for-byte potvrđeno svih
  27 opisa prema snimku sajta i zadržavanje postojećih ID-jeva/agencijskih redova;
  zabilježeno 27 import audit zapisa. Migracija deploy + generate završeni,
  dev restartovan, admin stranica odgovara HTTP 200.
- QA: TSC, ciljani ESLint, rollback migracioni test svih 27/opisa/ID-jeva,
  neaktivnosti, override i istog agencijskog naziva, zaposlenog/snapshot-a,
  audita i ponovljenog SQL-a; company purge čuva cijeli katalog. Prošla i
  regresija ugovora/otkaza/obračuna/štampe/prava/purge i coverage 84 tabele.
  Nema nove tabele/FK; schema/purge komentar i dokumentacija/CSV planer dopunjeni,
  Excel regenerisan. Server mora zasebno migrate deploy, generate i restart;
  nema nove `.env` postavke. Commit/push nije rađen.

## 2026-11-01 — Čuvanje ručnog naloga poslije Entera

- Reprodukovan prijavljeni Save problem: fokus/Enter na prazan red upisuje
  automatski opis, a backend odbija red bez konta. Greška je bila van vidljivog
  dijela, iznad cijele tabele. Prije ispravke novi unit i pravi browser scenario
  padaju sa stavke_nevalidne i onemogućenim nastavkom.
- Prazan red više ne dobija opis dok nema konto; backend prihvata i zatečene
  neupotrijebljene redove samo sa opisom. Konto/partner/dokument/datumi/iznosi
  i dalje traže potpunu validaciju. Save greška prikazuje se uz dugme.
- Fokus i otvaranje pretrage partnera razlikuju se od izmjene vrijednosti;
  ne blokiraju Post sačuvanog naloga. Stvarne izmjene i brisanje/dodavanje i
  dalje traže Save. Provjeren Enter u naredni red, fokus partnera, promjena
  iznosa i ponovno čuvanje na istoj URL adresi, pa post/reopen istog naloga.
- Prošli TSC, ciljani ESLint, unit regresija i browser tok privremene firme;
  testna firma uklonjena. Korisnički nalog/iznosi nijesu mijenjani. Nema
  migracije/.env promjene. Dokumentacija i planer dopunjeni; commit nije rađen.

## 2026-11-01 — Puni ručni editor naloga izvoda

- Implementiran Edituj nalog iz Predloga i detalja naloga: puna zaglavlja i
  stavke, dodavanje/brisanje uz stabilne redove, pretraga partnera/konta,
  Enter navigacija i F8/F9/F10. Greška Save-a zadržava unesene vrijednosti;
  nesnimljene izmjene blokiraju post prethodne verzije.
- Ručno sačuvan nalog ima journal_mode MANUAL. Post koristi njegove stvarne
  redove bez regeneracije, a izvorni parser ostaje evidencija/upozorenje.
  Postojeći ID/broj se čuvaju; AUTO save/rules i stari post obrasci odbijaju
  prepisivanje. Statusi naloga/izvoda ostaju usklađeni kroz post i reopen.
- Backend zaključava scope/godinu/PDV/izvod/nalog, provjerava prava oba modula,
  svježe revizije, konta/analitiku/jedinicu i pozitivan balans u centima.
  Postojeće alokacije provjeravaju se prema neto iznosu/kontu/partneru ručnog
  naloga ili se eksplicitno uklanjaju sa auditom i osvježavanjem plaćanja.
  Grupna zamjena konta podržava ručni nalog bez prepisivanja izvornog parsera.
- QA: TSC, ciljani ESLint, npm test; rollback lifecycle/scope/prava/PDV/audit/
  fakture/purge; paralelni Save i Post sa jednim pobjednikom u zasebnoj bazi;
  regresije reopen, grupne zamjene konta i računovodstvenog jezgra. Pravi Chrome
  tok privremene firme potvrđuje Edituj, add/delete srednjeg reda, očuvanje
  unosa nakon greške, Save/post/reopen istog naloga. Privremeni podaci/baza
  uklonjeni. Nije rađena korekcija ili knjiženje stvarnih korisničkih iznosa.
- Ručna migracija 20261101120000_bank_manual_journal lokalno primijenjena,
  Prisma generisana i dev restartovan. Company purge dokumentovan i testiran;
  nema novog FK/tabele/.env ključa. Stanje/naredni koraci/domen/arhitektura i
  CSV planer usklađeni, Excel regenerisan. Commit/push nije rađen.

## 2026-11-01 — Stari izvod 3 POSTED uz DRAFT nalog

- Read-only potvrđeno: izvod 3 je zadržao POSTED iz jula, dok je nalog ranije
  vraćen u DRAFT u oktobru; zastarjele posted oznake ostale su na oba zapisa.
  UI je zato prikazivao Proknjižen i blokirao Save. Nalog nije aktivan u GL-u.
- Dodat kontrolisani sync_draft_statement tok uz postojeće lockove, scope,
  ownership/zavisnosti, update/post prava, godinu/PDV i optimistic version.
  Save i primjena pravila prvo usklađuju stari par u istoj transakciji; posebna
  akcija Uskladi sa nacrtom koristi isti lifecycle. Read je bez mutacije;
  istinski POSTED par i dalje ne može direktno da se uređuje. Audit je atomski.
- Normalizacija zadržava nalog/ID/broj/stavke i originalni datum vraćanja u
  nacrt, čisti stale posted metadata i osvježava plaćanja. Matematički dobar
  predlog dobija READY i ponovno knjiženje istog naloga; loš ostaje NEEDS_REVIEW.
  Preview sabira banku po zaglavlju, kontra redove odvojeno u centima; nema
  automatskog izjednačavanja duguje/potražuje po pogrešno pročitanim stavkama.
- QA: TSC, ciljani lint, npm test i stvarna rollback fixture regresija legacy
  para, SSR bez upisa, verzije, nedostajućeg post prava, godine/PDV, zavisnosti,
  audit rollbacka, Save/rules/eksplicitnog sync-a, ponavljanja i repost-a istog
  naloga. Prošli postojeći CBCG/readiness/bank lifecycle scenariji.
- Nakon provjere kontrolisano usklađen samo prijavljeni lokalni izvod 3,
  kroz isti backend uz stvarna prava/scope/lockove i audit. Prije/poslije su
  byte-for-byte JSON snimci svih iznosa, konta, izvornih i nalog stavki identični.
  Izvod je sada NEEDS_REVIEW, isti nalog DRAFT, bez knjiženja ili mijenjanja
  iznosa. Read-only stvarni SSR potvrđuje Save i preview 43,60 / 127,48 bez
  lažnog bankovnog priliva. Ostaje pogrešno parsiran priliv 3×0,36; potreban
  originalni PDF za korekciju izvora. Ostali korisnički izvodi nijesu usklađivani.
- Nema šeme/migracije/.env promjene. Stanje/naredni koraci, domen/arhitektura
  i CSV planer usklađeni; Excel regenerisan. Commit/push nije rađen.

## 2026-11-01 — READY kontrola i grupno knjiženje izvoda

- Korisnik potvrdio CBCG pretragu. Read-only analiza njegovih spremnih izvoda
  utvrdila je stari parser problem na 9 i 10: neusklađen zbir/smjer stavki i
  zaglavlja, uz ispravne 221/223. Stari kod baca zbirnu grešku i poništava grupu.
- Zajednička kontrola koristi cijele cente/BigInt i provjerava zaglavlje,
  priliv/odliv aktivnih stavki i njihov smjer. Koriste je import, čuvanje,
  primjena pravila, list/detalj i backend knjiženja. Stari READY se bez read
  mutacije prikazuje Za provjeru sa razlikama i bez kontradiktorne stare napomene.
- Samo Proknjiži spremne smije preskočiti matematički neispravne: ne knjiži ih,
  vraća jasnu djelimičnu poruku i audit agregat navodi preskočene ID-jeve.
  Direktni izbor je blokiran uz detalj izvoda; zaključan PDV dobija svoju poruku.
  Ostale transakcijske provjere, zaključavanja, ravnoteža i audit ostaju obavezni.
- QA: TSC, ciljani lint, npm test, centi/smjer/ignored/prazno, SSR i stvarni DB
  lifecycle rollback: validan+nevalidan batch; direktna blokada; edit/rules ne
  vraćaju pogrešan READY; sve sporno; postojeći reopen/CBCG/prava/periodi/audit.
  Isti korisnički izvodi provjereni sa starim i novim servisom u jednoj obavezno
  poništenoj transakciji: originalni uzrok potvrđen; 223 knjižen u probi sa
  izbalansiranim nalogom; 9/10 bez naloga. Ni probno knjiženje ni audit nijesu
  ostali u korisničkim podacima. Dev/build nijesu zaustavljani/pokretani.
- Nema promjene šeme/.env. Parser nije prepravljan iz nepotpunog raw teksta:
  originalni 009.pdf/010.pdf nijesu pronađeni u radnim referencama; za njihovu
  korekciju potreban je originalni raspored PDF-a. Postojeći iznosi ostaju.
  Usklađeni stanje/naredni koraci/izvodi i CSV planer; Excel regenerisan.

## 2026-10-31 — CBCG pomoćnik u izvodima

- Proširen postojeći IRMS Chrome/Edge pomoćnik na 1.1.0; zasebni CBCG protokol,
  host pristup i čitač, bez izmjene IRMS toka. Dugme uz nepoznatog partnera u
  Stavkama izvoda i Predlogu naloga popunjava račun i klikne vidljivu Pretragu.
  Eventualni CAPTCHA/OK potvrđuje korisnik; poruka ne prekida čekanje rezultata.
- Verifikovani račun/jedan nosilac/PIB vraćaju naziv/adresu/grad samo pokretačkom
  redu. ACK nakon validacije zatvara njegov tab i vraća fokus. Session state,
  dokument/tab ID, serializacija poruka i alarm pokrivaju reload workera,
  paralelne pretrage, timeout, otkaz tokom otvaranja i zatvaranje korisničkog taba.
- Postojeći partner se traži tačno po PIB-u kroz scoped API; više traži izbor.
  Novi partner se samo predlaže u popunjenom modalu. Korisnik potvrđuje partnera,
  a red čuva preko postojeće update action. Nema nove poslovne mutacije, šeme,
  migracije, .env izmjene niti automatskog knjiženja. Brzi modal sada prima i
  adresu/grad/račun; ostali pozivaoci zadržavaju postojeće podrazumijevane vrijednosti.
- QA: dev nije zaustavljan i build nije pokretan. TSC/npm test prolaze; ciljano
  lint bez greške (postojeći useEffect warning u PartnerSearchInput). Dev baza
  korišćena samo u rollback fixture transakciji: potvrda jednog reda, nepromijenjen
  drugi red, učenje žiro računa, stale verzija, scope/prava/godina/PDV i audit rollback.
  Novi čitač u izolovanom privremenom Chrome profilu stvarno je dobio naziv/PIB/
  adresu/grad za javni probni račun, bez ručnog OK u ovoj probi. Testni CBCG tab
  zatvoren i profil uklonjen; nije korišćen korisnički Chrome profil. Puni tok
  učitane ekstenzije u prijavljenom programu ostaje ručni QA nakon Reload-a.
- Usklađeni stanje/naredni koraci, izvodi/arhitektura, README pomoćnika i CSV
  planer; Excel regenerisan. Nema commita/pusha bez novog zahtjeva.

## 2026-10-31 — Zamjena konta na postojećim proknjiženim nalozima

- Dodat podmeni Nalozi → Zamjena konta i mala forma sa pretraživim trenutnim/
  novim kontom, vrstom naloga i opcionim datumima. Pregled prikazuje sve naloge,
  broj/zbir svih stavki i prvih 250 detaljnih redova; potvrda obuhvata cijeli skup.
- Koristi aktivni firma/godina kontekst i samo POSTED, neobrisane naloge izabrane
  vrste. Iznosi/partneri/opisi/datumi i ID/broj/status/vrijeme knjiženja ostaju.
  Interni draft/edit/post i audit snimci su jedna transakcija, bez novog naloga.
- Potpisan pregled sa postojećim SESSION_SECRET veže korisnika/scope/filtere i
  puni snimak podataka; rok 20 minuta. Re-read pod lockom i Serializable
  transakcija blokiraju promijenjene podatke, dupli klik i konkurentne ciljeve.
- Bankovni nalozi provjeravaju se prema izvornom izvodu i sinhronizuju aktivna
  kontra konta odnosno konto banke u zaglavlju, da budući repost zadrži ispravku.
  Pravila/podešavanja i ignorisane stavke ostaju izvan promjene. Drugi zaštićeni
  automatski izvori imaju objašnjenje i blokiraju cijelu grupu; nema preskakanja.
- Prava nalozi view/update/post i dodatno izvodi update/post, aktivan korisnik/
  agencija/dodjela, konto/partner/jedinica, ravnoteža, godina/PDV i zavisnosti
  provjeravaju se backendom. Nema šeme/migracije, nove tabele ni .env izmjene.
- QA: TSC, ciljani ESLint i npm test. Stvarni PostgreSQL test 263 stavke,
  no-write preview, tip/godina/datumi, nacrti/deleted van skupa, prava/scope,
  tamper/expiry/replay/stale pregled, atomic audit/base-link rollback,
  kontra/header i rasknjižavanje/repost. Prošli stvarni konkurentni potvrda/
  različiti ciljevi/zaključavanje perioda te postojeći bank-reopen i accounting-core.
  Zasebna migrirana testna baza uklonjena; korisnički podaci nijesu mijenjani.
  Browser alat nedostupan (native pipe startup); SSR forme i stanja je provjeren.
- Usklađeni CURRENT_STATE/NEXT_STEPS, arhitektura, bruto bilans/izvodi i CSV
  planer; Excel regenerisan. Commit/push nije rađen bez novog zahtjeva.

## 2026-10-31 — Rasknjižavanje i ispravka bankovnih izvoda

- Dodato Vrati u nacrt na detalju izvoda i povezanog IZV naloga. Atomski tok
  vraća nalog u DRAFT i izvod u NEEDS_REVIEW; ID/broj/veza i postojeći izbori
  konta/partnera/faktura ostaju. Nacrt je izvan glavne knjige.
- Alokacije nacrta ostaju predlozi bez uticaja na payment_status i otvorene
  iznose; računaju se samo aktivni POSTED izvodi sa POSTED nalogom. Ponovno
  knjiženje osvježava fakture i obnavlja stavke istog naloga, bez dupliranja.
- Sačuvaj predlog naloga vraća spreman izvod u READY i prikazuje Proknjiži
  izvod. Mail automatika ga ne preuzima jer već ima nalog. Generička izmjena,
  brisanje i knjiženje bankovnog naloga su blokirani; nalog vodi nazad na izvod.
- Dodati backend scope/prava/dodjela, svježe provjere godine/PDV perioda i
  zavisnosti, isti lock redoslijed i optimistička revizija forme. Audit svih
  poslovnih prelaza je u transakciji; ponovljen povrat ne pravi dupli audit.
- QA: npm test, TSC i ciljani ESLint. U zasebnoj migriranoj i zatim uklonjenoj
  PostgreSQL bazi prošli stvarni post/draft/edit/repost, KIF/KUF djelimična
  plaćanja i GL, retained izbori, prava/scope/zaključavanja, audit rollback,
  SSR oba ekrana, dupli zahtjevi, stara revizija i paralelno zaključavanje godine.
  Prošli i postojeći accounting-core i mail-import/automatika DB testovi.
  Korisnički izvodi i produkcija nijesu mijenjani. Ručni browser prolaz ostaje
  korisnički QA nakon deploya. Nema migracije, novih tabela niti .env promjena.
- Usklađeni CURRENT_STATE, NEXT_STEPS, docs/accounting/izvodi.md i CSV planer;
  regenerisan Excel. Prema korisnikovoj potvrdi preknjižavanje pazara već
  pokriva postojeća šema kontiranja i nije otvoren razvojni zadatak.

## 2026-10-30 — VG/Summa uvoz periodičnog izvještaja u postojeću formu pazara

- Na izričit zahtjev korisnika implementirana podešavanja po firmi i Uvezi
  izvještaj na postojećoj formi. VG HTTPS prijava/CSRF/kolačići i izvoz rade
  bez browsera; adrese su strogo ograničene, veličina i vrijeme odgovora takođe.
  Summa koristi postojeću bazu POS_RECEIPT/POS_RETURN sa Podgorica granicama dana.
- Excel se prosljeđuje browseru kroz memoriju i originalan VG fajl ostaje isti;
  nema server arhive, report JSON cache-a ni tajni u auditu/UI. Novi ključ se
  čuva izvan baze; CLI fiscal-portals:key ga ne prepisuje niti ispisuje.
- KIF formu popunjava tačna poreska/naplatna razrada, uključujući mjesečna
  zaokruživanja. Dodati RANGE i metapodaci porijekla. Potvrda unosa/knjiženje
  ostaju odvojeni. Poslovna godina/PDV, prava, potpis, verzija konfiguracije,
  promjena Summa izvora, već obrađeni POS promet i preklapanja provjeravaju se
  na backendu; upisi i audit su u istoj transakciji. POS batch ne duplira uvoz.
- Ručna migracija lokalno primijenjena, Prisma obnovljena, .env ključ podešen
  bez ispisa i dev restartovan. Purge pokriva 84 direktne tabele; nova tabela
  nema podređene zapise, KIF metapodaci nestaju sa roditeljem.
- TSC/lint/npm test, SSR, živa read-only VG provjera i izolovana PostgreSQL
  regresija stvarnih settings/create akcija, roundinga, kripto/scope/FK,
  audit rollbacka, POS-only/storna, duplikata, source revizije, godine, purge-a
  i paralelnog uvoza prolaze; prošlo i postojeće accounting core knjiženje.
  Privremena testna baza uklonjena. Browser alat nije dostupan. Prethodno dati
  VG nalog nije sačuvan jer odgovarajuća firma ne postoji u lokalnoj bazi.
- Produkcija i Fiscal API nijesu mijenjani. Posebna šema preknjižavanja pazara
  na kupce ostaje za naknadni dogovor/implementaciju.

## 2026-10-29 — MAPR provjera i ispravka SEP datuma

- Read-only provjera istog računa potvrdila HTTP 404 za datum sa milisekundama,
  a HTTP 200 i isti račun bez njih; javni MAPR frontend i API su dostupni.
- Zajednički mapr-request helper normalizuje samo mrežni format datuma u
  KIF/KUF importu, kalkulacijama i preview API-ju. Identitet dokumenta i keš
  ostaju isti. HTTP 404/429 i ostali statusi više nijesu opšta poruka o nedostupnosti.
- TSC/lint, testovi zahtjeva i stvarne PostgreSQL rollback regresije za MAPR
  cache i SEP automatiku prolaze. Popravljeni aplikacijski čitač potvrđen živim
  MAPR računom za originalni i SEP UTC datum, bez poslovnih upisa ili knjiženja.
- Stari rezultat obrade ostaje za korisnički retry; produkcija nije mijenjana.
- Naknadno potvrđen stari kod u živom pozadinskom procesu: instrumentation
  timer ne preuzima HMR izmjene stranica. Lokalni dev restartovan; read-only
  provjera ograničena na oba IKOF-a iz greške sada uspijeva za oba računa,
  bez uvoza/knjiženja. Za aktiviranje izmjena schedulera potreban je restart.

## 2026-10-29 — Mail nalozi u bazi i lokalni prenos .env konfiguracije

- Dodati šifrovani IMAP nalozi po agenciji, admin forma i izbor naloga u
  postojećim podešavanjima firme. AES-256-GCM + AAD agencija/nalog; ključ je
  samo u environmentu. Public projekcije i audit isključuju tajne. Server i
  korisničko ime su nepromjenljiv identitet; prazna lozinka čuva postojeću.
- Pregled, test, download, uvoz i scheduler uklonjeni sa globalnog .env naloga.
  Referenca poruke je namespaced nalogom; stari link/queue poslije promjene
  naloga se odbija. Scheduler obrađuje samo eksplicitno uključene naloge.
- Dvije ručne migracije lokalno deployovane; Prisma generisana i dev ponovo
  pokrenut. Purge briše firmine reference/istoriju, a zadržava agencijski nalog;
  isti-tenant kompozitni FK-ovi provjereni stvarnom bazom.
- CLI mail:migrate-env je idempotentan, veže postojeće postavke, prenosi ključeve
  istorije i auditira samo brojače. Lokalni nalog prenesen: 3 firme, 39 obrada.
  Read-only veza sa dešifrovanim DB kredencijalima uspješna; .env zadržava
  MAIL_ENCRYPTION_KEY, stari IMAP ključevi uklonjeni i prava fajla su 0600.
  Dodatna imap:check provjera iz aplikacijskog resolvera potvrđuje INBOX/2542.
- TSC/lint/npm test i izolovani DB testovi naloga, starog mail uvoza/dnevnog
  knjiženja i SEP-a prolaze; testna baza uklonjena. Regresija pokriva prava,
  tenant/FK izolaciju, bez tajni u UI/auditu, revizije/rollback, zadržavanje
  agencijskog naloga pri purge-u i čuvanje foldera/pravila/reference istorije.
  Browser alat nije dostupan; forma renderovana u regresiji, server vraća 200.
- Produkcija nije dirana. Postupak sa postojećim serverskim .env i PM2 opisan
  u docs/accounting/izvodi.md; ključ se trajno čuva uz sigurnu rezervnu kopiju.

## 2026-10-25 — Posebna domaća i ino konta partnera u KIF/KUF šemama

- Uz Ukupan iznos dodati pretraživi izbori Domaći partner / Ino partner.
  Domaće konto se zadržava; ino se čuva kao UKUPAN_IZNOS_INO u postojećim
  pravilima. Nije dodat novi iznos, tabela ili migracija.
- Zajednički servis knjiženja (ručno i SEP) čita oznaku is_foreign partnera;
  ne koristi PDV tip računa za izbor konta. Bez ino konta vraća jasnu poruku
  i transakcijski poništava i ranije upise u istom pokušaju. Dopuna i negativni
  računi koriste isti izbor; stare stavke/nalog i poreski tretman ostaju.
- Nasljeđivanje po ključu već obuhvata ino pravilo; lokalni izbor ima prednost,
  prazna lokalna vrijednost vraća template. Kopiranje šema i purge preko
  racun_vrste CASCADE ostaju kompatibilni. Aktivna analitička konta provjeravaju
  se pri čuvanju i u ciljnoj firmi pri knjiženju. Audit čuvanja je sada atomski.
- TSC/lint i npm test prolaze. Nova izolovana DB regresija provjerava stvarne
  actions i knjiženja domaćih/ino KIF/KUF, miješane knjige, odvojen PDV tip,
  nedostajuće/deaktivirano konto, isti nalog/dopunu, negativne iznose,
  template/local override/kopiranje, pravo/scope, godinu/PDV, audit rollback i
  trajno brisanje testne firme. Prošli postojeći accounting, template,
  KUF-delete i SEP testovi; privremena baza je uklonjena. Browser prikazuje
  oba izbora uz sačuvano domaće konto; korisnička šema nije mijenjana.
- Dokumentacija i planer su usklađeni; ino konta se dopunjavaju kroz šemu,
  bez automatskog prepisivanja postojećih podešavanja ili knjiženja.

## 2026-10-23 — Kontrolisano rasknjižavanje i ponovno knjiženje plata

- Uklonjena opšta zabrana povrata PLATE naloga; namjenski servis atomski
  vraća nalog u DRAFT i obračun u CALCULATED uz istu vezu i broj. Ponovni
  zahtjev je idempotentan; poništava se metadata knjiženja i čuva audit.
- Proknjiži je dostupan pored povezanog nacrta na listi plata i na detalju
  naloga. Koristi postojeći obračun/šemu i isti nalog, uz ponovnu kontrolu
  poreske istorije. Direktna izmjena/brisanje payroll stavki je blokirano.
- Aktivni korisnik/agencija/firma, dodjela i prava provjeravaju se ponovo
  u transakciji; zaključavanja i zavisni mjesečni porez čuvaju se pod lockom.
  Detalj naloga koristi eksplicitni izvorni scope umjesto gornjeg izbora firme.
- Bez izmjene baze. TSC/lint i npm test prolaze; stvarna testna baza provjerava
  status i metadata para, isti broj/iznose, odsustvo iz glavne knjige dok je
  nacrt, prava/scope, zaključavanja, zavisnosti, audit rollback i paralelne
  zahtjeve. Kopiranje plata ostaje kompatibilno. Testna baza se briše.
  Browser potvrđuje Vrati u nacrt za PL-2026-0013 bez izmjene korisničkog naloga.
  Usklađeni aktivna dokumentacija i planer.

## 2026-10-23 — Grupno kopiranje obračunatih plata

- Dodato Kopiraj obračune na Plate i Obračun plata; nova agencijska stranica
  bira izvorni/ciljni mjesec, prikazuje broj radnika/neto/izvornih obračuna i
  omogućava pojedinačan ili zajednički izbor firmi. Nema zavisnosti od aktivne
  firme/godine, niti promjene njihovog izbora pri kopiranju.
- Kopiraju se ulazne stavke i fond sati redovnog rada; datumi pravilno prelaze
  na kraj ciljnog mjeseca i relativni mjesec isplate. Postojeći payroll algoritam
  računa po ciljnim pravilima, uključujući mjesečnu istoriju dopunskih obračuna.
  Kopije odmah imaju CALCULATED, nove radnike/stavke/snapshote i bez izvornog
  naloga ili oznaka slanja. Knjiženje ostaje odvojeno. Podijeljeni su postojeća
  validacija ulaza i mapiranje rezultata; algoritam prima opcionu DB transakciju.
- Backend ponavlja provjere korisnika, agencije, firmi/dodjele i tri prava;
  zaključava korisnika/firmu/godinu/izvore i PDV periode, provjerava verzije,
  aktivne radnike, važenje šifarnika i dostupne poreske stope. Duplikat ciljnog
  mjeseca se preskače. Cijela firma je jedna transakcija sa auditom; kvar kasnijeg
  izvora poništava i ranije kopije te firme. Ostale označene firme se obrađuju.
- Nema migracije niti novih tabela. TSC/lint i npm test prolaze. Nova rollback
  regresija provjerava stvarne podatke, selekciju/scope/prava, promjenu stope,
  periode/godine, više izvora, neto i audit rollback. U svježoj privremenoj bazi
  prošli su realna konkurentnost kopiranja, zaključavanje poslije preview-a i
  postojeći payroll lifecycle; baza je uklonjena. Browser prikazuje SUMMA obračun
  uz aktivnu L GROUP, ispravan izbor mjeseci i brojač; postojeći obračuni nijesu
  mijenjani, a korisnikov kontekst nije mijenjan. Planer je regenerisan.

## 2026-10-23 — Povezano kontiranje avansa i umanjenja

- Fiskalizovani avans koristi ADVANCE_INVOICE šemu (kupac D ukupno,
  primljeni avansi P osnovica, izlazni PDV P po stopi), priprema DRAFT nalog
  i WAITING_KIF. Nema knjiženja prihoda ili lagera; običan konačni račun
  zadržava punu prodaju i svoju šemu.
- Potvrđeno fiskalno umanjenje materijalizuje se kao zaseban lokalni negativni
  dokument. Iznosi dolaze iz potvrđenog API odgovora, konta iz snimka prvog
  knjiženja avansa. Kontinuacija ne šalje ponovo PU i ne pravi novi nalog;
  nepotpuna poreska razrada ili nedostupno konto čuvaju jasan status za nastavak.
- KIF koristi postojeći SOURCE_DOCUMENT prenos u mjesec datuma svakog
  dokumenta, sa poreskom razradom i bez drugog knjiženja. Uvoz validira cijeli
  izbor prije upisa, zaključava godinu/knjigu/period/izvore i auditira u istoj
  transakciji. Avansni nalozi mogu se proknjižiti, a direktne izmjene stavki i
  brisanje nacrta su blokirani. Backend provjerava scope, aktivna prava i period.
- Migracija 20261023110000_avans_kontiranje_snapshot primijenjena, Prisma
  regenerisan i razvojni server restartovan. JSON snimak nema podređene FK;
  purge pokriva lokalna negativna dokumenta, samoreference, poreze i naloge.
- Provjere: TSC, npm test, ciljani lint; stvarna DB rollback regresija za
  avans 242,00 / konačni 363,00 / umanjenje −242,00, različite PDV mjesece,
  zbir osnovice 300,00 i PDV-a 63,00, template/snimak konta, POSTED naloge,
  ponavljanje, prava/zaključavanje, audit rollback i purge. Fiscal API simuliran;
  browser potvrđuje ažuriranu sekciju šeme. Nema PU slanja niti izmjene korisničkih konta.

## 2026-10-23 — Šema kontiranja avansnih računa

- Dodata zasebna šema u Robno → Podešavanja: kupac po bruto iznosu, primljeni
  avansi po osnovici i izlazni PDV; osnovica/PDV po stopama ili GENERAL fallback.
  Koristi postojeću pretragu konta, D/P redove i template nasljeđivanje.
- Scope ADVANCE_INVOICE je odvojen od OUTGOING_INVOICE. Backend provjerava
  admin/manage i aktivnu firmu, dostupna analitička konta/override, PDV stope,
  namjene i jedinstvenost redova. Dozvoljena polja se izdvajaju prije upisa;
  dodatni payload ne može promijeniti firmu ili dokumentni scope. Audit i
  zamjena redova su transakcioni. Nema izmjene baze.
- TSC, ciljani ESLint i regresije čuvanja/scope/validacije prolaze; browser
  potvrđuje novu sekciju sa tri reda. Korisnička konta nijesu unaprijed birana
  niti mijenjana u QA. Primjena šeme pri knjiženju avansa/umanjenja ostaje zaseban
  otvoreni korak i jasno je označena u podešavanjima.

## 2026-10-23 — Odvojena navigacija avansnih računa

- U Prodaji uklonjena duplirana stavka Nova izlazna faktura; zamijenjena
  zasebnim pregledom Avansni računi. Dugmad unosa ostaju na odgovarajućim
  pregledima. Uklonjena dodatna navigacija Fakture/Avansi iz sadržaja stranice.
- Stari `izlazne-fakture?avansi=1` vodi na novu adresu; povratak iz avansnog
  detalja/forme vodi na odvojeni pregled. Bez izmjene baze.

## 2026-10-23 — Avansni računi i umanjenje

- Tab Avansni računi u postojećim pregledima faktura Robno/portal; vrsta
  ADVANCE koristi isti editor i decimalni novčani ugovor kao obična faktura.
  Konačni račun ima zaštićenu vezu na jedan avans i iznos, koji se čuva kao
  Advance plaćanje uz eventualni bankovni ostatak. Izmjena kupca čisti izbor.
- Saldo se čita iz Fiscal API-ja (iskorišćeno/rezervisano/raspoloživo i dug
  umanjenja/obnove). Negativno umanjenje čuva stabilan ključ, datum, raspodjelu
  izvornih stavki i fiskalni rezultat u lokalnom JSON-u; kreiranje za pregled
  i slanje su odvojeni. Potvrda je vezana za račun/okruženje/verziju. Potvrđen
  rezultat ne može se prepisati zakašnjelom greškom starijeg pokušaja.
- Avans ne pravi robni izlaz, prihod ili KIF obične prodaje. Dnevni promet i
  direktni prodajni izvještaji ga ne sabiraju kao dodatnu prodaju. Štampa avansa,
  konačnog računa i negativnog dokumenta prikazuje odgovarajuće fiskalne veze.
- Lokalna migracija primijenjena, Prisma generisan i dev restartovan. Purge
  samoreference i potomaka provjeren stvarnim brisanjem privremene firme unutar
  rollback testa. Prolaze TSC, ciljani ESLint i postojeći npm test; novi test
  potvrđuje 242,00 → 363,00 → 121,00 i −242,00, očuvanje lagera, replay, izolaciju,
  zaključanu godinu i oporavak izgubljenog fiskalnog odgovora bez drugog slanja.
  Browser potvrđuje tab i formu; nema kreiranja/slanja stvarnog fiskalnog računa.
- Za dalji rad dokumentovani deploy API verzije, avansni KIF/kontiranje i zaseban
  kontrolisani storno/obnova na sajtu. Generički robni storno za nove avansne
  dokumente blokiran. ORDER nije u ovom obimu.

## 2026-10-22 — Filteri svih kolona dnevnika

- Dodati kombinovani server filteri naloga/stavke, konta, partnera/PIB-a,
  dokumenta/datuma, opisa, tačnih iznosa i rednog broja filtriranog pregleda.
  Print i paginacija čuvaju filtere; count i zbir pripadaju filtriranom skupu.
- Kompaktna mreža filtera iznad tabele; iznosi prihvataju decimalni zarez ili
  tačku i lokalni format 1.234,56. Neispravni brojevi/datumi blokiraju upit.
  Regresije filtera/prenosa parametara, TSC i ciljani ESLint prolaze.

## 2026-10-22 — Dnevnik knjiženja

- Dodati pregled `/agencija/nalozi/dnevnik-knjizenja`, stavka podmenija Nalozi,
  zajednička tabela/loader i `/stampa/dnevnik-knjizenja`. Hronologija je po datumu
  naloga; isti datum ima stabilan redoslijed po kreiranju/ID-ju naloga i stavci.
- Isključeni nacrti/obrisani nalozi; obavezni scope i view/export prava. Period
  je validiran, ekran paginiran po 100 stavki, štampa bez paginacionog ograničenja.
  Count, totals i rows koriste RepeatableRead transakciju; iznosi u centima.
- Regresije: POSTED/scope, hronologija, filter datuma, paginacija, kompletna
  štampa i export zabrana. TSC i ciljani ESLint prolaze. Stvarni browser prikazuje
  878 stavki u 9 stranica i jednake zbirove 93.155,98. Bez izmjene baze.

## 2026-10-22 — Štampa pregleda Kupci / dobavljači

- Dodata čista A4 pejzažna ruta `/stampa/kupci-dobavljaci` i dugme na pregledu
  Nalozi / Kupci i dobavljači. Prenose se konto i datumi; prikazani su firma,
  godina, partneri/PIB, promet, otvoreni saldo i ukupni iznosi.
- Zajednički loader ekrana i štampe sabira u centima, uz POSTED/nondeleted
  naloge i scope agencije/firme/godine. Štampa zahtijeva view i export pravo.
  Neispravni filteri prikazuju grešku bez proširivanja upita.
- Regresije provjeravaju centne zbirove, scope, filtere i export pravo; TSC i
  ciljani ESLint prolaze. Browser potvrđuje istih 19 partnera i saldo 43.596,16
  na ekranu i štampi izabranog konta 4330. Bez izmjene baze.

## 2026-10-22 — Stvarni Enter tok i dodavanje kalkulacije bez navigacije

- Sam fragment redirecta nije otklonio prijavljeni skok nakon stvarnog upisa.
  Brzi unos sada koristi useActionState i zajedničku serversku logiku, bez
  uspješnog redirecta. Revalidacija osvježava tabelu/zbirove; forma resetuje unos,
  fokusira praznu pretragu i zadržava unos vidljivim. Validacione greške se
  vraćaju lokalno uz očuvanje unesenih numeričkih vrijednosti.
- Enter: izbor artikla → količina → fakturna cijena → rabat → prodajna cijena
  → dodavanje → nova šifra. Dugme je onemogućeno tokom obrade. Potvrda izbora
  je opciona u zajedničkoj pretrazi; postojeći izbori konta zadržavaju ponašanje.
- Browser je stvarno dodao dvije uzastopne stavke samo Enterom na označenom QA
  nacrtu: poslije oba upisa prazan artikal je u fokusu, unos ostaje vidljiv,
  tabela sadrži upise. QA nacrt i njegove dvije stavke/vezani audit zapisi su
  uklonjeni uz provjeru markera, bez naloga ili lagera; korisnička kalkulacija
  nije mijenjana. TSC, ciljani ESLint i postojeće regresije pretrage konta prolaze.

## 2026-10-22 — Pretraga artikala i pozicija unosa kalkulacije

- Kalkulacija poslije dodavanja vraća na brzi unos, a nakon izmjene/brisanja
  na tabelu stavki; poruke su vidljive uz unos/tabelu. Fragment ostaje iza query
  parametara i pri validacionoj grešci.
- Kalkulacija i povrat koriste pretragu artikala po šifri/dijelu naziva,
  sa zajedničkim ponašanjem postojećeg izbora konta, odgovarajućim tekstovima
  za artikle i zadržanim ID/event ugovorom. Brzo kreiranje artikla i povlačenje
  cijene u kalkulaciji ostaju povezani. Bez izmjene baze ili knjiženja.

## 2026-10-22 — Pozicija nakon unosa stavke povrata

- Dodavanje vraća na `#dodaj-robu`, izmjena/uklanjanje na `#stavke`; poruka
  uspjeha ili greške vidljiva je uz stavke. Browser provjera sidra potvrđuje
  unos na vrhu vidljivog dijela stranice bez izmjene poslovnih podataka.

## 2026-10-22 — Otvaranje KUF/KIF u zaključanom PDV periodu

- Prijavljeni Prisma ekran nastajao je jer se pri otvaranju knjige oslanjalo na
  DB zabranu bez kontrolisane serverske provjere. KUF/KIF sada provjeravaju godinu
  i period pod zaključavanjem i vraćaju poruku; UI označava zaključane mjesece,
  objašnjava zabranu i onemogućava potvrdu. Datum mora pripadati mjesecu/godini.
- SQL poređenja eksplicitno koriste DATE da posljednji dan mjeseca ne promakne
  provjeri zbog tipa vremenske oznake. Isto usklađeno u novom guardu povrata.
- `scripts/check-invoice-book-creation.cjs`: oba stvarna action toka, bez upisa
  pri zabrani, odbijanje podmetnutog datuma, otvoren/otključan fixture period,
  render zabrane i dugmeta; svi testni podaci vraćeni rollback-om. Bez migracije
  i bez otključavanja korisničkih perioda. TSC i ciljani ESLint prolaze.

## 2026-10-22 — Domaći povrat dobavljaču

- Implementiran poseban dokument: lista/filteri, nacrt, zaglavlje/stavke,
  opcione veze na kalkulaciju/KUF/stavku, soft delete nacrta, detalj i štampa.
- Jedna Serializable transakcija ponovo provjerava aktivnog korisnika,
  scope/prava, godinu i PDV period; razdužuje lager po prosjeku, kreira POSTED
  nalog i negativan KUF sa poreskim stavkama bez ponovnog KUF knjiženja. Razlika
  odobrenja i lagera ide na posebna konta klase 5/6; šema podržava template.
- KUF i kartica imaju link na povrat. Izvorni račun i kalkulacija sa aktivnim
  povratom zaštićeni su od brisanja; njegov automatski nalog od opštih izmjena,
  vraćanja i brisanja. Ponovljeno knjiženje ne duplira promet. Aktivno odobrenje
  ima unique indeks po firmi/godini/dobavljaču/broju. Inostrani/carinski povrat
  i namjenski storno proknjiženog povrata ostaju otvoreni.
- Ručne migracije `20261022120000_povrat_dobavljacu` i
  `20261022121000_povrat_kuf_integritet` primijenjene lokalno, Prisma regenerisan
  i dev restartovan nakon obje. Purge ažuriran: 83 direktne tabele i CASCADE
  stavke povrata prije kalkulacija/KUF-a/artikala; stvarni purge fixture prolazi.
- Provjere: `npm test`, TSC, ciljani ESLint, obračunski testovi i
  `node scripts/check-supplier-return.cjs` (MP/VP, PDV/van-PDV, lager/GL/KUF/PDV,
  izvori/količine, scope/prava/lock, idempotentnost, greška konta/audita i rollback,
  template, server action/stari kontekst, render detalja/štampe, purge).
  Postojeće DB regresije brisanja kalkulacije i KUF računa prolaze. Browser forma
  pregledana bez čuvanja korisničkih poslovnih podataka. CSV planer i Excel usklađeni.

## 2026-10-22 — Usklađivanje dokumentacije robnog

- Pregledani specifikacija, postojeće robne rute, obračun i server actions.
  CURRENT_STATE i NEXT_STEPS razdvajaju implementaciju od preostalog ručnog QA.
  Dopunjeni su brisanje završene kalkulacije, šeme po stopama i template kontiranje.
- Uvozna kalkulacija, samostalni povrati, pregled razduženja i kontrole ostaju
  placeholderi; automatsko razduženje i potpuni storno postoje. Ručna raspodjela
  zavisnih troškova ostaje otvorena. KUF/architecture označavaju uvoznu kalkulaciju
  kao planirani robni tok, uz postojeću KUF šemu uvoza.
- Ispravljeni zastarjeli robni redovi planera; Excel regenerisan iz CSV izvora.
  Bez izmjena aplikacijskog koda, baze ili originalne specifikacije.

## 2026-10-18 — Template firma i dinamičko nasljeđivanje kontiranja

- Izbor u Podešavanja → Agencija, aktivna sopstvena firma, opcija bez templatea, optimistic version, ponovljena provjera aktivnog administratora/agencije i transakcioni audit. Migracija dodaje agencijski izbor i složeni FK koji onemogućava drugu agenciju. Purge/transfer usklađeni.
- Zajednički server-only resolver čita lokalna pravila prije templatea. KIF/KUF import/knjiženje/SEP, podrazumijevana konta i izvještaji, robne/POS šeme, plate, PDV, putno kontiranje, bankovna pravila i OS kategorije. Konto je razriješeno po šifri u ciljnom kontnom planu; ne prenose se privatni partneri, dokumenti, računi ili tajne. Ista godina ima prednost; nedostajuća godišnja šema koristi posljednju konfiguraciju templatea. Šeme se ne kopiraju; stvarni nalozi ostaju nepromijenjeni.
- Stvarni rollback test pokriva prvi KIF/KUF nalog/dopunu, centnu ravnotežu, PDV lock, template promjene i lokalni prioritet, lokalne ID-jeve svih mapiranja, scope FK, revokaciju, audit failure i purge template firme. SEP scheduler regresija provjerava klijenta bez sopstvene šeme/vrste naloga; mail scheduler koristi template bankovnu mapu bez pravljenja lokalne kopije. Postojeće core/PDV/payroll/travel/mail/OS regresije provjerene; PDV/payroll lifecycle u izolovanoj testnoj bazi. Testne render infrastrukture prilagođene server-only granici/asinkronom obavještenju.
- Browser: čuvanje/uklanjanje, prefill KIF/KUF, robno, plate, PDV, izvodi, putni, partnerska konta, PDV/godišnje kontrole, OS unos i SEP podešavanja; bez grešaka/širenja stranice. Mobilni ekran 390px bez horizontalnog preliva. Lokalni izbor SUMMA SUMMARUM korišćen samo za QA pa vraćen na Bez template firme; aktivna BR TUTTOBENE/2026 i poslovni podaci nijesu mijenjani.

- Završne provjere: `npm test` (147 TS + 57 CJS prolaze; postojeći XSD skip ostaje), čisti `npx tsc --noEmit`, ESLint svih izmijenjenih fajlova, validna Prisma šema, purge coverage 82 tabele i produkcijski build. Postojeće upozorenje `_prev` u admin/actions nije dio ove izmjene. Build je ponovljen sa ugašenim dev serverom; dev zatim vraćen. Planer regenerisan (42 lista).

## 2026-10-16 — Palete boja i svijetli/tamni režim

- Uveden birač uz korisnika u svim layoutima i pet paleta × dva režima. Preferencije se čuvaju u korisniku, uz allowlist, provjeru aktivne sesije/role/agencije i transakcioni audit. Server HTML nosi početnu temu; client primjena je trenutna i vraća prethodnu vrijednost ako upis zakaže.
- Semantičke CSS varijable primijenjene u zajedničkom i posebnim modulskim stilovima, uključujući konto dropdown u portalu. Statusi/grafikoni ostaju razumljivi; print stilovi nijesu mijenjani (1.511 deklaracija provjereno), stvarna štampa naloga ostaje bijela i u tamnoj temi.
- Detaljan browser prolaz statičkih agencijskih ruta i podmenija, plus dostupni KUF/faktura/nalog; kontrast pregledan u tamnom režimu i reprezentativnim svijetlim ekranima, svih deset kombinacija na unosu naloga. M4 dugme i dugme štampe popravljeni; široke tabele i mobilni zbir naloga/forma popravljeni. Mobilni birač provjeren na 390px, viewport vraćen. Mail prikaz radi ali IMAP veza nije dostupna. Admin/klijent/portal provjereni u izvoru/tipovima bez promjene stvarnih prava ili tuđih prijava.
- Migracija 20261016060000_korisnicka_tema primijenjena, Prisma regenerisan i dev restartovan. DB rollback potvrđuje sopstveni upis, deset kombinacija, zabranu anonimnog/neaktivnog naloga/agencije, audit rollback i očuvanje teme poslije brisanja povezane testne firme. Bez novih podređenih tabela/FK; purge pokriva 81 direktnu tabelu. Testna tema korisnika vraćena na plavu/svijetlu; firma/godina ostale početne.
- Završno: `npm test` (uključuje nove provjere kontrasta deset kombinacija), `npx tsc --noEmit`, fokusirani ESLint, purge coverage i produkcijski build prolaze. Postojeće build napomene: CSS align-items:end i nekorišćeni _prev u admin/actions; nema novih grešaka. Build je rađen uz zaustavljen dev server, zatim je dev ponovo pokrenut. Planer CSV/Excel ažuriran.

## 2026-10-16 — Potvrda promjene firme i godine

- AgencyTopBar koristi kontrolisane birače i nativni dialog sa nazivom firme/PIB-om ili ciljnom godinom. Tek potvrda šalje postojeću kontekst formu; Odustani/Escape zadržavaju izbor i vraćaju fokus, trenutna vrijednost ne traži potvrdu. Modal blokira pozadinu i početno fokusira Odustani.
- Browser potvrđuje otvaranje, odustajanje, Escape i stvarni potvrđeni prelazak firme; početni izbor firme vraćen nakon QA. U provjerenim firmama dostupna je samo 2026, pa druga godina nije potvrđivana nad stvarnim podacima. Bez migracije/izmjena poslovnih zapisa.
- TypeScript, fokusirani ESLint i diff provjera prolaze. Planer CSV/Excel ažuriran.

## 2026-10-16 — Razdvajanje postavki i rezultata automatike

- SEP postavke premještene u Podešavanja → SEP automatika. Dashboard dobio zajednički pregled „Automatski obrađena dokumenta” za SEP i postojeću obradu izvoda; zamijenjen raniji placeholder. Stare adrese preusmjeravaju, KIF/KUF i izvodi nemaju duplirane tabove rezultata.
- Dodati filteri, brojači/statusi/greške, SEP ponavljanje i kontekstualni linkovi do knjiga/izvoda. Agencijski scope, administratorski pristup, IMAP ovlašćenje i provjera firme pri ponavljanju sačuvani. Bez migracije i bez aktiviranja firmi ili izmjene rasporeda.
- Provjere: objedinjeni `npm test`, TypeScript i fokusirani ESLint prolaze; DB rollback regresija potvrđuje premještene akcije i postojeći SEP tok. Render regresije provjeravaju objedinjavanje, filtere i izolaciju/mail ovlašćenje. Browser potvrđuje novu navigaciju, redirect, prikaz i poništavanje filtera bez promjena poslovnih podataka. Planer CSV/Excel regenerisan.

## 2026-10-16 — Noćna SEP automatika po odabranim firmama

- Uvedeni opt-in postavke, izbor certifikata/KIF vrste, evidencija rezultata i ponavljanje današnje/ranije neuspjele obrade. Raspored u 04:00 Europe/Podgorica radi redom po firmama; globalni PostgreSQL advisory lock i lokalni busy flag sprečavaju paralelni red. PENDING/RUNNING se nastavljaju, završeni dan se preskače. Vremensko ograničenje po firmi i izolovane greške čuvaju napredak drugih firmi.
- Dogovor korisnika: od 1. u mjesecu do juče, prethodni mjesec samo prvog dana. Excel ostaje u memoriji i odbacuje se, bez diska/baze. KIF dobija IKOF/izvorni URL i unique zaštitu; duplikati se provjeravaju prije MAPR-a. Legacy i lokalni source dokumenti imaju zaštitu od nejasnog/duplog knjiženja.
- Import i knjiženje izdvojeni u zajedničke server-only servise sa eksplicitnim kontekstom. Automatika kreira mjesečni KIF i atomarno POSTED nalog, dopunjava samo svoje nove račune, ne potvrđuje ručno ostavljen nacrt. Prava, aktivni vlasnik certifikata, scope, promjena konfiguracije/certifikata, godine/PDV, dimenzije, ravnoteža i audit provjeravaju se ponovo.
- Ručna ruta zadržava tok; dopunjene provjere sesijske uloge i IKOF-a. Ručni prenosi lokalnih fiskalnih dokumenata čuvaju IKOF. Purge postavki/rezultata usklađen; nema novih podređenih tabela bez firma_id.
- Migracija 20261016040000_sep_automatika primijenjena lokalno, Prisma regenerisan, dev restartovan. Lokalni timer uključen u ignorisanom .env, sve stvarne firme ostale isključene. Tajne nisu upisane u dokumentaciju/git.
- Završno: `npm test`, `npx tsc --noEmit`, fokusirani ESLint i `git diff --check` prolaze. Nakon restarta browser potvrđuje aktivan lokalni raspored i praznu listu stvarnih postavki/obrada. CSV planer i Excel regenerisani.
- Provjere: policy/Excel i postojeći unit suite; stvarni rollback DB za prvi POSTED, dopunu/salda, prekid/nastavak bez MAPR ponavljanja, zaključavanja, cert/korisnik revokaciju, audit failure, source zaštitu, dvije firme sekvencijalno, PENDING/RUNNING/DONE, postavke/revizije/retry i purge. Stvarni PostgreSQL konkurentni vlasnici potvrđuju globalni lock i oslobađanje. Postojeći računovodstveni i KUF MAPR cache DB tokovi provjereni. Novi ekran otvoren u browseru; produkcijski živi SEP/Linux QA ostaje nakon deploya i izbora firmi.

## 2026-10-16 — Pretraga konta po šifri i nazivu

- Zamijenjeno 29 postojećih izbora konta u 22 fajla zajedničkom komponentom; opcije, ID/šifra, prava i ograničenja ostaju postojeći. Padajuća lista sa pretragom bez dijakritike, tastaturom/mišem, provjerom izabrane opcije i prikazom naziva. Lista se prikazuje iznad tabela bez rezanja.
- Sačuvani kontrolisani onChange, FormData, required/disabled, prazne opcije/filteri i reset. Automatsko konto dobavljača emituje promjenu da se osvježi vidljivi izbor. Nema migracije ni čuvanja poslovnih podataka tokom QA.
- Browser provjerio KIF/KUF šemu, robnu kontrolisanu šemu i bruto bilans koji šalje UUID i automatski filtrira. Dodata regresija originalnih vrijednosti, fragmenata opcija i disabled/opcionih polja.

## 2026-10-16 — Dopuna KIF naloga i objašnjenje zaključanog PDV perioda

- KIF podržava istu kontrolisanu dopunu POSTED naloga kao KUF: isti nalog/status, prava oba modula, scope, zaključavanje, ravnoteža, dimenzije, transakcioni audit sa dodatim računima; POS batch status prati nalog.
- Oba pregleda skrivaju dodavanje računa za zaključan PDV period uz kratko objašnjenje. Direktne forme onemogućene; dugme dopune skriveno dok je period zaključan.
- Render regresija potvrđuje zaključavanje/otključavanje oba pregleda; DB regresija sa rollback-om pokriva KIF/KUF dopunu i trenutno stanje kupca. TypeScript i fokusirani lint čisti. Bez migracije i bez izmjene korisnikovih poslovnih podataka.

## 2026-10-16 — Dopuna POSTED naloga iz KUF-a

- Omogućena dopuna samo novim KUF računima uz očuvanje statusa i postojećih stavki istog naloga. Provjeravaju se prava, scope/izvor, otvorena godina i PDV na datum knjige/naloga, ravnoteža i dimenzije; firma/nalog zaključani u transakciji. Audit čuva status i dodate ID-jeve. KIF tok ostaje isti.
- DB regresija sa rollback-om potvrđuje isti nalog, očuvanje stavki/statusa, dopunu, idempotentnost, prava i zaključavanja.

## 2026-10-16 — Usklađen prikaz statusa KIF/KUF

- Statusi knjiga i pojedinačnih računa koriste status povezanog naloga, umjesto oznake prenosa u nalog. Nacrt nije prikazan kao knjižen; miješani računi daju djelimično knjiženu knjigu. Bez promjene poslovnih zapisa, stavki i zaštita izmjena.
- KUF filter i Neproknjiženo koriste isti prikaz; post/reopen osvježavaju prikaze računa. Regresija prati POSTED → DRAFT → POSTED uz očuvanje veze.

## 2026-10-16 — SEP navigacija i lokalna konfiguracija

- Sertifikat je na `/agencija/podesavanja/sep`, sa ispravnim menijem Podešavanja; stara putanja preusmjerava i čuva poruku. Linkovi i server actions koriste novu putanju.
- Lokalno nedostajući ključ podešen u ignorisanom `.env`, nakon provjere da baza nema šifrovanih SEP sertifikata. Ključ nije upisan u dokumentaciju.

## 2026-10-14 — Zaseban SEP pristup administratora agencije

- Korisnik je potvrdio upload ličnog sertifikata i uspješno preuzimanje septembra
  kroz web UI. Preuzimanje je zatim premješteno u KIF/KUF → Preuzmi sa SEP-a;
  Podešavanja → SEP sertifikat zadržavaju samo upravljanje pristupom.

- Dodati admin upload, šifrovano čuvanje ličnog sertifikata i JMBG-a te Excel
  preuzimanje za izabranu firmu/period, bez Fiscal API-ja i upisa KIF-a.
- Scope izolacija, prava, CSRF, ograničenja podataka/vremena, provjera svih
  stranica i datuma, audit bez tajni i ponovno provjeravanje konteksta.
- Prva skriptna proba: 168 računa za period 01–14.10, sve zajedničke vrijednosti
  identične ručnom Excelu. Web upload i stvarno preuzimanje ostaju korisnički QA.
- Lokalno su povučeni novi main commitovi, primijenjene zaostale migracije i SEP
  migracija, generisani Prisma klijent i lokalni zaštićeni ključ. Produkcija nije mijenjana.
- Sedam SEP regresionih testova, stvarni DB rollback sa sintetičkim PFX-om,
  TypeScript, lint novih fajlova i company-purge provjera prolaze. Lokalni dev
  server je pokrenut poslije migracija; `/agencija/sep` se kompajlira i bez sesije
  preusmjerava na prijavu. Planer je regenerisan iz CSV izvora; nema commita/push-a.

> Kratke bilješke (datum + šta je urađeno) poslije svake veće sesije. Najnovije
> gore. Detaljno stanje je u [`CURRENT_STATE.md`](CURRENT_STATE.md).

## 2026-10-12 — Čuvanje putnog naloga / redirect

Serverski log potvrdio `ERR_INVALID_CHAR` u `x-action-redirect`: uspješno čuvanje
slalo je nekodirano „Sačuvano” u URL-u. Poruka kodirana u akcijama naloga i
podešavanja/relacija. Rollback DB test sada koristi Node `validateHeaderValue`
u redirect adapteru, pa pokriva i HTTP ograničenje koje stari mock nije provjeravao.

## 2026-10-12 — MAPR podaci samo do uspješnog KUF upisa

Privremeni MAPR JSON fizički se uklanja u istoj transakciji sa uspješnim KUF upisom;
greška ili rollback zadržavaju staging podatke. Oba puta prepoznavanja duplikata
uklanjaju zaostale snapshot-e samo istog računa/firme/agencije. Audit čuva broj,
bez dupliranja payload-a. Ručna migracija `20261012090000_mapr_import_cleanup`
očistila je postojeće snapshot-e samo za aktivne KUF račune sa tačnim fiskalnim
identitetom. Nema novih tabela/FK; purge komentar usklađen, 79 tabela pokriveno.
Stvarna rollback DB regresija prošla: uklanjanje nakon uspjeha, očuvanje kod
nedostajućeg konta/PDV-a i simulirane audit greške, duplicate cleanup, migracija
uz očuvanje neobrađenih/tuđih podataka, prava, zaključavanje i purge.

## 2026-10-12 — Nastavak KUF importa iz sačuvanih MAPR podataka

Uspješno očitan fiskalni račun dobija serverski snapshot prije pokušaja KUF upisa.
Nedostajući/neaktivan konto ili PDV konfiguracija više ne odbacuju taj odgovor.
Ponovni pokušaj koristi firmu/godinu i kanonski fiskalni identitet, bez povjerenja
u iznose browsera; postojeći računi ostaju duplikati. Neuspjeli MAPR poziv ostaje
retryable. Ažurirane poruke o uvozu pripremljenih računa. Ručna migracija primijenjena,
Prisma regenerisan, dev restartovan; purge uključuje snapshot-e prije firme/godine,
bez podređenih tabela. `check-mapr-import-cache.cjs` izvršava stvarnu rutu i DB
u rollback transakciji: jedan poziv, offline nastavak, konto/PDV korekcija,
URL varijante, izolacija, duplikati, prava/zaključavanje, audit i purge. Raniji
pokušaji bez sačuvanih podataka još jednom zahtijevaju MAPR. KIF/ručni unos i
postojeći odvojeni korak knjiženja knjige nisu mijenjani.

## 2026-10-11 — Gorivo, kontrolisani prevoz i dnevnice po državama

Dodati izbor sopstvenog/službenog vozila, cijena litra goriva i automatska stopa
25% samo za sopstveno vozilo. Cjelobrojna stopa 1/10000 EUR/km sprečava rano
zaokruživanje. Država prethodi gradu, relacije razlikuju istoimene gradove po državi.
Ugrađene 134 strane tarifne stavke iz zvaničnog priloga Uredbe (Skupština CG,
5.3.2026, tekst kroz 7/2026), vizuelno provjerene sve stranice priloga. Firmine
korekcije u podešavanjima; domaća dnevnica zasebna. Štampa čuva državu/gorivo/stopu.
Ručna migracija primijenjena, Prisma regenerisan, dev restartovan. Purge pregledan:
relacije ostaju agencijske, nema novih firmi podređenih tabela/FK. Unit i rollback DB
provjere uključuju četvrtinu centa, službeno vozilo, nevažeći prevoz/državu/gorivo,
Albaniju i nepromijenjene stare iznose. Browser potvrđuje 565 km, 55,30 EUR,
235,89 EUR pri gorivu 1,67 i nultu naknadu za službeno vozilo.

## 2026-10-11 — Blagajna / putni nalozi

Implementirani spisak, zajednički unos naloga/obračuna, nacrt i naknadni unos,
šifarnik agencije sa 15 dvosmjernih relacija iz GRADOVI, podešavanja po firmi,
automatski/ručni broj dnevnica, troškovi i akontacija. Snapshot dokumenta i
A4 landscape štampa po korisničkom pn obrascu; izvještaj na dodatnoj strani.
Backend ima zasebna prava, tenant/dodjelu, zaključavanje godina, revizije i audit.
Ručna migracija primijenjena lokalno, klijent regenerisan i dev restartovan.
Purge pokriva nove firmine tabele; agencijski šifarnik ostaje. Dodati unit i
rollback DB testovi, uključujući stvarne akcije, štampu i purge; browser potvrđuje
500 km Bar–Beograd i raspored štampe. Uplatni/isplatni nalozi blagajne odloženi.

## 2026-10-07 — PDV periodi i kontrolisano otključavanje

Dodati UI i transakcioni tok zaključavanja, verzije prijava sa XML izvozom,
admin-only vraćanje u pripremu/otključavanje sa razlogom, poništavanje starog
PDV naloga i audit. Rokovi ostaju izvor predaje i čuvaju potvrdu uz upozorenje.
DB zaštita obuhvata KIF/KUF izvore i naloge, uz dozvoljeno evidentiranje plaćanja
i nepovezana knjiženja. Dodate tri ručne migracije i usklađen purge verzija.
Izolovani PDV lifecycle i concurrency testovi dodati punom DB runneru.

## 2026-10-01 — dnevni uvoz i knjiženje mail izvoda

Dodati produkcijski raspored u 10:00 Europe/Podgorica, PostgreSQL lock po firmi,
dnevna evidencija i pregled rezultata. Obrađuju se samo aktivne mail konfiguracije
povezane agencije. Parser i operacije izdvojeni u zajednički server-only servis;
server actions zadržavaju prijavu i ne izlažu serverski kontekst automatizacije.
Knjiženje jednog spremnog mail izvoda je atomarno sa auditom i provjerama godine,
PDV-a, konta/dimenzija i balansa. Greške ostavljaju ostale firme za obradu.
Runtime flag uključuje produkciju poslije builda; razvojni server ne izvršava posao.
TSC, fokusirani lint i ciljana DB regresija prolaze. Sve probe su rollback-ovane,
bez stvarnih mailova i trajnih knjiženja. Nema nove migracije niti deploya.

## 2026-10-01 — preskakanje već uvezenih mailova

Uvoz filtrira završene poruke po folderu/UIDVALIDITY/UID i scope-u prije IMAP
fetch-a, uz ponovnu provjeru u akciji prije download-a. Greške, djelimični uvoz
i obrisani izvodi ostaju dostupni za retry. Marker štiti prekid između priloga.
Dodate regresije koje provjeravaju broj download-a i nepotpune/obrisane izvore.
Bez migracije; stvarni mailovi i izvodi nijesu mijenjani.

## 2026-09-30 — zaštita revizija i poništavanje poreskog prenosa

Dodate provjere revizije prije vraćanja/brisanja računovodstvenog obračuna.
Nova akcija poništava poreski prenos tek poslije uklanjanja svih revizija
odredišne godine, uz prava, zaključavanja, ID/verziju, razlog, potvrdu i audit.
UI izričito najavljuje uklanjanje godišnjih ulaza i ručnih promjena.
TSC i obje DB regresije prolaze; dodati slučajevi zastarjelog taba, zavisnih
revizija, prava, zaključane godine, audit rollback-a i ponovnog prenosa.
Bez migracije i bez promjene poslovnih podataka; testni podaci su poništeni.

## 2026-09-30 — vraćanje i brisanje obračuna amortizacije

- Posljednji zavisni POSTED obračun u otvorenoj godini može se vratiti u DRAFT;
  povezani automatski AM nalog, njegove stavke i pokrića fizički se brišu u istoj
  serijalizovanoj transakciji, bez kontra-naloga.
- Kasniji obračun i potvrđena prodaja blokiraju vraćanje. Nacrt se može ponovo
  obračunati/knjižiti ili fizički izbrisati sa stavkama. Oba toka traže prava,
  razlog, potvrdu i audit; zaključana godina ili PDV period ih blokiraju.
- TSC i stvarna DB regresija sa rollback-om prolaze; test pokriva zavisnosti,
  audit rollback, brisanje naloga/pokrića, ponovno knjiženje i brisanje nacrta.
- Potvrđeni poreski obračun može se kontrolisano vratiti u DRAFT bez GL naloga;
  prenos ili kasnija potvrđena godina blokiraju vraćanje, a DRAFT revizija može
  se fizički izbrisati. DB regresija potvrđuje i deblokadu KIF-a/prodaje sredstva.
- Konta obračuna sada prikazuju spoj aktivnih globalnih i firminih analitičkih
  konta; globalni izbor backend veže firmi kao `BASE_LINK`.
- Prolaze TypeScript, fokusirani lint, 35 fixed-assets i 9 poreskih unit testova,
  te poreska DB regresija sa rollback-om.

## 2026-09-28 — sačuvani obračuni amortizacije i knjiženje

- Početna stranica je lista obračuna sa datumima godine i dugmetom za izradu
  nacrta; kraći datum uključuje posljednji dan. Isti period otvara postojeći
  dokument, a ponovno računanje je posebno, verzionisano i auditirano.
- Dodati snapshot, stavke, datumska pokrića, kontiranje, idempotentni POSTED
  nalog, hash i blokade preklopa/preskočenih perioda. Registar uključuje
  proknjiženi otpis. Zaštićeni generički nalozi i istorijski parametri/učinak.
- TSC, fokusirani lint, purge checker i stvarna DB regresija sa rollback-om
  prolaze. Migracija primijenjena; namjenski storno ostaje naredni korak.

## 2026-09-28 — tri metode amortizacije, proširena faza B

- Implementirani izbor metode/stope, dinamični datumi, mjesečna linearna i
  degresivna amortizacija sa linearnim završetkom, funkcionalni obračun i učinak.
- Sačuvan legacy algoritam; nove procjene imaju preostalu osnovicu. Dodati
  SQL CHECK, prava, audit, zaključavanja, preklapanja, verzije i purge učinka.
- Lokalne migracije primijenjene, Prisma generisan, dev restartovan. Prolaze
  32 unit testa i stvarna DB regresija sa rollback-om. Browser traži prijavu;
  forme i kartica provjereni serverskim renderom. Knjiženje ostaje faza C.

## 2026-09-28 — završne ispravke faze B osnovnih sredstava

- Ispravljeni početni presjek i start obračuna 1. januara; uvedena obavezna
  create/post prava za potvrdu početnog stanja i provjera datuma.
- Forme odbijaju promjenu firme/godine iz drugog taba; zemljište se ne
  amortizuje, a nepodržani tipovi imaju jasno upozorenje.
- Registar ima stranice po 50 redova i ukupne iznose cijelog filtriranog
  skupa. Novac se sabira u centima, unos poštuje Decimal(14,2) granicu.
- Finansijske akcije zaključavaju godinu i provjeravaju pogođene PDV periode.
  Testirano poništavanje cijelog unosa pri grešci audita i zastarjeloj verziji.
- 20/20 unit testova prolazi. DB regresija preko stvarnih akcija, matrice
  prava i serverskog HTML-a provjerava izolaciju, početna stanja, obračun,
  zaključavanja, 205 sredstava, paginaciju/zbirove i purge uz puni rollback.
- TypeScript i fokusirani lint čisti; šema i migracije nijesu mijenjane u
  ovoj doradi. Nema ranijih lokalnih početnih stanja za usklađivanje.
- Planer CSV/Excel usklađeni. Faza C ostaje naredni korak; nema commita.

## 2026-09-27 — osnovna sredstva, faze A i B

- Dodati registar, kategorije sa kontima, kartica, početno stanje i nova
  nabavka u pripremi; tenant scope, prava, audit, soft delete i purge su
  uključeni. Početno stanje ne kreira GL nalog.
- Implementiran čisti linearni kalkulator `ACTUAL_DAYS_LIFE_V1` sa novcem u
  centima, UTC date-only aritmetikom, half-up zaokruživanjem, ostatkom
  vrijednosti, datiranim segmentima i prekidom na datum isknjiženja.
- Obračuni daju read-only mjesečni/godišnji preview i jasno razdvajaju uključene,
  isključene i neispravne kartice. Nova verzija parametara se čuva auditirano uz
  otvorenu godinu i optimističku kontrolu.
- Testovi osnovnih sredstava prolaze 13/13, navigacija 11/11, TypeScript i lint
  su čisti. Faza C knjiženja i storna ostaje sljedeća.

## 2026-09-26 — folderi i mail pravila po firmi

- Dodata firma_mail_podesavanja, ručna migracija, scoped i auditirano čuvanje,
  provjera aktivne firme/godine i zaštita od prepisivanja zastarjele forme.
- Sekcija podešavanja učitava foldere sa servera i čuva opcione AND uslove
  pošiljaoca/subjecta/naziva priloga, uz OR između popunjenih redova.
- Mailovi filtriraju folder/podfoldere i INBOX za aktivnu firmu. Detalji i
  prilozi ponovo provjeravaju firmu i pravila. Preklapanja su označena.
- Migracija primijenjena, Prisma regenerisana, dev restartovan; 22 testa i
  TypeScript prolaze, lint bez grešaka uz četiri postojeća upozorenja.
- Live test foldera: dvije poruke, detalj i download rade, neodgovarajuće
  pravilo blokira direktan pristup. Purge/čuvanje provjereni rollback testom.
  Nema sačuvanih probnih podešavanja ni izmjena mailova.

## 2026-09-26 — pregled mailova u agencijskom dijelu

- Izvodi → Mailovi sada prikazuje po 25 poruka, najnovije prvo, sa naslovom,
  pošiljaocem, datumom, veličinom i statusom. Detalj prikazuje običan tekst i
  omogućava ručno preuzimanje priloga. Test veze ostaje dostupan u istom ekranu.
- EXAMINE/BODY.PEEK i UIDVALIDITY štite oznake i identitet poruke; prava i
  agencijski scope se provjeravaju i za priloge. Poruke ostaju van baze,
  bez uvoza/knjiženja; HTML i spoljne slike se ne prikazuju.
- MIME dekodiranje koristi mailparser, limit poruke je 10 MB. Audit bilježi
  čitanje/preuzimanje bez sadržaja. Download ima no-store/nosniff zaštitu.
- Browser potvrđuje spisak od 2.459 poruka, otvaranje detalja/priloga i da
  probna nepročitana poruka nakon čitanja ostaje nepročitana. 16/16 testova
  i TypeScript prolaze; lint bez grešaka uz četiri ranija upozorenja.

## 2026-09-26 — IMAP test premješten u agenciju

- Ekran i server action premješteni na `/agencija/izvodi/imap`, sa stavkom u
  podmeniju Izvodi; uklonjen ulaz iz platformskog admina.
- Pristup ima samo admin agencije navedene u `IMAP_AGENCY_ID` u `.env` uz
  `izvodi:manage`. Nepodešen ID ili druga agencija nemaju pristup sandučetu.
  Lokalno je vezana jedina aktivna agencija. Audit sada uključuje agencija_id.
- Lozinka ostaje u `.env`; nema migracije baze ni preuzimanja poruka.
- Proširene provjere prava/izolacije; 10/10 testova, čist TypeScript i lint
  bez grešaka (četiri ranija upozorenja).

## 2026-09-26 — read-only IMAP test veze

- Dodat serverski ImapFlow klijent i admin-only ekran/server action za prijavu,
  `EXAMINE INBOX` i broj poruka, uz strogi TLS, rokove i zatvaranje veze.
- Nema čitanja poruka/priloga, izmjene oznaka ili uvoza. Lozinka ostaje u `.env`;
  bibliotečki logovi su isključeni, audit čuva samo ishod.
- TLS 1.3 handshake sa provjerom sertifikata i stvarna prijava su uspješni;
  read-only INBOX vratio je 2.459 poruka. Devet regresionih testova prolazi,
  TypeScript je čist, lint ima samo četiri ranija upozorenja. Planer je usklađen.

## 2026-09-24 — blokade i ponovno primjenjivanje pravila izvoda

- Preview izvoda sada prikazuje konkretne razloge koji blokiraju knjiženje i
  označava sporne stavke, uključujući nedostajuće konto, obaveznog partnera na
  analitičkom kontu, nesnimljenu izmjenu i neispravnu kontrolu stanja.
- Neproknjiženi izvod dobio je ručnu radnju `Ponovo primijeni pravila`; ona
  obrađuje samo neriješene stavke, koristi trenutno najbolje pravilo i ne
  prepisuje ručno izabrano konto. Stari proknjiženi izvodi ostaju netaknuti.
- Dodato je pet regresionih testova za `M02`, fallback po žiro računu,
  firm-specific prioritet i validaciju partnera na analitičkom kontu. TypeScript,
  testovi i lint prolaze; u browseru je potvrđen prikaz tačnog razloga blokade.

## 2026-09-24 — fallback pravila izvoda bez rednog broja

- Ispravljeno je automatsko učenje pravila iz ručno riješenih stavki izvoda:
  kada postoji kontra žiro račun, pamti se jedno fallback pravilo po računu i
  smjeru, bez opisa, rednog broja stavke i šifre plaćanja.
- Precizni uslovi po opisu, šifri i pozivu ostaju dostupni samo kroz namjerno
  podešavanje na stranici pravila i imaju prednost nad fallbackom.
- Lokalna pravila su jednokratno očišćena bez produkcijske data-migracije, jer
  produkcijska baza još nema snimljenih pravila. Za KIPS je potvrđeno jedno
  aktivno pravilo `INFLOW → 2020`, a broj aktivnih pravila čiji opis počinje
  rednim brojem stavke je nula.
- Lovćen kartične stavke bez kontra žiro računa sada za šifru `M02` uče samo
  opšte pravilo po smjeru i šifri, bez uslova po nazivu prodavnice ili partneru.
  Postojeći uvezeni izvodi nijesu mijenjani; pravilo važi za buduće importe.

## 2026-09-23 — opšti virmani sa Dashboarda

- Dodata je ruta `/agencija/virmani` sa novim virmanom, nacrtima, istorijom
  štampe i šablonima. Podaci nalogodavca se predlažu iz aktivne firme i njenog
  glavnog računa; nalog se može urediti prije čuvanja i štampe.
- Više nacrta ili ranije odštampanih naloga može se pripremiti za zajedničku
  štampu. `/stampa/virmani` koristi postojeći precizni raspored tri virmana na
  A4 i iste korekcije gornje/lijeve margine i vertikalnog razmaka.
- Dodata je tabela `virmani`, soft delete, audit, zaključavanje izmjena uz
  zaključanu godinu i zasebna prava `virmani` u matrici. Modul je namjerno
  odvojen od naloga za knjiženje i izvoda.
- Migracija `20260923120000_opsti_virmani` je lokalno primijenjena; Prisma je
  regenerisan, purge provjera pokriva svih 60 tabela sa `firma_id`, TypeScript
  prolazi, a lint nema grešaka (ostaju četiri ranija upozorenja). Dev server je
  restartovan. Stranica je prikazana u browseru; sesija je zatim istekla pa
  mutacioni UI tok ostaje za kratku provjeru poslije ponovne prijave.

## 2026-09-03 — XML završnog računa

- Dodat `FinansijskiIskazi` izvoz prema korisnikovom XSD-u i praznom XML primjeru.
  Poslovni primjer druge firme nije kopiran u repozitorijum.
- BS/BU/SA koriste postojeće kalkulatore sa korekcijama i uporednim kolonama;
  nekorišćene sekcije su nulte uz potvrdu korisnika, bez dodatnih 1a/2a sekcija.
- Ekran za zaglavlje, backend view/export i scope provjere, zaštita od promjene
  konteksta i audit izvoza. Lični podaci ne ulaze u audit. Bez migracija i slanja na PU.
- TypeScript i 6 testova prolaze, uključujući validan i nevalidan dokument
  protiv stvarnog XSD-a na Windowsu. Portal QA ostaje otvoren.
- Prijavljena lokalna Chrome sesija potvrdila je prikaz XML ekrana i uspješno
  preuzimanje za aktivnu firmu; ništa nije slato Poreskoj upravi. Lint izmjena
  je čist, planer regenerisan iz CSV izvora. Nije rađen commit/push.

## 2026-08-22 — Operativna podešavanja i responsive završetak direktnog portala

- `/portal/podesavanja` više nije placeholder: vlasnik može uređivati kontakt
  za dokumente, glavni račun, podrazumijevanu kasu/magacin/plaćanje, rok OFFICE
  fakture, 58/80 mm štampu, automatsku štampu, smjene i pravilo lagera.
- Fiskalni identitet ostaje samo za pregled. Testni depozit je dostupan po kasi;
  produkcija je namjerno blokirana dok Fiscal API ne dobije produkcijsku rutu.
- Migracija `20260822170000_direct_portal_operational_settings` je primijenjena,
  Prisma klijent regenerisan i dev server restartovan. Purge provjera pokriva
  svih 54 tabela sa direktnim `firma_id`.
- Browser QA na 390/375 px otkrio je i uklonio horizontalni overflow na
  Artikli/Kupci. Dashboard, Fakture, Računi, Izvještaji, Artikli, Kupci i
  Podešavanja sada staju u mobilnu širinu i imaju donji meni. TypeScript i lint
  su čisti, a svih 9 portal testova prolazi.

## 2026-08-20 — Povezivanje fiskalnog klijenta sa agencijom

- Agencijskom klijentu fiskalizacija se uključuje izborom postojeće firme;
  osnovni podaci, poslovna godina i korisnici se ne dupliraju.
- Globalna PIB provjera prepoznaje direktnog fiskalnog klijenta i kreira
  evidentirani zahtjev za povezivanje. Platformski admin ga odobrava ili odbija.
- Odobrenje prenosi isti firm-specific scope pod ciljnu agenciju, zadržavajući
  Fiscal API identitet i istoriju, uz audit.
- Dodata i primijenjena migracija
  `20260820143000_fiscal_company_agency_transfer_requests`; TypeScript, ESLint i
  company-purge provjera su čisti (ESLint ima četiri ranija upozorenja).

## 2026-08-19 — Specifikacija portala direktnog fiskalnog klijenta

- Dogovorena je i dodata detaljna implementaciona specifikacija
  `zadaci/fiskalizacija/DIRECT_FISCAL_CLIENT_PORTAL_SPEC.md`.
- Prva verzija portala obuhvata i mobile-first POS i klasične bezgotovinske
  fakture, uz dashboard, jedinstveni pregled fiskalnih računa, izvještaje,
  artikle, kupce i ograničena operativna podešavanja.
- Portal koristi `/portal`, automatski kontekst jedne firme i strogi backend
  guard koji direktnom korisniku zabranjuje agencijski interfejs. Sistemski
  tenant ostaje skriven.
- Sertifikati, ENU, fiskalni operateri, Test/Production aktivacija, suspenzija i
  API aplikacije ostaju isključivo platformskom adminu.
- Usklađene su prateće projektne i POS specifikacije te planer. Aplikacijski kod,
  Prisma šema, migracije i poslovni podaci nijesu mijenjani.

## 2026-08-19 — Handoff za nastavak u novom chatu

- Ažurirana su samo tri handoff dokumenta; aplikacijski kod, Prisma šema i
  migracije nijesu mijenjani u ovoj sesiji.
- Prije ovog ažuriranja `main` i `origin/main` bili su na commitu `9a7eccd`, koji
  sadrži usklađivanje globalnog kontnog plana sa Excel izvorom i proširenu
  kontrolu trajnog brisanja testne firme.
- Produkcijski sajt, PM2 proces i autentifikovana veza sa Fiscal API-jem bili su
  uspješno provjereni na `38f44d9`. Novi chat prvo treba da potvrdi da je
  `9a7eccd` deployovan i da je njegova migracija primijenjena prije daljih
  produkcijskih izmjena.
- Trenutna funkcionalna cjelina obuhvata centralnu fiskalnu administraciju,
  izlazne fakture, mobile-first POS, fiskalizaciju i retry, puni storno, lager po
  magacinu, maloprodajne/veleprodajne cijene, smjene, zbirni KIF tok, POS
  izvještaje te A4 i termalnu štampu.
- Platformski admin može kreirati direktnog fiskalnog klijenta u skrivenom
  sistemskom tenantu i opciono mu otvoriti pristup samo njegovoj firmi. Za tog
  korisnika još nema zasebnog prilagođenog dashboarda; to je sljedeći veći
  proizvodni korak.
- SMTP slanje pozivnica je u međuvremenu podešeno i potvrđeno kao funkcionalno
  lokalno i na produkciji. Tajne ostaju samo u environment konfiguraciji.

## 2026-08-19
- Globalni kontni plan usklađen je sa `zadaci/kontni plan.xlsx`: nova korektivna
  migracija upisuje 1.533 aktivna konta, pune nazive iz kolone `NAZIV` i oznake
  `AK`/`D`, dok konta kojih više nema u izvoru bezbjedno deaktivira.
- Skripta `prisma/import-kontni-plan.mjs` sada čita isti Excel fajl kao
  korektivna migracija, pa ručni import i serverske migracije koriste isti izvor.
- Kontrolisano trajno brisanje testne firme usklađeno je sa lokalnim fiskalnim
  i POS tabelama: računima i podređenim zapisima, kasama, smjenama, zbirnim
  obradama i lokalnom vezom sa Fiscal API-jem. Podaci već poslati u zasebni
  Fiscal API ili Poresku upravu namjerno nijesu obuhvaćeni lokalnim brisanjem.
- Dodata je provjera `npm run db:check-company-purge`, koja prijavljuje svaku
  tabelu sa direktnim `firma_id` koja nije obuhvaćena purge tokom. U glavnom
  vodiču i arhitekturi zapisano je da svaka promjena šeme mora uskladiti purge,
  uz ručnu kontrolu podređenih FK tabela bez `firma_id` i redosljeda brisanja.
- Tok nije pokretan nad stvarnim podacima; izvršene su samo nedestruktivne
  statičke provjere pokrivenosti.

## 2026-08-17
- Dodate su opcione POS smjene kao jednostavan presjek pri predaji kase. Radnik
  otvara smjenu sa iznosom preuzete gotovine, a zatvaranje trajno čuva promet
  po načinima plaćanja, broj računa, ukupan promet i očekivanu gotovinu.
- Jedna kasa može imati samo jednu otvorenu smjenu. Sve akcije imaju backend
  provjeru tenant/firma/godina scope-a i audit, a presjek ne mijenja postojeći
  dnevni ili mjesečni KIF zbir.
- Produkcijski početni depozit nije lažno povezan na testni endpoint: čeka
  odgovarajuću produkcijsku rutu i ugovor u Summa Fiscal API-ju.

## 2026-08-09
- Implementirana je zbirna dnevna ili mjesečna POS obrada gotovine i kartica.
  Obrada idempotentno kreira jedan zbirni `PAZAR` u otvorenom KIF-u, vezuje svaki
  obuhvaćeni fiskalni račun za batch i prati računovodstveni status kroz nacrt i
  knjiženje zajedničkog KIF naloga. POS virmani ostaju pojedinačni KIF dokumenti.
- Dodate su kontrole scope-a, prava, zaključane godine, perioda, preklapanja,
  duplikata i zbira načina naplate, audit zapisi i zaštita automatskog POS KIF
  zapisa od ručne izmjene ili brisanja.

## 2026-08-08
- Ispravljen automatski obračun PDV prijave: pozicije 10, 11 i 12 sada iz KIF
  poreskih redova sabiraju bruto promet (`osnovica + izlazni PDV`), dok pozicije
  16, 17 i 18 i dalje prikazuju pripadajući izlazni PDV. Ručni preračun forme
  već koristi isto bruto pravilo.
- POS računovodstveni tok razdvojen je po načinu plaćanja. Virman nakon
  fiskalizacije dobija pojedinačni `DRAFT` nalog po šemi izlazne fakture i čeka
  preuzimanje u KIF, dok gotovina i kartica dobijaju `WAITING_PAZAR` za budući
  zbirni dnevni/mjesečni pazar. Greška računovodstvene pripreme ne mijenja
  uspješan fiskalni status; obrada se nastavlja posebnim dugmetom uz audit,
  provjeru scope-a, zaključane godine/PDV perioda, konta i balansa.
- POS podešavanja sada imaju jasnu kontrolu za uključivanje KIF/glavne knjige.
  Uključivanje razvrstava i ranije račune koji su bili označeni „Bez integracije“.
- POS prodaja sada u istoj transakciji sa lokalnim računom razdužuje robu koja
  prati zalihe iz magacina kase, čuva `POS_SALE` promet i nabavnu vrijednost po
  prosječnoj cijeni. Usluge su isključene iz lagera. Negativan lager se može
  naslijediti sa firme ili dozvoliti/blokirati po magacinu iz POS podešavanja;
  blokirani minus zaustavlja naplatu prije fiskalizacije. Jedinstveni promet po
  stavci računa štiti retry od dvostrukog razduženja.

## 2026-08-03
- Ekran API aplikacija vizuelno je preuređen u vođeni tok od tri koraka:
  osnovni podaci, grupisane dozvole i dodjela firmi. Generisanje ključa je jasno
  odvojeno, a postojeće aplikacije se prikazuju kao pregledne kartice sa statusom,
  opsegom firmi, rokom, posljednjim korišćenjem i dozvolama.
- Završena je administracija fiskalne platforme: izmjena i status pojedinačnih
  poslovnih jedinica, ENU uređaja i operatera; detalji, aktivacija i deaktivacija
  sertifikata; kontrolisana izmjena fiskalnog identiteta; globalni readiness i
  pregled isteka sertifikata; audit filteri i paginacija; te zaseban ekran API
  aplikacija sa granularnim pravima, dodjelom firmi, rotacijom i deaktivacijom.
  Jednokratni ključ se ne stavlja u URL niti čuva u bazi sajta, a trenutni API
  klijent sajta zaštićen je od samodeaktivacije/rotacije.
- Ispravljena je autorizacija u Summa Fiscal API-ju za centralni platformski
  klijent: kombinacija `platform:admin` i konkretne invoice dozvole sada važi za
  sve postojeće i buduće firme. Obični klijenti ostaju tenant-ograničeni, a
  integraciona provjera pokriva oba slučaja.
- Detalj fiskalne firme dopunjen je kompletnim produkcionim profilom i jednim
  kontrolisanim dugmetom koje pravi testnu uslugu od 1,00 EUR, fiskalizuje je i
  tek nakon uspješnog JIKR-a automatski potvrđuje kontrolni test. Tok nije
  izvršavan tokom implementacije.

## 2026-08-02
- Ekran `Fiskalni korisnici` ispravljen je u `Fiskalni klijenti`: novi klijent
  je firma dodijeljena agenciji, a ne samo nalog fizičke osobe. Unos kreira
  firmu, tekuću poslovnu godinu i lokalni fiskalni profil. Pristup vlasnika
  firme je opcioni dio istog toka i ograničen je na njegovu firmu.
- Dodat je izbor direktnog fiskalnog klijenta bez agencije. Direktne firme su
  bezbjedno izolovane u označenom sistemskom tenant kontejneru koji se ne
  prikazuje među stvarnim knjigovodstvenim agencijama.
- Lokalni `knjigovodstvoonline` backend povezan je sa lokalnim Summa Fiscal
  API-jem na `127.0.0.1:5127`. Kreiran je poseban serverski API klijent, a
  jednokratni ključ je odmah sačuvan samo u Git-ignorisanom `.env.local`;
  prethodni neiskorišćeni pokušaj klijenta je deaktiviran.
- Lokalna firma PIB `02825767` auditovano je povezana sa postojećom fiskalnom
  firmom. Potvrđeni su API autentifikacija, čitanje firme i readiness=true.
  Next.js i Fiscal API razvojni servisi rade; nije izvršena fiskalizacija niti
  druga PU operacija.
- Druga faza platformskog fiskalnog admina dodaje pregled activation statusa,
  potvrdu stvarno fiskalizovanog testnog računa, produkcionu aktivaciju, povratak
  u test i registraciju produkcionog ENU-a. Sve kritične akcije provjeravaju
  doslovni kontrolni tekst vezan za PIB, invoice ID ili internu ENU oznaku.
- Dodat je pregled posljednjih fiskalnih audit zapisa i trajnih upozorenja
  sertifikata, sa kontrolisanim označavanjem alerta kao obrađenog. Neuspjeh
  jednog pomoćnog API pregleda više ne blokira prikaz ostalih resursa firme.
- Dodata prva faza centralnog platformskog admin modula fiskalizacije. Admin
  može povezati lokalnu firmu sa Summa Fiscal API-jem, dodati poslovnu jedinicu,
  ENU i operatera, neposredno proslijediti PFX/P12 i lozinku šifrovanom API
  vaultu, aktivirati sertifikat, provjeriti readiness i globalno
  suspendovati/reaktivirati firmu za sve aplikacije.
- Migracija `20260802190000_fiscal_company_links` dodaje tenant vezu, onboarding
  status, lokalni readiness snapshot i auditovana polja suspenzije. Migracija je
  primijenjena; Prisma validacija, TypeScript i lint prolaze bez novih grešaka.
- API tajne ostaju u serverskim environment varijablama; browser ih ne dobija,
  a PFX/P12 i lozinka se ne čuvaju u bazi ili filesystemu sajta. Nijedan račun
  niti druga live PU operacija nije poslata.
- Sinhronizovan dokumentacioni ugovor Summa Fiscal API-ja u
  `zadaci/fiskalizacija/` nakon produkcijskog deploymenta.
- Evidentirano je da API radi preko HTTPS-a na `fiscal.summasummarum.me`, sa
  host PostgreSQL 16 bazom, Docker API/Worker/backup servisima, trajnim
  podacima, automatskim restartom i provjerenim restore postupkom.
- Početna ruta API domena očekivano nema web stranicu; budući klijentski portal
  ostaje zadatak ovog projekta. Integracija mora biti serverska, tenant-aware i
  mora zahtijevati pregled i eksplicitnu potvrdu prije produkcijske
  fiskalizacije. Tokom dokumentacione sinhronizacije nije poslat nijedan račun.

## 2026-07-30
- KIF sada ima poseban tok `Unesi pazar` za dnevni ili mjesečni zbirni promet.
  Unos čuva period, broj izvještaja, kasu/poslovnu jedinicu, ukupan pazar,
  osnovice i izlazni PDV po aktivnim stopama te naplatu kroz gotovinu, kartice,
  virman i ostalo.
- Tabovi `Izlazna faktura` i `Unesi pazar` imaju jasno vidljiv aktivni status.
  Pazar koristi isti kaskadni obračun kao KIF faktura: ukupan bruto iznos prvo
  se raspoređuje na najveću stopu, a ručno ograničena osnovica prenosi ostatak
  na sljedeću stopu sve do 0%; izlazni PDV se računa i prikazuje read-only.
- Backend provjerava aktivnu firmu/godinu/knjigu i prava, zaključanu godinu,
  mjesec KIF knjige, kontrolne zbirove, nenegativne iznose i potpuno pokriće
  pazara načinima naplate. Preklapanje dnevnog i mjesečnog pazara za istu kasu
  je blokirano; prazan identifikator kase predstavlja sve kase.
- Pazar se vodi na tehničkom kupcu `KRAJNJI POTROŠAČI – PAZAR`, prikazuje se u
  KIF pregledu, štampi, Excel izvozu i izlaznom PDV-u, a ne ulazi među otvorene
  kupčeve fakture jer je odmah označen kao naplaćen.
- U `Računi / Podešavanja` dodata su dugujuća konta za gotovinu, kartice,
  virman i ostalo. Pri knjiženju KIF-a pazar koristi ta konta naplate, dok
  prihod i izlazni PDV koristi aktivnu KIF šemu; nedostajuće konto daje jasnu
  poruku sa spornim KIF zapisom i načinom naplate.
- Migracija `20260730170000_kif_pazar` je primijenjena, Prisma klijent
  regenerisan i dev server restartovan. TypeScript i Prisma validacija su
  čisti; lint nema novih grešaka.

## 2026-07-29
- Automatsko knjiženje KUF-a sada kontroliše svaki račun zasebno. Centna
  razlika (`±0,01 EUR`) automatski se dodaje ili oduzima na najvećoj stavci
  troška tog računa; veća razlika blokira knjiženje i prikazuje interni KUF
  broj, dobavljača, broj dobavljačevog računa, iznos i stranu razlike.
- Read-only simulacija nad stvarnim `KUF-2026-0004` potvrdila je 133 računa,
  šest dozvoljenih centnih korekcija, nijedan sporni račun i konačni balans od
  nula centi. Tok provjere nije proknjižio knjigu niti mijenjao podatke.
- Veliki KUF/KIF import sada iz preglednika obrađuje grupe od pet linkova i
  nakon svake grupe prikazuje stvarni progres, brojeve uspješnih/duplih/grešaka
  i inkrementalne rezultate.
- KUF prije MAPR poziva parsira IIC, PIB i datum iz fiskalnog linka i traži isti
  račun u lokalnoj bazi. Pronađeni duplikat vraća postojeći KUF broj i konto,
  a MAPR poziv se potpuno preskače.
- Dodato je izdvojeno izvještavanje neuspjelih računa: naziv izvornog dokumenta
  za lokalni QR upload, PIB/IIC/datum/iznos iz linka, dobavljač, broj računa,
  razlog i akcija za otvaranje MAPR-a. Greške se mogu ponoviti u grupama, dok
  se kompletan spisak izvozi u CSV; fajlovi bez pročitanog QR-a takođe ulaze u
  izvještaj po nazivu.
- KUF MAPR import sada prepoznaje dobavljače bez zapamćenog konta knjiženja i
  grupiše njihove neuspjele račune po PIB-u. Jedan izbor konta primjenjuje se
  na sve račune tog dobavljača, omogućava grupni ponovni import i trajno se
  pamti kao podrazumijevano KUF konto na vezi firme i dobavljača.
- Rezultat importa prikazuje posebno razrješenje konta po dobavljaču, broj
  pogođenih računa, pojedinačno dugme za grupu i akciju `Uvezi sve spremne`.
  Korisnik je prethodno potvrdio uspješno lokalno čitanje QR kodova iz svih 65
  izabranih fajlova; TypeScript je čist, a lint nema novih upozorenja.
- Tok kalkulacije i KUF-a je razdvojen migracijom
  `20260730130000_kalkulacije_preuzimanje_u_kuf`. Završavanje kalkulacije više
  ne traži izbor KUF knjige: kreira DRAFT nalog kalkulacije, zadužuje lager i
  postavlja status `WAITING_KUF`.
- KUF knjiga sada prikazuje završene kalkulacije svog mjeseca i može grupno
  preuzeti označene. Kreirani KUF zapisi ulaze u PDV evidenciju, prikazuju
  `Knjiženo kroz kalkulaciju`, vode na izvorni dokument i ne mogu se mijenjati,
  brisati niti ponovo knjižiti kroz redovnu KUF šemu. Postojeća četiri KUF
  zapisa iz kalkulacija su backfillom označena kao izvorni zapisi.
- Standardno KUF knjiženje sada traži isključivo zapise sa
  `posting_mode = KUF_RULES`, pa nalog kalkulacije više ne može biti pogrešno
  izabran kao zajednički nalog KUF knjige.
- Migracija `20260730113000_kalkulacija_siri_procenti` proširila je preciznost
  marže i RUC-a sa `DECIMAL(7,4)` na `DECIMAL(15,4)`. Time je uklonjen
  PostgreSQL overflow pri legitimnoj marži većoj od 999,9999%; MAPR tok sada
  takvu baznu grešku prevodi i u razumljivu poruku umjesto Next.js error ekrana.
- Nova kalkulacija sada prihvata fiskalni MAPR link iznad dobavljača. Server
  učitava račun i stavke, prepoznaje dobavljača, popunjava broj i datum računa,
  automatski bira jedini aktivni magacin i prikazuje pregled prije kreiranja.
- Stavke pregleda imaju status ranije povezane, predložene, nove ili neriješene.
  Korisnik može potvrditi predlog, izabrati postojeći artikal ili pripremiti
  novu šifru, grupu, jedinicu i PDV stopu. Prodajna cijena sa PDV-om obavezna je
  za svaku stavku. Pregled je preko pune širine forme, ima završnu akciju na
  vrhu i dnu, a neprepoznata MAPR jedinica povezuje se grupno za sve njene
  stavke.
- Dodate su migracije `20260730100000_mapr_kalkulacija_stavke` i
  `20260730103000_mapr_kalkulacija_izvorni_iznosi`. Veze dobavljačevih stavki
  sa artiklima pamte se po firmi i dobavljaču, a novi artikli, početne cijene,
  veze i kalkulacija kreiraju se u jednoj transakciji tek na konačnu potvrdu.
  Fiskalni identifikatori prenose se u KUF tek pri postojećem toku knjiženja.
- Server ponovo učitava MAPR račun pri kreiranju i ne vjeruje iznosima iz
  preglednika. Provjerava duplikat po IIC-u, scope, dobavljača, magacin, PDV
  stopu, artikle i šifre. Neto i PDV iznosi raspoređuju se do centa prema
  autoritativnim zbirima računa; stvarni primjer sa 28 stavki potvrđen je na
  1.507,84 neto + 316,65 PDV = 1.824,49.
- Kalkulacija više nema izbor `Konto robe za KUF`; dodata je stranica
  `Robno / Podešavanja` sa firm-specific D/P šemom za robu, ulazni PDV,
  dobavljača, razliku u cijeni, ukalkulisani PDV i zavisne troškove.
- Maloprodaja je postavljena kao podrazumijevani tip novog dokumenta kroz
  migraciju `20260729143000_kalkulacija_default_maloprodaja`. Prodajna cijena
  sa PDV-om sada je obavezna, dok se marža i RUC izvode iz nje.
- Tabela stavki je preuređena u devet grupisanih obračunskih kolona, a iz
  brzog unosa se može otvoriti modal, kreirati novi robni artikal sa početnom
  maloprodajnom cijenom i odmah ga izabrati u kalkulaciji.
- Pregledana su dva referentna ekrana i tri štampana primjera kalkulacije iz
  `zadaci/robno`. Forma je organizovana kao kompaktno zaglavlje, brzi unos
  stavke i široka obračunska tabela; štampa kombinuje landscape tabelu sa PDV
  rekapitulacijom i potpisima.
- Dodata je migracija `20260729120000_domace_kalkulacije` za domaće
  kalkulacije, stavke, zavisne troškove, stanja zaliha i promete zaliha.
- Implementirani su precizan obračun količine/cijene, rabat, ulazni PDV,
  zavisni troškovi po vrijednosti, nabavna cijena, prodajna cijena,
  RUC i maloprodajne/veleprodajne vrijednosti. Firme van PDV sistema uključuju
  ulazni PDV u nabavnu vrijednost.
- Proknjižavanje u jednoj transakciji kreira KUF zapis, DRAFT nalog
  `CALCULATION`, ulaz na lager, novo ponderisano prosječno stanje, kartični
  promet i cijenu artikla po magacinu. Zaključana godina/PDV period, pogrešan
  mjesec KUF knjige, nepotpuna šema ili nebalansiran nalog blokiraju operaciju.
- Dodati su lista, detalj, izmjena stavki, zavisni troškovi, soft delete nacrta
  i A4 landscape HTML/CSS štampa kalkulacije.
- Migracija je uspješno primijenjena i Prisma klijent regenerisan. TypeScript
  je čist, lint nema novih grešaka (ostaju tri ranija upozorenja), rute se
  kompajliraju, a izolovani test obračuna potvrđuje iznose i raspodjelu do
  centa. Vizuelni browser QA nije izvršen jer preglednik nije bio dostupan;
  lokalni PostgreSQL je prestao da odgovara prije završnog end-to-end testa
  knjiženja.

## 2026-07-27
- Sistemski šifarnik jedinica mjere proširen je jedinicama `MJE — Mjesec`,
  `GOD — Godina` i `KVT — Kvartal` kroz migraciju
  `20260727100000_jedinice_mjere_periodi`.
- Forma novog artikla sada prima opcionu veleprodajnu cijenu bez PDV-a i
  maloprodajnu cijenu sa PDV-om. Na osnovu izabrane PDV stope automatski se
  računa drugi iznos, a artikal i početne cijene čuvaju se u jednoj transakciji
  i zasebno evidentiraju u audit logu.

## 2026-07-26
- Implementirana je prva funkcionalna cjelina robnog knjigovodstva:
  šifarnici grupa artikala, artikala/usluga, cijena i magacina, sa pregledom,
  pretragom, unosom, izmjenom i aktivacijom/deaktivacijom.
- Dodata je ručna migracija `20260726120000_robno_sifarnici` za tabele
  `jedinice_mjere`, `grupe_artikala`, `artikli`, `cijene_artikala` i `magacini`,
  kao i pravilo negativnog lagera na firmi. Uneseno je 12 početnih jedinica
  mjere; Prisma klijent je regenerisan i dev server restartovan.
- Artikli podržavaju automatsku ili ručnu šifru, barkod jedinstven po firmi,
  opcionu grupu, jedinicu mjere, PDV stopu, robu/uslugu i informativnu nabavnu
  cijenu. Cijene za početni UI imaju veleprodajni/maloprodajni tip, računanje
  iz unosa sa ili bez PDV-a i istoriju važenja.
- Robne akcije provjeravaju kontekst agencije/firme, dodjelu firme i modul
  `robno` po akciji, te upisuju audit. Matrica prava je proširena modulom
  `robno`.
- `npx tsc --noEmit --incremental false`, Prisma validacija i lint prolaze bez
  grešaka; ostaju tri ranija nepovezana lint upozorenja. Sve nove robne rute se
  kompajliraju na razvojnom serveru i bez prijave ispravno preusmjeravaju na
  login. Izolovani transakcijski QA je potvrdio grupu, magacin, uslugu, cijenu
  i čist rollback bez trajnih probnih podataka.
- Robni meni je sa 14 ravnopravnih stavki organizovan u cjeline `Pregled`,
  `Šifarnici`, `Nabavka`, `Prodaja`, `Promet robe` i `Zalihe`, sa drugim nivoom
  podmenija za konkretne ekrane.
- `Prodaja` je za sada smještena isključivo u robni modul i sadrži izlazne
  fakture, novu izlaznu fakturu, razduženja lagera i povrat kupca. Postojeći
  meni `Računi` nije mijenjan.
- Dodata je zajednička robna catch-all placeholder stranica za sve pripremljene
  rute, tako da se svaka stavka menija može otvoriti prije implementacije
  modela baze i poslovne logike.

## 2026-07-25
- Na formu ulaznog računa u KUF-u dodato je dugme `Učitaj račun (PDF/slika)`
  iznad fiskalnog linka. PDF, TIFF, JPG i PNG obrađuju se isključivo lokalno u
  pregledniku; pronađeni MAPR link puni postojeće polje i automatski pokreće
  MAPR provjeru, dok se originalni fajl ne šalje niti čuva na serveru.
- Dodate su klijentske QR/TIFF zavisnosti, ograničenje fajla na 20 MB i obrada
  do osam PDF/TIFF stranica. `npx tsc --noEmit`, ESLint izmijenjenih fajlova i
  `git diff --check` prolaze; puni lint zadržava tri ranija nepovezana
  upozorenja. Ručni UI test ostaje za stvarne uzorke jer povezani preglednik
  nije bio dostupan u sesiji.
- QR čitač je zatim pojačan na osnovu stvarnog uzorka
  `zadaci/Racun_izlaza(18).pdf`: stari PDF render visine oko 2105 px nije
  prolazio kroz ZXing, dok render od 3000 px vraća kompletan MAPR link. Novi
  čitač ide do 4200 px/4,5x, prvo koristi Chrome BarcodeDetector pa ZXing
  `TRY_HARDER`, skenira preklopljene zone stranice i za PDF/slike pokušava
  uvećane, Otsu-kontrastne i invertovane varijante.
- `Računi / Import` sada ima poseban višestruki upload računa sa QR kodom.
  PDF/TIFF/JPG/PNG fajlovi se obrađuju sekvencijalno i lokalno, svaki uspješan
  MAPR link odmah se dodaje u tekstualno polje, a UI prikazuje uspjeh, duplikat
  ili grešku po fajlu. Postojeći `/api/racuni/import` i izbor KUF/KIF knjige
  ostaju završni korak koji stvarno kreira račune.
- Implementiran je automatski prenos početnog stanja na stranici
  `/agencija/nalozi/pocetno-stanje`. Iz krajnjih salda `POSTED` naloga
  prethodne poslovne godine kreira se jedan numerisan `DRAFT` nalog nove
  godine, zbirno po kontu i partneru.
- Prenose se isključivo konta klasa 0–4. Klase 5 i 6 nikada ne ulaze u početno
  stanje; eventualni nezatvoreni saldo tih klasa prikazuje se kao upozorenje.
  Kreiranje zahtijeva da su salda klasa 0–4 izbalansirana.
- Backend provjerava prijavu, agencijski/firmski/godišnji scope, pravo
  `nalozi/create`, zaključavanje ciljne godine, postojanje prethodne godine i
  zabranu drugog aktivnog početnog stanja. Ista zabrana duplikata dodata je i
  opštem ručnom kreiranju naloga, uz transakcijski advisory lock.
- `npx tsc --noEmit`, lint i `git diff --check` prolaze bez novih grešaka.
  Runtime pregled stranice potvrđen je nad lokalnim podacima, a rollback
  integracioni test je potvrdio prenos klasa 0–4, partner analitiku, isključenje
  klasa 5/6, balans naloga i da testni podaci nijesu ostali u bazi.

## 2026-07-24
- Plate su dobile grupu `Obrasci` sa drugim nivoom podmenija `M-4`, `OPP-ND`
  i `IOPPD`. Postojeće M-4 i IOPPD stranice premještene su na nove ugniježđene
  rute bez promjene funkcionalnosti, a stare rute preusmjeravaju na nove.
- Implementiran je mjesečni OPP-ND pregled i zvanična A4 HTML/CSS štampa prema
  dostavljenom PDF-u. Porez se razvrstava na lična primanja, samostalnu
  djelatnost, imovinu/imovinska prava i kapital; stopa dolazi iz opštinskog
  šifarnika firme, a prirez se računa kao porez puta decimalni koeficijent
  stope. Obrazac puni PIB, naziv, djelatnost, adresu, telefon i izvršnog
  direktora iz firme. Render sa stvarnim podacima vizuelno je upoređen sa
  originalom; `tsc` i lint prolaze bez grešaka.
- Na listu obračuna plata dodata je akcija `Proknjiži`. Obrađeni obračun sada
  transakcijski kreira numerisan i odmah `POSTED` `PAYROLL` nalog iz kategorijske
  D/P šeme, upisuje stavke, audit i trajnu vezu `plate_obracuni.nalog_id`.
  Knjiženje provjerava firmu/godinu/pravo, zaključanu godinu, konta, zabranu
  duplih zbirnih komponenti i balans naloga; isti obračun se ne može knjižiti
  dvaput. Poslije knjiženja ekran prikazuje vezu ka nalogu, a automatski nalog
  nije moguće vratiti u nacrt kroz opšti tok naloga.
- Implementirano je stvarno `Podešavanje knjiženja` u modulu plata. Aktivna
  firma i poslovna godina sada imaju odvojenu šemu za redovan rad, ugovor o
  djelu, zakup i ostale ugovore, sa vrstom naloga, opisom i zasebnim
  duguje/potražuje kontima za neto, porez, prirez, svaki pojedinačni doprinos i
  ostale obaveze.
- Početni predlog redovnog rada izveden je iz starih tabela
  `001LP.mdb/ZAR_Kontir` i `ZAR_TipZB`, ali su konta prilagođena našem važećem
  kontnom planu. Agregatne bruto/zbirne komponente postoje kao isključene
  alternative da ne bi duplirale detaljne redove.
- Migracija `20260724120000_plate_kontiranje_podesavanja` dodaje zaglavlje šeme
  i pravila komponenti. Čuvanje provjerava scope, pravo `plate/manage` i
  zaključanu godinu, automatski povezuje globalno konto na `firma_konta` i
  upisuje audit log. Migracija je primijenjena, Prisma klijent regenerisan,
  dev server restartovan; `tsc`, Prisma validacija i lint prolaze (ostaju tri
  ranija nepovezana lint upozorenja).
- Na detalj firme dodat je odvojeni opasni odjeljak za trajno brisanje testne
  firme. Dugme ostaje onemogućeno dok admin agencije ne unese potpuno isti puni
  naziv firme, a backend ponavlja istu provjeru unutar transakcije i zaključava
  firmu kroz agencijski scope.
- Kontrolisana transakcija briše samo ciljnu firmu i njene naloge/stavke,
  KIF/KUF i poreske stavke, PDV periode/prijave/podešavanja, izvode i alokacije,
  plate, radnike i M-4, poslovne godine, konta i vrste naloga, bankovne račune,
  firmine partnere, ugovor, odgovorna lica, korisničke veze, finansijske
  izvještaje i ostala firm-specific podešavanja. Korisnički nalozi,
  globalni/agencijski partneri i zajednički šifarnici se ne brišu.
- Poslije brisanja ostaje agencijski audit zapis bez FK veze na obrisanu firmu,
  a aktivni izbor firme/godine se čisti ako je obrisana trenutno izabrana firma.
- Izolovani test je napravio i obrisao dvije privremene firme. Potvrđeno je da
  pogrešan naziv ostavlja firmu u bazi, tačan naziv je briše i audit zapis
  ostaje. `npx tsc --noEmit`, lint i `git diff --check` prolaze; lint zadržava
  tri ranija upozorenja u nepovezanim fajlovima.
- Ispravljen je slučaj kada agencijsko pravilo knjiženja izvoda nema
  `firma_id`, ali preko `account_id` koristi konto firme koja se briše. Purge
  sada prije konta briše i takva pravila. Kompletan dry-run nad firmom LEJLA
  prošao je kroz sve stvarne veze i zatim je namjerno rollbackovan, pa nijedan
  njen podatak nije promijenjen tokom provjere.

## 2026-07-23
- Ispravljen je izbor šifre primanja na obračunu: ručni izbor više ne skriva
  šifre koje nijesu u kategoriji cijelog obračuna. Prikazuje se 133 jedinstvenih
  šifara (108 zvaničnih osnova i 25 podšifara), uz izbor firmine/agencijske ili
  kategorijski najbliže varijante kada ista šifra postoji više puta. Backend
  prihvata eksplicitno izabranu šifru bez kategorijskog ograničenja; kategorija
  i dalje određuje početnu šifru i obuhvat radnika.
- Prilagođen je stari obračunski šifarnik `001LP.mdb/A_SifR` našem modelu bez
  preuzimanja zastarjelih poreskih stopa. `plate_sifre_primanja` sada podržava
  roditeljsku šifru, obračunski koeficijent sa tipom `IZNOS` ili `STAZ`, posebni
  procenat poreske osnovice, fond sati i izvorne oznake. Uneseno je 25 podšifara
  za zarade, jubilarne nagrade, imovinu i kapital; koeficijenti iznosa ulaze u
  obračun, dok koeficijenti uvećanog staža ne množe zaradu. Migracija
  `20260723133000_plate_sifre_primanja_podsifre` je primijenjena i dev server
  restartovan.
- Proširen je postojeći globalni šifarnik `plate_prirez_stope` podacima iz
  `zadaci/plate/001LP.mdb`, tabela `B_Opstine`: unesena je 21 opština sa DJP
  šifrom, stopom prireza, šifrom plaćanja i raspoloživim žiro računima za
  prirez, kao i zajedničkim računom/šifrom za porez. Obračun plata sada pouzdano
  prepoznaje i složene nazive opštine iz podataka firme, a M-4 iz istog
  šifarnika štampa naziv i DJP šifru opštine. Migracija
  `20260723123000_plate_prirez_opstine_sifarnik` je primijenjena, Prisma klijent
  regenerisan i dev server restartovan.
- M-4 je nakon završnog pregleda označen kao završen u dogovorenom obimu:
  godišnji pregled, pojedinačni obrazac, Tabela 1, Tabela 2, podaci firme,
  kontrole i potvrđene uplate. Planer i aktivna dokumentacija su usklađeni.
- Uklonjena kartica posebnih M-4 podešavanja. M-4 sada uzima mjesto i izvršnog
  direktora iz podataka firme, koristi datum štampe i podrazumijevani broj
  organizacione jedinice `0000`; naziv i DJP šifru opštine uzima iz globalnog
  šifarnika prireza. Postojeća tabela podešavanja nije obrisana kako se ranije
  uneseni podaci ne bi destruktivno uklonili.
- Dodata tabela `firma_odgovorna_lica` sa agencijskim/firmskim scope-om, ulogom,
  JMBG-om, kontaktima, audit poljima i soft delete podrškom. Nova firma i detalj
  firme sada unose/uređuju primarnog izvršnog direktora i njegov JMBG; IRMS
  automatski popunjava ime kada vrati ulogu direktora. Migracija
  `20260723120000_firma_odgovorna_lica` je primijenjena i dev server restartovan.
- Na M-4 evidenciji dodata akcija `Uplaćeno u cijelosti`: porez i doprinosi se
  automatski preuzimaju iz važećih obračuna izabranog mjeseca, čuvaju kao
  potvrđena uplata i odmah ulaze u Tabelu 1 i pojedinačne M-4 iznose. Datum i
  referenca izvoda ostaju opcioni, a ručni unos je zadržan za izuzetke.
- Implementirana godišnja M-4 evidencija na `/agencija/plate/m4`: kontrolni
  pregled osiguranika i unos potvrđenih mjesečnih uplata odvojenih od
  obračunatih obaveza.
- Dodati su pojedinačni obrazac M-4, Tabela 1 i Tabela 2 na
  `/stampa/plate/m4`. Sva tri dokumenta su renderovana iz stvarnih podataka i
  vizuelno usklađena sa dostavljenim zvaničnim PDF uzorcima; M-4/Tabela 2 su A4
  portret, a Tabela 1 A4 pejzaž.
- Migracija `20260723100000_plate_m4_obrasci` dodaje M-4 kategoriju osnova,
  lični broj i oznaku staža radnika, podešavanja obrasca i potvrđene mjesečne
  uplate. Migracija je primijenjena, Prisma klijent regenerisan i dev server
  restartovan.
- TypeScript, Prisma validacija i `git diff --check` prolaze; lint nema grešaka
  i zadržava tri ranija upozorenja.

## 2026-07-21
- Reorganizovana stranica `/agencija/plate/podesavanja`: početni ekran sada
  prikazuje odvojene izbore `Podešavanje IOPPD šifri` i `Podešavanje
  knjiženja`. Postojećih 108 IOPPD osnova učitava se tek nakon izbora IOPPD
  grupe, a knjiženje za sada otvara jasno označen placeholder za narednu fazu.
- Usklađena aktivna dokumentacija sa stvarnim kodom: ažurirani su status PDV-a,
  parseri i alokacije izvoda, stanje plata i završnog računa, arhitektura i
  otvoreni koraci. Istorijske specifikacije su ostavljene kao specifikacije.
- Ispravljena je nepostojeća referenca za minuli rad i dokumentovano stvarno
  pravilo novca: računanje u centima u aplikaciji uz `Decimal(14, 2)` zapis u
  PostgreSQL-u.
- Provjere: TypeScript i Prisma validacija prolaze; lint nema grešaka i ima tri
  upozorenja. Lokalna baza nije bila dostupna za provjeru statusa migracija.

## 2026-07-20
- Povezan obračun plata sa strukturisanim pravilima osnova iz
  `plate_osnova_pravila` i `plate_osnova_stope` za linearne šifre primanja
  vezane na zvanične IOPPD osnove. Šifre poput `047` i `065` sada računaju
  osnovicu poreza procentom bruto iznosa, porez po stopi iz pravila i prirez po
  opštini, bez doprinosa kada ih pravilo ne definiše. Redovna zarada `001`
  ostaje na postojećem razrednom obračunu poreza.
- Suženo IOPPD razdvajanje poreza na šifru `097` na redovnu zaradu `001`, da
  porez po drugim osnovama kao `047` ostane na njihovoj zvaničnoj šifri.
- Implementiran IOPPD XML download na `/api/plate/ioppd/xml`: koristi aktivnu
  firmu/godinu iz radnog konteksta, sabira sve obrađene obračune istog mjeseca
  i generiše XML šemu `Izvjestaj` / `Ukupno` / `PojedinacniObracun` sa istim
  tagovima kao postojeći generator koji prihvata IRMS portal. Dugme `Download
  XML` na `/agencija/plate/ioppd` sada preuzima fajl.
- Ispravljeno mapiranje šifre primanja `001 - Zarada`: dodata korektivna
  migracija `20260720113000_plate_001_employee_pio_fix`, jer je import
  zvaničnih osnova preskočio PIO doprinos na teret zaposlenog od 10% iz
  tekstualnog pravila “zaključno ... a od ...”. Šifra `001` sada ponovo ima
  uključen PIO zaposlenog, nezaposlenost i fond rada za obračun zarade.
- Popravljen parser za buduće generisanje import migracije šifarnika osnova, da
  ne odbacuje stope koje u tekstu imaju istorijsku stopu i važeću stopu poslije
  formulacije “od”.

## 2026-07-09
- Implementiran IOPPD pregled po mjesecima na `/agencija/plate/ioppd`: jedan
  mjesečni red sabira sve obrađene obračune za taj mjesec, uključujući redovan
  rad, zakup, ugovore o djelu i ostale ugovore. Dodata je print ruta
  `/stampa/plate/ioppd` sa najmanje dvije strane: opšti dio uspravno i posebni
  dio horizontalno; XML download ostaje za naredni korak.
- Ispravljena podjela u platama između kategorije obračuna i algoritamske vrste
  obračuna: forma za novi obračun sada bira kategoriju (`Redovan rad`, `Ugovor o
  djelu`, `Zakup`, `Ostali ugovori`) umjesto ručnog teksta. Numeracija ide po
  kategoriji, redovan rad uključuje samo trenutno zaposlene radnike, a zakup i
  ugovori mogu uključiti aktivna lica koja nisu zaposlena u firmi.
- Dodata migracija `20260719120000_plate_obracun_kategorije`, koja uvodi
  sistemske vrste `NET/GROSS/GROSS2_OTHER_INCOME` i početne šifre primanja `047`
  za ugovore i `065` za zakup. Detaljna poreska pravila za zakup/ugovore ostaju
  za posebnu doradu.
- Dodato brisanje obračuna plata dok nije proknjižen/zaključan. Obračun se
  soft-delete-uje i nestaje iz pregleda, uz audit log.
- Na obračunu plata dodato ručno dodavanje aktivnog radnika koji još nije u tom
  obračunu i izbacivanje radnika iz postojećeg obračuna. Obje akcije vraćaju
  obračun u nacrt i ne brišu ostale radnike ni njihove korekcije.
- Implementirano pravilo minulog rada iz odjeljka 14 dokumenta
  `zadaci/plate/08_Plate_i_Obracun_Zarada_FINAL.md`: obračun koristi
  samo navršene godine staža i progresivne intervale 0,50% / 0,75% / 1,00%.
  Minuli rad se dodaje na osnovnu zaradu prije bruto/neto preračuna, efektivni
  koeficijent se čuva na stavci, a rezultat prikazuje osnovicu i iznos minulog
  rada.
- Doradjeno računanje efektivnih godina staža: ako je ručni unos godina 0,
  sistem računa navršene godine iz datuma zaposlenja do datuma obračuna, a ako
  je minuli rad uključen i efektivne godine su 0, kontrola blokira obračun sa
  jasnom porukom.
- Dodata migracija `20260718110000_plate_minuli_rad_mode`, koja vrste obračuna
  sa minulim radom prebacuje na mod dodavanja minulog rada na osnovicu prije
  bruto/neto preračuna.
- Dodate su akcije odjave i reaktivacije radnika u modulu plata: odjava čuva
  datum i razlog prestanka i prebacuje radnika u neaktivne/bivše, a reaktivacija
  ga vraća među aktivne.
- Dodate su kontrole prije obrade obračuna plata: ekran prikazuje greške i
  upozorenja za radnike/stavke, `Obradi` je onemogućen dok postoje blokirajuće
  greške, a server akcija dodatno odbija obradu sa greškama.
- Doradjen ekran `/agencija/plate`: unos novog radnika otvara se na dugme,
  zaposleni su prikazani kroz tabove aktivni i neaktivni/bivši, tabela prikazuje
  datum zaposlenja, a postojeći radnik se može izmijeniti kroz istu formu uz
  audit log.
- Doradjen tok obračuna plata: nacrt obračuna se prvo priprema sa radnicima i
  mjesečnim stavkama, ekran prikazuje listu radnika lijevo i podešavanja
  izabranog radnika desno, a prije obrade se mogu mijenjati sati, šifra
  primanja, vrsta obračuna, neto/bruto/fiksni dio, koeficijenti i minuli rad.
- Dodato je dodavanje dodatne mjesečne stavke po radniku; izmjena stavke vraća
  obračun u nacrt, a ponovna obrada računa iz pripremljenih stavki bez brisanja
  ručnih korekcija.
- Započet modul Plate: migracija `20260709100000_plate_mvp` uvodi sistemske
  šifarnike IOPPD šifara, vrsta obračuna, poreskih razreda, doprinosa, prireza i
  šifri primanja, te tabele `plate_radnici`, `plate_obracuni`,
  `plate_obracun_radnici` i `plate_obracun_stavke`.
- Dodata stranica `/agencija/plate` za unos i pregled zaposlenih aktivne firme,
  stranica `/agencija/plate/obracun` za kreiranje i obradu redovnog obračuna
  zarade 001, i `/agencija/plate/podesavanja` za pregled početnih šifarnika.
- Dodan `src/lib/payroll.ts`: bruto/neto obračun čita važeće stope i poreske
  razrede iz baze, podržava proporcionalne sate i čuva rezultat po stavci.
- Nakon migracije urađen `npm run prisma:generate`, primijenjen
  `npx prisma migrate deploy`, restartovan dev server i `npx tsc --noEmit`
  prolazi.

## 2026-07-06
- Dodata stranica `/agencija/zavrsni-racun/zakljucna-knjizenja`: priprema
  predlog zaključnog naloga za aktivnu firmu/godinu, zatvara salda klasa 5 i 6
  kontra stavkama, izuzima već postojeće `FINAL_ACCOUNT` naloge iz obračuna i
  dodaje završne stavke 5990/6990. Predlog se čuva kao standardni nacrt naloga
  tipa Završni račun.
- U završnom računu dodate trajne ručne korekcije vrijednosti obrazaca:
  migracija `20260706110000_finansijski_izvjestaj_korekcije` uvodi tabelu
  `finansijski_izvjestaj_korekcije` po agenciji, firmi, poslovnoj godini, tipu
  obrasca, AOP-u i koloni.
- Obračun Bilansa stanja, Bilansa uspjeha i Statističkog aneksa primjenjuje
  ručne korekcije na osnovne redove, a zatim ponovo računa formule, tako da
  zbirne pozicije ostaju automatske. Print rute koriste iste korigovane
  vrijednosti.
- Stranica `/agencija/zavrsni-racun/obrasci` prebačena je na tri taba za
  obrasce, sa edit režimom `Ručne korekcije`, dugmetom `Vrati` za pojedinačno
  polje i jednom stavkom `Podešavanja` sa tabovima za sva tri obrasca.

## 2026-07-05
- Dodata prva implementacija Statističkog aneksa u modulu Završni račun:
  migracija `20260705182000_statisticki_aneks_sablon` dodaje sistemski šablon
  sa 63 pozicije. Obračun prikazuje tekuću i prethodnu godinu, a dodate su
  stranice za podešavanja i print `/stampa/zavrsni-racun/statisticki-aneks`.
- Dodata prva implementacija Bilansa stanja u modulu Završni račun:
  migracija `20260705170000_bilans_stanja_sablon` dodaje sistemski šablon sa
  92 pozicije i dozvoljava naslovne redove bez AOP-a. Obračun prikazuje tekuću
  godinu, prethodnu godinu - krajnje stanje i prethodnu godinu - početno stanje,
  a dodate su stranice za podešavanja i print
  `/stampa/zavrsni-racun/bilans-stanja`.
- Dodata prva implementacija Bilansa uspjeha u modulu Završni račun:
  migracija `20260705133000_finansijski_izvjestaji_sabloni` uvodi šablone
  finansijskih izvještaja i pozicije, sistemski šablon Bilansa uspjeha, a
  `/agencija/zavrsni-racun/obrasci` računa
  tekuću i prethodnu godinu iz POSTED naloga. Dodata su podešavanja konta,
  izuzetaka, formula i znaka po firmi, kao i print ruta
  `/stampa/zavrsni-racun/bilans-uspjeha`.
- Dodato brzo kreiranje partnera direktno iz polja za izbor partnera:
  `PartnerSearchInput` i `JournalPartnerCell` sada imaju `+ Novi partner`,
  otvaraju modal i koriste endpoint `/api/partners/quick-create`. Novi partner
  se odmah selektuje u formi bez odlaska na stranicu partnera.
- Dodate alokacije stavki izvoda na otvorene KIF/KUF račune:
  `bank_statement_line_allocations` veže stavku izvoda sa računom, a čuvanje
  predloga naloga osvježava status plaćanja računa (`UNPAID`,
  `PARTIALLY_PAID`, `PAID`, `OVERPAID`). UI u tabu `Predlog naloga` sada nudi
  otvorene račune istog partnera za zatvaranje.
- Implementiran NLB PDF parser izvoda za čitljivi tabelarni PDF format iz
  `zadaci/nlb`: čita zaglavlje, račun firme, početno/krajnje stanje, ukupan
  priliv/odliv i stavke po koordinatama, uključujući višestranične izvode.
  Provjereni su uzorci `002-008.pdf`; zbir stavki se poklapa sa
  rekapitulacijom izvoda.
- Implementiran Prva banka PDF parser izvoda: čita tabelarni PDF format, broj i
  datum izvoda, račun firme, početno/krajnje stanje, ukupne prilive/odlive i
  višeredne stavke sa pozivom na broj. Ručno je provjereno 6 uzoraka iz
  `zadaci/prva banka` (001, 003, 011, 012, 019, 032): zbir stavki se poklapa sa
  rekapitulacijom izvoda.

## 2026-07-02
- Dodata CKB PDF podrška za module Izvodi: upload prihvata `.pdf`, parser
  preko `pdfjs-dist` čita tekstualne PDF izvode iz `zadaci/ckb`, a ukupan
  priliv i odliv se za CKB uzimaju iz zaglavlja izvoda umjesto zbira stavki.
- Stranica `Parseri banaka` prikazuje `CKB_PDF`; `npx tsc --noEmit` prolazi,
  `npm run lint` prolazi sa starim warning-ima.
- Modul Izvodi proširen za zajednička pravila knjiženja agencije i
  firm-specific override: `bank_posting_rules.firma_id` može biti `NULL`, a
  pravilo čuva `account_code` da isti konto radi kroz različite firme preko
  automatskog povezivanja na `firma_konta`.
- Stranica `Pravila knjiženja` sada prikazuje pravila agencije i firme, ima
  kolonu primjene i link `Ispravi`; izmjena zajedničkog pravila se može sačuvati
  kao pravilo samo za aktivnu firmu.
- Uvoz izvoda sada primjenjuje i zajednička i firm-specific pravila, pri čemu
  pravilo aktivne firme ima prednost. Ručno naučeni žiro računi partnera čuvaju
  se kao zajednički računi agencije kad je moguće, da se isti račun ne duplira
  po firmama.
- Dodato prepoznavanje internih prenosa između sopstvenih bankovnih računa
  firme: ako je kontra račun drugi aktivni račun iste firme, stavka koristi
  podešeni konto banke tog računa prije običnih pravila.
- Primijenjena migracija `20260702110000_bank_posting_rule_scopes`; `npx tsc
  --noEmit` prolazi, `npm run lint` prolazi sa starim warning-ima.

## 2026-07-01
- Ekran izvoda sada ima odvojen detalj režim: kad se otvori izvod, sakrivaju se
  uvoz i veliki spisak, tabovi `Stavke izvoda` / `Predlog naloga` su odmah na
  vrhu sadržaja, a dodato je dugme `Povrat na spisak izvoda`.
- Knjiženje izvoda sada koristi broj izvoda kao broj naloga na vrsti naloga
  podešenoj za bankovni račun. Ako broj izvoda nije numerički ili je taj broj
  već zauzet na istoj vrsti naloga, knjiženje staje sa jasnom porukom.
- Uklonjeno direktno brisanje sa detalja naloga; za proknjižen nalog ostaje samo
  `Vrati u nacrt`. U pregledu nacrta dodate su brze akcije `Proknjiži` i
  `Izbriši`; brisanje nacrta je fizičko i oslobađa broj naloga, uz audit zapis.
- Dodat parser `ERSTE_HTM` za Erste HTML izvode iz `zadaci/erste banka`: upload
  sada prihvata `.htm/.html`, dekodira `windows-1250`, čita račun firme, broj
  izvoda, datum, početno/krajnje stanje, rekapitulaciju i stavke iz
  `<!--ISPIS PROMETA-->` redova. Broj izvoda oblika `002/2026` se za knjiženje
  normalizuje na numerički dio (`002`) da može služiti kao broj naloga.
- Pravila knjiženja izvoda proširena su sa fallback pravila po žiro računu na
  napredna pravila sa uslovima: opis sadrži, šifra plaćanja, poziv na broj i
  prioritet. Parseri sada mogu popuniti `payment_code`, a pregled stavki ga
  prikazuje radi kontrole pravila.

## 2026-06-30
- Na pregledima KIF/KUF dodato brisanje cijele knjige. Backend ga dozvoljava
  samo za otvorenu, rasknjiženu knjigu bez povezanog naloga i bez proknjiženih
  stavki; brisanje je fizičko da se oslobodi redni broj, a audit log bilježi
  obrisanu knjigu.
- Brisanje neproknjiženih KIF/KUF računa prebačeno je sa soft-delete na fizičko
  brisanje pod istim pravilima, da se oslobode redni brojevi.
- Ispravljeno čuvanje predloga naloga izvoda: dropdown sada šalje šifru konta,
  a backend je pretvara u `firma_konta` link. Time se uklanja FK greška kada je
  izabran konto iz globalnog kontnog plana.
- Konto banke pri importu izvoda takođe se bira preko šifre i backend ga
  automatski povezuje na firmu.
- Predlog/knjiženje naloga izvoda ostaje po dogovoru: banka ide zbirno kroz
  ukupan priliv/odliv, a pojedinačne stavke izvoda knjiže se samo na kontra
  konta.
- Implementirane podstranice menija Izvodi umjesto placeholdera: obrada stavki,
  parseri banaka, pravila knjiženja kao kandidati, žiro računi komitenata,
  kartica banke i kontrole.
- Uvoz izvoda proširen na izbor više XML fajlova odjednom. Svaki validan fajl
  pravi poseban izvod, duplikati se preskaču po postojećem ključu
  firma/godina/bankovni račun/broj izvoda, a ručna polja zaglavlja se koriste
  samo kod jednog fajla ili paste teksta.
- Stilizovan izbor fajlova na uvozu izvoda (`Izaberi izvode`) i dodato dugme
  `Proknjiži spremne`, koje knjiži sve `READY` izvode bez ručnog čekiranja.
- KIF SEP/MAPR import više ne traži jedan isti konto prihoda po računu; prihvata
  različite fiksne prihode po PDV stopama iz KIF šeme i knjiženje ostavlja
  postojećoj šemi po poljima.

## 2026-07-04
- Implementiran Lovćen PDF parser izvoda: čita broj/datum izvoda, račun firme,
  početno/krajnje stanje, ukupne prilive/odlive i stavke iz kolonskog PDF
  formata. Kartična plaćanja sa `M02` uvoze se bez žiro računa partnera i sa
  šifrom plaćanja `02`.
- Parser je dodat u redosljed parsera za banku Lovćen i na ekran `Parseri
  banaka`. Ručno je provjereno 8 uzoraka iz `zadaci/Lovcen` (001, 007, 011,
  015, 016, 018, 020, 034): zbir stavki se poklapa sa ukupnim prilivom/odlivom
  iz zaglavlja.

## 2026-07-07
- Dodata arhiva završnih računa: migracija
  `20260707110000_finansijski_izvjestaj_arhiva` uvodi tabelu
  `finansijski_izvjestaj_arhive` sa JSON snapshotom sva tri obrasca za firmu i
  poslovnu godinu.
- Na `/agencija/zavrsni-racun/obrasci` dodato dugme `Snimi`; live obrasci se i
  dalje svaki put preračunavaju iz bruto bilansa i ručnih korekcija, a snimljeni
  završni račun ostaje zamrznut u arhivi.
- Dodate stranice `/agencija/zavrsni-racun/arhiva` i
  `/agencija/zavrsni-racun/arhiva/[id]` za pregled snimljenih završnih računa i
  njihovih arhiviranih obrazaca.

## 2026-07-19
- U modulu Plate dodata baza za šifarnik osnova obračuna iz IOPPD specifikacije:
  migracija `20260719130000_plate_osnove_obracuna` uvodi
  `plate_osnove_obracuna`, `plate_osnova_pravila`, `plate_osnova_stope` i vezu
  `plate_sifre_primanja.osnova_obracuna_id`.
- Seedovana početna pravila za osnove `047` i `065` prema pročitanoj
  specifikaciji: porezna osnovica je 70% bruto, a stopa poreza 15% od
  01.01.2022; doprinosi za te dvije osnove nijesu navedeni u tim redovima.
- `/agencija/plate/podesavanja` proširena je sekcijom `Osnove za obračun` sa
  formom za ažuriranje naziva/opisa/kategorije, perioda važenja, porezne
  osnovice, roka, napomene i stope poreza. Čuvanje ide kroz `manage` pravo za
  plate, blokira zaključanu godinu i upisuje audit log.
- Dodata migracija `20260719133000_plate_osnove_full_import`, generisana iz
  zvaničnog Excel dokumenta u `zadaci/plate`, kojom je importovano svih 108
  stvarnih šifara osnova. Svaki red čuva originalne podatke iz Excela u
  `plate_osnova_pravila.izvorni_podaci`, a strukturisana polja i stope se
  popunjavaju gdje ih je moguće jednoznačno izvesti. Dodata je i cleanup
  migracija `20260719134000_plate_osnove_opis_cleanup`.
- Dodata migracija `20260719135000_plate_sifre_primanja_from_osnove`, koja iz
  svih 108 osnova puni/povezuje `plate_ioppd_sifre` i `plate_sifre_primanja`.
  Forma radnika sada prikazuje dedupliranu listu svih IOPPD šifara, umjesto samo
  početnih šifara `001`, `047` i `065`.

## 2026-06-29
- Implementirana prva MVP osnova modula Izvodi: migracija
  `20260629190000_bank_statements_mvp`, modeli `bank_statements`,
  `bank_statement_lines`, `partner_bank_accounts`, stranica `/agencija/izvodi`
  sa uvozom/paste tekstom, gornjim pregledom izvoda, tabovima `Stavke izvoda` i
  `Predlog naloga`, ručnim podešavanjem konta/partnera i knjiženjem selektovanih
  `READY` izvoda u posebne proknjižene `IZV` naloge.
- Dodat prvi konkretni parser izvoda: NLB XML iz `zadaci/nlb izvodi xml`, sa
  UTF-16 dekodiranjem, čitanjem broja izvoda, datuma, početnog/krajnjeg stanja i
  stavki po `benefit` debit/credit.
- Pročitana finalna specifikacija `zadaci/07_Izvodi_i_Automatsko_Knjizenje_FINAL.md`
  i dokumentacija preusmjerena: modul izvoda ide kao import/preview/povezivanje
  i knjiženje, ne kao paralelni ručni unos koji duplira nalog `IZV`.
- U podmeni Nalozi dodata stranica Kupci / dobavljači: zbirno prikazuje
  otvoreni saldo po partneru za izabrani konto sa obaveznom partner analitikom,
  sa linkom na postojeću analitičku karticu za partnera.
- Na ručnom nalogu i izmjeni nacrta dodat izbor otvorenih stavki: dupli klik na
  “Broj dok.” za izabrani konto/partner otvara modal proknjiženih otvorenih
  faktura i popunjava broj dokumenta, datume i dugovnu/potražnu stranu.
- Na kontnom planu firme dodata vidljiva pretraga direktno iznad kombinovane
  tabele, sa filtriranjem po šifri ili nazivu konta i linkom za čišćenje filtera.
- Na podešavanjima računa dodat uvoz KIF/KUF podešavanja iz druge firme iste
  agencije: vrste knjiga, šeme kontiranja po poljima i šema za uvoz.
- PDV XML izvoz prebačen sa internog snapshot-a na format `PR_PDV_2025` iz
  `zadaci/pdv izvoz.xml`; download fajl se naziva `pdv <firma> <mm>-<godina>.xml`.

## 2026-06-28
- Dodata prva implementacija PDV modula: mjesečni periodi, ulazni/izlazni PDV
  pregledi iz KIF/KUF po datumu knjige, PDV prijava po redovima obrasca,
  ručne korekcije, XML snapshot, podešavanja knjiženja i osnovno zbirno
  knjiženje prijave u nalog.
- PDV prijava prebačena na izgled nalik portalu: lijevo/desno kolone za
  izlazni/ulazni PDV, bez polja razloga korekcije, sa automatskim preračunom
  PDV-a po stopama i zbirnih redova 24-29.
- PDV podešavanja prebačena na šemu knjiženja kao KIF/KUF: za svaku PDV stavku
  bira se smjer D/P i konto.
- PDV šema knjiženja proširena na pravila po aktivnim PDV stopama iz baze:
  izlazni/ulazni PDV po stopama, carinski PDV, paušalni PDV, PDV obaveza i PDV
  kredit; knjiženje koristi KIF/KUF tax lines za razdvajanje po stopama.
- PDV podešavanja sada u dropdownu konta prikazuju cijeli spojeni kontni plan
  (globalni plan + firmine izmjene); izbor globalnog konta se pri čuvanju
  pretvara u firmi konto link.
- Ispravljeno prelivanje KIF/KUF šema u UI-u podešavanja: redovi šeme se sada
  remount-uju po vrsti knjige, pa KIF, KUF virmani, kartica i gotovina ostaju
  odvojene šeme.
- PDV kontrole proširene: upozoravaju na KIF/KUF stavke koje ulaze u period a
  nisu proknjižene, i porede PDV iz evidencije sa glavnom knjigom po kontima iz
  PDV šeme.
- Brisanje naloga povezanog sa PDV prijavom sada vraća prijavu u nacrt i čisti
  `journal_id`; PDV pregled, prijava i arhiva ignorišu obrisane naloge.
- Dodata migracija `20260628150000_pdv_periodi_prijave_podesavanja` za
  `pdv_periodi`, `pdv_prijave`, `pdv_prijava_stavke` i `pdv_podesavanja`.
- Dodata migracija `20260628162000_pdv_podesavanja_smjer` za smjerove D/P u
  podešavanjima PDV knjiženja.
- Dodata migracija `20260628170000_pdv_podesavanja_pravila` za tabelu pravila
  knjiženja PDV prijave.
- Dodat Excel export KIF/KUF pregleda preko `/api/racuni/export/kif` i
  `/api/racuni/export/kuf`, sa backend provjerom `export` prava, aktivnog
  konteksta firme/godine i istim datumskim filterima kao print.
- Uvedena konfigurabilna šema za uvoz (KUF): 5 konta, smjer D/P i partner po
  stavci; carina kao zasebna stavka troška, carinska obaveza na partnera „CARINA”.
- Pretraga partnera prebačena na async (`/api/partners/search`) na stranicama
  naloga (`nalozi/novi`, `nalozi/[id]`) i u filteru analitičkih kartica — više se
  ne učitava svih ~64k partnera. Nove komponente: `JournalPartnerCell`,
  `PartnerFilterSelect`.
- Dodata migracija `20260628120000_komitent_pretraga_indeksi`: `pg_trgm` GIN
  indeks na `komitenti.naziv` + btree na `pib` i `scope`.
- Uspostavljena dokumentaciona struktura: `AGENTS.md`, `CURRENT_STATE.md`,
  `NEXT_STEPS.md`, `SESSION_LOG.md`, `docs/` (sažeci iz `zadaci/`). Dokumenti
  obogaćeni korisnim spec sadržajem iz starog handoff foldera (PDV modul,
  `vat_transaction_type`, izvodi, kontrole bruto bilansa).
- Planer prebačen na tekstualni izvor: `zadaci/planer/*.csv` + `manifest.json`
  su source of truth, Excel se regeneriše skriptom `scripts/planer.mjs`
  (`npm run planer:dump` / `planer:build`). Dodat list `Status 2026-06-28`.

## 2026-06-25
- Handoff stanje zabilježeno (vidi raniji `zadaci/project_status.md`): Moduli
  1, 2, 3 i 6 core funkcionalni; robno, izvodi, plate, PDV prijava i klijentski
  portal nisu implementirani.
## 2026-08-04
- Dodat je kontrolisani tok `fiskalizovani izlazni račun → KIF`: mjesečna KIF
  knjiga prikazuje račune u statusu `Fiscalized/WAITING_KIF`, omogućava grupni
  izbor i preuzima kupca, broj, datume, ukupne iznose i PDV razradu.
- Migracija `20260804100000_fiskalni_racuni_kif_queue` uvodi lokalni izvor
  `fiskalni_izlazni_racuni` i poreske stavke, uz jedinstven Fiscal API ID i
  vezu jedan-na-jedan sa KIF zapisom. Import provjerava scope, prava, zaključanu
  godinu/PDV period, mjesec, aktivne stope i duplikate te upisuje audit.
- Migracija je primijenjena, Prisma klijent regenerisan, `tsc --noEmit` je čist,
  lint nema novih grešaka i razvojni server je restartovan na portu 3000.
## 2026-08-07
- Implementirana prva faza izlaznih faktura: migracija
  `20260807100000_izlazne_fakture_mvp`, zaglavlje i snapshot stavke fakture,
  pregled faktura, otvaranje nacrta i detalj sa brzim tabelarnim unosom.
- Editor povlači važeću cijenu iz šifarnika po prioritetu kupac/magacin/
  akcijska/maloprodajna/veleprodajna, PDV sa artikla, računa rabat i zbir te
  Enterom prelazi u sljedeće polje i dodaje novi red. Server ponavlja sve
  obračune i provjerava tenant, firmu, godinu, prava, artikal i PDV stopu.
- Na fakturi je dodato brzo kreiranje artikla ili usluge bez napuštanja
  dokumenta. Novi zapis ulazi u šifarnik i automatski se bira u stavci; usluga
  je označena da ne prati lager i ne zahtijeva magacin.
- Nacrt namjerno ne mijenja lager, KIF, nalog niti Fiscal API. Dodato je
  završavanje za firme van Summa fiskalizacije: provjera lagera i PDV perioda,
  razduženje po prosječnoj cijeni, nalog fakture i status `WAITING_KIF`.
- Migracija `20260807120000_kif_source_document_posting` dodaje KIF izvor i
  režim knjiženja. Preuzeta faktura dobija `SOURCE_DOCUMENT` i vezu na već
  kreirani nalog, pa je KIF više ne knjiži po svojoj šemi.
- Migracija je primijenjena; Prisma klijent je generisan, TypeScript je čist,
  lint nema novih grešaka, a razvojni server je pokrenut na portu 3000.
## 2026-08-08
- Ispravljeno je knjiženje mješovite KIF knjige: nalog pojedinačno knjižene
  fiskalne fakture više se ne smatra nalogom cijele KIF knjige. Ručni redovi i
  pazar sada kreiraju/dopunjavaju zaseban KIF nalog, bez duplog knjiženja
  automatskih faktura.
- Ispravljeno je razdvajanje POS-a i kancelarijskih izlaznih faktura. POS
  dokumenti više se ne prikazuju niti otvaraju kroz `/agencija/robno/izlazne-fakture`,
  a backend blokira njihovo pojedinačno završavanje kroz taj tok. Gotovina i
  kartica ostaju za zbirni pazar, dok se virman nastavlja iz POS pregleda.
- POS podešavanja sada prijavljuju početni gotovinski depozit po kasi u Test
  okruženju. Čuvaju se iznos, FCDC, okruženje, vrijeme i correlation ID, uz
  audit. Migracija `20260808190000_pos_initial_cash_deposit` je primijenjena,
  Prisma klijent regenerisan, TypeScript je čist i server je restartovan.
- Implementirana prva POS/Kasa faza. Migracija
  `20260808160000_pos_mvp_foundation` dodaje POS kanal postojećem izlaznom
  računu te kase, podešavanja, plaćanja i istoriju fiskalnih pokušaja.
- Dodani su mobile-first `/agencija/pos`, povezivanje KASA-1 sa Fiscal API
  objektom/ENU-om/operatorom, gotovina/kartica/virman, idempotency, pregled i
  štampa. Direktni klijent sa eksplicitnim POS pravom dobija POS-only ulaz.
- TypeScript i lint nemaju novih grešaka; ostaje raniji admin warning.
- Fiskalna štampa je odvojena od računovodstvenog završavanja: uspješna
  fiskalizacija odmah čuva PDV rekapitulaciju, a fiskalizovan dokument više ne
  dobija vodeni žig `NACRT`. Štampa ima i fallback obračun rekapitulacije iz
  stavki za ranije fiskalizovane račune bez sačuvanih poreskih redova.
- Izlazna Summa faktura povezana je sa Fiscal API-jem. Dugme `Fiskalizuj`
  automatski čita okruženje firme, aktivnu poslovnu jedinicu, ENU i operatera,
  koristi stabilan idempotency ključ i šalje u Test ili Production. Čuvaju se
  zvanični broj, IKOF, JIKR i QR URL.
- Nakon uspješnog API odgovora račun se zaključava. Ako knjigovodstvena šema
  još nije podešena, ostaje zasebno dugme `Završi knjiženje`. Kupac bez PIB-a
  šalje se kao neidentifikovan kupac prema Fiscal API ugovoru.
- Dodata A4 portrait HTML/CSS štampa izlazne fakture na
  `/stampa/robno/izlazne-fakture/[id]` i dugme `Štampa` na detalju fakture.
  Dokument prikazuje izdavaoca, kupca, datume, stavke, PDV rekapitulaciju,
  podatke za plaćanje, ukupno i fiskalni status; nacrt ima vodeni žig.
- Migracija `20260808100000_invoice_print_snapshots` dodaje snapshot izdavaoca
  i kupca te zvanični fiskalni broj. QR slika se generiše sa M korekcijom samo
  iz `qr_code_data` koji vrati Fiscal API, uz čitljive IKOF i JIKR vrijednosti.
- Instaliran je `qrcode` za lokalno generisanje QR slike. Migracija je
  primijenjena, Prisma klijent generisan, `tsc --noEmit` je čist, a lint nema
  novih grešaka (ostaje ranije upozorenje u admin akcijama).
## 09.08.2026. — Potpuni POS storno

- Implementiran je puni fiskalni storno sa vezom original–korekcija, razlogom,
  kritičnom potvrdom, retry tokom i audit zapisima.
- Korektivni dokument vraća robu na lager; virman obrće pojedinačno knjiženje,
  a gotovina/kartica ulaze u naknadni inkrementalni POS pazar istog perioda.
- Primijenjene su migracije `20260809200000_pos_full_storno` i
  `20260809203000_pos_incremental_batches`; TypeScript i ESLint su čisti osim
  ranijeg nepovezanog admin upozorenja.

## 2026-08-09 — POS izvještaji i termalna štampa

- Dodat POS izvještaj po periodu i kasi: neto promet, storna, plaćanja, PDV, kase, artikli i dokumenti.
- Storno dokumenti ulaze kao negativne vrijednosti, dok se prodaje i storna broje odvojeno.
- Dodata štampa izvještaja i fiskalnog POS računa za 58/80 mm papir sa QR-om, IKOF/JIKR-om i vezama korektivnih dokumenata.
- A4 faktura je zadržana kao odvojena opcija; TypeScript provjera je čista.

## 2026-08-10 — IRMS browser pomoćnik

- Dodata je Manifest V3 ekstenzija za Chrome/Edge koja se aktivira samo klikom
  na IRMS pretragu, koristi javni portal u korisnikovom browseru i vraća javno
  prikazane podatke u forme firme i partnera.
- Ekstenzija ne automatizuje niti zaobilazi reCAPTCHA provjeru i ne čuva IRMS
  podatke. Bez nje aplikacija zadržava postojeći serverski fallback i ručni unos.
- Dodato je lokalno uputstvo za instalaciju. JavaScript provjere i
  `npx tsc --noEmit` prolaze; ostaje ručni QA nad aktuelnim IRMS DOM-om.

## 2026-08-17 — Dvojezična A4 izlazna faktura

- Postojeća A4 štampa izlazne fakture dopunjena je engleskim prevodima svih
  važnih naslova, kolona, datuma, načina plaćanja, iznosa, PDV rekapitulacije,
  fiskalnog statusa i napomena.
- Poslovni i fiskalni podaci, QR sadržaj, iznosi i logika knjiženja nijesu
  mijenjani; izmjena važi i za POS dokument kada se otvara njegova A4 faktura.

## 2026-08-19 — Povezivanje POS kase i magacina

- POS podešavanja sada imaju vidljiv izbor magacina za svaku kasu; osvježavanje
  fiskalne veze više ne mijenja ručno izabrani magacin.
- Prodaja robe koja prati zalihe prije poziva Fiscal API-ja provjerava da kasa
  ima magacin i, kada je negativan lager blokiran, da postoji dovoljna količina.
- Usluge i artikli bez praćenja zaliha mogu se prodavati bez magacina; kada je
  minus dozvoljen, promet i stanje se i dalje evidentiraju radi izvještaja.

## 2026-08-19 — Maloprodajni i veleprodajni POS magacini

- Magacin je dobio eksplicitni tip `RETAIL` ili `WHOLESALE`; postojeći zapisi
  ostaju maloprodajni, a izbor se uređuje u šifarniku magacina.
- POS kasa koristi cjenovnik povezanog magacina nezavisno od načina plaćanja.
  Maloprodajna cijena sa PDV-om je konačna i osnovica se računa unazad, dok
  veleprodaja polazi od cijene bez PDV-a i dodaje porez.
- Promjena kase prazni lokalnu korpu i učitava samo artikle/cijene tog magacina.
  Time je otklonjeno centovno odstupanje kod artikla 2,10 EUR i većih količina.
- Primijenjena je migracija `20260819120000_magacin_tip_prodaje`, regenerisan je
  Prisma Client i `npx tsc --noEmit` prolazi.

## 2026-08-22 — Zajednički puni POS storno za agenciju i direktni portal

- Postojeći puni POS storno izdvojen je u tenant-aware serverski servis koji
  koriste i agencijski POS i direktni fiskalni portal; fiskalna logika se više
  ne implementira posebno po interfejsu.
- Direktni portal prikazuje dugme `Storniraj račun` samo za podoban
  fiskalizovani POS račun i zahtijeva razlog i kritičnu potvrdu. Direktni tok je
  `FISCAL_ONLY`, pa ne kreira KIF ni nalog, dok agencijski tok zadržava postojeću
  računovodstvenu obradu i povrat robe na lager.
- Dodata je zaštita fiskalnog okruženja, stabilan idempotency ključ i lokalna
  reconciliation oznaka ako je remote storno potvrđen prije lokalne greške.
  TypeScript je čist, svih 9 portal testova prolazi, a lint nema grešaka (četiri
  ranija upozorenja ostaju).

## 2026-08-23 — Usklađen fiskalizacioni status sa implementacijom

- Pročitani su svi Markdown fajlovi u `zadaci/fiskalizacija` i zastarjele
  tvrdnje su provjerene prema stvarnim rutama, servisima, Prisma migracijama i
  testovima u projektu.
- Dokumentacija sada tačno navodi implementirani direktni `/portal`,
  administratorski fiskalni UI, povezivanje fiskalnog klijenta sa agencijom,
  uslovni ulaz sa klijentskog dashboarda, A4/termalnu štampu i puni storno.
- Live PU/E2E, cross-tenant/IDOR i stvarni printer QA, e-mail, offline tok,
  djelimične korekcije, POS Agent i produkcijski depozit nijesu označeni
  završenim bez dokaza.
- `npm run test:portal` prolazi 9/9, `npx tsc --noEmit` je čist nakon regeneracije
  Prisma klijenta i instalacije zaključanih zavisnosti, lint nema grešaka uz
  četiri ranija upozorenja, a Excel planer je regenerisan iz CSV izvora.

## 2026-08-23 — Pojedinačni period i sati radnika u obračunu plata

- Obračunska stavka radnika dobila je uređivanje datuma od/do unutar mjeseca i
  stvarnog trajanja zaposlenja, automatski prijedlog sati prema radnim danima i
  mjesečnom fondu te ručni override sa jasnim odstupanjem i vraćanjem na auto.
- Priprema redovnog obračuna više ne zavisi samo od trenutnog statusa
  `zaposlen`, nego uključuje svakog radnika čiji se datum zaposlenja/prestanka
  preklapa sa obračunskim mjesecom, uključujući rad od samo nekoliko dana.
- Backend ponovo računa automatske sate, odbija period van dozvoljenih granica
  i u audit upisuje period, automatske/efektivne sate i oznaku ručne izmjene.
  `npm run test:payroll` prolazi 5/5, `npx tsc --noEmit` i ESLint su čisti;
  browser QA je potvrdio ručni unos i vraćanje na automatske sate bez slanja
  postojeće forme.

## 2026-08-23 — Sklopivi glavni agencijski meni

- Agencijski lijevi meni na desktopu može da se sklopi na 76 px, pri čemu
  ostaju ikonice sa nazivom na hover/fokus, aktivna stavka i dostupna odjava.
- Izbor otvorenog/sklopljenog stanja čuva se lokalno u pregledniku i važi pri
  prelasku između svih agencijskih modula. Sadržaj automatski koristi oslobođenu
  širinu.
- Na širini do 640 px meni je bočni panel sa backdropom, zaključavanjem skrola i
  zatvaranjem dugmetom, klikom van panela, izborom rute ili tipkom Escape.
- Uklonjen je slučajni okvir oko tekstualnih naziva stavki, a privremeni Unicode
  znakovi zamijenjeni su ujednačenim linijskim SVG ikonama sa suptilnom
  pozadinom. Browser QA je potvrđen u otvorenom i sklopljenom stanju.
- `npx tsc --noEmit`, ESLint i `git diff --check` prolaze. Završni vizuelni QA
  je završen u aktivnoj prijavljenoj browser sesiji.

## 2026-08-25 — Operativne stavke na početnom dashboardu

- Uklonjena je tabela zadnjih audit aktivnosti sa `/agencija`; audit podaci i
  postojeći posebni ekran aktivnosti nijesu brisani niti mijenjani.
- Dashboard za aktivnu firmu/godinu sada broji i prikazuje najnovije `DRAFT`
  naloge, kalkulacije `WAITING_KUF` bez KUF zapisa i podobne izlazne račune
  `WAITING_KIF` bez KIF zapisa.
- Kartice vode na nacrte i odgovarajuće KIF/KUF tokove, a redovi direktno na
  izvorni dokument. Svaki upit provjerava tenant scope, dodjelu firme i pravo
  pregleda modula; bez konteksta ili prava prikazuje se jasno prazno stanje.
- Browser QA je potvrđen na firmi SUMMA SUMMARUM za 2026. godinu, bez grešaka
  aplikacije. `npx tsc --noEmit`, ESLint i `git diff --check` prolaze.

## 2026-08-30 — Lager lista i kartica artikla

- Implementirana je zajednička lager lista za `Robno / Zalihe` i centralne
  `Izvještaje`, bez dupliranja upita ili računice. Prikazuje stanje po magacinu
  i artiklu, vrijednosti zaliha i filtere po pretrazi, magacinu, grupi i znaku
  količine.
- Kartica artikla prikazuje početno stanje prije izabranog perioda, hronološke
  ulaze/izlaze, nabavne cijene i vrijednosti te tekuću količinu i vrijednost.
  Dokumenti vode na kalkulaciju, izlaznu fakturu ili POS štampu.
- Oba izvještaja koriste aktivnu agenciju, firmu i poslovnu godinu te backend
  pravo `robno/view`. Nije bila potrebna migracija baze. `npx tsc --noEmit` i
  ESLint prolaze bez grešaka; četiri ranija lint upozorenja ostaju. Live provjera
  podataka nije završena jer lokalna PostgreSQL baza na portu 5432 nije dostupna.

## 2026-08-30 — Centralni izvještaji za kartice, PDV i plate

- Završene su centralne rute za kartice konta i partnera ponovnom upotrebom
  postojeće analitičke kartice glavne knjige. Kartica konta prikazuje i
  sintetička konta sa POSTED prometom, a partnerski prikaz ostaje ograničen na
  analitička konta i partnera.
- Centralni PDV izvještaj koristi postojeći pregled mjesečnih PDV perioda, dok
  centralni pregled plata vodi na postojeće obračune, M-4, OPP-ND i IOPPD.
  Filteri kartica zadržavaju URL centralnog izvještaja.
- Nije bila potrebna migracija baze. `npx tsc --noEmit`, ESLint i
  `git diff --check` prolaze; ESLint i dalje prijavljuje četiri ranija
  upozorenja. Dev server već radi na portu 3000, a live provjera stvarnih
  podataka ostaje ograničena dok lokalna PostgreSQL baza na portu 5432 nije
  dostupna.

## 2026-08-30 — Master-detail kartica konta

- Centralna `/agencija/izvjestaji/kartice-konta` više ne bira konto iz padajućeg
  menija. Lijevo prikazuje pretraživ spisak brojeva i naziva konta, označava
  aktivno konto i jednim klikom otvara njegovu karticu desno.
- Podrazumijevano se prikazuju samo konta sa `POSTED` prometom u aktivnoj
  poslovnoj godini, uz izbor `Prikaži sva` za sva aktivna konta firme. Pretraga,
  partner, period, režim liste i izabrano konto ostaju u URL-u.
- Desktop koristi sticky lijevi panel i skrolabilan spisak. Na telefonu se prvo
  bira konto, zatim se prikazuje detalj sa dugmetom za povratak. Partnerska i
  izvorna kombinovana analitička kartica nijesu promijenile svoj način izbora.
- Nije bila potrebna migracija. Ruta i izbor konta potvrđeni su sa HTTP 200 na
  aktivnom dev serveru; `npx tsc --noEmit`, ESLint i `git diff --check` prolaze,
  uz četiri ranija lint upozorenja.

## 2026-08-31 — Ispravka štampe bruto bilansa

- Otklonjen je uzrok sabijanja posljednje kolone: bruto bilans je koristio
  sedmokolonsku CSS raspodjelu Bilansa stanja iako ima osam kolona, pa je
  koloni `Saldo potražuje` ostajao približno 1% širine.
- Bruto bilans sada koristi zasebnu tabelu i `colgroup`: konto 8%, naziv 26% i
  šest novčanih kolona po 11%. Brojevi su neprelomivi i poravnati tabularno,
  dok se naziv konta može prelomiti na granici riječi.
- Štampa eksplicitno koristi A4 landscape sa marginom 10 mm, ponavlja zaglavlje
  tabele i ne cijepa red preko stranice. Bilans stanja nije mijenjan.
- Ruta `/stampa/bruto-bilans` kompajlira se i vraća HTTP 200; TypeScript,
  ESLint i `git diff --check` prolaze uz četiri ranija lint
  upozorenja. Automatizovani screenshot nije završen zbog neusklađene lokalne
  verzije browser plugina.

## 2026-08-31 — Štampa kartice konta

- Na centralnoj kartici konta dodato je dugme `Štampa kartice` koje u novom
  tabu otvara čistu `/stampa/kartica-konta` stranicu i prenosi izabrani konto,
  partnera i period.
- A4 landscape obrazac prikazuje firmu, PIB, godinu, konto i partnera, početni
  saldo prije perioda, promet duguje/potražuje, hronološke stavke sa tekućim
  saldom i završni zbir. Zaglavlje tabele se ponavlja, a iznosi se ne lome.
- Print ruta provjerava prijavu, agenciju, dodjelu firme, poslovnu godinu,
  pripadnost konta i scope partnera; u podatke ulaze samo `POSTED` nalozi.
- Migracija baze nije bila potrebna. Ruta se kompajlira i vraća HTTP 200 u
  prijavljenoj sesiji; `npx tsc --noEmit` i ESLint prolaze bez grešaka, uz četiri
  ranija lint upozorenja. Vizuelna automatizacija nije bila dostupna zbog
  neusklađene lokalne verzije Chrome plugina.

## 2026-08-31 — Kontrole završnog računa

- Placeholder `/agencija/zavrsni-racun/kontrole` zamijenjen je funkcionalnim
  read-only kontrolnim centrom za aktivnu firmu i poslovnu godinu. Ruta koristi
  `zavrsni_racun/view`, tenant scope i dodjelu firme.
- Glavna knjiga provjerava balans svakog POSTED naloga, prazne naloge, obaveznu
  partner analitiku, datume van godine, nacrte i početno stanje. Pomoćne
  evidencije obuhvataju neproknjižene KIF/KUF račune, dokumente koji čekaju
  knjigu, izvode, plate i PDV periode.
- Završne kontrole provjeravaju sva tri šablona, konta 5990/6990, preostale
  salde klasa 5/6 mimo rezultatskih konta, završne naloge, ručne korekcije i
  arhivu. Posebno se prikazuje potpunost matičnih podataka i status godine.
- Dodate su blokirajuće kontrole prirode konta: svako konto klase 5 mora imati
  dugovni ili nulti saldo, a svako konto klase 6 potražni ili nulti saldo.
  Izvorna konta ulaznog i izlaznog PDV-a iz aktivnih KIF/KUF šema i šeme PDV
  prijave (uključujući carinski i paušalni PDV, ali ne PDV obavezu/kredit) moraju
  imati saldo 0,00. Svako odstupanje ima direktan link na karticu konta.
- Svaka greška ili upozorenje ima direktan link na ekran za razrješenje, uz
  ukupni status i brojače. Stranica ne mijenja podatke niti automatski zaključava
  godinu. Nije bila potrebna migracija baze; prijavljena ruta vraća HTTP 200 i
  `npx tsc --noEmit` prolazi.

## 2026-08-31 — Objedinjavanje serije i handoff dokumentacije

- `CURRENT_STATE.md`, `NEXT_STEPS.md`, arhitektura, računovodstvena
  dokumentacija, fiskalni dokumentacioni paket i planer usklađeni su sa svim
  funkcionalnostima završenim od 23. do 31.08.2026. Uklonjene su zastarjele
  reference na stari deploy cilj i kontradiktorne oznake HTTPS/backup statusa.
- Objedinjena serija obuhvata period i sate radnika, sklopivi meni, operativni
  dashboard, lager listu i karticu artikla, centralne izvještaje, master-detail i
  štampu kartice konta, ispravku štampe bruto bilansa te kontrole završnog
  računa sa pravilima PDV konta i klasa 5/6.
- Završne provjere: `npx tsc --noEmit`, `npm run test:payroll` 5/5,
  `npm run test:portal` 9/9, `npx prisma validate` i `git diff --check` prolaze.
  ESLint nema grešaka; ostaju četiri ranija upozorenja. Prisma šema i migracije
  nijesu mijenjane u ovoj seriji, a build nije pokretan dok dev server radi.

## 2026-09-02 — Poslovne jedinice u nalozima i robnom

- Placeholder je zamijenjen firm-specific šifarnikom poslovnih jedinica sa
  unosom, izmjenom, aktivacijom/deaktivacijom, backend pravima i auditom.
- Magacin se opciono vezuje za jedinicu. Domaća i MAPR kalkulacija pamte
  jedinicu iz magacina, a automatski `CALCULATION` nalog je nasljeđuje; ručni
  nalog ima direktan izbor jedinice u zaglavlju.
- Bruto bilans i kartice konta/partnera, uključujući štampu bruto bilansa i
  kartice konta, filtriraju proknjiženi promet po poslovnoj jedinici ili po
  nalozima bez jedinice.
- Ručna migracija `20260902120000_poslovne_jedinice` je primijenjena, Prisma
  klijent regenerisan i dev server restartovan. Company-purge je usklađen i
  pokriva svih 55 tabela sa direktnim `firma_id`. TypeScript je čist; ESLint
  nema grešaka i prijavljuje četiri ranija upozorenja.

## 2026-09-02 — Poslovne jedinice kroz dokumente i izvještaje

- Poslovna jedinica je dodata na KIF/KUF zapise, izlazne/POS račune, izvode,
  obračune plata i stavke naloga. Izlazni/POS račun je preuzima iz magacina;
  automatska i ručna knjiženja je prenose na stavke naloga.
- Ručni KIF/KUF, pazar, izvod i obračun plate imaju opcioni izbor jedinice. POS
  zbir se pravi odvojeno po jedinici, a KIF/KUF nalog može sadržati stavke iz
  više jedinica.
- Dodat je izvještaj rezultata po jedinicama (klasa 6 minus klasa 5) i kontrola
  proknjiženih stavki bez jedinice na kontima koja koriste radnu jedinicu.
- Primijenjena je migracija `20260902143000_poslovne_jedinice_dokumenti`,
  regenerisan Prisma klijent i restartovan dev server. TypeScript i ESLint su
  bez grešaka (ostaju četiri ranija upozorenja); company-purge pokriva 55/55
  direktnih tabela firme.

## 2026-09-02 — Uslovni prikaz poslovnih jedinica

- Izbor poslovne jedinice je sakriven na ručnom nalogu, KIF/KUF unosu, pazaru,
  uvozu izvoda, obračunu plata, POS zbiru i magacinu kada firma nema aktivnih
  poslovnih jedinica.
- Filter se ne prikazuje ni na bruto bilansu i analitičkim karticama kada nema
  dostupnih jedinica. Detalj i štampa ne prikazuju praznu organizacionu oznaku,
  dok istorijski zapis sa stvarno dodijeljenom jedinicom ostaje vidljiv.
- Backend veze i postojeći podaci nijesu mijenjani; migracija nije bila potrebna.

## 2026-09-02 — Kartice konta pod Nalozima

- `/agencija/nalozi/analiticke-kartice` više ne otvara stari kombinovani ekran
  sa padajućim izborom konta, već isti master-detail prikaz kao
  `/agencija/izvjestaji/kartice-konta`.
- Ruta zadržava sopstvenu adresu tokom pretrage, izbora konta i filtriranja;
  dostupni su isti spisak konta, filteri proknjiženog prometa i štampa kartice.
- Stavka menija pod Nalozima preimenovana je u `Kartice konta`. Migracija baze
  nije bila potrebna.

## 2026-09-03 — Prenos robe između magacina

- Placeholderi `Robno / Promet robe` i `Prenos robe` zamijenjeni su pregledom
  sekcije, listom prenosa, unosom zaglavlja i stavki, detaljem i čistom A4
  landscape štampom. Nacrt se može mijenjati i soft-deleteovati bez uticaja na
  lager.
- Knjiženje je atomarno: kontroliše prava, tenant scope, godinu, magacine,
  količine, negativni lager, prosječnu nabavnu cijenu i konta; zatim pravi OUT
  i IN promet, ažurira oba stanja i kreira izbalansiran DRAFT nalog tipa
  `WAREHOUSE_TRANSFER`. Obje poslovne jedinice ostaju sačuvane na dokumentu i
  odgovarajućim stavkama naloga.
- Dodata je firm-specific šema konta prenosa pod `Robno / Podešavanja`, linkovi
  sa kartice artikla, ručna migracija `20260903100000_prenosi_robe` i
  usklađivanje company-purge toka. Migracija je primijenjena, Prisma klijent
  regenerisan i dev server restartovan.
- `npm run test:inventory-transfer` prolazi 3/3, `npx tsc --noEmit` i ESLint su
  bez grešaka (ostaju četiri ranija upozorenja), a company-purge provjera
  pokriva svih 56 tabela sa direktnim `firma_id`.

## 2026-09-03 — Popis robe, višak i manjak

- Implementiran je kompletan tok `/agencija/robno/popis`: otvaranje popisa po
  magacinu, snimak knjigovodstvenog stanja, unos stvarnih količina, grupno
  prepisivanje praznih stavki, osvježavanje snimka, lista, detalj i A4 štampa.
- Knjiženje zaključava dokument i lager, odbija zastarjeli snimak, višak vodi
  kao ulaz, manjak kao izlaz i koriguje količinu, nabavnu/maloprodajnu
  vrijednost, RUC i ukalkulisani PDV. Popis bez razlika zaključuje se bez
  prometa.
- Dodata je firm-specific šema četiri konta i `DRAFT` nalog `STOCK_COUNT`;
  prihod od viška je klasa 6, a trošak manjka klasa 5. Kartica artikla vodi na
  izvorni popis, a sve bitne akcije su tenant-scoped i auditovane.
- Ručna migracija `20260903120000_popisi_robe` je primijenjena, Prisma klijent
  regenerisan i dev server restartovan. `npm run test:inventory-count` prolazi
  4/4, `npx tsc --noEmit` i ESLint su bez grešaka uz četiri ranija upozorenja,
  a company-purge pokriva svih 57 tabela sa direktnim `firma_id`.

## 2026-09-03 — Otpis robe

- Implementiran je kompletan tok `/agencija/robno/otpis`: lista i filteri,
  otvaranje nacrta po magacinu, razlog i opis, dodavanje/izmjena stavki,
  procijenjena nabavna cijena kao rezervna vrijednost, detalj i A4 štampa.
- Knjiženje atomarno provjerava lager i pravilo dozvoljenog minusa, koristi
  prosječnu ili rezervnu nabavnu cijenu, razdužuje količinu, nabavnu i
  maloprodajnu vrijednost, RUC i ukalkulisani PDV te upisuje povezani
  `WRITE_OFF` izlaz na karticu artikla.
- Dodata je firm-specific šema koja zadužuje trošak klase 5 i odobrava zalihe,
  te kreira izbalansiran `DRAFT` nalog sa poslovnom jedinicom magacina. Sve
  bitne akcije provjeravaju tenant scope, prava i zaključanu godinu i upisuju
  audit log.
- Ručna migracija `20260903140000_otpisi_robe` je primijenjena, Prisma klijent
  regenerisan i dev server restartovan. `npm run test:inventory-write-off`
  prolazi 4/4, `npx tsc --noEmit` i ESLint su bez grešaka uz četiri ranija
  upozorenja, a company-purge pokriva svih 58 tabela sa direktnim `firma_id`.

## 2026-09-03 — Nivelacija cijena

- Implementiran je kompletan tok `/agencija/robno/nivelacija`: lista i filteri,
  nacrt po maloprodajnom magacinu, stavke sa starom i novom MPC, detalj,
  osvježavanje početnog snimka i A4 štampa.
- Obračun ne mijenja količinu, prosječnu nabavnu cijenu ni nabavnu vrijednost.
  Iz nove MPC i PDV stope računa novu maloprodajnu vrijednost, RUC i
  ukalkulisani PDV te njihove potpisane promjene. Knjiženje odbija promijenjen
  ili neusklađen lager.
- Posebna firm-specific šema koristi konta robe u maloprodaji, razlike u cijeni
  i ukalkulisanog PDV-a. Povećanje koristi D/P/P, smanjenje automatski obrće
  smjerove; mješoviti dokument ostaje izbalansiran. Kreira se `DRAFT` nalog
  `PRICE_ADJUSTMENT`, ažurira magacinski cjenovnik i dodaje povezani promet na
  karticu artikla.
- Ručna migracija `20260903160000_nivelacije_cijena` je primijenjena, Prisma
  klijent regenerisan i dev server restartovan. Test obračuna prolazi 4/4,
  TypeScript i ESLint su bez novih grešaka/upozorenja, a company-purge pokriva
  svih 59 tabela sa direktnim `firma_id`.

## 2026-09-03 — Redirecti više ne izlaze na localhost

- Otklonjen je produkcijski problem pri izboru firme: ruta konteksta je
  sastavljala apsolutni redirect iz internog reverse-proxy URL-a
  `localhost:3004`. Agencijski i direktni portalski kontekst sada vraćaju
  provjeren relativni `Location`, pa browser ostaje na javnom domenu.
- Centralizovano je sastavljanje javnih URL-ova za pozivnice i fiskalna
  obavještenja. U produkciji se loopback `APP_URL` više ne može poslati
  korisniku; `.env.example` dokumentuje ispravan javni domen.
- Pregledan je cijeli `src` za localhost browser navigaciju. Preostale lokalne
  adrese pripadaju razvoju ili internom Fiscal API klijentu. TypeScript je čist,
  ESLint nema grešaka uz ista četiri ranija upozorenja, regresioni test prolazi
  3/3, a simulacija reverse proxy-ja vraća `location: /?greska=sesija` umjesto
  apsolutnog localhost URL-a.

## 2026-09-04 — Bruto bilans u centralnim Izvještajima

- Ruta `/agencija/izvjestaji` više nije placeholder nego koristi postojeću
  serversku komponentu Bruto bilansa iz Naloga, bez dupliranja obračuna.
- Centralni prikaz zadržava sve filtere, nivoe zbira, poslovne jedinice i A4
  štampu. Klik na konto vodi na `/agencija/izvjestaji/kartice-konta` uz prenesen
  period i poslovnu jedinicu; prikaz u Nalozima i dalje vodi na svoju analitiku.
- Nije mijenjana baza. `npx tsc --noEmit`, ESLint i `git diff --check` prolaze;
  ostaju četiri ranija lint upozorenja izvan ove izmjene.

## 2026-09-04 — Jedinstvena matrica prava i meni po modulima

- Uklonjen je paralelni legacy sistem `moze_da_gleda/unosi/mijenja/brise` iz
  `korisnik_firma`; `KorisnikPravo` je sada jedini izvor dozvola po firmi,
  modulu i akciji. Poseban backfill prenosi stara prava samo za dodjele na
  kojima matrica nikada nije podešena, pa ne može ponovo uključiti pravo koje je
  administrator u matrici namjerno ostavio isključeno.
- Glavni agencijski meni za radnika koristi `view` pravo aktivne firme. KIF/KUF
  se prikazuje ako postoji pregled makar jedne knjige. Radnik firmu bira među
  dodijeljenim firmama u gornjoj traci, ali su stavke Firme, Korisnici i prava i
  Podešavanja dostupne isključivo adminu agencije.
- Matrica je proširena akcijom `cancel` za stvarno storniranje u POS/fiskalnim
  tokovima. Ručni nalozi sada na backendu provjeravaju create/update/post/delete,
  uključujući vraćanje u nacrt, a UI skriva nedozvoljene komande.
- Administrativne kartice Podešavanja uklonjene su iz podmenija radnika u
  KIF/KUF, PDV, Robnom, POS-u, Izvodima, Platama i Završnom računu. Iste rute i
  njihove akcije čuvanja šema/konta imaju server-side `admin_agencije` zaštitu,
  dok operativni unos, pregled, izmjena, brisanje i knjiženje ostaju pod matricom.
- Primijenjene su migracije `20260904165000_backfill_legacy_company_permissions`
  i `20260904170000_remove_legacy_company_permissions`, regenerisan Prisma
  klijent i restartovan dev server. TypeScript, permission/navigation testovi,
  portal testovi i company-purge provjera prolaze; ESLint nema grešaka i zadržava
  četiri ranija upozorenja.

## 2026-09-04 — Statistika aktivnosti radnika

- Implementirana je postojeća ruta `/agencija/aktivnosti`; nije dodavana nova
  stavka glavnog menija. Stranica koristi već postojeće agregirane događaje iz
  `aktivnost_dogadjaji` i prikazuje samo stvarno auditirane poslovne akcije.
- Dodati su brzi periodi i filteri od–do, radnik, firma, modul i akcija, zbirne
  kartice, tabela učinka po radniku, dnevni grafikon, presjek po modulima i
  hronologija posljednjih 100 događaja. Filter radnika i stvarni lokalni podaci
  provjereni su u browseru.
- Ruta i dashboard kartica dostupne su samo `admin_agencije`; duplirana mrtva
  stavka iz podmenija Korisnici je uklonjena. TypeScript, ESLint, navigacioni
  testovi i `git diff --check` prolaze uz četiri ranija lint upozorenja.

## 2026-09-06 — Sigurnosni audit matrice prava

- Dopunjene su obavezne backend provjere prava na KIF/KUF pregledima, importu i
  neproknjiženim dokumentima, svim ekranima i akcijama izvoda, platama, POS
  obradi i stornu, završavanju/fiskalizaciji izlaznih računa, centralnim
  izvještajima, pomoćnim pretragama/API rutama i legacy bilansu.
- Operativne akcije više ne koriste široko `manage` pravo: plate razlikuju
  create/update/delete/post, POS obrada i ponovni pokušaj koriste `post`, storno
  koristi `cancel`, a završavanje izlazne fakture koristi `post`. Administrativna
  pravila knjiženja izvoda ostaju pod `izvodi:manage`.
- Sve poslovne print rute provjeravaju pripadnost firmi i odgovarajuća prava;
  štampa traži i `view` i `export`. Centralni izvještaji traže `izvjestaji:view`
  zajedno sa pravom izvornog modula kada kombinuju podatke glavne knjige.
- Podmeni KIF/KUF sada odvaja ulazna i izlazna prava, a import se prikazuje samo
  uz pravo unosa najmanje jedne knjige. Pravila izvoda nijesu vidljiva bez
  administracije modula.
- `npx tsc --noEmit`, svih osam postojećih test paketa i `git diff --check`
  prolaze. ESLint nema grešaka i zadržava četiri ranija upozorenja. Runtime test
  sa stvarnim radnikom potvrdio je zabranu KUF-a, admin podešavanja i print ruta
  bez odgovarajućeg prava.

## 2026-09-17 — Izvještaj vrijednosti zaliha

- Implementirana je ruta `/agencija/robno/vrijednost-zaliha` nad aktuelnim
  `stanja_zaliha` aktivne firme i poslovne godine, uz postojeću backend provjeru
  `robno:view` prava i izolaciju agencije/firme.
- Dodati su filteri po poslovnoj jedinici, magacinu, grupi, artiklu i stanju,
  zbirne kartice, presjeci vrijednosti po magacinu i grupi te detaljna tabela sa
  količinom, prosječnom nabavnom cijenom i linkom na karticu artikla.
- Posebno su prikazane nabavna i maloprodajna vrijednost, razlika u cijeni i
  ukalkulisani PDV. Količine različitih jedinica mjere nijesu sabirane.
- Raspored je dodatno zbijen i ograničen na širinu sadržaja: zbirne kartice i
  filteri su responzivni, a zbirne i detaljna tabela staju u panel. Naslovi
  detaljnih kolona se prelamaju bez horizontalnog skrola cijele tabele.
- Nije mijenjana baza. TypeScript, ESLint i `git diff --check` prolaze; ostaju
  četiri ranija lint upozorenja izvan ove izmjene.

## 2026-09-18 — vrste naloga u centralnim podešavanjima

- Ruta `/agencija/podesavanja/vrste-naloga` povezana je na postojeći ekran za
  vrste naloga. Kreiranje ostaje na ruti sa koje je forma otvorena, uz strogo
  dozvoljen povrat samo na postojeći ekran u Nalozima ili Podešavanjima.

## 2026-09-18 — podrazumijevana konta i izvještaji partnera

- Uklonjen je stari blok deset opštih podrazumijevanih konta iz Kontnog plana
  firme. Nova admin-only stranica u Podešavanjima čuva samo konta kupaca, ino
  kupaca, dobavljača i ino dobavljača, uz tačan brojač četiri svrhe.
- Dodati su centralni izvještaji Kupci i Dobavljači iz `POSTED` stavki glavne
  knjige. Tabovi odvajaju domaće, ino i sve partnere, filter pretražuje naziv,
  PIB ili ino poreski broj, period se filtrira datumima, a red partnera otvara
  postojeću karticu.
- Ova četiri konta služe samo kao filter izvještaja; detaljne šeme KIF/KUF,
  PDV-a, izvoda, robnog i plata nijesu mijenjane. Nije potrebna migracija baze.
- `npx tsc --noEmit` i ESLint prolaze; ESLint zadržava četiri ranija upozorenja.

## 2026-09-21 — centralni email pošiljalac i Reply-To agencije

- Implementirana je admin-only ruta `/agencija/podesavanja/email` za jednu
  Reply-To adresu po agenciji, sa backend validacijom, auditom i probnim
  slanjem.
- Email servis uvijek koristi `Summa Summarum <admin@summasummarum.me>` kao
  pošiljaoca. Pozivnice koje kreira administrator agencije koriste podešenu
  adresu agencije kao `Reply-To`; agencijske lozinke se ne čuvaju.
- Dodata i lokalno primijenjena migracija
  `20260921120000_agency_email_reply_to`; Prisma klijent je regenerisan.
- TypeScript i ESLint prolaze; ESLint zadržava četiri ranija upozorenja.

## 2026-09-22 — dokumenti obračuna plata

- Na detalju obračuna dodata je zajednička sekcija za rekapitulaciju,
  pojedinačne i zbirne platne liste, virmane i postojeći mjesečni IOPPD.
- Dodate su čiste A4 HTML/CSS štampe platnih lista i rekapitulacije. Obračunati
  i revidirani dokumenti imaju oznaku `NACRT`, a proknjiženi/zaključani su finalni.
- Pregled naloga za plaćanje pravi neto naloge po radniku, zbirni nalog poreza,
  PIO, nezaposlenosti i Fonda rada na `820-30000-74`, te poseban prirez po
  opštinskom šifarniku. Sindikat i Privredna komora imaju zasebne zbirne naloge;
  njihovi nepoznati računi ostaju označeni za dopunu umjesto nagađanja podataka.
- Sve nove rute provjeravaju aktivnu agenciju, firmu, godinu i prava
  `plate/view` + `plate/export`. TypeScript i ESLint prolaze; ESLint zadržava
  četiri ranija upozorenja.
- Štampa virmana je zatim usklađena sa `zadaci/plate/virmani.pdf`: A4 je bez
  nacrtanih okvira, sadrži po tri obrasca i koristi izmjerene pozicije polja.
  Gornja/lijeva margina i vertikalni razmak mogu se korigovati prije štampe, a
  vrijednosti se pamte lokalno za konkretni browser i štampač.
- Pregled virmana sada prikazuje modele, pozive na broj, šifre, račune, datum i
  oba reda nalogodavca/primaoca. Dodati su dokumentovani računi Komore
  `520-939100-43` i sindikata `510-105-16`, zbirni porez i doprinosi ostaju na
  `820-30000-74`, a neto nalozi koriste šifru `151`.
- Poziv na broj zaduženja zbirnih virmana koristi format
  `MM/GGGG    broj radnika`; posljednji broj je broj radnika u obračunu, a ne
  redni broj obračuna.
- Široka tabela pregleda virmana zamijenjena je kompaktnim karticama bez
  horizontalnog skrola. Sva polja koja ulaze u štampu mogu se korigovati prije
  otvaranja štampe; korekcije se čuvaju samo lokalno u browseru po obračunu i ne
  mijenjaju podatke obračuna u bazi.
- Štampa učitava lokalno korigovane podatke i ponovo provjerava obavezna polja,
  pa nalog dopunjen na pregledu odmah postaje spreman za štampu. Dodata je akcija
  za vraćanje izvornih podataka obračuna.
- Kartice pripreme virmana su vizuelno presložene prema referentnom
  `zadaci/plate/pojedinacni virman.png`: lijeva strana prati nalogodavca, svrhu
  i primaoca, a desna račune, modele, pozive na broj, iznos, šifru i datum.

### 2026-09-26 — istek vremena pri pregledu mailova
- Reprodukovan rok od 30 s pri skeniranju cijelog INBOX-a u Next dev procesu; direktni IMAP test potvrđuje ispravan folder i dvije poruke.
- ImapFlow ostaje van Next serverskog bundla; BODYSTRUCTURE se učitava samo ako pravila firme ili provjera preklapanja zahtijevaju naziv priloga. Timeout sada ima posebnu poruku umjesto tvrdnje da server nije dostupan.
- TSC i 22 IMAP testa prolaze; lint bez grešaka (četiri ranija upozorenja). Podešavanja firme nijesu programski mijenjana.

### 2026-09-26 — mail pregled samo prema pravilima izabrane firme
- Uklonjeni poređenje sa pravilima drugih firmi i upozorenje o preklapanju. Folder i INBOX i dalje primjenjuju sve popunjene uslove aktivne firme.
- TypeScript i 22 IMAP testa prolaze; lint bez grešaka uz četiri ranija upozorenja. Sačuvana podešavanja nijesu mijenjana.

### 2026-09-26 — INBOX bez pravila se preskače
- Zajednička serverska provjera foldera isključuje INBOX bez popunjenog uslova, uključujući direktno otvaranje poruke/priloga i INBOX izabran kao folder firme. Običan folder firme ostaje dostupan bez filtera.
- Objašnjenje u formi i dokumentacija usklađeni; dodata regresiona provjera praznih/whitespace pravila i svakog pojedinačnog uslova.


### 2026-09-27 — uvoz izvoda iz maila na klik
- Dodati otkrivanje svih filtriranih poruka, sekvencijalni uvoz sa progresom/zaustavljanjem i trajni statusi priloga sa linkom na izvod.
- Ručni i mail uvoz dijele isti parser i obradu stavki. Mail tok bira račun iz sadržaja, zahtijeva pripadnost firmi, podešen konto i otvorenu aktivnu godinu. Skraćeni i puni računi sa nulama normalizuju se pri provjeri.
- SHA-256 priloga i postojeći poslovni identitet sprečavaju duplikate pri ponavljanju/premještanju i nakon ranijeg ručnog uvoza. Uvoz zaključava firmu/godinu i ne knjiži naloge.
- Lokalno primijenjena migracija `20260927120000_mail_izvod_obrade`, regenerisana Prisma i restartovan dev server. Purge 62 tabele; nova tehnička evidencija se briše prije izvoda i nema podređenih tabela.
- DB regresija radi stvarni import/persist/purge na privremenoj firmi, uz rollback; potvrđeni uvoz, stavke, duplikati, konflikt, pogrešan račun/godina/kontekst, prava, zaključana godina i ponovni uvoz nakon brisanja.
- Read-only live parsiranje priloga potvrdilo parser, broj, datum i stavke za Lovćen, Prvu i CKB; razlika punog/skraćenog računa otkrivena i pokrivena regresionim testom. UI prikazuje dugme i statuse za filtrirane poruke. Korisnikovi izvodi nijesu probno uvezeni ili proknjiženi.
- Završne provjere: TypeScript čist, 27/27 IMAP/import i 5/5 pravila izvoda testova; lint bez grešaka (četiri ranija upozorenja). Planer CSV i Excel su ažurirani; nema commita.

### 2026-09-27 — ispravka PDF hash-a
- PDF.js prenosi/detachuje ulazni Uint8Array; računanje hash-a nakon parsiranja je davalo hash praznog sadržaja i lažni konflikt različitih PDF izvoda.
- Hash se sada računa prije predaje PDF.js-u. DB regresija simulira transfer bafera i potvrđuje izvorni i različiti hash za dva PDF-a; prolazi uz rollback. TypeScript čist, lint bez grešaka.
- U lokalnoj agenciji uklonjen jedan neispravan hash praznog bafera uz audit REPAIR_EMPTY_PDF_HASH; iznosi, status i knjiženja nijesu mijenjani.
- Ponovljen prethodno neuspjeli uvoz kroz UI za NEIMAR: 217 i 218 sada uspješno uvezeni, 219 prepoznat bez dupliranja. UI potvrdio 3/3 obrađene poruke i sva tri statusa Uvezen; nema automatskog knjiženja.

## 2026-09-29 — Poreska klasifikacija osnovnih sredstava

Dodat izbor I–V i posebnih tretmana pri unosu, izvedena poreska stopa, pomoć
sa spiskom iz pravilnika i prikaz na kartici. Backend provjerava izbor prema
vrsti imovine; klasifikacija se čuva u parametrima, snapshot-u i auditu.
Bez migracije i promjene računovodstvenog kalkulatora. Provjera: tsc i tri
ciljana testa klasifikacije. Poreski obračun i OA ostaju naredna faza.

## 2026-09-29 — Poreska stanja, godišnji obračuni i OA

Implementirane dvije odvojene poreske tabele, unos početnih salda i događaja,
godišnja klasifikacija, kalkulator I–V i posebnih tretmana, sačuvane revizije,
hash/potvrda, prenos, OA pregled i HTML štampa. Korisnik potvrdio početni saldo
za test 5% i vremensku srazmjeru; operativne konvencije zapisane u specifikaciji.
Migracija primijenjena, Prisma generisana, dev restartovan. TSC, fokusirani
lint, 9 unit testova i ciljana DB regresija sa rollback-om prolaze. Purge 72
tabele i stvarni purge sa poreskim prenosom provjereni. OA testni prikaz
vizuelno pregledan; korisnička sesija nije mijenjana. Bez commita.

## 2026-09-30 — Automatske poreske promjene i prodaja sredstva

Na zahtjev korisnika uklonjena potreba za duplim unosom nabavki/prodaja.
Dodati automatski izvori, stabilan ID, provjera duplikata, potvrda nabavke
sa POSTED izvorom i alokacijom. Poseban ekran prodaje koristi sredstvo iz
registra i kupca (bez artikala), pravi KIF/nacrt SALE; potvrda poslije KIF
knjiženja stvara nalog isknjiženja i poresku promjenu. Zaštićena pokrića,
poreske potvrde i izvorni nalozi. Ciljana DB regresija prolazi uz rollback,
uključujući stvarne server actions i balans isknjiženja. TSC i lint prolaze.
Bez migracije i commita.


## 2026-10-01 — Klijentski portal: pregledi poslovanja

Dodat `/klijent` shell, kontekst dodijeljene firme/godine i meni po pravima.
Kupci/ino kupci/dobavljači/ino dobavljači vezani su za postojeća podrazumijevana
konta bez izlaganja konta klijentu. Kartice koriste POSTED izvor i početni saldo.
Dodati read-only robni dokumenti sa detaljima, cjenovnik/šifarnici, postojeći
lager/kartica artikla i mjesečni PDV iz sačuvanih prijava. Nema unosa/knjiženja.
Agencijska matrica objašnjava potrebna view prava. Bez migracije ili commita.
Provjere: tsc, fokusirani lint, 9 fiskalnih portal testova i
`node scripts/check-client-portal.cjs` (privremeni DB zapisi + rollback).
Desktop/mobilni raspored provjeren na testnom serverskom renderu; live login
sesija je istekla pa interaktivni QA prijavljenog klijenta ostaje otvoren.

Klijentski portal, UI dorada: uklonjen izbor firme; server bira jedinu aktivnu
dodjelu, a promjena konteksta prima samo godinu. Početne kartice koriste zasebne
stilove umjesto fiskalnih quick-link stilova, sa urednim naslovom i pozivom za pregled.

Klijentska početna: prečice zamijenjene sa dva horizontalna grafikona najvećih
dužnika i obaveza. Kupci koriste D-P, dobavljači P-D, pozitivne salde i opadajući
poredak; top 10 i ukupni iznos svih pozitivnih salda, odvojeno domaći/ino.
DB regresija provjerava poredak, smjer salda, avanse i ukupne iznose.


## Odvojene matrice radnika i klijenta — 2026-10-01
- Klijent bira tri poslovno imenovana pregleda; radnik zadržava punu matricu.
- Backend koristi rolu iz baze, odbija pogrešan tip obrasca i klijentu upisuje
  samo view prava odabranih grupa. Pri čuvanju uklanja stare knjigovodstvene
  dozvole, a postojeća POS prava ostaju. Nema automatskog upisa postojećim korisnicima.
- Prikaz označava samo dozvoljena prava. Otvori/Prava vode na ciljnu sekciju;
  stari link /korisnici/prava preusmjerava na listu.
- Provjera stvarne server akcije sa izolovanim spremištem: grupisanje, zajedničke
  dozvole, ukidanje, očuvanje POS prava, odbijanje lažne role i radnička matrica.


## Navigacija korisnika i dnevnik aktivnosti — 2026-10-01
- Radnici/Klijenti filtriraju liste i kreiranje po roli, linkovi čuvaju tip;
  povratak sa akcije za klijenta preusmjerava na odgovarajuću karticu.
- Uklonjeni meniji Uloge i Prava pristupa. Dnevnik aktivnosti implementiran
  nad postojećim auditom, za admina agencije, uz scoped filtere i paginaciju.
- Provjereno renderovanje obje matrice, agency scope na svim audit upitima,
  granice datuma (uključujući 23-časovni DST dan), nevalidni filteri,
  paginacija i odbijanje neautorizovanog pristupa. Bez upisa produkcijskih podataka.


## Brisanje nacrta fakture — 2026-10-02
- Dodata server akcija i dugme sa potvrdom na detalju izlazne fakture.
- Scoped soft delete samo netaknutog OFFICE nacrta, bez fiskalnih pokušaja,
  naloga/KIF/plaćanja/korekcija/lagera, u otvorenoj godini i PDV periodu.
- Isti invoice lock i transakcioni audit; broj ostaje evidentiran.
- Regresija provjerava dozvoljeni nacrt i blokade; TypeScript čist.


## Potpuni storno izlazne fakture — 2026-10-02
- OFFICE storno ekran/akcija i servis sa backend pravima i scope-om; original
  ostaje neizmijenjen kao poslovni dokument, potvrđena korekcija određuje UI status.
- Idempotentni Fiscal API create i provjera remote statusa prije slanja; trajni
  pokušaji, lease za dupli klik, čuvanje potvrde odvojeno od lokalnog knjiženja.
- DRAFT korektivni nalog sa negativnim originalnim stavkama, robni povrat po
  originalnom razduženju, poreska razrada i postojeći KIF import. Ne mijenja se
  originalni KIF, ne brišu se fiskalni dokumenti. Štampa ima originalnu referencu.
- Storno koristi otvorenu godinu/period datuma storna; za nepotvrđeni dokument
  ranijeg datuma traži provjeru servisa. Potvrđeni odgovor se može uskladiti i
  kad je period naknadno zaključan, a lokalno knjiženje tada ostaje blokirano.
- DB test privremene podatke uvijek rollbackuje i potpuno simulira Fiscal API.
  Provjereni replay create/submit, dupli klik, atomarnost lagera/naloga,
  negativni KIF, scope, Test/Production, zatvorena godina/PDV i nastavak bez
  ponovne fiskalizacije. Stvarni Fiscal API Test ostaje naredna provjera.


## Računovodstvena regresija i CI — 2026-10-02
- Dodati PDV/opening unit testovi, stvarni nalozi/KIF/KUF/izvodi/PDV integracioni
  test, puni OFFICE lifecycle sa simuliranim servisom i stvarna PG konkurentnost.
- Testovi dokazali PDV blokadu koja je nedostajala na postJournal i orphan nalog
  kod greške knjiženja knjige. Popravljeno zaključavanje, ponovna validacija,
  analitika i transakcioni audit/rollback; serijalizovan dupli post naloga/knjige.
- Objedinjene komande npm test/test:db/test:all; DB runner zahtijeva izdvojenu
  TEST_DATABASE_URL. Mail fixture samostalan; nema stvarnih IMAP/fiskalnih poziva.
- Dodati Linux/PostgreSQL i Windows/XSD GitHub jobs. Nova prazna lokalna testna
  baza napravljena i svih 105 postojećih migracija primijenjeno bez nove migracije.
- Lokalna verifikacija: unit skup, integracione skripte, TypeScript i fokusirani
  lint. XSD test se na macOS-u preskače; GitHub run čeka push. Nema deploya.


## 2026-10-02 — Profil agencije za ugovore
- Dodata stranica Podešavanja → Agencija i podsjetnik na dashboardu; samo admin
  uređuje svoju agenciju. Više bankovnih računa, jedan glavni, soft delete,
  optimistička verzija i transakcioni audit.
- Ručna migracija profila/računa i JSON snapshot-a ugovora primijenjena lokalno
  i u izdvojenoj testnoj bazi. Stari ugovori dobijaju trenutno dostupne podatke;
  izmjena profila ne prepisuje ugovor bez izričitog osvježavanja.
- DB test izvršava stvarne akcije, provjerava štampu i purge koji čuva profil
  agencije; dodat u objedinjeni runner. Nema commit-a, push-a ni deploya.


## 2026-10-02 — Mapiranje korisničkog Word ugovora
- Pročitan Word iz root-a; izvorni DOCX/PDF ostaju neizmijenjeni. Svih 13 članova
  preneseno u HTML/CSS štampu. Promjenljivi identiteti/naknada/račun/datumi su
  mapirani; direktor klijenta dolazi iz odgovornog lica i čuva se u snapshot-u.
- Nova ručna migracija dodaje datum zaključenja, dan plaćanja i sud. Primijenjena
  lokalno i u testnoj bazi; dev restartovan. Purge uklanja ista firma_ugovori polja.
- Ugovor i cijena dobija relevantna polja i dva načina roka plaćanja. Izbor firme
  prvo učitava odgovarajući ugovor umjesto snimanja tuđih podrazumijevanih polja.
- Dodata validacija/testovi datuma, centi i roka; DB provjerava sve mapirane
  vrijednosti, direktora/snapshot, scope, štampu i purge. A4 pregledan u headless
  Chrome-u na tri stranice; ispravljene margine nastavka stranice.
- Nema pravnog prepisivanja fiksnih članova, commit-a, push-a ni deploya.


## 2026-10-02 — Upozorenja o kontinuitetu izvoda
- Pregledan referentni provjera_knjizenja (read-only clone u /private/tmp):
  kontrola od 1 do najvećeg broja, prvo firme sa preskocima.
- Dodata postojeća ruta /agencija/upozorenja sa filtrom godine/firme/prikaza,
  brojevima i rasponima, odvojenim nepoznatim oznakama i praznim računima.
- Backend scope/prava za radnike; otvaranje izvoda postavlja odgovarajući kontekst.
  Nema izmjene baze niti poslovnih podataka. Unit + stvarni DB rollback test,
  TypeScript i lint; test dodan u objedinjeni runner. Bez commit-a/push-a.


## 2026-10-02 — Statistika rada agencije
- Dodata /agencija/statistika: period, firma, kartice, mjesečni grafikon i tabela.
- POSTED nalozi potvrđuju knjiženje izvora; obračuni plata/ugovora/zakupa koriste
  obračunate statuse. Broj aktivnih zaposlenih i ugovora odvojen kao trenutno stanje.
- Modul/pravo/tenant scope; bez ličnih podataka zaposlenih u agregatima.
- DB fixture test za statuse i validnu vezu naloga, mjesece/godine, kategorije,
  prava/opoziv i SSR; TypeScript i lint provjereni. Bez migracije/commit-a/push-a.


## 2026-10-03 — Rokovi za agenciju i radnike
- PDV/plate mjesečno do 15; godišnji završni račun do 31.03, prethodni period.
- Filteri i statusi, ručna potvrda/ponovno otvaranje sa napomenom i autorom;
  admin planira obaveze po firmi. Bez emailova i bez automatskog potvrđivanja.
- Migracija planova i zadataka lokalno/test baza; purge, tenant/assignment scope,
  verzije i audit. Unit + DB regresije pokrivaju radnika, opoziv, plan i purge.
- Kompletan test runner prošao: 136 unit testova, jedan preskočen i 12 DB skripti.
  TypeScript i ciljani lint; dev restartovan poslije migracije. Bez commit/push.


## 2026-10-03 — Tabovi i tekuće obaveze
- PDV/Plate prethodni mjesec i Završni račun prethodna godina; raniji zaostaci
  vidljivi preko upozorenja i pregleda preko granice godine. Filteri ostaju nakon čuvanja.
- Ručna godišnja kontrolna lista nezavisna od predaje; migracija primijenjena
  lokalno i na test bazu, postojeće potvrde bez promjene. Purge ostaje pokriven.
- Prošli TypeScript, ciljani lint i kompletan runner (137 unit prošlo, jedan
  preskočen, 12 DB skripti). Regresije pokrivaju prelazak mjeseca/godine,
  SSR tabova, ranije obaveze, validaciju i nezavisnost kontrolne liste od predaje.
- Bez emailova/dokumentacije/ostalih zadataka. Bez commit-a i push-a.


## 2026-10-03 — Radna mjesta i ugovori o radu
- Dodati globalni šifarnik platform admina, agencijski unosi i izolovane verzije.
- Proširena postojeća kartica zaposlenog; pet rasporeda uključujući 1/5 sati.
  Server određuje procenat, čuva ranije prilagođene vrijednosti i razdvaja istek od odjave.
- Sačuvani ugovori nastaju iz kartice radnika uz broj/datum; nacrt, potvrda,
  poništenje, snapshot i print predložak od 25 članova sa starog sajta.
- Migracija lokalno i izdvojena test baza; dev restartovan. TypeScript/ciljani lint,
  139 unit testova (jedan preskočen) i 13 DB skripti prolaze; purge pokriva 75 tabela.
- Provjeren desktop unos i prikaz ugovora; dodato ograničenje mobilnog overflow-a.
  Bez commit-a/push-a. Pravna revizija fiksnog teksta nije dio implementacije.

### Ispravka potvrde ugovora o radu — 03.10.2026.
- Čuvanje, potvrda i poništavanje imaju zasebne forme sa skrivenom oznakom radnje; potvrda ne zavisi od vrijednosti submit dugmeta.
- Regresiona provjera šalje podatke iz renderovane forme bez submittera i provjerava status CONCLUDED u testnoj bazi uz rollback. TSC i ciljani lint prolaze.

### Otkazi zaposlenih — 03.10.2026.
- Zamijenjen slobodni razlog izborom tri vrste prestanka. Kreira se nepromjenjiv dokument, uz atomsku odjavu i audit; istorija se čuva nakon reaktivacije.
- Pregledani predlošci moj-sajt; uklonjeni zastarjeli članci i tvrdnje da su zarade već isplaćene. Zakonska referenca: https://amrrs.gov.me/wp-content/uploads/2026/03/Zakon-o-radu-1.pdf.
- Migracija primijenjena lokalno i u testnoj bazi; purge pokriva 76 tabela. DB regresija pokriva tri vrste, kraći rok, datume, scope, prava, zaključavanje, duplu odjavu i rollback audita.

### KUF uzastopni unos — 03.10.2026.
- Poslije uspješnog dodavanja račun vraća fokus i skrol na fiskalni link. Nova forma se ponovo montira poslije dodavanja da resetuje stanje prethodnog QR računa. Greške i ostale radnje zadržavaju postojeće preusmjeravanje.
- Provjeren položaj i fokus u pregledniku bez upisa stvarnog računa; TSC i ciljani lint.

## Minimalna dužina konta za knjiženje — 2026-10-03

- Migracija `20261003190000_minimum_posting_account_length`: konta kraća od 4 znaka postaju sintetička na sva tri nivoa; CHECK ograničenja sprečavaju ponovno označavanje kao analitička.
- DB triggeri blokiraju nove/izmijenjene stavke na kratkim kontima i knjiženje postojećeg nacrta. Backend provjere vraćaju postojeće greške nevalidnog konta.
- Import kontnog plana poštuje minimalnu dužinu. Sistemske šeme plata koriste novu analitiku 5220/5250; korisničke šeme i istorijski testni nalozi nijesu preknjižavani.
- Provjereni TypeScript, npm test, rollback DB regresija kratkih konta i računovodstvenog jezgra. Nema novih tabela/FK; purge redoslijed ostaje isti (76 tabela).

## Zajedničke šeme završnog računa agencije — 2026-10-03

- Postojeća podešavanja BU/BS/SA rade bez aktivne firme/godine, samo za administratora agencije. Čuvanje i obračun koriste jednu šemu po agenciji i tipu; sistemska je početna osnova. Nema novih tabova.
- Migracija `20261003200000_agency_financial_templates` promoviše jedinu raniju prilagođenu šemu po tipu; kod više različitih šema prekida radi eksplicitnog usklađivanja. Lokalni A216 sa 5290 sačuvan. Arhivirani rezultati ostaju snapshotovi.
- Serijalizovano čuvanje, parcijalni jedinstveni indeks i transakcioni audit; sve firme koriste zajedničku šemu. Brisanje firme čuva agencijske šeme i njihove pozicije.
- DB rollback regresija: tri tipa, više firmi, izolacija, admin prava, stranice bez konteksta, ponovljeno čuvanje i audit. TypeScript i purge provjera prolaze.

## Brisanje završene kalkulacije — 2026-10-04

- Detalj kalkulacije nudi brisanje uz obavezan razlog i potvrdu. Nacrt i završena kalkulacija prolaze transakcioni tok; završena traži robno/delete, nalozi/delete i ulazni_racuni/delete.
- Povezani zasebni CALCULATION nalog i izvorni KUF račun soft-delete, druge stavke KUF knjige ostaju. Negativni IN promet CALCULATION_REVERSAL poništava originalni ulaz i njegove vrijednosti; stanje/ponderisana cijena se usklađuju, cijene kreirane kalkulacijom povlače i vraća prethodna. Audit ostaje sa povezanim dokumentima.
- Zabrane: zaključana godina/PDV, nepouzdana veza naloga/KUF-a, raspodjela plaćanja na izvodu, naknadni aktivni promet robe ili neispravno preostalo stanje. Zavisni dokumenti se prvo razrješavaju.
- Serializable brisanje, zaključavanje godine/kalkulacije/naloga/KUF-a/stanja, ponovljeni klik bez duplog poništenja; finalizacija i KUF preuzimanje dijele zaključavanje godine. Bez nove šeme ili migracije.
- DB rollback regresija obuhvata nacrt/WAITING_KUF/POSTED, VP/MP zalihe, nalog, KUF, cijene, druge račune, prava/scope/period/zavisnosti, ponavljanje i simuliranu grešku audita.

## Testovi plata i otkriveni rubni slučajevi — 2026-10-04

- Dodata 23 testa stvarnog kalkulatora sa fiksnim stopama: bruto/neto i poreski pragovi; pet rasporeda sati; minuli rad; koeficijent; linearne osnovice; nulta osnovica; prirez; agregatni konflikt šeme. 22 prolaze; jedan izvršivi TODO potvrđuje neispravan zbirni progresivni porez kod više stavki istog radnika.
- Nove izolovane DB skripte payroll-lifecycle i payroll-concurrency pokrivaju stvarne akcije pripreme/računanja/knjiženja; iznose i balans; IOPPD XML/OPP-ND/M4/virmane; scope/prava; nevalidne datume; zaključanu godinu; nepromjenjivost nakon knjiženja; ponovljeno i konkurentno knjiženje; zatvaranje godine između čitanja konteksta i upisa; audit rollback. Fixtures se poništavaju ili čiste.
- Ispravljeni tiha nula nepodržane osnovice, zamjena eksplicitne nulte poreske osnovice bruto iznosom, period obračuna van izabrane godine/mjeseca i nevalidni kalendarski datumi. Audit računanja i knjiženja premješten u poslovnu transakciju; knjiženje zaključava i ponovo provjerava godinu.
- `npm test`: postojeći TS testovi 139 prolaze / 1 preskočen (Windows-only XSD), novi CJS 22 prolaze / 1 TODO; dodatne provjere brisanja fakture/prava/purge prolaze. `npm run test:db`: svih 18 skripti prolazi nakon primjene dvije postojeće nedostajuće migracije samo na izdvojenu testnu bazu. `npx tsc --noEmit`, ciljani ESLint i git diff --check čisti. Planer regenerisan.
- Nije testirana zakonska tačnost stvarnih stopa niti prihvat na stvarnom poreskom portalu; nije rađena nova vizuelna provjera štampi. TODO ostaje otvoren prioritet; nema nove migracije aplikacije niti commita/pusha u ovoj sesiji.

## Zbirni mjesečni porez na zaradu — 2026-10-06

- Progresivna zarada koristi kumulativnu osnovicu po firmi/radniku/mjesecu/godini, uz već proknjižene aktivne obračune. Svaka naredna stavka dobija razliku poreza/prireza do novog zbira. Neto→bruto koristi isti istorijat; linearna i neoporeziva primanja su odvojena.
- Podšifre zarade 001.04 i 001.05 koriste progresivne pragove čak i ako nasljeđuju osnovu obračuna; u IOPPD-u idu na osnovnu šifru 001 i postojeće izdvajanje poreza na 097.
- Snapshot prethodnih stavki provjerava se pod zaključavanjem godine prije knjiženja. Naknadno proknjižen obračun zahtijeva ponovno računanje; stari nacrti bez snapshota takođe. Računanje ne uključuje sebe ni druge nacrte; stari proknjiženi dokumenti ostaju nepromijenjeni. Nema migracije.
- Testovi: 34 ciljane provjere plata prolaze bez TODO; npm test prolazi (jedna postojeća Windows-only XSD provjera preskočena). Svih 18 DB skripti prošlo; poslije završnog pooštravanja starih nacrta ponovljene payroll-lifecycle i payroll-concurrency. Provjereni dodaci, neto→bruto, zaokruživanje, odvajanje radnika/linearnih primanja, ponovni obračun, više stavki, dva naknadna obračuna, stale snapshot, IOPPD zbir, TypeScript i ciljani lint.
- Dokumentacija i planer usklađeni; nije rađen commit/push niti slanje na poreski portal.


## Dinamička šema izlazne fakture po PDV stopama — 2026-10-07
- Robno/Podešavanja: korisnik dodaje/uklanja redove i bira namjenu, stopu iz agencijskog šifarnika, smjer i konto. Prihod i izlazni PDV podržavaju zasebne redove po stopama bez hardkodovanih procenata.
- Posebna stopa ima prednost nad GENERAL pravilom (sve ostale stope), bez dupliranja. Knjiženje koristi sačuvanu osnovicu i PDV stavki za OFFICE i POS virman; postojeći nalozi se ne mijenjaju. Storno zadržava vezu sa izvornim knjiženjem.
- Backend odbija duple kombinacije i tuđe stope/konta; čuvanje šeme i audit su atomarni. Migracija `20261007140000_invoice_rate_posting_rules` uklanja zaostali jedinstveni indeks firma+namjena; postojeći složeni indeks i Prisma model već podržavaju stopu. Nema novih tabela, purge ostaje isti.
- Regresija: proizvoljna stopa, mješoviti prihodi/PDV, fallback, nedostajuća pravila, negativni iznosi; stvarno knjiženje i storno na testnoj bazi.

### Dinamička šema kalkulacije po PDV stopama — 2026-10-07

- Robno / Podešavanja: dodavanje i uklanjanje redova sa izborom stavke, stope iz šifarnika, smjera i konta. Sve stavke kalkulacije podržavaju stopu; GENERAL pokriva samo stope bez posebnog reda.
- Knjiženje koristi sačuvane iznose stavki u centima, uključujući odvojeni ulazni i ukalkulisani PDV u maloprodaji. Nedostajuća konta i neuravnotežen nalog blokiraju knjiženje. Postojeći nalozi ostaju neizmijenjeni.
- Unit regresije i stvarno maloprodajno knjiženje u izolovanoj DB transakciji pokrivaju raspodjelu stopa, GENERAL fallback, duplikate i ravnotežu. Koristi postojeću migraciju `20261007140000_invoice_rate_posting_rules`; nema nove promjene šeme.

### PDV kontrole praznih evidencija — 2026-10-11
- Kontrole sada provjeravaju podešena ulazna/izlazna PDV konta i kada je KIF/KUF iznos nula, pa prikazuju knjiženi PDV fakture koja još nije prenesena u KIF. Obaveza/kredit i PDV_RETURN nalozi izuzeti su iz poređenja. Dva regresiona testa renderuju stvarnu stranicu sa praznim evidencijama.

- PDV Kontrole: tabela po kontima sa KIF/KUF evidencijom, glavnom knjigom i razlikom (GK minus evidencija). Nulta razlika prikazuje zeleno „Slaže se”, odstupanja crveni iznos sa znakom; zbirni status iznad i ostala upozorenja ispod. Poređenje i sabiranje rade u centima; regresije pokrivaju nulu i oba znaka razlike.

## Direktno brisanje KUF računa — 2026-10-11

- Kantica u redu računa otvara modal sa razlogom i potvrdom. Zaključana godina ili PDV period prikazuju objašnjenje zabrane. Backend ponavlja provjere.
- Nova veza `stavke_naloga.kuf_entry_id` tačno određuje stavke računa. U jednoj transakciji uklanjaju se samo njegove stavke; preostali nalog mora biti izbalansiran. Posljednji račun soft-deleteuje prazan nalog. Proknjiženi račun je soft-deleted, neproknjiženi bez naloga fizički obrisan. Audit čuva prethodni račun i uklonjene stavke.
- Plaćanja/raspodjele i veze osnovnih sredstava blokiraju brisanje. Računi preuzeti iz kalkulacije brišu se kroz kalkulaciju. Potrebna prava ulazni_racuni/delete i za povezani nalog nalozi/delete.
- Stariji nalozi bez pouzdanih veza ne brišu se prepoznavanjem teksta ili iznosa: jednom ih vratiti u nacrt, obrisati nacrt naloga i ponovo knjižiti KUF.
- Migracija `20261011120000_kuf_journal_line_link`; purge redoslijed usklađen. Izolovana DB regresija provjerava stvarno knjiženje, scope/prava, zaključavanja, ravnotežu, audit rollback, očuvanje drugih računa i idempotentnost.

## 2026-10-11 — Preskakanje mailova bez izvoda

- Uvoz filtrira nepodržane priloge (npr. logo) prije upisa evidencije. Poruka bez PDF/XML/HTM/HTML priloga vraća privremeni SKIPPED rezultat, bez mail_izvod_obrade i pojedinačnog IMAP_IMPORT audita. Body izvoda se ne uvozi.
- Marker nepotpune obrade ostaje prije prvog podržanog priloga; postojeći uspješni uvozi i zaštita duplikata ostaju. Ranije evidencije na serveru nijesu obrisane.
- Izolovana DB regresija sa sintetičkim logom i porukom bez priloga prolazi, kao i postojeći import lifecycle; sve testne izmjene rollback.

### 2026-10-12 — Prazna stranica pri štampi putnog naloga
- Print CSS dodjeljuje pnTravel i korijenskim html/body elementima samo na stranici putnog naloga, uz reset minimalne visine. Time se izbjegava povratak na globalnu A4 portrait stranicu nakon sadržaja naloga.
- `npx tsc --noEmit` prolazi. Stvarna stranica naloga otvorena; pregled broja štampanih stranica nije potvrđen jer native Chrome prikaz nije bio dostupan tokom provjere.

### 2026-10-12 — Knjiženje putnih naloga
- Firmine postavke imaju vrstu naloga i konta za dnevnice, kilometražu, ostale troškove i punu obavezu prema zaposlenom. Završeni sačuvani obračun knjiži se dugmetom Proknjiži; akontacija/isplata ostaju zasebno.
- Transakcija zaključava scope/godine/dokument/vrstu, provjerava prava oba modula, reviziju, konta, partnera/jedinicu i PDV period, kreira balansiran POSTED nalog i jedinstvenu vezu. Datum određuje godinu knjiženja i podržava prelaz godine. Dupliranje i direktne izmjene/brisanje/vraćanje u nacrt su blokirani.
- Ručna migracija 20261012100000_putni_nalozi_knjizenje primijenjena, Prisma regenerisan, dev restartovan. Purge redoslijed usklađen; stvarni rollback purge test prolazi i za proknjižene putne naloge.
- DB regresija: puni iznos uprkos akontaciji, službeno vozilo bez kilometraže, analitika, neaktivno konto, revizija, prava, zaključana godina/PDV, ponovljeno knjiženje, generičke zaštite naloga, prelaz godine i rollback kada audit zakaže. Browser potvrdio šemu i dugme na postojećem nalogu; poslovni podaci korisnika nisu knjiženi u provjeri.
- Završno: `npx tsc --noEmit`, fokusirani ESLint, `git diff --check` i purge coverage prolaze. DB regresija potvrđuje i sva četiri kontiranja, ostale troškove i obaveznu jedinicu. Planer CSV/Excel regenerisan.

### 2026-10-12 — KUF filteri računa
- Dodati GET filteri u pregled pojedinačne knjige: dobavljač, broj/KUF broj, konto, knjiženje, datum računa/prijema i bruto raspon (uključujući negativne iznose). Zbirovi računati u centima nad filtriranim redovima; status cijele knjige ostaje nepromijenjen. Poništavanje filtera i prazni/neispravni rezultati su jasno prikazani.
- Browser provjera na postojećoj knjizi: 78 računa → 1 po broju, osnovica 47,10 + PDV 3,30 i ukupno 50,40. Nema migracije ni izmjene poslovnih podataka.
- Završna provjera: TypeScript, fokusirani ESLint i `git diff --check` prolaze. Planer regenerisan.

## 2026-10-12 — MAPR VOLI i izvori Excel redova

- Provjeren stvarni VOLI 570661/2026 (48,76 EUR): QR 19:46:31+02,
  MAPR 17:47:24 UTC. Uklonjena pogrešna jednakost ova dva vremena;
  IIC/PIB/validnost podataka ostaju provjereni, QR datum je kanonski za KUF/cache.
- Naziv dokumenta iz Excel reda/hyperlinka koristi se u greškama i CSV-u;
  nedostajući naziv zadržava fallback na naziv uvezenog fajla.
- Regresija cache toka sada simulira MAPR vrijeme pomjereno 53 sekunde.

## 2026-10-12 — Negativni MAPR račun

- BAR TRADE 31636/2026: totalPrice -15,12, totalPriceToPay 0. Import i zajednički čitač daju prednost ukupnoj vrijednosti. Stari negativni snapshot-i nastavljaju bez MAPR poziva iz poreske razrade. Dodata DB rollback regresija povrata i starog cache-a.

## 2026-11-02 — Višestruki izbor otvorenih stavki

- Zajednički JournalLinesEditor dobio checkbox izbor više računa, izbor svih,
  broj/zbir i zajednički prenos. Prvi ide u aktivni red, ostali u nove redove
  na kraju sa kontom/partnerom/opisom izvora i pojedinačnim dokumentima/iznosima.
- Postojeći redovi ostaju očuvani; partner novih redova inicijalizuje se kroz
  React stanje, zbir se osvježava i roditeljska forma dobija oznaku izmjene.
- TSC i fokusirani ESLint prošli; browser host nije dostupan za interaktivni QA.
  Nema migracije ni ručnog mijenjanja korisničkih podataka.

## 2026-11-02 — Štampa partnera iz Izvještaja

- Omogućena postojeća Štampa kartice i u partner varijanti analitičke kartice.
- Kupci/Dobavljači dobili Štampaj pregled i /stampa/partneri-izvjestaj;
  isti renderer/upit sprečava razliku filtera i zbirova između ekrana i štampe.
  Domaći/ino/svi, pretraga i period prenose se; postojeći print stil se koristi.
- Backend print guard traži izvjestaji export uz postojeća view/scope prava.
  Nema migracije niti promjene poslovnih podataka. Browser host nije dostupan.
- Završne provjere: `npx tsc --noEmit`, fokusirani ESLint i `git diff --check` prolaze; planer regenerisan.

## 2026-11-02 — Zatvaranje, poništavanje, razrada i izvodi

- Uvedene posebne auditirane D/P veze; cijela kartica sa preostalim iznosima,
  ručni iznos i grupni izbor, mutual-unique exact i potvrđen oldest predlog,
  pojedinačno/grupno poništavanje sa provjerom prikazanog skupa. Prava i scope
  su backend; zaključane finansijske godine ostaju dostupne za ove veze.
- Zbirni opening nalog zadržava originalne iznose, prateća razrada čuva
  identitet izvora kroz više godina i kontroliše zbir; postojeći automatski
  opening ima eksplicitno preuzimanje razrade. Ne razrađujemo izmišljene račune.
- Bankovni predlog: eksplicitna referenca pa jedinstven iznos; povezuje se u
  transakciji knjiženja, manual dokumenti imaju prednost, rasknjižavanje poništava
  veze i plaćanja. Kasniji datum KIF knjige daje kasniji efektivni datum veze;
  istorijski presjek ostaje tačan. SEP queue završava prije dnevnih izvoda.
- Stare bankovne veze imaju read-only projekciju i eksplicitni idempotentni
  prenos; isti iznos se ne sabira kroz oba izvora. Ambigvitet je blokiran.
  Višak uplate ostaje neraspoređen, pa je prilagođena odgovarajuća core regresija.
- Dvije ručne migracije lokalno primijenjene, generate i dev restartovani.
  Purge stvarno testiran: prenosi i zatvaranja prije stavki/naloga, nema djece
  bez firma_id u novim tabelama. FK/trigger štiti aktivne veze i prenesene izvore;
  poništene veze čuvaju snapshot i pri fizičkom brisanju nacrta izvoda.
- Unit/npm test, TSC/lint, izolovana _test DB: lifecycle, server action i SSR,
  stvarna konkurentnost, kasniji datum knjige, stari izvodi, manual nalog, KIF/KUF
  statusi, audit failure rollback, prava, zaključana godina i company purge.
  Privremene baze uklonjene. Nema zatvaranja stvarnih korisničkih dokumenata.
- IOS je po dogovoru ostavljen za naredni korak. Browser interaktivni QA ostaje
  jer host za browser kontrolu nije dostupan. Nema commita/pusha.

## 2026-11-02 — Pregled zatvaranja po jednom partneru

- Po korisničkoj korekciji uklonjen masovni spisak partnera. Gornji async izbor
  sada automatski navigira i osvježava tabelu po partneru/kontu/datumu.
  Bez izbora ne učitava se ledger svih partnera i ne prikazuju se akcije/tabele.
- Dodati SettlementFilters i opcioni callback/placeholder u PartnerFilterSelect;
  pretraga ostaje async, bez masovnog učitavanja. Promjena i back navigacija
  usklađuju odabir i polja; pomoćne pripreme su sklopljene ispod kartice.
- Prošli TSC, fokusirani ESLint i rollback settlement lifecycle/SSR sa posebnom
  provjerom praznog izbora bez ledger upita. Nema migracije ni korisničkih mutacija.

## 2026-11-02 — Vidljiv padajući izbor kupaca/dobavljača

- Zamijenjeno nejasno polje pretrage običnim padajućim izborom partnera koji
  imaju POSTED promet firme na kontu do presjeka ili prenesene izvorne stavke.
  Ne učitava se globalni katalog partnera. Tabela se mijenja po izboru jednog.
- TSC/ESLint i rollback/SSR provjera padajućeg izbora i prazne tabele prije
  izbora prolaze. Nema migracije ni izmjene korisničkih knjiženja.

## 2026-11-02 — IOS obrazac i grupna štampa

- Implementirani Izvještaji → IOS, /stampa/ios, izbor više/svih prikazanih i
  pojedinačna štampa sa kartice partnera. Print koristi čisti HTML/CSS A4
  portrait, ponovljeno zaglavlje tabele i novu stranicu za svakog partnera.
- Zajednički settlement loader određuje izvorne/preostale/zatvorene iznose i
  prenesenu razradu. D/P perspektiva, neraspoređene uplate i neto saldo su
  eksplicitni; potvrda saglasnosti/razlike sa iznosom, obrazloženjem i potpisom.
- RepeatableRead presjek, backend view/export/scope guard i audit generisanja.
  Nejasna legacy mapiranja blokiraju dokument; nema upisa poslovnih dokumenata.
  Nema migracije ni novih env varijabli.
- TSC/fokusirani ESLint i proširena rollback SSR regresija: batch 2 obrasca,
  tačni centi, nulti i ino filteri, izolacija partnera i prava izvoza, prazni i
  neispravni ID-jevi, potvrda i potpisi. Browser interaktivni/print QA ostaje.

## 2026-11-03 — Primatech uvoz početnog stanja

- Dodat jasno vođen uvoz naloga sa početnog stanja; zbirni partneri samo za PIB, zaključni list samo za kontrolu. Povezivanje konta i async partnera, sve stavke i upozorenja prije potvrde.
- Potpisan pregled sa rokom/scope i hash-ovima; ponovna DB provjera view/create/dodjele/godine/PDV/konta/partnera/jedinice. Zajednički opening advisory lock i atomski audit/upis; samo DRAFT bez korekcije izvornih centi. Bez migracije i novih env postavki.
- Stvarni korisnički primjeri parsirani bez upisa. Unit XLS/XLSX i negativne regresije, TSC/ESLint/npm test i PostgreSQL rollback API/SSR provjere prošli. Test pokriva scope, opozvana prava, lock, konto/jedinicu, token/rok, audit rollback i dupli uvoz. Korisnički dokumenti nijesu kreirani ili mijenjani. Browser host nije dostupan; interaktivni QA ostaje.

## 2026-11-03 — Epsilon format početnog stanja

- Epsilon izbor na zajedničkom uvozu: zaključni list kao izvor, C/D početne kolone ili I/J završna salda sa eksplicitnim datumom i potvrdom firme. Stroga kontrola svih grupa iznosa i D/P znaka; nulti saldi se preskaču.
- Zbirni dobavljači/kupci zamjenjuju saldo izvornog konta tek uz tačan zbir; bez dupliranja. I.D. nije PIB i ne pokreće automatsko povezivanje. Nedostajuće/neslagajuće razrade i nezatvorene klase 5–9 blokiraju čuvanje.
- Stvarni uzorci read-only potvrđeni za oba režima; nedostaje zbirni pregled kupaca 2020. Prošli unit/TSC/ESLint/npm test i PostgreSQL rollback API regresije kompletnog Epsilon DRAFT/audit toka, kao i prethodne Primatech regresije. Korisnički podaci nijesu uvezeni. Nema migracije/env promjene; browser QA ostaje.

## 2026-11-03 — Završna provjera uvoza i prikaza

- Korisnik potvrdio da vidi padajući izbor Primatech/Epsilon. Dodatno dugme Bruto bilans uklonjeno sa stranice Početno stanje. Puni browser upload/Save prolaz ostaje otvoren.
- Dokumentacija i planer usklađeni za selektivni commit uvoza; ranije lokalne izmjene zatvaranja stavki/IOS ostaju odvojene. Notion projektni pregled se usklađuje sa ovim obimom. Nema deploya ni uvoza korisničkih podataka.

## 2026-11-03 — Objedinjena isporuka svih preostalih izmjena

- Korisnik je izričito zatražio commit i push svih preostalih izmjena, uključujući zatvaranja stavki, prenesenu razradu početnog stanja, IOS i štampu pregleda partnera, višestruki izbor računa i dopune bankovnih izvoda/automatike.
- Ponovo prošli TSC, npm test i lint (0 grešaka; 5 ranijih upozorenja). Prošao PostgreSQL rollback lifecycle/SSR za zatvaranja, bankovne predloge, storno/status plaćanja, IOS prava/štampu i stvarni purge testne firme. Pokrivenost purge-a: 86 tabela sa firma_id; podređene veze obuhvaćene lifecycle testom.
- Migracije 20261102120000_zatvaranje_stavki i 20261102123000_zatvaranja_datum_ponistavanja uključene su u isporuku; na serveru i dalje treba migrate deploy, generate i restart. Deploy nije rađen. Nema novih env vrijednosti ni promjene korisničkih knjiženja.

## 2026-11-08 — Porez na dobit u Završnom računu

- Implementiran ručni PD sa PG1/PG2 prema starom korisničkom modulu koji je
  pregledan read-only. Formule u centima ispravljaju granu nulte dobiti/gubitka,
  ograničavaju PG pokriće i razdvajaju računovodstvene i poreske kapitalne iznose.
  Unosi/vrsta prijave/revizija čuvaju se u poslovnoj godini; XML koristi samo
  sačuvane iznose i stvarni period. Nema naloga ili automatske poreske predaje.
- Prava, dodjela firme/agencija, zaključana godina, promjena konteksta/revizije
  i atomski audit provjereni PostgreSQL rollback testom. Test je stvarno obrisao
  fixture firmu kroz company-purge pa poništio cijelu transakciju. Testirani i
  obračunski pragovi/centi/XML, izmijenjeni ulazi, API i SSR.
- Migracija 20261108120000_porez_dobit_prijava primijenjena lokalno, Prisma
  regenerisana, svjež dev pokrenut sa bank/SEP automatizacijama isključenim
  za provjere. Produkcija traži migrate deploy/generate/restart. Browser radi,
  ali lokalna sesija je istekla; interaktivni Save/download QA ostaje.
- Provjeren zvanični pravilnik kroz 20/2025 i struktura starog PD/PG aneksa:
  https://wapi.gov.me/download-preview/96c3699a-765d-4d19-b15b-e539e9e17691?version=1.0
  i https://wapi.gov.me/download/69fb7c10-ee3f-4e44-a6ee-10c0e86609d7?version=1.0.
  Noviji raspored sa 59 redova preuzet iz korisničkog modula; portal XSD/probni
  uvoz nijesu potvrđeni. Za 2027 potrebno usklađivanje pravila; ta godina blokirana.
- Prošli TSC, npm test i lint (pet ranijih upozorenja, bez novih); purge coverage
  pokriva svih 86 direktno vezanih tabela. Dokumentacija i CSV planer dopunjeni;
  Excel regenerisan. Nema .env izmjena. Commit/push nijesu rađeni u ovom koraku.

## 2026-11-08 — Preuzimanje rezultata u porez na dobit

- Nova prijava automatski popunjava dobit/gubitak iz tekućeg AOP A244 bilansa
  uspjeha za istu firmu/godinu, uključujući sačuvane korekcije. A260 neto/ukupni
  rezultat se ne koristi. Negativan rezultat puni samo red 2, pozitivan samo
  red 1; nula nulira oba. Postojeća prijava se ne prepisuje: posebno dugme
  preuzima redove 1/2, zadržava ostale korekcije i zahtijeva novo čuvanje.
- Read-only potvrđeno za 3L COMPANY/2026: A244 i A260 su -1053,33 EUR;
  završni račun prikazuje zaokruženo -1.053, dok prijava zadržava cente.
- Unit testovi pokrivaju izbor A244 umjesto A260, znak/nulu/cente/nedostajući
  red; PostgreSQL rollback provjerava stvarne korekcije bilansa, oba znaka i
  očuvanje sačuvanih ulaza, uz postojeće scope/lock/audit/API/SSR/purge provjere.
  Nema migracije. Enter navigacija prelazi samo kroz polja za unos, bez čuvanja.

## 2026-11-08 — Automatska amortizacija u prijavi poreza na dobit

- PD polje 5 preuzima tekući AOP A210a iz bilansa uspjeha sa korekcijama.
  Polje 6 preuzima potvrđeni OA iste firme/godine: redovna tekuća amortizacija
  + poseban otpis salda grupa, kao Ukupno (a+b+c) OA, bez prethodnih godina
  i prihoda od viška prodaje. Provjeren snapshot period/schema/errors/centi.
- Za OA se traži i OS view pravo; nacrt/nedostajući/neispravan OA ne preuzima
  iznos. Poruka traži potvrdu obračuna ili ručni unos. Nove prijave automatski
  popunjavaju dostupne iznose; postojeće eksplicitnim dugmetom mijenjaju samo
  dostupna polja 5/6 i traže ponovno čuvanje. Nema migracije ili knjiženja.
- Prošli TSC, ciljani ESLint i sedam unit testova. Stvarni PostgreSQL rollback
  provjerava korekciju A210a, nacrt/potvrdu OA, poseban otpis, neispravan period,
  OS prava i očuvanje sačuvanih unosa uz postojeći scope/audit/API/SSR/purge.
  Testna transakcija je poništena; stvarni poslovni iznosi nijesu mijenjani.

## 2026-11-08 — Kontrole para amortizacija i osnovnih sredstava

- U Završni račun → Kontrole dodata grupa Osnovna sredstva: jedna završena
  amortizacija zahtijeva drugu; sredstva sa godišnjim iznosom zahtijevaju
  proknjiženo pokriće cijelog potrebnog perioda i potvrđen poreski OA.
  Iznosi se ne porede. Nacrti su upozorenje, ne dokaz završetka. Kontrole
  učestvuju u sažetku grešaka/upozorenja; nema dodatnih action blokada.
- Ponovo se koristi OS godišnji kalkulator, umjesto nove aproksimacije otpisa.
  Zemljište i vanperiodska sredstva se preskaču; potpuno otpisano sredstvo
  bez godišnjeg troška ne pravi lažnu obavezu. Neispravni parametri daju grešku.
  OS view pravo i scope agencija/firma/godina štite sve nove izvore.
- Prošli TSC/ciljani ESLint/npm test i pet novih regresija: oba smjera para,
  nulti OA, nacrti, nedostajući parametri, puno/djelimično/gap pokriće, prava
  i scope/statusi. PostgreSQL rollback test koristi stvarne OA i OS podatke,
  provjerava zemljište/potpuni otpis/potreban otpis i renderuje stranicu Kontrole
  sa novom grupom/porukama. Testni podaci su poništeni i purge potvrđen.
- Dokumentacija/CSV planer ažurirani i Excel regenerisan. Nema migracije,
  automatskog knjiženja ili izmjene stvarnih poslovnih iznosa. Nije commitovano.

## 2026-11-08 — Podešavanje konta za prijavu poreza na dobit

- Implementirana agencijska šema za 16 pozicija: 3/4/7/8/9/11/12/13/15a/15b/
  19/20/25/31/49a/49b, sa prefiksima/izuzecima i neto smjerom. Prazna konta
  ostavljaju ručni unos. Nema nagađanja korisničkih konta. Za 19 i 20 samo višak
  preko 1% odnosno 0,1% ukupnih neto prihoda klase 6; limiti u centima half-up.
- POSTED promet sa stornima/neto iznosima, bez početnog/završnog/obrisanog/DRAFT.
  Nova prijava dobija podešene iznose; postojeća eksplicitnim dugmetom, uz
  pregled osnovice/troška/limita/viška i novo čuvanje. XML koristi sačuvanu prijavu.
- Admin/agencija scope, revizija i row lock, atomski audit. Migracija
  20261108140000_porez_dobit_konta primijenjena lokalno, Prisma generate i dev
  restart sa isključenim bank/SEP automatizacijama. Nema .env izmjene.
- Četiri nova unit testa i proširen PostgreSQL rollback potvrđuju limite,
  prefikse/izuzetke, status i scope, legacy null agencija_id, audit rollback,
  stale verziju, admin prava, očuvanje sačuvane prijave i šeme nakon company purge.
  SSR podešavanja i pravi browser prikaz su provjereni; nijesu unesena stvarna
  konta ili mijenjani korisnički iznosi. TSC i ciljani ESLint čisti.
- Dokumentacija/CSV planer ažurirani, Excel regenerisan. Produkcija traži
  migrate deploy/generate/restart. Commit/push nije rađen u ovom koraku.


### 2026-11-19 — elektronski i korektivni žurnal

Portal i agencija dijele hronološki žurnal sa stavkama i fiskalnim identifikatorima; korekcije imaju originalnu referencu uz tenant guard. Dodati XLSX podaci originala i A4 žurnal. Bez poslovnih upisa/migracija/objave. Regresije provjeravaju scope originala, redoslijed, negativne iznose, XLSX tekstualne identifikatore i SSR sadržaj. Vizuelni QA ostaje.


### 2026-11-19 — promet po kupcima

Agencijski i portalski presjek po kupcu sa istorijskim snapshotom i označenim adresar fallbackom; partner ID i istorijska verzija sprečavaju pogrešno spajanje. Ukupan bounded snapshot prije paginacije, kanal/scope prava, XLSX/CSV/A4/browser PDF. Pretraga čita i snapshot. Bez migracija, poslovnih upisa, slanja ili objave. Operater na računu nije istorijski sačuvan i nije izmišljen iz sadašnje konfiguracije kase; taj presjek preostaje.


### 2026-11-19 — istorijski fiskalni kontekst

Provjeren API izvor na ec94031c: firstSend fiskalni kodovi. Dodata nullable JSON kolona uz račun i čuvanje pri postojećoj potvrdi fakture/POS/storna, POS retry i confirmed-result recovery. Prikaz u detalju/žurnalu i XLSX/CSV. Bez legacy backfill-a ili realne fiskalizacije. Migracija lokalno primijenjena; Prisma read smoke, purge coverage 89 tabela, dev restart na 3000. Simulirani testovi pokrivaju ispravnost firstSend izvora, odbijanje pogrešnih identiteta/okruženja i POS storno normal/recovery čuvanje. Grupisani operater/ENU izvještaji i živi API/browser QA preostaju.


### 2026-11-19 — operateri, ENU uređaji i poslovne jedinice

Dodati agencijski i portalski grupisani izvještaji nad validiranim istorijskim kontekstom. ENU identitet sadrži jedinicu; sve grupe sadrže API firmu/okruženje. Korekcija se pripisuje sopstvenom kontekstu; nepoznati dokumenti ostaju u zbiru i posebnoj grupi. Zbir prije paginacije od 50 grupa; isti bounded loader/prava/izvoz. XLSX posebni listovi, portalski CSV i A4/browser PDF. Usklađeni agencijski filteri sa izvozom i prikazan POS kasa filter. Bez migracije ili poslovnih upisa. Vizuelni QA preostaje.


### 2026-11-20 — avansi i lokalno korišćenje

Dodati agencijski i portalski izvještaji odvojeni od prodajnog prometa. Izvorni avansi po periodu/godini; lokalne veze konačnih računa svih godina iste firme. Potvrđeno korišćenje, zasebno umanjenje i nepotvrđene veze bez izmišljanja rezervacija ili raspoloživog salda. Storno/obrisane/neusklađene veze traže provjeru. RepeatableRead i limit povezanih korišćenja prije čitanja, paginacija po 50, XLSX/CSV/A4/browser PDF. TSC/ESLint i 48 regresija prolaze. Nema migracija, poslovnih upisa ili API poziva; stvarni API saldo/obnova i vizuelni QA preostaju.


### 2026-11-21 — PDF runtime dijagnostika
Produkcijski PDF kvar nije reprodukovan lokalno uz stvarni Chrome (izvještaj 15 strana, faktura 1). Dodata deploy provjera Chrome/PDF runtime-a prije builda i dijagnostika renderera. Produkcijski uzrok i popravka čekaju rezultat serverske provjere; nema izmjena fiskalnih podataka.

## 2026-11-23 — Bruto bilans PDF

- Zajednički HTML/CSS za štampu i serverski PDF, isti filteri, backend export prava i audit. Bez migracije, commit-a ili slanja mejla. Ciljani regresioni testovi i vizuelna provjera sintetičkog višestraničnog PDF-a.

## 2026-11-23 — PDF knjigovodstvenih štampi

- Izdvojeni postojeći print prikazi u zajedničke server komponente i dodate scoped PDF rute za dnevnik, nalog, karticu konta i KIF/KUF. HTML se renderuje bez klijentskih kontrola i bez HTTP loopback-a; isti filteri, provjere pristupa i podaci, uz export provjeru i audit.
- Ispravljena naslijeđena veličina ćelija u štampi. Tri nove regresije i postojeći testovi dnevnika/bruto bilansa prolaze; produkcioni build prolazi (ranija lint/CSS upozorenja i lokalna baza nedostupna tokom builda). PDF/PNG provjera koristi sintetičke podatke, bez poslovnih upisa i slanja.


### 2026-12-19 — Dopuna uputstava po ekranima (verzija 1.1)

- Svih 50 PDF/HTML uputstava dopunjeno: 203 posebne situacije, povezani ekrani,
  poruke i nastavak rada; ukupno 512 stranica (300 novih).
- Statički pregled 309 ruta, sa snimkom 535 izvornih fajlova. Ovo nije izvršavanje
  svih kombinacija prava, podataka i eksternih servisa. Demonstracioni prikazi
  ne upisuju poslovne dokumente i ne šalju zahtjeve servisima.
- Izvještaj pokrivenosti ima 38 stranica, zbirni plan 11. Evidencija i Notion
  prate verziju 1.1; pripremljene stranice sačuvane su u NEXT_STEPS i Notionu
  za naredni implementacioni korak. Poslovne funkcije u ovoj dopuni nijesu dodavane.
- `npm run docs:check-coverage` provjerava mapiranje ruta i zastarjelost izvora.
  Poslije promjene programa obnoviti pregled i pripadajuća uputstva.
- Završna kontrola: svih 300 novih stranica i 38 stranica pregleda vizuelno
  pregledano; zbirni plan pregledan. Provjera sadržaja svih 50 PDF-ova,
  pet testova Pomoći, tipovi, ciljani ESLint i git diff --check prolaze.
  Privremene PNG slike uklonjene; HTML zadržava ugrađene slike.
- Notion: svih 50 stavki dobilo bilješku dopune 1.1; zbirni pregled i lista
  narednih implementacija usklađeni. Nema commit-a, push-a ili deploya.

## 2026-12-19 — Pregled podešavanja firme

- `/agencija/firme/podesavanja` zamjenjuje placeholder pregledom sačuvanih
  postavki aktivne firme: OneDrive, mail prijem, knjiženje, SEP automatika,
  bankovni račun/PDV status i kontakt/Reply-To. Dugmad vode na postojeće obrasce.
- Samo administrator agencije; firma se potvrđuje unutar agencije prije
  čitanja postavki. Bez poslovnih upisa, servisnih poziva ili izmjene baze.
- Tri regresije pokrivaju nedostupan kontekst, scope i obrisan mail nalog.
  Desktop/mobilni prikaz provjeren demonstracionim podacima, bez horizontalnog
  prelivanja. Tipovi i ciljani ESLint provjereni; evidencija/uputstvo usklađeni.
- Završna provjera: 8/8 ciljanih testova, tsc, ESLint, pokrivenost
  309 ruta/536 izvora i diff check prolaze. Uputstvo UP-003 i pregled
  pokrivenosti obnovljeni i pregledani; Notion označava stranicu završenom.
  Bez migracije, commit-a, push-a ili deploya.

### 2026-12-20 — Tekst pregleda Robnog

Uklonjene oznake Implementirano/Sljedeća faza/Dostupno sa kartica pregleda
Robnog i Prometa robe. Opisi Nabavke, Prodaje i Zaliha navode postojeće
postupke. Bez promjene ruta, prava ili poslovne logike; snimak pregleda izvora
uputstava usklađen nakon provjere tekstualne promjene.
