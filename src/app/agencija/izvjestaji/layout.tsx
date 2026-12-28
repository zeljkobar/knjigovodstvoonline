"use client";

import type { KeyboardEvent, ReactNode } from "react";
import "../accounting-ui.css";
import "../nalozi/journals.css";
import "../financial-ui.css";
import "./reports.css";

function handleFilterKey(event: KeyboardEvent<HTMLDivElement>) {
  const field = event.target;
  if (
    event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing ||
    event.altKey || event.ctrlKey || event.shiftKey || event.metaKey ||
    !(field instanceof HTMLInputElement) || !event.currentTarget.contains(field)
  ) return;

  const form = field.form;
  if (form?.method !== "get" || !form.matches(".admin-form, .account-card-search-form")) return;

  // Leave the account picker and native partner suggestions in control of Enter.
  if (field.type === "search" && !field.list) {
    event.preventDefault();
    if (!event.repeat) form.requestSubmit();
  } else if (field.type === "date") {
    const end = form.querySelector<HTMLInputElement>('input[type="date"]:is([name="datum_do"], [name="do"]):enabled');
    if (!end) return;
    event.preventDefault();
    if (event.repeat) return;
    if (field === end) form.requestSubmit();
    else end.focus();
  }
}

export default function ReportsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="accounting-ui financial-ui reports-office" onKeyDown={handleFilterKey}>
      {children}
    </div>
  );
}
