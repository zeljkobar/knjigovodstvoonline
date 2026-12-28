"use client";

import { useId, useState, type ReactNode } from "react";

function openEditor(dialog: HTMLDialogElement | null) {
  dialog?.showModal();
  dialog?.querySelector<HTMLInputElement>('input[name="naziv"]')?.focus();
}

export function EditDialog({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button type="button" className="table-button" aria-haspopup="dialog" aria-label={title}
        onClick={() => setOpen(true)}>
        Izmijeni
      </button>
      {open && (
        <dialog ref={openEditor} className="settings-editor" aria-labelledby={id}
          onClose={() => setOpen(false)} onSubmit={event => event.currentTarget.close()}>
          <div className="panel-header">
            <h3 id={id}>{title}</h3>
            <button type="button" className="table-button" onClick={event => event.currentTarget.closest("dialog")?.close()}>
              Zatvori <kbd>Esc</kbd>
            </button>
          </div>
          {children}
        </dialog>
      )}
    </>
  );
}
