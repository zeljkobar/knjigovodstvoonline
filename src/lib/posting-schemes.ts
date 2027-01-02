import "server-only";
import type { Prisma, SemaKnjizenja } from "@prisma/client";
import { createHash } from "node:crypto";
import { planIdFor, workPlanId } from "./chart-period";
import { catalog, definitions } from "./scheme-catalog";
import { journalTypeScope } from "./journal-type-scope";

export type Db = Prisma.TransactionClient;
export type Period = Date | string | number;
export type Scope = { agency?: string; firm?: string };
export const marker = "@active";
export function combine(plan: number, rows: SemaKnjizenja[]) {
  const order = (r: SemaKnjizenja) => (r.firma_id ? 2 : r.agencija_id ? 1 : 0);
  const sorted = [...rows].sort((a, b) => order(a) - order(b) || a.kljuc.localeCompare(b.kljuc));
  const byKey = new Map(sorted.map((r) => [r.kljuc, r]));
  const raw = (key: string) => byKey.get(key)?.vrijednost ?? definitions.get(key)?.value ?? "";
  function get(key: string) {
    const value = raw(key);
    return value.startsWith("@") ? raw(value.slice(1)) : value === "-" ? "" : value;
  }
  const revision = createHash("sha256")
    .update(JSON.stringify([plan, catalog, sorted]))
    .digest("hex");
  return { get, raw, byKey, plan, revision, active: raw(marker) === "1", rows: sorted };
}
export type Scheme = ReturnType<typeof combine>;

export async function loadScheme(db: Db, plan_id: number, { agency, firm }: Scope) {
  if (
    firm &&
    (!agency ||
      !(await db.firma.findFirst({
        where: { id: firm, agencija_id: agency, aktivan: true, is_deleted: false },
        select: { id: true },
      })))
  )
    throw Error("Nedostupna firma.");
  return combine(
    plan_id,
    await db.semaKnjizenja.findMany({
      where: {
        plan_id,
        OR: [
          { agencija_id: null, firma_id: null },
          ...(agency ? [{ agencija_id: agency, firma_id: null }] : []),
          ...(firm ? [{ agencija_id: agency, firma_id: firm }] : []),
        ],
      },
    }),
  );
}
export async function activeScheme(db: Db, firm: string, period?: Period) {
  if (!(await db.semaKnjizenja.findFirst({ where: { kljuc: marker, vrijednost: "1" }, select: { id: true } })))
    return null;
  const plan = typeof period === "number" ? period : period ? await planIdFor(db, period) : await workPlanId(db);
  const company = await db.firma.findFirstOrThrow({
    where: { id: firm, aktivan: true, is_deleted: false, agencija: { aktivan: true, is_deleted: false } },
    select: { agencija_id: true },
  });
  const data = await loadScheme(db, plan, { agency: company.agencija_id, firm });
  return data.active ? { ...data, agency: company.agencija_id, firm } : null;
}
export type Live = NonNullable<Awaited<ReturnType<typeof activeScheme>>>;
export async function journal(db: Db, s: Live, key: string) {
  const matches = await db.vrstaNaloga.findMany({
    where: { ...journalTypeScope(s.agency, s.firm), aktivan: true, sifra: s.get(key + ".kind") },
    take: 2,
  });
  return matches.length === 1 ? matches[0] : null;
}
export async function taxRates(db: Db, s: Live) {
  return db.pdvStopa.findMany({ where: { agencija_id: s.agency, aktivna: true }, orderBy: { redosljed: "asc" } });
}
export function schemeDefaults(
  s: Scheme,
  firm: string,
  tax: { sifra: string; procenat: { toString(): string } }[],
  retail = false,
) {
  const rows: Prisma.FirmaPodrazumijevanoKontoGetPayload<object>[] = [];
  function add(doc: string, sub: string, purpose: string, key: string, side: string, rate = "GENERAL") {
    rows.push({
      firma_id: firm,
      dokument_tip: doc,
      podvrsta: sub,
      namjena: purpose,
      pdv_stopa_sifra: rate,
      sifra_konta: s.get(key),
      smjer: side,
      komitent_id: null,
      napomena: null,
      id: "scheme:" + key,
      created_by: null,
      updated_by: null,
      created_at: new Date(0),
      updated_at: new Date(0),
    });
  }
  for (const { key, group, side } of catalog) {
    const purpose = key.split(".")[1];
    if (group === "GENERAL" || group === "IMPORT") add("GENERAL", "GENERAL", purpose, key, side || "D");
    if (group === "PAZAR") add("KIF", "PAZAR", purpose, key, side);
    if (
      ![
        "OUTGOING_INVOICE",
        "ADVANCE_INVOICE",
        "CALCULATION",
        "SUPPLIER_RETURN",
        "PRICE_ADJUSTMENT",
        "WAREHOUSE_TRANSFER",
        "STOCK_COUNT",
        "WRITE_OFF",
      ].includes(group) ||
      key.split(".").length !== 2 ||
      purpose === "retail"
    )
      continue;
    const sub = group === "CALCULATION" ? "DOMESTIC" : group === "PRICE_ADJUSTMENT" ? "RETAIL" : "GENERAL";
    add(
      group,
      sub,
      purpose,
      retail && ["CALCULATION_GOODS", "RETURN_INVENTORY"].includes(purpose) ? group + ".retail" : key,
      side,
    );
  }
  add("GENERAL", "GENERAL", "IMPORT_CUSTOMS_VAT_ACCOUNT", "VAT.import.21", "D");
  for (const r of tax) {
    const rate = String(Number(r.procenat));
    if (rate !== "0") {
      add("CALCULATION", "DOMESTIC", "CALCULATION_INPUT_VAT", "VAT.in." + rate, "D", r.sifra);
      add("SUPPLIER_RETURN", "GENERAL", "RETURN_INPUT_VAT", "VAT.in." + rate, "D", r.sifra);
      add("ADVANCE_INVOICE", "GENERAL", "ADVANCE_OUTPUT_VAT", "ADVANCE_INVOICE.vat." + rate, "P", r.sifra);
      add("OUTGOING_INVOICE", "GENERAL", "INVOICE_OUTPUT_VAT", "VAT.out." + rate, "P", r.sifra);
    }
    for (const type of ["GOODS", "PRODUCT", "SERVICE"]) {
      const name = "INVOICE_REVENUE_" + type;
      add("OUTGOING_INVOICE", "GENERAL", name, "OUTGOING_INVOICE." + type + "." + rate, "P", r.sifra);
      if (rate === "0")
        add("OUTGOING_INVOICE", "GENERAL", name + "_EXEMPT", "OUTGOING_INVOICE." + type + ".EXEMPT", "P", r.sifra);
    }
  }
  return rows;
}
export function filterDefaults(
  rows: ReturnType<typeof schemeDefaults>,
  where: Prisma.FirmaPodrazumijevanoKontoWhereInput,
) {
  return rows.filter((row) =>
    (["namjena", "dokument_tip", "podvrsta", "pdv_stopa_sifra"] as const).every((k) => {
      const x = where[k];
      return x === undefined || (typeof x === "string" ? row[k] === x : Array.isArray(x.in) && x.in.includes(row[k]));
    }),
  );
}
