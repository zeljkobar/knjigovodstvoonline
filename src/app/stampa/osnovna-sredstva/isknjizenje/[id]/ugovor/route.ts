import { requireAnyRole } from "@/lib/auth";
import { requirePermissionForUser } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]),
    ctx = await readWorkContext(),
    { id } = await params;
  if (!user.agencija_id || !ctx.firmaId || !ctx.poslovnaGodinaId) return new Response(null, { status: 404 });
  await requirePermissionForUser(user, { firmaId: ctx.firmaId, modul: "osnovna_sredstva", akcija: "view" });
  const d = await prisma.osIsknjizenje.findFirst({
    where: { id, agencija_id: user.agencija_id, firma_id: ctx.firmaId, poslovna_godina_id: ctx.poslovnaGodinaId },
    select: { prilog: true },
  });
  if (!d?.prilog) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(d.prilog), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="ugovor.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
