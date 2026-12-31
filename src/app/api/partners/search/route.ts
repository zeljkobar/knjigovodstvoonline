import { NextResponse } from "next/server";
import { getCurrentUser, isDirectFiscalTenantUser } from "@/lib/auth";
import { searchPartners } from "@/lib/partner-search";
import { readWorkContext } from "@/lib/work-context";
import { hasAnyPermission, hasPermission } from "@/lib/permissions";

export async function GET(request: Request) {
  const user = await getCurrentUser();

  if (!user || !["admin_agencije", "korisnik_agencije", "klijent"].includes(user.rola)) {
    return NextResponse.json({ message: "Niste prijavljeni." }, { status: 401 });
  }

  if (isDirectFiscalTenantUser(user)) {
    return NextResponse.json(
      { message: "Portal pretraga kupaca još nije aktivirana." },
      { status: 403 }
    );
  }

  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId) {
    return NextResponse.json({ results: [] });
  }
  if (user.rola === "klijent" && !(await hasPermission(user, { firmaId: workContext.firmaId, modul: "pos", akcija: "create" }))) {
    return NextResponse.json({ message: "Nemate pravo POS prodaje." }, { status: 403 });
  }

  if (
    user.rola !== "klijent" &&
    !(await hasAnyPermission(user, [
      { firmaId: workContext.firmaId, modul: "nalozi", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "ulazni_racuni", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "izlazni_racuni", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "robno", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "kalkulacije", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "pos", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "izvodi", akcija: "view" },
      { firmaId: workContext.firmaId, modul: "izvjestaji", akcija: "view" }
    ]))
  ) {
    return NextResponse.json({ message: "Nemate pravo pregleda partnera." }, { status: 403 });
  }

  const results = await searchPartners(new URL(request.url).searchParams, {
    agencyId: user.agencija_id, companyId: workContext.firmaId, portal: false
  });
  return NextResponse.json({ results });
}
