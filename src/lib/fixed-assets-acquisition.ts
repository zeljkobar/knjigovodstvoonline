import { Prisma } from "@prisma/client";
import { fixedAssetDecimalToCents as cents } from "./fixed-assets";
import type { AssetBatchScope } from "./fixed-assets-batches";

export async function assetPurchase(tx: Prisma.TransactionClient, scope: AssetBatchScope, id: string, lock = false) {
  if (lock)
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM kuf_entries WHERE id=${id}::uuid AND firma_id=${scope.firma_id}::uuid FOR UPDATE`,
    );
  const entry = await tx.kufEntry.findFirst({
    where: { ...scope, id, is_deleted: false, posting_status: "POSTED" },
    include: { dobavljac: { select: { naziv: true } } },
  });
  if (!entry?.journal_id) return null;
  if (lock)
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM nalozi WHERE id=${entry.journal_id}::uuid AND firma_id=${scope.firma_id}::uuid FOR UPDATE`,
    );
  const journal = await tx.nalog.findFirst({
    where: { ...scope, id: entry.journal_id, status: "POSTED", is_deleted: false, source_type: "KUF" },
    include: {
      stavke: {
        where: { firma_konto: { firma_id: scope.firma_id, sifra: { startsWith: "0" } } },
        include: { firma_konto: true },
      },
    },
  });
  if (!journal) return null;
  const used = await tx.osPromjena.findMany({
    where: {
      agencija_id: scope.agencija_id,
      firma_id: scope.firma_id,
      izvorni_nalog_id: journal.id,
      vrsta: "ACQUISITION",
      status: "CONFIRMED",
      is_deleted: false,
    },
  });
  const rows = [];
  for (const account of new Set(journal.stavke.filter((l) => l.kuf_entry_id === id).map((l) => l.konto_id))) {
    const lines = journal.stavke.filter((l) => l.konto_id === account);
    const sum = (items: typeof lines) => items.reduce((n, l) => n + cents(l.duguje)! - cents(l.potrazuje)!, 0);
    let available = sum(lines.filter((l) => l.kuf_entry_id === id)),
      total = sum(lines);
    for (const row of used) {
      const link = row.snapshot as { asset_account_id?: string; kuf_entry_id?: string };
      if (link?.asset_account_id !== account) continue;
      total -= cents(row.delta_nabavna_vrijednost)!;
      if (link.kuf_entry_id === id || !link.kuf_entry_id) available -= cents(row.delta_nabavna_vrijednost)!;
    }
    const remaining = Math.min(available, total);
    if (remaining > 0) rows.push({ account, code: lines[0].firma_konto.sifra, remaining });
  }
  return { entry, journalId: journal.id, rows };
}
