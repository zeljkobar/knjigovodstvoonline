"use server";

import { comparison, keys, validateComparison } from "@/lib/chart-comparison";
import { requireAccountingAgency } from "@/lib/accounting-restriction";
import { checkClosingPeriod } from "@/lib/closing-guards";
import { closingMode, closingErrors, saveClosing } from "@/lib/final-closing";
import { parseClosingTax } from "@/lib/closing-calculation";
import { postingAccount } from "@/lib/chart-period";
import { journalTypeScope } from "@/lib/journal-type-scope";
import { requireAccountingWrite } from "@/lib/accounting-write";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { auditLog, auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";
import { requireAnyRole, requireRole } from "@/lib/auth";
import {
  calculateBalanceSheet,
  calculateIncomeStatement,
  calculateStatisticalAnnex,
  financialReportTypes,
  getBalanceSheetSettings,
  getIncomeStatementSettings,
  getStatisticalAnnexSettings,
  type ReportCorrectionColumn
} from "@/lib/financial-reports";
import { formatJournalCode, journalStatuses, standardJournalTypes } from "@/lib/journals";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

function text(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(value: FormDataEntryValue | null, fallback = 0) {
  const parsed = Number(text(value));

  return Number.isFinite(parsed) ? parsed : fallback;
}

function redirectFinalClosing(message: string, detail?: string): never {
  const params = new URLSearchParams({
    poruka: message
  });

  if (detail) {
    params.set("detalj", detail);
  }

  redirect(`/agencija/zavrsni-racun/zakljucna-knjizenja?${params.toString()}`);
}

function reportMoneyValue(value: FormDataEntryValue | null) {
  const raw = text(value);

  if (!raw) {
    return null;
  }

  const normalized =
    raw.includes(",") && raw.includes(".")
      ? raw.replace(/\./g, "").replace(",", ".")
      : raw.replace(",", ".");
  const parsed = Number(normalized);

  return Number.isFinite(parsed) ? parsed : null;
}

function parsePositiveMoney(value: FormDataEntryValue | null) {
  if (!text(value)) {
    return 0;
  }

  const parsed = reportMoneyValue(value);

  if (parsed === null || parsed < 0) {
    return null;
  }

  return Math.round(parsed * 100);
}

function centsToDecimal(cents: number) {
  return (cents / 100).toFixed(2);
}

function parseFinalClosingDate(value: FormDataEntryValue | null) {
  const raw = text(value);

  if (!raw) {
    return null;
  }

  const parsed = new Date(`${raw}T00:00:00.000Z`);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function requireFinalAccountManageContext() {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId) {
    redirect("/agencija/zavrsni-racun/podesavanja?poruka=kontekst");
  }

  const allowed = await hasPermission(user, {
    firmaId: workContext.firmaId,
    modul: "zavrsni_racun",
    akcija: "manage"
  });

  if (!allowed) {
    redirect("/agencija/zavrsni-racun/podesavanja?poruka=prava");
  }

  return {
    user,
    agencijaId: user.agencija_id,
    firmaId: workContext.firmaId
  };
}

async function requireFinalAccountManageContextWithYear(redirectPath: string) {
  const context = await requireFinalAccountManageContext();
  const workContext = await readWorkContext();

  if (!workContext.poslovnaGodinaId) {
    redirect(`${redirectPath}?poruka=kontekst`);
  }

  const poslovnaGodina = await prisma.poslovnaGodina.findFirst({
    where: {
      id: workContext.poslovnaGodinaId,
      firma_id: context.firmaId
    },
    select: {
      id: true,
      zakljucena: true, datum_do: true
    }
  });

  if (!poslovnaGodina) {
    redirect(`${redirectPath}?poruka=kontekst`);
  }

  if (poslovnaGodina.zakljucena) {
    redirect(`${redirectPath}?poruka=godina_zakljucena`);
  }

  return {
    ...context,
    poslovnaGodinaId: poslovnaGodina.id, end: poslovnaGodina.datum_do
  };
}

const reportTypesBySlug = {
  "bilans-stanja": financialReportTypes.balanceSheet,
  "bilans-uspjeha": financialReportTypes.incomeStatement,
  "statisticki-aneks": financialReportTypes.statisticalAnnex
} as const;

const validReportColumnsByType: Record<string, ReportCorrectionColumn[]> = {
  [financialReportTypes.balanceSheet]: [
    "tekuca_godina",
    "prethodna_godina_kraj",
    "prethodna_godina_pocetak"
  ],
  [financialReportTypes.incomeStatement]: ["tekuca_godina", "prethodna_godina"],
  [financialReportTypes.statisticalAnnex]: ["tekuca_godina", "prethodna_godina"]
};

function reportCorrectionsPath(slug: string, message: string) {
  return `/agencija/zavrsni-racun/obrasci?obrazac=${slug}&edit=1&poruka=${message}`;
}

function reportFormsPath(message: string) {
  return `/agencija/zavrsni-racun/obrasci?poruka=${message}`;
}

function isValidReportColumn(tipSifra: string, column: string): column is ReportCorrectionColumn {
  return validReportColumnsByType[tipSifra]?.includes(column as ReportCorrectionColumn) ?? false;
}



async function saveFinancialReportSettings({
  formData,
  getSettings,
  tipSifra,
  naziv,
  auditAction,
  errorPath,
  redirectPath,
  revalidatePaths
}: {
  formData: FormData;
  getSettings: typeof getIncomeStatementSettings;
  tipSifra: string;
  naziv: string;
  auditAction: string;
  errorPath: string;
  redirectPath: string;
  revalidatePaths: string[];
}) {
  const user = await requireRole("admin_agencije");
  if (!user.agencija_id) redirect(`${errorPath}?poruka=prava`);
  const agencijaId = user.agencija_id;
  const rbrValues = formData.getAll("rbr");
  const aopValues = formData.getAll("aop");
  const pozicijaValues = formData.getAll("pozicija");
  const uslovValues = formData.getAll("uslov");
  const formulaValues = formData.getAll("formula");
  const kontoValues = formData.getAll("konto");
  const preskociValues = formData.getAll("preskoci_konta");
  const znakValues = formData.getAll("znak");
  const nivoValues = formData.getAll("nivo");
  const grupaValues = formData.getAll("grupa");
  const boldValues = formData.getAll("bold");
  const prikaziValues = formData.getAll("prikazi");
  const rucniUnosValues = formData.getAll("rucni_unos");

  if (rbrValues.length === 0) {
    redirect(`${errorPath}?poruka=prazno`);
  }

  const currentSettings = await getSettings(agencijaId);
  const rows = rbrValues.map((entry, index) => ({
    rbr: numberValue(entry),
    aop: text(aopValues[index]) || null,
    pozicija: text(pozicijaValues[index]),
    uslov: text(uslovValues[index]) || null,
    formula: text(formulaValues[index]) || null,
    konto: text(kontoValues[index]) || null,
    preskoci_konta: text(preskociValues[index]) || null,
    znak: numberValue(znakValues[index], 1),
    nivo: numberValue(nivoValues[index], 0),
    grupa: numberValue(grupaValues[index], 0),
    bold: text(boldValues[index]) === "1",
    prikazi: text(prikaziValues[index]) === "1",
    rucni_unos: text(rucniUnosValues[index]) === "1"
  }));

  if (rows.some((row) => !row.rbr || !row.pozicija)) {
    redirect(`${errorPath}?poruka=neispravno`);
  }

  await prisma.$transaction(async (tx) => {
    // Serialize first-save creation and updates for this agency.
    await tx.$queryRaw`SELECT id FROM agencije WHERE id=${agencijaId}::uuid FOR UPDATE`;
    const existing = await tx.finansijskiIzvjestajSablon.findFirst({
      where: { agencija_id: agencijaId, firma_id: null, tip_sifra: tipSifra, sistemski: false }
    });
    const template = existing ?? await tx.finansijskiIzvjestajSablon.create({
      data: { agencija_id: agencijaId, firma_id: null, tip_sifra: tipSifra, naziv,
        sistemski: false, created_by: user.id, updated_by: user.id }
    });

    for (const row of rows) {
      await tx.finansijskiIzvjestajPozicija.upsert({
        where: {
          sablon_id_rbr: {
            sablon_id: template.id,
            rbr: row.rbr
          }
        },
        create: {
          sablon_id: template.id,
          ...row
        },
        update: row
      });
    }

    await tx.finansijskiIzvjestajSablon.update({
      where: {
        id: template.id
      },
      data: {
        updated_by: user.id
      }
    });
    await auditLogInTransaction(tx, {
      korisnikId: user.id, agencijaId, modul: "zavrsni_racun", akcija: auditAction,
      tipEntiteta: "finansijski_izvjestaj_sablon", entitetId: template.id,
      staraVrijednost: currentSettings.template.pozicije,
      novaVrijednost: { tip: tipSifra, opseg: "agencija", pozicije: rows }
    });
  });
  revalidatePath("/agencija/zavrsni-racun", "layout");
  revalidatePath("/stampa", "layout");

  for (const path of revalidatePaths) {
    revalidatePath(path);
  }

  redirect(`${redirectPath}?poruka=sacuvano`);
}

export async function saveIncomeStatementSettings(formData: FormData) {
  await requireAccountingWrite("ZAVRSNI_RACUN");
  await saveFinancialReportSettings({
    formData,
    getSettings: getIncomeStatementSettings,
    tipSifra: financialReportTypes.incomeStatement,
    naziv: "Bilans uspjeha",
    auditAction: "podesavanja_bilans_uspjeha",
    errorPath: "/agencija/zavrsni-racun/podesavanja",
    redirectPath: "/agencija/zavrsni-racun/podesavanja",
    revalidatePaths: [
      "/agencija/zavrsni-racun/obrasci",
      "/agencija/zavrsni-racun/podesavanja",
      "/stampa/zavrsni-racun/bilans-uspjeha"
    ]
  });
}

export async function saveBalanceSheetSettings(formData: FormData) {
  await requireAccountingWrite("ZAVRSNI_RACUN");
  await saveFinancialReportSettings({
    formData,
    getSettings: getBalanceSheetSettings,
    tipSifra: financialReportTypes.balanceSheet,
    naziv: "Bilans stanja",
    auditAction: "podesavanja_bilans_stanja",
    errorPath: "/agencija/zavrsni-racun/podesavanja/bilans-stanja",
    redirectPath: "/agencija/zavrsni-racun/podesavanja/bilans-stanja",
    revalidatePaths: [
      "/agencija/zavrsni-racun/obrasci",
      "/agencija/zavrsni-racun/podesavanja/bilans-stanja",
      "/stampa/zavrsni-racun/bilans-stanja"
    ]
  });
}

export async function saveStatisticalAnnexSettings(formData: FormData) {
  await requireAccountingWrite("ZAVRSNI_RACUN");
  await saveFinancialReportSettings({
    formData,
    getSettings: getStatisticalAnnexSettings,
    tipSifra: financialReportTypes.statisticalAnnex,
    naziv: "Statistički aneks",
    auditAction: "podesavanja_statisticki_aneks",
    errorPath: "/agencija/zavrsni-racun/podesavanja/statisticki-aneks",
    redirectPath: "/agencija/zavrsni-racun/podesavanja/statisticki-aneks",
    revalidatePaths: [
      "/agencija/zavrsni-racun/obrasci",
      "/agencija/zavrsni-racun/podesavanja/statisticki-aneks",
      "/stampa/zavrsni-racun/statisticki-aneks"
    ]
  });
}

export async function saveFinancialReportCorrections(formData: FormData) {
  await requireAccountingWrite("ZAVRSNI_RACUN");
  const reportSlug = text(formData.get("obrazac")) || "bilans-stanja";
  const tipSifra = reportTypesBySlug[reportSlug as keyof typeof reportTypesBySlug];

  if (!tipSifra) {
    redirect(reportCorrectionsPath("bilans-stanja", "neispravno"));
  }

  const context = await requireFinalAccountManageContextWithYear(
    `/agencija/zavrsni-racun/obrasci?obrazac=${reportSlug}&edit=1`
  );
  const resetKey = text(formData.get("reset_key"));

  if (resetKey) {
    const [aop, column] = resetKey.split(":");

    if (aop && column && isValidReportColumn(tipSifra, column)) {
      await prisma.finansijskiIzvjestajKorekcija.deleteMany({
        where: {
          agencija_id: context.agencijaId,
          firma_id: context.firmaId,
          poslovna_godina_id: context.poslovnaGodinaId,
          tip_sifra: tipSifra,
          aop,
          kolona: column
        }
      });

      await auditLog({
        korisnikId: context.user.id,
        agencijaId: context.agencijaId,
        firmaId: context.firmaId,
        modul: "zavrsni_racun",
        akcija: "reset_korekcije_obrasca",
        tipEntiteta: "finansijski_izvjestaj_korekcija",
        novaVrijednost: {
          tip: tipSifra,
          aop,
          kolona: column
        }
      });
    }

    revalidatePath("/agencija/zavrsni-racun/obrasci");
    revalidatePath("/stampa/zavrsni-racun/bilans-stanja");
    revalidatePath("/stampa/zavrsni-racun/bilans-uspjeha");
    revalidatePath("/stampa/zavrsni-racun/statisticki-aneks");
    redirect(reportCorrectionsPath(reportSlug, "korekcija_resetovana"));
  }

  const aops = formData.getAll("aop");
  const columns = formData.getAll("kolona");
  const values = formData.getAll("vrijednost");
  const automaticValues = formData.getAll("automatska_vrijednost");
  let saved = 0;
  let deleted = 0;

  await prisma.$transaction(async (tx) => {
    for (let index = 0; index < aops.length; index += 1) {
      const aop = text(aops[index]);
      const column = text(columns[index]);

      if (!aop || !isValidReportColumn(tipSifra, column)) {
        continue;
      }

      const value = reportMoneyValue(values[index]);
      const automaticValue = reportMoneyValue(automaticValues[index]) ?? 0;

      if (value === null || Math.round(value) === Math.round(automaticValue)) {
        const result = await tx.finansijskiIzvjestajKorekcija.deleteMany({
          where: {
            agencija_id: context.agencijaId,
            firma_id: context.firmaId,
            poslovna_godina_id: context.poslovnaGodinaId,
            tip_sifra: tipSifra,
            aop,
            kolona: column
          }
        });
        deleted += result.count;
        continue;
      }

      await tx.finansijskiIzvjestajKorekcija.upsert({
        where: {
          firma_id_poslovna_godina_id_tip_sifra_aop_kolona: {
            firma_id: context.firmaId,
            poslovna_godina_id: context.poslovnaGodinaId,
            tip_sifra: tipSifra,
            aop,
            kolona: column
          }
        },
        create: {
          agencija_id: context.agencijaId,
          firma_id: context.firmaId,
          poslovna_godina_id: context.poslovnaGodinaId,
          tip_sifra: tipSifra,
          aop,
          kolona: column,
          vrijednost: value.toFixed(2),
          created_by: context.user.id,
          updated_by: context.user.id
        },
        update: {
          vrijednost: value.toFixed(2),
          updated_by: context.user.id
        }
      });
      saved += 1;
    }
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firmaId,
    modul: "zavrsni_racun",
    akcija: "korekcije_obrasca",
    tipEntiteta: "finansijski_izvjestaj_korekcija",
    novaVrijednost: {
      tip: tipSifra,
      sacuvano: saved,
      obrisano: deleted
    }
  });

  revalidatePath("/agencija/zavrsni-racun/obrasci");
  revalidatePath("/stampa/zavrsni-racun/bilans-stanja");
  revalidatePath("/stampa/zavrsni-racun/bilans-uspjeha");
  revalidatePath("/stampa/zavrsni-racun/statisticki-aneks");
  redirect(reportCorrectionsPath(reportSlug, "korekcije_sacuvane"));
}

export async function saveFinalAccountArchive() {
  await requireAccountingWrite("ZAVRSNI_RACUN");
  const context = await requireFinalAccountManageContextWithYear(
    "/agencija/zavrsni-racun/obrasci"
  );

  const [firma, godina, incomeResult, balanceResult, annexResult] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: context.firmaId,
        agencija_id: context.agencijaId,
        is_deleted: false
      },
      select: {
        id: true,
        naziv: true,
        pib: true,
        maticni_broj: true,
        sifra_djelatnosti: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: context.poslovnaGodinaId,
        firma_id: context.firmaId
      },
      select: {
        id: true,
        godina: true,
        datum_od: true,
        datum_do: true
      }
    }),
    calculateIncomeStatement({
      agencijaId: context.agencijaId,
      firmaId: context.firmaId,
      poslovnaGodinaId: context.poslovnaGodinaId
    }),
    calculateBalanceSheet({
      agencijaId: context.agencijaId,
      firmaId: context.firmaId,
      poslovnaGodinaId: context.poslovnaGodinaId
    }),
    calculateStatisticalAnnex({
      agencijaId: context.agencijaId,
      firmaId: context.firmaId,
      poslovnaGodinaId: context.poslovnaGodinaId
    })
  ]);

  if (!firma || !godina) {
    redirect(reportFormsPath("kontekst"));
  }

  if ([incomeResult,balanceResult,annexResult].some(r=>r.pending?.length))
    redirect("/agencija/zavrsni-racun/uporedna-konta");
  const snapshot = JSON.parse(
    JSON.stringify({
      version: 1,
      generatedAt: new Date().toISOString(),
      firma: {
        naziv: firma.naziv,
        pib: firma.pib,
        maticniBroj: firma.maticni_broj,
        sifraDjelatnosti: firma.sifra_djelatnosti
      },
      godina: {
        godina: godina.godina,
        datumOd: godina.datum_od.toISOString(),
        datumDo: godina.datum_do.toISOString()
      },
      reports: {
        incomeStatement: {
          templateSource: incomeResult.templateSource,
          rows: incomeResult.rows
        },
        balanceSheet: {
          templateSource: balanceResult.templateSource,
          rows: balanceResult.rows
        },
        statisticalAnnex: {
          templateSource: annexResult.templateSource,
          rows: annexResult.rows
        }
      }
    })
  ) as Prisma.InputJsonValue;

  const archive = await prisma.finansijskiIzvjestajArhiva.create({
    data: {
      agencija_id: context.agencijaId,
      firma_id: context.firmaId,
      poslovna_godina_id: context.poslovnaGodinaId,
      naziv: `Završni račun ${firma.naziv} ${godina.godina}`,
      snapshot,
      created_by: context.user.id,
      updated_by: context.user.id
    },
    select: {
      id: true,
      naziv: true,
      created_at: true
    }
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firmaId,
    modul: "zavrsni_racun",
    akcija: "snimi_zavrsni_racun",
    tipEntiteta: "finansijski_izvjestaj_arhiva",
    entitetId: archive.id,
    novaVrijednost: archive
  });

  revalidatePath("/agencija/zavrsni-racun/obrasci");
  revalidatePath("/agencija/zavrsni-racun/arhiva");
  redirect(`/agencija/zavrsni-racun/arhiva/${archive.id}?poruka=snimljeno`);
}

export async function createFinalClosingJournal(formData: FormData) {
  await requireAccountingWrite("ZAVRSNI_RACUN", "NALOZI");
  const context = await requireFinalAccountManageContextWithYear(
    "/agencija/zavrsni-racun/zakljucna-knjizenja"
  );
  const scope = { agencyId: context.agencijaId, companyId: context.firmaId, yearId: context.poslovnaGodinaId };
  if ((await closingMode(prisma, context.firmaId, context.end)).enabled) {
    if (formData.get("firma_id") !== scope.companyId || formData.get("godina_id") !== scope.yearId)
      redirectFinalClosing("zr_kontekst");
    const tax = parseClosingTax(text(formData.get("porez")));
    if (tax === null) redirectFinalClosing("zr_porez");
    const metadata = await auditRequestMetadata();
    const draft = text(formData.get("nalog_id"));
    const saved = await prisma.$transaction(async tx => {
      await requireAccountingAgency(tx, scope.agencyId, scope.companyId, "ZAVRSNI_RACUN", "NALOZI");
      if (!await hasPermission(context.user, { firmaId: scope.companyId, modul: "zavrsni_racun", akcija: "manage" }, tx)
          || !await hasPermission(context.user, { firmaId: scope.companyId, modul: "nalozi", akcija: draft ? "update" : "create" }, tx))
        throw Error("prava");
      const { journal, calculation, previousTax } = await saveClosing(tx, scope, context.user.id, tax,
        text(formData.get("verzija")), draft);
      await auditLogInTransaction(tx, {
        korisnikId: context.user.id, agencijaId: scope.agencyId, firmaId: scope.companyId,
        modul: "zavrsni_racun", akcija: draft ? "update_final_closing_journal" : "create_final_closing_journal",
        tipEntiteta: "Nalog", entitetId: journal.id,
        staraVrijednost: draft ? { tax: previousTax, revision: text(formData.get("verzija")) } : null,
        novaVrijednost: { journal, tax, beforeTax: calculation.beforeTax, net: calculation.net, total: calculation.total },
      }, metadata);
      return journal;
    }, { timeout: 30000 }).catch(error => {
      const code = error instanceof Error ? error.message : "";
      redirectFinalClosing(Object.hasOwn(closingErrors, code) || code === "prava" ? code : "nalog_greska");
    });
    revalidatePath("/agencija/zavrsni-racun", "layout");
    revalidatePath("/agencija/nalozi", "layout");
    redirect("/agencija/nalozi/" + saved.id + "?poruka=nalog_kreiran");
  }
  const datum = parseFinalClosingDate(formData.get("datum"));
  const opis = text(formData.get("opis")) || "Zaključno knjiženje klasa 5 i 6";

  if (!datum) {
    redirectFinalClosing("nalog_obavezno");
  }

  const accountCodes = formData.getAll("konto_sifra").map((item) => text(item));
  const descriptions = formData.getAll("stavka_opis").map((item) => text(item));
  const debitValues = formData.getAll("duguje");
  const creditValues = formData.getAll("potrazuje");
  const lines: Array<{
    accountCode: string;
    description: string;
    debit: number;
    credit: number;
    lineNumber: number;
  }> = [];

  for (let index = 0; index < accountCodes.length; index += 1) {
    const accountCode = accountCodes[index] ?? "";
    const description = descriptions[index] ?? "";
    const debit = parsePositiveMoney(debitValues[index] ?? null);
    const credit = parsePositiveMoney(creditValues[index] ?? null);

    if (!accountCode && !description && !debitValues[index] && !creditValues[index]) {
      continue;
    }

    if (!accountCode || debit === null || credit === null) {
      redirectFinalClosing("stavke_nevalidne");
    }

    if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
      redirectFinalClosing("stavka_iznos");
    }

    lines.push({
      accountCode,
      description,
      debit,
      credit,
      lineNumber: lines.length + 1
    });
  }

  if (lines.length === 0) {
    redirectFinalClosing("stavke_obavezne");
  }

  const totalDebit = lines.reduce((sum, line) => sum + line.debit, 0);
  const totalCredit = lines.reduce((sum, line) => sum + line.credit, 0);

  if (totalDebit !== totalCredit) {
    redirectFinalClosing("nalog_nebalansiran");
  }

  const finalAccountTypeCode = standardJournalTypes[8][0];
  const journal = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${scope.yearId}::uuid AND firma_id=${scope.companyId}::uuid FOR UPDATE`;
    if ((await closingMode(tx, scope.companyId, context.end)).enabled) throw Error("zr_promjena");
    if (await tx.nalog.findFirst({ where: { firma_id: scope.companyId, poslovna_godina_id: scope.yearId,
      is_deleted: false, vrsta_naloga: { sifra: finalAccountTypeCode } } })) throw Error("zr_postoji");
    await checkClosingPeriod(tx, scope.companyId, datum);
    const [firma, poslovnaGodina, journalType] = await Promise.all([
      tx.firma.findFirst({
        where: {
          id: context.firmaId,
          agencija_id: context.agencijaId,
          is_deleted: false,
          aktivan: true
        },
        select: {
          id: true,
          agencija_id: true
        }
      }),
      tx.poslovnaGodina.findFirst({
        where: {
          id: context.poslovnaGodinaId,
          firma_id: context.firmaId
        },
        select: {
          id: true,
          godina: true,
          zakljucena: true
        }
      }),
      tx.vrstaNaloga.findFirst({
        where: {
          sifra: finalAccountTypeCode,
          aktivan: true,
          ...journalTypeScope(context.agencijaId, context.firmaId)
        },
        select: {
          id: true,
          prefiks: true
        }
      })
    ]);

    if (!firma || !poslovnaGodina || poslovnaGodina.zakljucena || !journalType) {
      throw new Error("nalog_obavezno");
    }

    const lastJournal = await tx.nalog.findFirst({
      where: {
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id,
        vrsta_naloga_id: journalType.id
      },
      orderBy: {
        broj: "desc"
      },
      select: {
        broj: true
      }
    });
    const broj = (lastJournal?.broj ?? 0) + 1;
    const sifra = formatJournalCode(journalType.prefiks, poslovnaGodina.godina, broj);
    const nalog = await tx.nalog.create({
      data: {
        agencija_id: firma.agencija_id,
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id,
        vrsta_naloga_id: journalType.id,
        broj,
        sifra,
        datum,
        opis,
        status: journalStatuses.draft,
        source_type: "FINAL_ACCOUNT",
        source_module: "zavrsni_racun",
        kreirao_korisnik_id: context.user.id,
        created_by: context.user.id,
        updated_by: context.user.id
      },
      select: {
        id: true,
        sifra: true,
        broj: true,
        status: true
      }
    });

    for (const line of lines) {
      const account = await postingAccount(tx, firma.id, line.accountCode, datum);

      if (!account) {
        throw new Error("konto_nevalidno");
      }

      if (account.analitika_obavezna) {
        throw new Error(`partner_obavezan:${account.sifra}`);
      }

      await tx.stavkaNaloga.create({
        data: {
          nalog_id: nalog.id,
          konto_id: account.id,
          duguje: centsToDecimal(line.debit),
          potrazuje: centsToDecimal(line.credit),
          opis: line.description || opis,
          redni_broj: line.lineNumber,
          created_by: context.user.id,
          updated_by: context.user.id
        }
      });
    }

    return nalog;
  }).catch((error) => {
    if (error instanceof Error) {
      const [message, detail] = error.message.split(":");
      redirectFinalClosing(message || "nalog_greska", detail);
    }

    redirectFinalClosing("nalog_greska");
  });

  await auditLog({
    korisnikId: context.user.id,
    agencijaId: context.agencijaId,
    firmaId: context.firmaId,
    modul: "zavrsni_racun",
    akcija: "create_final_closing_journal",
    tipEntiteta: "Nalog",
    entitetId: journal.id,
    novaVrijednost: journal
  });

  revalidatePath("/agencija/zavrsni-racun/zakljucna-knjizenja");
  revalidatePath("/agencija/nalozi");
  redirect(`/agencija/nalozi/${journal.id}?poruka=nalog_kreiran`);
}

export async function saveComparison(form:FormData) {
  await requireAccountingWrite("ZAVRSNI_RACUN");
  const path="/agencija/zavrsni-racun/uporedna-konta";
  const {user,agencijaId:agency,firmaId:company,poslovnaGodinaId:target}=await requireFinalAccountManageContextWithYear(path);
  if(target!==form.get("godina")||company!==form.get("firma")) redirect(path+"?poruka=kontekst");
  const metadata=await auditRequestMetadata();
  const ok=await prisma.$transaction(async tx=>{
    await requireAccountingAgency(tx,agency,company,"ZAVRSNI_RACUN");
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${target}::uuid AND firma_id=${company}::uuid FOR UPDATE`;
    const current=await tx.poslovnaGodina.findFirst({where:{id:target,firma_id:company,zakljucena:false,
      firma:{agencija_id:agency,is_deleted:false,aktivan:true}}});
    if(!current) return false;
    const previous=await tx.poslovnaGodina.findFirst({where:{firma_id:company,godina:current.godina-1}});
    if(!previous) return false;
    const {entries}=await comparison(tx,{agency,company,year:previous.id},target);
    const item=entries.find(e=>e.token===form.get("token"));
    if(!item) return false;
    const parts:Record<string,unknown>={};
    try {
      for(const k of keys) if(item.source[k]) parts[k]=JSON.parse(text(form.get(k)));
    } catch { return false; }
    const raspodjela=validateComparison(item.source,item.map,parts);
    if(!raspodjela) return false;
    const where={agencija_id:agency,firma_id:company,poslovna_godina_id:target,
      iz_plan_id:item.source.plan,u_plan_id:item.map.to,sifra:item.source.sifra};
    const old=await tx.uporednaRaspodjela.findFirst({where});
    const data={raspodjela,verzija:item.version};
    const saved=old?await tx.uporednaRaspodjela.update({where:{id:old.id},data})
      :await tx.uporednaRaspodjela.create({data:{...where,...data}});
    await auditLogInTransaction(tx,{korisnikId:user.id,agencijaId:agency,firmaId:company,modul:"zavrsni_racun",
      akcija:"rasporedi_uporedna_konta",tipEntiteta:"UporednaRaspodjela",entitetId:saved.id,
      staraVrijednost:old,novaVrijednost:saved},metadata);
    return true;
  },{isolationLevel:"Serializable",timeout:15000});
  revalidatePath(path);
  revalidatePath("/agencija/zavrsni-racun/obrasci");
  redirect(path+"?poruka="+(ok?"ok":"provjera"));
}
