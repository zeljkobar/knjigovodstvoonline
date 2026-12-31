"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { EntryDialog } from "./EntryDialog";

export function ConfirmAction({ label, message, confirmLabel, confirmation, className = "table-button" }: {
  label: string;
  message: string;
  confirmLabel: string;
  confirmation?: { name: string; value: string };
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { pending } = useFormStatus();
  return <>
    <button type="button" className={className} disabled={pending} aria-haspopup="dialog"
      onClick={() => setOpen(true)}>{label}</button>
    {open && <EntryDialog className="agency-confirm" title={label} busy={pending} onClose={() => setOpen(false)}>
      <h3>{label}</h3>
      <p>{message}</p>
      <div className="confirm-actions">
        <button type="button" className="secondary-button" disabled={pending} onClick={() => setOpen(false)}>Odustani</button>
        <button type="submit" name={confirmation?.name} value={confirmation?.value} className="danger-button" disabled={pending}>{pending ? "Obrada…" : confirmLabel}</button>
      </div>
    </EntryDialog>}
  </>;
}
