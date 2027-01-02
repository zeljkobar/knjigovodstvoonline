"use client";
import { useActionState, useMemo, useRef, useState } from "react";
import { PartnerSearchInput, type PartnerResult } from "@/components/PartnerSearchInput";
import {
  computeImport,
  euro,
  newDeclaration,
  newImportBill,
  newImportLine,
  type Declaration,
  type ImportItem,
  type ImportSnapshot,
} from "@/lib/import-calculation";
import { postCalculation, saveImportCalculation } from "../kalkulacije/actions";

type Props = {
  data: ImportSnapshot | null;
  company: string;
  year: string;
  id?: string;
  version?: string;
  payer: boolean;
  editable: boolean;
  canPost: boolean;
  warehouses: { id: string; naziv: string; tip_prodaje: string }[];
  items: ImportItem[];
};
function Partner({
  id,
  label,
  name,
  caption,
  onChange,
}: {
  id: string;
  label: string;
  name: string;
  caption: string;
  onChange: (id: string) => void;
}) {
  const [initial] = useState<PartnerResult | null>(() =>
    id && label ? { id, label, naziv: label, pib: null, scope: "COMPANY" } : null,
  );
  return (
    <PartnerSearchInput
      name={name}
      label={caption}
      initialPartner={initial}
      required
      linkToInvoice={false}
      onPartnerChange={(p) => onChange(p?.id ?? "")}
    />
  );
}
export default function ImportForm({
  data,
  id,
  company,
  year,
  version,
  editable,
  canPost,
  payer,
  warehouses,
  items,
}: Props) {
  const [f, set] = useState<Declaration>(() => data?.form ?? newDeclaration());
  const [error, save, busy] = useActionState(saveImportCalculation, "");
  // Keep the partner search tied to its invoice when an earlier invoice is removed.
  const [billKeys, setBillKeys] = useState(() => f.bills.map((_, i) => i));
  const nextBillKey = useRef(f.bills.length);
  const [dirty, mark] = useState(false);
  const change = (apply: (d: Declaration) => void) => {
    mark(true);
    set((old) => {
      const d = structuredClone(old);
      apply(d);
      return d;
    });
  };
  const field = (
    label: string,
    val: string,
    fn: (d: Declaration, v: string) => void,
    type = "decimal",
    required = false,
  ) => (
    <label>
      {label}
      <input
        type={type === "decimal" ? "text" : type}
        inputMode={type === "decimal" ? "decimal" : undefined}
        placeholder={type === "decimal" ? "0,00" : undefined}
        value={val}
        required={required}
        onChange={(e) => {
          const v = e.target.value;
          change((d) => fn(d, v));
        }}
      />
    </label>
  );
  const select = (
    label: string,
    val: string,
    options: string[][],
    fn: (d: Declaration, v: string) => void,
  ) => (
    <label>
      {label}
      <select
        value={val}
        required
        onChange={(e) => {
          const v = e.target.value;
          change((d) => fn(d, v));
        }}
      >
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
  const manual = f.treatment === "STOCK" && f.allocation === "MANUAL";
  const preview = useMemo(() => {
    try {
      return computeImport(f, items, payer);
    } catch (e) {
      return e instanceof Error ? e.message : "Provjerite iznose.";
    }
  }, [f, items, payer]);
  const partnerLabel = (key: string) =>
    data?.invoices.find((_, i) => data.form.bills[i].supplier === key)?.supplierName ?? "";
  const goods = useMemo(
    () => [
      ["", "Izaberite artikal"],
      ...items.map((i) => [i.id, i.label + (payer ? " · " + i.rate + "%" : "")]),
    ],
    [items, payer],
  );
  const hidden = (
    <>
      <input type="hidden" name="firma_id" value={company} />
      <input type="hidden" name="version" value={version ?? ""} />
    </>
  );
  return (
    <div className="admin-stack uk-form">
      <form action={save} className="admin-form admin-stack">
        {hidden}
        <input type="hidden" name="godina" value={year} />
        <input type="hidden" name="id" value={id ?? ""} />
        <input type="hidden" name="document" value={JSON.stringify(f)} />
        <fieldset disabled={!editable || busy} className="admin-stack">
          <section className="admin-panel">
            <div className="panel-header">
              <h3>Carinska deklaracija</h3>
              <span>{payer ? "PDV obveznik" : "Firma van PDV-a"}</span>
            </div>
            <div className="uk-grid">
              {select(
                "Magacin",
                f.warehouse,
                [
                  ["", "Izaberite magacin"],
                  ...warehouses.map((w) => [
                    w.id,
                    w.naziv + " · " + (w.tip_prodaje === "RETAIL" ? "Maloprodaja" : "Veleprodaja"),
                  ]),
                ],
                (d, v) => (d.warehouse = v),
              )}
              {field("Datum kalkulacije", f.date, (d, v) => (d.date = v), "date", true)}
              {field("Broj JCI", f.jci, (d, v) => (d.jci = v), "text", true)}
              {field("Datum JCI", f.jciDate, (d, v) => (d.jciDate = v), "date", true)}
              {field("Osnovica sa JCI (€)", f.base, (d, v) => (d.base = v), "decimal", true)}
              {field("Carina (€)", f.duty, (d, v) => (d.duty = v))}
              {select(
                "Knjiženje carine",
                f.treatment,
                [
                  ["STOCK", "U nabavnu vrijednost"],
                  ["EXPENSE", "Na trošak carine (5556)"],
                ],
                (d, v) => (d.treatment = v),
              )}
              {f.treatment === "STOCK" &&
                select(
                  "Raspodjela carine",
                  f.allocation,
                  [
                    ["AUTO", "Po vrijednosti artikala"],
                    ["MANUAL", "Ručno po artiklima"],
                  ],
                  (d, v) => (d.allocation = v),
                )}
              {field("Carinski PDV 21% (€)", f.vat21, (d, v) => (d.vat21 = v))}
              {field("Carinski PDV 15% (€)", f.vat15, (d, v) => (d.vat15 = v))}
              {field("Carinski PDV 7% (€)", f.vat7, (d, v) => (d.vat7 = v))}
              {select(
                "Obaveza za dažbine",
                f.creditor,
                [
                  ["CARINA", "Uprava carina"],
                  ["SPEDITER", "Špediter"],
                ],
                (d, v) => {
                  d.creditor = v;
                  d.forwarder = "";
                },
              )}
              {f.creditor === "SPEDITER" &&
                (editable ? (
                  <Partner
                    id={f.forwarder}
                    name="spediter"
                    label={data?.form.forwarder === f.forwarder ? data.forwarderName : ""}
                    caption="Špediter"
                    onChange={(v) => change((d) => (d.forwarder = v))}
                  />
                ) : (
                  <p>{data?.forwarderName}</p>
                ))}
            </div>
            <p className="muted-text">
              KUF koristi mjesec deklaracije. Unesite iznose PDV-a sa JCI samo jednom za sve fakture.{" "}
              {!payer && "Carinski PDV se uključuje u vrijednost robe."}
            </p>
          </section>
          {f.bills.map((b, i) => (
            <section className="admin-panel" key={billKeys[i]}>
              <div className="panel-header">
                <h3>Ino faktura {i + 1}</h3>
                {editable && f.bills.length > 1 && (
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      setBillKeys((keys) => keys.filter((_, idx) => idx !== i));
                      change((d) => d.bills.splice(i, 1));
                    }}
                  >
                    Ukloni fakturu
                  </button>
                )}
              </div>
              <div className="uk-grid">
                {editable ? (
                  <Partner
                    id={b.supplier}
                    name={"supplier-" + i}
                    label={partnerLabel(b.supplier)}
                    caption="Ino dobavljač"
                    onChange={(v) => change((d) => (d.bills[i].supplier = v))}
                  />
                ) : (
                  <p>{data?.invoices[i].supplierName}</p>
                )}
                {field("Broj fakture", b.number, (d, v) => (d.bills[i].number = v), "text", true)}
                {field("Datum fakture", b.date, (d, v) => (d.bills[i].date = v), "date", true)}
                {field("Valuta", b.currency, (d, v) => (d.bills[i].currency = v.toUpperCase()), "text", true)}
                {field(
                  "Kurs · EUR za 1 " + b.currency,
                  b.rate,
                  (d, v) => (d.bills[i].rate = v),
                  "decimal",
                  true,
                )}
                {field(
                  "Ukupno (" + b.currency + ")",
                  b.total,
                  (d, v) => (d.bills[i].total = v),
                  "decimal",
                  true,
                )}
              </div>
              <p className="muted-text">
                Fakturne cijene unesite poslije rabata, bez domaćeg ulaznog PDV-a. Prodajne cijene unesite u
                eurima{payer ? " sa PDV-om" : ""}.
              </p>
              {b.lines.map((l, j) => (
                <div className="uk-item" key={j}>
                  {select("Artikal " + (j + 1), l.item, goods, (d, v) => (d.bills[i].lines[j].item = v))}
                  {field("Količina", l.qty, (d, v) => (d.bills[i].lines[j].qty = v), "decimal", true)}
                  {field(
                    "Cijena (" + b.currency + ")",
                    l.price,
                    (d, v) => (d.bills[i].lines[j].price = v),
                    "decimal",
                    true,
                  )}
                  {manual && field("Carina (€)", l.duty, (d, v) => (d.bills[i].lines[j].duty = v))}
                  {field("Prodajna (€)", l.sale, (d, v) => (d.bills[i].lines[j].sale = v), "decimal", true)}
                  {editable && b.lines.length > 1 && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => change((d) => d.bills[i].lines.splice(j, 1))}
                    >
                      Ukloni
                    </button>
                  )}
                </div>
              ))}
              <div className="form-actions">
                {editable && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => change((d) => d.bills[i].lines.push(newImportLine()))}
                  >
                    + Dodaj stavku
                  </button>
                )}
                {typeof preview !== "string" && <strong>{euro(preview.bills[i].eur)} €</strong>}
              </div>
            </section>
          ))}
          {editable && (
            <div>
              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  const key = nextBillKey.current++;
                  setBillKeys((keys) => [...keys, key]);
                  change((d) => d.bills.push(newImportBill()));
                }}
              >
                + Dodaj fakturu na istu JCI
              </button>
            </div>
          )}
          <section className="admin-panel">
            <h3>Zavisni troškovi u nabavnoj vrijednosti</h3>
            <p className="muted-text">
              Unesite samo iznose sa prelaznog konta (standardno 1300). Ako ste ih u KUF-u već knjižili
              direktno na trošak, ostavite polja prazna.
            </p>
            <div className="uk-grid">
              {field("Prevoz (€)", f.transport, (d, v) => (d.transport = v))}
              {field("Špedicija (€)", f.freight, (d, v) => (d.freight = v))}
              {field("Osiguranje (€)", f.insurance, (d, v) => (d.insurance = v))}
              {field("Ostalo (€)", f.other, (d, v) => (d.other = v))}
            </div>
          </section>
        </fieldset>
        <section className="admin-panel">
          <h3>Obračun u eurima</h3>
          {typeof preview === "string" ? (
            <p className="muted-text">{preview}</p>
          ) : (
            <>
              <div className="uk-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      {[
                        "Artikal",
                        "Fakturno",
                        "Carina u robi",
                        "Zavisni",
                        "PDV u nabavci",
                        "Nabavna",
                        "Po jedinici",
                        "RUC",
                        "Ukalk. PDV",
                        "Prodajna",
                      ].map((t) => (
                        <th key={t}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.lines.map((l, i) => (
                      <tr key={i}>
                        <td>{l.item.label}</td>
                        <td>{l.row.fakturna_vrijednost}</td>
                        <td>{euro(l.assigned)}</td>
                        <td>{euro(l.cost)}</td>
                        <td>{euro(l.tax)}</td>
                        <td>{l.row.nabavna_vrijednost}</td>
                        <td>{l.row.jedinicna_nabavna_cijena}</td>
                        <td>{l.row.razlika_u_cijeni}</td>
                        <td>{l.row.ukalkulisani_pdv_iznos}</td>
                        <td>{l.row.prodajna_vrijednost_sa_pdv}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="uk-grid">
                {Object.entries({
                  "Ino fakture": preview.goods,
                  "Carinski PDV": preview.totalVat,
                  "Obaveza za dažbine": preview.duty + preview.totalVat,
                  "Nabavna vrijednost": preview.stock,
                  "Ukupno prodajno": preview.gross,
                }).map(([t, n]) => (
                  <div key={t}>
                    <div className="muted-text">{t}</div>
                    <strong>{euro(n)} €</strong>
                  </div>
                ))}
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="admin-message">
              {error}
            </p>
          )}
          {editable && (
            <button type="submit" className="primary-button" aria-keyshortcuts="F8" disabled={busy}>
              {busy ? "Čuvanje…" : "Sačuvaj nacrt"}
            </button>
          )}
        </section>
      </form>
      {canPost && (
        <form className="admin-panel" action={postCalculation}>
          {hidden}
          <input type="hidden" name="kalkulacija_id" value={id} />
          <p>
            {dirty
              ? "Prije završavanja sačuvajte izmjene."
              : "Završavanje zadužuje lager i priprema nalog UK. Zatim preuzmite kalkulaciju u KUF za mjesec JCI."}
          </p>
          <button type="submit" disabled={dirty || busy} className="primary-button">
            Završi uvoznu kalkulaciju
          </button>
        </form>
      )}
    </div>
  );
}
