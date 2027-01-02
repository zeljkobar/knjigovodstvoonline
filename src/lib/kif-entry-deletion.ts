import type { Prisma, StavkaNaloga } from "@prisma/client";
import { auditLogInTransaction } from "./audit";
import { decimalToScaled } from "./inventory-calculation";
import { kifEntryKinds } from "./kif-pazar";

export class KifDeletionError extends Error {}

function fail(message: string): never {
  throw new KifDeletionError(message);
}

function balance(lines: StavkaNaloga[]) {
  return lines.reduce((sum, line) =>
    sum + decimalToScaled(line.duguje, 2) - decimalToScaled(line.potrazuje, 2), BigInt(0));
}

// The caller verifies company membership and delete permissions and runs a serializable transaction.
export async function deleteKifEntryInTransaction(tx: Prisma.TransactionClient, input: {
  id: string; bookId: string; firmaId: string; agencijaId: string; godinaId: string;
  userId: string; reason: string; canDeleteJournal: boolean;
}) {
  const { id, bookId, firmaId, agencijaId, godinaId, userId, reason } = input;
  const scope = { firma_id: firmaId, agencija_id: agencijaId, poslovna_godina_id: godinaId };
  if (!reason.trim()) fail("Unesite razlog brisanja računa.");
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${godinaId}::uuid AND firma_id=${firmaId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM kif_books WHERE id=${bookId}::uuid AND firma_id=${firmaId}::uuid AND agencija_id=${agencijaId}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM kif_entries WHERE id=${id}::uuid AND firma_id=${firmaId}::uuid AND agencija_id=${agencijaId}::uuid FOR UPDATE`;
  const entry = await tx.kifEntry.findFirst({
    where: { ...scope, id, kif_book_id: bookId, kif_book: { ...scope, is_deleted: false } },
    include: {
      kif_book: true, poslovna_godina: true, tax_lines: true, pazar_payments: true,
      fiskalni_izlazni_racun: { select: { id: true } }, pos_kif_batch: { select: { id: true } }
    }
  });
  if (!entry?.kif_book) fail("Račun nije pronađen u izabranoj KIF knjizi.");
  if (entry.is_deleted) return;
  if (entry.poslovna_godina.zakljucena) fail("Poslovna godina je zaključana.");
  if (entry.kif_book.status !== "OPEN") fail("KIF knjiga je zaključana.");
  if (entry.fiskalni_izlazni_racun || entry.pos_kif_batch || entry.posting_mode !== "KIF_RULES" ||
      ["OUTGOING_INVOICE", "POS_KIF_BATCH"].includes(entry.source_type)) {
    fail("Račun je povezan sa izvornim dokumentom i ne može se zasebno brisati iz KIF-a.");
  }
  if (await tx.osIsknjizenje.count({where:{...scope,kif_entry_id:id}}) || entry.source_type === "FIXED_ASSET_SALE" && entry.journal_id) {
    fail("Račun je povezan sa prodajom osnovnog sredstva. Provjerite prodaju u modulu Osnovna sredstva.");
  }
  if (!(entry.posting_status === "UNPOSTED" && !entry.journal_id ||
        entry.posting_status === "POSTED" && entry.journal_id)) {
    fail("Status računa i veza sa nalogom nisu usklađeni.");
  }

  if (entry.journal_id) {
    if (!input.canDeleteJournal) fail("Nemate pravo brisanja stavki naloga. Potrebno je pravo Brisanje za modul Nalozi.");
    await tx.$queryRaw`SELECT id FROM nalozi WHERE id=${entry.journal_id}::uuid AND firma_id=${firmaId}::uuid AND agencija_id=${agencijaId}::uuid FOR UPDATE`;
  }
  const journal = entry.journal_id ? await tx.nalog.findFirst({
    where: { ...scope, id: entry.journal_id, is_deleted: false, source_type: "KIF",
      izvorni_dokument_id: bookId, status: { in: ["POSTED", "DRAFT"] } }
  }) : null;
  if (entry.journal_id && !journal) fail("Veza računa sa zajedničkim KIF nalogom nije ispravna.");

  const dates = [entry.kif_book.kif_date, entry.invoice_date, ...(journal ? [journal.datum] : [])];
  if (await tx.pdvPeriod.findFirst({
    where: { firma_id: firmaId, agencija_id: agencijaId, status: "LOCKED",
      OR: dates.map(date => ({ datum_od: { lte: date }, datum_do: { gte: date } })) },
    select: { id: true }
  })) fail("PDV mjesec je zaključan. Provjerite period knjige, računa i naloga.");

  // A daily sales total is marked PAID at creation, independently of bank allocations.
  const pazar = entry.entry_kind === kifEntryKinds.pazar && entry.payment_status === "PAID";
  if ((!pazar && entry.payment_status !== "UNPAID") ||
      await tx.bankStatementLineAllocation.count({ where: { kif_entry_id: id } })) {
    fail("Račun ima evidentirano plaćanje ili raspodjelu na izvodu. Prvo provjerite izvod i zatvaranje stavki.");
  }

  let removed: StavkaNaloga[] = [];
  let journalDeleted = false;
  if (await tx.stavkaNaloga.findFirst({
    where: { nalog: scope, kif_entry_id: id, ...(journal ? { nalog_id: { not: journal.id } } : {}) },
    select: { id: true }
  })) fail("Račun ima stavke izvan svog KIF naloga. Brisanje je zaustavljeno.");
  if (journal) {
    if (await tx.osPromjena.count({ where: { ...scope, izvorni_nalog_id: journal.id, is_deleted: false, isknjizenje_id: null } })) {
      fail("Nalog je povezan sa promjenom osnovnog sredstva. Prvo provjerite tu vezu.");
    }
    const all = await tx.stavkaNaloga.findMany({ where: { nalog_id: journal.id } });
    const owners = await tx.kifEntry.findMany({
      where: { ...scope, kif_book_id: bookId, journal_id: journal.id, is_deleted: false,
        posting_mode: "KIF_RULES", posting_status: "POSTED" },
      select: { id: true }
    });
    const ownerIds = new Set(owners.map(owner => owner.id));
    const linkedIds = new Set(all.map(line => line.kif_entry_id));
    if (!all.length || all.some(line => !line.kif_entry_id || line.kuf_entry_id || !ownerIds.has(line.kif_entry_id)) ||
        owners.some(owner => !linkedIds.has(owner.id))) {
      fail("Nalog nema potpunu vezu stavki sa KIF računima. Za starije naloge prvo provjerite zatvaranja i ručne izmjene, zatim vratite nalog u nacrt, obrišite nacrt naloga i ponovo proknjižite KIF.");
    }
    removed = all.filter(line => line.kif_entry_id === id);
    const remaining = all.filter(line => line.kif_entry_id !== id);
    if (!removed.length || balance(removed) !== BigInt(0) || balance(remaining) !== BigInt(0)) {
      fail("Brisanje bi narušilo ravnotežu naloga. Provjerite knjiženje računa.");
    }
    const ids = removed.map(line => line.id);
    if (await tx.zatvaranjeStavki.count({ where: { is_deleted: false,
      OR: [{ duguje_stavka_id: { in: ids } }, { potrazuje_stavka_id: { in: ids } }] } })) {
      fail("Račun ima zatvorene stavke. Prvo provjerite veze u Nalozi → Zatvaranje stavki.");
    }
    if (await tx.prenosOtvorenihStavki.count({ where: { izvorna_stavka_id: { in: ids } } })) {
      fail("Stavke računa su prenesene u početno stanje. Brisanje nije dozvoljeno.");
    }
    const deleted = await tx.stavkaNaloga.deleteMany({
      where: { nalog_id: journal.id, kif_entry_id: id, id: { in: ids } }
    });
    if (deleted.count !== ids.length) fail("Stavke su izmijenjene. Osvježite prikaz.");
    journalDeleted = remaining.length === 0;
    await tx.nalog.update({ where: { id: journal.id }, data: {
      updated_by: userId, ...(journalDeleted ? {
        status: "DELETED", is_deleted: true, deleted_at: new Date(), deleted_by: userId, delete_reason: reason
      } : {})
    } });
  }
  await auditLogInTransaction(tx, {
    korisnikId: userId, agencijaId, firmaId, modul: "agencija.racuni.kif", akcija: "delete_entry_and_posting",
    tipEntiteta: "KifEntry", entitetId: id, staraVrijednost: { entry, stavke: removed, journal },
    novaVrijednost: { reason, journalDeleted, is_deleted: !!journal }
  });
  if (journal) {
    await tx.kifEntry.update({ where: { id }, data: {
      is_deleted: true, deleted_at: new Date(), deleted_by: userId, delete_reason: reason, updated_by: userId
    } });
  } else {
    if (entry.source_type === "FIXED_ASSET_SALE" && entry.source_id) {
      // A new sale can be prepared after the originating KIF draft is removed.
      await tx.osPromjena.updateMany({
        where: { ...scope, sredstvo_id: entry.source_id, vrsta: "SALE", status: "DRAFT",
          is_deleted: false, isknjizenje_id: null, snapshot: { path: ["kif_entry_id"], equals: id } },
        data: { status: "REVERSED", updated_by: userId, razlog: reason }
      });
    }
    await tx.kifEntry.delete({ where: { id } });
  }
}
