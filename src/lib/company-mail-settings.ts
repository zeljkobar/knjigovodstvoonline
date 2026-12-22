import "server-only";
import { prisma } from "./prisma";
import { parseMailRules, type CompanyMailConfig } from "./company-mail-rules";

export async function getCompanyMailConfigs(agencyId: string, automationOnly = false, companyId?: string): Promise<Array<CompanyMailConfig & { agencyId: string; mailAccountId: string }>> {
  const settings = await prisma.firmaMailPodesavanje.findMany({
    where: { agencija_id: agencyId, firma_id: companyId, aktivno: true, is_deleted: false,
      mail_nalog: { agencija_id: agencyId, aktivan: true, is_deleted: false, ...(automationOnly ? { automatska_obrada: true } : {}) },
      firma: { agencija_id: agencyId, aktivan: true, is_deleted: false } }
  });
  return settings.flatMap(setting => {
    let rules;
    try {
      rules = parseMailRules(setting.pravila);
    } catch (error) {
      // Never replace invalid filters with [] (that would accept every message).
      if (!automationOnly) throw error;
      console.warn("Izvodi: neispravna mail pravila. Preskočena firma.", setting.firma_id);
      return [];
    }
    return [{
      agencyId, mailAccountId: setting.mail_nalog_id!,
      firmaId: setting.firma_id, folder: setting.folder,
      includeSubfolders: setting.ukljuci_podfoldere, includeInbox: setting.ukljuci_inbox,
      receiveDocuments:setting.prijem_dokumenata, documentsFrom:setting.dokumenti_od?.toISOString().slice(0,10), version:setting.updated_at.toISOString(),
      rules
    }];
  });
}
