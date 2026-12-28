/* eslint-disable @typescript-eslint/no-require-imports -- Node test runner. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const test = require("node:test");
const ts = require("typescript");
const { sourceLoader } = require("./helpers/source-loader.cjs");

// Each exception still goes through normal tenant and permission checks. A new
// endpoint must choose its service explicitly before it can join this list.
const otherActions = {
  "agencija/virmani/actions.ts": ["printManualPaymentOrders"],
  // The calculator builds the workbook in the browser. Only authorization and audit run here.
  "agencija/plate/kalkulator/actions.ts": ["authorizeSimulationExport"],
  "agencija/izvodi/podesavanja/mail-actions.ts": ["loadCompanyMailFolders"],
  "agencija/izvodi/imap/actions.ts": ["checkImapConnection"],
  "agencija/izvodi/imap/import-actions.ts": ["discoverMailImport"],
  "agencija/fiskalna-dostava/actions.ts": ["deliveryAction"],
  "agencija/pos/actions.ts": ["createAndFiscalizePosSale", "createAndFiscalizePosStorno", "retryPosFiscalization"],
  "agencija/pos/podesavanja/actions.ts": ["registerInitialCashDeposit"],
  "agencija/pos/smjene/actions.ts": ["openPosShift", "closePosShift"],
  "agencija/robno/izlazne-fakture/actions.ts": ["createOutgoingInvoice", "saveOutgoingInvoiceDraft",
    "updateOutgoingInvoiceHeader", "fiscalizeOutgoingInvoice", "finalizeOutgoingInvoice"],
  "agencija/robno/izlazne-fakture/[id]/storno/actions.ts": ["submitOfficeStorno"],
  "portal/dostava/actions.ts": ["deliveryAction"],
  "portal/pos/actions.ts": ["createAndFiscalizePortalPosSale", "createPortalPosStorno", "retryPortalPosFiscalization"],
  "portal/pos/smjene/actions.ts": ["openPortalPosShift", "closePortalPosShift"],
  "portal/fakture/actions.ts": ["createPortalOutgoingInvoice", "savePortalOutgoingInvoiceDraft",
    "updatePortalOutgoingInvoiceHeader", "fiscalizePortalOutgoingInvoice"],
  "portal/fakture/advance-actions.ts": ["saveInvoiceAdvance", "prepareInvoiceAdvanceSettlement",
    "submitInvoiceAdvanceSettlement", "finishInvoiceAdvanceAccounting"],
  "portal/podesavanja/actions.ts": ["updatePortalContactSettings", "updatePortalMainBankAccount",
    "updatePortalPosSettings", "registerPortalInitialCashDeposit"],
  "portal/_actions/catalog.ts": ["ItemGroup", "Item", "ItemPrice", "Customer"].flatMap(entity =>
    ["create", "update", "toggle"].map(action => action + "Portal" + entity))
};
const readPosts = new Set(["agencija/zavrsni-racun/xml/preuzmi",
  "api/inventory/calculations/mapr-preview", "api/irms/search", "api/portal/irms/search",
  "api/mapr/verify", "api/pazar-import/preview"]);
const catalogPosts = new Set(["api/portal/inventory/items/quick-create", "api/portal/partners/quick-create"]);

test("Izvoz simulacije plata traži pregled i izvoz za aktivnu firmu i godinu i bilježi odobrenje", async () => {
  const user = { id: "worker", agencija_id: "agency", rola: "korisnik_agencije" };
  const work = { firmaId: "firm", poslovnaGodinaId: "year" };
  const rights = new Set(["view", "export"]);
  const events = [];
  const load = sourceLoader({
    "@/lib/auth": { requireAnyRole: async roles => {
      assert.ok(roles.includes(user.rola) && !roles.includes("klijent"));
      return user;
    } },
    "@/lib/work-context": { readWorkContext: async () => work },
    "@/lib/prisma": { prisma: {
      firma: { findFirst: async ({ where }) => {
        assert.equal(where.agencija_id, user.agencija_id);
        return { id: where.id };
      } },
      poslovnaGodina: { findFirst: async ({ where }) => {
        assert.equal(where.firma_id, work.firmaId);
        return { id: where.id, zakljucena: true };
      } },
      korisnikFirma: { findFirst: async ({ where }) => {
        assert.equal(where.korisnik_id, user.id);
        assert.equal(where.firma.agencija_id, user.agencija_id);
        return { id: "assignment" };
      } },
      korisnikPravo: { findFirst: async ({ where }) => {
        assert.deepEqual(where, { agencija_id: user.agencija_id, korisnik_id: user.id,
          firma_id: work.firmaId, modul: "plate", akcija: where.akcija });
        return { dozvoljeno: rights.has(where.akcija) };
      } }
    } },
    "@/lib/audit": { auditLog: async event => events.push(event) }
  });
  const { authorizeSimulationExport } = load("src/app/agencija/plate/kalkulator/actions.ts");
  const scope = work.firmaId + work.poslovnaGodinaId;
  for (const right of ["view", "export"]) {
    rights.delete(right);
    assert.equal(await authorizeSimulationExport(scope), false);
    rights.add(right);
  }
  assert.equal(await authorizeSimulationExport("other" + work.poslovnaGodinaId), false);
  assert.equal(await authorizeSimulationExport(work.firmaId + "other"), false);
  assert.deepEqual(events, []);

  assert.equal(await authorizeSimulationExport(scope), true);
  assert.deepEqual(events, [{
    korisnikId: user.id, agencijaId: user.agencija_id, firmaId: work.firmaId, modul: "plate",
    akcija: "export_payroll_simulation", tipEntiteta: "Firma", entitetId: work.firmaId
  }]);
});

test("Računovodstvene akcije i rute imaju provjeru ili izričito izdvojenu namjenu", () => {
  for (const root of ["agencija", "klijent", "portal", "api"]) {
    for (const file of fs.readdirSync("src/app/" + root, { recursive: true })) {
      if (!/\.tsx?$/.test(file)) continue;
      const name = root + "/" + file.split(path.sep).join("/");
      const code = fs.readFileSync("src/app/" + name, "utf8");
      const route = name.endsWith("/route.ts");
      if (!route && !/["']use server["']/.test(code)) continue;
      const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
      for (const node of source.statements) {
        if (!node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
        if (!ts.isFunctionDeclaration(node)) {
          if (!route && ts.isVariableStatement(node)) assert.fail("Provjeriti akciju " + name);
          continue;
        }
        const action = node.name.text;
        const body = node.body.getText(source);
        const key = name + " " + action;
        if (!route) {
          if (otherActions[name]?.includes(action)) continue;
          assert.match(body, /^\{\s*await requireAccountingWrite\([^;]*\);/, key);
          continue;
        }
        const url = name.slice(0, -"/route.ts".length);
        if (action === "GET") {
          if (url === "api/pdv/xml") assert.match(body, /moduleDenied\(prisma, context.agencijaId, context.firma.id, \["PDV"\]/, key);
          if (!["api/dokumentacija/oauth", "api/dokumentacija/callback"].includes(url)) continue;
        }
        if (action === "POST" && readPosts.has(url)) continue;
        if (action === "POST" && catalogPosts.has(url)) assert.match(body, /salesCatalogAvailable\(/, key);
        else assert.match(body, /accountingWriteDenied\(/, key);
      }
    }
  }
});
