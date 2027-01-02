import { withCapacity } from "./agency-capacity";
import { Prisma } from "@prisma/client";

type Row = { table_name: string };
type LockedRequest = { id: string; firma_id: string; source_agencija_id: string; target_agencija_id: string; status: string };

export async function approveCompanyAgencyTransfer(tx: Prisma.TransactionClient, requestId: string, adminId: string) {
  const requests = await tx.$queryRaw<LockedRequest[]>(Prisma.sql`
    SELECT id, firma_id, source_agencija_id, target_agencija_id, status
    FROM firma_agency_transfer_requests
    WHERE id = ${requestId}::uuid FOR UPDATE
  `);
  const request = requests[0];
  if (!request || request.status !== "PENDING") throw new Error("TRANSFER_REQUEST_INVALID");

  const company = await tx.firma.findFirst({
    where: { id: request.firma_id, agencija_id: request.source_agencija_id, is_deleted: false, agencija: { is_fiscal_direct_container: true }, fiscalCompanyLink: { isNot: null } },
    select: { id: true, pib: true, korisnici: { where: { is_deleted: false, access_type: { in: ["FISCAL_CLIENT", "FISCAL_OPERATOR"] } }, select: { korisnik_id: true } } }
  });
  const target = await tx.agencija.findFirst({ where: { id: request.target_agencija_id, aktivan: true, is_deleted: false, is_fiscal_direct_container: false }, select: { id: true } });
  if (!company || !target) throw new Error("TRANSFER_SCOPE_INVALID");
  return withCapacity(tx, target.id, "firms", async () => {
    if (company.pib && await tx.firma.findFirst({ where: { agencija_id: target.id, pib: company.pib, is_deleted: false }, select: { id: true } })) throw new Error("TRANSFER_TARGET_DUPLICATE");

    // An agency default is not a company-owned setting and must never transfer.
    await tx.agencijaKnjizenjeTemplate.deleteMany({ where: { firma_id: company.id } });
    // The composite FK follows the company. Never allocate the new agency's quota on transfer.
    await tx.firmaAutomatizacija.updateMany({ where: { firma_id: company.id, agencija_id: request.source_agencija_id }, data: { ukljucena: false } });
    const tables = await tx.$queryRaw<Row[]>(Prisma.sql`
      SELECT c1.table_name
      FROM information_schema.columns c1
      JOIN information_schema.columns c2 ON c2.table_schema = c1.table_schema AND c2.table_name = c1.table_name
      WHERE c1.table_schema = 'public' AND c1.column_name = 'firma_id' AND c2.column_name = 'agencija_id'
        -- Ugovorene stavke ostaju izvornoj agenciji. Licence prate firmu
        -- kroz složeni FK na firme, bez izmjene platioca i perioda.
        AND c1.table_name NOT IN ('firme', 'vrste_naloga', 'agencija_knjizenje_template',
          'seme_knjizenja', 'firma_automatizacije', 'agencija_pretplata_stavke', 'firma_office_licence', 'pos_licence')
      ORDER BY c1.table_name
    `);
    // The new agency must match the company by the end of this transfer.
    await tx.$executeRaw`SET CONSTRAINTS firma_agencija_fk, korisnik_agencija_fk DEFERRED`;
    for (const { table_name: table } of tables) {
      if (!/^[a-z0-9_]+$/.test(table)) throw new Error("TRANSFER_TABLE_INVALID");
      if (table === "audit_log") {
        await tx.$executeRaw`UPDATE audit_log SET agencija_id = ${target.id}::uuid
          WHERE firma_id = ${company.id}::uuid AND modul IS DISTINCT FROM 'admin.pretplate'`;
        continue;
      }
      await tx.$executeRawUnsafe(`UPDATE "${table}" SET "agencija_id" = $1::uuid WHERE "firma_id" = $2::uuid`, target.id, company.id);
    }

    await tx.firma.update({ where: { id: company.id }, data: { agencija_id: target.id,
      fiskalno_auto_knjizenje: false, fiskalni_kif_vrsta_id: null, updated_by: adminId } });
    const userIds = company.korisnici.map((item) => item.korisnik_id);
    if (userIds.length) {
      await tx.korisnik.updateMany({ where: { id: { in: userIds }, agencija_id: request.source_agencija_id }, data: { agencija_id: target.id, rola: "klijent", updated_by: adminId } });
    }
    await tx.$executeRaw`SET CONSTRAINTS firma_agencija_fk, korisnik_agencija_fk IMMEDIATE`;
    await tx.firmaAgencyTransferRequest.update({ where: { id: request.id }, data: { status: "APPROVED", decided_by: adminId, decided_at: new Date() } });
    return { firmaId: company.id, targetAgencyId: target.id };
  });
}
