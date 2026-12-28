"use client";

import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { EmployeeErrors } from "@/lib/employee-contract-fields";

type Issues = { errors: EmployeeErrors; jobId?: string };
const Validation = createContext<Issues>({ errors: {} });

export function EmployeeError({ field }: { field: string }) {
  const { errors, jobId } = useContext(Validation);
  if (!errors[field]) return null;
  return (
    <small className="employee-error" id={`error-${field}`}>
      {errors[field]}
      {field === "radno_mjesto_id" && jobId && (
        <> <a href={`/agencija/plate/ugovori/radna-mjesta?edit=${jobId}#nivo-${jobId}`} target="_blank" rel="noreferrer">
          Dopuni kvalifikaciju ↗
        </a></>
      )}
    </small>
  );
}

function markRequired(form: HTMLFormElement) {
  const controls = form.elements;
  const checked = (name: string) => (controls.namedItem(name) as HTMLInputElement | null)?.checked ?? true;
  const active = checked("aktivan") && checked("zaposlen");
  const income = (controls.namedItem("podrazumijevana_sifra_id") as HTMLSelectElement).selectedOptions[0]?.dataset;
  const types = controls.namedItem("podrazumijevana_vrsta_id") as HTMLSelectElement;
  const pay = Array.from(types.options).find(option => option.value && option.value === (types.value || income?.pay))?.dataset;
  const required = new Set(["ime", "prezime", "vrsta_radnog_vremena"]);
  if (active) {
    required.add("jmbg");
    if (income?.regular !== "false") {
      for (const field of ["adresa", "opstina", "datum_pocetka", "radno_mjesto_id", "mjesto_rada", "tip_ugovora"]) required.add(field);
    }
    if (pay?.field) required.add(pay.field);
    if (pay?.field === "koeficijent_slozenosti" && !(pay.automatic === "true" && income?.code === "001")) required.add("fiksni_dio");
  }
  for (const field of Array.from(controls)) {
    if ((field instanceof HTMLInputElement || field instanceof HTMLSelectElement) && field.name !== "ugovoreni_istek") {
      field.required = required.has(field.name);
    }
  }
}

type EmployeeFormProps = {
  save: (data: FormData) => Promise<Issues>;
  children: ReactNode;
  initialIssues?: Issues;
  focusAccount?: boolean;
};

export function EmployeeForm({ save, children, initialIssues, focusAccount }: EmployeeFormProps) {
  const ref = useRef<HTMLFormElement>(null);
  const [issues, setIssues] = useState<Issues>(initialIssues ?? { errors: {} });
  const [submitted, setSubmitted] = useState(false);
  const [pending, start] = useTransition();
  const focusError = useRef(Boolean(initialIssues));
  useEffect(() => {
    const form = ref.current!;
    markRequired(form);
    for (const field of Array.from(form.elements)) {
      if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) continue;
      if (issues.errors[field.name]) {
        field.setAttribute("aria-invalid", "true");
        field.setAttribute("aria-describedby", `error-${field.name}`);
      } else {
        field.removeAttribute("aria-invalid");
        field.removeAttribute("aria-describedby");
      }
    }
    if (focusError.current) {
      const target = focusAccount && !submitted
        ? '[name="tekuci_racun"]'
        : '[aria-invalid="true"]:enabled, [role="alert"][tabindex]';
      form.querySelector<HTMLElement>(target)?.focus();
      focusError.current = false;
    }
  }, [issues, focusAccount, submitted]);

  const count = Object.keys(issues.errors).length;
  return (
    <Validation.Provider value={issues}>
      <form ref={ref} className="admin-form employee-editor" method="post" noValidate aria-busy={pending}
        onChange={event => {
          markRequired(event.currentTarget);
          const name = event.target.name;
          if (!count) return;
          const errors = { ...issues.errors };
          delete errors[name];
          if (name === "tip_ugovora") delete errors.ugovoreni_istek;
          if (["podrazumijevana_sifra_id", "podrazumijevana_vrsta_id", "aktivan", "zaposlen"].includes(name)) {
            for (const key of Object.keys(errors)) {
              const field = event.currentTarget.elements.namedItem(key);
              if ((field instanceof HTMLInputElement || field instanceof HTMLSelectElement) && !field.required && !field.value) {
                delete errors[key];
              }
            }
            for (const key of ["neto_iznos", "bruto_iznos", "koeficijent_slozenosti", "fiksni_dio"]) delete errors[key];
          }
          setIssues({ ...issues, errors });
        }}
        onSubmit={event => {
          event.preventDefault();
          if (pending) return;
          const data = new FormData(event.currentTarget);
          start(async () => {
            const result = await save(data);
            if (result) {
              focusError.current = true;
              setSubmitted(true);
              setIssues(result);
            }
          });
        }}>
        {count ? (
          <p className="form-wide employee-error" role="alert" tabIndex={issues.errors.form ? -1 : undefined}>
            {issues.errors.form || `${submitted ? "Zaposleni nije sačuvan. " : ""}Provjerite označena polja (${count}).`}
          </p>
        ) : <p className="form-wide muted-text">Polja sa zvjezdicom (*) su obavezna za izabranu vrstu obračuna.</p>}
        {children}
      </form>
    </Validation.Provider>
  );
}
