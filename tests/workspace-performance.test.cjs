/* eslint-disable @typescript-eslint/no-require-imports -- Isolated server render tests. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { sourceLoader } = require("./helpers/source-loader.cjs");

test("Jedno čitanje po prikazu uz razdvojene firme, korisnike i svježe provjere u transakciji", async () => {
  // The node test runner has no React server dispatcher. Model the lifetime of
  // one render and compare arguments by identity, including the database client.
  let render = [];
  const cache = fn => (...args) => {
    const hit = render.find(item => item.fn === fn && args.length === item.args.length &&
      args.every((arg, i) => Object.is(arg, item.args[i])));
    if (hit) return hit.value;
    const value = fn(...args);
    render.push({ fn, args, value });
    return value;
  };
  let session = "a";
  let reads = 0, memberships = 0, grants = 0;
  const db = {
    korisnik: { findFirst: async ({ where }) => {
      reads++;
      return { id: where.id, rola: "korisnik_agencije", agencija_id: "agency", agencija: { aktivan: true } };
    } },
    korisnikFirma: { findFirst: async ({ where }) => {
      memberships++;
      assert.equal(where.firma.agencija_id, "agency");
      return where.firma_id === "foreign" ? null : { id: "valid" };
    } },
    korisnikPravo: { findMany: async ({ where }) => {
      grants++;
      assert.equal(where.dozvoljeno, true);
      assert.equal(where.agencija_id, "agency");
      return where.korisnik_id === "a" && where.firma_id === "first"
        ? [{ modul: "plate", akcija: "view" }] : [];
    } }
  };
  const load = sourceLoader({
    react: { ...require("react"), cache },
    "@/lib/prisma": { prisma: db },
    "@/lib/session": { readSession: async () => session && { korisnikId: session } }
  });
  const { getCurrentUser } = load("src/lib/auth.ts");
  const { hasPermission } = load("src/lib/permissions.ts");
  const [a, same] = await Promise.all([getCurrentUser(), getCurrentUser()]);
  assert.equal(a, same);
  assert.equal(reads, 1);
  const view = { modul: "plate", akcija: "view", firmaId: "first" };
  assert.deepEqual(await Promise.all([hasPermission(a, view), hasPermission(a, { ...view, akcija: "export" })]), [true, false]);
  assert.deepEqual([memberships, grants], [1, 1]);
  assert.equal(await hasPermission(a, { ...view, firmaId: "second" }), false);
  assert.equal(await hasPermission(a, { ...view, firmaId: "foreign" }), false);
  assert.equal(await hasPermission({ ...a, id: "b" }, view), false);
  assert.equal(grants, 3);

  const tx = { ...db, korisnikFirma: { findFirst: async () => null } };
  assert.equal(await hasPermission(a, view, tx), false);
  session = null;
  assert.equal(await getCurrentUser(tx), null);
  render = [];
  assert.equal(await getCurrentUser(), null);
  session = "b";
  render = [];
  assert.equal(await hasPermission(await getCurrentUser(), view), false);
  assert.equal(reads, 2);
  assert.equal(grants, 4);
});

test("Isti prikaz datuma i iznosa u knjigama i dnevniku", () => {
  const formats = sourceLoader()("src/lib/report-format.ts");
  for (const n of [-1234567.89, -0, 0, 0.01, 1000, 123456789.01]) {
    const options = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    assert.equal(formats.localAmount(n), n.toLocaleString("sr-Latn-ME", options));
    assert.equal(formats.bookAmount(n), n.toLocaleString("de-DE", options));
  }
  for (const date of [new Date("2026-12-31T23:55Z"), new Date("2026-03-29T01:00Z")]) {
    assert.equal(formats.localDate(date), date.toLocaleDateString("sr-Latn-ME"));
    assert.equal(formats.journalDate(date), date.toLocaleDateString("sr-Latn-ME", { timeZone: "UTC" }));
  }
});

test("Stranice KIF/KUF knjige zadržavaju filtere, ograničavaju veličinu i obrađuju prazan rezultat", () => {
  const load = sourceLoader({ "@/lib/prisma": { prisma: {} } });
  const { bookFilter, bookSearch, bookWindow } = load("src/lib/invoice-book-page.ts");
  const { bookLink } = load("src/components/InvoiceBookPager.tsx");
  for (const size of [25, 50, 100]) {
    const view = bookWindow(bookFilter({ q: "  100%_A & B  ", strana: "999", po_strani: String(size) }), 201);
    assert.equal(view.skip, 200);
    assert.equal(view.take, size);
    assert.equal(view.q, "100%_A & B");
    const params = new URL(bookLink("/book", view, { status: "DRAFT" }), "https://example.test").searchParams;
    assert.equal(params.get("q"), view.q);
    assert.equal(params.get("status"), "DRAFT");
    assert.equal(params.get("strana"), String(view.pages));
    assert.equal(bookSearch(view.q).kuf.OR[0].internal_kuf_number.contains, "100\\%\\_A & B");
  }
  const empty = bookWindow(bookFilter({ po_strani: "5000", strana: "-1" }), 0);
  assert.equal(empty.skip, 0);
  assert.equal(empty.page, 1);
  assert.equal(empty.size, 50);
});

test("Grupisanje knjiženja čuva obuhvat, broj računa, status i iznose nezavisno od stranice", async () => {
  const load = sourceLoader({ "@/lib/prisma": { prisma: {} } });
  const { bookSummaries } = load("src/lib/invoice-book-page.ts");
  const scope = { agencija_id: "agency", firma_id: "firm", poslovna_godina_id: "year" };
  const ids = ["book", "empty", "draft"];
  const group = (id, journal, count, amount) => ({
    kuf_book_id: id, journal_id: journal, posting_status: journal ? "POSTED" : "UNPOSTED",
    posting_mode: "KUF_RULES", _max: { redni_broj: count }, _count: { _all: count },
    _sum: { total_base: amount, total_input_vat: 0, total_gross: amount }
  });
  const summaries = await bookSummaries({
    kufEntry: { groupBy: async args => {
      assert.deepEqual(args.where, { ...scope, is_deleted: false, kuf_book_id: { in: ids } });
      return [group("book", "posted", 120, "100.15"), group("book", null, 12, "-0.23"), group("draft", "d", 1, "4.52")];
    } },
    nalog: { findMany: async args => {
      assert.deepEqual(args.where, { ...scope, is_deleted: false, id: { in: ["posted", "d"] } });
      return [{ id: "posted", status: "POSTED" }, { id: "d", status: "DRAFT" }];
    } }
  }, scope, ids, "KUF");
  assert.equal(summaries.get("book").count, 132);
  assert.equal(summaries.get("book").unpostedCount, 12);
  assert.equal(summaries.get("book").postingLabel, "Djelimično knjižena");
  assert.equal(summaries.get("book").totals.gross.toString(), "99.92");
  assert.equal(summaries.get("empty").count, 0);
  assert.equal(summaries.get("draft").postingLabel, "U nacrtu naloga");
  assert.equal(summaries.get("draft").canRemoveEntries, false);
});

test("PDV zbir po stopama, oslobođenje, odobrenje, uvoz i neodbitni dio ostaju tačni u centima", () => {
  const { buildPdvReturnRows } = sourceLoader()("src/lib/pdv.ts");
  const result = buildPdvReturnRows([{ entries: [
    { vat_transaction_type: "DOMESTIC", tax_lines: [[21, 100, 21], [21, -1, -0.21], [15, 20, 3], [7, 1, 0.07], [0, 18, 0]]
      .map(([vat_rate_percent, tax_base, output_vat_amount]) => ({ vat_rate_percent, tax_base, output_vat_amount })) },
    { vat_transaction_type: "EXPORT", total_base: 10.10 },
    { vat_transaction_type: "EXEMPT", total_base: 0.20 }
  ] }], [{ entries: [
    { vat_transaction_type: "DOMESTIC", total_input_vat: 4.20, deductible_vat: 3.50, non_deductible_vat: 0.70 },
    { vat_transaction_type: "IMPORT", customs_vat_amount: 0, total_input_vat: 1.12 }
  ] }]);
  assert.deepEqual(result.rows.slice(0, 6).map(r => r.value), [0, 119.79, 23, 1.07, 18, 10.3]);
  assert.deepEqual(result.totals, { totalOutput: 23.86, totalInput: 5.32, deductible: 4.62, nonDeductible: 0.70, payable: 19.24, credit: 0 });
  assert.equal(buildPdvReturnRows([], []).rows[0].value, 1);
});

test("Excel knjiga zadržava redosljed, vrijednosti, tipove i širine kolona", () => {
  const XLSX = require("xlsx");
  const { workbookBuffer } = sourceLoader()("src/lib/invoice-book-export.ts");
  const widths = [{ wch: 12 }, { wch: 25 }, { wch: 10 }];
  for (const rows of [[], [{ PIB: "00000213", Iznos: -0.01 }, { Opis: "Čaša", PIB: "00000001", Iznos: 0 }]]) {
    const legacy = XLSX.utils.json_to_sheet(rows);
    legacy["!cols"] = widths;
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, legacy, "Knjiga");
    const read = buffer => XLSX.read(buffer, { cellStyles: true }).Sheets;
    assert.deepEqual(read(workbookBuffer("Knjiga", rows, widths)), read(XLSX.write(book, { type: "buffer", bookType: "xlsx" })));
  }
});

test("Portal zadržava opseg, tačan broj i posljednju stranicu OFFICE faktura", async () => {
  const context = { user: { agencija_id: "a" }, firma: { id: "f" }, year: { id: "y" } };
  const scope = { agencija_id: "a", firma_id: "f", poslovna_godina_id: "y", is_deleted: false };
  let rows, counts;
  const whereExpected = { ...scope, AND: [{ vrsta_racuna: { not: "ADVANCE" } }, { document_type: "INVOICE" }, { sales_channel: "OFFICE" }] };
  const prisma = { fiskalniIzlazniRacun: {
    findMany: async ({ where, skip, take }) => {
      assert.deepEqual(where, whereExpected);
      return rows.slice(skip, skip + take);
    },
    count: async ({ where }) => {
      assert.deepEqual(where, whereExpected);
      counts++;
      return rows.length;
    }
  } };
  const { loadPortalOfficeInvoices, parseDirectPortalInvoiceFilters } =
    sourceLoader({ "@/lib/prisma": { prisma } })("src/lib/direct-portal-invoices.ts");
  for (const [total, requested, page, expectedCounts] of [[0,1,1,0], [25,1,1,0], [26,1,1,1], [26,3,2,1], [50,2,2,1]]) {
    counts = 0;
    rows = Array.from({ length: total }, (_, id) => ({ id }));
    const filters = parseDirectPortalInvoiceFilters({ tip: "INVOICE", kanal: "OFFICE", stranica: String(requested) });
    const result = await loadPortalOfficeInvoices(context, { ...filters, invoiceKind: "NORMAL" });
    assert.deepEqual([result.page, result.total, counts], [page, total, expectedCounts]);
    assert.deepEqual(result.invoices, rows.slice((page - 1) * 25, page * 25));
  }
});

test("POS bira prvu cijenu magacina pa opštu cijenu odgovarajuće vrste", () => {
  const { selectPosPrice } = sourceLoader()("src/lib/pos-pricing.ts");
  const prices = [
    { tip: "RETAIL", magacin_id: null },
    { tip: "VELEPRODAJNA", magacin_id: "a" },
    { tip: "MALOPRODAJNA", magacin_id: "a" },
    { tip: "RETAIL", magacin_id: "a" }
  ];
  assert.equal(selectPosPrice(prices, "a", "RETAIL"), prices[2]);
  assert.equal(selectPosPrice(prices, "a", "WHOLESALE"), prices[1]);
  assert.equal(selectPosPrice(prices, "b", "RETAIL"), prices[0]);
  assert.equal(selectPosPrice(prices, null, "RETAIL"), prices[0]);
  assert.equal(selectPosPrice(prices, "b", "WHOLESALE"), null);
});
