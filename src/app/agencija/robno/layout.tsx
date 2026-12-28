"use client";

import type { KeyboardEvent, ReactNode } from "react";
import "../accounting-ui.css";
import "./inventory.css";

function handleEntry(event: KeyboardEvent<HTMLDivElement>) {
  const field = event.target;
  if (
    event.defaultPrevented || event.nativeEvent.isComposing ||
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
    !(field instanceof HTMLElement) || !event.currentTarget.contains(field) ||
    field.closest('dialog, [role="dialog"], .mapr-calculation-preview')
  ) return;

  const form = field.closest("form");
  if (!form || form.matches('.calculation-item-form, .inline-filter-form, [method="get" i]')) return;

  if (event.key === "F8") {
    const save = form.querySelector<HTMLButtonElement>('button[type="submit"][aria-keyshortcuts="F8"]:enabled');
    if (!save || form.querySelector('dialog[open], [aria-expanded="true"]')) return;
    event.preventDefault();
    if (!event.repeat) form.requestSubmit(save);
    return;
  }

  // Filters, row editors and search widgets have their own keyboard handling.
  if (event.key !== "Enter" || !form.matches(".admin-form") || form.closest("td")) return;
  if (event.repeat) {
    event.preventDefault();
    return;
  }
  if (!field.matches("input, select, textarea") || field.matches('[role="combobox"], [aria-expanded="true"]')) return;
  event.preventDefault();

  const result = field.closest(".partner-search-field")?.querySelector<HTMLElement>(".partner-search-results button");
  if (result) {
    result.focus();
    return;
  }
  const fields = Array.from(form.querySelectorAll<HTMLElement>(
    'input:enabled:not([type="hidden"]), select:enabled, textarea:enabled, button[type="submit"]:enabled'
  )).filter(el => el.tabIndex >= 0 && el.getClientRects().length && !el.closest("details:not([open])"));
  const index = fields.indexOf(field);
  if (index >= 0) fields[index + 1]?.focus();
}

export default function InventoryLayout({ children }: { children: ReactNode }) {
  return <div className="accounting-ui inventory-office" onKeyDown={handleEntry}>{children}</div>;
}
