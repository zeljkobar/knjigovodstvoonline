import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { auditLogInTransaction } from "./audit";
import { decimalToScaled } from "./inventory-calculation";
import { hasPermission } from "./permissions";

type Tx = Prisma.TransactionClient;
type Scope = { agencija_id: string; firma_id: string; poslovna_godina_id: string };
type Request = {
  kind: "KIF" | "KUF";
  bookId: string;
  scope: Scope;
  user: NonNullable<Parameters<typeof hasPermission>[0]>;
};
export type BookDeletionPreview = {
  number: string; count: number; gross: string; revision: string;
  journal: { code: string; status: string; lines: number } | null;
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
  await tx.$queryRaw`SELECT id FROM nalozi WHERE izvorni_dokument_id=${bookId}::uuid AND firma_id=${firm}::uuid AND NOT is_deleted ORDER BY id FOR UPDATE`;
  await tx.$queryRaw`SELECT s.id FROM stavke_naloga s JOIN nalozi n ON s.nalog_id=n.id
    WHERE n.izvorni_dokument_id=${bookId}::uuid AND n.firma_id=${firm}::uuid AND NOT n.is_deleted ORDER BY s.id FOR UPDATE OF s`;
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
  for (const e of book.entries) {
    const number = "internal_kif_number" in e ? e.internal_kif_number : e.internal_kuf_number;
    if ("fiskalni_izlazni_racun" in e && (e.fiskalni_izlazni_racun || e.pos_kif_batch)) {
      fail(`Račun ${number} je povezan sa fiskalnom fakturom ili POS obradom.`);
    }
    if ("primljeniDokumenti" in e && e.primljeniDokumenti.length) {
      fail(`Račun ${number} je povezan sa primljenim dokumentom. Provjerite vezu u Dokumentaciji.`);
    }
    if (e.posting_mode !== kind + "_RULES" || e.source_id ||
        ["OUTGOING_INVOICE", "POS_KIF_BATCH", "FIXED_ASSET_SALE", "SUPPLIER_RETURN", "CALCULATION"].includes(e.source_type)) {
      fail(`Račun ${number} potiče iz drugog dokumenta. Provjerite izvorni dokument prije brisanja knjige.`);
    }
    const pazar = "entry_kind" in e && e.entry_kind === "PAZAR" && e.payment_status === "PAID";
    if (e._count.bankStatementAllocations || (!pazar && e.payment_status !== "UNPAID")) {
      fail(`Račun ${number} ima plaćanje ili raspodjelu na izvodu. Prvo provjerite uplatu i zatvaranje stavki.`);
    }
  }
  return book;
}

async function loadJournal(tx: Tx, { scope, bookId, kind, user }: Request, book: Awaited<ReturnType<typeof loadBook>>) {
  const journals = await tx.nalog.findMany({
    where: { ...scope, izvorni_dokument_id: bookId, is_deleted: false }, take: 2,
    include: {
      stavke: { orderBy: { id: "asc" } },
      _count: { select: { bankStatements: true, pdvPrijave: true, plateObracuni: true, posAccountingBatches: true,
        prenosiRobe: true, popisiRobe: true, otpisiRobe: true, nivelacijeCijena: true,
        razradaPocetnogStanja: true, osPromjene: { where: { is_deleted: false } } } },
      osObracun: { select: { id: true } }, putniNalog: { select: { id: true } }, povratDobavljacu: { select: { id: true } }
    }
  });
  const journal = journals[0];
  const linkedIds = new Set<string>();
  for (const entry of book.entries) {
    if (entry.posting_status === "UNPOSTED" && !entry.journal_id) continue;
    if (!journal || entry.posting_status !== "POSTED" || entry.journal_id !== journal.id) {
      fail("Računi nisu povezani sa jednim nalogom ove knjige. Provjerite knjiženja.");
    }
    linkedIds.add(entry.id);
  }
  // An extra line outside the shared journal must never be left behind.
  const entryIds = book.entries.map(entry => entry.id);
  if (entryIds.length && await tx.stavkaNaloga.findFirst({
    where: { nalog: { ...scope, is_deleted: false },
      ...(journal ? { nalog_id: { not: journal.id } } : {}),
      ...(kind === "KIF" ? { kif_entry_id: { in: entryIds } } : { kuf_entry_id: { in: entryIds } }) },
    select: { id: true }
  })) fail("Račun iz ove knjige ima stavke na drugom nalogu. Brisanje je zaustavljeno.");
  if (!journal) return null;
  if (journals.length !== 1 || !linkedIds.size || journal.source_type !== kind ||
      (journal.source_module && journal.source_module !== "agencija.racuni." + kind.toLowerCase()) ||
      !["DRAFT", "POSTED"].includes(journal.status)) fail("Nije moguće pouzdano utvrditi pripadajući nalog knjige.");
  const allowed = (akcija: "update" | "delete") => hasPermission(user, { firmaId: scope.firma_id, modul: "nalozi", akcija }, tx);
  if (!await allowed("delete") || (journal.status === "POSTED" && !await allowed("update"))) {
    fail("Za brisanje naloga potrebno je pravo brisanja u modulu Nalozi, a za rasknjižavanje i pravo izmjene.");
  }
  const owner = { ...scope, journal_id: journal.id, is_deleted: false };
  const [sales, purchases] = await Promise.all([tx.kifEntry.count({ where: owner }), tx.kufEntry.count({ where: owner })]);
  const wrongOwners = kind === "KIF"
    ? sales !== linkedIds.size || purchases > 0
    : purchases !== linkedIds.size || sales > 0;
  if (wrongOwners ||
      Object.values(journal._count).some(Boolean) || journal.osObracun || journal.putniNalog || journal.povratDobavljacu ||
      await tx.kalkulacija.count({ where: { ...scope, nalog_id: journal.id } }) ||
      await tx.fiskalniIzlazniRacun.count({ where: { ...scope, nalog_id: journal.id } })) {
    fail("Nalog ima vezu sa drugom knjigom ili poslovnim dokumentom. Brisanje je zaustavljeno.");
  }

  // Older journals identify the owning book, but have no per-entry IDs. Any explicit link must agree.
  let balance = BigInt(0);
  for (const line of journal.stavke) {
    const id = kind === "KIF" ? line.kif_entry_id : line.kuf_entry_id;
    if ((kind === "KIF" ? line.kuf_entry_id : line.kif_entry_id) || (id && !linkedIds.has(id))) {
      fail("Nalog sadrži stavke koje ne pripadaju računima ove knjige.");
    }
    balance += decimalToScaled(line.duguje, 2) - decimalToScaled(line.potrazuje, 2);
  }
  if (!journal.stavke.length || balance !== BigInt(0)) fail("Nalog je prazan ili nije izbalansiran. Provjerite stavke naloga.");
  const line = { nalog_id: journal.id };
  if (await tx.zatvaranjeStavki.count({ where: { is_deleted: false, OR: [{ duguje_stavka: line }, { potrazuje_stavka: line }] } })) {
    fail("Nalog ima zatvorene stavke. Prvo provjerite veze u Nalozi → Zatvaranje stavki.");
  }
  if (await tx.prenosOtvorenihStavki.count({ where: { izvorna_stavka: line } })) {
    fail("Stavke naloga su prenesene u početno stanje. Brisanje nije dozvoljeno.");
  }
  return journal;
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
  const journal = await loadJournal(tx, request, book);
  const dates = ["kif_date" in book ? book.kif_date : book.kuf_date];
  if (journal) dates.push(journal.datum);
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
  const revision = createHash("sha256").update(JSON.stringify({ book, journal })).digest("hex");
  const preview = {
    revision, count: book.entries.length, gross: gross.toString(),
    number: "internal_kif_number" in book ? book.internal_kif_number : book.internal_kuf_number,
    journal: journal ? { code: journal.sifra ?? String(journal.broj), status: journal.status, lines: journal.stavke.length } : null
  };
  if (!confirmation) return preview;
  if (revision !== confirmation.revision) fail("Knjiga ili nalog su izmijenjeni. Zatvorite prozor i ponovo provjerite podatke.");
  const reason = confirmation.reason.trim();
  if (!reason || reason.length > 1000) fail("Unesite razlog brisanja do 1000 znakova.");

  // Keep historical postings and their lines together under a deleted parent.
  // Only a book consisting entirely of unlinked drafts can release its numbers.
  const retain = !!journal || book._count.entries !== book.entries.length;
  const data = { is_deleted: true, deleted_at: new Date(), deleted_by: user.id, delete_reason: reason, updated_by: user.id };
  const where = { ...scope, id: bookId, is_deleted: false };
  if (journal) {
    await tx.nalog.update({ where: { id: journal.id, ...scope, is_deleted: false }, data: { ...data, status: "DELETED" } });
  }
  let removed: number;
  if (kind === "KIF") {
    const entries = { ...scope, kif_book_id: bookId, is_deleted: false };
    removed = (retain ? await tx.kifEntry.updateMany({ where: entries, data }) : await tx.kifEntry.deleteMany({ where: entries })).count;
    if (retain) await tx.kifBook.update({ where, data });
    else await tx.kifBook.delete({ where });
  } else {
    const entries = { ...scope, kuf_book_id: bookId, is_deleted: false };
    removed = (retain ? await tx.kufEntry.updateMany({ where: entries, data }) : await tx.kufEntry.deleteMany({ where: entries })).count;
    if (retain) await tx.kufBook.update({ where, data });
    else await tx.kufBook.delete({ where });
  }
  if (removed !== preview.count) fail("Broj računa je promijenjen. Ponovite provjeru.");
  await auditLogInTransaction(tx, {
    korisnikId: user.id, agencijaId: scope.agencija_id, firmaId: scope.firma_id,
    modul: "agencija.racuni." + kind.toLowerCase(), akcija: "delete_book",
    tipEntiteta: kind === "KIF" ? "KifBook" : "KufBook", entitetId: bookId,
    staraVrijednost: { book, journal }, novaVrijednost: { reason, retained: retain, ...preview }
  });
  return preview;
}
