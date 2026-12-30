"use client";

import { useFormStatus } from "react-dom";

export function FiscalRetryControls({ retryId, disabled, environment }: {
  retryId: string | null;
  disabled: boolean;
  environment: string;
}) {
  const { pending } = useFormStatus();
  return <div className="admin-stack">
    {retryId ? <>
      <input type="hidden" name="retry_exchange_id" value={retryId} />
      <label className="checkbox-card">
        <input required type="checkbox" name="confirm_retry" value="yes" />
        <span>Potvrđujem ponovno slanje istog računa sa istim brojem i IKOF-om
          {environment === "Production" ? " u produkciji." : " u testnom okruženju."}</span>
      </label>
    </> : <>
      <input type="hidden" name="fiscal_operation" value="check" />
      <p className="admin-hint">Provjera traži sačuvanu potvrdu i ne šalje račun Poreskoj upravi.
        Ako je JIKR već primljen, sistem će završiti obradu istog računa.</p>
    </>}
    <div className="form-actions">
      <button type="submit" className="primary-button" disabled={pending || disabled}>
        {retryId ? pending ? "Šaljem…" : "Ponovi fiskalizaciju" : pending ? "Provjeravam…" : "Provjeri status"}
      </button>
    </div>
  </div>;
}
