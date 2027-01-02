# NEXT_STEPS.md — šta dalje raditi

### Kontni planovi po periodima (01.01.2027.)
- [x] Podrška za potpisani paket 172–193, probu na kopiji, prava aplikacije i bezbjedno zaustavljanje pri neizvjesnom ishodu.
- [ ] Prije svake objave potvrditi udaljeni commit, CI, traženi potpis i serversku probu po AGENTS.md. Stvarnu objavu pokreće vlasnik.
- [x] Globalni registar, periodi, nasljeđivanje po agenciji i firmi, novi plan iz Priloga 1, kontrola datuma knjiženja i prenosa.
- [ ] Prije objave provjeriti sigurnosnu kopiju i postoje li već stavke sa datumom od 01.01.2027. u starom planu. Ako postoje, prethodno usaglasiti njihova konta. Pri objavi primijeniti sve četiri migracije kontnog plana, obnoviti Prisma klijent i prava aplikacijske uloge te ponovo pokrenuti aplikaciju.
- [x] Učitane posebne analitike i Prilog 2, dodato mapiranje po planovima, raspodjela pri uvozu i prenosu, pregled šema i uporedna konta. Primatech i Epsilon testirani su sa generisanim fajlovima.
- [ ] Prije stvarnog uvoza usaglasiti izvoz iz Primatecha sa zaključnim listom, razradom partnera i ciljnim kontima. Posebno provjeriti podjele, ukinuta konta i posebne računovodstvene odluke.
- [x] Faza 1. Upoređen cijeli stari plan i dopunjena analitika novog plana uz očuvanje stare godine.
- [x] Dopunjeni CG 2027 i mapiranje za osam preostalih šifara. Uvoz 6112 i 6113 traži ručni izbor prema kupcu, tržištu, vrsti i stopi prometa.
- [x] Šeme po periodima, globalni uređivač, izuzeci agencije i firme, povezivanje automatskih knjiženja i provjera spremnosti firme uz prenos izabranih podešavanja.
- [x] Pregledane grupe 1–4 i provjereni KIF po stopama, KUF po načinu plaćanja, razrada troškova, neobveznici i brisanje.
- [x] Grupa 5. Ispravljene obaveze i odbitak uvoznog PDV-a, izbor između carine i špeditera, provjereni izvod i zatvaranje uvoznog PDV-a.
- [x] Grupa 6. Dodata posebna vrsta KIF-a za račune u traci sa šemom 2020/2419 i provjeren izbor u SEP automatici. Postojeća konta naplate pazara ostaju ista.
- [x] Grupa 7. Ujednačeni prihodi sa KIF-om, podešeni domaći i ino kupci, razduženje po artiklu i periodični obračun iz finansijskog knjigovodstva.
- [ ] Pri objavi primijeniti migraciju za obračun zaliha. Za firme bez robnog knjigovodstva prije prve prodaje provjeriti izbor režima, početna salda, način knjiženja pazara i popis.
- [x] Grupa 8. Uvedena je vrsta AV i provjereno knjiženje avansa, umanjenja i konačne fakture kroz isti i različite PDV periode.
- [ ] Pri objavi primijeniti migraciju 20270101210000_avansi_av. Prije aktivacije provjeriti izuzetke agencija i firmi za analitiku 4350 i stope 4720, 4731 i 4730.
- [x] Grupa 9. Provjerene su domaće i uvozne kalkulacije, više faktura na jednoj JCI, UK, KUF, lager, PDV i poništavanje.
- [ ] Pri objavi primijeniti migraciju 20270101220000_uvozne_kalkulacije i provjeriti izuzetke za 1300 prije aktivacije šema.
- [x] Grupa 10. Crveni storno domaćeg i ino povrata, odbitni PDV iz KUF-a, korekcija carine uz ispravu, potvrda razlike i poništavanje.
- [ ] Pri objavi primijeniti 20270101230000_povrat_crveni_storno, obnoviti Prisma klijent i restartovati aplikaciju. Prije aktivacije provjeriti izuzetke agencija i firmi za šemu povrata.
- [x] Grupa 11. Maloprodajna i zbirna finansijska nivelacija, veleprodajni cjenovnik, crveni storno, potvrda ispod nabavne i poništavanje sa provjerom zavisnosti.
- [ ] Pri objavi primijeniti 20270101233000_nivelacija, regenerisati Prisma klijent, obnoviti prava i restartovati aplikaciju. Provjeriti stara podešavanja 1310 i potvrditi konta zaliha prije aktivacije.
- [x] Grupa 12. Četiri smjera prenosa, razlika u cijeni, direktni PRN, posebna konta magacina, zbirni prenos i poništavanje.
- [ ] Pri objavi primijeniti 20270101234500_prenos_robe, regenerisati Prisma klijent, obnoviti prava i restartovati aplikaciju. Provjeriti ranije izuzetke VP i MP i usaglasiti ih s kontima za periodično razduženje.
- [ ] Pri objavi primijeniti 20270102001000_popis_robe, obnoviti prava i Prisma klijent i restartovati aplikaciju. Provjeriti izuzetke za konta zaliha, 4740, 4751 i 4750.
- [x] Grupa 13. Popis po artiklima i zbirno, POP, KIF manjkovi, PDV po stopama, poništavanje i štampa.
- [x] Grupa 14. OTP po artiklima i zbirno, tri PDV tretmana, KIF i prijava, zapisnik s komisijom i poništavanje.
- [ ] Pri objavi primijeniti 20270102010000_otpis_robe, obnoviti prava i Prisma klijent i restartovati aplikaciju. Provjeriti ranija podešavanja 5741 za otpis, stare nacrte i ranije proknjižene otpise bez snimka.
- [x] Grupa 15. Mjesečno zatvaranje PDV-a po izvorima, posebna konta avansa, obaveza i kredit na 4790, kontrola salda i plaćanje poslije zaključavanja.
- [ ] Pri objavi primijeniti migracije 20270102020000_pdv_zatvaranje i 20270102021000_pdv_zastita_konta. Provjeriti posebne vrste KUF-a za date avanse i izuzetke za 4790 prije aktivacije.
- [x] Grupa 16. Zaseban konto i vrsta naloga po banci, interni prenosi 24192, POS 24191 i pravila po planovima.
- [ ] Pri objavi primijeniti 20270102030000_izvodi. Prije prvog uvoza provjeriti veze računa s kontima i vrstama naloga u Izvodi → Podešavanja.
- [x] Grupa 17. Zbirni virman i 4519 u sve četiri vrste obračuna, odvojeni prirez, sindikat i komora, mjesečni doprinos za lica sa invaliditetom i provjera slaganja sa nalogom PL.
- [ ] Pri objavi primijeniti 20270102040000_plate_zbirni_racun. Potvrditi stope za 2027. prije knjiženja obračuna koji koriste PIO ili ZZZ. Provjeriti pravila izvoda za 820-30000-74.
- [x] Grupa 18. KUF nabavke, PS iz Excela, verzije konta, amortizacija, prodaja više sredstava jednim računom, korekcija već knjiženog KIF-a, rashodovanje i storno.
- [ ] Pri objavi primijeniti 20270102050000_os_isknjizenja, provjeriti prefiks OS i ranija konta na karticama prije aktivacije. Uskladiti početno stanje kartica i glavne knjige.
- [x] Grupa 19. Putni nalozi PN, raspored vrsta troška, KUF bez ponavljanja, akontacije i razlike preko blagajne ili veze sa izvodom.
- [ ] Pri objavi primijeniti 20270102060000_putni_nalozi_isplate, provjeriti PN, BLG i 5298, obnoviti prava, Prisma klijent i server. Prije isplate provjeriti ranija ručna knjiženja.
- [x] Grupa 20. Jedan ZR, ručni porez, provjera klasa 5–7, prenos 3410 → 3400 i 3510 → 3500 u istom nalogu PS.
- [ ] Kad bude dostupan obrazac poreza na dobit za 2027, povezati obračun sa ZR. Povezana lica ostaju za kasnije.
- [ ] Prije upotrebe pregledati ranije prijave sa uvozom i provjeriti slaganje polja 25, 26 i 27 sa evidencijama i glavnom knjigom.
- [x] Migracija za BLG dodaje globalnu postavku KUF Gotovine ako nedostaje. Lokalno aktiviran CG 2027 sa BLG za KUF Gotovinu. Provjereno nasljeđivanje, izuzeci i povratak na roditeljsku šemu svih 20 grupa.
- [ ] Prije knjiženja otvoriti 2027. za potrebne firme, provjeriti bankovne račune, ranije postavke carinske obaveze, obračunska pravila plata i postojeće parametre amortizacije.
- [ ] Pri objavi primijeniti migracije, regenerisati Prisma klijent i restartovati aplikaciju. U produkciji posebno provjeriti globalnu postavku BLG za KUF Gotovinu, izuzetke i spremnost firmi prije administratorske aktivacije CG 2027.
- [ ] Nove obrasce povezati sa CG 2027 kad budu dostavljeni. Postojeći obrasci ostaju vezani za staru strukturu. Ne prepravljati ih prema novom planu.

### Prije prvog stvarnog knjiženja (01.01.2027.)
- [x] Spriječiti brisanje i izmjenu nacrta poslije istovremenog knjiženja. Provjerena oba redosljeda izvršavanja, stari obrasci i poništavanje transakcije pri grešci audita. Provjera je u redovnom paketu za bazu.
- [ ] Provjeriti stvarnu instalaciju, njenu posljednju sigurnosnu kopiju i obnovu u izdvojenoj bazi. Prije knjiženja plata za 2027. završiti otvorene provjere iz odjeljka Euro model.
- [x] Provjeriti firmu, poslovne godine, prenos djelimično zatvorenog računa, robu, fakture, plate, brisanje i obnovu sintetičke baze.

### Zatvaranja pri brisanju knjige (01.01.2027.)
- [x] Prikazati broj veza prije potvrde, poništiti zatvaranja zajedničkog naloga i sačuvati ostale raspodjele i posebne naloge faktura.
- [ ] Poslije objave otvoriti potvrdu za KIF i KUF sa povezanim uplatama, provjeriti brojeve i odustati bez brisanja.

### Povratak faktura nakon brisanja KIF-a (31.12.2026.)
- [x] Vratiti redovne fiskalizovane fakture u Čeka KIF i obrisati samo zajednički nalog knjige. Pri ponovnom prenosu sačuvati posebne naloge faktura i spriječiti dvostruko knjiženje.
- [ ] Poslije objave provjeriti spisak naloga u potvrdi i odustati bez brisanja stvarne knjige.

### Brisanje knjige i naloga (31.12.2026.)
- [x] Uvesti zajedničku potvrdu i transakciju za KIF i KUF, uključujući starije naloge. Provjeriti zastarjelu potvrdu i istovremene pokušaje.
- [ ] Pri objavi potpisati tačnu reviziju zbog izmjene zaštićenog servisa uvoza. Poslije objave provjeriti pregled i odustajanje bez brisanja stvarne knjige.

### Pojedinačno brisanje iz KIF-a (31.12.2026.)
- [x] Povezati stavke sa KIF računom, dodati potvrdu i provjeriti uklanjanje pojedinačnog knjiženja na izolovanoj bazi.
- [ ] Pri objavi primijeniti migraciju `20261231212000_kif_journal_line_link`. Provjeriti prikaz u otvorenoj KIF knjizi. Starije naloge ne povezivati automatski po broju računa.

### Izvodi i rasknjižavanje (31.12.2026.)
- [x] Dodati podešavanje po firmi, pregled automatskih zatvaranja, potvrdu rasknjižavanja i testove zaštite uplata.
- [ ] Pri objavi primijeniti migraciju 20261231203500_automatsko_zatvaranje_izvoda i provjeriti prikaz podešavanja i postojećih veza bez izmjene poslovnih podataka.

### Performanse (31.12.2026.)
- [x] Faza 1. Objediniti učitavanje korisnika, prava, zaglavlja i menija po zahtjevu. Smanjiti ponovljene provjere pretplate i trošak prikaza datuma i iznosa.
- [x] Faza 2. Grupno učitavanje zatvaranja računa na izvodima, uz poređenje preostalih iznosa prije i poslije.
- [x] Faza 3. Stranice i pretraga cijele KIF/KUF knjige, grupno knjiženje, PDV rekapitulacija i kontrole, pregled naloga i dnevnik.
- [x] Faza 4. Bruto bilans, kartice konta i partnera, otvorene stavke i IOS, potraživanja i obaveze, završni izvještaji, statistika, Dashboard, štampa i Excel.
- [x] Faza 5. Plate, robno, POS, portal, priprema fakture za PDF, grupno čitanje za SEP i provjera automatskih poslova.
- [x] Faza 6 lokalno. Ubrzana pretraga partnera, indeksi kartica i PIB-a, provjera memorije, konekcija, kompresije i konkurentnih zahtjeva.
- [ ] Prije objave ažurirati zasebno instalirani portal_database.py, provjeriti istoriju migracija i pg_trgm u public, potpisati konačni commit i planirati termin slabog opterećenja zbog zaključavanja pri kreiranju indeksa.
- [ ] Uz odgovarajući pristup provjeriti efektivne parametre PostgreSQL-a, autovacuum, spore upite i eventualne duple indekse na serveru. Uporediti odziv pretrage i kartica, CPU, RAM, čekanja i vršne konekcije prije i poslije objave u istom terminu.
- [ ] Poslije objave izmjeriti rad na velikom katalogu i aktivnoj kasi, prikaz obračuna i trajanje stvarnog SEP uvoza. Uporediti vrijeme završetka backupa sa početkom SEP-a i pratiti opterećenje baze u tom periodu.
- [ ] Poslije objave izmjeriti odziv u browseru na velikoj firmi, uključujući kretanje po karticama sa filterima i vrijeme do prikaza eksternih kartica Dashboarda.
- [ ] Poslije objave izmjeriti odziv KIF/KUF, PDV-a i naloga u browseru i provjeriti navigaciju sa filterima na velikoj knjizi.
- [ ] Poslije objave uporediti otvaranje kartica „Stavke“ i „Predlog naloga“ na istim izvodima u browseru.

### Klijentski portal (31.12.2026.)
- [x] Lokalno provjeriti brisanje sopstvenog nacrta fakture, potvrdu, odustajanje, prava, zaključavanja i povratak na listu.

### Direktni SEP Excel (31.12.2026.)
- [x] Lokalno provjeriti direktan Excel, čitanje po 10 računa, oporavak poslije nepotpunog izvoza i dopunu istog naloga bez duplikata.
- [ ] Poslije objave i restarta aplikacije provjeriti da li SEP za izabranu firmu nudi direktni izvoz i uporediti rezultat prve obrade sa portalom za isti period.

### Automatsko knjiženje fiskalizovanih računa (30.12.2026.)
- [x] Lokalno provjeriti četiri kombinacije, sačuvanu fiskalnu potvrdu poslije greške, istovremene zahtjeve, prava, zaključavanja i statuse u KIF-u.
- [ ] Pri objavi Knjigovodstva primijeniti migraciju 168. Za svaku odabranu firmu provjeriti šemu izlaznih faktura i vrstu KIF knjige prije uključivanja automatike.

### Oporavak fiskalizacije (30.12.2026.)
- [x] Lokalno provjeriti stari zapis TLS prekida, oporavak sačuvanog JIKR-a, zaštitu od istovremenih zahtjeva i oba prikaza fakture.
- [ ] Nakon odobrenja objaviti prvo Fiscal API pa Knjigovodstvo. Provjeriti status postojećeg računa. Ponovno slanje potvrđuje korisnik.

### KIF i fakture klijenata (29.12.2026.)
- [x] Lokalno provjeriti preuzimanje starih i novih OFFICE faktura, zaštitu od duplikata, istovremeni prenos, knjiženje troška robe i odnos sa SEP automatikom.
- [ ] Poslije objave provjeriti prikaz ranije fiskalizovane fakture u odgovarajućem mjesecu. Prenos i knjiženje ostaju odluka korisnika.

### Izvodi (29.12.2026.)
- [x] Uvesti pojedinačni izbor uslova pri čuvanju izvoda i naloga izvoda iz Pregleda naloga. Provjeriti oba smjera, sukobe i uvoz 1.000 XML stavki.
- [x] Lokalno provjeriti redosljed pravila, predlog prioriteta, partnera, preklapanja, simulaciju i prikaz razloga. Uvesti izbor pamćenja iz izvoda i ručnog naloga izvoda.
- [x] Uvesti potvrđivanje po 10 izvoda, pojedinačne razloge grešaka, nastavak i zbirni izvještaj. Provjeriti 1.000 izvoda u zasebnoj lokalnoj bazi.
- [x] Prikazati napredak knjiženja spremnih i izabranih izvoda i spriječiti ponovni klik dok se čeka potvrda.
- [x] Lokalno provjeriti učenje pravila na jednom izvodu, primjenu na ranije uvezene stavke i automatsku primjenu na novi uvoz.

### Bezbjednost vlasnika (28.12.2026.)
- [x] Lokalno provjeriti meni, stranicu i zaštitu radnji u produkcijskom režimu te pregledati ostala razvojna ograničenja. Provjeriti serverske postavke bez slanja poruke.
- [x] Objaviti potpisanu verziju i uključiti bezbjednosna upozorenja samo za dogovorenog primaoca. Potvrđen prijem direktne SMTP probe sa servera.
- [ ] Pri sljedećem stvarnom upozorenju uporediti status isporuke u panelu vlasnika sa prijemom poruke u sandučetu.

### Centralna administracija (28.12.2026.)
- [x] Lokalno uskladiti prikaz administracije, pretplata, fiskalizacije i sistema sa modulima agencije. Provjeriti raspored kartica i dugmadi, forme, tabele i mobilni meni.

### Objava plata i prireza (28.12.2026.)
- [x] Lokalno ograničiti izuzetak za izmjene podataka na migracije 166 i 167. Provjeriti potpis, probu, očuvanje ručnih unosa i poništavanje cijele transakcije.
- [x] Nadograđena je provjera migracija na serveru. Potpis vlasnika za `808f0a3` je na GitHubu. Gradnja i proba migracija 165–167 na privatnoj kopiji prošle su bez pokretanja deploya.
- [x] Vlasnik je pokrenuo Deploy za Knjigovodstvo online. Provjereni su aktivni commit `808f0a3` i istorija svih 167 migracija na produkciji.

### Završna provjera izgleda agencije (28.12.2026.)
- [x] Uskladiti brzi unos, kartice i spiskove virmana, označavanje aktivnog menija te ostale prozore i pretrage. Provjeriti da F9 iz otvorenog prozora ne šalje KUF i da prečice rade nakon zatvaranja.

### Pomoćne stranice agencije (28.12.2026.)
- [x] Uskladiti fiskalnu dostavu i adresar, izdvojeni bruto bilans, obavještenje o nesačuvanoj izmjeni i Pomoć. Provjeriti tastaturu, prikaz na telefonu i stilove za štampu bilansa.

### Dashboard agencije (28.12.2026.)
- [x] Dodati F8, F9 i F10 i prikazati dostupne prečice iznad virmana.
- [x] Uskladiti pet podstranica Dashboarda i zadržati prvobitni izgled Virmana. Provjeriti filtere, napomene, duge tabele i prikaz na telefonu.

### POS / Kasa (28.12.2026.)
- [x] Uskladiti četiri stavke menija i povezane prikaze agencije. Provjeriti pretragu, izbor kupca, tastaturu i prikaz dužeg računa na manjim ekranima.

### Administracija agencije (28.12.2026.)
- [x] Uskladiti sve stavke Korisnika i prava i Podešavanja sa IRMS-om. Provjeriti tastaturu, matricu prava, izmjenu konta i PDV stopa i pregled podešavanja.

### IRMS (28.12.2026.)
- [x] Uskladiti četiri stavke sa Izvještajima, uključujući kategorije prijava, detalje i statuse osiguranika. Lokalno provjeriti Enter, filtere, tabele i listanje stranica.

### Izvještaji (27.12.2026.)
- [x] Uskladiti svih 12 stavki sa Završnim računom i lokalno provjeriti prikaze, filtere, izbor konta i označavanje partnera za IOS.

### Završni račun (27.12.2026.)
- [x] Uskladiti svih devet stavki, četiri kartice podešavanja i arhivirane obrasce sa Osnovnim sredstvima. Provjeriti Enter, čuvanje i prečice zaključnog naloga.

### Osnovna sredstva (27.12.2026.)
- [x] Uskladiti svih devet stranica sa Platama i lokalno provjeriti unos tastaturom i prikaz na različitim širinama ekrana.

### Plate (27.12.2026.)
- [x] Na spisku zaposlenih prikazati podatke koji nedostaju po radniku i link za dopunu, uključujući uvezene zaposlene iz IRMS-a.
- [x] Pri ručnom unosu i izmjeni aktivnog zaposlenog zaustaviti čuvanje nepotpunih podataka i pokazati na kojem polju treba dopuna.

### Fakturisanje (26.12.2026.)
- [x] Odvojiti izradu izlazne fakture agencije od OFFICE licence i provjeriti razduženje robe na mješovitoj fakturi bez Summa fiskalizacije.

### Izgled radnog prostora (26.12.2026.)
- [x] Usklađen izgled svih deset stavki menija Plate sa Robnim i Blagajnom. Provjereni su Enter, Shift + Enter i F8.
- [x] Lokalno usklađeno svih 26 stavki menija Robno sa Blagajnom i provjeren unos stavki preko tastature.
- [x] Lokalno usklađene sve četiri stavke Blagajne sa Izvodima i provjereni Enter, Shift + Enter i F8.
- [x] Usklađen izgled Izvoda sa KIF/KUF-om. Provjereni su Enter, F8, F9 i F10 u ručnom nalogu izvoda.
- [x] Lokalno usklađen izgled svih sedam stavki PDV menija i sačuvanih verzija prijave sa KIF/KUF-om.
- [x] Lokalno usklađen KIF/KUF sa Nalozima. Uređeni su početna stranica, svih osam stavki menija i povezane forme.
- [x] Usklađen izgled Naloga sa Firmama. Provjereni su Enter, F8, F9, F10 i zaglavlje sa poslovnom jedinicom i bez nje.
- [x] Usklađen izbor firme u obrascima i provjeren upis bankovnog računa iz dvije kartice. Prilagođeni fontovi i dugmad u Dokumentaciji.
- [x] Lokalno usklađeni obrasci i tabele u svih devet stavki menija Firme i na kartici firme. Provjereni prikazi na računaru i telefonu.
- [x] Usklađena oba nivoa gornjeg menija svih modula agencije sa dashboardom.
- [x] Lokalno usklađen pregled agencije sa bočnim menijem i gornjom trakom. Provjereni prikazi bez firme, sa praznim i popunjenim listama i sa ograničenim pravima.
- [x] Upozorenja o popunjenim mjestima premještena na odbijenu radnju. Lokalno provjereno zatvaranje poruke za radnike i OneDrive.
- [x] Lokalno usklađena gornja traka i dodat birač sa pretragom po nazivu i PIB-u, omiljenim i nedavnim firmama, pregledom i potvrdom izbora.
- [x] Lokalno usklađen bočni meni agencije i administratora. Provjereni prikazi na velikom i malom ekranu, sklapanje agencijskog menija i kontrast u svih deset kombinacija teme.

### Potpisana objava (26.12.2026.)
- [x] Instaliran serverski dio za potpisane objave i obavljena proba verzije 14476bd sa migracijom 165 na kopiji.
- Potpis za 14476bd važi samo za tu reviziju. Zajednička objava sa platama ima zaseban plan iznad.
- [ ] Naredna izmjena zaštićenih fajlova zahtijeva zaseban pregled i potpis nove revizije. Izvori servisa i dopune poruka u panelu čekaju zasebnu potvrdu za commit.

### SEP (26.12.2026.)
- [x] Lokalno provjereni termini, oporavak poslije grešaka, evidencija pokušaja, upozorenja i prenos OFFICE računa u KIF na sintetičkim podacima.
- [ ] Prije objave provjeriti adresu izabranog administratora i da li firma knjiži OFFICE račune kroz KIF. Panel primjenjuje migraciju 165 ako još čeka i postavlja regenerisani klijent. Provjeriti prvi stvarni noćni ciklus i isporuku upozorenja.

### Bezbjednost pristupa (23.12.2026.)

- [x] Lokalno uvedena upozorenja za vlasnika platforme i provjereno slanje sa simuliranim SMTP servisom.
- [x] Ispravljena SMTP prijava nakon greške 535 i potvrđen prijem testne poruke u sandučetu vlasnika.
- [ ] Pri sljedećoj prijavi iz novog preglednika provjeriti automatsko slanje iz reda obavještenja.
- [x] Lokalno provjereni opoziv sesija, jednokratne pozivnice, ograničenje prijave i direktne provjere uloge na četiri administratorske stranice.
- [ ] Prije objave provjeriti IP zaglavlja na ulaznom proxyju i izostavljanje parametara pozivnice u logovima. Primijeniti [postupak prelaska](docs/architecture.md#prijava-i-pozivnice-23122026) i provjeriti prijavu, odjavu i ponovno slanje na kontrolisanom nalogu.
- [x] Lokalni pilot 2FA za jedan administratorski nalog. Automatska provjera i test u Chromiumu sprovedeni na odvojenom testnom nalogu.
- [x] Potvrđene dvije prijave lokalnog administratora sa telefonom i odbijanje neispravnog koda. Generisano je deset rezervnih kodova. Njihovo čuvanje je privatno.
- [x] Administratori agencija mogu dobrovoljno uključiti 2FA lokalno. Provjerene dvije odvojene agencije, suspenzija, povjerenje i ograničenja po ulozi.
- [ ] Prije širenja planirati oporavak bez pristupa telefonu i rezervnim kodovima i pravila drugih uloga.
- [x] Migracija 161 i serverska provjera vezuju jedinog administratora za postojeći ID i obaveznu 2FA.
- [x] Provjereni agencija, firma, poslovna godina, prava, dokumenti i odabrani izvozi na dvije testne agencije i tri firme.
- [x] Razdvojeni lokalni pristup aplikacije i migracija, provjerena prava i obavezni novi kod za osjetljive radnje vlasnika.
- [x] Potvrđene odvojene uloge produkcijske baze i probna izgradnja. Usklađena prava aplikacijske uloge.
- [ ] Posebno pregledati pravila prijave za ostale baze na PostgreSQL instanci.
- [x] Pripremljeni produkcijska 2FA vlasnika, rezervni kodovi i šifrovana kopija ključa. Na kopiji baze potvrđeno jednokratno korišćenje probnog rezervnog koda.
- [x] Verzija 2b3f400 je potvrđena na serveru. Poslije objave provjeriti prijavu novim produkcijskim kodom, odjavu i status panela. Odvojeno provjeriti pun oporavak iz šifrovane kopije.
- [x] [Proširena izolacija po modulima](docs/architecture.md#pregled-izolacije-po-modulima) uz provjeru sadržaja dokumenata, portala i veza u lokalnoj bazi.
- [x] Vrste naloga su isključivo sistemske, agencijske ili privatne za firmu. Lokalna migracija 164 štiti i veze između agencije, firme, godine, dodjela, šifarnika i dokumenata.
- [x] Migracije 158–164 prošle na obnovljenoj kopiji ciljne baze i primijenjene na produkciji. Prenos firme provjeren na sintetičkim podacima.
- [x] Proširena provjera u Chromiumu na preuzimanja, portale i odbijanje neusklađenih zahtjeva za integracije u zasebnom lokalnom okruženju sa probnim nalozima.
- [ ] Prije uključivanja stvarnih integracija provjeriti i uspješno preuzimanje sa njihovim odvojenim testnim nalozima.

## Plan do 31.12.2026. — otvorene stavke iz pregleda programa

Cilj je završiti otvorene stavke do kraja godine. Redoslijed ispod je prijedlog prioriteta. Evidencija ne znači da je rad započet ili da je rok potvrđen za svaku novu funkciju.

Pregled od 21.12.2026. obuhvata **14 djelimičnih i 32 nedostajuće funkcije**. Oznaka F i broj upućuju na izvorni red lista „Funkcije“ u lokalnom Excel pregledu SUMMA. Kod svake stavke je zabilježeno početno stanje. Kućicu označiti tek uz provjeru rezultata ili dokumentovanu odluku da se zahtjev zatvori bez razvoja. [Specifikacija pretplata](zadaci/16_Pretplate_Paketi_i_Naplata.md) određuje dogovoreni obim naplate.

### 1. Postojeći moduli i obećane usluge

- [ ] F21 (djelimično) — Dopuniti evidenciju odgovornih lica vlasnicima, ovlašćenim i kontakt licima.
- [ ] F40 (nema) — Uvesti opšti blagajnički dnevnik. Uplatnice i isplatnice za putne naloge su implementirane.
- [ ] F49 (djelimično) — Povezati naslovne ekrane Fakture i KIF/KUF sa stvarnim knjigama i fakturama bez dupliranja tokova.
- [ ] F65 (djelimično) — Omogućiti podjelu jedne uplate na više KIF/KUF računa i provjeriti ostatak i poništavanje.
- [ ] F94 (djelimično) — Provjeriti IOPPD prenos na aktuelnom IRMS-u, validaciju, čuvanje i ponovno čitanje rezultata.
- [ ] F100 (djelimično) — Dopuniti posebne osnovice i minuli rad po kolektivnim ugovorima te provjeriti obračune.
- [ ] F101 (djelimično) — Provjeriti konačna pravila minimalne zarade za 2027. i prelazne slučajeve prije primjene predloženog modela.
- [ ] F105 (nema) — Završiti unos obustava, obračun i prikaz na platnim listama.
- [ ] F106 (nema) — Omogućiti pregled i preuzimanje arhiviranih obračuna i završnih dokumenata plata.
- [x] F107 (lokalno provjereno) — Omogućiti kontrolisano rasknjižavanje obračuna i njegovog automatskog naloga uz provjeru zavisnosti.
- [ ] F122 (nema) — Završiti uvoznu robnu kalkulaciju. Provjeriti troškove, lager i računovodstvene veze.
- [ ] F123 (nema) — Dodati zasebno razduženje lagera uz zaštitu od ponavljanja već evidentirane prodaje.
- [ ] F124 (nema) — Podržati robni povrat kupca sa kontrolom količina i vezom prema prodaji.
- [ ] F125 (djelimično) — Objediniti kontrole zaliha i završiti pregled odstupanja u okviru robnog modula.
- [ ] F132 (djelimično) — Za nepodržane adrese portala odrediti preusmjerenje ili 404 i ukloniti rezervni pripremni ekran.
- [ ] F141 (nema) — Omogućiti zaseban predračun, broj, štampu i prenos u fakturu bez dvostrukog izdavanja.
- [ ] F142 (djelimično) — Povezati OFFICE račune sa pregledom uplata, preostalog duga i statusa naplate.
- [ ] F144 (djelimično) — Omogućiti kreiranje dodatnih lokalnih kasa. Provjeriti dvije kase iste firme, različite uređaje, smjene i promet.
- [ ] F148 (nema) — Podržati kombinovano POS plaćanje sa kontrolom zbira i prikazom na računu.
- [ ] F151 (nema) — Podržati djelimični povrat po stavkama POS računa uz provjeru preostale količine i lagera.
- [ ] F152 (nema) — Definisati i provjeriti avans i njegovo umanjenje na POS terminalu, odvojeno od OFFICE toka.

### 2. Pretplate, naplata i zaštita pristupa

- [x] F162 / [korak 01](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#01-dopuna-baze-podataka) — Šema, lokalna migracija, istorija, prenos i trajno brisanje provjereni 21.12.2026.
- [x] F162 / [korak 02](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#02-centralna-provjera-pristupa) — Centralna provjera pristupa i nezavisnih licenci testirana 21.12.2026. Fiskalni tokovi povezani su u koraku 05.
- [x] F162 / [korak 03](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#03-paketi-i-cjenovnik) — Admin meni, paketi, cjenovnik, ENTERPRISE i pregled odstupanja provjereni 21.12.2026.
- [x] F162 / [korak 04](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#04-pretplata-agencije-i-gratis) — Kartica agencije, ugovoreni uslovi, obnova, probni rad i GRATIS provjereni 21.12.2026.
- [x] F162 / [korak 05](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#05-office-i-pojedinačne-pos-kase) — OFFICE i POS licence, više kasa, obnova i zaštita deaktivacije provjereni 21.12.2026.
- [x] F162 / [korak 06](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#06-istek-i-režim-samo-pregled) — Istek, pregled, zabrana upisa i obnova provjereni 21.12.2026.
- [x] F162 / [korak 07](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#07-limiti-firmi-i-korisnika) — Limiti firmi i korisnika sa dodatnim mjestima i provjerom istovremenih aktivacija završeni lokalno 21.12.2026.
- [x] F162 / [korak 08](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#08-dostupnost-modula) — Dostupnost modula po agenciji i firmi, prava, pregled po isteku i odvojena fiskalna prodaja provjereni lokalno 22.12.2026.
- [x] F162 / [korak 09](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#09-automatizacije-i-kvote) — Ugovorene kvote, dodatna mjesta, izbor firmi i izmjena količina direktno u tabeli sa obračunom doplate za četiri automatizacije provjereni lokalno 22.12.2026.
- [x] F162 / [korak 10](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#10-pregled-pretplata-i-isteka) — Pregled isteka, obojeni status sa radnjom na kartici agencije i ručna obnova samo izabrane usluge provjereni lokalno 22.12.2026.
- [x] F162 / [korak 11](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#11-obavještenja-u-programu) — Moja pretplata, upozorenja i prikaz za četiri uloge provjereni lokalno 22.12.2026.
- [x] F162 / [korak 12](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#12-testiranje-i-puštanje-u-rad) — Prva faza provjerena i uključena lokalno 22.12.2026. Prije 21.01.2027. provjeriti produženje paketa i zasebno ugovorenih dodataka.
- [x] Produkcijska objava 22.12.2026. Kopija obnovljena i provjerena na izdvojenoj instanci, početna prava usklađena, kontrole uključene i provjerene nakon restarta.
- [ ] F163 (djelimično) — Cijene, PDV, pojedinačni uslovi i GRATIS dostupni su za agenciju, OFFICE i svaku kasu. Preostaje automatska primjena promocija.
- [ ] F164 (djelimično) — Limiti firmi, korisnika i automatizacija su provjereni. Pri izradi naplate provjeriti uključene količine, komplet i robni dodatak bez dvostruke naplate.
- [ ] F28 (djelimično) — Arhiviranje oslobađa mjesto i reaktivacija provjerava limit. Preostaju pregled arhiviranog poslovanja i kontrola čestih zamjena.
- [x] F165 — U testnom okruženju potvrđeni pregled, štampa i izvoz nakon isteka, uz zabranu poslovnih upisa i knjiženja u otvorenoj sesiji i automatikama.
- [x] F166 — Razdvojene pretplata agencije, OFFICE i pojedinačne POS licence. Provjereno na dvije kase iste firme.
- [x] F167 — U testnoj bazi provjereni nastavak prodaje, odloženo knjiženje, zaključavanja i ponavljanje bez duplikata.
- [ ] F168 (djelimično) — Platilac, period i istorija po usluzi su dostupni. Preostaje prelaz između naplate unaprijed i unazad.
- [ ] F169 (nema) — Prvog u mjesecu pripremiti nacrte i specifikacije po platiocu. Za fiskalizaciju i slanje obavezna potvrda admina.
- [ ] F170 (nema) — Povezati uplate, otvorene dugove, opomene, rokove tolerancije i obnove usluga.
- [ ] F171 (nema) — Uvesti partnerske nivoe, cijene, provizije, promjene partnera i saldo sa istorijom obračuna.

### 3. Proširenja izvan trenutne ponude i odluke o obimu

Ove stavke ostaju vidljive do odluke o obimu. Uvrštavanje u plan ne određuje cijenu niti dodaje funkciju u paket.

- [ ] F58 (djelimično) — Razgraničiti dodatne menadžerske analize od postojećih standardnih izvještaja.
- [ ] F68 (nema) — Razmotriti OCR za skenirane bankovne izvode bez tekstualnog sloja i provjeru prepoznatih iznosa.
- [ ] F70 (nema) — Definisati noćni SEP za ulazni KUF, odvojeno od već postojećeg KIF postupka.
- [ ] F73 (nema) — Zabilježena je mogućnost razdvajanja licenci za mail prijem i knjiženje. Odluka od 21.12. je jedinstvena usluga od 3 € po firmi. Provjeriti da se oba koraka naplaćuju samo jednom i zatvoriti zahtjev za razdvajanjem ako ostaje taj model.
- [ ] F77 (nema) — Utvrditi za koje dokumente proširiti automatsko arhiviranje izvan KUF-a i priloga bankovnih izvoda.
- [ ] F78 (nema) — Definisati periodičnu IRMS sinhronizaciju sa ovlašćenjima, rasporedom i pregledom grešaka.
- [ ] F79 (djelimično) — Proširiti podržane masovne operacije između firmi uz kontrolu prava i zasebne rezultate po firmi.
- [ ] F80 (nema) — Definisati zakazane opomene kupcima i mjesečno slanje izvještaja uz kontrolu primalaca i duplikata.
- [ ] F85 (nema) — Razmotriti prostor na platformi, mjerenje GB i limite. Dok postoji samo povezani OneDrive, bez prodaje prostora.
- [ ] F86 (nema) — Procijeniti AI unos proizvoljnih faktura sa fotografija, kontrolu tačnosti i trošak obrade.
- [ ] F95 (nema) — Provjeriti mogućnost i uslove potpisivanja i konačnog podnošenja prijava iz aplikacije. Čuvanje na IRMS-u je odvojen korak.
- [ ] F126 (nema) — Definisati obim proizvodnje, normative, radne naloge i utrošak materijala.
- [ ] F133 (nema) — Definisati zaseban izgled portala po agenciji, logo, boje i kontakt podatke.
- [ ] F134 (nema) — Definisati javni API za druge programere, ugovor pristupa i dokumentaciju.

### Dodatne provjere prije prodaje

Pored 46 stavki ostaju stvarne provjere već napisanog koda. Potvrditi noćni SEP u 04:00, bankovnu obradu u 10:00, IMAP i OneDrive arhivu, fiskalne servise, slanje maila, termalnu štampu, prihvat XML-a i Windows XSD test. Odvojeno provjeriti tokove prava u pregledaču i integracije na namjenskoj testnoj bazi. Lokalni testovi nijesu potvrda produkcijskog rada.

## Ranije evidentirani zadaci

- Naredni korak po zahtjevu korisnika: implementirati/završiti pripremljene
  preostale stranice pronađene pregledom uputstava:
  - `/agencija/plate/obustave`: funkcionalne obustave i veza sa obračunom.
  - `/agencija/plate/arhiva`: stvaran pregled arhiviranih obračuna/dokumenata.
  - `/agencija/fakture` i `/agencija/racuni`: završiti ulaze prema postojećim
    fakturama/KIF/KUF; ne duplirati već implementirane poslovne postupke.
  - `/agencija/robno/[...sekcija]`: razduženja lagera,
    povrat kupca i kontrole zaliha; odvojiti navigacione preglede
    nabavka/prodaja/zalihe od stvarno neimplementiranih funkcija.
  - `/portal/[...sekcija]`: ukloniti pripremljeni fallback ili definisati
    podržana preusmjeravanja/404. Konkretne rute portala već postoje.
  Popis i obuhvat čuvati u `upustva/plan/pokrivenost.json`, polje
  `sljedeci_korak_implementacija`, i istoj Notion evidenciji. Prioritet između
  ovih funkcija još nije dogovoren. Implementacija nije dio dopune uputstava.

- [x] Usklađivanje 60 vodiča i razdvajanje pristupa završeno lokalno.
  [Zapisnik i otvoreni nalazi](zadaci/17_Plan_uskladjivanja_60_korisnickih_uputstava.md).
- [ ] Poslije objave provjeriti javnih 55 i zaštićene vodiče, stari javni UP-050,
  postojeću prečicu za UP-051, pravi pristup administratora agencije i odjavu.
- [ ] N05 i N06 ponoviti u izdvojenom okruženju. Provjeriti štampu nacrta virmana
  u režimu pregleda i promjenu podrazumijevane kase sa različitim magacinima.
  Poslovni predlozi N02–N14 ostaju zasebni od izrade uputstava.

- Poslije promjene programa ažurirati odgovarajući PDF/HTML i status u
  `upustva/plan/evidencija.json`, zbirnom planu i postojećoj Notion evidenciji.

- Navigacija, IRMS i raniji padovi PDF/osnovna sredstva/mail testova riješeni.
  Lokalni `npm test` prolazi do kraja (544/544). Integracioni testovi sa zasebnom
  testnom bazom i stvarnim Chromiumom nijesu dio ove provjere.

- Lokalno završeno brisanje nacrta sa potvrđeno neuspjelom fiskalizacijom i
  provjerom svih stranica istorije razmjena. Poslije posebno odobrenog deploya
  provjeriti UI i postojeći read ključ (`invoices:read` + `exchanges:read`);
  bez dostupnih/potpunih dokaza nema brisanja. Stariji slučajevi prije poznate
  Live pokrivenosti ostaju blokirani osim strogo povezane prve razmjene.
  Neposlati nacrt sa završnom greškom validacije zahtijeva potvrđeni Cancelled.
  Prije operaterskog uklanjanja provjeriti backup i zaustaviti paralelne
  pokušaje nad istim nacrtima. Iz direktorijuma projekta na serveru koristiti
  privatnu skriptu preko Node stdin sa --dry-run. Tek poslije provjere oba
  plana pokrenuti odobreni režim primjene. Potrebni su izvori aplikacije,
  TypeScript, tests/helpers/source-loader.cjs i oba serverska ključa.
  Na STOP ne ponavljati fiskalizaciju. Provjeriti API, pokušaje i audit.

- Fiskalni identitet stranog kupca: lokalno povezano zajedničko mapiranje za
  fakture, avanse i POS; ciljani testovi i širi `npm test` prolaze. Deployment odvojeno.
  Za IF-2026-0002 read-only evidencije pokazuju jedan odbijeni pokušaj bez
  JIKR-a. API nacrt sa starim Tin/MNE snapshot-om nije promijenjen: prije
  zamjene provjeriti aktuelno stanje kroz podržani postupak. Ne ponavljati
  slanje samo zato što je partner ili mapiranje ispravljeno; nema automatske
  zamjene, brisanja, novog idempotency ključa niti fiskalizacije.


- 2026-12-18: Lokalno završeno automatsko skraćivanje izlaznog fiskalnog naziva
  na 50 Unicode znakova; puni naziv i štampa ostaju. Poslije deploya napraviti
  novi nacrt uz provjeru statusa prethodnog neuspjelog fiskalnog dokumenta;
  postojeći udaljeni snapshot ne mijenja se automatski. Bez stvarnog slanja u QA.

- IOPPD prenos je povezan lokalno u Plate → Obrasci → IOPPD (Pripremi za IRMS).
  Obavezna sljedeća provjera: kada postoji gotov stvarni obračun i IRMS proradi,
  pročitati aktuelnu IOPPD verziju/strukturu, po potrebi uskladiti adapter i
  potvrditi validaciju, trajno čuvanje i iste podatke read-back-om. Trenutno nema
  lokalnog obračuna za probu, a IRMS/env čitanje završava timeout-om. Ne slati
  izmišljene obračune. Potpisivanje/podnošenje ostaje izvan ovog toka.

- Završeno direktno kreiranje/učitavanje XML-a/validacija i čuvanje PR-PDV2 na
  IRMS-u iz PDV prijave, bez fajla ili taba. Stvarni 2611 sačuvan bez potpisa.
  Potpisivanje/podnošenje nije implementirano niti dio ovog toka. Prije prenosa
  sačuvati lokalne izmjene i provjeriti prikazanu firmu, period i iznose.

- Novi IRMS uvoz predlaže tri lokacijska polja iz opštine osiguranja. Prije
  uvoza provjeriti opštinu/poresku opštinu/mjesto rada i po potrebi ispraviti.

- IRMS radno vrijeme: automatski raspored samo pri novom uvozu. Naknadna dopuna
  postojećih uklonjena po zahtjevu. Nepoznate sate provjeriti ručno.

- Ugovori o radu: završen dinamički spisak stvarno nedostajućih podataka po
  zaposlenom i firmi sa linkovima za dopunu; isti kriterijumi na backendu.

## IRMS prijave — 13.12.2026

- Završeno poređenje u Plate → Radnici: podudaranja po JMB-u, novi aktivni,
  odjavljeni, samo lokalni i nejasni zapisi. Prikaz nema upise ni izmjene radnika.
  Dodat selektivni uvoz novih aktivnih uz provjeru imena/prezimena/procenta,
  svježi IRMS i deduplikaciju svih lokalnih JMB-ova. Postojeće ne ažurira.
  Poslije uvoza ručno dopuniti obračunske podatke i provjeriti datum početka rada.
  Ažuriranje postojećih i odjave nijesu dio uvoza.

- Dodati Osiguranici sa punom istorijom i podmenijima Svi radnici/Aktivni/Neaktivni,
  filterima ime/JMB/opština/osnov i paginacijom. Provjeren glavni employees API,
  L GROUP 60=5+55; lookup insured-persons iz obrazaca nije potpuna istorija.
  Pregled je odvojen od Plate modula; uvoz zaposlenih i Excel nijesu dio ovog toka.

- Dodate Obaveze u stvarnom vremenu: direktni API sertifikatom, datum i svježi
  preračun po prihodima. Stvarni pregled/promjena datuma provjereni, bez plaćanja
  ili trajnog čuvanja salda. Bez deploya.

- Završena i Analitička kartica u IRMS meniju: period knjiženja/dospijeća,
  svi prihodi, originalni PDF pregled i preuzimanje sertifikatom bez IRMS taba.
  Stvarna Chrome proba 2026 završena. Trajna arhiva i Excel nijesu traženi.

- Pristup je premješten u glavni meni IRMS → Poreske prijave; KIF/KUF prečica
  uklonjena, stara adresa preusmjerava na novi pregled.
- Dodat podmeni Sve, IOPPD, PDV, Završni računi, Porez na dobit i Ostalo;
  filteri i prazan rezultat provjereni nad postojećim sačuvanim prijavama.
- Završeno lokalno: serverska prijava postojećim SEP sertifikatom, ovlašćena firma
  po PIB-u, potpuno preuzimanje i trajno čuvanje bez duplikata. Stvarna proba:
  459 prijava, refresh, ponovni uvoz 0 novih/0 izmijenjenih i odvojeni pregled
  druge firme. Migracija, audit, purge i regresije završeni. Bez deploya.
- PDF detalj i preuzimanje pojedinačne prijave su povezani sa brojem dokumenta,
  uz serverski sertifikat i provjere pripadnosti. Original zavisi od dostupnosti
  IRMS portala; nema trajne arhive fajlova. XML i periodični uvoz ostaju odvojeni.
  Nova dugmad koriste server; javni IRMS/CBCG browser pomoćnik ostaje odvojen.

## Mail dokumentacija — nakon implementacije (12.12.2026)

- Završeno lokalno: nezavisan opt-in/datum prijema ostalih mail priloga, ručni prijem i Node worker, OneDrive Primljeno, porijeklo/ishod/greške, duplikati i oporavak, bez automatskog knjiženja. Migracija `20261212160000_mail_documents_incoming`; lokalno primijenjena i provjerena na svježoj izolovanoj bazi.
- Prije stvarne aktivacije izabrati početni datum i provjeriti zasebne folder mape po firmama. Ispraviti Trans Cargo osnovni OneDrive folder (trenutno izabran folder godine), uz postojeće zabrane promjene mapiranja ako postoje dokumenti. Uključivanje prijema dokumenata ne zahtijeva uključivanje automatskog knjiženja izvoda.
- Poslije produkcijskog deploy-a provesti kontrolisanu probu sa jednim mejlom koji sadrži izvod + račun/karticu + potpis: izvod nastavlja stari tok, dokumenti idu u Primljeno i čekaju korisničku obradu. Potvrditi realan prekid/retry, porijeklo i postojeće premještanje nakon knjiženja. Lokalni testovi koriste simulirane IMAP/Graph servise, bez stvarnog preuzimanja/slanja.

## Euro model 2027 — provjera prije primjene (27.12.2026.)

- [x] Lokalno uskladiti redovne zarade, opštinu prireza, knjiženje i dokumenta, dodati doplatu, kalkulator, poređenje firme i Excel izvoz.
- [ ] Prije aktivacije provjeriti objavu i datum primjene EPA 1278, doprinose i konačni tekst poreskih i radnih propisa. Uskladiti zaštitu knjiženja u src/lib/payroll-legislation.ts tek poslije provjere.
- [ ] Uporediti stope i brojeve računa svih 25 opština sa važećim lokalnim odlukama i posljednjom Naredbom. Postojeći računi nijesu prepisani.

- Završeno lokalno: nove datirane poreske/doprinosne stope, izbor prema mjesecu zarade u obračunu/kopiranju, snapshot i pregled Pravila po periodima. Migracija `20261212120000_payroll_euro_2027`; testovi i izolovane DB regresije prolaze.
- Prije produkcijske primjene potvrditi usvojene/objavljene EPA 1275/1278 i zasebna pravila poreza, doprinosa i IOPPD-a za decembar isplaćen u januaru, podijeljene isplate i korekcije. Trenutni izbor po mjesecu je zahtjev korisnika za pripremu, ne pravni zaključak.
- Završeno lokalno: kontrola minimalca po datiranoj kvalifikaciji radnog mjesta, potvrđena istorijska zaštita u 2027, potvrđena srazmjera i poseban osnov naknada, prikaz po radnicima i ponovna server kontrola prije knjiženja. Migracija `20261212140000_payroll_minimum_control`; ugovorena plata se ne mijenja. Kopije čekaju novu mjesečnu potvrdu.
- Za konačne propise posebno potvrditi sastav relevantnog neta, srazmjeru, porodiljsko/roditeljsko započeto prije 2027. i refundaciju. Sada je naknada kontrolisana prema eksplicitno potvrđenim iznosima/osnovu, bez automatskog određivanja refundacije. Promjena kvalifikacije unutar mjeseca trenutno blokira automatsku kontrolu.
- Potvrditi konačni IOPPD format i odvojeno provjeriti ranije prijavljene XML rizike 047/048/097 prije pune aktivacije.

## 2026-11-21 — Ispravka SQL ograničenja brisanja dokumentacije

- Uzrok produkcione greške je propuštena migracija CHECK ograničenja statusa. Ranija tvrdnja „bez migracije“ nije bila tačna. Migracija `20261121120000_incoming_document_removal_status` dozvoljava BRISANJE i UKLONJENO uz sve stare statuse; obavezna je pri deploy-u.
- Stvarni PostgreSQL rollback test sada izvršava lokalno uklanjanje, cloud namjeru, neuspjeli simulirani DELETE, ponovni pokušaj i završetak, te provjerava da sync ne vraća uklonjeno. Stvarni OneDrive nije mijenjan. Obje ciljane testne grupe uključene su u standardni test runner.


## Primljena dokumentacija — 2026-11-21

- Lokalno završene dvije potvrđene opcije: uklanjanje samo iz evidencije i premještanje originala u OneDrive korpu. Poslije objave provjeriti na testnom fajlu folder Primljeno, korpu, nestanak iz aktivnog spiska i osvježavanje bez povratka. Stvarni cloud DELETE nije izvršen tokom razvoja.

## Aktuelno poslije PDF/mail paketa — 2026-11-20

- Lokalno završeno: serverski PDF izvještaja/računa, pregled istog priloga, PDF/XLSX dostava, adresar i istorija, worker/CAS/aktuelna prava/UNKNOWN ishod. Stare bilješke ispod koje navode serverski PDF i mail kao neimplementirane zamijenjene su ovim stanjem.
- Prije objave: kompletan browser tok admin → korisnik → račun/izvještaj → PDF → priprema → pregled → slanje na kontrolisano sanduče; provjera realnog API ugovora na testnoj firmi i Chrome runtime-a na ciljnom serveru. Stvarni SMTP još nije korišćen u provjerama.
- Objava zahtijeva tri lokalne migracije: `20261119120000_fiscal_context_snapshot`, `20261120100000_platform_fiscal_access`, `20261120120000_fiscal_delivery`; Prisma generate/restart; npm ci sa Puppeteer browserom ili sistemski Chrome putanja. SMTP domen/parametri i eksplicitni `FISCAL_MAIL_ENABLED=true` nakon kontrolisanog testa. Postojećim klijentima odobriti potrebne zasebne mail/adresar grupe.
- Zatim nastaviti API saldo avansa (raspoloživo/rezervisano/obnova), šire razrješavanje razlika i istoriju gotovine. Automatska dostava poslije fiskalizacije, potvrde isporuke/read receipts i serverless izdvojeni worker nijesu implementirani niti uključeni ovim ručnim tokom.

## POS aktivacija

- Lokalno završen admin ekran POS/Kasa uz fiskalni pristup. U korisničkoj sesiji provjeriti tok povezivanje kase → odobrenje POS izdavanja → prikaz POS menija. Fiskalni profil mora biti spreman; aktivacija ne registruje nove fiskalne resurse i ne prijavljuje depozit. Produkciona objava nije izvršena.

## Pomoć u portalu

- Lokalno završena stranica `/portal/pomoc`. Provjeriti prikaz na telefonu i u korisničkoj sesiji; slanje zahtjeva podršci nije dio ove stranice.

## Fiskalni pristup — provjera i objava

- Lokalno završeno: admin dodjela postojećem klijentu ili kreiranje novog naloga za fiskalnu firmu agencije; nezavisna fiskalna prava, pozivnica i ukidanje bez brisanja naloga. Direktni tok je sačuvan.
- Na testnoj firmi provjeriti browser tok admin → novi/postojeći klijent → `/klijent` → „Otvori fiskalizaciju“ → fakture/izvještaji, uz testno slanje pozivnice. Zasebno provjeriti ranije planirani transfer direktnog klijenta u agenciju. Ne fiskalizovati produkcioni račun radi QA.
- Pri odobrenoj objavi primijeniti i migraciju `20261120100000_platform_fiscal_access`, regenerisati Prisma i restartovati aplikaciju. Nijedan produkcioni klijent nije aktiviran ovom lokalnom implementacijom.

## Poslije žurnala

- Završeno lokalno: elektronski i korektivni žurnal za agenciju i direktni portal, XLSX i A4/browser PDF. Serverski PDF je dodat; sintetički višestranični PDF vizuelno provjeren. Provjeriti još stvarne račune na ciljnom serveru.
- Završeno lokalno: presjek po kupcu, istorijske verzije i označen fallback; paginacija, XLSX/CSV i A4/browser PDF.
- Završeno lokalno: istorijski API firstSend snimak uz potvrdu računa, prikaz u detalju/žurnalu i izvozu. Migracija `20261119120000_fiscal_context_snapshot` primijenjena lokalno; pri objavi primijeniti i u ciljnoj bazi.
- Završeno lokalno: grupisani presjeci operateri/ENU/jedinice za agenciju i direktni portal, XLSX/portalski CSV/A4/browser PDF; nepoznata grupa ostaje u ukupnom zbiru.
- Završeno lokalno: odvojeni avansi i lokalna evidencija korišćenja/umanjenja, XLSX/CSV/A4/browser PDF.
- Sljedeće: zaseban read-only API saldo izabranog avansa (raspoloživo/rezervisano/nerazriješeno/obnova uz vrijeme provjere i prava). Lokalni izvještaj ne zamjenjuje taj saldo. Serverski PDF i ručni e-mail/adresar su implementirani; stvarni SMTP/browser QA ostaje prema vrhu ovog dokumenta. Postojeći snimci zavise od dostupnog API firstSend konteksta. Ne koristiti sadašnju konfiguraciju ili originalni račun kao zamjenu za kontekst storna.
- Provjeriti punu invoice dijagnostiku/permissions na testnoj firmi i browser prikaz; stare račune dopunjavati samo kroz zaseban kontrolisani tok, bez ponovne fiskalizacije.

## Usklađivanje — poslije dopune okruženja

- Završeno lokalno: admin pregled i potvrda dopune isključivo nedostajućeg okruženja za već potvrđenu običnu prodaju bez računovodstvenih veza. Dopuna nije izvršena na stvarnim podacima; potreban kontrolisani DB rollback i browser/live QA.
- Ostale razlike se ne popravljaju ovim tokom: nedostajući lokalni/API račun, status, iznosi, identifikatori, KIF/nalog, avansi/ORDER/korekcije zahtijevaju zasebne poslovne tokove. Ne pozivati fiscalize kao generičku sinhronizaciju.
- Nastaviti potvrđeno istorijsko ENU mapiranje i ostale izvještaje, pa zasebno odobrene tokove za preostale klase razlika.


## Fiskalno usaglašavanje — poslije read-only kontrole

- Lokalno dostupan admin ekran Usaglašavanje. Prije upotrebe provjeriti poseban read ključ i permissions reports:read + invoices:read; kontrola ne mijenja fiskalni ključ ili podatke. Ručno provjeriti stvarni nalaz na povezanoj testnoj firmi.
- Sljedeće: detaljno razrješavanje razlika i kontrolisana sinhronizacija potvrđenih metapodataka bez izmjene POSTED KIF/naloga; pravila izdvajanja avansa/ORDER i istorijski ENU. Automatska sinhronizacija nije završena ovim korakom.
- API kontrola ima 500 prodajnih dokumenata po zahtjevu i traži uži period iznad limita. Nepotpuna API istorija nije dokaz usaglašenosti cijele firme.


## Klijentski izvoz — poslije podfaze 3c

- Završeno lokalno: Excel za sva tri postojeća portalska izvještaja; zajednički limiti/period/snapshot za CSV/A4/XLSX. Ranije stavke „prenijeti XLSX na portal“ su završene ovim korakom.
- Žurnali, presjeci kupac/operater/uređaj, istorijski ENU snimak, read-only API usaglašavanje, serverski PDF i ručni e-mail/adresar sada postoje. Preostaju kontrolisani QA i preostali poslovni tokovi razrješavanja razlika. Vizuelno provjeriti stvarni portalski izvoz i artikalni filter u browseru.


## Fiskalni promet — poslije podfaze 3b

- Lokalno A4 / PDF otvara čistu landscape štampu sa browser Save as PDF. Excel i štampa imaju zajednički zaštićeni loader. Provjeriti vizuelno duge nazive, više stranica i realni print preview.
- Pravi serverski PDF za prilog i direktno preuzimanje je dodat odvojeno od A4 browser štampe. Nastaviti direktni portal i ostale izvještaje po planu, uz API usaglašavanje i istorijski ENU.


## Fiskalni izvoz — poslije podfaze 3a

- Lokalno dodat agencijski XLSX sa sažetkom, računima, stavkama i PDV-om. Preostaje PDF istog obuhvata i prenos XLSX na direktni portal uz njegova prava. Zatim žurnal/korekcije i presjeci prema planu.
- Izvoz trenutno sinhron uz eksplicitne limite 5.000 računa/50.000 stavki. Za veće skupove potreban pozadinski posao; nema tihog odsijecanja. Browser provjera preuzimanja ostaje.


## Fiskalni promet — poslije podfaze 2c

- Lokalno dodati bočni pregled i filter POS kase na agencijskom fiskalnom prometu. Nastaviti istorijsko ENU mapiranje i zajednički prikaz na direktnom portalu. Ne koristiti današnji produkcioni profil za dodjeljivanje uređaja starim OFFICE računima.
- Preostaju API usaglašavanje, PDF/pravi XLSX izvoz, žurnal i ostali presjeci, adresar/slanje. Ručno provjeriti desktop/mobile prikaz detalja i vraćanje filtera.


## Fiskalni pregled — poslije podfaze 2b

- Agencijska serverska paginacija i SQL zbir su lokalno završeni. Prenijeti odgovarajuće paginiranje i na direktni portal, bez gubitka kanalnih/kasnih/artikalnih presjeka.
- Izvještaji i PDF/XLSX ostaju definisani u poglavljima 8 i 10 detaljnog plana. Implementirati jedinstven izvoz poslije ENU filtera i provjere obuhvata; ništa od planiranih dodatnih izvoza još nije završeno.


## Fiskalni promet — nastavak poslije faze 2a

- Lokalno dodat zajednički agencijski promet na `/agencija/pos/promet`, povezan sa POS izvještajem i izlaznim fakturama, nad istim readerom kao portal. Dva testa pokrivaju module/scope i pokušaj proširenja kanala preko URL-a.
- Nastaviti API usaglašavanje/sinhronizaciju iz faze 1 i puni obuhvat faze 2: ENU mapiranje/filter, objedinjeni server-side agregati i paginacija, bočni detalj i zajednički filteri na portalu. Trenutna lista dijeli prikaz po 50, ali reader i dalje čita cijeli filtrirani skup za obračun. Ne proglasiti punu fazu završenom.
- Ručno provjeriti na testnoj firmi da OFFICE faktura ulazi u Sva prodaja/Fakture, da je nema pod POS i da Test/Produkcija daju različite skupove. Nema automatske pretpostavke da stari dokument bez okruženja pripada produkciji.


## Fiskalni pregledi i izvještaji — nastavak faze 1

- Pratiti [detaljni plan](zadaci/fiskalizacija/PLAN_UNAPREDJENJA_FISKALNIH_PREGLEDA_I_IZVJESTAJA.md). Faza 1a lokalno završena: zajednički filter potvrđene prodaje, OFFICE_STORNO i eksplicitna produkcija/test na portalu i POS-u.
- Prije objave provjeriti stare dokumente bez `fiscal_environment`, bez nagađanja iz trenutnog profila firme. Takvi dokumenti se sada isključuju. Kontrolisano uskladiti samo iz potvrđenog API rezultata.
- Sljedeće: API ugovor i mapa kategorija/avansa/ORDER, read-only poređenje lokalnog i API zbira za isti obuhvat, pa bezbjedna sinhronizacija. Ne proglašavati fazu 1 završenom prije toga.
- Faza 2: zajednički pregled svih faktura/POS-a u agenciji i portalu, ENU i poslovne jedinice, paginacija i bočni detalj. Faza 3: PDF/XLSX i presjeci. Faza 4: adresar i ručno slanje. Browser QA ovih izmjena nije izvršen.

## Agencijske izmjene globalnih partnera — objava 18.11.2026.

- Implementirano lokalno: Uredi za moju agenciju, čuvanje zasebne agencijske verzije uz isti partner ID i dosljedan prikaz/pretraga. Za produkciju primijeniti `20261118170000_agencija_komitent_izmjene`, generisati Prisma i restartovati aplikaciju. Lokalna migracija je završena.
- Ručno provjeriti ekran: promijeniti naziv/adresu jednog globalnog partnera, pronaći ga po novom nazivu, otvoriti izvod/nalog i potvrditi da se koristi agencijski prikaz. Druga agencija mora vidjeti original. DB rollback i automatske regresije pokrivaju podatke i izolaciju; nijedan stvarni partner nije mijenjan u ovoj sesiji.


## Partneri — pretraga 18.11.2026.

- Dodati Obriši/Vrati partnera uz filter Obrisani i potvrdu; pretraga dobila standardni izgled. Provjeriti vizuelno u browseru. Nijedan poslovni partner nije obrisan u ovoj sesiji.

- Implementirani serverska pretraga, filteri vidljivosti/porijekla i paginacija po 50 redova na Nalozi → Partneri. Provjeriti u pregledniku pretragu naziva/PIB-a, Uredi za sopstvenog partnera i vidljive labele modala u izvodima. Kanonske globalne podatke uređuje administrator platforme; agencija može čuvati svoju verziju.


## MAPR računi van PDV-a — provjera 18.11.2026.

- Ispravljeno odbijanje SEP računa bez poreskih redova uz eksplicitni `issuerInVat=false` i usaglašene ukupne iznose. Ponoviti deset neuspjelih DIGITELLA računa iz postojećeg izvještaja; provjeriti redove bez PDV-a i eventualna nedostajuća konta. U ovoj sesiji računi nijesu upisivani.


> Lista otvorenih zadataka. Kad se nešto završi, prebaci u
> [`CURRENT_STATE.md`](CURRENT_STATE.md) i dopiši u [`SESSION_LOG.md`](SESSION_LOG.md).

## Klijentska dokumentacija — aktivacija i proba

- Podesiti zasebnu Microsoft OAuth aplikaciju i vrijednosti iz `.env.example`, primijeniti migraciju na ciljnoj bazi i restartovati aplikaciju. Povezati OneDrive agencije i jednu testnu firmu. Dodijeliti klijentu pravo Dokumentacija.
- Provjeriti slanje sa računara i fizičkog telefona, posebno snimanje QR-a, direktno dodavanje skena na OneDrive, otvaranje originala iz KUF-a i naloga te arhiviranje u sve tri KUF destinacije. Klijentski prijem KIF-a i izvoda ostaje za povezivanje sa odgovarajućom obradom.

## Mail izvodi i OneDrive

- Primijeniti migraciju `20261114160000_izvodi_onedrive_arhiva` na produkciji, generisati Prisma klijent i restartovati aplikaciju. Povezati bankovni folder za testnu firmu i godinu i provjeriti original poslije prvog knjiženja iz stvarnog maila.
- Provjeriti pregled i zbirni uvoz iz stvarnog OneDrive foldera banke i uporediti brojače na početnom pregledu sa folderima testne firme.

## Specifikacija — klijentska dokumentacija, KUF i OneDrive

Osnovni KUF tok je implementiran lokalno. Provjere na stvarnom OneDrive-u su iznad.

1. **Povezivanje OneDrive-a.** Agencija povezuje svoj OneDrive, a za svaku firmu bira postojeći folder. Čuvati identifikatore diska i foldera. Backend provjerava agenciju, firmu, dodjelu i pravo slanja prije nego što otvori kratkotrajnu sesiju za jedan fajl u `firma/godina/primljeno`. Preglednik šalje bajtove na OneDrive. Prvo potvrditi direktan upload na stvarnom tipu OneDrive naloga sa desktopa i telefona. Ako direktan transfer ne radi, provjeriti prosljeđivanje toka podataka kroz server bez upisa na disk.
2. **Evidencija prijema.** U PostgreSQL-u čuvati agenciju, firmu, poslovnu godinu, pošiljaoca, kategoriju, napomenu, naziv, OneDrive ID fajla, QR/MAPR link, status i vezu s obradom. Prikazati prijem tek poslije serverske potvrde fajla na očekivanoj lokaciji. Ponovljena potvrda ne smije napraviti drugi zapis, a isti naziv ne smije prepisati drugi dokument. Pregled i preuzimanje prolaze provjeru prava. Auditirati prijem, dopunu, povezivanje i premještanje. Uskladiti migraciju, Prisma šemu i company-purge. Trajno brisanje firme uklanja pripadajuće zapise iz baze, uz zasebnu eksplicitnu odluku o originalima na OneDrive-u.
3. **Klijentski portal.** Dodati Dokumentaciju uz postojeću prijavu i dodijeljenu firmu. Na računaru prikazati Odaberi fajlove, na telefonu i Slikaj dokument. Preuzeti višestranično fotografisanje, pregled, rotaciju i kadriranje iz starog portala. Više strana istog računa čini jedan PDF, a više zasebnih fajlova šalje se sa potvrdom po fajlu. Klijent potvrđuje godinu i kategoriju te po želji upisuje napomenu. Izvorne bankovne fajlove sačuvati u izvornom formatu. U Poslato prikazati prijem, zahtjev za dopunu sa komentarom i obradu.
4. **Posebno snimanje QR-a.** Za fotografisani fiskalni račun otvoriti korak Slikaj QR kod i prikazati potvrdu čitanja. Ponuditi lijepljenje fiskalnog linka i evidentirati „QR nedostaje” ili „QR nečitljiv” kada klijent ne može dostaviti čitljiv kod. Primiti dokument u svakom slučaju. Provjeravati da je link podržani MAPR link prije upotrebe. „Pošalji samo QR” je zapis bez originalnog fajla, vidljiv u aplikaciji i bez fizičkog fajla u OneDrive folderu. Za obavezni korak dovoljno je sačuvati rezultat čitanja uz račun. Posebnu QR fotografiju čuvati kao prilog samo ako se potvrdi da je potrebna.
5. **Obrada kod agencije.** U Primljenoj dokumentaciji prikazati original, QR status, kategoriju i mogućnost dopune. Za Uvezi u KUF prvo koristiti potvrđeni MAPR link, a zatim postojeći `decodeInvoiceQrFile` nad fajlom ako nema linka. Kod nečitljivog QR-a ili neuspjelog MAPR uvoza omogućiti ručni unos iz istog dokumenta. Oba toka povezuju izvor sa konkretnim KUF računom uz postojeću provjeru duplikata, prava i otvorenih perioda. Ako je račun već u KUF-u, ponuditi potvrdu veze sa postojećim računom. Uvoz i povezivanje ostavljaju original u Primljeno do uspješnog knjiženja.
6. **Arhiviranje nakon knjiženja.** U transakciji koja proknjiži povezani KUF račun evidentirati zahtjev za premještanje, uključujući naknadnu dopunu već proknjiženog naloga. Poslije potvrde transakcije pozadinski posao premješta isti OneDrive fajl. Godina i mjesec dolaze iz stvarne KUF knjige, a podfolder iz njene vrste. Virmani idu u `firma/godina/ulazni/MM`, Kartica u `firma/godina/ulazni/MM/kartica`, Gotovina u `firma/godina/ulazni/MM/gotovina`. Mapirati po identifikatoru vrste KUF-a i potvrditi mapiranje dodatnih vrsta prije premještanja. Po grešci prikazati „Proknjiženo · čeka premještanje” i ponoviti samo premještanje. Posao mora prepoznati da je fajl već na cilju ako je pao poslije uspješnog OneDrive poziva. Predloženo ponašanje pri vraćanju u nacrt ili brisanju povezanog računa je povratak fajla u Primljeno uz audit. Provjeriti oba toka i otkazati zastarjeli zahtjev prije premještanja.
7. **Otvaranje originala iz KUF-a i naloga.** Na KUF računu prikazati Otvori original. Na konkretnoj stavci naloga prikazati istu akciju kroz postojeću vezu `kuf_entry_id` i provjeriti pristup firmi i izvornom dokumentu. Pristupiti fajlu preko identifikatora OneDrive diska i fajla prije i poslije premještanja unutar istog diska. Za zapis samo sa QR-om prikazati Otvori fiskalni link.
8. **Skenovi dodati direktno na OneDrive.** Periodično pregledati samo povezane foldere `firma/godina/primljeno` i dodati ručno ubačene podržane fajlove u Primljenu dokumentaciju. Dodati i dugme Osvježi iz OneDrive-a za provjeru na zahtjev. Upis i osvježavanje koristiti zajedničku jedinstvenu vezu diska i fajla u okviru povezane agencije, tako da portalski upload, sinhronizacija i ponovni pregled istog fajla ne stvaraju duplikate. Evidentirati izvor OneDrive i vrijeme otkrivanja, uz kategoriju koju knjigovođa može odabrati pri obradi. Original ostaje na OneDrive-u. Koristiti isti QR uvoz, ručni unos i arhiviranje tek poslije knjiženja.
9. **Prihvat.** Na jednoj testnoj firmi provjeriti desktop i telefon, višestranični PDF, zaseban QR, ručni unos bez QR-a, dopunu, odbijen pristup drugoj firmi, neuspjeli upload, duplikat, zaključan period, sve tri KUF destinacije, naknadno knjiženje i oporavak poslije OneDrive greške. Provjeriti sken ručno ubačen u Primljeno, višestruko osvježavanje bez duplikata i otvaranje istog originala iz KUF-a i stavke naloga poslije premještanja. Potvrditi da fajlovi ne zauzimaju disk servera i da se uvijek mogu otvoriti iz aplikacije. Pokrenuti TypeScript provjeru, relevantne KUF testove, company-purge provjeru i probu trajnog brisanja testne firme. Prva potpuna obrada je KUF. Klijentski prijem može obuhvatiti izlazne račune, izvode i ostalo, a njihovo automatsko arhiviranje treba vezati za odgovarajuće tokove obrade naknadno.

## Prioritet 0 — neposredni nastavak
- Poslije objave fiskalnih admin pregleda izdati odvojeni globalni čitač sa
  `platform:fiscal-read`, `invoices:read`, `reports:read`, `exchanges:read` i
  `requests:read` (bez pojedinačnih firmi). Zamijeniti samo serverske postavke
  čitača i provjeriti detalj/QR, promet i njegove dokumente, istoriju i dnevnik.
  Nema nove migracije, backfill-a ni izmjene ključa za fiskalizaciju.
- Objaviti dopunu **Admin sajta → Deploy sajta** sa osmim ciljem:
  Summasummarum.me — glavni sajt. Serverski helper/backup/sudo već instalirani,
  glavni sajt ready=true; novi web izbor čeka odobreni commit/push i deploy
  knjigovodstva. Postojeća verzija `2b1b47d` je uspješno objavljena iz panela.
  Za glavni sajt koristi se /home/deploy/deploy.sh nad /var/www/app.
- Za glavni sajt trajno poštovati izuzetak vlasnika: ne dirati
  public/summasummarum/downloads/bank-statement-downloader.zip. Lokalna izmjena
  samo tog fajla ne blokira deploy; upstream promjena/brisanje ZIP-a blokira
  automatsko ažuriranje radi zaštite fajla. Ne koristiti stash/reset/restore.
- Noćni obuhvat i dalje su četiri PostgreSQL baze. Rahmetli, Dokumenta i
  glavni sajt imaju MySQL kopije prije deploya; njihov noćni obuhvat je
  zaseban dogovor. Prvi stvarni deploy glavnog sajta ostaje operativna provjera.
- Špedicija: pregledati i sačuvati/uskladiti postojeće izmjene u
  backend/package-lock.json i frontend/package-lock.json na serveru.
  Dugme je do tada namjerno blokirano. Ne odbacivati korisnikove izmjene.
  Royal/Špedicija adaptacije za neinteraktivni tok su završene; ako se
  izvorna skripta promijeni, provjeriti je prije ažuriranja njenog hash-a.
- Noćni backup sve četiri produkcijske baze je AKTIVAN u 03:00
  Europe/Podgorica: lokalne i OneDrive šifrovane kopije; 30 dana; brisanje
  tek nakon uspješnog slanja/preuzimanja/provjere iste baze. Prvi prolaz i
  puno vraćanje sve četiri baze su provjereni. Pratiti prvi zakazani prolaz
  14.11.2026. preko `summa-backup.timer` i `/var/lib/summa-backup/last-run.json`.
  Vlasnik treba trajno da čuva odvojeni ključ sa Maca. Email/chat obavještenja
  o greškama ostaju opcioni dogovor; servis već bilježi greške i ponavlja pokušaj.
- U Podešavanja → Poreska prijava unijeti zajednička konta obaveza 16 i 37.
  Provjeriti početni ranije nepriznati dug i pregled isplata po kontima.
  Nova prijava automatski preuzima dostupne 16/37; na sačuvanoj izabrati
  Preuzmi iz podešenih konta pa Sačuvaj prijavu. Nejasna preknjiženja/storna
  traže provjeru ili ručni unos. Implementirano bez migracije; unit/DB/SSR/XML
  provjereni, interaktivni browser pregled čeka važeću korisničku sesiju.
- Podesiti stvarna konta u Završni račun → Podešavanja → Poreska prijava.
  Nova prijava preuzima šemu; postojeća koristi Preuzmi iz podešenih konta pa
  Sačuvaj prijavu. Reprezentacija 19 računa višak iznad 1% prihoda klase 6,
  članarine 20 iznad 0,1%; provjeriti pregled troška/limita/viška prije čuvanja.
  Server: migrate deploy za 20261108140000_porez_dobit_konta, generate/restart;
  lokalno završeno. Browser prikaz potvrđen; stvarna šema ostaje korisniku.
- Kontrole završnog računa imaju novu grupu Osnovna sredstva: par amortizacija,
  obavezna amortizacija/puno pokriće perioda i upozorenje za nacrte. Otvoriti
  Kontrole za stvarnu firmu/godinu i pratiti link ka nedostajućem obračunu.
  Bez OS view prava prikazuje se neprovjerena kontrola. Nema migracije.
- Porez na dobit je implementiran u Završnom računu: ručni PD + PG1/PG2,
  automatski obračun, čuvanje po godini i XML sačuvane verzije. Nakon lokalne
  prijave proći unos/Save/reload/download u browseru; postojeća sesija je istekla.
  Prije predaje provjeriti probni XML uvoz na poreskom portalu, uključujući
  poreski period, vrstu prijave i identitet obveznika. Nije potvrđen portal XSD.
  Nova prijava preuzima rezultat prije poreza iz A244 bilansa uspjeha; za
  postojeću koristiti Preuzmi dobit/gubitak iz bilansa. Polja 5/6 se preuzimaju
  iz A210a i potvrđenog OA; na postojećoj prijavi kliknuti Preuzmi amortizaciju
  u polja 5 i 6. Bez potvrđenog OA iznos 6 provjeriti/unijeti ručno. Provjeriti Enter kroz
  unose i PG dodatke. Za 2027 prvo uskladiti propise/obrazac; automatsko
  knjiženje poreza nije dio ovog koraka. Server: migrate deploy za
  `20261108120000_porez_dobit_prijava`, generate i restart; lokalno završeno.
- Epsilon je dodat u Uvoz iz drugog programa. Izabrati početne C/D kolone
  iste godine ili završni SALDO I/J prethodne; potvrditi izvorni datum/firmu.
  Zaključni list i zbirni dobavljači su provjereni na stvarnim uzorcima.
  Pri stvarnom uvozu dodati i zbirne kupce za nenulti 2020 (isti raspored);
  bez razrade pregled radi ali čuvanje je blokirano. I.D. nije PIB, partneri
  se biraju ručno. Prošli unit/TSC/ESLint/npm test i rollback DB/API regresije;
  izbor programa je korisnik potvrdio. Puni upload/Save browser prolaz ostaje.
  Nema migracije ili nove env postavke.
- Primatech početno stanje je implementirano: Nalozi → Početno stanje →
  Uvoz iz drugog programa → Primatech. Izabrati firmu/godinu, početni nalog i opcione zbirne
  partnere/zaključni list; pregledati konta/partnere/upozorenja, potvrditi nacrt.
  Razlike u centima rješavaju se u editoru prije knjiženja. Prošli parser,
  TSC/ESLint/npm test i DB rollback API/SSR. Prvi interaktivni browser prolaz
  ostaje; browser host nije dostupan. Nema migracije ili nove env postavke.
  Pantheon, Primatech formiranje naloga samo iz zaključnog lista i uvoz
  istorijske razrade računa/prometa ostaju zasebni koraci uz njihove uzorke.
- Zatvaranje stavki je implementirano u Nalozima, uz pristup sa kartice partnera.
  Ekran sada prvo bira jednog partnera i automatski mijenja njegovu tabelu.
  Prvi korisnički prolaz: izabrati partnera/konto/datum, po potrebi Uskladi veze
  izvoda ili Preuzmi razradu ranijeg automatskog početnog stanja, zatim ručno/
  tačan iznos/predlog po starosti. Provjeriti poništavanje i predlog na izvodu.
  Na serveru primijeniti 20261102120000_zatvaranje_stavki i
  20261102123000_zatvaranja_datum_ponistavanja, generate i restart. Lokalno gotovo.
- IOS meni i pojedinačna/grupna štampa su implementirani. Korisnički prolaz:
  Izvještaji → IOS → datum/filteri → označiti partnere → Štampaj izabrane IOS-e.
  Kartica partnera ima Štampaj IOS. Provjeriti stvarni browser print preview,
  posebno višestranični partner i odvajanje partnera na nove stranice.
- Ručno uneseno zbirno početno stanje bez izvora za sada ostaje nerazrađeno;
  poseban unos njegove istorijske razrade nije dio ovog toka.
- Višestruki izbor otvorenih stavki u editoru naloga je implementiran:
  označiti račune pa Prenesi izabrane račune. Prvi račun ide u aktivni red,
  ostali na kraj naloga; provjeriti iznose prije F8/F9. TSC/ESLint prolaze;
  interaktivni QA ostaje jer browser host nije dostupan.
- Za globalna radna mjesta na serveru primijeniti
  `20261101140000_globalne_pozicije_summa` preko `npx prisma migrate deploy`,
  zatim generate/restart. Lokalno je uvezeno svih 27 sa sajta bez dupliranja
  četiri postojeća reda; sa Knjigovođom ukupno 28. Deploy skripta trenutno
  ne primjenjuje migracije; `.env` se ne mijenja.
- Ručni editor naloga izvoda je završen: Predlog naloga → Edituj nalog →
  Sačuvaj (F8) → Proknjiži (F9). Ispravljeno čuvanje nakon Entera na prazan
  red i lažna oznaka nesnimljenih izmjena pri samom fokusu. Korisnik može ispraviti izvod 3
  prema originalnoj dokumentaciji; parser više ne blokira ispravan ručni nalog.
  Stvarni iznosi nijesu automatski korigovani. POSTED prvo vratiti u nacrt.
  Na produkciji primijeniti `20261101120000_bank_manual_journal`, generate i
  restart; lokalno završeno. Nema nove `.env` postavke. Dorada parsera za
  stare CKB 3/9/10 ostaje zasebna uz originalne PDF fajlove.
- Ispravljena READY kontrola izvoda i grupno knjiženje: refresh programa,
  zatim Proknjiži spremne. U AUTO režimu matematički neispravni su Za provjeru i
  preskaču uz poruku; čuvanje/pravila/import više ih ne označavaju READY.
  Stari CKB izvodi 9/10 zahtijevaju originalne 009.pdf/010.pdf za preciznu
  doradu parsera i kontrolisani ponovni uvoz; sami iznosi nijesu mijenjani.
  Živa dijagnostička proba poništena je u cijelosti; nema migracije/.env izmjene.
- CBCG pretraga izvoda je implementirana i korisnik je 2026-11-01 potvrdio da radi. U Chrome/Edge Reload postojećeg
  `browser-extensions/irms-helper` na 1.1.0, odobriti CBCG pristup ako se traži
  i osvježiti program. Provjeriti cijeli korisnički tok na nepovezanom računu:
  dugme CBCG, eventualni ručni OK, povrat podataka/zatvaranje taba i potvrda
  partnera. Novi čitač je potvrđen na živom sajtu, a protokol/SSR/DB rollback
  provjere prolaze. Nema migracije niti .env promjene.
- Grupna Zamjena konta je implementirana u Nalozima, bez migracije/.env promjene.
  Prikaži stavke pa Potvrdi zamjenu mijenja postojeća POSTED knjiženja aktivne
  firme/godine i izabrane vrste, uz opcioni period, audit i sinhronizaciju izvoda.
  Nakon deploya provjeriti prvi namjerni korisnički prolaz 4140 → 4147 / Izvodi.
  Automatski izvori drugih zaštićenih modula zadržavaju svoje tokove ispravke.
- Rasknjižavanje izvoda je implementirano bez migracije: Vrati u nacrt na izvodu
  ili nalogu, ispravka/čuvanje predloga i Proknjiži izvod koriste isti nalog/broj.
  Draft alokacije ne zatvaraju fakture; mail automatika ne preuzima rasknjižen
  izvod. Nakon deploya provjeriti prvi namjerni korisnički UI prolaz na otvorenoj
  godini/periodu. Izbor konta i povezivanja je postojeća forma; split alokacije
  jedne stavke na više faktura dostupne su kroz ručni nalog i Zatvaranje stavki.
- Uvoz pazara VG/Summa implementiran na postojećoj KIF formi. Pri deployu,
  uz zaustavljenu aplikaciju, primijeniti 20261030090000_fiskalni_portali_pazar,
  generisati Prisma i pokrenuti `npm run fiscal-portals:key` prije builda/restarta.
  Sačuvati ključ uz backup. Administrator na pravoj firmi bira provajdera/nalog
  u KIF/KUF → Podešavanja → Fiskalni portali. Server nije mijenjan; živi browser
  prolaz preuzimanja i prvog namjernog KIF upisa ostaje nakon podešavanja firme.
  Preknjižavanje pazara na kupce pokriva postojeća šema kontiranja.
  Izvještaj iz budućeg Fiscal API-ja ostaje odvojeno.
- MAPR format datuma ispravljen: zahtjev ide bez milisekundi, a greške nose
  HTTP status. Poslije preuzimanja ispravke restartovati server (uključujući
  lokalni dev zbog instrumentation timera), pa ponoviti neuspjelu SEP obradu iz
  Dashboard → Automatski obrađena dokumenta; istorijske greške se ne prepisuju.
- Mail nalozi lokalno prebačeni u bazu. Pri produkcijskom prelasku primijeniti
  `20261029110000_agencija_mail_nalozi` i `20261029120000_mail_automatika_opt_in`,
  generisati Prisma pa pokrenuti `npm run mail:migrate-env` sa postojećim
  serverskim .env. Komanda čuva novi ključ, prenosi nalog/postavke/istoriju,
  potvrđuje read-only vezu i tek zatim uklanja stare IMAP ključeve. Koraci za
  PM2 su u docs/accounting/izvodi.md. Sačuvati serverski MAIL_ENCRYPTION_KEY uz
  backup; server tokom lokalne implementacije nije mijenjan.
- Domaća/ino KIF/KUF konta su implementirana bez migracije. U postojećim šemama
  dopuniti Ino partner (npr. kupci 2030, dobavljači 4340), po firmi ili templateu;
  za ino partnera nema prećutnog korišćenja domaćeg konta. Raniji nalozi ostaju.
- Rasknjižavanje plata završeno: Vrati u nacrt sinhronizuje nalog i obračun;
  Proknjiži uz nacrt ponovo koristi isti broj. Nema migracije. Detalji i QA
  su u CURRENT_STATE; zaključavanja i zavisni obračuni ostaju zaštićeni.
- Avansni fiskalni UI implementiran je u Robnom/portalu: avans, konačni račun
  sa vezom, negativno umanjenje i štampa. Pri deployu sajta primijeniti
  `20261023090000_avansni_racuni` i `20261023110000_avans_kontiranje_snapshot`,
  generisati Prisma i restartovati. Prije live
  provjere uskladiti Fiscal API server sa `AddAdvanceInvoiceWorkflow` i
  `AddAdvanceFinalStornoRestoration`; lokalni testovi sajta ne pozivaju PU.
  Šema avansnih konta u Robno → Podešavanja povezana je sa nalozima i KIF-om
  avansa/umanjenja, uz snimak izvornih konta i nastavak bez novog fiskalnog slanja.
  Naredno: kontrolisani storno/obnova (`ReturnToAdvance`) na sajtu i eksplicitno potvrđen
  testni PU prolaz. Generički robni storno avansa/vezanog konačnog je blokiran.
  ORDER/sumarni workflow se ovim korakom ne implementira.
- Template firma za knjiženje je implementirana. Pri deployu primijeniti `20261018190000_agencija_knjizenje_template`, regenerisati Prisma i restartovati aplikaciju. Administrator zatim bira izvor u Podešavanja → Agencija. Izbor nije automatski aktiviran ni za jednu agenciju; lokalni QA izbor vraćen je na početno stanje. Provjeriti prvi produkcijski uvoz/knjiženje preko templatea.
- Teme su implementirane: pri produkcijskom deployu primijeniti `20261016060000_korisnicka_tema`, regenerisati Prisma i restartovati aplikaciju. Birač uz korisnika čuva sopstvenu paletu/režim. Stvarna browser prijava admin/klijentskim/fiskalnim nalogom ostaje dopunski QA tih uloga; postojeća agencijska sesija korišćena je za detaljan prolaz modula.
- SEP automatika je implementirana u Podešavanja na `/agencija/podesavanja/sep-automatika` (rezultati u Dashboard → Automatski obrađena dokumenta): opt-in po firmi, redni noćni rad, IKOF preflight, mjesečni KIF i konačno knjiženje/dopuna istog naloga. Na produkciji primijeniti `20261016040000_sep_automatika` i prethodnu `20261014120000_agencija_sep_sertifikati`, regenerisati Prisma i restartovati. Osigurati trajan `SEP_ENCRYPTION_KEY` izvan baze; podaci sertifikata i lokalni ključ se ne prepisuju u git. `SEP_AUTOMATION_ENABLED=false` gasi timer; production ga podrazumijevano pokreće, a `true` omogućava i dev timer.
  Administrator zatim bira firme/sertifikat/KIF vrstu; nijedna firma nije automatski uključena. Prvi živi Linux/SEP prolaz i nadzor noćnog rezultata ostaju produkcijski QA. Testovi koriste simuliranu mrežu i stvarni DB rollback. Excel se ne arhivira niti automatski preuzima na korisnički računar.
- KUF cache implementiran: pri deployu primijeniti `20261011170000_mapr_import_podaci` i `20261012090000_mapr_import_cleanup`,
  generisati Prisma klijent i restartovati aplikaciju. Raniji pokušaji bez punog
  snapshot-a još jednom zahtijevaju MAPR; novi nastavljaju iz baze nakon izbora konta.
- Putni nalozi implementirani pod Blagajnom. Pri deployu primijeniti
  `20261011120000_putni_nalozi`, `20261011150000_putne_relacije_drzave` i `20261012100000_putni_nalozi_knjizenje`, generisati Prisma klijent i restartovati aplikaciju.
  Podesiti domaću dnevnicu/cijenu goriva i eventualne korekcije stranih dnevnica po firmi, šemu knjiženja i dodijeliti radnicima prava `putni_nalozi:post` + `nalozi:post`.
  Za putovanja u aktivnoj šemi koristiti obračun PN i odvojenu isplatu ili povezivanje izvoda.
- Mail import više ne bilježi logotipe i poruke bez podržanih priloga. Stare SKIPPED evidencije na produkciji ostaju do zasebnog čišćenja.
- Deploy KUF brisanja: primijeniti `20261011120000_kuf_journal_line_link`, generisati Prisma klijent i restartovati aplikaciju. Stara knjiženja bez veze sa računima zahtijevaju ponovno knjiženje KUF-a prije pojedinačnog brisanja.
- Deploy: `20261007140000_invoice_rate_posting_rules`; šema izlazne fakture sada podržava redove prihoda/PDV-a po stopama. Agencija podešava konta; promjena ne prepravlja stare naloge.
- Plate: grupno kopiranje izabranih firmi u drugi mjesec završeno je na
  `/agencija/plate/kopiranje`, nezavisno od aktivne firme; kopije su CALCULATED.
  Zasebno provjeriti stvarne poreske postavke, ostale vrste osnovica i prihvat IOPPD XML-a na portalu; fiksne testne stope i tehnički XML test to ne potvrđuju.
- Brisanje završene kalkulacije implementirano uz poništenje lagera i uklanjanje zasebnog naloga/KUF računa iz aktivnih evidencija. Nije potrebno mijenjati bazu. Naknadni promet i raspodjele plaćanja moraju se prethodno razriješiti.
- Deploy: `20261003200000_agency_financial_templates` prenosi šeme završnog računa na agenciju. Ako postoje višestruke šeme istog tipa unutar agencije, potrebno je prvo usklađivanje; migracija ih ne bira proizvoljno.
- Pri deployu primijeniti `20261003190000_minimum_posting_account_length`, generisati Prisma klijent i restartovati aplikaciju. Kratka konta su sintetička; sistemske šeme koriste 5220/5250. Postojeće korisničke šeme sa kratkim kontima treba ručno uskladiti prije sljedećeg knjiženja.
- Radna mjesta i ugovori o radu implementirani. Pri deployu primijeniti
  `20261003150000_radna_mjesta_ugovori`. Dopuniti podatke zaposlenih i opise
  radnih mjesta; fiksni tekst ugovora preuzet iz starog sajta, pravna revizija
  predloška ostaje odvojena od tehničke implementacije. Aneksi nisu uključeni.
- Rokovi implementirani bez emailova. Pri deployu primijeniti migraciju
  `20261003090000_rokovi` i `20261003110000_rokovi_kontrolna_lista`; administrator provjerava obaveze i početni mjesec
  praćenja po firmama. Ranije nezavršene obaveze imaju upozorenje i poseban pregled.
  Dokumentacija i ostali zadaci nisu u obimu.
- Statistika rada agencije implementirana je bez nove migracije; periodični
  dokumenti i obračuni su odvojeni od trenutnog broja zaposlenih i ugovora.
- Upozorenja za preskočene brojeve izvoda implementirana su bez nove migracije.
  Kontrola počinje od 1; kod preuzetih firmi provjeriti raniju evidenciju van programa.
- Profil agencije i povezivanje ugovora su implementirani. Pri deployu primijeniti
  migracije 20261002120000 i 20261002140000; administrator zatim dopunjava stvarne podatke.
  Postojeći ugovori preuzimaju dopunu samo uz izričito osvježavanje podataka strana.
  Dostavljeni predložak sa 13 članova je povezan; za svaki ugovor provjeriti
  datum zaključenja, početak primjene, cijenu, način plaćanja i nadležni sud.
- Nakon push-a provjeriti rezultate XSD testa na Linuxu, macOS-u i Windowsu
  u GitHub Actions. Dalje širiti browser E2E,
  ručni browser QA PDV prijave i svih tokova koji mogu naići na zaključan period;
  postojeći novi testovi pokrivaju navedene tokove knjiženja, ne svaki endpoint.
- OFFICE potpuni storno je implementiran. Nakon deploya provjeriti stvarni Fiscal
  API Test tok: kreiranje, potvrdu, prekid odgovora i nastavak istog storna,
  štampu, knjiženje korektivnog nacrta i preuzimanje u KIF. Lokalna DB regresija
  koristi simulirani API i rollback; nije slat produkcijski fiskalni zahtjev.
- **Poreska amortizacija:** godišnja stanja, klasifikacija postojećih sredstava,
  promjene, obračun/revizije, potvrda, kontrolisano vraćanje u nacrt i brisanje, poništavanje prenosa,
  prenos i OA štampa su implementirani. Slijede djelimična otuđenja i
  rashodovanje bez prodaje. Automatsko preuzimanje potvrđenih nabavki/prodaja
  i poseban ekran prodaje su implementirani; preostaju ulaganja i povezivanje
  već postojećeg isknjiženja / obaveznih analitičkih dimenzija.
  Na produkciji primijeniti `20260929100000_os_poreska_amortizacija`.
- **Osnovna sredstva, nastavak faze C:** vraćanje posljednjeg zavisnog obračuna
  u nacrt, fizičko uklanjanje njegovog automatskog AM naloga/pokrića i brisanje
  nacrta su implementirani. Za produkciju primijeniti nove OS migracije i
  završiti interaktivnu UI provjeru čuvanja, knjiženja, vraćanja, brisanja
  i poništavanja poreskog prenosa. Zastarjele revizije pri ispravkama su blokirane.
- Na produkciji primijeniti `20260926140000_firma_mail_podesavanja` i
  `20260927120000_mail_izvod_obrade`, regenerisati Prisma klijent i restartovati
  aplikaciju. Pristup sada određuju mail nalozi u bazi; slijediti novi prelazak iznad.
- Uvoz filtriranih mail priloga na klik, statusi i zaštita od ponavljanja/
  premještanja su implementirani. Sljedeće: korisnička provjera uvoza za banke,
  dnevna obrada u 10:00 i knjiženje spremnih mail izvoda su implementirani.
  Deployovati i provjeriti prvi rezultat u Dashboard → Automatski obrađena dokumenta.
  Produkcijski BANK_AUTOMATION_ENABLED=true; deploy skripta ga postavlja pri restartu.
  Šifrovani mail nalozi i izbor po firmi završeni su 2026-10-29; nove naloge
  treba eksplicitno uključiti u automatiku ako je potrebna.
- Na produkciji primijeniti migraciju `20260923120000_opsti_virmani`, dodijeliti
  radnicima potrebna prava za novi modul i uraditi probnu štampu tri opšta
  virmana na stvarnom obrascu. Lokalni ekran je statički provjeren; puna browser
  provjera čuvanja/štampe ostaje nakon ponovne prijave jer je sesija istekla pri
  restartu razvojnog servera.
- Na produkciji primijeniti migraciju
  `20260921120000_agency_email_reply_to`, potvrditi da je centralni SMTP nalog
  ovlašćen za slanje sa `admin@summasummarum.me` i izvršiti probno slanje sa
  agencijske stranice Email podešavanja.
- Probno uvesti XML završnog računa bez podnošenja prijave: provjeriti BS/BU/SA
  i uporedne kolone, identifikator `MaticniBroj`, ISO datume i nulte nekorišćene
  sekcije. Izvoz i XSD test postoje. Izvoz arhiviranog snapshot-a nije dio ove faze.
- Ručno QA provjeriti uključivanje fiskalizacije postojećoj firmi agencije, PIB
  detekciju, odbijanje zahtjeva i odobrenje transfera na testnoj firmi, kao i
  uslovno dugme **Fiskalizacija** na postojećem klijentskom dashboardu.
- Ručno end-to-end QA provjeriti stvarne fiskalne operacije direktnog portala:
  POS prodaju, retry istog dokumenta, puni storno, OFFICE fakturu i termalnu
  štampu. Statički i responsive QA portala je završen. Konfiguraciju sertifikata,
  ENU-a, operatera, aktivacije i suspenzije i dalje zadržava platformski admin.
- Na produkcijskom serveru potvrditi aktivni commit i deployovati najnoviji
  `main`, uključujući zaštitu kontekstnih redirecta od internog
  `localhost:3004`. Provjeriti da li je migracija
  `20260819170000_uskladi_kontni_plan_sa_excelom` već primijenjena, zatim
  provjeriti PM2, HTTP i Fiscal API vezu.

## Prioritet 1 — POS druga faza
- Dodati produkcijsku Fiscal API rutu za prijavu početnog gotovinskog depozita; POS ekran trenutno bezbjedno podržava Test.
- Ručni mobile QA: artikli, korpa, plaćanje, Test fiskalizacija i štampa.
- Ručni QA dnevnog/periodičnog POS izvještaja, smjenskog presjeka i termalne browser štampe na stvarnom 58/80 mm printeru; zatim reprint audit agencijskog POS-a i POS Agent. Direktni portal već auditira otvaranje A4 i termalne štampe. Djelimični POS povrat ostaje nakon što ga podrži Fiscal API.
- Ručno učitati `browser-extensions/irms-helper` u Chrome/Edge i potvrditi
  selektore na aktuelnoj IRMS pretrazi i detalju subjekta. Ako produkcijski
  domen nije pokriven manifestom, dodati njegov tačan HTTPS obrazac.

## Prioritet 2 — Stabilizacija KIF/KUF
- QA za edit/delete neproknjiženih računa.
- Kontrole i upozorenja za duplikate računa.
- Kontrole zbirnih iznosa (osnovica + PDV = ukupno po stopama).
- Ručni QA grupnog ponovnog KUF importa kada novi dobavljač nema zapamćeno
  konto knjiženja, uključujući više računa istog PIB-a; istim testom provjeriti
  progres velikog importa, lokalno preskakanje duplikata, ponavljanje MAPR
  grešaka i CSV izvještaj.
- Print kolone i prelom za knjige sa mnogo redova.
- Test za djelimično knjiženu knjigu i dopunu postojećeg naloga.
- Ručni QA poruke za sporni KUF račun sa razlikom većom od jednog centa.
- Ručni end-to-end QA dnevnog i mjesečnog pazara: poreska razrada, načini
  naplate, zabrana preklapanja po kasi, izmjena/brisanje nacrta, knjiženje po
  podešenim kontima i ulazak u izlazni PDV.

## Prioritet 3 — Testovi
- Automatsko knjiženje KIF/KUF po šemi.
- Dopuna postojećeg naloga naknadnim računima.
- Validacija analitičkih konta i obaveznog partnera.
- Bruto bilans (početno stanje, subtotali, ukupno).

## Prioritet 4 — Sljedeći moduli (po prioritetu)
- **Izvodi i automatsko knjiženje.** Prva MVP osnova postoji: tabele, uvoz,
  batch upload XML/HTM/PDF fajlova, parseri za NLB XML/PDF, Erste HTM, CKB,
  Hipotekarnu, Lovćen i Prvu banku PDF, kao i tekst/CSV-like redove, preview
  stavki, preview naloga, zajednička i firm-specific pravila
  knjiženja, prepoznavanje sopstvenih prenosa i knjiženje jednog izvoda u jedan
  `IZV` nalog, osnovne alokacije na otvorene KIF/KUF račune, plus pregledne
  stranice za obradu, parsere, žiro račune, karticu banke i kontrole. Nastaviti
  sa parserima za ostale banke, dodatnim pravilima knjiženja po novim bankarskim
  formatima i naprednim alokacijama kada jedna uplata zatvara više računa.
  Detalji: [`docs/accounting/izvodi.md`](docs/accounting/izvodi.md).
- **Robno knjigovodstvo.** Grupisana navigacija i osnovni šifarnici za grupe
  artikala, artikle/usluge, cijene, jedinice mjere i magacine su implementirani.
  Domaća kalkulacija sada ima nacrt, stavke, rabat, obaveznu prodajnu cijenu,
  više PDV stopa, automatsku raspodjelu zavisnih troškova, HTML/CSS štampu,
  brzo kreiranje artikla i posebnu firm-specific šemu knjiženja pod
  `Robno / Podešavanja`. Dodato je pripremanje kalkulacije iz MAPR linka sa
  pregledom svih stavki, povezivanjem postojećih i kreiranjem novih artikala.
  Završavanje kalkulacije zadužuje lager i kreira njen nalog, dok se KUF zapis
  naknadno preuzima iz mjesečne KUF knjige i ne knjiži ponovo po KUF šemi.
  Lager lista, kartica artikla i izvještaj vrijednosti zaliha sada postoje nad
  stanjem/prometom aktivne firme i godine; lager i kartica dostupni su i u
  centralnim Izvještajima. Sljedeće uraditi ručni end-to-end QA MAPR pregleda,
  završavanja i preuzimanja u KUF na firmi sa podešenom robnom šemom, kao i live
  QA robnih izvještaja sa stvarnim prometima. Stranica robnih kontrola ostaje
  otvorena za narednu fazu.
  Izlazne fakture sada imaju pregled, otvaranje nacrta, brzi tabelarni unos,
  šemu knjiženja i kontrolisano završavanje za firme koje koriste drugi ili
  nijedan fiskalni sistem. Završavanje provjerava lager, razdužuje robu po
  prosječnoj cijeni, kreira jedan nalog i postavlja `Čeka KIF`; KIF preuzima
  zapis kao `SOURCE_DOCUMENT` bez ponovnog knjiženja. Summa faktura je povezana
  sa Fiscal API-jem: isto dugme automatski koristi Test ili Production i čuva
  zvanični broj, IKOF, JIKR i QR URL. Prenos robe između magacina je
  implementiran sa nacrtom, stavkama, kontrolom negativnog lagera, prosječnom
  cijenom, poslovnim jedinicama, dva kartična prometa, DRAFT nalogom i štampom.
  Popis sa viškom/manjkom je implementiran sa snimkom knjigovodstvenog stanja,
  kontrolom promjene lagera, korekcijom svih robnih vrijednosti, posebnom šemom
  konta, nalogom i štampom. Otpis robe sada ima nacrt, stavke, razloge,
  kontrolu negativnog lagera, razduženje svih robnih vrijednosti, posebnu šemu
  konta klase 5/zaliha, DRAFT nalog, kartični promet i A4 štampu. Sljedeće je
  ručni end-to-end QA prenosa, popisa i otpisa na stvarnim zalihama i podešenim
  kontima. Nivelacija je implementirana za maloprodajne magacine: pamti staru i
  novu MPC, ne mijenja količinu ni nabavnu vrijednost, koriguje MP vrijednost,
  RUC i ukalkulisani PDV, ažurira cjenovnik i pravi DRAFT nalog po posebnoj
  šemi. Sljedeće je ručni end-to-end QA sva četiri dokumenta `Prometa robe`.
  Preostaju zaseban povrat kupca, zaseban pregled
  razduženja lagera, kontrole zaliha i ručna korekcija raspodjele zavisnih
  troškova. Povrat kupca, pregled razduženja i kontrole su
  placeholderi. Potpuni OFFICE/POS storno sa povratom robe već postoji.
  Domaći i ino povrat dobavljaču imaju zaseban dokument sa opcionim
  izvornim vezama, lager, POSTED nalog, negativan KUF/PDV bez dupliranja i štampa.
  Pri deployu primijeniti `20261022120000_povrat_dobavljacu` i
  `20261022121000_povrat_kuf_integritet`, regenerisati Prisma i restartovati.
  Podesiti šemu povrata (ili template) i KUF knjigu mjeseca povrata. DB rollback,
  obračun, server action i render prolaze; ručni UI prolaz sa stvarnim zalihama
  ostaje QA. Namjenski storno/ponovno otvaranje proknjiženog povrata ostaje otvoreno.
  Brisanje završene kalkulacije, dinamičke šeme po stopama i nasljeđivanje
  kontiranja iz template firme su implementirani; nijesu otvoreni razvojni
  zadaci. QA naveden iznad ostaje otvoren i ne označava nedostajuću implementaciju.
- **PDV prijava — završni QA.** Prva verzija perioda, evidencija, prijave,
  podešavanja, XML `PR_PDV_2025`, knjiženja i kontrolisano zaključavanje postoje. DB lifecycle i konkurentnost prolaze. Ostaju ručni QA XML upload-a na portalu i browser QA. Detalji: [`docs/accounting/pdv.md`](docs/accounting/pdv.md).
- **Plate i zaposleni:** prva MVP osnova postoji: zaposleni, sistemski šifarnici
  za IOPPD/vrste obračuna/poreze/doprinose/prirez, kategorije obračuna (redovan
  rad, ugovor o djelu, zakup, ostali ugovori), redovan obračun zarade 001 i
  obračunske stavke sa mjesečnom pripremom, ručnim korekcijama i dodatnim
  stavkama po radniku. Odjava/reaktivacija radnika, osnovne kontrole prije
  obračuna, progresivni minuli rad po navršenim godinama staža, brisanje
  obračuna i ručno dodavanje/izbacivanje radnika iz obračuna su dodati. Dodata
  je baza za šifarnik osnova obračuna iz IOPPD specifikacije i importovano je
  svih 108 šifara iz zvaničnog Excel dokumenta, sa ekranom za ažuriranje i
  izborom svih IOPPD šifara kod radnika.
  IOPPD pregled po mjesecima, HTML/CSS štampa sa opštim i posebnim dijelom i
  XML download u formatu koji prihvata IRMS portal su dodati. Mjesečni OPP-ND
  pregled i službena štampa prireza po opštinskoj stopi takođe su završeni, a
  M-4, OPP-ND i IOPPD grupisani su u podmeniju `Obrasci`. Obračun koristi
  strukturisana pravila osnova za linearne osnove poput ugovora i zakupa.
  Dodati su godišnji M-4 pregled, pojedinačni službeni M-4, Tabela 1 i Tabela 2,
  uz podatke firme, M-4 klasifikaciju osnova i potvrđene mjesečne uplate;
  puna uplata se jednim klikom preuzima iz važećih obračuna izabranog mjeseca.
  Pojedinačna stavka radnika sada ima datum od/do, automatski prijedlog sati i
  auditiranu ručnu korekciju; priprema obuhvata i radnike koji počnu i/ili
  završe radni odnos tokom mjeseca. Za kasniju fazu ostaje kalendar praznika i
  nestandardnih smjena umjesto osnovnog proporcionalnog modela ponedjeljak–petak.
  Dodati su pojedinačne/zbirne platne liste, rekapitulacija obračuna i pregled
  virmana koji štampa samo ispravne naloge, tri po A4 strani prema referentnom
  PDF-u, uz podesive margine za štampač i kompaktno uređivanje svih podataka
  virmana neposredno prije štampe. Sljedeće: obustave, opisna pravila koja
  traže ručne parametre, ručni QA IOPPD XML upload-a na portalu, probna štampa
  virmana na stvarnom obrascu i namjenski storno/vraćanje automatskog `PAYROLL`
  naloga. M-4 je završen u dogovorenom obimu.

## Otvoreno po modulima
- **Modul 1:** sigurnosni audit postojećih operativnih ruta je završen za
  KIF/KUF, izvode, plate, POS, robno, izvještaje, pomoćne API-je i štampu;
  `KorisnikPravo` se provjerava i pri direktnom otvaranju URL-a. Legacy
  `moze_da_*` sistem je uklonjen, glavni meni i podmeniji prate aktivnu matricu,
  a administrativna podešavanja su backendom zaključana za radnike. Dalje treba
  održavati permission regresione testove pri svakoj novoj ruti, proširivati
  audit pokriće poslovnih akcija i završiti pretplate i limite agencija.
- **Modul 2:** proširiti postojeću evidenciju odgovornih lica sa izvršnog
  direktora na vlasnike, ovlašćena i kontakt lica;
  dopuniti nedostajuće žiro račune za prirez kada bude dostupan noviji zvanični
  izvor, te dodati podešavanja firme i default konta po firmi/partneru gdje nisu
  pokrivena. Šifarnik 21 opštine, DJP šifre i raspoloživi računi iz stare MDB
  baze su uneseni. Kontrolisano trajno brisanje testne firme i svih njenih
  lokalnih podataka, uključujući fiskalne/POS zapise, je završeno. Pri svakoj
  promjeni šeme obavezni su `npm run db:check-company-purge` i ručna provjera
  podređenih FK tabela bez `firma_id`.
- **Modul 3:** kompletan tok poslovnih jedinica je implementiran kroz magacine,
  kalkulacije, izlazne/POS račune, ručni KIF/KUF, izvode, plate i stavke naloga.
  Postoje filteri glavne knjige, rezultat po jedinicama i završna kontrola
  nedostajuće jedinice na kontima koja je zahtijevaju. Ostaju raspodjela jedne
  stavke dokumenta na više jedinica ako se kasnije pokaže potrebnom i
  automatizovani testovi za validacije, prava i konkurentne zahtjeve.
- **Modul 5/7 Izvodi:** dodati parsere za ostale banke, dodatne uslove pravila
  po formatima banaka, split alokacije jedne uplate na više KIF/KUF računa i
  dodatnu doradu pravila knjiženja.
- **Modul 6:** KUF batch MAPR cache završen; bolji QA štampe na mnogo redova.
  Cache ručne MAPR forme i KIF-a ostaje van ovog popravljenog toka.
- **Modul 8:** ručni QA postojećeg IRMS XML-a i štampa prijave. Zaključavanje/otključavanje, verzije i DB testovi knjiženja završeni 2026-10-07.
- **Modul 9 Plate:** doraditi obustave, opisna pravila osnova koja traže ručne
  parametre, ručni QA IOPPD XML upload-a na portalu, probnu štampu virmana na
  stvarnom obrascu, posebna pravila minulog rada po
  kolektivnim/granskim ugovorima, namjenski storno/vraćanje proknjiženog
  `PAYROLL` naloga i arhivu finalnih dokumenata. Platne liste, rekapitulacija i
  validirani nalozi za plaćanje imaju HTML/CSS štampu. M-4 je završen u
  dogovorenom obimu; dodatne napredne evidencije nijesu dio trenutnog zadatka.
- **Modul 10 Završni račun:** Bilans uspjeha, Bilans stanja i Statistički aneks
  imaju prvu implementaciju iz POSTED naloga, podesivu šemu po firmi i trajne
  ručne korekcije po AOP/koloni. Za CG 2027 postoji jedinstveni zaključni nalog
  za klase 5, 6 i 7 sa prenosom rezultata u kapital i početno stanje.
  Postoji i arhiva snimljenih obrazaca. Objedinjeni ekran kontrola spremnosti glavne knjige, pomoćnih
  evidencija, završnih knjiženja i matičnih podataka je implementiran. Uključuje
  nulti saldo izvornih konta ulaznog/izlaznog PDV-a i pravilnu prirodu salda
  klasa 5/6, sa direktnim otvaranjem kartice spornog konta. XML izvoz BS/BU/SA
  je implementiran; ostaje ručni QA uvoza na portal Poreske uprave.

## Fiskalizacija — naredni kontrolisani koraci

- Platformska osnova je implementirana: lokalna veza firme, centralni serverski
  `FiscalAdminApiClient`, poslovne jedinice, ENU, operateri, sertifikati,
  readiness i globalna suspenzija/reaktivacija.
- Produkcioni activation workflow, registracija produkcionog ENU-a, fiskalni
  audit i upozorenja o isteku sertifikata sada su dostupni platformskom adminu.
  ENU prethodno registrovan u produkcionom SEP-u može se povezati na detalju
  firme prije aktivacije.
- Kompletan unos produkcionog profila i automatski kontrolni testni račun od
  1,00 EUR sa potvrdom nakon JIKR-a dostupni su na detalju fiskalne firme.
  Odbijanje iz EFI-ja prikazuje razlog i Correlation ID, a provjera spremnosti
  poštuje status aktivacije.
- Detalj firme sada ima vodič od prvog unosa do produkcije, sa odvojenim
  uputstvima za testni i produkcioni SEP, povratkom na sačuvane korake i
  pristupom svim podešavanjima za održavanje.
- Prvi korak čita oba SEP portala direktno sertifikatom klijenta bez unosa PIB-a
  i prenosi prijedloge u obrasce vodiča. Kodovi Summa Fiscal su unaprijed
  popunjeni odvojeno za test i produkciju. Sljedeća provjera: stvarna direktna
  prijava u oba okruženja, poređenje kodova sa SEP-om za firmu sa i bez Summa
  Fiscal ENU-a i potvrda da opcija čuvanja istog sertifikata za potpisivanje
  upisuje sertifikat u trezor i ostavlja ga za ručnu aktivaciju.
- Administracija jedinica, ENU-a, operatera, sertifikata, fiskalnog identiteta,
  centralnih upozorenja, audit filtera i API aplikacija je završena. Produkcijski
  API klijent `KnjigovodstvoOnline Production` je kreiran, postavljen kroz
  serverske environment varijable i autentifikovani API poziv je potvrđen.
  Ključ se ne smije kopirati u repozitorijum ili dokumentaciju.
- Agencijski tok izlaznih faktura i POS fiskalizacije već koristi tenant-aware
  serverski Fiscal API ugovor. Agencijski korisnici i direktni fiskalni klijenti
  ne smiju uređivati sertifikate, ENU, operatere ili activation status.
- Platformski unos fiskalnog klijenta sada kreira firmu pod izabranom agencijom,
  tekuću poslovnu godinu i lokalni fiskalni profil; pristup vlasnika firme i
  pozivnica su opcioni. Podržan je i direktni klijent bez knjigovodstvene
  agencije, kroz skriveni sistemski tenant. Direktni `/portal` i uslovni ulaz sa
  klijentskog dashboarda su implementirani; sljedeće je omogućiti naknadno
  otvaranje/izmjenu pristupa sa detalja firme.
- Fiskalni izlazni račun i POS već čuvaju Fiscal API ID, status, IKOF/IIC, JIKR,
  QR, PDV razradu, stabilne idempotency/correlation podatke i vezu sa KIF tokom.
  Sljedeće su kontrolisani produkcijski QA, reprint audit agencijskog POS-a,
  produkcijski početni depozit i djelimični povrat kada ga Fiscal API podrži.

## Planirano za kasnije — obnova podataka jedne agencije

- **F-OPS-AGENCY-RESTORE — obavezni budući zadatak, nije implementiran.**
  Odluka vlasnika od 14.11.2026: sve agencije ostaju u jednoj zajedničkoj
  bazi; napraviti selektivno vraćanje jedne agencije iz izabranog backup-a.
- Kopiju prvo obnoviti u izolovanu privremenu bazu. Utvrditi kompletan obuhvat
  agencije: firme, poslovne godine, dokumenti, knjiženja, podešavanja i svi
  povezani zapisi, uključujući tabele bez direktnog agencija_id. Provjeriti
  kompatibilnost verzije šeme, priloge i ključeve potrebne za obnovu.
- Prikazati pregled obuhvata i datum kopije; administrator izričito potvrđuje
  agenciju i poništavanje njenih kasnijih izmjena. Prije upisa napraviti
  sigurnosnu kopiju trenutnog stanja i privremeno blokirati upise/automatske
  poslove samo za tu agenciju.
- Sačuvati podatke drugih agencija i zajedničke globalne partnere, kontni
  plan i ostale šifarnike; provjeriti veze i moguće prenose firmi između
  agencija. Predvidjeti kontrolisan povratak na stanje prije obnove pri grešci,
  provjeru admin prava, trajan audit i provjere računovodstvenih invarijanti.
- Kriterijum završetka: izolovani test obnove sa najmanje dvije agencije
  dokazuje da je samo izabrana vraćena na potvrđeno stanje, a podaci druge
  agencije i zajednički zapisi ostaju nepromijenjeni. Provjeriti i prekid/
  neuspjeh obnove, zaštitu od paralelnih upisa i oporavak prethodnog stanja.

## Nije implementirano
- Dokumenta za obradu: postoji samo placeholder stranica. Prijem slika/PDF-ova,
  QR linkovi i prenos u KUF odloženi su do nove odluke korisnika.
- Klijentski portal: read-only partneri/kartice, robno i PDV su implementirani.
  Sljedeće: interaktivni QA prijavljenog klijenta, štampa/izvoz, opcioni pregledi
  plata i rezultata po jedinicama; unos robnih dokumenata tek nakon dogovora.
  Preostaju opšti dashboard izvještaji.
- Produkcijski početni depozit, reprint audit agencijskog POS-a, lokalni POS
  Agent i djelimični povrat prije odgovarajuće podrške Fiscal API-ja.

## Invarijante koje treba čuvati (provjera prije/poslije rada)
- POSTED nalozi ulaze u bruto bilans; DRAFT/DELETED ne ulaze u izvještaje.
- KIF/KUF imaju ispravan PDV period.
- Zaključana godina / PDV period blokira izmjene.
- PDV koristi KIF/KUF, ne direktno fakture.
- Komitent kao ino samo *predlaže* tip prometa; dokument čuva konačnu vrijednost.
- Analitički konto mora imati partnera; `duguje = potražuje` na nalogu.

- Pri deployu primijeniti i migraciju `20261003170000_otkazi_o_radu`. Predlošci otkaza prilagođeni su iz moj-sajt uz ispravke pozivanja na zakon (čl. 164–166); potpisivanje/ovjera i dostavljanje obavljaju se van programa.

- Završeno: dinamička šema kalkulacije po PDV stopama (uključujući ulazni i ukalkulisani PDV); pri deployu primijeniti već dodatu migraciju `20261007140000_invoice_rate_posting_rules`.

- 2026-11-23: PDF bruto bilansa lokalno dodat; provjeriti preuzimanje na serveru nakon objave. Posebno preostaje povezivanje računovodstvenih izvještaja sa potvrđenom mail dostavom.

## 2026-11-23 — Knjigovodstveni PDF

- Lokalno završeni PDF dnevnika, naloga, kartice konta i KIF/KUF iz postojeće štampe. Poslije objave provjeriti preuzimanje sa stvarnim firmama i filterima; direktno slanje ovih knjigovodstvenih priloga mejlom ostaje odvojena dorada.
