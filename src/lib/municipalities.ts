import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export function normalizeMunicipality(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function containsMunicipality(value: string, municipality: string) {
  return (
    value === municipality ||
    value.startsWith(`${municipality} `) ||
    value.endsWith(` ${municipality}`) ||
    value.includes(` ${municipality} `)
  );
}

export async function findMunicipalitySurtax(value: string | null | undefined, validOn: Date, db: Prisma.TransactionClient = prisma) {
  const normalizedValue = normalizeMunicipality(String(value ?? ""));

  if (!normalizedValue) {
    return null;
  }

  const rows = await db.platePrirezStopa.findMany({
    where: {
      aktivan: true,
      valid_from: { lte: validOn },
      OR: [{ valid_to: null }, { valid_to: { gte: validOn } }]
    },
    orderBy: { valid_from: "desc" },
    select: {
      opstina: true,
      djp_sifra: true,
      stopa: true,
      prirez_ziro_racun: true,
      prirez_sifra_placanja: true,
      porez_ziro_racun: true,
      porez_sifra_placanja: true
    }
  });

  return (
    rows
      .sort((left, right) => right.opstina.length - left.opstina.length)
      .find((row) => containsMunicipality(normalizedValue, normalizeMunicipality(row.opstina))) ?? null
  );
}

// All rows of one payroll belong to the selected workplace, never the worker's home address.
export async function payrollMunicipality(db: Prisma.TransactionClient, calculation: {
  agencija_id: string; firma_id: string; poslovna_jedinica_id: string | null;
}) {
  const { agencija_id, firma_id, poslovna_jedinica_id } = calculation;
  if (poslovna_jedinica_id) {
    const unit = await db.poslovnaJedinica.findFirst({
      where: { id: poslovna_jedinica_id, agencija_id, firma_id, aktivna: true, is_deleted: false },
      select: { grad: true }
    });
    return unit?.grad?.trim() || null;
  }
  const company = await db.firma.findFirst({
    where: { id: firma_id, agencija_id, aktivan: true, is_deleted: false },
    select: { opstina: true, grad: true }
  });
  return company?.opstina?.trim() || company?.grad?.trim() || null;
}

export function savedMunicipality(details: unknown) {
  const name = (details as { surtaxMunicipality?: unknown } | null)?.surtaxMunicipality;
  return typeof name === "string" && name.trim() ? name : null;
}
