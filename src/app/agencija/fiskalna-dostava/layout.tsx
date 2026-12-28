"use client";

import type { KeyboardEvent, ReactNode } from "react";
import Administration from "../Administration";
import "./delivery.css";

function handleDeliveryKey(event: KeyboardEvent<HTMLDivElement>) {
  const field = event.target;
  if (
    event.defaultPrevented || event.nativeEvent.isComposing ||
    !(field instanceof HTMLElement) || !event.currentTarget.contains(field)
  ) return;

  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    // A modified Enter in an input can still trigger the browser's implicit submit.
    if (event.key === "Enter" && field.matches(".admin-form input")) event.preventDefault();
    return;
  }
  if (event.key === "Escape") {
    const contact = field.closest("details[open]");
    if (contact instanceof HTMLDetailsElement) {
      event.preventDefault();
      contact.open = false;
      contact.querySelector("summary")?.focus();
    }
  }
  if (event.key !== "Enter") return;
  if (event.repeat && field.matches("button, summary")) event.preventDefault();
  if (field instanceof HTMLInputElement && field.type === "checkbox") {
    event.preventDefault();
    if (event.repeat) return;
    const next = field.name === "save_contact" ? 'input[name="contact_name"]' : 'button[type="submit"]:enabled';
    field.form?.querySelector<HTMLElement>(next)?.focus();
  }
}

export default function DeliveryLayout({ children }: { children: ReactNode }) {
  return (
    <Administration>
      <div className="agency-delivery" onKeyDown={handleDeliveryKey}>{children}</div>
    </Administration>
  );
}
