import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { auditLogInTransaction } from "./audit";
import { activeScheme } from "./posting-schemes";
import { categories } from "./scheme-catalog";
import { effectiveAssetCategories, resolveTemplateAssetCategory } from "./posting-template";
import { primatechRows } from "./primatech-opening";
import {
  fixedAssetCentsToDecimal as decimal,
  fixedAssetDecimalToCents as cents,
  parseFixedAssetDate,
  parseFixedAssetMoney,
} from "./fixed-assets";
import { parseTaxClassification } from "./fixed-assets-tax-groups";
import { parseDepreciationFields } from "./fixed-assets-rates";
import { assetDay, type AssetBatchScope } from "./fixed-assets-batches";
export const headers = [
  "Inventarski broj",
  "Naziv",
  "Kategorija",
  "Datum upotrebe",
  "Nabavna",
  "Ispravka",
  "Stopa",
  "Poreska grupa",
  "Ostatak",
];
export async function importAssetOpening(
  tx: Prisma.TransactionClient,
  scope: AssetBatchScope,
  user: string,
  bytes: Buffer,
  confirm?: string,
) {
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM firme WHERE id=${scope.firma_id}::uuid AND agencija_id=${scope.agencija_id}::uuid FOR UPDATE`,
  );
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM poslovne_godine WHERE id=${scope.poslovna_godina_id}::uuid AND firma_id=${scope.firma_id}::uuid FOR UPDATE`,
  );
  const year = await tx.poslovnaGodina.findFirst({
    where: {
      id: scope.poslovna_godina_id,
      firma_id: scope.firma_id,
      firma: { agencija_id: scope.agencija_id, aktivan: true, is_deleted: false },
      zakljucena: false,
    },
  });
  if (!year) throw Error("Izaberite otvorenu godinu.");
  const scheme = await activeScheme(tx, scope.firma_id, year.datum_od);
  if (!scheme) throw Error("Prvo aktivirajte šemu za kontni plan početnog stanja.");
  const periods = await tx.$queryRaw<{ status: string }[]>(
    Prisma.sql`SELECT status FROM pdv_periodi WHERE firma_id=${scope.firma_id}::uuid AND datum_do>=${year.datum_od} AND datum_od<=${year.datum_do} FOR UPDATE`,
  );
  if (
    periods.some((p) => p.status === "LOCKED") ||
    (await tx.osPoreskiObracun.count({ where: { ...scope, status: "CONFIRMED" } })) ||
    (await tx.osObracun.count({ where: { ...scope, status: "POSTED" } }))
  )
    throw Error("Postoji zaključen period ili proknjižena amortizacija.");
  const [head, ...data] = primatechRows(bytes);
  if (head?.join("|") !== headers.join("|") || !data.length || data.length > 500)
    throw Error("Koristite ponuđeni obrazac sa 1 do 500 sredstava.");
  const cats = await effectiveAssetCategories(tx, scope.agencija_id, scope.firma_id, year.datum_od);
  const seen = new Set<string>();
  const rows = data.map((row, i) => {
    const [number, name, category, rawDate, g, a, rate, tax, residual] = row.map((c) => String(c ?? "").trim());
    const cat = cats.find((c) => c.sifra === category?.toUpperCase());
    const type = cat?.sifra === "ZEMLJISTE" ? "LAND" : cat?.sifra === "SOFTVER" ? "INTANGIBLE" : "MATERIAL";
    const group = parseTaxClassification(tax?.toUpperCase(), type);
    const date = parseFixedAssetDate(rawDate);
    const gross = parseFixedAssetMoney(g),
      acc = parseFixedAssetMoney(a),
      rest = parseFixedAssetMoney(residual || "0");
    const form = new FormData();
    form.set("metoda", "LINEAR");
    form.set("godisnja_stopa", rate);
    const method = parseDepreciationFields(form, type === "LAND");
    if (
      !number ||
      seen.has(number.toUpperCase()) ||
      !name ||
      !cat ||
      !Object.hasOwn(categories, cat.sifra) ||
      !group ||
      !method ||
      !date ||
      date >= year.datum_od ||
      !gross ||
      acc === null ||
      rest === null ||
      acc + rest > gross ||
      (type === "LAND" && (acc || rest || (rate && rate !== "0"))) ||
      !cat.konto_sredstva ||
      (type !== "LAND" && (!cat.konto_ispravke || !cat.konto_troska))
    )
      throw Error(
        "Red " + (i + 2) + " · provjerite inventarski broj, kategoriju, datum, iznose, stopu i poresku grupu.",
      );
    seen.add(number.toUpperCase());
    return {
      number,
      name,
      category: cat.sifra,
      type,
      group,
      date,
      gross,
      acc,
      rest,
      method,
      asset: cat.konto_sredstva.sifra,
      correction: cat.konto_ispravke?.sifra,
    };
  });
  const existing = await tx.osnovnoSredstvo.findMany({
    where: { firma_id: scope.firma_id, agencija_id: scope.agencija_id },
    select: { inventarski_broj: true },
  });
  const dupe = existing.find((e) => seen.has(e.inventarski_broj.toUpperCase()));
  if (dupe) throw Error("Inventarski broj već postoji · " + dupe.inventarski_broj);
  const sums = new Map<string, { code: string; register: number; ledger: number }>();
  const bucket = (code: string) => {
    let entry = sums.get(code);
    if (!entry) {
      entry = { code, register: 0, ledger: 0 };
      sums.set(code, entry);
    }
    return entry;
  };
  for (const r of rows) {
    bucket(r.asset).register += r.gross;
    if (r.correction) bucket(r.correction).register -= r.acc;
  }
  const old = await tx.osPromjena.findMany({
    where: { ...scope, status: "CONFIRMED", vrsta: "OPENING", is_deleted: false },
    include: {
      sredstvo: {
        include: {
          parametri: { where: { vazi_od: year.datum_od }, include: { konto_sredstva: true, konto_ispravke: true } },
        },
      },
    },
  });
  for (const o of old) {
    const p = o.sredstvo.parametri[0];
    if (
      !p?.konto_sredstva ||
      p.konto_sredstva.plan_id !== scheme.plan ||
      (cents(o.delta_ispravka_vrijednosti) && p.konto_ispravke?.plan_id !== scheme.plan)
    )
      throw Error("Uskladite konta postojećeg sredstva " + o.sredstvo.inventarski_broj);
    bucket(p.konto_sredstva.sifra).register += cents(o.delta_nabavna_vrijednost)!;
    if (p.konto_ispravke) bucket(p.konto_ispravke.sifra).register -= cents(o.delta_ispravka_vrijednosti)!;
  }
  const opening = await tx.nalog.findMany({
    where: { ...scope, status: "POSTED", is_deleted: false, vrsta_naloga: { sifra: "OPENING_BALANCE" } },
    include: {
      stavke: {
        where: { firma_konto: { firma_id: scope.firma_id, plan_id: scheme.plan } },
        include: { firma_konto: true },
      },
    },
  });
  const relevant = new Set(cats.flatMap((c) => [c.konto_sredstva?.sifra, c.konto_ispravke?.sifra]));
  for (const j of opening)
    for (const l of j.stavke) {
      const code = l.firma_konto.sifra;
      if (relevant.has(code) || sums.has(code)) bucket(code).ledger += cents(l.duguje)! - cents(l.potrazuje)!;
    }
  const totals = [...sums.values()].sort((a, b) => a.code.localeCompare(b.code));
  if (totals.some((t) => !Number.isSafeInteger(t.register) || !Number.isSafeInteger(t.ledger)))
    throw Error("Prevelik zbir.");
  const revision = createHash("sha256")
    .update(JSON.stringify([scope, scheme.revision, year.datum_od, rows, totals, opening.length]))
    .digest("hex");
  const mismatch = !!opening.length && totals.some((t) => t.register !== t.ledger);
  if (confirm !== undefined) {
    if (!confirm || revision !== confirm || mismatch)
      throw Error("Ponovite pregled i uskladite iznose sa proknjiženim PS.");
    const ids = [];
    const links = new Map<string, NonNullable<Awaited<ReturnType<typeof resolveTemplateAssetCategory>>>>();
    for (const r of rows) {
      if (!links.has(r.category)) {
        const cat = await resolveTemplateAssetCategory(
          tx,
          scope.agencija_id,
          scope.firma_id,
          cats.find((c) => c.sifra === r.category)!.id,
          user,
          year.datum_od,
        );
        if (!cat) throw Error("Kategorija je promijenjena.");
        links.set(r.category, cat);
      }
      const cat = links.get(r.category)!;
      const common = { agencija_id: scope.agencija_id, firma_id: scope.firma_id, created_by: user, updated_by: user };
      const asset = await tx.osnovnoSredstvo.create({
        data: {
          ...common,
          inventarski_broj: r.number,
          naziv: r.name,
          vrsta_imovine: r.type,
          kategorija_id: cat.id,
          status: "ACTIVE",
          datum_raspolozivosti: r.date,
        },
      });
      ids.push(asset.id);
      await tx.osParametar.create({
        data: {
          ...common,
          sredstvo_id: asset.id,
          vazi_od: year.datum_od,
          ...r.method,
          ...r.group,
          osnovica: decimal(r.gross - r.rest),
          ostatak_vrijednosti: decimal(r.rest),
          konto_sredstva_id: cat.konto_sredstva_id,
          konto_ispravke_id: cat.konto_ispravke_id,
          konto_troska_id: cat.konto_troska_id,
          razlog_promjene: "Uvoz početnog stanja",
        },
      });
      await tx.osPromjena.create({
        data: {
          ...scope,
          ...common,
          sredstvo_id: asset.id,
          datum: year.datum_od,
          vrsta: "OPENING",
          status: "CONFIRMED",
          delta_nabavna_vrijednost: decimal(r.gross),
          delta_ispravka_vrijednosti: decimal(r.acc),
          nabavna_vrijednost: decimal(r.gross),
          akumulirana_amortizacija: decimal(r.acc),
          ostatak_vrijednosti: decimal(r.rest),
          snapshot: { opening_cutoff: assetDay(year.datum_od, -1).toISOString().slice(0, 10), revision },
        },
      });
    }
    await auditLogInTransaction(tx, {
      korisnikId: user,
      agencijaId: scope.agencija_id,
      firmaId: scope.firma_id,
      modul: "osnovna_sredstva",
      akcija: "import_opening",
      tipEntiteta: "OsnovnoSredstvo",
      entitetId: ids[0],
      novaVrijednost: { revision, ids, totals, postedOpening: !!opening.length },
    });
  }
  return { revision, totals, count: rows.length, mismatch, posted: !!opening.length };
}
