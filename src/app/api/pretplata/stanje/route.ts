import { readWorkContext } from "@/lib/work-context";
import { getClientContext } from "@/lib/client-portal";
import { getDirectPortalContext } from "@/lib/direct-portal";
import { getCurrentUser, isDirectFiscalTenantUser } from "@/lib/auth";
import { accountingSnapshot, portalSnapshot } from "@/lib/subscription-notices";
import { prisma } from "@/lib/prisma";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.has("portal")) {
    const context = await getDirectPortalContext();
    if (context.state !== "READY" || !context.workContextMatches) return new Response(null, { status: 403, headers });
    return Response.json(await portalSnapshot(prisma, context.user.agencija_id!, context.firma.id,
      context.permissionKeys, Boolean(context.firma.posPodesavanje?.aktivan)), { headers });
  }
  const user = await getCurrentUser();
  if (!user?.agencija_id || user.rola === "admin" || isDirectFiscalTenantUser(user)) return new Response(null, { status: 403, headers });
  let company: string | null = null;
  if (user.rola === "klijent") company = (await getClientContext()).firma?.id ?? null;
  else {
    const { firmaId } = await readWorkContext();
    if (firmaId) company = (await prisma.firma.findFirst({
      where: { id: firmaId, agencija_id: user.agencija_id, aktivan: true, is_deleted: false,
        ...(user.rola === "admin_agencije" ? {} : { korisnici: { some: { korisnik_id: user.id, is_deleted: false } } }) },
      select: { id: true }
    }))?.id ?? null;
  }
  return Response.json(await accountingSnapshot(prisma, user, company), { headers });
}
