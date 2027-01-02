import { workPlanId, postingAccount } from "@/lib/chart-period";
import { journalTypeScope } from "./journal-type-scope";
import { Prisma } from "@prisma/client";
import { travelCosts, TravelError, type TravelData, type TravelPostingScheme } from "./travel-orders";

// Resolve codes against the firm's overrides first, then materialise the global account.
export async function travelPostingAccount(tx: Prisma.TransactionClient, firmaId: string, code: string, date?: Date) {
  const account = await postingAccount(tx, firmaId, code, date ?? await workPlanId(tx));
  if (!account) throw new TravelError(`Konto ${code} nije aktivno analitičko konto.`);
  return account;
}
export async function travelJournalType(tx: Prisma.TransactionClient, id: string, agencyId: string, firmaId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new TravelError("Izaberite vrstu naloga za knjiženje.");
  const type = await tx.vrstaNaloga.findFirst({ where: { id, aktivan: true, NOT: { sifra: "OPENING_BALANCE" }, ...journalTypeScope(agencyId, firmaId) } });
  if (!type) throw new TravelError("Vrsta naloga nije dostupna.");
  return type;
}
export const travelKeys = ["dnevnice","ino","kilometraza","smjestaj","prevoz","ostalo","obaveza"] as const;
export function travelPostingAmounts(data: TravelData, managed = true) {
  const costs = travelCosts(data.troskovi);
  const foreign = managed && !!data.drzava && data.drzava !== "ME";
  const parts = {
    dnevnice: foreign ? 0 : data.dnevniceUkupno,
    ino: foreign ? data.dnevniceUkupno : 0,
    kilometraza: data.relacije.reduce((s, r) => s + r.iznos, 0),
    smjestaj: managed ? costs.smjestaj : 0,
    prevoz: managed ? costs.prevoz : 0,
    ostalo: costs.ostalo + (managed ? 0 : costs.smjestaj + costs.prevoz)
  };
  const total = Object.values(parts).reduce((s,n)=>s+n,0);
  if (Object.values(parts).some(n => !Number.isSafeInteger(n) || n < 0) || !Number.isSafeInteger(total) ||
      total !== data.ukupno || data.razlika !== total - data.akontacija)
    throw new TravelError("Obračun nije ispravan. Ponovo sačuvajte putni nalog.");
  if (!total) throw new TravelError("Nema troškova za knjiženje. Stavke iz KUF-a se ne knjiže ponovo.");
  return { ...parts, obaveza: total };
}
export async function validateTravelScheme(tx: Prisma.TransactionClient, scheme: TravelPostingScheme, agencyId: string, firmaId: string) {
  for (const key of ["dnevnice", "kilometraza", "ostalo", "obaveza"] as const) if (scheme[key]) await travelPostingAccount(tx, firmaId, scheme[key]);
  if (scheme.vrstaNaloga) await travelJournalType(tx, scheme.vrstaNaloga, agencyId, firmaId);
}
export function travelCentsDecimal(cents: number) { return `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, "0")}`; }
