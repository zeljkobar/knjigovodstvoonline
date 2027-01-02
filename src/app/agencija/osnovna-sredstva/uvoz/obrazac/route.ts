import * as XLSX from "xlsx";
import { headers } from "@/lib/fixed-assets-opening";
import { requireAnyRole } from "@/lib/auth";
import { requirePermissionForUser } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
export async function GET() {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]),
    ctx = await readWorkContext();
  if (!ctx.firmaId || !ctx.poslovnaGodinaId) return new Response(null, { status: 404 });
  await requirePermissionForUser(user, { firmaId: ctx.firmaId, modul: "osnovna_sredstva", akcija: "create" });
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([headers]);
  sheet["!cols"] = headers.map(() => ({ wch: 21 }));
  XLSX.utils.book_append_sheet(book, sheet, "Sredstva");
  return new Response(new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" })), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="Osnovna-sredstva.xlsx"',
    },
  });
}
