import assert from "node:assert/strict";
import test from "node:test";
import { getPublicAppUrl } from "../src/lib/app-url";
import { internalRedirect } from "../src/lib/internal-redirect";
import { agencyMenuPath, getSectionFromPath, getActiveSubNavigation, getAgencyNavigation, getSubNavigation } from "../src/lib/navigation";

test("interni redirect ostavlja relativan Location iza reverse proxy-ja", () => {
  const response = internalRedirect("/agencija/robno?status=DRAFT");

  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/agencija/robno?status=DRAFT");
});

test("interni redirect odbija apsolutne i protocol-relative URL-ove", () => {
  assert.throws(() => internalRedirect("https://example.com/agencija"));
  assert.throws(() => internalRedirect("//example.com/agencija"));
});

test("produkcijski javni URL nikad ne koristi localhost", { concurrency: false }, () => {
  const env = process.env as Record<string, string | undefined>;
  const previousNodeEnv = env.NODE_ENV;
  const previousAppUrl = env.APP_URL;

  try {
    env.NODE_ENV = "production";
    env.APP_URL = "http://localhost:3004";
    assert.equal(getPublicAppUrl(), "https://knjigovodstvo.summasummarum.me");
  } finally {
    env.NODE_ENV = previousNodeEnv;
    env.APP_URL = previousAppUrl;
  }
});

test("radnik u glavnom meniju vidi samo module sa pravom pregleda", () => {
  const navigation = getAgencyNavigation(
    "korisnik_agencije",
    new Set(["robno:view"])
  );
  const sections = navigation.map((item) => item.section);

  assert.deepEqual(sections, ["dashboard", "robno"]);
  assert.equal(sections.includes("firme"), false);
  assert.equal(sections.includes("korisnici"), false);
  assert.equal(sections.includes("podesavanja"), false);
});

test("KIF/KUF je vidljiv sa pregledom bilo koje od dvije knjige", () => {
  const onlyKuf = getAgencyNavigation(
    "korisnik_agencije",
    new Set(["ulazni_racuni:view"])
  );
  const withoutBooks = getAgencyNavigation(
    "korisnik_agencije",
    new Set(["ulazni_racuni:create"])
  );

  assert.equal(onlyKuf.some((item) => item.section === "racuni"), true);
  assert.equal(withoutBooks.some((item) => item.section === "racuni"), false);
});

test("admin agencije zadržava kompletan meni bez eksplicitne matrice", () => {
  const navigation = getAgencyNavigation("admin_agencije");

  assert.equal(navigation.length, 17);
  assert.equal(new Set(navigation.map((item) => item.section)).size, 17);
  assert.equal(navigation.some((item) => item.section === "dokumentacija"), true);
  assert.equal(navigation.some((item) => item.section === "osnovna-sredstva"), true);
  assert.equal(navigation.some((item) => item.section === "zavrsni-racun"), true);
  assert.equal(navigation.some((item) => item.section === "korisnici"), true);
  assert.equal(navigation.some((item) => item.section === "irms"), true);
});

test("admin agencije vidi IRMS i sve njegove podmenije bez eksplicitnih dozvola", () => {
  const navigation = getAgencyNavigation("admin_agencije", new Set());
  const irms = navigation.find((item) => item.section === "irms");
  assert.equal(irms?.href, "/agencija/irms");
  assert.equal(irms?.label, "IRMS");

  const subNavigation = getSubNavigation("irms", "admin_agencije", new Set());
  assert.deepEqual(subNavigation.map((item) => item.href), [
    "/agencija/irms/prijave",
    "/agencija/irms/analiticka-kartica",
    "/agencija/irms/obaveze",
    "/agencija/irms/osiguranici"
  ]);
  for (const parent of ["/agencija/irms/prijave", "/agencija/irms/osiguranici"]) {
    const children = subNavigation.find((item) => item.href === parent)?.children;
    assert.ok(children?.length, "IRMS podmeni mora imati dostupne kategorije/poglede.");
    assert.equal(children.every((item) => item.href.startsWith(parent)), true);
  }
});

test("radnik ne vidi IRMS meni ni podmenije ni uz prava izvještaja i IRMS/wildcard vrijednosti", () => {
  for (const permissions of [
    new Set<string>(),
    new Set(["izvjestaji:view"]),
    new Set(["izvjestaji:view", "pdv:view", "plate:view", "irms:view", "irms:manage", "*"])
  ]) {
    assert.equal(getAgencyNavigation("korisnik_agencije", permissions).some((item) => item.section === "irms"), false);
    assert.deepEqual(getSubNavigation("irms", "korisnik_agencije", permissions), []);
  }
});

test("klijent ne vidi IRMS meni ni podmenije bez obzira na dostavljenu matricu dozvola", () => {
  for (const permissions of [new Set<string>(), new Set(["izvjestaji:view", "irms:view", "irms:manage", "*"])]) {
    assert.equal(getAgencyNavigation("klijent", permissions).some((item) => item.section === "irms"), false);
    assert.deepEqual(getSubNavigation("irms", "klijent", permissions), []);
  }
});

test("blagajna traži pregled putnih naloga; klijent nema ovaj meni", () => {
  assert.equal(getAgencyNavigation("korisnik_agencije", new Set(["putni_nalozi:view"])).some(i => i.section === "blagajna"), true);
  assert.equal(getAgencyNavigation("korisnik_agencije", new Set(["putni_nalozi:create"])).some(i => i.section === "blagajna"), false);
  assert.equal(getAgencyNavigation("klijent", new Set(["putni_nalozi:view"])).some(i => i.section === "blagajna"), false);
  const children = getSubNavigation("blagajna", "korisnik_agencije", new Set(["putni_nalozi:view"]))[0].children!;
  assert.equal(children.some(i => i.href.includes("podesavanja")), false);
  assert.equal(children.some(i => i.href.includes("novi=1")), false);
});

test("radnik vidi osnovna sredstva samo sa pravom pregleda", () => {
  const withView = getAgencyNavigation(
    "korisnik_agencije",
    new Set(["osnovna_sredstva:view"])
  );
  const withoutView = getAgencyNavigation(
    "korisnik_agencije",
    new Set(["osnovna_sredstva:create"])
  );

  assert.equal(withView.some((item) => item.section === "osnovna-sredstva"), true);
  assert.equal(withoutView.some((item) => item.section === "osnovna-sredstva"), false);
});

test("radnik ne vidi podešavanja unutar poslovnih modula", () => {
  for (const section of ["pos", "robno", "racuni", "pdv", "plate", "izvodi", "osnovna-sredstva", "zavrsni-racun"]) {
    const workerItems = getSubNavigation(section, "korisnik_agencije");
    const adminItems = getSubNavigation(section, "admin_agencije");

    assert.equal(workerItems.some((item) => item.href.includes("/podesavanja")), false);
    assert.equal(adminItems.some((item) => item.href.includes("/podesavanja")), true);
  }
});

test("KIF/KUF podmeni prati odvojena prava pregleda i unosa", () => {
  const items = getSubNavigation(
    "racuni",
    "korisnik_agencije",
    new Set(["izlazni_racuni:view", "ulazni_racuni:create"])
  );
  const hrefs = items.map((item) => item.href);

  assert.equal(hrefs.includes("/agencija/racuni/kif"), true);
  assert.equal(hrefs.includes("/agencija/racuni/pregled-kif"), true);
  assert.equal(hrefs.includes("/agencija/racuni/kuf"), false);
  assert.equal(hrefs.includes("/agencija/racuni/pregled-kuf"), false);
  assert.equal(hrefs.includes("/agencija/racuni/neproknjizeno"), true);
  assert.equal(hrefs.includes("/agencija/racuni/import"), true);
});

test("pravila knjiženja izvoda traže pravo administracije modula", () => {
  const withoutManage = getSubNavigation(
    "izvodi",
    "korisnik_agencije",
    new Set(["izvodi:view"])
  );
  const withManage = getSubNavigation(
    "izvodi",
    "korisnik_agencije",
    new Set(["izvodi:view", "izvodi:manage"])
  );

  assert.equal(
    withoutManage.some((item) => item.href === "/agencija/izvodi/pravila"),
    false
  );
  assert.equal(
    withManage.some((item) => item.href === "/agencija/izvodi/pravila"),
    true
  );
});

test("statistika aktivnosti radnika je samo u admin podmeniju", () => {
  const workerItems = getSubNavigation("dashboard", "korisnik_agencije");
  const adminItems = getSubNavigation("dashboard", "admin_agencije");

  assert.equal(workerItems.some((item) => item.href === "/agencija/aktivnosti"), false);
  assert.equal(adminItems.some((item) => item.href === "/agencija/aktivnosti"), true);
});

test("Gornji meni označava grupu i konkretnu stavku na oba nivoa", () => {
  const select = (section: string, path: string, query = "") => {
    const items = getSubNavigation(section, "admin_agencije");
    const { active, nested } = getActiveSubNavigation(items, path, new URLSearchParams(query));
    return [active?.label, nested?.label];
  };
  assert.deepEqual(select("nalozi", "/agencija/nalozi", "status=DRAFT"), ["Nacrti", undefined]);
  assert.deepEqual(select("nalozi", "/agencija/nalozi", "status=POSTED"), ["Pregled naloga", undefined]);
  assert.deepEqual(select("pos", "/agencija/pos/promet"), ["Izvještaji", undefined]);
  assert.deepEqual(select("pos", "/agencija/pos/promet/operateri"), ["Izvještaji", undefined]);
  assert.deepEqual(select("pos", "/agencija/pos/obrada"), ["Fiskalni računi", undefined]);
  assert.deepEqual(select("dashboard", "/agencija/rokovi"), ["Rokovi", undefined]);
  assert.deepEqual(select("robno", "/agencija/robno/nova-izlazna-faktura"), ["Prodaja", "Izlazne fakture"]);
  assert.deepEqual(select("robno", "/agencija/robno/nova-izlazna-faktura", "tip=avans"), ["Prodaja", "Avansni računi"]);
  assert.deepEqual(select("robno", "/agencija/robno/kalkulacije/123"), ["Nabavka", "Kalkulacije"]);
  assert.deepEqual(select("irms", "/agencija/irms/prijave"), ["Poreske prijave", "Sve"]);
  assert.deepEqual(select("irms", "/agencija/irms/prijave/pdv"), ["Poreske prijave", "PDV"]);
  assert.deepEqual(select("korisnici", "/agencija/korisnici", "tip=klijenti"), ["Klijenti", undefined]);
  assert.deepEqual(select("korisnici", "/agencija/korisnici"), ["Radnici", undefined]);
  assert.deepEqual(select("blagajna", "/agencija/blagajna/putni-nalozi", "novi=1"), ["Putni nalozi", "Novi nalog"]);
});

test("pomoćne stranice zadržavaju aktivan modul i karticu iz koje su otvorene", () => {
  for (const [route, tab] of [
    ["bilansi", "nalozi/bruto-bilans"],
    ["racuni/fiskalni-portali", "racuni/podesavanja"],
    ["fiskalna-dostava?iz=robno&racun=1", "robno/izlazne-fakture"],
    ["fiskalna-dostava?racun=1", "pos/racuni"],
    ["fiskalna-dostava?iz=racuni", "pos/racuni"],
    ["fiskalna-dostava", "pos/izvjestaji"]
  ]) {
    const [path, query] = route.split("?");
    const params = new URLSearchParams(query);
    const menu = agencyMenuPath("/agencija/" + path, params);
    const items = getSubNavigation(getSectionFromPath(menu), "admin_agencije");
    const { active, nested } = getActiveSubNavigation(items, menu, params);
    assert.equal((nested ?? active)?.href, "/agencija/" + tab, route);
  }
  const page = "/agencija/samo-pregled";
  assert.equal(agencyMenuPath(page, new URLSearchParams("moduli=ROBNO")), "/agencija/robno");
  assert.equal(getSectionFromPath(agencyMenuPath(page, new URLSearchParams())), "");
});
