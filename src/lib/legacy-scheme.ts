import "server-only";
import { redirect } from "next/navigation";
import { workPlanId } from "./chart-period";
import { prisma } from "./prisma";
import { marker } from "./posting-schemes";

// Old screens can remain open while a platform administrator activates a plan.
export async function requireLegacyScheme() {
  if (!(await prisma.semaKnjizenja.findFirst({ where: { kljuc: marker, vrijednost: "1" } }))) return;
  const plan = await workPlanId(prisma);
  if (await prisma.semaKnjizenja.findFirst({ where: { plan_id: plan, kljuc: marker, vrijednost: "1" } }))
    redirect("/agencija/podesavanja/seme-knjizenja?nivo=company&plan=" + plan);
}
