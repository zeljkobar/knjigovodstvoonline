import { tapeBookType } from "./kif-pazar";
import { moduleDenied } from "./module-access";
import { accountingRestriction } from "./accounting-restriction";
import { companyPostingTemplate } from "@/lib/posting-template";
import { defaultInvoiceBookTypes } from "@/lib/account-plan";
import { prisma } from "@/lib/prisma";

export async function ensureDefaultInvoiceBookTypes(
  firmaId: string,
  agencijaId: string,
  userId?: string
) {
  if (await accountingRestriction(prisma, agencijaId)) return;
  const skipKif = await moduleDenied(prisma, agencijaId, firmaId, ["IZLAZNI_RACUNI"]);
  const skipKuf = await moduleDenied(prisma, agencijaId, firmaId, ["ULAZNI_RACUNI"]);
  const enabled = (type: string) => type === "KIF" ? !skipKif : !skipKuf;
  const source = await companyPostingTemplate(prisma, firmaId);
  const inherited = source ? await prisma.racunVrsta.findMany({ where: { firma_id: source.id, agencija_id: agencijaId, aktivna: true } }) : [];
  const current = await prisma.racunVrsta.findMany({
    where: { firma_id: firmaId, agencija_id: agencijaId },
    select: { dokument_tip: true, sifra: true, opis: true, sistemska: true }
  });
  const existing = new Map(current.map(row => [row.dokument_tip + ":" + row.sifra, row]));
  for (const type of inherited) {
    if ((type.dokument_tip === "KIF" && type.sifra === tapeBookType.sifra) || !enabled(type.dokument_tip) || existing.has(type.dokument_tip + ":" + type.sifra)) continue;
    await prisma.racunVrsta.upsert({ where: { firma_id_dokument_tip_sifra: { firma_id: firmaId, dokument_tip: type.dokument_tip, sifra: type.sifra } }, update: {}, create: { agencija_id: agencijaId, firma_id: firmaId, dokument_tip: type.dokument_tip, sifra: type.sifra, naziv: type.naziv, opis: type.opis, redosljed: type.redosljed, created_by: userId, updated_by: userId } });
  }
  await Promise.all(
    defaultInvoiceBookTypes.filter(([type]) => enabled(type)).map(([documentType, code, name, description], index) => {
      const row = existing.get(documentType + ":" + code);
      // Never convert an existing user-defined book into a non-tax book.
      if (code === tapeBookType.sifra && row) return;
      if (row?.sistemska && row.opis === description) return;
      return prisma.racunVrsta.upsert({
        where: {
          firma_id_dokument_tip_sifra: {
            firma_id: firmaId,
            dokument_tip: documentType,
            sifra: code
          }
        },
        create: {
          agencija_id: agencijaId,
          firma_id: firmaId,
          dokument_tip: documentType,
          sifra: code,
          naziv: name,
          opis: description,
          redosljed: (index + 1) * 10,
          sistemska: true,
          created_by: userId,
          updated_by: userId
        },
        update: {
          opis: description,
          sistemska: true,
          updated_by: userId
        }
      });
    })
  );
}
