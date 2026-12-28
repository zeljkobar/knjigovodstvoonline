"use client";

import type { KeyboardEvent, ReactNode } from "react";
import "./accounting-ui.css";
import "./financial-ui.css";
import "./administration.css";

function handleEnter(event: KeyboardEvent<HTMLDivElement>) {
  const field = event.target;
  if (
    event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing ||
    event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
    !(field instanceof HTMLInputElement) || !event.currentTarget.contains(field) ||
    !["text", "search", "date", "month", "email", "tel", "number", "password"].includes(field.type) ||
    field.readOnly || field.list || field.hasAttribute("data-account-search")
  ) return;

  const form = field.form;
  if (!form) return;
  if (form.matches("[data-admin-filter]") && form.method === "get") {
    event.preventDefault();
    if (event.repeat) return;
    const end = field.name === "od" && form.querySelector<HTMLInputElement>('input[name="do"]');
    if (end) end.focus();
    else form.requestSubmit();
    return;
  }

  // Move to the next field, then to the confirmation button. Never submit a change here.
  if (!form.matches(".admin-form, .global-account-edit-form, [data-admin-entry]")) return;
  event.preventDefault();
  if (event.repeat) return;
  const next = Array.from(form.elements).find((control): control is HTMLElement =>
    control instanceof HTMLElement && control.tabIndex >= 0 && control.getClientRects().length > 0 &&
    control.matches("input:enabled:not([readonly]), select:enabled, textarea:enabled, button[type=submit]:enabled") &&
    Boolean(field.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING)
  );
  next?.focus();
}

export default function Administration({ children }: { children: ReactNode }) {
  return (
    <div className="accounting-ui financial-ui agency-admin" onKeyDown={handleEnter}>
      {children}
    </div>
  );
}
