/* eslint-disable @typescript-eslint/no-require-imports -- Local UI regression tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

test("Dostava razdvaja Enter za pretragu i unos, a Esc zatvara kontakt bez slanja", () => {
  const layout = sourceLoader()("src/app/agencija/fiskalna-dostava/layout.tsx").default({});
  const deliveryKey = layout.props.children.props.onKeyDown;
  const adminKey = layout.type({}).props.onKeyDown;
  const saved = { HTMLElement: global.HTMLElement, HTMLDetailsElement: global.HTMLDetailsElement, HTMLInputElement: global.HTMLInputElement };
  global.HTMLElement = class {};
  global.HTMLInputElement = class extends HTMLElement {};
  global.HTMLDetailsElement = class extends HTMLElement {};
  try {
    const calls = [];
    const control = selector => ({ focus: () => calls.push(selector) });
    const contact = Object.assign(new HTMLDetailsElement(), { open: true, querySelector: control });
    const form = {
      method: "get", matches: selector => selector === "[data-admin-filter]",
      requestSubmit: () => calls.push("search"), querySelector: control
    };
    const input = Object.assign(new HTMLInputElement(), {
      type: "text", name: "q", form, matches: selector => selector === ".admin-form input",
      closest: () => contact, hasAttribute: () => false
    });
    function press(options = {}) {
      const event = {
        target: input, currentTarget: { contains: () => true }, key: "Enter", nativeEvent: {},
        preventDefault() { this.defaultPrevented = true; }, ...options
      };
      deliveryKey(event);
      adminKey(event);
      return Boolean(event.defaultPrevented);
    }
    assert.ok(press());
    assert.ok(press({ repeat: true }));
    form.method = "post";
    input.type = "checkbox";
    input.name = "save_contact";
    assert.ok(press());
    input.name = "default_contact";
    assert.ok(press());
    assert.ok(press({ shiftKey: true }));
    assert.ok(press({ key: "Escape" }));
    assert.equal(contact.open, false);
    const button = Object.assign(new HTMLElement(), { matches: selector => selector.includes("button") });
    assert.equal(press({ target: button }), false);
    assert.ok(press({ target: button, repeat: true }));
    assert.equal(press({ target: new HTMLElement() }), false);
    for (const key of ["Tab", " ", "F8", "F9", "F10"]) assert.equal(press({ key }), false);
    assert.deepEqual(calls, ["search", 'input[name="contact_name"]', 'button[type="submit"]:enabled', "summary"]);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete global[key];
      else global[key] = value;
    }
  }
});

test("Prazna istorija računa samo vidljive dostave, a adresar razlikuje praznu pretragu", async () => {
  const load = sourceLoader({
    "@/lib/fiscal-delivery-context": {
      deliveryContext: async () => ({
        user: { agencija_id: "agency" }, firma: { id: "firm" }, channels: ["OFFICE"],
        year: { id: "year", datum_od: new Date(), datum_do: new Date() }
      }),
      deliveryAllowed: async () => true, deliveryBase: () => "/agencija/fiskalna-dostava"
    },
    "@/lib/fiscal-delivery-worker": {}, "@/lib/fiscal-delivery": {},
    "@/lib/prisma": { prisma: {
      fiskalniKontakt: { findMany: async () => [] },
      fiskalnaDostava: { findMany: async () => [{ izvor: { type: "invoice", channels: ["POS"] } }] }
    } }
  });
  const { FiscalDeliveryPage } = load("src/components/FiscalDeliveryPage.tsx");
  const page = await FiscalDeliveryPage({ surface: "AGENCY", query: { q: "primjer" }, action: async () => assert.fail() });
  const html = renderToStaticMarkup(page);
  assert.match(html, /Nema dostava za izabranu godinu/);
  assert.match(html, /Nema kontakata za ovu pretragu/);
  assert.match(html, /<form(?=[^>]*method="get")[^>]*data-admin-filter=""/);
  assert.match(html, /<kbd>Esc<\/kbd>/);
});

test("Povratak poslije pripreme dostave zadržava samo poznati izvor agencijskog menija", async () => {
  const load = sourceLoader({
    "next/navigation": { redirect: destination => { lastRedirect = destination; } },
    "next/cache": { revalidatePath() {} },
    "./fiscal-delivery-context": { deliveryContext: async () => ({}), deliveryBase: () => "/dostava" },
    "./fiscal-delivery-artifact": { prepareDelivery: async () => ({ id: "demo" }) },
    "./fiscal-delivery-worker": {},
    "./fiscal-delivery": {}
  });
  let lastRedirect;
  const { handleDeliveryAction } = load("src/lib/fiscal-delivery-actions.ts");
  for (const [surface, origin, expected] of [
    ["AGENCY", "robno", "&iz=robno"],
    ["AGENCY", "racuni", "&iz=racuni"],
    ["AGENCY", "nepoznato", ""],
    ["PORTAL", "robno", ""]
  ]) {
    const form = new FormData();
    form.set("op", "prepare");
    form.set("iz", origin);
    await handleDeliveryAction(surface, form);
    assert.equal(lastRedirect, "/dostava?dostava=demo" + expected);
  }
});
