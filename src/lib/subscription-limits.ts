type Allowance = { ukljucena: boolean; kvota: number | null };

// Only use for an increase in usage. Existing records stay accessible at the limit.
export function checkSubscriptionLimit({ ukljucena, kvota }: Allowance, used: number, increase = 1) {
  if (!Number.isSafeInteger(used) || used < 0 || !Number.isSafeInteger(increase) || increase < 1 ||
      (kvota !== null && (!Number.isSafeInteger(kvota) || kvota < 0))) {
    throw new RangeError("Neispravna kvota ili potrošnja.");
  }
  if (!ukljucena) return "DISABLED";
  if (kvota === null) return "UNLIMITED";
  return increase <= kvota - used ? "AVAILABLE" : "LIMIT_REACHED";
}
