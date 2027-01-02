import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { auditLogInTransaction } from "./audit";
import { decimalToScaled } from "./inventory-calculation";
import { journalSettlementLinks } from "./journal-reopen";
import { officeKifEligibility } from "./office-kif";
import { hasPermission } from "./permissions";
import { invoiceSettlementTotals, refreshSettlementInvoices, settlementAccess } from "./settlements";

type Tx = Prisma.TransactionClient;
type Scope = { agencija_id: string; firma_id: string; poslovna_godina_id: string };
type Request = {
  kind: "KIF" | "KUF";
  bookId: string;
  scope: Scope;
  user: NonNullable<Parameters<typeof hasPermission>[0]>;
};
type JournalPreview = { code: string; status: string; lines: number };
export type BookDeletionPreview = {
  number: string; count: number; gross: string; revision: string;
  journal: JournalPreview | null;
  fiscalCount: number;
  settlementCount: number;
  allocationCount: number;
  preservedJournals: (JournalPreview & { invoiceNumber: string })[];
};
export class BookDeletionError extends Error {}
function fail(message: string): never { throw new BookDeletionError(message); }

async function lockBook(tx: Tx, { scope, bookId, kind }: Request) {
  const { firma_id: firm, agencija_id: agency, poslovna_godina_id: year } = scope;
  await tx.$queryRaw`SELECT id FROM firme WHERE id=${firm}::uuid AND agencija_id=${agency}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${year}::uuid AND firma_id=${firm}::uuid FOR UPDATE`;
  if (kind === "KIF") {
    await tx.$queryRaw`SELECT id FROM kif_books WHERE id=${bookId}::uuid AND firma_id=${firm}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM kif_entries WHERE kif_book_id=${bookId}::uuid AND firma_id=${firm}::uuid ORDER BY id FOR UPDATE`;
  } else {
    await tx.$queryRaw`SELECT id FROM kuf_books WHERE id=${bookId}::uuid AND firma_id=${firm}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM kuf_entries WHERE kuf_book_id=${bookId}::uuid AND firma_id=${firm}::uuid ORDER BY id FOR UPDATE`;
  }
}

async function loadBook(tx: Tx, { scope, bookId, kind }: Request) {
  const where = { ...scope, id: bookId, is_deleted: false };
  const entries = { where: { ...scope, is_deleted: false }, orderBy: { id: "asc" } } as const;
  const common = { poslovna_godina: { select: { zakljucena: true } }, _count: { select: { entries: true } } };
  const details = { tax_lines: { orderBy: { id: "asc" } }, _count: { select: { bankStatementAllocations: true } } } as const;
  const book = kind === "KIF"
    ? await tx.kifBook.findFirst({ where, include: { ...common, entries: { ...entries, include: {
      ...details, pazar_payments: { orderBy: { id: "asc" } },
      fiskalni_izlazni_racun: { select: { id: true } }, pos_kif_batch: { select: { id: true } }
    } } } })
    : await tx.kufBook.findFirst({ where, include: { ...common, entries: { ...entries, include: {
      ...details, primljeniDokumenti: { select: { id: true }, take: 1 }
    } } } });
  if (!book) fail("Knjiga nije dostupna u izabranoj firmi i godini. Osvježite pregled.");
  if (book.poslovna_godina.zakljucena) fail("Poslovna godina je zaključana.");
  if (book.status !== "OPEN") fail("Knjiga je zaključana za izmjene.");
  const totalInScope = kind === "KIF"
    ? await tx.kifEntry.count({ where: { ...scope, kif_book_id: bookId } })
    : await tx.kufEntry.count({ where: { ...scope, kuf_book_id: bookId } });
  if (book._count.entries !== totalInScope) fail("Nijesu svi računi u izabranoj firmi i poslovnoj godini.");
  if (kind === "KUF") {
    if (await tx.povratDobavljacu.count({ where: { agencija_id: scope.agencija_id, firma_id: scope.firma_id,
      is_deleted: false, OR: [{ kuf_book_id: bookId }, { originalni_kuf: { kuf_book_id: bookId } }] } })) {
      fail("KUF knjiga je povezana sa povratom dobavljaču.");
    }
    if (await tx.kalkulacija.count({ where: { ...scope, kuf_book_id: bookId, is_deleted: false } })) {
      fail("KUF knjiga je povezana sa kalkulacijom.");
    }
  }
  if (kind === "KIF" && await tx.osIsknjizenje.count({where:{...scope,kif_entry:{kif_book_id:bookId}}}))
    fail("Knjiga ima evidentirano isknjiženje osnovnog sredstva.");
  for (const e of book.entries) {
    const number = "internal_kif_number" in e ? e.internal_kif_number : e.internal_kuf_number;
    const fiscal = "fiskalni_izlazni_racun" in e && e.source_type === "OUTGOING_INVOICE";
    if ("fiskalni_izlazni_racun" in e && (e.pos_kif_batch || (e.fiskalni_izlazni_racun && !fiscal))) {
      fail(`Račun ${number} je povezan sa POS obradom ili ima neusklađenu vezu sa fakturom.`);
    }
    if ("primljeniDokumenti" in e && e.primljeniDokumenti.length) {
      fail(`Račun ${number} je povezan sa primljenim dokumentom. Provjerite vezu u Dokumentaciji.`);
    }
    if (!fiscal && (e.posting_mode !== kind + "_RULES" || e.source_id ||
        ["OUTGOING_INVOICE", "POS_KIF_BATCH", "FIXED_ASSET_SALE", "SUPPLIER_RETURN", "CALCULATION"].includes(e.source_type))) {
      fail(`Račun ${number} potiče iz drugog dokumenta. Provjerite izvorni dokument prije brisanja knjige.`);
    }
  }
  return book;
}

type Book = Awaited<ReturnType<typeof loadBook>>;

async function loadInvoices(tx: Tx, scope: Scope, book: Book, lock: boolean) {
  if (!("internal_kif_number" in book)) return [];
  const entries = book.entries.filter(e => e.source_type === "OUTGOING_INVOICE");
  if (!entries.length) return [];
  const ids = entries.flatMap(e => e.source_id ? [e.source_id] : []);
  const { firma_id, agencija_id, poslovna_godina_id } = scope;
  if (lock) {
    await tx.$queryRaw`SELECT id FROM fiskalni_izlazni_racuni WHERE id = ANY(${ids}::uuid[])
      AND firma_id=${firma_id}::uuid AND agencija_id=${agencija_id}::uuid
      AND poslovna_godina_id=${poslovna_godina_id}::uuid ORDER BY id FOR UPDATE`;
  }
  const invoices = await tx.fiskalniIzlazniRacun.findMany({
    where: { ...officeKifEligibility({ firma_id, agencija_id }), poslovna_godina_id,
      id: { in: ids }, status: "POSTED", kif_status: "IMPORTED" },
    select: { id: true, kif_entry_id: true, nalog_id: true, status: true, kif_status: true,
      broj_racuna: true, datum_racuna: true, datum_prometa: true, official_invoice_number: true,
      iic: true, jikr: true, posted_at: true, posted_by: true, updated_at: true },
    orderBy: { id: "asc" }
  });
  const byEntry = new Map(invoices.map(x => [x.kif_entry_id, x]));
  for (const e of entries) {
    const invoice = byEntry.get(e.id);
    if (!invoice || invoice.id !== e.source_id || invoice.id !== e.fiskalni_izlazni_racun?.id ||
        !invoice.iic?.trim() || !invoice.jikr?.trim() || invoice.official_invoice_number !== invoice.broj_racuna ||
        (invoice.nalog_id ? e.posting_mode !== "SOURCE_DOCUMENT" || e.journal_id !== invoice.nalog_id
          : e.posting_mode !== "KIF_RULES")) {
      fail(`Račun ${e.customer_invoice_number} se ne može vratiti u „Čeka KIF“. Provjerite vrstu fakture, fiskalizaciju i vezu sa nalogom.`);
    }
  }
  return invoices;
}

async function loadJournals(tx: Tx, { scope, bookId, kind, user }: Request, book: Book,
  invoices: Awaited<ReturnType<typeof loadInvoices>>, lock: boolean) {
  const sources = [bookId, ...invoices.map(x => x.id)];
  if (lock) {
    const { firma_id, agencija_id, poslovna_godina_id } = scope;
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM nalozi
      WHERE izvorni_dokument_id = ANY(${sources}::uuid[]) AND NOT is_deleted
      AND firma_id=${firma_id}::uuid AND agencija_id=${agencija_id}::uuid
      AND poslovna_godina_id=${poslovna_godina_id}::uuid ORDER BY id FOR UPDATE`;
    if (locked.length) await tx.$queryRaw`SELECT id FROM stavke_naloga
      WHERE nalog_id = ANY(${locked.map(n => n.id)}::uuid[]) ORDER BY id FOR UPDATE`;
  }
  const journals = await tx.nalog.findMany({
    where: { ...scope, izvorni_dokument_id: { in: sources }, is_deleted: false }, orderBy: { id: "asc" },
    include: {
      stavke: { orderBy: { id: "asc" } },
      _count: { select: { bankStatements: true, pdvPrijave: true, plateObracuni: true, posAccountingBatches: true,
        prenosiRobe: true, popisiRobe: true, otpisiRobe: true, nivelacijeCijena: true,
        razradaPocetnogStanja: true, osPromjene: { where: { is_deleted: false } } } },
      osObracun: { select: { id: true } }, putniNalog: { select: { id: true } }, povratDobavljacu: { select: { id: true } }
    }
  });
  const journal = journals.find(j => j.izvorni_dokument_id === bookId) ?? null;
  const own = new Map(invoices.filter(x => x.nalog_id).map(x => [x.nalog_id, x]));
  const journalIds = journals.map(j => j.id);
  if(journalIds.length && await tx.osPromjena.count({where:{...scope,izvorni_nalog_id:{in:journalIds},status:"CONFIRMED",is_deleted:false}}))
    fail("Nalog knjige je povezan sa osnovnim sredstvom.");
  const owners = new Map<string, Set<string>>();
  for (const entry of book.entries) {
    if (entry.posting_status === "UNPOSTED" && !entry.journal_id) continue;
    const id = entry.journal_id;
    if (!id || entry.posting_status !== "POSTED" ||
        (entry.posting_mode === "SOURCE_DOCUMENT" ? own.get(id)?.kif_entry_id !== entry.id : journal?.id !== id)) {
      fail("Računi nisu povezani sa odgovarajućim nalozima ove knjige. Provjerite knjiženja.");
    }
    if (!owners.has(id)) owners.set(id, new Set());
    owners.get(id)!.add(entry.id);
  }
  const entryIds = book.entries.map(entry => entry.id);
  if (entryIds.length && await tx.stavkaNaloga.findFirst({
    where: { nalog: { ...scope, is_deleted: false }, nalog_id: { notIn: journalIds },
      ...(kind === "KIF" ? { kif_entry_id: { in: entryIds } } : { kuf_entry_id: { in: entryIds } }) },
    select: { id: true }
  })) fail("Račun iz ove knjige ima stavke na drugom nalogu. Brisanje je zaustavljeno.");
  if (owners.size !== journals.length || journalIds.some(id => !owners.has(id))) {
    fail("Nije moguće pouzdano utvrditi pripadajuće naloge knjige.");
  }
  const preservedJournals = [];
  for (const j of journals) {
    const invoice = own.get(j.id);
    const type = invoice ? "OUTGOING_INVOICE" : kind;
    const moduleName = invoice ? "agencija.robno.izlazne-fakture" : "agencija.racuni." + kind.toLowerCase();
    if (j.izvorni_dokument_id !== (invoice?.id ?? bookId) || j.source_type !== type ||
        (j.source_module && j.source_module !== moduleName) || !["DRAFT", "POSTED"].includes(j.status)) {
      fail("Nije moguće pouzdano utvrditi pripadajući nalog knjige ili fakture.");
    }
    if (invoice) preservedJournals.push({ invoiceNumber: invoice.broj_racuna, journal: j });
    // Legacy postings may lack entry IDs. Every explicit link must agree with the journal owner.
    let balance = BigInt(0);
    for (const line of j.stavke) {
      const id = kind === "KIF" ? line.kif_entry_id : line.kuf_entry_id;
      if ((kind === "KIF" ? line.kuf_entry_id : line.kif_entry_id) || (id && !owners.get(j.id)!.has(id))) {
        fail("Nalog sadrži stavke koje ne pripadaju računima ove knjige.");
      }
      balance += decimalToScaled(line.duguje, 2) - decimalToScaled(line.potrazuje, 2);
    }
    if (!j.stavke.length || balance !== BigInt(0)) fail("Nalog je prazan ili nije izbalansiran. Provjerite stavke naloga.");
  }
  const result = { journal, preservedJournals };
  if (!journals.length) return result;
  const allowed = (akcija: "update" | "delete") => hasPermission(user, { firmaId: scope.firma_id, modul: "nalozi", akcija }, tx);
  if (journal && (!await allowed("delete") || (journal.status === "POSTED" && !await allowed("update")))) {
    fail("Za brisanje naloga potrebno je pravo brisanja u modulu Nalozi, a za rasknjižavanje i pravo izmjene.");
  }
  const related = { ...scope, nalog_id: { in: journalIds } };
  const owner = { ...scope, journal_id: { in: journalIds }, is_deleted: false };
  const [sales, purchases] = await Promise.all([tx.kifEntry.count({ where: owner }), tx.kufEntry.count({ where: owner })]);
  const linkedCount = book.entries.filter(e => e.journal_id).length;
  if (sales !== (kind === "KIF" ? linkedCount : 0) || purchases !== (kind === "KUF" ? linkedCount : 0) ||
      journals.some(j => Object.values(j._count).some(Boolean) || j.osObracun || j.putniNalog || j.povratDobavljacu) ||
      await tx.kalkulacija.count({ where: related }) ||
      await tx.fiskalniIzlazniRacun.count({ where: related }) !== own.size) {
    fail("Nalog ima vezu sa drugom knjigom ili poslovnim dokumentom. Brisanje je zaustavljeno.");
  }
  const line = { nalog_id: { in: journalIds } };
  if (await tx.prenosOtvorenihStavki.count({ where: { izvorna_stavka: line } })) {
    fail("Stavke naloga su prenesene u početno stanje. Brisanje nije dozvoljeno.");
  }
  return result;
}

async function paymentPlan(tx: Tx, { scope, user, kind }: Request, book: Book,
  { journal, preservedJournals }: Awaited<ReturnType<typeof loadJournals>>) {
  const actor = { agencyId: scope.agencija_id, companyId: scope.firma_id, yearId: scope.poslovna_godina_id, userId: user.id };
  const links = journal ? (await journalSettlementLinks(tx, actor, journal.id)).links : [];
  if (journal) {
    const line = { nalog_id: journal.id };
    const count = await tx.zatvaranjeStavki.count({ where: { is_deleted: false,
      OR: [{ duguje_stavka: line }, { potrazuje_stavka: line }] } });
    if (count !== links.length || links.some(l => l.poslovna_godina_id !== actor.yearId ||
      l.other.nalog.poslovna_godina_id !== actor.yearId)) {
      fail("Zatvaranje nije potpuno ili pripada drugoj poslovnoj godini. Provjerite veze stavki.");
    }
  }
  if (links.length) {
    for (const akcija of ["view", "update"] as const) {
      if (!await hasPermission(user, { firmaId: actor.companyId, modul: "nalozi", akcija }, tx))
        fail("Za poništavanje zatvaranja potrebno je pravo pregleda i izmjene naloga.");
    }
    await settlementAccess(tx, actor, true);
    const kept = new Set(preservedJournals.map(x => x.journal.id));
    if (links.some(l => kept.has(l.other.nalog_id)))
      fail("Isto zatvaranje povezuje nalog knjige i nalog fakture koji ostaje. Prvo provjerite tu vezu u Zatvaranju stavki.");
  }

  // An allocation can be a draft proposal, a legacy payment or the source of
  // an existing closure. Only unlink allocations belonging to removed entries.
  const allocated = book.entries.filter(e => e._count.bankStatementAllocations);
  if (allocated.some(e => "automatski_placen" in e && e.automatski_placen))
    fail("Prvo uklonite raspodjelu gotovinskog ili kartičnog računa na izvodu.");
  const ids = allocated.map(e => e.id);
  const allocations = ids.length ? await tx.bankStatementLineAllocation.findMany({
    where: { ...scope, document_type: kind, bank_statement_line: { bank_statement: scope },
      ...(kind === "KIF" ? { kif_entry_id: { in: ids }, kuf_entry_id: null } : { kuf_entry_id: { in: ids }, kif_entry_id: null }) },
    include: { bank_statement_line: { select: { bank_statement_id: true,
      bank_statement: { select: { statement_date: true, status: true, journal_id: true } } } } },
    orderBy: { id: "asc" }
  }) : [];
  if (allocations.length !== allocated.reduce((n, e) => n + e._count.bankStatementAllocations, 0))
    fail("Raspodjela nije u izabranoj firmi i godini ili ne odgovara računu.");
  const keepEntries = allocated.filter(e => e.posting_mode === "SOURCE_DOCUMENT").map(e => e.id);
  const keep = new Set(keepEntries);
  const release = allocations.filter(a => !keep.has(a.kif_entry_id ?? ""));
  if (release.length) {
    for (const akcija of ["view", "update"] as const) {
      if (!await hasPermission(user, { firmaId: actor.companyId, modul: "izvodi", akcija }, tx))
        fail("Za uklanjanje raspodjele potrebno je pravo pregleda i izmjene izvoda.");
    }
    const refs = await tx.zatvaranjeStavki.findMany({ where: { ...scope, is_deleted: false,
      izvor_ref: { in: release.map(a => a.id) } }, select: { id: true } });
    const removing = new Set(links.map(l => l.id));
    if (refs.some(r => !removing.has(r.id))) fail("Raspodjela ima aktivno zatvaranje na drugom nalogu.");
  }
  const paid = book.entries.filter(e => e.payment_status !== "UNPAID" &&
    !("automatski_placen" in e && e.automatski_placen) &&
    !("entry_kind" in e && e.entry_kind === "PAZAR" && e.payment_status === "PAID"));
  const totals = await invoiceSettlementTotals(tx, paid);
  for (const e of paid) {
    if (!totals.get(e)) {
      const number = "internal_kif_number" in e ? e.internal_kif_number : e.internal_kuf_number;
      fail(`Račun ${number} ima plaćanje bez odgovarajuće veze. Prvo provjerite uplatu i zatvaranje stavki.`);
    }
  }
  return { links, allocations, release, keepEntries, actor };
}

export async function processBookDeletion(tx: Tx, request: Request, confirmation?: {
  reason: string; revision: string;
}): Promise<BookDeletionPreview> {
  const { scope, kind, bookId, user } = request;
  if (confirmation) await lockBook(tx, request);
  const modul = kind === "KIF" ? "izlazni_racuni" : "ulazni_racuni";
  if (user.agencija_id !== scope.agencija_id ||
      !await hasPermission(user, { firmaId: scope.firma_id, modul, akcija: "delete" }, tx)) {
    fail("Nemate pravo brisanja knjige ove firme.");
  }
  const book = await loadBook(tx, request);
  const invoices = await loadInvoices(tx, scope, book, !!confirmation);
  const journals = await loadJournals(tx, request, book, invoices, !!confirmation);
  const { journal, preservedJournals } = journals;
  const { links, allocations, release, keepEntries, actor } = await paymentPlan(tx, request, book, journals);
  const dates = ["kif_date" in book ? book.kif_date : book.kuf_date];
  if (journal) dates.push(journal.datum);
  for (const link of links) dates.push(link.datum, link.other.nalog.datum);
  for (const a of release) dates.push(a.bank_statement_line.bank_statement.statement_date);
  for (const x of invoices) dates.push(x.datum_racuna, x.datum_prometa);
  let gross = BigInt(0);
  for (const entry of book.entries) {
    dates.push(entry.invoice_date);
    if ("receipt_date" in entry) dates.push(entry.receipt_date);
    gross += decimalToScaled(entry.total_gross, 2);
  }
  const periods = await tx.pdvPeriod.findMany({ where: {
    agencija_id: scope.agencija_id, firma_id: scope.firma_id, status: "LOCKED"
  }, select: { datum_od: true, datum_do: true } });
  if (periods.some(p => dates.some(date => date >= p.datum_od && date <= p.datum_do))) {
    fail("PDV period je zaključan. Provjerite datume knjige, računa i naloga.");
  }
  const snapshot = { book, journal, preservedJournals, invoices, links, allocations };
  const revision = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  const describe = (j: NonNullable<typeof journal>) => ({ code: j.sifra ?? String(j.broj), status: j.status, lines: j.stavke.length });
  const preview = {
    revision, count: book.entries.length, gross: gross.toString(),
    number: "internal_kif_number" in book ? book.internal_kif_number : book.internal_kuf_number,
    journal: journal ? describe(journal) : null, fiscalCount: invoices.length,
    settlementCount: links.length, allocationCount: release.length,
    preservedJournals: preservedJournals.map(x => ({ invoiceNumber: x.invoiceNumber, ...describe(x.journal) }))
  };
  if (!confirmation) return preview;
  if (revision !== confirmation.revision) fail("Podaci o knjizi, nalogu ili uplatama su izmijenjeni. Zatvorite prozor i ponovo provjerite podatke.");
  const reason = confirmation.reason.trim();
  if (!reason || reason.length > 1000) fail("Unesite razlog brisanja do 1000 znakova.");

  // Keep historical postings and their lines together under a deleted parent.
  // Only a book consisting entirely of unlinked drafts can release its numbers.
  const retain = !!journal || invoices.length > 0 || allocations.length > 0 || book._count.entries !== book.entries.length;
  const data = { is_deleted: true, deleted_at: new Date(), deleted_by: user.id, delete_reason: reason, updated_by: user.id };
  const where = { ...scope, id: bookId, is_deleted: false };
  for (const link of links) {
    const cancellation = { is_deleted: true, ponisteno_datum: link.datum, deleted_at: data.deleted_at, deleted_by: user.id };
    await tx.zatvaranjeStavki.update({ where: { ...scope, id: link.id, is_deleted: false }, data: cancellation });
    await auditLogInTransaction(tx, {
      korisnikId: user.id, agencijaId: scope.agencija_id, firmaId: scope.firma_id,
      modul: "agencija.nalozi", akcija: "ponisti_zatvaranje_brisanje_knjige",
      tipEntiteta: "ZatvaranjeStavki", entitetId: link.id, staraVrijednost: link,
      novaVrijednost: { ...cancellation, bookId, kind, reason, nalog_id: link.own.nalog_id }
    });
  }
  if (release.length) {
    const result = await tx.bankStatementLineAllocation.deleteMany({
      where: { ...scope, id: { in: release.map(a => a.id) }, document_type: kind }
    });
    if (result.count !== release.length) fail("Raspodjele su izmijenjene. Ponovite provjeru.");
  }
  if (invoices.length) {
    // Only the KIF link changes. The invoice owns its original journal and posting metadata.
    const detached = await tx.fiskalniIzlazniRacun.updateMany({
      where: { ...scope, id: { in: invoices.map(x => x.id) }, is_deleted: false, status: "POSTED", kif_status: "IMPORTED" },
      data: { kif_entry_id: null, status: "WAITING_KIF", kif_status: "WAITING_KIF", updated_by: user.id }
    });
    if (detached.count !== invoices.length) fail("Veze faktura su promijenjene. Ponovite provjeru.");
  }
  if (journal) {
    await tx.nalog.update({
      where: { ...scope, id: journal.id, source_type: kind, izvorni_dokument_id: bookId, is_deleted: false },
      data: { ...data, status: "DELETED" }
    });
  }
  let removed: number;
  if (kind === "KIF") {
    const entries = { ...scope, kif_book_id: bookId, is_deleted: false };
    // Keep the journal lookup for legacy allocations until the next import.
    if (retain) {
      const separate = preservedJournals.length ? await tx.kifEntry.updateMany({
        where: { ...entries, posting_mode: "SOURCE_DOCUMENT", id: { notIn: keepEntries } },
        data: { ...data, source_id: null, journal_id: null }
      }) : { count: 0 };
      const allocated = keepEntries.length ? await tx.kifEntry.updateMany({
        where: { ...entries, posting_mode: "SOURCE_DOCUMENT", id: { in: keepEntries } },
        data: { ...data, source_id: null }
      }) : { count: 0 };
      const shared = await tx.kifEntry.updateMany({
        where: { ...entries, posting_mode: "KIF_RULES" }, data: { ...data, source_id: null }
      });
      removed = separate.count + shared.count + allocated.count;
    } else {
      removed = (await tx.kifEntry.deleteMany({ where: entries })).count;
    }
    if (retain) await tx.kifBook.update({ where, data });
    else await tx.kifBook.delete({ where });
  } else {
    const entries = { ...scope, kuf_book_id: bookId, is_deleted: false };
    removed = (retain ? await tx.kufEntry.updateMany({ where: entries, data }) : await tx.kufEntry.deleteMany({ where: entries })).count;
    if (retain) await tx.kufBook.update({ where, data });
    else await tx.kufBook.delete({ where });
  }
  if (removed !== preview.count) fail("Broj računa je promijenjen. Ponovite provjeru.");
  if (links.length) await refreshSettlementInvoices(tx, actor, links.map(l => l.id));
  await auditLogInTransaction(tx, {
    korisnikId: user.id, agencijaId: scope.agencija_id, firmaId: scope.firma_id,
    modul: "agencija.racuni." + kind.toLowerCase(), akcija: "delete_book",
    tipEntiteta: kind === "KIF" ? "KifBook" : "KufBook", entitetId: bookId,
    staraVrijednost: snapshot, novaVrijednost: { reason, retained: retain, ...preview,
      waitingKif: invoices.map(x => x.id), cancelledSettlements: links.map(l => l.id),
      releasedAllocations: release.map(a => a.id) }
  });
  return preview;
}
