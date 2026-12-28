"use client";

import type { KeyboardEvent, ReactNode } from "react";
import "../accounting-ui.css";
import "./payroll.css";

function navigatePayroll(event: KeyboardEvent<HTMLDivElement>) {
  const field = event.target;
  if (
    (event.key !== "Enter" && event.key !== "F8") || event.defaultPrevented ||
    event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
    !(field instanceof HTMLElement) || !event.currentTarget.contains(field) ||
    field.closest('dialog, [role="dialog"], [aria-expanded="true"]')
  ) return;

  // Only the current editor participates. Filters, confirmations and IRMS actions stay independent.
  const editor = field.closest<HTMLElement>(
    'form.admin-form:not([method="get" i]), .settings-card > form, form.payroll-posting-form, .payroll-payment-order-form'
  );
  if (!editor || field.closest("form") !== editor.closest("form")) return;
  if (event.key === "F8") {
    const save = editor.querySelector<HTMLButtonElement>('button[type="submit"][aria-keyshortcuts="F8"]:enabled');
    if (save && editor instanceof HTMLFormElement) {
      event.preventDefault();
      if (!event.repeat) editor.requestSubmit(save);
    }
    return;
  }

  if (event.repeat) {
    event.preventDefault();
    return;
  }
  if (!field.matches("input, select, textarea")) return;
  event.preventDefault();
  const next = Array.from(editor.querySelectorAll<HTMLElement>(
    'input:enabled:not([type="hidden"], [readonly]), select:enabled, textarea:enabled:not([readonly]), button[type="submit"]:enabled, button:not([type]):enabled'
  )).find(el =>
    (field.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) &&
    el.tabIndex >= 0 && el.getClientRects().length > 0 && !el.closest("details:not([open])")
  );
  next?.focus();
}

export default function PayrollLayout({ children }: { children: ReactNode }) {
  return <div className="accounting-ui payroll-office" onKeyDown={navigatePayroll}>{children}</div>;
}
