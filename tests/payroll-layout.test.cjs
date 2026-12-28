/* eslint-disable @typescript-eslint/no-require-imports -- Render payroll forms with isolated fixtures. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

async function employees(params, { canTerminate = true, locked = false, canEdit = true, employee = {}, jobs = [] } = {}) {
  const empty = { findMany: async () => [] };
  const load = sourceLoader({
    "./_shared": { getPlateContext: async action => ({
      allowed: action === "view" || (action === "delete" && canTerminate) || (action === "update" && canEdit),
      user: { agencija_id: "agency", rola: "admin_agencije" }, firma: { id: "firm", naziv: "Demo" },
      godina: { id: "year", godina: 2026, zakljucena: locked }
    }) },
    "./actions": {},
    "@/lib/job-positions": { jobPositions: async () => jobs },
    "@/lib/prisma": { prisma: {
      plateRadnik: { findMany: async () => [{
        id: "employee", ime: "Ana", prezime: "Test", aktivan: true, zaposlen: true,
        updated_at: new Date("2026-01-01"), procenat_radnog_vremena: 100,
        neto_iznos_cent: 0, bruto_iznos_cent: 0, fiksni_dio_cent: 0, ...employee
      }] },
      plateSifraPrimanja: {findMany:async()=>[{id:"code",sifra:"001",kategorija:"REDOVAN_RAD",vrsta_obracuna_id:"net"}]},
      plateVrstaObracuna: {findMany:async()=>[{id:"net",input_type:"NET"},{id:"gross",input_type:"GROSS"}]}, otkazORadu: empty
    } }
  });
  const Page = load("src/app/agencija/plate/page.tsx").default;
  return renderToStaticMarkup(await Page({ searchParams: Promise.resolve(params) }));
}

test("Odjava je sklopljena i dostupna samo uz pravo odjave u otvorenoj godini", async () => {
  const html = await employees({});
  assert.match(html, /<details class="employee-termination"><summary[^>]*>Odjava<\/summary>/);
  assert.match(html, /name="verzija" value="2026-01-01T00:00:00.000Z"/);
  for (const options of [{ locked: true }, { canTerminate: false }]) {
    assert.doesNotMatch(await employees({}, options), /employee-termination|Odjavi i napravi dokument/);
  }
});

test("Spisak prikazuje dopunu prema vrsti obračuna i poštuje pravo izmjene i zaključanu godinu", async () => {
  const employee = { jmbg:"0101990123456", adresa:"Test", opstina:"Bar", mjesto_rada:"Bar",
    datum_pocetka:new Date("2026-01-01"), tip_ugovora:"NEODREDJENO", radno_mjesto_id:"job",
    podrazumijevana_vrsta_id:"gross", bruto_iznos_cent:75000, tekuci_racun:"123" };
  const jobs = [{id:"job",aktivno:true,naziv:"Demo",kvalifikacije:[{from:"2026-01-01",level:3}]}];
  assert.doesNotMatch(await employees({}, { employee, jobs }), /employee-notice/);
  const bankOnly = await employees({}, { employee:{...employee,tekuci_racun:null}, jobs });
  assert.match(bankOnly,/dopuni=virman/);
  assert.doesNotMatch(bankOnly,/dopuni=podaci/);
  const partial = { employee:{...employee,bruto_iznos_cent:0}, jobs };
  const html = await employees({},partial);
  assert.match(html,/edit=employee&amp;dopuni=podaci/);
  assert.match(html,/bruto iznos/);
  assert.doesNotMatch(html,/neto iznos/);
  for (const opts of [{canEdit:false},{locked:true}]) {
    const readOnly = await employees({},{...partial,...opts});
    assert.match(readOnly,/bruto iznos/);
    assert.doesNotMatch(readOnly,/dopuni=|edit=employee/);
  }
  assert.match(await employees({}, { employee, jobs:[{...jobs[0],kvalifikacije:[]}] }), /radna-mjesta\?edit=job#nivo-job/);
  assert.doesNotMatch(await employees({tab:"neaktivni"},{employee:{aktivan:false}}),/employee-notice/);
});

test("F8 na kartici zaposlenog označava isključivo čuvanje izmjene", async () => {
  assert.doesNotMatch(await employees({ novi: "1" }), /F8/);
  const edit = await employees({ edit: "employee" });
  assert.equal(edit.match(/aria-keyshortcuts="F8"/g)?.length, 1);
  assert.match(edit, /aria-keyshortcuts="F8">Sačuvaj izmjene <kbd>F8<\/kbd>/);
});

test("Novi obračun zadržava redosljed ručnih polja i nema prečicu za kreiranje", () => {
  const { PayrollCalculationForm } = sourceLoader()("src/app/agencija/plate/obracun/PayrollCalculationForm.tsx");
  for (const businessUnits of [[], [{ id: "unit", sifra: "01", naziv: "Bar" }]]) {
    const html = renderToStaticMarkup(createElement(PayrollCalculationForm, {
      defaultMonth: 2, defaultYear: 2026, businessUnits
    }));
    const fields = [...html.matchAll(/<(?:select|input|textarea)\b[^>]*name="([^"]+)"[^>]*>/g)];
    assert.deepEqual(fields.filter(([tag]) => !/readonly/i.test(tag)).map(([, name]) => name),
      ["kategorija", "mjesec", "godina", "datum_isplate", "fond_sati", ...(businessUnits.length ? ["poslovna_jedinica_id"] : []), "napomena"]);
    assert.doesNotMatch(html, /F8/);
  }
});

test("Link iz kalkulatora otvara samo traženo radno mjesto i polje za nivo", async () => {
  const load = sourceLoader({
    "@/lib/auth": { requireRole: async () => ({ agencija_id: "agency" }) },
    "@/lib/job-positions": { jobPositions: async () => ["first", "second"].map(id => ({
      id, naziv: id, opis_poslova: "Test", aktivno: true, source: "Agencijsko", version: "1"
    })) },
    "./actions": {}
  });
  const Page = load("src/app/agencija/plate/ugovori/radna-mjesta/page.tsx").default;
  const render = async edit => renderToStaticMarkup(await Page({searchParams:Promise.resolve({edit})}));
  const html = await render("second");
  assert.equal(html.match(/<details open=""/g)?.length, 1);
  assert.match(html, /<details open=""[^>]*><summary><strong>second<\/strong>.*id="nivo-second"/);
  assert.doesNotMatch(await render("unavailable"), /<details open=""/);
  const employee = await employees({ edit: "employee" });
  for (const id of ["radno-mjesto","radno-vrijeme","neto_iznos","bruto_iznos","minuli_rad_godina","koeficijent_slozenosti"]) {
    assert.ok(employee.includes('id="' + id + '"'), id);
  }
});
