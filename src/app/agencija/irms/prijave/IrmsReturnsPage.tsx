import { requireRole } from "@/lib/auth";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { ReturnsPreview } from "./ReturnsPreview";
import { readSavedIrms } from "@/lib/irms-store";
import { irmsCategories, type IrmsCategory } from "@/lib/irms-categories";

export async function renderIrmsReturnsPage(category: IrmsCategory) {
  const user = await requireRole("admin_agencije");
  const work = await readWorkContext();
  const firm = user.agencija_id && !user.agencija?.is_fiscal_direct_container && work.firmaId
    ? await prisma.firma.findFirst({ where: { id: work.firmaId, agencija_id: user.agencija_id, aktivan: true, is_deleted: false }, select: { id: true, naziv: true, pib: true } }) : null;
  const allowed = firm && await hasPermission(user, { firmaId: firm.id, modul: "izvjestaji", akcija: "view" });
  const snapshot = firm && allowed && /^\d{8}$/.test(firm.pib ?? "") ? await readSavedIrms({ agencyId: user.agencija_id!, firm: { id: firm.id, pib: firm.pib! } }) : null;
  const title = category === "sve" ? "Poreske prijave" : irmsCategories.find(c => c.key === category)!.label;
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <p className="eyebrow">{category === "sve" ? "IRMS" : "IRMS · Poreske prijave"}</p>
          <h1>{title}</h1>
          {firm && snapshot && <p>{firm.naziv} · PIB {firm.pib} · Sve godine i svi statusi</p>}
        </div>
      </header>
      {firm && snapshot ? (
        <ReturnsPreview key={`${user.id}:${firm.id}:${firm.pib}:${category}`} firmaId={firm.id} initial={snapshot} category={category} />
      ) : <p className="admin-message">Izaberite dostupnu aktivnu firmu sa osmocifrenim PIB-om i pravom pregleda izvještaja.</p>}
    </div>
  );
}
