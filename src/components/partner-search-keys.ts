import type { KeyboardEvent } from "react";

export function navigatePartnerResults(event: KeyboardEvent<HTMLDivElement>, dismiss: () => void) {
  const target = event.target;
  if (!(target instanceof HTMLElement) || event.nativeEvent.isComposing || event.defaultPrevented ||
    event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || target.closest("dialog")) return;
  const root = event.currentTarget;
  const input = root.querySelector<HTMLInputElement>(".partner-search-input-row input");
  const options = Array.from(root.querySelectorAll<HTMLButtonElement>(".partner-search-results button"));
  if (!options.length || !input) return;
  const index = options.findIndex(button => button === target);
  if (target !== input && index < 0) return;

  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    input.focus();
    dismiss();
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    event.stopPropagation();
    const next = index + (event.key === "ArrowDown" ? 1 : -1);
    (next < 0 ? input : options[next])?.focus();
  } else if (event.key === "Enter") {
    event.stopPropagation();
    event.preventDefault();
    if (event.repeat) return;
    if (target === input) options[0].focus();
    else {
      input.focus();
      options[index].click();
    }
  }
}
