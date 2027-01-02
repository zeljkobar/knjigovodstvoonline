/* eslint-disable @typescript-eslint/no-require-imports -- database integration */
const assert = require("node:assert/strict");
const { renderToStaticMarkup: render } = require("react-dom/server");
module.exports = async ({ tx, firm, agency, year, actions, base, load, response, print }) => {
  const firma_id = firm.id,
    agencija_id = agency.id,
    poslovna_godina_id = year.id;
  const scope = { firma_id, agencija_id, poslovna_godina_id };
  const context = { firma_id, godina_id: year.id };
  const start = "2027-03-02",
    end = "2027-03-03";
  const day = new Date(end + "T00:00:00Z");
  await tx.semaKnjizenja.create({ data: { plan_id: 2, kljuc: "@active", vrijednost: "1" } });
  const effective = async () =>
    (await load("src/lib/posting-template.ts").effectiveTravelSettings(tx, firma_id, year.id)).podaci.knjizenje;
  assert.equal((await effective()).ino, "5298");
  await tx.$executeRawUnsafe("SAVEPOINT travelOverrides");
  await tx.semaKnjizenja.create({ data: { plan_id: 2, agencija_id, kljuc: "TRAVEL.ino", vrijednost: "5296" } });
  assert.equal((await effective()).ino, "5296");
  await tx.semaKnjizenja.create({
    data: { plan_id: 2, agencija_id, firma_id, kljuc: "TRAVEL.ino", vrijednost: "5299" },
  });
  assert.equal((await effective()).ino, "5299");
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT travelOverrides");
  const kind = async (sifra, prefiks) =>
    (await tx.vrstaNaloga.findFirst({ where: { sifra, sistemska: true } })) ||
    tx.vrstaNaloga.create({ data: { sifra, prefiks, naziv: sifra, sistemska: true } });
  await kind("CASH_REGISTER", "BLG");
  const acc = (sifra) => load("src/lib/chart-period.ts").postingAccount(tx, firma_id, sifra, day);
  const data = {
    ...context,
    radnikId: base.radnikId,
    status: "COMPLETED",
    datum: start,
    polazak: start + "T07:00",
    povratak: end + "T07:00",
    svrha: "Sastanak",
    odrediste: "Beograd",
    drzava: "RS",
    odlazakPrevoz: base.odlazakPrevoz,
    povratakPrevoz: base.povratakPrevoz,
    dnevnica: "120",
  };
  const read = (broj) =>
    tx.putniNalog.findFirstOrThrow({
      where: { ...scope, broj },
      include: { isplate: { where: { is_deleted: false } } },
    });
  const create = async (broj, values = {}) => {
    assert.match(await response(actions.saveTravel, { ...data, broj, ...values }), /Sačuvano/);
    return read(broj);
  };
  const fields = (r) => ({ ...context, id: r.id, verzija: r.updated_at.toISOString() });
  const settle = (r, extra = {}) =>
    response(actions.settleTravel, { ...fields(r), vrsta: "RAZLIKA", datum: end, nacin: "blagajna", ...extra });
  const post = (r) => response(actions.postTravel, { ...fields(r), datum_knjizenja: end });
  const lines = async (id) =>
    (await tx.stavkaNaloga.findMany({ where: { nalog_id: id }, include: { firma_konto: true } }))
      .map((s) => [s.firma_konto.sifra, +s.duguje, +s.potrazuje, s.komitent_id])
      .sort();
  const expectLines = async (id, expected) =>
    assert.deepEqual(await lines(id), expected.map((s) => [...s, null]).sort());
  const hotel = { trosak_0: "Hotel", vrsta_0: "hotel", iznos_0: "100", kuf_0: "on", kuf_broj_0: "UR-77" };
  const extra = {
    ...hotel,
    vrsta_1: "avion",
    iznos_1: "120.01",
    vrsta_2: "taksi",
    iznos_2: "9.99",
    vrsta_3: "parking",
    iznos_3: "10",
    vrsta_4: "ishrana",
    iznos_4: "20",
    vrsta_5: "autobus",
    iznos_5: "7",
    kuf_5: "on",
    vrsta_6: "putarina",
    iznos_6: "5",
    od_0: "Bar",
    do_0: "Beograd",
    odDrzava_0: "ME",
    doDrzava_0: "RS",
    prevoz_0: base.prevoz_0,
    gorivo: "1.50",
    km_0: "400",
    akontacija: "100",
  };
  let r = await create("PN19", { ...extra, status: "DRAFT", povratak: "" });
  assert.match(await settle(r, { vrsta: "AKONTACIJA", datum: start }), /Blagajna je proknjižena/);
  assert.match(await settle(r, { vrsta: "AKONTACIJA", datum: start }), /promijenjen|već evidentiran/);
  r = await read(r.broj);
  await expectLines(r.isplate[0].nalog_id, [
    ["4632", 100, 0],
    ["2430", 0, 100],
  ]);
  const edit = { ...data, ...extra, ...fields(r), broj: r.broj };
  assert.match(await response(actions.saveTravel, { ...edit, akcija: "obrisi" }), /isplatu/);
  assert.match(await response(actions.saveTravel, { ...edit, akontacija: "99" }), /akontacije/);
  assert.match(await response(actions.saveTravel, edit), /Sačuvano/);
  r = await read(r.broj);
  assert.equal(r.podaci.ukupno, 43500);
  assert.equal(r.podaci.razlika, 33500);
  const count = () => tx.kufEntry.count({ where: scope });
  const kuf = await count();
  assert.match(await post(r), /je proknjižen/);
  assert.match(await post(r), /već proknjižen/);
  r = await read(r.broj);
  assert.match((await tx.nalog.findUniqueOrThrow({ where: { id: r.nalog_id } })).sifra, /^PN-/);
  await expectLines(r.nalog_id, [
    ["5298", 120, 0],
    ["5297", 150, 0],
    ["5292", 20, 0],
    ["5293", 130, 0],
    ["5299", 15, 0],
    ["4632", 0, 435],
  ]);
  assert.equal(await count(), kuf);
  const html = render(await print({ params: Promise.resolve({ id: r.id }) }));
  assert.match(html, /UR-77/);
  assert.match(html, /107,00/);
  assert.match(html, /335,00/);
  const locked = await tx.pdvPeriod.create({
    data: {
      ...scope,
      mjesec: 3,
      datum_od: new Date("2027-03-01Z"),
      datum_do: new Date("2027-03-31Z"),
      status: "LOCKED",
    },
  });
  assert.match(await settle(r), /zaključan/);
  await tx.pdvPeriod.update({ where: { id: locked.id }, data: { status: "OPEN" } });
  assert.match(await settle(r, { firma_id: agency.id }), /Promijenjen/);
  assert.match(await settle(r), /Blagajna je proknjižena/);
  assert.match(await settle(r), /promijenjen|već evidentiran/);
  r = await read(r.broj);
  const slip = r.isplate.find((p) => p.vrsta === "RAZLIKA");
  await expectLines(slip.nalog_id, [
    ["4632", 335, 0],
    ["2430", 0, 335],
  ]);
  const printCash = load("src/app/stampa/putni-nalozi/[id]/blagajna/[isplata]/page.tsx").default;
  const voucher = render(await printCash({ params: Promise.resolve({ id: r.id, isplata: slip.id }) }));
  assert.match(voucher, /Isplatnica/);
  assert.match(voucher, /335,00/);
  console.log(
    "PASS travel PN/BLG 100+335, seven charges including KUF 107 excluded, grouped 4632, print, locks, stale payments",
  );
  const page = load("src/app/agencija/blagajna/putni-nalozi/page.tsx").default;
  const show = async (trip) => render(await page({ searchParams: Promise.resolve({ id: trip.id }) }));
  const paidHtml = await show(r);
  assert.match(paidHtml, /Isplatnica/);
  assert.match(paidHtml, /Obračun je izmiren/);
  assert.match(paidHtml, /107,00/);
  assert.doesNotMatch(paidHtml, /Isplati iz blagajne/);
  const only = await create("OnlyKUF", { ...hotel, dnevnica: "0" });
  assert.match(await show(only), /Svi troškovi su već u KUF/);
  assert.equal(only.podaci.ukupno, 0);
  assert.match(await post(only), /KUF/);
  assert.match(await settle(only), /nije za isplatu/);
  assert.equal(await tx.nalog.count({ where: { izvorni_dokument_id: only.id } }), 0);
  const domestic = await create("ME", { drzava: "ME", akontacija: "150", ...hotel });
  assert.match(await settle(domestic, { vrsta: "AKONTACIJA" }), /proknjižena/);
  assert.match(await post(await read(domestic.broj)), /je proknjižen/);
  const posted = await read(domestic.broj);
  await expectLines(posted.nalog_id, [
    ["5296", 120, 0],
    ["4632", 0, 120],
  ]);
  assert.match(await settle(posted), /proknjižena/);
  const refund = (await read(domestic.broj)).isplate.find((p) => p.vrsta === "RAZLIKA");
  await expectLines(refund.nalog_id, [
    ["2430", 30, 0],
    ["4632", 0, 30],
  ]);
  assert.match(
    render(await printCash({ params: Promise.resolve({ id: posted.id, isplata: refund.id }) })),
    /Uplatnica/,
  );
  console.log("PASS domestic 5296, cash refund 30, KUF-only without journal or payment");
  const account = await tx.firmaBankovniRacun.create({
    data: { firma_id, agencija_id, naziv_banke: "QA", broj_racuna: "555-123-01" },
  });
  const bankType = await kind("BANK_STATEMENT", "IZV");
  const statement = await tx.bankStatement.create({
    data: {
      ...scope,
      company_bank_account_id: account.id,
      statement_number: "19",
      statement_date: day,
      status: "POSTED",
    },
  });
  const bank = await tx.nalog.create({
    data: {
      ...scope,
      vrsta_naloga_id: bankType.id,
      broj: 19,
      datum: day,
      status: "POSTED",
      source_module: "IZVODI",
      source_type: "BANK_STATEMENT",
      izvorni_dokument_id: statement.id,
      stavke: {
        create: [
          { redni_broj: 1, konto_id: (await acc("4632")).id, duguje: 120 },
          { redni_broj: 2, konto_id: (await acc("2410")).id, potrazuje: 120 },
        ],
      },
    },
    include: { stavke: { orderBy: { redni_broj: "asc" } } },
  });
  await tx.bankStatement.update({ where: { id: statement.id }, data: { journal_id: bank.id } });
  const bankPay = { nacin: "izvod", stavka: bank.stavke[0].id };
  const newTrip = async (broj) => {
    assert.match(await post(await create(broj, hotel)), /je proknjižen/);
    return read(broj);
  };
  const a = await newTrip("Izvod1"),
    b = await newTrip("Izvod2");
  assert.match(await show(a), /Poveži bez novog knjiženja/);
  const journals = await tx.nalog.count({ where: scope });
  assert.match(await settle(a, { ...bankPay, stavka: bank.stavke[1].id }), /ne slažu/);
  assert.match(await settle(a, bankPay), /Povezana/);
  assert.match(await settle(b, bankPay), /nije slobodna/);
  const linked = await read(a.broj);
  const owner = load("src/lib/bank-statement-lifecycle.ts").assertBankJournalOwnership;
  await assert.rejects(owner(tx, { ...statement, journal_id: bank.id }), /izvod_nalog_veze/);
  assert.match(await settle(linked, { nacin: "odvezi", veza: linked.isplate[0].id }), /uklonjena/);
  assert.equal((await owner(tx, { ...statement, journal_id: bank.id })).id, bank.id);
  assert.match(await settle(b, bankPay), /Povezana/);
  assert.equal(await tx.nalog.count({ where: scope }), journals);
  console.log("PASS bank statement exact match, double use denied, unlink/relink without new GL");
};
