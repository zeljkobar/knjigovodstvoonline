"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { saveManualPaymentOrder } from "@/app/agencija/virmani/actions";

function handlePaymentKey(event: KeyboardEvent<HTMLFormElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing ||
      event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;

  if (event.key === "F8" || event.key === "F9" || event.key === "F10") {
    const form = event.currentTarget;
    const button = form.querySelector<HTMLButtonElement>(
      `button[type="submit"][name="intent"][aria-keyshortcuts="${event.key}"]:enabled`
    );
    if (!button) return;
    event.preventDefault();
    if (!event.repeat) form.requestSubmit(button);
    return;
  }

  if (event.key !== "Enter") return;
  // Holding Enter must not activate a button after focus moves to it.
  if (event.repeat) {
    event.preventDefault();
    return;
  }
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
  event.preventDefault();
  const controls = Array.from(event.currentTarget.elements);
  const next = controls.slice(controls.indexOf(field) + 1).find((control): control is HTMLElement =>
    control instanceof HTMLElement && control.tabIndex >= 0 && control.getClientRects().length > 0 &&
    control.matches("input:enabled:not([type=hidden], [readonly]), textarea:enabled:not([readonly]), button[type=submit]:enabled")
  );
  next?.focus();
}

export function ManualPaymentOrderForm({ children }: { children: ReactNode }) {
  return <form action={saveManualPaymentOrder} onKeyDown={handlePaymentKey}>{children}</form>;
}
