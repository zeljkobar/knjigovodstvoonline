import { planIdFor } from "@/lib/chart-period";
import { unclosedResultAccounts } from "@/lib/closing-guards";
import { closingAccounts, closingEnabled } from "@/lib/closing-accounts";
import { decimalToScaled } from "@/lib/inventory-calculation";
import { activeScheme } from "@/lib/posting-schemes";
import { pendingKifInvoices } from "@/lib/office-kif";
import { effectiveDefaultAccounts, effectiveInvoiceType, effectivePdvSettings } from "@/lib/posting-template";
import Link from "next/link";
import {
  importAccountPurposes,
  invoicePostingDefaultScope,
  invoicePostingDocumentTypes
} from "@/lib/account-plan";
import { requireAnyRole } from "@/lib/auth";
import { financialReportTypes } from "@/lib/financial-reports";
import { fixedAssetFinalControls } from "@/lib/fixed-assets-final-controls";
import { formatJournalCode, journalStatuses, standardJournalTypes } from "@/lib/journals";
import { hasPermission } from "@/lib/permissions";
import { payrollStatuses } from "@/lib/payroll";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

type ControlLevel = "error" | "warning" | "success" | "info";

type ControlItem = {
  id: string;
  group: "Glavna knjiga" | "Pomoćne evidencije" | "Osnovna sredstva" | "Završni račun" | "Matični podaci";
  level: ControlLevel;
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
};

const finalAccountTypeCode = standardJournalTypes[8][0];
const openingBalanceTypeCode = standardJournalTypes[0][0];
const reportTypeLabels: Record<string, string> = {
  [financialReportTypes.balanceSheet]: "Bilans stanja",
  [financialReportTypes.incomeStatement]: "Bilans uspjeha",
  [financialReportTypes.statisticalAnnex]: "Statistički aneks"
};
const groupOrder: ControlItem["group"][] = [
  "Glavna knjiga",
  "Pomoćne evidencije",
  "Osnovna sredstva",
  "Završni račun",
  "Matični podaci"
];

const zero = BigInt(0);

function money(cents: bigint) {
  const amount = cents < zero ? -cents : cents;
  const whole = (amount / BigInt(100)).toLocaleString("sr-Latn-ME");
  return `${whole},${String(amount % BigInt(100)).padStart(2, "0")}`;
}

function balanceLabel(value: bigint) {
  if (value > zero) return `dugovni saldo ${money(value)}`;
  if (value < zero) return `potražni saldo ${money(value)}`;
  return "saldo 0,00";
}

function levelLabel(level: ControlLevel) {
  if (level === "error") return "Greška";
  if (level === "warning") return "Upozorenje";
  if (level === "success") return "U redu";
  return "Informacija";
}

function levelSymbol(level: ControlLevel) {
  if (level === "error") return "×";
  if (level === "warning") return "!";
  if (level === "success") return "✓";
  return "i";
}

export default async function ZavrsniRacunKontrolePage() {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    return (
      <div className="admin-stack">
        <header className="admin-header">
          <div>
            <h2>Kontrole završnog računa</h2>
            <p>Izaberite firmu i poslovnu godinu u gornjoj traci.</p>
          </div>
        </header>
      </div>
    );
  }

  const agencijaId = user.agencija_id;
  const firmaId = workContext.firmaId;
  const poslovnaGodinaId = workContext.poslovnaGodinaId;
  const [allowed, firma, godina] = await Promise.all([
    hasPermission(user, {
      firmaId,
      modul: "zavrsni_racun",
      akcija: "view"
    }),
    prisma.firma.findFirst({
      where: {
        id: firmaId,
        agencija_id: agencijaId,
        aktivan: true,
        is_deleted: false,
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
        pib: true,
        maticni_broj: true,
        sifra_djelatnosti: true,
        adresa: true,
        grad: true,
        pdv_obveznik: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: poslovnaGodinaId,
        firma_id: firmaId
      },
      select: {
        id: true,
        godina: true,
        datum_od: true,
        datum_do: true,
        zakljucena: true
      }
    })
  ]);

  if (!allowed) {
    return (
      <div className="admin-stack">
        <section className="admin-card">
          <p className="empty-state">Nemate pravo za pregled kontrola završnog računa.</p>
        </section>
      </div>
    );
  }

  if (!firma || !godina) {
    return null;
  }

  const planId = await planIdFor(prisma, godina.datum_do);
  const scheme = await activeScheme(prisma, firmaId, planId);
  const fullClosing = closingEnabled(planId, scheme);
  const closing = closingAccounts(scheme);
  const resultAccountCodes = fullClosing ? Object.values(closing) : [closing.expense, closing.income];
  // Historical journals may not carry the agency on their header.
  const journalScope = {
    firma: { agencija_id: agencijaId },
    OR: [{ agencija_id: agencijaId }, { agencija_id: null }],
    firma_id: firmaId,
    poslovna_godina_id: poslovnaGodinaId,
    is_deleted: false
  };
  const postedJournalWhere = { ...journalScope, status: journalStatuses.posted };
  const activeRecordScope = {
    agencija_id: agencijaId,
    firma_id: firmaId,
    poslovna_godina_id: poslovnaGodinaId
  } as const;

  const [
    postedJournals,
    postedJournalTotals,
    draftJournalCount,
    missingPartnerCount,
    unpostedKifCount,
    unpostedKufCount,
    pendingCalculationCount,
    pendingInvoiceCount,
    pendingStatementCount,
    pendingPayrollCount,
    pdvPeriods,
    finalJournals,
    postedAccountTotals,
    openByDimension,
    companyAccounts,
    invoiceBookTypes,
    pdvSettings,
    importVatDefaults,
    reportTemplates,
    manualCorrectionCount,
    archiveCount,
    globalResultAccounts,
    companyResultAccounts,
    previousYear
  ] = await Promise.all([
    prisma.nalog.findMany({
      where: postedJournalWhere,
      orderBy: [{ datum: "asc" }, { broj: "asc" }],
      select: {
        id: true,
        sifra: true,
        broj: true,
        datum: true,
        proknjizen_at: true,
        created_at: true,
        vrsta_naloga: {
          select: {
            sifra: true,
            prefiks: true
          }
        },
        _count: {
          select: {
            stavke: true
          }
        }
      }
    }),
    prisma.stavkaNaloga.groupBy({
      by: ["nalog_id"],
      where: {
        firma_konto: { firma_id: firmaId },
        nalog: postedJournalWhere
      },
      _max: { created_at: true },
      _sum: {
        duguje: true,
        potrazuje: true
      }
    }),
    prisma.nalog.count({
      where: {
        ...journalScope,
        status: journalStatuses.draft
      }
    }),
    prisma.stavkaNaloga.count({
      where: {
        komitent_id: null,
        firma_konto: {
          firma_id: firmaId,
          analitika_obavezna: true
        },
        nalog: postedJournalWhere
      }
    }),
    prisma.kifEntry.count({
      where: {
        ...activeRecordScope,
        is_deleted: false,
        posting_status: {
          not: "POSTED"
        }
      }
    }),
    prisma.kufEntry.count({
      where: {
        ...activeRecordScope,
        is_deleted: false,
        posting_status: {
          not: "POSTED"
        }
      }
    }),
    prisma.kalkulacija.count({
      where: {
        ...activeRecordScope,
        status: "WAITING_KUF",
        kuf_entry_id: null,
        is_deleted: false
      }
    }),
    prisma.fiskalniIzlazniRacun.count({
      where: pendingKifInvoices(activeRecordScope)
    }),
    prisma.bankStatement.count({
      where: {
        ...activeRecordScope,
        is_deleted: false,
        status: {
          not: "POSTED"
        }
      }
    }),
    prisma.plateObracun.count({
      where: {
        ...activeRecordScope,
        is_deleted: false,
        status: {
          notIn: [payrollStatuses.posted, payrollStatuses.locked, payrollStatuses.deleted]
        }
      }
    }),
    prisma.pdvPeriod.findMany({
      where: activeRecordScope,
      orderBy: {
        mjesec: "asc"
      },
      select: {
        mjesec: true,
        status: true
      }
    }),
    prisma.nalog.findMany({
      where: {
        ...journalScope,
        vrsta_naloga: {
          sifra: finalAccountTypeCode
        }
      },
      select: {
        id: true,
        sifra: true,
        status: true
      }
    }),
    prisma.stavkaNaloga.groupBy({
      by: ["konto_id"],
      where: {
        firma_konto: { firma_id: firmaId },
        nalog: postedJournalWhere
      },
      _sum: {
        duguje: true,
        potrazuje: true
      }
    }),
    fullClosing ? unclosedResultAccounts(prisma, agencijaId, firmaId, poslovnaGodinaId) : [],
    prisma.firmaKonto.findMany({
      // Include posted balances even if a plan changed during the year.
      where: { firma_id: firmaId },
      select: {
        id: true,
        plan_id: true,
        sifra: true,
        naziv: true
      }
    }),
    prisma.racunVrsta.findMany({
      where: {
        agencija_id: agencijaId,
        firma_id: firmaId,
        aktivna: true,
        dokument_tip: {
          in: [invoicePostingDocumentTypes.kif, invoicePostingDocumentTypes.kuf]
        }
      },
      select: {
        id: true,
        dokument_tip: true,
        sifra: true,
        naziv: true,
        kontiranjePravila: {
          where: {
            aktivno: true,
            polje_sifra: {
              startsWith: "PDV_"
            },
            sifra_konta: {
              not: null
            }
          },
          select: {
            polje_naziv: true,
            sifra_konta: true
          }
        }
      }
    }),
    prisma.pdvPodesavanja.findUnique({
      where: {
        firma_id_poslovna_godina_id: {
          firma_id: firmaId,
          poslovna_godina_id: poslovnaGodinaId
        }
      },
      select: {
        izlazni_pdv_konto: {
          select: {
            sifra: true
          }
        },
        ulazni_pdv_konto: {
          select: {
            sifra: true
          }
        },
        pravila: {
          where: {
            aktivno: true,
            OR: [
              { polje_sifra: { startsWith: "OUTPUT_VAT_" } },
              { polje_sifra: { startsWith: "INPUT_VAT_" } },
              { polje_sifra: { in: ["IMPORT_VAT", "PAUSAL_VAT"] } }
            ]
          },
          select: {
            polje_naziv: true,
            konto: {
              select: {
                sifra: true
              }
            }
          }
        }
      }
    }),
    effectiveDefaultAccounts(prisma, {
      where: {
        firma_id: firmaId,
        dokument_tip: invoicePostingDocumentTypes.general,
        podvrsta: invoicePostingDefaultScope.subtype,
        pdv_stopa_sifra: invoicePostingDefaultScope.vatRate,
        namjena: importAccountPurposes.customsVat
      },
      select: {
        sifra_konta: true
      }
    }),
    prisma.finansijskiIzvjestajSablon.findMany({
      where: {
        tip_sifra: {
          in: Object.keys(reportTypeLabels)
        },
        OR: [
          {
            agencija_id: agencijaId,
            firma_id: firmaId
          },
          {
            sistemski: true,
            agencija_id: null,
            firma_id: null
          }
        ]
      },
      select: {
        tip_sifra: true,
        sistemski: true,
        firma_id: true,
        _count: {
          select: {
            pozicije: true
          }
        }
      }
    }),
    prisma.finansijskiIzvjestajKorekcija.count({
      where: activeRecordScope
    }),
    prisma.finansijskiIzvjestajArhiva.count({
      where: activeRecordScope
    }),
    prisma.konto.findMany({
      where: { plan_id: planId,
        sifra: {
          in: resultAccountCodes
        },
        aktivan: true,
        tip_konta: "analiticko",
        analitika_obavezna: false
      },
      select: {
        sifra: true,
        aktivan: true
      }
    }),
    prisma.firmaKonto.findMany({
      where: { plan_id: planId,
        firma_id: firmaId,
        sifra: {
          in: resultAccountCodes
        }
      },
      select: {
        sifra: true,
        aktivan: true,
        override_type: true,
        tip_konta: true,
        analitika_obavezna: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        firma_id: firmaId,
        godina: {
          lt: godina.godina
        }
      },
      orderBy: {
        godina: "desc"
      },
      select: {
        godina: true
      }
    })
  ]);

  const totalsByJournal = new Map(
    postedJournalTotals.map((row) => [
      row.nalog_id,
      {
        debit: decimalToScaled(row._sum.duguje ?? 0, 2),
        credit: decimalToScaled(row._sum.potrazuje ?? 0, 2),
        lastLine: row._max.created_at
      }
    ])
  );
  const totals = Array.from(totalsByJournal.values());
  const totalDebit = totals.reduce((sum, row) => sum + row.debit, zero);
  const totalCredit = totals.reduce((sum, row) => sum + row.credit, zero);
  const emptyPostedJournals = postedJournals.filter((journal) => journal._count.stavke === 0);
  const unbalancedJournals = postedJournals.filter((journal) => {
    const amounts = totalsByJournal.get(journal.id);
    return amounts?.debit !== amounts?.credit;
  });
  const journalsOutsidePeriod = postedJournals.filter(
    (journal) => journal.datum < godina.datum_od || journal.datum > godina.datum_do
  );
  const openingBalanceCount = postedJournals.filter(
    (journal) => journal.vrsta_naloga.sifra === openingBalanceTypeCode
  ).length;
  const journalLabel = (journal: (typeof postedJournals)[number]) =>
    journal.sifra ||
    formatJournalCode(journal.vrsta_naloga.prefiks, godina.godina, journal.broj);
  const abbreviatedJournals = (journals: typeof postedJournals) =>
    journals
      .slice(0, 3)
      .map(journalLabel)
      .join(", ");

  const postedBalanceByAccountId = new Map(
    postedAccountTotals.map((row) => [
      row.konto_id,
      decimalToScaled(row._sum.duguje ?? 0, 2) - decimalToScaled(row._sum.potrazuje ?? 0, 2)
    ])
  );
  const companyAccountByCode = new Map(companyAccounts
    .filter((account) => account.plan_id === planId)
    .map((account) => [account.sifra, account]));
  const accountBalances = companyAccounts.map((account) => ({
    ...account,
    balance: postedBalanceByAccountId.get(account.id) ?? zero
  }));
  const classes = fullClosing ? "5, 6 i 7" : "5 i 6";
  const unclosedCodes = new Set(openByDimension.map(row => row.accountCode));
  const openClassAccounts = accountBalances.filter(account => fullClosing
    ? unclosedCodes.has(account.sifra)
    : account.balance !== zero && /^[56]/.test(account.sifra) && !resultAccountCodes.includes(account.sifra)
  );
  const openingDifference = accountBalances
    .filter((account) => /^[0-4]/.test(account.sifra))
    .reduce((sum, account) => sum + account.balance, zero);
  const wrongNatureAccounts = accountBalances.filter(
    (account) =>
      (account.sifra.startsWith("5") && account.balance < zero) ||
      (account.sifra.startsWith("6") && account.balance > zero)
  );

  const vatAccountSources = new Map<string, Set<string>>();
  const registerVatAccount = (code: string | null | undefined, source: string) => {
    const normalizedCode = code?.trim();
    if (!normalizedCode) return;

    const sources = vatAccountSources.get(normalizedCode) ?? new Set<string>();
    sources.add(source);
    vatAccountSources.set(normalizedCode, sources);
  };

  for (const bookType of invoiceBookTypes) {
    const effective = await effectiveInvoiceType(prisma, firmaId, bookType.id);
    for (const rule of effective?.kontiranjePravila.filter(rule => rule.polje_sifra.startsWith("PDV_")) ?? bookType.kontiranjePravila) {
      registerVatAccount(
        rule.sifra_konta,
        `${bookType.dokument_tip} ${bookType.sifra} · ${rule.polje_naziv}`
      );
    }
  }
  const effectivePdv = await effectivePdvSettings(prisma, firmaId, poslovnaGodinaId);
  registerVatAccount((effectivePdv ?? pdvSettings)?.izlazni_pdv_konto?.sifra, "PDV prijava · izlazni PDV");
  registerVatAccount((effectivePdv ?? pdvSettings)?.ulazni_pdv_konto?.sifra, "PDV prijava · ulazni PDV");
  for (const rule of effectivePdv?.pravila.filter(rule => /^(OUTPUT_VAT_|ADVANCE_VAT_|PAID_ADVANCE_|FOREIGN_|INPUT_VAT_|IMPORT_VAT|PAUSAL_VAT)/.test(rule.polje_sifra)) ?? pdvSettings?.pravila ?? []) {
    registerVatAccount(rule.konto?.sifra, `PDV prijava · ${rule.polje_naziv}`);
  }
  for (const account of importVatDefaults) {
    registerVatAccount(account.sifra_konta, "KUF uvoz · carinski PDV");
  }

  const configuredVatAccounts = [...vatAccountSources.entries()].map(([code, sources]) => {
    const account = companyAccountByCode.get(code);
    return {
      code,
      sources: [...sources],
      account,
      balance: account ? (postedBalanceByAccountId.get(account.id) ?? zero) : zero
    };
  });
  const unclosedVatAccounts = configuredVatAccounts.filter(
    (account) => account.balance !== zero
  );
  const postedFinalJournals = postedJournals.filter(
    (journal) => journal.vrsta_naloga.sifra === finalAccountTypeCode
  );
  const draftFinalJournals = finalJournals.filter(
    (journal) => journal.status === journalStatuses.draft
  );
  const incompletePdvPeriods = pdvPeriods.filter(
    (period) => !["LOCKED", "POSTED", "SUBMITTED"].includes(period.status)
  );
  const missingReportTemplates = Object.entries(reportTypeLabels).filter(([type]) => {
    const companyTemplate = reportTemplates.find(
      (template) => template.tip_sifra === type && template.firma_id === firmaId
    );
    const systemTemplate = reportTemplates.find(
      (template) => template.tip_sifra === type && template.sistemski
    );
    const effectiveTemplate = companyTemplate ?? systemTemplate;
    return !effectiveTemplate || effectiveTemplate._count.pozicije === 0;
  });
  const missingResultAccounts = resultAccountCodes.filter((code) => {
    const companyAccount = companyResultAccounts.find((account) => account.sifra === code);
    if (companyAccount) return !companyAccount.aktivan || companyAccount.override_type === "DEACTIVATED" ||
      companyAccount.tip_konta !== "analiticko" || companyAccount.analitika_obavezna;
    return !globalResultAccounts.some((account) => account.sifra === code && account.aktivan);
  });
  const missingCompanyFields = [
    ["PIB", firma.pib],
    ["matični broj", firma.maticni_broj],
    ["šifra djelatnosti", firma.sifra_djelatnosti],
    ["adresa", firma.adresa],
    ["grad", firma.grad]
  ]
    .filter(([, value]) => !value?.trim())
    .map(([label]) => label);

  const missingBusinessUnitLines = await prisma.stavkaNaloga.findMany({
    where: {
      poslovna_jedinica_id: null,
      nalog: postedJournalWhere,
      firma_konto: { firma_id: firmaId, koristi_radnu_jedinicu: true }
    },
    select: { firma_konto: { select: { sifra: true } } }
  });
  const missingBusinessUnitAccounts = Array.from(
    new Set(missingBusinessUnitLines.map((line) => line.firma_konto.sifra))
  ).sort();

  const controls: ControlItem[] = [];
  const addControl = (control: ControlItem) => controls.push(control);
  controls.push(...await fixedAssetFinalControls(prisma, activeRecordScope, godina.datum_od, godina.datum_do,
    await hasPermission(user, { firmaId, modul: "osnovna_sredstva", akcija: "view" })));

  if (postedJournals.length === 0) {
    addControl({
      id: "posted-journals",
      group: "Glavna knjiga",
      level: "warning",
      title: "Nema proknjiženih naloga",
      description: "Bruto bilans i obrasci nemaju proknjižene podatke za izabranu godinu.",
      actionHref: "/agencija/nalozi",
      actionLabel: "Pregled naloga"
    });
  } else if (unbalancedJournals.length > 0) {
    addControl({
      id: "journal-balance",
      group: "Glavna knjiga",
      level: "error",
      title: `${unbalancedJournals.length} proknjiženih naloga nije izbalansirano`,
      description: `${abbreviatedJournals(unbalancedJournals)}${
        unbalancedJournals.length > 3 ? " i drugi" : ""
      }. Ukupna razlika glavne knjige je ${money(totalDebit - totalCredit)}.`,
      actionHref: "/agencija/nalozi?status=POSTED",
      actionLabel: "Otvori naloge"
    });
  } else {
    addControl({
      id: "journal-balance",
      group: "Glavna knjiga",
      level: "success",
      title: "Svi proknjiženi nalozi su izbalansirani",
      description: `${postedJournals.length} naloga · duguje ${money(totalDebit)} · potražuje ${money(
        totalCredit
      )}.`,
      actionHref: "/agencija/zavrsni-racun/bruto-bilans",
      actionLabel: "Bruto bilans"
    });
  }

  addControl(
    emptyPostedJournals.length > 0
      ? {
          id: "empty-journals",
          group: "Glavna knjiga",
          level: "error",
          title: `${emptyPostedJournals.length} proknjiženih naloga nema stavke`,
          description: `${abbreviatedJournals(emptyPostedJournals)}${
            emptyPostedJournals.length > 3 ? " i drugi" : ""
          }. Proknjižen nalog mora imati stavke.`,
          actionHref: "/agencija/nalozi?status=POSTED",
          actionLabel: "Provjeri naloge"
        }
      : {
          id: "empty-journals",
          group: "Glavna knjiga",
          level: "success",
          title: "Nema praznih proknjiženih naloga",
          description: "Svaki proknjiženi nalog ima najmanje jednu stavku."
        }
  );

  addControl(
    missingBusinessUnitLines.length > 0
      ? {
          id: "missing-business-unit",
          group: "Glavna knjiga",
          level: "warning",
          title: `${missingBusinessUnitLines.length} stavki nema poslovnu jedinicu`,
          description:
            `Konta ${missingBusinessUnitAccounts.slice(0, 8).join(", ")}` +
            `${missingBusinessUnitAccounts.length > 8 ? " i druga" : ""} zahtijevaju praćenje po poslovnoj jedinici.`,
          actionHref: "/agencija/izvjestaji/rezultat-po-jedinicama",
          actionLabel: "Rezultat po jedinicama"
        }
      : {
          id: "missing-business-unit",
          group: "Glavna knjiga",
          level: "success",
          title: "Poslovne jedinice su popunjene",
          description: "Sve proknjižene stavke na kontima koja prate radnu jedinicu imaju poslovnu jedinicu."
        }
  );

  addControl(
    missingPartnerCount > 0
      ? {
          id: "analytic-partners",
          group: "Glavna knjiga",
          level: "error",
          title: `${missingPartnerCount} analitičkih stavki nema partnera`,
          description: "Stavke na kontima sa obaveznom analitikom moraju imati izabranog partnera.",
          actionHref: "/agencija/nalozi?status=POSTED",
          actionLabel: "Provjeri naloge"
        }
      : {
          id: "analytic-partners",
          group: "Glavna knjiga",
          level: "success",
          title: "Analitika partnera je potpuna",
          description: "Nema proknjiženih analitičkih stavki bez partnera."
        }
  );

  addControl(
    journalsOutsidePeriod.length > 0
      ? {
          id: "journal-dates",
          group: "Glavna knjiga",
          level: "error",
          title: `${journalsOutsidePeriod.length} naloga ima datum van poslovne godine`,
          description: `${abbreviatedJournals(journalsOutsidePeriod)}${
            journalsOutsidePeriod.length > 3 ? " i drugi" : ""
          }.`,
          actionHref: "/agencija/nalozi?status=POSTED",
          actionLabel: "Provjeri datume"
        }
      : {
          id: "journal-dates",
          group: "Glavna knjiga",
          level: "success",
          title: "Datumi naloga su u granicama godine",
          description: "Svi proknjiženi nalozi pripadaju izabranom periodu poslovne godine."
        }
  );

  addControl(
    draftJournalCount > 0
      ? {
          id: "draft-journals",
          group: "Glavna knjiga",
          level: "warning",
          title: `${draftJournalCount} naloga je ostalo u nacrtu`,
          description: "Nacrte treba proknjižiti, ispraviti ili obrisati prije završetka godine.",
          actionHref: "/agencija/nalozi?status=DRAFT",
          actionLabel: "Otvori nacrte"
        }
      : {
          id: "draft-journals",
          group: "Glavna knjiga",
          level: "success",
          title: "Nema naloga u nacrtu",
          description: "Svi aktivni nalozi su razriješeni."
        }
  );

  if (configuredVatAccounts.length === 0) {
    addControl({
      id: "vat-zero-balance-settings",
      group: "Glavna knjiga",
      level: firma.pdv_obveznik ? "warning" : "info",
      title: "Nijesu pronađena konta ulaznog i izlaznog PDV-a",
      description:
        "Kontrola salda koristi aktivne KIF/KUF šeme i izvorna konta iz šeme PDV prijave. Podesite konta da bi provjera bila potpuna.",
      actionHref: firma.pdv_obveznik
        ? "/agencija/pdv/podesavanja"
        : "/agencija/racuni/podesavanja",
      actionLabel: "Podesi konta"
    });
  } else if (unclosedVatAccounts.length === 0) {
    addControl({
      id: "vat-zero-balance",
      group: "Glavna knjiga",
      level: "success",
      title: "Konta ulaznog i izlaznog PDV-a su zatvorena",
      description: `${configuredVatAccounts.length} identifikovanih PDV konta ima saldo 0,00.`
    });
  } else {
    for (const vatAccount of unclosedVatAccounts) {
      addControl({
        id: `vat-zero-balance-${vatAccount.account?.id ?? vatAccount.code}`,
        group: "Glavna knjiga",
        level: "error",
        title: `${vatAccount.code} — PDV konto nije zatvoren`,
        description: `${vatAccount.account?.naziv ?? "Konto PDV-a"} ima ${balanceLabel(
          vatAccount.balance
        )}. Izvor podešavanja: ${vatAccount.sources.join(", ")}. Saldo mora biti 0,00.`,
        actionHref: vatAccount.account
          ? `/agencija/izvjestaji/kartice-konta?konto=${vatAccount.account.id}`
          : "/agencija/izvjestaji/kartice-konta",
        actionLabel: "Otvori karticu"
      });
    }
  }

  if (wrongNatureAccounts.length === 0) {
    addControl({
      id: "class-five-six-nature",
      group: "Glavna knjiga",
      level: "success",
      title: "Konta troškova i prihoda imaju pravilan saldo",
      description: "Klasa 5 nema potražni, a klasa 6 nema dugovni saldo."
    });
  } else {
    for (const account of wrongNatureAccounts) {
      const expected = account.sifra.startsWith("5") ? "dugovni" : "potražni";
      addControl({
        id: `class-five-six-nature-${account.id}`,
        group: "Glavna knjiga",
        level: "error",
        title: `${account.sifra} — pogrešna priroda salda`,
        description: `${account.naziv} ima ${balanceLabel(
          account.balance
        )}, a konto klase ${account.sifra[0]} mora imati ${expected} saldo ili saldo 0,00.`,
        actionHref: `/agencija/izvjestaji/kartice-konta?konto=${account.id}`,
        actionLabel: "Otvori karticu"
      });
    }
  }

  if (previousYear) {
    addControl(
      openingBalanceCount > 0
        ? {
            id: "opening-balance",
            group: "Glavna knjiga",
            level: "success",
            title: "Početno stanje postoji",
            description: `Pronađen je proknjižen nalog početnog stanja nakon ${previousYear.godina}. godine.`
          }
        : {
            id: "opening-balance",
            group: "Glavna knjiga",
            level: "warning",
            title: "Nije pronađeno proknjiženo početno stanje",
            description: `Firma ima prethodnu ${previousYear.godina}. godinu, ali aktivna godina nema POSTED nalog početnog stanja.`,
            actionHref: "/agencija/nalozi/pocetno-stanje",
            actionLabel: "Početno stanje"
          }
    );
  }

  addControl(
    unpostedKifCount + unpostedKufCount > 0
      ? {
          id: "invoice-books",
          group: "Pomoćne evidencije",
          level: "error",
          title: `${unpostedKifCount + unpostedKufCount} KIF/KUF računa nije proknjiženo`,
          description: `KIF: ${unpostedKifCount} · KUF: ${unpostedKufCount}. Evidencije moraju biti povezane sa glavnom knjigom.`,
          actionHref: "/agencija/racuni/neproknjizeno",
          actionLabel: "Neproknjiženo"
        }
      : {
          id: "invoice-books",
          group: "Pomoćne evidencije",
          level: "success",
          title: "KIF i KUF računi su proknjiženi",
          description: "Nema aktivnih neproknjiženih računa u izabranoj godini."
        }
  );

  addControl(
    pendingCalculationCount + pendingInvoiceCount > 0
      ? {
          id: "pending-source-documents",
          group: "Pomoćne evidencije",
          level: "warning",
          title: `${pendingCalculationCount + pendingInvoiceCount} dokumenata čeka KIF/KUF`,
          description: `Kalkulacije koje čekaju KUF: ${pendingCalculationCount} · izlazni računi koji čekaju KIF: ${pendingInvoiceCount}.`,
          actionHref: "/agencija",
          actionLabel: "Početni pregled"
        }
      : {
          id: "pending-source-documents",
          group: "Pomoćne evidencije",
          level: "success",
          title: "Svi završeni dokumenti su prenijeti u KIF/KUF",
          description: "Nema kalkulacija ni izlaznih računa koji čekaju preuzimanje."
        }
  );

  addControl(
    pendingStatementCount > 0
      ? {
          id: "bank-statements",
          group: "Pomoćne evidencije",
          level: "warning",
          title: `${pendingStatementCount} bankovnih izvoda nije proknjiženo`,
          description: "Provjerite stanja i neriješene stavke prije završetka godine.",
          actionHref: "/agencija/izvodi/kontrole",
          actionLabel: "Kontrole izvoda"
        }
      : {
          id: "bank-statements",
          group: "Pomoćne evidencije",
          level: "success",
          title: "Bankovni izvodi su razriješeni",
          description: "Nema aktivnih neproknjiženih izvoda za izabranu godinu."
        }
  );

  addControl(
    pendingPayrollCount > 0
      ? {
          id: "payroll",
          group: "Pomoćne evidencije",
          level: "warning",
          title: `${pendingPayrollCount} obračuna plata nije proknjiženo`,
          description: "Obračuni u nacrtu, obradi ili pregledu još nemaju završeno knjiženje.",
          actionHref: "/agencija/plate/obracun",
          actionLabel: "Obračuni plata"
        }
      : {
          id: "payroll",
          group: "Pomoćne evidencije",
          level: "success",
          title: "Obračuni plata su razriješeni",
          description: "Nema aktivnih obračuna bez završenog knjiženja."
        }
  );

  if (!firma.pdv_obveznik) {
    addControl({
      id: "pdv-periods",
      group: "Pomoćne evidencije",
      level: "info",
      title: "Firma nije PDV obveznik",
      description: "Kontrola PDV perioda nije primjenjiva."
    });
  } else if (pdvPeriods.length === 0) {
    addControl({
      id: "pdv-periods",
      group: "Pomoćne evidencije",
      level: "warning",
      title: "Nijesu pripremljeni PDV periodi",
      description: "Firma je PDV obveznik, ali za izabranu godinu nema PDV perioda.",
      actionHref: "/agencija/pdv",
      actionLabel: "PDV pregled"
    });
  } else if (incompletePdvPeriods.length > 0) {
    addControl({
      id: "pdv-periods",
      group: "Pomoćne evidencije",
      level: "warning",
      title: `${incompletePdvPeriods.length} PDV perioda nije završeno`,
      description: `Mjeseci: ${incompletePdvPeriods.map((period) => period.mjesec).join(", ")}.`,
      actionHref: "/agencija/pdv",
      actionLabel: "PDV pregled"
    });
  } else {
    addControl({
      id: "pdv-periods",
      group: "Pomoćne evidencije",
      level: "success",
      title: "PDV periodi su završeni",
      description: `${pdvPeriods.length} perioda ima završni status.`,
      actionHref: "/agencija/pdv",
      actionLabel: "PDV pregled"
    });
  }

  addControl(
    missingReportTemplates.length > 0
      ? {
          id: "report-templates",
          group: "Završni račun",
          level: "error",
          title: "Nedostaje šema finansijskih izvještaja",
          description: missingReportTemplates.map(([, label]) => label).join(", "),
          actionHref: "/agencija/zavrsni-racun/podesavanja",
          actionLabel: "Podešavanja"
        }
      : {
          id: "report-templates",
          group: "Završni račun",
          level: "success",
          title: "Šeme finansijskih izvještaja su dostupne",
          description: "Bilans stanja, Bilans uspjeha i Statistički aneks imaju aktivne pozicije.",
          actionHref: "/agencija/zavrsni-racun/obrasci",
          actionLabel: "Otvori obrasce"
        }
  );

  addControl(
    missingResultAccounts.length > 0
      ? {
          id: "result-accounts",
          group: "Završni račun",
          level: "error",
          title: "Nedostaju konta za zaključna knjiženja",
          description: `Provjerite da li su sljedeća konta aktivna, analitička i bez obavezne analitike partnera – ${missingResultAccounts.join(", ")}.`,
          actionHref: "/agencija/firme/kontni-plan",
          actionLabel: "Kontni plan"
        }
      : {
          id: "result-accounts",
          group: "Završni račun",
          level: "success",
          title: "Konta rezultata su dostupna",
          description: `Dostupna konta u planu firme – ${resultAccountCodes.join(", ")}.`
        }
  );

  if (fullClosing && postedFinalJournals.length + draftFinalJournals.length > 1) {
    addControl({
      id: "duplicate-closing",
      group: "Završni račun",
      level: "error",
      title: "Postoji više završnih naloga za istu godinu",
      description: "Provjerite nacrte i knjiženja prije prenosa početnog stanja.",
      actionHref: "/agencija/zavrsni-racun/zakljucna-knjizenja",
      actionLabel: "Pregled naloga"
    });
  }
  if (postedFinalJournals.length > 0 && openClassAccounts.length > 0) {
    addControl({
      id: "closing-journals",
      group: "Završni račun",
      level: "error",
      title: `Klase ${classes} nijesu zatvorene`,
      description: `Nakon knjiženja ZR ostao je saldo na kontima ${openClassAccounts.slice(0, 8)
        .map((account) => `${account.sifra} (${account.balance === zero ? "otvorena analitika" : balanceLabel(account.balance)})`).join(", ")}${openClassAccounts.length > 8 ? " i drugim" : ""}. Provjerite nalog prije prenosa početnog stanja.`,
      actionHref: "/agencija/zavrsni-racun/zakljucna-knjizenja",
      actionLabel: "Zaključna knjiženja"
    });
  } else if (postedFinalJournals.length === 0 && openClassAccounts.length > 0) {
    addControl({
      id: "closing-journals",
      group: "Završni račun",
      level: "warning",
      title: "Zaključna knjiženja nijesu završena",
      description: `Broj konta klasa ${classes} sa saldom za zatvaranje – ${openClassAccounts.length}.`,
      actionHref: "/agencija/zavrsni-racun/zakljucna-knjizenja",
      actionLabel: "Pripremi nalog"
    });
  } else if (postedFinalJournals.length > 0) {
    addControl({
      id: "closing-journals",
      group: "Završni račun",
      level: "success",
      title: `Klase ${classes} su zatvorene`,
      description: "Nakon knjiženja završnog naloga nema preostalog salda na provjerenim kontima.",
      actionHref: "/agencija/zavrsni-racun/zakljucna-knjizenja",
      actionLabel: "Pregled naloga"
    });
  } else {
    addControl({
      id: "closing-journals",
      group: "Završni račun",
      level: "info",
      title: `Nema salda klasa ${classes} za zatvaranje`,
      description: "Zaključni nalog trenutno nije potreban."
    });
  }

  if (postedFinalJournals.length > 0 || (postedJournals.length > 0 && openClassAccounts.length === 0)) {
    addControl({
      id: "next-opening-balance",
      group: "Završni račun",
      level: openingDifference === zero ? "success" : "error",
      title: openingDifference === zero
        ? "Klase 0–4 su u ravnoteži"
        : "Početno stanje naredne godine nije u ravnoteži",
      description: openingDifference === zero
        ? "Ukupni dugovni i potražni saldo konta za prenos su jednaki."
        : `Razlika za prenos je ${money(openingDifference)}. Provjerite bruto bilans i prenos rezultata u kapital.`,
      actionHref: "/agencija/zavrsni-racun/bruto-bilans",
      actionLabel: "Bruto bilans"
    });
  }

  if (fullClosing && postedFinalJournals.length === 1) {
    const final = postedFinalJournals[0];
    const closedAt = final.proknjizen_at ?? final.created_at;
    const later = postedJournals.filter((journal) => {
      const lastLine = totalsByJournal.get(journal.id)?.lastLine;
      return journal.id !== final.id &&
        ((journal.proknjizen_at ?? journal.created_at) > closedAt || (lastLine && lastLine > closedAt));
    });
    if (later.length > 0) {
      addControl({
        id: "post-closing-entries",
        group: "Završni račun",
        level: "warning",
        title: "Naknadni promet poslije zaključnog naloga",
        description: `Provjerite naloge ${abbreviatedJournals(later)}${later.length > 3 ? " i druge" : ""}. Ako su se iznosi promijenili, uskladite ZR i početno stanje naredne godine.`,
        actionHref: "/agencija/nalozi?status=POSTED",
        actionLabel: "Pregled naloga"
      });
    }
  }

  if (draftFinalJournals.length > 0) {
    addControl({
      id: "draft-final-journals",
      group: "Završni račun",
      level: "warning",
      title: `${draftFinalJournals.length} završnih naloga je u nacrtu`,
      description: "Provjerite i proknjižite ili uklonite ranije pripremljene završne naloge.",
      actionHref: "/agencija/zavrsni-racun/zakljucna-knjizenja",
      actionLabel: "Otvori naloge"
    });
  }

  addControl(
    manualCorrectionCount > 0
      ? {
          id: "manual-corrections",
          group: "Završni račun",
          level: "warning",
          title: `${manualCorrectionCount} ručnih korekcija u obrascima`,
          description: "Pregledajte svaku ručnu vrijednost prije arhiviranja završnog računa.",
          actionHref: "/agencija/zavrsni-racun/obrasci?edit=1",
          actionLabel: "Pregled korekcija"
        }
      : {
          id: "manual-corrections",
          group: "Završni račun",
          level: "success",
          title: "Nema ručnih korekcija obrazaca",
          description: "Svi iznosi finansijskih izvještaja trenutno dolaze iz automatskog obračuna."
        }
  );

  addControl({
    id: "archive",
    group: "Završni račun",
    level: archiveCount > 0 ? "success" : "info",
    title: archiveCount > 0 ? "Završni račun je snimljen u arhivu" : "Završni račun još nije arhiviran",
    description:
      archiveCount > 0
        ? `${archiveCount} snimljenih verzija za izabranu godinu.`
        : "Kada završite kontrole i obrasce, snimite završni račun u arhivu.",
    actionHref: archiveCount > 0 ? "/agencija/zavrsni-racun/arhiva" : "/agencija/zavrsni-racun/obrasci",
    actionLabel: archiveCount > 0 ? "Otvori arhivu" : "Otvori obrasce"
  });

  addControl(
    missingCompanyFields.length > 0
      ? {
          id: "company-data",
          group: "Matični podaci",
          level: "warning",
          title: "Matični podaci firme nijesu potpuni",
          description: `Nedostaje: ${missingCompanyFields.join(", ")}.`,
          actionHref: "/agencija/firme",
          actionLabel: "Podaci firme"
        }
      : {
          id: "company-data",
          group: "Matični podaci",
          level: "success",
          title: "Osnovni podaci firme su popunjeni",
          description: "PIB, matični broj, djelatnost i adresa dostupni su za obrasce."
        }
  );

  addControl({
    id: "year-status",
    group: "Matični podaci",
    level: godina.zakljucena ? "success" : "info",
    title: godina.zakljucena ? "Poslovna godina je zaključana" : "Poslovna godina je otvorena",
    description: godina.zakljucena
      ? "Izmjene poslovnih dokumenata za ovu godinu su blokirane."
      : "Godinu zaključajte tek nakon razrješenja kontrola i arhiviranja obrazaca."
  });

  const errorCount = controls.filter((control) => control.level === "error").length;
  const warningCount = controls.filter((control) => control.level === "warning").length;
  const successCount = controls.filter((control) => control.level === "success").length;
  const overallStatus = errorCount > 0 ? "Blokirajuće greške" : warningCount > 0 ? "Potrebna provjera" : "Spremno";

  return (
    <div className="admin-stack final-controls-page">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Završni račun / Kontrole</p>
          <h2>Kontrole završnog računa</h2>
          <p>
            {firma.naziv} · {godina.godina} · provjera prije zaključnih knjiženja i arhiviranja
          </p>
        </div>
        <div className="header-actions">
          <Link className="secondary-button" href="/agencija/zavrsni-racun/bruto-bilans">
            Bruto bilans
          </Link>
          <Link className="secondary-button" href="/agencija/zavrsni-racun/zakljucna-knjizenja">
            Zaključna knjiženja
          </Link>
          <Link className="secondary-button" href="/agencija/zavrsni-racun/obrasci">
            Obrasci
          </Link>
        </div>
      </header>

      <section className={`final-controls-overview final-controls-overview--${errorCount > 0 ? "error" : warningCount > 0 ? "warning" : "success"}`}>
        <div>
          <span>Ukupni status</span>
          <strong>{overallStatus}</strong>
          <p>
            {errorCount > 0
              ? "Otklonite blokirajuće greške prije završnih koraka."
              : warningCount > 0
                ? "Nema blokirajućih grešaka, ali otvorene stavke zahtijevaju pregled."
                : "Sve aktivne kontrole su prošle bez otvorenih stavki."}
          </p>
        </div>
        <div className="final-controls-score" aria-label="Sažetak kontrola">
          <article>
            <span>Greške</span>
            <strong>{errorCount}</strong>
          </article>
          <article>
            <span>Upozorenja</span>
            <strong>{warningCount}</strong>
          </article>
          <article>
            <span>U redu</span>
            <strong>{successCount}</strong>
          </article>
        </div>
      </section>

      {groupOrder.map((group) => {
        const groupControls = controls.filter((control) => control.group === group);
        if (groupControls.length === 0) return null;

        return (
          <section className="admin-panel final-control-group" key={group}>
            <div className="panel-header">
              <div>
                <h3>{group}</h3>
                <span>{groupControls.length} kontrola</span>
              </div>
            </div>
            <div className="final-control-list">
              {groupControls.map((control) => (
                <article
                  className={`final-control-item final-control-item--${control.level}`}
                  key={control.id}
                >
                  <span className="final-control-symbol" aria-hidden="true">
                    {levelSymbol(control.level)}
                  </span>
                  <div className="final-control-copy">
                    <span className={`status-pill final-control-status final-control-status--${control.level}`}>
                      {levelLabel(control.level)}
                    </span>
                    <h4>{control.title}</h4>
                    <p>{control.description}</p>
                  </div>
                  {control.actionHref ? (
                    <Link className="secondary-button compact-button" href={control.actionHref}>
                      {control.actionLabel ?? "Otvori"}
                    </Link>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
