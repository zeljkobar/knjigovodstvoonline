"use server";
import { requireLegacyScheme } from "@/lib/legacy-scheme";

import { planIdFor, accountChoice } from "@/lib/chart-period";
import { journalTypeScope } from "@/lib/journal-type-scope";

import { requireAccountingWrite } from "@/lib/accounting-write";

import { mutatePdv, PdvFlowError, type PdvOperation } from "@/lib/pdv-period-flow";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auditLog } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import {
  findOrCreatePdvPeriod,
  requirePdvContext
} from "@/lib/pdv-service";
import { prisma } from "@/lib/prisma";

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function nullableId(formData: FormData, key: string) {
  const data = value(formData, key);

  return data || null;
}

function redirectPdv(path: string, message: string, month?: number): never {
  const params = new URLSearchParams({
    poruka: message
  });

  if (month) {
    params.set("mjesec", String(month));
  }

  redirect(`${path}?${params.toString()}`);
}



export async function ensurePdvPeriods() {
  await requireAccountingWrite("PDV");
  const context = await requirePdvContext("manage");

  for (let month = 1; month <= 12; month += 1) {
    await findOrCreatePdvPeriod({
      agencijaId: context.agencijaId,
      firmaId: context.firma.id,
      poslovnaGodinaId: context.poslovnaGodina.id,
      godina: context.poslovnaGodina.godina,
      mjesec: month,
      userId: context.user.id
    });
  }

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "pdv",
    akcija: "periodi_generisani",
    tipEntiteta: "PdvPeriod",
    napomena: `Kreirani/osvježeni PDV periodi za ${context.poslovnaGodina.godina}.`
  });

  revalidatePath("/agencija/pdv");
  redirectPdv("/agencija/pdv", "periodi_generisani");
}

async function pdvOperation(formData: FormData, operation: PdvOperation) {
  const context = await requirePdvContext(operation === "post" ? "post" : operation === "reopen" ? "manage" : "update");
  const month = Number(value(formData, "mjesec"));
  let message: string;
  try { message = await mutatePdv(context, month, operation, formData); }
  catch (error) {
    if (!(error instanceof PdvFlowError)) throw error;
    message = error.message;
  }
  revalidatePath("/agencija/pdv", "layout");
  revalidatePath("/agencija/rokovi");
  revalidatePath("/agencija/nalozi");
  redirect(`/agencija/pdv/prijava?mjesec=${month}&info=${encodeURIComponent(message)}`);
}
export async function refreshPdvReturn(formData: FormData) {
  await requireAccountingWrite("PDV");
   return pdvOperation(formData,"refresh"); }
export async function savePdvReturn(formData: FormData) {
  await requireAccountingWrite("PDV");
   return pdvOperation(formData,"save"); }
export async function postPdvReturn(formData: FormData) {
  await requireAccountingWrite("PDV", "NALOZI");
   return pdvOperation(formData,"post"); }
export async function lockPdvPeriod(formData: FormData) {
  await requireAccountingWrite("PDV");
   return pdvOperation(formData,"lock"); }
export async function reopenPdvPeriod(formData: FormData) {
  await requireAccountingWrite("PDV", "NALOZI");
   return pdvOperation(formData,"reopen"); }

export async function savePdvSettings(formData: FormData) {
  await requireAccountingWrite("PDV");
  await requireRole("admin_agencije");
  await requireLegacyScheme();
  const context = await requirePdvContext("manage");
  const fieldCodes = formData.getAll("polje_sifra").map((item) => String(item));
  const fieldNames = formData.getAll("polje_naziv").map((item) => String(item));
  const vatRateCodes = formData.getAll("pdv_stopa_sifra").map((item) => String(item));
  const orders = formData.getAll("redosljed").map((item) => Number(item));
  const directions = formData.getAll("smjer").map((item) => String(item).toUpperCase());
  const accountIds = formData.getAll("konto_id").map((item) => String(item));

  const journalTypeId = nullableId(formData, "vrsta_naloga_id");
  if (journalTypeId && !await prisma.vrstaNaloga.findFirst({
    where: { id: journalTypeId, aktivan: true, ...journalTypeScope(context.agencijaId, context.firma.id) },
    select: { id: true }
  })) redirectPdv("/agencija/pdv/podesavanja", "vrsta_nedostupna");

  const settings = await prisma.pdvPodesavanja.upsert({
    where: {
      firma_id_poslovna_godina_id: {
        firma_id: context.firma.id,
        poslovna_godina_id: context.poslovnaGodina.id
      }
    },
    update: {
      vrsta_naloga_id: journalTypeId,
      opis_naloga: value(formData, "opis_naloga") || "PDV prijava za period {period}",
      updated_by: context.user.id
    },
    create: {
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      poslovna_godina_id: context.poslovnaGodina.id,
      vrsta_naloga_id: journalTypeId,
      opis_naloga: value(formData, "opis_naloga") || "PDV prijava za period {period}",
      created_by: context.user.id,
      updated_by: context.user.id
    }
  });

  for (let index = 0; index < fieldCodes.length; index += 1) {
    const code = fieldCodes[index];

    if (!code) {
      continue;
    }

    const accountId = await accountChoice(prisma, context.firma.id, accountIds[index] ?? "", await planIdFor(prisma, context.poslovnaGodina.id));

    await prisma.pdvPodesavanjePravilo.upsert({
      where: {
        pdv_podesavanja_id_polje_sifra: {
          pdv_podesavanja_id: settings.id,
          polje_sifra: code
        }
      },
      update: {
        polje_naziv: fieldNames[index] ?? code,
        pdv_stopa_sifra: vatRateCodes[index] || null,
        smjer: directions[index] === "P" ? "P" : "D",
        konto_id: accountId,
        redosljed: Number.isFinite(orders[index]) ? orders[index] : index
      },
      create: {
        pdv_podesavanja_id: settings.id,
        polje_sifra: code,
        polje_naziv: fieldNames[index] ?? code,
        pdv_stopa_sifra: vatRateCodes[index] || null,
        smjer: directions[index] === "P" ? "P" : "D",
        konto_id: accountId,
        redosljed: Number.isFinite(orders[index]) ? orders[index] : index
      }
    });
  }

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "pdv",
    akcija: "podesavanja_sacuvana",
    tipEntiteta: "PdvPodesavanja"
  });

  revalidatePath("/agencija/pdv/podesavanja");
  redirectPdv("/agencija/pdv/podesavanja", "podesavanja_sacuvana");
}
