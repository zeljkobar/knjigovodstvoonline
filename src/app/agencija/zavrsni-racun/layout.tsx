"use client";

import type { KeyboardEvent, ReactNode } from "react";

import "../accounting-ui.css";
import "../nalozi/journals.css";
import "../financial-ui.css";
import "./final.css";

// Only enabled for data entry. The journal and the PD return have their own Enter handlers.
function navigate(event: KeyboardEvent<HTMLDivElement>) {
  const field = event.target;
  if (
    (event.key !== "Enter" && event.key !== "F8") || event.defaultPrevented ||
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing ||
    !(field instanceof HTMLInputElement || field instanceof HTMLSelectElement) ||
    !event.currentTarget.contains(field)
  ) return;

  const editor = field.closest<HTMLElement>("[data-final-editor]");
  if (!editor) return;

  if (event.key === "F8") {
    const save = editor.querySelector<HTMLButtonElement>('button[aria-keyshortcuts="F8"]:enabled');
    if (save) {
      event.preventDefault();
      if (!event.repeat) save.click();
    }
    return;
  }

  event.preventDefault();
  if (event.repeat) return;
  // Skip per-cell reset actions, hidden row metadata and computed totals.
  const fields = editor.querySelectorAll<HTMLElement>(
    'input:enabled:not([type="hidden"], [readonly]), select:enabled, button[type="submit"]:enabled:not([name="reset_key"])'
  );
  const next = Array.from(fields).find(el =>
    (field.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) &&
    el.tabIndex >= 0 && el.getClientRects().length
  );
  next?.focus();
  if (next instanceof HTMLInputElement && next.inputMode === "decimal") next.select();
}

export default function FinalAccountLayout({ children }: { children: ReactNode }) {
  return <div className="accounting-ui financial-ui final-office" onKeyDown={navigate}>{children}</div>;
}
