/* eslint-disable @typescript-eslint/no-require-imports -- Local UI regression tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

test("Sistem prikazuje dostupna podešavanja jednom i poštuje vidljivost bezbjednosti naloga", async () => {
  for (const security of [true, false]) {
    const load = sourceLoader({
      "@/lib/auth": { requireRole: async role => {
        assert.equal(role, "admin_agencije");
        return { rola: role };
      } },
      "@/lib/two-factor": { canManageSecurity: () => security }
    });
    const page = load("src/app/agencija/podesavanja/sistem/page.tsx").default;
    const { getSubNavigation } = load("src/lib/navigation.ts");
    const html = renderToStaticMarkup(await page());
    const links = Array.from(html.matchAll(/href="([^"]+)"/g), match => match[1]);
    const visible = getSubNavigation("podesavanja", "admin_agencije", new Set(), [], security)
      .map(item => item.href).filter(href => href !== "/agencija/podesavanja/sistem");
    assert.deepEqual(links.sort(), visible.sort());
  }
});

test("Enter u dnevniku vodi do završnog datuma pa primjenjuje filter, a prečice ostaju slobodne", () => {
  const layout = sourceLoader()("src/app/agencija/Administration.tsx").default;
  const keyDown = layout({}).props.onKeyDown;
  const original = global.HTMLInputElement;
  global.HTMLInputElement = class {};
  try {
    const calls = [];
    const form = {
      method: "get", matches: selector => selector === "[data-admin-filter]",
      querySelector: () => ({ focus: () => calls.push("do") }), requestSubmit: () => calls.push("filter")
    };
    const target = Object.assign(new HTMLInputElement(), {
      type: "date", name: "od", form, hasAttribute: () => false
    });
    const press = options => keyDown({
      target, currentTarget: { contains: () => true }, key: "Enter", nativeEvent: {}, preventDefault() {}, ...options
    });
    press();
    target.name = "do";
    press();
    press({ repeat: true });
    press({ ctrlKey: true });
    press({ nativeEvent: { isComposing: true } });
    for (const key of ["F8", "F9", "F10", "Escape", "Tab", "ArrowDown"]) press({ key });
    form.method = "post";
    press();
    assert.deepEqual(calls, ["do", "filter"]);
  } finally {
    if (original === undefined) delete global.HTMLInputElement;
    else global.HTMLInputElement = original;
  }
});
