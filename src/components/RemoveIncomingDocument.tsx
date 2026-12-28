"use client";

import { ConfirmAction } from "./ConfirmAction";
import { deleteIncomingDocumentFromCloud, removeIncomingDocument } from "@/app/agencija/dokumentacija/actions";

export function RemoveIncomingDocument({ id, companyId, yearId, cloud = false, retry = false }: {
  id: string; companyId: string; yearId: string; cloud?: boolean; retry?: boolean;
}) {
  return <form action={cloud ? deleteIncomingDocumentFromCloud : removeIncomingDocument}>
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="firma" value={companyId} />
    <input type="hidden" name="godina" value={yearId} />
    {cloud && <input type="hidden" name="potvrda" value="onedrive" />}
    <ConfirmAction label={retry ? "Ponovi brisanje sa OneDrive-a" : cloud ? "Izbriši i sa OneDrive-a" : "Ukloni iz evidencije"}
      message={cloud ? "Izbrisati dokument iz evidencije i premjestiti fajl u OneDrive korpu?" : "Ukloniti dokument iz evidencije? Fajl na OneDrive-u neće biti obrisan."}
      confirmLabel={cloud ? "Izbriši i sa OneDrive-a" : "Ukloni iz evidencije"} />
  </form>;
}
