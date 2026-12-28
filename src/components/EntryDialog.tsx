"use client";

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

function handleDialogKey(event: KeyboardEvent<HTMLDialogElement>) {
  // Keep shortcuts away from the document underneath, including React form handlers.
  event.stopPropagation();
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.key !== "Enter") return;
  const field = event.target;
  if (!(field instanceof HTMLElement) || field instanceof HTMLTextAreaElement) return;
  if (event.repeat) {
    event.preventDefault();
    return;
  }
  if (!field.matches("input, select")) return;
  event.preventDefault();
  if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
  const fields = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
    'input:enabled:not([type="hidden"]):not([readonly]), select:enabled, button.primary-button:enabled'
  ));
  fields.find(next => next.tabIndex >= 0 && next.getClientRects().length &&
    (field.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING))?.focus();
}

export function EntryDialog({ className, title, onClose, busy, children }: {
  className: string;
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>('.quick-partner-form input:enabled')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={className} aria-label={title} onKeyDown={handleDialogKey}
      onCancel={event => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={event => {
        if (busy || event.target !== event.currentTarget || !event.currentTarget.classList.contains("journal-open-items-modal")) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}>
      {children}
    </dialog>
  );
}
