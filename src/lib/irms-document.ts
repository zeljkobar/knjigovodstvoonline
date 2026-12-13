import "server-only";
import { getIrmsCompany } from "./irms-context";
import { prisma } from "./prisma";
import { hasPermission } from "./permissions";
import type { IrmsReturnRow } from "./irms-types";

export async function getIrmsDocument(id: string, expectedFirm: string, exporting = false) {
  if (!/^\d{1,18}$/.test(id) || !/^[a-f0-9-]{36}$/i.test(expectedFirm)) throw new Error("IRMS_DOCUMENT_NOT_FOUND");
  const context = await getIrmsCompany(expectedFirm);
  if (exporting && !await hasPermission(context.user, { firmaId: context.firm.id, modul: "izvjestaji", akcija: "export" })) throw new Error("IRMS_ACCESS_DENIED");
  const record = await prisma.irmsPrijava.findFirst({ where: { agencija_id: context.agencyId, firma_id: context.firm.id, pib: context.firm.pib, irms_id: id }, select: { id: true, podaci: true } });
  if (!record) throw new Error("IRMS_DOCUMENT_NOT_FOUND");
  return { ...context, documentId: record.id, row: record.podaci as unknown as IrmsReturnRow };
}
