import { cache } from "react";
import { accessibleCompanies } from "./company-access";
import { rawPrisma } from "./prisma";
import { readSession } from "./session";
import { cookies } from "next/headers";

export const ACTIVE_COMPANY_COOKIE = "sso_active_company";
export const ACTIVE_YEAR_COOKIE = "sso_active_year";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 60;

export type WorkContext = {
  firmaId: string | null;
  poslovnaGodinaId: string | null;
};

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Cookies only select a context. Resolve ownership and assignment again on each request.
export const readWorkContext = cache(async (): Promise<WorkContext> => {
  const jar = await cookies();
  const firmaId = jar.get(ACTIVE_COMPANY_COOKIE)?.value;
  const year = jar.get(ACTIVE_YEAR_COOKIE)?.value;
  const empty = { firmaId: null, poslovnaGodinaId: null };
  if (!firmaId || !uuid.test(firmaId) || (year && !uuid.test(year))) return empty;
  const session = await readSession(rawPrisma);
  if (!session?.agencijaId || session.rola === "admin") return empty;
  const firm = await rawPrisma.firma.findFirst({
    where: {
      id: firmaId,
      ...accessibleCompanies({ id: session.korisnikId, agencija_id: session.agencijaId, rola: session.rola }),
      ...(year ? { poslovne_godine: { some: { id: year } } } : {})
    },
    select: { id: true }
  });
  return firm ? { firmaId: firm.id, poslovnaGodinaId: year || null } : empty;
});

export async function clearWorkContext() {
  const cookieStore = await cookies();
  cookieStore.delete(ACTIVE_COMPANY_COOKIE);
  cookieStore.delete(ACTIVE_YEAR_COOKIE);
}

export function workContextCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge: MAX_AGE_SECONDS,
    path: "/"
  };
}
