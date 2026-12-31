import { InvoiceDeleteButton } from "../InvoiceDeleteButton";

type Entry = {
  id: string;
  internal_kif_number: string;
  customer_invoice_number: string;
  kupac: { naziv: string };
  posting_mode: string;
  posting_status: string;
  journal_id: string | null;
  source_type: string;
  fiskalni_izlazni_racun: { id: string } | null;
};

export function KifEntryDelete({ entry, bookId, locked }: { entry: Entry; bookId: string; locked: boolean }) {
  if (entry.fiskalni_izlazni_racun || entry.source_type === "OUTGOING_INVOICE") return "Preuzeto iz fiskalizacije";
  if (entry.source_type === "POS_KIF_BATCH") return "Zbirna POS obrada";
  if (entry.posting_mode !== "KIF_RULES") return "Izvorni dokument";
  return (
    <InvoiceDeleteButton
      kind="kif"
      id={entry.id}
      bookId={bookId}
      label={`${entry.internal_kif_number} · ${entry.kupac.naziv} · ${entry.customer_invoice_number}`}
      posted={entry.posting_status === "POSTED" || !!entry.journal_id}
      blockedReason={locked ? "Provjerite da li su KIF knjiga, poslovna godina i PDV period otvoreni za izmjene." : undefined}
    />
  );
}
