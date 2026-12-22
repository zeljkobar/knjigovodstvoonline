"use server";

import { requireAccountingAgency } from "@/lib/accounting-restriction";
import { requireAccountingWrite } from "@/lib/accounting-write";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { auditLog, auditLogInTransaction } from "@/lib/audit";
import { accountOverrideTypes } from "@/lib/account-plan";
import { requireAnyRole } from "@/lib/auth";
import { formatJournalCode, journalStatuses } from "@/lib/journals";
import { openingBalanceJournalType } from "@/lib/opening-balance";
import { pdvReturnStatuses } from "@/lib/pdv";
import { hasPermission, type PermissionAction } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { PayrollJournalError, reopenPayrollJournal } from "@/lib/payroll-journal";
import { BankStatementError, reopenBankStatement } from "@/lib/bank-statement-lifecycle";
import { postPayrollCalculation } from "../plate/actions";
import { manualBankActor, postManualBankJournal } from "@/lib/bank-manual-journal";

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function nullableValue(formData: FormData, key: string) {
  const data = value(formData, key);

  return data || null;
}

function redirectJournals(message: string, nalogId?: string): never {
  const params = new URLSearchParams({
    poruka: message
  });

  if (nalogId) {
    params.set("nalog", nalogId);
  }

  redirect(`/agencija/nalozi?${params.toString()}`);
}

function redirectNewJournal(message: string, detail?: string): never {
  const params = new URLSearchParams({
    poruka: message
  });

  if (detail) {
    params.set("detalj", detail);
  }

  redirect(`/agencija/nalozi/novi?${params.toString()}`);
}

function redirectJournalDetail(
  nalogId: string,
  message: string,
  detail?: string
): never {
  const params = new URLSearchParams({
    poruka: message
  });

  if (detail) {
    params.set("detalj", detail);
  }

  redirect(`/agencija/nalozi/${nalogId}?${params.toString()}`);
}

function journalError(error: Error) {
  const [message, detail] = error.message.split(":");

  return {
    message: message || "nalog_greska",
    detail
  };
}

function parseDate(formData: FormData, key: string) {
  const data = value(formData, key);

  if (!data) {
    return null;
  }

  return new Date(`${data}T00:00:00.000Z`);
}

function parseLineDate(value: string) {
  if (!value) {
    return null;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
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

function parseJournalLines(formData: FormData) {
  const accountCodes = formData.getAll("konto_sifra").map((item) => String(item).trim());
  const descriptions = formData.getAll("stavka_opis").map((item) => String(item).trim());
  const documentNumbers = formData.getAll("broj_dokumenta").map((item) => String(item).trim());
  const documentDates = formData.getAll("datum_dokumenta").map((item) => String(item).trim());
  const dueDates = formData.getAll("datum_valute").map((item) => String(item).trim());
  const debitValues = formData.getAll("duguje").map((item) => String(item));
  const creditValues = formData.getAll("potrazuje").map((item) => String(item));
  const partnerIds = formData.getAll("komitent_id").map((item) => String(item).trim());
  const lines = [];

  for (let index = 0; index < accountCodes.length; index += 1) {
    const accountCode = accountCodes[index] ?? "";
    const description = descriptions[index] ?? "";
    const documentNumber = documentNumbers[index] || null;
    const documentDate = parseLineDate(documentDates[index] ?? "");
    const dueDate = parseLineDate(dueDates[index] ?? "");
    const debit = parseMoneyToCents(debitValues[index] ?? "");
    const credit = parseMoneyToCents(creditValues[index] ?? "");
    const partnerId = partnerIds[index] || null;

    if (
      !accountCode &&
      !partnerId &&
      !description &&
      !documentNumber &&
      !documentDates[index] &&
      !dueDates[index] &&
      !debitValues[index] &&
      !creditValues[index]
    ) {
      continue;
    }

    if (
      !accountCode ||
      debit === null ||
      credit === null ||
      documentDate === undefined ||
      dueDate === undefined
    ) {
      return {
        error: "stavke_nevalidne" as const,
        lines: []
      };
    }

    if ((debit > 0 && credit > 0) || (debit === 0 && credit === 0)) {
      return {
        error: "stavka_iznos" as const,
        lines: []
      };
    }

    lines.push({
      accountCode,
      description,
      documentDate,
      documentNumber,
      dueDate,
      debit,
      credit,
      partnerId,
      lineNumber: lines.length + 1
    });
  }

  if (lines.length === 0) {
    return {
      error: "stavke_obavezne" as const,
      lines: []
    };
  }

  return {
    error: null,
    lines
  };
}

async function getUserCompanyAccess(firmaId: string, poslovnaGodinaId?: string) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);

  if (!user.agencija_id) {
    return {
      user,
      firma: null,
      poslovnaGodina: null
    };
  }

  const firma = await prisma.firma.findFirst({
    where: {
      id: firmaId,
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
      naziv: true,
      agencija_id: true
    }
  });

  const poslovnaGodina =
    firma && poslovnaGodinaId
      ? await prisma.poslovnaGodina.findFirst({
          where: {
            id: poslovnaGodinaId,
            firma_id: firma.id
          },
          select: {
            id: true,
            godina: true,
            zakljucena: true
          }
        })
      : null;

  return {
    user,
    firma,
    poslovnaGodina
  };
}

async function canUseJournals(
  user: Awaited<ReturnType<typeof requireAnyRole>>,
  firmaId: string,
  akcija: PermissionAction
) {
  return hasPermission(user, {
    firmaId,
    modul: "nalozi",
    akcija
  });
}

async function resolveCompanyAccount(
  tx: Prisma.TransactionClient,
  firmaId: string,
  accountCode: string
) {
  const companyAccount = await tx.firmaKonto.findUnique({
    where: {
      firma_id_sifra: {
        firma_id: firmaId,
        sifra: accountCode
      }
    },
    select: {
      id: true,
      konto_id: true,
      sifra: true,
      naziv: true,
      analitika_obavezna: true,
      override_type: true,
      aktivan: true
    }
  });

  if (companyAccount) {
    if (
      !companyAccount.aktivan ||
      companyAccount.override_type === accountOverrideTypes.deactivated
    ) {
      return null;
    }

    return companyAccount;
  }

  const baseAccount = await tx.konto.findUnique({
    where: {
      sifra: accountCode
    },
    select: {
      id: true,
      sifra: true,
      naziv: true,
      tip_konta: true,
      analitika_obavezna: true,
      sinteticki_konto: true,
      normalni_saldo: true,
      koristi_radnu_jedinicu: true,
      aktivan: true
    }
  });

  if (!baseAccount?.aktivan) {
    return null;
  }

  return tx.firmaKonto.create({
    data: {
      firma_id: firmaId,
      konto_id: baseAccount.id,
      sifra: baseAccount.sifra,
      naziv: baseAccount.naziv,
      tip_konta: baseAccount.tip_konta,
      analitika_obavezna: baseAccount.analitika_obavezna,
      sinteticki_konto: baseAccount.sinteticki_konto,
      normalni_saldo: baseAccount.normalni_saldo,
      koristi_radnu_jedinicu: baseAccount.koristi_radnu_jedinicu,
      override_type: accountOverrideTypes.baseLink,
      aktivan: true
    },
    select: {
      id: true,
      konto_id: true,
      sifra: true,
      naziv: true,
      analitika_obavezna: true,
      override_type: true,
      aktivan: true
    }
  });
}

export async function createJournal(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const firmaId = value(formData, "firma_id");
  const poslovnaGodinaId = value(formData, "poslovna_godina_id");
  const vrstaNalogaId = value(formData, "vrsta_naloga_id");
  const datum = parseDate(formData, "datum");
  const opis = nullableValue(formData, "opis");
  const poslovnaJedinicaId = nullableValue(formData, "poslovna_jedinica_id");
  const { user, firma, poslovnaGodina } = await getUserCompanyAccess(
    firmaId,
    poslovnaGodinaId
  );

  if (!firma || !poslovnaGodina || !vrstaNalogaId || !datum) {
    redirectNewJournal("nalog_obavezno");
  }

  if (!(await canUseJournals(user, firma.id, "create"))) {
    redirectNewJournal("prava");
  }

  if (poslovnaGodina.zakljucena) {
    redirectNewJournal("godina_zakljucena");
  }

  const parsedLines = parseJournalLines(formData);

  if (parsedLines.error) {
    redirectNewJournal(parsedLines.error);
  }

  const journal = await prisma.$transaction(async (tx) => {
    const journalType = await tx.vrstaNaloga.findFirst({
      where: {
        id: vrstaNalogaId,
        aktivan: true,
        OR: [
          {
            sistemska: true
          },
          {
            agencija_id: firma.agencija_id
          },
          {
            firma_id: firma.id
          }
        ]
      },
      select: {
        id: true,
        sifra: true,
        naziv: true,
        prefiks: true
      }
    });

    if (!journalType) {
      throw new Error("vrsta_nevalidna");
    }

    if (poslovnaJedinicaId) {
      const businessUnit = await tx.poslovnaJedinica.findFirst({
        where: {
          id: poslovnaJedinicaId,
          agencija_id: firma.agencija_id,
          firma_id: firma.id,
          aktivna: true,
          is_deleted: false
        },
        select: { id: true }
      });
      if (!businessUnit) throw new Error("poslovna_jedinica_nevalidna");
    }

    if (journalType.sifra === openingBalanceJournalType) {
      await tx.$executeRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(
          hashtext(${firma.id}),
          hashtext(${poslovnaGodina.id})
        )`
      );
      const existingOpeningBalance = await tx.nalog.findFirst({
        where: {
          firma_id: firma.id,
          poslovna_godina_id: poslovnaGodina.id,
          is_deleted: false,
          vrsta_naloga: {
            sifra: openingBalanceJournalType
          }
        },
        select: {
          id: true
        }
      });

      if (existingOpeningBalance) {
        throw new Error("pocetno_postoji");
      }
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
        poslovna_jedinica_id: poslovnaJedinicaId,
        vrsta_naloga_id: journalType.id,
        broj,
        sifra,
        datum,
        opis,
        status: journalStatuses.draft,
        source_type: "MANUAL",
        source_module: "MANUAL",
        kreirao_korisnik_id: user.id,
        created_by: user.id,
        updated_by: user.id
      },
      select: {
        id: true,
        sifra: true,
        broj: true,
        status: true
      }
    });

    for (const line of parsedLines.lines) {
      const account = await resolveCompanyAccount(
        tx,
        firma.id,
        line.accountCode
      );

      if (!account) {
        throw new Error("konto_nevalidno");
      }

      if (account.analitika_obavezna && !line.partnerId) {
        throw new Error(`partner_obavezan:${account.sifra}`);
      }

      await tx.stavkaNaloga.create({
        data: {
          nalog_id: nalog.id,
          konto_id: account.id,
          komitent_id: line.partnerId,
          poslovna_jedinica_id: poslovnaJedinicaId,
          duguje: centsToDecimal(line.debit),
          potrazuje: centsToDecimal(line.credit),
          opis: line.description || opis,
          broj_dokumenta: line.documentNumber,
          datum_dokumenta: line.documentDate,
          datum_valute: line.dueDate,
          redni_broj: line.lineNumber,
          created_by: user.id,
          updated_by: user.id
        }
      });
    }

    return nalog;
  }).catch((error) => {
    if (error instanceof Error) {
      const parsedError = journalError(error);

      redirectNewJournal(parsedError.message, parsedError.detail);
    }

    redirectNewJournal("nalog_greska");
  });

  await auditLog({
    korisnikId: user.id,
    agencijaId: firma.agencija_id,
    firmaId: firma.id,
    modul: "agencija.nalozi",
    akcija: "create",
    tipEntiteta: "Nalog",
    entitetId: journal.id,
    novaVrijednost: journal
  });

  revalidatePath("/agencija/nalozi");
  redirectJournalDetail(journal.id, "nalog_kreiran");
}

export async function updateDraftJournalLines(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const nalogId = value(formData, "nalog_id");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);

  if (!user.agencija_id || !nalogId) {
    redirectJournals("nalog_greska");
  }

  const nalog = await prisma.nalog.findFirst({
    where: {
      id: nalogId,
      agencija_id: user.agencija_id,
      is_deleted: false,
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
      status: true,
      source_module: true,
      bankStatements: { select: { id: true } },
      poslovna_jedinica_id: true,
      poslovna_godina: {
        select: {
          zakljucena: true
        }
      }
    }
  });

  if (!nalog || nalog.bankStatements.length > 0 || nalog.status !== journalStatuses.draft || ["IZVODI", "PLATE", "OSNOVNA_SREDSTVA", "PUTNI_NALOZI", "SUPPLIER_RETURN", "agencija.robno.avansni-racuni"].includes(nalog.source_module ?? "")) {
    redirectJournals("nalog_greska");
  }

  if (!(await canUseJournals(user, nalog.firma_id, "update"))) {
    redirectJournalDetail(nalog.id, "prava");
  }

  if (nalog.poslovna_godina.zakljucena) {
    redirectJournalDetail(nalog.id, "godina_zakljucena");
  }

  const parsedLines = parseJournalLines(formData);

  if (parsedLines.error) {
    redirectJournalDetail(nalog.id, parsedLines.error);
  }

  await prisma.$transaction(async (tx) => {
    await tx.stavkaNaloga.deleteMany({
      where: {
        nalog_id: nalog.id
      }
    });

    for (const line of parsedLines.lines) {
      const account = await resolveCompanyAccount(
        tx,
        nalog.firma_id,
        line.accountCode
      );

      if (!account) {
        throw new Error("konto_nevalidno");
      }

      if (account.analitika_obavezna && !line.partnerId) {
        throw new Error(`partner_obavezan:${account.sifra}`);
      }

      await tx.stavkaNaloga.create({
        data: {
          nalog_id: nalog.id,
          konto_id: account.id,
          komitent_id: line.partnerId,
          poslovna_jedinica_id: nalog.poslovna_jedinica_id,
          duguje: centsToDecimal(line.debit),
          potrazuje: centsToDecimal(line.credit),
          opis: line.description,
          broj_dokumenta: line.documentNumber,
          datum_dokumenta: line.documentDate,
          datum_valute: line.dueDate,
          redni_broj: line.lineNumber,
          created_by: user.id,
          updated_by: user.id
        }
      });
    }

    await tx.nalog.update({
      where: {
        id: nalog.id
      },
      data: {
        updated_by: user.id
      }
    });
  }).catch((error) => {
    if (error instanceof Error) {
      const parsedError = journalError(error);

      redirectJournalDetail(nalog.id, parsedError.message, parsedError.detail);
    }

    redirectJournalDetail(nalog.id, "nalog_greska");
  });

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: nalog.firma_id,
    modul: "agencija.nalozi",
    akcija: "update_lines",
    tipEntiteta: "Nalog",
    entitetId: nalog.id
  });

  revalidatePath("/agencija/nalozi");
  revalidatePath(`/agencija/nalozi/${nalog.id}`);
  redirectJournalDetail(nalog.id, "stavke_sacuvane");
}

export async function postJournal(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const nalogId = value(formData, "nalog_id");
  const returnTo = value(formData, "return_to");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  if (!user.agencija_id || !/^[0-9a-f-]{36}$/i.test(nalogId)) redirectJournals("nalog_greska");
  const scope = {
    id: nalogId, agencija_id: user.agencija_id, is_deleted: false,
    firma: { is_deleted: false, aktivan: true, ...(user.rola === "admin_agencije" ? {} : {
      korisnici: { some: { korisnik_id: user.id, is_deleted: false } }
    }) }
  };
  const source = await prisma.nalog.findFirst({ where: scope, select: { firma_id: true, poslovna_godina_id: true, source_module: true, source_type: true, izvorni_dokument_id: true, bankStatements: { select: { id: true, journal_mode: true } } } });
  if (!source) redirectJournals("nalog_greska");
  if (!(await canUseJournals(user, source.firma_id, "post"))) redirectJournalDetail(nalogId, "prava");

  if (source.source_module === "IZVODI" || source.source_type === "BANK_STATEMENT" || source.bankStatements.length > 0) {
    const statement = source.bankStatements[0];
    if (!statement || statement.journal_mode !== "MANUAL" || value(formData, "statement_id") !== statement.id || value(formData, "journal_id") !== nalogId) redirectJournalDetail(nalogId, "izvod_uredjivanje");
    try {
      const actor = await manualBankActor();
      if (actor.companyId !== source.firma_id || actor.yearId !== source.poslovna_godina_id) throw new BankStatementError("izvod_greska");
      await postManualBankJournal(actor, formData);
    } catch (error) {
      if (error instanceof BankStatementError) redirectJournalDetail(nalogId, error.message);
      throw error;
    }
    revalidatePath("/agencija/nalozi", "layout");
    revalidatePath("/agencija/izvodi", "layout");
    revalidatePath("/agencija/racuni", "layout");
    revalidatePath("/agencija/izvjestaji", "layout");
    redirectJournalDetail(nalogId, "nalog_proknjizen");
  }
  if (source.source_module === "PLATE" || source.source_type === "PAYROLL") {
    if (!source.izvorni_dokument_id) redirectJournalDetail(nalogId, "nalog_greska");
    const payrollForm = new FormData();
    payrollForm.set("nalog_id", nalogId);
    payrollForm.set("obracun_id", source.izvorni_dokument_id);
    return postPayrollCalculation(payrollForm);
  }

  const result = await prisma.$transaction(async (tx) => {
    // Re-read all posting preconditions under locks; two requests cannot post twice.
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${source.poslovna_godina_id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM nalozi WHERE id=${nalogId}::uuid FOR UPDATE`;
    const journal = await tx.nalog.findFirst({ where: scope, include: {
      poslovna_godina: true, stavke: { include: { firma_konto: true } }
    } });
    if (!journal || journal.status !== journalStatuses.draft || ["IZVODI", "OSNOVNA_SREDSTVA", "PUTNI_NALOZI", "SUPPLIER_RETURN"].includes(journal.source_module ?? "")) return "nalog_greska";
    if (journal.poslovna_godina.zakljucena) return "godina_zakljucena";
    if (journal.datum < journal.poslovna_godina.datum_od || journal.datum > journal.poslovna_godina.datum_do) return "nalog_datum";
    const periods = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${journal.firma_id}::uuid AND datum_od<=${journal.datum} AND datum_do>=${journal.datum} FOR UPDATE`;
    if (periods.some(period => period.status === "LOCKED")) {
      const protectedJournal = await tx.$queryRaw<Array<{ protected: boolean }>>`SELECT
        EXISTS(SELECT 1 FROM stavke_naloga s WHERE s.nalog_id=${journal.id}::uuid AND pdv_account_protected(${journal.firma_id}::uuid,s.konto_id))
        OR EXISTS(SELECT 1 FROM kif_entries WHERE journal_id=${journal.id}::uuid)
        OR EXISTS(SELECT 1 FROM kuf_entries WHERE journal_id=${journal.id}::uuid)
        OR EXISTS(SELECT 1 FROM pdv_prijave WHERE journal_id=${journal.id}::uuid) AS protected`;
      if (protectedJournal[0]?.protected) return "pdv_period_zakljucan";
    }
    const totalDebit = journal.stavke.reduce((sum, line) => sum.add(line.duguje), new Prisma.Decimal(0));
    const totalCredit = journal.stavke.reduce((sum, line) => sum.add(line.potrazuje), new Prisma.Decimal(0));
    if (totalDebit.isZero() || !totalDebit.equals(totalCredit)) return "nalog_nije_balansiran";
    for (const line of journal.stavke) {
      if (line.firma_konto.firma_id !== journal.firma_id || !line.firma_konto.aktivan || line.firma_konto.override_type === "DEACTIVATED" || (line.firma_konto.tip_konta !== "analiticko" || line.firma_konto.sifra.trim().length < 4)) return "konto_nevalidno";
      if (line.firma_konto.analitika_obavezna && !line.komitent_id) return "partner_obavezan";
      if (!line.duguje.isZero() && !line.potrazuje.isZero()) return "stavka_iznos";
      if (line.komitent_id && !await tx.komitent.findFirst({ where: { id: line.komitent_id, OR: [
        { agencija_id: null }, { agencija_id: user.agencija_id, firma_id: null },
        { agencija_id: user.agencija_id, firma_id: journal.firma_id }
      ] } })) return "partner_obavezan";
      if (line.firma_konto.koristi_radnu_jedinicu && (!line.poslovna_jedinica_id || !await tx.poslovnaJedinica.findFirst({ where: {
        id: line.poslovna_jedinica_id, firma_id: journal.firma_id, agencija_id: user.agencija_id!, aktivna: true, is_deleted: false
      } }))) return "poslovna_jedinica_obavezna";
    }
    await requireAccountingAgency(prisma, user.agencija_id!);
    const posted = await tx.nalog.update({ where: { id: journal.id }, data: {
      status: journalStatuses.posted, datum_knjizenja: new Date(), proknjizen_at: new Date(), proknjizen_by: user.id, updated_by: user.id
    }, select: { id: true, firma_id: true, status: true } });
    await tx.posAccountingBatch.updateMany({ where: { journal_id: journal.id }, data: { status: "POSTED" } });
    await auditLogInTransaction(tx, { korisnikId: user.id, agencijaId: user.agencija_id, firmaId: journal.firma_id,
      modul: "agencija.nalozi", akcija: "post", tipEntiteta: "Nalog", entitetId: journal.id, novaVrijednost: posted });
    return null;
  });
  if (result) redirectJournalDetail(nalogId, result);
  revalidatePath("/agencija/nalozi");
  revalidatePath("/agencija/racuni", "layout");
  if (returnTo === "drafts") redirect("/agencija/nalozi?status=DRAFT&poruka=nalog_proknjizen");
  redirectJournalDetail(nalogId, "nalog_proknjizen");
}

export async function reopenJournal(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const nalogId = value(formData, "nalog_id");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);

  if (!user.agencija_id || !/^[0-9a-f-]{36}$/i.test(nalogId)) {
    redirectJournals("nalog_greska");
  }

  const nalog = await prisma.nalog.findFirst({
    where: {
      id: nalogId,
      agencija_id: user.agencija_id,
      is_deleted: false,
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
      status: true,
      source_module: true,
      source_type: true,
      bankStatements: { select: { id: true } },
      poslovna_godina: {
        select: {
          zakljucena: true
        }
      }
    }
  });

  if (nalog && (nalog.source_module === "IZVODI" || nalog.source_type === "BANK_STATEMENT" || nalog.bankStatements.length > 0)) {
    try {
      await reopenBankStatement({ userId: user.id, agencyId: user.agencija_id }, { journalId: nalogId });
    } catch (error) {
      if (error instanceof BankStatementError) redirectJournalDetail(nalogId, error.message);
      throw error;
    }
    revalidatePath("/agencija/nalozi", "layout");
    revalidatePath("/agencija/izvodi", "layout");
    revalidatePath("/agencija/racuni", "layout");
    revalidatePath("/agencija/izvjestaji", "layout");
    redirectJournalDetail(nalogId, "nalog_nacrt");
  }

  if (nalog?.source_module === "PLATE") {
    try {
      await reopenPayrollJournal({ userId: user.id, agencyId: user.agencija_id }, nalogId);
    } catch (error) {
      if (error instanceof PayrollJournalError) redirectJournalDetail(nalogId, error.message);
      throw error;
    }
    revalidatePath("/agencija/nalozi");
    revalidatePath(`/agencija/nalozi/${nalogId}`);
    revalidatePath("/agencija/plate", "layout");
    revalidatePath("/agencija/izvjestaji", "layout");
    redirectJournalDetail(nalogId, "nalog_nacrt");
  }

  if (
    !nalog ||
    nalog.status !== journalStatuses.posted ||
    ["PLATE", "OSNOVNA_SREDSTVA", "PUTNI_NALOZI", "SUPPLIER_RETURN"].includes(nalog.source_module ?? "")
  ) {
    redirectJournals("nalog_greska");
  }

  if (!(await canUseJournals(user, nalog.firma_id, "update"))) {
    redirectJournalDetail(nalog.id, "prava");
  }

  if (nalog.poslovna_godina.zakljucena) {
    redirectJournalDetail(nalog.id, "godina_zakljucena");
  }

  if(await prisma.osPromjena.findFirst({where:{izvorni_nalog_id:nalog.id,status:"CONFIRMED",is_deleted:false}})) redirectJournalDetail(nalog.id,"nalog_greska");
  const draftJournal = await prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM nalozi WHERE id=${nalog.id}::uuid FOR UPDATE`);
    if(await tx.osPromjena.findFirst({where:{izvorni_nalog_id:nalog.id,status:"CONFIRMED",is_deleted:false}}))throw new Error("Nalog je izvor potvrđene promjene osnovnog sredstva.");
    return tx.nalog.update({
    where: {
      id: nalog.id,
      osPromjene:{none:{status:"CONFIRMED",is_deleted:false}}
    },
    data: {
      status: journalStatuses.draft,
      vracen_u_nacrt_at: new Date(),
      vracen_u_nacrt_by: user.id,
      updated_by: user.id
    },
    select: {
      id: true,
      firma_id: true,
      status: true
    }
  });
  });

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: draftJournal.firma_id,
    modul: "agencija.nalozi",
    akcija: "reopen",
    tipEntiteta: "Nalog",
    entitetId: draftJournal.id,
    novaVrijednost: draftJournal
  });

  revalidatePath("/agencija/nalozi");
  revalidatePath("/agencija/racuni", "layout");
  redirectJournalDetail(nalog.id, "nalog_nacrt");
}

export async function deleteJournal(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const nalogId = value(formData, "nalog_id");
  const returnTo = value(formData, "return_to");
  const reason = nullableValue(formData, "delete_reason") ?? "Obrisano iz pregleda naloga";
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);

  if (!user.agencija_id || !nalogId) {
    redirectJournals("nalog_greska");
  }

  const nalog = await prisma.nalog.findFirst({
    where: {
      id: nalogId,
      agencija_id: user.agencija_id,
      is_deleted: false,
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
      broj: true,
      sifra: true,
      status: true,
      source_module: true,
      source_type: true,
      bankStatements: { select: { id: true } },
      poslovna_godina: {
        select: {
          zakljucena: true
        }
      }
    }
  });

  if (!nalog || nalog.poslovna_godina.zakljucena) {
    redirectJournals("nalog_greska");
  }

  if (!(await canUseJournals(user, nalog.firma_id, "delete"))) {
    redirectJournals("prava");
  }

  if (nalog.bankStatements.length > 0 || nalog.status !== journalStatuses.draft || ["IZVODI", "PLATE", "OSNOVNA_SREDSTVA", "PUTNI_NALOZI", "SUPPLIER_RETURN", "agencija.robno.avansni-racuni"].includes(nalog.source_module ?? "")) {
    redirectJournals("nalog_greska");
  }

  if (nalog.source_type === "CALCULATION") {
    redirectJournals("nalog_kalkulacija");
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: nalog.firma_id,
    modul: "agencija.nalozi",
    akcija: "delete_draft",
    tipEntiteta: "Nalog",
    entitetId: nalog.id,
    staraVrijednost: {
      id: nalog.id,
      broj: nalog.broj,
      sifra: nalog.sifra,
      status: nalog.status,
      razlog: reason
    }
  });

  await prisma.$transaction(async (tx) => {
    await tx.kufEntry.updateMany({
      where: {
        journal_id: nalog.id
      },
      data: {
        posting_status: "UNPOSTED",
        journal_id: null,
        updated_by: user.id
      }
    });

    await tx.kifEntry.updateMany({
      where: {
        journal_id: nalog.id
      },
      data: {
        posting_status: "UNPOSTED",
        journal_id: null,
        updated_by: user.id
      }
    });

    await tx.pdvPrijava.updateMany({
      where: {
        journal_id: nalog.id
      },
      data: {
        status: pdvReturnStatuses.draft,
        journal_id: null,
        posted_at: null,
        posted_by: null,
        updated_by: user.id
      }
    });

    await tx.bankStatement.updateMany({
      where: {
        journal_id: nalog.id
      },
      data: {
        status: "NEEDS_REVIEW",
        journal_id: null,
        posted_at: null,
        posted_by: null,
        updated_by: user.id
      }
    });

    await tx.stavkaNaloga.deleteMany({
      where: {
        nalog_id: nalog.id
      }
    });

    await tx.nalog.delete({
      where: {
        id: nalog.id
      }
    });
  });

  revalidatePath("/agencija/nalozi");
  revalidatePath("/agencija/racuni/kuf");
  revalidatePath("/agencija/racuni/kif");
  revalidatePath("/agencija/racuni/pregled-kuf");
  revalidatePath("/agencija/racuni/pregled-kif");
  revalidatePath("/agencija/racuni/neproknjizeno");
  revalidatePath("/agencija/pdv");
  revalidatePath("/agencija/pdv/prijava");
  revalidatePath("/agencija/pdv/arhiva");
  revalidatePath("/agencija/pdv/kontrole");
  revalidatePath("/agencija/izvodi");
  revalidatePath("/agencija/izvodi/kontrole");
  revalidatePath("/agencija/izvodi/kartica-banke");
  if (returnTo === "drafts") {
    redirect("/agencija/nalozi?status=DRAFT&poruka=nalog_obrisan");
  }

  redirectJournals("nalog_obrisan");
}

export async function createJournalType(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const user = await requireAnyRole(["admin_agencije"]);
  const returnPath =
    value(formData, "return_to") === "/agencija/podesavanja/vrste-naloga"
      ? "/agencija/podesavanja/vrste-naloga"
      : "/agencija/nalozi/vrste";
  const sifra = value(formData, "sifra").toUpperCase().replace(/\s+/g, "_");
  const naziv = value(formData, "naziv");
  const prefiks = value(formData, "prefiks").toUpperCase();
  const firmaId = nullableValue(formData, "firma_id");

  if (!user.agencija_id || !sifra || !naziv || !prefiks) {
    redirect(`${returnPath}?poruka=vrsta_obavezno`);
  }

  if (firmaId) {
    const firma = await prisma.firma.findFirst({
      where: {
        id: firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false
      },
      select: {
        id: true
      }
    });

    if (!firma) {
      redirect(`${returnPath}?poruka=vrsta_greska`);
    }
  }

  const vrsta = await prisma.vrstaNaloga.create({
    data: {
      agencija_id: firmaId ? null : user.agencija_id,
      firma_id: firmaId,
      sifra,
      naziv,
      opis: nullableValue(formData, "opis"),
      sistemska: false,
      prefiks,
      aktivan: true,
      created_by: user.id,
      updated_by: user.id
    },
    select: {
      id: true,
      sifra: true,
      naziv: true
    }
  }).catch(() => null);

  if (!vrsta) {
    redirect(`${returnPath}?poruka=vrsta_postoji`);
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId,
    modul: "agencija.vrste_naloga",
    akcija: "create",
    tipEntiteta: "VrstaNaloga",
    entitetId: vrsta.id,
    novaVrijednost: vrsta
  });

  revalidatePath("/agencija/nalozi/vrste");
  revalidatePath("/agencija/podesavanja/vrste-naloga");
  redirect(`${returnPath}?poruka=vrsta_kreirana`);
}

export async function createPartner(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const firmaId = value(formData, "firma_id");
  const naziv = value(formData, "naziv");
  const pib = nullableValue(formData, "pib");
  const scope = value(formData, "scope") === "COMPANY" ? "COMPANY" : "AGENCY";
  const tipKomitenta = value(formData, "tip_komitenta") || "ostalo";

  if (!user.agencija_id || !firmaId || !naziv) {
    redirect("/agencija/nalozi/partneri?poruka=partner_obavezno");
  }

  const firma = await prisma.firma.findFirst({
    where: {
      id: firmaId,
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
    redirect("/agencija/nalozi/partneri?poruka=partner_greska");
  }

  if (!(await canUseJournals(user, firma.id, "create"))) {
    redirect("/agencija/nalozi/partneri?poruka=prava");
  }

  const partner = await prisma.$transaction(async (tx) => {
    const existingPartner = pib
      ? await tx.komitent.findFirst({
          where: {
            pib,
            OR: [
              { scope: "GLOBAL" },
              { scope: "AGENCY", agencija_id: user.agencija_id },
              { scope: "COMPANY", firma_id: firma.id }
            ]
          },
          select: {
            id: true
          }
        })
      : null;
    const komitent = existingPartner
      ? await tx.komitent.findUniqueOrThrow({
          where: {
            id: existingPartner.id
          },
          select: {
            id: true,
            naziv: true,
            pib: true
          }
        })
      : await tx.komitent.create({
          data: {
            naziv,
            scope,
            agencija_id: user.agencija_id,
            firma_id: scope === "COMPANY" ? firma.id : null,
            pib,
            maticni_broj: nullableValue(formData, "maticni_broj"),
            pdv_broj: nullableValue(formData, "pdv_broj"),
            adresa: nullableValue(formData, "adresa"),
            grad: nullableValue(formData, "grad"),
            drzava: nullableValue(formData, "drzava") ?? "Crna Gora",
            telefon: nullableValue(formData, "telefon"),
            email: nullableValue(formData, "email"),
            web_sajt: nullableValue(formData, "web_sajt"),
            is_foreign: value(formData, "is_foreign") === "1",
            country_code: nullableValue(formData, "country_code"),
            country_name: nullableValue(formData, "country_name"),
            foreign_tax_number: nullableValue(formData, "foreign_tax_number"),
            aktivan: true
          },
          select: {
            id: true,
            naziv: true,
            pib: true
          }
        });

    await tx.firmaKomitent.upsert({
      where: {
        firma_id_komitent_id: {
          firma_id: firma.id,
          komitent_id: komitent.id
        }
      },
      create: {
        firma_id: firma.id,
        komitent_id: komitent.id,
        tip_komitenta: tipKomitenta as "kupac" | "dobavljac" | "kupac_dobavljac" | "radnik" | "ostalo",
        sifra_u_firmi: nullableValue(formData, "sifra_u_firmi"),
        rok_placanja_dana: value(formData, "rok_placanja_dana")
          ? Number(value(formData, "rok_placanja_dana"))
          : null,
        napomena: nullableValue(formData, "napomena"),
        aktivan: true
      },
      update: {
        tip_komitenta: tipKomitenta as "kupac" | "dobavljac" | "kupac_dobavljac" | "radnik" | "ostalo",
        sifra_u_firmi: nullableValue(formData, "sifra_u_firmi"),
        rok_placanja_dana: value(formData, "rok_placanja_dana")
          ? Number(value(formData, "rok_placanja_dana"))
          : null,
        napomena: nullableValue(formData, "napomena"),
        aktivan: true
      }
    });

    return komitent;
  }).catch(() => null);

  if (!partner) {
    redirect("/agencija/nalozi/partneri?poruka=partner_greska");
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.partneri",
    akcija: "create",
    tipEntiteta: "Komitent",
    entitetId: partner.id,
    novaVrijednost: partner
  });

  revalidatePath("/agencija/nalozi/partneri");
  revalidatePath("/agencija/nalozi/novi");
  redirect("/agencija/nalozi/partneri?poruka=partner_sacuvan");
}

export async function updatePartner(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const firmaId = value(formData, "firma_id");
  const partnerId = value(formData, "partner_id");
  const naziv = value(formData, "naziv");
  const pib = nullableValue(formData, "pib");
  const scope = value(formData, "scope") === "COMPANY" ? "COMPANY" : "AGENCY";
  const tipKomitenta = value(formData, "tip_komitenta") || "ostalo";

  if (!user.agencija_id || !firmaId || !partnerId || !naziv) {
    redirect("/agencija/nalozi/partneri?poruka=partner_obavezno");
  }

  const firma = await prisma.firma.findFirst({
    where: {
      id: firmaId,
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
    redirect("/agencija/nalozi/partneri?poruka=partner_greska");
  }

  if (!(await canUseJournals(user, firma.id, "update"))) {
    redirect("/agencija/nalozi/partneri?poruka=prava");
  }

  const existing = await prisma.komitent.findFirst({
    where: {
      id: partnerId,
      OR: [
        {
          scope: "AGENCY",
          agencija_id: user.agencija_id
        },
        {
          scope: "COMPANY",
          firma_id: firma.id
        }
      ]
    },
    select: {
      id: true,
      naziv: true,
      pib: true,
      scope: true
    }
  });

  if (!existing) {
    redirect("/agencija/nalozi/partneri?poruka=partner_greska");
  }

  if (pib) {
    const duplicate = await prisma.komitent.findFirst({
      where: {
        pib,
        NOT: {
          id: partnerId
        },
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
            firma_id: firma.id
          }
        ]
      },
      select: {
        id: true
      }
    });

    if (duplicate) {
      redirect(`/agencija/nalozi/partneri?poruka=partner_dupli&partner=${partnerId}`);
    }
  }

  const partner = await prisma.$transaction(async (tx) => {
    const updated = await tx.komitent.update({
      where: {
        id: partnerId
      },
      data: {
        naziv,
        scope,
        agencija_id: user.agencija_id,
        firma_id: scope === "COMPANY" ? firma.id : null,
        pib,
        maticni_broj: nullableValue(formData, "maticni_broj"),
        pdv_broj: nullableValue(formData, "pdv_broj"),
        adresa: nullableValue(formData, "adresa"),
        grad: nullableValue(formData, "grad"),
        drzava: nullableValue(formData, "drzava") ?? "Crna Gora",
        telefon: nullableValue(formData, "telefon"),
        email: nullableValue(formData, "email"),
        web_sajt: nullableValue(formData, "web_sajt"),
        is_foreign: value(formData, "is_foreign") === "1",
        country_code: nullableValue(formData, "country_code"),
        country_name: nullableValue(formData, "country_name"),
        foreign_tax_number: nullableValue(formData, "foreign_tax_number"),
        aktivan: true
      },
      select: {
        id: true,
        naziv: true,
        pib: true,
        scope: true
      }
    });

    await tx.firmaKomitent.upsert({
      where: {
        firma_id_komitent_id: {
          firma_id: firma.id,
          komitent_id: updated.id
        }
      },
      create: {
        firma_id: firma.id,
        komitent_id: updated.id,
        tip_komitenta: tipKomitenta as "kupac" | "dobavljac" | "kupac_dobavljac" | "radnik" | "ostalo",
        sifra_u_firmi: nullableValue(formData, "sifra_u_firmi"),
        rok_placanja_dana: value(formData, "rok_placanja_dana")
          ? Number(value(formData, "rok_placanja_dana"))
          : null,
        napomena: nullableValue(formData, "napomena"),
        aktivan: true
      },
      update: {
        tip_komitenta: tipKomitenta as "kupac" | "dobavljac" | "kupac_dobavljac" | "radnik" | "ostalo",
        sifra_u_firmi: nullableValue(formData, "sifra_u_firmi"),
        rok_placanja_dana: value(formData, "rok_placanja_dana")
          ? Number(value(formData, "rok_placanja_dana"))
          : null,
        napomena: nullableValue(formData, "napomena"),
        aktivan: true
      }
    });

    return updated;
  }).catch(() => null);

  if (!partner) {
    redirect(`/agencija/nalozi/partneri?poruka=partner_greska&partner=${partnerId}`);
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.partneri",
    akcija: "update",
    tipEntiteta: "Komitent",
    entitetId: partner.id,
    staraVrijednost: existing,
    novaVrijednost: partner
  });

  revalidatePath("/agencija/nalozi/partneri");
  revalidatePath("/agencija/nalozi/novi");
  redirect("/agencija/nalozi/partneri?poruka=partner_izmijenjen");
}

export async function setPartnerActive(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const firmaId = value(formData, "firma_id");
  const partnerId = value(formData, "partner_id");
  const operation = value(formData, "operation");
  const restore = operation === "restore";
  const search = new URLSearchParams();
  for (const key of ["q", "scope", "porijeklo", "status", "page"]) {
    const entry = value(formData, key).slice(0, 150);
    if (entry) search.set(key, entry);
  }
  function finish(message: string): never {
    search.set("poruka", message);
    redirect(`/agencija/nalozi/partneri?${search}`);
  }
  if (!user.agencija_id || !firmaId || !partnerId || !["delete", "restore"].includes(operation)) {
    finish("partner_greska");
  }
  if (!(await canUseJournals(user, firmaId, restore ? "update" : "delete"))) finish("prava");

  const agencijaId = user.agencija_id;
  try {
    await prisma.$transaction(async (tx) => {
      const firma = await tx.firma.findFirst({
        where: {
          id: firmaId, agencija_id: agencijaId, aktivan: true, is_deleted: false,
          ...(user.rola === "admin_agencije" ? {} : {
            korisnici: { some: { korisnik_id: user.id, is_deleted: false } }
          })
        }, select: { id: true }
      });
      if (!firma) throw new Error("partner_scope");
      await tx.$queryRaw(Prisma.sql`SELECT id FROM komitenti WHERE id = ${partnerId}::uuid AND agencija_id = ${agencijaId}::uuid AND (scope = 'AGENCY' OR (scope = 'COMPANY' AND firma_id = ${firma.id}::uuid)) FOR UPDATE`);
      const where: Prisma.KomitentWhereInput = {
        id: partnerId, agencija_id: agencijaId,
        OR: [{ scope: "AGENCY" }, { scope: "COMPANY", firma_id: firma.id }]
      };
      const existing = await tx.komitent.findFirst({
        where, select: { id: true, naziv: true, scope: true, aktivan: true }
      });
      if (!existing) throw new Error("partner_scope");
      if (existing.aktivan === restore) return;
      // Keep all accounting references and historical documents intact.
      await tx.komitent.updateMany({ where, data: { aktivan: restore } });
      await auditLogInTransaction(tx, {
        korisnikId: user.id, agencijaId: agencijaId, firmaId: firma.id,
        modul: "agencija.partneri", akcija: restore ? "restore" : "delete",
        tipEntiteta: "Komitent", entitetId: existing.id,
        staraVrijednost: existing, novaVrijednost: { ...existing, aktivan: restore },
        napomena: restore ? "Vraćen dodatni partner." : "Partner uklonjen iz aktivnog izbora; istorijske veze sačuvane."
      });
    });
  } catch {
    finish("partner_greska");
  }
  revalidatePath("/agencija/nalozi/partneri");
  revalidatePath("/agencija/izvodi");
  revalidatePath("/agencija/nalozi/novi");
  finish(restore ? "partner_vracen" : "partner_obrisan");
}
