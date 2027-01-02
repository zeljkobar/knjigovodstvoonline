"use client";

import { useState, type ReactNode } from "react";
import { JournalEntryForm } from "@/components/JournalEntryForm";
import { JournalLinesEditor } from "@/components/JournalLinesEditor";
import { createJournal } from "../actions";

type Edition = {
  id: number;
  name: string;
  from: string;
  to: string;
  accounts: { sifra: string; naziv: string; analitika_obavezna: boolean }[];
};

export function DatedJournalForm({ editions, initialDate, children }: {
  editions: Edition[];
  initialDate: string;
  children: ReactNode;
}) {
  const [date, setDate] = useState(initialDate);
  const edition = editions.find(p => date >= p.from && date <= p.to);
  const accounts = edition?.accounts ?? [];
  return (
    <JournalEntryForm action={createJournal} className="journal-form" onDateChange={setDate}
      requiredAnalyticsAccounts={accounts.filter(a => a.analitika_obavezna).map(a => a.sifra)}>
      {children}
      <input type="hidden" name="plan_id" value={edition?.id ?? ""} />
      <section className="admin-panel">
        <div className="panel-header">
          <h3>Stavke · {edition?.name ?? "Izaberite datum u poslovnoj godini"}</h3>
          <span>Nacrt možete sačuvati i kad postoji razlika.</span>
        </div>
        <JournalLinesEditor accounts={accounts} datalistId="konto-options" />
        <div className="journal-actions">
          <button type="submit" disabled={!edition}>Sačuvaj nacrt</button>
        </div>
      </section>
    </JournalEntryForm>
  );
}
