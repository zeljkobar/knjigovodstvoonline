/* eslint-disable @typescript-eslint/no-require-imports -- Local rollback fixture for check-tenant-isolation. */
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { NextRequest } = require("next/server");
const { isValidElement } = require("react");
const XLSX = require("xlsx");

async function pdfText(response) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(await response.arrayBuffer()), useSystemFonts: true });
  try {
    const doc = await task.promise;
    let result = "";
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      result += (await page.getTextContent()).items.map(item => item.str).join("");
    }
    return result.replace(/\s/g, "");
  } finally { await task.destroy(); }
}

async function seed(tx, scope, tag, index, year = 2026) {
  const { agencija_id, firma_id } = scope;
  const company = { agencija_id, firma_id };
  const datum = new Date(year + "-01-10");
  const partner = await tx.komitent.create({ data: { ...company, scope: "COMPANY", naziv: "Partner" + tag } });
  for (const kind of ["kif", "kuf"]) {
    const type = await tx.racunVrsta.create({ data: {
      ...company, dokument_tip: kind.toUpperCase(), sifra: "T" + index, naziv: "Vrsta" + tag
    } });
    const fields = { ...scope, redni_broj: 1, ["internal_" + kind + "_number"]: "K" + index };
    const book = await tx[kind + "Book"].create({ data: {
      ...fields, racun_vrsta_id: type.id, mjesec: 1, [kind + "_date"]: datum
    } });
    await tx[kind + "Entry"].create({ data: {
      ...fields, [kind + "_book_id"]: book.id, invoice_date: datum,
      ...(kind === "kif" ? { kupac_id: partner.id, customer_invoice_number: "Izlaz" + tag }
        : { dobavljac_id: partner.id, supplier_invoice_number: "Ulaz" + tag, receipt_date: datum })
    } });
  }
  const period = await tx.pdvPeriod.create({ data: {
    ...scope, mjesec: 1, datum_od: new Date(year + "-01-01"), datum_do: new Date(year + "-01-31")
  } });
  await tx.pdvPrijava.create({ data: {
    ...scope, pdv_period_id: period.id, stavke: { create: {
      sifra: "10", opis: "Test", kolona: "OUTPUT", redosljed: 10, sistemska_vrijednost: 1000 + index
    } }
  } });
  if (year !== 2026) return;
  const type = await tx.vrstaNaloga.create({ data: { firma_id, sifra: "T" + index, naziv: "Tip" + tag } });
  const journal = await tx.nalog.create({ data: { ...scope, vrsta_naloga_id: type.id, broj: 1, datum, opis: "Opis" + tag } });
  const bank = await tx.firmaBankovniRacun.create({ data: {
    ...company, naziv_banke: "Banka" + tag, broj_racuna: "51000000000000000" + index
  } });
  const statement = await tx.bankStatement.create({ data: {
    ...scope, company_bank_account_id: bank.id, statement_number: "Izvod" + tag, statement_date: datum
  } });
  await tx.plateRadnik.create({ data: { ...company, ime: "Ime" + tag, prezime: "Test" } });
  const order = await tx.virman.create({ data: { ...scope, nalogodavac_naziv: "Test", svrha_placanja: "Uplata" + tag, primalac_naziv: "Prima" + tag } });
  const asset = await tx.osnovnoSredstvo.create({ data: {
    ...company, inventarski_broj: "OS1", naziv: "Imovina" + tag, vrsta_imovine: "MATERIAL"
  } });
  await tx.magacin.create({ data: { ...company, sifra: "01", naziv: "Magacin" + tag } });
  await tx.poslovnaJedinica.create({ data: { ...company, sifra: "01", naziv: "Jedinica" + tag } });
  await tx.finansijskiIzvjestajArhiva.create({ data: { ...scope, naziv: "Bilans" + tag, snapshot: {} } });
  const irms = await tx.irmsPrijava.create({ data: {
    ...company, pib: "9100000" + index, irms_id: "100" + index, taxpayer_id: "10" + index, podaci: { tag }
  } });
  return { order, journal, asset, statement, irms, tag, scope };
}

// Inspect data actually passed to React, omitting React implementation details and handlers.
function pageData(tree) {
  return JSON.stringify(tree, (k, v) => isValidElement(v) ? v.props : typeof v === "bigint" ? String(v) : v) ?? "";
}

module.exports = async function checkModules({
  tx, load, login, select, own, sibling, foreign, worker, manager, other, client, grant, allowed, get, assignment, otherDoc, outside
}) {
  const { workerModules } = load("src/lib/module-policy.ts");
  const { configurablePermissionActions } = load("src/lib/permission-policy.ts");
  // Positive and negative checks use the same permissions, including stale grants to the unassigned company.
  await tx.korisnikPravo.createMany({ data: [own, sibling].flatMap(scope =>
    workerModules.flatMap(m => configurablePermissionActions.map(action => grant(worker, scope, m, action)))), skipDuplicates: true });
  for (const m of workerModules) {
    assert.equal(await allowed(worker, own, m), true, m);
    for (const action of configurablePermissionActions) {
      for (const scope of [sibling, foreign]) {
        for (const user of [client, worker]) assert.equal(await allowed(user, scope, m, action), false, m + " " + action);
      }
      assert.equal(await allowed(manager, foreign, m, action), false, m + " " + action);
    }
  }
  console.log("PASS permission matrix", workerModules.length, "modules", configurablePermissionActions.length, "actions");
  const first = await seed(tx, own, "ScopeAAA", 1);
  const second = await seed(tx, sibling, "ScopeBBB", 2);
  const third = await seed(tx, foreign, "ScopeCCC", 3);
  const records = [first, second, third];
  const previous = await tx.poslovnaGodina.create({ data: {
    firma_id: own.firma_id, godina: 2025, datum_od: new Date("2025-01-01"), datum_do: new Date("2025-12-31")
  } });
  const older = { ...own, poslovna_godina_id: previous.id };
  await seed(tx, older, "ScopeOLD", 4, 2025);
  for (const [user, scope, tag] of [[manager, own, first.tag], [manager, sibling, second.tag],
    [other, foreign, third.tag], [worker, own, first.tag], [manager, older, "ScopeOLD"]]) {
    await login(user);
    select(scope);
    const vat = await get("api/pdv/xml", "?mjesec=1");
    assert.equal(vat.status, 200);
    assert.match(vat.headers.get("cache-control"), /no-store/);
    const amount = 1001 + [first.tag, second.tag, third.tag, "ScopeOLD"].indexOf(tag);
    assert.ok((await vat.text()).includes("<Iznos10>" + amount + ".0000</Iznos10>"));
    for (const kind of ["kif", "kuf"]) {
      const result = await get("api/racuni/export/" + kind);
      assert.equal(result.status, 200);
      const book = XLSX.read(Buffer.from(await result.arrayBuffer()));
      const contents = book.SheetNames.map(s => XLSX.utils.sheet_to_csv(book.Sheets[s])).join("\n");
      assert.ok(contents.includes("Partner" + tag), kind + " " + tag);
      for (const mark of [first.tag, second.tag, third.tag, "ScopeOLD"]) {
        if (mark !== tag) assert.ok(!contents.includes(mark), kind + " unexpected " + mark);
      }
    }
  }
  console.log("PASS 5 PDV XML documents and 10 KIF/KUF workbooks, three companies, two years, actual cells");
  const page = async (path, search = {}, params = {}) => pageData(await load("src/app/" + path + "/page.tsx").default({
    searchParams: Promise.resolve(search), params: Promise.resolve(params)
  }));
  const pages = [
    ["nalozi", "Opis"], ["podesavanja/poslovne-jedinice", "Jedinica"], ["izvodi", "Izvod"],
    ["virmani", "Prima", { tab: "nacrti" }], ["plate", "Ime"], ["osnovna-sredstva", "Imovina"],
    ["robno/magacini", "Magacin"], ["zavrsni-racun/arhiva", "Bilans"],
    ["racuni/pregled-kif", "Vrsta"], ["racuni/pregled-kuf", "Vrsta"]
  ];
  for (const [user, target] of [[manager, first], [manager, second], [other, third], [worker, first]]) {
    await login(user);
    select(target.scope);
    for (const [path, prefix, search] of pages) {
      if (user === worker && path === "podesavanja/poslovne-jedinice") {
        await assert.rejects(page("agencija/" + path), /REDIRECT/);
        continue;
      }
      const result = await page("agencija/" + path, search);
      assert.ok(result.includes(prefix + target.tag), path + " missing " + prefix + target.tag);
      for (const row of records) if (row !== target) assert.ok(!result.includes(row.tag), path + " unexpected " + row.tag);
    }
  }
  console.log("PASS company pages", pages.length);
  const route = (path, id, query = "", options = {}) => {
    const url = "http://localhost/" + path.replace("[id]", id) + query;
    const method = options.method ?? "GET";
    return load("src/app/" + path + "/route.ts")[method](new NextRequest(url, options), { params: Promise.resolve({ id }) });
  };
  const post = (path, body, headers = {}) => route(path, "", "", {
    method: "POST", body: new URLSearchParams(body), headers: { origin: "http://localhost", ...headers }
  });
  // Local draft attachments only. No message is queued or sent.
  const drafts = [];
  for (const [scope, mark, user] of [[own, first.tag, worker], [sibling, second.tag, manager],
    [foreign, third.tag, other], [older, "ScopeOLD", worker]]) {
    for (const surface of ["AGENCY", "PORTAL"]) {
      const bytes = Buffer.from("%PDF-fixture-" + mark + surface);
      const draft = await tx.fiskalnaDostava.create({ data: {
        ...scope, korisnik_id: user.id, povrsina: surface, izvor: { type: "invoice", channels: ["OFFICE"] },
        naziv: "fixture.pdf", mime: "application/pdf", prilog: bytes, velicina: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"), expires_at: new Date(Date.now() + 3600000)
      } });
      drafts.push({ id: draft.id, scope, surface, bytes });
    }
  }
  async function attachments(surface) {
    for (const draft of drafts) {
      const response = await route("api/fiskalne-dostave/[id]", draft.id, "?povrsina=" + surface + "&inline=1");
      if (draft.scope === own && draft.surface === surface) {
        assert.equal(response.status, 200);
        assert.match(response.headers.get("cache-control"), /no-store/);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), draft.bytes);
      } else {
        assert.equal(response.status, 404);
        assert.ok(!(await response.text()).includes("%PDF-fixture"));
      }
    }
  }
  await attachments("AGENCY");
  const journalPdf = row => route("stampa/nalozi/[id]/pdf", row.journal.id);
  const removeOrder = async row => {
    const form = new FormData();
    form.set("delete_id", row.order.id);
    await assert.rejects(load("src/app/agencija/virmani/actions.ts").deleteManualPaymentOrder(form), /REDIRECT/);
    return (await tx.virman.findUniqueOrThrow({ where: { id: row.order.id } })).is_deleted;
  };
  for (const row of [second, third]) {
    await assert.rejects(page("agencija/nalozi/[id]", {}, { id: row.journal.id }), /NOT_FOUND|REDIRECT/);
    await assert.rejects(page("stampa/nalozi/[id]", {}, { id: row.journal.id }), /NOT_FOUND|REDIRECT/);
    await assert.rejects(page("agencija/osnovna-sredstva/[id]", {}, { id: row.asset.id }), /NOT_FOUND/);
    const editor = await page("agencija/izvodi/[id]/nalog", {}, { id: row.statement.id });
    assert.ok(!editor.includes(row.tag));
    const denial = await journalPdf(row);
    assert.ok([403, 404].includes(denial.status));
    assert.equal(await removeOrder(row), false);
    const doc = row === second ? otherDoc : outside;
    const denied = await route("api/dokumentacija/obrada", "", "", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        companyId: row.scope.firma_id, yearId: row.scope.poslovna_godina_id, userId: worker.id, id: doc.id
      })
    });
    assert.equal(denied.status, 403);
    const upload = await route("api/dokumentacija", "", "", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ operation: "prepare", yearId: row.scope.poslovna_godina_id })
    });
    assert.equal(upload.status, 400);
    assert.match((await upload.json()).message, /poslovnu godinu/);
    const switched = await route("agencija/kontekst", "", "?" + new URLSearchParams(row.scope),
      { headers: { "x-workspace-refresh": "1" } });
    assert.equal(switched.status, 204);
    const { ACTIVE_COMPANY_COOKIE, ACTIVE_YEAR_COOKIE } = load("src/lib/work-context.ts");
    for (const key of [ACTIVE_COMPANY_COOKIE, ACTIVE_YEAR_COOKIE]) assert.equal(switched.cookies.get(key)?.value, "");
    select(row.scope);
    for (const path of ["stampa/bruto-bilans/pdf", "stampa/dnevnik-knjizenja/pdf", "stampa/kif/pdf",
      "stampa/kuf/pdf", "stampa/kartica-konta/pdf", "agencija/pos/promet/export"]) {
      const response = await get(path);
      assert.ok([400, 403, 404].includes(response.status), path + " " + response.status);
      assert.ok(!(await response.text()).includes(row.tag));
    }
    select(own);
  }
  assert.equal(await removeOrder(first), true);
  assert.ok((await page("stampa/nalozi/[id]", {}, { id: first.journal.id })).includes(first.tag));
  // The regular run inspects the HTML input. The optional Chromium run also reads back the PDF.
  const print = await journalPdf(first);
  assert.equal(print.status, 200);
  assert.match(print.headers.get("cache-control"), /no-store/);
  for (const response of [print, await get("stampa/kif/pdf"), await get("stampa/kuf/pdf")]) {
    assert.equal(response.status, 200);
    const content = process.env.TEST_SCOPE_PDF === "true" ? await pdfText(response) : await response.text();
    assert.ok(content.includes(first.tag) && !content.includes(second.tag) &&
      !content.includes(third.tag) && !content.includes("ScopeOLD"), response.headers.get("content-disposition"));
  }
  if (process.env.TEST_SCOPE_PDF === "true") console.log("PASS Chromium PDF readback: journal, KIF, KUF");
  console.log("PASS detail views, six print/PDF routes, POS export denial and payment order changes");

  await login(manager);
  const irmsPath = "agencija/irms/prijave/detalji/[id]/pdf";
  assert.equal((await route(irmsPath, first.irms.irms_id, "?firma_id=" + own.firma_id)).status, 400); // no test certificate
  for (const row of [second, third]) {
    const scope = row.scope;
    const devices = await get("api/pazar-import/devices", "?firma=" + scope.firma_id);
    assert.equal(devices.status, 400);
    assert.equal((await devices.json()).devices, undefined);
    const card = await get("agencija/irms/analiticka-kartica/pdf", "?od=2026-01-01&do=2026-01-31&firma_id=" + scope.firma_id);
    assert.equal(card.status, 403);
    await assert.rejects(get("agencija/izvodi/imap/prilog", "?firma=" + scope.firma_id), /NOT_FOUND/);
    assert.equal((await route(irmsPath, row.irms.irms_id, "?firma_id=" + own.firma_id)).status, 404);
    assert.equal((await post("agencija/irms/prijave/preuzmi", {}, { "x-firma-id": scope.firma_id })).status, 403);
    assert.equal((await post("agencija/sep/preuzmi", { firma_id: scope.firma_id })).status, 409);
    for (const firmaId of [scope.firma_id, own.firma_id]) {
      const xml = await post("agencija/zavrsni-racun/xml/preuzmi", {
        firmaId, godinaId: scope.poslovna_godina_id, potvrda: "on"
      }, { "x-financial-xml": "1" });
      assert.equal(xml.status, 409);
    }
  }
  const list = await page("agencija/firme");
  assert.ok(list.includes("Firma A1") && list.includes("Firma A2") && !list.includes("Firma B1"));
  await assert.rejects(page("agencija/firme/[id]", {}, { id: foreign.firma_id }), /NOT_FOUND|REDIRECT/);
  console.log("PASS company administration, IMAP, IRMS, SEP and annual XML, no external service");

  await login(client);
  await tx.korisnikPravo.create({ data: grant(client, own, "robno", "view") });
  for (const scope of [sibling, foreign]) {
    select(scope);
    const data = await page("klijent/robno/sifarnici");
    assert.ok(data.includes(first.tag) && !data.includes(second.tag) && !data.includes(third.tag));
    await assert.rejects(page("agencija/plate"), /REDIRECT/);
  }
  await login(worker);
  const direct = load("src/lib/direct-portal.ts").getDirectPortalContext;
  const portal = () => get("api/portal/partners/search", "?q=PartnerScope");
  assert.equal((await portal()).status, 403);
  await tx.fiscalCompanyLink.create({ data: { agencija_id: own.agencija_id, firma_id: own.firma_id } });
  await tx.korisnikFirma.update({ where: { id: assignment.id }, data: {
    fiscal_portal_enabled: true, fiscal_portal_permissions: ["fiskalizacija:view", "robno:view", "fiskalna_dostava:create"]
  } });
  for (const scope of [sibling, foreign]) {
    select(scope);
    const context = await direct();
    assert.equal(context.state, "READY");
    assert.equal(context.firma.id, own.firma_id);
    const response = await portal();
    assert.equal(response.status, 200);
    // A company partner belongs to all years, unlike invoice entries.
    assert.deepEqual((await response.json()).results.map(r => r.naziv).sort(), ["Partner" + first.tag, "PartnerScopeOLD"]);
  }
  select(own);
  await attachments("PORTAL");
  console.log("PASS 16 attachment checks across two portals, agencies, companies and years");
  await tx.korisnikFirma.update({ where: { id: assignment.id }, data: { valid_to: new Date("2000-01-01") } });
  assert.equal((await portal()).status, 403);
  await tx.korisnikFirma.update({ where: { id: assignment.id }, data: {
    valid_to: null, fiscal_portal_enabled: false, fiscal_portal_permissions: []
  } });
  console.log("PASS client inventory, fiscal portal, separate grants, expiry and assignment");
  // Restore baseline grants used by the original restricted worker checks.
  await tx.korisnikPravo.deleteMany({ where: { korisnik_id: worker.id } });
  await tx.korisnikPravo.createMany({ data: [grant(worker, own, "nalozi", "view"),
    grant(worker, sibling, "nalozi", "view"), grant(worker, own, "dokumentacija", "view")] });
};

// Also used by the disposable Chromium and database regression checks.
module.exports.seed = seed;
module.exports.pdfText = pdfText;
