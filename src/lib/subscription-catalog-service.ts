import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { Prisma, type AgencijaPretplata, type AgencijaPretplataStavka } from "@prisma/client";
import {
  CatalogError, type CatalogPackage, euros, offersOn, readCatalogForm,
  serviceNames, standardCodes, standardPackage
} from "./subscription-catalog";
import { podgoricaBusinessDate } from "./subscription-policy";

type Db = Prisma.TransactionClient;
export type CatalogContract = AgencijaPretplata & { stavke: AgencijaPretplataStavka[] };
const stale = "Podaci su u međuvremenu promijenjeni. Osvježite pregled i pokušajte ponovo.";

export async function initializeCatalog(db: Db, created_by: string) {
  for (const code of standardCodes) {
    if (await db.pretplataPaket.findFirst({ where: { sifra: code }, select: { id: true } })) continue;
    const { stavke, ...base } = standardPackage(code);
    await db.pretplataPaket.create({ data: {
      ...base, primjena_od: podgoricaBusinessDate(), created_by,
      stavke: { create: stavke.map(item => ({ ...item, created_by })) }
    } });
  }
}

export async function saveCatalogPackage(db: Db, actor: string, form: FormData) {
  const id = String(form.get("id") ?? "");
  const previous = id ? await db.pretplataPaket.findUnique({
    where: { id }, include: { stavke: true }
  }) : null;
  if (id && (!previous || previous.updated_at.toISOString() !== form.get("version"))) throw new CatalogError(stale);
  const { stavke, ...base } = readCatalogForm(form);
  const day = podgoricaBusinessDate();
  if (base.primjena_od < day) throw new CatalogError("Nije dozvoljeno mijenjati raniji cjenovnik.");
  const agencija_id = previous ? previous.agencija_id : String(form.get("agencija_id") || "") || null;
  const sifra = previous?.sifra ?? (agencija_id
    ? "ENT-" + randomUUID().slice(0, 8).toUpperCase()
    : String(form.get("sifra") ?? "").trim().toUpperCase());
  if (!previous && !agencija_id && (!/^[A-Z0-9][A-Z0-9_-]{1,29}$/.test(sifra) ||
      sifra === "ENTERPRISE" || sifra.startsWith("ENT-") || standardCodes.some(code => code === sifra))) {
    throw new CatalogError("Unesite jedinstvenu šifru od 2 do 30 znakova. Koristite slova A–Z, brojeve, - ili _.");
  }
  if (agencija_id && !await db.agencija.findFirst({
    where: { id: agencija_id, is_deleted: false, is_fiscal_direct_container: false }, select: { id: true }
  })) throw new CatalogError("Izabrana agencija nije dostupna.");
  if (previous?.stavke.some(row => !Object.hasOwn(serviceNames, row.usluga))) {
    throw new CatalogError("Paket sadrži nepoznate stavke. Sačuvajte njihove uslove prije izmjene.");
  }
  const versions = await db.pretplataPaket.findMany({ where: { sifra } });
  if (!previous && versions.length) throw new CatalogError("Šifra već postoji.");
  if (previous) {
    const scheduled = previous.primjena_od > day;
    if (scheduled ? +previous.primjena_od !== +base.primjena_od : offersOn(versions, day).get(sifra)?.id !== id) {
      throw new CatalogError(stale);
    }
    if (!scheduled && base.primjena_od > day && versions.some(row => row.primjena_od > day)) {
      throw new CatalogError("Već postoji najavljena promjena. Uredite tu ponudu ili primijenite novu cijenu od danas.");
    }
  }
  if (!previous || +previous.primjena_od !== +base.primjena_od) {
    return db.pretplataPaket.create({ data: {
      ...base, agencija_id, sifra, aktivan: previous?.aktivan ?? true, created_by: actor,
      stavke: { create: stavke.map(item => ({ ...item, created_by: actor })) }
    } });
  }
  const updated = await db.pretplataPaket.update({
    where: { id, updated_at: previous.updated_at }, data: { ...base, updated_by: actor }
  });
  for (const item of stavke) {
    const old = previous.stavke.find(row => row.usluga === item.usluga);
    if (!old) {
      await db.pretplataPaketStavka.create({ data: { ...item, paket_id: id, created_by: actor } });
    } else if (old.ukljucena !== item.ukljucena || old.kvota !== item.kvota ||
        old.mjesecna_cijena.toFixed(2) !== item.mjesecna_cijena ||
        (old.godisnja_cijena?.toFixed(2) ?? null) !== item.godisnja_cijena || old.cijene_sa_pdv !== item.cijene_sa_pdv) {
      await db.pretplataPaketStavka.update({ where: { id: old.id }, data: { ...item, updated_by: actor } });
    }
  }
  return updated;
}

export async function setCatalogAvailability(db: Db, actor: string, form: FormData) {
  const id = String(form.get("id"));
  const row = await db.pretplataPaket.findUnique({ where: { id } });
  const day = podgoricaBusinessDate();
  if (!row || row.updated_at.toISOString() !== form.get("version")) throw new CatalogError(stale);
  const versions = await db.pretplataPaket.findMany({ where: { sifra: row.sifra } });
  if (row.primjena_od <= day && offersOn(versions, day).get(row.sifra)?.id !== id) throw new CatalogError(stale);
  await db.pretplataPaket.update({
    where: { id, updated_at: row.updated_at },
    data: { aktivan: !row.aktivan, updated_by: actor }
  });
}

function itemTerms(item: CatalogPackage["stavke"][number], annual: boolean) {
  const yearly = annual && item.godisnja_cijena !== null;
  const rate = yearly ? item.godisnja_cijena! : item.mjesecna_cijena;
  return {
    usluga: item.usluga, ukljucena: item.ukljucena, kvota: item.kvota,
    period: yearly ? "GODISNJI" as const : "MJESECNI" as const,
    // Retain the unit rate without creating a charge for an included service.
    redovna_cijena: rate, ugovorena_cijena: item.ukljucena ? new Prisma.Decimal(0) : rate,
    cijene_sa_pdv: item.cijene_sa_pdv
  };
}

// The future assignment action supplies the period boundaries and saves these values
// in the same transaction. A catalogue edit never walks or reprices contracts.
export async function prepareCatalogAssignment(
  db: Db, sifra: string, agencijaId: string, day: Date, period: "MJESECNI" | "GODISNJI"
) {
  const offer = await db.pretplataPaket.findFirst({
    where: { sifra, primjena_od: { lte: day } }, orderBy: { primjena_od: "desc" }, include: { stavke: true }
  });
  if (!offer?.aktivan || (offer.agencija_id && offer.agencija_id !== agencijaId)) {
    throw new CatalogError("Paket nije u ponudi za ovu agenciju.");
  }
  const annual = period === "GODISNJI";
  const price = annual ? offer.godisnja_cijena : offer.mjesecna_cijena;
  return {
    paket_id: offer.id, paket: offer.naziv, period, redovna_cijena: price, ugovorena_cijena: price,
    max_firmi: offer.max_firmi, max_korisnika: offer.max_korisnika, cijene_sa_pdv: offer.cijene_sa_pdv,
    stavke: offer.stavke.map(item => itemTerms(item, annual))
  };
}

const limit = (value: number | null) => value === null ? "Neograničeno" : String(value);
type Rate = Pick<AgencijaPretplataStavka, "ugovorena_cijena" | "cijene_sa_pdv" | "period">;
function price(row: Rate) {
  return [euros(row.ugovorena_cijena), row.cijene_sa_pdv ? "sa PDV-om" : "bez PDV-a",
    row.period === "GODISNJI" ? "godišnje" : "mjesečno"].join(" ");
}
function itemText(row: ReturnType<typeof itemTerms> | AgencijaPretplataStavka) {
  return (row.ukljucena ? "Uključeno · kvota " + limit(row.kvota) : "Nije uključeno") +
    " · Doplata " + price({ ...row, ugovorena_cijena: row.redovna_cijena }) +
    (row.ukljucena && !row.ugovorena_cijena.isZero() ? " · Ugovoreno " + price(row) : "");
}

type Change = {
  key: string; label: string; before: string; after: string;
} & ({ base: Prisma.AgencijaPretplataUpdateManyMutationInput } | { item: ReturnType<typeof itemTerms> });

export function catalogDifferences(contract: CatalogContract, offer: CatalogPackage, day: Date) {
  const changes: Change[] = [];
  for (const key of ["max_firmi", "max_korisnika"] as const) {
    if (contract[key] !== offer[key]) changes.push({
      key, label: key === "max_firmi" ? "Aktivne firme" : "Korisnici agencije",
      before: limit(contract[key]), after: limit(offer[key]), base: { [key]: offer[key] }
    });
  }
  if (contract.ugovorena_cijena && contract.cijene_sa_pdv !== null &&
      (contract.period === "MJESECNI" || contract.period === "GODISNJI")) {
    const amount = contract.period === "GODISNJI" ? offer.godisnja_cijena : offer.mjesecna_cijena;
    const base = { ugovorena_cijena: amount, redovna_cijena: amount, cijene_sa_pdv: offer.cijene_sa_pdv };
    const before = price({ ugovorena_cijena: contract.ugovorena_cijena, cijene_sa_pdv: contract.cijene_sa_pdv, period: contract.period });
    const after = price({ ...base, period: contract.period });
    if (before !== after) changes.push({ key: "price", label: "Cijena paketa", before, after, base });
  }
  for (const row of contract.stavke) {
    if (row.status === "PONISTENA" || row.pocinje_at > day || (row.istice_at && row.istice_at < day)) continue;
    const match = offer.stavke.find(item => item.usluga === row.usluga);
    if (!match || !["MJESECNI", "GODISNJI"].includes(row.period)) continue;
    const item = itemTerms(match, row.period === "GODISNJI");
    const before = itemText(row);
    const after = itemText(item);
    if (before !== after) changes.push({
      key: row.id, label: serviceNames[row.usluga] ?? row.usluga, before, after, item
    });
  }
  return changes;
}

export function previewVersion(contract: CatalogContract, offer: CatalogPackage, change: Change) {
  return createHash("sha256").update(JSON.stringify([
    contract.id, contract.updated_at, offer.id, offer.updated_at, change,
    contract.stavke.find(item => item.id === change.key)?.updated_at
  ])).digest("hex");
}

export async function restoreCatalogValue(db: Db, actor: string, form: FormData) {
  const day = podgoricaBusinessDate();
  const contract = await db.agencijaPretplata.findFirst({
    where: {
      id: String(form.get("contract")), agencija_id: String(form.get("agency")),
      agencija: { is_deleted: false, is_fiscal_direct_container: false },
      status: { not: "PONISTENA" }, pocinje_at: { lte: day },
      OR: [{ istice_at: null }, { istice_at: { gte: day } }]
    }, include: { katalog: true, stavke: true }
  });
  if (!contract?.katalog) throw new CatalogError(stale);
  const offer = await db.pretplataPaket.findFirst({
    where: { sifra: contract.katalog.sifra, primjena_od: { lte: day } },
    orderBy: { primjena_od: "desc" }, include: { stavke: true }
  });
  if (!offer?.aktivan || (offer.agencija_id && offer.agencija_id !== contract.agencija_id)) throw new CatalogError(stale);
  const change = catalogDifferences(contract, offer, day).find(item => item.key === form.get("key"));
  if (!change || previewVersion(contract, offer, change) !== form.get("preview")) throw new CatalogError(stale);
  await db.$queryRaw`SELECT id FROM agencije WHERE id=${contract.agencija_id}::uuid FOR UPDATE`;
  if ("base" in change) {
    await db.agencijaPretplata.update({
      where: { id: contract.id, agencija_id: contract.agencija_id, updated_at: contract.updated_at },
      data: { ...change.base, updated_by: actor }
    });
  } else {
    const source = contract.stavke.find(row => row.id === change.key);
    if (!source || (source.firma_id && !await db.firma.findFirst({
      where: { id: source.firma_id, agencija_id: contract.agencija_id, is_deleted: false },
      select: { id: true }
    }))) throw new CatalogError(stale);
    await db.agencijaPretplataStavka.update({
      where: { id: change.key, pretplata_id: contract.id, agencija_id: contract.agencija_id },
      data: { ...change.item, updated_by: actor }
    });
  }
}
