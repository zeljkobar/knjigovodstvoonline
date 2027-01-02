import { cache } from "react";
import type { Prisma, Konto, FirmaKonto } from "@prisma/client";
import { podgoricaBusinessDate } from "./direct-portal-policy";

type Db = Prisma.TransactionClient;

// A document supplies its own date (including background jobs). Menus and
// settings with no document use the beginning of the selected business year.
export async function planIdFor(db: Db, period: Date | string) {
  const date = typeof period === "string"
    ? (await db.poslovnaGodina.findUniqueOrThrow({ where: { id: period }, select: { datum_od: true } })).datum_od
    : period;
  const plan = await db.kontniPlan.findFirst({ where: { AND: [
    { OR: [{ datum_od: null }, { datum_od: { lte: date } }] },
    { OR: [{ datum_do: null }, { datum_do: { gte: date } }] }
  ] }, select: { id: true } });
  if (!plan) throw Error("Za izabrani datum nema važećeg kontnog plana.");
  return plan.id;
}

export const workPlanId = cache(async (db: Db) => {
  const { readWorkContext } = await import("./work-context");
  const context = await readWorkContext();
  return planIdFor(db, context.poslovnaGodinaId || podgoricaBusinessDate());
});

export function accountFields(row: Pick<Konto, "sifra" | "naziv" | "tip_konta" | "analitika_obavezna" |
  "sinteticki_konto" | "normalni_saldo" | "koristi_radnu_jedinicu" | "aktivan">) {
  const { sifra, naziv, tip_konta, analitika_obavezna, sinteticki_konto, normalni_saldo, koristi_radnu_jedinicu, aktivan } = row;
  return { sifra, naziv, tip_konta, analitika_obavezna, sinteticki_konto, normalni_saldo, koristi_radnu_jedinicu, aktivan };
}

// Agency differences are materialised as AGENCY_LINKs by the same DB transaction.
// A disabled or synthetic override must never fall through to the global code.
export async function postingAccount(db: Db, firma_id: string, code: string | null | undefined,
  period: Date | string | number, materialize = true): Promise<FirmaKonto | null> {
  const sifra = code?.trim();
  if (!sifra || sifra.length < 4) return null;
  const plan_id = typeof period === "number" ? period : await planIdFor(db, period);
  const where = { firma_id_plan_id_sifra: { firma_id, plan_id, sifra } };
  let row = await db.firmaKonto.findUnique({ where });
  if (!row) {
    const base = await db.konto.findUnique({ where: { plan_id_sifra: { plan_id, sifra } } });
    if (!base?.aktivan || base.tip_konta !== "analiticko") return null;
    const data = { ...accountFields(base), firma_id, plan_id, konto_id: base.id,
      agencija_konto_id: null, override_type: "BASE_LINK", napomena: null };
    if (!materialize) return { ...base, ...data };
    row = await db.firmaKonto.upsert({ where, update: {}, create: data });
  }
  return row.aktivan && row.override_type !== "DEACTIVATED" && row.tip_konta === "analiticko" ? row : null;
}

export async function inventoryLedgerAccount(db: Db, firm: string, code: string, date: Date) {
  const row = await postingAccount(db, firm, code, date);
  return row?.analitika_obavezna ? null : row;
}

export async function accountChoice(db: Db, firma_id: string, choice: string, plan_id: number) {
  const [source, id] = choice.split(":");
  if (!id) return null;
  if (source === "company") {
    const row = await db.firmaKonto.findFirst({ where: { id, firma_id, plan_id, aktivan: true,
      tip_konta: "analiticko", override_type: { not: "DEACTIVATED" } } });
    return row?.id ?? null;
  }
  if (source !== "base") return null;
  const base = await db.konto.findFirst({ where: { id, plan_id, aktivan: true, tip_konta: "analiticko" } });
  return base ? (await postingAccount(db, firma_id, base.sifra, plan_id))?.id ?? null : null;
}
