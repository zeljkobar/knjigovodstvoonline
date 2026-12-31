"use client";

import { useMemo, useRef, useState } from "react";
import { ItemSearchSelect } from "@/components/ItemSearchSelect";
import { QuickItemCreateModal, type QuickItemResult } from "@/components/QuickItemCreateModal";

type Item = { id: string; code: string; name: string; unit: string; vat: number; service: boolean; netPrice: string; grossPrice: string };
type Line = { key: string; itemId: string; quantity: string; netUnitPrice: string; discountPercent: string; note: string };
type Option = { id: string; label: string };

function newLine(): Line { return { key: crypto.randomUUID(), itemId: "", quantity: "1", netUnitPrice: "", discountPercent: "0", note: "" }; }
function number(value: string) { const parsed = Number(value.replace(",", ".")); return Number.isFinite(parsed) ? parsed : 0; }

export function OutgoingInvoiceLinesEditor({ items: initialItems, initialLines, groups, units, vatRates, disabled = false, quickItemEndpoint }: { items: Item[]; initialLines: Omit<Line, "key">[]; groups: Option[]; units: Option[]; vatRates: Option[]; disabled?: boolean; quickItemEndpoint?: string }) {
  const [items, setItems] = useState(initialItems);
  const [lines, setLines] = useState<Line[]>(() => initialLines.length ? initialLines.map((line) => ({ ...line, key: crypto.randomUUID() })) : [newLine()]);
  const [newItemTarget, setNewItemTarget] = useState<{ key?: string; query: string } | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const itemMap = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const options = useMemo(() => [
    <option key="" value="">Izaberi po šifri ili nazivu</option>,
    ...items.map(item => <option key={item.id} value={item.id}>
      {item.code} · {item.name}{item.service ? " · usluga" : ""}
    </option>)
  ], [items]);
  const totals = lines.reduce((sum, line) => {
    const item = itemMap.get(line.itemId); const qty = number(line.quantity); const price = number(line.netUnitPrice); const rebate = Math.min(100, Math.max(0, number(line.discountPercent)));
    const base = qty * price * (1 - rebate / 100); const vat = base * ((item?.vat ?? 0) / 100);
    return { base: sum.base + base, vat: sum.vat + vat, total: sum.total + base + vat };
  }, { base: 0, vat: 0, total: 0 });

  function update(key: string, patch: Partial<Line>) { setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line)); }
  function selectItem(key: string, itemId: string) { const item = itemMap.get(itemId); update(key, { itemId, netUnitPrice: item?.netPrice || (item?.grossPrice && item.vat >= 0 ? (number(item.grossPrice) / (1 + item.vat / 100)).toFixed(4) : "") }); }
  function focusQuantity(index: number) {
    const quantity = tableRef.current?.tBodies[0].rows[index]?.querySelector<HTMLInputElement>("input[data-invoice-cell]");
    quantity?.focus();
    quantity?.select();
  }
  function cancelItem() {
    const index = lines.findIndex(line => line.key === newItemTarget?.key);
    setNewItemTarget(null);
    if (index >= 0) requestAnimationFrame(() => {
      tableRef.current?.tBodies[0].rows[index]?.querySelector<HTMLInputElement>("input[data-item-search]")?.focus();
    });
  }
  function createdItem(item: QuickItemResult) {
    const vat = number(item.vatPercent);
    const created: Item = { id: item.id, code: item.sifra, name: item.naziv, unit: item.unitCode, vat, service: item.service === true, grossPrice: item.saleGrossPrice, netPrice: (number(item.saleGrossPrice) / (1 + vat / 100)).toFixed(4) };
    setItems((current) => [...current, created].sort((a, b) => a.code.localeCompare(b.code)));
    const index = lines.findIndex(line => line.key === newItemTarget?.key);
    const patch = { itemId: created.id, netUnitPrice: created.netPrice };
    if (index >= 0) update(lines[index].key, patch);
    else setLines(current => [...current, { ...newLine(), ...patch }]);
    setNewItemTarget(null);
    requestAnimationFrame(() => focusQuantity(index >= 0 ? index : lines.length));
  }
  function onEnter(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing || event.defaultPrevented) return;
    event.preventDefault();
    if (event.repeat) return;
    const controls = [...(tableRef.current?.querySelectorAll<HTMLElement>("input:is([data-item-search], [data-invoice-cell]):enabled") ?? [])];
    const index = controls.indexOf(event.currentTarget);
    if (index >= 0 && index < controls.length - 1) controls[index + 1].focus();
    else {
      setLines((current) => [...current, newLine()]);
      setTimeout(() => tableRef.current?.querySelector<HTMLInputElement>("tbody tr:last-child input[data-item-search]")?.focus(), 0);
    }
  }
  // The untouched trailing row opened by Enter is not part of the draft.
  function isEmptyTail(line: Line, index: number) {
    return index > 0 && index === lines.length - 1 && !line.itemId &&
      line.quantity === "1" && !line.netUnitPrice && line.discountPercent === "0" && !line.note;
  }
  const payload = lines.filter((line) => line.itemId).map(({ itemId, quantity, netUnitPrice, discountPercent, note }) => ({ itemId, quantity, netUnitPrice, discountPercent, note }));

  return <>
    <input type="hidden" name="stavke_json" value={JSON.stringify(payload)} />
    <div className="table-wrap outgoing-invoice-lines"><table ref={tableRef}>
      <thead><tr><th>#</th><th>Artikal / usluga</th><th>JM</th><th>Količina</th><th>Cijena bez PDV</th><th>Rabat %</th><th>PDV</th><th>Osnovica</th><th>Ukupno</th><th></th></tr></thead>
      <tbody>{lines.map((line, index) => { const item = itemMap.get(line.itemId); const qty = number(line.quantity); const price = number(line.netUnitPrice); const base = qty * price * (1 - Math.min(100, Math.max(0, number(line.discountPercent))) / 100); const total = base * (1 + (item?.vat ?? 0) / 100); return <tr key={line.key}>
        <td>{index + 1}</td>
        <td>
          <ItemSearchSelect
            aria-label={`Artikal ili usluga, stavka ${index + 1}`}
            disabled={disabled}
            value={line.itemId}
            required={!isEmptyTail(line, index)}
            onChange={event => selectItem(line.key, event.target.value)}
            onConfirm={() => focusQuantity(index)}
            onCreateItem={query => setNewItemTarget({ key: line.key, query })}
          >{options}</ItemSearchSelect>
        </td>
        <td>{item?.unit ?? "-"}</td><td><input data-invoice-cell disabled={disabled} inputMode="decimal" value={line.quantity} onChange={(e) => update(line.key, { quantity: e.target.value })} onKeyDown={onEnter} /></td>
        <td><input data-invoice-cell disabled={disabled} inputMode="decimal" value={line.netUnitPrice} onChange={(e) => update(line.key, { netUnitPrice: e.target.value })} onKeyDown={onEnter} /></td>
        <td><input data-invoice-cell disabled={disabled} inputMode="decimal" value={line.discountPercent} onChange={(e) => update(line.key, { discountPercent: e.target.value })} onKeyDown={onEnter} /></td>
        <td>{item?.vat ?? 0}%</td><td>{base.toFixed(2)}</td><td><strong>{total.toFixed(2)}</strong></td>
        <td><button className="table-button table-button-danger" disabled={disabled || lines.length === 1} aria-label={`Ukloni stavku ${index + 1}`} type="button" onClick={() => setLines((current) => current.filter((candidate) => candidate.key !== line.key))}>×</button></td>
      </tr>; })}</tbody>
    </table></div>
    <div className="outgoing-invoice-editor-footer">
      <div className="button-row">
        <button className="secondary-button" disabled={disabled} type="button" onClick={() => setLines(current => [...current, newLine()])}>+ Dodaj stavku</button>
        <button className="secondary-button" disabled={disabled} type="button"
          onClick={() => setNewItemTarget({ key: lines.find(line => !line.itemId)?.key, query: "" })}>
          + Novi artikal / usluga
        </button>
      </div>
      <div className="invoice-live-totals"><span>Osnovica <strong>{totals.base.toFixed(2)} €</strong></span><span>PDV <strong>{totals.vat.toFixed(2)} €</strong></span><span>Za plaćanje <strong>{totals.total.toFixed(2)} €</strong></span></div>
    </div>
    <p className="admin-hint">Upiši šifru ili dio bilo koje riječi iz naziva. Strelicama izaberi artikal i pritisni Enter za prelazak na količinu. Enter na kraju reda dodaje novu stavku. Cijena i PDV se preuzimaju iz šifarnika, ali cijenu možeš korigovati na nacrtu.</p>
    {newItemTarget ? <QuickItemCreateModal initialQuery={newItemTarget.query} endpoint={quickItemEndpoint} groups={groups} units={units} vatRates={vatRates} onClose={cancelItem} onCreated={createdItem} /> : null}
  </>;
}
