"use client";

import { useMemo, useRef, useState } from "react";
import { EntryDialog } from "./EntryDialog";
import { flushSync } from "react-dom";
import { JournalPartnerCell } from "@/components/JournalPartnerCell";
import { parseScaledInteger } from "@/lib/inventory-calculation";

type AccountOption = {
  analitika_obavezna: boolean;
  naziv: string;
  sifra: string;
};

export type JournalLineInitialValue = {
  bankSourceId?: string;
  accountCode?: string;
  documentDate?: string;
  documentDueDate?: string;
  documentNumber?: string;
  credit?: string;
  debit?: string;
  description?: string;
  partnerId?: string;
  partnerNaziv?: string;
  partnerPib?: string | null;
};

type JournalLinesEditorProps = {
  accounts: AccountOption[];
  datalistId: string;
  initialLines?: JournalLineInitialValue[];
  minimumRows?: number;
  allowRemoveRows?: boolean;
  bankSources?: boolean;
  onActivity?: () => void;
};

type OpenItem = {
  id: string;
  documentDate: string | null;
  documentNumber: string;
  dueDate: string | null;
  openAmountCents: number;
};

type OpenItemsModalState = {
  accountCode: string;
  closeSide: "D" | "P" | null;
  error: string | null;
  items: OpenItem[];
  loading: boolean;
  partnerLabel: string;
  rowIndex: number;
};

function createEmptyRows(count: number) {
  return Array.from({ length: count });
}

function setInputValue(input: HTMLInputElement | null, value: string) {
  if (!input) {
    return;
  }

  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

export function JournalLinesEditor({
  accounts,
  datalistId,
  initialLines = [],
  minimumRows = 5,
  allowRemoveRows = false,
  bankSources = false,
  onActivity
}: JournalLinesEditorProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [rowCount, setRowCount] = useState(
    Math.max(initialLines.length + 5, minimumRows)
  );
  const [totals, setTotals] = useState(() => calculateInitialTotals(initialLines));
  const [removedRows, setRemovedRows] = useState<Set<number>>(() => new Set());
  const [openItemsModal, setOpenItemsModal] =
    useState<OpenItemsModalState | null>(null);
  const [selectedDocuments, setSelectedDocuments] = useState<Set<string>>(() => new Set());
  const [addedLines, setAddedLines] = useState<Record<number, JournalLineInitialValue>>({});
  const rows = createEmptyRows(rowCount);

  function defaultLineDescription(index: number) {
    const wrapper = wrapperRef.current;
    const form = wrapper?.closest("form");
    const journalDescription = form
      ?.querySelector<HTMLInputElement>('input[name="opis"]')
      ?.value.trim();
    const lineDescription = wrapper?.querySelector<HTMLInputElement>(
      `input[name="stavka_opis"][data-row-index="${index}"]`
    );
    const accountCode = getRow(index)?.querySelector<HTMLInputElement>('input[name="konto_sifra"]')?.value.trim();

    if (accountCode && journalDescription && lineDescription && !lineDescription.value.trim()) {
      lineDescription.value = journalDescription;
      return true;
    }
    return false;
  }

  function touchRow(index: number, changed = true) {
    const descriptionFilled = defaultLineDescription(index);
    if (changed || descriptionFilled) onActivity?.();

    if (index >= rowCount - 1) {
      setRowCount((current) => current + 5);
    }
  }

  // Listen to input events so F10 and manual edits both update the displayed totals.
  function recalculateTotals() {
    const wrapper = wrapperRef.current;

    if (!wrapper) {
      return;
    }

    const debit = sumMoneyInputs(wrapper.querySelectorAll<HTMLInputElement>('input[name="duguje"]'));
    const credit = sumMoneyInputs(
      wrapper.querySelectorAll<HTMLInputElement>('input[name="potrazuje"]')
    );

    setTotals({
      credit,
      debit
    });
  }

  function getRow(index: number) {
    return wrapperRef.current?.querySelector<HTMLTableRowElement>(`tbody tr[data-journal-row="${index}"]`) ?? null;
  }

  function removeRow(index: number) {
    onActivity?.();
    // Uncontrolled inputs keep stable row keys, so deleting one row never
    // moves another row's partner or amounts into a neighbouring record.
    const row = getRow(index);
    row?.querySelectorAll<HTMLInputElement>('input[name="duguje"],input[name="potrazuje"]').forEach(input => { input.value = ""; });
    recalculateTotals();
    setRemovedRows(current => new Set([...current, index]));
    setOpenItemsModal(null);
  }

  async function openItemsForRow(index: number) {
    setSelectedDocuments(new Set());
    const row = getRow(index);
    const accountCode =
      row?.querySelector<HTMLInputElement>('input[name="konto_sifra"]')?.value.trim() ??
      "";
    const partnerId =
      row?.querySelector<HTMLInputElement>('input[name="komitent_id"]')?.value.trim() ??
      "";
    const partnerLabel =
      row
        ?.querySelector<HTMLInputElement>('input[data-partner-input="true"]')
        ?.value.trim() ?? "";

    touchRow(index);

    if (!accountCode || !partnerId) {
      setOpenItemsModal({
        accountCode,
        closeSide: null,
        error: "Prvo unesite konto i izaberite partnera.",
        items: [],
        loading: false,
        partnerLabel,
        rowIndex: index
      });
      return;
    }

    const closeSide = accountCode.startsWith("2")
      ? "P"
      : accountCode.startsWith("4")
        ? "D"
        : null;

    if (!closeSide) {
      setOpenItemsModal({
        accountCode,
        closeSide: null,
        error: "Otvorene stavke se za sada nude za kupce i dobavljače.",
        items: [],
        loading: false,
        partnerLabel,
        rowIndex: index
      });
      return;
    }

    const loading: OpenItemsModalState = {
      accountCode,
      closeSide,
      error: null,
      items: [],
      loading: true,
      partnerLabel,
      rowIndex: index
    };
    setOpenItemsModal(loading);

    try {
      const params = new URLSearchParams({
        konto_sifra: accountCode,
        komitent_id: partnerId
      });
      const response = await fetch(`/api/nalozi/open-items?${params.toString()}`);
      const data = (await response.json()) as {
        closeSide?: "D" | "P" | null;
        items?: OpenItem[];
        message?: string;
      };

      if (!response.ok) {
        throw new Error(data.message || "Otvorene stavke nisu dostupne.");
      }

      setOpenItemsModal(current => current === loading ? {
        accountCode,
        closeSide: data.closeSide ?? closeSide,
        error: null,
        items: data.items ?? [],
        loading: false,
        partnerLabel,
        rowIndex: index
      } : current);
    } catch (error) {
      setOpenItemsModal(current => current === loading ? {
        accountCode,
        closeSide,
        error:
          error instanceof Error
            ? error.message
            : "Otvorene stavke nisu dostupne.",
        items: [],
        loading: false,
        partnerLabel,
        rowIndex: index
      } : current);
    }
  }

  function applySelectedItems() {
    if (!openItemsModal?.closeSide) return;
    const items = openItemsModal.items.filter(item => selectedDocuments.has(item.id));
    if (!items.length) return;
    const source = getRow(openItemsModal.rowIndex);
    if (!source) return;
    const read = (name: string) => source.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value ?? "";
    const partnerLabel = source.querySelector<HTMLInputElement>('input[data-partner-input="true"]')?.value ?? "";
    const extra: Record<number, JournalLineInitialValue> = {};
    items.slice(1).forEach((item, index) => {
      extra[rowCount + index] = {
        accountCode: read("konto_sifra"),
        partnerId: read("komitent_id"),
        partnerNaziv: partnerLabel,
        description: read("stavka_opis"),
        documentNumber: item.documentNumber,
        documentDate: item.documentDate ?? "",
        documentDueDate: item.dueDate ?? item.documentDate ?? "",
        debit: openItemsModal.closeSide === "D" ? (item.openAmountCents / 100).toFixed(2) : "",
        credit: openItemsModal.closeSide === "P" ? (item.openAmountCents / 100).toFixed(2) : ""
      };
    });
    // Mount additional rows with their own partner state before reading totals.
    flushSync(() => {
      setAddedLines(current => ({ ...current, ...extra }));
      setRowCount(current => current + items.length - 1 + 5);
    });
    applyOpenItem(items[0]);
  }

  function applyOpenItem(item: OpenItem) {
    if (!openItemsModal?.closeSide) {
      return;
    }

    const row = getRow(openItemsModal.rowIndex);
    const amount = (item.openAmountCents / 100).toFixed(2);

    setInputValue(
      row?.querySelector<HTMLInputElement>('input[name="broj_dokumenta"]') ?? null,
      item.documentNumber
    );
    setInputValue(
      row?.querySelector<HTMLInputElement>('input[name="datum_dokumenta"]') ?? null,
      item.documentDate ?? ""
    );
    setInputValue(
      row?.querySelector<HTMLInputElement>('input[name="datum_valute"]') ?? null,
      item.dueDate ?? item.documentDate ?? ""
    );

    if (openItemsModal.closeSide === "P") {
      setInputValue(row?.querySelector<HTMLInputElement>('input[name="duguje"]') ?? null, "");
      setInputValue(
        row?.querySelector<HTMLInputElement>('input[name="potrazuje"]') ?? null,
        amount
      );
    } else {
      setInputValue(row?.querySelector<HTMLInputElement>('input[name="potrazuje"]') ?? null, "");
      setInputValue(
        row?.querySelector<HTMLInputElement>('input[name="duguje"]') ?? null,
        amount
      );
    }

    onActivity?.();
    recalculateTotals();
    setOpenItemsModal(null);
  }

  const accountList = useMemo(() => (
      <datalist id={datalistId}>
        {accounts.map((account) => (
          <option
            key={account.sifra}
            label={`${account.sifra} - ${account.naziv}${
              account.analitika_obavezna ? " *" : ""
            }`}
            value={account.sifra}
          />
        ))}
      </datalist>
  ), [accounts, datalistId]);

  return (
    <>
      {accountList}

      <div className="table-wrap" ref={wrapperRef}>
        <table className="journal-lines-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Konto</th>
              <th>Partner</th>
              <th>Opis</th>
              <th>Broj dok.</th>
              <th>Datum dok.</th>
              <th>Valuta</th>
              <th>Duguje</th>
              <th>Potražuje</th>
              {allowRemoveRows ? <th>Akcija</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((_, index) => index).filter(index => !removedRows.has(index)).map((index, visibleIndex) => {
              const initialLine = addedLines[index] ?? initialLines[index] ?? null;

              return (
                <tr data-journal-row={index} key={index}>
                  <td data-label="Stavka">{visibleIndex + 1}
                    {bankSources && <input type="hidden" name="bank_source_id" value={initialLine?.bankSourceId ?? ""} />}
                  </td>
                  <td data-label="Konto">
                    <input
                      autoComplete="off"
                      defaultValue={initialLine?.accountCode ?? ""}
                      list={datalistId}
                      name="konto_sifra"
                      onChange={() => touchRow(index)}
                      onFocus={() => touchRow(index, false)}
                      placeholder="Šifra"
                    />
                  </td>
                  <td className="journal-partner-td" data-label="Partner">
                    <JournalPartnerCell
                      initialId={initialLine?.partnerId ?? ""}
                      initialNaziv={initialLine?.partnerNaziv ?? ""}
                      initialPib={initialLine?.partnerPib ?? null}
                      onActivity={(changed) => touchRow(index, changed)}
                    />
                  </td>
                  <td data-label="Opis">
                    <input
                      data-row-index={index}
                      defaultValue={initialLine?.description ?? ""}
                      name="stavka_opis"
                      onChange={() => touchRow(index)}
                      onFocus={() => touchRow(index, false)}
                      placeholder="Opis stavke"
                    />
                  </td>
                  <td data-label="Broj dokumenta">
                    <input
                      defaultValue={initialLine?.documentNumber ?? ""}
                      name="broj_dokumenta"
                      onDoubleClick={() => openItemsForRow(index)}
                      onChange={() => touchRow(index)}
                      onFocus={() => touchRow(index, false)}
                      placeholder="Broj"
                      title="Dupli klik za otvorene stavke partnera"
                    />
                  </td>
                  <td data-label="Datum dokumenta">
                    <input
                      defaultValue={initialLine?.documentDate ?? ""}
                      name="datum_dokumenta"
                      onChange={() => touchRow(index)}
                      onFocus={() => touchRow(index, false)}
                      type="date"
                    />
                  </td>
                  <td data-label="Valuta">
                    <input
                      defaultValue={initialLine?.documentDueDate ?? ""}
                      name="datum_valute"
                      onChange={() => touchRow(index)}
                      onFocus={() => touchRow(index, false)}
                      type="date"
                    />
                  </td>
                  <td data-label="Duguje">
                    <input
                      defaultValue={initialLine?.debit ?? ""}
                      min="0"
                      name="duguje"
                      onInput={() => {
                        touchRow(index);
                        recalculateTotals();
                      }}
                      onFocus={() => touchRow(index, false)}
                      step="0.01"
                      type="number"
                    />
                  </td>
                  <td data-label="Potražuje">
                    <input
                      defaultValue={initialLine?.credit ?? ""}
                      min="0"
                      name="potrazuje"
                      onInput={() => {
                        touchRow(index);
                        recalculateTotals();
                      }}
                      onFocus={() => touchRow(index, false)}
                      step="0.01"
                      type="number"
                    />
                  </td>
                  {allowRemoveRows ? (
                    <td data-label="Akcija">
                      <button
                        type="button"
                        className="table-button table-button-danger"
                        aria-label={`Obriši stavku ${visibleIndex + 1}`}
                        title={`Obriši stavku ${visibleIndex + 1}`}
                        onClick={() => removeRow(index)}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" />
                        </svg>
                      </button>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {allowRemoveRows ? <button type="button" className="secondary-button" onClick={() => { onActivity?.(); setRowCount(current => current + 1); }}>Dodaj stavku</button> : null}
      <div className="journal-balance-summary">
        <div>
          <span>Ukupno duguje</span>
          <strong>{formatMoney(totals.debit)}</strong>
        </div>
        <div>
          <span>Ukupno potražuje</span>
          <strong>{formatMoney(totals.credit)}</strong>
        </div>
        <div className={totals.debit === totals.credit ? "balanced" : "unbalanced"}>
          <span>Razlika</span>
          <strong>{formatMoney(Math.abs(totals.debit - totals.credit))}</strong>
        </div>
      </div>
      {openItemsModal ? (
        <EntryDialog className="journal-open-items-modal" title="Otvorene stavke" onClose={() => setOpenItemsModal(null)}>
            <div className="panel-header">
              <div>
                <h3>Otvorene stavke</h3>
                <span>
                  {openItemsModal.partnerLabel || "Partner"} / konto{" "}
                  {openItemsModal.accountCode || "-"}
                </span>
              </div>
              <button
                className="secondary-button"
                onClick={() => setOpenItemsModal(null)}
                type="button"
              >
                Zatvori
              </button>
            </div>

            {openItemsModal.error ? (
              <p className="admin-message">{openItemsModal.error}</p>
            ) : openItemsModal.loading ? (
              <p className="empty-state">Učitavam otvorene stavke...</p>
            ) : openItemsModal.items.length === 0 ? (
              <p className="empty-state">Nema otvorenih stavki za ovaj konto i partnera.</p>
            ) : (
              <div className="table-wrap">
                <table className="admin-table journal-open-items-table">
                  <thead>
                    <tr>
                      <th>Broj dokumenta</th>
                      <th>Datum dok.</th>
                      <th>Valuta</th>
                      <th>Otvoreno</th>
                      <th>
                        <input
                          type="checkbox"
                          aria-label="Označi sve račune"
                          checked={openItemsModal.items.length > 0 && selectedDocuments.size === openItemsModal.items.length}
                          onChange={event => setSelectedDocuments(new Set(event.target.checked ? openItemsModal.items.map(item => item.id) : []))}
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {openItemsModal.items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.documentNumber}</td>
                        <td>{formatDateValue(item.documentDate)}</td>
                        <td>{formatDateValue(item.dueDate)}</td>
                        <td>{formatCents(item.openAmountCents)}</td>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Izaberi račun ${item.documentNumber}`}
                            checked={selectedDocuments.has(item.id)}
                            onChange={event => {
                              const checked = event.target.checked;
                              setSelectedDocuments(current => {
                                const next = new Set(current);
                                if (checked) next.add(item.id);
                                else next.delete(item.id);
                                return next;
                              });
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="panel-header">
                  <span>
                    Izabrano: {selectedDocuments.size} · Ukupno: {formatCents(openItemsModal.items.filter(item => selectedDocuments.has(item.id)).reduce((sum, item) => sum + item.openAmountCents, 0))}
                  </span>
                  <button type="button" className="primary-button" disabled={selectedDocuments.size === 0} onClick={applySelectedItems}>
                    Prenesi izabrane račune
                  </button>
                </div>
                <p className="muted-text">Prvi račun popunjava aktivni red, a ostali se dodaju kao posebne stavke na kraj naloga. Iznose možete korigovati prije čuvanja.</p>
              </div>
            )}
        </EntryDialog>
      ) : null}
    </>
  );
}

function parseMoney(value: string | undefined) {
  const parsed = parseScaledInteger(String(value ?? "").trim(), 2);
  return parsed !== null && parsed > BigInt(0) ? Number(parsed) : 0;
}

function calculateInitialTotals(initialLines: JournalLineInitialValue[]) {
  return initialLines.reduce(
    (totals, line) => ({
      credit: totals.credit + parseMoney(line.credit),
      debit: totals.debit + parseMoney(line.debit)
    }),
    {
      credit: 0,
      debit: 0
    }
  );
}

function sumMoneyInputs(inputs: NodeListOf<HTMLInputElement>) {
  return Array.from(inputs).reduce((sum, input) => sum + parseMoney(input.value), 0);
}

function formatMoney(value: number) {
  return (value / 100).toLocaleString("sr-Latn", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatCents(value: number) {
  return (value / 100).toLocaleString("sr-Latn", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatDateValue(value: string | null) {
  if (!value) {
    return "-";
  }

  const date = new Date(`${value}T00:00:00`);

  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("sr-Latn");
}
