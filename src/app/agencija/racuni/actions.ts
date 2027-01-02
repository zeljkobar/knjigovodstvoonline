"use server";

import { requireLegacyScheme } from "@/lib/legacy-scheme";

import { activeScheme } from "@/lib/posting-schemes";
import { books } from "@/lib/scheme-catalog";
import { effectiveInvoiceType } from "@/lib/posting-template";
import { workPlanId, postingAccount } from "@/lib/chart-period";
import { journalTypeScope } from "@/lib/journal-type-scope";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { fiscalTaxLines, insertFiscalKifEntry, officeConflict, pendingKifInvoices } from "@/lib/office-kif";
import { accountingPaused } from "@/lib/fiscal-sale-subscription";
import { DokumentaError, linkKufDocument, lockDocumentKufTarget, uuidPattern } from "@/lib/dokumentacija";
import { deleteKifEntryInTransaction, KifDeletionError } from "@/lib/kif-entry-deletion";
import { deleteKufEntryInTransaction, KufDeletionError } from "@/lib/kuf-entry-deletion";
import { lockAssetLifecycle } from "@/lib/fixed-assets-lifecycle";
import { fixedAssetContextMatches } from "@/lib/fixed-assets";
import { existingImport,kufConflict,transferImport } from "@/lib/import-calculation-service";
import { ImportProblem,snapshotOf } from "@/lib/import-calculation";
import { auditLogInTransaction } from "@/lib/audit";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { kufPayment, readKufCosts } from "@/lib/kuf-costs";
import { Prisma } from "@prisma/client";
import { auditLog } from "@/lib/audit";
import {
  invoicePostingDocumentTypes,
  invoicePostingAccountSources,
  invoicePostingFields,
  invoicePostingForeignTotalField,
  importPostingSchemeFields,
  isImportAccountPurpose,
  invoicePostingDefaultScope,
  mergeCompanyAccountPlan
} from "@/lib/account-plan";
import { requireAnyRole, requireRole } from "@/lib/auth";
import { normalizeFiscalInvoiceNumber } from "@/lib/invoice-number";
import { ensureDefaultInvoiceBookTypes } from "@/lib/invoice-books";
import { postInvoiceBookInContext } from "@/lib/invoice-book-posting";
import {
  isTapeBook,
  tapeBookType,
  isPazarPaymentMethod,
  kifEntryKinds,
  pazarPeriodTypes,
  pazarPostingSchemeFields,
  pazarPostingSubtype
} from "@/lib/kif-pazar";
import { hasPermission, requirePermissionForUser, type PermissionAction } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { normalizeVatTransactionType, vatTransactionTypes } from "@/lib/vat-transaction";
import { readWorkContext } from "@/lib/work-context";
import { checkPazarImportProof } from "@/lib/pazar-import";
import { pazarDate, reportCents } from "@/lib/pazar-import-policy";

// A book can be removed between opening an entry form and submitting it.
// Serialize manual edits with deletion and reject stale forms before any write.
async function lockEntryBook(tx: Prisma.TransactionClient, kind: "KIF" | "KUF", id: string,
  scope: { agencija_id: string; firma_id: string; poslovna_godina_id: string }) {
  await tx.$queryRaw`SELECT id FROM firme WHERE id=${scope.firma_id}::uuid AND agencija_id=${scope.agencija_id}::uuid FOR UPDATE`;
  const where = { id, ...scope, status: "OPEN", is_deleted: false, poslovna_godina: { zakljucena: false } };
  if (kind === "KIF") {
    if (!await tx.kifBook.count({ where })) redirectKif("kif_greska");
  } else if (!await tx.kufBook.count({ where })) redirectKuf("kuf_greska");
}

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function nullableValue(formData: FormData, key: string) {
  const data = value(formData, key);

  return data || null;
}

async function validBusinessUnitId(
  requestedId: string | null,
  agencijaId: string,
  firmaId: string
) {
  if (!requestedId) return null;

  const unit = await prisma.poslovnaJedinica.findFirst({
    where: {
      id: requestedId,
      agencija_id: agencijaId,
      firma_id: firmaId,
      aktivna: true,
      is_deleted: false
    },
    select: { id: true }
  });

  return unit?.id ?? null;
}

function parseDate(formData: FormData, key: string) {
  const data = value(formData, key);

  if (!data) {
    return null;
  }

  return new Date(`${data}T00:00:00.000Z`);
}

function parseFiscalDateTime(value: string) {
  const raw = value.trim();
  if (!raw) {
    return null;
  }

  const normalized = raw.replace(/ (\d{2}:\d{2})$/, "+$1");
  const parsed = new Date(normalized);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function normalizePib(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length === 7 ? `0${digits}` : digits;
}

function parseMoneyToCents(input: string) {
  const normalized = input.trim().replace(",", ".");

  if (!normalized) {
    return 0;
  }

  const parsed = Number(normalized);

  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }

  return Math.round(parsed * 100);
}

function centsToDecimal(cents: number) {
  return (cents / 100).toFixed(2);
}

function decimalToCents(value: { toString(): string }) {
  return Math.round(Number(value.toString()) * 100);
}

function percentToNumber(value: { toString(): string }) {
  const parsed = Number(value.toString());

  return Number.isFinite(parsed) ? parsed : 0;
}

function parsePercentInput(input: string) {
  const normalized = input.trim().replace(",", ".");

  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function invoicePermissionModule(documentType: string) {
  return documentType.toUpperCase() === invoicePostingDocumentTypes.kif
    ? "izlazni_racuni"
    : "ulazni_racuni";
}

async function requireInvoicePermission(
  user: Awaited<ReturnType<typeof requireAnyRole>>,
  firmaId: string,
  documentType: string,
  akcija: PermissionAction,
  redirectTo: (message: string) => never
) {
  const allowed = await hasPermission(user, {
    firmaId,
    modul: invoicePermissionModule(documentType),
    akcija
  });

  if (!allowed) {
    redirectTo("prava");
  }
}



async function importCreditor(
  tx: Prisma.TransactionClient, form: FormData, isImport: boolean, supplierId: string,
  agencyId: string, firmId: string, date: Date, previousChoice?: string | null
) {
  const choice = nullableValue(form, "carinska_obaveza");
  const forwarderId = nullableValue(form, "spediter_id");
  const empty = { carinska_obaveza: null, spediter_id: null };
  if (!isImport) return choice || forwarderId ? null : empty;
  if (!await activeScheme(tx, firmId, date)) {
    // A paused plan must not erase a choice made before it was paused.
    return choice || forwarderId || previousChoice ? null : empty;
  }
  if (choice === "CARINA" && !forwarderId) return { carinska_obaveza: choice, spediter_id: null };
  if (choice !== "SPEDITER" || !forwarderId || !uuidPattern.test(forwarderId) || forwarderId === supplierId) return null;

  const partner = await tx.komitent.findFirst({
    where: { id: forwarderId, aktivan: true, OR: [
      { scope: "GLOBAL" },
      { scope: "AGENCY", agencija_id: agencyId },
      { scope: "COMPANY", agencija_id: agencyId, firma_id: firmId }
    ] },
    select: { id: true }
  });
  if (!partner) return null;
  const link = await tx.firmaKomitent.upsert({
    where: { firma_id_komitent_id: { firma_id: firmId, komitent_id: partner.id } },
    create: { firma_id: firmId, komitent_id: partner.id, tip_komitenta: "dobavljac" },
    update: {},
    select: { aktivan: true }
  });
  return link.aktivan ? { carinska_obaveza: choice, spediter_id: partner.id } : null;
}

async function saveSupplierKufDefaults(
  tx: Prisma.TransactionClient,
  firmaId: string,
  supplierId: string,
  accountCode: string,
  vatRateCode: string | null,
  remember: boolean
) {
  const defaults = remember ? { default_kuf_konto_sifra: accountCode, default_kuf_pdv_stopa_sifra: vatRateCode } : {};
  await tx.firmaKomitent.upsert({
    where: {
      firma_id_komitent_id: {
        firma_id: firmaId,
        komitent_id: supplierId
      }
    },
    update: {
      ...defaults,
      aktivan: true
    },
    create: {
      firma_id: firmaId,
      komitent_id: supplierId,
      tip_komitenta: "dobavljac",
      ...defaults,
      aktivan: true
    }
  });
}

function redirectKuf(message: string): never {
  const params = new URLSearchParams({
    poruka: message
  });

  redirect(`/agencija/racuni/kuf?${params.toString()}`);
}

function redirectKif(message: string): never {
  const params = new URLSearchParams({
    poruka: message
  });

  redirect(`/agencija/racuni/kif?${params.toString()}`);
}

function redirectInvoiceSettings(message: string): never {
  const params = new URLSearchParams({
    poruka: message
  });

  redirect(`/agencija/racuni/podesavanja?${params.toString()}`);
}

function redirectKufEntry(kufBookId: string, message: string): never {
  const params = new URLSearchParams({
    poruka: message
  });

  const anchor = message === "kuf_sacuvan" ? "#kuf-entry-form-fiscal-link" : "";
  redirect(`/agencija/racuni/kuf/${kufBookId}?${params.toString()}${anchor}`);
}

function redirectKifEntry(kifBookId: string, message: string): never {
  const params = new URLSearchParams({
    poruka: message
  });

  redirect(`/agencija/racuni/kif/${kifBookId}?${params.toString()}`);
}

function redirectInvoicePosting(
  returnTo: string,
  message: string,
  journalCode?: string,
  detail?: string
): never {
  const params = new URLSearchParams({
    poruka: message
  });

  if (journalCode) {
    params.set("nalog", journalCode);
  }

  if (detail) {
    params.set("detalj", detail);
  }

  redirect(`${returnTo}?${params.toString()}`);
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0));
}

export async function saveFiscalAutomation(formData: FormData) {
  await requireAccountingWrite("IZLAZNI_RACUNI", "NALOZI");
  const user = await requireRole("admin_agencije");
  const { firmaId } = await readWorkContext();
  const path = "/agencija/racuni/podesavanja";
  if (!firmaId || !user.agencija_id || firmaId !== value(formData, "firma_id") ||
      !await hasPermission(user, { firmaId, modul: "izlazni_racuni", akcija: "manage" }))
    redirect(path + "?poruka=prava");

  const scope = { agencija_id: user.agencija_id, firma_id: firmaId };
  const knjizenje = formData.get("knjizenje") === "on";
  const prenos = formData.get("prenos") === "on";
  const kif_vrsta_id = prenos ? value(formData, "kif_vrsta_id") : null;
  if (((knjizenje || prenos) && !await hasPermission(user, { firmaId, modul: "nalozi", akcija: "create" })) ||
      (knjizenje && !await hasPermission(user, { firmaId, modul: "nalozi", akcija: "post" })) ||
      (prenos && !await hasPermission(user, { firmaId, modul: "izlazni_racuni", akcija: "create" })))
    redirect(path + "?poruka=prava");

  const result = await prisma.$transaction(async tx => {
    const company = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM firme WHERE id=${firmaId}::uuid
      AND agencija_id=${scope.agencija_id}::uuid AND aktivan AND NOT is_deleted FOR UPDATE`;
    if (!company.length) return "prava";
    if (prenos && (!kif_vrsta_id || !uuidPattern.test(kif_vrsta_id) ||
      !await tx.racunVrsta.findFirst({ where: { ...scope, id: kif_vrsta_id, dokument_tip: "KIF", aktivna: true, NOT: [tapeBookType] } })))
      return "kif_vrsta";
    const where = { id: firmaId, agencija_id: scope.agencija_id, aktivan: true, is_deleted: false };
    const select = { fiskalno_auto_knjizenje: true, fiskalni_kif_vrsta_id: true };
    const previous = await tx.firma.findFirstOrThrow({ where, select });
    const saved = await tx.firma.update({ where, select, data: {
      fiskalno_auto_knjizenje: knjizenje, fiskalni_kif_vrsta_id: kif_vrsta_id, updated_by: user.id
    } });
    await auditLogInTransaction(tx, { korisnikId: user.id, agencijaId: scope.agencija_id, firmaId,
      modul: "agencija.racuni.kif", akcija: "save_fiscal_automation", tipEntiteta: "Firma",
      entitetId: firmaId, staraVrijednost: previous, novaVrijednost: saved });
    return "automatika_sacuvana";
  });
  revalidatePath(path);
  revalidatePath("/agencija/firme/podesavanja");
  revalidatePath("/agencija/robno/izlazne-fakture", "layout");
  redirect(path + "?poruka=" + result);
}

export async function createInvoiceBookType(formData: FormData) {
  await requireAccountingWrite(value(formData, "dokument_tip").toUpperCase() === "KIF" ? "IZLAZNI_RACUNI" : "ULAZNI_RACUNI");
  const user = await requireRole("admin_agencije");
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId) {
    redirectInvoiceSettings("vrsta_kontekst");
  }

  const documentType = value(formData, "dokument_tip").toUpperCase();
  const code = value(formData, "sifra").toUpperCase();
  const name = value(formData, "naziv");
  const description = nullableValue(formData, "opis");

  if (
    documentType !== invoicePostingDocumentTypes.kuf &&
    documentType !== invoicePostingDocumentTypes.kif
  ) {
    redirectInvoiceSettings("vrsta_tip");
  }

  if (documentType === "KIF" && code === tapeBookType.sifra) redirectInvoiceSettings("vrsta_greska");
  if (!code || !name) {
    redirectInvoiceSettings("vrsta_obavezno");
  }

  const firma = await prisma.firma.findFirst({
    where: {
      id: workContext.firmaId,
      agencija_id: user.agencija_id,
      is_deleted: false,
      aktivan: true,
      ...(user.rola === "admin_agencije"
        ? {}
        : {
            korisnici: {
              some: {
                korisnik_id: user.id,
                is_deleted: false
              }
            }
          })
    },
    select: {
      id: true
    }
  });

  if (!firma) {
    redirectInvoiceSettings("vrsta_greska");
  }

  await requireInvoicePermission(user, firma.id, documentType, "manage", redirectInvoiceSettings);

  const lastType = await prisma.racunVrsta.findFirst({
    where: {
      firma_id: firma.id,
      dokument_tip: documentType
    },
    orderBy: {
      redosljed: "desc"
    },
    select: {
      redosljed: true
    }
  });

  const invoiceType = await prisma.racunVrsta.create({
    data: {
      agencija_id: user.agencija_id,
      firma_id: firma.id,
      dokument_tip: documentType,
      sifra: code,
      naziv: name,
      opis: description,
      redosljed: (lastType?.redosljed ?? 0) + 10,
      created_by: user.id,
      updated_by: user.id
    },
    select: {
      id: true,
      dokument_tip: true,
      sifra: true,
      naziv: true
    }
  });

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.racuni.podesavanja",
    akcija: "create_invoice_book_type",
    tipEntiteta: "RacunVrsta",
    entitetId: invoiceType.id,
    novaVrijednost: invoiceType
  });

  revalidatePath("/agencija/racuni/podesavanja");
  redirect(`/agencija/racuni/podesavanja?vrsta=${invoiceType.id}&poruka=vrsta_sacuvana`);
}

export async function saveInvoicePostingRules(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const user = await requireRole("admin_agencije");
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId) {
    redirectInvoiceSettings("sema_kontekst");
  }

  const typeId = value(formData, "racun_vrsta_id");
  const journalTypeId = value(formData, "vrsta_naloga_id");

  if (!typeId) {
    redirectInvoiceSettings("sema_vrsta");
  }

  if (!journalTypeId) {
    redirect(`/agencija/racuni/podesavanja?vrsta=${typeId}&poruka=sema_vrsta_naloga`);
  }

  const invoiceType = await prisma.racunVrsta.findFirst({
    where: {
      id: typeId,
      agencija_id: user.agencija_id,
      firma_id: workContext.firmaId,
      aktivna: true,
      ...(user.rola === "admin_agencije"
        ? {}
        : {
            firma: {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            }
          })
    },
    select: {
      id: true,
      firma_id: true,
      dokument_tip: true,
      sifra: true,
      naziv: true
    }
  });

  if (!invoiceType) {
    redirectInvoiceSettings("sema_vrsta");
  }

  await requireInvoicePermission(
    user,
    invoiceType.firma_id,
    invoiceType.dokument_tip,
    "manage",
    redirectInvoiceSettings
  );

  if (invoiceType.dokument_tip === "KIF" && invoiceType.sifra === tapeBookType.sifra) redirectInvoiceSettings("sema_vrsta");
  if(invoiceType.dokument_tip==="KIF"?invoiceType.sifra==="KIF":books.includes(invoiceType.sifra))await requireLegacyScheme();
  const [baseAccounts, companyOverrides, activeVatRates, journalType] = await Promise.all([
    prisma.konto.findMany({
      where: { plan_id: await workPlanId(prisma),
        aktivan: true
      },
      select: {
        id: true,
        sifra: true,
        naziv: true,
        klasa: true,
        tip_konta: true,
        analitika_obavezna: true,
        sinteticki_konto: true,
        normalni_saldo: true,
        koristi_radnu_jedinicu: true,
        aktivan: true
      }
    }),
    prisma.firmaKonto.findMany({
      where: { plan_id: await workPlanId(prisma),
        firma_id: invoiceType.firma_id
      },
      select: {
        id: true,
        konto_id: true,
        sifra: true,
        naziv: true,
        tip_konta: true,
        analitika_obavezna: true,
        sinteticki_konto: true,
        normalni_saldo: true,
        koristi_radnu_jedinicu: true,
        override_type: true,
        napomena: true,
        aktivan: true
      }
    }),
    prisma.pdvStopa.findMany({
      where: {
        agencija_id: user.agencija_id,
        aktivna: true
      },
      orderBy: [
        {
          procenat: "desc"
        },
        {
          redosljed: "asc"
        }
      ],
      select: {
        sifra: true,
        naziv: true,
        procenat: true
      }
    }),
    prisma.vrstaNaloga.findFirst({
      where: {
        id: journalTypeId,
        aktivan: true,
        ...journalTypeScope(user.agencija_id, invoiceType.firma_id)
      },
      select: {
        id: true
      }
    })
  ]);

  if (activeVatRates.length === 0) {
    redirectInvoiceSettings("sema_pdv");
  }

  if (!journalType) {
    redirect(`/agencija/racuni/podesavanja?vrsta=${typeId}&poruka=sema_vrsta_naloga`);
  }

  const activeAccountCodes = new Set(
    mergeCompanyAccountPlan(baseAccounts, companyOverrides)
      .filter((account) => account.aktivan && account.tip_konta === "analiticko" && account.sifra.trim().length >= 4)
      .map((account) => account.sifra)
  );
  const fields = invoicePostingFields(invoiceType.dokument_tip, activeVatRates);
  const rules = fields.map((field) => {
    const direction = value(formData, `smjer_${field.code}`) || field.direction;
    const source =
      value(formData, `konto_izvor_${field.code}`) || field.accountSource;
    const accountCode = value(formData, `sifra_konta_${field.code}`);

    if (direction !== "D" && direction !== "P") {
      redirect(`/agencija/racuni/podesavanja?vrsta=${typeId}&poruka=sema_smjer`);
    }

    if (
      (source !== invoicePostingAccountSources.fixed &&
      source !== invoicePostingAccountSources.inputExpense) ||
      (field.code === "UKUPAN_IZNOS" && source !== invoicePostingAccountSources.fixed)
    ) {
      redirect(`/agencija/racuni/podesavanja?vrsta=${typeId}&poruka=sema_izvor`);
    }

    if (source === invoicePostingAccountSources.fixed && !activeAccountCodes.has(accountCode)) {
      redirect(`/agencija/racuni/podesavanja?vrsta=${typeId}&poruka=sema_konto`);
    }

    return {
      ...field,
      direction,
      accountSource: source,
      accountCode: source === invoicePostingAccountSources.fixed ? accountCode : null
    };
  });

  const foreignAccountCode = value(formData, `sifra_konta_${invoicePostingForeignTotalField}`);
  if (foreignAccountCode && !activeAccountCodes.has(foreignAccountCode)) {
    redirect(`/agencija/racuni/podesavanja?vrsta=${typeId}&poruka=sema_ino_konto`);
  }
  const totalRule = rules.find(rule => rule.code === "UKUPAN_IZNOS")!;
  if (foreignAccountCode) rules.push({
    code: invoicePostingForeignTotalField,
    label: "Ukupan iznos — ino partner",
    direction: totalRule.direction,
    accountSource: invoicePostingAccountSources.fixed,
    accountCode: foreignAccountCode,
    vatRateCode: null,
    order: 11
  });

  await prisma.$transaction(async (tx) => {
    await tx.racunVrsta.update({
      where: {
        id: invoiceType.id
      },
      data: {
        vrsta_naloga_id: journalType.id,
        updated_by: user.id
      }
    });

    // An empty local value leaves the field available for template inheritance.
    if (!foreignAccountCode) await tx.racunKontiranjePravilo.deleteMany({ where: {
      racun_vrsta_id: invoiceType.id, polje_sifra: invoicePostingForeignTotalField
    } });
    const savedRules = await Promise.all(
      rules.map((rule) =>
        tx.racunKontiranjePravilo.upsert({
        where: {
          racun_vrsta_id_polje_sifra: {
            racun_vrsta_id: invoiceType.id,
            polje_sifra: rule.code
          }
        },
        create: {
          racun_vrsta_id: invoiceType.id,
          polje_sifra: rule.code,
          polje_naziv: rule.label,
          pdv_stopa_sifra: rule.vatRateCode,
          smjer: rule.direction,
          konto_izvor: rule.accountSource,
          sifra_konta: rule.accountCode,
          redosljed: rule.order,
          created_by: user.id,
          updated_by: user.id
        },
        update: {
          polje_naziv: rule.label,
          pdv_stopa_sifra: rule.vatRateCode,
          smjer: rule.direction,
          konto_izvor: rule.accountSource,
          sifra_konta: rule.accountCode,
          redosljed: rule.order,
          aktivno: true,
          updated_by: user.id
        },
        select: {
          id: true,
          polje_sifra: true,
          polje_naziv: true,
          smjer: true,
          konto_izvor: true,
          sifra_konta: true
        }
      })
      )
    );

    await auditLogInTransaction(tx, {
      korisnikId: user.id,
      agencijaId: user.agencija_id,
      firmaId: invoiceType.firma_id,
      modul: "agencija.racuni.podesavanja",
      akcija: "save_invoice_posting_rules",
      tipEntiteta: "RacunVrsta",
      entitetId: invoiceType.id,
      novaVrijednost: savedRules
    });
  });

  revalidatePath("/agencija/racuni/podesavanja");
  redirect(`/agencija/racuni/podesavanja?vrsta=${invoiceType.id}&poruka=sema_sacuvana`);
}

export async function saveImportPostingScheme(formData: FormData) {
  await requireAccountingWrite("ULAZNI_RACUNI");
  const user = await requireRole("admin_agencije");
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId) {
    redirectInvoiceSettings("sema_kontekst");
  }

  const firma = await prisma.firma.findFirst({
    where: {
      id: workContext.firmaId,
      agencija_id: user.agencija_id,
      is_deleted: false,
      aktivan: true,
      ...(user.rola === "admin_agencije"
        ? {}
        : {
            korisnici: {
              some: {
                korisnik_id: user.id,
                is_deleted: false
              }
            }
          })
    },
    select: {
      id: true
    }
  });

  if (!firma) {
    redirectInvoiceSettings("sema_kontekst");
  }

  const [baseAccounts, companyOverrides] = await Promise.all([
    prisma.konto.findMany({
      where: { plan_id: await workPlanId(prisma),
        aktivan: true
      },
      select: {
        id: true,
        sifra: true,
        naziv: true,
        klasa: true,
        tip_konta: true,
        analitika_obavezna: true,
        sinteticki_konto: true,
        normalni_saldo: true,
        koristi_radnu_jedinicu: true,
        aktivan: true
      }
    }),
    prisma.firmaKonto.findMany({
      where: { plan_id: await workPlanId(prisma),
        firma_id: firma.id
      },
      select: {
        id: true,
        konto_id: true,
        sifra: true,
        naziv: true,
        tip_konta: true,
        analitika_obavezna: true,
        sinteticki_konto: true,
        normalni_saldo: true,
        koristi_radnu_jedinicu: true,
        override_type: true,
        napomena: true,
        aktivan: true
      }
    })
  ]);

  const activeAccountCodes = new Set(
    mergeCompanyAccountPlan(baseAccounts, companyOverrides)
      .filter((account) => account.aktivan)
      .map((account) => account.sifra)
  );

  const firmaKomitenti = await prisma.firmaKomitent.findMany({
    where: {
      firma_id: firma.id,
      aktivan: true
    },
    select: {
      komitent_id: true
    }
  });
  const firmaKomitentIds = new Set(firmaKomitenti.map((item) => item.komitent_id));

  const managed=await activeScheme(prisma,firma.id);
  if(managed||value(formData,"verzija_seme")){
    if(!managed||managed.revision!==value(formData,"verzija_seme"))redirectInvoiceSettings("uvoz_sema_greska");
    const choices=importPostingSchemeFields.map(([purpose])=>({kljuc:"@partner."+purpose,vrijednost:value(formData,`uvoz_komitent_${purpose}`)||"-"}));
    if(choices.some(c=>c.vrijednost!=="-"&&!firmaKomitentIds.has(c.vrijednost)))redirectInvoiceSettings("uvoz_sema_komitent");
    const saved=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM kontni_planovi WHERE id=${managed.plan} FOR UPDATE`;
      const current=await activeScheme(tx,firma.id);
      if(!current||current.agency!==user.agencija_id||current.revision!==managed.revision)return false;
      for(const choice of choices){
        const prev=current.byKey.get(choice.kljuc);
        if(prev)await tx.semaKnjizenja.update({where:{id:prev.id},data:{vrijednost:choice.vrijednost}});
        else await tx.semaKnjizenja.create({data:{plan_id:current.plan,agencija_id:current.agency,firma_id:firma.id,...choice}});
      }
      await auditLogInTransaction(tx,{korisnikId:user.id,agencijaId:current.agency,firmaId:firma.id,modul:"seme_knjizenja",
        akcija:"partneri_uvoza",tipEntiteta:"Firma",entitetId:firma.id,staraVrijednost:current.rows.filter(r=>r.kljuc.startsWith("@partner.")),novaVrijednost:choices});
      return true;
    });
    if(!saved)redirectInvoiceSettings("uvoz_sema_greska");
    revalidatePath("/agencija/racuni/podesavanja");
    redirect("/agencija/racuni/podesavanja?poruka=uvoz_sema_sacuvana");
  }

  const entries = importPostingSchemeFields.map(([purpose, , defaultDirection]) => {
    const direction = value(formData, `uvoz_smjer_${purpose}`);
    const komitentId = value(formData, `uvoz_komitent_${purpose}`);

    return {
      purpose,
      accountCode: value(formData, `uvoz_konto_${purpose}`),
      smjer: direction === "P" ? "P" : direction === "D" ? "D" : defaultDirection,
      komitentId: komitentId || null
    };
  });

  for (const entry of entries) {
    if (!isImportAccountPurpose(entry.purpose)) {
      redirectInvoiceSettings("uvoz_sema_greska");
    }

    if (entry.accountCode && !activeAccountCodes.has(entry.accountCode)) {
      redirectInvoiceSettings("uvoz_sema_konto");
    }

    if (entry.komitentId && !firmaKomitentIds.has(entry.komitentId)) {
      redirectInvoiceSettings("uvoz_sema_komitent");
    }
  }

  await prisma.$transaction(async (tx) => {
    for (const entry of entries) {
      if (!entry.accountCode) {
        await tx.firmaPodrazumijevanoKonto.deleteMany({
          where: {
            firma_id: firma.id,
            namjena: entry.purpose,
            dokument_tip: invoicePostingDocumentTypes.general,
            podvrsta: invoicePostingDefaultScope.subtype,
            pdv_stopa_sifra: invoicePostingDefaultScope.vatRate
          }
        });

        continue;
      }

      await tx.firmaPodrazumijevanoKonto.upsert({
        where: {
          firma_id_namjena_dokument_tip_podvrsta_pdv_stopa_sifra: {
            firma_id: firma.id,
            namjena: entry.purpose,
            dokument_tip: invoicePostingDocumentTypes.general,
            podvrsta: invoicePostingDefaultScope.subtype,
            pdv_stopa_sifra: invoicePostingDefaultScope.vatRate
          }
        },
        create: {
          firma_id: firma.id,
          namjena: entry.purpose,
          dokument_tip: invoicePostingDocumentTypes.general,
          podvrsta: invoicePostingDefaultScope.subtype,
          pdv_stopa_sifra: invoicePostingDefaultScope.vatRate,
          sifra_konta: entry.accountCode,
          smjer: entry.smjer,
          komitent_id: entry.komitentId,
          created_by: user.id,
          updated_by: user.id
        },
        update: {
          sifra_konta: entry.accountCode,
          smjer: entry.smjer,
          komitent_id: entry.komitentId,
          updated_by: user.id
        }
      });
    }
  });

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.racuni.podesavanja",
    akcija: "save_import_posting_scheme",
    tipEntiteta: "FirmaPodrazumijevanoKonto",
    entitetId: firma.id,
    novaVrijednost: entries
  });

  revalidatePath("/agencija/racuni/podesavanja");
  redirect("/agencija/racuni/podesavanja?poruka=uvoz_sema_sacuvana");
}

export async function savePazarPostingScheme(formData: FormData) {
  await requireAccountingWrite("IZLAZNI_RACUNI");
  const user = await requireRole("admin_agencije");
  await requireLegacyScheme();
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId) {
    redirectInvoiceSettings("sema_kontekst");
  }

  const firma = await prisma.firma.findFirst({
    where: {
      id: workContext.firmaId,
      agencija_id: user.agencija_id,
      is_deleted: false,
      aktivan: true,
      ...(user.rola === "admin_agencije"
        ? {}
        : {
            korisnici: {
              some: {
                korisnik_id: user.id,
                is_deleted: false
              }
            }
          })
    },
    select: {
      id: true
    }
  });

  if (!firma) {
    redirectInvoiceSettings("sema_kontekst");
  }

  const [baseAccounts, companyOverrides] = await Promise.all([
    prisma.konto.findMany({
      where: { plan_id: await workPlanId(prisma),
        aktivan: true
      },
      select: {
        id: true,
        sifra: true,
        naziv: true,
        klasa: true,
        tip_konta: true,
        analitika_obavezna: true,
        sinteticki_konto: true,
        normalni_saldo: true,
        koristi_radnu_jedinicu: true,
        aktivan: true
      }
    }),
    prisma.firmaKonto.findMany({
      where: { plan_id: await workPlanId(prisma),
        firma_id: firma.id
      },
      select: {
        id: true,
        konto_id: true,
        sifra: true,
        naziv: true,
        tip_konta: true,
        analitika_obavezna: true,
        sinteticki_konto: true,
        normalni_saldo: true,
        koristi_radnu_jedinicu: true,
        override_type: true,
        napomena: true,
        aktivan: true
      }
    })
  ]);
  const activeAccountCodes = new Set(
    mergeCompanyAccountPlan(baseAccounts, companyOverrides)
      .filter((account) => account.aktivan && (account.tip_konta === "analiticko" && account.sifra.trim().length >= 4))
      .map((account) => account.sifra)
  );
  const entries = pazarPostingSchemeFields.map(([purpose, , paymentMethod]) => ({
    purpose,
    paymentMethod,
    accountCode: value(formData, `pazar_konto_${purpose}`)
  }));

  if (
    entries.some(
      (entry) =>
        !isPazarPaymentMethod(entry.paymentMethod) ||
        (entry.accountCode && !activeAccountCodes.has(entry.accountCode))
    )
  ) {
    redirectInvoiceSettings("pazar_sema_konto");
  }

  await prisma.$transaction(async (tx) => {
    for (const entry of entries) {
      const scope = {
        firma_id: firma.id,
        namjena: entry.purpose,
        dokument_tip: invoicePostingDocumentTypes.kif,
        podvrsta: pazarPostingSubtype,
        pdv_stopa_sifra: invoicePostingDefaultScope.vatRate
      };

      if (!entry.accountCode) {
        await tx.firmaPodrazumijevanoKonto.deleteMany({
          where: scope
        });
        continue;
      }

      await tx.firmaPodrazumijevanoKonto.upsert({
        where: {
          firma_id_namjena_dokument_tip_podvrsta_pdv_stopa_sifra: scope
        },
        create: {
          ...scope,
          sifra_konta: entry.accountCode,
          smjer: "D",
          created_by: user.id,
          updated_by: user.id
        },
        update: {
          sifra_konta: entry.accountCode,
          smjer: "D",
          updated_by: user.id
        }
      });
    }
  });

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.racuni.podesavanja",
    akcija: "save_pazar_posting_scheme",
    tipEntiteta: "FirmaPodrazumijevanoKonto",
    entitetId: firma.id,
    novaVrijednost: entries
  });

  revalidatePath("/agencija/racuni/podesavanja");
  redirect("/agencija/racuni/podesavanja?poruka=pazar_sema_sacuvana");
}

async function resolveCopiedJournalTypeId(
  tx: Prisma.TransactionClient,
  sourceJournalType: {
    agencija_id: string | null;
    firma_id: string | null;
    id: string;
    naziv: string;
    prefiks: string | null;
    sifra: string;
    sistemska: boolean;
  } | null,
  targetFirmaId: string,
  agencijaId: string
) {
  if (!sourceJournalType) {
    return null;
  }

  if (
    (sourceJournalType.sistemska && !sourceJournalType.firma_id && !sourceJournalType.agencija_id) ||
    (sourceJournalType.agencija_id === agencijaId && sourceJournalType.firma_id === null)
  ) {
    return sourceJournalType.id;
  }

  const matchingJournalType = await tx.vrstaNaloga.findFirst({
    where: {
      aktivan: true,
      sifra: sourceJournalType.sifra,
      ...journalTypeScope(agencijaId, targetFirmaId)
    },
    select: {
      id: true
    }
  });

  return matchingJournalType?.id ?? null;
}

export async function importInvoiceSettingsFromCompany(formData: FormData) {
  await requireAccountingWrite("IZLAZNI_RACUNI", "ULAZNI_RACUNI");
  const user = await requireRole("admin_agencije");
  await requireLegacyScheme();
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId) {
    redirectInvoiceSettings("sema_kontekst");
  }

  const sourceFirmaId = value(formData, "source_firma_id");

  if (!sourceFirmaId || sourceFirmaId === workContext.firmaId) {
    redirectInvoiceSettings("uvoz_podesavanja_firma");
  }

  const [targetFirma, sourceFirma] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true
      }
    }),
    prisma.firma.findFirst({
      where: {
        id: sourceFirmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true,
        naziv: true
      }
    })
  ]);

  if (!targetFirma) {
    redirectInvoiceSettings("sema_kontekst");
  }

  if (!sourceFirma) {
    redirectInvoiceSettings("uvoz_podesavanja_firma");
  }

  await ensureDefaultInvoiceBookTypes(targetFirma.id, user.agencija_id, user.id);

  const [sourceTypes, importSchemeRows, pazarSchemeRows] = await Promise.all([
    prisma.racunVrsta.findMany({
      where: {
        agencija_id: user.agencija_id,
        firma_id: sourceFirma.id,
        aktivna: true
      },
      orderBy: [
        {
          dokument_tip: "asc"
        },
        {
          redosljed: "asc"
        }
      ],
      include: {
        vrsta_naloga: {
          select: {
            id: true,
            agencija_id: true,
            firma_id: true,
            sifra: true,
            naziv: true,
            prefiks: true,
            sistemska: true
          }
        },
        kontiranjePravila: {
          where: {
            aktivno: true
          },
          orderBy: {
            redosljed: "asc"
          },
          select: {
            polje_sifra: true,
            polje_naziv: true,
            pdv_stopa_sifra: true,
            smjer: true,
            konto_izvor: true,
            sifra_konta: true,
            redosljed: true,
            aktivno: true
          }
        }
      }
    }),
    prisma.firmaPodrazumijevanoKonto.findMany({
      where: {
        firma_id: sourceFirma.id,
        dokument_tip: invoicePostingDocumentTypes.general,
        podvrsta: invoicePostingDefaultScope.subtype,
        pdv_stopa_sifra: invoicePostingDefaultScope.vatRate,
        namjena: {
          in: importPostingSchemeFields.map(([purpose]) => purpose)
        }
      },
      select: {
        namjena: true,
        sifra_konta: true,
        smjer: true,
        komitent_id: true,
        napomena: true
      }
    }),
    prisma.firmaPodrazumijevanoKonto.findMany({
      where: {
        firma_id: sourceFirma.id,
        dokument_tip: invoicePostingDocumentTypes.kif,
        podvrsta: pazarPostingSubtype,
        pdv_stopa_sifra: invoicePostingDefaultScope.vatRate,
        namjena: {
          in: pazarPostingSchemeFields.map(([purpose]) => purpose)
        }
      },
      select: {
        namjena: true,
        sifra_konta: true,
        smjer: true,
        napomena: true
      }
    })
  ]);

  const result = await prisma.$transaction(async (tx) => {
    let copiedTypes = 0;
    let copiedRules = 0;
    let copiedImportRules = 0;
    let copiedPazarRules = 0;

    for (const sourceType of sourceTypes) {
      if (sourceType.dokument_tip === "KIF" && sourceType.sifra === tapeBookType.sifra) continue;
      const journalTypeId = await resolveCopiedJournalTypeId(
        tx,
        sourceType.vrsta_naloga,
        targetFirma.id,
        user.agencija_id!
      );
      const targetType = await tx.racunVrsta.upsert({
        where: {
          firma_id_dokument_tip_sifra: {
            firma_id: targetFirma.id,
            dokument_tip: sourceType.dokument_tip,
            sifra: sourceType.sifra
          }
        },
        create: {
          agencija_id: user.agencija_id!,
          firma_id: targetFirma.id,
          vrsta_naloga_id: journalTypeId,
          dokument_tip: sourceType.dokument_tip,
          sifra: sourceType.sifra,
          naziv: sourceType.naziv,
          opis: sourceType.opis,
          redosljed: sourceType.redosljed,
          sistemska: sourceType.sistemska,
          aktivna: true,
          created_by: user.id,
          updated_by: user.id
        },
        update: {
          vrsta_naloga_id: journalTypeId,
          naziv: sourceType.naziv,
          opis: sourceType.opis,
          redosljed: sourceType.redosljed,
          sistemska: sourceType.sistemska,
          aktivna: true,
          updated_by: user.id
        },
        select: {
          id: true
        }
      });
      copiedTypes += 1;

      for (const rule of sourceType.kontiranjePravila) {
        await tx.racunKontiranjePravilo.upsert({
          where: {
            racun_vrsta_id_polje_sifra: {
              racun_vrsta_id: targetType.id,
              polje_sifra: rule.polje_sifra
            }
          },
          create: {
            racun_vrsta_id: targetType.id,
            polje_sifra: rule.polje_sifra,
            polje_naziv: rule.polje_naziv,
            pdv_stopa_sifra: rule.pdv_stopa_sifra,
            smjer: rule.smjer,
            konto_izvor: rule.konto_izvor,
            sifra_konta: rule.sifra_konta,
            redosljed: rule.redosljed,
            aktivno: true,
            created_by: user.id,
            updated_by: user.id
          },
          update: {
            polje_naziv: rule.polje_naziv,
            pdv_stopa_sifra: rule.pdv_stopa_sifra,
            smjer: rule.smjer,
            konto_izvor: rule.konto_izvor,
            sifra_konta: rule.sifra_konta,
            redosljed: rule.redosljed,
            aktivno: true,
            updated_by: user.id
          }
        });
        copiedRules += 1;
      }
    }

    for (const row of importSchemeRows) {
      if (row.komitent_id) {
        await tx.firmaKomitent.upsert({
          where: {
            firma_id_komitent_id: {
              firma_id: targetFirma.id,
              komitent_id: row.komitent_id
            }
          },
          update: {
            aktivan: true
          },
          create: {
            firma_id: targetFirma.id,
            komitent_id: row.komitent_id,
            tip_komitenta: "dobavljac",
            aktivan: true
          }
        });
      }

      await tx.firmaPodrazumijevanoKonto.upsert({
        where: {
          firma_id_namjena_dokument_tip_podvrsta_pdv_stopa_sifra: {
            firma_id: targetFirma.id,
            namjena: row.namjena,
            dokument_tip: invoicePostingDocumentTypes.general,
            podvrsta: invoicePostingDefaultScope.subtype,
            pdv_stopa_sifra: invoicePostingDefaultScope.vatRate
          }
        },
        create: {
          firma_id: targetFirma.id,
          namjena: row.namjena,
          dokument_tip: invoicePostingDocumentTypes.general,
          podvrsta: invoicePostingDefaultScope.subtype,
          pdv_stopa_sifra: invoicePostingDefaultScope.vatRate,
          sifra_konta: row.sifra_konta,
          smjer: row.smjer,
          komitent_id: row.komitent_id,
          napomena: row.napomena,
          created_by: user.id,
          updated_by: user.id
        },
        update: {
          sifra_konta: row.sifra_konta,
          smjer: row.smjer,
          komitent_id: row.komitent_id,
          napomena: row.napomena,
          updated_by: user.id
        }
      });
      copiedImportRules += 1;
    }

    for (const row of pazarSchemeRows) {
      await tx.firmaPodrazumijevanoKonto.upsert({
        where: {
          firma_id_namjena_dokument_tip_podvrsta_pdv_stopa_sifra: {
            firma_id: targetFirma.id,
            namjena: row.namjena,
            dokument_tip: invoicePostingDocumentTypes.kif,
            podvrsta: pazarPostingSubtype,
            pdv_stopa_sifra: invoicePostingDefaultScope.vatRate
          }
        },
        create: {
          firma_id: targetFirma.id,
          namjena: row.namjena,
          dokument_tip: invoicePostingDocumentTypes.kif,
          podvrsta: pazarPostingSubtype,
          pdv_stopa_sifra: invoicePostingDefaultScope.vatRate,
          sifra_konta: row.sifra_konta,
          smjer: row.smjer,
          napomena: row.napomena,
          created_by: user.id,
          updated_by: user.id
        },
        update: {
          sifra_konta: row.sifra_konta,
          smjer: row.smjer,
          napomena: row.napomena,
          updated_by: user.id
        }
      });
      copiedPazarRules += 1;
    }

    return {
      copiedImportRules,
      copiedPazarRules,
      copiedRules,
      copiedTypes
    };
  });

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: targetFirma.id,
    modul: "agencija.racuni.podesavanja",
    akcija: "import_invoice_settings",
    tipEntiteta: "RacunVrsta",
    entitetId: targetFirma.id,
    novaVrijednost: {
      sourceFirmaId: sourceFirma.id,
      sourceFirmaNaziv: sourceFirma.naziv,
      ...result
    }
  });

  revalidatePath("/agencija/racuni/podesavanja");
  redirect("/agencija/racuni/podesavanja?poruka=uvoz_podesavanja_sacuvana");
}

export async function postInvoiceBook(formData: FormData) {
  await requireAccountingWrite("NALOZI", value(formData, "dokument_tip").toUpperCase() === "KIF" ? "IZLAZNI_RACUNI" : "ULAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const work = await readWorkContext();
  const returnTo = value(formData, "return_to") || "/agencija/racuni/neproknjizeno";
  if (!user.agencija_id || !work.firmaId || !work.poslovnaGodinaId) redirectInvoicePosting(returnTo, "knjizenje_kontekst");
  const result = await postInvoiceBookInContext({ documentType: value(formData, "dokument_tip"), bookId: value(formData, "book_id") },
    { userId: user.id, agencyId: user.agencija_id, companyId: work.firmaId, yearId: work.poslovnaGodinaId });
  if (!result.ok) redirectInvoicePosting(returnTo, result.reason, undefined, "detail" in result ? result.detail : undefined);
  revalidatePath("/agencija/racuni", "layout");
  revalidatePath("/agencija/izvjestaji", "layout");
  revalidatePath("/agencija/nalozi");
  revalidatePath(`/agencija/nalozi/${result.journalId}`);
  revalidatePath(returnTo);
  redirectInvoicePosting(returnTo, result.created ? "knjizenje_kreiran" : "knjizenje_dodato", result.journalCode);
}

export async function createKufBook(formData: FormData) {
  await requireAccountingWrite("ULAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKuf("kuf_kontekst");
  }

  const month = Number(value(formData, "mjesec"));
  const invoiceTypeId = value(formData, "racun_vrsta_id");

  if (!Number.isInteger(month) || month < 1 || month > 12) {
    redirectKuf("kuf_mjesec");
  }

  if (!invoiceTypeId) {
    redirectKuf("kuf_vrsta");
  }

  const [firma, poslovnaGodina, invoiceType] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        godina: true,
        zakljucena: true
      }
    }),
    prisma.racunVrsta.findFirst({
      where: {
        id: invoiceTypeId,
        agencija_id: user.agencija_id,
        firma_id: workContext.firmaId,
        dokument_tip: invoicePostingDocumentTypes.kuf,
        aktivna: true
      },
      select: {
        id: true,
        sifra: true,
        naziv: true
      }
    })
  ]);

  if (!firma || !poslovnaGodina || poslovnaGodina.zakljucena || !invoiceType) {
    redirectKuf("kuf_greska");
  }

  await requireInvoicePermission(
    user,
    firma.id,
    invoicePostingDocumentTypes.kuf,
    "create",
    redirectKuf
  );

  const kufDate = parseDate(formData, "kuf_date") ?? lastDayOfMonth(poslovnaGodina.godina, month);
  if (kufDate.getUTCFullYear() !== poslovnaGodina.godina || kufDate.getUTCMonth() + 1 !== month) redirectKuf("kuf_datum");

  const kufBook = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firma.id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodina.id}::uuid FOR UPDATE`;
    if (!await tx.poslovnaGodina.findFirst({ where: { id: poslovnaGodina.id, firma_id: firma.id, zakljucena: false } })) return { error: "kuf_godina_zakljucana" as const };
    const periods = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firma.id}::uuid AND datum_od<=${kufDate}::date AND datum_do>=${kufDate}::date FOR UPDATE`;
    if (periods.some(period => period.status === "LOCKED")) return { error: "kuf_pdv_zakljucan" as const };

    const lastBook = await tx.kufBook.findFirst({
      where: {
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id
      },
      orderBy: {
        redni_broj: "desc"
      },
      select: {
        redni_broj: true
      }
    });
    const redniBroj = (lastBook?.redni_broj ?? 0) + 1;
    const internalNumber = `KUF-${poslovnaGodina.godina}-${String(redniBroj).padStart(4, "0")}`;

    return tx.kufBook.create({
      data: {
        agencija_id: user.agencija_id!,
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id,
        racun_vrsta_id: invoiceType.id,
        redni_broj: redniBroj,
        internal_kuf_number: internalNumber,
        mjesec: month,
        kuf_date: kufDate,
        created_by: user.id,
        updated_by: user.id
      },
      select: {
        id: true,
        internal_kuf_number: true,
        racun_vrsta: {
          select: {
            sifra: true,
            naziv: true
          }
        },
        mjesec: true,
        kuf_date: true
      }
    });
  });

  if ("error" in kufBook) redirectKuf(kufBook.error);

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.racuni.kuf",
    akcija: "create_book",
    tipEntiteta: "KufBook",
    entitetId: kufBook.id,
    novaVrijednost: kufBook
  });

  revalidatePath("/agencija/racuni/kuf");
  redirect(`/agencija/racuni/kuf/${kufBook.id}?poruka=kuf_knjiga_sacuvana`);
}

export async function createKifBook(formData: FormData) {
  await requireAccountingWrite("IZLAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKif("kif_kontekst");
  }

  const month = Number(value(formData, "mjesec"));
  const invoiceTypeId = value(formData, "racun_vrsta_id");

  if (!Number.isInteger(month) || month < 1 || month > 12) {
    redirectKif("kif_mjesec");
  }

  if (!invoiceTypeId) {
    redirectKif("kif_vrsta");
  }

  const [firma, poslovnaGodina, invoiceType] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        godina: true,
        zakljucena: true
      }
    }),
    prisma.racunVrsta.findFirst({
      where: {
        id: invoiceTypeId,
        agencija_id: user.agencija_id,
        firma_id: workContext.firmaId,
        dokument_tip: invoicePostingDocumentTypes.kif,
        aktivna: true
      },
      select: {
        id: true,
        sifra: true,
        naziv: true
      }
    })
  ]);

  if (!firma || !poslovnaGodina || poslovnaGodina.zakljucena || !invoiceType) {
    redirectKif("kif_greska");
  }

  await requireInvoicePermission(
    user,
    firma.id,
    invoicePostingDocumentTypes.kif,
    "create",
    redirectKif
  );

  const kifDate = parseDate(formData, "kif_date") ?? lastDayOfMonth(poslovnaGodina.godina, month);
  if (kifDate.getUTCFullYear() !== poslovnaGodina.godina || kifDate.getUTCMonth() + 1 !== month) redirectKif("kif_datum");

  const kifBook = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firma.id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodina.id}::uuid FOR UPDATE`;
    if (!await tx.poslovnaGodina.findFirst({ where: { id: poslovnaGodina.id, firma_id: firma.id, zakljucena: false } })) return { error: "kif_godina_zakljucana" as const };
    const periods = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firma.id}::uuid AND datum_od<=${kifDate}::date AND datum_do>=${kifDate}::date FOR UPDATE`;
    if (periods.some(period => period.status === "LOCKED")) return { error: "kif_pdv_zakljucan" as const };

    const lastBook = await tx.kifBook.findFirst({
      where: {
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id
      },
      orderBy: {
        redni_broj: "desc"
      },
      select: {
        redni_broj: true
      }
    });
    const redniBroj = (lastBook?.redni_broj ?? 0) + 1;
    const internalNumber = `KIF-${poslovnaGodina.godina}-${String(redniBroj).padStart(4, "0")}`;

    return tx.kifBook.create({
      data: {
        agencija_id: user.agencija_id!,
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id,
        racun_vrsta_id: invoiceType.id,
        redni_broj: redniBroj,
        internal_kif_number: internalNumber,
        mjesec: month,
        kif_date: kifDate,
        created_by: user.id,
        updated_by: user.id
      },
      select: {
        id: true,
        internal_kif_number: true,
        racun_vrsta: {
          select: {
            sifra: true,
            naziv: true
          }
        },
        mjesec: true,
        kif_date: true
      }
    });
  });

  if ("error" in kifBook) redirectKif(kifBook.error);

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.racuni.kif",
    akcija: "create_book",
    tipEntiteta: "KifBook",
    entitetId: kifBook.id,
    novaVrijednost: kifBook
  });

  revalidatePath("/agencija/racuni/kif");
  redirect(`/agencija/racuni/kif/${kifBook.id}?poruka=kif_knjiga_sacuvana`);
}

export async function createKufEntry(formData: FormData) {
  await requireAccountingWrite("ULAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKuf("kuf_kontekst");
  }

  const kufBookId = value(formData, "kuf_book_id");
  const documentId = value(formData, "primljeni_dokument_id");
  if (documentId && (!uuidPattern.test(documentId) || !await hasPermission(user, { firmaId: workContext.firmaId, modul: "dokumentacija", akcija: "update" }))) {
    redirectKuf("kuf_kontekst");
  }
  const redirectEntry: (bookId: string, message: string) => never = (bookId, message) => {
    if (documentId) redirect(`/agencija/racuni/kuf/${bookId}?poruka=${encodeURIComponent(message)}&dokument=${documentId}#kuf-entry-form`);
    redirectKufEntry(bookId, message);
  };
  const supplierId = value(formData, "dobavljac_id");
  const supplierInvoiceNumber = normalizeFiscalInvoiceNumber(value(formData, "supplier_invoice_number"));
  const invoiceDate = parseDate(formData, "invoice_date");
  const receiptDate = parseDate(formData, "receipt_date");
  const dueDate = parseDate(formData, "due_date");
  const note = nullableValue(formData, "note");
  const requestedBusinessUnitId = nullableValue(formData, "poslovna_jedinica_id");
  const invoiceTotalCents = parseMoneyToCents(value(formData, "invoice_total"));
  const expenseAccountCode = value(formData, "expense_account_code");
  const submittedVatTransactionType = value(formData, "vat_transaction_type");
  const fiscalIic = nullableValue(formData, "fiscal_iic");
  const fiscalFic = nullableValue(formData, "fiscal_fic");
  const fiscalSellerTin = normalizePib(value(formData, "fiscal_seller_tin")) || null;
  const fiscalDateTime = parseFiscalDateTime(value(formData, "fiscal_datetime"));
  const fiscalSourceUrl = nullableValue(formData, "fiscal_source_url");

  const isImport =
    submittedVatTransactionType.trim().toUpperCase() === vatTransactionTypes.import;

  if (
    !supplierId ||
    !kufBookId ||
    !supplierInvoiceNumber ||
    !invoiceDate ||
    !receiptDate ||
    !expenseAccountCode ||
    (!isImport && (invoiceTotalCents === null || invoiceTotalCents <= 0))
  ) {
    if (documentId && uuidPattern.test(kufBookId)) redirectEntry(kufBookId, "kuf_obavezno");
    redirectKuf("kuf_obavezno");
  }

  const [firma, poslovnaGodina, supplier] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true,
        pdv_obveznik: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        godina: true,
        zakljucena: true
      }
    }),
    prisma.komitent.findFirst({
      where: {
        id: supplierId,
        aktivan: true,
        OR: [
          {
            scope: "GLOBAL"
          },
          {
            scope: "AGENCY",
            agencija_id: user.agencija_id
          },
          {
            scope: "COMPANY",
            firma_id: workContext.firmaId
          }
        ]
      },
      select: {
        id: true,
        naziv: true,
        pib: true,
        is_foreign: true
      }
    })
  ]);

  if (!firma || !poslovnaGodina || poslovnaGodina.zakljucena || !supplier) {
    if (kufBookId) {
      redirectEntry(kufBookId, "kuf_greska");
    }

    redirectKuf("kuf_greska");
  }
  const businessUnitId = await validBusinessUnitId(
    requestedBusinessUnitId,
    user.agencija_id,
    firma.id
  );
  if (requestedBusinessUnitId && !businessUnitId) redirectEntry(kufBookId, "kuf_greska");

  const vatTransactionType = normalizeVatTransactionType(
    submittedVatTransactionType,
    invoicePostingDocumentTypes.kuf,
    supplier.is_foreign
  );
  if (isImport !== (vatTransactionType === vatTransactionTypes.import)) redirectEntry(kufBookId, "kuf_obavezno");

  await requireInvoicePermission(
    user,
    firma.id,
    invoicePostingDocumentTypes.kuf,
    "create",
    (message) => redirectEntry(kufBookId, message)
  );

  const kufBook = await prisma.kufBook.findFirst({
    where: {
      id: kufBookId,
      agencija_id: user.agencija_id,
      firma_id: firma.id,
      poslovna_godina_id: poslovnaGodina.id,
      is_deleted: false
    },
    select: { kuf_date: true, racun_vrsta: { select: { sifra: true } },
      id: true,
      status: true
    }
  });

  if (!kufBook || kufBook.status !== "OPEN") {
    redirectKuf("kuf_knjiga");
  }

  const duplicateSupplierEntry = await prisma.kufEntry.findFirst({
    where: {
      firma_id: firma.id,
      dobavljac_id: supplier.id,
      supplier_invoice_number: supplierInvoiceNumber,
      invoice_date: invoiceDate,
      is_deleted: false
    },
    select: {
      id: true
    }
  });

  if (duplicateSupplierEntry) {
    redirectEntry(kufBook.id, "kuf_dupli_broj");
  }

  if (fiscalIic && fiscalSellerTin && fiscalDateTime) {
    const duplicateFiscalEntry = await prisma.kufEntry.findFirst({
      where: {
        firma_id: firma.id,
        fiscal_iic: fiscalIic,
        fiscal_seller_tin: fiscalSellerTin,
        fiscal_datetime: fiscalDateTime,
        is_deleted: false
      },
      select: {
        id: true
      }
    });

    if (duplicateFiscalEntry) {
      redirectEntry(kufBook.id, "kuf_dupli_fiskalni");
    }
  }

  const vatValues = formData.getAll("input_vat_amount").map((item) => String(item));
  const nonDeductibleValues = formData
    .getAll("non_deductible_vat_amount")
    .map((item) => String(item));

  const taxLines: Prisma.KufEntryTaxLineCreateManyKuf_entryInput[] = [];
  let totalBaseCents = 0;
  let totalInputVatCents = 0;
  let deductibleVatCents = 0;
  let nonDeductibleVatCents = 0;
  let dominantVatRateCode: string | null = null;
  let grossCents = 0;
  let goodsValueCents = 0;
  let customsBaseCents = 0;
  let customsDutyCents = 0;
  let customsVatCents = 0, seven=0, fifteen=0;
  let customsVatRatePercent: number | null = null;

  if (isImport) {
    goodsValueCents = parseMoneyToCents(value(formData, "goods_value")) ?? 0;
    customsBaseCents = parseMoneyToCents(value(formData, "customs_base_amount")) ?? 0;
    customsDutyCents = parseMoneyToCents(value(formData, "customs_duty_amount")) ?? 0;
    customsVatCents = parseMoneyToCents(value(formData, "customs_vat_amount")) ?? 0;
    customsVatRatePercent = parsePercentInput(value(formData, "customs_vat_rate_percent"));

    const c7=value(formData,"carinski_pdv_7"), c15=value(formData,"carinski_pdv_15");
    const managed=await activeScheme(prisma,firma.id,kufBook.kuf_date);
    seven=c7?(parseMoneyToCents(c7)??-1):0;
    fifteen=c15?(parseMoneyToCents(c15)??-1):0;
    if(managed && !seven && !fifteen){
      if(customsVatRatePercent===7)seven=customsVatCents;
      if(customsVatRatePercent===15)fifteen=customsVatCents;
    }
    if(seven<0||fifteen<0||seven+fifteen>customsVatCents||(!managed&&(seven||fifteen)))
      redirectEntry(kufBook.id,"pdv_razrada");
    if (goodsValueCents <= 0) {
      redirectEntry(kufBook.id, "kuf_obavezno");
    }

    grossCents = goodsValueCents + customsDutyCents + customsVatCents;
    totalBaseCents = customsBaseCents;
    totalInputVatCents = customsVatCents;

    if (firma.pdv_obveznik) {
      deductibleVatCents = customsVatCents;
      nonDeductibleVatCents = 0;
    } else {
      deductibleVatCents = 0;
      nonDeductibleVatCents = customsVatCents;
    }
  } else {
    const vatRateIds = formData.getAll("vat_rate_id").map((item) => String(item));
    const baseValues = formData.getAll("tax_base").map((item) => String(item));
    const activeRates = await prisma.pdvStopa.findMany({
      where: {
        agencija_id: user.agencija_id,
        aktivna: true
      },
      select: {
        id: true,
        sifra: true,
        naziv: true,
        procenat: true
      }
    });
    const ratesById = new Map(activeRates.map((rate) => [rate.id, rate]));
    let dominantVatAmountCents = 0;

    for (let index = 0; index < vatRateIds.length; index += 1) {
      const rate = ratesById.get(vatRateIds[index]);
      const baseCents = parseMoneyToCents(baseValues[index] ?? "");
      const submittedVatCents = parseMoneyToCents(vatValues[index] ?? "");
      let nonDeductibleCents = parseMoneyToCents(nonDeductibleValues[index] ?? "");

      if (!rate || baseCents === null || submittedVatCents === null || nonDeductibleCents === null) {
        redirectEntry(kufBook.id, "kuf_iznosi");
      }

      const calculatedVatCents = Math.round(baseCents * percentToNumber(rate.procenat) / 100);
      const inputVatCents = baseCents > 0 ? calculatedVatCents : submittedVatCents;
      if (!firma.pdv_obveznik) nonDeductibleCents = inputVatCents;

      if (baseCents === 0 && inputVatCents === 0 && nonDeductibleCents === 0) {
        continue;
      }

      if (nonDeductibleCents > inputVatCents) {
        redirectEntry(kufBook.id, "kuf_iznosi");
      }

      const deductibleCents = inputVatCents - nonDeductibleCents;
      const lineGrossCents = baseCents + inputVatCents;

      if (lineGrossCents > dominantVatAmountCents) {
        dominantVatAmountCents = lineGrossCents;
        dominantVatRateCode = rate.sifra;
      }

      totalBaseCents += baseCents;
      totalInputVatCents += inputVatCents;
      deductibleVatCents += deductibleCents;
      nonDeductibleVatCents += nonDeductibleCents;

      taxLines.push({
        vat_rate_id: rate.id,
        vat_rate_code: rate.sifra,
        vat_rate_name: rate.naziv,
        vat_rate_percent: rate.procenat,
        tax_base: centsToDecimal(baseCents),
        input_vat_amount: centsToDecimal(inputVatCents),
        deductible_vat_amount: centsToDecimal(deductibleCents),
        non_deductible_vat_amount: centsToDecimal(nonDeductibleCents),
        total_with_vat: centsToDecimal(lineGrossCents),
        created_by: user.id
      });
    }

    if (taxLines.length === 0 || totalBaseCents + totalInputVatCents <= 0) {
      redirectEntry(kufBook.id, "kuf_iznosi");
    }

    const calculatedGrossCents = totalBaseCents + totalInputVatCents;

    if (invoiceTotalCents === null || Math.abs(invoiceTotalCents - calculatedGrossCents) > 1) {
      redirectEntry(kufBook.id, "kuf_ukupno");
    }

    grossCents = invoiceTotalCents;
  }

  const costs = readKufCosts(formData, expenseAccountCode, grossCents - deductibleVatCents, isImport);
  if (costs === false) return redirectEntry(kufBook.id, "kuf_razrada");

  const kufEntry = await prisma.$transaction(async (tx) => {
    const scope = { agencija_id: user.agencija_id!, firma_id: firma.id, poslovna_godina_id: poslovnaGodina.id };
    if (documentId) await lockDocumentKufTarget(tx, scope, kufBook.id, [invoiceDate, receiptDate]);
    else await lockEntryBook(tx, "KUF", kufBook.id, scope);
    if (await existingImport(tx,{agencija_id:user.agencija_id!,firma_id:firma.id,poslovna_godina_id:poslovnaGodina.id},
      isImport?nullableValue(formData,"customs_declaration_number"):null,
      [{supplier:supplier.id,number:supplierInvoiceNumber,date:invoiceDate.toISOString().slice(0,10)}]))
      redirectEntry(kufBook.id,"kuf_kalkulacije_duplikat");
    const expenseAccount = await postingAccount(tx, firma.id, expenseAccountCode, kufBook.kuf_date);

    if (!expenseAccount) {
      return null;
    }

    for (const cost of costs?.slice(1) ?? []) {
      if (!await postingAccount(tx, firma.id, cost.sifra, kufBook.kuf_date, false)) return null;
    }
    const creditor = await importCreditor(tx, formData, isImport, supplier.id,
      user.agencija_id!, firma.id, kufBook.kuf_date);
    if (!creditor) redirectEntry(kufBook.id, "kuf_carinska_obaveza");
    await saveSupplierKufDefaults(
      tx,
      firma.id,
      supplier.id,
      expenseAccount.sifra,
      dominantVatRateCode,
      !formData.has("izbor_pamcenja") || formData.has("zapamti_konto")
    );

    const lastEntry = await tx.kufEntry.findFirst({
      where: {
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id
      },
      orderBy: {
        redni_broj: "desc"
      },
      select: {
        redni_broj: true
      }
    });
    const redniBroj = (lastEntry?.redni_broj ?? 0) + 1;
    const internalNumber = `KUF-${poslovnaGodina.godina}-${String(redniBroj).padStart(4, "0")}`;

    const entry = await tx.kufEntry.create({
      data: {
        agencija_id: user.agencija_id!,
        kuf_book_id: kufBook.id,
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id,
        dobavljac_id: supplier.id,
        poslovna_jedinica_id: businessUnitId,
        redni_broj: redniBroj,
        internal_kuf_number: internalNumber,
        supplier_invoice_number: supplierInvoiceNumber,
        fiscal_iic: fiscalIic,
        fiscal_fic: fiscalFic,
        fiscal_seller_tin: fiscalSellerTin,
        fiscal_datetime: fiscalDateTime,
        fiscal_source_url: fiscalSourceUrl,
        invoice_date: invoiceDate,
        receipt_date: receiptDate,
        due_date: dueDate,
        vat_transaction_type: vatTransactionType,
        is_import: isImport,
        ...creditor,
        customs_declaration_number:
          isImport ? nullableValue(formData, "customs_declaration_number") : null,
        customs_declaration_date:
          isImport ? parseDate(formData, "customs_declaration_date") : null,
        goods_value: centsToDecimal(isImport ? goodsValueCents : 0),
        customs_base_amount: centsToDecimal(isImport ? customsBaseCents : 0),
        customs_duty_amount: centsToDecimal(isImport ? customsDutyCents : 0),
        customs_vat_rate_percent: isImport ? customsVatRatePercent : null,
        customs_vat_amount: centsToDecimal(isImport ? customsVatCents : 0),
        carinski_pdv_7:centsToDecimal(seven),carinski_pdv_15:centsToDecimal(fifteen),
        total_base: centsToDecimal(totalBaseCents),
        total_input_vat: centsToDecimal(totalInputVatCents),
        deductible_vat: centsToDecimal(deductibleVatCents),
        non_deductible_vat: centsToDecimal(nonDeductibleVatCents),
        total_gross: centsToDecimal(grossCents),
        expense_account_id: expenseAccount.id,
        razrada_troskova: costs ?? Prisma.DbNull,
        ...kufPayment(kufBook.racun_vrsta.sifra, isImport),
        note,
        created_by: user.id,
        updated_by: user.id,
        tax_lines: {
          createMany: {
            data: taxLines
          }
        }
      },
      select: {
        id: true,
        internal_kuf_number: true,
        poslovna_jedinica_id: true,
        supplier_invoice_number: true,
        automatski_placen: true, razrada_troskova: true, deductible_vat: true,
        carinska_obaveza: true, spediter_id: true,
        total_gross: true
      }
    });
    if (documentId) await linkKufDocument(tx, scope, documentId, entry.id, user.id);
    return entry;
  }).catch(error => {
    if (error instanceof DokumentaError) redirectEntry(kufBook.id, "kuf_dokument_nedostupan");
    throw error;
  });

  if (!kufEntry) {
    redirectEntry(kufBook.id, "kuf_konto");
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.racuni.kuf",
    akcija: "create",
    tipEntiteta: "KufEntry",
    entitetId: kufEntry.id,
    novaVrijednost: kufEntry
  });

  revalidatePath("/agencija/racuni/kuf");
  revalidatePath(`/agencija/racuni/kuf/${kufBook.id}`);
  if (documentId) redirect("/agencija/dokumentacija");
  redirectKufEntry(kufBook.id, "kuf_sacuvan");
}

export async function importCalculationsToKuf(formData: FormData) {
  await requireAccountingWrite("ULAZNI_RACUNI", "ROBNO");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKuf("kuf_kontekst");
  }

  const kufBookId = value(formData, "kuf_book_id");
  const calculationIds = Array.from(
    new Set(
      formData
        .getAll("calculation_id")
        .map((item) => String(item).trim())
        .filter(Boolean)
    )
  );

  if (!kufBookId || calculationIds.length === 0) {
    redirectKufEntry(kufBookId, "kuf_kalkulacije_izbor");
  }

  const [firma, poslovnaGodina, kufBook] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true,
        pdv_obveznik: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        godina: true,
        zakljucena: true
      }
    }),
    prisma.kufBook.findFirst({
      where: {
        id: kufBookId,
        agencija_id: user.agencija_id,
        firma_id: workContext.firmaId,
        poslovna_godina_id: workContext.poslovnaGodinaId,
        is_deleted: false
      },
      select: {
        id: true,
        mjesec: true,
        status: true,
        racun_vrsta: {
          select: {
            dokument_tip: true
          }
        }
      }
    })
  ]);

  if (
    !firma ||
    !poslovnaGodina ||
    poslovnaGodina.zakljucena ||
    !kufBook ||
    kufBook.status !== "OPEN" ||
    kufBook.racun_vrsta.dokument_tip !== invoicePostingDocumentTypes.kuf
  ) {
    redirectKufEntry(kufBookId, "kuf_kalkulacije_greska");
  }

  await requireInvoicePermission(
    user,
    firma.id,
    invoicePostingDocumentTypes.kuf,
    "create",
    (message) => redirectKufEntry(kufBook.id, message)
  );

  const period = await prisma.pdvPeriod.findFirst({
    where: {
      firma_id: firma.id,
      poslovna_godina_id: poslovnaGodina.id,
      mjesec: kufBook.mjesec
    },
    select: {
      status: true
    }
  });

  if (period?.status === "LOCKED") {
    redirectKufEntry(kufBook.id, "kuf_kalkulacije_period");
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodina.id}::uuid FOR UPDATE`;
    if ((await tx.poslovnaGodina.findUnique({ where: { id: poslovnaGodina.id } }))?.zakljucena) return { ok: false as const, reason: "godina_zakljucena" };
    if (!await tx.kufBook.count({ where: { id: kufBook.id, agencija_id: user.agencija_id!, firma_id: firma.id,
      poslovna_godina_id: poslovnaGodina.id, is_deleted: false, status: "OPEN" } })) return { ok: false as const, reason: "kuf_greska" };
    const locked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM kuf_books WHERE id=${kufBook.id}::uuid AND firma_id=${firma.id}::uuid
      AND status='OPEN' AND NOT is_deleted AND mjesec=${kufBook.mjesec} FOR UPDATE`;
    if(!locked.length)return {ok:false as const,reason:"kuf_greska"};
    const calculations = await tx.kalkulacija.findMany({
      where: {
        id: {
          in: calculationIds
        },
        agencija_id: user.agencija_id!,
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id,
        status: "WAITING_KUF",
        kuf_entry_id: null,
        is_deleted: false
      },
      include: {
        stavke: {
          orderBy: {
            redni_broj: "asc"
          }
        }
      },
      orderBy: {
        broj: "asc"
      }
    });

    if (calculations.length !== calculationIds.length) {
      return { ok: false as const, reason: "kuf_kalkulacije_greska" };
    }

    const vatRates = await tx.pdvStopa.findMany({
      where: {
        agencija_id: user.agencija_id!,
        aktivna: true
      },
      orderBy: [
        {
          redosljed: "asc"
        }
      ]
    });
    const lastEntry = await tx.kufEntry.findFirst({
      where: {
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id
      },
      orderBy: {
        redni_broj: "desc"
      },
      select: {
        redni_broj: true
      }
    });
    let nextNumber = (lastEntry?.redni_broj ?? 0) + 1;
    const imported: Array<{
      calculationId: string;
      calculationNumber: string;
      kufEntryId: string;
      kufNumber: string;
    }> = [];

    const scope={agencija_id:user.agencija_id!,firma_id:firma.id,poslovna_godina_id:poslovnaGodina.id};
    if(await tx.pdvPeriod.count({where:{...scope,mjesec:kufBook.mjesec,status:"LOCKED"}}))
      throw new ImportProblem("kuf_kalkulacije_period");
    for (const calculation of calculations) {
      if(calculation.tip==="IMPORT"){
        const uk=snapshotOf(calculation.uvoz);
        if(!uk||!calculation.nalog_id||uk.payer!==firma.pdv_obveznik||
          !await tx.nalog.count({where:{...scope,id:calculation.nalog_id,source_type:"CALCULATION",izvorni_dokument_id:calculation.id,is_deleted:false,status:{in:["DRAFT","POSTED"]}}}))
          throw new ImportProblem("kuf_kalkulacije_greska");
        if(calculation.datum_kalkulacije.getUTCMonth()+1!==kufBook.mjesec)
          throw new ImportProblem("kuf_kalkulacije_mjesec");
        if(await kufConflict(tx,scope,uk.form))throw new ImportProblem("kuf_kalkulacije_duplikat");
        await transferImport(tx,scope,calculation,kufBook.id,nextNumber,user.id);
        nextNumber+=uk.invoices.length;
        continue;
      }
      if (
        !calculation.nalog_id ||
        calculation.datum_racuna_dobavljaca.getUTCFullYear() !== poslovnaGodina.godina ||
        calculation.datum_racuna_dobavljaca.getUTCMonth() + 1 !== kufBook.mjesec
      ) {
        throw new ImportProblem("kuf_kalkulacije_mjesec");
      }

      const duplicate = await tx.kufEntry.findFirst({
        where: {
          firma_id: firma.id,
          is_deleted: false,
          OR: [
            {
              dobavljac_id: calculation.dobavljac_id,
              supplier_invoice_number: calculation.broj_racuna_dobavljaca,
              invoice_date: calculation.datum_racuna_dobavljaca
            },
            ...(calculation.fiscal_iic &&
            calculation.fiscal_seller_tin &&
            calculation.fiscal_datetime
              ? [
                  {
                    fiscal_iic: calculation.fiscal_iic,
                    fiscal_seller_tin: calculation.fiscal_seller_tin,
                    fiscal_datetime: calculation.fiscal_datetime
                  }
                ]
              : [])
          ]
        },
        select: {
          id: true
        }
      });

      if (duplicate) {
        throw new ImportProblem("kuf_kalkulacije_duplikat");
      }

      const taxGroups = new Map<
        string,
        {
          rate: (typeof vatRates)[number];
          baseCents: number;
          vatCents: number;
        }
      >();

      for (const line of calculation.stavke) {
        const lineRate = Math.round(Number(line.ulazni_pdv_stopa.toString()) * 100);
        const rate = vatRates.find(
          (item) => Math.round(Number(item.procenat.toString()) * 100) === lineRate
        );

        if (!rate) {
          throw new ImportProblem("kuf_kalkulacije_pdv");
        }

        const group = taxGroups.get(rate.sifra) ?? {
          rate,
          baseCents: 0,
          vatCents: 0
        };
        group.baseCents += decimalToCents(line.neto_fakturna_vrijednost);
        group.vatCents += decimalToCents(line.ulazni_pdv_iznos);
        taxGroups.set(rate.sifra, group);
      }

      if (taxGroups.size === 0) {
        throw new ImportProblem("kuf_kalkulacije_greska");
      }

      const totalBaseCents = [...taxGroups.values()].reduce(
        (sum, group) => sum + group.baseCents,
        0
      );
      const totalInputVatCents = [...taxGroups.values()].reduce(
        (sum, group) => sum + group.vatCents,
        0
      );
      const deductibleVatCents = firma.pdv_obveznik ? totalInputVatCents : 0;
      const nonDeductibleVatCents = totalInputVatCents - deductibleVatCents;
      const redniBroj = nextNumber;
      const internalNumber = `KUF-${poslovnaGodina.godina}-${String(redniBroj).padStart(4, "0")}`;
      nextNumber += 1;

      const kufEntry = await tx.kufEntry.create({
        data: {
          kuf_book_id: kufBook.id,
          agencija_id: user.agencija_id!,
          firma_id: firma.id,
          poslovna_godina_id: poslovnaGodina.id,
          dobavljac_id: calculation.dobavljac_id,
          poslovna_jedinica_id: calculation.poslovna_jedinica_id,
          redni_broj: redniBroj,
          internal_kuf_number: internalNumber,
          supplier_invoice_number: calculation.broj_racuna_dobavljaca,
          vat_transaction_type: "DOMESTIC",
          fiscal_iic: calculation.fiscal_iic,
          fiscal_fic: calculation.fiscal_fic,
          fiscal_seller_tin: calculation.fiscal_seller_tin,
          fiscal_datetime: calculation.fiscal_datetime,
          fiscal_source_url: calculation.fiscal_source_url,
          invoice_date: calculation.datum_racuna_dobavljaca,
          receipt_date: calculation.datum_kalkulacije,
          due_date: calculation.datum_valute,
          total_base: centsToDecimal(totalBaseCents),
          total_input_vat: centsToDecimal(totalInputVatCents),
          deductible_vat: centsToDecimal(deductibleVatCents),
          non_deductible_vat: centsToDecimal(nonDeductibleVatCents),
          total_gross: centsToDecimal(totalBaseCents + totalInputVatCents),
          posting_status: "POSTED",
          source_type: "CALCULATION",
          source_id: calculation.id,
          posting_mode: "SOURCE_DOCUMENT",
          status: "RECORDED",
          journal_id: calculation.nalog_id,
          note: `Preuzeto iz kalkulacije ${calculation.interni_broj}`,
          created_by: user.id,
          updated_by: user.id,
          tax_lines: {
            create: [...taxGroups.values()].map((group) => {
              const deductible = firma.pdv_obveznik ? group.vatCents : 0;

              return {
                vat_rate_id: group.rate.id,
                vat_rate_code: group.rate.sifra,
                vat_rate_name: group.rate.naziv,
                vat_rate_percent: group.rate.procenat,
                tax_base: centsToDecimal(group.baseCents),
                input_vat_amount: centsToDecimal(group.vatCents),
                deductible_vat_amount: centsToDecimal(deductible),
                non_deductible_vat_amount: centsToDecimal(group.vatCents - deductible),
                total_with_vat: centsToDecimal(group.baseCents + group.vatCents),
                created_by: user.id
              };
            })
          }
        },
        select: {
          id: true,
          internal_kuf_number: true
        }
      });

      await tx.kalkulacija.update({
        where: {
          id: calculation.id
        },
        data: {
          status: "POSTED",
          kuf_book_id: kufBook.id,
          kuf_entry_id: kufEntry.id,
          updated_by: user.id
        }
      });
      imported.push({
        calculationId: calculation.id,
        calculationNumber: calculation.interni_broj,
        kufEntryId: kufEntry.id,
        kufNumber: kufEntry.internal_kuf_number
      });
    }

    for (const row of imported) {
      await auditLogInTransaction(tx, {
        korisnikId: user.id, agencijaId: user.agencija_id, firmaId: firma.id,
        modul: "agencija.racuni.kuf", akcija: "import_calculation",
        tipEntiteta: "KufEntry", entitetId: row.kufEntryId, novaVrijednost: row
      });
    }

    return { ok: true as const, imported };
  },{timeout:30000}).catch((error:unknown)=>{
    if(error instanceof ImportProblem)redirectKufEntry(kufBook.id,error.message.startsWith("kuf_")?error.message:"kuf_kalkulacije_greska");
    throw error;
  });

  if (!result.ok) {
    redirectKufEntry(kufBook.id, result.reason);
  }

  revalidatePath("/agencija/robno/uvozne-kalkulacije");
  revalidatePath("/agencija/racuni/kuf");
  revalidatePath("/agencija/racuni/pregled-kuf");
  revalidatePath(`/agencija/racuni/kuf/${kufBook.id}`);
  revalidatePath("/agencija/robno/kalkulacije");
  for (const imported of result.imported) {
    revalidatePath(`/agencija/robno/kalkulacije/${imported.calculationId}`);
  }
  redirectKufEntry(kufBook.id, "kuf_kalkulacije_preuzete");
}

export async function updateKufEntry(formData: FormData) {
  await requireAccountingWrite("ULAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKuf("kuf_kontekst");
  }

  const kufBookId = value(formData, "kuf_book_id");
  const kufEntryId = value(formData, "kuf_entry_id");
  const supplierId = value(formData, "dobavljac_id");
  const supplierInvoiceNumber = normalizeFiscalInvoiceNumber(value(formData, "supplier_invoice_number"));
  const invoiceDate = parseDate(formData, "invoice_date");
  const receiptDate = parseDate(formData, "receipt_date");
  const dueDate = parseDate(formData, "due_date");
  const note = nullableValue(formData, "note");
  const businessUnitFieldPresent = formData.has("poslovna_jedinica_id");
  const requestedBusinessUnitId = nullableValue(formData, "poslovna_jedinica_id");
  const invoiceTotalCents = parseMoneyToCents(value(formData, "invoice_total"));
  const expenseAccountCode = value(formData, "expense_account_code");
  const submittedVatTransactionType = value(formData, "vat_transaction_type");
  const fiscalIic = nullableValue(formData, "fiscal_iic");
  const fiscalFic = nullableValue(formData, "fiscal_fic");
  const fiscalSellerTin = normalizePib(value(formData, "fiscal_seller_tin")) || null;
  const fiscalDateTime = parseFiscalDateTime(value(formData, "fiscal_datetime"));
  const fiscalSourceUrl = nullableValue(formData, "fiscal_source_url");

  const isImport =
    submittedVatTransactionType.trim().toUpperCase() === vatTransactionTypes.import;

  if (
    !supplierId ||
    !kufBookId ||
    !kufEntryId ||
    !supplierInvoiceNumber ||
    !invoiceDate ||
    !receiptDate ||
    !expenseAccountCode ||
    (!isImport && (invoiceTotalCents === null || invoiceTotalCents <= 0))
  ) {
    redirectKufEntry(kufBookId, "kuf_obavezno");
  }

  const [firma, poslovnaGodina, supplier, kufBook, existingEntry] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true,
        pdv_obveznik: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        zakljucena: true
      }
    }),
    prisma.komitent.findFirst({
      where: {
        id: supplierId,
        aktivan: true,
        OR: [
          {
            scope: "GLOBAL"
          },
          {
            scope: "AGENCY",
            agencija_id: user.agencija_id
          },
          {
            scope: "COMPANY",
            firma_id: workContext.firmaId
          }
        ]
      },
      select: {
        id: true,
        naziv: true,
        pib: true,
        is_foreign: true
      }
    }),
    prisma.kufBook.findFirst({
      where: {
        id: kufBookId,
        agencija_id: user.agencija_id,
        firma_id: workContext.firmaId,
        poslovna_godina_id: workContext.poslovnaGodinaId,
        is_deleted: false
      },
      select: { kuf_date: true, racun_vrsta: { select: { sifra: true } },
        id: true,
        status: true
      }
    }),
    prisma.kufEntry.findFirst({
      where: {
        id: kufEntryId,
        kuf_book_id: kufBookId,
        agencija_id: user.agencija_id,
        firma_id: workContext.firmaId,
        poslovna_godina_id: workContext.poslovnaGodinaId,
        is_deleted: false
      },
      select: {
        id: true,
        posting_status: true,
        posting_mode: true,
        poslovna_jedinica_id: true
      }
    })
  ]);

  if (
    !firma ||
    !poslovnaGodina ||
    poslovnaGodina.zakljucena ||
    !supplier ||
    !kufBook ||
    kufBook.status !== "OPEN" ||
    !existingEntry ||
    existingEntry.posting_status !== "UNPOSTED" ||
    existingEntry.posting_mode !== "KUF_RULES"
  ) {
    redirectKufEntry(kufBookId, "kuf_greska");
  }
  const businessUnitId = businessUnitFieldPresent
    ? await validBusinessUnitId(requestedBusinessUnitId, user.agencija_id, firma.id)
    : existingEntry.poslovna_jedinica_id;
  if (businessUnitFieldPresent && requestedBusinessUnitId && !businessUnitId) {
    redirectKufEntry(kufBookId, "kuf_greska");
  }

  await requireInvoicePermission(
    user,
    firma.id,
    invoicePostingDocumentTypes.kuf,
    "update",
    (message) => redirectKufEntry(kufBookId, message)
  );

  const duplicateSupplierEntry = await prisma.kufEntry.findFirst({
    where: {
      firma_id: firma.id,
      dobavljac_id: supplier.id,
      supplier_invoice_number: supplierInvoiceNumber,
      invoice_date: invoiceDate,
      is_deleted: false,
      NOT: {
        id: existingEntry.id
      }
    },
    select: {
      id: true
    }
  });

  if (duplicateSupplierEntry) {
    redirectKufEntry(kufBook.id, "kuf_dupli_broj");
  }

  const vatTransactionType = normalizeVatTransactionType(
    submittedVatTransactionType,
    invoicePostingDocumentTypes.kuf,
    supplier.is_foreign
  );
  if (isImport !== (vatTransactionType === vatTransactionTypes.import)) redirectKufEntry(kufBookId, "kuf_obavezno");

  if (fiscalIic && fiscalSellerTin && fiscalDateTime) {
    const duplicateFiscalEntry = await prisma.kufEntry.findFirst({
      where: {
        firma_id: firma.id,
        fiscal_iic: fiscalIic,
        fiscal_seller_tin: fiscalSellerTin,
        fiscal_datetime: fiscalDateTime,
        is_deleted: false,
        NOT: {
          id: existingEntry.id
        }
      },
      select: {
        id: true
      }
    });

    if (duplicateFiscalEntry) {
      redirectKufEntry(kufBook.id, "kuf_dupli_fiskalni");
    }
  }

  const vatRateIds = formData.getAll("vat_rate_id").map((item) => String(item));
  const baseValues = formData.getAll("tax_base").map((item) => String(item));
  const vatValues = formData.getAll("input_vat_amount").map((item) => String(item));
  const nonDeductibleValues = formData
    .getAll("non_deductible_vat_amount")
    .map((item) => String(item));

  const taxLines: Prisma.KufEntryTaxLineCreateManyKuf_entryInput[] = [];
  let totalBaseCents = 0;
  let totalInputVatCents = 0;
  let deductibleVatCents = 0;
  let nonDeductibleVatCents = 0;
  let dominantVatRateCode: string | null = null;
  let grossCents = 0;
  let goodsValueCents = 0;
  let customsBaseCents = 0;
  let customsDutyCents = 0;
  let customsVatCents = 0, seven=0, fifteen=0;
  let customsVatRatePercent: number | null = null;

  if (isImport) {
    goodsValueCents = parseMoneyToCents(value(formData, "goods_value")) ?? 0;
    customsBaseCents = parseMoneyToCents(value(formData, "customs_base_amount")) ?? 0;
    customsDutyCents = parseMoneyToCents(value(formData, "customs_duty_amount")) ?? 0;
    customsVatCents = parseMoneyToCents(value(formData, "customs_vat_amount")) ?? 0;
    customsVatRatePercent = parsePercentInput(value(formData, "customs_vat_rate_percent"));

    const c7=value(formData,"carinski_pdv_7"), c15=value(formData,"carinski_pdv_15");
    const managed=await activeScheme(prisma,firma.id,kufBook.kuf_date);
    seven=c7?(parseMoneyToCents(c7)??-1):0;
    fifteen=c15?(parseMoneyToCents(c15)??-1):0;
    if(managed && !seven && !fifteen){
      if(customsVatRatePercent===7)seven=customsVatCents;
      if(customsVatRatePercent===15)fifteen=customsVatCents;
    }
    if(seven<0||fifteen<0||seven+fifteen>customsVatCents||(!managed&&(seven||fifteen)))
      redirectKufEntry(kufBook.id,"pdv_razrada");
    if (goodsValueCents <= 0) {
      redirectKufEntry(kufBook.id, "kuf_obavezno");
    }

    grossCents = goodsValueCents + customsDutyCents + customsVatCents;
    totalBaseCents = customsBaseCents;
    totalInputVatCents = customsVatCents;

    if (firma.pdv_obveznik) {
      deductibleVatCents = customsVatCents;
      nonDeductibleVatCents = 0;
    } else {
      deductibleVatCents = 0;
      nonDeductibleVatCents = customsVatCents;
    }
  } else {
    const activeRates = await prisma.pdvStopa.findMany({
      where: {
        agencija_id: user.agencija_id,
        aktivna: true
      },
      select: {
        id: true,
        sifra: true,
        naziv: true,
        procenat: true
      }
    });
    const ratesById = new Map(activeRates.map((rate) => [rate.id, rate]));
    let dominantVatAmountCents = 0;

    for (let index = 0; index < vatRateIds.length; index += 1) {
      const rate = ratesById.get(vatRateIds[index]);
      const baseCents = parseMoneyToCents(baseValues[index] ?? "");
      const submittedVatCents = parseMoneyToCents(vatValues[index] ?? "");
      let nonDeductibleCents = parseMoneyToCents(nonDeductibleValues[index] ?? "");

      if (!rate || baseCents === null || submittedVatCents === null || nonDeductibleCents === null) {
        redirectKufEntry(kufBook.id, "kuf_iznosi");
      }

      const calculatedVatCents = Math.round(baseCents * percentToNumber(rate.procenat) / 100);
      const inputVatCents = baseCents > 0 ? calculatedVatCents : submittedVatCents;
      if (!firma.pdv_obveznik) nonDeductibleCents = inputVatCents;

      if (baseCents === 0 && inputVatCents === 0 && nonDeductibleCents === 0) {
        continue;
      }

      if (nonDeductibleCents > inputVatCents) {
        redirectKufEntry(kufBook.id, "kuf_iznosi");
      }

      const deductibleCents = inputVatCents - nonDeductibleCents;
      const lineGrossCents = baseCents + inputVatCents;

      if (lineGrossCents > dominantVatAmountCents) {
        dominantVatAmountCents = lineGrossCents;
        dominantVatRateCode = rate.sifra;
      }

      totalBaseCents += baseCents;
      totalInputVatCents += inputVatCents;
      deductibleVatCents += deductibleCents;
      nonDeductibleVatCents += nonDeductibleCents;

      taxLines.push({
        vat_rate_id: rate.id,
        vat_rate_code: rate.sifra,
        vat_rate_name: rate.naziv,
        vat_rate_percent: rate.procenat,
        tax_base: centsToDecimal(baseCents),
        input_vat_amount: centsToDecimal(inputVatCents),
        deductible_vat_amount: centsToDecimal(deductibleCents),
        non_deductible_vat_amount: centsToDecimal(nonDeductibleCents),
        total_with_vat: centsToDecimal(lineGrossCents),
        created_by: user.id
      });
    }

    if (taxLines.length === 0 || totalBaseCents + totalInputVatCents <= 0) {
      redirectKufEntry(kufBook.id, "kuf_iznosi");
    }

    const calculatedGrossCents = totalBaseCents + totalInputVatCents;

    if (invoiceTotalCents === null || Math.abs(invoiceTotalCents - calculatedGrossCents) > 1) {
      redirectKufEntry(kufBook.id, "kuf_ukupno");
    }

    grossCents = invoiceTotalCents;
  }

  const costs = readKufCosts(formData, expenseAccountCode, grossCents - deductibleVatCents, isImport);
  if (costs === false) return redirectKufEntry(kufBook.id, "kuf_razrada");

  const updatedEntry = await prisma.$transaction(async (tx) => {
    await lockEntryBook(tx, "KUF", kufBook.id, { agencija_id: user.agencija_id!, firma_id: firma.id, poslovna_godina_id: poslovnaGodina.id });
    if (await existingImport(tx,{agencija_id:user.agencija_id!,firma_id:firma.id,poslovna_godina_id:poslovnaGodina.id},
      isImport?nullableValue(formData,"customs_declaration_number"):null,
      [{supplier:supplier.id,number:supplierInvoiceNumber,date:invoiceDate.toISOString().slice(0,10)}]))
      redirectKufEntry(kufBook.id,"kuf_kalkulacije_duplikat");
    const expenseAccount = await postingAccount(tx, firma.id, expenseAccountCode, kufBook.kuf_date);

    if (!expenseAccount) {
      return null;
    }

    for (const cost of costs?.slice(1) ?? []) {
      if (!await postingAccount(tx, firma.id, cost.sifra, kufBook.kuf_date, false)) return null;
    }
    const current = await tx.kufEntry.findFirst({
      where: { id: existingEntry.id, kuf_book_id: kufBook.id, firma_id: firma.id, agencija_id: user.agencija_id!,
        poslovna_godina_id: poslovnaGodina.id, is_deleted: false, posting_mode: "KUF_RULES", posting_status: "UNPOSTED", journal_id: null },
      select: { carinska_obaveza: true, automatski_placen: true, payment_status: true, _count: { select: { bankStatementAllocations: true } } }
    });
    if (!current || current._count.bankStatementAllocations || (!current.automatski_placen && current.payment_status !== "UNPAID"))
      redirectKufEntry(kufBook.id, "kuf_vezan");

    const creditor = await importCreditor(tx, formData, isImport, supplier.id,
      user.agencija_id!, firma.id, kufBook.kuf_date, current.carinska_obaveza);
    if (!creditor) redirectKufEntry(kufBook.id, "kuf_carinska_obaveza");
    await saveSupplierKufDefaults(
      tx,
      firma.id,
      supplier.id,
      expenseAccount.sifra,
      dominantVatRateCode,
      !formData.has("izbor_pamcenja") || formData.has("zapamti_konto")
    );

    await tx.kufEntryTaxLine.deleteMany({
      where: {
        kuf_entry_id: existingEntry.id
      }
    });

    return tx.kufEntry.update({
      where: {
        id: existingEntry.id
      },
      data: {
        dobavljac_id: supplier.id,
        poslovna_jedinica_id: businessUnitId,
        supplier_invoice_number: supplierInvoiceNumber,
        fiscal_iic: fiscalIic,
        fiscal_fic: fiscalFic,
        fiscal_seller_tin: fiscalSellerTin,
        fiscal_datetime: fiscalDateTime,
        fiscal_source_url: fiscalSourceUrl,
        invoice_date: invoiceDate,
        receipt_date: receiptDate,
        due_date: dueDate,
        vat_transaction_type: vatTransactionType,
        is_import: isImport,
        ...creditor,
        customs_declaration_number:
          isImport ? nullableValue(formData, "customs_declaration_number") : null,
        customs_declaration_date:
          isImport ? parseDate(formData, "customs_declaration_date") : null,
        goods_value: centsToDecimal(isImport ? goodsValueCents : 0),
        customs_base_amount: centsToDecimal(isImport ? customsBaseCents : 0),
        customs_duty_amount: centsToDecimal(isImport ? customsDutyCents : 0),
        customs_vat_rate_percent: isImport ? customsVatRatePercent : null,
        customs_vat_amount: centsToDecimal(isImport ? customsVatCents : 0),
        carinski_pdv_7:centsToDecimal(seven),carinski_pdv_15:centsToDecimal(fifteen),
        total_base: centsToDecimal(totalBaseCents),
        total_input_vat: centsToDecimal(totalInputVatCents),
        deductible_vat: centsToDecimal(deductibleVatCents),
        non_deductible_vat: centsToDecimal(nonDeductibleVatCents),
        total_gross: centsToDecimal(grossCents),
        expense_account_id: expenseAccount.id,
        razrada_troskova: costs ?? Prisma.DbNull,
        ...kufPayment(kufBook.racun_vrsta.sifra, isImport),
        note,
        updated_by: user.id,
        tax_lines: {
          createMany: {
            data: taxLines
          }
        }
      },
      select: {
        id: true,
        internal_kuf_number: true,
        poslovna_jedinica_id: true,
        supplier_invoice_number: true,
        automatski_placen: true, razrada_troskova: true, deductible_vat: true,
        carinska_obaveza: true, spediter_id: true,
        total_gross: true
      }
    });
  });

  if (!updatedEntry) {
    redirectKufEntry(kufBook.id, "kuf_konto");
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.racuni.kuf",
    akcija: "update",
    tipEntiteta: "KufEntry",
    entitetId: updatedEntry.id,
    novaVrijednost: updatedEntry
  });

  revalidatePath("/agencija/racuni/kuf");
  revalidatePath("/agencija/racuni/pregled-kuf");
  revalidatePath(`/agencija/racuni/kuf/${kufBook.id}`);
  redirectKufEntry(kufBook.id, "kuf_izmijenjen");
}

type DeleteEntryState = { error?: string; success?: boolean };

export async function deleteKufEntry(_state: DeleteEntryState, formData: FormData) {
  return deleteBookEntry("kuf", formData);
}

export async function deleteKifEntry(_state: DeleteEntryState, formData: FormData) {
  return deleteBookEntry("kif", formData);
}

async function deleteBookEntry(kind: "kif" | "kuf", formData: FormData): Promise<DeleteEntryState> {
  await requireAccountingWrite(kind === "kif" ? "IZLAZNI_RACUNI" : "ULAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { firmaId, poslovnaGodinaId: godinaId } = await readWorkContext();
  const agencijaId = user.agencija_id;
  const id = value(formData, `${kind}_entry_id`);
  const bookId = value(formData, `${kind}_book_id`);
  const reason = value(formData, "reason");
  if (!agencijaId || !firmaId || !godinaId) return { error: "Izaberite firmu i poslovnu godinu." };
  if (!uuidPattern.test(id) || !uuidPattern.test(bookId) || formData.get("confirmed") !== "yes" || !reason || reason.length > 1000) {
    return { error: "Potvrdite brisanje i unesite razlog (do 1000 znakova)." };
  }
  const company = await prisma.firma.findFirst({
    where: { id: firmaId, agencija_id: agencijaId, is_deleted: false, aktivan: true,
      ...(user.rola === "admin_agencije" ? {} : { korisnici: { some: { korisnik_id: user.id, is_deleted: false } } }) },
    select: { id: true }
  });
  if (!company || !await hasPermission(user, { firmaId, modul: invoicePermissionModule(kind), akcija: "delete" })) {
    return { error: "Nemate pravo brisanja računa ove firme." };
  }
  const canDeleteJournal = await hasPermission(user, { firmaId, modul: "nalozi", akcija: "delete" });
  const remove = kind === "kif" ? deleteKifEntryInTransaction : deleteKufEntryInTransaction;
  try {
    await prisma.$transaction(tx => remove(tx, {
      id, bookId, firmaId, agencijaId, godinaId, userId: user.id, reason, canDeleteJournal
    }), { isolationLevel: "Serializable", timeout: 30000 });
  } catch (error) {
    if (error instanceof KifDeletionError || error instanceof KufDeletionError) return { error: error.message };
    if ((error as { code?: string }).code === "P2034") return { error: "Podaci su upravo izmijenjeni. Osvježite stranicu i ponovite provjeru." };
    return { error: "Brisanje nije izvršeno. Osvježite stranicu i provjerite zaključavanje perioda i povezane dokumente." };
  }
  for (const path of [`/agencija/racuni/${kind}`, `/agencija/racuni/${kind}/${bookId}`,
    `/agencija/racuni/pregled-${kind}`, "/agencija/nalozi", "/agencija/pdv", "/agencija/izvjestaji"]) {
    revalidatePath(path, "layout");
  }
  return { success: true };
}

function parsePazarPeriod(formData: FormData) {
  const periodType = value(formData, "pazar_period_type");

  if (periodType === pazarPeriodTypes.daily) {
    const date = parseDate(formData, "pazar_date");

    return date
      ? {
          periodType,
          periodFrom: date,
          periodTo: date
        }
      : null;
  }

  if (periodType === pazarPeriodTypes.range) {
    try { const periodFrom = pazarDate(value(formData, "pazar_from")), periodTo = pazarDate(value(formData, "pazar_to"));
      return periodFrom <= periodTo ? { periodType, periodFrom, periodTo } : null;
    } catch { return null; }
  }

  if (periodType !== pazarPeriodTypes.monthly) {
    return null;
  }

  const monthValue = value(formData, "pazar_month");
  const match = monthValue.match(/^(\d{4})-(\d{2})$/);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);

  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }

  return {
    periodType,
    periodFrom: new Date(Date.UTC(year, month - 1, 1)),
    periodTo: new Date(Date.UTC(year, month, 0))
  };
}

function normalizedPazarCashRegister(formData: FormData) {
  const raw = value(formData, "pazar_cash_register");

  return raw ? raw.replace(/\s+/g, " ").toUpperCase() : null;
}

function parsePazarAmount(value: string) { try { return reportCents(value.trim().replace(",", ".") || "0"); } catch { return null; } }

function parsePazarTaxLines(
  formData: FormData,
  activeRates: Array<{
    id: string;
    sifra: string;
    naziv: string;
    procenat: { toString(): string };
  }>,
  userId: string
) {
  const rateIds = formData.getAll("vat_rate_id").map((entry) => String(entry));
  const bases = formData.getAll("tax_base").map((entry) => String(entry));
  const vatAmounts = formData.getAll("output_vat_amount").map((entry) => String(entry));
  const ratesById = new Map(activeRates.map((rate) => [rate.id, rate]));
  const taxLines: Prisma.KifEntryTaxLineCreateManyKif_entryInput[] = [];
  let baseTotalCents = 0;
  let vatTotalCents = 0;

  for (let index = 0; index < rateIds.length; index += 1) {
    const rate = ratesById.get(rateIds[index]);
    const baseCents = parsePazarAmount(bases[index] ?? "");
    const vatCents = parsePazarAmount(vatAmounts[index] ?? "");

    if (
      !rate ||
      baseCents === null ||
      vatCents === null ||
      (baseCents !== 0 && vatCents !== 0 && Math.sign(baseCents) !== Math.sign(vatCents)) ||
      (Number(rate.procenat.toString()) === 0 && vatCents !== 0)
    ) {
      return null;
    }

    if (baseCents === 0 && vatCents === 0) {
      continue;
    }

    baseTotalCents += baseCents;
    vatTotalCents += vatCents;
    taxLines.push({
      vat_rate_id: rate.id,
      vat_rate_code: rate.sifra,
      vat_rate_name: rate.naziv,
      vat_rate_percent: rate.procenat.toString(),
      tax_base: centsToDecimal(baseCents),
      output_vat_amount: centsToDecimal(vatCents),
      total_with_vat: centsToDecimal(baseCents + vatCents),
      created_by: userId
    });
  }

  return {
    taxLines,
    baseTotalCents,
    vatTotalCents
  };
}

function parsePazarPayments(formData: FormData, totalCents: number) {
  const methods = formData.getAll("pazar_payment_method").map((entry) => String(entry));
  const amounts = formData.getAll("pazar_payment_amount").map((entry) => String(entry));
  const seen = new Set<string>();
  const payments: Array<{
    payment_method: string;
    amountCents: number;
  }> = [];

  for (let index = 0; index < methods.length; index += 1) {
    const method = methods[index];
    const amountCents = parsePazarAmount(amounts[index] ?? "");

    if (
      !isPazarPaymentMethod(method) ||
      seen.has(method) ||
      amountCents === null
    ) {
      return null;
    }

    seen.add(method);

    if (amountCents !== 0) {
      payments.push({
        payment_method: method,
        amountCents
      });
    }
  }

  if (
    payments.length === 0 ||
    payments.reduce((sum, payment) => sum + payment.amountCents, 0) !== totalCents
  ) {
    return null;
  }

  return payments;
}

async function ensurePazarCustomer(
  tx: Prisma.TransactionClient,
  agencijaId: string,
  firmaId: string
) {
  const customerName = "KRAJNJI POTROŠAČI – PAZAR";
  const existing = await tx.komitent.findFirst({
    where: {
      scope: "COMPANY",
      agencija_id: agencijaId,
      firma_id: firmaId,
      naziv: customerName,
      aktivan: true
    },
    select: {
      id: true
    }
  });
  const customer =
    existing ??
    (await tx.komitent.create({
      data: {
        naziv: customerName,
        scope: "COMPANY",
        agencija_id: agencijaId,
        firma_id: firmaId,
        aktivan: true
      },
      select: {
        id: true
      }
    }));

  await tx.firmaKomitent.upsert({
    where: {
      firma_id_komitent_id: {
        firma_id: firmaId,
        komitent_id: customer.id
      }
    },
    create: {
      firma_id: firmaId,
      komitent_id: customer.id,
      tip_komitenta: "kupac",
      aktivan: true
    },
    update: {
      tip_komitenta: "kupac",
      aktivan: true
    }
  });

  return customer;
}

function pazarDocumentNumber(
  periodType: string,
  periodFrom: Date,
  reportNumber: string | null
) {
  if (reportNumber) {
    return reportNumber;
  }

  if (periodType === pazarPeriodTypes.monthly) {
    return `PAZAR ${String(periodFrom.getUTCMonth() + 1).padStart(2, "0")}/${periodFrom.getUTCFullYear()}`;
  }

  return `PAZAR ${String(periodFrom.getUTCDate()).padStart(2, "0")}.${String(
    periodFrom.getUTCMonth() + 1
  ).padStart(2, "0")}.${periodFrom.getUTCFullYear()}`;
}

export async function createKifPazar(formData: FormData) {
  await requireAccountingWrite("IZLAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKif("kif_kontekst");
  }

  const kifBookId = value(formData, "kif_book_id");
  const period = parsePazarPeriod(formData);
  const totalCents = parseMoneyToCents(value(formData, "invoice_total"));
  const reportNumber = nullableValue(formData, "pazar_report_number");
  const cashRegister = normalizedPazarCashRegister(formData);
  const revenueAccountCode = value(formData, "revenue_account_code");
  const note = nullableValue(formData, "note");
  const requestedBusinessUnitId = nullableValue(formData, "poslovna_jedinica_id");
  const importToken = value(formData, "pazar_import_token");

  if (!kifBookId || !period || totalCents === null || totalCents <= 0) {
    redirectKifEntry(kifBookId, "kif_pazar_obavezno");
  }

  const [firma, poslovnaGodina, kifBook, activeRates] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id!,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        godina: true,
        zakljucena: true
      }
    }),
    prisma.kifBook.findFirst({
      where: {
        racun_vrsta: { NOT: [tapeBookType] },
        id: kifBookId,
        agencija_id: user.agencija_id!,
        firma_id: workContext.firmaId,
        poslovna_godina_id: workContext.poslovnaGodinaId,
        status: "OPEN",
        is_deleted: false
      },
      select: {
        id: true,
        mjesec: true,
        kif_date: true,
        racun_vrsta: {
          select: {
            id:true, dokument_tip: true,
            kontiranjePravila: {
              where: {
                aktivno: true
              },
              select: {
                polje_sifra: true,
                konto_izvor: true,
                sifra_konta: true
              }
            }
          }
        }
      }
    }),
    prisma.pdvStopa.findMany({
      where: {
        agencija_id: user.agencija_id!,
        aktivna: true
      },
      orderBy: [
        {
          procenat: "desc"
        },
        {
          redosljed: "asc"
        }
      ],
      select: {
        id: true,
        sifra: true,
        naziv: true,
        procenat: true
      }
    })
  ]);

  if (!firma || !poslovnaGodina || poslovnaGodina.zakljucena || !kifBook) {
    redirectKifEntry(kifBookId, "kif_pazar_greska");
  }
  const businessUnitId = await validBusinessUnitId(requestedBusinessUnitId, user.agencija_id, firma.id);
  if (requestedBusinessUnitId && !businessUnitId) redirectKifEntry(kifBookId, "kif_pazar_greska");

  await requireInvoicePermission(
    user,
    firma.id,
    invoicePostingDocumentTypes.kif,
    "create",
    (message) => redirectKifEntry(kifBookId, message)
  );

  if (
    period.periodFrom.getUTCFullYear() !== poslovnaGodina.godina ||
    period.periodTo.getUTCFullYear() !== poslovnaGodina.godina ||
    period.periodFrom.getUTCMonth() + 1 !== kifBook.mjesec ||
    period.periodTo.getUTCMonth() + 1 !== kifBook.mjesec
  ) {
    redirectKifEntry(kifBook.id, "kif_pazar_mjesec");
  }

  const fields = invoicePostingFields(kifBook.racun_vrsta.dokument_tip, activeRates);
  const ruleByField = new Map(
    ((await effectiveInvoiceType(prisma,firma.id,kifBook.racun_vrsta.id,kifBook.kif_date))?.kontiranjePravila??kifBook.racun_vrsta.kontiranjePravila).map((rule) => [rule.polje_sifra, rule])
  );
  const requiresRevenueAccount = fields
    .filter(
      (field) =>
        field.code.startsWith("OSNOVICA_") || field.code.startsWith("OSLOBODJENO_")
    )
    .some((field) => {
      const rule = ruleByField.get(field.code);
      return (
        (rule?.konto_izvor ?? field.accountSource) ===
        invoicePostingAccountSources.inputExpense
      );
    });

  if (requiresRevenueAccount && !revenueAccountCode) {
    redirectKifEntry(kifBook.id, "kif_konto_obavezan");
  }

  const taxData = parsePazarTaxLines(formData, activeRates, user.id);
  const payments = parsePazarPayments(formData, totalCents);

  if (
    !taxData ||
    taxData.taxLines.length === 0 ||
    taxData.baseTotalCents + taxData.vatTotalCents <= 0
  ) {
    redirectKifEntry(kifBook.id, "kif_pazar_iznosi");
  }

  if (
    Math.abs(taxData.baseTotalCents + taxData.vatTotalCents - totalCents) > 1
  ) {
    redirectKifEntry(kifBook.id, "kif_pazar_ukupno");
  }

  if (!payments) {
    redirectKifEntry(kifBook.id, "kif_pazar_naplata");
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firma.id}::uuid AND agencija_id=${user.agencija_id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodina.id}::uuid AND firma_id=${firma.id}::uuid FOR UPDATE`;
    if (!await tx.poslovnaGodina.count({ where: { id: poslovnaGodina.id, firma_id: firma.id, zakljucena: false } }) ||
        !await tx.firma.count({ where: { id: firma.id, agencija_id: user.agencija_id!, aktivan: true, is_deleted: false } }) ||
        !await tx.kifBook.count({ where: { id: kifBook.id, agencija_id: user.agencija_id!, firma_id: firma.id, poslovna_godina_id: poslovnaGodina.id, status: "OPEN", is_deleted: false } })) return { ok: false as const, reason: "kif_pazar_greska" };
    const locked = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firma.id}::uuid AND ((datum_od<=${period.periodTo}::date AND datum_do>=${period.periodFrom}::date) OR (datum_od<=${kifBook.kif_date}::date AND datum_do>=${kifBook.kif_date}::date)) FOR UPDATE`;
    if (locked.some(p => p.status === "LOCKED")) return { ok: false as const, reason: "kif_pazar_greska" };
    let source: Awaited<ReturnType<typeof checkPazarImportProof>> | null = null;
    if (importToken) { try { source = await checkPazarImportProof(tx, importToken, { agencyId: user.agencija_id!, companyId: firma.id, yearId: poslovnaGodina.id, bookId: kifBook.id, userId: user.id, from: period.periodFrom.toISOString().slice(0,10), to: period.periodTo.toISOString().slice(0,10), cashRegister }); }
      catch { return { ok: false as const, reason: "kif_pazar_uvoz" }; } }
    const overlap = await tx.kifEntry.findFirst({
      where: {
        firma_id: firma.id,
        entry_kind: kifEntryKinds.pazar,
        is_deleted: false,
        pazar_period_from: {
          lte: period.periodTo
        },
        pazar_period_to: {
          gte: period.periodFrom
        },
        ...(cashRegister
          ? {
              OR: [
                {
                  pazar_cash_register: null
                },
                {
                  pazar_cash_register: cashRegister
                }
              ]
            }
          : {})
      },
      select: {
        id: true
      }
    });

    if (overlap) {
      return { ok: false as const, reason: "kif_pazar_preklapanje" };
    }

    let revenueAccount: { id: string } | null = null;
    if (revenueAccountCode) {
      revenueAccount = await postingAccount(tx, firma.id, revenueAccountCode, kifBook.kif_date);
      if (!revenueAccount) {
        return { ok: false as const, reason: "kif_konto" };
      }
    }

    const customer = await ensurePazarCustomer(tx, user.agencija_id!, firma.id);
    const lastEntry = await tx.kifEntry.findFirst({
      where: {
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id
      },
      orderBy: {
        redni_broj: "desc"
      },
      select: {
        redni_broj: true
      }
    });
    const redniBroj = (lastEntry?.redni_broj ?? 0) + 1;
    const internalNumber = `KIF-${poslovnaGodina.godina}-${String(redniBroj).padStart(4, "0")}`;
    const created = await tx.kifEntry.create({
      data: {
        kif_book_id: kifBook.id,
        agencija_id: user.agencija_id!,
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id,
        kupac_id: customer.id,
        poslovna_jedinica_id: businessUnitId,
        redni_broj: redniBroj,
        internal_kif_number: internalNumber,
        customer_invoice_number: pazarDocumentNumber(
          period.periodType,
          period.periodFrom,
          reportNumber
        ),
        entry_kind: kifEntryKinds.pazar,
        pazar_period_type: period.periodType,
        pazar_period_from: period.periodFrom,
        pazar_period_to: period.periodTo,
        pazar_report_number: reportNumber,
        pazar_cash_register: cashRegister,
        pazar_source_provider: source?.provider, pazar_source_device: source?.deviceId, pazar_source_digest: source?.digest,
        invoice_date: period.periodTo,
        vat_transaction_type: vatTransactionTypes.domestic,
        total_base: centsToDecimal(taxData.baseTotalCents),
        total_output_vat: centsToDecimal(taxData.vatTotalCents),
        total_gross: centsToDecimal(totalCents),
        revenue_account_id: revenueAccount?.id,
        oslobodjeno: value(formData,"oslobodjeno")==="on",
        payment_status: "PAID",
        note,
        created_by: user.id,
        updated_by: user.id,
        tax_lines: {
          createMany: {
            data: taxData.taxLines
          }
        },
        pazar_payments: {
          createMany: {
            data: payments.map((payment) => ({
              payment_method: payment.payment_method,
              amount: centsToDecimal(payment.amountCents),
              created_by: user.id,
              updated_by: user.id
            }))
          }
        }
      },
      select: {
        id: true,
        internal_kif_number: true,
        poslovna_jedinica_id: true,
        customer_invoice_number: true,
        total_gross: true
      }
    });

    await auditLogInTransaction(tx, { korisnikId: user.id, agencijaId: user.agencija_id, firmaId: firma.id, modul: "agencija.racuni.kif", akcija: "create_pazar", tipEntiteta: "KifEntry", entitetId: created.id, novaVrijednost: { ...created, period, cashRegister, payments, source: source ? { provider: source.provider, device: source.deviceId, digest: source.digest } : null } });
    return { ok: true as const, created };
  });

  if (!result.ok) {
    redirectKifEntry(kifBook.id, result.reason);
  }

  revalidatePath("/agencija/racuni/kif");
  revalidatePath("/agencija/racuni/pregled-kif");
  revalidatePath(`/agencija/racuni/kif/${kifBook.id}`);
  redirectKifEntry(kifBook.id, "kif_pazar_sacuvan");
}

export async function updateKifPazar(formData: FormData) {
  await requireAccountingWrite("IZLAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKif("kif_kontekst");
  }

  const kifBookId = value(formData, "kif_book_id");
  const entryId = value(formData, "kif_entry_id");
  const period = parsePazarPeriod(formData);
  const totalCents = parseMoneyToCents(value(formData, "invoice_total"));
  const reportNumber = nullableValue(formData, "pazar_report_number");
  const cashRegister = normalizedPazarCashRegister(formData);
  const revenueAccountCode = value(formData, "revenue_account_code");
  const note = nullableValue(formData, "note");
  const businessUnitFieldPresent = formData.has("poslovna_jedinica_id");
  const requestedBusinessUnitId = nullableValue(formData, "poslovna_jedinica_id");

  if (
    !kifBookId ||
    !entryId ||
    !period ||
    totalCents === null ||
    totalCents <= 0
  ) {
    redirectKifEntry(kifBookId, "kif_pazar_obavezno");
  }

  const [firma, poslovnaGodina, kifBook, existingEntry, activeRates] =
    await Promise.all([
      prisma.firma.findFirst({
        where: {
          id: workContext.firmaId,
          agencija_id: user.agencija_id!,
          is_deleted: false,
          aktivan: true,
          ...(user.rola === "admin_agencije"
            ? {}
            : {
                korisnici: {
                  some: {
                    korisnik_id: user.id,
                    is_deleted: false
                  }
                }
              })
        },
        select: {
          id: true
        }
      }),
      prisma.poslovnaGodina.findFirst({
        where: {
          id: workContext.poslovnaGodinaId,
          firma_id: workContext.firmaId
        },
        select: {
          id: true,
          godina: true,
          zakljucena: true
        }
      }),
      prisma.kifBook.findFirst({
        where: {
          racun_vrsta: { NOT: [tapeBookType] },
          id: kifBookId,
          agencija_id: user.agencija_id!,
          firma_id: workContext.firmaId,
          poslovna_godina_id: workContext.poslovnaGodinaId,
          status: "OPEN",
          is_deleted: false
        },
        select: {
          id: true,
          mjesec: true,
          kif_date: true,
          racun_vrsta: {
            select: {
              id:true, dokument_tip: true,
              kontiranjePravila: {
                where: {
                  aktivno: true
                },
                select: {
                  polje_sifra: true,
                  konto_izvor: true,
                  sifra_konta: true
                }
              }
            }
          }
        }
      }),
      prisma.kifEntry.findFirst({
        where: {
          id: entryId,
          kif_book_id: kifBookId,
          agencija_id: user.agencija_id!,
          firma_id: workContext.firmaId,
          poslovna_godina_id: workContext.poslovnaGodinaId,
          entry_kind: kifEntryKinds.pazar,
          posting_status: "UNPOSTED",
          journal_id: null,
          is_deleted: false
        },
        select: {
          id: true,
          source_type: true,
          updated_at: true, total_base: true, total_output_vat: true, total_gross: true,
          pazar_source_provider: true, pazar_source_device: true, pazar_period_from: true, pazar_period_to: true, pazar_cash_register: true,
          poslovna_jedinica_id: true
        }
      }),
      prisma.pdvStopa.findMany({
        where: {
          agencija_id: user.agencija_id!,
          aktivna: true
        },
        orderBy: [
          {
            procenat: "desc"
          },
          {
            redosljed: "asc"
          }
        ],
        select: {
          id: true,
          sifra: true,
          naziv: true,
          procenat: true
        }
      })
    ]);

  if (
    !firma ||
    !poslovnaGodina ||
    poslovnaGodina.zakljucena ||
    !kifBook ||
    !existingEntry ||
    existingEntry.source_type === "POS_KIF_BATCH"
  ) {
    redirectKifEntry(kifBookId, "kif_pazar_greska");
  }
  const businessUnitId = businessUnitFieldPresent
    ? await validBusinessUnitId(requestedBusinessUnitId, user.agencija_id, firma.id)
    : existingEntry.poslovna_jedinica_id;
  if (businessUnitFieldPresent && requestedBusinessUnitId && !businessUnitId) {
    redirectKifEntry(kifBookId, "kif_pazar_greska");
  }

  await requireInvoicePermission(
    user,
    firma.id,
    invoicePostingDocumentTypes.kif,
    "update",
    (message) => redirectKifEntry(kifBookId, message)
  );

  if (
    period.periodFrom.getUTCFullYear() !== poslovnaGodina.godina ||
    period.periodTo.getUTCFullYear() !== poslovnaGodina.godina ||
    period.periodFrom.getUTCMonth() + 1 !== kifBook.mjesec ||
    period.periodTo.getUTCMonth() + 1 !== kifBook.mjesec
  ) {
    redirectKifEntry(kifBook.id, "kif_pazar_mjesec");
  }

  const fields = invoicePostingFields(kifBook.racun_vrsta.dokument_tip, activeRates);
  const ruleByField = new Map(
    ((await effectiveInvoiceType(prisma,firma.id,kifBook.racun_vrsta.id,kifBook.kif_date))?.kontiranjePravila??kifBook.racun_vrsta.kontiranjePravila).map((rule) => [rule.polje_sifra, rule])
  );
  const requiresRevenueAccount = fields
    .filter(
      (field) =>
        field.code.startsWith("OSNOVICA_") || field.code.startsWith("OSLOBODJENO_")
    )
    .some((field) => {
      const rule = ruleByField.get(field.code);
      return (
        (rule?.konto_izvor ?? field.accountSource) ===
        invoicePostingAccountSources.inputExpense
      );
    });

  if (requiresRevenueAccount && !revenueAccountCode) {
    redirectKifEntry(kifBook.id, "kif_konto_obavezan");
  }

  const taxData = parsePazarTaxLines(formData, activeRates, user.id);
  const payments = parsePazarPayments(formData, totalCents);

  if (
    !taxData ||
    taxData.taxLines.length === 0 ||
    taxData.baseTotalCents + taxData.vatTotalCents <= 0
  ) {
    redirectKifEntry(kifBook.id, "kif_pazar_iznosi");
  }

  if (
    Math.abs(taxData.baseTotalCents + taxData.vatTotalCents - totalCents) > 1
  ) {
    redirectKifEntry(kifBook.id, "kif_pazar_ukupno");
  }

  if (!payments) {
    redirectKifEntry(kifBook.id, "kif_pazar_naplata");
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firma.id}::uuid AND agencija_id=${user.agencija_id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodina.id}::uuid AND firma_id=${firma.id}::uuid FOR UPDATE`;
    if (!await tx.poslovnaGodina.count({ where: { id: poslovnaGodina.id, firma_id: firma.id, zakljucena: false } }) ||
        !await tx.kifEntry.count({ where: { id: existingEntry.id, agencija_id: user.agencija_id!, firma_id: firma.id, kif_book_id: kifBook.id, is_deleted: false, posting_status: "UNPOSTED", journal_id: null, updated_at: existingEntry.updated_at } })) return { ok: false as const, reason: "kif_pazar_greska" };
    const locked = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firma.id}::uuid AND ((datum_od<=${period.periodTo}::date AND datum_do>=${period.periodFrom}::date) OR (datum_od<=${kifBook.kif_date}::date AND datum_do>=${kifBook.kif_date}::date)) FOR UPDATE`;
    if (locked.some(p => p.status === "LOCKED")) return { ok: false as const, reason: "kif_pazar_greska" };
    if (existingEntry.pazar_source_provider && (existingEntry.pazar_period_from?.getTime() !== period.periodFrom.getTime() || existingEntry.pazar_period_to?.getTime() !== period.periodTo.getTime() || existingEntry.pazar_cash_register !== cashRegister)) return { ok: false as const, reason: "kif_pazar_uvoz" };
    const overlap = await tx.kifEntry.findFirst({
      where: {
        firma_id: firma.id,
        entry_kind: kifEntryKinds.pazar,
        is_deleted: false,
        id: {
          not: existingEntry.id
        },
        pazar_period_from: {
          lte: period.periodTo
        },
        pazar_period_to: {
          gte: period.periodFrom
        },
        ...(cashRegister
          ? {
              OR: [
                {
                  pazar_cash_register: null
                },
                {
                  pazar_cash_register: cashRegister
                }
              ]
            }
          : {})
      },
      select: {
        id: true
      }
    });

    if (overlap) {
      return { ok: false as const, reason: "kif_pazar_preklapanje" };
    }

    let revenueAccount: { id: string } | null = null;
    if (revenueAccountCode) {
      revenueAccount = await postingAccount(tx, firma.id, revenueAccountCode, kifBook.kif_date);
      if (!revenueAccount) {
        return { ok: false as const, reason: "kif_konto" };
      }
    }

    await tx.kifEntryTaxLine.deleteMany({
      where: {
        kif_entry_id: existingEntry.id
      }
    });
    await tx.kifPazarPayment.deleteMany({
      where: {
        kif_entry_id: existingEntry.id
      }
    });
    const updated = await tx.kifEntry.update({
      where: {
        id: existingEntry.id
      },
      data: {
        poslovna_jedinica_id: businessUnitId,
        customer_invoice_number: pazarDocumentNumber(
          period.periodType,
          period.periodFrom,
          reportNumber
        ),
        pazar_period_type: period.periodType,
        pazar_period_from: period.periodFrom,
        pazar_period_to: period.periodTo,
        pazar_report_number: reportNumber,
        pazar_cash_register: cashRegister,
        invoice_date: period.periodTo,
        total_base: centsToDecimal(taxData.baseTotalCents),
        total_output_vat: centsToDecimal(taxData.vatTotalCents),
        total_gross: centsToDecimal(totalCents),
        revenue_account_id: revenueAccount?.id,
        oslobodjeno: value(formData,"oslobodjeno")==="on",
        note,
        updated_by: user.id,
        tax_lines: {
          createMany: {
            data: taxData.taxLines
          }
        },
        pazar_payments: {
          createMany: {
            data: payments.map((payment) => ({
              payment_method: payment.payment_method,
              amount: centsToDecimal(payment.amountCents),
              created_by: user.id,
              updated_by: user.id
            }))
          }
        }
      },
      select: {
        id: true,
        internal_kif_number: true,
        poslovna_jedinica_id: true,
        customer_invoice_number: true,
        total_gross: true
      }
    });

    await auditLogInTransaction(tx, { korisnikId: user.id, agencijaId: user.agencija_id, firmaId: firma.id, modul: "agencija.racuni.kif", akcija: "update_pazar", tipEntiteta: "KifEntry", entitetId: updated.id, staraVrijednost: existingEntry, novaVrijednost: { ...updated, period, cashRegister, payments } });
    return { ok: true as const, updated };
  });

  if (!result.ok) {
    redirectKifEntry(kifBook.id, result.reason);
  }

  revalidatePath("/agencija/racuni/kif");
  revalidatePath("/agencija/racuni/pregled-kif");
  revalidatePath(`/agencija/racuni/kif/${kifBook.id}`);
  redirectKifEntry(kifBook.id, "kif_pazar_izmijenjen");
}

export async function importFiscalInvoicesToKif(formData: FormData) {
  await requireAccountingWrite("IZLAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKif("kif_kontekst");
  }

  const kifBookId = value(formData, "kif_book_id");
  const invoiceIds = Array.from(
    new Set(
      formData
        .getAll("fiscal_invoice_id")
        .map((item) => String(item).trim())
        .filter(Boolean)
    )
  );

  if (!kifBookId || invoiceIds.length === 0) {
    redirectKifEntry(kifBookId, "kif_fiskalni_izbor");
  }

  const [firma, poslovnaGodina, kifBook] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : { korisnici: { some: { korisnik_id: user.id, is_deleted: false } } })
      },
      select: { id: true }
    }),
    prisma.poslovnaGodina.findFirst({
      where: { id: workContext.poslovnaGodinaId, firma_id: workContext.firmaId },
      select: { id: true, godina: true, zakljucena: true }
    }),
    prisma.kifBook.findFirst({
      where: {
        racun_vrsta: { NOT: [tapeBookType] },
        id: kifBookId,
        agencija_id: user.agencija_id,
        firma_id: workContext.firmaId,
        poslovna_godina_id: workContext.poslovnaGodinaId,
        is_deleted: false
      },
      select: { id: true, mjesec: true, status: true, racun_vrsta: { select: { dokument_tip: true } } }
    })
  ]);

  if (!firma || !poslovnaGodina || poslovnaGodina.zakljucena || !kifBook ||
      kifBook.status !== "OPEN" || kifBook.racun_vrsta.dokument_tip !== invoicePostingDocumentTypes.kif) {
    redirectKifEntry(kifBookId, "kif_fiskalni_greska");
  }

  await requireInvoicePermission(user, firma.id, invoicePostingDocumentTypes.kif, "create",
    (message) => redirectKifEntry(kifBook.id, message));

  const period = await prisma.pdvPeriod.findFirst({
    where: { firma_id: firma.id, poslovna_godina_id: poslovnaGodina.id, mjesec: kifBook.mjesec },
    select: { status: true }
  });
  if (period?.status === "LOCKED") redirectKifEntry(kifBook.id, "kif_fiskalni_period");

  const scope = { agencija_id: user.agencija_id, firma_id: firma.id, poslovna_godina_id: poslovnaGodina.id };
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firma.id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodina.id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM kif_books WHERE id=${kifBook.id}::uuid FOR UPDATE`;
    const currentYear = await tx.poslovnaGodina.findFirst({
      where: { id: poslovnaGodina.id, firma_id: firma.id, zakljucena: false }
    });
    const currentBook = await tx.kifBook.findFirst({
      where: { ...scope, id: kifBook.id, mjesec: kifBook.mjesec, status: "OPEN", is_deleted: false,
        racun_vrsta: { NOT: [tapeBookType], firma_id: firma.id, agencija_id: scope.agencija_id,
        aktivna: true, dokument_tip: invoicePostingDocumentTypes.kif } }
    });
    const periods = await tx.$queryRaw<Array<{status:string}>>`SELECT status FROM pdv_periodi WHERE firma_id=${firma.id}::uuid AND poslovna_godina_id=${poslovnaGodina.id}::uuid AND mjesec=${kifBook.mjesec} FOR UPDATE`;
    if (!currentYear || !currentBook) return { ok: false as const, reason: "kif_fiskalni_greska" };
    if(periods.some(p=>p.status==="LOCKED")) return {ok:false as const,reason:"kif_fiskalni_period"};
    if (await accountingPaused(tx, user.agencija_id!, firma.id)) return { ok: false as const, reason: "kif_fiskalni_pretplata" };
    for (const id of [...invoiceIds].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`outgoing-invoice:${id}`}))`;
    const invoices = await tx.fiskalniIzlazniRacun.findMany({
      where: {
        ...pendingKifInvoices(scope),
        id: { in: invoiceIds }
      },
      include: { poreske_stavke: true },
      orderBy: [{ datum_racuna: "asc" }, { broj_racuna: "asc" }]
    });
    if (invoices.length !== invoiceIds.length) return { ok: false as const, reason: "kif_fiskalni_greska" };

    const journalIds = invoices.flatMap(row => row.nalog_id ? [row.nalog_id] : []);
    if (journalIds.length) {
      const journals = await tx.nalog.findMany({
        where: { ...scope, id: { in: journalIds }, is_deleted: false, status: { in: ["DRAFT", "POSTED"] } },
        select: { id: true, izvorni_dokument_id: true }
      });
      const sources = new Map(journals.map(row => [row.id, row.izvorni_dokument_id]));
      if (invoices.some(row => row.nalog_id && sources.get(row.nalog_id) !== row.id))
        return { ok: false as const, reason: "kif_fiskalni_nalog" };
    }
    const rates = await tx.pdvStopa.findMany({ where: { agencija_id: user.agencija_id!, aktivna: true } });
    const lastEntry = await tx.kifEntry.findFirst({
      where: scope,
      orderBy: { redni_broj: "desc" }, select: { redni_broj: true }
    });
    let nextNumber = (lastEntry?.redni_broj ?? 0) + 1;

    const prepared = [];
    const identifiers = new Set<string>();
    const numbers = new Set<string>();
    for (const invoice of invoices) {
      if (invoice.datum_racuna.getUTCFullYear() !== poslovnaGodina.godina ||
          invoice.datum_racuna.getUTCMonth() + 1 !== kifBook.mjesec || invoice.poreske_stavke.length === 0) {
        return { ok: false as const, reason: "kif_fiskalni_mjesec" };
      }
      const iic = invoice.iic?.trim().toUpperCase() || null;
      const numberKey = [invoice.kupac_id, invoice.datum_racuna.toISOString(), invoice.broj_racuna].join(":");
      if ((iic && identifiers.has(iic)) || numbers.has(numberKey))
        return { ok: false as const, reason: "kif_fiskalni_duplikat" };
      if (iic) identifiers.add(iic);
      numbers.add(numberKey);
      if (!invoice.nalog_id) {
        if (!iic || !invoice.jikr?.trim() || !invoice.fiscal_api_invoice_id || !invoice.broj_racuna.trim() ||
            invoice.broj_racuna !== invoice.official_invoice_number || invoice.datum_racuna < currentYear.datum_od ||
            invoice.datum_racuna > currentYear.datum_do)
          return { ok: false as const, reason: "kif_fiskalni_greska" };
        if (invoice.datum_prometa.getTime() !== invoice.datum_racuna.getTime()) {
          const supplyPeriods = await tx.$queryRaw<{status:string}[]>`SELECT status FROM pdv_periodi
            WHERE firma_id=${firma.id}::uuid AND datum_od<=${invoice.datum_prometa}::date
            AND datum_do>=${invoice.datum_prometa}::date FOR UPDATE`;
          if (supplyPeriods.some(p => p.status === "LOCKED")) return { ok: false as const, reason: "kif_fiskalni_period" };
        }
        if (await officeConflict(tx, invoice, iic))
          return { ok: false as const, reason: "kif_fiskalni_duplikat" };
      }
      const duplicate = await tx.kifEntry.findFirst({
        where: { agencija_id: user.agencija_id!, firma_id: firma.id, is_deleted: false, OR: [
          { source_type: "OUTGOING_INVOICE", source_id: invoice.id },
          ...(iic ? [{ fiscal_iic: { equals: iic, mode: "insensitive" as const } }] : []),
          { kupac_id: invoice.kupac_id, customer_invoice_number: invoice.broj_racuna, invoice_date: invoice.datum_racuna }
        ] },
        select: { id: true }
      });
      if (duplicate) return { ok: false as const, reason: "kif_fiskalni_duplikat" };

      const taxLines = fiscalTaxLines(invoice, rates, user.id);
      if (!taxLines) return { ok: false as const, reason: "kif_fiskalni_pdv" };
      prepared.push({invoice,taxLines,iic});
    }

    // Validate the entire selection before writing any entry.
    for(const {invoice,taxLines,iic} of prepared) {
      await insertFiscalKifEntry(tx, invoice, taxLines, iic, kifBook.id, poslovnaGodina.godina, nextNumber++, user.id);
    }
    return { ok: true as const };
  }, { timeout: 30000 }).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "P2002")
      return { ok: false as const, reason: "kif_fiskalni_duplikat" };
    throw error;
  });

  if (!result.ok) redirectKifEntry(kifBook.id, result.reason);
  revalidatePath(`/agencija/racuni/kif/${kifBook.id}`);
  revalidatePath("/agencija/racuni/pregled-kif");
  revalidatePath("/agencija/robno/izlazne-fakture");
  revalidatePath("/portal/fakture");
  revalidatePath("/agencija");
  redirectKifEntry(kifBook.id, "kif_fiskalni_preuzeti");
}

export async function createKifEntry(formData: FormData) {
  await requireAccountingWrite("IZLAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKif("kif_kontekst");
  }

  const assetId = value(formData,"os_sredstvo_id");
  if(assetId) {
    if(!fixedAssetContextMatches(formData,workContext)) redirectKif("kif_kontekst");
    await requirePermissionForUser(user,{firmaId:workContext.firmaId,modul:"osnovna_sredstva",akcija:"update"});
  }
  const kifBookId = value(formData, "kif_book_id");
  const buyerId = value(formData, "kupac_id");
  const customerInvoiceNumber = normalizeFiscalInvoiceNumber(value(formData, "customer_invoice_number"));
  const invoiceDate = parseDate(formData, "invoice_date");
  const dueDate = parseDate(formData, "due_date");
  const note = nullableValue(formData, "note");
  const requestedBusinessUnitId = nullableValue(formData, "poslovna_jedinica_id");
  const invoiceTotalCents = parseMoneyToCents(value(formData, "invoice_total"));
  const revenueAccountCode = value(formData, "revenue_account_code");
  const submittedVatTransactionType = value(formData, "vat_transaction_type");

  if (
    !buyerId ||
    !kifBookId ||
    !customerInvoiceNumber ||
    !invoiceDate ||
    invoiceTotalCents === null ||
    invoiceTotalCents <= 0
  ) {
    redirectKif(kifBookId ? "kif_obavezno" : "kif_kontekst");
  }

  const [firma, poslovnaGodina, buyer] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        godina: true,
        zakljucena: true
      }
    }),
    prisma.komitent.findFirst({
      where: {
        id: buyerId,
        aktivan: true,
        OR: [
          {
            scope: "GLOBAL"
          },
          {
            scope: "AGENCY",
            agencija_id: user.agencija_id
          },
          {
            scope: "COMPANY",
            firma_id: workContext.firmaId
          }
        ]
      },
      select: {
        id: true,
        naziv: true,
        pib: true,
        is_foreign: true
      }
    })
  ]);

  if (!firma || !poslovnaGodina || poslovnaGodina.zakljucena || !buyer) {
    redirectKifEntry(kifBookId, "kif_greska");
  }
  const businessUnitId = await validBusinessUnitId(
    requestedBusinessUnitId,
    user.agencija_id,
    firma.id
  );
  if (requestedBusinessUnitId && !businessUnitId) redirectKifEntry(kifBookId, "kif_greska");

  await requireInvoicePermission(
    user,
    firma.id,
    invoicePostingDocumentTypes.kif,
    "create",
    (message) => redirectKifEntry(kifBookId, message)
  );

  const vatTransactionType = normalizeVatTransactionType(
    submittedVatTransactionType,
    invoicePostingDocumentTypes.kif,
    buyer.is_foreign
  );

  const kifBook = await prisma.kifBook.findFirst({
    where: {
      id: kifBookId,
      agencija_id: user.agencija_id,
      firma_id: firma.id,
      poslovna_godina_id: poslovnaGodina.id,
      status: "OPEN",
      is_deleted: false
    },
    select: { kif_date: true,
      id: true,
      racun_vrsta_id: true,
      racun_vrsta: {
        select: {
          id:true, dokument_tip: true, sifra: true, sistemska: true,
          kontiranjePravila: {
            where: {
              aktivno: true
            },
            select: {
              polje_sifra: true,
              konto_izvor: true,
              sifra_konta: true
            }
          }
        }
      }
    }
  });

  if (!kifBook) {
    redirectKif("kif_knjiga");
  }

  const tape = isTapeBook(kifBook.racun_vrsta);
  if (tape && assetId) redirectKifEntry(kifBook.id, "kif_greska");
  const duplicateCustomerEntry = await prisma.kifEntry.findFirst({
    where: {
      firma_id: firma.id,
      kupac_id: buyer.id,
      customer_invoice_number: customerInvoiceNumber,
      invoice_date: invoiceDate,
      is_deleted: false
    },
    select: {
      id: true
    }
  });

  if (duplicateCustomerEntry) {
    redirectKifEntry(kifBook.id, "kif_dupli_broj");
  }

  const activeRates = tape ? [] : await prisma.pdvStopa.findMany({
    where: {
      agencija_id: user.agencija_id,
      aktivna: true
    },
    orderBy: [
      {
        procenat: "desc"
      },
      {
        redosljed: "asc"
      }
    ],
    select: {
      id: true,
      sifra: true,
      naziv: true,
      procenat: true
    }
  });

  const fields = invoicePostingFields(kifBook.racun_vrsta.dokument_tip, activeRates);
  const fieldRules = new Map(
    ((await effectiveInvoiceType(prisma,firma.id,kifBook.racun_vrsta.id,kifBook.kif_date))?.kontiranjePravila??kifBook.racun_vrsta.kontiranjePravila).map((rule) => [rule.polje_sifra, rule])
  );
  const baseFields = fields.filter(
    (field) => field.code.startsWith("OSNOVICA_") || field.code.startsWith("OSLOBODJENO_")
  );
  const requiresRevenueAccount = baseFields.some((field) => {
    const rule = fieldRules.get(field.code);

    return (rule?.konto_izvor ?? field.accountSource) === invoicePostingAccountSources.inputExpense;
  });

  if (requiresRevenueAccount && !revenueAccountCode) {
    redirectKifEntry(kifBook.id, "kif_konto_obavezan");
  }

  const taxLineRateIds = tape ? [] : formData.getAll("vat_rate_id").map((entry) => String(entry));
  const taxLineBases = formData.getAll("tax_base").map((entry) => String(entry));
  const taxLineVatAmounts = formData.getAll("output_vat_amount").map((entry) => String(entry));

  const ratesById = new Map(activeRates.map((rate) => [rate.id, rate]));
  const taxLines: Prisma.KifEntryTaxLineCreateManyKif_entryInput[] = [];
  let baseTotalCents = 0;
  let vatTotalCents = 0;

  for (let index = 0; index < taxLineRateIds.length; index += 1) {
    const rate = ratesById.get(taxLineRateIds[index]);
    const baseCents = parseMoneyToCents(taxLineBases[index] ?? "");
    const vatCents = parseMoneyToCents(taxLineVatAmounts[index] ?? "");

    if (!rate || baseCents === null || vatCents === null) {
      redirectKifEntry(kifBook.id, "kif_iznosi");
    }

    if (baseCents === 0 && vatCents === 0) {
      continue;
    }

    baseTotalCents += baseCents;
    vatTotalCents += vatCents;
    taxLines.push({
      vat_rate_id: rate.id,
      vat_rate_code: rate.sifra,
      vat_rate_name: rate.naziv,
      vat_rate_percent: rate.procenat,
      tax_base: centsToDecimal(baseCents),
      output_vat_amount: centsToDecimal(vatCents),
      total_with_vat: centsToDecimal(baseCents + vatCents),
      created_by: user.id
    });
  }

  if (!tape && (taxLines.length === 0 || baseTotalCents + vatTotalCents <= 0)) {
    redirectKifEntry(kifBook.id, "kif_iznosi");
  }

  if (!tape && baseTotalCents + vatTotalCents !== invoiceTotalCents) {
    redirectKifEntry(kifBook.id, "kif_ukupno");
  }

  if (vatTransactionType !== vatTransactionTypes.domestic && vatTotalCents !== 0) {
    redirectKifEntry(kifBook.id, "kif_export_pdv");
  }

  const createdEntry = await prisma.$transaction(async (tx) => {
    const assetScope={agencija_id:user.agencija_id!,firma_id:firma.id,poslovna_godina_id:poslovnaGodina.id};
    await lockEntryBook(tx, "KIF", kifBook.id, assetScope);
    if(assetId) {
      const {asset}=await lockAssetLifecycle(tx,assetScope,assetId,invoiceDate);
      if(asset.status!=="ACTIVE"||!asset.datum_raspolozivosti||asset.datum_raspolozivosti>=invoiceDate)throw new Error("Za prodaju izaberite aktivno sredstvo i datum poslije početka korišćenja.");
      const pending=await tx.kifEntry.findFirst({where:{agencija_id:assetScope.agencija_id,firma_id:assetScope.firma_id,source_type:"FIXED_ASSET_SALE",source_id:assetId,is_deleted:false}});
      if(pending)throw new Error("Prodaja ovog sredstva je već pripremljena u KIF-u.");
    }
    let revenueAccount: { id: string } | null = null;

    if (!tape && revenueAccountCode) {
      revenueAccount = await postingAccount(tx, firma.id, revenueAccountCode, kifBook.kif_date);

      if (!revenueAccount) {
        return null;
      }
    }

    const lastEntry = await tx.kifEntry.findFirst({
      where: {
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id
      },
      orderBy: {
        redni_broj: "desc"
      },
      select: {
        redni_broj: true
      }
    });
    const redniBroj = (lastEntry?.redni_broj ?? 0) + 1;
    const internalNumber = `KIF-${poslovnaGodina.godina}-${String(redniBroj).padStart(4, "0")}`;

    const entry = await tx.kifEntry.create({
      data: {
        ...(assetId?{source_type:"FIXED_ASSET_SALE",source_id:assetId}:{}),
        kif_book_id: kifBook.id,
        agencija_id: user.agencija_id!,
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id,
        kupac_id: buyer.id,
        poslovna_jedinica_id: businessUnitId,
        redni_broj: redniBroj,
        internal_kif_number: internalNumber,
        customer_invoice_number: customerInvoiceNumber,
        invoice_date: invoiceDate,
        due_date: dueDate,
        vat_transaction_type: tape ? vatTransactionTypes.nonTaxable : vatTransactionType,
        is_export: !tape && vatTransactionType === "EXPORT",
        export_declaration_number:
          !tape && vatTransactionType === "EXPORT" ? nullableValue(formData, "export_declaration_number") : null,
        export_declaration_date:
          !tape && vatTransactionType === "EXPORT" ? parseDate(formData, "export_declaration_date") : null,
        total_base: centsToDecimal(baseTotalCents),
        total_output_vat: centsToDecimal(vatTotalCents),
        total_gross: centsToDecimal(invoiceTotalCents),
        revenue_account_id: revenueAccount?.id,
        oslobodjeno: !tape && vatTransactionType === vatTransactionTypes.exempt,
        note,
        created_by: user.id,
        updated_by: user.id,
        tax_lines: tape ? undefined : {
          createMany: {
            data: taxLines
          }
        }
      },
      select: {
        id: true,
        internal_kif_number: true,
        poslovna_jedinica_id: true,
        customer_invoice_number: true,
        total_gross: true
      }
    });
    if(assetId) {
      const change=await tx.osPromjena.create({data:{...assetScope,sredstvo_id:assetId,datum:invoiceDate,vrsta:"SALE",status:"DRAFT",razlog:`Priprema prodaje ${customerInvoiceNumber}`,snapshot:{kif_entry_id:entry.id,sale_price_cents:String(baseTotalCents)},created_by:user.id,updated_by:user.id}});
      await auditLogInTransaction(tx,{korisnikId:user.id,agencijaId:user.agencija_id!,firmaId:firma.id,modul:"osnovna_sredstva",akcija:"prepare_sale",tipEntiteta:"OsPromjena",entitetId:change.id,novaVrijednost:{change,kif_entry_id:entry.id}});
    }
    return entry;
  }).catch(error=>{
    if(assetId)redirect(`/agencija/osnovna-sredstva/${assetId}/prodaja?greska=${encodeURIComponent(error instanceof Error && error.name==="Error"?error.message:"Podaci su izmijenjeni. Osvježite stranicu.")}`);
    throw error;
  });

  if (!createdEntry) {
    redirectKifEntry(kifBook.id, "kif_konto");
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.racuni.kif",
    akcija: "create",
    tipEntiteta: "KifEntry",
    entitetId: createdEntry.id,
    novaVrijednost: createdEntry
  });

  revalidatePath("/agencija/racuni/kif");
  revalidatePath("/agencija/racuni/pregled-kif");
  revalidatePath(`/agencija/racuni/kif/${kifBook.id}`);
  if(assetId) redirect(`/agencija/osnovna-sredstva/${assetId}/prodaja`);
  redirectKifEntry(kifBook.id, "kif_sacuvan");
}

export async function updateKifEntry(formData: FormData) {
  await requireAccountingWrite("IZLAZNI_RACUNI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirectKif("kif_kontekst");
  }

  const kifBookId = value(formData, "kif_book_id");
  const kifEntryId = value(formData, "kif_entry_id");
  const buyerId = value(formData, "kupac_id");
  const customerInvoiceNumber = normalizeFiscalInvoiceNumber(value(formData, "customer_invoice_number"));
  const invoiceDate = parseDate(formData, "invoice_date");
  const dueDate = parseDate(formData, "due_date");
  const note = nullableValue(formData, "note");
  const businessUnitFieldPresent = formData.has("poslovna_jedinica_id");
  const requestedBusinessUnitId = nullableValue(formData, "poslovna_jedinica_id");
  const invoiceTotalCents = parseMoneyToCents(value(formData, "invoice_total"));
  const revenueAccountCode = value(formData, "revenue_account_code");
  const submittedVatTransactionType = value(formData, "vat_transaction_type");

  if (
    !buyerId ||
    !kifBookId ||
    !kifEntryId ||
    !customerInvoiceNumber ||
    !invoiceDate ||
    invoiceTotalCents === null ||
    invoiceTotalCents <= 0
  ) {
    redirectKifEntry(kifBookId, "kif_obavezno");
  }

  const [firma, poslovnaGodina, buyer, existingEntry] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true,
        ...(user.rola === "admin_agencije"
          ? {}
          : {
              korisnici: {
                some: {
                  korisnik_id: user.id,
                  is_deleted: false
                }
              }
            })
      },
      select: {
        id: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        zakljucena: true
      }
    }),
    prisma.komitent.findFirst({
      where: {
        id: buyerId,
        aktivan: true,
        OR: [
          {
            scope: "GLOBAL"
          },
          {
            scope: "AGENCY",
            agencija_id: user.agencija_id
          },
          {
            scope: "COMPANY",
            firma_id: workContext.firmaId
          }
        ]
      },
      select: {
        id: true,
        is_foreign: true
      }
    }),
    prisma.kifEntry.findFirst({
      where: {
        id: kifEntryId,
        kif_book_id: kifBookId,
        agencija_id: user.agencija_id,
        firma_id: workContext.firmaId,
        poslovna_godina_id: workContext.poslovnaGodinaId,
        is_deleted: false
      },
      select: {
        id: true,
        source_type: true,
        posting_status: true,
        journal_id: true,
        poslovna_jedinica_id: true,
        fiskalni_izlazni_racun: { select: { id: true } }
      }
    })
  ]);

  if (
    !firma ||
    !poslovnaGodina ||
    poslovnaGodina.zakljucena ||
    !buyer ||
    !existingEntry ||
    existingEntry.posting_status !== "UNPOSTED" ||
    existingEntry.journal_id ||
    existingEntry.fiskalni_izlazni_racun
  ) {
    redirectKifEntry(kifBookId, "kif_greska");
  }
  const businessUnitId = businessUnitFieldPresent
    ? await validBusinessUnitId(requestedBusinessUnitId, user.agencija_id, firma.id)
    : existingEntry.poslovna_jedinica_id;
  if (businessUnitFieldPresent && requestedBusinessUnitId && !businessUnitId) {
    redirectKifEntry(kifBookId, "kif_greska");
  }

  await requireInvoicePermission(
    user,
    firma.id,
    invoicePostingDocumentTypes.kif,
    "update",
    (message) => redirectKifEntry(kifBookId, message)
  );

  const kifBook = await prisma.kifBook.findFirst({
    where: {
      id: kifBookId,
      agencija_id: user.agencija_id,
      firma_id: firma.id,
      poslovna_godina_id: poslovnaGodina.id,
      status: "OPEN",
      is_deleted: false
    },
    select: { kif_date: true,
      id: true,
      racun_vrsta_id: true,
      racun_vrsta: {
        select: {
          id:true, dokument_tip: true, sifra: true, sistemska: true,
          kontiranjePravila: {
            where: {
              aktivno: true
            },
            select: {
              polje_sifra: true,
              konto_izvor: true,
              sifra_konta: true
            }
          }
        }
      }
    }
  });

  if (!kifBook) {
    redirectKif("kif_knjiga");
  }

  const tape = isTapeBook(kifBook.racun_vrsta);
  const duplicateCustomerEntry = await prisma.kifEntry.findFirst({
    where: {
      firma_id: firma.id,
      kupac_id: buyer.id,
      customer_invoice_number: customerInvoiceNumber,
      invoice_date: invoiceDate,
      is_deleted: false,
      NOT: {
        id: existingEntry.id
      }
    },
    select: {
      id: true
    }
  });

  if (duplicateCustomerEntry) {
    redirectKifEntry(kifBook.id, "kif_dupli_broj");
  }

  const vatTransactionType = normalizeVatTransactionType(
    submittedVatTransactionType,
    invoicePostingDocumentTypes.kif,
    buyer.is_foreign
  );

  const activeRates = tape ? [] : await prisma.pdvStopa.findMany({
    where: {
      agencija_id: user.agencija_id,
      aktivna: true
    },
    orderBy: [
      {
        procenat: "desc"
      },
      {
        redosljed: "asc"
      }
    ],
    select: {
      id: true,
      sifra: true,
      naziv: true,
      procenat: true
    }
  });

  const fields = invoicePostingFields(kifBook.racun_vrsta.dokument_tip, activeRates);
  const fieldRules = new Map(
    ((await effectiveInvoiceType(prisma,firma.id,kifBook.racun_vrsta.id,kifBook.kif_date))?.kontiranjePravila??kifBook.racun_vrsta.kontiranjePravila).map((rule) => [rule.polje_sifra, rule])
  );
  const baseFields = fields.filter(
    (field) => field.code.startsWith("OSNOVICA_") || field.code.startsWith("OSLOBODJENO_")
  );
  const requiresRevenueAccount = baseFields.some((field) => {
    const rule = fieldRules.get(field.code);

    return (rule?.konto_izvor ?? field.accountSource) === invoicePostingAccountSources.inputExpense;
  });

  if (requiresRevenueAccount && !revenueAccountCode) {
    redirectKifEntry(kifBook.id, "kif_konto_obavezan");
  }

  const taxLineRateIds = tape ? [] : formData.getAll("vat_rate_id").map((entry) => String(entry));
  const taxLineBases = formData.getAll("tax_base").map((entry) => String(entry));
  const taxLineVatAmounts = formData.getAll("output_vat_amount").map((entry) => String(entry));

  const ratesById = new Map(activeRates.map((rate) => [rate.id, rate]));
  const taxLines: Prisma.KifEntryTaxLineCreateManyKif_entryInput[] = [];
  let baseTotalCents = 0;
  let vatTotalCents = 0;

  for (let index = 0; index < taxLineRateIds.length; index += 1) {
    const rate = ratesById.get(taxLineRateIds[index]);
    const baseCents = parseMoneyToCents(taxLineBases[index] ?? "");
    const vatCents = parseMoneyToCents(taxLineVatAmounts[index] ?? "");

    if (!rate || baseCents === null || vatCents === null) {
      redirectKifEntry(kifBook.id, "kif_iznosi");
    }

    if (baseCents === 0 && vatCents === 0) {
      continue;
    }

    baseTotalCents += baseCents;
    vatTotalCents += vatCents;
    taxLines.push({
      vat_rate_id: rate.id,
      vat_rate_code: rate.sifra,
      vat_rate_name: rate.naziv,
      vat_rate_percent: rate.procenat,
      tax_base: centsToDecimal(baseCents),
      output_vat_amount: centsToDecimal(vatCents),
      total_with_vat: centsToDecimal(baseCents + vatCents),
      created_by: user.id
    });
  }

  if (!tape && (taxLines.length === 0 || baseTotalCents + vatTotalCents <= 0)) {
    redirectKifEntry(kifBook.id, "kif_iznosi");
  }

  if (!tape && Math.abs(baseTotalCents + vatTotalCents - invoiceTotalCents) > 1) {
    redirectKifEntry(kifBook.id, "kif_ukupno");
  }

  if (vatTransactionType !== vatTransactionTypes.domestic && vatTotalCents !== 0) {
    redirectKifEntry(kifBook.id, "kif_export_pdv");
  }

  const updatedEntry = await prisma.$transaction(async (tx) => {
    await lockEntryBook(tx, "KIF", kifBook.id, { agencija_id: user.agencija_id!, firma_id: firma.id, poslovna_godina_id: poslovnaGodina.id });
    let revenueAccount: { id: string } | null = null;

    if (!tape && revenueAccountCode) {
      revenueAccount = await postingAccount(tx, firma.id, revenueAccountCode, kifBook.kif_date);

      if (!revenueAccount) {
        return null;
      }
    }

    await tx.kifEntryTaxLine.deleteMany({
      where: {
        kif_entry_id: existingEntry.id
      }
    });

    return tx.kifEntry.update({
      where: {
        id: existingEntry.id
      },
      data: {
        kupac_id: buyer.id,
        poslovna_jedinica_id: businessUnitId,
        customer_invoice_number: customerInvoiceNumber,
        invoice_date: invoiceDate,
        due_date: dueDate,
        vat_transaction_type: tape ? vatTransactionTypes.nonTaxable : vatTransactionType,
        is_export: !tape && vatTransactionType === "EXPORT",
        export_declaration_number:
          !tape && vatTransactionType === "EXPORT" ? nullableValue(formData, "export_declaration_number") : null,
        export_declaration_date:
          !tape && vatTransactionType === "EXPORT" ? parseDate(formData, "export_declaration_date") : null,
        total_base: centsToDecimal(baseTotalCents),
        total_output_vat: centsToDecimal(vatTotalCents),
        total_gross: centsToDecimal(invoiceTotalCents),
        revenue_account_id: revenueAccount?.id,
        oslobodjeno: !tape && vatTransactionType === vatTransactionTypes.exempt,
        note,
        updated_by: user.id,
        tax_lines: tape ? undefined : {
          createMany: {
            data: taxLines
          }
        }
      },
      select: {
        id: true,
        internal_kif_number: true,
        poslovna_jedinica_id: true,
        customer_invoice_number: true,
        total_gross: true
      }
    });
  });

  if (!updatedEntry) {
    redirectKifEntry(kifBook.id, "kif_konto");
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.racuni.kif",
    akcija: "update",
    tipEntiteta: "KifEntry",
    entitetId: updatedEntry.id,
    novaVrijednost: updatedEntry
  });

  revalidatePath("/agencija/racuni/kif");
  revalidatePath("/agencija/racuni/pregled-kif");
  revalidatePath(`/agencija/racuni/kif/${kifBook.id}`);
  redirectKifEntry(kifBook.id, "kif_izmijenjen");
}
