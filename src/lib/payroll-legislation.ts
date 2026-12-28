// EPA 1278 returned on 24.12.2026. Review effective dates and rates before enabling posting.
export function provisionalPayroll(year: number, lines: readonly { detalji: unknown }[]) {
  if (year < 2027) return false;
  // A separate basis with no PIO or unemployment rates does not use the proposal.
  return lines.some(line => {
    const details = line.detalji as { basisRule?: { rates?: {type: string}[] } } | null;
    const rates = details?.basisRule?.rates;
    return !Array.isArray(rates) || rates.some(rate => rate.type === "PIO" || rate.type === "ZZZ");
  });
}
