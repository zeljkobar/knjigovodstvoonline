"use client";

import { AdminCode } from "@/components/account-security/AdminCode";
import { useActionState, useState, type ReactNode } from "react";
import { updateCatalog } from "./actions";
import styles from "./catalog.module.css";

export function CatalogForm({ operation, label, children, compact = false }: {
  operation: "initialize" | "save" | "availability" | "restore";
  label: string; children?: ReactNode; compact?: boolean;
}) {
  const [error, action, pending] = useActionState(updateCatalog, "");
  return <form action={action} onReset={event => event.preventDefault()} className={compact ? styles.compact : styles.form}>
    <input type="hidden" name="operation" value={operation}/>
    {children}
    <div className={compact ? undefined : styles.footer}>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <AdminCode /><button className={compact ? styles.secondary : styles.button} disabled={pending} type="submit">
        {pending ? "Čuvanje…" : label}
      </button>
    </div>
  </form>;
}

export function IncludedFields({ code, label, included, quota }: {
  code: string; label: string; included: boolean; quota: number | null;
}) {
  const [enabled, setEnabled] = useState(included);
  return <>
    <td><input type="checkbox" name={code + "_ukljucena"} aria-label={label + " uključeno"}
      checked={enabled} onChange={event => setEnabled(event.target.checked)}/></td>
    <td><input type="number" name={code + "_kvota"} aria-label={label + " kvota"}
      min="0" max="2147483647" disabled={!enabled} defaultValue={included ? quota ?? "" : ""}
      placeholder={enabled ? "Bez limita" : "—"}/></td>
  </>;
}
