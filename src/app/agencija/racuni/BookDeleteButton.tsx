"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BookDeletionPreview } from "@/lib/invoice-book-deletion";
import { deleteInvoiceBook, previewBookDeletion } from "./book-deletion-actions";

function formatGross(cents: string) {
  const amount = BigInt(cents);
  const value = amount < 0 ? -amount : amount;
  return (amount < 0 ? "−" : "") + (value / BigInt(100)).toLocaleString("de-DE") +
    "," + String(value % BigInt(100)).padStart(2, "0") + " €";
}

export function BookDeleteButton({ kind, bookId, number }: { kind: "KIF" | "KUF"; bookId: string; number: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const router = useRouter();
  const [preview, setPreview] = useState<BookDeletionPreview>();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const target = preview?.journal ? "knjigu i nalog" : "knjigu";

  function open() {
    setPreview(undefined);
    setError("");
    dialog.current?.showModal();
    start(async () => {
      try {
        const result = await previewBookDeletion(kind, bookId);
        if ("error" in result) setError(result.error);
        else setPreview(result.preview);
      } catch {
        setError("Pregled nije dostupan. Pokušajte ponovo.");
      }
    });
  }

  function submit(form: FormData) {
    start(async () => {
      try {
        const result = await deleteInvoiceBook(kind, bookId, form);
        if ("error" in result) setError(result.error);
        else {
          dialog.current?.close();
          router.refresh();
        }
      } catch {
        setError("Veza je prekinuta. Osvježite pregled i provjerite status knjige.");
      }
    });
  }

  return <>
    <button type="button" className="table-button table-button-danger" data-accounting-write=""
      aria-label={`Obriši knjigu ${number}`} onClick={open} disabled={pending}>Obriši</button>
    <dialog ref={dialog} className="kuf-delete-dialog" aria-labelledby={title}
      onCancel={event => { if (pending) event.preventDefault(); }}>
      <h3 id={title}>Brisanje knjige {preview?.number ?? number}</h3>
      {!preview && !error && <p role="status">Provjera knjige i naloga…</p>}
      {error && <p role="alert" className="kuf-delete-error">{error}</p>}
      {preview && !error ? (
        <form action={submit}>
          <input type="hidden" name="revision" value={preview.revision} />
          <dl className="book-delete-summary">
            <dt>Broj računa</dt><dd>{preview.count}</dd>
            {preview.fiscalCount > 0 && <>
              <dt>Fakture koje se vraćaju u „Čeka KIF“</dt><dd>{preview.fiscalCount}</dd>
            </>}
            <dt>Nalog knjige</dt><dd>{preview.journal?.code ?? "Bez naloga"}</dd>
            {preview.journal && <>
              <dt>Status naloga</dt><dd>{preview.journal.status === "POSTED" ? "Proknjižen" : "Nacrt"}</dd>
              <dt>Broj stavki naloga</dt><dd>{preview.journal.lines}</dd>
            </>}
            <dt>Ukupan iznos računa</dt><dd>{formatGross(preview.gross)}</dd>
            <dt>Zatvaranja koja će se poništiti</dt><dd>{preview.settlementCount}</dd>
            <dt>Raspodjele na izvodima koje će se ukloniti</dt><dd>{preview.allocationCount}</dd>
          </dl>
          {(preview.settlementCount > 0 || preview.allocationCount > 0) && (
            <p>Povezani iznosi biće ponovo dostupni za zatvaranje. Izvodi i njihova knjiženja ostaju nepromijenjeni.</p>
          )}
          {preview.preservedJournals.length > 0 && <>
            <strong>Nalozi faktura koji ostaju sačuvani ({preview.preservedJournals.length})</strong>
            <ul className="book-delete-journals">
              {preview.preservedJournals.map(j => <li key={j.invoiceNumber}>
                <b>{j.code}</b> · {j.status === "POSTED" ? "Proknjižen" : "Nacrt"} · broj stavki {j.lines}
                <br />Faktura {j.invoiceNumber}
              </li>)}
            </ul>
            <p>Zatvaranja i raspodjele uplata za ove naloge ostaju sačuvani.</p>
          </>}
          <p>Brisanjem uklanjate sve zapise iz knjige{preview.journal ? ` i nalog knjige ${preview.journal.code} sa svim stavkama` : ""}.</p>
          {preview.fiscalCount > 0 && <p>Izdate fakture ostaju fiskalizovane i vraćaju se u „Čeka KIF“.
            Pri ponovnom preuzimanju fakture sa svojim nalogom zadržavaju taj nalog.
            Kroz KIF se knjiže samo fakture bez naloga. Stanje robe se ne mijenja.</p>}
          <label>Razlog brisanja<textarea required maxLength={1000} rows={3} name="reason" disabled={pending} /></label>
          <label className="kuf-delete-confirm"><input type="checkbox" name="confirmed" value="yes" required disabled={pending} />
            Potvrđujem da želim obrisati cijelu {target}.
          </label>
          <div className="kuf-delete-actions">
            <button type="button" className="secondary-button" disabled={pending} onClick={() => dialog.current?.close()}>Odustani</button>
            <button type="submit" className="danger-button" disabled={pending}>
              {pending ? "Brisanje…" : `Obriši ${target}`}
            </button>
          </div>
        </form>
      ) : <div className="kuf-delete-actions">
        <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>Zatvori</button>
      </div>}
    </dialog>
  </>;
}
