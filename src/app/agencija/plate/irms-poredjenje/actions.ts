"use server";

import { requireAccountingWrite } from "@/lib/accounting-write";
import { revalidatePath } from "next/cache";
import { importPayrollIrmsEmployees, type IrmsEmployeeSelection } from "@/lib/payroll-irms-import";

export async function importSelectedIrmsEmployees(firmId: string, yearId: string, selections: IrmsEmployeeSelection[]) {
  await requireAccountingWrite("PLATE", "IRMS");
  try {
    const result = await importPayrollIrmsEmployees(firmId, yearId, selections);
    revalidatePath("/agencija/plate");
    revalidatePath("/agencija/plate/irms-poredjenje");
    return { ok: true, message: `Uvezeno: ${result.created}. Preskočeno postojećih: ${result.skipped}. Dopunite podatke za obračun u karticama novih radnika.` };
  } catch (e) {
    const message = e instanceof Error && e.message === "IMPORT_SELECTION" ? "Provjerite izbor, ime, prezime i procenat radnog vremena (0–100)." :
      e instanceof Error && e.message === "IMPORT_STALE" ? "Izabrana osoba više nije nov jednoznačno aktivan osiguranik. Osvježite poređenje." :
      "Uvoz nije izvršen. Provjerite prava dodavanja radnika, otvorenu godinu, aktivnu firmu i dostupnost IRMS-a, pa osvježite poređenje.";
    return { ok: false, message };
  }
}
