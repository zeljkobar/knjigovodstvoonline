/* eslint-disable @typescript-eslint/no-require-imports -- Standalone regression with a disposable Next server. */
const assert = require("node:assert/strict");
const { createHash, randomBytes, randomUUID } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: pause } = require("node:timers/promises");
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");
const puppeteer = require("puppeteer");
const XLSX = require("xlsx");
const { seed, pdfText } = require("../tests/helpers/company-modules.cjs");

// This test commits fixtures so that a separate server can see them. Discard the DB after the test.
const url = new URL(process.env.TEST_DATABASE_URL);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && /^\/scope_test_browser_\d+$/.test(url.pathname));
assert.ok(!url.searchParams.has("host") || /^\/(private\/)?tmp\/[\w.-]+$/.test(url.searchParams.get("host")));
const db = new PrismaClient({ datasourceUrl: url.href });
const password = randomUUID();
const testFactorKey = randomBytes(32).toString("hex");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "summa-next-"));
let server, browser;
const port = 3500 + Math.floor(Math.random() * 1000);
const origin = "http://localhost:" + port;

async function start(ownerId) {
  // Copy only application sources. Never start with the developer's .env or Next cache.
  for (const file of ["src", "public", "package.json", "tsconfig.json", "next.config.ts"]) {
    fs.cpSync(file, path.join(dir, file), { recursive: true });
  }
  // A symlink can load two Next request contexts and break cookies() in route handlers.
  if (!fs.existsSync(path.join(dir, "node_modules"))) {
    fs.cpSync(path.resolve("node_modules"), path.join(dir, "node_modules"), {
      recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE
    });
  }
  const chrome = process.env.PUPPETEER_EXECUTABLE_PATH || await puppeteer.executablePath();
  server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: dir, env: {
      PUPPETEER_EXECUTABLE_PATH: chrome, PATH: process.env.PATH, HOME: dir, TMPDIR: dir, DATABASE_URL: url.href, APP_URL: origin,
      PLATFORM_ADMIN_ID: ownerId, ADMIN_SECURITY_EMAIL_MODE: "preview", SESSION_SECRET: randomUUID(), TOTP_ENCRYPTION_KEY: testFactorKey, NEXT_TELEMETRY_DISABLED: "1", PORTAL_BACKGROUND_DISABLED: "true",
      SEP_IN_PORTAL: "false", SUBSCRIPTION_ACCOUNTING_ENFORCEMENT: "false"
    }, stdio: ["ignore", "pipe", "pipe"]
  });
  let ready = false;
  server.stdout.on("data", chunk => { if (chunk.toString().includes("Ready in")) ready = true; });
  server.stderr.on("data", chunk => {
    const message = chunk.toString().split("\n").find(line => /Error|failed|EADDRINUSE/.test(line));
    if (message) console.error(message.slice(0, 180));
  });
  for (let i = 0; i < 200 && server.exitCode === null && !ready; i++) await pause(250);
  assert.ok(ready, "Local test server failed to start");
  browser = await puppeteer.launch({ headless: true, executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined });
}

async function login(person, token) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  await page.setRequestInterception(true);
  page.on("request", req => req.url().startsWith(origin + "/") || req.url().startsWith("data:") ? req.continue() : req.abort());
  await page.goto(origin, { waitUntil: "networkidle2" });
  await page.type('[name="korisnicko_ime"]', person.korisnicko_ime);
  await page.type('[name="lozinka"]', password);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => location.pathname !== "/");
  if (token) {
    await page.waitForSelector('input[autocomplete="one-time-code"]');
    await page.type('input[autocomplete="one-time-code"]', token());
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => location.pathname.startsWith("/admin"), { timeout: 30000 });
  }
  await page.waitForSelector("main, .admin-stack, .agency-shell");
  return page;
}
async function request(page, route, binary = false, headers = {}, form = null) {
  return page.evaluate(async (route, binary, headers, form) => {
    const response = await fetch(route, { credentials: "same-origin", cache: "no-store", headers,
      ...(form && { method: "POST", body: new URLSearchParams(form) }) });
    const data = binary ? Array.from(new Uint8Array(await response.arrayBuffer())) : await response.text();
    return { status: response.status, data, type: response.headers.get("content-type"), cache: response.headers.get("cache-control") };
  }, route, binary, headers, form);
}
async function choose(page, row) {
  const res = await request(page, "/agencija/kontekst?" + new URLSearchParams(row.scope), false, { "X-Workspace-Refresh": "1" });
  assert.equal(res.status, 204);
}
async function download(page, route, kind, target, others) {
  console.log("Checking download", route.replace(/[0-9a-f-]{36}/g, "[id]"));
  const response = await request(page, route, true);
  assert.equal(response.status, 200, route + " " + response.status);
  assert.match(response.cache, /no-store/);
  const bytes = Buffer.from(response.data);
  let content;
  if (kind === "xlsx") {
    const workbook = XLSX.read(bytes);
    content = workbook.SheetNames.map(name => XLSX.utils.sheet_to_csv(workbook.Sheets[name])).join("");
  } else if (kind === "pdf") {
    assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
    content = await pdfText(new Response(bytes));
  } else content = bytes.toString();
  assert.ok(content.includes(target), route + " missing " + target);
  for (const text of others) assert.ok(!content.includes(text), route + " wrong company");
}
async function checkDraftPages(page, own, manager) {
  const other = await login(manager);
  await choose(page, own);
  await choose(other, own);
  const type = await db.vrstaNaloga.findFirstOrThrow({ where: { sifra: "MANUAL", sistemska: true } });
  const counter = await db.firmaKonto.create({ data: {
    firma_id: own.scope.firma_id, sifra: "3000", naziv: "QA counter", tip_konta: "analiticko"
  } });
  const draft = broj => db.nalog.create({ data: {
    ...own.scope, vrsta_naloga_id: type.id, broj, sifra: "RACE-" + broj,
    datum: new Date("2026-01-02"), status: "DRAFT", kreirao_korisnik_id: manager.id,
    stavke: { create: [
      { konto_id: own.account.id, redni_broj: 1, duguje: "121.00" },
      { konto_id: counter.id, redni_broj: 2, potrazuje: "121.00" }
    ] }
  } });
  const edit = 'form:has(.journal-lines-table) button[type="submit"]';
  const post = 'form[data-journal-post-form] button[type="submit"]';
  const remove = id => 'form:has([name="nalog_id"][value="' + id + '"]) .table-button-danger';
  async function open(tab, id, list = false) {
    await tab.goto(origin + "/agencija/nalozi" + (list ? "?status=DRAFT" : "/" + id), { waitUntil: "networkidle2" });
    await tab.waitForSelector(list ? remove(id) : post);
  }
  async function submit(tab, selector, message) {
    await tab.click(selector);
    await tab.waitForFunction(expected => new URL(location.href).searchParams.get("poruka") === expected, {}, message);
  }
  for (const deleting of [true, false]) {
    const { id } = await draft(deleting ? 1 : 2);
    await open(page, id);
    await open(other, id, deleting);
    await submit(page, post, "nalog_proknjizen");
    await submit(other, deleting ? remove(id) : edit, "nalog_greska");
    const saved = await db.nalog.findUniqueOrThrow({ where: { id }, include: { stavke: { orderBy: { redni_broj: "asc" } } } });
    assert.equal(saved.status, "POSTED");
    assert.deepEqual(saved.stavke.map(line => [line.duguje.toFixed(2), line.potrazuje.toFixed(2)]),
      [["121.00", "0.00"], ["0.00", "121.00"]]);
    assert.equal(await db.auditLog.count({ where: { entitet_id: id, akcija: { in: ["delete_draft", "update_lines"] } } }), 0);
    console.log("PASS browser stale", deleting ? "delete" : "save", "after another session posted");
  }
  const { id } = await draft(3);
  await open(page, id);
  await open(other, id, true);
  await submit(page, edit, "stavke_sacuvane");
  await submit(other, remove(id), "nalog_promijenjen");
  await open(other, id, true);
  await submit(other, remove(id), "nalog_obrisan");
  assert.equal(await db.nalog.count({ where: { id } }), 0);
  console.log("PASS browser save, stale version and fresh draft deletion");
  await other.browserContext().close();
}

async function checkChartBrowser(user, manager, firm) {
  const owner = await user(null, "admin");
  const otp = require("otplib");
  const secret = otp.generateSecret();
  process.env.TOTP_ENCRYPTION_KEY = testFactorKey;
  const { sealSecret, newRecoveryCodes } = require("../tests/helpers/source-loader.cjs").sourceLoader()("src/lib/two-factor.ts");
  await db.drugiFaktor.create({ data: { korisnik_id: owner.id, tajna_sifrovana: sealSecret(owner.id, secret),
    aktivirano_at: new Date(), zadnji_korak: 0, rezervni_kodovi: newRecoveryCodes(owner.id).hashes } });
  await start(owner.id);
  const admin = await login(owner, () => otp.generateSync({ secret }));
  const base = "/admin/kontni-plan";
  const edit = async (page, path, before, after) => {
    const res = await page.goto(origin + path, { waitUntil: "networkidle2" });
    console.log("Chart", new URL(page.url()).pathname, res.status());
    assert.equal(res.status(), 200);
    const selector = 'tr[data-code="2430"]';
    assert.ok(await page.$eval(selector, (row, value) => row.textContent.includes(value), before));
    await page.click(selector + ' button[aria-haspopup="dialog"]');
    await page.waitForSelector("dialog[open]");
    await page.$eval('dialog input[name="naziv"]', input => { input.value = ""; });
    await page.type('dialog input[name="naziv"]', after);
    await page.click('dialog button[value="izmjena"]');
    await page.waitForFunction(value => document.querySelector('tr[data-code="2430"]')?.innerText.includes(value)
      && location.search.includes("poruka=sacuvano"), { timeout: 30000 }, after);
  };
  await admin.goto(origin+"/admin/mapiranje-konta?iz=1&u=2&q=430",{waitUntil:"networkidle2"});
  const row='tr[data-code="430"]';
  assert.match(await admin.$eval(row,r=>r.innerText),/4350/);
  await admin.click(row+' button[aria-haspopup="dialog"]');
  await admin.waitForSelector("dialog[open]");
  await admin.type('dialog textarea[name="opis"]'," QA");
  await admin.click('dialog button[value="snimi"]');
  await admin.waitForFunction(()=>location.search.includes("poruka=ok")&&document.querySelector('tr[data-code="430"]')?.innerText.includes("QA"),{timeout:30000});
  await edit(admin, base + "?plan=2&q=243", "Blagajna", "Globalna blagajna");
  assert.ok(await admin.$('a[href="/admin/kontni-plan"]'));
  await admin.click(".plan-schedule details:nth-child(2) summary");
  await admin.type('.plan-schedule [name="naziv"]', "Drugi period");
  await admin.$eval('.plan-schedule [name="od"]', input => { input.value = "2027-07-01"; });
  await admin.click('button[value="kopija"]');
  await admin.waitForFunction(() => document.querySelector('select[name="plan"]')?.selectedOptions[0]?.textContent.includes("Drugi period"), {timeout:30000});
  const page = await login(manager);
  await edit(page, "/agencija/podesavanja/kontni-plan?plan=2&q=2430", "Globalna blagajna", "Agencijska blagajna");
  await edit(page, "/agencija/firme/kontni-plan?plan=2&q=2430&firma=" + firm.id, "Agencijska blagajna", "Lokalna blagajna");
  const year = await db.poslovnaGodina.create({ data: {
    firma_id: firm.id, godina: 2027, datum_od: new Date("2027-01-01"), datum_do: new Date("2027-12-31")
  } });
  await choose(page, { scope: { firma_id: firm.id, poslovna_godina_id: year.id } });
  await admin.goto(origin+"/admin/seme-knjizenja?plan=2",{waitUntil:"networkidle2"});
  assert.equal(await admin.$$eval("[data-group]",rows=>rows.length),20);
  await admin.click("[name=potvrda]");
  await admin.click("button[value=activate]");
  await admin.waitForFunction(()=>location.search.includes("poruka=ok"),{timeout:30000});
  const selector='tr[data-key="KIF.21"]';
  for(const [tab,route,code,level] of [
    [admin,"/admin/seme-knjizenja","61283","Globalno"],
    [page,"/agencija/podesavanja/seme-knjizenja?nivo=agency","61293","Agencija"],
    [page,"/agencija/podesavanja/seme-knjizenja?nivo=company","60283","Firma"]
  ]){
    await tab.goto(origin+route+(route.includes("?")?"&":"?")+"plan=2&modul=KIF",{waitUntil:"networkidle2"});
    await tab.$eval(selector+" [name=vrijednost]",(input,c)=>{input.value=c;},code);
    await tab.click(selector+" button[value=save]");
    await tab.waitForFunction((q,v,l)=>location.search.includes("poruka=ok")&&document.querySelector(q+" strong")?.textContent===v&&document.querySelector(q)?.innerText.includes(l),{timeout:30000},selector,code,level);
  }
  await page.click(selector+" button[value=reset]");
  await page.waitForFunction(q=>document.querySelector(q+" strong")?.textContent==="61293"&&document.querySelector(q)?.innerText.includes("Agencija"),{timeout:30000},selector);
  await page.goto(origin+"/agencija/podesavanja/seme-knjizenja?plan=2&nivo=company",{waitUntil:"networkidle2"});
  const links=await page.$$eval("[data-group]",rows=>rows.map(row=>row.href));
  assert.equal(links.length,20);
  let checked=0;
  for(const link of links){
    const response=await page.goto(link,{waitUntil:"domcontentloaded",timeout:45000});
    assert.equal(response.status(),200,link);
    const count=await page.$$eval("tr[data-key]",rows=>rows.length);
    assert(count>0,link);
    checked+=count;
  }
  assert.equal(checked, 301);
  console.log("PASS all 20 modules, fields",checked);
  const costScope = { agencija_id: firm.agencija_id, firma_id: firm.id };
  const cardType = await db.racunVrsta.findFirst({where:{...costScope, dokument_tip:"KUF", sifra:"KARTICA"}})
    ?? await db.racunVrsta.create({data:{...costScope, dokument_tip:"KUF", sifra:"KARTICA", naziv:"Kartica"}});
  const cardBook = await db.kufBook.create({data:{...costScope, poslovna_godina_id:year.id, racun_vrsta_id:cardType.id,
    redni_broj:1, mjesec:5, internal_kuf_number:"TEST-KARTICA", kuf_date:new Date("2027-05-31")}});
  await page.goto(origin+"/agencija/racuni/kuf/"+cardBook.id,{waitUntil:"networkidle2",timeout:60000});
  const split = "#kuf-entry-form button[aria-expanded]";
  const toggle = () => page.$$eval(split, buttons => buttons.find(b => /Razrada troškova|Vrati na jedan konto/.test(b.innerText)).click());
  assert.equal(await page.$eval("[name=zapamti_konto]",el=>el.checked),true);
  await toggle();
  await page.waitForSelector("[name=razrada_iznos]");
  assert.equal((await page.$$("[name=razrada_iznos]")).length,2);
  await page.type("[name=razrada_iznos]","25,10");
  assert.match(await page.$eval("#kuf-entry-form",el=>el.innerText),/Raspoređeno 25,10/);
  await toggle();
  await page.waitForSelector("[name=razrada_iznos]",{hidden:true});
  console.log("PASS optional cost breakdown and account memory control");
  const forwarder = await db.komitent.create({data:{...costScope,scope:"COMPANY",naziv:"SpediterPrimjer"}});
  await db.firmaKomitent.create({data:{firma_id:firm.id,komitent_id:forwarder.id,tip_komitenta:"dobavljac"}});
  await page.select("#kuf-entry-form select[name=vat_transaction_type]", "IMPORT");
  const creditor = "#kuf-entry-form [name=carinska_obaveza]";
  await page.waitForSelector(creditor);
  assert.match(await page.$eval(creditor,el=>el.innerText),/4823[\s\S]+4330/);
  await page.select(creditor,"SPEDITER");
  const partnerInput = "#kuf-entry-form .partner-search-field:has([name=spediter_id])";
  await page.waitForSelector(partnerInput);
  await page.type(partnerInput+" input[placeholder]",forwarder.naziv);
  const option = partnerInput+" .partner-search-results button:not(.partner-search-create-option)";
  await page.waitForFunction((q, name) => document.querySelector(q+" strong")?.innerText === name, {}, option, forwarder.naziv);
  await page.click(option);
  await page.waitForFunction(id=>document.querySelector("[name=spediter_id]")?.value===id, {}, forwarder.id);
  assert.equal(await page.$eval("[name=vat_transaction_type]",el=>el.value),"IMPORT");
  assert.equal(await page.$eval("[name=dobavljac_id]",el=>el.value),"");
  await page.select(creditor,"CARINA");
  await page.waitForSelector("[name=spediter_id]",{hidden:true});
  assert.equal(await page.$eval("#kuf-entry-form",el=>new FormData(el).has("spediter_id")),false);
  console.log("PASS customs or forwarder per import, isolated partner search and cleanup");
  for(const path of ["robno/podesavanja","racuni/podesavanja","plate/podesavanja?sekcija=knjizenje"]){
    await page.goto(origin+"/agencija/"+path,{waitUntil:"networkidle2",timeout:60000});
    assert.match(await page.$eval("body",e=>e.innerText),/Aktivne su šeme kontnog plana/,path);
  }
  console.log("PASS browser global scheme activation, agency, firm and reset");
  await page.goto(origin+"/agencija/podesavanja/mapiranje-konta?nivo=company&iz=1&u=2&q=430",{waitUntil:"networkidle2"});
  assert.match(await page.$eval(row,r=>r.innerText),/QA/);
  assert.match(await page.$eval("body",r=>r.innerText),/Provjera šema/);
  await page.goto(origin+"/agencija/zavrsni-racun/uporedna-konta",{waitUntil:"networkidle2"});
  assert.match(await page.$eval("body",r=>r.innerText),/Uporedna konta/);
  await page.goto(origin + "/agencija/nalozi/novi", {waitUntil:"networkidle2"});
  for (const [date, name] of [["2027-06-30","Lokalna blagajna"], ["2027-07-01","Globalna blagajna"]]) {
    await page.$eval('input[name="datum"]', (input, day) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, day);
      input.dispatchEvent(new Event("input", {bubbles:true}));
    }, date);
    await page.waitForFunction(expected => document.querySelector('#konto-options option[value="2430"]')?.label.includes(expected),
      {timeout:10000}, name);
    assert.equal(await page.$('#konto-options option[value="243"]'), null);
    for (const [code,rate] of [["2700",21],["2710",7],["2711",15],["2740",21],["2750",7],["2751",15],["4700",21],["4710",7],["4711",15]]) {
      const label=await page.$eval('#konto-options option[value="'+code+'"]',option=>option.label);
      assert.ok(label.includes(rate+"%"),code);
    }
    for (const [code,name] of [["6128","van PDV-a"],["2421","Biznis kartica"],["5557","sudskih"],["60283","robe"],["61284","15%"],["61295","7%"],["6126","0%"],["61297","oslobođeni"]]) {
      const label=await page.$eval('#konto-options option[value="'+code+'"]',option=>option.label);
      assert.ok(label.includes(name),code);
    }
    assert.equal(await page.$('#konto-options option[value="6112"]'),null);
  }
  console.log("PASS journal account list changes at the mid-year boundary");
  await page.goto(origin + base, { waitUntil: "domcontentloaded" });
  assert.notEqual(new URL(page.url()).pathname, base);
  console.log("PASS chart browser: admin menu, global edit, clone, agency, company and route permissions");
}

async function run() {
  assert.equal(await db.agencija.count(), 0, "Use an empty migrated test database");
  const [a, b] = await Promise.all(["North", "South"].map(naziv => db.agencija.create({ data: { naziv } })));
  const hash = await bcrypt.hash(password, 10);
  const user = (agencija_id, rola) => db.korisnik.create({ data: { agencija_id, rola, korisnicko_ime: randomUUID(), lozinka_hash: hash } });
  const manager = await user(a.id, "admin_agencije");
  const otherManager = await user(b.id, "admin_agencije");
  const worker = await user(a.id, "korisnik_agencije");
  const client = await user(a.id, "klijent");
  const rows = [];
  for (const [index, tag] of ["ScopeAAA", "ScopeBBB", "ScopeCCC"].entries()) {
    const agencija_id = index === 2 ? b.id : a.id;
    const firm = await db.firma.create({ data: { agencija_id, naziv: "Firma" + (index + 1), pib: "9100000" + (index + 1) } });
    const year = await db.poslovnaGodina.create({ data: {
      firma_id: firm.id, godina: 2026, datum_od: new Date("2026-01-01"), datum_do: new Date("2026-12-31")
    } });
    const row = await seed(db, { agencija_id, firma_id: firm.id, poslovna_godina_id: year.id }, tag, index + 1);
    const account = await db.firmaKonto.create({ data: {
      firma_id: firm.id, sifra: "2000", naziv: "Konto" + tag, tip_konta: "analiticko"
    } });
    rows.push({ ...row, account, firm });
  }
  if (process.argv.includes("--chart-only")) return checkChartBrowser(user, manager, rows[0].firm);
  const [own, sibling, foreign] = rows;
  const firma_id = own.scope.firma_id;
  for (const person of [worker, client]) {
    await db.korisnikFirma.create({ data: { firma_id, korisnik_id: person.id } });
    const modules = ["nalozi", "izvjestaji", "izlazni_racuni", "ulazni_racuni", "pdv", "plate", "robno", "dokumentacija", "izvodi", "pos"];
    await db.korisnikPravo.createMany({ data: modules.flatMap(modul => (person === worker ? ["view", "export"] : ["view"])
      .map(akcija => ({ agencija_id: a.id, firma_id, korisnik_id: person.id, modul, akcija }))) });
  }
  await db.vrstaNaloga.create({ data: { agencija_id: b.id, sifra: "FOREIGN_TEST", naziv: "PrivateSouth" } });
  if (process.argv.includes("--pages-only")) return checkPages(manager, client, rows);
  await start();
  const page = await login(manager);
  console.log("PASS browser login");
  await checkDraftPages(page, own, manager);
  for (const row of [own, sibling]) {
    await choose(page, row);
    for (const route of ["/agencija/nalozi", "/agencija/pdv/podesavanja", "/agencija/izvodi/podesavanja"]) {
      const result = await page.goto(origin + route, { waitUntil: "domcontentloaded" });
      assert.equal(result.status(), 200);
      const text = await page.evaluate(() => document.body.textContent);
      assert.ok(text.includes("Tip" + row.tag), route + " missing journal type");
      assert.ok(!text.includes("PrivateSouth"));
      for (const other of rows) if (other !== row) assert.ok(!text.includes("Tip" + other.tag));
    }
    const others = rows.filter(r => r !== row).map(r => r.tag);
    for (const kind of ["kif", "kuf"]) {
      await download(page, "/api/racuni/export/" + kind, "xlsx", row.tag, others);
      await download(page, "/stampa/" + kind + "/pdf", "pdf", row.tag, others);
    }
    await download(page, "/stampa/nalozi/" + row.journal.id + "/pdf", "pdf", row.tag, others);
    await download(page, "/stampa/kartica-konta/pdf?konto=" + row.account.id, "pdf", row.tag, others);
    for (const report of ["bruto-bilans", "dnevnik-knjizenja"]) {
      await download(page, "/stampa/" + report + "/pdf", "pdf", row.firm.naziv,
        rows.filter(r => r !== row).map(r => r.firm.naziv));
    }
    await download(page, "/api/pdv/xml?mjesec=1", "xml", row === own ? "1001.0000" : "1002.0000", row === own ? ["1002.0000","1003.0000"] : ["1001.0000","1003.0000"]);
    console.log("PASS browser company selection, types, downloads", row.tag);
  }
  await choose(page, own);
  for (const row of [sibling, foreign]) {
    const id = row.scope.firma_id;
    const checks = [
      ["/agencija/irms/analiticka-kartica/pdf?od=2026-01-01&do=2026-01-31&firma_id=" + id, 403],
      ["/agencija/irms/prijave/detalji/" + row.irms.irms_id + "/pdf?firma_id=" + firma_id, 404],
      ["/agencija/izvodi/imap/prilog?firma=" + id, 404],
      ["/api/pazar-import/devices?firma=" + id, 400],
      ["/agencija/irms/prijave/preuzmi", 403, { "x-firma-id": id }, {}],
      ["/agencija/sep/preuzmi", 409, {}, { firma_id: id }],
      ["/agencija/zavrsni-racun/xml/preuzmi", 409, { "x-financial-xml": "1" },
        { firmaId: firma_id, godinaId: row.scope.poslovna_godina_id, potvrda: "on" }]
    ];
    for (const [route, expected, headers, body] of checks) {
      const result = await request(page, route, false, headers, body);
      assert.equal(result.status, expected, route + " " + result.status + " " + result.data.slice(0, 110));
      assert.ok(!result.data.includes(row.tag));
    }
  }
  console.log("PASS browser IRMS, SEP, IMAP, pazar and annual XML scope");
  const employee = await login(worker);
  await choose(employee, own);
  const checks = [
    ["nalozi", "Opis"], ["plate", "Ime"], ["izvodi", "Izvod"], ["robno/magacini", "Magacin"],
    ["racuni/pregled-kif", "Vrsta"], ["racuni/pregled-kuf", "Vrsta"]
  ];
  for (const [section, prefix] of checks) {
    const { status, data } = await request(employee, "/agencija/" + section);
    assert.equal(status, 200);
    assert.ok(data.includes(prefix + own.tag) && !data.includes(sibling.tag) && !data.includes(foreign.tag), section);
  }
  for (const row of [sibling, foreign]) {
    const rejected = await request(employee, "/stampa/nalozi/" + row.journal.id + "/pdf");
    assert.ok([403,404].includes(rejected.status));
    await choose(employee, row);
    for (const path of ["/api/racuni/export/kif", "/api/racuni/export/kuf", "/api/pdv/xml?mjesec=1",
      "/api/plate/ioppd/xml?mjesec=1&godina=2026", "/agencija/pos/promet/export", "/stampa/bruto-bilans/pdf"]) {
      const result = await request(employee, path);
      assert.ok([400,403,404].includes(result.status), path + " " + result.status);
      assert.ok(!result.data.includes(row.tag));
    }
    await choose(employee, own);
  }
  await db.fiscalCompanyLink.create({ data: { agencija_id: a.id, firma_id } });
  await db.korisnikFirma.updateMany({ where: { korisnik_id: worker.id }, data: {
    fiscal_portal_enabled: true, fiscal_portal_permissions: ["fiskalizacija:view", "robno:view", "fiskalna_dostava:create"]
  } });
  await db.korisnikPravo.create({ data: {
    agencija_id: a.id, korisnik_id: worker.id, firma_id, modul: "fiskalna_dostava", akcija: "create"
  } });
  const portal = await request(employee, "/api/portal/partners/search?q=PartnerScope");
  assert.equal(portal.status, 200);
  assert.deepEqual(JSON.parse(portal.data).results.map(p => p.naziv), ["Partner" + own.tag]);
  for (const row of rows) {
    for (const surface of ["AGENCY", "PORTAL"]) {
      const bytes = Buffer.from("%PDF-fixture-" + row.tag + surface);
      const draft = await db.fiskalnaDostava.create({ data: {
        ...row.scope, korisnik_id: row === own ? worker.id : row === sibling ? manager.id : otherManager.id,
        povrsina: surface, izvor: { type: "invoice", channels: ["OFFICE"] },
        naziv: "fixture.pdf", mime: "application/pdf", prilog: bytes, velicina: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"), expires_at: new Date(Date.now() + 3600000)
      } });
      for (const area of ["AGENCY", "PORTAL"]) {
        const reply = await request(employee, "/api/fiskalne-dostave/" + draft.id + "?povrsina=" + area, true);
        if (row === own && area === surface) {
          assert.equal(reply.status, 200);
          assert.match(reply.cache, /no-store/);
          assert.deepEqual(Buffer.from(reply.data), bytes);
        } else {
          assert.equal(reply.status, 404);
          assert.ok(!Buffer.from(reply.data).includes("%PDF-fixture"));
        }
      }
    }
  }
  console.log("PASS browser fiscal portal and 12 attachment checks");
  await db.korisnikFirma.updateMany({ where: { korisnik_id: worker.id }, data: { is_deleted: true } });
  assert.equal((await request(employee, "/api/racuni/export/kuf")).status, 400);
  const customer = await login(client);
  const inventory = await request(customer, "/klijent/robno/sifarnici");
  assert.ok(inventory.data.includes(own.tag) && !inventory.data.includes(sibling.tag) && !inventory.data.includes(foreign.tag));
  console.log("PASS worker, client, downloads and immediate revocation");
  if (process.argv.includes("--pages")) await checkPages(manager, client, rows);
}

async function stop() {
  if (browser) await browser.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill("SIGTERM");
    await exited;
  }
  browser = server = undefined;
}

async function checkPages(manager, client, [own, sibling, foreign]) {
  const failures = [];
  const selected = new Set(process.argv.slice(2).filter(arg => arg.startsWith("/")));
  let checked = 0;
  for (const area of ["agencija", "klijent"]) {
    const paths = fs.readdirSync("src/app/" + area, { recursive: true })
      .filter(file => path.basename(file) === "page.tsx" && !file.includes("["))
      .map(file => "/" + area + (file === "page.tsx" ? "" : "/" + path.dirname(file)))
      .filter(route => !selected.size || selected.has(route)).sort();
    // Bound the Next dev compiler's memory use and start each batch with a fresh session.
    for (let startAt = 0; startAt < paths.length; startAt += 60) {
      await stop();
      await start();
      const tab = await login(area === "agencija" ? manager : client);
      if (area === "agencija") await choose(tab, own);
      await tab.setJavaScriptEnabled(false);
      await tab.goto(origin, { waitUntil: "domcontentloaded" });
      await tab.setJavaScriptEnabled(true);
      const batch = paths.slice(startAt, startAt + 60);
      for (let i = 0; i < batch.length; i += 10) {
        await Promise.all(batch.slice(i, i + 10).map(async route => {
          const { status, data } = await request(tab, route);
          checked++;
          if (route === "/agencija/podesavanja/bezbjednost") {
            assert.ok(data.includes("Dvofaktorska prijava") && data.includes(manager.korisnicko_ime));
          }
          if (status !== 200 || data.includes(foreign.tag) || data.includes("PrivateSouth") ||
              (area === "klijent" && data.includes(sibling.tag)) || data.includes("NEXT_HTTP_ERROR_FALLBACK;500")) {
            failures.push({ route, status });
          }
        }));
        console.log("Checked", area, startAt + Math.min(i + 10, batch.length), "of", paths.length, failures);
      }
    }
  }
  assert.ok(checked && (!selected.size || selected.size === checked), "Unknown page selection");
  assert.deepEqual(failures, []);
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await db.$disconnect();
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
});
