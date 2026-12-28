"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function SidebarIcon({ section }: { section: string }) {
  const paths: Record<string, ReactNode> = {
    dokumentacija: <path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18" />,
    blagajna: <path d="M19 8V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15v12H5a2 2 0 0 1-2-2V6m17 6h-4a2 2 0 0 0 0 4h4m-4-2h.1" />,
    pretplate: <path d="M3 5h18v14H3zM3 10h18M7 15h3" />,
    uputstva: <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />,
    api: <path d="m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16" />,
    partneri: <><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></>,
    bezbjednost: <path d="M12 2q4 3 8 3v6q0 7-8 11-8-4-8-11V5q4 0 8-3Zm-4 10 3 3 5-6" />,
    odjava: <path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5" />,
    dashboard: (
      <>
        <rect height="7" rx="1" width="7" x="3" y="3" />
        <rect height="7" rx="1" width="7" x="14" y="3" />
        <rect height="7" rx="1" width="7" x="3" y="14" />
        <rect height="7" rx="1" width="7" x="14" y="14" />
      </>
    ),
    firme: (
      <>
        <path d="M4 21V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v16" />
        <path d="M17 9h2a2 2 0 0 1 2 2v10M8 7h2M13 7h1M8 11h2M13 11h1M8 15h2M13 15h1M3 21h19" />
      </>
    ),
    nalozi: (
      <>
        <path d="M6 3h9l4 4v14H6z" />
        <path d="M14 3v5h5M9 12h6M9 16h6" />
      </>
    ),
    racuni: (
      <>
        <path d="M5 4h14v16l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3L5 20z" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </>
    ),
    pdv: (
      <>
        <circle cx="8" cy="8" r="2.25" />
        <circle cx="16" cy="16" r="2.25" />
        <path d="m17.5 6.5-11 11" />
      </>
    ),
    izvodi: (
      <>
        <path d="M3 7h18M5 7V5h14v2M5 7v12h14V7M8 11h8M8 15h5" />
      </>
    ),
    pos: (
      <>
        <path d="M5 8h14l1 13H4zM7 8l1-5h8l1 5" />
        <path d="M8 12h8M8 16h3M15 16h1" />
      </>
    ),
    robno: (
      <>
        <path d="m4 7 8-4 8 4-8 4zM4 7v10l8 4 8-4V7M12 11v10" />
      </>
    ),
    plate: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3.5 20a5.5 5.5 0 0 1 11 0M16 7h5M18.5 4.5v5" />
      </>
    ),
    "osnovna-sredstva": (
      <>
        <path d="M4 20h16M6 20V8h12v12M9 8V4h6v4" />
        <path d="M9 12h2M13 12h2M9 16h2M13 16h2" />
      </>
    ),
    "zavrsni-racun": (
      <>
        <path d="M5 3h14v18H5zM9 8h6M9 12h6" />
        <path d="m9 17 2 2 4-4" />
      </>
    ),
    izvjestaji: (
      <>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </>
    ),
    irms: (
      <>
        <path d="M3 8l9-5 9 5H3zm3 4v6m6-6v6m6-6v6M3 21h18" />
      </>
    ),
    korisnici: (
      <>
        <circle cx="9" cy="8" r="3" />
        <circle cx="17" cy="10" r="2.5" />
        <path d="M3 20a6 6 0 0 1 12 0M14 16a5 5 0 0 1 7 4" />
      </>
    ),
    podesavanja: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" />
      </>
    )
  };

  return (
    <svg aria-hidden="true" className="sidebar-icon" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
      {paths[section] ?? paths.dashboard}
    </svg>
  );
}

export function SidebarBrand() {
  return (
    <div className="sidebar-brand" aria-label="Summa Summarum" role="img">
      <span className="sidebar-mark" />
      <span className="sidebar-brand-copy">Summa Summarum</span>
    </div>
  );
}

export function SidebarLink({ href, section, label, collapsed, prefetch, current }: {
  current?: boolean;
  href: string;
  section: string;
  label: string;
  collapsed?: boolean;
  prefetch?: false;
}) {
  const pathname = usePathname();
  const link = useRef<HTMLAnchorElement>(null);
  const root = href === "/agencija" || href === "/admin";
  const fiscalChild = href === "/admin/fiskalizacija" &&
    /^\/admin\/fiskalizacija\/(korisnici|aplikacije)(\/|$)/.test(pathname);
  const active = current ?? (pathname === href || (!root && !fiscalChild && pathname.startsWith(`${href}/`)));

  useLayoutEffect(() => {
    const nav = link.current?.closest("nav");
    if (!active || !nav || !link.current || nav.scrollHeight <= nav.clientHeight) return;
    const item = link.current.getBoundingClientRect();
    const bounds = nav.getBoundingClientRect();
    if (item.top < bounds.top || item.bottom > bounds.bottom) {
      nav.scrollTop += item.top - bounds.top - (nav.clientHeight - item.height) / 2;
    }
  }, [active, collapsed]);

  return (
    <Link
      ref={link}
      href={href}
      prefetch={prefetch}
      aria-current={active ? "page" : undefined}
      aria-label={label}
      title={collapsed ? label : undefined}
    >
      <SidebarIcon section={section} />
      <span className="admin-nav-label">{label}</span>
    </Link>
  );
}

export function SidebarAccount({ userName, logoutAction }: {
  userName: string;
  logoutAction: () => Promise<void>;
}) {
  return (
    <form className="sidebar-account" action={logoutAction}>
      <span className="admin-user" title={userName}>
        <span aria-hidden="true" className="admin-user-initial">{userName.slice(0, 1).toUpperCase()}</span>
        <span className="admin-user-label">{userName}</span>
      </span>
      <button className="sidebar-button" aria-label="Odjava" title="Odjava" type="submit">
        <SidebarIcon section="odjava" />
        <span className="sidebar-button-label">Odjava</span>
      </button>
    </form>
  );
}
