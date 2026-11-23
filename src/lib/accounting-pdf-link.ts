export function accountingPdfHref(kind: string, params?: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) if (typeof value === "string") query.set(key, value);
  return `/stampa/${kind}/pdf${query.size ? `?${query}` : ""}`;
}
