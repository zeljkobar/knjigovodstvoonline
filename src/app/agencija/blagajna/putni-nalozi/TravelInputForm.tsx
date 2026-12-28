"use client";

import type { ComponentPropsWithoutRef, KeyboardEvent } from "react";

type Props = ComponentPropsWithoutRef<"form"> & { saveShortcut?: boolean };

export default function TravelInputForm({ saveShortcut, ...props }: Props) {
  function navigate(event: KeyboardEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const field = event.target;
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !(field instanceof HTMLElement) ||
      field.closest("form") !== form
    )
      return;

    if (saveShortcut && event.key === "F8") {
      event.preventDefault();
      const save = form.querySelector<HTMLButtonElement>('button[aria-keyshortcuts="F8"]:enabled');
      if (save && !event.repeat) form.requestSubmit(save);
      return;
    }

    if (event.key !== "Enter") return;
    // Holding Enter while advancing to the submit button must never save or post.
    if (event.repeat) {
      event.preventDefault();
      return;
    }
    if (!field.matches("input, select, textarea") || field.matches('[aria-expanded="true"]')) return;
    event.preventDefault();

    const partnerResults = field
      .closest(".partner-search-field")
      ?.querySelector<HTMLElement>(".partner-search-results button");
    if (partnerResults) {
      partnerResults.focus();
      return;
    }

    const fields = Array.from(
      form.querySelectorAll<HTMLElement>(
        'input:enabled:not([type="hidden"]), select:enabled, textarea:enabled, button[type="submit"]:enabled',
      ),
    ).filter(
      (item) => item.tabIndex >= 0 && !item.closest("details:not([open])") && item.getClientRects().length > 0,
    );
    const index = fields.indexOf(field);
    if (index >= 0) fields[index + 1]?.focus();
  }

  return <form {...props} onKeyDown={navigate} />;
}
