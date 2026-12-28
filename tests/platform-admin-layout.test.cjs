/* eslint-disable @typescript-eslint/no-require-imports -- Local UI regression tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { sourceLoader } = require("./helpers/source-loader.cjs");

test("Centralna administracija koristi zajednički prikaz i zadržava provjeru pristupa", async () => {
  for (const security of [true, false]) {
    const load = sourceLoader({
      "@/lib/auth": { requireRole: async role => {
        assert.equal(role, "admin");
        return { korisnicko_ime: "Demo" };
      } },
      "@/lib/two-factor": { canManageSecurity: () => security },
      "@/app/actions": { logout: async () => {} },
      "@/components/ThemePicker": { ThemePicker: () => null },
      "next/navigation": { usePathname: () => "/admin/fiskalizacija/aplikacije" }
    });
    const layout = load("src/app/admin/layout.tsx").default;
    const html = renderToStaticMarkup(await layout({ children: "Sadržaj" }));
    assert.match(html, /class="accounting-ui platform-content">Sadržaj/);
    assert.equal(html.includes('href="/admin/bezbjednost"'), security);
    assert.equal(html.match(/aria-current="page"/g)?.length, 1);
    assert.match(html, /aria-expanded="false" aria-controls="platform-menu"/);
  }
});

test("Fiskalna platforma grupiše akcije i prikazuje četiri pokazatelja", async () => {
  const load = sourceLoader({
    "@/lib/auth": { requireRole: async () => ({ id: "admin" }) },
    "@/lib/prisma": { prisma: { firma: { findMany: async () => [] } } },
    "@/lib/fiscal-admin-api": { isFiscalApiConfigured: () => false },
    "./actions": { scanFiscalCertificateExpirations: async () => {} }
  });
  const page = load("src/app/admin/fiskalizacija/page.tsx").default;
  const html = renderToStaticMarkup(await page({}));
  const actions = html.match(/<div class="admin-actions">(.*?)<\/div>/)[1];
  assert.equal(actions.match(/href="\/admin\/fiskalizacija\//g)?.length, 3);
  assert.equal(html.match(/class="metric"/g)?.length, 4);
  assert.match(html, /<button type="submit" class="secondary-button">Pokreni provjeru sertifikata/);
});
