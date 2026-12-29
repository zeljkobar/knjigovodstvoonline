"use client";

import { useActionState } from "react";
import { reapplyPendingBankRules } from "../actions";

export function ReviewQueueHeader({ companyId, yearId, count, canUpdate }: {
  companyId: string;
  yearId: string;
  count: number;
  canUpdate: boolean;
}) {
  const [result, submit, pending] = useActionState(reapplyPendingBankRules.bind(null, companyId, yearId), null);
  const skipped = result && [
    result.locked && `zaključan PDV period (${result.locked})`,
    result.manual && `ručni nalog (${result.manual})`,
    result.changed && `u međuvremenu izmijenjeni (${result.changed})`
  ].filter(Boolean).join(", ");

  return <>
    <div className="section-title-row">
      <div>
        <h3>Stavke za provjeru</h3>
        <p>Preostalo za obradu · {count}</p>
      </div>
      {canUpdate && count > 0 && (
        <form action={submit}>
          <button type="submit" className="secondary-button" disabled={pending}>
            {pending ? "Primjenjujem pravila…" : "Ponovo primijeni pravila na sve stavke"}
          </button>
        </form>
      )}
    </div>
    {canUpdate && count > 0 && !result && (
      <p className="muted-note">
        Ako više trgovaca koristi isti žiro račun, u pravilu navedite i dio opisa po kojem se razlikuju.
      </p>
    )}
    {result && !pending && (
      <div className={result.interrupted ? "status-banner error" : "status-banner"} role="status">
        {result.interrupted && <div>Obrada je prekinuta. Dosadašnje izmjene su sačuvane. Pokušajte ponovo.</div>}
        Izvodi <strong>{result.statements}</strong> · Provjerene stavke <strong>{result.checked}</strong>
        {" · "}Automatski riješeno <strong>{result.applied}</strong> · Preostalo <strong>{count}</strong>
        {skipped && <div>Preskočeni izvodi — {skipped}.</div>}
      </div>
    )}
  </>;
}
