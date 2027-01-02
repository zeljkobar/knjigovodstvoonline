"use server";
import { payrollLiabilities, payrollJournalLines } from "@/lib/payroll-liabilities";
import { activeScheme } from "@/lib/posting-schemes";
import { requireLegacyScheme } from "@/lib/legacy-scheme";

import { planIdFor, postingAccount, accountChoice } from "@/lib/chart-period";
import { journalTypeScope } from "@/lib/journal-type-scope";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { employeeSnapshot, payrollBlockingIssuesForLine } from "@/lib/payroll-calculation-input";
import { provisionalPayroll } from "@/lib/payroll-legislation";
import { payrollMunicipality, findMunicipalitySurtax, savedMunicipality } from "@/lib/municipalities";
import { payrollMinimumControls } from "@/lib/payroll-minimum-control";
import { payrollAmounts, savedPayrollAmounts } from "@/lib/payroll-review";
import { payrollLineResultData } from "@/lib/payroll-line-data";
import { assertPayrollJournalAccess, lockPayrollDraft, PayrollJournalError } from "@/lib/payroll-journal";
import { requireAnyRole } from "@/lib/auth";
import { effectivePayrollSettings } from "@/lib/posting-template";
import {createEmploymentTermination,TerminationError} from "@/lib/create-employment-termination";
import {employeeContractFields} from "@/lib/employee-contract-fields";
import {auditLogInTransaction} from "@/lib/audit";

import { byPayrollWorker, appendPayrollTax, payrollTaxHistory, payrollHistoryKey, postedMonthlyPayrollLines } from "@/lib/payroll-monthly-tax";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type PlateObracun, type PlateRadnik } from "@prisma/client";
import { accountOverrideTypes } from "@/lib/account-plan";
import { auditLog } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { formatJournalCode, journalStatuses } from "@/lib/journals";
import {
  calculatePayrollLine,
  calculateSeniorityCoefficient,
  defaultIncomeCodeForPayrollCategory,
  effectiveSeniorityYears,
  isPayrollCategory,
  parseMoneyToCents,
  payrollCategories,
  payrollCategoryLabel,
  payrollCategoryRequiresEmployment,
  payrollStatuses
} from "@/lib/payroll";
import {
  allowedPayrollPeriod,
  calculateAutomaticPayrollHours,
  employeeMonthlyScheduledHours,
  isPayrollPeriodAllowed
} from "@/lib/payroll-hours";
import {
  hasPayrollPostingAggregateConflict,
  payrollPostingAmountCents,
  payrollPostingComponents,
  payrollPostingDefault
} from "@/lib/payroll-posting";
import { getM4Data } from "@/lib/payroll-m4";
import { prisma } from "@/lib/prisma";
import { hasPermission, type PermissionAction } from "@/lib/permissions";
import { getPlateContext } from "./_shared";

function text(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function numberValue(value: FormDataEntryValue | null, fallback = 0) {
  const parsed = Number(text(value));

  return Number.isFinite(parsed) ? parsed : fallback;
}

function decimalValue(value: FormDataEntryValue | null, fallback = 0) {
  const raw = text(value).replace(",", ".");
  const parsed = Number(raw);

  return Number.isFinite(parsed) ? parsed : fallback;
}

function dateValue(value: FormDataEntryValue | null) {
  const raw = text(value);

  if (!raw) {
    return null;
  }

  const parsed = new Date(`${raw}T00:00:00.000Z`);

  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw ? null : parsed;
}

function centsToDecimal(cents: number) {
  return (cents / 100).toFixed(2);
}

function automaticPayrollPeriodAndHours({
  calculation,
  employee,
  periodFrom,
  periodTo
}: {
  calculation: Pick<PlateObracun, "kategorija" | "datum_od" | "datum_do" | "fond_sati">;
  employee: Pick<
    PlateRadnik,
    "datum_pocetka" | "datum_prestanka" | "mjesecni_sati" | "procenat_radnog_vremena"
  >;
  periodFrom?: Date | null;
  periodTo?: Date | null;
}) {
  const allowed = allowedPayrollPeriod({
    calculationFrom: calculation.datum_od,
    calculationTo: calculation.datum_do,
    employmentFrom: payrollCategoryRequiresEmployment(calculation.kategorija)
      ? employee.datum_pocetka
      : null,
    employmentTo: payrollCategoryRequiresEmployment(calculation.kategorija)
      ? employee.datum_prestanka
      : null
  });

  if (!allowed) {
    return null;
  }

  const from = periodFrom ?? dateValue(allowed.from);
  const to = periodTo ?? dateValue(allowed.to);

  if (!from || !to || !isPayrollPeriodAllowed({ from, to, allowed })) {
    return null;
  }

  const monthlyScheduledHours = employeeMonthlyScheduledHours({
    calculationFundHours: calculation.fond_sati,
    employeeMonthlyHours: employee.mjesecni_sati,
    employmentPercentage: Number(employee.procenat_radnog_vremena)
  });

  return {
    from,
    to,
    automaticHours: calculateAutomaticPayrollHours({
      calculationFrom: calculation.datum_od,
      calculationTo: calculation.datum_do,
      periodFrom: from,
      periodTo: to,
      monthlyScheduledHours
    })
  };
}

async function requirePlateActionContext(
  action: PermissionAction,
  returnPath: string
) {
  const context = await getPlateContext(action);

  if (!context.firma || !context.godina || !context.user.agencija_id) {
    redirect(`${returnPath}?poruka=kontekst`);
  }

  if (!context.allowed) {
    redirect(`${returnPath}?poruka=prava`);
  }

  if (context.godina.zakljucena) {
    redirect(`${returnPath}?poruka=godina_zakljucena`);
  }

  return {
    user: context.user,
    agencijaId: context.user.agencija_id,
    firma: context.firma,
    godina: context.godina
  };
}

async function requirePlatePostContext(returnPath: string) {
  const context = await getPlateContext("post");

  if (!context.firma || !context.godina || !context.user.agencija_id) {
    redirect(`${returnPath}?poruka=kontekst`);
  }

  if (!context.allowed) {
    redirect(`${returnPath}?poruka=prava`);
  }

  if (context.godina.zakljucena) {
    redirect(`${returnPath}?poruka=godina_zakljucena`);
  }

  return {
    user: context.user,
    agencijaId: context.user.agencija_id,
    firma: context.firma,
    godina: context.godina
  };
}





async function effectivePayrollPostingSettings(
  tx: Prisma.TransactionClient,
  {
    agencijaId,
    firmaId,
    poslovnaGodinaId,
    category,
    date,
    userId
  }: {
    agencijaId: string;
    firmaId: string;
    poslovnaGodinaId: string;
    category: string;
    date: Date;
    userId: string;
  }
) {
  await tx.$executeRaw(
    Prisma.sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${"plate-kontiranje"}),
        hashtext(${`${firmaId}:${poslovnaGodinaId}:${category}`})
      )
    `
  );

  const include = {
    vrsta_naloga: true,
    pravila: {
      include: {
        duguje_konto: true,
        potrazuje_konto: true
      },
      orderBy: {
        redosljed: "asc" as const
      }
    }
  };
  const inheritedSettings = await effectivePayrollSettings(tx, firmaId, poslovnaGodinaId, category, true,date);
  if (inheritedSettings) return inheritedSettings;
  const existing = await tx.plateKontiranjePodesavanje.findUnique({
    where: {
      firma_id_poslovna_godina_id_kategorija: {
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId,
        kategorija: category
      }
    },
    include
  });

  if (existing) {
    return existing;
  }

  const journalType = await tx.vrstaNaloga.findFirst({
    where: {
      sifra: "PAYROLL",
      aktivan: true,
      ...journalTypeScope(agencijaId, firmaId)
    },
    select: {
      id: true
    }
  });

  if (!journalType) {
    throw new Error("knjizenje_vrsta_naloga");
  }

  const settings = await tx.plateKontiranjePodesavanje.create({
    data: {
      agencija_id: agencijaId,
      firma_id: firmaId,
      poslovna_godina_id: poslovnaGodinaId,
      kategorija: category,
      vrsta_naloga_id: journalType.id,
      opis_naloga: "Obračun {kategorija} za {mjesec}/{godina}",
      created_by: userId,
      updated_by: userId
    },
    select: {
      id: true
    }
  });

  const plan = await planIdFor(tx, poslovnaGodinaId);
  for (const component of payrollPostingComponents) {
    const defaults = payrollPostingDefault(category, component.code);
    const debitAccountId = (await postingAccount(tx, firmaId, defaults.debitCode, plan))?.id ?? null;
    const creditAccountId = (await postingAccount(tx, firmaId, defaults.creditCode, plan))?.id ?? null;

    await tx.plateKontiranjePravilo.create({
      data: {
        podesavanje_id: settings.id,
        komponenta: component.code,
        naziv: component.label,
        grupa: component.group,
        izvorno_polje: component.sourceField,
        duguje_konto_id: debitAccountId,
        potrazuje_konto_id: creditAccountId,
        aktivan: defaults.active,
        redosljed: component.order,
        created_by: userId,
        updated_by: userId
      }
    });
  }

  return tx.plateKontiranjePodesavanje.findUniqueOrThrow({
    where: {
      id: settings.id
    },
    include
  });
}

async function effectiveIncomeType(
  agencijaId: string,
  firmaId: string,
  incomeTypeId?: string | null,
  category: string = payrollCategories.regularWork,
  db: Prisma.TransactionClient = prisma
) {
  if (incomeTypeId) {
    const explicitIncomeType = await db.plateSifraPrimanja.findFirst({
      where: {
        id: incomeTypeId,
        aktivan: true,
        OR: [
          {
            agencija_id: agencijaId,
            firma_id: firmaId
          },
          {
            agencija_id: agencijaId,
            firma_id: null
          },
          {
            agencija_id: null,
            firma_id: null
          }
        ]
      }
    });

    if (explicitIncomeType) {
      return explicitIncomeType;
    }
  }

  const candidates = await db.plateSifraPrimanja.findMany({
    where: {
      sifra: defaultIncomeCodeForPayrollCategory(category),
      kategorija: category,
      aktivan: true,
      OR: [
        {
          agencija_id: agencijaId,
          firma_id: firmaId
        },
        {
          agencija_id: agencijaId,
          firma_id: null
        },
        {
          agencija_id: null,
          firma_id: null
        }
      ]
    },
    orderBy: {
      valid_from: "desc"
    }
  });

  return (
    candidates.find((item) => item.firma_id === firmaId) ??
    candidates.find((item) => item.agencija_id === agencijaId && item.firma_id === null) ??
    candidates.find((item) => item.agencija_id === null && item.firma_id === null) ??
    null
  );
}

function payrollEmployeeEligibilityWhere(
  context: Awaited<ReturnType<typeof requirePlateActionContext>>,
  calculation: Pick<PlateObracun, "kategorija" | "datum_od" | "datum_do">,
  employeeId?: string
): Prisma.PlateRadnikWhereInput {
  return {
    ...(employeeId ? { id: employeeId } : {}),
    agencija_id: context.agencijaId,
    firma_id: context.firma.id,
    aktivan: true,
    ...(payrollCategoryRequiresEmployment(calculation.kategorija)
      ? {
          AND: [
            {
              OR: [
                { datum_pocetka: null },
                { datum_pocetka: { lte: calculation.datum_do } }
              ]
            },
            {
              OR: [
                { datum_prestanka: null },
                { datum_prestanka: { gte: calculation.datum_od } }
              ]
            }
          ]
        }
      : {}),
    is_deleted: false
  };
}

async function effectiveCalculationType(calculationTypeId?: string | null, db: Prisma.TransactionClient = prisma) {
  if (calculationTypeId) {
    return db.plateVrstaObracuna.findFirst({
      where: {
        id: calculationTypeId,
        aktivan: true
      }
    });
  }

  return db.plateVrstaObracuna.findFirst({
    where: {
      sifra: "NET_WITHOUT_SENIORITY",
      aktivan: true
    }
  });
}

export async function savePayrollBasisRule(formData: FormData) {
  await requireAccountingWrite("PLATE");
  await requireRole("admin_agencije");
  const context = await requirePlateActionContext("manage", "/agencija/plate/podesavanja");
  const basisId = text(formData.get("osnova_id"));
  const ruleId = text(formData.get("pravilo_id"));
  const name = text(formData.get("naziv"));
  const validFrom = dateValue(formData.get("valid_from"));
  const validTo = dateValue(formData.get("valid_to"));
  const taxBasePercent = decimalValue(formData.get("osnovica_porez_proc"), 100);
  const taxRatePercent = decimalValue(formData.get("porez_stopa"), 0);

  if (!basisId || !name || !validFrom) {
    redirect("/agencija/plate/podesavanja?sekcija=ioppd&poruka=osnova_nevalidna");
  }

  const existing = await prisma.plateOsnovaObracuna.findUnique({
    where: {
      id: basisId
    },
    include: {
      pravila: {
        where: {
          ...(ruleId ? { id: ruleId } : { aktivan: true })
        },
        include: {
          stope: true
        },
        orderBy: {
          valid_from: "desc"
        },
        take: 1
      }
    }
  });

  if (!existing) {
    redirect("/agencija/plate/podesavanja?sekcija=ioppd&poruka=osnova_ne_postoji");
  }

  const saved = await prisma.$transaction(async (tx) => {
    const basis = await tx.plateOsnovaObracuna.update({
      where: {
        id: basisId
      },
      data: {
        naziv: name,
        opis: text(formData.get("opis")) || null,
        kategorija: text(formData.get("kategorija")) || null,
        m4_kategorija: text(formData.get("m4_kategorija")) || "NE_ULAZI",
        valid_from: validFrom,
        valid_to: validTo,
        aktivan: formData.get("aktivan") === "on",
        updated_by: context.user.id
      }
    });

    const ruleData = {
      valid_from: validFrom,
      valid_to: validTo,
      osnovica_porez_tip: text(formData.get("osnovica_porez_tip")) || null,
      osnovica_porez_proc: new Prisma.Decimal(taxBasePercent),
      porez_rok: text(formData.get("porez_rok")) || null,
      napomena: text(formData.get("napomena")) || null,
      aktivan: formData.get("pravilo_aktivan") === "on",
      updated_by: context.user.id
    };

    const rule =
      ruleId && existing.pravila[0]
        ? await tx.plateOsnovaPravilo.update({
            where: {
              id: ruleId
            },
            data: ruleData
          })
        : await tx.plateOsnovaPravilo.create({
            data: {
              osnova_id: basisId,
              ...ruleData,
              created_by: context.user.id
            }
          });

    const currentTaxRate = existing.pravila[0]?.stope.find((rate) => rate.tip === "POREZ");

    if (taxRatePercent > 0) {
      const taxRateData = {
        tip: "POREZ",
        teret: "POREZ",
        stopa: new Prisma.Decimal(taxRatePercent / 100),
        osnovica_tip: "OSNOVICA_POREZ",
        valid_from: validFrom,
        valid_to: validTo,
        napomena: text(formData.get("porez_napomena")) || null,
        aktivan: true,
        updated_by: context.user.id
      };

      if (currentTaxRate) {
        await tx.plateOsnovaStopa.update({
          where: {
            id: currentTaxRate.id
          },
          data: taxRateData
        });
      } else {
        await tx.plateOsnovaStopa.create({
          data: {
            pravilo_id: rule.id,
            ...taxRateData,
            created_by: context.user.id
          }
        });
      }
    }

    return {
      basis,
      rule
    };
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: "update_basis_rule",
    tipEntiteta: "PlateOsnovaObracuna",
    entitetId: basisId,
    staraVrijednost: existing,
    novaVrijednost: saved
  });

  revalidatePath("/agencija/plate/podesavanja");
  redirect("/agencija/plate/podesavanja?sekcija=ioppd&poruka=osnova_sacuvana");
}

export async function savePayrollPostingSettings(formData: FormData) {
  await requireAccountingWrite("PLATE");
  await requireRole("admin_agencije");
  await requireLegacyScheme();
  const returnPath = "/agencija/plate/podesavanja";
  const context = await requirePlateActionContext("manage", returnPath);
  const category = text(formData.get("kategorija"));
  const journalTypeId = text(formData.get("vrsta_naloga_id"));

  if (!isPayrollCategory(category)) {
    redirect(`${returnPath}?sekcija=knjizenje&poruka=kontiranje_nevalidno`);
  }

  const journalType = journalTypeId
    ? await prisma.vrstaNaloga.findFirst({
        where: {
          id: journalTypeId,
          aktivan: true,
          ...journalTypeScope(context.agencijaId, context.firma.id)
        },
        select: {
          id: true
        }
      })
    : null;

  if (journalTypeId && !journalType) {
    redirect(
      `${returnPath}?sekcija=knjizenje&kategorija=${category}&poruka=kontiranje_nevalidno`
    );
  }

  const previous = await prisma.plateKontiranjePodesavanje.findUnique({
    where: {
      firma_id_poslovna_godina_id_kategorija: {
        firma_id: context.firma.id,
        poslovna_godina_id: context.godina.id,
        kategorija: category
      }
    },
    include: {
      pravila: true
    }
  });

  const saved = await prisma.$transaction(async (tx) => {
    const settings = await tx.plateKontiranjePodesavanje.upsert({
      where: {
        firma_id_poslovna_godina_id_kategorija: {
          firma_id: context.firma.id,
          poslovna_godina_id: context.godina.id,
          kategorija: category
        }
      },
      update: {
        vrsta_naloga_id: journalType?.id ?? null,
        opis_naloga:
          text(formData.get("opis_naloga")) ||
          "Obračun {kategorija} za {mjesec}/{godina}",
        updated_by: context.user.id
      },
      create: {
        agencija_id: context.agencijaId,
        firma_id: context.firma.id,
        poslovna_godina_id: context.godina.id,
        kategorija: category,
        vrsta_naloga_id: journalType?.id ?? null,
        opis_naloga:
          text(formData.get("opis_naloga")) ||
          "Obračun {kategorija} za {mjesec}/{godina}",
        created_by: context.user.id,
        updated_by: context.user.id
      }
    });

    const plan = await planIdFor(tx, context.godina.id);
    for (const component of payrollPostingComponents) {
      const debitAccountId = await accountChoice(
        tx,
        context.firma.id,
        text(formData.get(`duguje_${component.code}`)), plan
      );
      const creditAccountId = await accountChoice(
        tx,
        context.firma.id,
        text(formData.get(`potrazuje_${component.code}`)), plan
      );

      await tx.plateKontiranjePravilo.upsert({
        where: {
          podesavanje_id_komponenta: {
            podesavanje_id: settings.id,
            komponenta: component.code
          }
        },
        update: {
          naziv: component.label,
          grupa: component.group,
          izvorno_polje: component.sourceField,
          duguje_konto_id: debitAccountId,
          potrazuje_konto_id: creditAccountId,
          aktivan: formData.get(`aktivan_${component.code}`) === "on",
          redosljed: component.order,
          updated_by: context.user.id
        },
        create: {
          podesavanje_id: settings.id,
          komponenta: component.code,
          naziv: component.label,
          grupa: component.group,
          izvorno_polje: component.sourceField,
          duguje_konto_id: debitAccountId,
          potrazuje_konto_id: creditAccountId,
          aktivan: formData.get(`aktivan_${component.code}`) === "on",
          redosljed: component.order,
          created_by: context.user.id,
          updated_by: context.user.id
        }
      });
    }

    return tx.plateKontiranjePodesavanje.findUnique({
      where: {
        id: settings.id
      },
      include: {
        pravila: true
      }
    });
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: "save_posting_settings",
    tipEntiteta: "PlateKontiranjePodesavanje",
    entitetId: saved?.id,
    staraVrijednost: previous,
    novaVrijednost: saved
  });

  revalidatePath(returnPath);
  redirect(
    `${returnPath}?sekcija=knjizenje&kategorija=${category}&poruka=kontiranje_sacuvano`
  );
}

export async function savePayrollDisabilityContribution(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const path = "/agencija/plate/obracun";
  const context = await requirePlateActionContext("update", path);
  const id = text(formData.get("obracun_id"));
  const journalId = text(formData.get("nalog_id")) || null;
  if (!/^[0-9a-f-]{36}$/i.test(id) || (journalId && !/^[0-9a-f-]{36}$/i.test(journalId)))
    redirect(path + "?poruka=obracun_ne_postoji");
  const dest = path + "?obracun=" + id + "&poruka=";
  const amount = text(formData.get("invalidi"));
  if (!/^\d{1,8}([,.]\d{1,2})?$/.test(amount)) redirect(dest + "invalidi_iznos");
  const [whole, fraction = ""] = amount.split(/[.,]/);
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents > 2147483647) redirect(dest + "invalidi_iznos");
  const scope = { agencija_id: context.agencijaId, firma_id: context.firma.id, poslovna_godina_id: context.godina.id };
  if (journalId) await requireAccountingWrite("NALOZI");
  try {
    await prisma.$transaction(async tx => {
      if (journalId) await assertPayrollJournalAccess(tx, { userId: context.user.id, agencyId: scope.agencija_id }, scope.firma_id);
      if (!await hasPermission(context.user, { firmaId: scope.firma_id, modul: "plate", akcija: "update" }, tx))
        throw new PayrollJournalError("prava");
      const { calculation, journal } = await lockPayrollDraft(tx, scope, id, journalId, text(formData.get("verzija_obracuna")));
      if (calculation.kategorija !== payrollCategories.regularWork ||
          !await activeScheme(tx, scope.firma_id, calculation.datum_obracuna)) throw new PayrollJournalError("invalidi_sema");
      if (cents && await tx.plateObracun.findFirst({ where: {
        agencija_id: scope.agencija_id, firma_id: scope.firma_id, godina: calculation.godina, mjesec: calculation.mjesec,
        is_deleted: false, id: { not: id }, invalidi_cent: { gt: 0 }
      }, select: { id: true } })) throw new PayrollJournalError("invalidi_duplo");
      if (calculation.invalidi_cent === cents) return;
      await tx.plateObracun.update({ where: { id }, data: { invalidi_cent: cents, updated_by: context.user.id } });
      if (journal) await tx.nalog.update({ where: { id: journal.id }, data: {
        source_sync_status: "PAYROLL_REVIEW", updated_by: context.user.id
      } });
      await auditLogInTransaction(tx, {
        korisnikId: context.user.id, agencijaId: scope.agencija_id, firmaId: scope.firma_id, modul: "plate",
        akcija: "save_disability_contribution", tipEntiteta: "PlateObracun", entitetId: id,
        staraVrijednost: { invalidi_cent: calculation.invalidi_cent }, novaVrijednost: { invalidi_cent: cents }
      });
    });
  } catch (error) {
    if (error instanceof PayrollJournalError) redirect(dest + error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") redirect(dest + "invalidi_duplo");
    throw error;
  }
  revalidatePath(path, "layout");
  if (journalId) revalidatePath("/agencija/nalozi/" + journalId);
  redirect(dest + "invalidi_sacuvano");
}

export async function postPayrollCalculation(formData: FormData) {
  await requireAccountingWrite("PLATE", "NALOZI");
  const returnPath = "/agencija/plate/obracun";
  const calculationId = text(formData.get("obracun_id"));
  const requestedJournalId = text(formData.get("nalog_id"));
  let context: Awaited<ReturnType<typeof requirePlatePostContext>>;
  if (requestedJournalId && (!/^[0-9a-f-]{36}$/i.test(requestedJournalId) || !/^[0-9a-f-]{36}$/i.test(calculationId))) redirect("/agencija/nalozi?poruka=nalog_greska");
  if (requestedJournalId) {
    const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
    const journal = user.agencija_id ? await prisma.nalog.findFirst({ where: { id: requestedJournalId, agencija_id: user.agencija_id, source_type: "PAYROLL", source_module: "PLATE", izvorni_dokument_id: calculationId, is_deleted: false } }) : null;
    const firm = journal ? await prisma.firma.findFirst({ where: { id: journal.firma_id, agencija_id: user.agencija_id!, aktivan: true, is_deleted: false } }) : null;
    const year = journal ? await prisma.poslovnaGodina.findFirst({ where: { id: journal.poslovna_godina_id, firma_id: journal.firma_id } }) : null;
    if (!journal || !firm || !year) redirect("/agencija/nalozi?poruka=nalog_greska");
    context = { user, agencijaId: user.agencija_id!, firma: firm, godina: year };
  } else context = await requirePlatePostContext(returnPath);
  const destination = (message: string) => requestedJournalId
    ? `/agencija/nalozi/${requestedJournalId}?poruka=${message}`
    : `${returnPath}?obracun=${calculationId}&poruka=${message}`;

  if (!calculationId) {
    redirect(`${returnPath}?poruka=obracun_obavezan`);
  }

  let result: {
    journal: {
      id: string;
      broj: number;
      sifra: string | null;
    };
    calculation: {
      id: string;
      broj: number;
      kategorija: string;
      status: string;
    };
    debitTotalCents: number;
    creditTotalCents: number;
  };

  try {
    result = await prisma.$transaction(async (tx) => {
      await assertPayrollJournalAccess(tx, { userId: context.user.id, agencyId: context.agencijaId }, context.firma.id, requestedJournalId ? "post" : undefined);
      const years = await tx.$queryRaw<Array<{ zakljucena: boolean }>>(
        Prisma.sql`SELECT zakljucena FROM poslovne_godine WHERE id = ${context.godina.id}::uuid AND firma_id = ${context.firma.id}::uuid FOR UPDATE`
      );
      if (!years.length || years[0].zakljucena) throw new Error("godina_zakljucena");
      const locked = await tx.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`
          SELECT "id"
          FROM "plate_obracuni"
          WHERE "id" = ${calculationId}::uuid
            AND "agencija_id" = ${context.agencijaId}::uuid
            AND "firma_id" = ${context.firma.id}::uuid
            AND "poslovna_godina_id" = ${context.godina.id}::uuid
            AND "is_deleted" = false
          FOR UPDATE
        `
      );

      if (locked.length === 0) {
        throw new Error("obracun_ne_postoji");
      }

      const calculation = await tx.plateObracun.findUnique({
        where: {
          id: calculationId
        },
        include: {
          stavke: true,
          radnici: { select: { radnik_id: true } },
          nalog: {
            select: {
              id: true, is_deleted: true, status: true, source_sync_status: true, agencija_id: true, firma_id: true,
              poslovna_godina_id: true, source_type: true, source_module: true,
              izvorni_dokument_id: true, broj: true, sifra: true, vrsta_naloga_id: true
            }
          }
        }
      });

      if (!calculation || !isPayrollCategory(calculation.kategorija)) {
        throw new Error("obracun_ne_postoji");
      }

      if (requestedJournalId && calculation.nalog_id !== requestedJournalId) throw new Error("knjizenje_greska");
      if (
        calculation.locked_at ||
        calculation.status === payrollStatuses.posted ||
        calculation.status === payrollStatuses.locked ||
        (calculation.nalog && !calculation.nalog.is_deleted && calculation.nalog.status !== "DRAFT")
      ) {
        throw new Error("obracun_vec_proknjizen");
      }

      if (
        ![payrollStatuses.calculated, payrollStatuses.reviewed].includes(
          calculation.status as never
        )
      ) {
        throw new Error("obracun_nije_obradjen");
      }

      const reusableJournal = calculation.nalog && !calculation.nalog.is_deleted ? calculation.nalog : null;
      if ((reusableJournal?.source_sync_status === "PAYROLL_REVIEW" || formData.has("verzija_obracuna")) &&
          text(formData.get("verzija_obracuna")) !== calculation.updated_at.toISOString()) {
        throw new Error("obracun_pregled");
      }
      if (reusableJournal) {
        await tx.$queryRaw`SELECT id FROM nalozi WHERE id=${reusableJournal.id}::uuid FOR UPDATE`;
        if (reusableJournal.source_type !== "PAYROLL" || reusableJournal.source_module !== "PLATE" || reusableJournal.agencija_id !== context.agencijaId || reusableJournal.firma_id !== context.firma.id || reusableJournal.poslovna_godina_id !== context.godina.id || reusableJournal.izvorni_dokument_id !== calculation.id) throw new Error("knjizenje_greska");
      }
      const periods = await tx.$queryRaw<Array<{status:string}>>`SELECT status FROM pdv_periodi WHERE firma_id=${context.firma.id}::uuid AND datum_od<=${calculation.datum_obracuna}::date AND datum_do>=${calculation.datum_obracuna}::date FOR UPDATE`;
      if (periods.some(p => p.status === "LOCKED")) throw new Error("pdv_period_zakljucan");
      const monthlyHistory = byPayrollWorker(await postedMonthlyPayrollLines(tx, calculation));
      // EPA 1278 was returned on 24 December. Allow previews but no final posting of provisional rules.
      const location = await payrollMunicipality(tx, calculation);
      const currentRate = await findMunicipalitySurtax(location, new Date(Date.UTC(calculation.godina, calculation.mjesec - 1, 1)), tx);
      const minimumControls = await payrollMinimumControls(calculation, tx, true);
      if (minimumControls.some(control => control.result.issues.length)) throw new Error("minimalac_provjera");
      if (provisionalPayroll(calculation.godina, calculation.stavke)) throw new Error("euro_nepotvrdjen");
      for (const control of minimumControls) await tx.plateObracunRadnik.update({where:{id:control.workerId},data:{minimalac_kontrola:JSON.parse(JSON.stringify(control.result))}});
      for (const line of calculation.stavke) {
        const details = line.detalji as Record<string, unknown> | null;
        if (details?.payrollVersion !== 2) throw new Error("obracun_stara_verzija");
        if ((details.monthlyProgressiveTax || line.porez_cent > 0) &&
            (!currentRate || savedMunicipality(details) !== currentRate.opstina ||
              Number(currentRate.stopa) !== Number(line.stopa_prireza))) throw new Error("prirez_nedostaje");
        if (details?.monthlyHistoryKey !== payrollHistoryKey(monthlyHistory.get(line.radnik_id) ?? [], line.radnik_id)) {
          throw new Error("obracun_porez_promijenjen");
        }
      }

      if (calculation.stavke.length === 0) {
        throw new Error("knjizenje_nema_iznosa");
      }

      const settings = await effectivePayrollPostingSettings(tx, {
        agencijaId: context.agencijaId,
        firmaId: context.firma.id,
        poslovnaGodinaId: context.godina.id,
        category: calculation.kategorija,
        date: calculation.datum_obracuna,
        userId: context.user.id
      });
      const managed = "managed" in settings && settings.managed === true;
      if (!managed && (calculation.invalidi_cent || calculation.zbirni_virmani)) throw new Error("knjizenje_virmani");
      const journalType = settings.vrsta_naloga;
      const journalTypeAllowed =
        journalType?.aktivan &&
        await tx.vrstaNaloga.findFirst({
          where: { id: journalType.id, ...journalTypeScope(context.agencijaId, context.firma.id) },
          select: { id: true }
        });

      if (!journalType || !journalTypeAllowed || (reusableJournal && reusableJournal.vrsta_naloga_id !== journalType.id)) {
        throw new Error("knjizenje_vrsta_naloga");
      }

      const activeRules = settings.pravila.filter((rule) => rule.aktivan);

      if (activeRules.length === 0) {
        throw new Error("knjizenje_pravila");
      }

      const amountByComponent = new Map(
        activeRules.map((rule) => [
          rule.komponenta,
          payrollPostingAmountCents(rule.komponenta, calculation.stavke, calculation.invalidi_cent)
        ])
      );
      const activeComponentCodes = new Set(activeRules.map((rule) => rule.komponenta));

      if (
        hasPayrollPostingAggregateConflict(activeComponentCodes, amountByComponent,
          calculation.stavke.every(line => !line.prirez_cent ||
            (line.detalji as { employerSurtax?: boolean } | null)?.employerSurtax === true))
      ) {
        throw new Error("knjizenje_duple_komponente");
      }

      const grouped: Parameters<typeof payrollJournalLines>[0] = [];
      let postingLines: Array<{
        kontoId: string;
        direction: "D" | "P";
        amountCents: number;
        description: string;
      }> = [];

      for (const rule of activeRules) {
        const amountCents = amountByComponent.get(rule.komponenta) ?? 0;

        if (amountCents <= 0) {
          continue;
        }

        const debitAccount = rule.duguje_konto;
        const creditAccount = rule.potrazuje_konto;
        const accountInvalid = [debitAccount, creditAccount].some(
          (account) =>
            !account ||
            account.firma_id !== context.firma.id ||
            !account.aktivan ||
            account.override_type === accountOverrideTypes.deactivated ||
            (account.tip_konta !== "analiticko" || account.sifra.trim().length < 4) ||
            account.analitika_obavezna
        );

        if (
          accountInvalid ||
          !debitAccount ||
          !creditAccount ||
          debitAccount.id === creditAccount.id
        ) {
          throw new Error("knjizenje_konta");
        }

        if (managed) {
          if (!debitAccount.sifra.startsWith("5") || !creditAccount.sifra.startsWith("4") ||
              debitAccount.koristi_radnu_jedinicu || creditAccount.koristi_radnu_jedinicu) throw new Error("knjizenje_konta");
          grouped.push({ component: rule.komponenta, amount: amountCents, debit: debitAccount.id, credit: creditAccount.id, label: rule.naziv });
          continue;
        }
        postingLines.push(
          {
            kontoId: debitAccount.id,
            direction: "D",
            amountCents,
            description: rule.naziv
          },
          {
            kontoId: creditAccount.id,
            direction: "P",
            amountCents,
            description: rule.naziv
          }
        );
      }

      if (managed) {
        const workers = new Set(calculation.radnici.map(r => r.radnik_id));
        if (workers.size !== calculation.radnici.length || calculation.stavke.some(l => !workers.has(l.radnik_id)))
          throw new Error("knjizenje_virmani");
        postingLines = payrollJournalLines(grouped, payrollLiabilities(calculation.stavke, calculation.invalidi_cent));
      }
      const debitTotalCents = postingLines.reduce(
        (total, line) =>
          total + (line.direction === "D" ? line.amountCents : 0),
        0
      );
      const creditTotalCents = postingLines.reduce(
        (total, line) =>
          total + (line.direction === "P" ? line.amountCents : 0),
        0
      );

      if (debitTotalCents === 0 || debitTotalCents !== creditTotalCents) {
        throw new Error("knjizenje_nebalansirano");
      }

      await tx.$executeRaw(
        Prisma.sql`
          SELECT pg_advisory_xact_lock(
            hashtext(${"plate-nalog"}),
            hashtext(${`${context.firma.id}:${context.godina.id}:${journalType.id}`})
          )
        `
      );

      const lastJournal = await tx.nalog.findFirst({
        where: {
          firma_id: context.firma.id,
          poslovna_godina_id: context.godina.id,
          vrsta_naloga_id: journalType.id
        },
        orderBy: {
          broj: "desc"
        },
        select: {
          broj: true
        }
      });
      const journalNumber = reusableJournal?.broj ?? (lastJournal?.broj ?? 0) + 1;
      const journalCode = reusableJournal?.sifra ?? formatJournalCode(
        journalType.prefiks,
        context.godina.godina,
        journalNumber
      );
      const journalDescription = settings.opis_naloga
        .replaceAll("{kategorija}", payrollCategoryLabel(calculation.kategorija))
        .replaceAll("{mjesec}", String(calculation.mjesec).padStart(2, "0"))
        .replaceAll("{godina}", String(calculation.godina));
      const postedAt = new Date();
      const journal = reusableJournal ? await tx.nalog.update({
        where: { id: reusableJournal.id },
        data: { datum: calculation.datum_obracuna, datum_knjizenja: calculation.datum_obracuna, opis: journalDescription, poslovna_jedinica_id: calculation.poslovna_jedinica_id, updated_by: context.user.id, source_sync_status: "SYNCED" },
        select: { id: true, broj: true, sifra: true }
      }) : await tx.nalog.create({
        data: {
          agencija_id: context.agencijaId,
          firma_id: context.firma.id,
          poslovna_godina_id: context.godina.id,
          poslovna_jedinica_id: calculation.poslovna_jedinica_id,
          vrsta_naloga_id: journalType.id,
          broj: journalNumber,
          sifra: journalCode,
          datum: calculation.datum_obracuna,
          datum_knjizenja: calculation.datum_obracuna,
          opis: journalDescription,
          status: journalStatuses.draft,
          source_type: "PAYROLL",
          source_module: "PLATE",
          source_sync_status: "SYNCED",
          izvorni_dokument_id: calculation.id,
          kreirao_korisnik_id: context.user.id,
          created_by: context.user.id,
          updated_by: context.user.id,
          proknjizen_at: postedAt,
          proknjizen_by: context.user.id
        },
        select: {
          id: true,
          broj: true,
          sifra: true
        }
      });

      if (reusableJournal) await tx.stavkaNaloga.deleteMany({ where: { nalog_id: reusableJournal.id } });
      for (let index = 0; index < postingLines.length; index += 1) {
        const line = postingLines[index]!;

        await tx.stavkaNaloga.create({
          data: {
            nalog_id: journal.id,
            konto_id: line.kontoId,
            poslovna_jedinica_id: calculation.poslovna_jedinica_id,
            duguje:
              line.direction === "D" ? centsToDecimal(line.amountCents) : "0.00",
            potrazuje:
              line.direction === "P" ? centsToDecimal(line.amountCents) : "0.00",
            opis: `${line.description} — ${calculation.mjesec}/${calculation.godina}`,
            broj_dokumenta: `OBR-${calculation.broj}/${calculation.godina}`,
            datum_dokumenta: calculation.datum_obracuna,
            datum_valute: calculation.datum_isplate,
            redni_broj: index + 1,
            created_by: context.user.id,
            updated_by: context.user.id
          }
        });
      }

      await tx.nalog.update({ where: { id: journal.id }, data: { status: "POSTED", proknjizen_at: postedAt, proknjizen_by: context.user.id, updated_by: context.user.id } });
      const postedCalculation = await tx.plateObracun.update({
        where: {
          id: calculation.id
        },
        data: {
          status: payrollStatuses.posted,
          nalog_id: journal.id,
          zbirni_virmani: managed,
          posted_at: postedAt,
          posted_by: context.user.id,
          updated_by: context.user.id
        },
        select: {
          id: true,
          broj: true,
          kategorija: true,
          status: true
        }
      });

      await auditLogInTransaction(tx, {
        korisnikId: context.user.id,
        agencijaId: context.agencijaId,
        firmaId: context.firma.id,
        modul: "plate",
        akcija: "post_payroll",
        tipEntiteta: "PlateObracun",
        entitetId: postedCalculation.id,
        novaVrijednost: {
          obracun: postedCalculation,
          minimumControls,
          nalog: journal,
          dugujeCent: debitTotalCents,
          potrazujeCent: creditTotalCents
        }
      });
      return {
        journal,
        calculation: postedCalculation,
        debitTotalCents,
        creditTotalCents
      };
    });
  } catch (error) {
    const knownMessages = new Set([
      "godina_zakljucena", "prava", "pdv_period_zakljucan",
      "obracun_stara_verzija", "obracun_pregled", "obracun_porez_promijenjen", "prirez_nedostaje", "euro_nepotvrdjen",
      "minimalac_provjera",
      "obracun_ne_postoji",
      "obracun_vec_proknjizen",
      "obracun_nije_obradjen",
      "knjizenje_nema_iznosa",
      "knjizenje_vrsta_naloga",
      "knjizenje_pravila",
      "knjizenje_duple_komponente",
      "knjizenje_konta",
      "knjizenje_nebalansirano", "knjizenje_virmani"
    ]);
    const message =
      error instanceof Error && knownMessages.has(error.message)
        ? error.message
        : "knjizenje_greska";

    redirect(destination(message));
  }

  revalidatePath(returnPath);
  revalidatePath("/agencija/nalozi");
  revalidatePath(`/agencija/nalozi/${result.journal.id}`);
  revalidatePath("/agencija/izvjestaji");
  redirect(destination(requestedJournalId ? "nalog_proknjizen" : "obracun_proknjizen"));
}

export async function saveM4MonthlyPayment(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const context = await requirePlateActionContext("update", "/agencija/plate/obrasci/m4");
  const month = numberValue(formData.get("mjesec"));
  const paymentMode = text(formData.get("nacin"));
  let moneyFields = {
    porez_cent: parseMoneyToCents(formData.get("porez")),
    zaposleni_pio_cent: parseMoneyToCents(formData.get("zaposleni_pio")),
    zaposleni_zdravstvo_cent: parseMoneyToCents(formData.get("zaposleni_zdravstvo")),
    zaposleni_nezaposleni_cent: parseMoneyToCents(formData.get("zaposleni_nezaposleni")),
    poslodavac_pio_cent: parseMoneyToCents(formData.get("poslodavac_pio")),
    poslodavac_zdravstvo_cent: parseMoneyToCents(formData.get("poslodavac_zdravstvo")),
    poslodavac_nezaposleni_cent: parseMoneyToCents(formData.get("poslodavac_nezaposleni")),
    fond_rada_cent: parseMoneyToCents(formData.get("fond_rada")),
    invalidi_cent: parseMoneyToCents(formData.get("invalidi"))
  };

  if (month < 1 || month > 12) {
    redirect("/agencija/plate/obrasci/m4?poruka=m4_uplata_nevalidna");
  }

  if (paymentMode === "u_cijelosti") {
    const { report } = await getM4Data({
      agencijaId: context.agencijaId,
      firmaId: context.firma.id,
      poslovnaGodinaId: context.godina.id,
      godina: context.godina.godina
    });
    const calculatedMonth = report.months[month - 1];

    if (!calculatedMonth || calculatedMonth.ukupnoObracunatoCent <= 0) {
      redirect(`/agencija/plate/obrasci/m4?poruka=m4_uplata_nema_obracuna&mjesec=${month}`);
    }

    moneyFields = {
      porez_cent: calculatedMonth.porezCent,
      zaposleni_pio_cent: calculatedMonth.zaposleniPioCent,
      zaposleni_zdravstvo_cent: calculatedMonth.zaposleniZdravstvoCent,
      zaposleni_nezaposleni_cent: calculatedMonth.zaposleniNezaposleniCent,
      poslodavac_pio_cent: calculatedMonth.poslodavacPioCent,
      poslodavac_zdravstvo_cent: calculatedMonth.poslodavacZdravstvoCent,
      poslodavac_nezaposleni_cent: calculatedMonth.poslodavacNezaposleniCent,
      fond_rada_cent: calculatedMonth.fondRadaCent,
      invalidi_cent: calculatedMonth.invalidiCent
    };
  }

  if (Object.values(moneyFields).some((value) => value === null || value < 0)) {
    redirect("/agencija/plate/obrasci/m4?poruka=m4_uplata_nevalidna");
  }

  const values = moneyFields as Record<keyof typeof moneyFields, number>;
  const unique = {
    firma_id_poslovna_godina_id_mjesec: {
      firma_id: context.firma.id,
      poslovna_godina_id: context.godina.id,
      mjesec: month
    }
  };
  const previous = await prisma.plateM4MjesecnaUplata.findUnique({ where: unique });
  const sharedData = {
    ...values,
    datum_uplate: dateValue(formData.get("datum_uplate")),
    referenca: text(formData.get("referenca")) || null,
    potvrdjena: paymentMode === "u_cijelosti" || formData.get("potvrdjena") === "on",
    updated_by: context.user.id
  };
  const saved = await prisma.plateM4MjesecnaUplata.upsert({
    where: unique,
    create: {
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      poslovna_godina_id: context.godina.id,
      mjesec: month,
      ...sharedData,
      created_by: context.user.id
    },
    update: sharedData
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: paymentMode === "u_cijelosti" ? "confirm_m4_full_payment" : "save_m4_payment",
    tipEntiteta: "PlateM4MjesecnaUplata",
    entitetId: saved.id,
    staraVrijednost: previous,
    novaVrijednost: saved
  });

  revalidatePath("/agencija/plate/obrasci/m4");
  revalidatePath("/stampa/plate/m4");
  const message = paymentMode === "u_cijelosti" ? "m4_uplata_puna_sacuvana" : "m4_uplata_sacuvana";
  redirect(`/agencija/plate/obrasci/m4?poruka=${message}&mjesec=${month}`);
}

export async function createPayrollEmployee(formData: FormData) {
  await requireAccountingWrite("PLATE");
   return savePayrollEmployee(formData,false); }
export async function updatePayrollEmployee(formData: FormData) {
  await requireAccountingWrite("PLATE");
   return savePayrollEmployee(formData,true); }
async function savePayrollEmployee(formData:FormData,editing:boolean) {
 const context=await requirePlateActionContext(editing?"update":"create","/agencija/plate");
 const ime=text(formData.get("ime")),prezime=text(formData.get("prezime"));
 if(text(formData.get("firma_id"))!==context.firma.id||text(formData.get("godina_id"))!==context.godina.id)redirect("/agencija/plate?poruka=kontekst");
 try {
 const invalid = await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${context.godina.id}::uuid FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM firme WHERE id=${context.firma.id}::uuid FOR UPDATE`;
  const year=await tx.poslovnaGodina.findFirst({where:{id:context.godina.id,firma_id:context.firma.id,zakljucena:false}});
  const firm=await tx.firma.findFirst({where:{id:context.firma.id,agencija_id:context.agencijaId,is_deleted:false,aktivan:true,...(context.user.rola==="admin_agencije"?{}:{korisnici:{some:{korisnik_id:context.user.id,is_deleted:false}}})}});
  if(!year||!firm)throw new Error("EMPLOYEE_FIELDS");
  const id=text(formData.get("radnik_id"));
  if(editing&&!/^[0-9a-f-]{36}$/i.test(id))throw new Error("EMPLOYEE_FIELDS");
  if(editing)await tx.$queryRaw`SELECT id FROM plate_radnici WHERE id=${id}::uuid FOR UPDATE`;
  const previous=editing?await tx.plateRadnik.findFirst({where:{id,agencija_id:context.agencijaId,firma_id:context.firma.id,is_deleted:false}}):null;
  if(editing&&(!previous||text(formData.get("verzija"))!==previous.updated_at.toISOString()))throw new Error("EMPLOYEE_FIELDS");
  const codeId=text(formData.get("podrazumijevana_sifra_id"));
  const typeId=text(formData.get("podrazumijevana_vrsta_id"));
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const candidate = !codeId || uuid.test(codeId)
    ? await effectiveIncomeType(context.agencijaId,context.firma.id,codeId,payrollCategories.regularWork,tx) : null;
  const income = codeId && candidate?.id !== codeId ? null : candidate;
  const selected = typeId || income?.vrsta_obracuna_id;
  const pay = selected && uuid.test(selected)
    ? await tx.plateVrstaObracuna.findFirst({where:{id:selected,aktivan:true}}) : null;
  const validated=await employeeContractFields(formData,context.agencijaId,tx,previous,income,pay);
  if (!validated.data) return {
    errors: validated.errors,
    jobId: context.user.rola==="admin_agencije" ? validated.jobId : undefined
  };
  const data={ime,prezime,
      ime_roditelja: text(formData.get("ime_roditelja")) || null,
      jmbg: text(formData.get("jmbg")) || null,
      licni_broj_osiguranika: text(formData.get("licni_broj_osiguranika")) || null,
      m4_oznaka_staza: text(formData.get("m4_oznaka_staza")) || "01",
      opstina: text(formData.get("opstina")) || null,
      poreska_opstina: text(formData.get("poreska_opstina")) || null,
      tekuci_racun: text(formData.get("tekuci_racun")) || null,
      datum_pocetka: dateValue(formData.get("datum_pocetka")),
      koristi_minuli_rad: formData.get("koristi_minuli_rad") === "on",
      minuli_rad_godina: numberValue(formData.get("minuli_rad_godina")),
      koeficijent_minuli_rad: decimalValue(formData.get("koeficijent_minuli_rad")),
      koeficijent_slozenosti: decimalValue(formData.get("koeficijent_slozenosti")) || null,
      podrazumijevana_sifra_id: text(formData.get("podrazumijevana_sifra_id")) || null,
      podrazumijevana_vrsta_id: text(formData.get("podrazumijevana_vrsta_id")) || null,
      ...validated.data,updated_by:context.user.id};
  const employee=previous?await tx.plateRadnik.update({where:{id:previous.id},data:{...data,datum_prestanka:dateValue(formData.get("datum_prestanka")),aktivan:formData.get("aktivan")==="on",zaposlen:formData.get("zaposlen")==="on"}}):await tx.plateRadnik.create({data:{...data,agencija_id:context.agencijaId,firma_id:context.firma.id,created_by:context.user.id}});
  await auditLogInTransaction(tx,{korisnikId:context.user.id,agencijaId:context.agencijaId,firmaId:context.firma.id,modul:"plate",akcija:editing?"update_employee":"create_employee",tipEntiteta:"PlateRadnik",entitetId:employee.id,staraVrijednost:previous,novaVrijednost:employee});
  return null;
 });
 if(invalid) return invalid;
 }catch(e){
   if(e instanceof Error && e.message==="EMPLOYEE_FIELDS") return {
     errors:{form:"Podaci zaposlenog, firme ili godine su promijenjeni. Osvježite stranicu prije čuvanja."}
   };
   throw e;
 }
 revalidatePath("/agencija/plate");
 redirect(`/agencija/plate?poruka=${editing?"radnik_izmijenjen":"radnik_dodat"}`);
}

export async function deactivatePayrollEmployee(formData: FormData) {
  await requireAccountingWrite("PLATE");
  let id: string;
  try { id=await createEmploymentTermination(formData); }
  catch(error) {
    if(error instanceof TerminationError)redirect(`/agencija/plate?tab=aktivni&poruka=${error.message}`);
    throw error;
  }
  revalidatePath("/agencija/plate");
  redirect(`/agencija/plate?tab=neaktivni&poruka=radnik_odjavljen&otkaz=${id}`);
}

export async function reactivatePayrollEmployee(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const context = await requirePlateActionContext("update", "/agencija/plate");
  const employeeId = text(formData.get("radnik_id"));

  if (!employeeId) {
    redirect("/agencija/plate?tab=neaktivni&poruka=radnik_nevalidan");
  }

  const previous = await prisma.plateRadnik.findFirst({
    where: {
      id: employeeId,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      is_deleted: false
    }
  });

  if (!previous) {
    redirect("/agencija/plate?tab=neaktivni&poruka=radnik_nevalidan");
  }

  const updated = await prisma.plateRadnik.update({
    where: {
      id: previous.id
    },
    data: {
      aktivan: true,
      zaposlen: true,
      datum_prestanka: null,
      razlog_prestanka: null,
      updated_by: context.user.id
    },
    select: {
      id: true,
      ime: true,
      prezime: true,
      aktivan: true,
      zaposlen: true
    }
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: "reactivate_employee",
    tipEntiteta: "PlateRadnik",
    entitetId: updated.id,
    staraVrijednost: previous,
    novaVrijednost: updated
  });

  revalidatePath("/agencija/plate");
  redirect("/agencija/plate?tab=aktivni&poruka=radnik_reaktiviran");
}

export async function createPayrollCalculation(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const context = await requirePlateActionContext("create", "/agencija/plate/obracun");
  const category = text(formData.get("kategorija")) || payrollCategories.regularWork;
  const month = numberValue(formData.get("mjesec"));
  const year = numberValue(formData.get("godina"), context.godina.godina);
  const datumOd = dateValue(formData.get("datum_od"));
  const datumDo = dateValue(formData.get("datum_do"));
  const datumObracuna = dateValue(formData.get("datum_obracuna"));
  const datumIsplate = dateValue(formData.get("datum_isplate"));
  const fondSati = numberValue(formData.get("fond_sati"), 176);
  const requestedBusinessUnitId = text(formData.get("poslovna_jedinica_id")) || null;

  if (!isPayrollCategory(category) || month < 1 || month > 12 || !datumOd || !datumDo || !datumObracuna || fondSati <= 0) {
    redirect("/agencija/plate/obracun?poruka=obracun_nevalidan");
  }

  if (year !== context.godina.godina || datumOd > datumDo ||
      datumOd.getUTCFullYear() !== year || datumDo.getUTCFullYear() !== year ||
      datumOd.getUTCMonth() + 1 !== month || datumDo.getUTCMonth() + 1 !== month ||
      datumObracuna < context.godina.datum_od || datumObracuna > context.godina.datum_do) {
    redirect("/agencija/plate/obracun?poruka=obracun_nevalidan");
  }

  const businessUnit = requestedBusinessUnitId
    ? await prisma.poslovnaJedinica.findFirst({
        where: {
          id: requestedBusinessUnitId,
          agencija_id: context.agencijaId,
          firma_id: context.firma.id,
          aktivna: true,
          is_deleted: false
        },
        select: { id: true }
      })
    : null;
  if (requestedBusinessUnitId && !businessUnit) {
    redirect("/agencija/plate/obracun?poruka=obracun_nevalidan");
  }

  const last = await prisma.plateObracun.findFirst({
    where: {
      firma_id: context.firma.id,
      poslovna_godina_id: context.godina.id,
      kategorija: category
    },
    orderBy: {
      broj: "desc"
    },
    select: {
      broj: true
    }
  });
  const calculation = await prisma.plateObracun.create({
    data: {
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      poslovna_godina_id: context.godina.id,
      poslovna_jedinica_id: businessUnit?.id ?? null,
      kategorija: category,
      broj: (last?.broj ?? 0) + 1,
      oznaka: payrollCategoryLabel(category),
      godina: year,
      mjesec: month,
      datum_od: datumOd,
      datum_do: datumDo,
      datum_obracuna: datumObracuna,
      datum_isplate: datumIsplate,
      fond_sati: fondSati,
      koristi_minuli_rad: true,
      napomena: text(formData.get("napomena")) || null,
      created_by: context.user.id,
      updated_by: context.user.id
    },
    select: {
      id: true,
      broj: true,
      godina: true,
      mjesec: true
    }
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: "create_calculation",
    tipEntiteta: "PlateObracun",
    entitetId: calculation.id,
    novaVrijednost: calculation
  });

  revalidatePath("/agencija/plate/obracun");
  redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=obracun_dodat`);
}

export async function deletePayrollCalculation(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const calculationId = text(formData.get("obracun_id"));
  const context = await requirePlateActionContext("delete", "/agencija/plate/obracun");

  if (!calculationId) {
    redirect("/agencija/plate/obracun?poruka=obracun_obavezan");
  }

  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(calculationId)) redirect("/agencija/plate/obracun?poruka=obracun_ne_postoji");
  const journalId = text(formData.get("nalog_id")) || null;
  if (journalId) {
    await requireAccountingWrite("NALOZI");
    if (formData.get("potvrda") !== "da") redirect("/agencija/plate/obracun?poruka=obracun_potvrda");
  }
  const scope = { agencija_id: context.agencijaId, firma_id: context.firma.id, poslovna_godina_id: context.godina.id };
  try {
    await prisma.$transaction(async tx => {
      if (journalId) {
        await assertPayrollJournalAccess(tx, {userId: context.user.id, agencyId: context.agencijaId}, scope.firma_id);
        if (!await hasPermission(context.user, {firmaId: scope.firma_id, modul: "nalozi", akcija: "delete"}, tx)) {
          throw new PayrollJournalError("prava");
        }
      }
      const { calculation, journal } = await lockPayrollDraft(tx, scope, calculationId, journalId, text(formData.get("verzija_obracuna")));
      const deleted = {
        is_deleted: true, deleted_at: new Date(), deleted_by: context.user.id,
        delete_reason: "Obračun obrisan iz modula plata", updated_by: context.user.id
      };
      if (journal) {
        await tx.nalog.update({where: {id: journal.id}, data: {...deleted, status: journalStatuses.deleted}});
      }
      await tx.plateObracun.update({where: {id: calculation.id}, data: {...deleted, status: payrollStatuses.deleted}});
      await auditLogInTransaction(tx, {
        korisnikId: context.user.id, agencijaId: context.agencijaId, firmaId: context.firma.id,
        modul: "plate", akcija: "delete_calculation", tipEntiteta: "PlateObracun", entitetId: calculation.id,
        staraVrijednost: {calculation, journal},
        novaVrijednost: {is_deleted: true, status: payrollStatuses.deleted, journalId, journalStatus: journal ? journalStatuses.deleted : null}
      });
    });
  } catch (error) {
    if (error instanceof PayrollJournalError) redirect(`/agencija/plate/obracun?obracun=${encodeURIComponent(calculationId)}&poruka=${error.message}`);
    throw error;
  }
  if (journalId) {
    revalidatePath("/agencija/nalozi");
    revalidatePath(`/agencija/nalozi/${journalId}`);
  }
  revalidatePath("/agencija/plate/obracun");
  redirect("/agencija/plate/obracun?poruka=obracun_obrisan");
}

async function getEditableCalculation(calculationId: string, context: Awaited<ReturnType<typeof requirePlateActionContext>>, allowLinked = false) {
  const calculation = await prisma.plateObracun.findFirst({
    where: {
      id: calculationId,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      poslovna_godina_id: context.godina.id,
      is_deleted: false
    }
  });

  if (!calculation || calculation.locked_at || (!allowLinked && calculation.nalog_id) || [payrollStatuses.posted, payrollStatuses.locked].includes(calculation.status as never)) {
    return null;
  }

  return calculation;
}

async function createCalculationWorkerWithDefaultLine({
  tx,
  calculation,
  employee,
  context,
  redniBroj
}: {
  tx: Prisma.TransactionClient;
  calculation: PlateObracun;
  employee: PlateRadnik | null;
  context: Awaited<ReturnType<typeof requirePlateActionContext>>;
  redniBroj: number;
}) {
  if (!employee) {
    return null;
  }

  const incomeType = await effectiveIncomeType(
    context.agencijaId,
    context.firma.id,
    employee.podrazumijevana_sifra_id,
    calculation.kategorija
  );
  const calculationType = await effectiveCalculationType(
    calculation.kategorija === payrollCategories.regularWork
      ? employee.podrazumijevana_vrsta_id ?? incomeType?.vrsta_obracuna_id
      : incomeType?.vrsta_obracuna_id
  );

  if (!incomeType || !calculationType) {
    return null;
  }

  const seniorityYears = effectiveSeniorityYears({
    manualYears: employee.minuli_rad_godina,
    startDate: employee.datum_pocetka,
    referenceDate: calculation.datum_do
  });
  const periodAndHours = automaticPayrollPeriodAndHours({ calculation, employee });

  if (!periodAndHours) {
    return null;
  }

  const employeeHours = periodAndHours.automaticHours;
  const calculationEmployee = await tx.plateObracunRadnik.upsert({
    where: {
      obracun_id_radnik_id: {
        obracun_id: calculation.id,
        radnik_id: employee.id
      }
    },
    update: {
      snapshot: employeeSnapshot(employee),
      minuli_rad_godina: seniorityYears,
      minuli_rad_mjeseci: employee.minuli_rad_mjeseci,
      minuli_rad_dana: employee.minuli_rad_dana,
      fond_sati: calculation.fond_sati,
      ukupno_sati: employeeHours,
      status: payrollStatuses.draft,
      updated_by: context.user.id
    },
    create: {
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      obracun_id: calculation.id,
      radnik_id: employee.id,
      snapshot: employeeSnapshot(employee),
      minuli_rad_godina: seniorityYears,
      minuli_rad_mjeseci: employee.minuli_rad_mjeseci,
      minuli_rad_dana: employee.minuli_rad_dana,
      fond_sati: calculation.fond_sati,
      ukupno_sati: employeeHours,
      status: payrollStatuses.draft,
      created_by: context.user.id,
      updated_by: context.user.id
    }
  });
  const seniorityCoefficient = employee.koristi_minuli_rad
    ? calculateSeniorityCoefficient(seniorityYears)
    : 0;

  const line = await tx.plateObracunStavka.create({
    data: {
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      obracun_id: calculation.id,
      radnik_id: employee.id,
      obracun_radnik_id: calculationEmployee.id,
      redni_broj: redniBroj,
      sifra_primanja_id: incomeType.id,
      ioppd_sifra_id: incomeType.ioppd_sifra_id,
      vrsta_obracuna_id: calculationType.id,
      sifra_primanja: incomeType.sifra,
      naziv_primanja: incomeType.naziv,
      datum_od: periodAndHours.from,
      datum_do: periodAndHours.to,
      fond_sati: calculation.fond_sati,
      ukupno_sati: employeeHours,
      procenat: 100,
      input_neto_cent: employee.neto_iznos_cent,
      input_bruto_cent: employee.bruto_iznos_cent,
      fiksni_dio_cent: employee.fiksni_dio_cent,
      koeficijent_slozenosti: employee.koeficijent_slozenosti,
      koeficijent_minuli_rad: seniorityCoefficient,
      koristi_minuli_rad: employee.koristi_minuli_rad,
      status: payrollStatuses.draft,
      created_by: context.user.id,
      updated_by: context.user.id
    }
  });

  return {
    calculationEmployee,
    line
  };
}

async function preparePayrollLines(calculationId: string, context: Awaited<ReturnType<typeof requirePlateActionContext>>, allowLinked = false) {
  const calculation = await getEditableCalculation(calculationId, context, allowLinked);

  if (!calculation) {
    return null;
  }

  const existingLines = await prisma.plateObracunStavka.count({
    where: {
      obracun_id: calculation.id,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id
    }
  });

  if (existingLines > 0 || calculation.nalog_id) {
    return {
      calculation,
      lineCount: existingLines
    };
  }

  const employees = await prisma.plateRadnik.findMany({
    where: payrollEmployeeEligibilityWhere(context, calculation),
    orderBy: [
      {
        prezime: "asc"
      },
      {
        ime: "asc"
      }
    ]
  });

  if (employees.length === 0) {
    return {
      calculation,
      lineCount: 0
    };
  }

  const prepared = await prisma.$transaction(async (tx) => {
    let count = 0;

    for (const employee of employees) {
      const created = await createCalculationWorkerWithDefaultLine({
        tx,
        calculation,
        employee,
        context,
        redniBroj: count + 1
      });

      if (created) {
        count += 1;
      }
    }

    const updated = await tx.plateObracun.update({
      where: {id: calculation.id},
      data: {status: payrollStatuses.draft, updated_by: context.user.id}
    });

    return {calculation: updated, lineCount: count};
  });

  return prepared;
}

export async function preparePayrollCalculation(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const calculationId = text(formData.get("obracun_id"));
  const context = await requirePlateActionContext("update", "/agencija/plate/obracun");

  if (!calculationId) {
    redirect("/agencija/plate/obracun?poruka=obracun_obavezan");
  }

  const prepared = await preparePayrollLines(calculationId, context);

  if (!prepared?.calculation) {
    redirect("/agencija/plate/obracun?poruka=obracun_zakljucan");
  }

  if (prepared.lineCount === 0) {
    redirect(`/agencija/plate/obracun?obracun=${prepared.calculation.id}&poruka=radnici_prazno`);
  }

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: "prepare_payroll",
    tipEntiteta: "PlateObracun",
    entitetId: prepared.calculation.id,
    novaVrijednost: {
      lines: prepared.lineCount
    }
  });

  revalidatePath("/agencija/plate/obracun");
  redirect(`/agencija/plate/obracun?obracun=${prepared.calculation.id}&poruka=obracun_pripremljen`);
}

export async function addPayrollWorkerToCalculation(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const calculationId = text(formData.get("obracun_id"));
  const employeeId = text(formData.get("radnik_id"));
  const context = await requirePlateActionContext("create", "/agencija/plate/obracun");

  if (!calculationId || !employeeId) {
    redirect(`/agencija/plate/obracun?obracun=${calculationId}&poruka=radnik_nevalidan`);
  }

  const calculation = await getEditableCalculation(calculationId, context);

  if (!calculation) {
    redirect("/agencija/plate/obracun?poruka=obracun_zakljucan");
  }

  const [employee, existingWorker, lastLine] = await Promise.all([
    prisma.plateRadnik.findFirst({
      where: payrollEmployeeEligibilityWhere(context, calculation, employeeId)
    }),
    prisma.plateObracunRadnik.findFirst({
      where: {
        obracun_id: calculation.id,
        radnik_id: employeeId,
        agencija_id: context.agencijaId,
        firma_id: context.firma.id
      }
    }),
    prisma.plateObracunStavka.findFirst({
      where: {
        obracun_id: calculation.id,
        agencija_id: context.agencijaId,
        firma_id: context.firma.id
      },
      orderBy: {
        redni_broj: "desc"
      },
      select: {
        redni_broj: true
      }
    })
  ]);

  if (!employee) {
    redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=radnik_nevalidan`);
  }

  if (existingWorker) {
    redirect(`/agencija/plate/obracun?obracun=${calculation.id}&radnik=${employee.id}&poruka=radnik_vec_u_obracunu`);
  }

  const created = await prisma.$transaction(async (tx) => {
    const worker = await createCalculationWorkerWithDefaultLine({
      tx,
      calculation,
      employee,
      context,
      redniBroj: (lastLine?.redni_broj ?? 0) + 1
    });

    await tx.plateObracun.update({
      where: {
        id: calculation.id
      },
      data: {
        status: payrollStatuses.draft,
        calculated_at: null,
        calculated_by: null,
        updated_by: context.user.id
      }
    });

    return worker;
  });

  if (!created) {
    redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=radnik_nevalidan`);
  }

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: "add_payroll_worker",
    tipEntiteta: "PlateObracunRadnik",
    entitetId: created.calculationEmployee.id,
    novaVrijednost: {
      obracunId: calculation.id,
      radnikId: employee.id,
      stavkaId: created.line.id
    }
  });

  revalidatePath("/agencija/plate/obracun");
  redirect(`/agencija/plate/obracun?obracun=${calculation.id}&radnik=${employee.id}&poruka=radnik_dodat_u_obracun`);
}

export async function removePayrollWorkerFromCalculation(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const calculationId = text(formData.get("obracun_id"));
  const employeeId = text(formData.get("radnik_id"));
  const context = await requirePlateActionContext("delete", "/agencija/plate/obracun");

  if (!calculationId || !employeeId) {
    redirect(`/agencija/plate/obracun?obracun=${calculationId}&poruka=radnik_nevalidan`);
  }

  const calculation = await getEditableCalculation(calculationId, context);

  if (!calculation) {
    redirect("/agencija/plate/obracun?poruka=obracun_zakljucan");
  }

  const worker = await prisma.plateObracunRadnik.findFirst({
    where: {
      obracun_id: calculation.id,
      radnik_id: employeeId,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id
    }
  });

  if (!worker) {
    redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=radnik_nevalidan`);
  }

  const deleted = await prisma.$transaction(async (tx) => {
    const deletedLines = await tx.plateObracunStavka.deleteMany({
      where: {
        obracun_id: calculation.id,
        radnik_id: employeeId,
        agencija_id: context.agencijaId,
        firma_id: context.firma.id
      }
    });
    await tx.plateObracunRadnik.delete({
      where: {
        id: worker.id
      }
    });
    await tx.plateObracun.update({
      where: {
        id: calculation.id
      },
      data: {
        status: payrollStatuses.draft,
        calculated_at: null,
        calculated_by: null,
        updated_by: context.user.id
      }
    });

    return deletedLines.count;
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: "remove_payroll_worker",
    tipEntiteta: "PlateObracunRadnik",
    entitetId: worker.id,
    staraVrijednost: worker,
    novaVrijednost: {
      obracunId: calculation.id,
      radnikId: employeeId,
      deletedLines: deleted
    }
  });

  revalidatePath("/agencija/plate/obracun");
  redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=radnik_izbacen_iz_obracuna`);
}

export async function updatePayrollCalculationLine(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const lineId = text(formData.get("stavka_id"));
  const calculationId = text(formData.get("obracun_id"));
  const context = await requirePlateActionContext("update", "/agencija/plate/obracun");
  const neto = parseMoneyToCents(formData.get("input_neto"));
  const bruto = parseMoneyToCents(formData.get("input_bruto"));
  const fiksniDio = parseMoneyToCents(formData.get("fiksni_dio"));
  const hours = numberValue(formData.get("ukupno_sati"));
  const periodFrom = dateValue(formData.get("datum_od"));
  const periodTo = dateValue(formData.get("datum_do"));
  const calculationType = await effectiveCalculationType(text(formData.get("vrsta_obracuna_id")));

  if (
    !lineId ||
    !calculationId ||
    neto === null ||
    bruto === null ||
    fiksniDio === null ||
    !Number.isInteger(hours) ||
    hours < 0 ||
    !periodFrom ||
    !periodTo
  ) {
    redirect(`/agencija/plate/obracun?obracun=${calculationId}&poruka=stavka_nevalidna`);
  }

  const calculation = await getEditableCalculation(calculationId, context);
  const incomeType = calculation
    ? await effectiveIncomeType(
        context.agencijaId,
        context.firma.id,
        text(formData.get("sifra_primanja_id")),
        calculation.kategorija
      )
    : null;

  if (!calculation || !incomeType || !calculationType) {
    redirect("/agencija/plate/obracun?poruka=obracun_zakljucan");
  }

  const line = await prisma.plateObracunStavka.findFirst({
    where: {
      id: lineId,
      obracun_id: calculation.id,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id
    }
  });

  if (!line) {
    redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=stavka_nevalidna`);
  }

  const calculationWorker = await prisma.plateObracunRadnik.findFirst({
    where: {
      obracun_id: calculation.id,
      radnik_id: line.radnik_id,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id
    }
  });
  const employee = await prisma.plateRadnik.findFirst({
    where: {
      id: line.radnik_id,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      is_deleted: false
    }
  });
  const periodAndHours = employee
    ? automaticPayrollPeriodAndHours({
        calculation,
        employee,
        periodFrom,
        periodTo
      })
    : null;

  if (!employee || !periodAndHours) {
    redirect(
      `/agencija/plate/obracun?obracun=${calculation.id}&radnik=${line.radnik_id}&poruka=period_nevalidan`
    );
  }
  const seniorityYears = effectiveSeniorityYears({
    manualYears: calculationWorker?.minuli_rad_godina || employee?.minuli_rad_godina || 0,
    startDate: employee?.datum_pocetka,
    referenceDate: calculation.datum_do
  });
  const usesSeniority = formData.get("koristi_minuli_rad") === "on";
  const seniorityCoefficient = usesSeniority ? calculateSeniorityCoefficient(seniorityYears) : 0;

  await prisma.$transaction([
    prisma.plateObracunStavka.update({
      where: {
        id: line.id
      },
      data: {
        sifra_primanja_id: incomeType.id,
        ioppd_sifra_id: incomeType.ioppd_sifra_id,
        vrsta_obracuna_id: calculationType.id,
        sifra_primanja: incomeType.sifra,
        naziv_primanja: incomeType.naziv,
        datum_od: periodAndHours.from,
        datum_do: periodAndHours.to,
        ukupno_sati: hours,
        input_neto_cent: neto,
        input_bruto_cent: bruto,
        fiksni_dio_cent: fiksniDio,
        koeficijent_slozenosti: decimalValue(formData.get("koeficijent_slozenosti")) || null,
        koeficijent_minuli_rad: seniorityCoefficient,
        koristi_minuli_rad: usesSeniority,
        osnovica_cent: 0,
        iznos_za_obracun_cent: 0,
        neto_cent: 0,
        bruto_cent: 0,
        oporezivi_bruto_cent: 0,
        porez_cent: 0,
        prirez_cent: 0,
        zaposleni_pio_cent: 0,
        zaposleni_zdravstvo_cent: 0,
        zaposleni_nezaposleni_cent: 0,
        poslodavac_pio_cent: 0,
        poslodavac_zdravstvo_cent: 0,
        poslodavac_nezaposleni_cent: 0,
        fond_rada_cent: 0,
        sindikat_cent: 0,
        privredna_komora_cent: 0,
        doprinosi_zaposleni_cent: 0,
        doprinosi_poslodavac_cent: 0,
        ukupni_trosak_cent: 0,
        neto_za_isplatu_cent: 0,
        stopa_prireza: 0,
        detalji: Prisma.JsonNull,
        status: payrollStatuses.draft,
        updated_by: context.user.id
      }
    }),
    prisma.plateObracunRadnik.updateMany({
      where: {
        obracun_id: calculation.id,
        radnik_id: line.radnik_id,
        agencija_id: context.agencijaId,
        firma_id: context.firma.id
      },
      data: {
        ukupno_sati: hours,
        status: payrollStatuses.draft,
        updated_by: context.user.id
      }
    }),
    prisma.plateObracun.update({
      where: {
        id: calculation.id
      },
      data: {
        status: payrollStatuses.draft,
        calculated_at: null,
        calculated_by: null,
        updated_by: context.user.id
      }
    })
  ]);

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: "update_payroll_line",
    tipEntiteta: "PlateObracunStavka",
    entitetId: line.id,
    novaVrijednost: {
      neto,
      bruto,
      hours,
      datumOd: periodAndHours.from,
      datumDo: periodAndHours.to,
      automatskiSati: periodAndHours.automaticHours,
      satiRucnoIzmijenjeni: hours !== periodAndHours.automaticHours
    }
  });

  revalidatePath("/agencija/plate/obracun");
  redirect(`/agencija/plate/obracun?obracun=${calculation.id}&radnik=${line.radnik_id}&poruka=stavka_sacuvana`);
}

export async function addPayrollCalculationLine(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const calculationId = text(formData.get("obracun_id"));
  const workerId = text(formData.get("radnik_id"));
  const context = await requirePlateActionContext("create", "/agencija/plate/obracun");
  const neto = parseMoneyToCents(formData.get("input_neto"));
  const bruto = parseMoneyToCents(formData.get("input_bruto"));
  const fiksniDio = parseMoneyToCents(formData.get("fiksni_dio"));
  const hours = numberValue(formData.get("ukupno_sati"));
  const periodFrom = dateValue(formData.get("datum_od"));
  const periodTo = dateValue(formData.get("datum_do"));
  const calculationType = await effectiveCalculationType(text(formData.get("vrsta_obracuna_id")));

  if (
    !calculationId ||
    !workerId ||
    neto === null ||
    bruto === null ||
    fiksniDio === null ||
    !Number.isInteger(hours) ||
    hours < 0 ||
    !periodFrom ||
    !periodTo
  ) {
    redirect(`/agencija/plate/obracun?obracun=${calculationId}&poruka=stavka_nevalidna`);
  }

  const calculation = await getEditableCalculation(calculationId, context);
  const incomeType = calculation
    ? await effectiveIncomeType(
        context.agencijaId,
        context.firma.id,
        text(formData.get("sifra_primanja_id")),
        calculation.kategorija
      )
    : null;
  const calculationWorker = await prisma.plateObracunRadnik.findFirst({
    where: {
      obracun_id: calculationId,
      radnik_id: workerId,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id
    }
  });
  const employee = await prisma.plateRadnik.findFirst({
    where: {
      id: workerId,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      is_deleted: false
    }
  });

  if (!calculation || !calculationWorker || !employee || !incomeType || !calculationType) {
    redirect("/agencija/plate/obracun?poruka=obracun_zakljucan");
  }

  const periodAndHours = automaticPayrollPeriodAndHours({
    calculation,
    employee,
    periodFrom,
    periodTo
  });

  if (!periodAndHours) {
    redirect(`/agencija/plate/obracun?obracun=${calculation.id}&radnik=${workerId}&poruka=period_nevalidan`);
  }

  const lastLine = await prisma.plateObracunStavka.findFirst({
    where: {
      obracun_id: calculation.id
    },
    orderBy: {
      redni_broj: "desc"
    },
    select: {
      redni_broj: true
    }
  });
  const usesSeniority = formData.get("koristi_minuli_rad") === "on";
  const seniorityYears = effectiveSeniorityYears({
    manualYears: calculationWorker.minuli_rad_godina || employee.minuli_rad_godina,
    startDate: employee.datum_pocetka,
    referenceDate: calculation.datum_do
  });
  const seniorityCoefficient = usesSeniority ? calculateSeniorityCoefficient(seniorityYears) : 0;
  const line = await prisma.plateObracunStavka.create({
    data: {
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      obracun_id: calculation.id,
      radnik_id: workerId,
      obracun_radnik_id: calculationWorker.id,
      redni_broj: (lastLine?.redni_broj ?? 0) + 1,
      sifra_primanja_id: incomeType.id,
      ioppd_sifra_id: incomeType.ioppd_sifra_id,
      vrsta_obracuna_id: calculationType.id,
      sifra_primanja: incomeType.sifra,
      naziv_primanja: incomeType.naziv,
      datum_od: periodAndHours.from,
      datum_do: periodAndHours.to,
      fond_sati: calculation.fond_sati,
      ukupno_sati: hours,
      input_neto_cent: neto,
      input_bruto_cent: bruto,
      fiksni_dio_cent: fiksniDio,
      koeficijent_slozenosti: decimalValue(formData.get("koeficijent_slozenosti")) || null,
      koeficijent_minuli_rad: seniorityCoefficient,
      koristi_minuli_rad: usesSeniority,
      status: payrollStatuses.draft,
      created_by: context.user.id,
      updated_by: context.user.id
    }
  });

  await prisma.plateObracun.update({
    where: {
      id: calculation.id
    },
    data: {
      status: payrollStatuses.draft,
      calculated_at: null,
      calculated_by: null,
      updated_by: context.user.id
    }
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    modul: "plate",
    akcija: "add_payroll_line",
    tipEntiteta: "PlateObracunStavka",
    entitetId: line.id,
    novaVrijednost: {
      radnikId: workerId,
      neto,
      bruto,
      hours,
      datumOd: periodAndHours.from,
      datumDo: periodAndHours.to,
      automatskiSati: periodAndHours.automaticHours,
      satiRucnoIzmijenjeni: hours !== periodAndHours.automaticHours
    }
  });

  revalidatePath("/agencija/plate/obracun");
  redirect(`/agencija/plate/obracun?obracun=${calculation.id}&radnik=${workerId}&poruka=stavka_dodata`);
}

export async function calculatePayrollCalculation(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const calculationId = text(formData.get("obracun_id"));
  const context = await requirePlateActionContext("update", "/agencija/plate/obracun");

  if (!calculationId) {
    redirect("/agencija/plate/obracun?poruka=obracun_obavezan");
  }

  const prepared = await preparePayrollLines(calculationId, context, true);
  const calculation = prepared?.calculation;

  if (!calculation) {
    redirect("/agencija/plate/obracun?poruka=obracun_zakljucan");
  }

  if (prepared.lineCount === 0) {
    redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=radnici_prazno`);
  }

  if (calculation.nalog_id) await requireAccountingWrite("NALOZI");
  const lines = await prisma.plateObracunStavka.findMany({
    where: {
      obracun_id: calculation.id,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id
    },
    orderBy: {
      redni_broj: "asc"
    }
  });
  const employees = await prisma.plateRadnik.findMany({
    where: {
      id: {
        in: lines.map((line) => line.radnik_id)
      },
      is_deleted: false,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id
    }
  });
  const calculationWorkers = await prisma.plateObracunRadnik.findMany({
    where: {
      obracun_id: calculation.id,
      agencija_id: context.agencijaId,
      firma_id: context.firma.id
    }
  });
  const employeesById = new Map(employees.map((employee) => [employee.id, employee]));
  const calculationWorkersByEmployeeId = new Map(
    calculationWorkers.map((calculationWorker) => [calculationWorker.radnik_id, calculationWorker])
  );
  const blockingIssues = lines.flatMap((line) => {
    const employee = employeesById.get(line.radnik_id);

    if (!employee) {
      return [`Stavka ${line.redni_broj}: radnik nije pronađen.`];
    }

    return payrollBlockingIssuesForLine({
      employee,
      line,
      calculationDate: calculation.datum_do,
      calculationFrom: calculation.datum_od,
      calculationTo: calculation.datum_do,
      requiresEmployment: payrollCategoryRequiresEmployment(calculation.kategorija)
    });
  });

  if (blockingIssues.length > 0) {
    redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=kontrole_greske`);
  }

  let minimumBlocked = false;
  await prisma.$transaction(async (tx) => {
    if (calculation.nalog_id) {
      await assertPayrollJournalAccess(tx, {userId: context.user.id, agencyId: context.agencijaId}, context.firma.id);
    }
    const scope = {agencija_id: context.agencijaId, firma_id: context.firma.id, poslovna_godina_id: context.godina.id};
    const {journal} = await lockPayrollDraft(tx, scope, calculation.id, calculation.nalog_id,
      calculation.nalog_id ? text(formData.get("verzija_obracuna")) : calculation.updated_at.toISOString());
    if (journal && (calculation.nalog_id !== text(formData.get("nalog_id")) ||
        calculation.updated_at.toISOString() !== text(formData.get("verzija_obracuna")))) {
      throw new PayrollJournalError("obracun_zastarjelo");
    }
    const monthlyHistory = byPayrollWorker(await postedMonthlyPayrollLines(tx, calculation));
    const municipality = await payrollMunicipality(tx, calculation);
    const supplements = new Map<string, number>();
    const processLines = async () => {
      // Each pass starts with fresh totals. appendPayrollTax mutates them.
      const histories = new Map([...new Set(lines.map(line => line.radnik_id))].map(id =>
        [id, payrollTaxHistory(monthlyHistory.get(id) ?? [], id, municipality)]
      ));
      let lineCount = 0;

      for (const existingLine of lines) {
        const incomeType = await effectiveIncomeType(
          context.agencijaId,
          context.firma.id,
          existingLine.sifra_primanja_id,
          calculation.kategorija, tx
        );
        const calculationType = await effectiveCalculationType(existingLine.vrsta_obracuna_id, tx);
        const employee = employeesById.get(existingLine.radnik_id);
        const calculationWorker = calculationWorkersByEmployeeId.get(existingLine.radnik_id);

        if (!incomeType || !calculationType || !employee || (journal && incomeType.id !== existingLine.sifra_primanja_id)) {
          throw new PayrollJournalError("stavka_nevalidna");
        }

        const seniorityYears = effectiveSeniorityYears({
          manualYears: calculationWorker?.minuli_rad_godina || employee.minuli_rad_godina,
          startDate: employee.datum_pocetka,
          referenceDate: calculation.datum_do
        });
        const line = await calculatePayrollLine({
          monthlyTaxHistory: histories.get(existingLine.radnik_id),
          calculationDate: calculation.datum_obracuna,
          earningPeriod: { year: calculation.godina, month: calculation.mjesec },
          incomeType,
          calculationType,
          netAmountCents: existingLine.input_neto_cent,
          grossAmountCents: existingLine.input_bruto_cent,
          fixedPartCents: existingLine.fiksni_dio_cent,
          complexityCoefficient: Number(existingLine.koeficijent_slozenosti ?? 0),
          usesSeniority: existingLine.koristi_minuli_rad,
          seniorityCoefficient: Number(existingLine.koeficijent_minuli_rad),
          seniorityYears,
          seniorityMonths: calculationWorker?.minuli_rad_mjeseci ?? employee.minuli_rad_mjeseci,
          seniorityDays: calculationWorker?.minuli_rad_dana ?? employee.minuli_rad_dana,
          workingHours: existingLine.ukupno_sati,
          workingHoursFund: existingLine.fond_sati,
          minimumSupplementNetCents: supplements.get(existingLine.id),
          municipality
        }, tx);

        appendPayrollTax(histories.get(existingLine.radnik_id)!, line);
        line.details.monthlyHistoryKey = payrollHistoryKey(monthlyHistory.get(existingLine.radnik_id) ?? [], existingLine.radnik_id);
        if (journal) {
          // Preserve the last posted basis if the user refreshes more than once.
          const previous = journal.source_sync_status === "PAYROLL_REVIEW" ? savedPayrollAmounts(existingLine) : null;
          line.details.beforeRefresh = previous ?? payrollAmounts(existingLine);
        }
        lineCount += 1;

        await tx.plateObracunStavka.update({
          where: {
            id: existingLine.id
          },
          data: {
            ...payrollLineResultData(line),
            status: payrollStatuses.calculated,
            updated_by: context.user.id
          }
        });
      }

      return lineCount;
    };
    const lineCount = await processLines();
    let minimumControls = await payrollMinimumControls(calculation, tx, true);
    if (formData.get("doplata") === "da") {
      for (const control of minimumControls) {
        const info = control.input as { kind?: string; relevantNetCents?: number } | null;
        if (control.result.status !== "BELOW" || info?.kind === "NAKNADA" || info?.relevantNetCents != null) continue;
        const basic = lines.filter(l => l.radnik_id === control.employeeId && l.sifra_primanja === "001").at(-1);
        if (basic && control.result.shortfallCents) supplements.set(basic.id, control.result.shortfallCents);
      }
      // Recompute subsequent progressive rows in order. Contract and input amounts remain unchanged.
      if (supplements.size) {
        await processLines();
        minimumControls = await payrollMinimumControls(calculation, tx, true);
      }
    }
    minimumBlocked = minimumControls.some(control => control.result.issues.length > 0);
    for (const control of minimumControls) {
      await tx.plateObracunRadnik.update({ where: { id: control.workerId }, data: {
        minimalac_kontrola: JSON.parse(JSON.stringify(control.result)),
        status: control.result.issues.length ? payrollStatuses.draft : payrollStatuses.calculated
      } });
    }

    if (journal) {
      // The old draft lines remain intact until a separate, reviewed posting replaces them.
      await tx.nalog.update({where: {id: journal.id}, data: {source_sync_status: "PAYROLL_REVIEW", updated_by: context.user.id}});
    }
    await tx.plateObracun.update({
      where: {
        id: calculation.id
      },
      data: {
        status: minimumBlocked ? payrollStatuses.draft : payrollStatuses.calculated,
        calculated_at: new Date(),
        calculated_by: context.user.id,
        updated_by: context.user.id
      }
    });

    await auditLogInTransaction(tx, {
      korisnikId: context.user.id,
      agencijaId: context.agencijaId,
      firmaId: context.firma.id,
      modul: "plate",
      akcija: "calculate_payroll",
      tipEntiteta: "PlateObracun",
      entitetId: calculation.id,
      staraVrijednost: journal ? {journalId: journal.id, lines: lines.map(l => ({id: l.id, ...payrollAmounts(l)}))} : undefined,
      novaVrijednost: {
        journalId: journal?.id ?? null, lines: lineCount, minimumControls, doplateNeto: Object.fromEntries(supplements)
      }
    });
    return lineCount;
  }, { timeout: 60000 }).catch((error: unknown) => {
    if (error instanceof PayrollJournalError) {
      redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=${error.message}`);
    }
    if (error instanceof Error && error.message === "prirez_nedostaje") {
      redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=prirez_nedostaje`);
    }
    if (error instanceof Error && /^PAYROLL_(CONTRIBUTION|TAX_BRACKET)_CONFIGURATION/.test(error.message)) {
      redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=stope_neispravne`);
    }
    if (error instanceof Error && error.message.startsWith("PAYROLL_UNSUPPORTED_BASIS")) {
      redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=osnovica_nepodrzana`);
    }
    throw error;
  });

  if (calculation.nalog_id) revalidatePath(`/agencija/nalozi/${calculation.nalog_id}`);
  revalidatePath("/agencija/plate/obracun");
  redirect(`/agencija/plate/obracun?obracun=${calculation.id}&poruka=${minimumBlocked ? "minimalac_provjera" : calculation.nalog_id ? "obracun_pregled" : "obracun_obradjen"}`);
}

export async function savePayrollMinimumInput(formData: FormData) {
  await requireAccountingWrite("PLATE");
  const context = await requirePlateActionContext("update", "/agencija/plate/obracun");
  const calculationId = text(formData.get("obracun_id")), workerId = text(formData.get("obracun_radnik_id"));
  const destination = `/agencija/plate/obracun?obracun=${encodeURIComponent(calculationId)}`;
  const kind = text(formData.get("minimalac_vrsta")), protection = text(formData.get("minimalac_zastita"));
  const evidence = text(formData.get("minimalac_osnov"));
  const historicalLevel = numberValue(formData.get("minimalac_istorijski_nivo"));
  const relevantNetRaw = text(formData.get("minimalac_neto"));
  const relevantNetCents = parseMoneyToCents(relevantNetRaw);
  const benefitMinimumCents = parseMoneyToCents(text(formData.get("minimalac_naknada_minimum")));
  if (!/^[a-f0-9-]{36}$/i.test(calculationId) || !/^[a-f0-9-]{36}$/i.test(workerId) ||
    !["STANDARD","EKVIVALENT_PUNOG","NAKNADA"].includes(kind) || !["DA","NE"].includes(protection) ||
    !evidence || evidence.length > 2000 || formData.get("minimalac_potvrda") !== "on" ||
    (relevantNetRaw && (relevantNetCents === null || !Number.isSafeInteger(relevantNetCents))) ||
    (protection === "DA" && (!Number.isInteger(historicalLevel) || historicalLevel < 1 || historicalLevel > 8 || formData.get("minimalac_isti_poslovi") !== "on")) ||
    (kind === "NAKNADA" && (!text(formData.get("minimalac_neto")) || !Number.isSafeInteger(relevantNetCents) || relevantNetCents === null || !Number.isSafeInteger(benefitMinimumCents) || benefitMinimumCents === null || benefitMinimumCents <= 0)))
    redirect(`${destination}&poruka=minimalac_podaci`);
  await prisma.$transaction(async tx=>{
    const years = await tx.$queryRaw<Array<{zakljucena:boolean}>>`SELECT zakljucena FROM poslovne_godine WHERE id=${context.godina.id}::uuid AND firma_id=${context.firma.id}::uuid FOR UPDATE`;
    if (!years.length || years[0].zakljucena) redirect(`${destination}&poruka=godina_zakljucena`);
    await tx.$queryRaw`SELECT id FROM plate_obracuni WHERE id=${calculationId}::uuid AND agencija_id=${context.agencijaId}::uuid AND firma_id=${context.firma.id}::uuid FOR UPDATE`;
    const calculation = await tx.plateObracun.findFirst({where:{id:calculationId,agencija_id:context.agencijaId,firma_id:context.firma.id,poslovna_godina_id:context.godina.id,is_deleted:false}});
    if (!calculation || calculation.godina < 2027 || calculation.kategorija !== "REDOVAN_RAD" || calculation.nalog_id || ["POSTED","LOCKED"].includes(calculation.status)) redirect(`${destination}&poruka=obracun_zakljucan`);
    const periods = await tx.$queryRaw<Array<{status:string}>>`SELECT status FROM pdv_periodi WHERE firma_id=${context.firma.id}::uuid AND datum_od<=${calculation.datum_obracuna}::date AND datum_do>=${calculation.datum_obracuna}::date FOR UPDATE`;
    if (periods.some(period=>period.status === "LOCKED")) redirect(`${destination}&poruka=pdv_period_zakljucan`);
    const old = await tx.plateObracunRadnik.findFirst({where:{id:workerId,obracun_id:calculation.id,agencija_id:context.agencijaId,firma_id:context.firma.id}});
    if (!old || old.updated_at.toISOString() !== text(formData.get("minimalac_verzija"))) redirect(`${destination}&poruka=minimalac_zastarjelo`);
    const data = {kind,protection,historicalLevel:protection === "DA" ? historicalLevel : null,
      sameWork:formData.get("minimalac_isti_poslovi") === "on",confirmed:true,
      proportionalConfirmed:formData.get("minimalac_srazmjera") === "on",evidence,
      relevantNetCents:relevantNetRaw ? relevantNetCents : null,
      benefitMinimumCents:kind === "NAKNADA" ? benefitMinimumCents : null,
      confirmedBy:context.user.id,confirmedAt:new Date().toISOString()};
    const saved = await tx.plateObracunRadnik.update({where:{id:old.id},data:{minimalac_podaci:data,minimalac_kontrola:Prisma.DbNull,status:"DRAFT",updated_by:context.user.id}});
    await tx.plateObracun.update({where:{id:calculation.id},data:{status:"DRAFT",updated_by:context.user.id}});
    await auditLogInTransaction(tx,{korisnikId:context.user.id,agencijaId:context.agencijaId,firmaId:context.firma.id,modul:"plate",akcija:"confirm_payroll_minimum_inputs",tipEntiteta:"PlateObracunRadnik",entitetId:old.id,staraVrijednost:old,novaVrijednost:saved});
  });
  revalidatePath("/agencija/plate/obracun");
  redirect(`${destination}&poruka=minimalac_sacuvan`);
}
