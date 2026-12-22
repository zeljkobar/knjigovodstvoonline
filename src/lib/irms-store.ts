import { requireAccountingAgency } from "./accounting-restriction";
import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { auditLogInTransaction } from "./audit";
import type { IrmsReturnRow, IrmsSnapshot } from "./irms-types";

type Scope = { agencyId: string; firm: { id: string; pib: string } };
export async function readSavedIrms(scope: Scope): Promise<IrmsSnapshot> {
  const where = { agencija_id: scope.agencyId, firma_id: scope.firm.id, pib: scope.firm.pib };
  const [records, sync] = await prisma.$transaction([
    prisma.irmsPrijava.findMany({ where, orderBy: [{ created_at: "desc" }, { irms_id: "desc" }], select: { podaci: true } }),
    prisma.irmsSinhronizacija.findUnique({ where: { agencija_id_firma_id_pib: where } }),
  ]);
  const rows = records.map(r => r.podaci as unknown as IrmsReturnRow).sort((a,b) => b.created.localeCompare(a.created) || b.id.localeCompare(a.id, undefined, { numeric: true }));
  return { pib: scope.firm.pib, rows, syncedAt: sync?.preuzeto_at.toISOString() ?? null, lastTotal: sync?.ukupno ?? null };
}

// No financial documents are edited: this is a separate external register across all years.
export async function saveIrmsReturns(scope: Scope & { user: { id: string } }, certificate: { id: string; updated_at: Date }, result: { pib: string; taxpayerId: string; total: number; rows: IrmsReturnRow[] }, startedAt: Date) {
  if (result.pib !== scope.firm.pib || result.total !== result.rows.length || new Set(result.rows.map(r => r.id)).size !== result.total) throw new Error("IRMS_INVALID_RESULT");
  await requireAccountingAgency(prisma, scope.agencyId, scope.firm.id, "IRMS");
  return prisma.$transaction(async tx => {
    const firm = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT id FROM firme WHERE id=${scope.firm.id}::uuid AND agencija_id=${scope.agencyId}::uuid AND pib=${scope.firm.pib} AND aktivan=true AND is_deleted=false FOR UPDATE`);
    if (!firm.length) throw new Error("IRMS_CONTEXT_CHANGED");
    const owner = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT k.id FROM korisnici k JOIN agencije a ON a.id=k.agencija_id WHERE k.id=${scope.user.id}::uuid AND k.agencija_id=${scope.agencyId}::uuid AND k.rola='admin_agencije' AND k.aktivan=true AND k.is_deleted=false AND a.aktivan=true AND a.is_deleted=false AND a.is_fiscal_direct_container=false FOR SHARE OF k,a`);
    if (!owner.length) throw new Error("IRMS_ACCESS_DENIED");
    await tx.$queryRaw(Prisma.sql`SELECT id FROM agencija_sep_sertifikati WHERE id=${certificate.id}::uuid FOR SHARE`);
    const active = await tx.agencijaSepSertifikat.count({ where: { id: certificate.id, agencija_id: scope.agencyId, korisnik_id: scope.user.id, updated_at: certificate.updated_at, is_deleted: false } });
    if (!active) throw new Error("IRMS_CERTIFICATE_CHANGED");
    const where = { agencija_id: scope.agencyId, firma_id: scope.firm.id, pib: result.pib };
    const sync = await tx.irmsSinhronizacija.findUnique({ where: { agencija_id_firma_id_pib: where } });
    if (sync && sync.preuzeto_at > startedAt) throw new Error("IRMS_NEWER_SYNC_EXISTS");
    const previous = await tx.irmsPrijava.findMany({ where, select: { irms_id: true, podaci: true } });
    const old = new Map(previous.map(row => [row.irms_id, row.podaci]));
    const now = new Date(); let added = 0, changed = 0;
    // Bounded batches avoid hundreds of serial database round trips; unique constraint is authoritative.
    for (let offset = 0; offset < result.rows.length; offset += 100) {
      const rows = result.rows.slice(offset, offset+100);
      await tx.$executeRaw(Prisma.sql`INSERT INTO irms_prijave (agencija_id,firma_id,pib,irms_id,taxpayer_id,podaci,preuzeto_at,updated_at)
        VALUES ${Prisma.join(rows.map(row => Prisma.sql`(${scope.agencyId}::uuid,${scope.firm.id}::uuid,${result.pib},${row.id},${result.taxpayerId},${JSON.stringify(row)}::jsonb,${now},${now})`))}
        ON CONFLICT (agencija_id,firma_id,pib,irms_id) DO UPDATE SET podaci=EXCLUDED.podaci,taxpayer_id=EXCLUDED.taxpayer_id,preuzeto_at=EXCLUDED.preuzeto_at,updated_at=EXCLUDED.updated_at`);
    }
    const changes = [];
    for (const row of result.rows) {
      const before = old.get(row.id);
      if (!before) added++;
      else if (Object.entries(row).some(([key,value]) => (before as Record<string, unknown>)[key] !== value)) changed++;
      else continue;
      changes.push({ id: row.id, before: before ?? null, after: row });
    }
    await tx.irmsSinhronizacija.upsert({ where: { agencija_id_firma_id_pib: where }, create: { ...where, ukupno: result.total, preuzeto_at: now }, update: { ukupno: result.total, preuzeto_at: now } });
    await auditLogInTransaction(tx, { korisnikId: scope.user.id, agencijaId: scope.agencyId, firmaId: scope.firm.id, modul: "irms", akcija: "SYNC_RETURNS", tipEntiteta: "Firma", entitetId: scope.firm.id,
      novaVrijednost: { pib: result.pib, ukupno: result.total, dodato: added, izmijenjeno: changed, promjene: changes } });
    return { added, changed, total: result.total };
  }, { timeout: 30_000 });
}
