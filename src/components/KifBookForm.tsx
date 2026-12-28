"use client";

import { useMemo, useState } from "react";
import { createKifBook } from "@/app/agencija/racuni/actions";

type KifBookFormProps = {
  disabled?: boolean;
  lockedMonths?: number[];
  invoiceTypes: {
    id: string;
    sifra: string;
    naziv: string;
  }[];
  year: number;
};

const months = [
  "Januar",
  "Februar",
  "Mart",
  "April",
  "Maj",
  "Jun",
  "Jul",
  "Avgust",
  "Septembar",
  "Oktobar",
  "Novembar",
  "Decembar"
];

function inputDate(date: Date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0));
}

export function KifBookForm({ disabled = false, lockedMonths = [], invoiceTypes, year }: KifBookFormProps) {
  const currentMonth = new Date().getFullYear() === year ? new Date().getMonth() + 1 : 1;
  const [month, setMonth] = useState(currentMonth);
  const periodLocked = lockedMonths.includes(month);

  const kifDate = useMemo(() => inputDate(lastDayOfMonth(year, month)), [month, year]);

  return (
    <form className="admin-form new-book-form" action={createKifBook}>
      <label>
        <span>Vrsta KIF-a</span>
        <select name="racun_vrsta_id" disabled={disabled} required>
          {invoiceTypes.map((type) => (
            <option key={type.id} value={type.id}>
              {type.naziv}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Mjesec</span>
        <select
          name="mjesec"
          value={month}
          disabled={disabled}
          onChange={(event) => setMonth(Number(event.target.value))}
        >
          {months.map((name, index) => (
            <option key={name} value={index + 1}>
              {name} {year}{lockedMonths.includes(index + 1) ? " — PDV zaključan" : ""}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Datum KIF-a</span>
        <input name="kif_date" type="date" value={kifDate} readOnly tabIndex={-1} />
      </label>
      {periodLocked ? <p role="alert" className="admin-message form-wide">PDV period za izabrani mjesec je zaključan. Administrator agencije može ga kontrolisano otključati u PDV modulu, uz razlog.</p> : null}
      <button type="submit" disabled={disabled || periodLocked}>
        Novi KIF
      </button>
    </form>
  );
}
