import { accountingSnapshot } from "@/lib/subscription-notices";
/* eslint-disable @next/next/no-html-link-for-pages -- Fiscal portal entry must use document navigation through the cookie-setting context route, without Link prefetch/router caching. */
import { AccountingNotice } from "@/components/AccountingNotice";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { ThemePicker } from "@/components/ThemePicker";
import { logout } from "@/app/actions";
import { clientSections, getClientContext } from "@/lib/client-portal";
import { hasAllPermissions } from "@/lib/permissions";
import { getDirectPortalContext } from "@/lib/direct-portal";

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const [context, fiscal] = await Promise.all([getClientContext(), getDirectPortalContext()]);
  const visible = await Promise.all(clientSections.map(async (item) => ({ ...item,
    allowed: Boolean(context.firma && await hasAllPermissions(context.user,
      item.modules.map((modul) => ({ firmaId: context.firma!.id, modul, akcija: "view" as const }))))
  })));
  return <main className="portal-app client-app">
    <aside className="portal-sidebar">
      <Link className="portal-brand" href="/klijent"><span className="sidebar-logo">SS</span><span><small>SUMMA SUMMARUM</small><strong>Portal firme</strong></span></Link>
      <p className="portal-sidebar-company">{context.firma?.naziv ?? "Klijentski pristup"}</p>
      <nav className="client-navigation" aria-label="Klijentski meni">
        <Link href="/klijent">Početna</Link>
        {visible.filter((item) => item.allowed).map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}
        {fiscal.state === "READY" ? <a href="/portal/kontekst?returnTo=%2Fportal">Fiskalizacija</a> : null}
      </nav>
      <form action={logout}><button className="portal-logout" type="submit">Odjava</button></form>
    </aside>
    <div className="client-main">
      <header className="admin-panel client-context">
        <div className="theme-user-group"><div className="client-context-identity"><span>Prijavljeni korisnik</span><strong>{context.user.korisnicko_ime}</strong></div><Link href="/pomoc" className="workspace-help-link" target="_blank" rel="noreferrer">Pomoć</Link><ThemePicker/></div>
        {context.firma ? <form action="/klijent/kontekst" className="client-year-form">
          <label>Poslovna godina<select name="godina" defaultValue={context.year?.id ?? ""}>{context.years.map((year) => <option key={year.id} value={year.id}>{year.godina}</option>)}</select></label>
          <button className="secondary-button" type="submit">Prikaži</button>
        </form> : null}
      </header>
      {context.user.agencija_id && <AccountingNotice initial={await accountingSnapshot(prisma, context.user, context.firma?.id ?? null)}/>}
      {children}
    </div>
  </main>;
}
