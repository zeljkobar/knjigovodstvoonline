"use client";

import { SidebarAccount, SidebarBrand, SidebarLink } from "./WorkspaceSidebar";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { agencyMenuPath, getSectionFromPath, type NavigationItem } from "@/lib/navigation";

const sidebarStorageKey = "agency-sidebar-collapsed";
const sidebarCookieKey = "agency-sidebar-collapsed";
const sidebarPreferenceMaxAge = 60 * 60 * 24 * 365;

function navigationGroup(section: string) {
  if (["dashboard", "firme", "dokumentacija"].includes(section)) return "Agencija";
  if (["korisnici", "podesavanja"].includes(section)) return "Administracija";
  return "Knjigovodstvo";
}

type AgencyWorkspaceShellProps = {
  children: ReactNode;
  initialCollapsed: boolean | null;
  logoutAction: () => Promise<void>;
  navigation: NavigationItem[];
  userName: string;
};

export function AgencyWorkspaceShell({
  children,
  initialCollapsed,
  logoutAction,
  navigation,
  userName
}: AgencyWorkspaceShellProps) {
  const pathname = usePathname();
  const section = getSectionFromPath(agencyMenuPath(pathname, useSearchParams()));
  const [collapsed, setCollapsed] = useState(initialCollapsed ?? false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useLayoutEffect(() => {
    if (initialCollapsed !== null) {
      return;
    }

    const storedCollapsed =
      window.localStorage.getItem(sidebarStorageKey) === "true";

    setCollapsed(storedCollapsed);
    document.cookie = `${sidebarCookieKey}=${storedCollapsed}; path=/; max-age=${sidebarPreferenceMaxAge}; samesite=lax`;
  }, [initialCollapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobileOpen]);

  function toggleCollapsed() {
    setCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem(sidebarStorageKey, String(next));
      document.cookie = `${sidebarCookieKey}=${next}; path=/; max-age=${sidebarPreferenceMaxAge}; samesite=lax`;
      return next;
    });
  }

  return (
    <main
      className={`admin-app agency-app${collapsed ? " sidebar-collapsed" : ""}${mobileOpen ? " sidebar-mobile-open" : ""}`}
    >
      <button
        aria-controls="agency-sidebar"
        aria-expanded={mobileOpen}
        aria-label={mobileOpen ? "Zatvori glavni meni" : "Otvori glavni meni"}
        className="sidebar-mobile-trigger"
        onClick={() => setMobileOpen((current) => !current)}
        type="button"
      >
        <span aria-hidden="true">{mobileOpen ? "×" : "☰"}</span>
        <strong>Meni</strong>
      </button>

      <button
        aria-controls="agency-sidebar"
        aria-expanded={!collapsed}
        aria-label={collapsed ? "Proširi glavni meni" : "Sklopi glavni meni"}
        className="sidebar-collapse-button"
        onClick={toggleCollapsed}
        title={collapsed ? "Proširi meni" : "Sklopi meni"}
        type="button"
      >
        <span aria-hidden="true">{collapsed ? "›" : "‹"}</span>
      </button>

      <button
        aria-label="Zatvori glavni meni"
        className="sidebar-mobile-backdrop"
        onClick={() => setMobileOpen(false)}
        tabIndex={mobileOpen ? 0 : -1}
        type="button"
      />

      <aside className="admin-sidebar agency-sidebar" id="agency-sidebar">
        <SidebarBrand />
        <nav className="admin-nav" aria-label="Agencijska navigacija">
          {navigation.map((item, index) => {
            const group = navigationGroup(item.section);
            const startsGroup = index === 0 || navigationGroup(navigation[index - 1].section) !== group;
            return (
              <Fragment key={item.href}>
                {startsGroup && <span className="sidebar-heading">{group}</span>}
                <SidebarLink current={item.section === section} href={item.href} label={item.label} section={item.section} collapsed={collapsed} />
              </Fragment>
            );
          })}
        </nav>
        <SidebarAccount userName={userName} logoutAction={logoutAction} />
      </aside>

      <section className="admin-main">{children}</section>
    </main>
  );
}
