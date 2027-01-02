export type KufCost = { sifra: string; centi: number };

export function validKufCosts(rows: unknown, expected?: number): rows is KufCost[] {
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 100) return false;
  const codes = new Set<string>();
  let total = 0;
  for (const row of rows) {
    if (typeof row?.sifra !== "string" || !row.sifra.trim() || codes.has(row.sifra) ||
        !Number.isSafeInteger(row.centi) || row.centi <= 0) return false;
    total += row.centi;
    codes.add(row.sifra);
  }
  return Number.isSafeInteger(total) && (expected === undefined || total === expected);
}

export function readKufCosts(form: FormData, primary: string, expected: number, isImport: boolean) {
  const codes = form.getAll("razrada_konto");
  const amounts = form.getAll("razrada_iznos");
  if (!codes.length && !amounts.length) return null;
  if (isImport || codes.length + 1 !== amounts.length) return false;
  const rows = [primary, ...codes].map((code, i) => {
    const parts = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(String(amounts[i]).trim());
    return { sifra: String(code).trim(), centi: parts ? Number(parts[1] + (parts[2] ?? "").padEnd(2, "0")) : 0 };
  });
  return validKufCosts(rows, expected) ? rows : false;
}

export function kufPayment(book: string, isImport: boolean) {
  const auto = !isImport && (book === "GOTOVINA" || book === "KARTICA");
  return { automatski_placen: auto, payment_status: auto ? "PAID" : "UNPAID" };
}
