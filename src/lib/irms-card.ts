export type IrmsCardPeriod = { from: string; to: string; dueTo: string };

export function validateIrmsCardPeriod(value: IrmsCardPeriod): IrmsCardPeriod {
  const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
  if (!validDate(value.from) || !validDate(value.to) || value.from > value.to || value.dueTo && !validDate(value.dueTo)) throw new Error("Unesite ispravan period knjiženja i datum dospijeća.");
  // The portal locks historical booking periods to one calendar year.
  if (value.from < "2026-01-01" && value.from.slice(0,4) !== value.to.slice(0,4)) throw new Error("Za period prije 2026. izaberite datume knjiženja u istoj godini.");
  return { from: value.from, to: value.to, dueTo: value.dueTo };
}
