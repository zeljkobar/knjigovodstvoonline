# CURRENT_STATE.md — trenutno stanje projekta

### 2027-01-02 — Priprema potpisane objave CG 2027

- Validator podržava tačan paket 172–193 i provjeru na privatnoj kopiji. Za ovu promjenu servis zaustavlja prethodni klijent prije migracije. Pri neizvjesnom ishodu ili potvrđenoj novoj šemi ne pokreće stari klijent.
- Pravilo za svaku preporuku objave je u AGENTS.md. Instalacija servisa, odobrenje verzije i proba na VPS-u provjeravaju se odvojeno od lokalnog testa.

### 2027-01-02 — Lokalna aktivacija CG 2027

- Globalne šeme su aktivne u lokalnoj bazi od 01.01.2027. Migracija `20270102070000_kuf_gotovina_blg` postavlja globalni BLG za KUF Gotovinu samo ako postavka nedostaje. Čuva postojeće izbore, a aktivaciju šema u produkciji potvrđuje admin.
- Provjereno je 20 grupa sa 330 postavki. Jedna agencija i devet firmi nasljeđuju sve vrijednosti bez grešaka u izboru konta i vrsta naloga. Nijedna firma još nema otvorenu 2027. godinu. Šest aktivnih bankovnih računa ima konto i vrstu naloga, a tri firme nemaju aktivan račun.
- U podešavanjima izvoda „Naslijedi“ čuva vezu sa šemom posebno za konto i vrstu naloga. Postojeći izuzeci ostaju dok ih korisnik ne vrati na šemu. Nivelacija, popis i otpis provjeravaju kolizije konta zaliha već pri čuvanju izmjena na svakom nivou. Revizijski trag pri vraćanju na šemu referencira uklonjeni izuzetak.

### 2027-01-02 — Grupa 20, zaključna knjiženja i početno stanje

- U planu CG 2027 završni račun priprema jedan nacrt ZR na datum kraja godine. Šema zatvara 5 i 6 preko 5990, 6990, 7100, 7120 i 7200. Porez se unosi ručno, knjiži na 7210 i 4810 i izostavlja ako je isti iznos već knjižen. Neto rezultat preko 7240 ide na 3410 ili 3510. Nacrt se obnavlja iz izvora. Prije knjiženja ponovo se provjeravaju iznosi, šema i zaključavanja.
- Nalozi → Početno stanje prenosi dobit sa 3410 na 3400 i gubitak sa 3510 na 3500, u istom PS sa ranijim saldom. Provjeravaju se ravnoteža 0–4 i zatvaranje 5–7 po obaveznoj analitici. Postojeće početno stanje naredne godine sprečava vraćanje ZR u nacrt.
- Aktivne šeme nasljeđuju se po planu, agenciji i firmi. Novi plan do aktivacije koristi početne šifre. Stara šema CG 2026 i obrasci ostaju zasebni. Nije potrebna migracija za grupu 20. Novi obrasci još čekaju.

### 2027-01-02 — Grupa 19, putni nalozi

- Aktivna šema CG 2027 knjiži obračun PN sa domaćim i stranim dnevnicama 5296/5298, sopstvenim vozilom 5297, smještajem i ishranom 5292, prevozom 5293, ostalim troškovima 5299 i jednom obavezom 4632. Oznaka „Već knjiženo kroz KUF“ ručno izuzima stavku iz obračuna i isplate. Broj računa je informativan.
- Akontacija i razlika su odvojene. Gotovina ide preko BLG i 2430 uz štampu isplatnice ili uplatnice. Za izvod se povezuje jedna proknjižena stavka tačnog iznosa i smjera bez ponovnog knjiženja.
- Migracija 20270102060000_putni_nalozi_isplate primijenjena je lokalno.

### 2027-01-02 — Grupa 18, osnovna sredstva

- U aktivnoj šemi CG 2027 kartica podržava povezivanje jedne izlazne fakture sa više sredstava. Za već knjiženi KIF, uključujući SEP, nalog OS stornira pripadajući prihod na izvornoj strani. Kupac, PDV i ostale fakture ostaju neizmijenjeni. Za novi KIF isknjiženje se uključuje direktno u nalog.
- Dobitak ili gubitak računa se za svaku karticu. Za opremu se koriste ispravka 0238, trošak 5400, dobitak 6701, gubitak 5704 i rashodovanje 5705. Amortizacija prije isknjiženja ide do prethodnog dana. Poništavanje vraća sve kartice sa zapisnika i zadržava obračunatu amortizaciju.
- KUF omogućava raspodjelu proknjižene nabavke na više kartica. Excel uvoz početnog stanja kontroliše salda po kontima bez kreiranja naloga. Migracija 20270102050000_os_isknjizenja primijenjena je lokalno. Aktivacija CG 2027 čeka završetak pregleda.

### 2027-01-01 — Grupa 17, plate

- Aktivna šema CG 2027 koristi nalog PL i jednu potražnu stavku 4519 po obračunu za porez, doprinose i Fond rada. Doprinos za lica sa invaliditetom unosi se ručno jednom mjesečno po firmi na redovnom obračunu. Trošak ide na 5564 i obaveza ulazi u isti virman na 820-30000-74.
- Prirez koristi 4534 i odvojene virmane po opštinama. Komora koristi 4692 i sindikat 4695. Neto ide na 4500 za zarade, 4651 za ugovor o djelu, 4655 za zakup i 4654 za ostale ugovore.
- Lokalno primijenjena migracija 20270102040000_plate_zbirni_racun. Svih 28 prethodnih obračuna zadržalo je raniji režim. Šeme CG 2027 čekaju aktivaciju i ostaje provjera nepotvrđenih stopa za 2027.

### 2027-01-01 — Grupa 16, izvodi

- U šemi CG 2027 banke dobijaju odvojena konta i vrste naloga. Uplate pazara idu na 2419, POS prilivi na 24191, prenosi između računa firme na 24192 i gotovina na 2430. Provizije banke i POS-a koriste 5530. POS se ne razdvaja automatski.
- Lokalna migracija 20270102030000_izvodi vezuje podešavanja banaka za kontni plan. Pravila se biraju prema planu povezanog konta. Šeme za 2027. još nijesu aktivirane.

### 2027-01-01 — Grupa 15, PDV prijava

- Šema CG 2027 koristi poseban nalog PDV. Obaveza je potražna, a kredit dugovan na 4790. Prijava zatvara promet mjeseca po kontima i stopama. Kontrole i nalog dijele raspodjelu domaćeg KUF-a na redovne nabavke i date avanse.
- Primijenjene su lokalne migracije 20270102020000_pdv_zatvaranje i 20270102021000_pdv_zastita_konta. Dodati su 2731 za 15% i sistemska vrsta PDV_RETURN. Stara podešavanja ostaju na snazi do aktivacije novih šema.

### 2027-01-01 — Grupa 14, otpis robe

- Robno → Promet robe → Otpis robe koristi količine po artiklima. Zbirni otpis je u Završni račun → Obračun zaliha za periodično razduženje. U VP se unosi nabavna vrijednost, u MP maloprodajna vrijednost po stopama. MP koristi prosječnu stopu RUC-a iz salda.
- OTP odmah knjiži trošak na 5771 ili manjak van popisa na 5741. Proknjiženi otpis ima izdvojene osnovice i PDV u KIF-u. Djelimičan tretman traži oporezivu količinu ili dio ukupne vrijednosti po stopi i obrazloženje izuzeća. Knjigovođa utvrđuje dozvoljeni iznos. Oba toka imaju zapisnik sa komisijom i potpisima.
- Lokalno primijenjena migracija 20270102010000_otpis_robe. Ranijem nacrtu prije knjiženja sačuvati PDV tretman i osvježiti stavke. Poništavanje iz izvora zahtijeva sačuvan snimak novog knjiženja.

### 2027-01-01 — Grupa 13, popis robe

- Robno → Popis robe vodi popis po artiklima. Završni račun → Obračun zaliha → Zbirni popis u periodičnom režimu prihvata samo manjak i višak po stopama. VP koristi nabavnu vrijednost, a MP prosječnu stopu RUC-a iz finansijskih salda. Razlike se knjiže prije razduženja prodate robe.
- Nalog POP knjiži manjak na 5741 sa izlaznim PDV-om, višak na 6742. KIF → PDV na manjkove prikazuje posebnu evidenciju. U prijavi, XML-u i zatvaranju PDV-a učestvuju oporezivi manjkovi iz aktivnih popisa. Poništavanje novih popisa ide kroz izvorni dokument. Za ranije zaključene popise bez snimka potrebno je ručno provjeriti stanje.
- Migracija 20270102001000_popis_robe primijenjena je lokalno. Plan CG 2027 dobio je 4751 za 15%.

### 2027-01-01 — Grupa 12, prenos robe

- VP → MP knjiži direktno 1340 duguje i 1320, 1349 i 1344 potražuju. MP → VP koristi crveni storno prema izlazu sa lagera. Firma van PDV-a nema stavku 1344. Kod istog tipa magacina, konta, poslovne jedinice i iste cijene ažuriraju se samo lageri. Za različite MP cijene knjiži se razlika za prenesenu količinu. Kada se konto ili jedinica razlikuju, knjiži se pun prenos.
- U periodičnom režimu Završni račun → Obračun zaliha → Zbirni finansijski prenos robe knjiži oba smjera po stopama i bez modula Robno. PRN ulazi u salda zaliha. KIF, KUF, PDV prijava i promet prodaje ostaju isti.
- Lokalno je primijenjena migracija 20270101234500_prenos_robe. Novi proknjiženi prenosi čuvaju obračun i prethodno stanje za poništavanje kroz izvorni dokument. Stari proknjiženi prenosi bez snimka zahtijevaju ručnu provjeru.

### 2027-01-01 — Grupa 11, nivelacija

- Maloprodajna nivelacija odmah knjiži NIV. Standardna konta su 1340 duguje i 1349 i 1344 potražuju. Sniženja ostaju negativna na istim stranama. Firma van PDV-a koristi samo robu i RUC. Veleprodaja mijenja samo cjenovnik.
- U periodičnom režimu kroz Završni račun → Obračun zaliha → Zbirna finansijska nivelacija mogu se unijeti povećanja i sniženja po stopama bez modula Robno. Promjene ulaze u salda za obračun zaliha, bez novih stavki KIF/KUF ili prometa lagera.
- Migracija 20270101233000_nivelacija primijenjena je lokalno. Novi dokumenti po artiklima čuvaju snimak cjenovnika. Za starije proknjižene dokumente bez snimka automatsko poništavanje nije dostupno. Aktivacija šema ostaje odluka administratora.

### 2027-01-01 — Grupa 10, povrat dobavljaču

- Novi POV knjiži crveni storno. Dobavljač 4330 ili 4340, RUC 1349 i ukalkulisani PDV 1344 imaju negativan potražni promet. Roba 1320/1340 i odbitni dio PDV-a imaju negativan dugovni promet. Razlika odobrenja i lagera traži potvrdu, zatim se knjiži kao rashod 5799 ili prihod 6790. Bilansi prikazuju i negativan promet.
- Izvorni KUF određuje preostali odbitni iznos po stopi. Ino odobrenje se unosi u EUR. Korekcija dažbina traži izvorni KUF, broj, datum i iznose sa odgovarajuće carinske isprave. Moguća je veza sa pojedinačnom fakturom iz višefakturne UK.
- Poništavanje sa razlogom vraća prethodno stanje lagera i označava POV, nalog i negativni KUF kao obrisane. Zatvaranje, plaćanje, prenos, promjene lagera i zaključani periodi štite zavisne dokumente. Migracija 20270101230000_povrat_crveni_storno je primijenjena lokalno. Prethodna knjiženja ostaju kakva su bila.

### 2027-01-01 — Grupa 9, domaće i uvozne kalkulacije

- Robno → Nabavka → Uvozne kalkulacije podržava više ino faktura i valuta po JCI, obračun po artiklu, štampu, lager i jedan nacrt UK. KUF preuzima sve fakture u mjesecu JCI. Carina može povećati nabavnu vrijednost uz automatsku ili ručnu raspodjelu ili ići na 5556. Obaveza prema carini je na 4823 ili prema špediteru na 4330.
- CG 2027 koristi 1320 za VP i 1340, 1349 i 1344 za MP. Zavisni troškovi već priznati kroz KUF ostaju izvan kalkulacije. Za iznose uključene u nabavku prelazni konto šeme je 1300. Kod firme van PDV-a nema ukalkulisanog PDV-a, a nepovratni ulazni PDV povećava nabavku.
- Migracija 20270101220000_uvozne_kalkulacije primijenjena je lokalno. Šeme CG 2027 čekaju aktivaciju admina.

### 2027-01-01 — Primljeni avansi

- Avans i fiskalno umanjenje koriste vrstu naloga AV sa sopstvenom numeracijom. Konačna faktura koristi IR. U aktivnoj šemi CG 2027 grupa 8 koristi kupce 2020/2030, primljene avanse 4350 po kupcu i izlazni PDV 4720 (21%), 4731 (15%) i 4730 (7%). Umanjenje koristi snimljena konta izvornog avansa.
- PDV provjerava vezu konačne fakture i umanjenja u istom periodu te raniji ili tekući avans u KIF-u. Prijava sabira iznose po stopi, a nalog PDV-a zatvara pojedinačna konta. Izvoz tekuće prijave sa avansima i prenos u IRMS traže ažurne evidencije.
- Migracija 20270101210000_avansi_av primijenjena je lokalno. CG 2027 ima 1.460 konta, od čega 1.014 analitičkih, i 311 stavki u 20 grupa šema. Aktivacija šema ostaje odvojena odluka admina.

### 2027-01-01 — Izlazne fakture i obračun zaliha

- Grupa 7 aktivne šeme koristi IR, 2020/2030 i prihode po stopama KIF-a, uključujući izvoz i promet van PDV-a. Agencija i firma mogu razdvojiti robu, proizvode i usluge. U veleprodaji je standardni konto robe 1320. U maloprodaji se pri prodaji razdužuju knjigovodstvena vrijednost, uključen PDV i razlika u cijeni.
- Završni račun → Obračun zaliha omogućava izbor periodičnog razduženja za firmu i godinu prije prodaje robe. U tom režimu prodaja ne skida lager, redovni KIF knjiži traku na dugovnu stranu 2419, a obračun koristi proknjižene stavke i poseban nalog za svaku vrstu prodaje. Poništavanje kreće od posljednjeg obračuna iste vrste.
- Migracija 20270101200000_periodicno_razduzenje primijenjena je lokalno. Režim po artiklima ostaje početni. Pregled i aktivaciju šema CG 2027 radi admin.

### 2027-01-01 — KIF za račune u traci

- Sistemska vrsta KIF_TRAKA dostupna je pri otvaranju knjige i u SEP automatici firme. Ukupan iznos duguje na 2020 uz kupca i potražuje na 2419. Nema stavki prihoda ni PDV-a. Redovni KIF i šema zbirnog pazara ostaju isti.

### 2027-01-01 — Uvoz i carina, grupa 5

- Migracija `20270101190000_kuf_carinska_obaveza` je primijenjena lokalno. U aktivnoj šemi izbor na svakom novom uvozu određuje obavezu prema Upravi carina (4823 bez partnera) ili špediteru (4330 uz partnera). Obaveza obuhvata carinu i uvozni PDV. Raniji unosi bez izbora koriste zatečenu šemu.
- KUF knjiži carinu na 5556 i ino fakturu na 4340. Van sistema PDV-a uvozni PDV povećava vrijednost robe ili troška, bez povećanja obaveze prema ino dobavljaču.
- U PDV prijavi odbitak prati razliku polja 25 i 26. Ranije sačuvane prijave sa neusaglašenim odbitkom pri uvozu traže provjeru. Nalozi i arhiva se ne mijenjaju automatski.

### 2027-01-01 — Grupe 1–4 za CG 2027

- Lokalna migracija `20270101180000_kif_kuf_pravila` dodala je konto 6128 i dva polja KUF računa. CG 2027 ima 1.459 stavki i 1.013 analitičkih konta. Šeme su u pripremi.
- Konta partnera i stope ostaju ista. KIF sabira prihode po stopi i tretmanu, uključujući fakture bez zasebnog naloga. Izvoz ide na 6130, a promet van PDV-a na 6128.
- U CG 2027 KUF Gotovina koristi BLG, a virmani i kartica UR. Domaći i ino virmani koriste 4330 i 4340. Gotovina koristi 2430, kartica 2421. Oznaka automatskog plaćanja za redovne račune ne sprečava brisanje. Razrada troškova je opciona, a firma van PDV-a knjiži bruto trošak.

### 2027-01-01 — Šeme knjiženja po kontnom planu

- U administraciji pod Sistem → Šeme knjiženja admin podešava osnovu za sve agencije. U Podešavanjima → Šeme knjiženja administrator agencije bira agenciju ili aktivnu firmu. Svaka izmjena ima svoj izvor i može se vratiti na naslijeđenu vrijednost.
- Dostupno je 307 stavki u 20 grupa. Podešavaju se konta, podržane vrste naloga i komponente plata. Smjer određuje tip poslovne promjene. Iz firme iste agencije mogu se preuzeti odabrane šifre uz prethodni pregled. Špediter se bira na uvoznom računu i vezan je za firmu.
- Migracija `20270101170000_seme_knjizenja` primijenjena je lokalno. Plan CG 2027 je u pripremi do izričite aktivacije. CG 2026, prethodni obrasci i proknjiženi nalozi su sačuvani. Blokada redovnih plata po nepotvrđenim obračunskim pravilima je i dalje aktivna.

### 2027-01-01 — Oprema, kartice, takse i promet po stopama u CG 2027
- Migracija `20270101160000_konta_pdv_i_prihodi` dodaje 25 analitičkih konta. Poslije te migracije CG 2027 je imao 1.458 stavki, od kojih su 1.012 analitičke. Otvoreni su 0115 za softver, 0231 za proizvodnu opremu, 2421 za biznis karticu i 5557 za administrativne, sudske i druge takse. PDV pri uvozu je razdvojen na 2740 (21%), 2750 (7%) i 2751 (15%).
- Za domaću prodaju standard je 6123–6127. Za razdvojeno praćenje dostupna su konta 60283–60287 za robu, 61283–61287 za proizvode i 61293–61297 za usluge. Završne cifre 3, 4, 5, 6 i 7 redom označavaju 21%, 15%, 7%, 0% i oslobođeni promet.
- Uz 98 pravila Priloga 2 dodato je šest predloga (02311 → 0115, 2421 → 2421, 274 → 2740, 4398 → 4391, 522 → 5220 i 5507 → 5557) i dva pravila za ručni izbor (6112 i 6113). Kod 0231 treba razlikovati sopstvenu opremu od zakupa (051). Šeme automatskog knjiženja ostaju za usaglašavanje po firmi i periodu.

### 2027-01-01 — Dopuna analitike CG 2027
- Nakon poređenja 1.559 stavki CG 2026 sa 842 stavke CG 2027, migracija `20270101150000_dopuna_analitike_cg2027` dodaje 591 analitičko konto pod postojećim sintetikama. Novi zbir je 1.433 stavke, od toga 987 analitičkih. Četiri ranije generisana naziva PDV konta precizirana su po stopi. Za ulazni PDV postoje 2700, 2710 i 2711, a za izlazni 4700, 4710 i 4711.
- Pri prelazu CG 2026 → CG 2027 dodatne analitike zadržavaju predlog za podudarnu aktivnu globalnu analitiku gdje nema posebnog pravila. Različite kategorije kursnih razlika i lokalna odstupanja uz više mogućnosti zahtijevaju provjeru. Pravila Priloga 2 imaju prednost.
- Stari plan i raniji bilansi ostaju zajedno. Novi obrasci za CG 2027 tek treba da se izrade. Zajedničke šeme knjiženja nijesu mijenjane.

### 2027-01-01 — Kontni planovi po periodima, lokalno
- U Administracija → Sistem → Globalni kontni plan administrator uređuje osnovna konta, periode i novi plan iz kopije. Agencija i firma imaju vlastite izmjene po planu i opciju vraćanja na naslijeđene podatke.
- Plan CG 2027 važi od 01.01.2027. Nakon migracija `20270101020000_nasljedjivanje_kontnog_plana` i `20270101140000_mapiranje_konta` ima 10 klasa, 70 grupa, 366 sintetičkih i 396 analitičkih konta. U 55 analitičkih konta iz teksta uključeno je 25 preciziranih naziva i 30 dodatnih šifara.
- Administracija → Sistem → Mapiranje kontnih planova sadrži 98 pravila prema dostavljenom Prilogu 2. Administrator agencije u Podešavanjima može prilagoditi pravila za agenciju ili izabranu firmu. Na nivou firme dostupan je pregled šema i obrazaca. Pregled sam ne mijenja šeme.
- Primatech, Epsilon i prenos stanja između godina koriste pravila pri izboru cilja. Stavke se mogu rasporediti u centima. Razrada otvorenih stavki istog konta i partnera zadržava zajednički cilj i vezu sa izvornim dokumentima. Potvrđen prenos kreira nacrt.
- Uporedna konta u završnom računu čuvaju odvojene raspodjele za početno stanje, promet i zaključni nalog. Neriješena konta zaustavljaju prikaz obrazaca, štampu, arhiviranje i XML izvoz.
- Lokalna migracija je primijenjena poslije provjere kopije. Potvrđeni su 1.559 starih i 842 nova konta, nepromijenjene 3.690 stavke naloga i ista konta firmi starog plana. Produkcija nije mijenjana.

### 2027-01-01 — Provjera prije prvog knjiženja
- **Obje greške sa nalozima ispravljene su lokalno.** Izmjena i brisanje zaključavaju poslovnu godinu pa nalog, ponovo provjeravaju nacrt i prava, a promjenu i audit čuvaju zajedno. Zastarjeli obrazac ne može izmijeniti ni obrisati proknjižen nalog. Provjera na dvije konekcije je dio `npm run test:db`, a test dvije sesije je u `scripts/check-company-browser.cjs`. Bez migracija i objave.
- Novi test `scripts/check-company-lifecycle.cjs` obuhvata firmu, dvije godine, prenos, kalkulaciju, fakturu i trajno brisanje. Provjere na lokalnoj bazi samo su čitale podatke. Rezultati i ograničenja su u SESSION_LOG.md.
- Redovne plate sa PIO ili doprinosom za nezaposlenost za 2027. ostaju u probnom obračunu. Knjiženje je blokirano porukom `euro_nepotvrdjen`.

### 2027-01-01 — Zatvaranja pri brisanju cijele KIF ili KUF knjige, lokalno
- Potvrda prikazuje broj zatvaranja i raspodjela. Brisanje oslobađa samo pripadajuće iznose i čuva izvod, njegov nalog i ostale veze. Poništenja, brisanje i audit su u jednoj transakciji.
- Posebni nalozi faktura zadržavaju zatvaranja. Ponovno preuzimanje fakture u KIF prenosi raspodjele i obnavlja status plaćanja. Pravila za brisanje jednog računa ostaju ista. Nema migracija.

### 2026-12-31 — Povratak fiskalizovanih faktura u Čeka KIF, lokalno
- Brisanje cijele KIF knjige vraća redovne fiskalizovane OFFICE fakture u red za preuzimanje i uklanja samo zajednički nalog knjige. Potvrda posebno prikazuje naloge faktura koji ostaju sačuvani. Pri ponovnom preuzimanju svaka faktura zadržava svoj nalog i njegov status, a kroz KIF se knjiže samo fakture bez sopstvenog naloga. Ponovno preuzimanje i knjiženje kroz KIF ne mijenjaju fiskalizaciju ni stanje robe.
- Zaštite zaključanih perioda, zavisnosti i prava i dalje važe. Postupak sa uplatama je dopunjen 01.01.2027. Pojedinačno brisanje i KUF zadržavaju prethodna pravila. Nema nove migracije.

### 2026-12-31 — Brisanje cijele KIF ili KUF knjige, lokalno
- U pregledu knjiga radnja Obriši prikazuje broj računa, iznos, broj i status naloga i broj njegovih stavki. Poslije potvrde i unosa razloga jedna transakcija uklanja knjigu, račune i pripadajući nalog iz aktivnih evidencija.
- Za starije naloge dovoljna je provjerena veza zajedničkog naloga sa knjigom. Zaštite i izuzeci su opisani u dokumentaciji KIF-a i KUF-a. Ova izmjena ne dodaje migraciju.

### 2026-12-31 — Pojedinačno brisanje izlaznog računa iz KIF-a, lokalno
- Pregled i unos KIF knjige nude brisanje izabranog računa sa razlogom i potvrdom. Uklanjaju se samo njegove stavke. Nalog bez preostalih stavki označava se obrisanim.
- Migracija `20261231212000_kif_journal_line_link` dodaje `stavke_naloga.kif_entry_id`. Pri novom knjiženju i dopuni naloga aplikacija upisuje vezu. Starije stavke ostaju bez veze i blokiraju pojedinačno brisanje.
- Zaštićene su izvorne fakture, POS obrade, plaćanja i zatvaranja. Provjere i pravila za stare naloge su u `docs/accounting/kif.md`.

### 2026-12-31 — Izvodi i vraćanje naloga u nacrt, lokalno
- Administrator agencije u Izvodi → Podešavanja može za svaku firmu isključiti automatsko zatvaranje pri knjiženju izvoda. Podrazumijevano je uključeno. Ranije veze i ručne raspodjele ostaju sačuvane.
- Pregled izvoda i grupno knjiženje prikazuju predložena zatvaranja. Nalog sa povezanim stavkama prikazuje iznose, način i vrijeme povezivanja, drugi nalog i vezu ka kartici partnera.
- Za rasknjižavanje običnog naloga sa vezama potrebna je izričita potvrda. U jednoj transakciji poništavaju se samo prikazane veze, osvježavaju statusi plaćanja i evidentira promjena. Izvodi ostaju proknjiženi. Poslije ponovnog knjiženja uplate se povezuju u Zatvaranju stavki.
- Migracija 20261231203500_automatsko_zatvaranje_izvoda dodaje kolonu na firme. Nema novih zavisnih tabela.

### 2026-12-31 — Šesta faza optimizacije, lokalno
- Agencija i portal koriste isti parametrizovani SQL za pretragu partnera. Odvojene grane za izvorne i agencijski izmijenjene zapise čuvaju ranija pravila vidljivosti i podešavanja firme. Migracija 20261231163000_pretraga_partneri_i_kartice dodaje GIN za PIB i dva indeksa za kartice po kontu i partneru.
- Na 100.000 probnih partnera medijana za 12 istovremenih HTTP pretraga pala je sa 4.115 na 63 ms. Rezultati i ograničenja mjerenja su u SESSION_LOG.md. Postavke produkcije i razvojna baza su netaknute.
- Prije objave treba zasebno ažurirati serverski portal_database.py koji provjerava tačan naziv i kontrolni zbir migracije i potpisati konačnu reviziju. Primjena je provjerena samo na privremenom PostgreSQL-u.

### 2026-12-31 — Peta faza optimizacije, lokalno
- Plate koriste postojeći kontekst firme pri provjeri svake dozvole. Mjesečna poreska istorija i stavke grupišu se po radniku u okviru pojedinačnog obračuna. Podaci za forme čitaju se kada su potrebni.
- Robno, POS i portal čitaju uži skup polja. Pretraga artikala ponovo koristi pripremljene nazive dok se skup opcija ne promijeni. Lista OFFICE faktura izostavlja POS detalje i zadržava tačan broj stranica. Štampa i PDF koriste isti predložak sa zajedničkim formatiranjem.
- SEP dijeli provjere knjige i postojećih računa za najviše deset susjednih MAPR računa. Provjera sertifikata i prava, MAPR i pojedinačni upisi ostaju redni, uz evidentiranje svakog rezultata. OFFICE dokument prekida grupu. Periodi, preuzimanje Excel fajla, ponavljanje i pravila knjiženja ostaju isti.
- Nema migracije. Prije objave treba odobriti tačan commit zbog zaštićenih fajlova `src/lib/sep-automation.ts` i `src/lib/invoice-import-service.ts`. Mjerenja su u SESSION_LOG.md.

### 2026-12-31 — Finansijski izvještaji i Dashboard, četvrta faza
- PostgreSQL sabira proknjižene stavke za bruto bilans, salda partnera, potraživanja i obaveze te završne izvještaje. Obračun pozicija i formula koristi cente, uz odvojeno početno stanje i poštovanje ručnih korekcija.
- Agencijske kartice konta i partnera prikazuju najviše 100 stavki po stranici. Prenos se računa od početka filtriranog prometa. Zbir se odnosi na cijeli izbor, a štampa ostaje potpuna.
- Ubrzani su pregled zatvaranja, IOS, mjesečna statistika, Dashboard i KIF/KUF Excel. Eksterne kartice ostaju odvojene. Mjerenja i provjere su u SESSION_LOG.md. Lokalno, bez migracije ili objave.

### 2026-12-31 — KIF, KUF, PDV i nalozi, treća faza
- Unos i pregled KIF/KUF knjiga prikazuju po 25, 50 ili 100 računa. Podrazumijevano je 50. Pretraga obuhvata cijelu knjigu. Na unosu se zbir i knjiženje odnose na cijelu knjigu. Pregled KUF-a zadržava zbir svih filtriranih računa.
- PostgreSQL grupiše iznose po knjigama i nalozima. Knjiženje provjerava partnere i radne jedinice grupno te upisuje do 500 stavki po koraku u istoj transakciji. PDV pregledi čitaju odgovarajuću stranu, a prijava i kontrole sabiraju iznose u centima.
- Lokalna poređenja i provjere su u SESSION_LOG.md. Bez migracije i promjena na produkciji.

### 2026-12-31 — Performanse izvoda, druga faza
- Kartica „Stavke“ učitava sačuvane veze. „Predlog naloga“ grupno čita plaćanja i zatvaranja za odgovarajuće kupce i dobavljače. Pri čuvanju se stanje ponovo provjerava u transakciji. Pravila knjiženja, prava, zaključavanja i audit ostaju na snazi.
- Na lokalnom uzorku svih 636 računa iznosi se poklapaju do centa. Poređenje 402 serverska prikaza dalo je isti HTML. Mjerenja su u SESSION_LOG.md. Nema migracije ni objave.

### 2026-12-31 — Performanse, prva faza
- Zaglavlje, meni i stranica dijele čitanje korisnika, dodjele firme, prava i podataka portala samo tokom istog serverskog prikaza. Eksplicitni transakcijski klijent zadržava svježe provjere. Nezavisni podaci Dashboarda i zaglavlja učitavaju se paralelno.
- Početno obavještenje o pretplati dolazi sa servera. Promjena putanje više ne pokreće dodatni zahtjev. Ostaju provjere na 30 sekundi u vidljivoj kartici, pri povratku i na serveru pri upisu.
- Lokalno poređenje sa 112661a na testnoj firmi pokazalo je 21% kraće zbirno vrijeme za Dashboard, naloge i dnevnik u dvije uloge i 30% manje SQL upita. Nema migracije niti izmjena na produkciji.

### 2026-12-31 — Brisanje sopstvenog nacrta na fiskalnom portalu
- U detalju fakture uz „A4 pregled“ korisnik sa pravima za upravljanje fakturama može potvrditi brisanje svog neposlatog nacrta. Provjeravaju se firma, godina, verzija, oba PDV perioda, veze i pokušaji fiskalizacije. Broj, stavke i evidencija brisanja ostaju u bazi. Nema migracije.

### 2026-12-31 — Brzi unos iz pretrage artikala
- U nacrtu izlazne fakture na portalu i u agenciji opcija „+ Novi artikal / usluga“ stoji na vrhu rezultata. Kad nema rezultata, Enter otvara unos. Poslije čuvanja novi artikal se bira u tom redu i fokus prelazi na količinu. Dugme ispod tabele dodaje red ako su svi popunjeni.

### 2026-12-31 — Direktno preuzimanje SEP Excela
- Ručno preuzimanje i noćna obrada poslije prve strane traže cijeli Excel ako SEP podržava direktan izvoz. Inače čitaju po 10 računa. Period ostaje isti.
- Prije uvoza aplikacija provjerava broj redova, datume, JIKR, IKOF i podudarnost sa prvom stranom. Kad SEP vrati nepotpun broj računa u Excelu, ponovljene oznake ili nedosljedne strane, noćna obrada ponavlja preuzimanje u sljedećem slobodnom terminu do 08:00.

### 2026-12-30 — Ponovna obrada rasknjiženih plata
- U detaljima obračuna sa povezanim nacrtom dostupna je ponovna obrada postojećih stavki. Poslije pregleda razlika po radniku knjiženje zadržava isti nalog i broj. Brisanje obračuna sa nacrtom traži potvrdu, odgovarajuća prava i provjeru zavisnosti.

### 2026-12-30 — Izlazna faktura u PDF-u
- Štampa u Robnom, preuzimanje PDF-a i novi prilozi mejla koriste isti dvojezični A4 šablon za izlazne fakture. Cijena stavke je bez PDV-a. PDF provjerava potvrđene podatke Fiskalnog API-ja i prikazuje QR, IKOF i JIKR. Ranije pripremljeni prilozi se ne mijenjaju.

### 2026-12-30 — Pretraga artikala u izlaznoj fakturi
- U agenciji i na portalu može se kucati šifra ili dio bilo koje riječi naziva. Više riječi može se unijeti bilo kojim redom. Enter potvrđuje izbor i prelazi na količinu, a Escape vraća prikaz izabranog artikla.

### 2026-12-30 — Automatsko knjiženje i KIF po firmi
- Administrator agencije u KIF/KUF → Podešavanja bira automatsko knjiženje i prenos u odabranu vrstu KIF knjige. Obje opcije počinju isključene. Firme → Podešavanja prikazuje izbor i vezu za izmjenu.
- Poslije potvrđene produkcijske fiskalizacije redovne OFFICE fakture agencije, šema izlazne fakture daje jedan nalog. Knjiženje koristi provjere F9. Prenos koristi isti nalog i mjesečnu knjigu po datumu računa. Bez knjiženja nalog ostaje nacrt. Bez prenosa račun čeka KIF.
- Lokalna greška poništava izmjene knjiženja, KIF-a i lagera u toj transakciji. Fiskalna potvrda ostaje sačuvana. Nakon ispravke koristi se „Završi knjiženje“. Portal klijenta, avansi, POS i storno zadržavaju dosadašnji postupak.
- Lokalno provjereno na PostgreSQL 17. Migracija 168 dodaje dvije kolone firmi. Produkcija nije mijenjana.

### 2026-12-30 — Provjera i ponavljanje fiskalizacije OFFICE računa
- Agencija i portal nude provjeru postojećeg računa. Sačuvani uspješan odgovor omogućava završetak bez novog slanja. Za redovan račun plaćen preko banke ponavljanje traži potvrđen prekid TLS veze prije slanja, isti IKOF i posebnu potvrdu korisnika.
- Lokalno provjereno u oba projekta. Nema migracije. Prije objave sajta treba objaviti odgovarajući Fiscal API.

### 2026-12-29 — Preuzimanje faktura klijenata u KIF
- Pregled KIF prikazuje broj faktura koje čekaju prenos za mjesec i link do izbora. Agencija može preuzeti i ranije fiskalizovane redovne OFFICE fakture bez naloga sa portala. Nove dobijaju status „Čeka KIF“. Stari zapisi ostaju neizmijenjeni do potvrde prenosa.
- Račun sa svojim nalogom zadržava vezu. Ostali čekaju knjiženje preko knjige. Ručni prenos radi nezavisno od opcije za noćni SEP. Lokalno provjereno bez migracije i objave.

### 2026-12-29 — Pravila za izvode i ručne naloge
- U prozoru za pamćenje postoji pojedinačan izbor žiro računa, opisa, šifre plaćanja, poziva i smjera. Isključeni smjer obuhvata i prilive i odlive. Provjera i upis koriste iste uslove iz izvorne stavke.
- Lokalno su uvedeni predlog prioriteta, rangiranje, izbor partnera, upozorenja o preklapanju, simulacija i obrazloženje izbora. Izvod i ručni nalog izvoda nude pamćenje po trgovcu ili kontra računu. Početni izbor je samo jedna stavka.
- Postojeće tabele i evidencija izmjena pokrivaju cijeli postupak. Nema nove migracije. Detalji su u `docs/accounting/izvodi.md`.

### 2026-12-29 — Grupno knjiženje izvoda
- Lokalno se spremni i izabrani izvodi knjiže po najviše 10 u zasebnim transakcijama. Brojač napreduje po potvrdi baze. Izvještaj prikazuje proknjižene, preskočene i greške sa vezama za ispravku. Ponovni klik izostavlja ranije proknjižene izvode.
- Provjeravaju se uparivanje, konta i obavezni partneri. Provizije na kontima bez obavezne analitike ostaju dozvoljene bez partnera. Nema migracije.

### 2026-12-29 — Grupna primjena pravila izvoda
- Lokalno je na stranici Obrada stavki dostupna ponovna primjena pravila za aktivnu firmu i godinu. Prikazuju se broj provjerenih, riješenih i preostalih stavki i razlozi preskakanja izvoda. Pri uvozu bez kontra računa koristi se i partner iz odgovarajućeg pravila.

### 2026-12-29 — Bezbjednost naloga vlasnika
- U produkciji su stranica i radnje dostupne vlasniku platforme s aktivnom 2FA. Odjava drugih sesija traži novi kod iz aplikacije Authenticator. Dobrovoljna aktivacija za agencije ostaje lokalna.
- [Obavještenja vlasnika](docs/architecture.md#bezbjednosna-obavještenja-vlasnika) u produkciji se šalju na jednu podešenu adresu. Potvrđeni su SMTP prijava i prijem jedne direktne probne poruke sa servera u Gmail sandučetu. Automatsko slanje iz reda može se provjeriti pri sljedećem stvarnom događaju.

### 2026-12-28 — Centralna administracija
- Lokalni prikaz platforme koristi tipografiju, forme, dugmad i tabele agencije. Fiskalna platforma ima četiri pokazatelja u redu na širokom ekranu i dvije kolone na uskom. Na telefonu se meni otvara dugmetom, a Esc ga zatvara.
- Izmjene se odnose na prikaz. Prava, potvrde administratora, fiskalne radnje i postupak objave ostali su isti.

### 2026-12-28 — Potpisana objava plata i prireza
- Zaštićeni servis prihvata migracije 166 i 167 samo zajedno, po tačnom redosljedu i SHA-256 sadržaju, uz prethodnu SEP migraciju 165 ako još čeka. Na kopiji i pri primjeni provjerava šifarnike i izvršava sve izmjene sa istorijom u jednoj transakciji.
- Provjereni su prelazi sa 164 i 165 migracija na 167. Izvorne migracije su nepromijenjene. Na serveru je nadograđena provjera migracija. Potpisani vrh grane main `808f0a3` prošao je gradnju i probu na privatnoj kopiji produkcijske baze od 164 do 167. Vlasnik je pokrenuo Deploy i u 10:39 CET potvrđena je objava `808f0a3`. Produkcijska baza ima svih 167 završenih migracija sa očekivanim kontrolnim sumama.

### 2026-12-28 — Prozori agencije, virmani i navigacija
- Brzi unos partnera, artikla i usluge, otvorene stavke i potvrde radnji koriste zajednički prozor. Usklađeni su i izbor firme, potvrda poslovne godine, teme, pretraga partnera i konta te potvrda brisanja u KUF-u.
- U brzom unosu Enter vodi kroz polja do dugmeta za čuvanje, a Esc zatvara prozor. Dok je prozor otvoren F9 ne šalje KUF i ne knjiži nalog u pozadini. Isto važi za učitavanje PDV-a na F8 i prečice naloga.
- Usklađeni su naslov, kartice i spiskovi virmana. Žuti obrazac zadržava raspored, prečice i štampu. Na užim ekranima po potrebi se pomjera samo obrazac.
- Izbor modula i kartice prati izvor fiskalne dostave, fiskalne portale, izdvojeni bruto bilans i obavještenje o ograničenju izmjene.

### 2026-12-28 — Pomoćne stranice agencije
- Dostava fiskalnih dokumenata, istorija, adresar, izdvojeni bruto bilans i obavještenje o nesačuvanoj izmjeni koriste zajedničke stilove. Usklađeni su javna pretraga i čitač uputstava.
- U agenciji Enter vodi kroz polja dostave i kontakta, u tekstu poruke dodaje red, a u pretrazi primjenjuje filter. Esc zatvara otvoreni kontakt i vraća fokus na njegov naslov. Slanje traži potvrdu na dugmetu.

### 2026-12-28 — Podstranice Dashboarda agencije
- Rokovi, Automatski obrađena dokumenta, Aktivnosti radnika, Upozorenja i Statistika koriste zajednički izgled obrazaca i tabela. Na širim ekranima Statistika zadržava naziv firme pri pomjeranju tabele.
- Virmani zadržavaju prvobitni izgled kreditnog naloga. Enter prelazi na sljedeće polje, a na kraju na prvo dostupno dugme. Shift + Enter dodaje red u svrsi plaćanja. Dok je fokus u obrascu, F8 čuva nacrt, F9 čuva i priprema štampu, a F10 čuva šablon. Iznad virmana prikazane su prečice za dostupna dugmad. Štampa koristi označene virmane, a brisanje ima zaseban obrazac za svaki red.
- U filterima Enter primjenjuje period, a pri unosu dva datuma prvo prelazi na kraj perioda. U napomeni roka ostaje unos novog reda.

### 2026-12-28 — POS / Kasa
- Prodaja, fiskalni računi, izvještaji i podešavanja agencije koriste zajedničke stilove. Usklađeni su i smjene, zbirna obrada, storno, promet, žurnali i detaljni izvještaji. Izbor kase dostupan je i na telefonu.
- Enter u pretrazi dodaje jedini rezultat ili jedinstveno podudaranje šifre ili barkoda. Kod više mogućnosti fokusira prvi artikal. Esc prazni pretragu ili zatvara mobilni prikaz računa. Enter u polju kupca ne pokreće naplatu.

### 2026-12-28 — Administracija agencije
- Korisnici i prava i Podešavanja koriste stil IRMS-a. Dugačke tabele zadržavaju zaglavlje, a matrica prava i nazive redova. Kontni plan i PDV stope otvaraju izmjenu na zahtjev. Sistem grupiše veze do dostupnih podešavanja.
- Enter u poljima za unos vodi do sljedećeg polja ili dugmeta za potvrdu. U pretragama primjenjuje filter, a u dnevniku prelazi sa početnog na završni datum prije primjene. Esc zatvara izmjenu.

### 2026-12-28 — IRMS
- Poreske prijave i detalji, analitička kartica, obaveze i osiguranici koriste stil Izvještaja. U dugim tabelama zaglavlje ostaje vidljivo. Ime i JMB osiguranika su u zajedničkoj koloni koja na širim ekranima ostaje vidljiva pri pomjeranju tabele.
- Enter vodi kroz datume kartice i na kraju prikazuje karticu. U obavezama pokreće preračunavanje, a u filterima osiguranika vodi od imena preko JMB-a do opštine. Preuzimanje prijava ima zasebno dugme.

### 2026-12-27 — Izvještaji
- Svih 12 stavki koristi stil Završnog računa. Iznosi su poravnati, duge tabele zadržavaju zaglavlje, a IOS prikazuje broj izabranih partnera uz grupnu štampu.
- Enter u filterima perioda vodi na završni datum i primjenjuje period. U tekstualnoj pretrazi konta, lagera i IOS-a odmah primjenjuje upit. Izbor konta i prijedlozi partnera zadržavaju svoje komande.

### 2026-12-27 — Završni račun
- Devet stavki menija koristi zajednički izgled sa Osnovnim sredstvima. Priprema vodi do pregleda i obrazaca. Duge tabele obrazaca i podešavanja zadržavaju zaglavlje pri listanju.
- Enter vodi kroz polja za korekcije, podešavanja, prijavu PD i XML. F8 čuva aktivne korekcije ili prijavu PD. U zaključnom nalogu F8 čuva nacrt, a F10 popunjava razliku. Arhiviranje, podešavanja za sve firme i izvoz imaju zasebnu potvrdu dugmetom.

### 2026-12-27 — Osnovna sredstva
- Registar, obračuni, poreska amortizacija i podešavanja koriste isti stil formi i tabela kao Plate. Filteri su uz tabelu registra, a novi unos je podijeljen u četiri cjeline.
- Enter vodi kroz polja, Shift+Enter dodaje red u opisu, a F8 čuva ispravku učinka ili poreska stanja i promjene u odgovarajućoj formi.

### 2026-12-27 — Plate i kalkulator zarada
- Spisak zaposlenih koristi provjere kartice i za zaposlene uvezene iz IRMS-a. Dopuna vodi do označenih polja, a za nivo kvalifikacije administratora vodi do radnog mjesta. Račun za virman prikazan je odvojeno.
- [Kartica zaposlenog](src/app/agencija/plate/page.tsx) pri ručnom unosu i izmjeni aktivnog radnika prikazuje greške uz polja i čuva unesene vrijednosti. Server provjerava lične podatke, radno vrijeme i iznos prema vrsti obračuna. Za redovan rad provjerava i podatke o ugovoru i kvalifikaciju radnog mjesta. Tekući račun ostaje upozorenje u obračunu.
- Za redovne zarade prirez uvećava trošak poslodavca. Opština izabrane poslovne jedinice ili firme čuva se u stavci i koristi za virman i odvojene OPP-ND prijave. Nepoznata opština za oporezivo primanje zaustavlja obračun. Stari knjiženi dokumenti su sačuvani.
- [Kalkulator zarada](src/app/agencija/plate/kalkulator/page.tsx) poredi decembar 2026. i januar 2027. iz neta, bruto 1, bruto 2 ili koeficijenta. Simulacija aktivnih zaposlenih koristi standardnu zaradu, nivo radnog mjesta i procenat rada. Godišnja projekcija koristi 12 jednakih mjeseci. Excel izvoz provjerava prava i ostavlja audit zapis.
- Probni model koristi razrede do 700 €, do 12.000 € i preko 12.000 €. Za redovnu bruto zaradu po koeficijentu nulta vrijednost aktivira 90/100 € i posebni dio od 70% vrijednosti koeficijenta. Potvrđena doplata do minimalca ne mijenja ugovor. Knjiženje koje koristi nepotvrđene stope od 2027. je zaustavljeno do provjere propisa.

### 2026-12-26 — Plate
- [Plate](src/app/agencija/plate/layout.tsx) koriste zajednički izgled radnog prostora. Kartica zaposlenog razdvaja lične podatke, ugovor i obračun. Odjava se otvara u redu zaposlenog. Obustave i Arhiva obračuna su i dalje u pripremi.
- Enter vodi do sljedećeg polja u obrascima za unos. Shift + Enter dodaje red u napomeni. F8 čuva izmjenu zaposlenog ili postojeće stavke obračuna. Kreiranje, obrada, knjiženje i odjava imaju zasebna dugmad.

### 2026-12-26 — Robno
- [Robno](src/app/agencija/robno/layout.tsx) koristi zajedničke stilove Blagajne. Nabavka, Prodaja i Zalihe imaju preglede sa vezama do podstranica. Uvozne kalkulacije imaju zasebnu stranicu. Razduženja lagera, povrat kupca i kontrole zaliha ostaju u pripremi.
- Enter pomjera fokus u obrascu, a u brzom unosu kalkulacije dodaje stavku na kraju reda. U stavkama fakture Enter otvara novi red, a F8 čuva nacrt. Prazan posljednji red iza unesenih stavki ne sprečava čuvanje. Završavanje i fiskalizacija ostaju zasebne radnje.

### 2026-12-26 — Izlazne fakture agencije
- Ovlašćeni korisnik agencije s aktivnim knjigovodstvom može pripremiti običnu fakturu bez dodatka Robno i OFFICE licence. Firma bez Summa veze može završiti fakturu uz dostupne Naloge i KIF. Usluge ne mijenjaju lager. Završavanje razdužuje robu u izabranom magacinu, kreira nacrt naloga i ostavlja fakturu za preuzimanje u KIF.
- Za povezanu firmu agencija koristi istu OFFICE licencu firme. Bez aktivne licence dozvoljeni su nacrt i štampa uz odgovarajuća prava. Posebna pravila za avanse, POS i direktni portal ostaju na snazi.

### 2026-12-26 — Blagajna
- [Blagajna](src/app/agencija/blagajna/layout.tsx) koristi iste stilove kao Izvodi na spisku putnih naloga, obrascu za unos i izmjenu, relacijama i podešavanjima. Enter vodi na sljedeće polje, Shift + Enter dodaje red u višerednom tekstu, a F8 čuva putni nalog u izabranom statusu. Knjiženje je zasebna radnja.

### 2026-12-26 — Izvodi
- [Izvodi](src/app/agencija/izvodi/layout.tsx) koriste iste stilove kao KIF/KUF na devet stavki menija, detalju izvoda i uvozu sa OneDrive-a. Na uskom ekranu redovi imaju oznake uz vrijednosti. Ručni nalog prikazuje prečice iz Naloga, uz F9 za korisnike sa pravom knjiženja.

### 2026-12-26 — PDV
- [PDV](src/app/agencija/pdv/layout.tsx) koristi zajedničke stilove sa KIF/KUF-om i Nalozima na svih sedam stavki menija i detalju arhivske verzije. Iznosi u tabelama su poravnati desno. Na uskim ekranima oznake su uz vrijednosti, a obrazac prijave razlikuje polja za unos i obračunate iznose.

### 2026-12-26 — KIF/KUF
- [KIF/KUF](src/app/agencija/racuni/layout.tsx) i Nalozi koriste zajedničke stilove za naslove, obrasce, dugmad i tabele. Na početnoj stranici su linkovi za pregled knjiga prema pravima za aktivnu firmu.
- Usklađeno je svih osam stavki menija, uključujući detalje knjiga, unos računa, pazar i fiskalne portale. Na uskom ekranu iznosi i polja u tabelama imaju oznake uz vrijednosti.

### 2026-12-26 — Nalozi
- [Nalozi](src/app/agencija/nalozi/layout.tsx) koriste kompaktne forme i tabele na svih 12 stavki menija, detalju naloga i uvozu početnog stanja. Zaglavlje novog naloga na računaru je u jednom redu. Na manjim ekranima polja se prelamaju uz isti redosljed unosa.
- Prečice su vidljive na novom nalogu i pri izmjeni stavki nacrta. Enter prelazi u sljedeće polje ili red, F8 čuva, F9 knjiži sačuvani nacrt uz odgovarajuće pravo, a F10 popunjava razliku i odmah osvježava zbirove.

### 2026-12-26 — Aktivna firma i dokumentacija
- Unos bankovnog računa prati izbor u gornjoj traci. Server prije upisa provjerava da je firma i dalje aktivna u radnom prostoru. Izbor druge firme briše započeti unos. „Uredi račune“ sa kartice druge firme prvo aktivira tu firmu.
- Ostali obrasci u modulu Firme i podrazumijevana konta predlažu aktivnu firmu. Ostaje moguć namjerni izbor druge dostupne firme. U Dokumentaciji su usklađeni fontovi i dugmad.

### 2026-12-26 — Firme
- [Firme](src/app/agencija/firme/layout.tsx) koriste zajednički stil na svih devet stranica i kartici firme. Na računaru su polja visoka 36 px, a na telefonu se redovi tabela prikazuju sa nazivima polja. Kartica firme prikazuje ugovoreni dan plaćanja u mjesecu ili rok u danima.

### 2026-12-26 — Pregled agencije
- [Dashboard](src/app/agencija/page.tsx) vizuelno odvaja statistiku agencije od naloga i dokumenata za izabranu firmu i godinu. Administrator može iz statistike otvoriti firme, radnike i klijente. Izbor kartice i redova za obradu vodi u odgovarajući modul. Prilagođeni su prikaz na telefonu, podmeni dashboarda i OneDrive kartice.

### 2026-12-26 — Upozorenja o zauzetim mjestima
- Upozorenje se prikazuje samo kad sistem odbije dodavanje ili aktiviranje radnika ili firme, odnosno dodjelu automatizacije zbog limita. Korisnik ga može zatvoriti. Iskorišćenost je dostupna u „Moja pretplata“. Obavještenja o isteku i ograničenju rada ostaju vidljiva.

### 2026-12-26 — Gornja traka i izbor firme
- Svi moduli agencije koriste isti izgled gornjeg menija. Oba nivoa podvlače aktivnu stavku i pomjeraju je u vidljivi dio trake na užim ekranima.
- [Gornja traka](src/components/AgencyTopBar.tsx) prikazuje agenciju prijavljenog naloga i odabir firme i poslovne godine. [Izbor firme](src/components/CompanyPicker.tsx) dodaje pretragu, pregled prije potvrde, omiljene i nedavne firme. Dodatni podaci iz kartice firme dostupni su administratoru agencije. Izbor teme, pomoć i potvrda promjene godine su zadržani.

### 2026-12-26 — Bočni meni agencije i administratora
- Lokalno su usklađeni [bočni meni](src/components/WorkspaceSidebar.tsx) i [stilovi](src/app/workspace-sidebar.css) sa izgledom Summa Summarum. Inter i Manrope se učitavaju lokalno. Navigacija prikazuje grupe dozvoljenih stavki, a korisnik i odjava ostaju na dnu. Izbor palete i režima je sačuvan.

### 2026-12-26 — Servis za potpisane objave knjigovodstva
- Instaliran je provjeren serverski dio. Zaštićene izmjene imaju nezavisnu potvrdu za tačan Git commit. Servis provjerava potpis u izolovanoj izgradnji i prije postupka nad bazom. Dodatne kolone i podržani CHECK uslovi prolaze probu i transakciju. Ostali SQL se zaustavlja radi pregleda.
- SEP verzija 14476bd je potpisana i provjerena na VPS-u. Izgradnja, generisani Prisma klijent i proba migracije 165 na obnovljenoj kopiji su prošli. Prilikom završne provjere aktivan je ostao 2b3f400 i 164 produkcijske migracije. Dopune teksta korisničkog interfejsa su lokalne.

### 2026-12-26 — Lokalna SEP automatika i OFFICE prenos
- Migracija 165 `20261226093000_sep_ponavljanje` je primijenjena lokalno. Privremene greške preuzimanja poslije 04:00 zakazuju prvi naredni termin među 04:15, 05:00, 06:00, 07:00 i 08:00 po vremenu u Podgorici. Zahtjev traje najviše 90 sekundi, a SEP sesija do 300 sekundi. Pregled prikazuje detalje iz audita, grešku i naredni termin.
- Nakon konačnog neuspjeha zakazanog preuzimanja email ide aktivnom administratoru agencije čiji je sertifikat izabran. Neuspjelo slanje ima do tri pokušaja u razmacima od 15 minuta. Bez adrese ili prava pregled prikazuje upozorenje.
- Opcija po firmi za OFFICE račune je početno isključena. Običan fiskalizovan račun bez obaveze prenosa i bez naloga povezuje se sa KIF-om po provjeri identiteta, iznosa i poreza. Knjiži se kroz mjesečni KIF. Računi sa sopstvenim nalogom zadržavaju redovni prenos.

### 2026-12-24 — Produkcija pripremljena za objavu 2b3f400

- Produkcijska baza je na migraciji 164. Pripremljeni su zaseban faktor vlasnika, deset rezervnih kodova, ograničena aplikacijska uloga, generisani Prisma klijent i odobreni otisci za panel. Šifrovana kopija za oporavak čuva se odvojeno od repozitorijuma.
- Probna izgradnja prošla je na VPS-u. Prilikom završne provjere bila je aktivna prethodna verzija 5040631. Objavu aplikacije pokreće vlasnik iz panela. Nova prijava i potvrde u produkcijskom interfejsu čekaju tu objavu. Aktivacija 2FA za agencije i slanje bezbjednosnih obavještenja vlasniku ostaju razvojne funkcije u ovoj reviziji.

### 2026-12-23 — Zaštita veza između firmi i agencija

- Lokalno je primijenjena migracija 164. [Zaštita i granice provjere](docs/architecture.md#pregled-izolacije-po-modulima) obuhvataju dodjele i prava, godinu, dokumente, posredne veze stavki i vlasništvo nad šifarnicima. Vrste naloga imaju jednoznačan opseg u aplikaciji i bazi.
- Za dva privatna partnera dopunjena je nedostajuća agencija iz njihove firme. Ispravljeni su unos pazara i pamćenje računa privatnog partnera. Poslije restarta potvrđena je ograničena uloga aplikacije. Prošle su 302 provjere veza u 98 tabela. U izdvojenoj bazi odbijena su 34 neispravna upisa.
- Chromium je provjerio 175 putanja agencije, 6 klijentskih putanja, 18 dokumenata i 12 slučajeva pristupa prilozima. Stranica bezbjednosti potvrđena je zasebno nakon dodavanja privremenog ključa u testno okruženje. Produkcija nije mijenjana.

### 2026-12-23 — Proširena provjera izolacije

- [Pregled po modulima](docs/architecture.md#pregled-izolacije-po-modulima) pokriva radne kontekste, prava, odabrane prikaze i radnje, preuzimanja i sadržaj XLSX, PDF i XML dokumenata. U lokalnoj bazi 297 provjera veza bez neslaganja. Probne izmjene izvršene samo u izdvojenoj bazi.
- U početnoj provjeri zabilježen je granični slučaj vrste naloga s istovremeno upisanom firmom i agencijom, viđen samo na probnim podacima. Naknadno riješeno zajedničkim uslovom i migracijom 164.

### 2026-12-23 — Lokalna bezbjednosna obavještenja vlasnika

- Migracija 163 dodaje red za slanje upozorenja jedinom administratoru platforme. [Bezbjednost naloga](src/app/admin/bezbjednost/page.tsx) prikazuje posljednjih deset poruka i status slanja.
- Provjerene sve vrste događaja uz simulirani SMTP i ograničena prava aplikacije. Nakon ispravke SMTP prijave potvrđeni su slanje iz lokalne aplikacije i prijem testne poruke u sandučetu. [Lokalna podešavanja](docs/architecture.md#bezbjednosna-obavještenja-vlasnika). Produkcija nije mijenjana.

### 2026-12-23 — Ograničena uloga aplikacije i potvrda administratorskih radnji

- Lokalno je primijenjena migracija 162 za zaštitu istorije pristupa i administracije. Aplikacija radi kao `knjigovodstvo_app`, a vlasnički pristup za migracije je izvan Next.js konfiguracije. Za ovu bazu uključena je SCRAM prijava.
- Na ovom računaru za migracije koristiti `npm run db:migrate:local`, zatim restartovati server i pokrenuti `npm run db:check-runtime`. [Uputstvo i granice zaštite](docs/architecture.md#lokalna-prava-baze-i-potvrda-administratorskih-radnji).
- Za osjetljive radnje vlasnika traži se novi kod sa telefona. Na izdvojenoj bazi potvrđena prijava i izvršenje potvrđene radnje s aplikacijskim pravima. Backup i deploy provjereni kroz simulacije. Produkcija nije mijenjana.

### 2026-12-23 — Jedini administrator platforme i izolacija firmi (lokalno)

- Migracija 161 štiti jedini postojeći nalog platforme. Prijava traži podešen ID vlasnika i aktivnu 2FA pri svakoj novoj prijavi. U [Bezbjednosti naloga](src/app/admin/bezbjednost/page.tsx) vlasnik može promijeniti lozinku uz dodatnu potvrdu. Demo skripta više ne kreira i ne mijenja admina.
- Izabrana firma i godina provjeravaju se na serveru uz aktivnu sesiju, agenciju i važeću dodjelu. [Regresiona provjera](scripts/check-tenant-isolation.cjs) pokriva dvije agencije, tri firme, administratore agencija, radnika i klijenta. [Obuhvat i uslovi prelaska](docs/architecture.md#jedini-administrator-platforme-i-izolacija-firmi). Produkcija nije mijenjana.

### 2026-12-23 — Dobrovoljna dvofaktorska prijava za administratore agencija (lokalno)

- Lokalno primijenjena migracija `20261223170000_admin_dvofaktorska_prijava`. Na stranici [Bezbjednost naloga](src/app/admin/bezbjednost/page.tsx) administrator je povezao Authenticator. Dostupni su zamjena rezervnih kodova, opoziv sesija i istorija pristupa.
- Za administratora platforme potvrđene su aktivacija i ponovna prijava. Migracija 160 dodaje vezu sa agencijom. Administrator agencije može dobrovoljno povezati svoj telefon kroz [Podešavanja → Bezbjednost naloga](src/app/agencija/podesavanja/bezbjednost/page.tsx). Od migracije 161 samo agencije mogu zapamtiti preglednik na 30 dana. Radnici i klijenti nemaju ovu opciju. Produkcija nije mijenjana. [Pravila probne prijave](docs/architecture.md#dvofaktorska-prijava).

### 2026-12-23 — Zaštita prijave i pozivnica (lokalno)

- Primijenjena je lokalna migracija `20261223161500_zastita_pristupa`. Odjava opoziva jednu sesiju. Promjena lozinke, uloge ili agencije i deaktivacija opozivaju prethodne sesije i otvorene pozivnice. Važi samo posljednji link, jednom, za aktivan nalog u aktivnoj agenciji.
- Prijava koristi zajedničke brojače u PostgreSQL-u. Četiri administratorske stranice dodatno provjeravaju ulogu prije čitanja podataka.
- [Pravila i uslovi objave](docs/architecture.md#prijava-i-pozivnice-23122026). Produkcija nije mijenjana. Pri prelasku na novu verziju potrebna je ponovna prijava.

### 2026-12-22 — Zajednička objava fiskalnih servisa

Opcija **Fiskalni API** u panelu koristi jednu reviziju za API i Worker.
Zahtijeva ažurirani serverski `release.py` iz `scripts/ops/panel/`. Izmjene
servisa za objavu provjeravaju se i postavljaju odvojeno od web aplikacije.

### 2026-12-22 — Admin sajta

Repozitorijum sadrži produkcijske verzije panela za četiri baze i pet projekata,
postavke izgradnje i zaključane verzije biblioteka. [Veza sa servisima](docs/architecture.md#admin-sajta-nakon-obnove-22122026)
zahtijeva lokalne sockete na VPS-u. Turizam ostaje pauziran.

### 2026-12-22 — SEP u aplikaciji

Izvorni raspored iz aplikacije ostaje jedini pokretač SEP-a. Samostalan rad SEP-a uz ugašene ostale poslove uključuje se zasebno. Provjere KIF-a, indeksa i izvornog dokumenta zaustavljaju nejasne upise.

### 2026-12-22 — 60 korisničkih uputstava i tri nivoa pristupa

- [Plan i zapisnik](zadaci/17_Plan_uskladjivanja_60_korisnickih_uputstava.md) · [Evidencija](upustva/plan/evidencija.json) · [Zbirni plan](upustva/plan/Plan_korisnickih_uputstava.pdf).
- Lokalno je dopunjeno 51 postojeće uputstvo i napravljeno devet novih. Ukupno 613 stranica, 230 posebnih situacija, 317 ruta i 568 praćenih izvora. Svaka oznaka ima samostalni HTML i PDF.
- Javni katalog sadrži 55 vodiča. U Administratorskim uputstvima na `/uputstva-administratora` administratori agencija vide UP-052 i UP-053, a platforma i UP-050, UP-051 i UP-060. Stari javni link do UP-050 vraća 404 na lokalnoj verziji. Postojeća prečica za UP-051 je zadržana.
- Potvrđeno je 60 stavki u Notionu. Obnovljeni su zbirni dokumenti i planer. Produkcijsku verziju provjeriti odvojeno poslije objave. Poslovni postupci, podaci i baza nisu mijenjani.

### 2026-12-22 — Administratorsko uputstvo UP-051 (lokalno)

U meniju Pretplate dodato je [uputstvo za upravljanje pretplatama i licencama](src/app/admin/pretplate/uputstvo/page.tsx). Dostupno je samo ulozi administratora platforme. U evidenciji je 51 uputstvo, od kojih 50 ostaje javno. HTML i PDF imaju po sedam stranica sa demonstracionim primjerima.

## 2026-12-22 — Pretplate i licence u produkciji

- Verzija `e3b560f` je na produkciji. Svih 157 migracija je primijenjeno. Obje provjere pretplata i licenci su uključene poslije probne obnove i provjere dodijeljenih prava.
- Za potvrđenu agenciju važi trajni PREMIUM GRATIS sa robnim, svim modulima i bez ograničenja firmi, korisnika i automatizacija. Dvije postojeće firme imaju po četiri dodjele automatizacija, OFFICE i po jednu POS licencu bez isteka. Cjenovnik i korisnička ovlašćenja su sačuvani.
- Za naredne objave skripta koristi privatni privremeni direktorijum ako sistemski nije dostupan. Provjerena je izrada PDF-a. [Postupak i povratak](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#12-testiranje-i-puštanje-u-rad).

## 2026-12-22 — Pretplate, korak 12 završen lokalno

- [Zapisnik i povratak](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#12-testiranje-i-puštanje-u-rad). Na localhostu su uključene provjere knjigovodstva, modula, kvota, OFFICE i POS. Produkcijska konfiguracija nije mijenjana.
- START do 21.01.2027. uključivo. Aktivno je 9 od 10 firmi, 2 od 2 korisnička mjesta, 1 od 2 SEP mjesta i 5 od 5 OneDrive mjesta. Četiri OneDrive izuzetka i dva robna dodatka su privremeni GRATIS. Cijena sa ugovorenim dodacima ostaje 44,00 € mjesečno bez PDV-a.

## 2026-12-22 — Pretplate, prva faza, korak 11

- [Moja pretplata](src/app/agencija/podesavanja/pretplata/page.tsx) je dostupna administratoru agencije iz Dashboarda i Podešavanja. Prikazuje ugovoreni paket, trajanje, broj firmi i korisnika te iskorišćenost četiri kvote.
- [Obavještenja](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#11-obavještenja-u-programu) prate rokove, limite, pojedinačne dodatke, OFFICE i POS po kasi. Traka „Samo pregled“ sadrži razlog, mogućnosti i kontakt. Obnova se provjerava na 30 sekundi i pri povratku. Ograničenja za postojeće korisnike ostaju neuključena.

## 2026-12-22 — Pretplate, prva faza, korak 10

- Na kartici agencije obojeni status paketa i radnja za ograničenje, aktiviranje pristupa ili izbor trajanja obnove stoje zajedno gore desno. Promjena i dalje traži pregled i potvrdu.

- [Pregled pretplata i isteka](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#10-pregled-pretplata-i-isteka) dostupan je platformskom adminu na `/admin/pretplate`. Cjenovnik je na `/admin/pretplate?tab=paketi`. Paket, izdvojeni dodaci, OFFICE i pojedinačne kase imaju pretragu, filtere, rokove, potvrdu izmjena i istoriju.
- Ručni tok naplate provjeren je na izdvojenoj bazi. Bez nove migracije i bez uključivanja ograničenja za postojeće korisnike.

## 2026-12-22 — Pretplate, prva faza, korak 09

- Na kartici pretplate admin mijenja dodatna mjesta dugmadima **−** i **+** i pregleda zbir za paket i automatizacije prije potvrde. Migracija `20261222004000_pretplate_iznos_automatizacija` usklađuje iznos u bazi sa pregledom. Redovna doplata je broj mjesta puta ugovorena jedinična cijena. Zbirovi su razdvojeni po periodu i PDV-u, prije popusta za komplet po firmi.

- [Automatizacije i kvote](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#09-automatizacije-i-kvote) razdvajaju kvotu ugovora, dodatna mjesta, posebna odobrenja firmi i dodjele administratora agencije. Dodjele se uređuju u Podešavanjima, a ugovorene količine na kartici pretplate. Ista firma koristi jedno mjesto za prijem i knjiženje izvoda i jedno za obje vrste OneDrive arhiviranja.
- Migracija `20261222001200_pretplate_automatizacije` primijenjena je lokalno. Nema automatskih dodjela postojećim firmama. Dok je `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT` isključen, rasporedi koriste ranije postavke. Prije koraka 12 provjeriti dodjele za postojeće konfiguracije.

## 2026-12-22 — Pretplate, prva faza, korak 08

- [Dostupnost modula](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#08-dostupnost-modula) povezuje ugovorene stavke agencije i firme sa menijem, pravima i serverskim provjerama. Kartica prikazuje paket, dostupnost i posebne stavke sa periodima i cijenama. Privremeno isključenje čuva pregled istorije i ranije dodijeljena prava.
- Provjereni su robno poslovanje, zavisnosti knjiženja, masovne radnje, portal i nezavisnost fiskalne prodaje. Ograničenja su uključena samo u izdvojenom testu. Postojeći korisnici ostaju na ranijem režimu do koraka 12.

## 2026-12-21 — Pretplate, prva faza, korak 07

- [Limiti firmi i korisnika](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#07-limiti-firmi-i-korisnika) prate aktivne stvarne firme i naloge administratora i radnika. Kartica pretplate prikazuje potrošnju sa dodatnim mjestima. Aktiviranje i prenos su zaštićeni i pri istovremenim zahtjevima. Manji paket ne briše postojeće podatke.
- Primijenjena je lokalna migracija oznake `is_platform_demo`. Svi postojeći zapisi su zadržani i nijedna firma nije automatski označena kao demo. Primjena limita za postojeće korisnike ostaje za korak 12.

## 2026-12-21 — Pretplate, prva faza, korak 06

- [Istek i režim „Samo pregled“](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#06-istek-i-režim-samo-pregled) čuva pristup podacima, štampi i izvozu. Provjere su dodate u akcije, API, servise i pozadinske poslove. Upozorenje se osvježava i u otvorenoj sesiji. Obnova vraća ranija prava uz postojeća zaključavanja. Aktivna OFFICE ili POS licenca omogućava prodaju dok knjiženje čeka.
- Ograničenja su provjerena u izdvojenom okruženju. `SUBSCRIPTION_ACCOUNTING_ENFORCEMENT` ostaje isključen za postojeće korisnike do koraka 12.

## 2026-12-21 — Pretplate, prva faza, korak 05

- **Admin → Pretplate → OFFICE i POS licence** otvara `/admin/pretplate/licence`. Svaka firma ima posebnu OFFICE karticu, a svaka kasa svoju cijenu, period, platioca, GRATIS, ograničenje i istoriju. Podešavanje podržava više kasa i izbor podrazumijevane. Deaktivacija agencije se zaustavlja dok postoje važeće ili zakazane licence vezanih firmi.
- [Pravila i provjere koraka 05](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#05-office-i-pojedinačne-pos-kase). Provjera nove prodaje i odlaganje knjigovodstvenih upisa uključeni su samo u izolovanom testu. Prije uključivanja u koraku 12 provjeriti postojeće uslove.

## 2026-12-21 — Pretplate, prva faza, korak 04

- **Admin → Agencije → Pretplata** otvara karticu `/admin/pretplate/[agencijaId]` za dodjelu paketa, ručnu probu, izmjene uslova, obnovu, GRATIS, samo pregled, kvote i istoriju. Izmjene traže pregled i potvrdu platformskog admina.
- [Pravila i provjere](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#04-pretplata-agencije-i-gratis). Lokalno primijenjena migracija `20261221161500_pretplata_trajanje_stavke`. Samo naslijeđene stavke prate rok paketa. Fiskalni dio je ograničen na GRATIS postojećih licenci. Uključivanje ograničenja pristupa ostaje za kasnije.

## 2026-12-21 — Pretplate, prva faza, korak 03

- [Admin → Pretplate](src/app/admin/pretplate/page.tsx) na `/admin/pretplate` omogućava uređivanje paketa, pojedinačne ENTERPRISE ponude, pregled agencija i odstupanja, potvrdu vraćanja stavke i pregled istorije. Lokalno su postavljeni START, PRO i PREMIUM bez dodjele pretplata.
- [Migracija](prisma/migrations/20261221155000_pretplate_cjenovnik/migration.sql) dodaje primjenu cjenovnika po datumu i vezu pojedinačne ponude sa agencijom. Za buduću dodjelu sačuvati ugovorene uslove i stavke u istoj transakciji prema [planu](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#03-paketi-i-cjenovnik). Ograničenja ostaju isključena.

## 2026-12-21 — Pretplate, prva faza, korak 02

- [Centralna provjera](src/lib/subscription-access.ts) razlikuje knjigovodstvo, OFFICE firme i POS po kasi. Pri upisu ponovo čita sesiju, prava, uslove i zaključavanja u istoj transakciji. Poslovni dan se računa u zoni `Europe/Podgorica`.
- [Provjere i granice koraka](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#02-centralna-provjera-pristupa). Novi pozivi nijesu uključeni u postojeće poslovne tokove. Nepotvrđeni uslovi se zasebno prijavljuju i čekaju usklađivanje prije uključivanja ograničenja.

## 2026-12-21 — Pretplate, prva faza, korak 01

- [Plan i provjere](zadaci/16A_Plan_implementacije_prve_faze_pretplata.md#01-dopuna-baze-podataka). Migracija `20261221153000_pretplate_faza1_osnova` primijenjena je lokalno. Dodati su katalog i stavke, ugovorene cijene i kvote, periodi, GRATIS, OFFICE po firmi i POS po kasi.
- Ugovoreni iznos za naplatu generiše PostgreSQL. Promjene evidentiraju okidači u postojećem `audit_log` u istoj transakciji. U budućim akcijama obavezno poslati `created_by` pri unosu i `updated_by` pri izmjeni. Ne duplirati audit istog upisa.
- Nema automatske dodjele ugovora, naplate ni izmjene prijave. Kontrola pristupa iz koraka 02 i produkcijska primjena su odvojene.

## 2026-12-19 — Pregled podešavanja firme

- `/agencija/firme/podesavanja` zamjenjuje placeholder pregledom sačuvanih
  postavki aktivne firme: OneDrive, mail prijem, knjiženje, SEP automatika,
  bankovni račun/PDV status i kontakt/Reply-To. Dugmad vode na postojeće obrasce.
- Samo administrator agencije; firma se potvrđuje unutar agencije prije
  čitanja postavki. Bez poslovnih upisa, servisnih poziva ili izmjene baze.
- Tri regresije pokrivaju nedostupan kontekst, scope i obrisan mail nalog.
  Desktop/mobilni prikaz provjeren demonstracionim podacima, bez horizontalnog
  prelivanja. Tipovi i ciljani ESLint provjereni; evidencija/uputstvo usklađeni.

## 2026-12-19 — Dopuna uputstava po ekranima (verzija 1.1)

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


## Uklanjanje neuspjelih nacrta izlaznih faktura

- U detalju izabrati **Obriši nacrt** i potvrditi. Dokument, interni broj,
  pokušaji, fiskalne razmjene i audit ostaju sačuvani. Nema slanja PU ni storna.
- Odbijen dokument: dvije stabilne provjere svih stranica i detalja. P1
  `availableSince` je prva Live razmjena, ne trenutak kreiranja nacrta.
  Prije te granice prihvata se samo jedan potpuni Live odgovor na samoj
  granici (Rejected, Completed, HTTP 500 SOAP_FAULT) uz jedini FAILED
  pokušaj br. 1, env:CLIENT, isti API dokument, firmu, okruženje, korelaciju,
  razmjenu i vremena unutar lokalnog pokušaja. IKOF odbijenog zahtjeva
  nije JIKR. Stariji nepovezani, nepotpuni i nejasni slučajevi ostaju blokirani.
- Neposlat dokument: svi neuspjeli pokušaji vezani za isti ID, posljednja
  greška VALIDATION_ERROR, bez IKOF/JIKR, QR-a ili razmjena. Za
  ReadyForFiscalization administrator agencije mora posebno potvrditi
  otkazivanje. Samo tada aplikacija koristi postojeći operativni ključ
  (`invoices:storno` za firmu) za POST `cancel-unsubmitted`.
  Poseban ključ za čitanje provjerava Cancelled i praznu istoriju.
  Otkazivanje se ne vraća lokalnim rollbackom. Poslije prekida prvo ponovo
  provjeriti status. Već potvrđeni Cancelled ne šalje novi POST.
- Prava, firma, otvorena godina i PDV period, veze sa knjiženjima,
  zalihama i drugim dokumentima ostaju obavezne provjere.

## Lokalne regresije za štampu, osnovna sredstva i mail

- `npm test` na Windows/Node 20.10.0 prolazi: 544/544 bez preskakanja,
  uključujući prethodno zaustavljene grupe 48/48 i 212/212. Prolaze i 71
  provjera brisanja nacrta, matrica prava i provjera pokrivenosti brisanja firme.
  Na Node 24 dodatno potvrđeno 66/66 ciljanih testova.
- Testni loader koristi iste `@/` ključeve za relativne importe na Windowsu
  i POSIX-u. HTML/CSV/XLSX testovi ne pokreću Chromium. Samo pri učitavanju
  testa računovodstvene štampe na starijem Node 20 koristi se pravi `node:module`
  kao zamjena za nedostupni `process.getBuiltinModule`. Ovo ne mijenja zahtjeve
  aplikacije za Node niti zamjenjuje zasebni test stvarnog PDF renderovanja.
- Nema izmjena aplikacije, baze, produkcije ni fiskalnih dokumenata.

## 2026-12-18 — Usklađen navigacioni test i IRMS meni regresije

- Očekivanje kompletnog menija administratora usklađeno sa 17 jedinstvenih
  stavki, uključujući ranije dodati IRMS. Dodatne provjere potvrđuju admin
  IRMS link, četiri podmenija i njihove kategorije/poglede.
- Radnik i klijent ne vide IRMS ni njegove podmenije, sa praznom matricom,
  pravima izvještaja ili proslijeđenim IRMS/wildcard pravima. Ovo su testovi
  prikaza; nijesu zamjena za serversku autorizaciju. Aplikacijska pravila
  pristupa, role, baza i meni nijesu mijenjani.
- `npm run test:internal-navigation`: svih 15 testova prolazi; raniji pad
  16/17 je riješen. `tsc --noEmit` i ESLint izmijenjenog testa prolaze.
  U `npm test` prolaze 71 provjera brisanja, 13 fiskalnih, 55 IRMS,
  173 TypeScript i 43 računovodstvena testa. Runner se zatim zaustavlja
  na 8 nepovezanih padova od 48 testova sljedeće grupe: 5 PDF testova
  (`ERR_REQUIRE_ESM`, Puppeteer na Node 20.10.0), 2 mocka osnovnih sredstava
  i 1 mail mock. Preostale grupe zato nijesu izvršene; puni suite nije zelen.
  Bez migracije, produkcionih promjena ili deploymenta.

## Brisanje nacrta nakon neuspjele fiskalizacije

- Lokalno dodato Obriši nacrt u listu izlaznih faktura, sa potvrdom u detaljima.
- Dozvoljeno samo za nepovezan nacrt i potvrđen neuspjeh. Udaljeni status Failed
  bez JIKR-a nije dokaz odbijanja: read-only ključ čita cijelu paginiranu istoriju,
  dva kontrolna prolaza i stanje računa. Svaki pokušaj mora biti Complete/Rejected
  sa završenim lokalnim čuvanjem i pripadati istom računu, firmi i okruženju.
  Accepted (i uz LocalCompletion=Failed), timeout, otvoren, nepotpun ili nepoznat
  pokušaj, duplikati/promjena istorije ili nedostupna dijagnostika blokiraju brisanje.
- Djelimična operativna pokrivenost prihvata se samo za račun kreiran poslije
  poznatog početka Live indeksiranja, isključivo sa Live dokazima. Starija ili
  nepotvrđena istorija zahtijeva zasebnu provjeru. Nema direktnog čitanja XML-a
  iz sajta niti automatskog oporavka/slanja. Nedostajući read ključ/dozvole
  `invoices:read` + `exchanges:read` blokiraju brisanje; write ključ ostaje isti.
- Soft delete i audit čuvaju broj, API ID, lokalne pokušaje i ID-jeve provjerenih
  razmjena. Dodata 71 regresiona provjera; ispravljen CommonJS lint u test skripti.
  Bez migracije, stvarnog brisanja, promjene ključeva ili deploya.
- Provjere ove isporuke: svih 71 deletion provjera i 13 buyer/name testova
  prolazi; TypeScript i ciljani ESLint prolaze. Cijeli lint nema grešaka,
  uz pet ranijih upozorenja van izmijenjenih fajlova. `npm test` pokreće nove
  regresije na početku, pa i dalje pada na starom navigacionom očekivanju
  16 naspram stvarnih 17 stavki. To nije riješeno ovom isporukom.

## 2026-12-18 — Lokalna ispravka fiskalnog identiteta stranog kupca

- Fakture/avansi i POS (prvo slanje i obje retry putanje) koriste zajednički
  `fiscal-buyer.ts`: domaći PIB/JMBG ostaje `Tin/MNE`; strani PDV broj ide kao
  `Vat`, a strani poreski broj bez PDV identifikacije kao `Tax`. Nije svaki
  inostrani kupac PDV obveznik. Podržana su postojeća `pdv_broj`,
  `foreign_tax_number` i prepoznatljivi VAT brojevi u starom `pib` polju.
- ISO alpha-2/alpha-3 šifra ili poznat naziv države mapira se u alpha-3. Nova
  šifra ima prednost nad starim tekstualnim defaultom Crna Gora. Kod poznatog
  VAT prefiksa može se odrediti država ako nema eksplicitne šifre; neslaganje
  eksplicitne države/prefiksa i nepotpuni ino podaci blokiraju slanje, ne MNE
  fallback. Prefiks i vodeće nule ostaju. Nema provjere registracije u VIES-u.
- Postojeći udaljeni nacrt sa drugačijim IDType/IDNum/Country blokira se sa
  `FISCAL_BUYER_SNAPSHOT_MISMATCH`; ne prepravlja se niti zamjenjuje automatski.
  Uspješan/pending oporavak i serverski storno originala ostaju odvojeni.
  POS action retry sada ponovo koristi postojeći API ID, umjesto novog nacrta.
- Read-only izlazi korisnika: IF-2026-0002 (`a4dd0234-0088-4940-92ae-a6415c5a572e`)
  ima jedan FAILED pokušaj i API ID `9f1ec2bb-5124-460d-af5e-12f425b38792`.
  Arhiva istog broja/PU endpointa sadrži jednu razmjenu
  `9a6c436bc94640109a87bae470d2490a`, odbijenu sa Code=11, bez FIC/JIKR-a;
  poslato Tin/SK2120282813/MNE. Lokalno DRAFT/FiscalizationFailed, bez JIKR-a.
  To je utvrđeno stanje dostupnih evidencija, ne odobrenje novog slanja.
- Bez migracije, izmjene stvarnog partnera/snapshot-a/baze, deploya ili slanja
  računa. Postojeće skraćivanje fiskalnog naziva i puni nazivi štampe ostaju.
- TypeScript i ciljani ESLint su prošli; svih 13 ciljanih provjera
  mapiranja/servisa i postojećih fiskalnih naziva prolazi. Kompletni `npm test` nije zelen:
  postojeći navigacioni test očekuje 16 stavki menija, a aktuelni kod daje 17.
  Proširene CJS regresije imaju i nepovezane ESM (Node 20.10) / Prisma mock
  probleme na Windows-u; neizmijenjeni fajlovi tih testova nijesu popravljani.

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


## 2026-12-14 — IOPPD direktni prenos: lokalna implementacija, čeka stvarnu probu

- Plate → Obrasci → IOPPD ima Pripremi za IRMS uz svaki obrađeni mjesec.
  Prikazuje firmu/PIB/period, broj lica/obračuna i zbirove, pa traži potvrdu
  prenosa, validacije i čuvanja bez potpisa/podnošenja. Koristi postojeći XML
  builder i sve obrađene kategorije istog mjeseca, bez lokalnog fajla ili taba.
- Sa PDV-om dijeli transport kreiranja/schema/save/read-back, parametrizovan
  tipom i XML adapterom. PDV v6 provjera ostaje. IOPPD adapter čuva JMB kao tekst,
  redove kao niz i kontroliše iste vrijednosti prije i poslije čuvanja. Nepoznata
  struktura/verzija/registri ili promijenjeni podaci blokiraju nastavak.
- Plate export+update i IRMS view prava, scope/cert revizija, otvorena godina,
  hash XML-a i revizije obračuna; advisory pa user/year/calculation locks. Audit
  namjere je prije locks, završni audit u transakciji. Nema izmjene obračuna.
- 55 regresija i TypeScript prolaze. Stvarno čuvanje i aktuelni IOPPD format
  nijesu potvrđeni: IRMS čitanje/env timeout, korisnik trenutno nema obračun za
  probu. Nijedna stvarna IOPPD prijava nije kreirana/izmijenjena. Prvu probu
  provesti uz kontrolu rezultata; moguća dorada adaptera prema stvarnoj šemi.
  Bez migracije, commita i deploya.

## 2026-12-14 — Direktni PDV XML prenos i čuvanje na IRMS-u

- PDV prijava ima Provjeri i pripremi za IRMS pa eksplicitnu potvrdu Prenesi,
  validiraj i sačuvaj — bez podnošenja. Koristi isti builder kao XML izvoz,
  posljednje sačuvane iznose i serverski SEP sertifikat bez taba/lokalnog fajla.
- Kreiranje traži returnSheetTypeCode; šifarnici perioda/vrste čitaju se sa IRMS-a.
  Podržana provjerena PR-PDV2v6/PR_PDV_2025 šema. Schema validation, PUT save i
  read-back potvrđuju iste iznose, SUBMITTEDVALID i odsustvo digitalnog potpisa.
- Puna lista sprječava novi duplikat za period; postojeći nepotpisani nacrt može
  se prepisati tek kroz prikazanu potvrdu. Potpisano/predato/proknjiženo i više
  aktivnih prijava blokiraju prenos; odbačena se ne koristi. Nema submit poziva.
- PDV export+update i IRMS view prava, aktivna firma/godina, nezaključani period,
  hash lokalnog/udaljenog stanja, cert revizija, DB advisory/row locks, intent i
  završni audit. Ne mijenja lokalni obračun, knjiženje ili evidenciju podnošenja.
- Stvarna Chrome proba SUMMA 2611: BR-78334/2026 sačuvano bez greške, 898,80 €,
  nepotpisano i nepodneseno. Ponovna priprema prepoznaje istu prijavu. 50 testova,
  TypeScript i ESLint prolaze. Bez migracije, commita i deploya.

## 2026-12-13 — IRMS predlozi lokacije pri novom uvozu

- Opština osiguranja predlaže opštinu, poresku opštinu i mjesto rada u obrascu
  izabranih novih radnika. Sva tri polja su izmjenjiva/brisiva; UI izričito traži
  provjeru jer IRMS ne potvrđuje njihovu jednakost. Čuvaju se potvrđene vrijednosti.
- Radno vrijeme ostaje automatsko samo pri novom uvozu; naknadna dopuna uklonjena.
  Postojeći radnici ostaju nepromijenjeni. Bez migracije ili deploya.

## 2026-12-13 — IRMS automatsko radno vrijeme

- Novi uvoz mapira IRMS sedmične sate 40/30/20/10/5 na postojeće rasporede i
  procente 100/75/50/25/12.5. Nepoznati sati ostavljaju raspored za ručnu dopunu.
- Mapiranje se koristi isključivo pri uvozu novih radnika. Po zahtjevu korisnika
  uklonjeni su dugme i servis naknadne dopune postojećih. Mjesečni fond se ne
  izračunava iz sedmičnih sati. Bez migracije i deploya.

## 2026-12-13 — Precizna dopuna podataka za ugovor o radu

- Izbor zaposlenog odmah prikazuje samo nedostajuće podatke za nacrt, odvojeno
  za zaposlenog i firmu, uz linkove za dopunu. Zajednička provjera koristi se u
  prikazu i server action-u; izbor zaposlenog ostaje poslije validacione greške.
- Posebno označeni neaktivno radno mjesto, rok određenog ugovora prije početka,
  neto zarada 0 i nedostajući raspored radnog vremena. Dugme nacrta blokirano
  dok potrebni podaci nedostaju. Chrome provjera bez čuvanja ugovora/radnika.

## 2026-12-13 — Selektivni uvoz novih aktivnih IRMS radnika

- U Plate pregledu razlika moguće je izabrati nove aktivne, provjeriti ime/
  prezime i procenat radnog vremena, pa uvesti do 100 osoba. Server ponovo čita
  IRMS i prihvata samo jednoznačno aktivne nove JMB-ove. Postojeće ne mijenja.
- U transakciji se zaključavaju godina i firma; isti firm lock koristi ručno
  čuvanje radnika. Svi postojeći JMB-ovi firme, uključujući neaktivne/obrisane i
  normalizovane razmake/crtice, blokiraju duplikate. Kreiranje i audit su atomarni.
- Početak osiguranja prenosi se kao početak rada; UI traži provjeru. Zarada je
  0; nema automatskog ugovora, poreske opštine, računa ili mjesečnih sati.
- 38 regresija, TypeScript i ESLint čisti. PostgreSQL test kreiranja/defaulta,
  ponavljanja, izolacije, zaključane godine i audit rollbacka prolazi; sve QA
  izmjene poništene. Chrome izbor/polja provjereni bez uvoza stvarnih radnika.
  Bez nove migracije, commita i deploya.

## 2026-12-13 — Plate: pregled razlika sa IRMS-om

- Plate → Radnici ima dugme Pregled razlika sa IRMS-om. Poređenje po punom
  JMB-u prikazuje podudaranja, nove aktivne, odjavljene, samo lokalne i zapise
  za provjeru. Istorija iste osobe grupisana je uz prednost aktivnog osiguranja.
- Prikazuju se razlike imena, statusa i jednoznačnih datuma; dupli lokalni JMB
  i neispravni identifikatori zahtijevaju provjeru. Nema povezivanja po imenu.
- Isključivo čitanje: bez upisa radnika, obračuna, trajnih veza ili audit zapisa
  ovog pregleda. Ponovne provjere Plate/IRMS prava i aktivne firme poslije mreže.
- 33 testa i TypeScript/ESLint prolaze. Živa proba L GROUP: 0 lokalnih radnika,
  5 novih aktivnih i 55 istorijskih odjava; stanje baze ostalo nepromijenjeno.
  Bez migracije, commita i deploya.

## 2026-12-13 — IRMS osiguranici sa istorijom i filterima

- IRMS → Osiguranici → Svi radnici / Aktivni / Neaktivni. Čita se puni
  `/taxpayer/{id}/employees` registar, uključujući istorijske odjave. Lookup
  `/insured-persons` nije glavni registar i ne koristi se za ovaj pregled.
  Aktivni prate hasInsurance=1, neaktivni=2; ne zaključuje se status iz datuma.
- Kompletna paginacija i provjere firme, ukupnog broja i jedinstvenog ID-ja
  zapisa osiguranja. Ista osoba može imati više istorijskih redova. DTO sadrži
  samo kolone pregleda; imena/JMB nijesu u audit logu, URL-u ili localStorage-u.
- Filteri ime/JMB/opština/osnov i paginacija 25 redova rade u otvorenom pregledu.
  Nema automatskog upisa u Plate ili trajne arhive osiguranika. Poslije mreže
  ponavljaju se scope/PIB i cert revizija, audit bilježi samo zbirne brojeve.
- Stvarni Chrome L GROUP: 60 zapisa, 5 aktivnih i 55 neaktivnih. Potvrđeni
  podmeniji, filter bez rezultata, opština/osnov i paginacija istorije. 27 IRMS
  regresija prolazi. Bez migracije, commita i deploya.

## 2026-12-13 — IRMS obaveze u stvarnom vremenu

- IRMS → Obaveze u stvarnom vremenu: serverski sertifikat, aktivna firma,
  datum Obaveze do i Preračunaj. Svako otvaranje/preračun čita svježi IRMS
  odgovor, prikazuje glavnicu, knjižene/neknjižene kamate i ukupno po prihodu.
  Iznosi se parsiraju u cente bez float aritmetike. Prazna lista je odvojena
  od greške; neispravni/dupli prihodi ili iznosi ne prikazuju djelimičan rezultat.
- Isti X509/OIDC i ovlašćenje firme, ponovne kontrole konteksta/PIB-a i cert
  revizije nakon mreže, audit čitanja bez iznosa. Nema čuvanja salda u bazi,
  novih tabela, plaćanja, knjiženja ili deploya.
- Stvarni Chrome: SUMMA SUMMARUM, 11 prihoda; provjeren 12. i 13.12.2026.
  Prikaz vraćen na današnji datum. 24 IRMS regresije prolaze.

## 2026-12-13 — IRMS analitička kartica

- IRMS meni ima Analitička kartica: period knjiženja i opciono dospijeće do,
  sve šifre prihoda, originalni PDF pregled i preuzimanje bez IRMS taba.
  Podrazumijevana godina je iz radnog konteksta, dospijeće današnji datum u
  Europe/Podgorica. Istorijski period prije 2026. mora ostati u istoj godini.
- Koristi regularni POST reports/download-report sa serverski vezanim PIB-om,
  JSON parametrima i ReportFormat=pdf. Ista izolovana sertifikatska sesija,
  export/scope kontrole, ponovna provjera pristupa/verzije sertifikata i audit;
  provjera PDF MIME/potpisa/16 MB. Nema čuvanja fajlova u bazi ili migracije.
- Stvarna proba SUMMA SUMMARUM 2026: original 64.013 bajtova, tri stranice,
  prikazan u Chrome-u i preuzet u Downloads uz zadržavanje stranice aplikacije.
  Download atribut dodat i pojedinačnim prijavama. Bez commita i deploya.

## 2026-12-13 — IRMS prijave: serversko preuzimanje i trajno čuvanje

- Broj prijave je link ka lokalnom detalju sa originalnim PDF pregledom i
  dugmetom Preuzmi PDF. Server provjerava sačuvani zapis/agenciju/firmu/PIB,
  pravo export, stvarni IRMS detalj/ID/PIB i PDF MIME/potpis do 16 MB. Poslije
  preuzimanja ponavlja pristup i verziju sertifikata; audit prethodi isporuci.
  PDF se ne arhivira u bazi/repozitorijumu; sesija ostaje samo u memoriji.
  Chrome potvrđeni IOPPD pregled i stvarni PDV download, bez IRMS taba.
  Direktno potvrđeni PDF-ovi PR-PDV2, IOPPD, FI i PD; 28 ciljanih regresija prolazi.

- Glavni meni IRMS → Poreske prijave (`/agencija/irms/prijave`) koristi lični sačuvani SEP PFX/P12 administratora
  agencije: X509/OIDC PKCE i dodatno ovlašćenje firme; ne otvara IRMS tab.
  Firma se pronalazi po PIB-u među ovlašćenim firmama, bez fiksnog IRMS ID-ja.
- Poreske prijave imaju podmeni Sve / IOPPD / PDV / Završni računi / Porez na
  dobit / Ostalo. Odvojene adrese filtriraju sačuvani DTO po IRMS šiframa
  IOPPD / PR-PDV2 / FI / PD; nepoznate šifre ostaju u Ostalo. Preuzimanje je
  uvijek cijele liste. Stvarni Chrome pregled L GROUP: 154/186/13/11/0 = 364.
- `irms_prijave` i `irms_sinhronizacije` čuvaju podatke po agenciji/firmi/PIB-u.
  Jedinstveni IRMS ID sprečava duplikate; ponovni uvoz osvježava status/podatke.
  Čuva se samo dozvoljeni prikazni DTO, bez tokena, sertifikata i originalnih odgovora.
  Potpuna lista se validira prije atomske transakcije sa auditom; prethodni podaci
  se ne brišu ako portal zakaže ili neku prijavu više ne vrati.
- Backend provjerava administratora, aktivnu agenciju/firmu, izvjestaji view/create,
  očekivani kontekst i PIB, vlasnika/verziju sertifikata i noviju sinhronizaciju.
  Ovo je odvojeni spoljni registar svih godina, bez izmjena knjigovodstvenih
  dokumenata, PDV-a ili podnošenja prijava; zaključane godine se ne mijenjaju.
- Lokalna migracija `20261213170000_irms_prijave` primijenjena; Prisma generisan
  i dev restartovan. Purge usklađen za obje tabele bez podređenih FK, ukupno 94.
- Stvarna proba kroz dugme: 459 sačuvanih prijava; refresh zadržava sve;
  ponovni uvoz 0 novih/0 izmijenjenih i i dalje 459. Druga firma prikazuje svoj
  prazan pregled, povratak vraća 459. Bez novih IRMS tabova.
- 20 ciljanih serverskih/CBCG regresija i stvarna PostgreSQL rollback provjera
  prolaze: scope, upsert/status, promijenjen sertifikat, stale sync, audit rollback,
  prazna lista, nula naloga i stvarni purge testne firme uz očuvanje sertifikata.
  TSC i ciljani ESLint čisti. Bez commita i deploya.
- Suvišni browser prototip za poreske prijave uklonjen. Ekstenzija 1.2.2 ostaje
  za javnu IRMS pretragu i CBCG, bez dozvole scripting. Postojeća Chrome kopija
  osvježena na 1.2.2 i potvrđena kao uključena; aplikacija ponovo osvježena.

## 2026-12-12 — Ostali mail prilozi u Dokumentaciju / Primljeno

- Postojeće mapiranje mail foldera firme ima odvojeni opt-in `prijem_dokumenata` i datum `dokumenti_od`, uz ručno „Preuzmi dokumente sada“. Dokumenti se čitaju samo iz zasebnog foldera firme/odabranih podfoldera, bez zajedničkog INBOX-a i bez bankovnog message filtera. Pravila izvoda se zatim primjenjuju po prilogu, uz prepoznavanje bankovnog sadržaja; ostalo se prima kao dokumentacija. Prijem je nezavisan od checkbox-a automatskog knjiženja izvoda u 10:00.
- Original ide u `[osnovni folder firme]/[godina IMAP prijema u Europe/Podgorica]/primljeno`; otvorena poslovna godina je obavezna, datum iz naziva računa ne određuje odredište. Podržani su PDF/slike/XML/HTML i Excel/CSV/Word/TXT/ODS/ODT; ugrađene slike potpisa i nepodržani prilozi se preskaču. Postojeći limit cijelog mejla je 10 MB, dodatno najviše 100 priloga i 25 poruka po ciklusu.
- `MAIL` izvor u Primljeno prikazuje pošiljaoca, naslov i datum; JSON čuva izvorni nalog/folder/UID/UIDVALIDITY, Message-ID, indeks i SHA-256 bez pristupnih tajni. Stabilni ključ dokumenta sprečava ponovni prijem, uključujući pomjeranje poruke sa istim Message-ID-om. Arhivirani/uklonjeni dokumenti se ne oživljavaju.
- Trajna UPLOAD namjera sa jedinstvenim odredištem prethodi slanju bajtova. Ponovni pokušaj i audit/DB greška poslije cloud slanja nastavljaju isti fajl uz provjeru kolizije. `mail_dokument_prijemi` čuva ishod/grešku, sa ručnim retry-jem bez čekanja i pozadinskim odmakom 10 minuta za greške. Postojeće arhiviranje poslije KUF knjiženja ostaje isto. Novi prijem ne kreira KUF, izvod, nalog niti knjiženje.
- Produkcijska Node pozadina provjerava prijem svakih 60 sekundi samo za firme sa eksplicitnim opt-in-om. `MAIL_DOCUMENTS_ENABLED=false` isključuje ovu pozadinu; lokalno je za pozadinu potreban true. Migracija `20261212160000_mail_documents_incoming` je primijenjena lokalno i na svježoj izolovanoj bazi (150 migracija); SQL CHECK prihvata novi izvor MAIL. Prisma regenerisan, dev restartovan. Postojećim firmama prijem je ostao isključen i stvarni mail/cloud fajlovi nijesu obrađivani tokom provjera.
- Sedam novih policy/MIME testova i 28 IMAP testova prolaze. Standardni npm test prolazi (jedan postojeći skipped), TSC/ESLint/purge čisti; purge pokriva 92 firmne tabele. Izolovane DB regresije potvrđuju mješovite priloge, prava/scope/verziju, datum/godinu, stabilni retry/duplikate, očuvanje izvoda, nula finansijskih upisa i stvarni purge sintetičke firme uz očuvanje zajedničkog naloga/cloud originala.
- OneDrive root koji je greškom izabran kao folder godine odbija se prije slanja. Ranije pronađeno lokalno mapiranje Trans Cargo na `firme/TRANS CARGO/2026` nije mijenjano; za prijem treba osnovni `firme/TRANS CARGO`. Produkcijska objava i kontrolisana stvarna proba nakon uključivanja ostaju.

## 2026-12-12 — Kontrola minimalne neto zarade

- Radna mjesta imaju datiranu istoriju zahtijevanog nivoa I–VIII. Unos u postojećem šifarniku čuva agencijski/globalni scope, verziju i atomski audit; lično obrazovanje se ne koristi za minimum.
- Za redovne obračune od 2027. minimum je 1.000/1.250/1.400 EUR po nivou. Kontrola prikazuje relevantni osnovni neto 001, već proknjižene iznose istog mjeseca, minimum, razliku i odvojenu isplatu poslije obustava. Nepotpun osnov ili manjak ostavljaju zaglavlje DRAFT, uz sačuvane probne rezultate; ugovorena plata se ne mijenja.
- Odgovorna osoba potvrđuje sastav neta, primjenu/neprimjenu zaštite i dokument. Zaštita 31.08.2026. važi u kontroli samo tokom 2027, uz istorijski nivo i potvrdu istih/pretežno istih poslova, uključujući ponovno zaposlenje. Srazmjera po postojećem fondu/satima i vrijeme izjednačeno sa punim traže posebnu potvrdu. Naknade traže potvrđeni pravni osnov, minimum i relevantni neto, ograničen stvarnim mjesečnim netom; refundacija se ne zaključuje automatski.
- Backend ponavlja kontrolu u transakciji prije knjiženja. Potvrde imaju pravo plate/update, scope, verziju, godinu/PDV i atomski audit; knjiženje zadržava postojeća prava/lock-ove. Proknjiženi snapshot se ne mijenja naknadnom izmjenom radnog mjesta. Kopije u 2027. čekaju novu mjesečnu potvrdu i kontrolu.
- Migracija `20261212140000_payroll_minimum_control` dodaje JSON polja postojećim tabelama; nema novih FK. Test stvarnog purge-a uklanja firmu i kontrolne podatke, zajedničko radno mjesto ostaje. Migracija primijenjena na izolovanoj i lokalnoj bazi, ponovni deploy čist; Prisma regenerisan, dev restartovan. 71 payroll testova i ciljane DB regresije prolaze; TSC/ESLint/purge čisti. Puna standardna testna grupa takođe prolazi (raniji jedan skipped).
- Priprema i dalje prati predlog EPA 1277. Konačni propisi/prelaz/IOPPD i način naknade/refundacije moraju se potvrditi prije produkcije. Promjena kvalifikacije unutar jednog mjeseca blokira automatsku kontrolu i ostaje za posebnu obradu. Nije bilo produkcijske objave ili commita.

## 2026-12-12 — Euro model: datirana pravila plata

- Dodata migracija `20261212120000_payroll_euro_2027`: stari razredi i PIO/ZZZ stope završavaju 31.12.2026; od 01.01.2027 porez je 0% do 700 EUR i 9% iznad, PIO i nezaposlenost 0%. Posebne osnove dobijaju datirane nulte PIO/ZZZ redove; njihovi porezi, zdravstvo, prirez, Fond rada, sindikat i Komora ostaju postojeći.
- Po izričitom zahtjevu korisnika, aplikacija bira pravila prema mjesecu zarade (prvi dan), u redovnom obračunu i kopiranju. Snapshot stavke čuva mjesec, datum izbora i korišćene stope. Nedostajuća ili preklopljena konfiguracija blokira redovan obračun; eksplicitnih 0% je važeće pravilo. Sačuvani rezultati se ne preračunavaju automatski.
- Podešavanja plata → Pravila po periodima prikazuju poreske razrede/doprinose i datume važenja. Lokalna migracija primijenjena, Prisma regenerisan i dev restartovan. Nema novih tabela/FK; purge i dalje pokriva 91 tabelu.
- 46 payroll testova, 2 testa kopiranja, TSC i ciljani ESLint prolaze. Izolovana PostgreSQL baza: svih 148 migracija, ponovni deploy bez izmjena, ponavljanje SQL-a bez novih redova, osnovi 047/048/065/066/079, stari lifecycle sa knjiženjem/XML-om i kopiranje prolaze. Za 079 opisna osnovica ne blokira nulti doprinos; nepoznata potrebna osnovica i dalje blokira naplatu.
- Ovo je priprema prema predlozima EPA 1275/1278, koji su 12.12.2026. još u proceduri. Izbor po mjesecu je zahtjev korisnika, nije potvrđeno zakonsko prelazno pravilo. Produkcija nije mijenjana. Minimalac po radnom mjestu, istorijska zaštita i posebni prelazni/IOPPD zahtjevi iz specifikacije ostaju zaseban posao prije pune aktivacije.

## 2026-11-23 — PDF knjigovodstvenih izvještaja

- Dnevnik knjiženja, nalog, kartica konta i KIF/KUF imaju „Preuzmi PDF“ u postojećoj štampi. Jedan autorizovani print prikaz služi i HTML-u i serverskom PDF-u; filteri, scope, dodjele firmi i view/export prava ostaju u postojećim loaderima. PDF preuzimanje ima audit i private/no-store odgovor.
- Usklađene kompaktne veličine ćelija za štampu/PDF. Provjereni sintetički višestranični dokumenti sa ponavljanjem zaglavlja i zbirovima. Bez migracije, poslovnih upisa ili slanja mejla.

## 2026-11-23 — PDF bruto bilansa

- Pregled i postojeća štampa imaju „Preuzmi PDF“. HTML i serverski A4 landscape PDF dijele isti šablon i CSS, sa svim postojećim filterima i ponovljenim zaglavljem. Backend provjerava firmu/godinu i view/export prava; preuzimanje se auditira. Samo POSTED stavke, računanje u centima.
- Ovo je preuzimanje priloga; direktna mail dostava bruto bilansa još nije povezana sa fiskalnim outbox-om. Bez promjene baze i bez stvarnog slanja.

## 2026-11-21 — Dijagnostika produkcionog PDF renderera

- Produkcioni Chrome je naknadno instaliran, dopunjene su sistemske biblioteke i podešen sandbox. Korisnik je potvrdio uspješno preuzimanje PDF-a računa.
- Deploy sada prije builda provjerava stvarno pokretanje Chrome-a i generisanje sintetičkog PDF-a (`node scripts/check-pdf-runtime.cjs`), uz postojeći sandbox. Renderer bilježi grešku bez sadržaja računa. Potrebno izvršiti provjeru na serveru kao deploy korisnik i otkloniti prijavljeni runtime uzrok.

## 2026-11-21 — Ispravka SQL ograničenja brisanja dokumentacije

- Uzrok produkcione greške je propuštena migracija CHECK ograničenja statusa. Ranija tvrdnja „bez migracije“ nije bila tačna. Migracija `20261121120000_incoming_document_removal_status` dozvoljava BRISANJE i UKLONJENO uz sve stare statuse; obavezna je pri deploy-u.
- Stvarni PostgreSQL rollback test sada izvršava lokalno uklanjanje, cloud namjeru, neuspjeli simulirani DELETE, ponovni pokušaj i završetak, te provjerava da sync ne vraća uklonjeno. Stvarni OneDrive nije mijenjan. Obje ciljane testne grupe uključene su u standardni test runner.


## 2026-11-21 — Opcionalno brisanje originala sa OneDrive-a

- Uz lokalno uklanjanje dodato eksplicitno potvrđeno premještanje originala u OneDrive korpu. Backend provjerava scope/pravo izmjene, otvorenu godinu, nepovezan PRIMLJENO dokument bez dopuna, stvarni folder firma/godina/primljeno i eTag kroz If-Match. Nema permanentDelete poziva.
- Trajan auditirani status BRISANJE prethodi mrežnom pozivu i blokira obradu. Timeout ili DB/audit greška ostavljaju ručni ponovni pokušaj; potvrđen nestanak fajla dovršava meko uklanjanje. OneDrive sync ne oživljava uklonjen zapis. Bez migracije i stvarnog cloud brisanja tokom razvoja. Dvanaest ciljnih testova, TSC i ESLint prolaze; objava i kontrolisana cloud proba ostaju.

## Uklanjanje primljene dokumentacije — 2026-11-21

- Lokalno dodato „Ukloni iz evidencije“ za nepovezane primljene dokumente bez dopuna u otvorenoj godini, uz potvrdu, backend scope/prava i audit. Meko brisanje statusom UKLONJENO ostavlja fajl na OneDrive-u i sprečava povratak zapisa pri osvježavanju. Bez migracije; nije objavljeno.

## Završna provjera paketa prije commit-a — 2026-11-20

- `npm test`: 411 uspješnih testova, bez padova; jedan ranije označen preskočen test. Produkcijski `npm run build` i zasebni `tsc --noEmit` prolaze. Build ima postojeća CSS kompatibilnost/lint upozorenja, bez grešaka.
- Lokalna baza ima svih 146 migracija. Ponovljeni rollback testovi dostave, fiskalnog pristupa i POS aktivacije prolaze; testni zapisi nijesu sačuvani i nema stvarnih SMTP/API operacija. Purge pokriva 91 tabelu.
- Usklađene zastarjele otvorene PDF/mail stavke plana. Za objavu ostaju ciljni Chrome runtime, SMTP konfiguracija/eksplicitno uključivanje i kontrolisani stvarni browser/API/SMTP test; to nije dokazano lokalnim mock testovima. API saldo avansa, istorija gotovine i širi tokovi usaglašavanja ostaju zasebne faze.
- Ova provjera ne uključuje commit, push ili produkcijski deploy.

## PDF i slanje fiskalnih dokumenata mejlom — 2026-11-20

- Direktan serverski PDF za sve postojeće fiskalne izvještaje i potvrđene račune, uz postojeću A4 štampu. Puppeteer/Chrome ima isključen JavaScript i mrežne zahtjeve. Izvještaji dijele tabelarni dataset sa XLSX-om; PDF ima ponovljena zaglavlja, numeraciju i eksplicitne limite. API detalj je izvor konačnog PDF računa; provjeravaju se identitet/firma/okruženje/IKOF/JIKR i iznosi, uz istorijskog izdavaoca i originalni QR.
- `/portal/dostava` i `/agencija/fiskalna-dostava`: priprema PDF/XLSX priloga, zaštićen pregled/preuzimanje, primaoc/kopija/naslov/poruka i eksplicitna potvrda. Bajtovi i hash ostaju isti od pregleda do SMTP-a. Posebna prava za mail računa, mail izvještaja i adresar; postojeći klijenti ih ne dobijaju automatski. Linkovi iz izvještaja, detalja fakture i žurnala.
- Firmni adresar podržava više imenovanih kontakata, kontakte kupca iz računa i opšte kontakte izvještaja, izbor podrazumijevanog primaoca, pretragu/izmjenu/soft-delete. Čuvanje primaoca pri slanju je eksplicitan izbor i ne mijenja globalnog komitenta.
- Trajan outbox: DRAFT → QUEUED → SENDING → ACCEPTED/FAILED/UNKNOWN/BLOCKED. CAS sprečava dupli klik/obradu, worker ponovo provjerava autora/firmu/prava/hash, nejasan odgovor ne ponavlja automatski. Ponovno slanje pravi novi pregled istih bajtova i zahtijeva potvrdu. ACCEPTED nije dokaz isporuke/pročitanosti. Pozivnice ostaju odvojene od ovog toka.
- Nova lokalno primijenjena migracija `20261120120000_fiscal_delivery`, Prisma regenerisan i dev restartovan na 3000. Purge usklađen i stvarno testiran za novostvorenu firmu u rollback transakciji; 91 tabela. Pripreme 24h, potvrđeni prilozi 30 dana, zatim se brišu bajtovi uz istoriju.
- 73 ciljane regresije prolaze; DB rollback potvrđuje scope/atomski audit/duplikate/ponavljanje/soft-delete/purge. Pravi Chrome PDF i PDF.js rasterizacija sintetičke fakture i višestraničnog izvještaja prošli vizuelnu provjeru. TSC i ESLint bez grešaka (5 ranijih upozorenja). Nije bilo pravog SMTP ili fiskalizacije, niti produkcione objave. Stvarna dostava na kontrolisano sanduče i browser flow na serveru ostaju.
- SMTP je opt-in `FISCAL_MAIL_ENABLED=true` uz postojeća SMTP podešavanja; `.env.example` ostavlja false. Automatska provjera odbila je prelazak na podrazumijevano slanje, pa je zadržano eksplicitno uključivanje. Konfiguracija poštanskog servisa nije mijenjana. Operativne zavisnosti i provjere opisane u `docs/architecture.md`.

## Aktivacija POS-a kroz platformu — 2026-11-20

- `/admin/fiskalizacija/{firmaId}/pos` povezuje postojeću kasu ili kreira KASU-1 sa eksplicitno izabranim resursima fiskalne firme; aktivna jedinica, registrovani ENU te jedinice i operater odgovarajućeg okruženja. Spremnost i resursi se ponovo čitaju prije čuvanja; scope/verzija/Serializable transakcija i atomski audit. Kasa sa istorijom/depozitom ne može promijeniti fiskalnu vezu ovim postupkom.
- Linkovi iz podešavanja firme i korisničkog Fiskalnog pristupa. Admin odvojeno odobrava POS izdavanje korisniku; fakture i POS mogu zajedno. Uključivanje/isključivanje POS-a je platformsko, agencijski stari mutator više ne aktivira kasu. Operativna portal podešavanja ne mogu kreirati aktivan POS; magacin/integracija ostaju postojeći operativni tokovi.
- Bez migracije ili stvarnih fiskalnih poziva. Pet regresija + lokalni DB rollback za kasu/default settings/audit failure/isključivanje prolaze, TSC/ESLint i purge 89 čisti. Nije aktiviran produkcioni ili lokalni stvarni klijent; browser QA i objava ostaju.

## Pomoć u fiskalnom portalu — 2026-11-20

- `/portal/pomoc` zamjenjuje placeholder: objašnjenje trenutne spremnosti firme i zaključane godine, uputstva za dostupne odjeljke, česta pitanja i kopiranje podataka za podršku. Prečice prate prava/POS aktivaciju; isti portal scope guard. Nema slanja poruke ili API/baznih upisa. SSR regresije za ograničena prava i test/zaključano stanje prolaze.

## Fiskalni pristup korisnika — 2026-11-20

- Admin: `/admin/fiskalizacija/{firmaId}/pristup`, link iz Fiskalnih klijenata i podešavanja firme. Postojeći nalog iste agencije dobija pristup bez promjene identiteta/lozinke/knjigovodstvenih prava. Ako ga nema, admin kreira `klijent` nalog sa dodjelom postojeće firme; vidi ga i admin agencije u Klijentskim korisnicima. Pozivnica za lozinku i ponovno slanje preko postojeće e-mail infrastrukture.
- Fiskalna prava su sada odvojena na `korisnik_firma.fiscal_portal_enabled/fiscal_portal_permissions`; portal ih čita direktno. Agencija upravlja `korisnik_prava` za knjigovodstvene preglede i dokumentaciju. Ne može time odobriti/ukinuti fiskalni portal niti deaktivirati/ukloniti dodjelu odobrenog fiskalnog korisnika ili ga vezati za drugu firmu. Backend scope, zajedničko zaključavanje, revizija i atomski audit za dodjelu/ukidanje.
- Direktni tok ostaje: ista firma u direktnom kontejneru i `/portal`; nalog firme agencije ulazi na `/klijent` i otvara Fiskalizaciju. Spremnost produkcije ostaje nezavisna od prava naloga. Migracija `20261120100000_platform_fiscal_access` kopira samo ranije eksplicitne FISCAL_CLIENT/FISCAL_OPERATOR dodjele; običnim klijentima ne uključuje pristup automatski.
- Migracija primijenjena lokalno; Prisma regenerisan i dev restartovan na 3000. 58 ciljnih regresija + lokalni DB rollback (vidljivost klijenta, odvojena prava, revoke, audit rollback), TSC i ESLint bez grešaka; 5 ranijih lint upozorenja. Purge pokriva 89 tabela; polja pripadaju postojećoj dodjeli bez novih podređenih FK. Stvarni nalozi, mejlovi i fiskalni API nijesu mijenjani; produkcijska objava i browser/end-to-end prijava ostaju.

## Izvještaj avansa — lokalna evidencija, 2026-11-20

- Dodati `/agencija/pos/promet/avansi` i `/portal/izvjestaji/avansi`, sa paginacijom po 50 avansa. Period/godina biraju izvorne potvrđene SUMMA EUR avansne račune sa API ID/JIKR, odvojeno Test/Production. Obični promet i dalje isključuje avanse i njihova umanjenja.
- Za izabrane avanse čitaju se trenutno sačuvane veze konačnih računa svih godina iste agencije/firme. Potvrđeno korišćenje traži NORMAL OFFICE INVOICE, Fiscalized/API ID/JIKR, istog kupca/valutu/okruženje i ispravan iznos. Nacrti, greške, StornoCreated, obrisane/neusklađene veze ostaju za provjeru, ne predstavljaju potvrđene rezervacije.
- Završeno umanjenje se prikazuje iz lokalnog Fiscalized stanja sa zasebnim remote ID/IKOF/JIKR i tačnim zbirom raspodjele; odvojeno je od korišćenja. Prikazuju se veze sa brojem konačnog računa i umanjenja. Nema duplog sabiranja konačnog prometa ili materijalizovanog umanjenja kao nove prodaje.
- Izvještaj eksplicitno nije istorijski saldo na kraj perioda, dokaz bankovne uplate ni potvrda API raspoloživosti/rezervacija. API saldo i storno/obnova avansa zahtijevaju zaseban read-only pregled. Nepotvrđene veze se sabiraju samo u EUR, a valuta svake veze ostaje vidljiva.
- Zajednički RepeatableRead snapshot i limiti 5.000 izvora/5.000 povezanih korišćenja/50.000 stavki. Excel dodaje Avansi/Korišćenja avansa; portalski CSV i A4/browser PDF koriste isti obuhvat. Bez migracije, poslovnih upisa ili API poziva. TSC/ESLint i 48 relevantnih regresija prolaze; vizuelni browser QA preostaje.

## Zbirni fiskalni izvještaji po istorijskom kontekstu — 2026-11-19

- Dodati `/agencija/pos/promet/{operateri,uredjaji,jedinice}` i `/portal/izvjestaji/{operateri,uredjaji,jedinice}`. Broj računa/korekcija, prodaja, negativne korekcije, osnovica, PDV i promet nakon korekcija. Isti backend scope agencije/firme/godine/kanala i odvojeno Test/Production okruženje kao fiskalni promet.
- Grupisanje koristi isključivo validirani firstSend snimak: operator kod; ENU kod sa kodom jedinice; kod jedinice. API firma i okruženje učestvuju u identitetu grupe. Storno koristi sopstveni kontekst, ne kontekst originala. Nepoznati istorijski podaci ostaju u posebnoj grupi i ukupnom zbiru, uz vidljiv broj dokumenata i iznos.
- Prikaz do 50 grupa po strani nakon obračuna cijelog bounded skupa; bez tihog odsijecanja iznad 5.000 dokumenata/50.000 stavki. XLSX dobija odgovarajući grupisani list, portalski CSV iste grupe; A4/browser PDF ima isti obuhvat. Bez novih migracija ili poslovnih upisa.
- U zajedničkoj formi presjeka dodata vidljiva POS kasa; agencijski pregled i izvoz prihvataju iste filtere. Regresije provjeravaju pripisivanje korekcije, granice firme/okruženja/jedinice, nepoznate dokumente, zbir prije paginacije i XLSX/CSV/A4. Vizuelni browser QA i pravi serverski PDF preostaju.

## Istorijski fiskalni kontekst računa — 2026-11-19

- Nova nullable JSON kolona `fiscal_context_snapshot` na postojećem fiskalnom računu. Čuva samo API first-send kodove poslovne jedinice/ENU-a/operatera i identitet API dokumenta/firme/okruženja/JIKR. Izvor potvrđen u API `InvoiceDiagnosticFields` i `AdminReadModels` na ec94031cdcabcb1146820ef6133cc9c997c783a1. Trenutne resource labele i preparation snapshot se ne koriste kao istorijski dokaz.
- Dopuna u postojećim potvrdama OFFICE, POS i storno tokova; POS retry i confirmed-result recovery zadržavaju isti snimak. Podaci bez potvrđenog statusa/JIKR, pogrešnog ID-a/okruženja ili bez punog firstSend ostaju neevidentirani. Nema automatskog backfill-a starih računa. API mora vraćati pune dijagnostičke podatke da bi snimak bio dostupan.
- Žurnal i detalj prikazuju istorijske kodove ili „nije evidentiran“. XLSX i portalski CSV dodaju tri istorijske kolone. Grupisani izvještaji su dodati u narednom koraku opisanom iznad.
- Ručna migracija `20261119120000_fiscal_context_snapshot` lokalno primijenjena, Prisma regenerisan i dev restartovan na 3000. Prisma read smoke prošao; purge pokriva svih 89 firmi vezanih tabela. JSON se briše zajedno sa računom, bez novih podređenih FK. Testovi simuliraju API/potvrdu/oporavak; stvarni račun nije fiskalizovan niti naknadno dopunjavan. Produkcija nije mijenjana.

## Fiskalni promet po kupcima — 2026-11-19

- Lokalno `/agencija/pos/promet/kupci` i `/portal/izvjestaji/kupci`, sa prodajom/korekcijama/brojem računa/osnovicom/PDV/prometom. Grupisanje koristi partner ID i istorijsku verziju naziva/poreskog broja iz buyer_snapshot; legacy fallback na adresar je jasno označen. Jednaki nazivi ili PIB različitih partnera se ne spajaju.
- Pregled grupiše cijeli bounded RepeatableRead skup pa prikazuje do 50 redova po strani. Limit 5.000 računa/50.000 stavki se odbija eksplicitno; nikad nema zbira samo tekuće stranice. Scope firme/godine/agencije i dozvoljenih OFFICE/POS kanala ostaje na backendu. Pretraga kupca obuhvata i istorijski snimak.
- XLSX dodaje list Kupci; direktni portal ima i CSV, a obje strane A4/browser PDF. Ista autorizacija izvoza, audit, filteri i obračun kao ostali izvještaji. Bez migracije ili poslovnih upisa; browser QA ostaje.
- Presjek po operateru nije implementiran: invoice nema sačuvan istorijski operator ID/kod. Današnji fiscal_operator_id na POS kasi se ne koristi za pripisivanje starih računa. Potrebna dopuna trajne evidencije potvrđenog zahtjeva i zaseban tok za postojeće račune.

## Elektronski i korektivni žurnal — 2026-11-19

- Lokalno dodati portal pregledi `/portal/izvjestaji/zurnal` i `/portal/izvjestaji/korekcije`; agencija bira vrstu izvještaja na zajedničkom fiskalnom prometu. Hronološki prikaz sa stavkama, IKOF/JIKR, iznosima i vezom/razlogom korekcije kada su evidentirani. Originalna referenca se prikazuje samo unutar iste agencije i firme.
- Zajednički obračun i SQL paginacija po 50 dokumenata; ista prava, okruženje i period kao promet. Korektivni žurnal izdvaja korektivne dokumente. Excel dodaje originalni broj/IKOF/razlog; A4 koristi zajednički sadržaj žurnala i browser Save as PDF. Izvoz zadržava limite 5.000 dokumenata/50.000 stavki i audit.
- Bez migracija, fiskalizacije, slanja maila ili promjene poslovnih podataka. Browser/vizuelni QA i pravi serverski PDF ostaju za narednu provjeru.

## Kontrolisana dopuna nedostajućeg fiskalnog okruženja — 2026-11-19

- Iz razlika u admin usaglašavanju otvara se pregled `/admin/fiskalizacija/usaglasavanje/[invoiceId]`. Prikazuje lokalno/API okruženje i razloge dozvole ili blokade. Posebna potvrda u formi i backend platform-admin guard.
- Dopuna mijenja samo null `fiscal_environment` prema ponovo pročitanom potvrđenom API dokumentu. Zahtijeva jednake API ID/firma, postojeće Fiscalized status/IKOF/JIKR/zvanični broj/vrijeme/iznose/EUR i običnu StandardSale prodaju bez korekcija/avansa. Ne mijenja status, iznose, stavke, identifikatore ili knjiženja.
- Blokira KIF/nalog/POS batch, nezavršen računovodstveni tok, zaključanu godinu/PDV period, neaktivnu firmu/suspendovanu vezu i zastarjelu verziju pregleda. Serializable transakcija zaključava godinu/firmu/vezu/račun/PDV periode; audit je atomski sa jedinom dopunom.
- Lokalno implementirano, bez migracije i bez izvršene dopune stvarnog računa. Regresije simuliraju upis i rollback; realni DB/live/browser QA ostaju. Ovo nije opšta sinhronizacija ili oporavak fiskalizacije.


## Fiskalno usaglašavanje — read-only admin kontrola, 2026-11-19

- Novi `/admin/fiskalizacija/usaglasavanje` traži platform admin ulogu prije svih upita. Povezanu lokalnu firmu i agenciju izvodi iz FiscalCompanyLink, ne iz korisničkog tenant parametra. Koristi odvojeni serverski ključ za čitanje.
- API SalesNet dokumenti porede se po API ID-u sa lokalnim SUMMA OFFICE/POS skupom u istom Podgorica periodu. Prikaz nedostajućih veza/dokumenata, razlika statusa, okruženja, valute i osnovice/PDV/bruto; ukupan prodajni zbir odvojen od svih potvrđenih API dokumenata.
- Potvrđen ugovor iz API izvora ec94031cdcabcb1146820ef6133cc9c997c783a1: turnover-v1; prodaja uključuje StandardSale/FinalWithAdvance/OrderSale i SaleCorrection/OrderCorrection. API partial coverage se ne skriva. Granica 500 API i 5.000 lokalnih kandidata; nepotpune stranice i promjena API zbira odbijaju nalaz.
- Samo kontrola, bez sinhronizacije/upisa/fiskalizacije. TSC/ESLint i simulirane regresije; živi API i browser nijesu provjereni. Dva sistema nemaju atomski snapshot, što je eksplicitno navedeno.


## Klijentski fiskalni izvještaji — Excel (3c), 2026-11-19

- Direktni portal ima Preuzmi Excel na prometu, artiklima i plaćanjima, uz postojeće izvjestaji/export pravo. XLSX dijeli writer sa agencijom i dodaje grupisani list Artikli ili Plaćanja za odgovarajući pregled; filteri i doprinos dokumenta prikazani odvojeno od cijele vrijednosti računa.
- Zajednički `loadBoundedFiscalExport` koriste agencijski izvozi i portalski Excel/CSV/A4. Isti snapshot i ograničenje 5.000 dokumenata/50.000 stavki; neispravni periodi u izvozu se odbijaju umjesto tihog podrazumijevanog perioda.
- Kod artikalnog filtera list Stavke sadrži samo matchingLines. Prazna/nepoznata stopa ne izvozi se kao 0%. Browser QA i serverski PDF još otvoreni; nema baze/deploya.


## Fiskalni promet — A4 štampa / browser PDF (3b), 2026-11-19

- Novi `/stampa/pos/promet` i dugme A4 / PDF u zajedničkom agencijskom prometu. Sažetak, PDV i kompletna lista računa, oznaka okruženja, firma/PIB, period/obuhvat i vrijeme generisanja. A4 landscape, ponovljena zaglavlja tabela i zaštita redova od preloma.
- Excel i štampa dijele `loadAgencyFiscalExport`: ista prava, filteri, limiti i RepeatableRead čitanje. Otvaranje štampe auditirano. A4 koristi browser print/Save as PDF; serverski PDF fajl za direktno preuzimanje/e-mail još nije implementiran.
- TypeScript/ESLint i SSR/route/XLSX regresije prolaze. Vizuelni browser/PDF QA nije izvršen. Nema novih tabela ili poslovnih izmjena.


## Fiskalni promet — Excel izvoz (3a), 2026-11-19

- Agencijski promet dobio Preuzmi Excel i zasebnu serversku rutu izvoza. Listovi Sažetak/Računi/Stavke/PDV dijele portalski obračun. Brojevi/PIB/šifre ostaju tekst, novac i količine numerički; datum dokumenta je Excel datum po Podgorici. Računi imaju jedan red po dokumentu, stavke zaseban list radi izbjegavanja duplih ukupnih iznosa.
- Backend traži view+export po kanalu, uz postojeću dodjelu i scope. Izvoz koristi RepeatableRead, odbija neispravan period i više od 5.000 računa ili 50.000 stavki bez skraćivanja. Uspješno generisanje auditirano, odgovor private/no-store.
- Ovo je samo agencijski XLSX prometa/pregleda računa, ne svi planirani izvozi. PDF i direktni portal ostaju. Nema baze/fiskalizacije/deploya.


## Fiskalni promet — bočni pregled i POS filter, faza 2c, 2026-11-19

- Agencijski promet otvara read-only bočni detalj postojećeg računa uz sačuvane filtere/stranicu. Izdavalac i kupac su iz istorijskih snapshot-a, zatim stavke/PDV/ukupno, IKOF/JIKR, okruženje i plaćanja. Detalj je ograničen istim scope-om i filterima kao lista. Na užem ekranu prelazi ispod liste.
- Dodat filter postojeće POS kase sa opcijama iste firme/agencije. Nije predstavljen kao istorijski ENU: OFFICE dokument nema zaseban sačuvan ENU snapshot, a trenutna konfiguracija kase nije dokaz istorijskog uređaja. Puni ENU filter preostaje.
- TSC/ESLint i 10 fokusiranih regresija; browser i produkcioni QA nijesu izvršeni. Nema migracije ili poslovnog upisa.


## Fiskalni promet — serverska paginacija (2b), 2026-11-19

- Agencijski `/agencija/pos/promet` sada koristi SQL aggregate za prodaju/korekcije i groupBy poreskih kategorija. Samo dokumenti tekuće stranice čitaju se sa skip/take 50 i stabilnim sortiranjem. Zbir ostaje za cijeli obuhvat, ne za stranicu.
- Čitanja su u RepeatableRead transakciji radi istog snimka zbira i dokumenata. Backend prava iz 2a ostaju. Portal i puni izvozi još koriste postojeći reader; izmjena nije globalna optimizacija svih izvještaja.
- TSC/ESLint i osam fokusiranih regresija prolaze (mock infrastruktura; nema DB/live ili browser QA). ENU, bočni detalj, API usaglašavanje i PDF/XLSX ostaju.


## Zajednički agencijski fiskalni promet — faza 2a, 2026-11-19

- Novi `/agencija/pos/promet` koristi isti lokalni reader/obračun kao direktni portal. Sva prodaja, OFFICE ili POS, period aktivne godine, kupac i okruženje; zbir cijelog rezultata, PDV i dokumenti po 50 redova. Ulaz iz POS izvještaja i Robno → Izlazne fakture.
- Pravo pregleda provjerava se odvojeno za robno i pos, uz agenciju/firmu/dodjelu/godinu. Korisniku sa jednim modulom backend prisilno ograničava kanal; query ga ne može proširiti. Zatvorena godina dozvoljava read-only pregled.
- Ovo nije kompletna faza 2: ENU filter, serverska paginacija čitanja (sada se dijeli samo prikaz nakon zbirnog obračuna), bočni detalj i usaglašavanje sa API-jem ostaju. Nema PDF/XLSX/e-mail dopune ni promjene baze. Browser QA/produkcija nijesu provjereni.


## Fiskalni izvještaji — faza 1a, 2026-11-19

- Zajednički `confirmedSalesWhere` ograničava lokalnu prodaju na potvrđene SUMMA dokumente iste agencije/firme/godine, eksplicitno okruženje, EUR i običnu prodaju/korekcije. Portal uključuje OFFICE_STORNO. Avansi, umanjenja i nepoznati tipovi/okruženja nijesu prećutno prodaja.
- Portal i POS imaju izbor produkcija/test, podrazumijevano produkcija; izbor se prenosi u štampu/CSV. POS reader koji koristi uvoz pazara sada podrazumijevano čita produkciju. Portal razdvaja pozitivnu prodaju i korekcije, precizira plaćanja i naziv prometa.
- Ovo je lokalna prva podfaza plana u `zadaci/fiskalizacija/PLAN_UNAPREDJENJA_FISKALNIH_PREGLEDA_I_IZVJESTAJA.md`. Nema migracije, izmjena poslovnih podataka, slanja računa/e-maila ili objave. Sinhronizacija i API usaglašavanje nijesu implementirani; zajednički agencijski pregled i ENU filter preostaju.

## Agencijske izmjene globalnih partnera — 2026-11-18

- Na Nalozi → Partneri globalni red ima Uredi za moju agenciju. Obrazac čuva naziv, PIB, adresu, kontakte i ostale podatke u `agencija_komitent_izmjene`, uz jedinstvenu agencija/komitent vezu i verziju za kontrolu konkurentnih izmjena. `Komitent.id` i postojeći dokumenti ostaju isti; originalni GLOBAL zapis nije mijenjan.
- Centralni Prisma read sloj primjenjuje samo izmjene prijavljene agencije na direktna/nested čitanja partnera i efektivnu pretragu/count. Identitet, stvarni scope i JSON fiskalni/poslovni snapshoti se ne prepisuju. Admin platforme čita kanonske podatke. MAPR import i zakazani bankovni tok imaju izolovan eksplicitan async kontekst agencije. API pretraga prikazuje prilagođenog partnera kao AGENCY bez drugog rezultata.
- Lokalna migracija `20261118170000_agencija_komitent_izmjene` je primijenjena, Prisma generisan i dev restartovan. Tabela je agencijska, bez firma_id i djece; ostaje poslije purge jedne firme. Stvarni rollback test pokriva dvije agencije, pretragu/API/count/nested prikaz, nepromijenjen original, verziju, scope, audit rollback i purge testne firme. `npm test`, TSC/ESLint i purge coverage prolaze; stranica se kompajlira (307 bez sesije). Browser vizuelni QA ostaje.


## Partneri — serverska pretraga i filteri — 2026-11-18

- Dodatni partner ima Obriši i filter Obrisani/Vrati partnera preko `aktivan=false`, bez fizičkog brisanja i bez promjene istorijskih dokumenata. Backend provjerava firmu/dodjelu, delete/update pravo, agencijski/firmin scope i zaključava red; audit i status su ista transakcija. Pretraga koristi stilove forme i razmak dugmadi. Tri regresije provjeravaju brisanje/vraćanje, prava/scope, idempotenciju i rollback audita.

- Nalozi → Partneri prikazuje paginiranu listu po 50 dostupnih globalnih/agencijskih/firminih partnera. Pretraga naziva, PIB-a, PDV broja, grada i šifre aktivne firme, uz vidljivost i domaći/ino filter. Lista i pretraga su prije obrasca; sopstveni partneri imaju Uredi, globalni imaju Uredi za moju agenciju.
- Provjereni ograničenje upita, scope i filteri simuliranim ORM-om; TSC/ESLint čisti. Vizuelni browser QA nije izvršen jer browser host nije dostupan.


## MAPR računi izdavaoca van PDV-a — 2026-11-18

- Uvoz KIF/KUF i MAPR preview prihvataju SEP račun bez `sameTaxes` kada MAPR izričito vraća `issuerInVat=false`, nulti/izostavljeni PDV i jednake ukupne, osnovne i `taxFreeAmt` iznose. Zajednički normalizator formira 0% red; nedovoljni ili neusaglašeni podaci ostaju odbijeni.
- Povod je potvrđeni javni MAPR odgovor za DIGITELLA, PIB 03337081, račun 111/2026 od 350 EUR. Provjereno čitanjem bez upisa računa; četiri MAPR regresije i TypeScript prolaze. Korisnik treba ponoviti neuspjele importe.


> Posljednje ažuriranje: 2026-11-17. Izvor istine za stanje. Detaljna pravila su
> u [`AGENTS.md`](AGENTS.md), domen u [`docs/`](docs/), originalna spec u
> [`zadaci/`](zadaci/).

Aplikacija je Next.js + Prisma knjigovodstveni sistem za agencije. Rad ide kroz
globalni kontekst: agencija, firma i poslovna godina se biraju gore, moduli
koriste taj izbor. Lokalno: `npm run dev`, `http://localhost:3000`.

## OneDrive izvodi i brojači za obradu — 2026-11-15

- Izvodi koriste povezani folder aktivnog žiro računa i godine za pregled statusa i pojedinačni ili zbirni uvoz. Broj izvoda, račun i datum se čitaju iz fajla, a provjera duplikata obuhvata i mail izvode. Spremni izvodi se knjiže kroz postojeće akcije.
- Početni pregled pokazuje OneDrive izvode koji čekaju uvoz ili knjiženje, fajlove za provjeru i račune ili nerazvrstane skenove iz foldera Primljeno. Dokumenti povezani sa proknjiženim KUF računom i nalogom izuzeti su iz brojača.

## Mail izvodi i OneDrive arhiva — 2026-11-14

- U Izvodi → Podešavanja administrator agencije povezuje OneDrive folder za aktivnu firmu, poslovnu godinu i bankovni račun preko postojeće OneDrive veze agencije.
- Pozadinski posao čuva originalni IMAP prilog kada i izvod i nalog dobiju status POSTED. Podržani su ručno i zakazano knjiženje. Fajl ide iz memorije na OneDrive kao npr. `045.pdf`, `045.html` ili `045.xml`.
- Istovjetan sadržaj na odredištu prihvata se kao sačuvan. Različit sadržaj sa istim nazivom ostaje za provjeru. Privremena greška se ponavlja poslije 10 minuta. Status je vidljiv u Mailovima, a greške i u Podešavanjima izvoda.
- Stari mail uvozi dobijaju IMAP referencu kada se ponovo pokrene uvoz iste poruke na istoj lokaciji. Knjigovodstveni duplikat ostaje blokiran.

## Klijentska dokumentacija, KUF i OneDrive — 2026-11-14

- Konto izabran za dobavljača primjenjuje se na njegove račune koji čekaju unos konta, po PIB-u. Zbirni uvoz dobavljača provjeren je u Chrome-u na pet probnih računa.
- Zbirni KUF uvoz nastavlja tokom navigacije i promjene firme u istoj kartici agencije. Posao i rezultati su odvojeni po korisniku, firmi i godini, a svaki zahtjev provjerava prava u izvornom kontekstu. Osvježavanje cijele kartice prekida preostali rad.
- Dokumentacija ima akciju Premjesti proknjižene račune za aktivnu firmu i godinu. Koristi iste provjere i postupak kao pozadinska arhiva. Periodični posao se registruje pri pokretanju Node procesa i provjerava OAuth konfiguraciju pri svakom prolazu.
- Uvezi sve račune obrađuje primljene ulazne račune i nerazvrstane skenove redom, uz zajedničku ili pojedinačnu KUF knjigu. Prikazuje napredak, a greške, duplikati i nedostajuća konta ostaju uz odgovarajući račun. Knjiženje se pokreće zasebno.
- U Primljeno se može izabrati zajednička KUF knjiga za sesiju kartice, po korisniku, firmi i godini. Pojedinačni račun može koristiti drugu knjigu.
- Implementirani su klijentsko slanje, mobilno fotografisanje više strana u PDF, rotacija i ručni izrez, odvojeno snimanje QR-a, lijepljenje MAPR linka, pregled pošiljki i dopune. Dokumentacija je posebno pravo za dodijeljenu firmu.
- Agencija povezuje OneDrive i postojeći folder firme. Upload ide direktno iz preglednika u `firma/godina/primljeno`, PostgreSQL bilježi potvrđeni OneDrive ID i audit. Agencijski pregled periodično otkriva skenove dodate direktno na OneDrive i ima ručno osvježavanje.
- Postojeći MAPR uvoz i ručni KUF unos povezuju original s računom u istoj transakciji. KUF račun i njegova stavka naloga otvaraju isti original preko identifikatora fajla. Pozadinska provjera koristi potvrđeni status KUF računa i naloga za premještanje u `ulazni/MM[/kartica|gotovina]`, ponavljanje i povrat u Primljeno.
- Migracija primijenjena na izolovani PostgreSQL. DB regresije koriste testne fajlove i simulirani OneDrive. Lokalno su potvrđeni Microsoft prijava i OneDrive arhiviranje za 3L COMPANY. Kamera na fizičkom telefonu i produkcijska konfiguracija još čekaju probu.

## Odluka: zajednička baza i kasnija obnova jedne agencije — 2026-11-14

- Odlukom vlasnika ostaje jedna zajednička baza za sve agencije. Ne planira
  se prelazak na posebnu bazu po agenciji.
- Obavezni budući zadatak `F-OPS-AGENCY-RESTORE`: vraćanje podataka samo
  izabrane agencije iz postojeće kopije zajedničke baze, bez vraćanja podataka
  drugih agencija ili prepisivanja zajedničkih šifarnika.
- Status: planirano za kasnije, nije implementirano. Obuhvat i kriterijumi
  prihvatanja zapisani su u NEXT_STEPS.md i CSV/Excel planeru. Postojeći
  backup cijele baze ostaje; u ovoj sesiji nema promjena aplikacije ili servera.

## Glavni sajt summasummarum.me u deploy panelu — 2026-11-13

- Dodat osmi cilj `summasummarum`: naziv Summasummarum.me — glavni sajt,
  skripta `/home/deploy/deploy.sh`, projekat `/var/www/app`, grana main,
  PM2 `moj-sajt`, HTTP provjera na 127.0.0.1:3000. Skripta je hash-pinned,
  a njen prilagođeni snapshot radi kao deploy korisnik. Original je netaknut.
- Pre-deploy backup uključuje njegovu MySQL bazu `summasum_` i .env unutar
  šifrovane arhive. Potvrđeno 27 InnoDB tabela; lokalna i OneDrive kopija
  provjerene (cloud poslije ponovljenog pokušaja). Noćni obuhvat nije mijenjan.
- IZRIČIT ZAHTJEV VLASNIKA: `public/summasummarum/downloads/bank-statement-downloader.zip`
  se ne mijenja, briše, sklanja u stash ili vraća iz Git-a. Samo njegova
  lokalna izmjena je izuzeta iz provjere spremnosti; sve druge izmjene blokiraju.
  Fetch/fast-forward provjera odbija novu verziju koja bi mijenjala/brisala ZIP.
  Nema checkout/reset/restore niti promjene git skip-worktree/assume-unchanged.
- Helper/backup/sudo pravilo instalirani; glavni sajt ready=true, ZIP isti po
  SHA256, inode-u i vremenu izmjene. Originalna skripta nije pokrenuta.
- Novi `catalog-v3` daje osam sajtova; stari `catalog` v2 zadržava sedam i
  globalnu blokadu tokom bilo kog deploya. Postojeći produkcijski ekran radi
  do objave novog. Novi izbor čeka commit/push i deploy knjigovodstva.
- Prošlo 30 Python deploy/shell testova, 16 JS deploy/backup, TSC/ESLint.
  Izolovani pravi Git test potvrđuje očuvanje ZIP bajtova/inode-a/mtime-a,
  uspješan update drugih fajlova, blokadu drugih lokalnih izmjena i zaštitu
  od brisanja ZIP-a iz nove verzije. Nema deploya glavnog sajta niti migracija.

## Deploy — lokalni backup i nezavisan OneDrive — 2026-11-13

- Na zahtjev vlasnika uklonjena zavisnost deploya od punog backup-a četiri
  baze i OneDrive-a. Panel sada prije promjena pravi novu lokalnu kopiju
  samo baze izabranog sajta; greška kopije/provjere blokira deploy i migracije.
- Četiri postojeće PostgreSQL baze koriste pg_dump/pg_restore provjeru.
  Pregledom stvarnih konfiguracija potvrđene i MySQL baze rahmetli_me i
  dokumenta_portal: single-transaction dump uz provjeru InnoDB tabela.
  Royal Services nema bazu (backend šalje email), pa ovaj korak preskače.
- Sve kopije su age šifrovane; provjerava se dešifrovanje i SHA256 sadržaja.
  Privatni privremeni fajlovi se uklanjaju. Lokalno: /var/backups/summa-deploy;
  OneDrive: Summa backup/deploy/<baza>. Materijal za obnovu je unutar arhive.
- Trajni red po UUID zahtjeva i nezavisni summa-deploy-upload servis/timer:
  slanje/preuzimanje/SHA256 provjera u pozadini, ponavljanje na 5 minuta.
  Greška slanja je upozorenje, ne greška deploya. Neposlate kopije se ne brišu;
  poslate se čuvaju 30 dana uz zaštitu najnovije provjerene kopije iste baze.
- Serverski helperi i upload timer instalirani; stvarne kopije svih šest baza
  lokalno i na OneDrive-u provjerene. Deploy/migracije nijesu pokrenuti.
  Noćni summa-backup.timer za četiri PostgreSQL baze ostaje nepromijenjen,
  03:00 Europe/Podgorica. MySQL kopije u ovom koraku nastaju prije deploya.
- Novi web prikaz razdvaja lokalnu kopiju i OneDrive queued/uploading/verified/
  warning; stari server ekran ostaje kompatibilan do objave nove verzije.
  Prošlo 27 Python deploy/shell + 13 backup i 16 JS testova; TSC/ESLint čisti.
  Commit `2b1b47d` je pushovan i uspješno deployovan iz panela 13.11.2026.
  u 13:00 CET; novi glavni sajt iz gornje dopune još čeka objavu.

## Admin sajta — izbor sajta za deploy — 2026-11-13

- Admin sajta sadrži Backup baze i Deploy sajta. Stari `/admin/backup`
  preusmjerava na `/admin/sajt/backup`; backend prava i audit ostaju.
- Objavljena verzija ima izbor sedam sajtova: Knjigovodstvo online, Rahmetli,
  Dokumenta, Royal Services, Špedicija, Fiscal API i Turizam. Dugme, opis,
  spremnost, posljednji pokušaj i uspjeh pripadaju izabranom sajtu.
- Backend i root helper prihvataju samo poznate identifikatore sajta;
  putanje/argumenti/komande nijesu korisnički unos. Status/audit su odvojeni
  po sajtu, uz jedan aktivni posao ukupno, deduplikaciju i 120 s razmaka.
- Prije izvršavanja provjerava se lokalna kopija baze izabranog sajta (gore). Knjigovodstvo,
  Špedicija i Turizam uključuju migracije u svom toku; Fiscal API ima migraciju
  pri pokretanju API-ja. Ostali sajtovi koriste svoje postojeće postupke.
- Royal snapshot izostavlja nepotrebni sudo/chown/chmod (projekat već pripada
  deploy korisniku). Špedicija delegira samo fiksni nginx test/reload helperu.
  Ove dvije adaptacije zahtijevaju provjeren hash izvorne skripte. Originalne
  skripte i drugi repozitorijumi nijesu mijenjani. Dokumenta koristi lokalnu
  master granu i fast-forward pull sa origin/main, kao postojeći tok.
- Prošireni helper/service/sudoers instalirani i provjereni na serveru;
  zadržan kompatibilni status za postojeći ekran. Šest sajtova je spremno.
  Špedicija je blokirana zbog postojećih izmjena backend/package-lock.json i
  frontend/package-lock.json; izmjene nijesu odbačene. Nema izvršenog deploya
  ili migracija pri prvobitnoj provjeri. Server aplikacija je sada na
  `2b1b47d`, sa uspješnim deployom iz panela; proširenje na osam čeka objavu.
- Lokalno dugme ostaje onemogućeno, bez SSH pristupa serveru. Provjereni:
  8 JS deploy + 7 backup regresija, 17 Python/shell regresija, TSC/ESLint,
  sedam stvarnih skripti kroz bash -n, serverski katalog/HTTP i browser izbor.

## Admin → Backup — 2026-11-13

- Ruta `/admin/sajt/backup` u Admin sajta: status sve četiri produkcijske
  baze, posljednja provjerena OneDrive kopija, veličina, folder/naziv, naredni
  termin, zadržavanje 30 dana i datum posljednjeg uspješnog restore testa.
- Ručno pokretanje sve četiri baze ima admin provjeru i audit prije akcije.
  Prikaz prati faze posla, greške i zastarjele kopije; osvježavanje 5 s tokom
  rada / 30 s inače. Dupli zahtjevi i paralelna pokretanja su zaštićeni;
  razmak između ručnih zahtjeva je najmanje dva minuta.
- Radi isključivo u produkciji na Linux serveru preko lokalnog, root-owned
  `summa-backup-control` helpera. Sudo dozvoljava deploy korisniku samo tačne
  `status`/`start` operacije. Helper i sudoers pravilo su instalirani; web
  ekran još nije deployovan. Nema nove migracije.
- Na zahtjev vlasnika lokalni program NEMA SSH vezu sa produkcijom. Privremena
  razvojna veza je uklonjena iz koda i `.env`; njen javni ključ je opozvan na
  serveru, a privatni/javni ključ obrisani sa Maca. Običan razvojni režim ne
  pokreće nijedan backup proces i prikazuje poruku o dostupnosti nakon deploya.
- Probno pokretanje otkrilo je neuspješno slanje na OneDrive; stare provjerene
  kopije su sačuvane. Ponovljeni puni serverski posao uspješno je poslao i
  SHA256 provjerio sve četiri baze. Ručni zahtjev tokom čekanja automatskog
  ponavljanja sada pokreće posao odmah, umjesto da čeka preostalih 15 minuta.
- Provjereni admin zaštita/audit, status projekcija i lokalna zabrana pristupa:
  7 JS + 13 Python regresija; kompletni `npm test` bez pada; TSC i ciljani
  ESLint. Raspored 03:00 Europe/Podgorica ostaje aktivan.

## Noćni backup četiri baze na OneDrive — 2026-11-13

- Na produkcijskom serveru instaliran zvanični rclone v1.76.0 uz SHA256
  provjeru. Korisnik je završio Microsoft OAuth prijavu preko privremenog SSH
  tunela. Remote `summa_onedrive` koristi lični OneDrive i scope
  `Files.ReadWrite offline_access`; token ostaje samo u serverskoj konfiguraciji
  `/home/deploy/.config/rclone/rclone.conf` (0600; direktorijum 0700).
- Kreiran `Summa backup` sa podfolderima `knjigovodstvoonline`, `fiskal-api`,
  `spedicija` i `turizam_prod`. Korisnik je potvrdio obuhvat sve četiri
  produkcijske baze; `fiskal-api` odgovara bazi `summa_fiscal`.
- Aktiviran `summa-backup.timer`: svakog dana u 03:00 Europe/Podgorica,
  nezavisno od aplikacije i korisnikovog računara. Naredni zakazani prolaz
  nakon aktiviranja je 14.11.2026. u 03:00 CET (02:00 UTC). Propušteni termin
  se nadoknađuje poslije pokretanja servera; neuspjeh se ponavlja poslije
  15 minuta, do tri pokretanja u tri sata.
- `pg_dump` custom → tar → age šifrovanje; završene kopije ostaju lokalno u
  `/var/backups/summa-offsite/<baza>/` i šalju se u odgovarajuće OneDrive
  podfoldere. Knjigovodstvena arhiva sadrži i serverski `.env` za obnovu
  šifrovanih podataka; fiskalna sertifikate, razmjene i certificate vault ključ.
  Nešifrovani privremeni sadržaj je root-only i uklanja se po završetku.
- Poslata kopija se ponovo preuzima i provjerava po SHA256/veličini. Tek
  poslije uspjeha iste baze brišu se njene kopije starije od 30 dana,
  lokalno i na OneDrive-u, uz tačan format imena i zaštitu aktuelne kopije.
  Ostali fajlovi su izuzeti; neuspjeh ne briše stare kopije. OneDrive koristi
  korpu, bez trajnog hard-delete-a. Postojeći Fiscal API Docker backup radi dalje.
- Prvi puni prolaz je uspješan: četiri poslate/provjerene šifrovane arhive,
  ukupno 6.392.096 bajtova. Puni restore sa OneDrive-a je potvrđen za sve
  četiri baze (133/20/11/31 tabela); privremene baze su uklonjene.
- Privatni age ključ je root-only na serveru i zasebno sačuvan na vlasnikovom
  Macu u `Desktop/Summa backup - kljuc/Summa-backup-kljuc.agekey` (0600).
  Kopije ključa su upoređene; ključ nije u git-u ili OneDrive backup folderu.
  Statusi su u `/var/lib/summa-backup/`, greške u systemd journal-u; email/chat
  obavještenja nijesu podešena. Izvor, opseg i obnova su u `scripts/ops/` i
  `docs/architecture.md`. Sedam sigurnosnih regresija i TSC prolaze.

## Zajednička konta obaveza za PD 16/37 — 2026-11-13

- Podešavanja → Poreska prijava ima jedan red 16 i 37 za konta/prefikse
  obaveza klase 4 i izuzetke. Različite šeme za ove dvije pozicije nijesu
  dozvoljene. Ranije sačuvana šema čita se sa praznim novim redom; upis
  zahtijeva novu kompletnu šemu uz postojeća admin/scope/revizija/audit pravila.
- Za svako konto posebno: isplate prvo zatvaraju početni, ranije poreski
  nepriznati dug (37), zatim tekuće obaveze; samo neisplaćeni tekući dio ide
  u 16. Preostali stari dug ne ulazi ponovo u 16. Koriste se isključivo konta
  obaveza, bez podešavanja rashoda; iznosi su u centima.
- Čitaju se POSTED nalozi iste firme/agencije/godine u njenom periodu,
  uključujući početno stanje, bez zaključnih i obrisanih naloga. Isplate su
  bankovni/blagajnički nalozi sa pokrićem na grupi 24 ili jasne ručne isplate
  sa svim protivstavkama na grupi 24. Podržani su povraćaji/crvena storna;
  nejasni dugovni obračuni/preknjiženja, avansi i neispravni saldi daju poruku
  za provjeru i ostavljaju oba iznosa ručna. Druga podešena polja rade dalje.
- Prijava prikazuje razradu i zbirove po kontima. Nova automatski preuzima
  16/37; sačuvana tek kroz Preuzmi iz podešenih konta. XML koristi sačuvane
  iznose. Nema migracije ni izmjene stvarnih konta/prijava korisnika.
- Unit i PostgreSQL rollback provjeravaju djelimične/pune isplate, odvajanje
  konta, legacy šemu, statuse/scope/period, ručni nalog, korekcije, SSR,
  očuvanje sačuvane prijave, preuzimanje, XML i company purge. Browser sesija
  je istekla; interaktivni pregled sa korisničkom prijavom ostaje. Prošli
  TSC, ciljani ESLint i npm test; planer/Excel su ažurirani.

## Konta prijave poreza na dobit — 2026-11-08

- Podešavanja → Poreska prijava ima agencijsku šemu konta/prefiksa, izuzetaka
  i neto D/P smjera za 3/4/7/8/9/11/12/13/15a/15b/19/20/25/31/49a/49b.
  Prazna pozicija ostaje ručna. Administrator čuva šemu uz reviziju, provjeru
  aktivne agencije/korisnika, row lock i atomski audit; nema podrazumijevanih konta.
- Obračun koristi POSTED promet iste firme/godine, bez početnih/završnih i
  obrisanih naloga. Prihodi su neto P−D klase 6. Za 19 se računa samo višak
  reprezentacije iznad 1% prihoda, za 20 višak članarina iznad 0,1% prihoda;
  limiti u centima half-up, bez negativnih iznosa i bez dupliranja prefiksa.
- Nova prijava preuzima podešene pozicije, a sačuvana zadržava ulaze do izbora
  Preuzmi iz podešenih konta. Pregled prikazuje prihode, trošak, limit i višak.
  Čuvanje prijave/XML ostaje zaseban korak; promjena šeme ne prepisuje istoriju.
- Migracija 20261108140000_porez_dobit_konta čuva JSON/reviziju na agenciji.
  Lokalno deploy/generate/restart završeni. Company purge čuva agencijsku šemu.
  Prošli unit i stvarni DB rollback (prava, audit rollback, stale verzija,
  promet/statusi, limiti, SSR, purge); TSC/ESLint čisti. Pravi browser prikaz
  podešavanja provjeren, stvarna konta nijesu unesena umjesto korisnika.

## Kontrole osnovnih sredstava — 2026-11-08

- Završni račun → Kontrole ima grupu Osnovna sredstva. Računovodstvena
  amortizacija zahtijeva potvrđenu poresku i obrnuto, bez poređenja iznosa.
  Računovodstveni izvor je POSTED OS obračun sa važećim nalogom (ili ZERO_AMOUNT)
  ili neto knjiženje 540 bez početnih/završnih naloga; poreski je ispravan
  CONFIRMED OA za isti period. Nacrti se izdvajaju kao upozorenje.
- Godišnji OS kalkulator određuje koja sredstva imaju amortizaciju, pa se
  traži potpuno proknjiženo pokriće potrebnog perioda i potvrđeni OA.
  Zemljište/neaktivirana/vanperiodska sredstva ne traže računovodstveni obračun;
  potpuno otpisana sredstva bez godišnjeg iznosa ne traže novi trošak.
  Neispravni parametri daju jasnu grešku umjesto statusa U redu.
- Kontrole ulaze u zbir grešaka/upozorenja; nema novih zabrana u server actions
  za zaključivanje/arhiviranje. Potrebno OS view pravo; bez njega kontrola je
  označena neprovjerenom i ne otkriva podatke. Scope firma/agencija/godina.
- Prošli TSC, ciljani ESLint, npm test, pet novih regresija i stvarni PostgreSQL
  rollback/SSR za grupu i poruke, zemljište, potpuno otpisano sredstvo i
  nedostajuću amortizaciju. Nema migracije niti izmjene poslovnih iznosa.

## Porez na dobit — 2026-11-08

- Završni račun → Porez na dobit otvara ručni obrazac PD sa dodacima PG1/PG2.
  Prenesen je raspored dostavljenog starog modula, bez izmjene starog projekta.
  Unosi se čuvaju po firmi i poslovnoj godini; obračunska polja se izvode u
  centima na klijentu i ponovo na serveru. Nema automatskog knjiženja/podnošenja.
- Nova prijava automatski preuzima dobit/gubitak iz tekućeg AOP A244 bilansa
  uspjeha, sa sačuvanim korekcijama i centima. Sačuvana prijava zadržava ulaze;
  dugme Preuzmi dobit/gubitak iz bilansa mijenja samo redove 1/2. Enter prelazi
  na sljedeći unos i preskače obračunska polja.
- Polje 5 nove prijave preuzima tekući A210a bilansa uspjeha sa korekcijama;
  polje 6 potvrđeni OA rezultat iste firme/godine (tekuća amortizacija +
  poseban otpis salda grupa, bez istorijske amortizacije/prihoda). Nacrt se
  ne preuzima; nedostajući/neispravan obračun ili nedostatak OS view prava
  prikazuje poruku i ostavlja ručni unos. Posebno dugme na postojećoj prijavi
  mijenja samo dostupne 5/6, bez prepisivanja drugih korekcija.
- Kapitalni poreski iznosi 42/43 unose se nezavisno od računovodstvenih 3/4.
  Gubici prethodnih pet godina ograničeni su raspoloživom dobiti; progresivne
  stope 9/12/15% i olakšice koriste isti obračun za ekran i XML.
- XML se preuzima iz sačuvane verzije, sa stvarnim periodom godine i PD/PG1/PG2
  iznosima. Vrsta prijave i identitet obveznika potvrđuju se na portalu.
  Kompatibilnost je prenesena iz starog modula; probni uvoz na portal ostaje.
  Podržani opseg je 2025–2026; propisi/obrazac za 2027 zahtijevaju novu provjeru.
- Migracija `20261108120000_porez_dobit_prijava` dodaje JSON/reviziju postojećoj
  poslovnoj godini. Scope, view/create/update/export prava, zaključavanje,
  verzija i atomski audit štite čuvanje/izvoz; purge uklanja podatke sa godinom.
  Lokalno primijenjeni migrate deploy/generate i pokrenut svjež dev server.
- Prošli testovi obračuna/XML-a i PostgreSQL rollback servis/API/SSR, audit
  rollback, prava, zaključana godina, zastarjela verzija i stvarni company purge.
  TSC, npm test i lint prolaze (pet ranijih lint upozorenja, bez novih).
  Interaktivni QA čeka lokalnu prijavu: postojeća browser sesija je istekla.

## Završna provjera preostalih izmjena — 2026-11-03

- Na izričit korisnički zahtjev objedinjena je isporuka zatvaranja stavki,
  prenesene razrade, IOS-a i dodatne štampe/izbora računa sa bankovnim dopunama.
- Ponovo prošli TSC/npm test/lint bez grešaka i PostgreSQL rollback
  lifecycle/SSR, audit, bankovna zatvaranja, IOS i stvarni company purge.
  Lint zadržava pet ranijih upozorenja. Produkcijski deploy/ručni QA ostaju
  prema NEXT_STEPS; uključene su dvije migracije zatvaranja stavki.

## Epsilon uvoz početnog stanja — 2026-11-03

- Korisnik je potvrdio da vidi izbor Primatech/Epsilon na stranici uvoza.
  Uklonjeno je dodatno dugme Bruto bilans iz zaglavlja početnog stanja;
  puna provjera upload/povezivanje/čuvanje kroz browser ostaje otvorena.
- Isti ekran sada ima izbor Primatech/Epsilon; link je Uvoz iz drugog
  programa. Epsilon čita dostavljeni AS24 raspored KONTO/NAZIV KONTA i
  I.D./NAZIV-GRAD. Poseban izbor prenosi početne C/D kolone iste godine
  ili završni SALDO I/J prethodne godine, nikada promet E–H.
- Izvorni fajlovi nemaju firmu/datum: korisnik unosi odgovarajući datum
  (01.01. ciljna ili 31.12. prethodna godina) i potvrđuje firmu/presjek.
  Svi međuzbirovi/znak D/P se provjeravaju u centima; dupli ID/konto,
  promijenjen raspored ili neispravan zbir se odbijaju. Nulti saldi se preskaču.
- Dobavljači/kupci razrađuju eksplicitno izabrano izvorno konto; njihov neto
  zbir mora odgovarati saldu konta. Razrada zamjenjuje zbirni red, bez duplog
  knjiženja. I.D. nije PIB; prikazuje se uz naziv i traži async ručni izbor.
  Nedostajuća razrada kupaca/dobavljača ili ciljnog analitičkog konta blokira
  čuvanje, kao i nezatvoren nenulti saldo klase 5–9. Pregled ostaje moguć.
- Rezultat koristi isti potpisan pregled, scope/prava/lock, atomski audit i
  DRAFT tok. Audit čuva EPSILON_V1, izabrane kolone/datum i hash fajlova.
  Nema migracije/.env izmjene niti stvarnog korisničkog uvoza.
- Oba stvarna uzorka su pročitana read-only; razrada 4330 odgovara i C/D i
  I/J. U uzorku nedostaje zbirni pregled kupaca za 2020, pa čuvanje ostaje
  blokirano do njegovog dodavanja. Za kupce se očekuje isti provjereni
  I.D./NAZIV-GRAD raspored; drugačiji raspored zahtijeva novi uzorak.
- Prošli TSC/fokusirani ESLint/npm test i prošireni PostgreSQL rollback:
  oba režima, blokada bez razrade, ID bez PIB predloga, zamjena zbirnog reda,
  povezivanje kupaca/dobavljača, DRAFT/audit i dupli uvoz. Primatech regresije
  ostaju čiste. Interaktivni browser QA ostaje zbog nedostupnog browser hosta.

## Primatech uvoz početnog stanja — 2026-11-03

- Nalozi → Početno stanje → Uvoz iz drugog programa → Primatech otvara
  `/agencija/nalozi/pocetno-stanje/uvoz`. Jasna polja traže početni nalog na
  01.01. izabrane godine; opcione zbirne dobavljače/kupce koriste samo za
  PIB identifikaciju, a zaključni list prethodne godine samo za kontrolu.
- Podržan je konkretan Primatech XLS/XLSX raspored: do 1.000 stavki, 5 MB
  po fajlu i 10 MB ukupno. Čita sve stavke i kontroliše redne brojeve/broj,
  datum i iznose; analitika prometa nije ulaz za ovaj postupak. OJ oznake
  po redovima nijesu podržane; može se izabrati jedna jedinica za cijeli nalog.
- Pregled sadrži izvor/cilj, sve stavke, razliku D/P, kontrolu zaključnog
  salda po izvornim kontima i povezivanje aktivnih konta. Jedinstven dostupan
  PIB daje predlog partnera; nejasni/bez PIB-a biraju se kroz async pretragu
  i postojeći brzi unos. Partneri se ne učitavaju masovno niti automatski kreiraju.
- HMAC pregled važi 30 minuta i veže izvorne stavke/hash fajlova sa korisnikom,
  agencijom, firmom i godinom. Potvrda ponavlja DB prava view/create, dodjelu,
  godinu/PDV, konta/partnere/jedinicu. Zaključavanje firme/godine i zajednički
  advisory lock blokiraju drugi aktivni nalog početnog stanja. Nalog/stavke,
  eventualni BASE_LINK konta i audit nastaju atomski, bez nove tabele/migracije.
- Rezultat je OPENING_BALANCE DRAFT; izvorni iznosi se ne koriguju. Neravnoteža
  uz izričitu potvrdu ostaje za ispravku u editoru prije odvojenog knjiženja.
  Stari računi/PDV/istorija prometa nijesu rekonstruisani; salda ostaju bez
  izmišljene razrade. Nema automatskog prenosa iz zaključnog lista bez naloga.
- Parser potvrđen read-only na stvarnim korisničkim primjerima. Prošli TSC,
  fokusirani ESLint, npm test i PostgreSQL rollback API/SSR regresija: upload,
  predlog PIB-a, foreign scope/prava, zastario/potpisan pregled, zaključavanja,
  deaktivirano konto/jedinica, audit rollback, izvorni centi i dupli uvoz.
  Browser host nije dostupan; interaktivni prolaz ostaje. Korisnički podaci
  nijesu uvezeni. Za druge programe potrebni su zasebni provjereni uzorci.

## IOS pregled i štampa — 2026-11-02

- Izvještaji → IOS bira datum presjeka, kupce/dobavljače, domaće/ino, konto i
  pretragu. Označavanje jednog/više ili svih prikazanih partnera otvara štampu;
  svaki partner ima zaseban A4 portrait obrazac. Postoji pojedinačni link i
  Štampaj IOS na kartici partnera za konta 2/4 sa partner analitikom.
- Obrazac sadrži pošiljaoca/primaoca i PIB/adresu, dokument/konto, datume,
  izvorni iznos, zatvoreno i preostalo D/P, zbirove i jasno označen neto saldo
  iz perspektive pošiljaoca. Neraspoređene uplate su odvojene. Na dnu su izbor
  saglasnosti/nesaglasnosti, iznos druge evidencije, obrazloženje i potpis.
- Koristi istu evidenciju zatvaranja i prenesenu razradu kao kartica. Nema
  duplog početnog stanja, zatvoreni računi se ne štampaju; opcija bez otvorenih
  stavki daje nulti obrazac. Nejasne legacy veze blokiraju izradu uz poruku.
- Backend provjerava nalozi/izvjestaji view, izvjestaji export za štampu,
  dodjelu firme i godinu. Print traži izabrane dozvoljene partnere, snima
  konzistentan RepeatableRead presjek i audit generisanja bez promjene salda.
- Nema migracije/.env promjene. Prošli TSC/ESLint i rollback SSR provjere
  pojedinačne/grupne štampe, tačnih centi, nultih/ino filtera, tenant izolacije,
  prava izvoza i neispravnog/praznog izbora. Interaktivni browser/print QA ostaje.

## Zatvaranje stavki — izbor jednog partnera

- Ekran prvo nudi padajući izbor kupca/dobavljača sa knjiženjima firme na
  izabranom kontu/godini (uključujući prenesenu razradu), konta i datuma. Bez izabranog
  partnera nema učitavanja ni prikaza kartica svih partnera. Promjena izbora
  automatski osvježava samo njegovu tabelu, bez dugmeta Prikaži cijelu karticu.
- Uklonjen zajednički spisak partnera sa ovog ekrana. Stare veze/početno stanje
  su sklopljeni ispod kartice. Naziv izabranog partnera ostaje vidljiv i kad
  nema stavki. Backend ponavlja scope i prava prije učitavanja.
- TSC/fokusirani ESLint i rollback lifecycle/SSR prolaze; SSR posebno potvrđuje
  da se bez izbora ne poziva loader svih partnera. Nema migracije.

## Zatvaranje otvorenih stavki — 2026-11-02

- Nalozi → Zatvaranje stavki i dugme sa kartice partnera otvaraju cijelu
  karticu po kontu/partneru i datumu presjeka. Prikazuju se otvorene, djelimične
  i zatvorene stavke. Podržani su ručni iznos, označavanje više računa/uplata,
  grupno jedinstveno uparivanje po iznosu i pregled/potvrda predloga po starosti.
- `zatvaranja_stavki` čuva veze između D/P stavki u centima, efektivni datum,
  način, snapshot i soft-delete poništavanje. Pojedinačno ili grupno poništavanje
  traži isti partner/konto; grupna potvrda provjerava prikazani skup. Scope,
  aktivna dodjela i nalozi view/update provjeravaju se serverski. Zaključana
  godina/PDV ne blokiraju veze jer nema izmjene knjiženja. Audit je atomski.
- `prenosi_otvorenih_stavki` veže zbirni nalog početnog stanja za izvorne stavke
  (uključujući protivstavke i zatvorenu istoriju). Nema dvostrukog zaduženja;
  zbir razrade se kontroliše prema GL početnom stanju. Novi automatski prenos
  čuva razradu, a raniji automatski nalog ima eksplicitno Preuzmi razradu.
  Ručni saldo bez izvora prikazuje se kao nerazrađeno početno stanje; detalji
  se ne izmišljaju. Izvor prenesene razrade štiti se od naknadnog prepisivanja.
- Izvodi prikazuju predlog broja računa/iznosa/razloga/datuma zatvaranja.
  Jedinstvena referenca ima prednost, zatim jedinstven tačan iznos; ponovljeni
  iznosi i nejasne stare veze se ne nagađaju. POSTED izvod kreira vezu atomski;
  bez para uplata ostaje neraspoređena. Ručni konačni nalog poštuje izabrane
  dokumente i može zatvoriti više računa. Naknadno rasknjižavanje poništava
  veze i osvježava KIF/KUF plaćanja. Dodatna uplata na već plaćen račun ostaje
  neraspoređena. Dobavljači se povezuju kada račun već postoji.
- Stare eksplicitne bankovne alokacije projektuju se bez dupliranja; Uskladi
  veze izvoda ih jednom prenosi u novu evidenciju. Nejednoznačna mapiranja
  zahtijevaju provjeru izvoda. KIF/KUF statusi koriste jedinstven izvor plaćanja.
  Bank automatika čeka završetak uključene SEP dnevne queue prije svog rada.
- Migracije `20261102120000_zatvaranje_stavki` i
  `20261102123000_zatvaranja_datum_ponistavanja` lokalno su primijenjene,
  Prisma obnovljena i dev restartovan. Na serveru migrate deploy/generate/restart;
  nema nove .env postavke. Purge briše prenose i istoriju prije naloga/stavki.
- Prošli unit testovi, TSC/lint, npm test i izolovane DB regresije zatvaranja,
  konkurentnosti, bankovnog ručnog naloga/rasknjižavanja i računovodstvenog jezgra.
  Testovi obuhvataju stvarnu server action/SSR, zaključanu godinu, istorijski
  presjek, audit rollback, stare veze, status plaćanja i stvarni company purge.
  Privremene testne baze su uklonjene; korisnički dokumenti nijesu zatvarani.
  Interaktivni browser QA ostaje; IOS meni i obrazac su naknadno implementirani.

## Štampa partnera iz Izvještaja — 2026-11-02

- Kartice partnera imaju Štampa kartice uz izabrani konto, preko postojećeg
  obrasca /stampa/kartica-konta sa partnerom i periodom.
- Kupci i Dobavljači imaju Štampaj pregled. Posebna print ruta koristi isti
  serverski renderer i upit kao ekran, uz iste domaći/ino/svi, partner i datum
  filtere. Dijeli postojeći A4 landscape stil pregleda iz Naloga.
- Print provjerava izvjestaji view/export i nalozi view, agenciju, dodjelu firme
  i poslovnu godinu. Klijentski portal nije proširivan. Nema migracije.

## Višestruki izbor otvorenih stavki — 2026-11-02

- Dupli klik na Broj dok. u editoru naloga (uključujući ručni nalog izvoda)
  nudi checkbox izbor više računa, Označi sve i zbir izabranih iznosa u centima.
  Prenesi izabrane račune popunjava aktivni red prvim računom, a ostale dodaje
  na kraj kao posebne stavke sa istim kontom, partnerom i opisom; svaki čuva
  vlastiti broj, datume i otvoreni iznos na odgovarajućoj D/P strani.
- Prenos označava nalog izmijenjenim i osvježava zbirove. Iznosi su izmjenjivi
  prije standardnog čuvanja/knjiženja. Nema migracije ni promjene backend toka.
- TypeScript i fokusirani ESLint prolaze. Interaktivni browser QA nije mogao
  biti izvršen jer browser host nije dostupan.

## Globalna radna mjesta sa postojećeg sajta — 2026-11-01

- Preuzeto svih 27 naziva i punih opisa sa `summasummarum.me/pozicije.html`,
  uključujući pet dodatnih pozicija koje je vlasnik zatražio kao globalne.
  Četiri postojeća globalna reda dobila su pune opise uz iste ID-jeve; dodata
  su 23 nova. Postojeći Knjigovođa ostaje, ukupno lokalno 28 globalnih mjesta.
- Data migracija `20261101140000_globalne_pozicije_summa` sadrži cijeli snimak
  bez kredencijala ili mrežnog pristupa pri deployu. Globalne redove prepoznaje
  po nazivu bez razlike velikih slova/spoljnih razmaka; čuva ID/naziv/aktivnost,
  agencijske verzije, zaposlenje i snimljene ugovore. Ponovljeni SQL je no-op;
  insert/update audit bilježi prije/poslije sa sistemskim izvršiocem.
- Migracija lokalno primijenjena, Prisma generisana, dev restartovan. Prošli
  poređenje svih 27 opisa sa izvornim snimkom, TSC/lint, rollback test migracije
  (scope/override/ID/audit/idempotentnost/purge), regresija ugovora i purge
  pokriće. Globalni katalog ostaje nakon brisanja firme; nema novih FK/tabela.
- Za server poslije povlačenja koda: `npx prisma migrate deploy`,
  `npx prisma generate`, restart aplikacije. Deploy skripta sama ne poziva
  migrate deploy. Nema nove `.env` postavke. Commit/push ove dopune nije rađen.

## Ručno uređivanje konačnog naloga izvoda — 2026-11-01

- Dopuna Save-a: neupotrijebljen red sa samim automatskim opisom ne blokira
  čuvanje. Fokus/Enter ne označavaju snimljen nalog kao izmijenjen; stvarne
  izmjene i dalje traže F8. Save greška je uz dugme. Reprodukovano prije
  ispravke i potvrđeno unit testom i stvarnim browser Save/Enter/re-Save/Post tokom.

- U Predlogu naloga i na povezanom nalogu postoji **Edituj nalog**. Otvara
  puni editor `/agencija/izvodi/[id]/nalog`: datum/opis/jedinica, sva konta
  uključujući banku, partneri, opisi, dokumenti/datumi, duguje/potražuje,
  dodavanje i brisanje redova. POSTED nalog prvo se vraća u nacrt.
- Čuvanje zadržava postojeći ID/broj ili pravi prvi DRAFT. Izvod dobija
  `journal_mode=MANUAL`; konačni nalog je izvor knjiženja. Izvorni uvoz ostaje
  sačuvan, a neslaganje parsera je upozorenje. AUTO pravila/stari obrasci ne
  mogu prepisati ručni nalog; knjiženje i ponavljanje ne regenerišu redove.
- Nacrt smije biti neizbalansiran; post traži pozitivan balans u centima,
  aktivna konta i potrebne partnere/jedinicu. Scope/prava oba modula,
  godina/PDV, vlasništvo/zavisnosti, revizije i atomski audit ostaju obavezni.
  Postojeće veze faktura zadržavaju se samo kad im ručni nalog odgovara;
  nepodržane veze korisnik eksplicitno uklanja. Reopen/post usklađuju plaćanja.
- Prošli TSC/lint/npm test, DB rollback lifecycle i regresije naloga/izvoda/
  zamjene konta, paralelni Save/Post u zasebnoj testnoj bazi i pravi browser
  tok na privremenoj firmi (uključujući zadržavanje unosa nakon greške).
  Testni podaci su uklonjeni; stvarni korisnički izvodi nijesu ručno mijenjani.
- Migracija `20261101120000_bank_manual_journal` lokalno je primijenjena,
  Prisma regenerisana i dev restartovan. Purge pokriće i test prolaze;
  nova kolona ne mijenja redoslijed brisanja. Na serveru migrate deploy,
  generate i restart poslije deploya; nema nove `.env` postavke.

## Stari proknjižen izvod uz nalog u nacrtu — 2026-11-01

- Stari POSTED izvod sa svojim neobrisanim DRAFT nalogom prikazuje Nalog u
  nacrtu, uz omogućeno čuvanje za korisnika sa izvodi update/post pravima.
  Uskladi sa nacrtom, Sačuvaj predlog naloga i Ponovo primijeni pravila mogu
  uskladiti taj par; ne mijenjaju istinski POSTED nalog niti iznose izvora.
- Pod istim lockovima/scope/godina/PDV/zavisnosti/version provjerama izvod
  prelazi u NEEDS_REVIEW, brišu se zastarjele oznake knjiženja i osvježavaju
  statusi plaćanja uz atomski sync_draft_statement audit. Čuva se postojeći
  datum vraćanja u nacrt, ID/broj naloga i sve stavke. Read prikaz nema mutacije.
  Ispravan sačuvan predlog daje READY i omogućava knjiženje istog naloga;
  neispravni iznosi ostaju za provjeru. Preview banke koristi zaglavlje i
  posebno sabira kontra stavke, pa ne prikriva neravnotežu lažnim prilivom.
- Konkretni lokalni izvod 3 usklađen je kroz taj backend, uz audit i provjeru
  identičnih iznosa/konta/stavki prije/poslije. Nije knjižen; nalog ostaje DRAFT.
  Read-only SSR potvrđuje omogućen Save i stvarnu neravnotežu 43,60 / 127,48;
  tri provizije po 0,36 pogrešno su parsirane kao priliv. Konačni nalog sada
  se može ručno ispraviti kroz Edituj nalog; dorada samog parsera zahtijeva
  originalni PDF izvoda 3, zajedno sa ranije spornim CKB izvodima 9/10.
- TSC/lint/npm test i proširena DB rollback regresija prolaze: stari par,
  prava, zaključavanja, verzija, zavisnosti, audit rollback, Save/rules/sync,
  idempotentnost i ponovno knjiženje bez duplog naloga. Nema migracije/.env izmjene.

## Spremnost i grupno knjiženje izvoda — 2026-11-01

- Utvrđen uzrok korisničke greške: stari CKB izvodi 9/10 bili su READY iako
  zbir/smjer stavki ne odgovara zaglavlju. Jedan je priliv prepoznat kao odliv,
  a provizija 0,36 na drugom kao priliv. Cijela grupa se ranije poništavala.
- Zajednička kontrola u centima provjerava stanje, zbir priliva/odliva, smjer
  i aktivne stavke u importu, čuvanju predloga i primjeni pravila. Pregled
  istorijski neispravan READY prikazuje Za provjeru, sa iznosima razlika,
  isključenim izborom za knjiženje i bez izmjene zapisa samo pri čitanju.
- Proknjiži spremne preskače matematički neispravne i javlja djelimični uspjeh;
  ispravni se knjiže uz postojeća pravila/prava/zaključavanja/audit. Direktni
  pokušaj spornog izvoda otvara njegov detalj sa razlogom. Nijedna kontrola
  ravnoteže nije popuštena; nepravilni iznosi se ne popravljaju nagađanjem.
- TSC/lint/npm test i rollback lifecycle/SSR prolaze. Stara greška i ispravka
  reprodukovane na istim korisničkim izvodima pod obaveznim rollback-om:
  223 se uspješno knjiži u probi, 9/10 ostaju bez naloga. Nema migracije niti
  trajnog knjiženja/izmjene korisničkih podataka. Za korekciju CKB 009.pdf i
  010.pdf potreban je pregled originalnog PDF rasporeda; parser nije prepravljan
  na osnovu samog raw teksta, niti su stari iznosi automatski mijenjani.

## CBCG pretraga nepovezanih računa izvoda — 2026-10-31

- Uz nepoznatog partnera u Stavkama izvoda i Predlogu naloga postoji CBCG za
  domaći račun na izmjenjivom izvodu. Postojeći Chrome/Edge IRMS pomoćnik je
  proširen na verziju 1.1.0; potrebno je Reload ekstenzije i refresh programa.
- Otvara svoj tab, popunjava tri dijela računa i regularno traži rezultat.
  Korisnik potvrđuje eventualnu CBCG/reCAPTCHA poruku; čitač nastavlja da čeka.
  Prenosi samo jednog nosioca sa tačnim računom i osmocifrenim PIB-om, adresom
  i gradom. Nakon ACK prijema zatvara samo svoj tab i vraća fokus programu.
  Zahtjevi su odvojeni po redu/tabu/dokumentu; otkaz/zatvaranje/rok 5 min čiste stanje.
- Scoped pretraga PIB-a bira jednog postojećeg partnera, kod više traži izbor,
  a bez partnera otvara popunjen brzi unos uz korisničko čuvanje. Poveži partnera
  na Stavkama ili Sačuvaj predlog naloga koriste postojeću action sa scope/prava/
  godina/PDV/version/audit zaštitama. Nema automatskog knjiženja niti nove tabele.
- Prošli TSC, npm test i rollback PostgreSQL test potvrde jednog reda bez
  izmjene ostalih, učenja računa, audita, stale verzije i zaključavanja/prava.
  Novi čitač read-only potvrđen na živom CBCG računu; extension protokol i SSR
  provjereni automatski. Cijeli korisnički tok učitane ekstenzije ostaje ručni QA.
  Nema migracije/.env promjene; poslovni korisnički podaci nijesu mijenjani.

## Grupna zamjena konta u nalozima — 2026-10-31

- Nalozi → Zamjena konta (`/agencija/nalozi/zamjena-konta`) bira trenutni i
  novi konto, jednu vrstu naloga i opcioni period aktivne firme/godine. Obuhvata
  samo POSTED neobrisane naloge; mijenja postojeće stavke, bez novog naloga.
- Prikaži stavke daje broj stavki/naloga, ukupno duguje/potražuje, spisak svih
  pogođenih naloga i prvih 250 detaljnih redova. Potvrdi zamjenu obuhvata cijeli
  prikazani skup. Potpis pregleda koristi postojeći SESSION_SECRET, veže
  korisnika/scope/filtere/snimak i ističe za 20 minuta. Izmijenjen pregled,
  promijenjeni podaci i ponovljena potvrda odbijaju se na backendu.
- Iznosi, partneri, datumi, opisi, ID/broj/status naloga i izvorno vrijeme
  knjiženja ostaju isti. Interni draft/edit/post je jedna transakcija sa
  auditom prije/poslije; ne postoji vidljivi djelimični rezultat.
- Za bankovne naloge provjerava se potpuno slaganje sa izvodom i mijenjaju
  odgovarajuća kontra konta izvornih aktivnih stavki, odnosno konto banke u
  zaglavlju. Ponovno rasknjižavanje/knjiženje zadržava novo konto. Ignorisane
  stavke i pravila/podešavanja budućeg knjiženja nijesu dio ove zamjene.
- Backend traži nalozi view/update/post; za bankovne izvore i izvodi update/post.
  Zaključana godina/PDV, neispravan konto/partner/jedinica, neuravnotežen nalog
  i automatski nalozi drugih zaštićenih modula blokiraju cijeli skup uz razlog.
  Ručni nalozi bilo koje dostupne vrste i pravilno povezani bankovni nalozi
  su podržani; obračunski/KIF/KUF/robni izvori ispravljaju se u svom modulu.
- Nema migracije, nove tabele ni .env promjene. Prošli TSC/lint/npm test,
  SSR forme/prava i DB lifecycle 263 stavke, tačan scope/datumi, tamper/expiry,
  audit rollback, lazy konto link, izvod/header/repost i konkurentne potvrde/
  zaključavanje perioda. Izolovana testna baza uklonjena; produkcija nije dirana.
  Browser alat nije dostupan; ručni UI prolaz ostaje nakon deploya.

## Rasknjižavanje i ispravka bankovnih izvoda — 2026-10-31

- Detalj proknjiženog izvoda i njegovog naloga imaju Vrati u nacrt. Jedna
  transakcija vraća nalog u DRAFT, izvod u NEEDS_REVIEW i uklanja metadata
  knjiženja. Nalog i broj se zadržavaju; nacrt ne ulazi u glavnu knjigu.
- Konta, partneri i veze sa KIF/KUF računima ostaju za ispravku. Alokacije
  nacrta su predlog: status plaćanja i otvoreni iznosi računaju samo aktivne
  POSTED izvode sa POSTED nalogom. Drugi proknjiženi izvodi ostaju uračunati.
- Nakon Sačuvaj predlog naloga spreman izvod ima Proknjiži izvod. Ponovno
  knjiženje obnavlja stavke istog naloga iz ispravljenog izvoda; nema duplog
  naloga niti redova. Ručna izmjena/brisanje i generičko knjiženje naloga
  izvoda su blokirani. Nalog sadrži link nazad na izvod kroz pravi kontekst.
- Backend ponovo provjerava korisnika/agenciju, firmu/dodjelu, izvodi update/post
  (sa naloga i nalozi update), godinu/PDV period i veze naloga pod zaključavanjem.
  Rasknjižen izvod se ne vraća automatski u knjiženje mail automatikom. Audit
  rasknjižavanja, izmjena i ponovnog knjiženja je atomski; stari obrazac se odbija.
- Nema migracije niti novih tabela. Produkcija i korisnički izvodi nijesu
  mijenjani tokom razvoja. Detaljne provjere su u SESSION_LOG.

## Uvoz pazara — VG eFiskal i Summa Fiskal — 2026-10-30

- KIF/KUF → Podešavanja → Fiskalni portali bira provajdera aktivne firme.
  VG nalog koristi šifrovanu lozinku (AES-256-GCM, AAD agencija/firma/nalog),
  poseban FISCAL_PORTAL_ENCRYPTION_KEY, provjeru veze i izbor podrazumijevane
  kase. Summa čita isključivo lokalne fiskalizovane POS_RECEIPT/POS_RETURN.
- U postojećoj formi Unesi pazar, Uvezi izvještaj bira kasu i period unutar
  KIF mjeseca, popunjava poresku razradu/naplatu i automatski pokreće Excel
  download. VG fajl ostaje originalan, Summa generiše Excel iz istih podataka.
  Fajlovi/kolačići/lozinke su samo u memoriji; nema arhive niti report JSON-a u bazi.
- Uvoz ne kreira KIF ni nalog: korisnik zasebno potvrđuje Unesi pazar u KIF,
  zatim koristi postojeće knjiženje. Dodati RANGE period, tačan uvezeni PDV
  bez ponovnog obračuna i porijeklo na KIF zapisu. Miješana neto naplata može
  imati negativnu komponentu, ali ukupno negativan izvještaj traži posebnu obradu.
- Potpis uvoza veže korisnika/agenciju/firmu/godinu/knjigu/kasu/period i verziju
  podešavanja. Summa provjerava promjenu izvora i već prenesene/knjižene račune.
  Duplikati i preklapanja blokiraju se i pri čuvanju pod lockom firme/godine;
  postojeći POS batch takođe prepoznaje novouvezene pazare. Audit je atomski.
- Migracija 20261030090000_fiskalni_portali_pazar je lokalno primijenjena;
  ključ dodat samo u git-ignorisani .env i dev restartovan. Za server su potrebni
  migrate deploy, generate, npm run fiscal-portals:key, build i restart.
  Firma prethodno probanog VG naloga nije pronađena u lokalnoj bazi; pristupni
  podaci nijesu upisani na pogrešnu firmu. Podešavaju se na stvarnoj firmi.
- Prošli TSC/lint, npm test, sintetički VG/SSR testovi, stvarni DB uvoz,
  prava/scope/FK, audit rollback, promjena izvora, purge, paralelni dupli uvoz
  i postojeće računovodstveno jezgro u izolovanoj uklonjenoj bazi. Novi VG
  klijent potvrđen read-only na živom nalogu bez fajla na disku. Browser alat
  nije dostupan; forma je renderovana u regresiji. Produkcija nije mijenjana.
- Preknjižavanje pazara na kupce koristi postojeću šemu kontiranja; nije novi
  razvojni zadatak. Budući izvještaj Fiscal API-ja nije dio ovog koraka.
  OFFICE fakture se ne miješaju sa Summa POS izvještajem.

## MAPR datum bez milisekundi — 2026-10-29

- Potvrđen uzrok SEP greške: MAPR za datum sa `.000Z` vraća HTTP 404,
  dok isti trenutak bez milisekundi vraća račun. Zajednički helper priprema
  datum za KIF/KUF import, robnu kalkulaciju i MAPR preview API; fiskalni
  identitet, vremenska zona i keš ključevi ostaju nepromijenjeni.
- HTTP greške sada prikazuju status i razlikuju neuspješnu provjeru/404 od
  ograničenja broja zahtjeva/429. Potvrđen stvarni račun read-only kroz oba
  formata; testovi zahtjeva, TSC/lint i rollback MAPR/SEP DB regresije prolaze.
  Nakon restarta lokalnog dev servera read-only su potvrđena i oba računa iz
  neuspjele SEP obrade. Instrumentation timer zadržava raniji kod do restarta;
  HMR stranica nije dovoljan za aktiviranje ispravke pozadinske obrade.
  Korisnički računi nijesu uvezeni niti knjiženi; stari rezultat traži retry.

## Mail nalozi agencije u bazi — 2026-10-29

- Podešavanja → Mail nalozi omogućava više IMAP naloga po agenciji. Firma
  u Izvodi → Podešavanja bira jedan nalog i svoje foldere/pravila. Naloge
  održava administrator uz izvodi/manage; kredencijali se ne nasljeđuju preko
  template firme. Server i korisničko ime su identitet naloga; promjena adrese
  traži novi nalog. Lozinka se mijenja bez prikaza postojeće vrijednosti.
- `agencija_mail_nalozi.lozinka_sifrovana` koristi AES-256-GCM, zaseban
  MAIL_ENCRYPTION_KEY i AAD agencija+nalog. UI/audit ne nose lozinku niti
  ciphertext. FK agencija+mail_nalog_id štiti veze firmi i istorije obrade.
  Brisanje firme uklanja njene postavke/istoriju, a agencijski nalog ostaje.
- Pregled, test, download, ručni uvoz i automatika sada čitaju bazu. Runtime
  ne koristi stare IMAP_* varijable. Linkovi i red uvoza nose ID naloga;
  promjena naloga odbija stare reference. Ključ poruke uključuje nalog,
  folder, UIDVALIDITY i UID. Stare obrađene reference prenose se bez dupliranja.
- Automatika traži globalni runtime flag i eksplicitno uključivanje na
  nalogu. Novi nalozi nemaju automatsko knjiženje; prenos preuzima raniji flag.
  Zaključavanja, prava, račun firme i deduplikacija izvoda ostaju isti.
- Lokalne migracije `20261029110000_agencija_mail_nalozi` i
  `20261029120000_mail_automatika_opt_in` su primijenjene, Prisma obnovljena i
  dev restartovan. `npm run mail:migrate-env` prenio je postojeći nalog,
  povezao 3 postavke firme i 39 obrada, potom potvrdio read-only INBOX vezu.
  Tek nakon provjere uklonjeno je sedam starih IMAP ključeva iz lokalnog .env;
  novi ključ ostaje lokalno uz prava 0600. Produkcijski server nije mijenjan.
- TSC/lint, npm test, stvarni izolovani DB test šifrovanja/prenosa/istorije,
  tenant i FK izolacije, bez tajni u UI/auditu, revizija, rollbacka i purge-a;
  prošli postojeći mail import/automatika i SEP regresije. Stvarna DB IMAP
  provjera uspješna sa 2542 poruke, bez čitanja sadržaja i promjene oznaka.
  Browser alat nije bio dostupan; forma je renderovana u regresiji. Koraci
  za produkcijski prelazak su u docs/accounting/izvodi.md.

## Domaća i ino konta KIF/KUF partnera — 2026-10-25

- Računi → Podešavanja na redu Ukupan iznos imaju pretražive izbore Domaći
  partner i Ino partner. Postojeće konto ostaje domaće; ino konto se posebno
  bira po vrsti knjige/firme (npr. KIF 2020/2030, KUF 4330/4340).
- Knjiženje bira konto isključivo prema komitent.is_foreign. Ukupan iznos se
  knjiži jednom; PDV i dalje koristi vat_transaction_type sa samog računa.
  Miješana knjiga, dopuna istog POSTED naloga i negativni iznosi su podržani.
  Nedostajuće ino konto blokira knjiženje uz objašnjenje i bez djelimičnih upisa.
- Ino konto je dodatno pravilo UKUPAN_IZNOS_INO u postojećoj tabeli, a ne novo
  iznosno polje. Šema i D/P ukupnog iznosa ostaju zajednički. Radi nasljeđivanje
  iz template firme i kopiranje podešavanja; prazno lokalno ino konto vraća
  nasljeđivanje. Sačuvana konta moraju biti aktivna analitička; audit čuvanja
  šeme je u istoj transakciji. Postojeći nalozi se ne prepravljaju.
- Pazar naplata, SOURCE_DOCUMENT računi i posebna carinska KUF šema zadržavaju
  svoje tokove. Nema migracije ni promjene purge redoslijeda; dodatno pravilo
  briše se postojećim CASCADE pravilom uz vrstu knjige.
- QA: TSC, lint, npm test; izolovana PostgreSQL regresija stvarnog čuvanja,
  oba konta, poreske nezavisnosti, template/local override/kopiranja, dopune i
  negativnog računa, prava/scope, zaključavanja, audit rollbacka i purge-a.
  Prošli i postojeći template/accounting/KUF-delete/SEP testovi. Browser
  potvrđuje oba izbora bez čuvanja korisničkih podešavanja.

## Rasknjižavanje naloga plata — 2026-10-23

- Na detalju PAYROLL/PLATE naloga dostupno je Vrati u nacrt: u jednoj
  transakciji nalog postaje DRAFT, obračun CALCULATED, a metadata knjiženja
  se uklanja. Veza i broj naloga ostaju; nacrt ne ulazi u glavnu knjigu.
- Proknjiži je ponovo dostupan uz Nalog na listi obračuna i na detalju.
  Oba ulaza koriste isti payroll tok i isti nalog/broj, uz provjeru mjesečne
  poreske istorije i šeme kontiranja. Direktno mijenjanje/brisanje stavki
  payroll naloga je blokirano da nalog ne odstupi od obračuna.
- Backend provjerava aktivnog korisnika, scope, dodjelu firme, plate/post i
  dodatno nalozi/update ili post za akciju sa naloga. Zaključana godina/PDV
  period, zaključan obračun i zavisni proknjiženi obračuni istog mjeseca
  blokiraju povrat. Zavisnosti se rasknjižavaju od posljednjeg obračuna.
  Audit je atomski; ponovljen zahtjev ne pravi novi nalog ni dupli audit.
- Nema migracije. QA: TSC/lint, npm test, render dugmadi/statusa/prava,
  stvarni DB lifecycle sa audit rollbackom i zavisnim obračunima, paralelni
  povrat/ponovno knjiženje i provjere prethodnog kopiranja. Browser potvrđuje
  dugme na postojećem nalogu; korisnički obračuni nijesu rasknjižavani tokom QA.

## Grupno kopiranje obračuna plata — 2026-10-23

- Plate i Obračun plata imaju dugme Kopiraj obračune. Stranica
  `/agencija/plate/kopiranje` ima sopstveni izvorni/ciljni mjesec i prikazuje
  dostupne firme cijele agencije, nezavisno od gornjeg firma/godina konteksta.
  Korisnik označava firme pojedinačno ili sve dostupne; kopiraju se samo označene.
- Preuzimaju se obračunati obračuni redovnog rada, uključujući više obračuna
  iste firme. Čuvaju se izvorni ulazni iznosi, stavke i fond/sati; datumi se
  pomjeraju uz stvarni kraj mjeseca i relativni mjesec isplate. Novi obračuni
  odmah dobijaju CALCULATED kroz postojeći računarski algoritam i važeće stope
  ciljnog datuma. Nema nasljeđivanja naloga, statusa predaje/isplate ili emailova.
  Knjiženje ostaje postojeća posebna akcija.
- Izbor se provjerava ponovo u transakciji po firmi: aktivan korisnik/agencija,
  dodjela firme i plate view/create/update, verzija izvora, ciljna poslovna
  godina/PDV period, raspoloživi radnici i važeći šifarnici/stope. Postojeći
  ciljni obračun blokira duplikat. Greška poništava cijelu firmu, a druge
  označene firme se nastavljaju; rezultat prikazuje razlog ili linkove na kopije.
- Kopiranje ne mijenja gornji kontekst; link Otvori obračun eksplicitno bira
  odgovarajuću firmu/godinu preko postojeće scope-provjerene kontekst rute.
  Audit je u istoj transakciji. Nema nove migracije ni tabela.
- QA: npm test, TSC/lint; DB rollback (selekcija, mjeseci/godine, promijenjena
  ciljna stopa, više izvora i audit rollback), stvarne paralelne kopije i trka
  zaključavanja godine u privremenoj testnoj bazi, postojeći payroll lifecycle.
  Browser potvrđuje nezavisnost od aktivne firme, mjesece, izbor i brojač dugmeta.
  Korisničke plate nijesu kopirane tokom browser provjere.

## Avansni fiskalni računi — 2026-10-23

- Robno → Prodaja ima odvojene stavke Izlazne fakture i Avansni računi
  (`/agencija/robno/avansni-racuni`); unos novog dokumenta je dugme na pregledu,
  bez duplirane stavke Nova izlazna faktura u meniju. Direktni portal ima tab
  Avansni računi. Koristi se isti editor/decimalni API format
  iznosa kao kod obične fakture (`242,00` → `242.00`), identifikovan kupac,
  bankovno plaćanje i `invoiceType=Advance`. Avans ne razdužuje lager i ne
  prolazi kroz robno knjiženje prihoda/KIF obične prodaje.
- Kreiraj račun iz avansa prenosi kupca i vezu; na nacrtu konačnog računa
  bira se jedan avans istog kupca i korišćeni iznos. Fiscal API rezerviše saldo.
  Konačni račun zadržava pun promet/osnovicu/PDV i šalje Advance + bankovni
  ostatak. Štampa prikazuje izvorni fiskalni broj/IKOF i preostali iznos.
- Jedna izvorna stavka automatski priprema raspodjelu i API nacrt negativnog
  umanjenja nakon fiskalizacije konačnog računa. Za više stavki raspodjelu bira
  korisnik. Posebno se kreira API dokument za pregled, pa zasebno potvrđuje
  fiskalizacija. ID/status/IKOF/JIKR/QR se čuvaju uz konačni račun i imaju štampu.
- Migracija `20261023090000_avansni_racuni` primijenjena lokalno; Prisma
  regenerisan i dev restartovan. Purge čisti novu samoreferencu prije dokumenata.
  Testovi: decimalni ugovor, scope/status/period, stvarni DB rollback kompletnog
  toka i purge, bez lagera za avans, idempotentni nastavak i oporavak nakon
  izgubljenog odgovora. Fiscal API je simuliran; nema slanja PU.
- Robno → Podešavanja ima zasebnu šemu avansa: kupac (ukupno), primljeni avansi
  (osnovica) i izlazni PDV. Osnovica/PDV podržavaju posebna konta po stopama,
  pretragu konta, D/P i template nasljeđivanje. Šema se čuva sa scope-om
  ADVANCE_INVOICE, uz admin/manage provjeru i transakcioni audit. Poslije
  fiskalizacije avans priprema DRAFT nalog po toj šemi i čeka KIF. Nema prihoda
  ni lagera. Umanjenje je poseban lokalni ADVANCE_SETTLEMENT dokument sa svojim
  fiskalnim identitetom i negativnom poreskom razradom; koristi sačuvani snimak
  konta izvornog avansa, i kada se tekuća šema u međuvremenu promijeni.
- Oba avansna dokumenta preuzimaju se postojećim SOURCE_DOCUMENT tokom u KIF
  mjeseca svog datuma, bez ponovnog kontiranja. Nalozi se proknjižavaju kroz
  Nalozi; avansne stavke i direktno brisanje zaštićeni su od ručnih izmjena.
  Nedostajuća šema/zaključan period ne brišu fiskalni rezultat; akcija Završi
  knjiženje nastavlja lokalnu obradu bez novog slanja PU. Portal ostaje fiskalni
  unos, a knjiženje priprema ovlašćena agencija.
- Migracija `20261023110000_avans_kontiranje_snapshot` primijenjena lokalno;
  Prisma regenerisan i dev restartovan. Rollback regresija potvrđuje template
  šemu, snimak konta, dva poreska mjeseca, zbir KIF/PDV bez dupliranja, POSTED
  pozitivne/negativne naloge, scope/prava, zaključavanje, audit rollback i purge.
  Kod više stopa traže se tačni fiskalni iznosi po stavkama; nepotpun odgovor
  ostavlja jasan status za nastavak, bez izmišljanja razlike zbog zaokruživanja.
- Na stvarnom Fiscal API serveru prvo postaviti dokumentovane avansne migracije
  i API verziju. Kontrolisani avansni storno/obnova na sajtu ostaje naredni korak; generički robni storno
  je za avanse i konačne račune sa avansom blokiran. ORDER nije mijenjan.

## Dnevnik knjiženja — 2026-10-22

- Nalozi → Dnevnik knjiženja prikazuje sve stavke POSTED/neobrisanih naloga
  aktivne firme i godine, hronološki po datumu naloga, zatim stabilno po nalogu
  i rednom broju stavke. Prikazuje konto, partnera, dokument, opis i duguje/potražuje.
- Kombinovani filteri svih kolona: period, red pregleda, nalog/stavka, konto,
  partner/PIB, dokument/datum, opis i tačni duguje/potražuje iznosi. Pretraga
  važi na svim stranicama i štampi; 100 stavki po stranici, link na nalog i zbir cijelog perioda
  u centima. Čista A4 pejzažna štampa obuhvata sve stranice i ponavlja zaglavlje.
  Backend provjerava view/export prava i scope; čitanje koristi konzistentan snapshot.

## Template firma za knjiženje — 2026-10-18

- Podešavanja → Agencija: administrator bira jednu aktivnu firmu svoje agencije kao template ili isključuje izbor. Nepodešena konta/pravila dolaze iz template firme; lokalni zapisi po istom poslovnom ključu imaju prednost, uključujući izričito isključena pravila. Šeme se čitaju dinamički, bez jednokratnog kopiranja i bez izmjene ranijih naloga.
- Pokriveni su KIF/KUF po tipu/šifri knjige, uvoz i pazar, podrazumijevana konta i partnerski izvještaji/klijentski portal, robne šeme i POS prenos, kontiranje plata, PDV, šema putnih naloga, pravila i mapiranje konta izvoda te kategorije osnovnih sredstava. KIF import i noćni SEP koriste isto nasljeđivanje. Kod godišnjih šema prvo se traži ista godina template firme; ako je nema, posljednja podešena godina (samo kontiranje, bez poreskih stopa/obračunskih parametara).
- KIF/KUF vrste koje nedostaju dobijaju samo lokalni identitet vrste, bez kopiranja šeme. Naslijeđena OS kategorija pri prvom unosu dobija lokalni identitet; konta kategorije ostaju dinamička, a parametri samog sredstva čuvaju važeći snimak kao ranije. ID konta se uvijek razrješava u ciljnoj firmi; neaktivan lokalni konto blokira knjiženje. Privatni partneri druge firme se ne prenose. Bankovna šema se prepoznaje po istoj banci samo kada je jednoznačna; računi, mail/SEP konfiguracija, sertifikati i pristupi se ne nasljeđuju. Putni nalozi nasljeđuju samo kontiranje, ne iznose dnevnica/lokaciju/politike.
- Nova tabela `agencija_knjizenje_template` ima složeni FK na firmu/agenciju, audit izbora i zaštitu od zastarjele forme/revokacije administratora. Neaktivna/obrisana template firma ne daje fallback. Purge uklanja izbor prije firme; prenos agencije ne prenosi agencijski template. Nema novih podređenih tabela bez firma_id. Migracija `20261018190000_agencija_knjizenje_template` primijenjena lokalno; Prisma regenerisan i dev restartovan.
- DB rollback regresija potvrđuje stvarno KIF/KUF prvo knjiženje/dopunu, ravnotežu i ciljne ID-jeve, PDV zabranu, lokalni prioritet, dinamičke izmjene, godišnji fallback, plate/PDV/putne/bankovne/OS mape, scope/FK, revokaciju, audit rollback i purge. Postojeća SEP regresija sada provjerava drugi klijent sa template-only šemom i vrstom naloga, bez kopiranja; dnevni mail/izvod test koristi samo template bankovnu mapu i potvrđuje da se ona ne kopira. Browser potvrđuje izbor/uklanjanje i povezane ekrane; testni izbor je uklonjen i izvorni firma/godina kontekst zadržan.

## Korisničke palete i tamni režim — 2026-10-16

- Diskretni birač uz korisničko ime nudi plavu, zelenu, bordo, grafitnu i ljubičastu paletu, svijetlo/tamno. Promjena se prikazuje odmah; čuva se samo na prijavljenom korisniku i važi nakon osvježavanja/prijave/drugog uređaja. Birač je dostupan u agencijskom, admin, klijentskom i fiskalnom portalu.
- `korisnici.tema_paleta/tema_rezim` imaju podrazumijevano blue/light i SQL check ograničenja. Server action uzima korisnika iz sesije, ponovo provjerava aktivnost/rolu/agenciju pod zaključavanjem i transakciono auditira izmjenu. Root server-renderuje data atribute, bez čekanja na localStorage ili naknadnog prebacivanja svijetle/tamne teme. Neispravne stare vrijednosti vraćaju se na blue/light; neuspjelo čuvanje vraća prethodni izgled.
- Zajedničke i posebne CSS boje modula koriste semantičke varijable; svijetli/tamni statusi zadržavaju značenje, grafikoni razlikuju izvore. Štampa je nezavisna od palete i režima; 1.511 postojećih print deklaracija ostalo je identično. Usklađeni su portali pretrage konta, modalne pozadine, M4 dugme i raspored širokih tabela/formi na užem ekranu.
- Migracija `20261016060000_korisnicka_tema` primijenjena lokalno, Prisma regenerisan i server restartovan. Tema pripada nalogu; purge briše samo vezu sa firmom i zadržava korisnika/temu. Stvarni rollback purge i izolacija korisnika provjereni.
- QA: statički pregled svih CSS fajlova i inline boja (241 page fajl u projektu), browser prolaz agencijskih ruta/podmenija i dostupnih detalja KUF/fakture/naloga, obje svjetline i svih deset kombinacija na formi naloga, desktop i 390px širina. Štampa naloga ostaje bijela u tamnoj temi. Admin/klijentski/fiskalni layouti provjereni izvorno/tipovima, bez prijave tuđim nalozima. IMAP strana se prikazuje, ali udaljena veza nije dostupna. Originalni kontekst firme/godine nije mijenjan; tema vraćena na blue/light nakon QA.

## Potvrda promjene radnog konteksta — 2026-10-16

- Gornji izbor firme i poslovne godine otvara modal sa nazivom/PIB-om firme ili ciljnom godinom. Izbor ostaje nepromijenjen do potvrde; Odustani i Escape zatvaraju modal bez navigacije. Ponovni izbor trenutne vrijednosti ne otvara modal. Poništavanje izbora firme takođe traži potvrdu.
- Nativni modal zadržava fokus, početno fokusira Odustani i blokira pozadinu; potvrda koristi postojeću scope-provjerenu kontekst rutu. Bez izmjena baze ili poslovnih podataka.

## Pregled automatski obrađenih dokumenata — 2026-10-16

- Dashboard → Automatski obrađena dokumenta (`/agencija/automatski-obradjena-dokumenta`) objedinjuje SEP obrade i postojeći AUTO_BANK_RUN pregled. Filteri: firma (podrazumijeva gornji izbor ili izričito sve firme agencije), izvor, status i datum (podrazumijeva izabranu godinu). Brojači, greške, periodi, ponavljanje neuspjelog SEP-a i današnje obrade ostaju dostupni; linkovi do KIF knjiga/izvoda biraju provjereni kontekst firme i godine.
- SEP konfiguracija je u Podešavanja → SEP automatika (`/agencija/podesavanja/sep-automatika`); rezultati/ponavljanje uklonjeni iz konfiguracione stranice. KIF/KUF zadržava ručno SEP preuzimanje. Stare adrese preusmjeravaju na nove stranice; podmeni izvoda više ne duplira rezultate.
- Pregled je administratorski i strogo scoped po agenciji. Izvodi su vidljivi samo agenciji ovlašćenoj za postojeći mailbox uz izvodi:manage; ponavljanje SEP-a ponovo provjerava trenutnu firmu. Nema migracije niti promjene rasporeda ili uključenih firmi.

## Noćna SEP automatika — 2026-10-16

- Podešavanja → SEP automatika: administrator uključuje firme pojedinačno, bira agencijski administratorski sertifikat i jednu aktivnu KIF vrstu sa šemom/vrstom naloga. Početno nijedna firma nije uključena. Postavke imaju reviziju i transakcioni audit.
- U 04:00 Europe/Podgorica počinje globalni red, firma po firma. PostgreSQL advisory lock obuhvata cijeli red u svim procesima/agencijama; pojedinačni upisi se nezavisno potvrđuju. Globalni lokalni busy flag, ograničenje 20 minuta po firmi i provjera živog zaključavanja prije upisa. Prekid ostavlja RUNNING/PENDING za nastavak; završeni dan se ne ponavlja. Greška jedne firme ne zaustavlja druge.
- Period je od 1. tekućeg mjeseca do juče; samo prvog dana novog mjeseca obrađuje se cijeli prethodni mjesec. Propušteni ranije zakazani prvi dan nastavlja se nakon restarta. Uključivanje poslije 04:00 važi od sljedeće noći; eksplicitno ponavljanje može dodati posao u današnji red. Moguće ponavljanje ranije neuspjele obrade nakon ispravke/otključavanja.
- Excel se preuzima/čita samo u memoriji i odbacuje; ne piše se na disk niti čuva u bazi. Čuvaju se KIF računi, IKOF/izvorni URL, nalozi, sažeti rezultati i audit. IKOF se grupno provjerava prije MAPR-a, uz parcijalni unique indeks po agenciji/firmi za aktivne račune. Stari računi bez IKOF-a dobijaju dodatnu MAPR/legacy provjeru, a nejasni ili različiti iznosi idu na ručnu provjeru.
- Automatski se kreira mjesečni KIF kada je potreban, po izabranoj vrsti. Prvo knjiženje atomarno kreira POSTED nalog; novi računi dopunjavaju isti nalog. Samo automatikin neproknjiženi red može se automatski završiti nakon prekida. Ručno ostavljen nacrt se ne proknjižava automatski. Izvorni računi iz same aplikacije ne knjiže se ponovo kroz MAPR; prijavljuju se za postojeći SOURCE_DOCUMENT tok.
- Servisi importa/knjiženja zajednički su ručnim rutama i automatici, uz eksplicitni serverski kontekst, ponovnu provjeru aktivnog korisnika/agencije/firme/prava, zaključane godine i PDV perioda, konta/dimenzije, ravnotežu i audit. Ručna ruta ne može označiti svoj zapis kao automatski. Provjeravaju se i promjena sertifikata/postavki tokom preuzimanja i vremenska zona servera.
- Migracija `20261016040000_sep_automatika` primijenjena lokalno, Prisma regenerisan i server restartovan. Purge briše obrade/postavke prije firme/KIF vrsta; sertifikati ostaju agencijski. Lokalni timer je uključen kroz ignorisani `.env`; nijedna stvarna firma nije aktivirana niti su korisnički računi uvoženi u QA.
- Provjere: policy/Excel testovi, pravi DB rollback za prekid/nastavak, IKOF prije MAPR-a, prvi POSTED i dopunu, salda, zaključavanja, cert/korisnik revokaciju, audit rollback, source dokumente, dvije firme redom, dnevni skip, RUNNING oporavak, postavke/ponavljanje i purge. Dva stvarna PostgreSQL vlasnika potvrđuju zabranu paralelnog rada i oslobađanje zaključavanja. Linux/živi SEP kroz automatiku ostaje produkcijski QA; mreža je u testovima simulirana.

## Pretraga konta u izborima — 2026-10-16

- Zajednički `AccountSearchSelect` zamjenjuje postojeće padajuće izbore konta u šemama KIF/KUF, robnom, platama, PDV-u, izvodima, putnim nalozima, osnovnim sredstvima, unosu/importu računa i filterima izvještaja. Pretraga šifre/naziva radi i bez dijakritike; izbor tastaturom i mišem.
- Forma zadržava prethodne ID/šifra vrijednosti, opcione/prazne izbore, required/disabled i kontrolisane promjene. KUF automatski izbor konta dobavljača osvježava vidljivo polje. Postojeći unos konta u nalogu ostaje sa pretragom.
- Browser potvrđuje izbor naziva/šifre u šemi, kontrolisanu robnu formu i UUID filter bruto bilansa bez čuvanja poslovnih podataka. Regresije provjeravaju format vrijednosti i zaključana/opciona polja.

## Dopuna proknjiženog KIF/KUF naloga — 2026-10-16

- Novi neproknjiženi KIF/KUF računi mogu dopuniti postojeći POSTED nalog iste knjige. Status i prethodne stavke ostaju sačuvani; jedna knjiga i dalje ima jedan nalog. Dodatno pravo `nalozi:post`, zaključavanje godine/PDV perioda knjige i naloga, kontrola ravnoteže i dimenzija, transakcioni audit sa ID-jevima dodatih računa. Ista zaštita važi za KIF i KUF; povezani POS batch prati konačni status naloga.
- Zaključan PDV period skriva „Dodaj račun/e” na oba pregleda uz kratko objašnjenje. Direktne forme su onemogućene. Render test provjerava zaključavanje/otključavanje; DB rollback regresija provjerava dopunu oba POSTED naloga i odmah vidljivo stanje kupca.

## Statusi KIF/KUF prema nalogu — 2026-10-16

- Pregledi knjiga i računa prikazuju stvarni status povezanog aktivnog naloga: nacrt je „U nacrtu naloga”, POSTED je „Knjiženo”. Prenos računa i veze ostaju netaknuti. Knjiženje/vraćanje naloga osvježava KIF/KUF prikaze; KUF filter knjiženja prati isti status.

## Zaseban SEP pristup — 2026-10-14

- Podešavanja → SEP sertifikat (`/agencija/podesavanja/sep`) omogućava administratoru agencije
  upload vlastitog PFX/P12; KIF/KUF → Preuzmi sa SEP-a (`/agencija/racuni/sep`)
  omogućava preuzimanje Excel računa izabrane firme za period
  po datumu fiskalizacije. Fiscal API se ne koristi; ručno preuzimanje je odvojeno od SEP automatike.
- `agencija_sep_sertifikati` je scoped po agenciji i korisniku. PFX, lozinka i
  JMBG se šifruju AES-256-GCM sa scope AAD-om i zasebnim `SEP_ENCRYPTION_KEY`.
  Ključ nije u bazi/git-u; isti ključ mora ostati sačuvan pri deployu/obnovi.
- Backend provjerava rolu, firmu i export pravo, SEP ovlašćenje, period,
  sve stranice i fiskalne datume; ponovo provjerava pristup i verziju sertifikata
  prije odgovora. Audit ne sadrži ključ, JMBG, lozinku ili račune.
- Uklanjanje pristupa soft-delete-uje metapodatke i uklanja šifrovane tajne.
  Sertifikat je na nivou administratora/agencije, pa ostaje pri brisanju firme.
- Skriptna lokalna proba potvrdila je 168 računa identičnih ručnom SEP Excelu.
  Korisnik je potvrdio stvarni upload i preuzimanje septembra kroz web UI.
  Linux produkciju još treba potvrditi. JSON se ne čuva u web toku.
- Migracija `20261014120000_agencija_sep_sertifikati` primijenjena je lokalno,
  zajedno sa prethodno nepovučenim migracijama; Prisma je regenerisan.
- `test:sep` provjerava šifrovanje/scope, periode, kompletnost izvoza i prava;
  `test:sep-db` koristi sintetički PFX i PostgreSQL rollback za pravi upload,
  odbijanje lozinke, audit rollback, uklanjanje tajni i ponovno dodavanje.

## MAPR negativni računi — 2026-10-12

- Batch import i zajednički MAPR čitač koriste `totalPrice` prije
  `totalPriceToPay`: povrat ima negativnu vrijednost i može imati nulu za plaćanje.
- Stari privremeni snapshot sa nulom i negativnom poreskom razradom dobija
  bruto iz pouzdanih MAPR poreskih redova bez ponovnog spoljašnjeg čitanja.
- Rollback regresija provjerava povrat -15,12 EUR i nastavak starog snapshot-a offline.

## MAPR vrijeme i naziv izvornog dokumenta — 2026-10-12

- KUF import prihvata MAPR registraciono vrijeme različito od QR vremena uz
  provjeru IIC-a, PIB-a, validnog vremena i poreskih podataka. Fiskalni ključ
  i datum sačuvanog KUF-a koriste QR vrijeme, dosljedno provjeri duplikata.
- Excel import čuva naziv dokumenta po redu (naziv dokumenta/fajla ili ime
  PDF/TIFF/slike), uključujući hyperlink ćelije; greške i CSV koriste taj naziv.
  Naziv Excel fajla je rezervni izvor kada ime dokumenta nije navedeno.

## KUF import bez ponovnog MAPR čitanja — 2026-10-12

- Uspješan serverski MAPR odgovor čuva se prije pokušaja kreiranja KUF računa,
  u `mapr_import_podaci`, izolovano po agenciji, firmi i poslovnoj godini.
  Ključ je IIC + PIB prodavca + normalizovan fiskalni datum, nezavisno od URL zapisa.
- „Uvezi sve spremne”, pojedinačni dobavljač i ponovni pokušaj koriste sačuvane
  pune podatke, ponovo provjeravaju trenutno konto/PDV postavke i duplikate.
  Promjena konta ne ponavlja MAPR poziv. Radi i nakon osvježavanja ili novog procesa.
- Neuspjeli/nepotpuni MAPR odgovori se ne čuvaju; njihovi linkovi ostaju za retry.
  Browser ne šalje pouzdane iznose. KIF i ručna MAPR forma nisu mijenjani.
- Prvi odgovor ostaje sačuvan samo dok čeka konto/ispravku. Uspješan KUF upis
  fizički uklanja privremeni MAPR zapis u istoj transakciji; rollback čuva podatke.
  Duplikat takođe uklanja zaostali privremeni zapis istog fiskalnog računa/firme.
  Audit pamti samo broj uklonjenih zapisa, bez kopiranja JSON podataka računa.
  Purge briše preostale privremene zapise prije firme/godine; nema podređenih tabela.
- Migracija `20261012090000_mapr_import_cleanup` primijenjena lokalno: uklanja
  ranije sačuvane snapshot-e samo ako isti fiskalni račun već postoji u aktivnom
  KUF-u iste firme/agencije. Neobrađeni računi i drugi scope ostaju netaknuti.
  DB regresija provjerava i atomarnost pri grešci audita i samo čišćenje migracijom.
- Migracija `20261011170000_mapr_import_podaci` primijenjena lokalno, Prisma
  regenerisan i dev restartovan. Raniji neuspjeli uvozi nemaju rekonstruisane podatke
  i zahtijevaju još jedno čitanje ako nije već sačuvan novim tokom.
- Stvarna rollback DB regresija sa simuliranim MAPR-om potvrđuje jedan poziv,
  nastavak bez dostupnog MAPR-a nakon izbora konta/PDV korekcije, identične podatke,
  URL varijante, prava/scope/zaključavanje, duplikate, audit i trajno brisanje firme.
  Import i dalje kreira KUF zapise; knjiženje knjige u nalog ostaje postojeći zasebni korak.

## Blagajna → Putni nalozi — 2026-10-11

- Ispravljen redirect poslije čuvanja: poruka „Sačuvano” URL-kodirana je za
  HTTP zaglavlje; DB regresija provjerava `x-action-redirect` za sve akcije.
- Novi meni sa spiskom (pretraga po broju/paginacija), jednim unosom naloga i obračuna,
  nacrtom prije puta, naknadnim unosom, izmjenom, soft-delete i štampom.
- Zaposleni iz postojeće evidencije; snapshot naziva firme, zaposlenog, radnog mjesta,
  relacija, dnevnica i iznosa. Nema JMBG-a ni podataka o zaradi u putnom nalogu.
- 27 smjernih redova lista GRADOVI čini 15 relacija u oba smjera, preuzetih u
  `src/lib/travel-routes.json`. Izvor je dostavljeni `zadaci/PUTNI NALOG.xls`.
  Agencijski override i nove relacije važe za sve njene firme. Dokument čuva vlastite km.
- Kontrolisani izbor sopstvenog/službenog vozila za odlazak, povratak i stavke.
  Cijena litra goriva u centima; privatno vozilo 25% cijene po km, službeno 0.
  Stopa se čuva kao cijeli broj 1/10000 EUR/km; konačna stavka se zaokružuje na cent.
- Država prije grada; ključ relacije sadrži države i radi u oba smjera, bez miješanja
  istoimenih gradova. Početni Excel gradovi razvrstani su po državama. Stari nepoznati
  gradovi zahtijevaju izbor države u šifarniku, bez automatskog nagađanja.
- Zvanični prilog Uredbe (Skupština CG, objava 5.3.2026, verzija kroz Sl.list 7/2026)
  daje 133 imenovana odredišta + ostala mjesta, ukupno 134 strane tarifne stavke.
  Srbija 55,30 EUR, Albanija 63 EUR. Podešavanja firme imaju pojedinačne korekcije;
  domaća dnevnica unosi se zasebno. Izvor povezan u podešavanjima.
- Pragovi 8/12 sati su podesivi prijedlog, broj dnevnica automatski ili ručni.
  Sačuvani dokument zadržava državu, gorivo, stopu, dnevnicu i pragove; stari JSON
  ostaje nepromijenjen do eksplicitnog čuvanja novog obračuna. Jedna država odredišta
  određuje osnovnu dnevnicu; višedržavni obračun po trajanju nije automatizovan.
- Trajanje koristi Europe/Podgorica i ljetnje računanje vremena. Datum izdavanja je
  odvojen od putovanja i stvarnog created_at. Polazak i izdavanje su u aktivnoj godini;
  povratak može preći u narednu otvorenu poslovnu godinu (ona mora postojati).
- HTML/CSS A4 landscape štampa prema listu pn: račun lijevo, nalog desno, crno,
  bez Excel mreže. Opcioni izvještaj se štampa na posebnoj strani. Polja stvarne
  isplate/prijema ostaju prazna za potpisivanje; dokument ne evidentira isplatu.
- Prava `putni_nalozi` view/create/update/delete/manage/post, tenant i dodjela firme,
  zaključavanje relevantnih godina, revizije, audit u transakciji. Podešavanja i
  ručna izmjena zajedničkog šifarnika dostupni su administratoru agencije.
- Migracije `20261011120000_putni_nalozi` i `20261011150000_putne_relacije_drzave`
  primijenjene lokalno; Prisma regenerisan
  i dev restartovan. Purge uklanja naloge/podešavanja prije godina/firme; agencijske
  relacije ostaju. Stavke su u JSON-u dokumenta, nema podređenih tabela.
- Provjere: TypeScript, fokusirani lint, obračun primjera 75110 centi, prava/scope,
  zaključavanje, revizije, snapshot, rollback relacija, soft-delete, audit i purge;
  browser kilometraža Bar–Beograd 500 km i vizuelni pregled A4 obrasca.
- Šema knjiženja po firmi: dnevnice/kilometraža/ostali troškovi duguju, puna
  obaveza prema zaposlenom potražuje. Vrsta naloga i konta biraju se u podešavanjima.
  Akontacija ne umanjuje knjiženu obavezu: isplata/poravnanje knjiže se zasebno.
- „Proknjiži” zahtijeva završen sačuvani obračun, prava `putni_nalozi:post` i
  `nalozi:post`, važeća konta, partnera/jedinicu gdje su obavezni i otvorene godine/PDV.
  Datum knjiženja je od povratka nadalje; nalog pripada firmi i godini tog datuma,
  uključujući putovanje preko dvije godine. Kreira se odmah balansiran POSTED nalog.
- Jedinstveni FK `nalog_id`, zaključavanje i audit u istoj transakciji štite od
  duplog knjiženja. Proknjiženi dokument i povezani nalog zaštićeni su od izmjena,
  brisanja i direktnog vraćanja u nacrt. Storno nije dio ovog toka.
- Migracija `20261012100000_putni_nalozi_knjizenje` primijenjena lokalno; Prisma
  regenerisan i dev restartovan. Purge briše putni nalog prije povezanog naloga.
  DB rollback regresija pokriva knjiženje punog iznosa, službeno vozilo bez kilometraže,
  ponovni klik, prava, konta, zaključavanja, prelaz godine, grešku audita i purge.
- Nalozi blagajne za uplatu/isplatu ostaju za naknadni rad.

## Radna mjesta, podaci zaposlenih i ugovori o radu — 2026-10-03

- Globalna radna mjesta uređuje platform admin na `/admin/radna-mjesta`.
  Admin agencije dodaje svoja i prilagođava globalna na `/agencija/plate/ugovori/radna-mjesta`;
  agencijska verzija ne mijenja globalnu ni druge agencije. Deaktivacija bez brisanja.
- Postojeća kartica `plate_radnici` proširena: veza radnog mjesta, adresa,
  mjesto rada, određeno/neodređeno vrijeme i ugovoreni istek (odvojen od odjave).
  Jedan zaposleni služi obračunu i ugovoru; nema duplog unosa.
- Radno vrijeme 8/40, 6/30, 4/20, 2/10, 1/5 automatski određuje procenat
  100/75/50/25/12,5. Postojeći procenti ostaju nepromijenjeni; nestandardni
  procenat se zadržava do izričitog izbora. Promjena izbora u formi prazni
  ručne mjesečne sate; mjesečni fond i dalje određuje konkretan obračun.
- `/agencija/plate/ugovori`: nacrt iz kartice radnika uz broj/datum, osvježavanje
  nacrta, potvrda i poništenje bez fizičkog brisanja. Zaključeni ugovori čuvaju
  snapshot podataka i renderovanog teksta. Štampa `/stampa/plate/ugovori/[id]`.
  Predložak od 25 članova preuzet iz korisnikovog moj-sajt; pravna ažurnost
  fiksnog teksta nije provjeravana u ovoj implementaciji.
- Prava plate/create/update/delete/view, scope firme/agencije, zaključana godina,
  verzije i transakcioni audit. Migracija `20261003150000_radna_mjesta_ugovori`
  primijenjena lokalno; purge briše ugovore prije radnika, šifarnik ostaje.
- Testovi: pet rasporeda, 1h obračun, izvor/override izolacija, stvarni unos radnika,
  ugovor/snapshot/štampa, nedozvoljeni podaci, role, zaključavanje, audit rollback i purge.

## Rokovi po firmama — 2026-10-03

- `/agencija/rokovi`: PDV i plate 15. za prethodni mjesec; završni račun
  31. marta za prethodnu godinu. Tabovi PDV/Plate otvaraju prethodni mjesec
  tokom cijelog tekućeg mjeseca; Završni račun prethodnu godinu. Filter je period
  obaveze, uz jasan datum roka. Bez emailova, dokumentacije i ostalih zadataka.
- Brojač predatih firmi i napredak; nezavršene prve. Upozorenje i poseban pregled
  obuhvataju ranije dospjele nezavršene obaveze, uključujući prethodne godine.
- Završni račun ima ručnu kontrolnu listu: izvodi, kupci, dobavljači, plate,
  amortizacija, PDV, dobit, pripremljen izvještaj i predata prijava dobiti.
  Kontrolna lista i potvrda predaje su nezavisne; čuvanje zadržava filtere.
  Migracija `20261003110000_rokovi_kontrolna_lista` dodaje niz u postojeći zadatak;
  prethodne potvrde ostaju sačuvane.
- Radnik vidi aktivne dodijeljene firme i potvrđuje/ponovo otvara zadatak uz
  napomenu. Evidentiraju se korisnik, vrijeme i transakcioni audit; verzije
  štite od prepisivanja paralelnih izmjena. Klijent nema pristup.
- Administrator uključuje obaveze po firmi i početni mjesec. Migracija
  `20261003090000_rokovi` postojećim firmama uključuje PDV prema statusu,
  plate prema aktivnim zaposlenima i završni račun, od mjeseca primjene migracije.
  Ranije obaveze mogu se uključiti promjenom početnog mjeseca.
- Statusi zavise od datuma u Crnoj Gori: kasni, danas, narednih pet dana,
  predstoji i završeno. Datumi su fiksni, bez pomjeranja vikendom.
  Postojanje obračuna/prijave je samo informacija, ograničena pravima modula.
- Ovo je evidencija zadataka, bez knjiženja ili promjene zaključanih dokumenata;
  zaključana godina ne blokira potvrdu zadatka. Planovi/zadaci uključeni u purge.

## Statistika rada agencije — 2026-10-02

- `/agencija/statistika`: godina/mjesec/firma, broj proknjiženih naloga,
  KUF/KIF računa i izvoda, obračuna plata, ugovora o djelu, zakupa i ostalih ugovora.
  Mjesečni grafikon razdvaja KIF/KUF/izvode; tabela daje pregled po firmama.
- Proknjiženost izvora potvrđuje status i važeći POSTED nalog. Dokumenti se
  raspoređuju po datumu dokumenta, obračuni po mjesecu obračuna (CALCULATED,
  REVIEWED, POSTED, LOCKED, bez nacrta/obrisanih). Nema sabiranja naloga sa izvorima.
- Posebno trenutno stanje: aktivne firme, aktivni radnici agencije, zaposleni kod
  klijenata i evidentirani ugovori agencije. Radnici vide samo odobrene module
  dodijeljenih firmi; broj radnika agencije i ugovori dostupni su administratoru.
- DB rollback regresija potvrđuje brojanja, periode, statuse, kategorije i prava.

## Upozorenja za preskočene izvode — 2026-10-02

- `/agencija/upozorenja` zamjenjuje 404 pregledom po dostupnim firmama, računima
  i poslovnoj godini (podrazumijevano godina iz globalnog konteksta).
- Kontrola je od 1 do najvećeg prepoznatog broja: cijeli broj ili broj/godina.
  Sve faze uvoza su prisutni izvodi, obrisani nisu. Računi i godine se ne miješaju.
  Neprepoznate oznake i računi bez izvoda imaju odvojenu oznaku za ručnu provjeru;
  velike praznine su rasponi. Ne zaključuje se da iza posljednjeg nema novog izvoda.
- Administrator vidi svoje aktivne firme; radnik samo dodijeljene sa izvodi/view.
  Link preko konteksta otvara odgovarajuću firmu/godinu i njen posljednji izvod.
- Unit i rollback DB test provjeravaju granice, tenant/prava, opoziv prava,
  odvajanje računa/godina, soft-delete, status i nestanak popunjenog preskoka.

## Ugovor prema dostavljenom predlošku — 2026-10-02

- Štampa ugovora koristi svih 13 članova iz korisničkog Word predloška umjesto
  placeholder teksta. Nazivi, adrese, PIB, zastupnici, naknada, račun, datumi,
  rok plaćanja i sud su promjenljivi; podaci primjer-firmi nisu u predlošku koda.
- Direktor klijenta preuzima se iz aktivnog `IZVRSNI_DIREKTOR` odgovornog lica
  (bez JMBG-a) i čuva u snapshot-u. Stari snapshot se osvježava samo izričito.
- Migracija `20261002140000_ugovor_predlozak`: datum zaključenja odvojen od
  početka primjene, dan plaćanja u mjesecu i nadležni sud. Stari ugovori ne
  dobijaju izmišljene vrijednosti; novi unos predlaže 5. dan i Sud u Baru iz
  predloška, oba izmjenljiva prije čuvanja. Alternativa je broj dana od fakture.
- Izbor firme učitava njen ugovor prije uređivanja; firma_id u save formi je
  fiksiran na učitanu firmu. Backend provjerava scope, datume, rok i novac.
- A4 štampa sa namjenskim marginama, 13 članova i potpisima; interne stavke o
  dugu i automatskoj fakturi se ne štampaju. Opcione dodatne usluge/napomena
  štampaju se kao dodatno ugovoreno. Testovi pokrivaju mapiranje i stare podatke.

## Podaci agencije i ugovori — 2026-10-02

- Podešavanja → Agencija: sopstveni profil dostupan samo administratoru agencije,
  nezavisno od aktivne firme. Naziv, PIB/PDV, adresa, zastupnik, kontakt i više
  bankovnih računa sa jednim glavnim; dashboard podsjeća na nedostajuće podatke.
- Izmjene imaju backend scope, zaključavanje reda, provjeru verzije i audit.
  Bankovni računi imaju soft delete; ne brišu se pri brisanju klijentske firme.
- Ugovor čuva podatke obje strane i glavni račun. Obična izmjena ugovora ih
  zadržava; checkbox izričito preuzima sadašnje podatke. Štampa koristi snapshot.
- Migracija `20261002120000_agencija_podaci_ugovori` postojećim ugovorima čuva
  trenutno dostupne podatke; ne rekonstruiše istorijske podatke. Poslije dopune
  profila postojeći ugovor može izričito preuzeti nove podatke.
- `check-agency-profile.cjs`: stvarna DB regresija prava, scope-a, verzije,
  primarnog računa, rollback-a, snapshot-a, štampe i trajnog brisanja firme.

## Automatizovana računovodstvena regresija — 2026-10-02

- `npm test` objedinjuje unit testove, brisanje nacrta, matricu prava i purge coverage.
  `npm run test:db` pokreće jedanaest integracionih skripti; `npm run test:all` oba skupa.
  DB skup zahtijeva eksplicitni TEST_DATABASE_URL i naziv baze koji sadrži `_test`.
- Novi testovi: PDV 21/15/7/0 i tip dokumenta, odbitak/carinski PDV, korekcije,
  početni saldo po partnerima; stvarni nalozi, bruto bilans, prava/ukidanje prava,
  scope, zaključavanja, KIF/KUF dopune i rollback neispravne knjige.
- Stvarni izvodi provjeravaju djelimičnu/punu uplatu, preplatu, KIF alokacije,
  ponavljanje i zabranu brisanja knjiženog izvoda. Postojeći mail test sada
  sam kreira agenciju/korisnika i ne zavisi od razvojnih podataka.
- Cijeli lokalni tok kreira i snima robnu fakturu, simulira samo Fiscal API,
  razdužuje lager, knjiži nalog, preuzima u KIF, računa PDV i stornira.
  Provjera potvrđuje nulte konačne GL/PDV salde i vraćenu količinu/vrijednost.
- Dvije stvarne transakcije testiraju istovremeno knjiženje naloga/KIF-a i
  zaključavanje godine. Fixture podaci se rollbackuju; concurrency fixture
  se posebno briše u finally, samo u izdvojenoj testnoj bazi.
- Testovi otkrili i popravili: ručno knjiženje bez PDV/analitika provjere,
  prazan nalog nakon odbijene KIF/KUF knjige i nedostatak serijalizacije
  knjiženja. Nalog i knjiženje knjige sada čuvaju audit u istoj transakciji.
- GitHub Actions pokreće migracije, TypeScript i testove na Linuxu uz PostgreSQL 16.
  XSD validacija radi u tom paketu i u odvojenim provjerama na Windowsu i macOS-u.
  Lokalno na macOS-u prošlo je svih 611 testova bez preskakanja.
- Preostaju browser E2E i stvarni Fiscal API Test QA; testovi ne implementiraju
  nedostajuće poslovne funkcije (npr. namjensko vraćanje izvoda u nacrt).

## Potpuni storno OFFICE fakture — 2026-10-02

- Detalj fiskalizovane izlazne fakture ima Storniraj fakturu, pregled negativnih
  stavki, razlog i potvrdu. Backend traži robno/view+cancel+post i scope firme.
- Poseban OFFICE_STORNO dokument čuva original_invoice_id, zamrznute iznose,
  negativne stavke/poreske iznose, originalno fiskalno okruženje i stabilan ključ.
- Fiscal API koristi kontrolisani storno endpoint i provjeru istog dokumenta
  prije slanja. Izgubljen create/submit odgovor se nastavlja bez duplog računa.
  Pending i nepodržani/odbijeni statusi se ne šalju naslijepo; stari nepotvrđeni
  datum zahtijeva provjeru u servisu. Test/Production i PIB se provjeravaju.
- Fiskalni rezultat se čuva odvojeno od lokalne obrade. Računovodstveni nastavak
  ne šalje fiskalni zahtjev. Ako original nema nalog, prvo se dovršava original.
- Korektivni DRAFT nalog obrće originalne stavke na istim kontima/dimenzijama;
  robni povrat koristi stvarno razduženje i nabavnu vrijednost originala.
  Povrat, nalog, status i audit su atomarni. Knjiženje nacrta naloga ostaje u Nalozima.
- Korekcija čeka postojeći KIF import u mjesecu storna; originalni KIF i status
  knjiženja ostaju sačuvani. UI označava original kao storniran preko potvrđene
  korekcije. Štampa prikazuje vezu i IKOF originala. Nema migracije.
- DB rollback test sa simuliranim Fiscal API-jem provjerava replay, dupli klik,
  lager, nalog, stvarni KIF import, rollback greške, zatvoreni izvorni period,
  zabranu miješanja okruženja i scope. Live Test fiskalizacija ostaje za QA.

## Brisanje nacrta izlazne fakture — 2026-10-02

- Detalj OFFICE fakture ima Obriši nacrt uz potvrdu i robno/delete pravo.
- Soft delete zadržava broj i audit. Server provjerava scope, DRAFT status,
  fiskalne pokušaje, dokumentne veze, promet lagera i zaključanu godinu/PDV period.
- Brisanje koristi isti advisory lock kao izmjena/fiskalizacija i audit u transakciji.
  Nema migracije. TSC i ciljana regresija zaštita prolaze.

## Korisnici i dnevnik aktivnosti — 2026-10-01

- Meni ima Radnici, Klijenti i Dnevnik aktivnosti. Liste i kreiranje razdvojeni
  po roli, a aktivna kartica prati tip korisnika. Prava se uređuju na korisniku.
- Dnevnik aktivnosti prikazuje postojeći audit samo administratoru agencije,
  sa obaveznim agency scopeom i filterima korisnik/firma/period/radnja.
  Paginacija je 50 redova; lokalno vrijeme Europe/Podgorica uključuje DST.
  Prikazuje metapodatke aktivnosti, bez sirovih JSON vrijednosti.
- Uloge i zasebna Prava pristupa uklonjeni iz menija; stari link prava ostaje
  preusmjeren na korisnike. Nema migracija ni promjena poslovnih podataka.

## Klijentski knjigovodstveni pregledi — 2026-10-01

- `/klijent` ima zaseban portal sa automatskom jedinom dodijeljenom aktivnom firmom
  i izborom njene poslovne godine. Više dodjela traži ispravku od agencije. Navigacija i svaka stranica provjeravaju prava.
- Kupci, ino kupci, dobavljači i ino dobavljači koriste isti zbirni izvještaj
  kao agencija i postojeća četiri podrazumijevana konta firme. Klijent ne bira
  niti vidi konto. Kartica ponovo određuje konto na serveru, koristi samo POSTED
  naloge i prikazuje početni saldo prije perioda i tekući saldo.
- Početna prikazuje grafikone deset najvećih kupaca/dužnika i dobavljača/obaveza,
  sa ukupnim pozitivnim saldom cijelog skupa, opadajućim rangiranjem i linkovima
  na kartice. Domaći/ino prikaz je odvojen; avansi/preplate ne ulaze u rang-listu.
- Robno: liste i detalji kalkulacija, nivelacija, prenosa, popisa, otpisa i
  izlaznih faktura; artikli/cjenovnik, grupe, magacini, lager i kartica artikla.
  Dokumenti i artikli imaju paginaciju; nacrti su jasno označeni. Nema unosa.
- PDV pregled prikazuje sačuvane prijave po mjesecima, iznose i nacrt status;
  odsustvo prijave nije nulti obračun. Ne kreira periode niti prijave.
- Matrice prava su odvojene: radnik ima punu matricu modul/akcija, klijent tri
  opcije pregleda (Kupci i dobavljači, Robno, PDV). Server određuje rolu i mapira
  grupe u view prava, zajedničke dozvole se ne dupliraju, POS prava se čuvaju zasebno.
- Prava Pregled: partneri traže izvjestaji+nalozi, robno traži robno,
  PDV traži izvjestaji+pdv. U matrici prava dodato objašnjenje za agenciju.
  Postojeća fiskalizacija ostaje zaseban ulaz; nema automatskog dodjeljivanja prava.
- Bez migracije. TSC, fokusirani lint, fiskalni portal testovi i nova DB regresija
  prolaze. DB regresija sa rollbackom provjerava konta, POSTED izvor, početni saldo,
  firmu/godinu, IDOR, ukinuta prava i zabranu upisa. Browser prijava je istekla;
  desktop/mobilni raspored provjeren na serverski renderovanim testnim podacima.
- Otvoreno: puni interaktivni QA prijavljenog klijenta; štampa/izvoz novih pregleda,
  klijentske plate i odobreni unos robnih dokumenata su naredne faze.

## Dnevna automatska obrada izvoda — 2026-10-01

- Server u produkciji provjerava raspored svakog minuta i od 10:00 Europe/Podgorica
  obrađuje aktivne firme povezane IMAP agencije sa uključenim mailom i izvorom.
  Jedan završni audit po firmi/danu i PostgreSQL advisory lock sprečavaju ponavljanje
  i paralelnu obradu. Restart poslije 10:00 nadoknađuje nezavršenu obradu istog dana.
- Zajednički server-only servis koristi postojeći parser i knjiženje, sa eksplicitnim
  serverskim kontekstom. Browser akcije ne primaju kontekst automatizacije.
  Knjiže se samo READY izvodi sa mail porijeklom, po jedan u transakciji; provjeravaju
  se zaključavanja, konta, partneri, jedinice, zbirovi i balans. Audit je atomaran.
- Izvodi → Automatska obrada prikazuje posljednjih 100 rezultata po firmama.
  Greške ne zaustavljaju ostale firme. Postojeći uvezeni mailovi se preskaču.
- Uključivanje: produkcijski BANK_AUTOMATION_ENABLED=true. Deploy skripta ga
  postavlja pri PM2 restartu nakon builda (false ga isključuje). Lokalni dev ne
  pokreće obradu. Ove izmjene još nijesu deployovane; stvarni izvodi nijesu knjiženi.
- Bez migracije. Ciljana DB regresija koristi lažni mailbox, privremene zapise i
  rollback; pokriva raspored ljeto/zima, konfiguraciju, dnevno ponavljanje, knjiženje,
  PDV i balans. TypeScript i fokusirani lint prolaze.

## Automatske poreske promjene i posebna prodaja — 2026-09-30

- Potvrđene ACQUISITION/SALE promjene sa važećim POSTED izvorom preuzimaju
  se automatski pri prikazu i obračunu; OPENING i nacrti nijesu nove nabavke.
  Stabilan ključ promjene sprečava dupliranje; ručna identična kopija traži
  usklađenje. Promjena/poništenje izvora mijenja hash i blokira staru potvrdu.
- Kartica sredstva u pripremi ima potvrdu nabavke: izvorni POSTED nalog,
  konto nabavne vrijednosti i kontrola raspoloživog iznosa/alokacija.
- Kartica aktivnog sredstva ima „Prodaj sredstvo”: poseban ekran bira kupca,
  broj/datum, iznose/PDV i KIF knjigu; nema artikala niti robnog lagera.
  Priprema pravi povezan KIF i nacrt SALE; poslije knjiženja KIF naloga
  potvrda prodaje pravi zaseban nalog isknjiženja i automatsku poresku prodaju.
- Potvrda traži proknjiženu amortizaciju do dana prije prodaje; budući obračuni
  blokiraju prodaju. Cijena bez PDV-a uzima se iz KIF-a, ne iz nabavne vrijednosti.
  Izvorni nalog potvrđene OS promjene ne može se generički vratiti u nacrt.
- TSC, ciljani lint i DB regresija prolaze (aktiviranje, povezani KIF, prodaja,
  saldo isknjiženja, poreske promjene, scope, potvrda i purge uz rollback).
  Nema nove migracije. Poseban tok podržava cjelovitu prodaju sa kontima bez
  obaveznih analitičkih dimenzija; postojeće isknjiženje u izvornom nalogu
  zahtijeva zasebno povezivanje. Štampa prodaje je zasebna čista stranica.

## Zaštita ispravki obračuna — 2026-09-30

- Vraćanje i brisanje računovodstvenog obračuna provjeravaju reviziju iz forme;
  zastarjeli tab ne može ukloniti noviju verziju.
- Poreski prenos može se poništiti u odredišnoj otvorenoj godini uz delete pravo,
  razlog, potvrdu, provjeru ID-a/verzije i audit. Prvo se uklanjaju sve njene
  revizije obračuna; potvrđene kasnije godine i zaključani periodi blokiraju tok.
  Brišu se godišnji ulazi uključujući ručne promjene; izvorni obračun ostaje.
  Poslije korekcije prethodne godine moguće je ponoviti prenos.
- TypeScript i obje ciljane DB regresije prolaze uz rollback. Nema migracije.

## Poreska amortizacija — 2026-09-29

- Nova kartica „Poreska amortizacija”: eksplicitna početna poreska stanja II–V,
  pojedinačne osnovice i prethodni otpis I grupe/posebnih tretmana, godišnja
  klasifikacija postojećih sredstava i dokumentovane nabavke/prodaje/popravke.
- I grupa: 2,5% na poresku nabavnu osnovicu, dnevna srazmjera (datum prodaje
  isključen), ograničenje preostalom vrijednošću. II–V: 10/15/20/30% na saldo.
  Po dogovoru korisnika test 5% za grupe II–V koristi početni poreski saldo;
  iznad praga kapitalizuje se cijeli iznos. I grupa koristi nabavnu osnovicu.
- Poseban otpis salda ispod 1.000 EUR testira se poslije redovne amortizacije;
  prodaja svih sredstava i prihod od viška prodaje su posebno prikazani.
- Godišnji ulazi odvojeni od računovodstva; revizije obračuna su nepromjenljive.
  Potvrda provjerava hash i zaključavanja, ne pravi GL nalog, zaključava ulaze.
  Prenos je samo iz potvrđene prethodne godine, uz kontrolu istovjetnosti salda.
- Potvrđeni obračun otvorene godine može se vratiti u DRAFT uz razlog, potvrdu,
  pravo i audit. Kasniji potvrđeni obračun ili već izvršen prenos blokiraju tok;
  DRAFT revizija može se trajno izbrisati. Vraćanje uklanja poresku blokadu
  pripreme KIF-a i potvrde prodaje sredstva, bez GL ili kontra-naloga.
- OA pregled/čista HTML štampa ima I, II–V i MRS38/MSFI16 sekcije, nacrt oznaku,
  izvore i prilog korekcija. Posebni tretmani traže dokumentovan godišnji
  računovodstveni iznos; to nije automatsko preuzimanje knjiženog obračuna.
- Migracija `20260929100000_os_poreska_amortizacija` primijenjena lokalno;
  server restartovan. Purge pokriva 72 tabele. TSC/fokusirani lint i 9 testova
  kalkulatora prolaze; DB test provjerava prava, scope, verzije/hash, audit
  rollback, zaključanu godinu/PDV, prenos, odsustvo GL naloga i stvarni purge.
- Podržane su kalendarske godine od 2025. Djelimične prodaje pojedinačnih
  sredstava, rashod bez prodaje i prirodna bogatstva zahtijevaju zaseban tok.
  Nepokriveni slučajevi blokiraju potvrdu.

## Osnovna sredstva — proširena faza B, 2026-09-28

- 2026-09-29: unos sredstva ima obaveznu poresku klasifikaciju, stope I–V,
  pomoć sa spiskom iz člana 4 i posebne tretmane. Čuva se u postojećim
  parametrima, snapshot-u i auditu; kartica prikazuje grupu i stopu.
  Računovodstveni obračun ostaje odvojen. Poreski kalkulator/OA je dodat u nastavku.

- Faze A i B: registar, kategorije, datirane kartice, početna stanja bez novog
  GL naloga i preview linearne, degresivne i funkcionalne amortizacije.
- Nova forma bira metodu i godišnju stopu ili stopu/učinak po jedinici.
  Datumi i početni podaci prikazuju se prema načinu unosa; presjek je automatski.
- `MONTHLY_RATE_V2`: jednaki puni mjeseci, djelimični mjesec srazmjerno danima;
  degresivna metoda prelazi na linearni završetak kroz preostali vijek kada
  daje veći otpis. BigInt razlomci i kumulativno zaokruživanje čuvaju cente.
  Postojeći `ACTUAL_DAYS_LIFE_V1` parametri ostaju nepromijenjeni.
- Funkcionalna metoda ima evidenciju `os_ucinci`, preciznost šest decimala,
  izričitu nulu, kontrolu nedostajućih unosa, preklapanja i kapaciteta. Ručna
  stopa određuje kapacitet; izvedena stopa koristi tačan odnos osnovice/učinka.
- Nove procjene računaju dotadašnji otpis i preostalu osnovicu. Kasnija procjena
  blokira izmjenu učinka od kojeg zavisi. Učinak ima audit, verzije, soft-delete
  i create/update/delete prava; provjeravaju se kontekst i zaključani periodi.
- Zemljište nema stopu/vijek. Nepodržani tretmani ostaju označeni. Registar ima
  server paginaciju i zbirove cijelog skupa; nova nabavka ostaje u pripremi.
- Primijenjene lokalne migracije `20260928100000_os_tri_metode` i
  `20260928110000_os_parametri_null_constraints`; purge obuhvata 67 tabela.
- 32 unit testa prolaze. DB regresija provjerava stvarne akcije, prava,
  obračun, serverski render, zaključavanja, rollback audita, legacy podatke,
  paginaciju i stvarni purge. Svi testni podaci se poništavaju.
- Puna interaktivna browser provjera čeka prijavu (sesija je istekla).
- Tok obračuna sada otvara listu sačuvanih nacrta/proknjiženih obračuna.
  „Obračunaj amortizaciju” čuva period (do datuma uključivo); isti period otvara
  postojeći dokument. Ponovno računanje nacrta povećava reviziju i auditira izmjenu.
- Knjiženje provjerava hash ulaza, konta/dimenzije, kontinuitet i preklapanja;
  pravi POSTED nalog AM i pokriće po datumskom intervalu. Nulti obračun se
  potvrđuje bez praznog naloga. SQL exclusion sprečava preklop i unutar mjeseca.
- Posljednji zavisni proknjiženi obračun u otvorenoj godini može se vratiti u
  nacrt: povezani automatski AM nalog, njegove stavke i pokrića fizički se brišu
  u jednoj auditiranoj transakciji. Kasniji obračun ili potvrđena prodaja
  blokiraju tok. Nacrt se zatim može ponovo računati/knjižiti ili trajno izbrisati.
- Konta se preuzimaju iz parametara ili biraju za cijeli nacrt. Nalog je zaštićen
  od generičkog uređivanja/vraćanja/brisanja; proknjiženi učinak/parametri se
  ne mijenjaju retroaktivno. Registar i kartica sabiraju proknjiženu amortizaciju.
- Izbor konta prikazuje sva aktivna analitička konta dostupna firmi: globalni
  kontni plan spojen sa firminim override kontima. Globalni izbor se pri upisu
  materijalizuje kao `BASE_LINK`, pa UI i backend koriste isti skup konta.
- Migracija `20260928150000_os_obracuni` lokalno primijenjena; purge pokriva
  70 tabela i testiran je na firmi sa proknjiženim obračunima. DB regresija
  provjerava djelimični mjesec, duplikat, hash, rollback, nalog i zaštite.
  TypeScript, fokusirani lint i DB regresija prolaze.

## Uvoz izvoda iz maila — 2026-09-27

- 2026-10-01: završene poruke sa živim uvezenim/duplim izvodima izostavljaju
  se iz reda prije IMAP preuzimanja zaglavlja i priloga. Server action ponavlja
  provjeru prije download-a. Greške, djelimična obrada i obrisani izvodi ostaju
  za retry; marker nezavršene poruke štiti prekid između priloga. Progres broji
  samo preostale poruke; prazan red prikazuje da nema novih poruka.

- Mailovi imaju dugme „Uvezi nove izvode iz maila“ za aktivnu firmu/godinu.
  Obrađuje sve filtrirane izvore, po jednu poruku u zahtjevu, sa progresom i
  zaustavljanjem poslije tekuće poruke. Ne radi u pozadini niti knjiži naloge.
- PDF/XML/HTM prilozi koriste isti parser i postupak obrade kao ručni uvoz.
  Račun mora biti prepoznat u sadržaju i pripadati firmi; konto se uzima iz
  podešavanja tog računa, datum mora pripadati aktivnoj otvorenoj godini.
- Duplikati se provjeravaju po SHA-256 priloga i postojećem identitetu izvoda
  (firma/godina/račun/broj), uključujući ranije ručne uvoze. Premještanje maila
  ne uzrokuje novi izvod. Konflikt iznosa/datuma zahtijeva provjeru.
- `mail_izvod_obrade` čuva status po prilogu i vezu ka izvodu, bez binarnog
  priloga. Prikazuju se Uvezen / Već postoji / Potrebna provjera / Greška /
  Preskočen. Neobrađena poruka ima oznaku Za uvoz. Ponovni pokušaj je moguć.
- Migracija `20260927120000_mail_izvod_obrade` je lokalno primijenjena, Prisma
  regenerisana i server restartovan. Purge pokriva 62 tabele; evidencija se
  briše prije izvoda, a brisanje nacrta izvoda odvaja evidenciju preko SET NULL.
- Transakcijski regresioni test na privremenoj firmi provjerava uvoz/stavke,
  ponavljanje/premještanje, raniji ručni uvoz, pogrešan račun/godinu/kontekst,
  prava, zaključavanje, brisanje/reimport i purge uz potpuni rollback.

## Mail podešavanja po firmi — 2026-09-26

- Izvodi → Podešavanja sadrži zasebnu sekciju za folder firme, podfoldere,
  uključivanje INBOX-a i do 20 pravila. Sve tri kolone su opcione: pošiljalac
  (tačna adresa), subject sadrži i naziv priloga sadrži. Popunjeni uslovi su
  AND; redovi pravila su OR. Prazni redovi se ignorišu, bez ijednog uslova
  prikazuju se poruke iz foldera firme; INBOX se preskače.
- Mailovi koriste aktivnu firmu i sačuvane izvore/pravila. Bez podešavanja ili
  kada su isključena ne prikazuju sanduče. Folder i INBOX se pregledaju zajedno,
  bez promjena mail oznaka; pregled primjenjuje isključivo pravila izabrane firme.
  INBOX se preskače bez bar jednog popunjenog uslova, i kada je uključen.
- Detalj i download ponovo provjeravaju aktivnu firmu, folder, UIDVALIDITY i
  uslove poruke. Promjena firme u drugom tabu blokira stari link. Konfiguracija
  veze/šifrovane lozinke sada je u `agencija_mail_nalozi`, a pravila su u
  `firma_mail_podesavanja` (dopuna 2026-10-29).
- Migracija `20260926140000_firma_mail_podesavanja` lokalno je primijenjena,
  Prisma regenerisana i dev server restartovan. Purge pokriva novu tabelu;
  transakcijski test kreiranja/čitanja i purge-a testne firme je prošao uz
  rollback. Nova tabela nema podređene tabele.
- 22/22 IMAP testova prolazi. Read-only live provjera pronašla je dvije poruke
  u testiranom folderu, potvrdila detalj/download i odbijanje neodgovarajućeg
  pravila. UI učitava 134 foldera. Pravila korisnikovih firmi nijesu unaprijed
  popunjavana. Uvoz na klik opisan je iznad; zakazani uvoz i knjiženje ostaju buduća faza.

## IMAP osnova — 2026-09-26 (proširena pravilima iznad)

- `/agencija/izvodi/imap` je dostupan kroz Izvodi → Mailovi samo adminu
  agencije i njenih naloga u bazi (dopuna 2026-10-29). Stranica i server action
  provjeravaju ulogu, agenciju i `izvodi:manage`; audit bilježi agenciju.
  Stari platformski ekran je uklonjen. Konfiguracija i lozinka ostaju u `.env`.
- ImapFlow koristi obavezni TLS na portu 993, provjeru sertifikata/hostname-a,
  read-only `EXAMINE INBOX`, broj poruka i zatvaranje veze. Test konekcije
  i dalje ne preuzima sadržaj. Pregled mailova učitava po 25 zaglavlja, detalj
  poruke kao običan tekst i omogućava ručno preuzimanje priloga.
- Čitanje koristi BODY.PEEK i UID/UIDVALIDITY; ne mijenja oznake. HTML se ne
  renderuje, nema spoljnih slika, poruke se ne čuvaju u bazi niti uvoze u izvode.
  Ograničenje poruke je 10 MB, prikaza teksta 200.000 znakova. Pregled ima rok
  30 sekundi i do tri paralelne veze po procesu; prilozi se šalju kao download
  uz no-store/nosniff. Audit čitanja/preuzimanja ne sadrži sadržaj ni naslove.
- Parametri su u IMAP varijablama `.env`; `.env.example` ima samo primjere.
  Lozinka se ne prikazuje ni auditira. Audit bilježi samo ishod testa.
- Ukupan test ima rok 25 sekundi, bez automatskih ponovnih prijava; paralelni
  pokušaji i narednih 15 sekundi blokirani su u okviru Node procesa.
- `npm run imap:check` pokreće lokalni test istog backend klijenta.
  Stvarni TLS handshake je potvrđen (TLS 1.3); prijava je uspješna i
  read-only INBOX je vratio 2.459 poruka. `npm run test:imap` prolazi 22/22,
  TypeScript je čist, lint nema grešaka (četiri ranija upozorenja). U browseru
  su potvrđeni spisak, detalj i očuvana oznaka nepročitane poruke.

## Opšti virmani — 2026-09-23

- Dashboard podmeni ima novu rutu `/agencija/virmani` za platne naloge koji
  nijesu vezani za obračun plata. Aktivna firma automatski daje nalogodavca,
  mjesto i glavni aktivni bankovni račun; sva polja ostaju izmjenjiva.
- Virmani se čuvaju kao nacrti, istorija odštampanih naloga ili višekratni
  šabloni. Moguće je označiti i zajedno štampati više naloga, po tri na A4,
  koristeći isti provjereni raspored i podešavanje margina kao kod plata.
- Modul ima zasebnu matricu prava `virmani` za pregled, unos, izmjenu, brisanje
  i izvoz. Sve serverske radnje ponovo provjeravaju agenciju, firmu, poslovnu
  godinu i pravo; mutacije se auditiraju. Modul ne knjiži promet i ne mijenja
  bankovne izvode.
- Lokalno je primijenjena migracija `20260923120000_opsti_virmani`, Prisma
  klijent je regenerisan, a trajno brisanje firme prošireno na novu tabelu.

## Email podešavanja agencije — 2026-09-21

- Admin-only ruta `/agencija/podesavanja/email` čuva jednu Reply-To adresu po
  agenciji. Agencijske SMTP/Gmail lozinke se ne čuvaju u aplikaciji.
- Sve poruke koriste centralnog pošiljaoca `admin@summasummarum.me`; SMTP nalog
  okruženja mora biti ovlašćen da šalje sa te adrese. Pozivnice koje kreira
  admin agencije postavljaju sačuvanu adresu agencije u `Reply-To`, pa odgovor
  prima agencija.
- Ekran podržava probno slanje na sačuvanu Reply-To adresu. Izmjena i probno
  slanje su auditirani i backend je ograničen na administratora agencije.
- Migracija `20260921120000_agency_email_reply_to` dodaje podešavanje agenciji i
  lokalno je primijenjena.

## Izvještaji kupaca i dobavljača — 2026-09-18

- Podešavanje konta partnera premješteno je sa kontnog plana firme na admin-only
  rutu `/agencija/podesavanja/podrazumijevana-konta` i svedeno na četiri svrhe:
  kupci, ino kupci, dobavljači i ino dobavljači. Ova konta služe isključivo za
  izbor prometa u izvještajima i ne ulaze u šeme automatskog knjiženja.
- Centralne rute `/agencija/izvjestaji/kupci` i
  `/agencija/izvjestaji/dobavljaci` prikazuju otvoreni saldo iz `POSTED` naloga
  po podešenom domaćem ili ino kontu. Tabovi odvajaju domaće, ino i sve
  partnere, a filteri perioda i partnera su zajednički; svaki red vodi na
  postojeću karticu partnera.
- Podešavanja su dostupna samo adminu agencije, dok izvještaji ponovo provjeravaju
  `izvjestaji:view` i `nalozi:view`, aktivnu firmu, godinu i tenant scope. Nije
  mijenjana baza niti logika postojećih KIF/KUF i robnih šema knjiženja.

## XML završnog računa — 2026-09-03

- Dugme `XML izvoz` na pregledima obrazaca otvara `/agencija/zavrsni-racun/xml`.
  BS/BU/SA koriste trenutni obračun, sačuvane korekcije i uporedne kolone,
  zaokružene na cijele eure kao postojeći pregled; ovo nije izvoz arhive.
- Koristi se korisnikova XSD šema `FinansijskiIskazi` i eksplicitno AOP mapiranje
  uključujući 210a. Nepoznat, dupliran ili nedostajući AOP blokira izvoz.
  Tokovi gotovine, 3a, promjene kapitala i amortizacija imaju nulte iznose uz
  potvrdu korisnika; dodatne sekcije 1a/2a se ne uključuju.
- Zaglavlje se provjerava prije preuzimanja; lični podaci ne ulaze u URL/audit.
  Korisnik provjerava `MaticniBroj`. Datumi su ISO 8601; XSD ih definiše kao
  tekst pa prihvatanje i poslovna pravila treba potvrditi probnim portal uvozom.
- Backend provjerava view/export, scope i promjenu konteksta. Audit bilježi izvoz,
  ne podnošenje prijave. Nema izmjena baze ili novih migracija.
- `npm run test:financial-xml` prolazi 6/6, uključujući stvarnu XSD validaciju
  na Windowsu. TypeScript provjera prolazi; portal QA ostaje otvoren.

## Javni domen i interni redirecti — 2026-09-03

- Izbor firme/godine u agencijskom zaglavlju i izbor konteksta direktnog
  fiskalnog portala vraćaju relativni HTTP `Location`. Reverse proxy zato više
  ne može prebaciti browser na interni `localhost:3004`, čak ni kada je
  `request.url` sastavljen iz internog PM2/Nginx hosta.
- Javni URL-ovi u pozivnicama i obavještenjima prolaze kroz zajednički helper.
  Produkcija odbacuje loopback `APP_URL` i koristi
  `https://knjigovodstvo.summasummarum.me`; lokalni razvoj i dalje koristi
  `http://localhost:3000`.
- Statički pregled nije pronašao nijedan browser `href`, form action,
  `window.location`, `window.open` ili redirect koji vodi na localhost.
  Preostali localhost zapisi odnose se samo na lokalni razvoj i interni Fiscal
  API servis. Regresioni test `npm run test:internal-navigation` prolazi 3/3.

## Fiskalni klijent i agencija — 2026-08-20

- Platformski admin kod agencijskog klijenta bira postojeću firmu izabrane
  agencije i uključuje joj fiskalizaciju bez kreiranja duplikata firme.
- Dodavanje firme u agenciji globalno provjerava PIB. Ako PIB pripada direktnom
  fiskalnom klijentu, umjesto nove firme kreira se zahtjev za povezivanje koji
  odobrava platformski admin.
- Odobrenje zadržava isti `Firma.id`, Fiscal API vezu i fiskalnu istoriju te u
  jednoj transakciji prenosi firm-specific tenant scope ciljnoj agenciji.
- Migracija `20260820143000_fiscal_company_agency_transfer_requests` je lokalno
  primijenjena. Ograničeni klijentski dashboard sada prikazuje dugme
  **Fiskalizacija** samo kada backend potvrdi portalski kontekst, aktivnu firmu,
  poslovnu godinu i eksplicitna prava; dugme otvara isti `/portal`.

## Handoff za novi chat — 2026-08-31

- Glavna grana je `main`. Posljednji udaljeni commit prije objedinjavanja ove
  serije bio je `2f330e9` (`feat: add direct fiscal client portal`). Serija od
  23–31.08.2026. obuhvata pojedinačni period/sate radnika, sklopivi agencijski
  meni, operativni dashboard, lager i karticu artikla, centralne izvještaje,
  štampe bruto bilansa i kartice konta te kontrole završnog računa.
- U ovoj seriji nije mijenjana Prisma šema i nije dodata nova migracija baze.
  Planer je usklađen kroz CSV izvore i regenerisani Excel dokument.
- Produkcijski sajt i veza sa Fiscal API-jem posljednji put su eksplicitno
  provjereni dok je server bio na commitu `38f44d9`: sajt je vraćao HTTP 200,
  Fiscal API `health` je bio zdrav, autentifikovani poziv prema listi firmi je
  vraćao HTTP 200, a PM2 proces je bio online na portu 3004. Deploy objedinjene
  serije i svih novijih migracija nije provjeravan u ovoj sesiji.
- SMTP slanje pozivnica je podešeno i radi lokalno i na produkciji. SMTP tajne
  ostaju isključivo u lokalnim/serverskim environment varijablama i ne smiju se
  prepisivati u dokumentaciju ili git.
- Postoje četiri poslovna tipa pristupa: platformski `admin`, administrator
  agencije, radnik agencije i klijent firme. Admin agencije kreira standardne
  klijentske korisnike svojih firmi. Platformski admin može kreirati i direktnog
  fiskalnog klijenta bez knjigovodstvene agencije, u skrivenom sistemskom
  tenantu.
- Za direktnog fiskalnog klijenta postoje firma, poslovna godina, pozivnica/login,
  dodjela samo njegove firme, fiskalni profil i zaseban portal. Implementirana je
  detaljna specifikacija
  [`zadaci/fiskalizacija/DIRECT_FISCAL_CLIENT_PORTAL_SPEC.md`](zadaci/fiskalizacija/DIRECT_FISCAL_CLIENT_PORTAL_SPEC.md):
  prva verzija obuhvata i POS i klasične bezgotovinske fakture, jedinstveni
  pregled fiskalnih računa, izvještaje, artikle, kupce i dozvoljena podešavanja.
  Portal obuhvata dashboard, POS, OFFICE fakture, račune, izvještaje, artikle,
  cijene, kupce i operativna podešavanja. Fiskalna konfiguracija ostaje
  isključivo platformskom adminu.

Operativna podešavanja direktnog portala čuvaju kontakt za dokumente, glavni
bankovni račun, podrazumijevanu kasu, njen magacin i način plaćanja, rok OFFICE
fakture, 58/80 mm format, automatsko otvaranje štampe, obaveznost smjene i
pravilo negativnog lagera. Fiskalni identitet je samo za pregled. Testni početni
depozit dostupan je po kasi; produkcija je bezbjedno blokirana dok Fiscal API ne
objavi produkcijsku rutu. Responsive QA na 390/375 px potvrđuje donju navigaciju
i odsustvo horizontalnog overflow-a na glavnim stranicama, uključujući Artikle,
Kupce i Podešavanja.

Kontrolisano trajno brisanje testne firme sada obuhvata i sve lokalne fiskalne
i POS podatke, uključujući račune, njihove podređene zapise, kase, smjene,
zbirne obrade i lokalnu Fiscal API vezu. Podaci već poslati u zasebni Fiscal API
ili Poresku upravu ostaju sačuvani. Provjera `npm run db:check-company-purge`
potvrđuje pokrivenost svih tabela sa direktnim `firma_id`; podređene FK tabele
bez `firma_id` i redosljed brisanja obavezno se ručno provjeravaju pri svakoj
promjeni šeme.

## POS / Kasa — prva funkcionalna faza

Dodana je mobile-first POS osnova pod `/agencija/pos`. Telefon je primarni UX:
artikli su u dodirnom gridu, kategorije se pomjeraju horizontalno, korpa se
otvara kao donji panel, a dugme sa brojem stavki i ukupnim iznosom ostaje
fiksirano pri dnu. Desktop koristi isti tok sa stalnom korpom desno.

POS ponovo koristi `FiskalniIzlazniRacun`, njegove stavke, artikle, cijene, PDV
stope i postojeći serverski Fiscal API klijent. Migracija
`20260808160000_pos_mvp_foundation` dodaje prodajni kanal, tip dokumenta, vrijeme
izdavanja, POS kase, podešavanje firme, plaćanja i istoriju fiskalnih pokušaja.
Numeracija se dodjeljuje pod PostgreSQL advisory lockom, a svaki račun dobija
jedinstven idempotency ključ.

Podešavanja `/agencija/pos/podesavanja` povezuju `KASA-1` sa aktivnim objektom,
ENU-om i operaterom iz Test ili Production Fiscal API okruženja. Server ponovo
čita artikle/cijene i prije API poziva trajno čuva račun, plaćanje i pokušaj.
Uspjeh čuva zvanični broj, IKOF, JIKR, QR i poresku rekapitulaciju; greška
ostavlja račun i pokušaj sa kompletnim statusom.

POS podešavanja sada u Test okruženju prijavljuju početni gotovinski depozit
za konkretnu kasu preko postojećeg Fiscal API toka. Dozvoljen je i iznos 0,00
EUR za praznu kasu. Lokalno se čuvaju iznos, okruženje, vrijeme, FCDC i
correlation ID, uz backend provjeru prava/scope-a i audit. Testna ruta se ne
koristi za produkciju.

Pregled `/agencija/pos/racuni` prikazuje vrijeme, kasu, plaćanje, iznos i
fiskalni status uz postojeću štampu. Modul `pos` dodat je matrici prava.
Klijentska uloga ostaje read-only u drugim modulima, ali može dobiti eksplicitna
POS prava i tada iz klijentskog ulaza prelazi u POS-only navigaciju.

POS korpa uvijek nudi pretragu i brzo kreiranje kupca. Kupac je opcioni kod
gotovine i kartice, a obavezan kod virmana; izabrani kupac, PIB i adresa ulaze
u račun, Fiscal API i snapshot za štampu. Virmanski POS račun dobija rok
plaćanja sedam dana. Pregled fiskalnih računa ima kontrolisani retry samo za
`FiscalizationFailed`: koristi isti lokalni dokument i poslovni broj, dok svaki
novi pokušaj dobija novi Fiscal API nacrt, vrijeme izdavanja, idempotency ključ,
audit i zapis pokušaja.

POS roba koja prati zalihe sada se pri naplati atomarno razdužuje iz magacina
kase po postojećoj prosječnoj nabavnoj cijeni. Promet tipa `POS_SALE` čuva
artikle, količine, prodajnu i nabavnu vrijednost te stanje poslije prodaje, pa
je osnova za izvještaje prodaje po artiklima sačuvana i kada je minus dozvoljen.
Usluge se ne razdužuju. Pravilo negativnog lagera nasljeđuje firmu ili se u POS
podešavanjima posebno dozvoljava/blokira za magacin kase. Ako je minus blokiran,
nedovoljna količina zaustavlja naplatu prije kreiranja i fiskalizacije računa.
Svaka POS kasa sada ima vidljiv izbor magacina u POS podešavanjima; osvježavanje
Fiscal API veze više ne mijenja taj izbor. Roba koja prati zalihe zahtijeva
povezan magacin, dok usluge i artikli bez praćenja zaliha mogu raditi bez njega.
Jedinstvena veza prometa sa stavkom računa sprječava duplo razduženje pri retry-u.

Magacin sada određuje i režim prodajne cijene. Maloprodajni magacin koristi
maloprodajnu cijenu sa PDV-om kao konačnu vrijednost i iz nje računa osnovicu i
PDV unazad; veleprodajni magacin koristi veleprodajnu cijenu bez PDV-a i na nju
dodaje PDV. POS nije ograničen na jedan režim niti ga određuje način plaćanja.
Kasa prikazuje artikle i cijene svog magacina, a promjena kase prazni korpu da se
ne pomiješaju režimi. Postojeći magacini su migracijom ostali maloprodajni.

POS virman se nakon uspješne fiskalizacije pojedinačno priprema za postojeći KIF
i dobija `DRAFT` nalog po istoj šemi kao obična izlazna faktura. Ako su godina,
PDV period, vrsta naloga ili konta prepreka, fiskalizacija ostaje važeća, račun
dobija status `ACCOUNTING_PENDING` i može se bez dupliranja nastaviti akcijom
„Završi knjiženje“. Gotovina i kartica ne ulaze pojedinačno u KIF, već ostaju
`WAITING_PAZAR` za budući dnevni ili mjesečni zbirni pazar. Migracija
`20260808210000_pos_payment_accounting_flow` uskladila je i ranije POS račune.
Integracija se eksplicitno uključuje u POS podešavanjima; pri uključivanju se i
raniji nevezani POS računi bez KIF zapisa razvrstavaju po načinu plaćanja.
POS dokumenti su odvojeni od kancelarijskog ekrana izlaznih faktura i njegovih
serverskih akcija: gotovina/kartica se ne mogu pojedinačno završavati, a POS
virman se nastavlja isključivo iz pregleda fiskalnih računa.
KIF knjiženje razlikuje naloge pojedinačno knjiženih fiskalnih faktura od naloga
same mjesečne KIF knjige. Ručni KIF redovi i zbirni pazar ulaze u KIF nalog, dok
se već knjiženi fiskalni redovi ne knjiže ponovo niti određuju taj nalog.

Zbirna POS obrada gotovine i kartica završena je na `/agencija/pos/obrada`.
Podešava se dnevni ili mjesečni period, a obrada obuhvata samo uspješno
fiskalizovane račune koji još nisu u batchu. Jedna obrada kreira zbirni `PAZAR`
u odgovarajućem otvorenom KIF-u, trajno pamti pripadajuće račune i prati status
računovodstvenog batcha do KIF naloga i njegovog knjiženja. Preklapanje perioda,
dupli obuhvat, zaključana godina, zatvoren/nepostojeći KIF i nepodudaranje načina
naplate sa bruto iznosom blokiraju obradu. Automatski POS KIF zapis nije moguće
ručno mijenjati ili brisati. POS virmani ostaju pojedinačni KIF tok.

Potpuni POS storno je završen i agencijski POS i direktni portal koriste isti
serverski servis: kreira povezani negativni fiskalni dokument, čuva original,
vraća robu na lager i koriguje KIF/PDV. Virman koristi obrnuto pojedinačno
knjiženje, a gotovina i kartica naredni inkrementalni zbirni pazar istog perioda
kada dokument vodi agencija; direktni `FISCAL_ONLY` portal ne kreira KIF ni
nalog. Portal dozvoljava storno samo fiskalizovanog POS računa bez postojeće
korekcije, uz pravo, otvorenu godinu, razlog i kritičnu potvrdu. Djelimični
povrat se ne simulira jer ga Fiscal API još ne
podržava. POS sada ima izvještaj prometa po periodu i kasi sa neto prikazom
prodaje i storna, načinima plaćanja, PDV rekapitulacijom i prodajom po artiklima,
kao i zasebnu štampu izvještaja. Fiskalni POS račun ima browser štampu za
58/80 mm termalni papir, uz QR, IKOF/JIKR, kupca, plaćanja i vezu originala sa
stornom; postojeća A4 faktura ostaje dostupna.

Opcione POS smjene završene su na `/agencija/pos/smjene`. Radnik otvara smjenu
za konkretnu kasu i evidentira operativnu gotovinu koju je preuzeo. Pri predaji
kase pravi se nepromjenjiv presjek od otvaranja do tog trenutka: broj računa,
gotovina, kartice, virmani, ostala plaćanja, ukupan promet i očekivana gotovina
u kasi. Storna ulaze kao negativni dokumenti. Jedna kasa može imati samo jednu
otvorenu smjenu, dok novi radnik nakon presjeka otvara novu. Presjek smjene ne
mijenja dnevni ili mjesečni KIF zbir. Direktni portal auditira otvaranje A4 i
58/80 mm štampe. Reprint audit agencijskog POS-a i lokalni POS Agent još nijesu
završeni.

## Fiskalna integracija — administracija, izdavanje i direktni portal rade

Summa Fiscal API je 02.08.2026. postavljen na produkcijski server i dostupan je
isključivo preko HTTPS-a na `https://fiscal.summasummarum.me`. Javni
`GET /health` vraća `Healthy`; početna ruta `/` očekivano vraća `404` jer domen
trenutno objavljuje backend API, a ne korisnički web interfejs. API, Worker i
backup rade u Dockeru, PostgreSQL 16 je na host serveru, podaci i šifrovani
sertifikat su trajni i van Docker image-a, a backup/restore je provjeren.

Platformska administracija sada ima prvu funkcionalnu fazu pod
`/admin/fiskalizacija`: pregled svih lokalnih firmi, povezivanje sa Fiscal API
firmom, unos poslovnih jedinica, ENU uređaja i operatera, bezbjedno neposredno
prosljeđivanje PFX/P12 sertifikata u Fiscal API vault, aktivaciju sertifikata,
readiness provjeru, kontrolisanu potvrdu testnog računa, produkcionu aktivaciju,
povratak u test, registraciju produkcionog ENU-a, fiskalni audit, upozorenja o
isteku sertifikata i globalnu suspenziju/reaktivaciju firme. Kritične operacije
zahtijevaju tačan kontrolni tekst vezan za PIB, račun ili internu ENU oznaku.
Lokalna veza i poslovni status čuvaju se u `fiscal_company_links`; sertifikat i
lozinka se ne čuvaju u ovom projektu. Izdavanje i fiskalizacija izlaznih faktura,
POS prodaja, retry neuspjele fiskalizacije, potpuni storno, izvještaji i štampa
jesu implementirani. Direktni fiskalni klijent ima zaseban portal sa sopstvenim
kontekstom i `FISCAL_ONLY` tokom. Standardni klijentski prostor je i dalje
ograničen, ali uslovno dugme **Fiskalizacija** već otvara isti portal za
ovlašćenog klijenta firme agencije.

Detalj fiskalne firme sada ima kompletnu formu produkcionog profila: kod
proizvođača, naziv/verziju i produkcione kodove softvera i održavaoca,
sertifikacionu potvrdu, produkcionu poslovnu jedinicu i operatera. Čuvanje
profila ne mijenja aktivno testno okruženje. Za kontrolni test postoji namjensko
dugme koje kreira bezgotovinsku testnu uslugu bruto vrijednosti 1,00 EUR preko
aktivne testne jedinice sa odgovarajućim ENU-om i aktivnim operaterom, fiskalizuje je sa stabilnim
idempotency ključem i automatski potvrđuje test samo nakon statusa `Fiscalized`
i dobijenog JIKR-a. Dugme se ne prikazuje kao spremno kada readiness nije prošao
ili test više nije potreban. Ako EFI odbije kontrolni račun, detalj firme
prikazuje razlog, kod ako postoji i Correlation ID. Osvježavanje spremnosti
uzima u obzir potvrđeni test ili aktivnu produkciju pri prikazu i čuvanju
statusa.

Prije aktivacije produkcije platformski admin može povezati ENU koji je već
registrovan u produkcionom SEP-u. Unosi kod i internu oznaku, a aplikacija
vezuje uređaj za jedinicu iz produkcionog profila. Ranije unesen neaktivan
zapis za isti uređaj prevezuje se i aktivira. Novi ENU se i dalje može
registrovati zasebnom akcijom.

Detalj fiskalne firme se otvara kao vodič sa jedanaest koraka i uputstvima za SEP.
Prvi korak uzima PFX/P12 klijenta i lozinku za direktnu prijavu „Nastavi kao
korisnik“ u testni i produkcioni SEP. PIB se ne šalje pri prijavi. Aplikacija
interno provjerava da SEP vrati PIB izabrane firme. Preuzima dostupni identitet,
poslovne jedinice, operatere, ENU i podatke o povezanom softveru
Summa Fiscal. Prijedlozi su odvojeni po okruženju i privremeni u kartici
preglednika. Admin bira, provjerava i čuva vrijednosti kroz postojeće korake;
nedostupna polja mogu se unijeti ručno. Ako admin označi čuvanje za potpisivanje
i produkcioni SEP potvrdi firmu, isti PFX/P12 i lozinka šalju se u šifrovani
trezor Fiscal API-ja, a sertifikat se posebno aktivira u vodiču. Za novu firmu
kojoj je uključena fiskalizacija ova opcija kreira početni testni profil ako još
nema povezan profil. Ako admin ne označi tu opciju, fajl i lozinka služe samo za
prijavu i ne čuvaju se. Drugi sertifikat za potpisivanje može se dodati zasebno.
Kodovi softvera Summa Fiscal za nove profile unaprijed su popunjeni odvojeno
za test (0.1.0) i produkciju (1.0.1). Sačuvane vrijednosti zadržavaju se, a
dugme za popunjavanje iz SEP-a prenosi podatke firme bez izmjene kodova softvera.
Za postojeći profil nastavlja od prvog koraka koji još nije završen, prema
sačuvanim podacima iz Fiscal API-ja. Produkcioni koraci traže potvrđen test sa
JIKR-om, a aktivacija traži kompletan produkcioni profil i aktivan ENU te
jedinice. „Sva podešavanja” otvara direktan pristup održavanju, upozorenjima i
auditu. Vodič za firmu koja je već u produkciji prikazuje završno stanje.

Lokalni razvojni sajt je povezan sa lokalnim Fiscal API-jem na
`127.0.0.1:5127` preko posebnog API klijenta čiji je jednokratni ključ smješten
isključivo u Git-ignorisanom `.env.local`. Lokalna firma PIB `02825767` povezana
je sa postojećim fiskalnim profilom; autentifikacija, čitanje firme i readiness
provjera su potvrđeni bez slanja fiskalnog računa ili PU operacije.
Serverski klijent ovog centralnog admin panela ima `platform:admin` i konkretne
invoice dozvole, pa može pokrenuti testnu fiskalizaciju za svaku sadašnju i
buduću fiskalnu firmu bez pojedinačnog dopisivanja njenog ID-a na API klijenta.
Obični API klijenti ostaju ograničeni na eksplicitno dodijeljene firme.

Admin pregled `/admin/fiskalizacija/racuni` čita račune svih firmi preko
zasebnog globalnog ključa za čitanje. Backend provjerava ulogu `admin`.
Podešavaju se samo serverske varijable `FISCAL_API_READ_CLIENT_ID` i
`FISCAL_API_READ_KEY`; bez njih pregled ne koristi postojeći ključ za fiskalizaciju.

Lokalno su dodati detalji računa (stavke, PDV, plaćanja, IKOF/JIKR i zvanični QR),
izvještaj **Promet i PDV** sa dokumentima iza svakog zbira i ekran **Istorija i
greške**. Izvještaji odvajaju prodaju, korekcije, avanse i informativne dokumente.
Dijagnostika razdvaja odgovor PU od lokalnog čuvanja i prikazuje samo API
zahtjeve pripisane firmama. Nema upisa, slanja PU ili direktnog čitanja fiskalne baze.

Platformski admin ima zaseban ekran `/admin/fiskalizacija/korisnici` za unos
novog fiskalnog klijenta, gdje fiskalni klijent znači firma. Admin bira agenciju
koja vodi firmu, unosi osnovne podatke i PIB, a sistem kreira firmu, tekuću
poslovnu godinu i lokalni fiskalni profil u statusu `NOT_CONFIGURED`. Opcionalno
se u istom toku otvara pristup vlasniku firme sa pravima samo nad tom firmom i
šalje sedmodnevna e-mail pozivnica.
Fiskalni klijent može biti klijent postojeće knjigovodstvene agencije ili
direktan klijent bez agencije. Direktni klijenti se u pozadini drže u jednom
označenom sistemskom tenant kontejneru radi izolacije podataka; taj kontejner je
skriven iz administrativnih lista i izbora stvarnih knjigovodstvenih agencija.
Ovo je samo sigurna osnova pristupa: direktni klijent još nema svoju prilagođenu
početnu stranicu. Ne treba ga miješati sa standardnim klijentskim korisnikom
kojeg administrator agencije otvara za firmu koju ta agencija vodi.
Dokumentacioni ugovor za integraciju nalazi se u `zadaci/fiskalizacija/`.
Implementacija mora koristiti serverski Fiscal API klijent; sistemski API ključ
ne smije dospjeti u browser. Postojeća prijava, prava i scope po agenciji/firmi
moraju se provjeravati na backendu. Nijedan produkcioni račun ne smije biti
poslat bez pregleda nacrta i jasne potvrde ovlašćenog korisnika.

Administracija fiskalne platforme pokriva izmjenu i status poslovnih jedinica,
ENU uređaja i operatera, detalje i deaktivaciju sertifikata, kontrolisanu izmjenu
fiskalnog identiteta, centralni pregled readiness problema i isteka sertifikata,
audit sa filterima/paginacijom te upravljanje odvojenim API aplikacijama.
Jednokratni API ključ prikazuje se samo poslije eksplicitnog kreiranja ili
rotacije i ne čuva se u URL-u ni bazi sajta; aktivni klijent ovog sajta zaštićen
je od samodeaktivacije i samostalne rotacije.

## Završeno / core funkcionalno

### Navigacija
- Fiksni lijevi meni i gornji podmeniji po modulu. Agencijski meni se na
  desktopu sklapa na ikonice i pamti izbor u pregledniku; na telefonu se otvara
  kao bočni panel preko sadržaja i zatvara klikom van menija ili tipkom Escape.
- Globalna traka: agencija, firma, godina, korisnik.
- Glavna sekcija `Računi` sa KIF/KUF podmenijem.

### Dashboard agencije
- Početni dashboard više ne prikazuje audit log. Za aktivnu firmu i poslovnu
  godinu prikazuje broj i najnovije nacrte naloga, završene kalkulacije koje
  čekaju prenos u KUF i završene izlazne račune koji čekaju prenos u KIF.
- Svaka stavka vodi direktno na izvorni nalog, kalkulaciju ili račun. Upiti su
  ograničeni aktivnom agencijom/firmom/godinom i pravima korisnika.

### Modul 1 — Korisnici, agencije, prava
- Autentifikacija, admin/agencijski korisnici.
- Pregled i kreiranje radnika/klijenata; dodjela firmi korisnicima.
- `KorisnikPravo` matrica po firmi, modulu i akciji jedini je izvor operativnih
  dozvola. Stara zbirna polja `moze_da_*` uklonjena su iz `korisnik_firma`, koji
  ostaje samo veza korisnika sa firmom i nosilac vrste/glavnog radnika/važenja.
  Backfill čuva stare dozvole samo za dodjele na kojima matrica nikad nije bila
  podešena; postojeća matrica uvijek ima prednost.
- `Pregled` u matrici određuje prikaz glavnog modula za aktivnu firmu. KIF/KUF se
  vidi sa pregledom ulaznih ili izlaznih računa. Radniku ostaju Dashboard i
  izbor dodijeljene firme u gornjoj traci, dok su Firme, Korisnici i prava i
  Podešavanja u glavnom meniju dostupni samo adminu agencije.
- Podešavanja unutar poslovnih modula KIF/KUF, PDV, Robno, POS, Izvodi, Plate i
  Završni račun takođe su dostupna samo adminu agencije. Radniku se te kartice
  ne prikazuju, a njihove stranice i server actions imaju obaveznu backend
  provjeru uloge; operativne akcije modula i dalje određuje matrica prava.
- Matrica podržava pregled, unos, izmjenu, brisanje, knjiženje, storniranje,
  izvoz i administraciju. Nalozi provjeravaju relevantno pravo i na backendu za
  kreiranje, izmjenu nacrta, knjiženje, vraćanje i brisanje, a UI skriva
  nedozvoljene akcije. Audit osnova postoji.
- Dodatni sigurnosni audit operativnih ruta proširio je backend provjere na
  KIF/KUF ekrane i import, izvode, plate, POS obradu/storno, robne izlazne
  račune, centralne izvještaje, pomoćne API rute i sve poslovne print stranice.
  Direktna print ruta sada traži i `view` i `export`, a pravila knjiženja izvoda
  traže `izvodi:manage`. Podmeni KIF/KUF prati odvojena prava za ulazne i izlazne
  račune, pa skriveni modul nije dostupan ni ručnim unosom URL-a.
- Postojeća dashboard ruta `/agencija/aktivnosti` implementirana je kao
  admin-only statistika rada. Čita `aktivnost_dogadjaji`, podržava period,
  radnika, firmu, modul i akciju, prikazuje zbir po vrstama rada i firmama,
  učinak po radniku, dnevni trend, module i posljednjih 100 događaja. Admin
  agencije se uključuje u statistiku jer se i njegov operativni rad evidentira.

### Modul 2 — Firme, poslovne godine, kontni plan, partneri
- Lista i dodavanje firmi, IRMS pretraga; aktivna firma/godina.
- IRMS pretraga ima opcioni Chrome/Edge pomoćnik u
  `browser-extensions/irms-helper`. Nakon korisnikovog klika ekstenzija otvara
  javni IRMS portal, unosi PIB, čita regularno prikazan rezultat, vraća podatke
  u formu firme ili partnera i zatvara pomoćni tab. Ne čuva podatke niti
  zaobilazi reCAPTCHA. Bez instalirane ekstenzije ostaje postojeći serverski
  pokušaj i ručni unos.
- Poslovne godine, bankovni računi, ugovor/cijena.
- Globalni kontni plan + firmi specifičan override, sa pretragom po šifri/nazivu
  na kontnom planu firme.
- Globalni kontni plan je usklađen sa `zadaci/kontni plan.xlsx`: aktivna su
  1.533 konta, puni nazivi dolaze iz kolone `NAZIV`, oznaka `AK` zahtijeva
  analitiku, a `D` korišćenje radne jedinice. Konta uklonjena iz izvora se
  deaktiviraju umjesto fizičkog brisanja, radi očuvanja istorijskih knjiženja.
- Centralni/globalni partneri + agencijski/firmski; ~64k globalnih importovano.
- Polja za izbor partnera u KIF/KUF, izvodima i stavkama naloga podržavaju brzi
  unos novog partnera kroz modal bez napuštanja ekrana.
- PIB partnera je unique samo u okviru agencije (scope).
- Polja partnera/firme: pravna forma, šifra djelatnosti, datum registracije.
- Firma ima evidenciju odgovornih lica (`firma_odgovorna_lica`) sa ulogom,
  JMBG-om, kontaktima, statusom i soft delete poljima. Unos i detalj firme sada
  uređuju primarnog izvršnog direktora i njegov JMBG; IRMS pretraga popunjava
  ime direktora kada javni registar vrati odgovarajuću ulogu.
- Admin agencije može sa detalja trajno obrisati testnu firmu tek poslije unosa
  potpuno istog punog naziva. Jedna backend transakcija briše samo podatke te
  firme kroz naloge, KIF/KUF, PDV, izvode, plate/M-4, poslovne godine, konta,
  banke, ugovore, firmine partnere, korisničke veze i podešavanja; zajednički
  korisnici i globalni/agencijski šifarnici ostaju. Brisanje ostavlja agencijski
  audit zapis i čisti aktivni kontekst ako je obrisana izabrana firma.
- Komitent može biti označen kao ino (`is_foreign`), sa državom i inostranim
  poreskim brojem.

### Modul 3 — Nalozi za knjiženje
- Vrste naloga, numeracija, nacrt i proknjižen status.
- Upravljanje vrstama naloga dostupno je i kroz centralna Podešavanja; oba ulaza
  koriste isti ekran, podatke, administratorsku zaštitu i server action.
- Proknjiženi nalog se sa detalja može samo vratiti u nacrt; direktno brisanje
  je uklonjeno. U pregledu nacrta postoje brze akcije `Proknjiži` i `Izbriši`;
  brisanje nacrta je fizičko i oslobađa broj naloga.
- Ručni unos sa tabelarnim stavkama, Enter navigacija, dinamički redovi.
- Validacija: konto, iznos, analitički konto mora imati partnera.
- Na ručnom nalogu i izmjeni nacrta dupli klik na “Broj dok.” otvara modal
  otvorenih stavki za izabrani konto/partner iz proknjiženih naloga; izbor
  fakture popunjava broj, datume i iznos na odgovarajućoj strani.
- F10 popunjava razliku na aktivnom redu; F9 proknjižava.
- Bruto bilans (filteri, početno stanje, subtotali, ukupno); klik na konto vodi
  na analitičku karticu. Print bruto bilansa i naloga je bez menija. Bruto
  bilans ima zasebnu tabelu od osam kolona sa stabilnim širinama, neprelomivim
  iznosima i A4 landscape štampom; više ne koristi sedmokolonski stil Bilansa
  stanja koji je sabijao posljednju kolonu.
- Stranica `Nalozi / Početno stanje` automatski priprema jedan numerisan
  `DRAFT` nalog iz krajnjih salda `POSTED` naloga prethodne poslovne godine.
  Prenose se samo konta klasa 0–4, zbirno po kontu i partneru; klase 5 i 6 se
  ne prenose i njihov nezatvoren saldo prikazuje upozorenje. Kreiranje je
  blokirano za zaključanu ciljnu godinu, neizbalansirane klase 0–4, nedostajuću
  prethodnu godinu ili već postojeći aktivni nalog početnog stanja.
- Stranica Kupci / dobavljači prikazuje zbirno otvoreni saldo po partnerima
  za izabrani konto sa obaveznom partner analitikom iz proknjiženih naloga, sa
  linkom na analitičku karticu partnera. Dugme „Štampaj pregled” prenosi konto
  i datume na čistu A4 pejzažnu štampu sa partnerima, prometom, otvorenim saldima
  i zbirovima. Zajednički izvor računa u centima; štampa provjerava i pravo izvoza.
- Pretraga partnera u nalozima i analitičkim karticama je **async** (ne učitava
  svih ~64k); `pg_trgm` GIN indeks na `komitenti.naziv` + btree na `pib`/`scope`.
- Ruta `/agencija/nalozi/analiticke-kartice` koristi isti master-detail prikaz
  kartice konta kao centralni izvještaj: pretraživ spisak konta lijevo, filtere,
  promet i štampu izabranog konta desno.
- Poslovne jedinice su firm-specific šifarnik pod
  `/agencija/podesavanja/poslovne-jedinice`, sa šifrom, nazivom, tipom,
  lokacijom, statusom i auditom. Ručni nalog, KIF/KUF račun, izvod i obračun
  plate mogu izabrati jedinicu, dok kalkulacija, izlazna faktura i POS račun
  nasljeđuju jedinicu iz magacina. Jedinica se čuva i na stavci naloga, pa jedan
  zbirni KIF/KUF nalog može sadržati više jedinica bez gubitka analitike. Bruto
  bilans i kartice konta/partnera filtriraju `POSTED` promet po jedinici ili bez
  jedinice; štampe prenose isti filter. Izvještaj `Rezultat po poslovnim
  jedinicama` poredi prihode klase 6, troškove klase 5 i rezultat. Izbor
  poslovne jedinice se na ekranima za unos ne prikazuje firmi koja nema nijednu
  aktivnu jedinicu; postojeći istorijski podaci i izvještaji ostaju dostupni.

### Modul 4 — Robno knjigovodstvo
- Stanje usklađeno sa kodom 2026-10-22. Uvozna kalkulacija,
  zaseban povrat kupca, zaseban pregled razduženja lagera i kontrole zaliha još
  su placeholder stranice. Razduženje kroz izlazne fakture/POS i potpuni storno
  računa sa povratom robe postoje; to ne znači da postoji samostalan dokument
  povrata kupca. Ručna korekcija raspodjele zavisnih troškova nije implementirana.
- Domaći povrat dobavljaču je implementiran na `/agencija/robno/povrat-dobavljacu`:
  lista/pretraga, nacrt, izmjena zaglavlja/stavki, soft delete nacrta i HTML/CSS
  štampa. Pozitivne količine predstavljaju izlaz robe. Opcione veze na izvornu
  kalkulaciju, KUF račun i konkretnu stavku provjeravaju dobavljača, firmu,
  magacin i datume; izvor može biti iz prethodne godine. Ukupni proknjiženi
  povrati povezane stavke ne mogu preći izvornu količinu.
- Knjiženje povrata u jednoj Serializable transakciji razdužuje lager po
  prosječnoj nabavnoj cijeni (uz cijenu odobrenja kao rezervu kada prosjeka nema),
  čuva MP vrijednost/RUC/ukalkulisani PDV, kreira izbalansiran `POSTED` nalog
  `SUPPLIER_RETURN` i negativan KUF zapis sa poreskim stavkama i
  `SOURCE_DOCUMENT` režimom. KUF knjiga istog mjeseca bira se prije knjiženja;
  nema ponovnog knjiženja kroz KUF šemu. Firma van PDV-a ne ispravlja odbitni
  PDV; puni iznos odobrenja poredi se sa nabavnom vrijednošću.
- Šema u Robno → Podešavanja pokriva dobavljača, robu, ulazni PDV, RUC,
  ukalkulisani PDV i razliku odobrenja/lagera (trošak klase 5 ili prihod klase 6).
  Nedostajuća pravila nasljeđuju se iz template firme. Dobavljačka stavka ima
  partnera; konta i poslovna jedinica validiraju se prije potvrde. Proknjižen
  povrat i njegov nalog su zaključani za opšte izmjene, vraćanje u nacrt i
  pojedinačno brisanje. Poništavanje se radi iz povrata dobavljaču.
- Mutacije povrata ponovo provjeravaju aktivnog korisnika/agenciju/firmu,
  dodjelu, prava i godinu/PDV period pod zaključavanjem. Knjiženje zahtijeva
  `robno:post`, `nalozi:create+post` i `ulazni_racuni:create`, uz `robno:view`.
  Audit je u istoj transakciji; ponavljanje ne duplira promet ili KUF.
  Migracije `20261022120000_povrat_dobavljacu` i
  `20261022121000_povrat_kuf_integritet` primijenjene su lokalno; Prisma
  regenerisan i dev restartovan. Purge pokriva 83 direktne tabele; stavke bez
  firma_id brišu se kaskadno prije povezanih kalkulacija/KUF-a/artikala.
- QA povrata: obračunski testovi i DB rollback regresija pokrivaju MP/VP,
  PDV/van-PDV, razliku cijena, ograničenje izvorne količine, scope/prava,
  zaključavanja, idempotentnost, audit rollback, stvarni KUF/PDV obračun,
  template, server action, render detalja/štampe i purge testne firme.
  Inostrani povrat sa carinskom korekcijom je pokriven u grupi 10.
- Robni meni je grupisan na `Pregled`, `Šifarnici`, `Nabavku`, `Prodaju`,
  `Promet robe`, `Zalihe` i `Podešavanja`; izlazne fakture su samo pod Robnim,
  dok `Računi` ostaju KIF/KUF tok.
- Implementirana je prva robna osnova i migracija
  `20260726120000_robno_sifarnici`: `jedinice_mjere`, `grupe_artikala`,
  `artikli`, `cijene_artikala` i `magacini`, uz podrazumijevano pravilo
  negativnog lagera na firmi.
- Artikli i usluge su u istoj tabeli. Usluga automatski ne prati zalihe; šifra
  može biti ručna ili automatska, a šifra i uneseni barkod jedinstveni su unutar
  firme. Artikal ima opcionu grupu, jedinicu mjere, PDV stopu i informativnu
  posljednju nabavnu cijenu.
- Ekrani `Robno / Šifarnici`, `Artikli`, `Grupe artikala`, `Cijene` i `Magacini`
  imaju scope po agenciji/firmi, pretragu, unos, izmjenu i
  aktivaciju/deaktivaciju. Cijene za sada kroz UI podržavaju veleprodajni i
  maloprodajni tip, iznos sa ili bez PDV-a i period važenja. Pri kreiranju
  artikla mogu se odmah opciono unijeti veleprodajna cijena bez PDV-a i
  maloprodajna cijena sa PDV-om; artikal i početne cijene čuvaju se u istoj
  transakciji.
- Negativan lager podešava se podrazumijevano na firmi i opciono može biti
  naslijeđen, dozvoljen ili blokiran po magacinu. Pravilo se sprovodi pri
  izlaznim fakturama, POS prodaji i prenosu robe.
- Magacin može biti vezan za jednu poslovnu jedinicu, dok jedna poslovna
  jedinica može obuhvatiti više magacina. Domaća i MAPR kalkulacija automatski
  pamte jedinicu iz izabranog magacina; promjena magacina na nacrtu osvježava
  tu vezu, a nalog nastao završavanjem kalkulacije nasljeđuje istu jedinicu.
  Promjena veze na magacinu ne mijenja istorijske kalkulacije i naloge.
- Sve robne server akcije provjeravaju agenciju, firmu, dodjelu korisnika i
  `robno` pravo (`view/create/update/manage`) te upisuju audit log.
- Implementirana je domaća kalkulacija kroz migraciju
  `20260729120000_domace_kalkulacije`: zaglavlje, stavke, zavisni troškovi,
  stanje zaliha i promet zaliha. Nacrt ne utiče na lager; završavanje
  kalkulacije atomarno kreira nacrt naloga tipa `CALCULATION` i ulazni promet
  po artiklu/magacinu, a dokument prelazi u status `WAITING_KUF`.
- Obračun kalkulacije podržava količinu na tri decimale, jedinične cijene na
  četiri decimale, rabat, više PDV stopa po stavkama, obaveznu prodajnu cijenu
  sa PDV-om, automatski izračun marže/RUC-a, veleprodaju/maloprodaju,
  ukalkulisani PDV i firme van PDV sistema. Maloprodaja je podrazumijevani tip.
  Zbirni novčani iznosi računaju se u centima bez float aritmetike. Polja
  marže i RUC-a podržavaju i procente veće od 999,9999%, što je potrebno kod
  artikala sa veoma malom nabavnom i višom prodajnom cijenom.
- Tabela stavki je svedena na grupisane obračunske kolone, a novi artikal se
  može kreirati direktno iz kalkulacije uz obaveznu početnu maloprodajnu cijenu
  i automatski izbor novog artikla.
- Izbor artikla u kalkulaciji i povratu dobavljaču podržava kucanje šifre ili
  dijela naziva i izbor tastaturom/mišem, kao izbor konta. Brzi unos kalkulacije
  dodaje bez redirecta, prikazuje lokalnu poruku i osvježava zbirove/tabelu.
  Enter bira artikal i prelazi na količinu, fakturnu cijenu, rabat i prodajnu
  cijenu; posljednji Enter dodaje stavku, prazni unos i fokusira novu šifru bez
  skoka na vrh. Izmjena/brisanje vraćaju na tabelu.
- Zavisni troškovi (prevoz, špedicija, osiguranje, ostalo) automatski se
  raspoređuju po neto vrijednosti robe metodom najvećeg ostatka, tako da zbir
  raspodjele tačno odgovara unesenom iznosu. Njihove posebne dobavljačke
  fakture i dalje se evidentiraju zasebno u KUF-u.
- Knjiženje ažurira ponderisanu prosječnu nabavnu cijenu i posljednju nabavnu
  cijenu artikla, čuva kartični promet, a prodajnu cijenu iz kalkulacije upisuje
  u istoriju cijena po magacinu. Zaključana godina ili PDV period blokiraju
  završavanje.
- Završene kalkulacije se naknadno preuzimaju iz KUF knjige odgovarajućeg
  mjeseca. Preuzeti KUF zapis ulazi u KUF/PDV evidenciju, nosi status
  `Knjiženo kroz kalkulaciju`, vezan je za nalog kalkulacije i izričito je
  isključen iz redovnog KUF knjiženja i izmjene/brisanja. Standardni KUF nalog
  bira samo račune sa načinom knjiženja `KUF_RULES`.
- Kalkulacija više ne bira konto robe u zaglavlju. Posebna šema pod
  `Robno / Podešavanja` definiše D/P konta za robu, ulazni PDV, dobavljača,
  razliku u cijeni, ukalkulisani PDV i zavisne troškove. Knjiženje koristi tu
  firm-specific šemu i blokira nepotpun ili nebalansiran nalog.
- Šema kalkulacije podržava dinamičke redove po PDV stopama za sve namjene,
  uključujući odvojeni ulazni i ukalkulisani PDV. `GENERAL` pokriva samo stope
  bez posebnog pravila. Šema izlaznih faktura podržava prihode i izlazni PDV po
  stopama. Obje koriste migraciju `20261007140000_invoice_rate_posting_rules`.
  Robne šeme mogu dinamički naslijediti nedostajuća pravila iz template firme
  agencije; lokalna pravila imaju prednost. Raniji nalozi se ne mijenjaju.
- Ekrani `/agencija/robno/kalkulacije` i detalj kalkulacije imaju unos
  zaglavlja, brzi unos i tabelarnu izmjenu stavki, zavisne troškove, zbirne
  pokazatelje, soft delete nacrta i kontrolisano knjiženje. Brisanje završene
  kalkulacije zahtijeva razlog, potvrdu i dodatna prava za nalog/KUF, poništava
  lager i povlači povezane cijene; zasebni nalog i izvorni KUF zapis ostaju
  soft-deleted. Naknadni promet, plaćanja i druge zavisnosti blokiraju brisanje.
  HTML/CSS štampa je
  A4 landscape, sa širokom tabelom, PDV rekapitulacijom, vrijednosnim pregledom
  i potpisima.
- Nova kalkulacija može se pripremiti direktno iz fiskalnog MAPR linka. Server
  ponovo čita račun sa portala, prepoznaje dobavljača, popunjava zaglavlje i
  prikazuje sve stavke prije kreiranja dokumenta. Jedini aktivni magacin bira
  se automatski; kada ih ima više, korisnik bira magacin.
- MAPR pregled jasno razdvaja ranije povezane, predložene i nove artikle.
  Korisnik potvrđuje predlog ili bira postojeći artikal, a za novu šifru unosi
  samo potrebne podatke i obaveznu prodajnu cijenu. Novi artikli, njihove
  početne maloprodajne cijene, veze sa šiframa dobavljača i kalkulacija kreiraju
  se atomarno tek pri potvrdi. Sljedeći račun istog dobavljača koristi sačuvane
  veze. Neprepoznata MAPR jedinica može se jednom povezati sa internom jedinicom
  za sve stavke koje nose istu oznaku. Neto osnovica i ulazni PDV raspoređuju se
  po stavkama do centa tako da zbir ostaje identičan MAPR računu.
- Izlazne fakture imaju prvu bezbjednu fazu: pregled, otvaranje nacrta i
  tabelarni editor stavki pod `Robno / Prodaja`. Editor podržava robu i usluge,
  automatski povlači važeću cijenu iz šifarnika po prioritetu kupac, magacin,
  akcijska, maloprodajna i veleprodajna cijena, uzima PDV sa artikla, računa
  rabat/osnovicu/PDV/ukupno i prelazi Enterom kroz polja te automatski dodaje
  novi red. Sa same fakture može se otvoriti brzo dodavanje novog artikla ili
  usluge; zapis se čuva u šifarniku i odmah bira u praznom redu fakture. Nacrt
  ne utiče na lager, nalog, KIF niti Fiscal API.
- Faktura za firmu koja ne koristi Summa fiskalizaciju može se kontrolisano
  završiti: provjeravaju se godina, PDV period, konta, magacin i negativni lager,
  roba se razdužuje po prosječnoj nabavnoj cijeni i kreira se jedan nalog
  fakture. KIF zatim preuzima dokument kao `SOURCE_DOCUMENT` i ne knjiži ga
  ponovo. Za Summa režim dugme `Fiskalizuj` čita aktivno okruženje firme iz
  Fiscal API-ja, bira aktivnu poslovnu jedinicu, ENU i operatera, šalje račun u
  Test ili Production i trajno čuva zvanični broj, IKOF, JIKR i QR URL. Nakon
  uspjeha zaključava sadržaj računa i završava knjiženje; ako konta još nisu
  podešena, fiskalizovan račun ostaje bezbjedno zaključan uz posebno dugme
  `Završi knjiženje`. Uspješna fiskalizacija odmah čuva PDV rekapitulaciju i
  uklanja oznaku nacrta sa štampe; konačna fiskalna štampa ne zavisi od kasnijeg
  računovodstvenog knjiženja i ulaska u KIF.
- Izlazna faktura ima odvojenu dvojezičnu srpsko-englesku A4 portrait HTML/CSS
  štampu bez menija, sa izdavaocem, kupcem, datumima, stavkama, rekapitulacijom PDV-a, podacima za
  plaćanje, ukupnim iznosom i jasnim `NACRT` vodenim žigom. Nove fakture čuvaju
  snapshot izdavaoca i kupca. Kada Fiscal API vrati i lokalni račun sačuva
  `qr_code_data`, IKOF i JIKR, štampa generiše QR tačno iz tog zvaničnog URL-a;
  nefiskalizovan račun nikada ne dobija izmišljeni QR.
- Lager lista je implementirana nad `stanja_zaliha` za aktivnu firmu i poslovnu
  godinu. Dostupna je i pod `Robno / Zalihe` i u centralnim `Izvještajima`, uz
  zajedničku serversku komponentu, filtere po magacinu, grupi, artiklu i znaku
  stanja te zbir nabavne/maloprodajne vrijednosti, RUC-a i ukalkulisanog PDV-a.
- Izvještaj `Robno / Zalihe / Vrijednost zaliha` je implementiran nad trenutnim
  stanjem u `stanja_zaliha`. Podržava pretragu artikla i filtere po poslovnoj
  jedinici, magacinu, grupi i znaku stanja, prikazuje zbirne vrijednosti te
  presjek po magacinima i grupama sa detaljem artikala i linkom na karticu.
  Izvještaj ne sabira količine različitih jedinica mjere i jasno odvaja
  nabavnu od maloprodajne vrijednosti, RUC-a i ukalkulisanog PDV-a.
- Kartica artikla je implementirana nad `prometi_zaliha` na oba ista mjesta.
  Prikazuje početno stanje iz prometa prije izabranog perioda, sve ulaze i
  izlaze, tekuću količinu i nabavnu vrijednost, uz filter magacina/datuma i
  direktne linkove na kalkulaciju, izlaznu fakturu, prenos robe ili POS štampu.
- Prenos robe je implementiran pod `Robno / Promet robe`: nacrt bira dva
  različita magacina, datum i stavke sa količinama, ne utiče na stanje do
  knjiženja i ima zasebnu HTML/CSS štampu. Knjiženje pod transakcijom i
  zaključavanjem razdužuje izvorni i zadužuje odredišni magacin istom količinom
  i nabavnom vrijednošću po prosječnoj cijeni izvora. Prenose se i pripadajuće
  maloprodajne vrijednosti, razlika u cijeni i ukalkulisani PDV, a kartica
  artikla dobija po jedan povezani izlazni i ulazni promet.
- Posebna firm-specific šema u `Robno / Podešavanja` određuje dugujuće konto
  odredišnog i potražno konto izvornog magacina. Prenos pamti obje poslovne
  jedinice i kreira izbalansiran `DRAFT` nalog tipa `WAREHOUSE_TRANSFER`, sa
  jedinicom na odgovarajućoj stavci naloga. Zaključana godina, nedostupna
  konta, analitičko konto koje traži partner, nedovoljno stanje kada je minus
  blokiran ili nedostajuća prosječna cijena zaustavljaju cijelu transakciju.
- Popis robe je implementiran po jednom magacinu. Otvaranje nacrta snima
  knjigovodstvenu količinu i sve vrijednosne komponente aktivnih artikala,
  korisnik unosi stvarno stanje, a sistem računa višak ili manjak. Prazne
  količine mogu se grupno prepisati iz knjigovodstvenog stanja, dok se pojedine
  stavke ručno koriguju; za višak bez poznate cijene dozvoljena je ručna
  nabavna cijena. Dostupni su lista, detalj i A4 štampa.
- Knjiženje popisa pod serijskom transakcijom ponovo provjerava da se lager od
  otvaranja nije promijenio. Višak pravi `STOCK_COUNT_SURPLUS` ulaz, manjak
  `STOCK_COUNT_SHORTAGE` izlaz i proporcionalno koriguje nabavnu/maloprodajnu
  vrijednost, razliku u cijeni i ukalkulisani PDV. Posebna šema konta kreira
  jedan izbalansiran `DRAFT` nalog `STOCK_COUNT`; konto prihoda mora biti klasa
  6, a konto troška klasa 5. Popis bez razlika zaključava se bez naloga i bez
  prometa.
- Otpis robe je implementiran pod `Robno / Promet robe`: dokument bira magacin,
  datum i razlog, podržava nacrt sa stavkama, procijenjenu nabavnu cijenu kada
  nema prosječne ni posljednje nabavne cijene, listu, detalj i A4 štampu.
  Knjiženje pod serijskom transakcijom razdužuje količinu, nabavnu i
  maloprodajnu vrijednost, razliku u cijeni i ukalkulisani PDV. Ako je negativan
  lager blokiran ne može se otpisati više od raspoloživog stanja.
- Posebna firm-specific šema otpisa zadužuje konto troška klase 5 i odobrava
  konto zaliha, pa kreira izbalansiran `DRAFT` nalog `WRITE_OFF`. Dokument i
  nalog nasljeđuju poslovnu jedinicu magacina, promet je povezan sa karticom
  artikla, a sve izmjene i knjiženje provjeravaju prava, tenant scope i
  zaključavanje poslovne godine te upisuju audit log.
- Nivelacija cijena je implementirana za maloprodajne magacine. Nacrt pamti
  količinu, nabavnu vrijednost, staru MPC, maloprodajnu vrijednost, RUC i
  ukalkulisani PDV, a korisnik unosi novu MPC za jedan ili više artikala.
  Obračun mijenja samo maloprodajnu vrijednost, RUC i ukalkulisani PDV; količina,
  prosječna cijena i nabavna vrijednost ostaju nepromijenjene.
- Pri knjiženju se lager zaključava i poredi sa snimkom iz nacrta. Povećanje i
  smanjenje cijene automatski koriste suprotne smjerove na firm-specific kontima
  robe, razlike u cijeni i ukalkulisanog PDV-a, kreiraju izbalansiran `DRAFT`
  nalog `PRICE_ADJUSTMENT`, ažuriraju magacinski cjenovnik i upisuju povezani
  promet na karticu artikla. Dostupni su lista, detalj, osvježavanje snimka i A4
  štampa.

### Modul 6 — Računi, KIF i KUF
- Otvaranje nove KUF/KIF knjige kontrolisano odbija zaključan PDV period,
  uključujući posljednji dan mjeseca (SQL DATE poređenje). Forma označava
  zaključane mjesece i blokira potvrdu; backend ponavlja provjere pod zaključavanjem
  firme/godine i perioda i vraća jasnu poruku. Datum van mjeseca/godine se odbija.
  Rollback regresija provjerava oba stvarna server action toka i render forme.
- PDV stope dinamičke u podešavanjima.
- KIF/KUF knjige po mjesecu, datumu i vrsti knjige; vrste su dinamičke.
- KIF podržava zbirni dnevni ili mjesečni pazar. Unose se period, ukupan pazar,
  poreske osnovice i izlazni PDV po aktivnim stopama te naplata kroz gotovinu,
  kartice, virman i ostalo. Dnevni i mjesečni pazari iste kase ne mogu se
  vremenski preklapati. Novi ukupan pazar se prvo automatski raspoređuje na
  najveću aktivnu PDV stopu; ručna osnovica prebacuje preostali bruto iznos na
  naredne stope opadajućim redom.
- Pazar koristi tehničkog kupca `KRAJNJI POTROŠAČI – PAZAR`, ulazi u
  KIF/PDV evidenciju, štampu i Excel izvoz. Prihod i izlazni PDV koriste
  aktivnu KIF šemu, a dugujuća konta po načinima naplate podešavaju se zasebno
  u `Računi / Podešavanja`.
- Šema kontiranja je odvojena po vrsti knjige (npr. KUF virmani, kartica,
  gotovina i KIF): za svako polje D/P, izvor konta i konto.
- Podešavanja KIF/KUF mogu se uvesti iz druge firme iste agencije na aktivnu
  firmu (vrste knjiga, šeme kontiranja i šema za uvoz).
- KUF unos: dobavljač, broj računa, datumi, konto, ukupno, razrada po stopama.
- KIF unos/import: kupac, broj računa, ukupno, razrada po stopama.
- MAPR QR/link unos i batch import; SEP Excel import za KIF (pravi MAPR linkove).
  KUF forma može lokalno u pregledniku pročitati MAPR QR kod iz PDF, TIFF,
  JPG ili PNG računa; originalni fajl se ne šalje niti čuva na serveru.
  Čitač koristi visoku PDF rezoluciju, Chrome QR detektor i ZXing `TRY_HARDER`,
  te skeniranje preklopljenih zona, uvećavanje i kontrastne/invertovane
  varijante za male QR kodove i fotografije.
- Stranica `Računi / Import` podržava višestruki izbor PDF/TIFF/JPG/PNG računa.
  Fajlovi se lokalno obrađuju redom, uspješni MAPR linkovi se odmah dopisuju u
  postojeće polje linkova, a svaki fajl dobija status uspjeh/duplikat/greška
  prije pokretanja postojećeg KUF/KIF importa.
- Veliki import se iz preglednika šalje serveru u grupama po pet linkova i
  poslije svake grupe osvježava progres, zbir uspješnih, duplikata i grešaka te
  inkrementalno prikazuje rezultate. KUF prije MAPR poziva čita IIC, PIB i
  datum iz linka i preskače spoljašnji poziv ako isti fiskalni račun već postoji
  u aktivnoj firmi.
- Neuspjeli importi imaju izdvojen izvještaj sa izvornim nazivom dokumenta kada
  je link pročitan iz PDF/TIFF/JPG/PNG fajla, fiskalnim identifikatorima,
  razlogom i MAPR linkom. Greške se mogu grupno ponoviti, a cijeli izvještaj
  preuzeti kao CSV; nepročitani QR dokumenti prikazuju se po nazivu fajla.
- Ako KUF MAPR import pronađe dobavljača bez zapamćenog konta knjiženja,
  rezultati se grupišu po PIB-u dobavljača. Korisnik jednom bira konto za sve
  njegove neuspjele račune, može ih zajedno ponovo uvesti, a izabrano konto se
  pamti na vezi firme i dobavljača za naredne importe. Već preuzeti podaci
  su trajno sačuvani za firmu/godinu i ne čitaju se ponovo samo zbog konta.
- Cijela knjiga se knjiži odjednom u jedan nalog; naknadni računi se dopunjavaju.
- Pri automatskom knjiženju KUF-a balans se kontroliše po svakom računu.
  Razlika od tačno jednog centa zbog zaokruživanja koriguje se na najvećoj
  stavci troška tog računa. Veća razlika zaustavlja cijelo knjiženje i u poruci
  navodi interni KUF broj, dobavljača, broj računa i iznos razlike.
- Statusi na srpskom: otvorena, djelimično knjižena, knjižena.
- Edit/delete za neproknjižene račune; fizičko brisanje KIF/KUF računa i cijele
  knjige dozvoljeno je samo kad nema povezan nalog i sve stavke su neproknjižene,
  da se ne zauzimaju redni brojevi; print KIF/KUF kao HTML/CSS.
- Excel export KIF/KUF pregleda po istim datumskim filterima kao štampa; export
  uključuje partnera, tip prometa, iznose, status knjiženja i PDV razradu.
- Normalizacija fiskalnog broja (`pt385eg871/1/2026/dl426pc243` → `1/2026`).
- Konfigurabilna šema za uvoz (KUF): 5 konta, smjer D/P i partner po stavci
  (carina kao zasebna stavka troška, carinska obaveza na partnera „CARINA”).
- `vat_transaction_type` na KIF/KUF (DOMESTIC/IMPORT/EXPORT/EXEMPT/NON_TAXABLE)
  sa automatskim predlogom: ino dobavljač → IMPORT, ino kupac → EXPORT; konačna
  vrijednost se čuva na dokumentu (`src/lib/vat-transaction.ts`).
- KIF knjiga za izabrani mjesec sada prikazuje fiskalizovane izlazne račune koji
  čekaju računovodstveni unos, analogno preuzimanju završenih kalkulacija u KUF.
  Knjigovođa bira jedan ili više računa i preuzima ih sa kupcem, datumima,
  iznosima i PDV razradom. Backend provjerava tenant scope, prava, otvorenu
  godinu/knjigu/PDV period, aktivne PDV stope i duplikate, a trajna veza izvora
  i KIF zapisa sprečava ponovni unos. Lokalna tabela fiskalnih izlaznih računa je
  pripremljena kao izvor koji će puniti budući ekran izdavanja faktura.

### Modul 7 — Izvodi
- Dodata prva MVP implementacija izvoda kao import/preview/knjiženje sloj iznad
  naloga, bez dupliranja ručnog naloga `IZV`.
- Baza ima `bank_statements`, `bank_statement_lines` i `partner_bank_accounts`
  (`20260629190000_bank_statements_mvp`).
- Stranica `/agencija/izvodi` ima uvoz izvoda za aktivnu firmu/godinu,
  izbor bankovnog računa firme i konta banke, unos zaglavlja, batch upload
  više XML fajlova ili paste teksta, gornji pregled izvoda i donji detalj sa
  tabovima `Stavke izvoda` i `Predlog naloga`. Kad je izvod otvoren, ekran
  prelazi u detalj režim sa dugmetom `Povrat na spisak izvoda`, bez velikog
  spiska iznad detalja.
- Parseri u MVP-u čitaju NLB XML izvode (`zadaci/nlb izvodi xml` format) i
  NLB PDF izvode sa tabelarnim prometom po računu,
  uključujući UTF-16 fajlove, Erste HTML izvode (`zadaci/erste banka` format)
  sa `windows-1250` dekodiranjem, te CKB, Hipotekarna, Lovćen i Prva banka PDF izvode preko
  `pdfjs-dist`. Čitaju broj izvoda, datum, početno/krajnje stanje i
  debit/credit stavke; CKB ukupan priliv i odliv uzima iz zaglavlja izvoda,
  ne iz zbira PDF stavki, a Hipotekarna i Lovćen podržavaju kartične stavke bez
  žiro računa. Kao fallback čitaju redove
  formata
  `datum; opis; žiro račun; odliv; priliv` i običan tekst.
- Komitent se automatski predlaže po normalizovanom žiro računu kroz
  `partner_bank_accounts` i postojeće `komitent_ziro_racuni`.
- Pravila knjiženja izvoda podržavaju fallback po žiro računu i preciznija
  pravila po smjeru, opisu, šifri plaćanja, pozivu na broj i prioritetu.
- Automatsko učenje stavke sa kontra žiro računom čuva samo fallback po računu
  i smjeru; redni broj stavke iz bankarskog opisa, opis i šifra plaćanja ne
  ulaze u automatski uslov. Precizne uslove korisnik dodaje namjerno na stranici
  pravila. Lokalni duplikati nastali ranijim učenjem rednog broja su očišćeni;
  produkcijska baza ih nema i zato data-migracija nije potrebna.
- Lovćen kartična stavka sa šifrom `M02` i bez kontra žiro računa automatski uči
  pravilo samo po smjeru i šifri plaćanja, bez naziva prodavnice ili partnera,
  pa buduće `M02` stavke koriste isto podešeno konto (npr. `2422`).
- Preview izvoda sada prikazuje zbirne i redne razloge blokade knjiženja:
  nedostajuće konto, obaveznog partnera za analitičko konto, nesnimljenu izmjenu
  ili neispravnu kontrolu stanja. Blokirane stavke su vizuelno označene.
- Na neproknjiženom izvodu postoji ručna radnja `Ponovo primijeni pravila` koja
  obrađuje samo neriješene stavke prema trenutno aktivnim pravilima, ne dira
  ručno izabrano konto i ne mijenja istorijske proknjižene izvode.
- Dodati su regresioni testovi za opšte `M02` pravilo bez kontra žiro računa,
  fallback po žiro računu nezavisno od rednog broja/opisa/šifre, prednost
  firm-specific pravila i obaveznog partnera na analitičkom kontu.
- Pravila knjiženja izvoda mogu biti zajednička za agenciju (`firma_id = null`)
  ili specifična za firmu; firm-specific pravilo ima prednost nad zajedničkim.
  Pravilo čuva i šifru konta (`account_code`) da se isti konto automatski
  poveže na `firma_konta` aktivne firme.
- Stranica `Pravila knjiženja` podržava izmjenu pravila. Izmjena zajedničkog
  pravila se može sačuvati kao override za aktivnu firmu bez izmjene zajedničkog
  šablona.
- Ručno povezivanje partnera na stavci izvoda pamti žiro račun u
  `partner_bank_accounts` kao zajednički račun agencije kad je moguće, da se isti
  račun ne uči ponovo za svaku firmu.
- Prenos između sopstvenih bankovnih računa firme prepoznaje se prije običnih
  pravila po kontra žiro računu i koristi podešeni konto banke tog drugog računa.
- Predlog naloga omogućava izbor partnera async pretragom, izbor duguje/potražuje
  konta po stavci i ignorisanje stavki; konta se čuvaju preko šifre i backend ih
  automatski povezuje na `firma_konta`, pa izbor iz globalnog plana ne ruši FK.
- Predlog naloga može vezati stavku izvoda za otvoreni KIF/KUF račun istog
  partnera. Veza se čuva u `bank_statement_line_allocations`, a status plaćanja
  računa se automatski osvježava na `UNPAID`, `PARTIALLY_PAID`, `PAID` ili
  `OVERPAID`.
- Preview/knjiženje naloga izvoda knjiži banku zbirno: prvo ukupan priliv na
  duguje banke i ukupan odliv na potražuje banke, zatim pojedinačne stavke
  izvoda na izabrana konta.
- Knjiženje selektovanih izvoda dozvoljava samo statuse `READY`; jedan izvod
  kreira jedan proknjižen nalog iz podešene vrste naloga za bankovni račun i
  povezuje ga sa izvodom. Broj naloga uzima se iz broja izvoda za tu vrstu
  naloga; ako je broj već zauzet ili broj izvoda nije numerički, knjiženje se
  zaustavlja sa porukom.
- Podstranice modula Izvodi više nisu placeholderi: `Obrada stavki` prikazuje
  neriješene stavke, `Parseri banaka` podržane parsere i statistiku,
  `Pravila knjiženja` prikazuje kandidate iz ponovljenih riješenih stavki,
  `Žiro računi komitenata` prikazuje račune za prepoznavanje partnera,
  `Kartica banke` prikazuje promet po bankovnim izvodima, a `Kontrole` prikazuju
  neslaganja stanja, stavke bez konta i proknjižene izvode bez validnog naloga.

### Modul 8 — PDV
- PDV periodi po mjesecu za aktivnu firmu i poslovnu godinu (`pdv_periodi`).
  Na PDV ekranima bira se samo mjesec; firma/godina dolaze iz globalnog konteksta.
- Period računa se određuje po datumu knjige: KIF po `kif_date`, KUF po `kuf_date`.
- Ulazni PDV prikazuje KUF račune iz perioda; izlazni PDV prikazuje KIF račune.
- PDV prijava ima redove obrasca po uzoru na IRMS portal, automatsko punjenje iz
  KIF/KUF, ručne izmjene polja i klijentske automatske preračune PDV-a i zbirova.
- XML izvoz postoji kao akcija na prijavi/arhivi (`/api/pdv/xml`) i generiše
  format `PR_PDV_2025` po uzorku `zadaci/pdv izvoz.xml`, sa nazivom fajla
  `pdv <firma> <mm>-<godina>.xml`.
- Podešavanja PDV-a po firmi/godini: vrsta naloga i šema knjiženja po stavkama
  (D/P + konto). Pravila za ulazni/izlazni PDV se generišu po aktivnim PDV
  stopama iz baze; posebna pravila postoje za carinski PDV, paušalni PDV,
  obavezu i PDV kredit.
- Izbor konta u PDV podešavanjima prikazuje cijeli spojeni kontni plan
  (globalni plan + firmine izmjene); globalni konto se pri čuvanju automatski
  povezuje kao `firma_konta` zapis.
- Osnovno knjiženje PDV prijave pravi zbirni proknjižen nalog i veže ga na prijavu.
- Brisanje naloga kojim je proknjižena PDV prijava vraća prijavu u nacrt i
  skida vezu na nalog; PDV pregledi ignorišu soft-delete naloge.
- PDV kontrole upozoravaju ako KIF/KUF račun ulazi u PDV period, a nije
  proknjižen u glavnu knjigu, i porede PDV evidenciju sa POSTED stavkama glavne
  knjige po kontima iz PDV šeme.

### Modul 10 — Završni račun
- Dodata prva implementacija Bilansa uspjeha, Bilansa stanja i Statističkog
  aneksa.
- Baza ima šablone finansijskih izvještaja i pozicije šablona:
  `finansijski_izvjestaj_sabloni` i `finansijski_izvjestaj_pozicije`
  (`20260705133000_finansijski_izvjestaji_sabloni`).
- Sistemski šablon Bilansa uspjeha sadrži AOP redove, konta, izuzetke, formule,
  ručne redove i znak salda.
- Sistemski šablon Bilansa stanja sadrži 92 pozicije, AOP redove, konta,
  izuzetke, formule i znak salda; migracija
  `20260705170000_bilans_stanja_sablon` dozvoljava naslovne redove bez AOP-a.
- Sistemski šablon Statističkog aneksa sadrži 63 pozicije; migracija
  `20260705182000_statisticki_aneks_sablon` dodaje šemu pozicija.
- Stranica `/agencija/zavrsni-racun/obrasci` računa Bilans uspjeha za aktivnu
  firmu/godinu iz POSTED naloga, uz poređenje sa prethodnom poslovnom godinom.
  Iz obračuna se izuzimaju nalog početnog stanja i nalog završnog računa.
- Ista stranica računa Bilans stanja za aktivnu firmu/godinu, sa kolonama
  tekuća godina, prethodna godina - krajnje stanje i prethodna godina - početno
  stanje.
- Ista stranica računa Statistički aneks za aktivnu firmu/godinu, sa kolonama
  tekuća i prethodna godina.
- Stranica `/agencija/zavrsni-racun/obrasci` prikazuje obrasce kroz tri taba
  (Bilans stanja, Bilans uspjeha, Statistički aneks), a aktivni obrazac ima
  direktnu štampu i edit režim za ručne korekcije.
- Baza ima trajne ručne korekcije finansijskih izvještaja:
  `finansijski_izvjestaj_korekcije`
  (`20260706110000_finansijski_izvjestaj_korekcije`). Korekcije su vezane za
  agenciju, firmu, poslovnu godinu, tip obrasca, AOP i kolonu. Primjenjuju se na
  osnovne redove, a formula/zbirni redovi se i dalje računaju automatski iz
  korigovanih vrijednosti.
- Stranica `/agencija/zavrsni-racun/podesavanja` omogućava izmjenu konta,
  izuzetaka, formula i znaka po pozicijama za aktivnu firmu; sistemski šablon
  ostaje netaknut, a firma dobija svoju kopiju šeme pri prvom čuvanju. U meniju
  postoji jedna stavka `Podešavanja`, sa tabovima za sva tri obrasca.
- Stranica `/agencija/zavrsni-racun/podesavanja/bilans-stanja` omogućava istu
  korekciju šeme za Bilans stanja.
- Stranica `/agencija/zavrsni-racun/podesavanja/statisticki-aneks` omogućava istu
  korekciju šeme za Statistički aneks.
- Print ruta `/stampa/zavrsni-racun/bilans-uspjeha` prikazuje formalni HTML/CSS
  obrazac po uzoru na slike iz `zadaci/bilansi/`.
- Print ruta `/stampa/zavrsni-racun/bilans-stanja` prikazuje formalni HTML/CSS
  obrazac Bilansa stanja u vertikalnom višestraničnom toku.
- Print ruta `/stampa/zavrsni-racun/statisticki-aneks` prikazuje formalni
  HTML/CSS obrazac Statističkog aneksa.
- Stranica `/agencija/zavrsni-racun/zakljucna-knjizenja` priprema nacrt naloga
  završnog računa: uzima salda svih konta klase 5 i 6 iz POSTED naloga aktivne
  godine, izuzima već postojeće naloge tipa `FINAL_ACCOUNT`, knjiži svako saldo
  kontra i dodaje zbirne kontra stavke na 5990 i 6990. Predlog se može ručno
  provjeriti/korigovati i sačuvati kao standardni nacrt naloga tipa Završni
  račun.
- Stranica `/agencija/zavrsni-racun/kontrole` je funkcionalni read-only centar
  spremnosti aktivne firme i godine. Objedinjuje kontrole balansa i sadržaja
  POSTED naloga, partner analitike, datuma i nacrta, početnog stanja, KIF/KUF-a,
  dokumenata koji čekaju knjige, izvoda, plata i PDV perioda, šema obrazaca,
  konta 5990/6990, zatvaranja klasa 5/6, ručnih korekcija, arhive i matičnih
  podataka. Blokirajuće kontrole dodatno zahtijevaju saldo 0,00 na izvornim
  kontima ulaznog/izlaznog PDV-a iz aktivnih KIF/KUF i PDV šema, dugovni ili
  nulti saldo na svim kontima klase 5 i potražni ili nulti saldo na svim kontima
  klase 6. Svako sporno konto vodi direktno na svoju karticu. Stranica ne
  mijenja podatke niti zaključava godinu.
- Završni račun ima arhivu snimljenih obrazaca:
  `finansijski_izvjestaj_arhive`
  (`20260707110000_finansijski_izvjestaj_arhiva`). Dugme `Snimi` na
  `/agencija/zavrsni-racun/obrasci` čuva snapshot Bilansa stanja, Bilansa
  uspjeha i Statističkog aneksa za aktivnu firmu/godinu. Live obrasci se i dalje
  svaki put preračunavaju iz bruto bilansa i ručnih korekcija; arhivski detalj
  čita zamrznuti JSON snapshot bez ponovnog preračuna.

### Modul 9 — Plate i zaposleni
- Dodata prva MVP osnova modula plata (`20260709100000_plate_mvp`): sistemski
  šifarnici IOPPD šifara, vrste obračuna, poreski razredi, doprinosi, prirez po
  opštini i šifre primanja, plus tabele zaposlenih, obračuna, radnika na
  obračunu i obračunskih stavki.
- Stranica `/agencija/plate` prikazuje zaposlene aktivne firme i omogućava unos
  osnovnih podataka za obračun (JMBG, opština, tekući račun, radno vrijeme,
  neto/bruto/fiksni dio, koeficijenti i minuli rad). Pregled zaposlenih ima
  tabove aktivni i neaktivni/bivši, datum zaposlenja u tabeli, formu za dodavanje
  na dugme i izmjenu postojećeg radnika, uključujući status aktivan/zaposlen i
  datum prestanka. Aktivni radnik se može eksplicitno odjaviti sa datumom i
  razlogom prestanka, a neaktivni/bivši radnik se može reaktivirati.
- Stranica `/agencija/plate/obracun` omogućava kreiranje obračuna po kategoriji
  (`Redovan rad`, `Ugovor o djelu`, `Zakup`, `Ostali ugovori`) za aktivnu
  firmu/godinu. Redovan rad priprema radnike čiji se period zaposlenja preklapa
  sa mjesecom obračuna, uključujući one koji su počeli ili završili radni odnos
  tokom mjeseca, dok zakup/ugovori mogu koristiti aktivna lica koja ne moraju
  biti zaposlena u firmi. U nacrtu se bira radnik iz lijeve liste i rade
  mjesečne korekcije stavki prije obračuna (šifra primanja, vrsta obračuna,
  datum od/do, sati, neto/bruto/fiksni dio, koeficijenti i minuli rad). Sistem
  presijeca period granicama mjeseca i datumima zaposlenja/prestanka, predlaže
  sate proporcionalno radnim danima i mjesečnom fondu radnika, a računovođa
  može ručno promijeniti sate ili ih vratiti na automatski prijedlog. Obračun
  koristi pripremljene mjesečne stavke
  i ne briše ručne korekcije. Postojeći obračun se može obrisati dok nije
  proknjižen/zaključan, a radnici se mogu naknadno dodavati u obračun ili
  izbacivati iz njega bez brisanja cijelog obračuna.
- Obračun plata prikazuje kontrole prije obrade: blokirajuće greške za JMBG,
  poresku opštinu/opštinu, sate, šifru/vrstu obračuna i osnovicu, te upozorenje
  za tekući račun. Dugme `Obradi` je onemogućeno dok postoje greške, a backend
  dodatno blokira obradu ako se greške ipak pošalju.
- Na izabranom radniku u obračunu moguće je dodati dodatnu stavku za taj mjesec
  prije obrade, npr. bonus ili korekciju, pa ponovo pokrenuti obračun.
- Ručni izbor šifre na obračunskoj stavci prikazuje svih 133 jedinstvenih
  aktivnih šifara: 108 zvaničnih IOPPD osnova i 25 obračunskih podšifara.
  Kategorija obračuna određuje podrazumijevanu šifru i obuhvat radnika, ali ne
  skriva druge šifre koje računovođa može izabrati za dodatnu stavku.
- `src/lib/payroll.ts` računa bruto/neto iz šifarnika, ne iz hardkodiranih stopa:
  koristi važeće poreske razrede, stope doprinosa i prirez po opštini. Neto u
  bruto se rješava binarnom pretragom i podržava proporcionalni obračun po
  satima/fondu.
- Globalni `plate_prirez_stope` je dopunjen sa 21 opštinom iz stare baze
  `001LP.mdb` (`B_Opstine`): čuva naziv, DJP šifru, stopu prireza, šifru
  plaćanja, raspoloživi žiro račun za prirez i zajedničke podatke za uplatu
  poreza. Resolver opštine prepoznaje i vrijednosti firme poput
  `Bar, Bar, Crna Gora`; prazni računi u izvornom šifarniku ostaju prazni.
- Obračun koristi strukturisana pravila iz `plate_osnova_pravila` i
  `plate_osnova_stope` za šifre primanja vezane na osnovu obračuna sa
  linearnim stopama, npr. `047` i `065`: poreska osnovica 70% bruto, porez po
  stopi iz šifarnika i prirez po opštini, bez doprinosa ako nijesu definisani
  u pravilima. Redovna zarada `001` ostaje na posebnom razrednom obračunu poreza
  i doprinosima iz sistemskih stopa.
- Minuli rad se računa po pravilu opisanom u
  `zadaci/plate/08_Plate_i_Obracun_Zarada_FINAL.md` (odjeljak 14): samo navršene
  godine staža, progresivno 0,50% za prvih 10 godina, 0,75% za narednih 10 i
  1,00% za godine preko 20. Uvećanje ide na osnovnu zaradu prije bruto/neto
  preračuna, a efektivni koeficijent se čuva na obračunskoj stavci. Ako ručno
  polje `Minuli rad godina` nije popunjeno, obračun pokušava izračunati
  navršene godine iz datuma zaposlenja do datuma obračuna; ako je i to 0,
  kontrola blokira obračun stavke sa uključenim minulim radom.
- Stranica `/agencija/plate/podesavanja` je organizovana kao pregled grupa
  podešavanja. Dugme `Podešavanje IOPPD šifri` otvara postojeći šifarnik osnova
  i pravila iz IOPPD specifikacije. `Podešavanje knjiženja` sada čuva posebnu
  šemu za aktivnu firmu, poslovnu godinu i kategoriju obračuna (`Redovan rad`,
  `Ugovor o djelu`, `Zakup`, `Ostali ugovori`). Bira se vrsta naloga, opis i
  zasebno duguje/potražuje konto za neto, porez, prirez, svaki doprinos i ostale
  obaveze. Početni predlog za redovan rad izveden je iz `001LP.mdb/ZAR_Kontir`
  i `ZAR_TipZB`, ali prilagođen važećem kontnom planu; alternativni zbirni
  redovi su isključeni da ne bi duplirali detaljne komponente.
  Osnove su modelovane posebno od šifri primanja: glavna osnova, period pravila
  i stope po tipu/teretu. Uz svaku osnovu sada se prikazuju pripadajuće
  obračunske šifre i podšifre, koeficijent, posebni procenat poreske osnovice i
  oznaka fonda sati.
- Sekcija Plate sada ima grupu `/agencija/plate/obrasci` i drugi nivo podmenija
  `M-4`, `OPP-ND` i `IOPPD`. Postojeće M-4 i IOPPD stranice premještene su na
  `/agencija/plate/obrasci/m4` i `/agencija/plate/obrasci/ioppd`, bez promjene
  funkcionalnosti; stare rute preusmjeravaju na nove.
- Stranica `/agencija/plate/obrasci/ioppd` prikazuje IOPPD po mjesecima. Jedan mjesečni
  IOPPD sabira sve obrađene obračune za aktivnu firmu/godinu u tom mjesecu
  (redovan rad, zakup, ugovor o djelu i ostali ugovori). Dugme `Pregled` otvara
  HTML/CSS štampu `/stampa/plate/ioppd` sa opštim dijelom na uspravnoj strani i
  posebnim dijelom na horizontalnoj strani. Dugme `Download XML` preuzima
  zvaničnu IOPPD XML strukturu `Izvjestaj` / `Ukupno` /
  `PojedinacniObracun`, po istom formatu koji prihvata IRMS portal.
- Stranica `/agencija/plate/obrasci/opp-nd` priprema mjesečne OPP-ND prijave
  prireza iz istih obrađenih obračuna. Redovan rad ulazi u lična primanja,
  ugovor o djelu i ostali ugovori u samostalnu djelatnost, zakup u imovinu i
  imovinska prava, dok kapital ostaje prazan do uvođenja takve vrste obračuna.
  Stopa je važeći koeficijent iz opštinskog šifarnika firme, a službena kolona
  prireza računa se kao porez puta stopa. Print ruta
  `/stampa/plate/opp-nd` prati dostavljeni zvanični A4 obrazac i puni podatke
  firme i izvršnog direktora.
- Stranica `/agencija/plate/obrasci/m4` priprema godišnju M-4 evidenciju iz obrađenih
  obračuna aktivne firme/godine. Sadrži kontrolni pregled osiguranika, M-4
  kategoriju na osnovama obračuna i zasebnu evidenciju
  potvrđenih mjesečnih uplata. Akcija `Uplaćeno u cijelosti` automatski prenosi
  porez i doprinose iz važećih obračuna izabranog mjeseca, potvrđuje uplatu i
  odmah ih uključuje u M-4; datum i broj izvoda su opcioni. Ručni unos ostaje za
  djelimične ili drugačije uplate.
- Print ruta `/stampa/plate/m4` generiše tri HTML/CSS dokumenta prema
  dostavljenim zvaničnim PDF uzorcima: pojedinačni obrazac M-4 i Tabelu 2 na A4
  portretu, te Tabelu 1 na A4 pejzažu. M-4 koristi PIB i podatke firme, JMBG ili
  lični broj osiguranika, period rada, M-4 osnovicu i potvrđeni uplaćeni PIO.
  Posebna kartica M-4 podešavanja je uklonjena: mjesto i izvršni direktor dolaze
  iz firme, datum je datum štampe, organizaciona jedinica je privremeno `0000`,
  a naziv i DJP šifra opštine dolaze iz globalnog šifarnika prireza.
- M-4 je završen u dogovorenom obimu: godišnji pregled, pojedinačni službeni
  obrazac, Tabela 1, Tabela 2, kontrole i potvrđene uplate. Istorija višestrukih
  perioda, staž sa uvećanim trajanjem i zaključani snapshot smatraju se mogućim
  budućim proširenjima, ne blokadom završenog M-4 toka.
- Migracija `20260723100000_plate_m4_obrasci` dodaje M-4 podešavanja po
  firmi/godini, mjesečne potvrđene uplate, lični broj/oznaku staža radnika i M-4
  kategoriju osnove. Šifra `001` je početno označena kao `ZARADA_OSNOVICA`.
- Migracija `20260723123000_plate_prirez_opstine_sifarnik` proširuje
  `plate_prirez_stope` DJP šifrom i podacima za uplatu poreza/prireza te unosi
  svih 21 opštinu iz `B_Opstine`; migracija je primijenjena.
- Migracija `20260719120000_plate_obracun_kategorije` dodaje početne sistemske
  vrste za ostale obračune i šifre primanja `047` za ugovor o djelu/ostale
  ugovore i `065` za zakup.
- Migracija `20260719130000_plate_osnove_obracuna` dodaje tabele
  `plate_osnove_obracuna`, `plate_osnova_pravila` i `plate_osnova_stope`, vezu
  `plate_sifre_primanja.osnova_obracuna_id`, te početna pravila za osnove `047`
  i `065`: porezna osnovica 70% bruto i porez 15% od 01.01.2022.
- Migracija `20260719133000_plate_osnove_full_import` importuje svih 108 šifara
  osnova iz zvaničnog Excel dokumenta
  `zadaci/plate/specifikacija-osnova-za-obracun-oktobar-2024-novine-pio-i-od-01012025.xls`.
  Svaki red čuva kompletne originalne podatke u JSON-u pravila, a strukturisana
  polja se popunjavaju gdje je pravilo jednoznačno mapirano. Migracija
  `20260719134000_plate_osnove_opis_cleanup` čisti pomoćni opis poslije importa.
- Migracija `20260719135000_plate_sifre_primanja_from_osnove` iz svih osnova
  obračuna generiše/povezuje aktivne IOPPD šifre i šifre primanja, tako da kod
  unosa/izmjene radnika dropdown `IOPPD šifra / šifra primanja` prikazuje svih
  108 zvaničnih šifara.
- Migracija `20260723133000_plate_sifre_primanja_podsifre` prilagođava korisne
  obračunske parametre iz `001LP.mdb/A_SifR`: dodaje hijerarhiju i 25 podšifara,
  koeficijente iznosa, koeficijente uvećanog staža, posebne poreske osnovice i
  oznake fonda sati. Stare poreske grupe/stope nijesu preuzete kao važeće;
  obračun i dalje koristi vremenski važeća pravila iz naših šifarnika.
- Migracija `20260724120000_plate_kontiranje_podesavanja` dodaje
  `plate_kontiranje_podesavanja` i `plate_kontiranje_pravila`: šeme su
  izolovane po agenciji, firmi, poslovnoj godini i kategoriji, a izabrana
  globalna konta se pri čuvanju povezuju kao `firma_konta`. Čuvanje provjerava
  pravo `plate/manage`, zaključanu godinu i upisuje audit log.
- Obrađeni obračun sada ima akciju `Proknjiži`. U jednoj transakciji se učitava
  sačuvana kategorijska šema (ili materijalizuje početna šema), provjeravaju
  aktivna analitička konta i zabrana duplih zbirnih/detaljnih komponenti, kreira
  izbalansiran `POSTED` nalog izvora `PAYROLL/PLATE` i obračun povezuje sa tim
  nalogom. Ponovno knjiženje je blokirano, a automatski nalog se ne može vratiti
  u nacrt kroz opštu akciju naloga.
- Detalj obračuna ima centralnu sekciju `Dokumenti obračuna`: pojedinačnu ili
  zbirnu A4 platnu listu, A4 rekapitulaciju, pregled virmana i vezu na mjesečni
  IOPPD. Dokumenti su tenant-aware i zahtijevaju `plate/view` + `plate/export`;
  obračunati/revidirani dokumenti nose oznaku `NACRT`, a proknjiženi/zaključani
  su finalni. Pregled virmana pravi neto naloge po radniku, jedan zbirni nalog
  poreza, PIO, nezaposlenosti i Fonda rada na `820-30000-74`, zaseban prirez po
  opštinskom šifarniku te zbirne naloge sindikata i Privredne komore kada imaju
  iznos. Gotovinske isplate se izdvajaju, a štampaju se samo nalozi sa svim
  obaveznim podacima. Račun Komore `520-939100-43`, račun sindikata
  `510-105-16`, šifre, modeli i pozivi na broj preuzeti su iz starog pregleda
  virmana. Štampa prati referentni `zadaci/plate/virmani.pdf`: tri obrasca po A4
  strani, bez štampanja pozadine obrasca, uz lokalno pamtivu korekciju gornje i
  lijeve margine te razmaka između virmana za konkretni štampač. Pregled prije
  štampe je kompaktan i bez horizontalnog skrola; sva polja virmana mogu se
  privremeno korigovati, a korekcije se lokalno pamte po obračunu i koriste samo
  za štampu, bez izmjene obračuna ili podataka u bazi. Raspored polja u svakoj
  kartici prati dostavljeni `zadaci/plate/pojedinacni virman.png`.

### Modul 11 — Izvještaji i dashboard
- Dashboard kartica `Aktivnosti radnika` više nije placeholder i vidljiva je
  samo adminu agencije; radnik je ne vidi u podmeniju i direktna ruta zahtijeva
  ulogu `admin_agencije`.
- Centralna ruta `/agencija/izvjestaji` više nije placeholder: koristi isti
  obračun Bruto bilansa kao `Nalozi / Bruto bilans`, sa filterima po klasi,
  kontu, periodu i poslovnoj jedinici, nivoima zbira i postojećom A4 štampom.
  Klik na konto iz centralnog izvještaja otvara centralnu karticu konta i
  zadržava izabrani period i poslovnu jedinicu.
- Centralne rute `/agencija/izvjestaji/kartice-konta` i
  `/agencija/izvjestaji/kartice-partnera` koriste postojeću analitičku karticu
  glavne knjige. Kartica konta dozvoljava izbor svakog aktivnog konta koje ima
  POSTED promet, dok kartica partnera zadržava analitička konta i filter
  partnera; filteri ostaju na centralnim URL-ovima. Kartica konta koristi
  master-detail raspored: lijevo je pretraživ i skrolabilan spisak konta sa
  izborom konta jednim klikom i prebacivanjem između konta sa prometom/svih
  aktivnih konta, a desno filteri i promet izabranog konta. Na telefonu se
  spisak i detalj prikazuju kao dva koraka sa povratkom na konta. Izabrana
  kartica ima zasebnu čistu A4 landscape štampu koja prenosi filter partnera i
  perioda te prikazuje početni saldo, promet, tekući saldo i završni zbir.
- `/agencija/izvjestaji/pdv` koristi postojeći mjesečni PDV pregled sa statusom,
  ulaznim i izlaznim PDV-om, obavezom/kreditom i ulazom u period/prijavu.
- `/agencija/izvjestaji/plate` je centralni pregled postojećih izvještaja plata
  i vodi na obračune, M-4, OPP-ND i IOPPD. Sve rute koriste postojeće backend
  provjere konteksta i prava; nije dodata paralelna računica niti nova baza.
- `/agencija/izvjestaji/kupci` i `/agencija/izvjestaji/dobavljaci` prikazuju
  otvorene salde partnera sa domaćih i ino konta podešenih po firmi. Tabovi nude
  domaće, ino i sve partnere, uz pretragu po nazivu/poreskom broju, period i link
  na karticu partnera nad istim `POSTED` izvorom glavne knjige.

## Djelimično implementirano / otvoreno
- Robno knjigovodstvo: navigacija, osnovni šifarnici, domaća kalkulacija i njena
  šema knjiženja su implementirani. Izlazne fakture, POS razduženje i osnovni
  promet postoje, kao i prenos robe, lager lista i kartica artikla u Robnom i
  centralnim Izvještajima. Popis sa viškom/manjkom i otpis robe su
  implementirani. Prenos, popis, otpis i nivelacija u `Prometu robe` su
  završeni. Otvoreni su uvozna kalkulacija, povrati i širi robni izvještaji.
- Izvodi: prva MVP baza/stranica/import/preview/knjiženje i pregledne
  podstranice postoje. Implementirani su parseri za NLB XML/PDF, Erste HTM, CKB
  PDF, Hipotekarna PDF, Lovćen PDF i Prva banka PDF; ostaju parseri za ostale
  banke, dorada UX-a pravila i naprednije alokacije kada jedna uplata zatvara
  više KIF/KUF računa.
- Plate: prva MVP osnova postoji za zaposlene, redovan obračun zarade 001,
  kategorije ugovora/zakupa, šifarnik osnova za obračun i mjesečnu IOPPD
  štampu; M-4, Tabela 1, Tabela 2 i OPP-ND završeni su u dogovorenom obimu. Detaljna
  pravila osnova su povezana za linearne obračune poput ugovora/zakupa, a
  podešavanja kontiranja i automatski `PAYROLL` nalog postoje po kategoriji.
  Ostaju obustave, ručni QA štampe virmana na stvarnom obrascu,
  storno/namjensko vraćanje knjiženja, arhiva dokumenata i dodatna opisna pravila
  koja traže ručne parametre.
- Standardni klijentski portal ima read-only partnere/kartice, robno i PDV
  preglede uz prava agencije i uslovni ulaz u fiskalizaciju. Poseban `/portal` je implementiran sa backend guardovima,
  POS-om, bezgotovinskim fakturama, računima, izvještajima, šifarnicima i
  operativnim podešavanjima. Otvoreni su ručni live/E2E fiskalni QA i preostali
  opšti računovodstveni dashboard izvještaji.
- Završni račun: Bilans uspjeha, Bilans stanja, Statistički aneks, trajne ručne
  korekcije po AOP/koloni, predlog zaključnog naloga za klase 5/6 i arhiva
  snimljenih obrazaca postoje; XML izvoz BS/BU/SA je dodat, ostaje portal QA.
- PDV zaključavanje/otključavanje implementirano 2026-10-07; finalni ručni QA XML-a na portalu ostaje otvoren.

## Zadnje provjere
- Objedinjena serija 23–31.08.2026. prolazi `npx tsc --noEmit`, portal testove
  9/9 i testove računanja perioda/sati plata 5/5. ESLint nema grešaka; ostaju
  četiri ranija upozorenja (tri u IRMS browser ekstenziji i `_prev` u admin
  akcijama). `git diff --check` je čist.
- `npx prisma validate` potvrđuje validnu šemu. U ovoj seriji nijesu mijenjani
  `prisma/schema.prisma`, migracije ni poslovni podaci.
- Razvojni server je pokrenut na portu 3000. Izmijenjene prijavljene rute koje
  su otvarane tokom rada vraćaju HTTP 200; završni vizuelni pregled pojedinih
  print stranica ostaje moguć kroz sistemski print dijalog.
- Produkcija je posljednji put eksplicitno provjerena na `38f44d9`: PM2 online,
  lokalni port 3004 HTTP 200, javni sajt HTTP 200 i autentifikovani Fiscal API
  poziv HTTP 200. Deploy objedinjene serije treba potvrditi na serveru.
- `npx prisma migrate deploy` primijenio je migraciju
  `20260730170000_kif_pazar`; Prisma klijent je regenerisan i razvojni server
  restartovan. `npx tsc --noEmit`, `npx prisma validate` i lint prolaze bez
  novih grešaka.
- `npx prisma migrate deploy` primijenio je migracije
  `20260726120000_robno_sifarnici` i
  `20260727100000_jedinice_mjere_periodi`; Prisma klijent je regenerisan i dev
  server restartovan. Migracije su unijele 15 početnih jedinica mjere,
  uključujući mjesec, godinu i kvartal. Izolovani
  transakcijski QA potvrdio je kreiranje grupe, magacina, usluge i cijene te
  čist rollback bez probnih podataka.
- `npx prisma migrate deploy` primijenio je migracije
  `20260729120000_domace_kalkulacije` i
  `20260729143000_kalkulacija_default_maloprodaja`; Prisma klijent je
  regenerisan i dev server restartovan.
- `npm run lint` prolazi bez grešaka, uz četiri postojeća upozorenja: tri
  neiskorišćena helpera u `browser-extensions/irms-helper/irms-reader.js` i
  `_prev` u `src/app/admin/actions.ts`.
- `npx tsc --noEmit --incremental false` prolazi.
- `npx prisma validate` potvrđuje da je Prisma šema validna.
- Automatizovani testovi trenutno pokrivaju pravila direktnog fiskalnog portala,
  računanje pojedinačnog perioda/sati radnika u obračunu plata i ključne
  regresije pravila bankovnih izvoda.
- `npx prisma migrate deploy` primijenio je migracije
  `20260724120000_plate_kontiranje_podesavanja` i
  `20260724130000_plate_obracun_nalog_veza`;
  Prisma klijent je regenerisan i dev server restartovan.
- `npx prisma migrate deploy` primijenio je migracije
  `20260723123000_plate_prirez_opstine_sifarnik` i
  `20260723133000_plate_sifre_primanja_podsifre`; Prisma klijent je regenerisan
  i dev server restartovan.
- `npx prisma migrate deploy` primijenio je migraciju
  `20260723100000_plate_m4_obrasci`; poslije migracije regenerisan je Prisma
  klijent i restartovan dev server.
- `npx prisma migrate deploy` primijenio migraciju
  `20260718110000_plate_minuli_rad_mode`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260709100000_plate_mvp`.
- Poslije migracije restartovan je dev server da učita novi Prisma client.
- `npx prisma migrate deploy` primijenio migraciju
  `20260707110000_finansijski_izvjestaj_arhiva`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260706110000_finansijski_izvjestaj_korekcije`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260705182000_statisticki_aneks_sablon`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260705170000_bilans_stanja_sablon`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260705133000_finansijski_izvjestaji_sabloni`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260705120000_bank_statement_line_allocations`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260702110000_bank_posting_rule_scopes`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260701120000_bank_statement_advanced_rules`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260629190000_bank_statements_mvp`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260628150000_pdv_periodi_prijave_podesavanja`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260628162000_pdv_podesavanja_smjer`.
- `npx prisma migrate deploy` primijenio migraciju
  `20260628170000_pdv_podesavanja_pravila`.
- Posljednja dokumentovana `npm run build` provjera je prolazila; build nije
  ponavljan 2026-07-21 jer se prije builda mora potvrditi da dev server ne radi.
  Prisma poruke za `127.0.0.1:5432` tokom prerenderinga su očekivane kada baza
  nije dostupna.
- Kod čudnog `.next` runtime errora: `rm -rf .next && npm run dev`.

### Prestanak radnog odnosa (03.10.2026.)
- Odjava zaposlenog koristi izbor: sporazumni raskid, istek ugovora ili jednostrani raskid radnika. Odvojeni su datum dokumenta i datum prestanka.
- `otkazi_o_radu` čuva snapshot i HTML dokumenta; odjava, kreiranje i audit su jedna transakcija. Štampa iz neaktivnih/bivših ostaje dostupna i poslije reaktivacije.
- Provjeravaju se prava, firma/agencija, otvorena godina, verzija radnika, datumi i određeno vrijeme za istek. Izjava radnika provjerava 30 dana ili evidentirani dogovor o kraćem roku. Ovo je evidencija u programu, bez slanja odjave organima.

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

## Regresioni testovi plata — 2026-10-04

- Dodati testovi bruto/neto računanja sa fiksnim testnim stopama, poreskih pragova, pet rasporeda sati, minulog rada, koeficijenta, linearnih osnovica i IOPPD nulte osnovice. Pokreću se i kroz `npm test` i `npm run test:payroll`.
- Izolovana DB regresija pokriva pripremu/računanje/knjiženje, dokumente, IOPPD XML, OPP-ND, M4 i virmane, prava i scope, zaključavanje, ponovljeno knjiženje i rollback pri grešci audita. Konkurentni test provjerava dva stvarna knjiženja i zatvaranje godine nakon čitanja konteksta. `npm run test:db` zahtijeva TEST_DATABASE_URL sa _test u nazivu baze.
- Ispravljeno: nepodržana osnovica prekida obračun umjesto tihe nule; eksplicitna nulta poreska osnovica ostaje nula i u IOPPD-u; nevalidni datumi/periodi obračuna se odbijaju; audit računanja/knjiženja je u istoj transakciji; knjiženje zaključava i ponovo provjerava poslovnu godinu.
- Ranije otkriven problem zbirnog poreza riješen 2026-10-06; raniji TODO sada prolazi (vidi nastavak).
- Testne stope nijesu potvrda važećih propisa; prihvat XML-a na stvarnom poreskom portalu i ručni pregled svih štampi nijesu dio ovog izvršavanja.

## Zbirni mjesečni porez na zaradu — 2026-10-06

- Stavke radnika obrađuju se redosljedom u obračunu: svaka koristi zbirnu poresku osnovicu prethodnih stavki i ranijih aktivnih proknjiženih obračuna iste firme/radnika/mjeseca/godine. Porez i prirez su razlika ukupne obaveze i već obračunatih iznosa; zaokruživanje u centima.
- Neto→bruto koristi istu kumulativnu osnovicu. Linearna primanja i neoporezive stavke ne troše pragove zarade. Podšifre 001.04/001.05 koriste progresivni obračun zarade; IOPPD prikazuje osnovnu šifru 001 sa izdvajanjem poreza na 097.
- Snapshot stavke čuva oznaku progresivnog poreza i stanje prethodnih proknjiženih stavki. Ako se ono promijeni prije knjiženja, korisnik mora ponovo obračunati. Računanje i knjiženje zaključavaju poslovnu godinu; ne uključuju sopstveni obračun ni druge nacrte. Nema migracije.
- Stari proknjiženi obračuni nijesu automatski mijenjani. Postojeće neproknjižene obračune bez novog snapshota program blokira do ponovnog obračuna.


## PDV zaključavanje i kontrolisano otključavanje — 2026-10-07
- Na PDV prijavi: zaključavanje poslije kontrola, admin-only otključavanje uz razlog/potvrdu i vraćanje proknjižene prijave u pripremu. Stari PDV nalog se atomarno soft-delete poništava, prijava vraća u nacrt, audit i istorija ostaju.
- Nepromjenjive `pdv_verzije` imaju pregled i XML. Zaključavanje i izmjene izvora dijele DB lock godine; DB okidači pokrivaju KIF/KUF knjige, stavke, poreze, prijave i povezane/PDV naloge. Nulta prijava se zaključava bez praznog naloga.
- Nije zaključavanje cijelog mjeseca: nepovezani nalozi i statusi plaćanja ostaju dozvoljeni. Predaja ostaje samo u Rokovima, sa upozorenjem poslije otključavanja već predatog perioda.
- Tri ručne migracije `20261007120000`, `20261007123000`, `20261007124500`; purge usklađen za indirektnu tabelu verzija. Deploy zahtijeva migrate deploy i regeneraciju Prisma klijenta.
- Testovi stvarne baze pokrivaju lifecycle, kontrole, razloge, scope/prava, godinu, audit rollback, zaključavanje naspram konkurentnog unosa, verzije, plaćanja, Rokove i purge. Ručni IRMS upload i štampa prijave ostaju odvojeni zadaci.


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

### Filteri unutar KUF knjige — 2026-10-12
- Pregled pojedinačne KUF knjige ima kombinovane URL/GET filtere po dobavljaču iz te knjige, dobavljačevom/internom broju računa, kontu (uključujući bez konta), knjiženju, datumu računa ili prijema od/do i bruto iznosu od/do. Negativni iznosi podržavaju storno.
- Zbirne kartice i broj redova prate filtrirane račune; status knjige ostaje status cijele knjige. Poništi filtere vraća cijelu knjigu. Nevalidni rasponi imaju poruku. Scope/prava ostaju nepromijenjeni; nema masovnog učitavanja globalnih partnera.
