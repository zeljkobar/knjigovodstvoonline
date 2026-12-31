"use client";

import { isAgencyInvoicePath, moduleNames, pathRestriction } from "@/lib/module-policy";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import type { NoticeState } from "@/lib/subscription-notices";

// Server actions render POST forms (or a React javascript: action after hydration).
// GET filters, context switches, exports and licensed sale forms stay usable.
const mutations = 'form[method="post" i],form[action^="javascript:"],form[data-accounting-write]';
const controls = 'input:not([type=hidden]),select,button,textarea';
function guarded(form: HTMLFormElement) {
  return form.matches(mutations) && !form.hasAttribute("data-review-allowed");
}

export function AccountingNotice({ initial, portal = false }: { initial: NoticeState; portal?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState(initial);
  const disabled = !portal && pathRestriction(pathname, state.blocked);
  const reason = state.reason ?? (disabled ? "Usluga „" + moduleNames[disabled] + "“ nije uključena za ovu firmu." : null);
  const sales = pathname.startsWith("/agencija/robno") || pathname.startsWith("/agencija/pos");
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    setState(initial);
    let previous = JSON.stringify(initial);
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const res = await fetch("/api/pretplata/stanje" + (portal ? "?portal=1" : ""), { cache: "no-store", signal: controller.signal });
        if (res.ok) {
          const status = await res.json();
          const next = JSON.stringify(status);
          if (!controller.signal.aborted && next !== previous) {
            previous = next;
            setState(status);
            router.refresh();
          }
        }
      } catch { /* Offline or navigating. The server always rechecks before writing. */ }
      finally { busy = false; }
    }
    // The server just supplied the snapshot. The layout survives navigation.
    const timer = setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      controller.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [initial, portal, router]);

  useEffect(() => {
    if (!reason) return;
    const root = document.querySelector(".admin-main, .client-main");
    if (!root) return;
    const changed = new Set<HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement>();
    function disable() {
      for (const control of changed) if (!control.isConnected) changed.delete(control);
      for (const control of root!.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement>(controls)) {
        if (control.disabled || control.closest("[data-review-allowed]")) continue;
        if (control.hasAttribute("data-accounting-write") || (control.form && guarded(control.form)) ||
            (control instanceof HTMLButtonElement && control.hasAttribute("formaction"))) {
          control.disabled = true;
          changed.add(control);
        }
      }
    }
    const prevent = (event: Event) => {
      if (event.target instanceof HTMLFormElement && guarded(event.target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    disable();
    const observer = new MutationObserver(disable);
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "action", "method"] });
    root.addEventListener("submit", prevent, true);
    return () => {
      root.removeEventListener("submit", prevent, true);
      observer.disconnect();
      for (const control of changed) if (control.isConnected) control.disabled = false;
      changed.clear();
    };
  }, [reason, pathname]);

  // Keep the write guard above active even when Robno has no permanent banner.
  const inventoryOnly = disabled === "ROBNO" && !state.reason && pathname.startsWith("/agencija/robno");
  const showReview = Boolean(reason) && !inventoryOnly;
  if (!showReview && !state.notices.length) return null;
  const contact = <a href={"mailto:" + state.contact}>{state.contact}</a>;
  const details = state.details && pathname !== "/agencija/podesavanja/pretplata" &&
    <Link href="/agencija/podesavanja/pretplata">Moja pretplata</Link>;
  const priority = (notice: NoticeState["notices"][number]) => notice.stopsSale ? 2 : notice.urgent ? 1 : 0;
  // The invoice form already shows a short fiscal status next to the document.
  const messages = state.notices.filter(notice =>
    !(notice.channel === "OFFICE" && notice.stopsSale && isAgencyInvoicePath(pathname))
  ).sort((a, b) => priority(b) - priority(a)).map((notice, i) =>
    <div key={i} className={notice.urgent ? "subscription-urgent" : undefined}>
      <strong>{notice.title}</strong> {notice.text}
    </div>);
  return <>
    {showReview && <aside className="accounting-notice subscription-review" role="status">
      <strong>Samo pregled</strong>
      <span>{reason} Podaci su sačuvani. Možete ih pregledati, štampati i izvoziti.
        {disabled === "ROBNO" && !state.reason
          ? <> <Link href="/agencija/robno/izlazne-fakture">Izlazne fakture</Link> su dostupne kroz računovodstvo.</>
          : sales && " Prodaja uz važeću OFFICE ili POS licencu ostaje dostupna."}
        {" "}Za nastavak unosa i knjiženja pišite na {contact}.</span>
      {details}
    </aside>}
    {messages.length > 0 && <aside className="accounting-notice subscription-messages" role="status">
      {messages.slice(0, 2)}
      {messages.length > 2 && <details>
        <summary>Ostala obavještenja ({messages.length - 2})</summary>
        {messages.slice(2)}
      </details>}
      {!showReview && <div className="subscription-links">{details} <span>Kontakt za produženje · {contact}</span></div>}
    </aside>}
  </>;
}
