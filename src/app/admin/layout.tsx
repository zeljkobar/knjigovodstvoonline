import Link from "next/link";
import { SidebarAccount, SidebarBrand, SidebarLink } from "@/components/WorkspaceSidebar";
import { SubscriptionMenu } from "./pretplate/SubscriptionMenu";
import { ThemePicker } from "@/components/ThemePicker";
import { logout } from "@/app/actions";
import { canManageSecurity } from "@/lib/two-factor";
import { requireRole } from "@/lib/auth";

export default async function AdminLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await requireRole("admin");

  return (
    <main className="admin-app">
      <aside className="admin-sidebar">
        <SidebarBrand />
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
          <SidebarLink href="/admin/globalni-partneri" section="partneri" label="Globalni partneri" />
          {canManageSecurity(user) && <SidebarLink href="/admin/bezbjednost" section="bezbjednost" label="Bezbjednost naloga" />}
          <SidebarLink href="/admin/sajt" section="podesavanja" label="Admin sajta" />
        </nav>
        <SidebarAccount userName={user.korisnicko_ime} logoutAction={logout} />
      </aside>

      <section className="admin-main"><div className="admin-theme-toolbar"><span>{user.korisnicko_ime}</span><Link href="/pomoc" className="workspace-help-link" target="_blank" rel="noreferrer">Pomoć</Link><ThemePicker/></div>{children}</section>
    </main>
  );
}
