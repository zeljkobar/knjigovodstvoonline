"use client";

import type { ModuleCode } from "@/lib/module-policy";
import Link from "next/link";
import { CompanyPicker, type WorkspaceCompany } from "./CompanyPicker";
import { ThemePicker } from "./ThemePicker";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  agencyMenuPath,
  getActiveSubNavigation,
  getSectionFromPath,
  getSubNavigation,
  type NavigationItem,
  type SubNavigationItem
} from "@/lib/navigation";
import type { SessionUser } from "@/lib/session";

type AgencyTopBarProps = {
  activeFirmId: string;
  activeYearId: string;
  agencyName: string;
  currentYear: number;
  firms: WorkspaceCompany[];
  preferenceKey: string;
  navigation: NavigationItem[];
  permissionKeys: string[];
  blocked?: ModuleCode[];
  userName: string;
  userRole: SessionUser["rola"];
  showAccountSecurity?: boolean;
  years: Array<{
    id: string;
    godina: number;
    zakljucena: boolean;
  }>;
};

function WorkspaceTabs({ items, active, label, nested = false }: {
  items: SubNavigationItem[];
  active?: SubNavigationItem;
  label: string;
  nested?: boolean;
}) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const tabs = nav.current;
    const current = tabs?.querySelector<HTMLElement>("[aria-current]");
    if (!tabs || !current) return;

    const observer = new ResizeObserver(() => {
      if (tabs.scrollWidth <= tabs.clientWidth) return;
      const offset = current.getBoundingClientRect().left - tabs.getBoundingClientRect().left;
      tabs.scrollLeft += offset - (tabs.clientWidth - current.offsetWidth) / 2;
    });
    observer.observe(tabs);
    return () => observer.disconnect();
  }, [active?.href]);

  return (
    <nav ref={nav} className={nested ? "section-subtabs" : "section-tabs"} aria-label={label}>
      {items.map(item => (
        <Link key={item.href} href={item.href} className={item === active ? "active" : undefined}
          aria-current={item === active ? "page" : undefined}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export function AgencyTopBar({
  activeFirmId,
  activeYearId,
  agencyName,
  currentYear,
  firms,
  preferenceKey,
  navigation,
  permissionKeys,
  blocked = [],
  userName,
  userRole,
  showAccountSecurity = false,
  years
}: AgencyTopBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pendingChange, setPendingChange] = useState<"clear" | AgencyTopBarProps["years"][number] | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const isSwitching = submitting || refreshing;
  const [switchError, setSwitchError] = useState("");
  async function switchContext(firmId: string, yearId?: string) {
    if (isSwitching) return;
    const query = new URLSearchParams({ firma_id: firmId });
    if (yearId) query.set("poslovna_godina_id", yearId);
    setSubmitting(true);
    setSwitchError("");
    try {
      const response = await fetch(`/agencija/kontekst?${query}`, { headers: { "X-Workspace-Refresh": "1" } });
      if (response.status !== 204) throw new Error();
      setPendingChange(null);
      startTransition(() => {
        if (searchParams.size) router.replace(pathname);
        router.refresh();
      });
    } catch {
      setSwitchError("Promjena nije uspjela. Osvježite stranicu i pokušajte ponovo.");
    } finally {
      setSubmitting(false);
    }
  }
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pendingChange && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    } else if (!pendingChange && dialog.open) {
      dialog.close();
    }
  }, [pendingChange]);
  const activeYear = years.find(year => year.id === activeYearId);
  const menuPath = agencyMenuPath(pathname, searchParams);
  const section = getSectionFromPath(menuPath);
  const currentSection = navigation.find((item) => item.section === section);
  const subItems = currentSection
    ? getSubNavigation(section, userRole, new Set(permissionKeys), blocked, showAccountSecurity)
    : [];
  const { active, nested } = getActiveSubNavigation(subItems, menuPath, searchParams);

  return (
    <header className="workspace-topbar">
      <div className="context-row">
        <div className="workspace-agency workspace-identity" title={agencyName}>
          <small>Agencija</small>
          <strong>{agencyName}</strong>
        </div>
        <CompanyPicker
          firms={firms}
          activeFirmId={activeFirmId}
          preferenceKey={preferenceKey}
          busy={isSwitching}
          error={switchError}
          onResetError={() => setSwitchError("")}
          onSelect={id => void switchContext(id)}
          onClear={() => { setSwitchError(""); setPendingChange("clear"); }}
        />
        <label className="workspace-year">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m-7 3h2"/></svg>
          <span className="workspace-identity">
            <small>Poslovna godina</small>
            <strong aria-hidden="true">{activeYear?.godina ?? currentYear}{activeYear?.zakljucena && " · zaključena"}</strong>
            <select
              aria-label="Aktivna poslovna godina"
              value={activeYearId}
              disabled={isSwitching || !activeFirmId || years.length === 0}
              name="poslovna_godina_id"
              onChange={event => {
                const year = years.find(item => item.id === event.target.value);
                if (year && year.id !== activeYearId) {
                  setSwitchError("");
                  setPendingChange(year);
                }
              }}
            >
              {years.length === 0 ? <option value="">{currentYear}</option> :
                years.map(year => <option key={year.id} value={year.id}>
                  {year.godina}{year.zakljucena ? " · zaključena" : ""}
                </option>)}
            </select>
          </span>
          <svg className="workspace-arrows" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </label>
        <div className="workspace-tools">
          <Link href="/pomoc" className="workspace-help-link" target="_blank" rel="noreferrer" aria-label="Pomoć" title="Pomoć">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.4 9a2.7 2.7 0 1 1 4.2 2.3c-1 .6-1.6 1-1.6 2.2m0 3h.01"/></svg>
          </Link>
          <ThemePicker />
          <div className="workspace-user" title={userName}>
            <span aria-hidden="true">{userName.slice(0, 1).toUpperCase()}</span>
            <strong>{userName}</strong>
          </div>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className="context-switch-dialog"
        aria-labelledby="context-switch-title"
        aria-describedby="context-switch-message"
        onCancel={(event) => {
          event.preventDefault();
          if (!isSwitching) setPendingChange(null);
        }}
      >
        {pendingChange ? <>
          <div className="context-switch-icon" aria-hidden="true">⇄</div>
          <h2 id="context-switch-title">{pendingChange === "clear" ? "Poništi izbor firme" : "Promjena poslovne godine"}</h2>
          <p id="context-switch-message">
            {pendingChange === "clear" ? "Da li želite da poništite izbor firme i poslovne godine?"
              : <>Da li želite da pređete na <strong>{pendingChange.godina}.</strong> godinu?{pendingChange.zakljucena && " Ova godina je zaključena."}</>}
          </p>
          <form onSubmit={event => {
            event.preventDefault();
            if (pendingChange === "clear") void switchContext("");
            else void switchContext(activeFirmId, pendingChange.id);
          }}>
            {switchError && <p role="alert">{switchError}</p>}
            <div className="context-switch-actions">
              <button ref={cancelRef} type="button" className="secondary-button" disabled={isSwitching} onClick={() => setPendingChange(null)}>Odustani</button>
              <button type="submit" className="primary-button" disabled={isSwitching}>{isSwitching ? "Prelazak…" : pendingChange === "clear" ? "Poništi izbor" : "Da, promijeni godinu"}</button>
            </div>
          </form>
        </> : null}
      </dialog>

      {subItems.length > 0 && (
        <WorkspaceTabs items={subItems} active={active} label={`${currentSection?.label ?? "Sekcija"} podmeni`} />
      )}
      {active?.children && active.children.length > 0 && (
        <WorkspaceTabs items={active.children} active={nested} label={`${active.label} podmeni`} nested />
      )}
    </header>
  );
}
