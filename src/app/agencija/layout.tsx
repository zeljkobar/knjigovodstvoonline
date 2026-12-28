import "./workspace-topbar.css";
import "./entry-dialogs.css";
import { contractDirectorSelect } from "@/lib/agency-profile";
import { accessibleCompanies } from "@/lib/company-access";
import { accountingSnapshot } from "@/lib/subscription-notices";
import { AccountingNotice } from "@/components/AccountingNotice";
import { DokumentaKufWorkspace } from "@/components/DokumentaKufImport";
import { logout } from "@/app/actions";
import { AgencyTopBar } from "@/components/AgencyTopBar";
import { AgencyWorkspaceShell } from "@/components/AgencyWorkspaceShell";
import { cookies } from "next/headers";
import { requireAgencyWorkspaceUser } from "@/lib/auth";
import { getAgencyNavigation } from "@/lib/navigation";
import { permissionKey } from "@/lib/permission-policy";
import { prisma } from "@/lib/prisma";
import { canManageSecurity } from "@/lib/two-factor";
import { readWorkContext } from "@/lib/work-context";

export default async function AgencijaLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await requireAgencyWorkspaceUser();
  const [workContext, cookieStore] = await Promise.all([
    readWorkContext(),
    cookies()
  ]);
  const collapsedCookie = cookieStore.get("agency-sidebar-collapsed");
  const initialSidebarCollapsed = collapsedCookie
    ? collapsedCookie.value === "true"
    : null;
  const [agencija, firme] = user.agencija_id
    ? await Promise.all([
        prisma.agencija.findUnique({
          where: {
            id: user.agencija_id
          },
          select: {
            naziv: true
          }
        }),
        prisma.firma.findMany({
          where: accessibleCompanies({ ...user, agencija_id: user.agencija_id }),
          orderBy: {
            naziv: "asc"
          },
          select: {
            id: true,
            naziv: true,
            skraceni_naziv: true,
            pib: true,
            ...(user.rola === "admin_agencije" ? {
              pdv_broj: true,
              status_firme: true,
              adresa: true,
              grad: true,
              opstina: true,
              drzava: true,
              odgovorna_lica: {
                ...contractDirectorSelect,
                where: { ...contractDirectorSelect.where, agencija_id: user.agencija_id }
              }
            } : {})
          }
        })
      ])
    : [null, []];
  const activeFirm =
    firme.find((firma) => firma.id === workContext.firmaId) ?? null;
  const [poslovneGodine, prava] = activeFirm
    ? await Promise.all([
        prisma.poslovnaGodina.findMany({
          where: {
            firma_id: activeFirm.id
          },
          orderBy: {
            godina: "desc"
          },
          select: {
            id: true,
            godina: true,
            zakljucena: true
          }
        }),
        user.rola === "admin_agencije"
          ? Promise.resolve([])
          : prisma.korisnikPravo.findMany({
              where: {
                agencija_id: user.agencija_id!,
                korisnik_id: user.id,
                firma_id: activeFirm.id,
                dozvoljeno: true
              },
              select: {
                modul: true,
                akcija: true
              }
            })
      ])
    : [[], []];
  const permissionKeys = new Set(
    prava.map((pravo) => permissionKey(pravo.modul, pravo.akcija))
  );
  const snapshot = user.agencija_id ? await accountingSnapshot(prisma, user, activeFirm?.id ?? null) : null;
  const blocked = snapshot?.blocked ?? [];
  const navigation = getAgencyNavigation(user.rola, permissionKeys, blocked);
  const activeYear =
    poslovneGodine.find((godina) => godina.id === workContext.poslovnaGodinaId) ??
    poslovneGodine[0] ??
    null;

  return (
    <AgencyWorkspaceShell
      initialCollapsed={initialSidebarCollapsed}
      logoutAction={logout}
      navigation={navigation}
      userName={user.korisnicko_ime}
    >
      <DokumentaKufWorkspace key={user.id}>
        <AgencyTopBar
          key={`${activeFirm?.id ?? ""}:${activeYear?.id ?? ""}`}
          preferenceKey={`knjige:firms:${user.agencija_id}:${user.id}`}
          agencyName={agencija?.naziv ?? "Agencija"}
          activeFirmId={activeFirm?.id ?? ""}
          activeYearId={activeYear?.id ?? ""}
          currentYear={activeYear?.godina ?? new Date().getFullYear()}
          firms={firme}
          navigation={navigation}
          blocked={blocked}
          permissionKeys={[...permissionKeys]}
          years={poslovneGodine}
          userName={user.korisnicko_ime}
          userRole={user.rola}
          showAccountSecurity={canManageSecurity(user)}
        />
        {snapshot && <AccountingNotice key={activeFirm?.id} initial={snapshot}/>}
        {children}
      </DokumentaKufWorkspace>
    </AgencyWorkspaceShell>
  );
}
