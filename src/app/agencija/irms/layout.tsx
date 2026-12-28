"use client";

import type { KeyboardEvent, ReactNode } from "react";
import "../accounting-ui.css";
import "../financial-ui.css";
import "./irms.css";

function handleFilterKey(event: KeyboardEvent<HTMLDivElement>) {
  const field = event.target;
  if (
    event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing ||
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
    !(field instanceof HTMLInputElement)
  ) return;

  // Keep native select, button and PDF keyboard handling independent of the filters.
  const group = field.closest("[data-irms-filters]");
  if (!group || !event.currentTarget.contains(group)) return;
  const fields = Array.from(group.querySelectorAll<HTMLElement>('input:enabled:not([type="hidden"]), select:enabled'));
  const index = fields.indexOf(field);
  if (index < 0) return;

  event.preventDefault();
  if (event.repeat) return;
  const next = fields[index + 1];
  if (next) next.focus();
  else if (field.type === "date" && field.form === group && field.form.method === "get") field.form.requestSubmit();
}

export default function IrmsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="accounting-ui financial-ui irms-office" onKeyDown={handleFilterKey}>
      {children}
    </div>
  );
}
