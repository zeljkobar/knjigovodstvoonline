import { NextResponse } from "next/server";
import {
  authorizeDirectPortalPartnerAccess,
  DIRECT_PORTAL_PARTNER_SEARCH_PERMISSIONS
} from "@/lib/direct-portal-partners";
import { searchPartners } from "@/lib/partner-search";

export async function GET(request: Request) {
  const access = await authorizeDirectPortalPartnerAccess(
    DIRECT_PORTAL_PARTNER_SEARCH_PERMISSIONS
  );

  if (!access.allowed) {
    return NextResponse.json(
      { message: access.message },
      { status: access.status }
    );
  }

  const agencyId = access.context.user.agencija_id;
  if (!agencyId) return NextResponse.json({ results: [] });
  const results = await searchPartners(new URL(request.url).searchParams, {
    agencyId, companyId: access.context.firma.id, portal: true
  });
  return NextResponse.json({ results });
}
