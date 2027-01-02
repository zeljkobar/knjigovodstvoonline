/* eslint-disable @typescript-eslint/no-require-imports -- Rollback-only PostgreSQL regression. */
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");
const { PrismaClient } = require("@prisma/client");
const { sourceLoader, transactionProxy } = require("../tests/helpers/source-loader.cjs");
const url = new URL(process.env.TEST_DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /_test(_|$)/.test(url.pathname));
process.env.DATABASE_URL = url.href;
const db = new PrismaClient();
const rollback = Error("ROLLBACK_SCHEMES");
const day = (value) => new Date(value + "T00:00:00Z");

async function check(tx) {
  const proxy = transactionProxy(tx);
  const admin = await require("../tests/helpers/platform-owner.cjs")(tx);
  const agency = await tx.agencija.create({ data: { naziv: "Plan A" } });
  const other = await tx.agencija.create({ data: { naziv: "Plan B" } });
  const firm = (agencija_id, naziv) => tx.firma.create({ data: { agencija_id, naziv, pdv_obveznik: true } });
  const a = await firm(agency.id, "A");
  const b = await firm(other.id, "B");
  const manager = await tx.korisnik.create({
    data: { agencija_id: agency.id, korisnicko_ime: randomUUID(), lozinka_hash: "disabled", rola: "admin_agencije" },
  });
  await require("../tests/helpers/accounting-subscription.cjs").accountingSubscription(tx, agency, manager);
  let actor = admin,
    activeYear;
  const load = sourceLoader({
    "@/lib/travel-routes.json": require("../src/lib/travel-routes.json"),
    "@/lib/prisma": { prisma: proxy },
    "@/lib/financial-report-export-context": {
      financialReportExportContext: async () => ({
        agencijaId: agency.id,
        firma: a,
        user: actor,
        godina: await tx.poslovnaGodina.findUnique({ where: { id: activeYear } }),
      }),
    },
    "@/lib/work-context": { readWorkContext: async () => ({ firmaId: a.id, poslovnaGodinaId: activeYear }) },
    "@/lib/permissions": {
      requirePermissionForUser: async () => assert.equal(actor.id,manager.id),
      hasAllPermissions: async () => actor.id === manager.id,
      hasPermission: async () => actor.id === manager.id,
    },
    "@/lib/auth": {
      requireAnyRole: async (roles) => {
        assert.ok(roles.includes(actor.rola));
        return actor;
      },
      requireRole: async (role) => {
        assert.equal(actor.rola, role, "denied");
        return actor;
      },
      isDirectFiscalTenantUser: () => false,
      getCurrentUser: async () => actor,
    },
    "@/lib/accounting-write": { requireAccountingWrite: async () => {},currentRestriction:async()=>null },
    "next/cache": { revalidatePath: () => {} },
    "next/headers": { headers: async () => new Headers() },
    "next/navigation": {
      redirect: (url) => {
        throw Object.assign(Error("redirect"), { url });
      },
    },
  });

  const target = a,
    user = manager,
    date = day;
  const targetYear = await tx.poslovnaGodina.create({
    data: { firma_id: a.id, godina: 2027, datum_od: date("2027-01-01"), datum_do: date("2027-12-31") },
  });
  activeYear = targetYear.id;
  const sibling = await firm(agency.id, "sibling");
  const controls = load("src/lib/scheme-controls.ts"),
    schemes = load("src/lib/posting-schemes.ts");
  const helper = load("src/lib/posting-template.ts");
  const { saveGlobalScheme, saveAgencyScheme, saveFirmScheme } = load("src/app/admin/seme-knjizenja/actions.ts");
  const ag = { agency: agency.id },
    local = { ...ag, firm: a.id };
  const get = (scope = {}) => schemes.loadScheme(tx, 2, scope);
  const act = async (fn, scope, values, expected = "ok") => {
    const form = new FormData();
    for (const [k, v] of Object.entries({
      plan: 2,
      modul: "GENERAL",
      firma: a.id,
      verzija: (await get(scope)).revision,
      radnja: "save",
      ...values,
    }))
      form.set(k, String(v));
    await assert.rejects(fn(form), (e) => {
      assert.equal(e.url?.split("poruka=")[1], expected, e.stack + " " + e.url);
      return true;
    });
  };
  assert.deepEqual([...controls.schemeIssues(await get(), await controls.schemeOptions(tx, 2, {}))], []);
  assert.equal(await schemes.activeScheme(tx, a.id, activeYear), null);
  await act(saveGlobalScheme, {}, { radnja: "activate" }, "prava");
  await act(saveGlobalScheme, {}, { radnja: "activate", potvrda: "on" });
  assert.equal(await schemes.activeScheme(tx, a.id, date("2026-12-31")), null);
  const change = { modul: "KIF", kljuc: "KIF.21", vrijednost: "61283" };
  await act(saveGlobalScheme, {}, change);
  const stale = (await get(local)).revision;
  actor = manager;
  await assert.rejects(saveGlobalScheme(new FormData()), /denied/);
  await act(saveFirmScheme, local, { ...change, firma: b.id }, "kontekst");
  await act(saveAgencyScheme, ag, { radnja: "activate", potvrda: "on" }, "prava");
  await act(saveAgencyScheme, ag, { ...change, vrijednost: "61293" });
  await act(saveFirmScheme, local, { ...change, verzija: stale }, "staro");
  await act(saveFirmScheme, local, { ...change, vrijednost: "612" }, "neispravno");
  await act(saveFirmScheme, local, { modul: "VAT", kljuc: "VAT.in.15", vrijednost: "2710" }, "neispravno");
  await act(saveFirmScheme, local, { ...change, vrijednost: "6123" });
  assert.equal((await get(local)).get("KIF.21"), "6123");
  assert.equal((await get({ ...ag, firm: sibling.id })).get("KIF.21"), "61293");
  assert.equal((await get({ agency: other.id, firm: b.id })).get("KIF.21"), "61283");
  await assert.rejects(get({ ...ag, firm: b.id }), /Nedostupna/);
  await act(saveFirmScheme, local, { ...change, radnja: "reset" });
  assert.equal((await get(local)).get("KIF.21"), "61293");
  assert.equal(await tx.semaKnjizenja.count({ where: { firma_id: a.id } }), 0);
  const buyer = await tx.komitent.create({ data: { naziv: "Partner", scope: "AGENCY", agencija_id: agency.id } });
  const rate = await tx.pdvStopa.create({
    data: { agencija_id: agency.id, sifra: "R21", naziv: "21", procenat: "21" },
  });
  for (const n of [7, 15, 0])
    await tx.pdvStopa.create({
      data: { agencija_id: agency.id, sifra: "R" + n, naziv: String(n), procenat: String(n) },
    });
  const localTypes = [];
  for (const doc of ["KIF", "KUF"])
    localTypes.push(
      await tx.racunVrsta.create({
        data: {
          agencija_id: agency.id,
          firma_id: a.id,
          dokument_tip: doc,
          sifra: doc === "KIF" ? doc : "VIRMANI",
          naziv: doc,
        },
      }),
    );
  const expense = await load("src/lib/chart-period.ts").postingAccount(tx, a.id, "5290", activeYear);
  const execution = { agencyId: agency.id, companyId: target.id, yearId: targetYear.id, userId: user.id };
  const post = load("src/lib/invoice-book-posting.ts").postInvoiceBookInContext;
  for (const [index, doc] of ["KIF", "KUF"].entries()) {
    const scope = { agencija_id: agency.id, firma_id: target.id, poslovna_godina_id: targetYear.id };
    const book = await tx[doc === "KIF" ? "kifBook" : "kufBook"].create({
      data: {
        ...scope,
        racun_vrsta_id: localTypes[index].id,
        redni_broj: 1,
        mjesec: 6,
        [doc === "KIF" ? "internal_kif_number" : "internal_kuf_number"]: doc + "-TEMPLATE",
        [doc === "KIF" ? "kif_date" : "kuf_date"]: date("2027-06-30"),
      },
    });
    const makeEntry = async (number) =>
      tx[doc === "KIF" ? "kifEntry" : "kufEntry"].create({
        data: {
          ...scope,
          [doc === "KIF" ? "kif_book_id" : "kuf_book_id"]: book.id,
          [doc === "KIF" ? "kupac_id" : "dobavljac_id"]: buyer.id,
          redni_broj: number,
          [doc === "KIF" ? "internal_kif_number" : "internal_kuf_number"]: doc + "-ENTRY-" + number,
          [doc === "KIF" ? "customer_invoice_number" : "supplier_invoice_number"]: "INVOICE-" + number,
          invoice_date: date("2027-06-12"),
          ...(doc === "KUF"
            ? { receipt_date: date("2027-06-12"), expense_account_id: expense.id }
            : { sep_automation: true }),
          total_base: "100",
          total_gross: "121",
          ...(doc === "KIF" ? { total_output_vat: "21" } : { total_input_vat: "21", deductible_vat: "21" }),
          tax_lines: {
            create: {
              vat_rate_id: rate.id,
              vat_rate_code: "R21",
              vat_rate_name: "21",
              vat_rate_percent: "21",
              tax_base: "100",
              ...(doc === "KIF"
                ? { output_vat_amount: "21" }
                : { input_vat_amount: "21", deductible_vat_amount: "21" }),
              total_with_vat: "121",
            },
          },
        },
      });
    const entry = await makeEntry(1);
    if (doc === "KUF") {
      await tx.$executeRawUnsafe("SAVEPOINT travelKuf");
      const hotel=await load("src/lib/chart-period.ts").postingAccount(tx,a.id,"5292",activeYear);
      await tx.kufEntry.update({where:{id:entry.id},data:{expense_account_id:hotel.id}});
      const ur=await post({documentType:"KUF",bookId:book.id,finalize:true},execution);
      assert(ur.ok,JSON.stringify(ur));
      const source=()=>tx.stavkaNaloga.findMany({where:{nalog_id:ur.journalId},orderBy:{redni_broj:"asc"}});
      const vat=()=>load("src/lib/pdv-service.ts").calculatePdvReturn({agencijaId:agency.id,firmaId:a.id,poslovnaGodinaId:activeYear,godina:2027,mjesec:6},tx);
      const before=await source(), beforeVat=await vat();
      const w=await tx.plateRadnik.create({data:{agencija_id:agency.id,firma_id:a.id,ime:"Putnik",prezime:"Test"}});
      const actions=load("src/app/agencija/blagajna/putni-nalozi/actions.ts");
      const perform=async(fn,values)=>{
        const form=new FormData();
        for (const [k,v] of Object.entries({firma_id:a.id,godina_id:activeYear,...values})) form.set(k,v);
        await assert.rejects(fn(form),e=>{if(!e.url)throw e;assert.match(decodeURIComponent(e.url),/poruka=/);return true;});
      };
      await perform(actions.saveTravel,{broj:"19",datum:"2027-06-12",status:"COMPLETED",radnikId:w.id,
        polazak:"2027-06-12T08:00",povratak:"2027-06-13T08:00",drzava:"ME",odrediste:"Bar",svrha:"Sastanak",
        odlazakPrevoz:"SLUŽBENO VOZILO",povratakPrevoz:"SLUŽBENO VOZILO",dnevnica:"30",
        vrsta_0:"hotel",iznos_0:"121",kuf_0:"on",kuf_broj_0:entry.internal_kuf_number,vrsta_1:"parking",iznos_1:"4.60"});
      const trip=await tx.putniNalog.findFirstOrThrow({where:{...scope,broj:"19"}});
      await perform(actions.postTravel,{id:trip.id,verzija:trip.updated_at.toISOString(),datum_knjizenja:"2027-06-13"});
      const journal=await tx.nalog.findFirstOrThrow({where:{...scope,izvorni_dokument_id:trip.id,status:"POSTED"}});
      assert.deepEqual(await source(),before);
      assert.deepEqual(await vat(),beforeVat);
      const rows=await tx.stavkaNaloga.findMany({where:{nalog_id:{in:[ur.journalId,journal.id]}},include:{firma_konto:true}});
      assert.deepEqual(rows.map(l=>[l.firma_konto.sifra,+l.duguje,+l.potrazuje]).sort(),
        [["5292",100,0],["2700",21,0],["4330",0,121],["5296",30,0],["5299",4.6,0],["4632",0,34.6]].sort());
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT travelKuf");
      console.log("PASS KUF hotel 100+21 once and unchanged PDV return, PN 30+4.60, 4632 only 34.60");
    }
    if (doc === "KIF") {
      const unit = await tx.jedinicaMjere.create({ data: { sifra: randomUUID(), naziv: "Komad", oznaka: "kom" } });
      const item = await tx.artikal.create({
        data: {
          agencija_id: agency.id,
          firma_id: a.id,
          sifra: "1",
          naziv: "QA",
          jedinica_mjere_id: unit.id,
          usluga: false,
        },
      });
      const invoice = await tx.fiskalniIzlazniRacun.create({
        data: {
          ...scope,
          kupac_id: buyer.id,
          broj: 1,
          interni_broj: "IF-1",
          broj_racuna: "IF-1",
          datum_racuna: date("2027-06-12"),
          datum_prometa: date("2027-06-12"),
          ukupno_osnovica: 100,
          ukupno_izlazni_pdv: 21,
          ukupno_sa_pdv: 121,
          stavke: {
            create: [true, false].map((proizvod, index) => ({
              redni_broj: index + 1,
              artikal_id: item.id,
              sifra_artikla: "1",
              naziv_artikla: "QA",
              jedinica_mjere: "kom",
              usluga: false,
              proizvod,
              kolicina: 1,
              jedinicna_cijena_bez_pdv: 50,
              jedinicna_cijena_sa_pdv: "60.5",
              osnovica: 50,
              pdv_iznos: "10.5",
              ukupno_sa_pdv: "60.5",
              pdv_stopa_sifra: "R21",
              pdv_stopa_naziv: "21%",
              pdv_stopa_procenat: 21,
            })),
          },
        },
      });
      const second = await makeEntry(2);
      await tx.kifEntry.update({
        where: { id: second.id },
        data: { source_id: invoice.id, source_type: "OUTGOING_INVOICE" },
      });
    }
    const result = await post({ documentType: doc, bookId: book.id, finalize: doc === "KIF" }, execution);
    assert.equal(result.ok, true, JSON.stringify(result));
    const posted = await tx[doc === "KIF" ? "kifEntry" : "kufEntry"].findUniqueOrThrow({ where: { id: entry.id } });
    const lines = await tx.stavkaNaloga.findMany({
      where: { nalog_id: posted.journal_id },
      include: { firma_konto: true },
    });
    assert(lines.every((line) => line.firma_konto.firma_id === target.id));
    assert.equal(
      lines.reduce(
        (n, line) => n + Math.round(Number(line.duguje) * 100) - Math.round(Number(line.potrazuje) * 100),
        0,
      ),
      0,
    );

    assert.deepEqual(
      lines.map((l) => l.firma_konto.sifra).sort(),
      doc === "KIF" ? ["2020", "2020", "4700", "4700", "61293", "61293"] : ["2700", "4330", "5290"],
    );
  }
  const customs = await tx.komitent.create({ data: { naziv: "Carina", scope: "AGENCY", agencija_id: agency.id } });
  await tx.firmaKomitent.create({ data: { firma_id: a.id, komitent_id: customs.id, tip_komitenta: "dobavljac" } });
  const key = "@partner.IMPORT_CUSTOMS_PAYABLE_ACCOUNT";
  await tx.semaKnjizenja.create({
    data: { firma_id: a.id, agencija_id: agency.id, plan_id: 2, kljuc: key, vrijednost: customs.id },
  });
  const scope = { agencija_id: agency.id, firma_id: a.id, poslovna_godina_id: activeYear };
  const book = await tx.kufBook.create({
    data: {
      ...scope,
      racun_vrsta_id: localTypes[1].id,
      redni_broj: 2,
      mjesec: 7,
      internal_kuf_number: "KUF-UVOZ",
      kuf_date: date("2027-07-31"),
    },
  });
  await tx.kufEntry.create({
    data: {
      ...scope,
      kuf_book_id: book.id,
      dobavljac_id: buyer.id,
      redni_broj: 2,
      internal_kuf_number: "KUF-UVOZ-1",
      supplier_invoice_number: "U-01",
      invoice_date: date("2027-07-12"),
      receipt_date: date("2027-07-12"),
      is_import: true,
      vat_transaction_type: "IMPORT",
      goods_value: 300,
      customs_base_amount: 300,
      customs_vat_amount: 43,
      carinski_pdv_7: 7,
      carinski_pdv_15: 15,
      total_base: 300,
      total_gross: 343,
      total_input_vat: 43,
      deductible_vat: 43,
    },
  });
  const postedImport = await post({ documentType: "KUF", bookId: book.id, finalize: false }, execution);
  assert.equal(postedImport.ok, true, JSON.stringify(postedImport));
  const dutyLines = await tx.stavkaNaloga.findMany({
    where: { nalog_id: postedImport.journalId },
    include: { firma_konto: true },
  });
  assert.deepEqual(
    Object.fromEntries(dutyLines.map((l) => [l.firma_konto.sifra, Number(l.duguje) - Number(l.potrazuje)])),
    { 1310: 300, 2740: 21, 2750: 7, 2751: 15, 4330: -43, 4340: -300 },
  );
  assert.equal(dutyLines.find((l) => l.firma_konto.sifra === "4330").komitent_id, customs.id);
  assert.equal(dutyLines.find((l) => l.firma_konto.sifra === "4340").komitent_id, buyer.id);
  assert.equal((await get({ ...ag, firm: sibling.id })).get(key), "");
  const live = await schemes.activeScheme(tx, a.id, activeYear);
  const vat = await helper.effectivePdvSettings(tx, a.id, activeYear, true);
  assert.equal(vat.pravila.find((r) => r.polje_sifra === "INPUT_VAT_R15").konto.sifra, "2711");
  assert.equal(vat.pravila.find((r) => r.polje_sifra === "IMPORT_VAT_7").konto.sifra, "2750");
  assert.equal(vat.vrsta_naloga.prefiks, "PDV");
  for (const key of ["VAT_PAYABLE", "VAT_CREDIT"])
    assert.equal(vat.pravila.find(r => r.polje_sifra === key).konto.sifra, "4790");
  await act(saveFirmScheme, local, { modul: "PDV", kljuc: "PDV.VAT_CREDIT", vrijednost: "2700" }, "neispravno");
  await act(saveFirmScheme, local, { modul: "PDV", kljuc: "PDV.VAT_PAYABLE", vrijednost: "4740" }, "neispravno");
  await require("../tests/helpers/pdv-closing.cjs")({ tx, load, scope, user, firma: a, poslovnaGodina: targetYear,
    buyer, day, post, execution, regular: localTypes[1], expense });
  const amounts = load("src/lib/pdv.ts").calculatePdvPostingAmounts(
    [],
    [{ entries: [{ vat_transaction_type: "IMPORT", customs_vat_amount: 43, carinski_pdv_7: 7, carinski_pdv_15: 15 }] }],
  );
  assert.deepEqual(
    [...amounts.values()].sort((a, b) => a - b),
    [7, 15, 21],
  );
  // Exercise the actual entry actions, posting and both deletion paths.
  const foreign = await tx.komitent.create({data:{naziv:"Ino",scope:"AGENCY",agencija_id:agency.id,is_foreign:true}});
  const invoices = load("src/app/agencija/racuni/actions.ts");
  const deletion = load("src/lib/kuf-entry-deletion.ts");
  const books = load("src/lib/invoice-book-deletion.ts");
  const settlements = load("src/lib/settlements.ts");
  const runAction = async (fn, data, expected) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(data))
      for (const item of [value].flat()) form.append(key, String(item));
    await assert.rejects(fn(form), e => {
      assert.ok(e.url?.includes("poruka=" + expected), e.stack + " " + e.url);
      return true;
    });
  };
  const issue = async (type, number, partner=buyer) => {
    const item=await tx.artikal.findFirstOrThrow({where:{firma_id:a.id,sifra:"1"}});
    const warehouse = type && await tx.magacin.create({data:{agencija_id:agency.id,firma_id:a.id,sifra:type,naziv:type,tip_prodaje:type}});
    if (warehouse) await tx.stanjeZaliha.create({data:{...scope,artikal_id:item.id,magacin_id:warehouse.id,kolicina:2,
      prosjecna_nabavna_cijena:70,nabavna_vrijednost:140,...(type==="RETAIL"?{maloprodajna_vrijednost:242,
        razlika_u_cijeni:60,ukalkulisani_pdv:42}:{})}});
    const sale=await tx.fiskalniIzlazniRacun.create({data:{...scope,kupac_id:partner.id,broj:number,
      interni_broj:"QA-"+number,broj_racuna:"QA-"+number,magacin_id:warehouse?.id,
      datum_racuna:day("2027-09-05"),datum_prometa:day("2027-09-05"),
      ukupno_osnovica:90,ukupno_izlazni_pdv:18.9,ukupno_sa_pdv:108.9,
      stavke:{create:{artikal_id:item.id,redni_broj:1,sifra_artikla:"1",naziv_artikla:"QA",jedinica_mjere:"kom",
        usluga:false,kolicina:1,jedinicna_cijena_bez_pdv:90,jedinicna_cijena_sa_pdv:108.9,osnovica:90,pdv_iznos:18.9,
        ukupno_sa_pdv:108.9,pdv_stopa_sifra:"R21",pdv_stopa_naziv:"21%",pdv_stopa_procenat:21}}}});
    const finish=load("src/app/agencija/robno/izlazne-fakture/actions.ts").finalizeOutgoingInvoice;
    const form={firma_id:a.id,faktura_id:sale.id};
    await runAction(finish,form,"zavrsena");
    await runAction(finish,form,"nije_nacrt");
    const entries = await tx.stavkaNaloga.findMany({where:{nalog:{...scope,izvorni_dokument_id:sale.id}},include:{firma_konto:true}});
    const values = Object.fromEntries(entries.map(row=>[row.firma_konto.sifra,Number(row.duguje)-Number(row.potrazuje)]));
    assert.deepEqual(values,{[partner.is_foreign?"2030":"2020"]:108.9,61293:-90,4700:-18.9,
      ...(type==="RETAIL"?{5010:70,1340:-121,1349:30,1344:21}:type?{5010:70,1320:-70}:{})});
    assert.equal(await tx.prometZaliha.count({where:{...scope,dokument_id:sale.id}}),type?1:0);
    if (warehouse) {
      const state = await tx.stanjeZaliha.findFirstOrThrow({where:{...scope,magacin_id:warehouse.id}});
      assert.deepEqual([state.kolicina,state.nabavna_vrijednost,state.maloprodajna_vrijednost,state.razlika_u_cijeni,state.ukalkulisani_pdv].map(Number),
        type==="RETAIL"?[1,70,121,30,21]:[1,70,0,0,0]);
    }
  };
  await tx.$executeRawUnsafe("SAVEPOINT sales");
  await issue("WHOLESALE",42,foreign);
  await issue("RETAIL",43);
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT sales");
  await tx.$executeRawUnsafe("SAVEPOINT pop");
  await require("../tests/helpers/stock-count.cjs")({tx,load,scope,user,day,runAction,rate,buyer,type:localTypes[0],execution,firma:a,poslovnaGodina:targetYear});
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT pop");
  await tx.$executeRawUnsafe("SAVEPOINT prn");
  await require("../tests/helpers/warehouse-transfer.cjs")({tx,load,scope,user,day,runAction,rate});
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT prn");
  await tx.$executeRawUnsafe("SAVEPOINT niv");
  await require("../tests/helpers/price-adjustment.cjs")({tx,load,scope,user,day,runAction,rate});
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT niv");
  await tx.$executeRawUnsafe("SAVEPOINT uvoz");
  await require("../tests/helpers/import-calculation.cjs")({tx,load,scope,user,buyer,foreign,day,runAction,invoices,rate,
    type:localTypes[1],firma:a,poslovnaGodina:targetYear});
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT uvoz");
  await tx.$executeRawUnsafe("SAVEPOINT avansi");
  await require("../tests/helpers/advance-vat.cjs")({tx,load,scope,user,buyer,foreign,day,runAction,invoices,
    type:localTypes[0],firma:a,poslovnaGodina:targetYear});
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT avansi");
  await tx.$executeRawUnsafe("SAVEPOINT kif_traka");
  {
    const ensure = load("src/lib/invoice-books.ts").ensureDefaultInvoiceBookTypes;
    await ensure(a.id,agency.id,user.id);
    await ensure(a.id,agency.id,user.id);
    const tapeType = await tx.racunVrsta.findFirstOrThrow({where:{firma_id:a.id,sifra:"KIF_TRAKA",sistemska:true}});
    const def = await helper.effectiveInvoiceType(tx,a.id,tapeType.id,activeYear);
    assert.deepEqual(def.kontiranjePravila.map(r=>[r.smjer,r.sifra_konta]),[["D","2020"],["P","2419"]]);
    const newBook = (type,n) => tx.kifBook.create({data:{...scope,racun_vrsta_id:type.id,redni_broj:n,
      mjesec:9,kif_date:day("2027-09-30"),internal_kif_number:"KIF-SEP-"+n}});
    const tape = await newBook(tapeType,30);
    const renderPage = async (name, props = {}) => {
      const page = load("src/app/agencija/" + name + "/page.tsx").default;
      const tree = await page({params:Promise.resolve({id:tape.id}),searchParams:Promise.resolve(props)});
      return new Response(await require("react-dom/server").renderToReadableStream(tree)).text();
    };
    const settings = await renderPage("racuni/podesavanja",{vrsta:tapeType.id});
    assert.match(settings,/Kupac<\/td><td>Duguje<\/td><td>2020/);
    assert.match(settings,/Pazar<\/td><td>Potražuje<\/td><td>2419/);
    assert.ok((await renderPage("podesavanja/sep-automatika")).includes('value="'+tapeType.id+'">KIF – računi u traci'));
    const input = await renderPage("racuni/kif/[id]",{unos:"pazar"});
    assert.match(input,/name="invoice_total"/);
    assert.doesNotMatch(input,/name="(vat_rate_id|revenue_account_code|output_vat_amount|vat_transaction_type)"|Unesi pazar/);
    const regular = await newBook(localTypes[0],31);
    const pdvInput = {agencijaId:agency.id,firmaId:a.id,poslovnaGodinaId:activeYear,godina:2027,mjesec:9};
    const calc = () => load("src/lib/pdv-service.ts").calculatePdvReturn(pdvInput,tx);
    const before = await calc();
    const form = {kif_book_id:tape.id,kupac_id:buyer.id,customer_invoice_number:"KUPAC-99",
      invoice_date:"2027-09-10",invoice_total:"120"};
    await runAction(invoices.createKifEntry,form,"kif_sacuvan");
    const entry=await tx.kifEntry.findFirstOrThrow({where:{kif_book_id:tape.id}});
    const tax={vat_rate_id:rate.id,tax_base:"100",output_vat_amount:"21"};
    await runAction(invoices.updateKifEntry,{...form,...tax,invoice_total:"121",kif_entry_id:entry.id,
      revenue_account_code:"6123"},"kif_izmijenjen");
    const updated=await tx.kifEntry.findUniqueOrThrow({where:{id:entry.id},include:{tax_lines:true}});
    assert.deepEqual([Number(updated.total_gross),Number(updated.total_output_vat),Number(updated.total_base),
      updated.tax_lines.length,updated.revenue_account_id,updated.payment_status],[121,0,0,0,null,"UNPAID"]);
    assert.deepEqual((await calc()).rows,before.rows);
    const stockAction = load("src/app/agencija/zavrsni-racun/obracun-zaliha/actions.ts").saveStock;
    const stockPage = () => renderPage("zavrsni-racun/obracun-zaliha",{start:"9",end:"9"});
    const stockAct = async (values, error) => {
      const form = new FormData();
      for (const [key,val] of Object.entries({firm:a.id,year:activeYear,kind:"STOCK_RETAIL",start:9,end:9,...values})) form.set(key,val);
      await assert.rejects(stockAction(form),e=>{
        if (!e.url) throw e;
        const params = new URL(e.url,"http://localhost").searchParams;
        if (error) assert.match(params.get("greska")||params.get("poruka")||"", error);
        else assert.equal(params.get("poruka"),values.action,e.url);
        return true;
      });
    };
    const readStock = (kind="STOCK_RETAIL",start=9,end=9)=>load("src/lib/stock-ledger.ts").stockPreview(tx,scope,kind,start,end);
    await stockAct({action:"mode",mode:"periodic",firm:b.id},/kontekst/);
    await stockAct({action:"mode",mode:"periodic"});
    await issue(null,44);
    const manual=await tx.vrstaNaloga.findFirstOrThrow({where:{sifra:"MANUAL",sistemska:true}});
    let number=400;
    const record=async (values,status="POSTED",source_type="MANUAL")=>{
      const stavke=[];
      for(const [code,value] of values) {
        const konto=await load("src/lib/chart-period.ts").postingAccount(tx,a.id,code,activeYear);
        stavke.push({konto_id:konto.id,duguje:Math.max(0,value),potrazuje:Math.max(0,-value),redni_broj:stavke.length+1});
      }
      return tx.nalog.create({data:{...scope,broj:++number*10,status,source_type,vrsta_naloga_id:manual.id,
        datum:day("2027-09-01"),stavke:{create:stavke}}});
    };
    await record([["1340",1210],["1344",-210],["1349",-300],["1320",1000],["2410",-1700]]);
    await record([["2419",60],["2410",-60]],"POSTED","OPENING_BALANCE");
    await record([["2419",80],["2410",-80]],"DRAFT");
    await record([["2410",40],["2419",-40]],"POSTED","BANK_STATEMENT");
    const pazar={...tax,invoice_total:"121",pazar_period_type:"DAILY",pazar_date:"2027-09-10",
      pazar_payment_method:"CASH",pazar_payment_amount:"121"};
    await runAction(invoices.createKifPazar,{...pazar,kif_book_id:tape.id},"kif_pazar_greska");
    await runAction(invoices.createKifPazar,{...pazar,kif_book_id:regular.id},"kif_pazar_sacuvan");
    for(const bookId of [regular.id,tape.id]){
      const result=await post({documentType:"KIF",bookId,finalize:true},execution);
      assert.ok(result.ok,JSON.stringify(result));
    }
    const after = await calc();
    assert.equal(after.kifBooks.length,1);
    assert.equal(Number(after.totals.totalOutput),21);
    const posted=await tx.stavkaNaloga.findMany({where:{kif_entry_id:{in:[after.kifBooks[0].entries[0].id,entry.id]}},
      include:{firma_konto:true},orderBy:{redni_broj:"asc"}});
    assert.deepEqual(posted.filter(l=>l.kif_entry_id===entry.id).map(l=>[l.firma_konto.sifra,
      Number(l.duguje),Number(l.potrazuje),l.komitent_id]),[["2020",121,0,buyer.id],["2419",0,121,null]]);
    assert.deepEqual(posted.filter(l=>l.firma_konto.sifra.startsWith("6")).map(l=>Number(l.potrazuje)),[100]);
    assert.deepEqual(posted.filter(l=>l.firma_konto.sifra.startsWith("47")).map(l=>Number(l.potrazuje)),[21]);
    assert.equal(posted.length,5);
    const preview = await readStock();
    await tx.$executeRawUnsafe("SAVEPOINT annual_stock");
    const yearly = await readStock("STOCK_RETAIL",1,12);
    assert.equal(yearly.source.sales,"121.00");
    await stockAct({action:"post",start:1,end:12,revision:yearly.revision,sales:"121",tax:"21"});
    const closed=await tx.nalog.findFirstOrThrow({where:{...scope,source_type:"STOCK_RETAIL",status:"POSTED"}});
    assert.equal(closed.razduzenje_od.toISOString().slice(0,10),"2027-01-01");
    assert.equal(closed.datum.toISOString().slice(0,10),"2027-12-31");
    assert.equal(await tx.nalog.count({where:{...scope,source_type:"STOCK_RETAIL",is_deleted:false}}),1);
    await stockAct({action:"post",revision:preview.revision,sales:"121",tax:"21"},/Postoji/);
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT annual_stock");
    assert.deepEqual([preview.source.sales,preview.source.tax,preview.source.balance],["121.00","21.00","1210.00"]);
    assert.match(await stockPage(),/Proknjiži razduženje/);
    const postMP={action:"post",sales:"121",tax:"21",revision:preview.revision};
    await stockAct({...postMP,tax:"20"},/osnov/);
    await stockAct({...postMP,revision:"old"},/promijenjeni/);
    await tx.$executeRawUnsafe("SAVEPOINT locked_stock");
    await tx.pdvPeriod.upsert({where:{firma_id_poslovna_godina_id_mjesec:{firma_id:a.id,poslovna_godina_id:activeYear,mjesec:9}},
      create:{...scope,mjesec:9,datum_od:date("2027-09-01"),datum_do:date("2027-09-30"),status:"LOCKED"}, update:{status:"LOCKED"}});
    await stockAct(postMP,/PDV period/);
    assert.equal(await tx.nalog.count({where:{...scope,source_type:"STOCK_RETAIL"}}),0);
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT locked_stock");
    await stockAct(postMP);
    const checkPosted=async (source_type,expected)=>{
      const nalog=await tx.nalog.findFirstOrThrow({where:{...scope,source_type,status:"POSTED",is_deleted:false},
        include:{stavke:{include:{firma_konto:true}}}});
      assert.deepEqual(Object.fromEntries(nalog.stavke.map(row=>[row.firma_konto.sifra,Number(row.duguje)-Number(row.potrazuje)])),expected);
      return nalog.id;
    };
    const mpID=await checkPosted("STOCK_RETAIL",{5010:70,1344:21,1349:30,1340:-121});
    await stockAct(postMP,/Postoji/);
    await stockAct({...postMP,start:1,end:12},/Postoji/);
    await stockAct({action:"mode",mode:"automatic"},/promijeniti/);
    const next=await readStock("STOCK_RETAIL",10,12);
    assert.deepEqual([next.source.sales,next.source.balance,next.source.margin,next.source.included],["0.00","1089.00","270.00","189.00"]);
    const vp=await readStock("STOCK_WHOLESALE");
    const postVP={action:"post",kind:"STOCK_WHOLESALE",revision:vp.revision};
    await stockAct(postVP,/popis/);
    await stockAct({...postVP,closing:"250"});
    await checkPosted("STOCK_WHOLESALE",{5010:750,1320:-750});
    assert.deepEqual((await calc()).rows,after.rows);
    const cancel={action:"cancel",id:mpID,reason:"Kontrola"};
    await tx.poslovnaGodina.update({where:{id:activeYear},data:{zakljucena:true}});
    await stockAct(cancel,/zaključana/);
    await tx.poslovnaGodina.update({where:{id:activeYear},data:{zakljucena:false}});
    await tx.$executeRawUnsafe("SAVEPOINT pdv_stock");
    await tx.pdvPeriod.upsert({where:{firma_id_poslovna_godina_id_mjesec:{firma_id:a.id,poslovna_godina_id:activeYear,mjesec:9}},
      create:{...scope,mjesec:9,datum_od:date("2027-09-01"),datum_do:date("2027-09-30"),status:"LOCKED"}, update:{status:"LOCKED"}});
    await stockAct(cancel,/PDV period/);
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT pdv_stock");
    await stockAct(cancel);
    assert.equal((await readStock()).source.balance,"1210.00");
    await stockAct(cancel,/posljednji/);
    await tx.$executeRawUnsafe("SAVEPOINT manual_cost");
    await record([["5010",70],["1340",-70]]);
    await stockAct(postMP,/postoji nalog/);
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT manual_cost");
    await record([["2419",121],["2410",-121]]);
    const manualTape = await readStock();
    assert.equal(manualTape.source.tax,"");
    await stockAct(postMP,/promijenjeni/);
    await stockAct({...postMP,revision:manualTape.revision,sales:"242",tax:"42",reason:"Ručna traka"});
    await checkPosted("STOCK_RETAIL",{5010:140,1344:42,1349:60,1340:-242});
    console.log("PASS stock ledger, actual KIF, debit 2419, period controls, manual tape, VAT unchanged, wholesale count and cancellation");
    console.log("PASS KIF_TRAKA 2027: gross-only manual create/edit + actual pazar, revenue 100 and VAT 21 once");
  }
  await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT kif_traka");
  const zero = await tx.pdvStopa.findFirstOrThrow({where:{agencija_id:agency.id,sifra:"R0"}});
  const salesBook = await tx.kifBook.create({data:{...scope,racun_vrsta_id:localTypes[0].id,redni_broj:3,
    mjesec:8,kif_date:day("2027-08-31"),internal_kif_number:"KIF-AUG"}});
  const cases = [["DOMESTIC","6126"],["EXEMPT","6127"],["NON_TAXABLE","6128"],["EXPORT","6130"]];
  for (const [i,[vat_transaction_type]] of cases.entries()) {
    await tx.kifEntry.create({data:{...scope,kif_book_id:salesBook.id,kupac_id:i===3?foreign.id:buyer.id,
      redni_broj:10+i,internal_kif_number:"KIF-"+i,customer_invoice_number:"SALE-"+i,
      invoice_date:day("2027-08-01"),vat_transaction_type,total_base:100,total_output_vat:0,total_gross:100,
      tax_lines:{create:{vat_rate_id:zero.id,vat_rate_code:zero.sifra,vat_rate_name:"0",vat_rate_percent:0,
        tax_base:100,output_vat_amount:0,total_with_vat:100}}}});
  }
  const mixed = await tx.fiskalniIzlazniRacun.findFirstOrThrow({where:{...scope,interni_broj:"IF-1"}});
  const zeroInvoice = await tx.fiskalniIzlazniRacun.create({data:{...scope,kupac_id:buyer.id,broj:2,interni_broj:"IF-2",broj_racuna:"IF-2",
    datum_racuna:day("2027-08-01"),datum_prometa:day("2027-08-01"),ukupno_osnovica:100,ukupno_izlazni_pdv:0,ukupno_sa_pdv:100}});
  const template=await tx.stavkaIzlazneFakture.findFirstOrThrow({where:{izlazna_faktura_id:mixed.id}});
  for (const [index,amount] of [40,60].entries()) {
    await tx.stavkaIzlazneFakture.create({data:{...template,id:randomUUID(),izlazna_faktura_id:zeroInvoice.id,
      redni_broj:index+1,oslobodjeno:index===0,jedinicna_cijena_bez_pdv:amount,jedinicna_cijena_sa_pdv:amount,
      osnovica:amount,pdv_iznos:0,ukupno_sa_pdv:amount,pdv_stopa_sifra:zero.sifra,pdv_stopa_procenat:0,pdv_stopa_naziv:"0%"}});
  }
  await tx.kifEntry.create({data:{...scope,kif_book_id:salesBook.id,kupac_id:buyer.id,redni_broj:14,
    source_type:"OUTGOING_INVOICE",source_id:zeroInvoice.id,internal_kif_number:"KIF-mix",customer_invoice_number:"SALE-MIX",
    invoice_date:day("2027-08-01"),vat_transaction_type:"DOMESTIC",total_base:100,total_output_vat:0,total_gross:100,
    tax_lines:{create:{vat_rate_id:zero.id,vat_rate_code:zero.sifra,vat_rate_name:"0",vat_rate_percent:0,
      tax_base:100,output_vat_amount:0,total_with_vat:100}}}});
  const saleResult = await post({documentType:"KIF",bookId:salesBook.id,finalize:false},execution);
  assert.equal(saleResult.ok,true,JSON.stringify(saleResult));
  const saleMix=await tx.stavkaNaloga.findMany({where:{nalog:scope,broj_dokumenta:"SALE-MIX"},include:{firma_konto:true}});
  assert.deepEqual(Object.fromEntries(saleMix.map(l=>[l.firma_konto.sifra,Number(l.potrazuje)])),{2020:0,6126:60,6127:40});
  for (const [i,[,account]] of cases.entries()) {
    const lines=await tx.stavkaNaloga.findMany({where:{nalog:scope,broj_dokumenta:"SALE-"+i},include:{firma_konto:true}});
    assert.deepEqual(lines.map(l=>l.firma_konto.sifra).sort(),[i===3?"2030":"2020",account]);
  }
  for (const [i, code] of ["VIRMANI","GOTOVINA","KARTICA","GOTOVINA"].entries()) {
    const cashOverride = i === 3;
    if (cashOverride) {
      await act(saveFirmScheme, local, { modul: "KUF", kljuc: "KUF.GOTOVINA.kind", vrijednost: "INCOMING_INVOICE" });
      assert.equal((await get({ ...ag, firm: sibling.id })).get("KUF.GOTOVINA.kind"), "CASH_REGISTER");
    }
    const type = i===0 ? localTypes[1] : cashOverride ? await tx.racunVrsta.findFirstOrThrow({
      where:{agencija_id:agency.id,firma_id:a.id,dokument_tip:"KUF",sifra:code}
    }) : await tx.racunVrsta.create({data:{
      agencija_id:agency.id,firma_id:a.id,dokument_tip:"KUF",sifra:code,naziv:code}});
    const payer = i!==2;
    await tx.firma.update({where:{id:a.id},data:{pdv_obveznik:payer}});
    const purchase = await tx.kufBook.create({data:{...scope,racun_vrsta_id:type.id,redni_broj:5+i,
      mjesec:9+i,kuf_date:day(["2027-09-30","2027-10-31","2027-11-30","2027-12-31"][i]),internal_kuf_number:"KUF-"+code+i}});
    for(const [j,supplier] of [buyer,foreign].entries()) {
      const number = "QA-"+i+"-"+j;
      const form = {kuf_book_id:purchase.id,dobavljac_id:supplier.id,supplier_invoice_number:number,
        invoice_date:"2027-09-10",receipt_date:"2027-09-10",invoice_total:"121",expense_account_code:"5290",
        vat_transaction_type:"DOMESTIC",vat_rate_id:rate.id,tax_base:"100",input_vat_amount:"21",
        non_deductible_vat_amount:"0",izbor_pamcenja:"1"};
      const split = { ...form,razrada_konto:"5557",razrada_iznos:["40,25",payer?"59,75":"80,75"] };
      if(!j) {
        await runAction(invoices.createKufEntry,{...split,razrada_iznos:["10","10"]},"kuf_razrada");
        await runAction(invoices.createKufEntry,{...split,razrada_konto:"5290"},"kuf_razrada");
        await runAction(invoices.createKufEntry,{...split,razrada_konto:"612"},"kuf_konto");
      }
      await runAction(invoices.createKufEntry, j ? form : split,"kuf_sacuvan");
      const where = {...scope,kuf_book_id:purchase.id,dobavljac_id:supplier.id};
      const entry=await tx.kufEntry.findFirstOrThrow({where});
      assert.equal(entry.automatski_placen, i>0);
      assert.equal(entry.payment_status, i ? "PAID":"UNPAID");
      assert.equal(Number(entry.deductible_vat),payer?21:0);
      assert.equal(Number(entry.non_deductible_vat),payer?0:21);
      assert.equal(await settlements.invoiceSettlementPaid(tx,"KUF",entry.id),i?12100:0);
      if(!j) {
        assert.equal(entry.razrada_troskova[1].centi,payer?5975:8075);
        const filter=load("src/lib/invoice-book-page.ts").bookSearch("5557").kuf;
        assert.equal(await tx.kufEntry.count({where:{...where,...filter}}),1);
        await runAction(invoices.updateKufEntry,{...form,kuf_entry_id:entry.id},"kuf_izmijenjen");
        assert.equal((await tx.kufEntry.findFirstOrThrow({where})).razrada_troskova,null);
        await runAction(invoices.updateKufEntry,{...split,kuf_entry_id:entry.id},"kuf_izmijenjen");
      }
      const pref=await tx.firmaKomitent.findFirstOrThrow({where:{firma_id:a.id,komitent_id:supplier.id}});
      assert.equal(pref.default_kuf_konto_sifra,null);
    }
    const res = await post({documentType:"KUF",bookId:purchase.id,finalize:false},execution);
    assert.equal(res.ok,true,JSON.stringify(res));
    const entries=await tx.kufEntry.findMany({where:{...scope,kuf_book_id:purchase.id},orderBy:{redni_broj:"asc"}});
    for (const [j,entry] of entries.entries()) {
      const lines=await tx.stavkaNaloga.findMany({where:{kuf_entry_id:entry.id},include:{firma_konto:true,nalog:{include:{vrsta_naloga:true}}}});
      const amounts=Object.fromEntries(lines.map(l=>[l.firma_konto.sifra,Number(l.duguje)-Number(l.potrazuje)]));
      assert.deepEqual(amounts,{[i===0?(j?"4340":"4330"):code==="GOTOVINA"?"2430":"2421"]:-121,...(payer?{"2700":21}:{}),
        ...(j?{"5290":payer?100:121}:{"5290":40.25,"5557":payer?59.75:80.75})});
      assert.equal(lines[0].nalog.vrsta_naloga.prefiks,code === "GOTOVINA" && !cashOverride ? "BLG" : "UR");
    }
    if(i>0){
      await deletion.deleteKufEntryInTransaction(tx,{id:entries[0].id,bookId:purchase.id,firmaId:a.id,
        agencijaId:agency.id,godinaId:activeYear,userId:user.id,reason:"Test",canDeleteJournal:true});
      assert.equal(await tx.stavkaNaloga.count({where:{kuf_entry_id:entries[0].id}}),0);
      const req={scope,user,kind:"KUF",bookId:purchase.id};
      const preview=await books.processBookDeletion(tx,req);
      await books.processBookDeletion(tx,req,{revision:preview.revision,reason:"Test brisanja"});
      assert.equal(await tx.kufEntry.count({where:{kuf_book_id:purchase.id,is_deleted:false}}),0);
    }
  }
  await tx.firma.update({where:{id:a.id},data:{pdv_obveznik:true}});
  console.log("PASS KIF zero, exempt, outside VAT, export, eight KUF combinations including inherited BLG, split edits, VAT and automatic payment deletion");
  await act(saveFirmScheme, local, { modul: "PAY", kljuc: "PAY.liability.SURTAX", vrijednost: "4519" }, "neispravno");
  await act(saveFirmScheme, local, { modul: "PAY", kljuc: "PAY.liability.TAX", vrijednost: "5200" }, "neispravno");
  const payroll = await helper.effectivePayrollSettings(tx, a.id, activeYear, "UGOVOR_O_DJELU", true);
  assert(payroll.pravila.every((r) => r.duguje_konto.sifra === "5220"));
  for(const [category, net] of [["REDOVAN_RAD","4500"],["UGOVOR_O_DJELU","4651"],["ZAKUP","4655"],["OSTALI_UGOVORI","4654"]]){
    const settings = await helper.effectivePayrollSettings(tx, a.id, activeYear, category, true);
    for(const rule of settings.pravila){
      const other = { NETO_ZA_ISPLATU:net, PRIREZ:"4534", SINDIKAT:"4695", PRIVREDNA_KOMORA:"4692" };
      assert.equal(rule.potrazuje_konto.sifra, other[rule.komponenta] ?? "4519");
    }
  }
  assert.equal((await helper.effectiveTravelSettings(tx, a.id, activeYear)).podaci.knjizenje.dnevnice, "5296");
  await require("../tests/helpers/asset-disposal.cjs")({tx,load,helper,user,scope,post,execution,buyer,type:localTypes[0],kufType:localTypes[1],zero,rate,day});
  const category = await helper.resolveTemplateAssetCategory(
    tx,
    agency.id,
    a.id,
    "scheme-SOFTVER",
    user.id,
    activeYear,
  );
  assert(category.konto_sredstva_id);
  const bank = await tx.firmaBankovniRacun.create({
    data: { firma_id: a.id, agencija_id: agency.id, naziv_banke: "QA", broj_racuna: "111-0000000000001-01" },
  });
  assert.equal(
    (await helper.effectiveBankSetting(tx, a.id, bank.id, true, activeYear)).bank_account_konto.sifra,
    "2410",
  );
  const forwarder = await tx.komitent.create({data:{naziv:"Špediter",scope:"AGENCY",agencija_id:agency.id}});
  const outsider = await tx.komitent.create({data:{naziv:"Druga firma",scope:"COMPANY",agencija_id:agency.id,firma_id:sibling.id}});
  const otherAgency = await tx.komitent.create({data:{naziv:"Druga agencija",scope:"AGENCY",agencija_id:other.id}});
  await act(saveFirmScheme, local, { modul: "BANK", kljuc: "BANK.transfer", vrijednost: "2419" }, "neispravno");
  await act(saveFirmScheme, local, { modul: "BANK", kljuc: "BANK.bank2.kind", vrijednost: "BANK_STATEMENT" }, "neispravno");
  await require("../tests/helpers/bank-schemes.cjs")({ tx, load, bank, scope, user });
  const bankAccount = await helper.effectiveBankSetting(tx,a.id,bank.id,true,activeYear);
  const flow = load("src/lib/pdv-period-flow.ts");
  const pdv = (op, month) => flow.mutatePdv({agencijaId:agency.id,user,firma:a,poslovnaGodina:targetYear},
    month,op,new FormData());
  for (const payer of [true,false]) {
    const month = payer ? 3 : 4;
    const date = day(payer ? "2027-03-15" : "2027-04-15");
    await tx.firma.update({where:{id:a.id},data:{pdv_obveznik:payer}});
    const purchase = await tx.kufBook.create({data:{...scope,racun_vrsta_id:localTypes[1].id,
      redni_broj:10+month,mjesec:month,internal_kuf_number:"CARINA-"+month,kuf_date:date}});
    const base = {
      kuf_book_id:purchase.id,dobavljac_id:foreign.id,supplier_invoice_number:"JCI-"+month,
      invoice_date:date.toISOString().slice(0,10),receipt_date:date.toISOString().slice(0,10),
      vat_transaction_type:"IMPORT",expense_account_code:"1310",customs_declaration_number:"MRN-"+month,
      goods_value:"290",customs_base_amount:"300",customs_duty_amount:"10",
      customs_vat_amount:"43",carinski_pdv_7:"7",carinski_pdv_15:"15",izbor_pamcenja:"1"
    };
    const direct = {...base,carinska_obaveza:"CARINA"};
    const via = {...base,carinska_obaveza:"SPEDITER",spediter_id:forwarder.id};
    for (const invalid of [base,{...direct,spediter_id:forwarder.id}, ...["",foreign.id,outsider.id,otherAgency.id].map(spediter_id=>({...via,spediter_id}))])
      await runAction(invoices.createKufEntry,invalid,"kuf_carinska_obaveza");
    assert.equal(await tx.kufEntry.count({where:{kuf_book_id:purchase.id}}),0);
    await runAction(invoices.createKufEntry,via,"kuf_sacuvan");
    const first=await tx.kufEntry.findFirstOrThrow({where:{kuf_book_id:purchase.id}});
    await runAction(invoices.updateKufEntry,{...direct,kuf_entry_id:first.id},"kuf_izmijenjen");
    const edited=await tx.kufEntry.findUniqueOrThrow({where:{id:first.id}});
    assert.equal(edited.spediter_id,null);
    assert.equal(edited.carinska_obaveza,"CARINA");
    assert.equal(Number(edited.deductible_vat),payer?43:0);
    assert.equal(Number(edited.non_deductible_vat),payer?0:43);
    await runAction(invoices.createKufEntry,{...via,supplier_invoice_number:"SP-"+month,
      customs_declaration_number:"SP-MRN-"+month,goods_value:"1000",customs_base_amount:"1050",customs_duty_amount:"50",
      customs_vat_amount:"220,50",carinski_pdv_7:"",carinski_pdv_15:"",customs_vat_rate_percent:"21"},"kuf_sacuvan");
    const second=await tx.kufEntry.findFirstOrThrow({where:{kuf_book_id:purchase.id,spediter_id:forwarder.id}});
    const result=await post({documentType:"KUF",bookId:purchase.id,finalize:true},execution);
    assert.equal(result.ok,true,JSON.stringify(result));
    const lines=await tx.stavkaNaloga.findMany({where:{nalog_id:result.journalId},include:{firma_konto:true}});
    const grouped=id=>Object.fromEntries(lines.filter(l=>l.kuf_entry_id===id).map(l=>[l.firma_konto.sifra,Number(l.duguje)-Number(l.potrazuje)]));
    assert.deepEqual(grouped(first.id),{1310:payer?290:333,5556:10,4340:-290,4823:-53,...(payer?{2740:21,2750:7,2751:15}:{})});
    assert.deepEqual(grouped(second.id),{1310:payer?1000:1220.5,5556:50,4340:-1000,4330:-270.5,...(payer?{2740:220.5}:{})});
    const customsLine = lines.find(l=>l.firma_konto.sifra==="4823");
    assert.equal(customsLine.komitent_id,null);
    assert.equal(lines.find(l=>l.firma_konto.sifra==="4330").komitent_id,forwarder.id);
    assert.ok(lines.filter(l=>l.firma_konto.sifra==="4340").every(l=>l.komitent_id===foreign.id));
    if (payer) {
      await pdv("refresh",month);
      const declaration=await tx.pdvPrijava.findFirstOrThrow({where:{...scope,pdv_period:{mjesec:month}},include:{stavke:true}});
      const rows=Object.fromEntries(declaration.stavke.map(r=>[r.sifra,Number(r.sistemska_vrijednost)]));
      assert.deepEqual([rows[20],rows[25],rows[26],rows[27],rows[28],rows[29]],[263.5,263.5,0,263.5,0,263.5]);
      const xml=load("src/lib/pdv-xml.ts").buildPdvXml(declaration.stavke);
      for(const field of [20,25,27,29]) assert.ok(xml.includes("<Iznos"+field+">263.5000"));
      await pdv("post",month);
      const posted=await tx.pdvPrijava.findUniqueOrThrow({where:{id:declaration.id}});
      assert.ok(posted.journal_id);
      const closing=await tx.stavkaNaloga.findMany({where:{nalog_id:posted.journal_id},include:{firma_konto:true}});
      for (const [code,amount] of [["2740",241.5],["2750",7],["2751",15]])
        assert.equal(Number(closing.find(l=>l.firma_konto.sifra===code).potrazuje),amount);
      assert.equal(Number(closing.find(l=>l.firma_konto.sifra==="4790").duguje),263.5);
      console.log("PASS KUF to PDV rows, XML and balanced closing journal on all three rates");
    }
    const statement=await tx.bankStatement.create({data:{...scope,company_bank_account_id:bank.id,
      bank_account_konto_id:bankAccount.bank_account_konto.id,statement_number:"9"+month,
      statement_date:date,total_outflow:"53",opening_balance:"53",closing_balance:"0",status:"READY",
      lines:{create:[{line_number:1,posting_date:date,description:"Uprava carina",direction:"OUTFLOW",
        outflow_amount:"53",posting_status:"READY",debit_account_id:customsLine.konto_id}]}}});
    const banking=await load("src/lib/bank-statement-service.ts").prepareBankStatementPosting(a.id,activeYear);
    const outcome=await banking.post([statement.id]);
    assert.equal(outcome.posted,1,JSON.stringify(outcome));
    const saved=await tx.bankStatement.findUniqueOrThrow({where:{id:statement.id}});
    const payment=await tx.stavkaNaloga.findFirstOrThrow({where:{nalog_id:saved.journal_id,konto_id:customsLine.konto_id}});
    assert.equal(Number(payment.duguje),53);
    assert.equal(Number(payment.potrazuje),0);
    console.log("PASS direct 4823, forwarder 4330 and bank debit 4823, VAT payer",payer);
  }
  await tx.firma.update({where:{id:a.id},data:{pdv_obveznik:true}});
  const getRows = (d, retail = false) =>
    helper.effectiveDefaultAccounts(tx, { where: { firma_id: a.id, dokument_tip: d } }, activeYear, retail);
  const settings = await getRows("OUTGOING_INVOICE");
  const build = load("src/lib/outgoing-invoice.ts").buildOutgoingInvoicePostingLines;
  const lines = [
    {},
    { proizvod: true },
    { usluga: true },
    { pdv_stopa_sifra: "R0", pdv_iznos: "0" },
    { pdv_stopa_sifra: "R0", pdv_iznos: "0", oslobodjeno: true },
  ].map((r) => ({ osnovica: "100", pdv_stopa_sifra: "R21", pdv_iznos: "21", ...r }));
  const result = build({ settings, lines, gross: 56300n, cogs: 0n });
  const baseScheme=schemes.combine(2,[]);
  for(const item of ["GOODS","PRODUCT","SERVICE"]) {
    for(const [rate,code] of Object.entries({21:"6123",15:"6124",7:"6125",0:"6126",EXEMPT:"6127"}))
      assert.equal(baseScheme.get("OUTGOING_INVOICE."+item+"."+rate),code);
  }
  const override=schemes.combine(2,[{kljuc:"OUTGOING_INVOICE.GOODS.21",vrijednost:"60283",firma_id:a.id}]);
  assert.equal(override.get("OUTGOING_INVOICE.GOODS.21"),"60283");
  assert.equal(override.get("OUTGOING_INVOICE.SERVICE.21"),"6123");
  for(const [treatment,code] of [["EXPORT","6130"],["NON_TAXABLE","6128"]])
    assert.deepEqual(build({settings,foreign:true,treatment,lines:[lines[3]],gross:10000n,cogs:0n}).map(r=>r.code),["2030",code]);
  assert.deepEqual(result.map((r) => r.code).sort(), ["2020", "4700", "6126", "6127", ...Array(3).fill((await get(local)).get("KIF.21"))].sort());
  assert.equal(
    result.reduce((s, r) => s + (r.direction === "D" ? r.amount : -r.amount), 0n),
    0n,
  );
  for (const retail of [true, false])
    assert.equal(
      (await getRows("CALCULATION", retail)).find((r) => r.namjena === "CALCULATION_GOODS").sifra_konta,
      retail ? "1340" : "1320",
    );
  for (const d of [
    "WAREHOUSE_TRANSFER",
    "STOCK_COUNT",
    "WRITE_OFF",
    "PRICE_ADJUSTMENT",
    "ADVANCE_INVOICE",
    "SUPPLIER_RETURN",
  ])
    assert((await getRows(d)).length >= 2);
  const advances = load("src/lib/advance-invoice-posting.ts").buildAdvancePostingLines(
    await getRows("ADVANCE_INVOICE"),
    [7, 15, 21].map((n) => ({ code: "R" + n, base: "100", vat: String(n) })),
    "343",
  );
  assert.deepEqual(advances.map((r) => r.code).sort(), ["2020", "4350", "4720", "4730", "4731"]);
  for (const retail of [true, false]) {
    const rows = load("src/lib/inventory-calculation.ts").buildCalculationPostingLines({
      settings: await getRows("CALCULATION", retail),
      retail,
      vatPayer: true,
      lines: [7, 15, 21].map((n) => ({
        rateCode: "R" + n,
        neto_fakturna_vrijednost: "100",
        ulazni_pdv_iznos: String(n),
        prodajna_vrijednost_sa_pdv: String(200 + n * 2),
        nabavna_vrijednost: "100",
        razlika_u_cijeni: "100",
        ukalkulisani_pdv_iznos: String(n * 2),
        zavisni_trosak: "0",
      })),
    });
    assert.deepEqual(rows.map((r) => r.accountCode).sort(), [
      ...(retail ? ["1340", "1344", "1349"] : ["1320"]),
      "2700",
      "2710",
      "2711",
      "4330",
    ]);
    assert.equal(
      rows.reduce((s, r) => s + (r.direction === "D" ? r.amount : -r.amount), 0n),
      0n,
    );
  }
  assert.equal(live.get("CLOSE.income"), "6990");
  assert.equal(await tx.auditLog.count({ where: { modul: "seme_knjizenja" } }), 6);
  assert.equal(await tx.auditLog.count({ where: { modul: "seme_knjizenja", akcija: "save",
    entitet_id: (await get(local)).byKey.get("KUF.GOTOVINA.kind").id, korisnik_id: manager.id } }), 1);
  await act(saveFirmScheme, local, change);
  const request = { modul: "KIF", radnja: "import", izvor: a.id, izbor: "KIF.21", "predlog.KIF.21": "61283" };
  await act(saveAgencyScheme, ag, { ...request, izvor: b.id }, "kontekst");
  await act(saveAgencyScheme, ag, { ...request, "predlog.KIF.21": "6123" }, "staro");
  await act(saveAgencyScheme, ag, request);
  assert.equal((await get(ag)).get("KIF.21"), "61283");
  assert.equal((await get(ag)).get(key), "");
  for (const group of Object.keys(load("src/lib/scheme-catalog.ts").modules)) {
    const preview = await controls.importCandidates(tx, 2, agency.id, a.id, group);
    assert(![...preview.values()].includes(customs.id));
  }
  await assert.rejects(load("src/lib/legacy-scheme.ts").requireLegacyScheme(), (e) =>
    e.url?.includes("seme-knjizenja"),
  );
  await act(saveFirmScheme, local, { modul: "VAT", kljuc: "VAT.in.7", vrijednost: "2760" });
  await act(saveAgencyScheme, ag, { modul: "VAT", kljuc: "VAT.in.21", vrijednost: "2760" }, "sukob");
  assert.equal((await get(ag)).get("VAT.in.21"), "2700");
  actor = admin;
  await act(saveGlobalScheme, {}, { radnja: "pause", potvrda: "on" });
  assert.equal(await schemes.activeScheme(tx, a.id, activeYear), null);
  console.log(
    "PASS admin, agency and firm exceptions, isolation, reset, stale revision, activation, audit, actual KIF/KUF, five revenue treatments, payroll, VAT, bank, travel, fixed assets and inventory",
  );
  throw rollback;
}
db.$transaction(check, { timeout: 60000 })
  .catch((e) => {
    if (e !== rollback) throw e;
  })
  .finally(() => db.$disconnect());
