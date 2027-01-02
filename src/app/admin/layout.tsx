import Link from "next/link";
import { SidebarAccount, SidebarIcon, SidebarLink } from "@/components/WorkspaceSidebar";
import { AdminSidebar } from "./AdminSidebar";
import { SubscriptionMenu } from "./pretplate/SubscriptionMenu";
import { ThemePicker } from "@/components/ThemePicker";
import { logout } from "@/app/actions";
import { canManageSecurity } from "@/lib/two-factor";
import { requireRole } from "@/lib/auth";
import "@/app/agencija/accounting-ui.css";
import "./admin.css";

export default async function AdminLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await requireRole("admin");

  return (
    <main className="admin-app">
      <AdminSidebar>
        <nav className="admin-nav" aria-label="Admin navigacija">
          <span className="sidebar-heading">Administracija</span>
          <SidebarLink href="/admin" section="dashboard" label="Pregled" />
          <SidebarLink href="/admin/agencije" section="firme" label="Agencije" />
          <SidebarLink href="/admin/agencijski-korisnici" section="korisnici" label="Admini agencija" />
          <SubscriptionMenu />
          <SidebarLink href="/uputstva-administratora" prefetch={false} section="uputstva" label="Administratorska uputstva" />
          <span className="sidebar-heading">Fiskalizacija</span>
          <SidebarLink href="/admin/fiskalizacija" section="pos" label="Fiskalna platforma" />
          <SidebarLink href="/admin/fiskalizacija/korisnici" section="plate" label="Fiskalni klijenti" />
          <SidebarLink href="/admin/fiskalizacija/aplikacije" section="api" label="API aplikacije" />
          <span className="sidebar-heading">Sistem</span>
          <SidebarLink href="/admin/radna-mjesta" section="nalozi" label="Radna mjesta" />
          <SidebarLink href="/admin/kontni-plan" section="nalozi" label="Globalni kontni plan" />
          <SidebarLink href="/admin/mapiranje-konta" section="nalozi" label="Mapiranje kontnih planova" />
          <SidebarLink href="/admin/seme-knjizenja" section="nalozi" label="Šeme knjiženja" />
          <SidebarLink href="/admin/globalni-partneri" section="partneri" label="Globalni partneri" />
          {canManageSecurity(user) && <SidebarLink href="/admin/bezbjednost" section="bezbjednost" label="Bezbjednost naloga" />}
          <SidebarLink href="/admin/sajt" section="podesavanja" label="Admin sajta" />
        </nav>
        <SidebarAccount userName={user.korisnicko_ime} logoutAction={logout} />
      </AdminSidebar>

      <section className="admin-main platform-main">
        <div className="admin-theme-toolbar">
          <Link href="/admin" className="platform-home">
            <SidebarIcon section="dashboard" /> Administracija
          </Link>
          <Link href="/pomoc" className="workspace-help-link" target="_blank" rel="noreferrer">Pomoć</Link>
          <ThemePicker />
          <span className="platform-user" title={user.korisnicko_ime}>
            <span aria-hidden="true">{user.korisnicko_ime.slice(0, 1).toUpperCase()}</span>
            <strong>{user.korisnicko_ime}</strong>
          </span>
        </div>
        <div className="accounting-ui platform-content">{children}</div>
      </section>
    </main>
  );
}
