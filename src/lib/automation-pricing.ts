import type { AgencijaPretplata, AgencijaPretplataStavka, PeriodPretplate, VrstaPretplate } from "@prisma/client";
import { extraService, type Automation } from "./automation-policy";
import { periodState } from "./subscription-policy";
import { CatalogError, moneyInput } from "./subscription-catalog";
import { periodLabels } from "./agency-subscription-policy";

export const cents = (price: string) => Number(moneyInput(price).replace(".", ""));
export const euroCents = (amount: number) =>
  Math.trunc(amount / 100) + "," + String(amount % 100).padStart(2, "0") + " €";

// Same rule as agencija_pretplata_stavke.iznos_za_naplatu. Unlimited is a flat rate.
export function seatAmount(unit: number, quantity: number | null, kind: VrstaPretplate) {
  if (kind !== "REDOVNA") return 0;
  const total = unit * (quantity ?? 1);
  if (!Number.isSafeInteger(total) || total > 99999999999999) {
    throw new CatalogError("Iznos dodatnih mjesta je previsok. Provjerite količinu i cijenu.");
  }
  return total;
}

export type Charge = { period: PeriodPretplate; vat: boolean; amount: number };
export function chargeTotals(charges: Charge[]) {
  const groups = new Map<string, number>();
  for (const { period, vat, amount } of charges) {
    const key = periodLabels[period] + (vat ? " sa PDV-om" : " bez PDV-a");
    groups.set(key, (groups.get(key) ?? 0) + amount);
  }
  return [...groups].map(([label, amount]) => label + " · " + euroCents(amount));
}

type Agreement = Pick<AgencijaPretplata, "vrsta" | "istice_at"> & { stavke: AgencijaPretplataStavka[] };

// Use the signed terms, never the latest price list. A negotiated add-on keeps
// its own end date, price, tax treatment and GRATIS even when reduced to zero.
export function seatTerms(contract: Agreement, code: Automation, start: Date) {
  const service = extraService(code);
  const rows = contract.stavke.filter(i => !i.firma_id && i.status !== "PONISTENA" && (!i.istice_at || i.istice_at >= start));
  const prior = rows.find(i => i.usluga === service && i.pocinje_at <= start);
  const base = rows.find(i => i.usluga === code && i.pocinje_at <= start);
  const source = prior ?? base;
  if (!source || !contract.vrsta) return null;
  const end = prior ? prior.istice_at : contract.istice_at;
  const next = rows.some(i => i.usluga === service && i.pocinje_at > start && (!end || i.pocinje_at <= end));
  const quantity = prior?.ukljucena ? prior.kvota : 0;
  const kind = prior?.vrsta ?? contract.vrsta;
  const price = prior?.ugovorena_cijena ?? source.redovna_cijena;
  return {
    prior, source, end, kind, price, quantity, service,
    unlimitedBase: base?.kvota === null && base.ukljucena && periodState(base, start, "ACCOUNTING") === "ACTIVE",
    editable: !next && quantity !== null && (!prior || periodState(prior, start, "ACCOUNTING") === "ACTIVE")
  };
}
