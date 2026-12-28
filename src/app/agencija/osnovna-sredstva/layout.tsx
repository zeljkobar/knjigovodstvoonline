"use client";

import type { KeyboardEvent, ReactNode } from "react";
import "../accounting-ui.css";
import "./assets.css";

function navigateAssetForm(event: KeyboardEvent<HTMLDivElement>) {
  const field = event.target;
  if (
    (event.key !== "Enter" && event.key !== "F8") || event.defaultPrevented ||
    event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
    !(field instanceof HTMLElement) || !event.currentTarget.contains(field) ||
    field.closest('dialog, [role="dialog"], [aria-expanded="true"]')
  ) return;

  const form = field.closest<HTMLFormElement>("form");
  if (!form?.matches(".admin-form, .compact-form") || form.matches('[method="get" i]')) return;

  // Save only the explicitly marked action in this editor. Never infer it from button order.
  if (event.key === "F8") {
    const save = form.querySelector<HTMLButtonElement>('button[type="submit"][aria-keyshortcuts="F8"]:enabled');
    if (save && !field.closest(".danger-button")) {
      event.preventDefault();
      if (!event.repeat) form.requestSubmit(save);
    }
    return;
  }

  if (!field.matches("input, select, textarea")) return;
  event.preventDefault();
  if (event.repeat) return;
  const result = field.closest(".partner-search-field")?.querySelector<HTMLButtonElement>(".partner-search-results button:enabled");
  if (result) {
    result.focus();
    return;
  }
  const next = Array.from(form.querySelectorAll<HTMLElement>(
    'input:enabled:not([type="hidden"], [readonly]), select:enabled, textarea:enabled:not([readonly]), button[type="submit"]:enabled'
  )).find(el =>
    (field.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) &&
    el.tabIndex >= 0 && el.getClientRects().length && !el.closest("details:not([open]), [hidden]")
  );
  next?.focus();
}

export default function FixedAssetsLayout({ children }: { children: ReactNode }) {
  return <div className="accounting-ui asset-office" onKeyDown={navigateAssetForm}>{children}</div>;
}
