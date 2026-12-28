"use client";

import { useFormStatus } from "react-dom";
import { ConfirmAction } from "@/components/ConfirmAction";
import { setPartnerActive } from "../actions";

function RestoreButton() {
  const { pending } = useFormStatus();
  return <button className="table-button" disabled={pending} type="submit">{pending ? "Čuvam…" : "Vrati partnera"}</button>;
}

export function PartnerStatusForm({ firmaId, partnerId, name, active, filters }: {
  firmaId: string; partnerId: string; name: string; active: boolean;
  filters: Record<string, string>;
}) {
  return <form action={setPartnerActive}>
    <input type="hidden" name="firma_id" value={firmaId} />
    <input type="hidden" name="partner_id" value={partnerId} />
    <input type="hidden" name="operation" value={active ? "delete" : "restore"} />
    {Object.entries(filters).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
    {active ? <ConfirmAction className="table-button table-button-danger" label="Obriši" confirmLabel="Obriši partnera"
      message={`Obrisati partnera „${name}“ iz aktivnog izbora? Postojeći dokumenti ostaju sačuvani. Partnera možete vratiti kroz filter „Obrisani“.`} />
      : <RestoreButton />}
  </form>;
}
