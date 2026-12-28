"use client";

import { shortcutBlocked } from "@/lib/entry-shortcuts";

import { useEffect } from "react";

function focusNextField(form: HTMLFormElement, current: HTMLElement) {
  const fields = Array.from(
    form.querySelectorAll<HTMLElement>(
      "input:not([type='hidden']), select, textarea, button, a[href]"
    )
  ).filter((field) => {
    const disabled = field instanceof HTMLButtonElement ||
      field instanceof HTMLInputElement ||
      field instanceof HTMLSelectElement ||
      field instanceof HTMLTextAreaElement
      ? field.disabled
      : false;

    return !disabled && field.tabIndex !== -1 && field.getClientRects().length > 0 &&
      !field.matches(".partner-search-input-row button");
  });

  const currentIndex = fields.indexOf(current);
  const nextField = fields[currentIndex + 1] ?? fields[0];
  nextField?.focus();
}

export function KufEntryFormShortcuts({ formId, focusAfterSave = false }: {
  formId: string;
  focusAfterSave?: boolean;
}) {
  useEffect(() => {
    if (!focusAfterSave) return;
    const frame = requestAnimationFrame(() => {
      const form = document.getElementById(formId);
      const input = form?.querySelector<HTMLInputElement>('input[type="url"]');
      if (input && !input.disabled) {
        input.focus({ preventScroll: true });
        form?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [formId, focusAfterSave]);
  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) {
      return;
    }

    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;

      if (!target || !form?.contains(target) || (event.key !== "F9" && event.key !== "Enter")) return;
      if (shortcutBlocked(event)) {
        if (event.repeat && event.key === "Enter" && !event.isComposing) event.preventDefault();
        return;
      }

      if (event.key === "F9") {
        event.preventDefault();
        form.requestSubmit();
        return;
      }

      if (target.getAttribute("data-account-search") && target.getAttribute("aria-expanded") === "true" && event.key === "Enter") {
        return;
      }

      if (target.closest(".partner-search-results") || target.matches('button, a, textarea') ||
          target.matches('[data-partner-options="open"]')) {
        return;
      }

      event.preventDefault();
      focusNextField(form, target);
    }

    form.addEventListener("keydown", onKeyDown);

    function onPartnerSelected(event: Event) {
      const { defaultKufAccountCode } = (event as CustomEvent<{
        defaultKufAccountCode?: string | null;
      }>).detail ?? {};

      if (!defaultKufAccountCode) {
        return;
      }

      const accountField = form?.elements.namedItem("expense_account_code");
      if (accountField instanceof HTMLSelectElement) {
        accountField.value = defaultKufAccountCode;
        accountField.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    document.addEventListener("partner-selected", onPartnerSelected);
    return () => {
      form.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("partner-selected", onPartnerSelected);
    };
  }, [formId]);

  return null;
}
