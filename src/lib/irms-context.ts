import "server-only";
import { moduleDenied } from "./module-access";
import { getSepAdmin } from "./sep-context";
import { readWorkContext } from "./work-context";
import { prisma } from "./prisma";
import { hasPermission } from "./permissions";

export async function getIrmsCompany(expectedId?: string, mode: "stored" | "import" | "live" = "stored") {
  const context = await getSepAdmin();
  const work = await readWorkContext();
  if (!work.firmaId || expectedId && work.firmaId !== expectedId) throw new Error("IRMS_CONTEXT_CHANGED");
  const firm = await prisma.firma.findFirst({ where: { id: work.firmaId, agencija_id: context.agencyId, aktivan: true, is_deleted: false }, select: { id: true, naziv: true, pib: true } });
  if (!firm || !/^\d{8}$/.test(firm.pib ?? "") || !await hasPermission(context.user, { firmaId: firm.id, modul: "izvjestaji", akcija: "view" })
    || (mode !== "stored" && await moduleDenied(prisma, context.agencyId, firm.id, ["IRMS"]))
    || mode === "import" && !await hasPermission(context.user, { firmaId: firm.id, modul: "izvjestaji", akcija: "create" })) throw new Error("IRMS_ACCESS_DENIED");
  return { ...context, firm: { ...firm, pib: firm.pib! } };
}
