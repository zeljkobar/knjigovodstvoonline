import { postingBatchSize, type PostingBatch, type PostingIssue } from "./bank-posting-batch";
import { manualBankMessages } from "./bank-manual-journal-input";
import { journalTypeScope } from "./journal-type-scope";
import { requireAutomation, AutomationDenied } from "./automation-access";
import { requireAccountingAgency } from "./accounting-restriction";
import { withPartnerAgency } from "./agency-partner-context";
import { statementIdentity } from "@/lib/bank-statement-identity";
import { invoiceSettlementPaid } from "@/lib/settlements";
import { postBankSettlements, bankSettlementProposals } from "@/lib/bank-settlements";
import { type BankStatementActor, BankStatementError, assertBankStatementAccess, assertBankJournalOwnership, lockBankStatement, refreshBankInvoicePayment, refreshBankPaymentStatuses, reopenBankStatement, syncLegacyBankStatementDraft } from "@/lib/bank-statement-lifecycle";
import { effectiveBankRules, effectiveBankSetting } from "@/lib/posting-template";
import "server-only";
import { classifyMailAttachment } from "./mail-document-policy";
import { completedMailKeys } from "@/lib/mail-import-completion";

import { attachmentHash, assertStatementAccount, normalizeStatementAccount, MailImportError, mailSourceKey, supportedStatementAttachment } from "@/lib/mail-import-policy";
import { requireImapCompany } from "@/app/agencija/izvodi/imap/access";
import { getCompanyMailConfigs } from "@/lib/company-mail-settings";
import { getMailImportAttachments, mailReference, MailError } from "@/lib/imap-mail";
import { requirePermissionForUser } from "@/lib/permissions";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { auditLog, auditLogInTransaction } from "@/lib/audit";
import { accountOverrideTypes } from "@/lib/account-plan";
import { requireAnyRole, requireRole } from "@/lib/auth";
import {
  bestBankStatementRuleForLine,
  bankStatementAmountBlockers,
  bankStatementAmountsReady,
  normalizeBankPaymentCode
} from "@/lib/bank-statement-rules";
import { formatJournalCode, journalStatuses } from "@/lib/journals";
import { hasPermission, type PermissionAction } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { postManualBankJournalInTransaction } from "@/lib/bank-manual-journal";

const bankStatementStatuses = {
  imported: "IMPORTED",
  needsReview: "NEEDS_REVIEW",
  ready: "READY",
  posted: "POSTED"
} as const;

const lineStatuses = {
  unmatched: "UNMATCHED",
  matchedPartner: "MATCHED_PARTNER",
  ready: "READY",
  needsReview: "NEEDS_REVIEW",
  ignored: "IGNORED"
} as const;

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function nullableValue(formData: FormData, key: string) {
  const data = value(formData, key);

  return data || null;
}

function redirectStatements(message: string, statementId?: string): never {
  const params = new URLSearchParams({
    poruka: message
  });

  if (statementId) {
    params.set("izvod", statementId);
  }

  redirect(`/agencija/izvodi?${params.toString()}`);
}

function parseDateInput(data: string) {
  if (!data) {
    return null;
  }

  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(data)
    ? data
    : data
        .replace(/\s+/g, "")
        .replace(/^(\d{1,2})[./](\d{1,2})[./](\d{4})\.?$/, "$3-$2-$1");
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseMoneyToCents(input: string) {
  const raw = input.trim();

  if (!raw || raw === "-") {
    return 0;
  }

  const compact = raw.replace(/\s/g, "");
  const normalized = /^-?\d{1,3}(?:,\d{3})+\.\d{2}$/.test(compact)
    ? compact.replace(/,/g, "")
    : compact
        .replace(/\.(?=\d{3}(\D|$))/g, "")
        .replace(",", ".");
  const parsed = Number(normalized);

  if (!Number.isFinite(parsed)) {
    return null;
  }

  return Math.round(parsed * 100);
}

function parseOptionalMoneyToCents(input: string) {
  return input.trim() ? parseMoneyToCents(input) : null;
}

function centsToDecimal(cents: number) {
  return (cents / 100).toFixed(2);
}

function decimalToCents(value: Prisma.Decimal | number | string | null | undefined) {
  return Math.round(Number(value ?? 0) * 100);
}

async function resolveCompanyAccount(
  tx: Prisma.TransactionClient | typeof prisma,
  firmaId: string,
  accountCode: string | null
) {
  const cleanCode = String(accountCode ?? "").trim();

  if (!cleanCode) {
    return null;
  }

  const companyAccount = await tx.firmaKonto.findUnique({
    where: {
      firma_id_sifra: {
        firma_id: firmaId,
        sifra: cleanCode
      }
    },
    select: {
      id: true,
      sifra: true,
      analitika_obavezna: true,
      override_type: true,
      aktivan: true
    }
  });

  if (companyAccount) {
    return companyAccount.aktivan &&
      companyAccount.override_type !== accountOverrideTypes.deactivated
      ? companyAccount
      : null;
  }

  const baseAccount = await tx.konto.findUnique({
    where: {
      sifra: cleanCode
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
      sifra: true,
      analitika_obavezna: true,
      override_type: true,
      aktivan: true
    }
  });
}

function normalizeAccountNumber(input: string | null | undefined) {
  return String(input ?? "").replace(/\D/g, "");
}

function amountTextToCents(input: string) {
  return parseMoneyToCents(input.replace(/[^\d,.\-\s]/g, ""));
}

function parseStatementJournalNumber(statementNumber: string) {
  const normalized = statementNumber.trim();

  if (!/^\d+$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

type ParsedStatementLine = {
  postingDate: Date;
  valueDate?: Date | null;
  description: string;
  accountNumber: string | null;
  normalizedAccountNumber: string | null;
  counterpartyName?: string | null;
  referenceNumber?: string | null;
  paymentCode?: string | null;
  outflow: number;
  inflow: number;
  rawText: string;
};

type ParsedStatement = {
  parser: string;
  companyAccountNumber?: string | null;
  statementNumber?: string | null;
  statementDate?: Date | null;
  openingBalance?: number | null;
  totalInflow?: number | null;
  totalOutflow?: number | null;
  closingBalance?: number | null;
  lines: ParsedStatementLine[];
  notes?: string | null;
};

type PdfTextItem = {
  x: number;
  text: string;
};

type PdfTextRow = {
  page: number;
  y: number;
  items: PdfTextItem[];
};

function pdfRowText(row: PdfTextRow) {
  return row.items.map((item) => item.text).join(" ").replace(/\s+/g, " ").trim();
}

function pdfItemsInRange(row: PdfTextRow, minX: number, maxX: number) {
  return row.items
    .filter((item) => item.x >= minX && item.x <= maxX)
    .map((item) => item.text.trim())
    .filter(Boolean);
}

function isMoneyText(input: string) {
  return /^-?\d{1,3}(?:\.\d{3})*,\d{2}$|^-?\d+,\d{2}$|^-?\d+(?:,\d{3})*\.\d{2}$/.test(input.trim());
}

function firstPdfItemInRange(
  row: PdfTextRow,
  minX: number,
  maxX: number,
  pattern?: RegExp
) {
  return pdfItemsInRange(row, minX, maxX).find((item) => !pattern || pattern.test(item)) ?? "";
}

function ckbMoneyValues(row: PdfTextRow) {
  return row.items
    .map((item) => item.text.trim())
    .filter(isMoneyText)
    .map((item) => parseMoneyToCents(item))
    .filter((amount): amount is number => amount !== null);
}

function parseCkbHeader(text: string, rows: PdfTextRow[]) {
  const normalizedText = text.replace(/\s+/g, " ");
  const headerMatch = normalizedText.match(
    /Izvod\s+broj\s+([^\s]+)\s+za\s+promet\s+i\s+stanje\s+ra[čc]una\s+(\d+)\s+na\s+dan\s+(\d{2}\.\d{2}\.\d{4})/i
  );
  const balanceHeaderIndex = rows.findIndex((row) => {
    const rowText = pdfRowText(row);

    return rowText.includes("Prethodno stanje") && rowText.includes("Novo stanje");
  });
  const balanceRow =
    balanceHeaderIndex >= 0
      ? rows
          .slice(balanceHeaderIndex + 1)
          .find((row) => ckbMoneyValues(row).length >= 4)
      : null;
  const balances = balanceRow ? ckbMoneyValues(balanceRow) : [];

  return {
    statementNumber: headerMatch?.[1] ?? null,
    companyAccountNumber: headerMatch?.[2] ?? null,
    statementDate: parseDateInput((headerMatch?.[3] ?? "").replace(/\./g, "/")),
    openingBalance: balances[0] ?? null,
    totalOutflow: balances[1] ?? null,
    totalInflow: balances[2] ?? null,
    closingBalance: balances[3] ?? null
  };
}

function isCkbNoiseRow(row: PdfTextRow) {
  const text = pdfRowText(row);

  return (
    !text ||
    /^(Strana:|Promet i stanje po ra[čc]unu|Mati[čc]ni broj|PIB|CKB|Prilog br\.)/i.test(text) ||
    text.includes("Prethodno stanje") ||
    text.includes("Izvod broj") ||
    text.includes("Rbr") ||
    (text.includes("Račun") && text.includes("Naziv / Svrha")) ||
    text.includes("Novo stanje") ||
    text.includes("UKUPNO")
  );
}

function parseCkbMainRow(row: PdfTextRow) {
  const rowText = pdfRowText(row);
  const textMatch = rowText.match(
    /^(\d+)\s+(\d{5,})\s+(\d{9,})(?:\s+(\d{3}))?\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})(?:\s+(.+))?$/
  );
  const rowNumber = firstPdfItemInRange(row, 45, 85, /^\d+$/) || textMatch?.[1] || "";
  const transactionId =
    firstPdfItemInRange(row, 80, 170, /^\d{5,}$/) || textMatch?.[2] || "";
  const accountNumber =
    firstPdfItemInRange(row, 140, 300, /^\d{9,}$/) || textMatch?.[3] || "";
  const postingDateText =
    firstPdfItemInRange(row, 315, 405, /^\d{2}\/\d{2}\/\d{4}$/) || textMatch?.[5] || "";
  const valueDateText =
    firstPdfItemInRange(row, 380, 470, /^\d{2}\/\d{2}\/\d{4}$/) || textMatch?.[6] || "";

  if (!rowNumber || !transactionId || !accountNumber || !postingDateText || !valueDateText) {
    return null;
  }

  const postingDate = parseDateInput(postingDateText);
  const valueDate = parseDateInput(valueDateText);
  const outflowText = firstPdfItemInRange(row, 450, 555, /^-?\d/);
  const inflowText = firstPdfItemInRange(row, 555, 620, /^-?\d/);
  const textMoneyItems = (textMatch?.[7]?.match(/-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+,\d{2}/g) ?? [])
    .map((item) => item.trim())
    .filter(isMoneyText);
  const outflow = parseMoneyToCents(outflowText || textMoneyItems[0] || "");
  const inflow = parseMoneyToCents(inflowText || (textMoneyItems.length > 2 ? textMoneyItems[1] : "") || "");
  const paymentCode = firstPdfItemInRange(row, 250, 335, /^\d{3}$/) || textMatch?.[4] || null;
  const coordinateReference = pdfItemsInRange(row, 690, 820).join(" ").trim();
  const textReference =
    textMatch?.[7]
      ?.replace(/-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+,\d{2}/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "";
  const referenceNumber = coordinateReference || textReference || null;

  if (!postingDate || !valueDate) {
    return null;
  }

  return {
    rowNumber,
    transactionId,
    accountNumber,
    paymentCode,
    postingDate,
    valueDate,
    outflow: outflow ?? 0,
    inflow: inflow ?? 0,
    referenceNumber
  };
}

function parseCkbPdf(text: string, pdfRows?: PdfTextRow[]): ParsedStatement | null {
  if (!pdfRows?.length || !/promet\s+i\s+stanje\s+(?:po\s+)?ra[čc]un[au]/i.test(text)) {
    return null;
  }

  const header = parseCkbHeader(text, pdfRows);

  if (!header.statementNumber || !header.companyAccountNumber) {
    return null;
  }

  type WorkingLine = NonNullable<ReturnType<typeof parseCkbMainRow>> & {
    descriptionParts: string[];
  };
  const lines: ParsedStatementLine[] = [];
  let current: WorkingLine | null = null;
  const pushCurrent = () => {
    if (!current || (current.outflow === 0 && current.inflow === 0)) {
      return;
    }

    const rawDescription = current.descriptionParts.join(" · ").replace(/\s+/g, " ").trim();
    const counterpartyName = current.descriptionParts[0]?.trim() || null;
    const embeddedReference = rawDescription.match(/\bRefBr:?\s*([A-Z0-9/-]+)/i)?.[1] ?? null;
    const accountNumber = current.accountNumber || null;
    const normalizedAccountNumber = normalizeAccountNumber(accountNumber);

    lines.push({
      postingDate: current.postingDate,
      valueDate: current.valueDate,
      description: rawDescription || `CKB PDF stavka ${current.rowNumber}`,
      accountNumber,
      normalizedAccountNumber: normalizedAccountNumber || null,
      counterpartyName,
      referenceNumber: current.referenceNumber ?? embeddedReference,
      paymentCode: current.paymentCode,
      outflow: current.outflow,
      inflow: current.inflow,
      rawText: `CKB PDF stavka ${current.rowNumber}`
    });
  };

  for (const row of pdfRows) {
    const rowText = pdfRowText(row);

    if (rowText.includes("UKUPNO")) {
      pushCurrent();
      current = null;
      continue;
    }

    const mainRow = parseCkbMainRow(row);

    if (mainRow) {
      pushCurrent();
      current = {
        ...mainRow,
        descriptionParts: []
      };
      continue;
    }

    if (!current || isCkbNoiseRow(row)) {
      continue;
    }

    current.descriptionParts.push(rowText);
  }

  pushCurrent();

  return {
    parser: "CKB_PDF",
    companyAccountNumber: header.companyAccountNumber,
    statementNumber: header.statementNumber,
    statementDate: header.statementDate,
    openingBalance: header.openingBalance,
    totalInflow: header.totalInflow,
    totalOutflow: header.totalOutflow,
    closingBalance: header.closingBalance,
    lines,
    notes: "Ukupan priliv i odliv pročitani su iz zaglavlja CKB PDF izvoda."
  };
}

function hipotekarnaMoneyValues(row: PdfTextRow) {
  return row.items
    .filter((item) => item.x >= 380 && item.x <= 1200)
    .map((item) => item.text.trim())
    .filter(isMoneyText)
    .map((item) => parseMoneyToCents(item))
    .filter((amount): amount is number => amount !== null);
}

function parseHipotekarnaHeader(rows: PdfTextRow[]) {
  const statementRow = rows.find((row) => {
    const number = firstPdfItemInRange(row, 700, 790, /^\d+$/);
    const date = firstPdfItemInRange(row, 930, 1040, /^\d{2}\.\d{2}\.\d{4}\.?$/);

    return Boolean(number && date);
  });
  const accountRow = rows.find((row) => {
    const account = firstPdfItemInRange(row, 950, 1120, /^\d{9,}$/);

    return Boolean(account);
  });
  const totalsRow = rows
    .filter((row) => hipotekarnaMoneyValues(row).length >= 4)
    .sort((a, b) => a.y - b.y)[0];
  const totals = totalsRow ? hipotekarnaMoneyValues(totalsRow) : [];
  const statementNumber = statementRow
    ? firstPdfItemInRange(statementRow, 700, 790, /^\d+$/)
    : "";
  const statementDateText = statementRow
    ? firstPdfItemInRange(statementRow, 930, 1040, /^\d{2}\.\d{2}\.\d{4}\.?$/)
    : "";

  return {
    statementNumber: statementNumber || null,
    statementDate: parseDateInput(statementDateText),
    companyAccountNumber: accountRow
      ? firstPdfItemInRange(accountRow, 950, 1120, /^\d{9,}$/) || null
      : null,
    openingBalance: totals[0] ?? null,
    totalOutflow: totals[1] ?? null,
    totalInflow: totals[2] ?? null,
    closingBalance: totals[3] ?? null
  };
}

function isHipotekarnaAccountNumber(input: string | null | undefined) {
  const value = String(input ?? "").trim();
  const normalized = normalizeAccountNumber(value);

  return normalized.length >= 9 || /^\d{3}-\d{5,}-\d{2}$/.test(value);
}

function parseHipotekarnaMainRow(row: PdfTextRow) {
  const postingDateText = firstPdfItemInRange(row, 50, 150, /^\d{2}\.\d{2}\.\d{4}\.?$/);

  if (!postingDateText) {
    return null;
  }

  const postingDate = parseDateInput(postingDateText);
  const outflow = parseMoneyToCents(firstPdfItemInRange(row, 610, 720, /^-?\d/));
  const inflow = parseMoneyToCents(firstPdfItemInRange(row, 780, 860, /^-?\d/));

  if (!postingDate || outflow === null || inflow === null || (outflow === 0 && inflow === 0)) {
    return null;
  }

  const counterpartyName = pdfItemsInRange(row, 150, 610)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const paymentCode = firstPdfItemInRange(row, 860, 940, /^\d{3}$/) || null;
  const referenceNumber = pdfItemsInRange(row, 1200, 1500)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim() || null;

  return {
    postingDate,
    valueDate: postingDate,
    counterpartyName: counterpartyName || null,
    paymentCode,
    referenceNumber,
    outflow,
    inflow
  };
}

function isHipotekarnaNoiseRow(row: PdfTextRow) {
  const text = pdfRowText(row);

  return (
    !text ||
    row.y > 950 ||
    row.y < 180 ||
    /^1\.$/.test(text) ||
    text.includes("Ukupno") ||
    text.includes("Novo stanje") ||
    text.includes("Prethodno")
  );
}

function parseHipotekarnaPdf(text: string, pdfRows?: PdfTextRow[]): ParsedStatement | null {
  if (!pdfRows?.length) {
    return null;
  }

  const header = parseHipotekarnaHeader(pdfRows);

  if (
    !header.statementNumber ||
    !header.companyAccountNumber ||
    (!/HIPOTEKARNA BANKA|HIPOTEKARNA/i.test(text) &&
      header.openingBalance === null &&
      header.closingBalance === null)
  ) {
    return null;
  }

  type WorkingLine = NonNullable<ReturnType<typeof parseHipotekarnaMainRow>> & {
    accountNumber: string | null;
    descriptionParts: string[];
  };
  const lines: ParsedStatementLine[] = [];
  let current: WorkingLine | null = null;
  const pushCurrent = () => {
    if (!current) {
      return;
    }

    const rawDescription = Array.from(new Set([
      current.counterpartyName ?? "",
      ...current.descriptionParts
    ]))
      .filter(Boolean)
      .join(" · ")
      .replace(/\s+/g, " ")
      .trim();
    const accountNumber = isHipotekarnaAccountNumber(current.accountNumber)
      ? current.accountNumber
      : null;
    const normalizedAccountNumber = normalizeAccountNumber(accountNumber);

    lines.push({
      postingDate: current.postingDate,
      valueDate: current.valueDate,
      description: rawDescription || "Hipotekarna PDF stavka",
      accountNumber,
      normalizedAccountNumber: normalizedAccountNumber || null,
      counterpartyName: current.counterpartyName,
      referenceNumber: current.referenceNumber,
      paymentCode: current.paymentCode,
      outflow: current.outflow,
      inflow: current.inflow,
      rawText: rawDescription || "Hipotekarna PDF stavka"
    });
  };

  for (const row of pdfRows) {
    const mainRow = parseHipotekarnaMainRow(row);

    if (mainRow) {
      pushCurrent();
      current = {
        ...mainRow,
        accountNumber: null,
        descriptionParts: []
      };
      continue;
    }

    if (!current || isHipotekarnaNoiseRow(row)) {
      continue;
    }

    const accountCandidate = firstPdfItemInRange(row, 150, 330, /^[\d-]+$/);
    const purpose = pdfItemsInRange(row, 850, 1180)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const reference = pdfItemsInRange(row, 1200, 1520)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (accountCandidate && !current.accountNumber) {
      current.accountNumber = accountCandidate;
    }

    if (purpose) {
      current.descriptionParts.push(purpose);
    }

    if (reference) {
      current.referenceNumber = reference;
    }
  }

  pushCurrent();

  return {
    parser: "HIPOTEKARNA_PDF",
    companyAccountNumber: header.companyAccountNumber,
    statementNumber: header.statementNumber,
    statementDate: header.statementDate,
    openingBalance: header.openingBalance,
    totalInflow: header.totalInflow,
    totalOutflow: header.totalOutflow,
    closingBalance: header.closingBalance,
    lines,
    notes: "Kartične i gotovinske stavke bez žiro računa uvoze se bez računa partnera."
  };
}

function pdfColumnItems(row: PdfTextRow, minX: number, maxX: number) {
  return row.items
    .filter((item) => item.x >= minX && item.x < maxX)
    .map((item) => item.text.trim())
    .filter(Boolean);
}

function lovcenMoneyAtColumn(rows: PdfTextRow[], page: number, columnX: number, minY: number, maxY: number) {
  const moneyText = rows
    .filter((row) => row.page === page && row.y >= minY && row.y <= maxY)
    .flatMap((row) => row.items)
    .filter((item) => Math.abs(item.x - columnX) <= 2)
    .map((item) => item.text.trim())
    .find(isMoneyText);

  return parseMoneyToCents(moneyText ?? "") ?? 0;
}

function lovcenColumnText(
  rows: PdfTextRow[],
  page: number,
  columnX: number,
  nextColumnX: number,
  minY: number,
  maxY: number
) {
  return rows
    .filter((row) => row.page === page && row.y >= minY && row.y <= maxY)
    .flatMap((row) => pdfColumnItems(row, columnX, nextColumnX))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function lovcenSummaryAmount(rows: PdfTextRow[], label: string) {
  const labelRow = rows.find((row) => pdfRowText(row).toLowerCase().includes(label.toLowerCase()));

  if (!labelRow) {
    return null;
  }

  const labelX = labelRow.items[0]?.x ?? 220;
  const amountText = rows
    .filter(
      (row) =>
        row.page === labelRow.page &&
        row.y > labelRow.y &&
        row.y <= labelRow.y + 100
    )
    .flatMap((row) => row.items)
    .filter((item) => item.x >= labelX - 20 && item.x <= labelX + 100)
    .map((item) => item.text.trim())
    .find(isMoneyText);

  return amountText ? parseMoneyToCents(amountText) : null;
}

function parseLovcenPaymentCode(purposeText: string) {
  const letterCode = purposeText.match(/\b([A-Z]\d{2})\b/i);

  if (letterCode) {
    return letterCode[1].toUpperCase();
  }

  const numericCode = purposeText.match(/\b(\d{3})\b/);

  if (numericCode) {
    return numericCode[1];
  }

  return null;
}

function cleanLovcenDescription(...parts: Array<string | null | undefined>) {
  return Array.from(new Set(parts.map((part) => String(part ?? "").replace(/\s+/g, " ").trim()).filter(Boolean)))
    .join(" · ")
    .trim();
}

function parseLovcenHeader(rows: PdfTextRow[]) {
  let statementNumber: string | null = null;
  let statementDate: Date | null = null;

  for (const row of rows) {
    const rowText = pdfRowText(row);
    const directMatch = rowText.match(/IZVOD\s+BR\.?\s*(\d+)\s+za\s+dan\s+(\d{2}\.\d{2}\.\d{4})/i);

    if (directMatch) {
      statementNumber = directMatch[1];
      statementDate = parseDateInput(directMatch[2]);
      break;
    }

    if (/IZVOD\s+BR\.?/i.test(rowText)) {
      const continuation = rows.find((candidate) => {
        const text = pdfRowText(candidate);

        return (
          candidate.page === row.page &&
          candidate.y > row.y &&
          candidate.y <= row.y + 100 &&
          /^\d+\s+za\s+dan\s+\d{2}\.\d{2}\.\d{4}/i.test(text)
        );
      });
      const continuationMatch = pdfRowText(continuation ?? row).match(/^(\d+)\s+za\s+dan\s+(\d{2}\.\d{2}\.\d{4})/i);

      if (continuationMatch) {
        statementNumber = continuationMatch[1];
        statementDate = parseDateInput(continuationMatch[2]);
        break;
      }
    }
  }

  const accountRow = rows.find((row) => pdfItemsInRange(row, 95, 125).some((item) => /^\d{9,}$/.test(item)));
  const companyAccountNumber =
    accountRow ? firstPdfItemInRange(accountRow, 95, 125, /^\d{9,}$/) || null : null;

  return {
    statementNumber,
    statementDate,
    companyAccountNumber,
    openingBalance: lovcenSummaryAmount(rows, "Predhodno stanje"),
    totalOutflow: lovcenSummaryAmount(rows, "Dnevni promet (duguje)"),
    totalInflow: lovcenSummaryAmount(rows, "Dnevni promet (potražuje)"),
    closingBalance: lovcenSummaryAmount(rows, "Novo stanje")
  };
}

function parseLovcenPdf(text: string, pdfRows?: PdfTextRow[]): ParsedStatement | null {
  if (!pdfRows?.length || !/Lovcen\s+Banka|Lov[ćc]en\s+Banka|IZVOD\s+BR/i.test(text)) {
    return null;
  }

  const header = parseLovcenHeader(pdfRows);

  if (!header.statementNumber || !header.companyAccountNumber) {
    return null;
  }

  const companyAccount = normalizeAccountNumber(header.companyAccountNumber);
  const lines: ParsedStatementLine[] = [];
  const pages = Array.from(new Set(pdfRows.map((row) => row.page))).sort((left, right) => left - right);

  for (const page of pages) {
    const dateColumns = pdfRows
      .filter((row) => row.page === page && row.y <= 35)
      .flatMap((row) => row.items)
      .filter((item) => /^\d{2}\.\d{2}\.\d{4}$/.test(item.text.trim()))
      .sort((left, right) => left.x - right.x);

    for (let index = 0; index < dateColumns.length; index += 1) {
      const dateColumn = dateColumns[index];
      const nextColumnX = dateColumns[index + 1]?.x ?? dateColumn.x + 24;
      const postingDate = parseDateInput(dateColumn.text);
      const outflow = lovcenMoneyAtColumn(pdfRows, page, dateColumn.x, 300, 330);
      const inflow = lovcenMoneyAtColumn(pdfRows, page, dateColumn.x, 390, 410);

      if (!postingDate || (outflow === 0 && inflow === 0)) {
        continue;
      }

      const nameAndAccount = lovcenColumnText(pdfRows, page, dateColumn.x, nextColumnX, 55, 70);
      const nameParts = nameAndAccount.split(/\s+/);
      const accountCandidate = nameParts.find((part) => normalizeAccountNumber(part).length >= 9) ?? null;
      const normalizedAccountCandidate = normalizeAccountNumber(accountCandidate);
      const accountNumber =
        normalizedAccountCandidate && normalizedAccountCandidate !== companyAccount
          ? accountCandidate
          : null;
      const counterpartyName = nameAndAccount
        .replace(accountCandidate ?? "", "")
        .replace(/\s+/g, " ")
        .trim() || null;
      const purposeText = lovcenColumnText(pdfRows, page, dateColumn.x, nextColumnX, 420, 435);
      const referenceNumber = cleanLovcenDescription(
        lovcenColumnText(pdfRows, page, dateColumn.x, nextColumnX, 605, 620),
        lovcenColumnText(pdfRows, page, dateColumn.x, nextColumnX, 710, 725)
      ) || null;
      const description = cleanLovcenDescription(counterpartyName, purposeText);
      const normalizedAccountNumber = normalizeAccountNumber(accountNumber);

      lines.push({
        postingDate,
        valueDate: postingDate,
        description: description || `Lovćen PDF stavka ${lines.length + 1}`,
        accountNumber,
        normalizedAccountNumber: normalizedAccountNumber || null,
        counterpartyName,
        referenceNumber,
        paymentCode: parseLovcenPaymentCode(purposeText),
        outflow,
        inflow,
        rawText: description || `Lovćen PDF stavka ${lines.length + 1}`
      });
    }
  }

  if (lines.length === 0) {
    return null;
  }

  return {
    parser: "LOVCEN_PDF",
    companyAccountNumber: header.companyAccountNumber,
    statementNumber: header.statementNumber,
    statementDate: header.statementDate,
    openingBalance: header.openingBalance,
    totalInflow: header.totalInflow,
    totalOutflow: header.totalOutflow,
    closingBalance: header.closingBalance,
    lines,
    notes: "Kartične stavke sa šifrom M02 uvoze se bez žiro računa partnera."
  };
}

function parsePrvaDateInput(data: string) {
  const clean = data.trim();

  if (/^\d{4}\.\d{2}\.\d{2}$/.test(clean)) {
    return parseDateInput(clean.replace(/^(\d{4})\.(\d{2})\.(\d{2})$/, "$1-$2-$3"));
  }

  return parseDateInput(clean);
}

function prvaMoneyValues(row: PdfTextRow) {
  return row.items
    .filter((item) => item.x >= 40 && item.x <= 310)
    .map((item) => item.text.trim())
    .filter(isMoneyText)
    .map((item) => parseMoneyToCents(item))
    .filter((amount): amount is number => amount !== null);
}

function parsePrvaHeader(text: string, rows: PdfTextRow[]) {
  const normalizedText = text.replace(/\s+/g, " ");
  const statementRow = rows.find((row) => firstPdfItemInRange(row, 480, 530, /^\d+$/));
  const statementNumber =
    (statementRow ? firstPdfItemInRange(statementRow, 480, 530, /^\d+$/) : "") ||
    normalizedText.match(/IZVOD\s+O\s+STANJU\s+I\s+PROMJENAMA\s+SREDSTAVA\s+BROJ\s+(\d+)/i)?.[1] ||
    null;
  const accountRow = rows.find((row) => firstPdfItemInRange(row, 120, 180, /^\d{3}-[\d-]+$/));
  const dateRow = rows.find((row) => pdfRowText(row).startsWith("Datum izvoda:"));
  const totalsRow = rows.find((row) => prvaMoneyValues(row).length >= 4);
  const totals = totalsRow ? prvaMoneyValues(totalsRow) : [];

  return {
    statementNumber,
    statementDate: parseDateInput(firstPdfItemInRange(dateRow ?? { page: 0, y: 0, items: [] }, 480, 530)),
    companyAccountNumber: accountRow
      ? firstPdfItemInRange(accountRow, 120, 170, /^\d{3}-[\d-]+$/) || null
      : null,
    openingBalance: totals[0] ?? null,
    totalOutflow: totals[1] ?? null,
    totalInflow: totals[2] ?? null,
    closingBalance: totals[3] ?? null
  };
}

function isPrvaAccountNumber(input: string | null | undefined) {
  return /^\d{3}-\d{1,13}-\d{1,3}$/.test(String(input ?? "").trim());
}

function prvaFirstAmountInRange(rows: PdfTextRow[], minX: number, maxX: number) {
  const value = rows
    .flatMap((row) => row.items)
    .filter((item) => item.x >= minX && item.x <= maxX)
    .map((item) => item.text.trim())
    .find(isMoneyText);

  return parseMoneyToCents(value ?? "") ?? 0;
}

function prvaTextInRange(rows: PdfTextRow[], minX: number, maxX: number) {
  return rows
    .flatMap((row) => pdfItemsInRange(row, minX, maxX))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePrvaLine(rows: PdfTextRow[], companyAccountNumber: string | null): ParsedStatementLine | null {
  const rowNumber = firstPdfItemInRange(rows[0], 40, 55, /^\d+$/);

  if (!rowNumber) {
    return null;
  }

  const postingDateText = rows
    .flatMap((row) => pdfItemsInRange(row, 245, 315))
    .find((item) => /^\d{4}[./]\d{2}[./]\d{2}$/.test(item));
  const postingDate = parsePrvaDateInput(postingDateText ?? "");
  const outflow = prvaFirstAmountInRange(rows, 330, 390);
  const inflow = prvaFirstAmountInRange(rows, 405, 450);
  const paymentCode = rows
    .flatMap((row) => pdfItemsInRange(row, 450, 480))
    .find((item) => /^\d{3}$/.test(item)) ?? null;

  if (!postingDate || (outflow === 0 && inflow === 0)) {
    return null;
  }

  const accountCandidate = rows
    .flatMap((row) => pdfItemsInRange(row, 55, 180))
    .find(isPrvaAccountNumber) ?? null;
  const normalizedAccountCandidate = normalizeAccountNumber(accountCandidate);
  const normalizedCompanyAccount = normalizeAccountNumber(companyAccountNumber);
  const accountNumber =
    normalizedAccountCandidate && normalizedAccountCandidate !== normalizedCompanyAccount
      ? accountCandidate
      : null;
  const normalizedAccountNumber = normalizeAccountNumber(accountNumber);
  const counterpartyName = rows
    .flatMap((row) => pdfItemsInRange(row, 60, 245))
    .filter((item) => !isPrvaAccountNumber(item))
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\s+,/g, ",")
    .trim() || null;
  const purpose = prvaTextInRange(rows, 480, 625);
  const referenceNumber = prvaTextInRange(rows, 625, 820)
    .replace(/\(\s*\)/g, "")
    .replace(/\(\d+\)/g, "")
    .replace(/\s+/g, " ")
    .trim() || null;
  const description = [counterpartyName, purpose].filter(Boolean).join(" · ");

  return {
    postingDate,
    valueDate: postingDate,
    description: description || `Prva banka PDF stavka ${rowNumber}`,
    accountNumber,
    normalizedAccountNumber: normalizedAccountNumber || null,
    counterpartyName,
    referenceNumber,
    paymentCode,
    outflow,
    inflow,
    rawText: description || `Prva banka PDF stavka ${rowNumber}`
  };
}

function parsePrvaBankaPdf(text: string, pdfRows?: PdfTextRow[]): ParsedStatement | null {
  if (
    !pdfRows?.length ||
    !/IZVOD\s+O\s+STANJU\s+I\s+PROMJENAMA\s+SREDSTAVA/i.test(text) ||
    !/PRVA\s+BANKA|prvabankacg\.com/i.test(text)
  ) {
    return null;
  }

  const header = parsePrvaHeader(text, pdfRows);

  if (!header.statementNumber || !header.companyAccountNumber) {
    return null;
  }

  const lines: ParsedStatementLine[] = [];
  let currentRows: PdfTextRow[] = [];
  const pushCurrent = () => {
    if (currentRows.length === 0) {
      return;
    }

    const line = parsePrvaLine(currentRows, header.companyAccountNumber);

    if (line) {
      lines.push(line);
    }

    currentRows = [];
  };

  for (const row of pdfRows) {
    const rowText = pdfRowText(row);
    const rowNumber = firstPdfItemInRange(row, 40, 55, /^\d+$/);
    const isHeaderRow = rowText.includes("Primalac plaćanja/platilac") || rowText === "RB";
    const isTotalRow =
      Boolean(firstPdfItemInRange(row, 260, 310, /^UKUPNO:$/)) ||
      Boolean(firstPdfItemInRange(row, 260, 310, /^Naknada:$/));

    if (isTotalRow) {
      pushCurrent();
      continue;
    }

    if (rowNumber && !isHeaderRow) {
      pushCurrent();
      currentRows = [row];
      continue;
    }

    if (currentRows.length > 0 && !isHeaderRow && !rowText.startsWith("Kreirano:")) {
      currentRows.push(row);
    }
  }

  pushCurrent();

  if (lines.length === 0) {
    return null;
  }

  return {
    parser: "PRVA_PDF",
    companyAccountNumber: header.companyAccountNumber,
    statementNumber: header.statementNumber,
    statementDate: header.statementDate,
    openingBalance: header.openingBalance,
    totalInflow: header.totalInflow,
    totalOutflow: header.totalOutflow,
    closingBalance: header.closingBalance,
    lines,
    notes: "PDF parser za Prvu banku čita tabelarne stavke i rekapitulaciju iz zaglavlja."
  };
}

function parseCsvLikeLine(rawLine: string): ParsedStatementLine | null {
  const parts = rawLine.split(";").map((part) => part.trim());

  if (parts.length < 5) {
    return null;
  }

  const postingDate = parseDateInput(parts[0]);
  const outflow = parseMoneyToCents(parts[3]);
  const inflow = parseMoneyToCents(parts[4]);

  if (!postingDate || outflow === null || inflow === null || (outflow === 0 && inflow === 0)) {
    return null;
  }

  const accountNumber = parts[2] || null;
  const normalizedAccountNumber = normalizeAccountNumber(accountNumber);

  return {
    postingDate,
    description: parts[1] || rawLine,
    accountNumber,
    normalizedAccountNumber: normalizedAccountNumber || null,
    valueDate: postingDate,
    outflow,
    inflow,
    rawText: rawLine
  };
}

function parseTextLine(rawLine: string): ParsedStatementLine | null {
  const dateMatch = rawLine.match(/\b(\d{1,2}\.\d{1,2}\.\d{4}\.|\d{4}-\d{2}-\d{2})\b/);

  if (!dateMatch) {
    return null;
  }

  const postingDate = parseDateInput(dateMatch[1]);

  if (!postingDate) {
    return null;
  }

  const amountMatches = [...rawLine.matchAll(/-?\d{1,3}(?:[.\s]\d{3})*,\d{2}|-?\d+[,.]\d{2}/g)];
  const accountMatch = rawLine.match(/\b\d{3}[-\s]?\d{5,13}[-\s]?\d{2}\b/);

  if (amountMatches.length === 0) {
    return null;
  }

  const lastAmount = amountMatches[amountMatches.length - 1]?.[0] ?? "";
  const amount = amountTextToCents(lastAmount);

  if (!amount || amount === 0) {
    return null;
  }

  const lower = rawLine.toLowerCase();
  const isOutflow =
    amount < 0 ||
    lower.includes("odliv") ||
    lower.includes("naknada") ||
    lower.includes("proviz") ||
    lower.includes("placanje") ||
    lower.includes("plaćanje") ||
    lower.includes("zaduzen") ||
    lower.includes("zadužen");
  const absoluteAmount = Math.abs(amount);
  const accountNumber = accountMatch?.[0] ?? null;
  const normalizedAccountNumber = normalizeAccountNumber(accountNumber);

  return {
    postingDate,
    description: rawLine
      .replace(dateMatch[0], "")
      .replace(lastAmount, "")
      .trim() || rawLine,
    accountNumber,
    normalizedAccountNumber: normalizedAccountNumber || null,
    valueDate: postingDate,
    outflow: isOutflow ? absoluteAmount : 0,
    inflow: isOutflow ? 0 : absoluteAmount,
    rawText: rawLine
  };
}

function xmlValue(source: string, tag: string) {
  const match = source.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));

  return match ? decodeXml(match[1]).trim() : "";
}

function xmlSection(source: string, tag: string) {
  const match = source.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));

  return match?.[1] ?? "";
}

function xmlSections(source: string, tag: string) {
  const matches = [...source.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "gi"))];

  return matches.map((match) => match[1] ?? "");
}

function decodeXml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function cleanXmlText(text: string) {
  return text.replace(/\u0000/g, "").replace(/^\uFEFF/, "").trim();
}

function decodeHtml(value: string) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

function cleanHtmlCell(value: string) {
  return decodeHtml(
    value
      .replace(/<br\s*\/?\s*>/gi, "\n")
      .replace(/<[^>]*>/g, " ")
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function htmlText(value: string) {
  return cleanHtmlCell(value).join(" ").trim();
}

function htmlHeaderValue(html: string, label: string) {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = html.match(
    new RegExp(`<td[^>]*>\\s*${escapedLabel}\\s*<\\/td>\\s*<td[^>]*>([\\s\\S]*?)<\\/td>`, "i")
  );

  return match ? htmlText(match[1] ?? "") : "";
}

function parseErsteStatementNumber(value: string) {
  return value.match(/^\s*(\d+)/)?.[1] ?? "";
}

function parseErstePaymentCode(lines: string[]) {
  const joined = lines.join(" ");

  return joined.match(/\b(\d{3})\b/)?.[1] ?? null;
}

function parseErsteHtml(text: string): ParsedStatement | null {
  const cleanText = text.replace(/\u0000/g, "").replace(/^\uFEFF/, "");

  if (!/ERSTE BANK/i.test(cleanText) || !/<!--ISPIS PROMETA-->/i.test(cleanText)) {
    return null;
  }

  const companyAccountNumber = htmlHeaderValue(cleanText, "Broj računa:");
  const statementNumberRaw = htmlHeaderValue(cleanText, "Broj izvoda:");
  const statementDateText =
    cleanText.match(/Stanje na dan<\/td>\s*<td[^>]*>\s*<b>\s*([^<]+)/i)?.[1]?.trim() ??
    cleanText.match(/Za period \(po datumu obrade\):\s*([^<\r\n]+)/i)?.[1]?.trim() ??
    "";
  const openingBalanceText =
    cleanText.match(/Početno stanje<\/b><\/td><td[^>]*>&nbsp;<\/td><td[^>]*><b>([^<]+)/i)?.[1] ?? "";
  const closingBalanceText =
    cleanText.match(/Konačno stanje<\/b><\/td><td[^>]*>&nbsp;<\/td><td[^>]*><b>([^<]+)/i)?.[1] ?? "";
  const debitRecap = parseMoneyToCents(
    cleanText.match(/Ukupni dugovni promet<\/td><td[^>]*>([^<]+)/i)?.[1] ?? ""
  );
  const creditRecap = parseMoneyToCents(
    cleanText.match(/Ukupni potražni promet<\/td><td[^>]*>([^<]+)/i)?.[1] ?? ""
  );
  const rows = [...cleanText.matchAll(/<!--ISPIS PROMETA-->\s*<tr>([\s\S]*?)<\/tr>/gi)];
  const lines: ParsedStatementLine[] = [];

  rows.forEach((row, index) => {
    const cells = [...(row[1] ?? "").matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((match) =>
      cleanHtmlCell(match[1] ?? "")
    );

    if (cells.length < 6) {
      return;
    }

    const dateLines = cells[0] ?? [];
    const counterpartyLines = cells[1] ?? [];
    const purposeLines = cells[2] ?? [];
    const referenceLines = cells[3] ?? [];
    const postingDate = parseDateInput(dateLines[2] ?? dateLines[0] ?? "");
    const valueDate = parseDateInput(dateLines[1] ?? dateLines[0] ?? "");
    const counterpartyName = counterpartyLines[0] ?? null;
    const accountNumber =
      counterpartyLines.find((line) => /\b\d{3}[-\s]?\d{5,13}[-\s]?\d{2}\b/.test(line)) ?? null;
    const normalizedAccountNumber = normalizeAccountNumber(accountNumber);
    const outflow = parseMoneyToCents(cells[4]?.join(" ") ?? "");
    const inflow = parseMoneyToCents(cells[5]?.join(" ") ?? "");
    const referenceNumber =
      [...referenceLines].reverse().find((line) => line && line !== "00") ?? null;
    const paymentCode = parseErstePaymentCode(purposeLines);

    if (!postingDate || outflow === null || inflow === null || (outflow === 0 && inflow === 0)) {
      return;
    }

    lines.push({
      postingDate,
      valueDate,
      description: [...purposeLines, counterpartyName ?? ""].filter(Boolean).join(" · "),
      accountNumber,
      normalizedAccountNumber: normalizedAccountNumber || null,
      counterpartyName,
      referenceNumber,
      paymentCode,
      outflow,
      inflow,
      rawText: `ERSTE HTM stavka ${index + 1}`
    });
  });

  const totalOutflow = lines.reduce((sum, line) => sum + line.outflow, 0);
  const totalInflow = lines.reduce((sum, line) => sum + line.inflow, 0);
  const totalMismatch =
    (debitRecap !== null && debitRecap !== totalOutflow) ||
    (creditRecap !== null && creditRecap !== totalInflow);

  return {
    parser: "ERSTE_HTM",
    companyAccountNumber: companyAccountNumber || null,
    statementNumber: parseErsteStatementNumber(statementNumberRaw) || statementNumberRaw || null,
    statementDate: parseDateInput(statementDateText),
    openingBalance: parseMoneyToCents(openingBalanceText),
    closingBalance: parseMoneyToCents(closingBalanceText),
    lines,
    notes: totalMismatch ? "Zbir stavki se ne slaže sa rekapitulacijom Erste izvoda." : null
  };
}

function parseNlbXml(text: string): ParsedStatement | null {
  const cleanText = cleanXmlText(text);

  if (!cleanText.includes("<stmtrs") || !cleanText.includes("<stmttrn>")) {
    return null;
  }

  const statementSection = xmlSection(cleanText, "stmtrs") || cleanText;
  const ledgerBalanceSection = xmlSection(statementSection, "ledgerbal");
  const availableBalanceSection = xmlSection(statementSection, "availbal");
  const statementDate =
    parseDateInput(xmlValue(availableBalanceSection, "dtasof").slice(0, 10)) ??
    parseDateInput(xmlValue(ledgerBalanceSection, "dtasof").slice(0, 10));
  const openingBalance = parseMoneyToCents(xmlValue(ledgerBalanceSection, "balamt"));
  const closingBalance = parseMoneyToCents(xmlValue(availableBalanceSection, "balamt"));
  const transactionSections = xmlSections(statementSection, "stmttrn");
  const lines: ParsedStatementLine[] = [];

  transactionSections.forEach((transaction, index) => {
    const benefit = xmlValue(transaction, "benefit").toLowerCase();
    const amount = parseMoneyToCents(xmlValue(transaction, "trnamt"));
    const postingDate = parseDateInput(xmlValue(transaction, "dtposted").slice(0, 10));
    const valueDate = parseDateInput(xmlValue(transaction, "dtavail").slice(0, 10));
    const payeeInfo = xmlSection(transaction, "payeeinfo");
    const payeeAccountInfo = xmlSection(transaction, "payeeaccountinfo");
    const accountNumber = xmlValue(payeeAccountInfo, "acctid") || null;
    const normalizedAccountNumber = normalizeAccountNumber(accountNumber);
    const counterpartyName = xmlValue(payeeInfo, "name") || null;
    const purpose = xmlValue(transaction, "purpose");
    const purposeCode = xmlValue(transaction, "purposecode");
    const referenceNumber =
      xmlValue(transaction, "payeerefnumber") ||
      xmlValue(transaction, "refnumber") ||
      xmlValue(transaction, "fitid") ||
      null;

    if (!postingDate || amount === null || amount === 0) {
      return;
    }

    lines.push({
      postingDate,
      valueDate,
      description: [purpose, purposeCode ? `Šifra ${purposeCode}` : "", counterpartyName ?? ""]
        .filter(Boolean)
        .join(" · "),
      accountNumber,
      normalizedAccountNumber: normalizedAccountNumber || null,
      counterpartyName,
      referenceNumber,
      paymentCode: purposeCode || null,
      outflow: benefit === "debit" ? amount : 0,
      inflow: benefit === "credit" ? amount : 0,
      rawText: `NLB XML stavka ${index + 1}`
    });
  });

  return {
    parser: "NLB_XML",
    companyAccountNumber: xmlValue(statementSection, "acctid") || null,
    statementNumber: xmlValue(statementSection, "stmtnumber") || null,
    statementDate,
    openingBalance,
    closingBalance,
    lines,
    notes: lines.length === transactionSections.length ? null : "Neke XML stavke nisu pročitane."
  };
}

function nlbMoneyValues(row: PdfTextRow) {
  return row.items
    .filter((item) => item.x >= 40 && item.x <= 530)
    .map((item) => item.text.trim())
    .filter(isMoneyText)
    .map((item) => parseMoneyToCents(item))
    .filter((amount): amount is number => amount !== null);
}

function parseNlbPdfHeader(text: string, rows: PdfTextRow[]) {
  const normalizedText = text.replace(/\s+/g, " ");
  const headerMatch = normalizedText.match(
    /IZVOD\s+BR\.\s*(\d+)\s+ZA\s+PROMJENU\s+SREDSTAVA\s+NA\s+RA[ČC]UNU\s+DANA\s+(\d{2}\.\d{2}\.\d{4})/i
  );
  const accountRow = rows.find((row) => firstPdfItemInRange(row, 650, 780, /^\d{3}-[\d-]+$/));
  const balanceRow = rows.find((row) => nlbMoneyValues(row).length >= 4);
  const balances = balanceRow ? nlbMoneyValues(balanceRow) : [];

  return {
    statementNumber: headerMatch?.[1] ?? null,
    statementDate: parseDateInput(headerMatch?.[2] ?? ""),
    companyAccountNumber: accountRow
      ? firstPdfItemInRange(accountRow, 650, 780, /^\d{3}-[\d-]+$/) || null
      : null,
    openingBalance: balances[0] ?? null,
    totalOutflow: balances[1] ?? null,
    totalInflow: balances[2] ?? null,
    closingBalance: balances[3] ?? null
  };
}

function isNlbAccountNumber(input: string | null | undefined) {
  return /^\d{3}-\d{1,13}-\d{1,3}$/.test(String(input ?? "").trim());
}

function nlbTextInRange(rows: PdfTextRow[], minX: number, maxX: number) {
  return rows
    .flatMap((row) => pdfItemsInRange(row, minX, maxX))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function nlbFirstMoneyInRange(rows: PdfTextRow[], minX: number, maxX: number) {
  const item = rows
    .flatMap((row) =>
      row.items
        .filter((pdfItem) => pdfItem.x >= minX && pdfItem.x <= maxX)
        .map((pdfItem) => pdfItem.text.trim())
    )
    .filter((value) => !/^Naknada:/i.test(value))
    .find(isMoneyText);

  return parseMoneyToCents(item ?? "") ?? 0;
}

function parseNlbPdfLine(rows: PdfTextRow[]): ParsedStatementLine | null {
  const mainRow = rows.find((row) => firstPdfItemInRange(row, 30, 50, /^\d+$/));
  const rowNumber = mainRow ? firstPdfItemInRange(mainRow, 30, 50, /^\d+$/) : "";

  if (!rowNumber) {
    return null;
  }

  const postingDateText = rows
    .flatMap((row) => pdfItemsInRange(row, 210, 260))
    .find((item) => /^\d{2}\.\d{2}\.\d{4}$/.test(item));
  const postingDate = parseDateInput(postingDateText ?? "");
  const outflow = nlbFirstMoneyInRange(rows, 300, 380);
  const inflow = nlbFirstMoneyInRange(rows, 380, 430);
  const paymentCode =
    rows.flatMap((row) => pdfItemsInRange(row, 430, 465)).find((item) => /^\d{3}$/.test(item)) ??
    null;

  if (!postingDate || (outflow === 0 && inflow === 0)) {
    return null;
  }

  const accountNumber =
    rows
      .flatMap((row) => pdfItemsInRange(row, 50, 190))
      .find(isNlbAccountNumber) ?? null;
  const normalizedAccountNumber = normalizeAccountNumber(accountNumber);
  const counterpartyName =
    rows
      .flatMap((row) => pdfItemsInRange(row, 55, 220))
      .filter((item) => !isNlbAccountNumber(item))
      .filter((item) => !/^\d{2}\.\d{2}\.\d{4}$/.test(item))
      .filter((item) => !/^BANKE$/i.test(item))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim() || null;
  const purpose = nlbTextInRange(rows, 465, 645);
  const referenceNumber = nlbTextInRange(rows, 645, 830)
    .replace(/\(\d+\)/g, "")
    .replace(/\s+/g, " ")
    .trim() || null;
  const feeText =
    rows
      .flatMap((row) => row.items.map((item) => item.text.trim()))
      .find((item) => /^Naknada:/i.test(item))
      ?.replace(/\s+/g, " ") ?? "";
  const description = [purpose, counterpartyName, feeText].filter(Boolean).join(" · ");

  return {
    postingDate,
    valueDate: postingDate,
    description: description || `NLB PDF stavka ${rowNumber}`,
    accountNumber,
    normalizedAccountNumber: normalizedAccountNumber || null,
    counterpartyName,
    referenceNumber,
    paymentCode,
    outflow,
    inflow,
    rawText: description || `NLB PDF stavka ${rowNumber}`
  };
}

function parseNlbPdf(text: string, pdfRows?: PdfTextRow[]): ParsedStatement | null {
  if (
    !pdfRows?.length ||
    !/IZVOD\s+BR\./i.test(text) ||
    !/PROMJENU\s+SREDSTAVA\s+NA\s+RA[ČC]UNU/i.test(text)
  ) {
    return null;
  }

  const header = parseNlbPdfHeader(text, pdfRows);

  if (!header.statementNumber || !header.companyAccountNumber) {
    return null;
  }

  const lines: ParsedStatementLine[] = [];
  const transactionRows = pdfRows.filter((row) => {
    const rowText = pdfRowText(row);

    return !(
      rowText.includes("PROMENE") ||
      rowText.includes("Naziv i sjedište") ||
      rowText.includes("Model i poziv") ||
      rowText.includes("broj računa") ||
      rowText.includes("nal.") ||
      rowText.includes("Ukupno za račun") ||
      rowText.includes("Ukupno EURA") ||
      rowText.includes("(postoji") ||
      rowText.includes("Prenos na sledeću stranu") ||
      rowText.includes("Prenos sa prethodne strane") ||
      rowText.startsWith("Izvod br.")
    );
  });
  const mainRows = transactionRows.filter((row) => firstPdfItemInRange(row, 30, 50, /^\d+$/));

  for (const mainRow of mainRows) {
    const lineRows = transactionRows.filter(
      (row) => row.page === mainRow.page && row.y <= mainRow.y + 22 && row.y >= mainRow.y - 16
    );
    const line = parseNlbPdfLine(lineRows);

    if (line) {
      lines.push(line);
    }
  }

  if (lines.length === 0) {
    return null;
  }

  return {
    parser: "NLB_PDF",
    companyAccountNumber: header.companyAccountNumber,
    statementNumber: header.statementNumber,
    statementDate: header.statementDate,
    openingBalance: header.openingBalance,
    totalInflow: header.totalInflow,
    totalOutflow: header.totalOutflow,
    closingBalance: header.closingBalance,
    lines,
    notes: "PDF parser za NLB izvode čita zaglavlje, rekapitulaciju i tabelarne stavke po koordinatama."
  };
}

function parseStatementText(text: string): ParsedStatement {
  const lines = text
    .replace(/\u0000/g, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    parser: "TEXT",
    lines: lines
      .map((line) => parseCsvLikeLine(line) ?? parseTextLine(line))
      .filter((line): line is ParsedStatementLine => Boolean(line))
  };
}

type StatementParser = (text: string, pdfRows?: PdfTextRow[]) => ParsedStatement | null;

const statementParserRegistry: Record<string, StatementParser[]> = {
  NLB: [parseNlbXml, parseNlbPdf],
  ERSTE: [parseErsteHtml],
  CKB: [parseCkbPdf],
  HIPOTEKARNA: [parseHipotekarnaPdf],
  LOVCEN: [parseLovcenPdf],
  PRVA: [parsePrvaBankaPdf]
};

const defaultStatementParsers: StatementParser[] = [
  parseNlbXml,
  parseNlbPdf,
  parseErsteHtml,
  parseCkbPdf,
  parseHipotekarnaPdf,
  parseLovcenPdf,
  parsePrvaBankaPdf
];

function bankParserKey(bankName: string | null | undefined) {
  const normalized = String(bankName ?? "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (normalized.includes("NLB")) {
    return "NLB";
  }

  if (normalized.includes("ERSTE")) {
    return "ERSTE";
  }

  if (
    normalized.includes("CKB") ||
    normalized.includes("CRNOGORSKA KOMERCIJALNA") ||
    normalized.includes("KOMERCIJALNA BANKA")
  ) {
    return "CKB";
  }

  if (normalized.includes("HIPOTEKARNA")) {
    return "HIPOTEKARNA";
  }

  if (normalized.includes("LOVCEN")) {
    return "LOVCEN";
  }

  if (normalized.includes("PRVA")) {
    return "PRVA";
  }

  return null;
}

function parseStatement(text: string, bankName?: string | null, pdfRows?: PdfTextRow[]) {
  const preferredKey = bankParserKey(bankName);
  const preferredParsers = preferredKey ? statementParserRegistry[preferredKey] ?? [] : [];
  const parsers = [
    ...preferredParsers,
    ...defaultStatementParsers.filter((parser) => !preferredParsers.includes(parser))
  ];

  for (const parser of parsers) {
    const parsed = parser(text, pdfRows);

    if (parsed) {
      return parsed;
    }
  }

  return parseStatementText(text);
}

function learnedDescriptionCondition(description: string | null | undefined) {
  const cleanDescription = String(description ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\d+\s*-\s*/, "");
  const parts = cleanDescription
    .split("·")
    .map((part) => part.trim())
    .filter(Boolean);
  const usefulPart =
    parts.find((part) => /UPLATA|PAZAR|NAKNADA|PROVIZ|KARTIC|POS|ATM/i.test(part)) ??
    parts[parts.length - 1] ??
    cleanDescription;

  if (/platne\s+kartice|kartic/i.test(usefulPart)) {
    return "Platne kartice";
  }

  if (/uplata\s+pazara|pazar/i.test(usefulPart)) {
    return "Uplata pazara";
  }

  if (/naknada/i.test(usefulPart)) {
    return "Naknada";
  }

  if (/proviz/i.test(usefulPart)) {
    return "Proviz";
  }

  if (/pos/i.test(usefulPart)) {
    return "POS";
  }

  if (/atm/i.test(usefulPart)) {
    return "ATM";
  }

  return usefulPart || null;
}

export type ScheduledBankContext = { configVersion?: string; userId: string; agencyId: string; companyId: string; yearId: string };

async function scheduledContext(context: ScheduledBankContext) {
  await requireAutomation(prisma, context.agencyId, context.companyId, "AUTO_IZVODI");
  const user = await prisma.korisnik.findFirst({ where: { id: context.userId, agencija_id: context.agencyId, rola: "admin_agencije", aktivan: true, is_deleted: false, agencija: { aktivan: true, is_deleted: false } }, include: { agencija: true, firme: { select: { firma_id: true } } } });
  const config = (await getCompanyMailConfigs(context.agencyId, true, context.companyId)).find(c => c.firmaId === context.companyId);
  if (context.configVersion && context.configVersion !== config?.version) throw new AutomationDenied("Mail podešavanja su promijenjena.");
  if (!user || !config || (!config.folder && !(config.includeInbox && config.rules.length))) throw new Error("Automatska obrada firme nije dostupna.");
  return { user: user, workContext: { firmaId: context.companyId, poslovnaGodinaId: context.yearId } };
}
async function operationAudit(input: Parameters<typeof auditLog>[0], scheduled?: ScheduledBankContext) {
  if (!scheduled) return auditLog(input);
  await prisma.$transaction(tx => auditLogInTransaction(tx, { ...input, napomena: "Automatska dnevna obrada izvoda" }));
}
async function getActiveContext(action: PermissionAction, scheduled?: ScheduledBankContext) {
  const automated = scheduled ? await scheduledContext(scheduled) : null;
  const user = automated?.user ?? await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = automated?.workContext ?? await readWorkContext();
  if (user.agencija_id && !["view", "export"].includes(action)) await requireAccountingAgency(prisma, user.agencija_id);

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    return {
      user,
      firma: null,
      poslovnaGodina: null
    };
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
      id: true,
      naziv: true,
      agencija_id: true
    }
  });

  const poslovnaGodina = firma
    ? await prisma.poslovnaGodina.findFirst({
        where: {
          id: workContext.poslovnaGodinaId,
          firma_id: firma.id
        },
        select: {
          id: true,
          godina: true,
          zakljucena: true
        }
      })
    : null;

  if (
    firma &&
    !(await hasPermission(user, {
      firmaId: firma.id,
      modul: "izvodi",
      akcija: action
    }))
  ) {
    redirectStatements("prava");
  }

  return {
    user,
    firma,
    poslovnaGodina
  };
}

type UploadedStatement = {
  text: string;
  fileName: string | null;
  fileType: string | null;
  pdfRows?: PdfTextRow[];
  contentHash?: string;
};

async function extractPdfTextRows(bytes: Uint8Array) {
  await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({
    data: bytes
  }).promise;
  const rowsByKey = new Map<string, PdfTextRow>();

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();

    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim() || !("transform" in item)) {
        continue;
      }

      const x = Math.round(item.transform[4] ?? 0);
      const y = Math.round(item.transform[5] ?? 0);
      const key = `${pageNumber}:${y}`;
      const row = rowsByKey.get(key) ?? {
        page: pageNumber,
        y,
        items: []
      };

      row.items.push({
        x,
        text: item.str
      });
      rowsByKey.set(key, row);
    }
  }

  const rows = [...rowsByKey.values()]
    .map((row) => ({
      ...row,
      items: row.items.sort((left, right) => left.x - right.x)
    }))
    .sort((left, right) => left.page - right.page || right.y - left.y);
  const text = rows.map((row) => pdfRowText(row)).filter(Boolean).join("\n");

  return {
    text,
    rows
  };
}

async function readUploadedFile(file: File): Promise<UploadedStatement> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  // PDF.js transfers/detaches this buffer. Hash the original bytes first.
  const contentHash = attachmentHash(bytes);
  const fileHeader = new TextDecoder("ascii").decode(bytes.slice(0, 5));

  if (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf") ||
    fileHeader === "%PDF-"
  ) {
    const extracted = await extractPdfTextRows(bytes);

    return {
      contentHash,
      text: extracted.text,
      fileName: file.name,
      fileType: file.type || "application/pdf",
      pdfRows: extracted.rows
    };
  }

  const utf8Probe = new TextDecoder("utf-8").decode(bytes.slice(0, 2048));
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : /charset\s*=\s*["']?windows-1250/i.test(utf8Probe)
          ? "windows-1250"
          : "utf-8";

  return {
    contentHash,
    text: new TextDecoder(encoding).decode(bytes),
    fileName: file.name,
    fileType: file.type || null
  };
}

export async function inspectBankStatementFile(file: File, bankName: string) {
  const uploaded = await readUploadedFile(file);
  const parsed = parseStatement(uploaded.text, bankName, uploaded.pdfRows);
  const inflow = parsed.totalInflow ?? parsed.lines.reduce((sum, line) => sum + line.inflow, 0);
  const outflow = parsed.totalOutflow ?? parsed.lines.reduce((sum, line) => sum + line.outflow, 0);
  const { statementNumber, statementDate, openingBalance, closingBalance, companyAccountNumber } = parsed;
  if (!statementNumber || !statementDate || openingBalance == null || closingBalance == null || !parsed.lines.length) {
    return null;
  }
  return { number: statementNumber, date: statementDate.toISOString().slice(0, 10),
    account: normalizeStatementAccount(companyAccountNumber), openingBalance, closingBalance, inflow, outflow,
    hash: uploaded.contentHash };
}

export async function importBankStatementFromCloud(file: File, source: { firmaId: string; yearId: string; bankId: string }) {
  const form = new FormData();
  form.set("statement_file", file);
  return runBankStatementImport(form, source);
}

async function readUploadedStatements(formData: FormData): Promise<UploadedStatement[]> {
  const pastedText = value(formData, "raw_text");
  const files = formData
    .getAll("statement_file")
    .filter((file): file is File => file instanceof File && file.size > 0);

  if (files.length > 0) {
    return Promise.all(files.map((file) => readUploadedFile(file)));
  }

  return pastedText.trim()
    ? [
        {
          text: pastedText,
          fileName: null,
          fileType: null,
          pdfRows: undefined
        }
      ]
    : [];
}

async function findPartnersByAccounts(
  agencijaId: string,
  firmaId: string,
  normalizedAccounts: string[]
) {
  const uniqueAccounts = [...new Set(normalizedAccounts.filter(Boolean))];

  if (uniqueAccounts.length === 0) {
    return new Map<string, string>();
  }

  const learnedAccounts = await prisma.partnerBankAccount.findMany({
    where: {
      agencija_id: agencijaId,
      is_active: true,
      normalized_account_number: {
        in: uniqueAccounts
      },
      OR: [
        {
          firma_id: firmaId
        },
        {
          firma_id: {
            equals: null
          }
        }
      ]
    },
    select: {
      normalized_account_number: true,
      firma_id: true,
      partner_id: true
    }
  });
  const result = new Map<string, string>();

  for (const account of learnedAccounts.filter((account) => !account.firma_id)) {
    result.set(account.normalized_account_number, account.partner_id);
  }

  for (const account of learnedAccounts.filter((account) => account.firma_id === firmaId)) {
    result.set(account.normalized_account_number, account.partner_id);
  }

  const missingAccounts = uniqueAccounts.filter((account) => !result.has(account));

  if (missingAccounts.length === 0) {
    return result;
  }

  const ziroAccounts = await prisma.komitentZiroRacun.findMany({
    where: {
      aktivan: true,
      komitent: { aktivan: true, OR: [
        { firma_id: firmaId },
        { firma_id: null, agencija_id: agencijaId },
        { firma_id: null, agencija_id: null, scope: "GLOBAL" }
      ] }
    },
    select: {
      broj_racuna: true,
      komitent_id: true
    }
  });

  for (const account of ziroAccounts) {
    const normalized = normalizeAccountNumber(account.broj_racuna);

    if (missingAccounts.includes(normalized) && !result.has(normalized)) {
      result.set(normalized, account.komitent_id);
    }
  }

  return result;
}

async function resolveStatementLineStatus(
  tx: Prisma.TransactionClient,
  firmaId: string,
  line: {
    direction: string;
    debit_account_code: string | null;
    credit_account_code: string | null;
    partner_id: string | null;
    posting_status: string;
  }
) {
  if (line.posting_status === lineStatuses.ignored) {
    return lineStatuses.ignored;
  }

  const accountId =
    line.direction === "INFLOW" ? line.credit_account_code : line.debit_account_code;

  if (!accountId) {
    return lineStatuses.needsReview;
  }

  const account = await resolveCompanyAccount(tx, firmaId, accountId);

  return account?.analitika_obavezna && !line.partner_id
    ? lineStatuses.needsReview
    : lineStatuses.ready;
}

export async function importBankStatement(formData: FormData) {
  await runBankStatementImport(formData);
}

async function runBankStatementImport(formData: FormData, mail?: { firmaId: string; yearId: string; bankId?: string }, scheduled?: ScheduledBankContext) {
  const run = () => executeBankStatementImport(formData, mail, scheduled);
  return scheduled ? withPartnerAgency(scheduled.agencyId, run) : run();
}

async function executeBankStatementImport(formData: FormData, mail?: { firmaId: string; yearId: string; bankId?: string }, scheduled?: ScheduledBankContext) {
  const fail: (code: string) => never = (code) => {
    if (mail) {
      const messages: Record<string, string> = {
        izvod_obavezno: "Za račun firme podesite konto banke u Podešavanjima izvoda.",
        godina_zakljucena: "Poslovna godina je zaključana.", izvod_prazan: "Prilog je prazan.",
        izvod_nema_broj: "Parser nije pronašao broj izvoda.", izvod_nema_datum: "Parser nije pronašao datum izvoda.",
        izvod_nema_stanja: "Parser nije pronašao početno i krajnje stanje.", izvod_nema_stavki: "Parser nije pronašao stavke izvoda."
      };
      throw new MailImportError(messages[code] || "Prilog zahtijeva ručnu provjeru.");
    }
    redirectStatements(code);
  };
  const { user, firma, poslovnaGodina } = await getActiveContext("create", scheduled);
  let companyBankAccountId = value(formData, "company_bank_account_id");
  const bankAccountKontoCode = nullableValue(formData, "bank_account_konto_code");
  const requestedBusinessUnitId = nullableValue(formData, "poslovna_jedinica_id");
  const uploadedStatements = await readUploadedStatements(formData);
  if (mail) {
    if (!firma || !poslovnaGodina || !user.agencija_id || firma.id !== mail.firmaId || poslovnaGodina.id !== mail.yearId) {
      throw new MailImportError("Aktivna firma ili godina je promijenjena. Osvježite stranicu.");
    }
    if (uploadedStatements.length !== 1) throw new MailImportError("Izaberite jedan prilog.");
    if (mail.bankId) {
      companyBankAccountId = mail.bankId;
    } else {
      const parsed = parseStatement(uploadedStatements[0].text, null, uploadedStatements[0].pdfRows);
      if (!normalizeStatementAccount(parsed.companyAccountNumber)) throw new MailImportError("Račun firme nije prepoznat u prilogu. Potrebna je ručna provjera.");
      const accounts = await prisma.firmaBankovniRacun.findMany({ where: {
        agencija_id: user.agencija_id, firma_id: firma.id, aktivan: true, is_deleted: false
      }});
      const matching = accounts.filter((account) => normalizeStatementAccount(account.broj_racuna) === normalizeStatementAccount(parsed.companyAccountNumber));
      if (matching.length !== 1) throw new MailImportError("Račun iz priloga ne pripada aktivnoj firmi ili nije jednoznačan.");
      companyBankAccountId = matching[0].id;
    }
  }


  if (
    !user.agencija_id ||
    !firma ||
    !poslovnaGodina ||
    !companyBankAccountId ||
    uploadedStatements.length === 0
  ) {
    fail("izvod_obavezno");
  }

  if (poslovnaGodina.zakljucena) {
    fail("godina_zakljucena");
  }

  const [companyBankAccount, bankAccountKonto, businessUnit] = await Promise.all([
    prisma.firmaBankovniRacun.findFirst({
      where: {
        id: companyBankAccountId,
        agencija_id: user.agencija_id,
        firma_id: firma.id,
        is_deleted: false,
        aktivan: true
      },
      select: {
        id: true,
        naziv_banke: true,
        broj_racuna: true
      }
    }),
    bankAccountKontoCode
      ? resolveCompanyAccount(prisma, firma.id, bankAccountKontoCode)
      : null,
    requestedBusinessUnitId
      ? prisma.poslovnaJedinica.findFirst({
          where: {
            id: requestedBusinessUnitId,
            agencija_id: user.agencija_id,
            firma_id: firma.id,
            aktivna: true,
            is_deleted: false
          },
          select: { id: true }
        })
      : null
  ]);
  if (requestedBusinessUnitId && !businessUnit) fail("izvod_obavezno");

  const bankSetting = companyBankAccount
    ? await effectiveBankSetting(prisma, firma.id, companyBankAccount.id, true)
    : null;
  const effectiveBankAccountKonto = bankAccountKonto
    ? bankAccountKonto
    : bankSetting?.bank_account_konto_id
      ? { id: bankSetting.bank_account_konto_id }
      : null;

  if (!companyBankAccount || !effectiveBankAccountKonto) {
    fail("izvod_obavezno");
  }

  const manualOverridesAllowed = uploadedStatements.length === 1;
  const importedStatementIds: string[] = [];
  const duplicateIds: string[] = [];
  let duplicateCount = 0;
  let invalidCount = 0;
  let firstInvalidMessage: string | null = null;

  for (const uploaded of uploadedStatements) {
    const parsedStatement = parseStatement(
      uploaded.text,
      companyBankAccount.naziv_banke,
      uploaded.pdfRows
    );
    if (mail) {
      assertStatementAccount(parsedStatement.companyAccountNumber, companyBankAccount.broj_racuna);
      if (!parsedStatement.statementDate || parsedStatement.statementDate.getUTCFullYear() !== poslovnaGodina.godina) {
        throw new MailImportError("Datum izvoda ne pripada aktivnoj poslovnoj godini.");
      }
    }
    const statementNumber = manualOverridesAllowed
      ? value(formData, "statement_number") || parsedStatement.statementNumber || ""
      : parsedStatement.statementNumber || "";
    const statementDate = manualOverridesAllowed
      ? parseDateInput(value(formData, "statement_date")) ?? parsedStatement.statementDate ?? null
      : parsedStatement.statementDate ?? null;
    const openingBalance = manualOverridesAllowed
      ? parseOptionalMoneyToCents(value(formData, "opening_balance")) ??
        parsedStatement.openingBalance ??
        null
      : parsedStatement.openingBalance ?? null;
    const closingBalance = manualOverridesAllowed
      ? parseOptionalMoneyToCents(value(formData, "closing_balance")) ??
        parsedStatement.closingBalance ??
        null
      : parsedStatement.closingBalance ?? null;
    const invalidMessage = !uploaded.text.trim()
      ? "izvod_prazan"
      : !statementNumber
        ? "izvod_nema_broj"
        : !statementDate
          ? "izvod_nema_datum"
          : openingBalance === null || closingBalance === null
            ? "izvod_nema_stanja"
            : parsedStatement.lines.length === 0
              ? "izvod_nema_stavki"
              : null;

    if (invalidMessage) {
      firstInvalidMessage ??= invalidMessage;
      invalidCount += 1;
      continue;
    }

    if (!statementDate || openingBalance === null || closingBalance === null) {
      continue;
    }

    const validStatementDate = statementDate;
    const validOpeningBalance = openingBalance;
    const validClosingBalance = closingBalance;
    const parsedLines = parsedStatement.lines;
    const normalizedLineAccounts = parsedLines
      .map((line) => line.normalizedAccountNumber)
      .filter((account): account is string => Boolean(account));
    const partnerByAccount = await findPartnersByAccounts(
      user.agencija_id,
      firma.id,
      normalizedLineAccounts
    );
    const [rules, ownBankAccounts, ownBankSettings] = await Promise.all([
      effectiveBankRules(prisma, user.agencija_id!, firma.id),
      prisma.firmaBankovniRacun.findMany({
        where: {
          agencija_id: user.agencija_id,
          firma_id: firma.id,
          is_deleted: false,
          aktivan: true
        },
        select: {
          id: true,
          broj_racuna: true
        }
      }),
      prisma.bankStatementAccountSetting.findMany({
        where: {
          agencija_id: user.agencija_id,
          firma_id: firma.id
        },
        select: {
          company_bank_account_id: true,
          bank_account_konto: {
            select: {
              id: true,
              sifra: true,
              analitika_obavezna: true
            }
          }
        }
      })
    ]);
    const ownBankAccountByNormalized = new Map(
      ownBankAccounts
        .filter((account) => account.id !== companyBankAccount.id)
        .map((account) => [normalizeAccountNumber(account.broj_racuna), account])
        .filter(([normalized]) => Boolean(normalized)) as [string, (typeof ownBankAccounts)[number]][]
    );
    const ownBankSettingByAccountId = new Map(
      ownBankSettings
        .filter((setting) => setting.bank_account_konto)
        .map((setting) => [setting.company_bank_account_id, setting.bank_account_konto])
    );
    const totalInflow =
      parsedStatement.totalInflow ?? parsedLines.reduce((sum, line) => sum + line.inflow, 0);
    const totalOutflow =
      parsedStatement.totalOutflow ?? parsedLines.reduce((sum, line) => sum + line.outflow, 0);
    const balanceOk = validOpeningBalance + totalInflow - totalOutflow === validClosingBalance;
    const statementLines = await Promise.all(parsedLines.map(async (line, index) => {
      const direction = line.inflow > 0 ? "INFLOW" : "OUTFLOW";
      const ownCounterpartyAccount = line.normalizedAccountNumber
        ? ownBankAccountByNormalized.get(line.normalizedAccountNumber)
        : null;
      const ownTransferAccount = ownCounterpartyAccount
        ? ownBankSettingByAccountId.get(ownCounterpartyAccount.id) ?? null
        : null;
      const rule = ownTransferAccount
        ? null
        : bestBankStatementRuleForLine(rules, direction, line, firma.id);
      const ruleAccount = rule
        ? await resolveCompanyAccount(prisma, firma.id, rule.account_code ?? rule.account.sifra)
        : null;
      const partnerId = ownTransferAccount
        ? null
        : (line.normalizedAccountNumber ? partnerByAccount.get(line.normalizedAccountNumber) : null)
          ?? rule?.partner_id ?? null;
      const ruleAccountId = ownTransferAccount?.id ?? ruleAccount?.id ?? null;
      const ruleAccountRequiresPartner = Boolean(ruleAccount?.analitika_obavezna);
      const ruleReady = Boolean(
        ownTransferAccount ||
          (rule && !rule.requires_review && ruleAccountId && (!ruleAccountRequiresPartner || partnerId))
      );

      return {
        line_number: index + 1,
        posting_date: line.postingDate,
        value_date: line.valueDate ?? line.postingDate,
        reference_number: line.referenceNumber,
        payment_code: line.paymentCode ?? null,
        counterparty_name: line.counterpartyName,
        description: line.description,
        counterparty_account_number: line.accountNumber,
        counterparty_account_number_normalized: line.normalizedAccountNumber,
        inflow_amount: centsToDecimal(line.inflow),
        outflow_amount: centsToDecimal(line.outflow),
        direction,
        partner_id: partnerId,
        debit_account_id: direction === "OUTFLOW" ? ruleAccountId : null,
        credit_account_id: direction === "INFLOW" ? ruleAccountId : null,
        match_status: partnerId ? lineStatuses.matchedPartner : lineStatuses.unmatched,
        posting_status: ruleReady ? lineStatuses.ready : lineStatuses.needsReview,
        confidence_score: ownTransferAccount ? 100 : ruleReady ? 95 : partnerId ? 85 : 0,
        raw_text: line.rawText,
        created_by: user.id,
        updated_by: user.id
      };
    }));
    const amountSnapshot = { opening_balance: centsToDecimal(validOpeningBalance), closing_balance: centsToDecimal(validClosingBalance),
      total_inflow: centsToDecimal(totalInflow), total_outflow: centsToDecimal(totalOutflow), lines: statementLines };
    const amountBlockers = bankStatementAmountBlockers(amountSnapshot);
    const initialStatus = bankStatementAmountsReady(amountSnapshot)
      ? bankStatementStatuses.ready
      : balanceOk
        ? bankStatementStatuses.needsReview
        : bankStatementStatuses.imported;

    let isDuplicate = false;
    const statement = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM firme WHERE id = ${firma.id}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id = ${poslovnaGodina.id}::uuid FOR UPDATE`;
      const activeCompany = await tx.firma.findFirst({ where: { id: firma.id, agencija_id: user.agencija_id!, aktivan: true, is_deleted: false } });
      if (!activeCompany) throw new MailImportError("Firma više nije dostupna.");
      const currentYear = await tx.poslovnaGodina.findFirst({ where: { id: poslovnaGodina.id, firma_id: firma.id } });
      if (!currentYear || currentYear.zakljucena) throw new MailImportError("Poslovna godina je zaključana.");
      const existing = await tx.bankStatement.findFirst({ where: {
        agencija_id: user.agencija_id!, firma_id: firma.id,
        OR: [
          { poslovna_godina_id: poslovnaGodina.id, company_bank_account_id: companyBankAccount.id, statement_number: statementNumber },
          ...(uploaded.contentHash ? [{ sadrzaj_hash: uploaded.contentHash }] : [])
        ]
      }});
      const normalizedNumber = statementIdentity(statementNumber, currentYear.godina);
      const equivalent = !existing && mail ? (await tx.bankStatement.findMany({ where: {
        agencija_id: user.agencija_id!, firma_id: firma.id, poslovna_godina_id: poslovnaGodina.id,
        company_bank_account_id: companyBankAccount.id
      }})).filter(row => statementIdentity(row.statement_number, currentYear.godina) === normalizedNumber) : [];
      if (equivalent.length > 1) throw new MailImportError("Više izvoda ima isti broj. Potrebna je provjera.");
      const duplicate = existing ?? equivalent[0];
      if (duplicate) {
        if (mail && (duplicate.is_deleted || duplicate.poslovna_godina_id !== poslovnaGodina.id || duplicate.company_bank_account_id !== companyBankAccount.id ||
          duplicate.statement_date.getTime() !== validStatementDate.getTime() ||
          decimalToCents(duplicate.opening_balance) !== validOpeningBalance || decimalToCents(duplicate.closing_balance) !== validClosingBalance ||
          decimalToCents(duplicate.total_inflow) !== totalInflow || decimalToCents(duplicate.total_outflow) !== totalOutflow)) {
          throw new MailImportError("Izvod sa istim identitetom već postoji, ali podaci se razlikuju ili je obrisan. Potrebna je provjera.");
        }
        isDuplicate = true;
        return { id: duplicate.id };
      }
      const lockedPeriods = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firma.id}::uuid AND datum_od<=${validStatementDate} AND datum_do>=${validStatementDate} FOR UPDATE`;
    if (lockedPeriods.some(period => period.status === "LOCKED")) throw new MailImportError("PDV period je zaključan.");
    if (scheduled) await scheduledContext(scheduled);
    return tx.bankStatement.create({
      data: {
        agencija_id: user.agencija_id!,
        firma_id: firma.id,
        poslovna_godina_id: poslovnaGodina.id,
        poslovna_jedinica_id: businessUnit?.id ?? null,
        company_bank_account_id: companyBankAccount.id,
        bank_account_konto_id: effectiveBankAccountKonto.id,
        statement_number: statementNumber,
        statement_date: validStatementDate,
        opening_balance: centsToDecimal(validOpeningBalance),
        total_inflow: centsToDecimal(totalInflow),
        total_outflow: centsToDecimal(totalOutflow),
        closing_balance: centsToDecimal(validClosingBalance),
        status: initialStatus,
        sadrzaj_hash: uploaded.contentHash ?? null,
        file_name: uploaded.fileName,
        file_type: uploaded.fileType,
        raw_text: uploaded.text,
        parse_notes: [
          `Parser: ${parsedStatement.parser}`,
          parsedStatement.companyAccountNumber
            ? `Račun iz fajla: ${parsedStatement.companyAccountNumber}`
            : "",
          parsedStatement.notes ?? "",
          balanceOk ? "" : "Početno stanje + priliv - odliv nije jednako krajnjem stanju.",
          ...amountBlockers,
          initialStatus === bankStatementStatuses.ready
            ? "Sve stavke su mapirane pravilima; izvod je spreman za knjiženje."
            : ""
        ]
          .filter(Boolean)
          .join(" | ") || null,
        created_by: user.id,
        updated_by: user.id,
        lines: {
          create: statementLines
        }
      },
      select: {
        id: true
      }
    });
    });

    if (isDuplicate) {
      duplicateIds.push(statement.id);
      duplicateCount += 1;
      continue;
    }

    importedStatementIds.push(statement.id);

    await operationAudit({
      korisnikId: user.id,
      agencijaId: user.agencija_id,
      firmaId: firma.id,
      modul: "agencija.izvodi",
      akcija: "import",
      tipEntiteta: "BankStatement",
      entitetId: statement.id,
      novaVrijednost: mail?.bankId ? { izvor: "ONEDRIVE" } : undefined
    }, scheduled);
  }

  if (mail) {
    if (!importedStatementIds.length && !duplicateIds.length) fail(firstInvalidMessage ?? "izvod_nema_stavki");
    if (!scheduled) revalidatePath("/agencija/izvodi");
    return { status: importedStatementIds.length ? "IMPORTED" : "DUPLICATE", statementId: importedStatementIds[0] ?? duplicateIds[0] };
  }

  if (importedStatementIds.length === 0) {
    redirectStatements(
      duplicateCount > 0 ? "izvod_duplikat" : firstInvalidMessage ?? "izvod_nema_stavki"
    );
  }

  if (bankAccountKontoCode && (!bankSetting?.inherited || bankSetting.bank_account_konto?.sifra !== bankAccountKontoCode)) await prisma.bankStatementAccountSetting.upsert({
    where: {
      firma_id_company_bank_account_id: {
        firma_id: firma.id,
        company_bank_account_id: companyBankAccount.id
      }
    },
    create: {
      agencija_id: user.agencija_id,
      firma_id: firma.id,
      company_bank_account_id: companyBankAccount.id,
      bank_account_konto_id: effectiveBankAccountKonto.id,
      last_used_at: new Date(),
      created_by: user.id,
      updated_by: user.id
    },
    update: {
      bank_account_konto_id: effectiveBankAccountKonto.id,
      last_used_at: new Date(),
      updated_by: user.id
    }
  });

  if (!scheduled) revalidatePath("/agencija/izvodi");
  const message =
    importedStatementIds.length > 1
      ? duplicateCount > 0 || invalidCount > 0
        ? "izvodi_uvezeni_djelimicno"
        : "izvodi_uvezeni"
      : duplicateCount > 0 || invalidCount > 0
        ? "izvodi_uvezeni_djelimicno"
        : "izvod_uvezen";

  redirectStatements(message, importedStatementIds[0]);
}

export async function updateBankStatementLines(formData: FormData) {
  const { user, firma, poslovnaGodina } = await getActiveContext("update");
  const statementId = value(formData, "statement_id");

  if (!user.agencija_id || !firma || !poslovnaGodina || !statementId) {
    redirectStatements("izvod_greska");
  }
  const agencijaId = user.agencija_id;

  if (poslovnaGodina.zakljucena) {
    redirectStatements("godina_zakljucena", statementId);
  }

  const statement = await prisma.bankStatement.findFirst({
    where: {
      id: statementId,
      agencija_id: user.agencija_id,
      firma_id: firma.id,
      poslovna_godina_id: poslovnaGodina.id,
      is_deleted: false
    },
    select: {
      id: true,
      status: true,
      bank_account_konto_id: true,
      updated_at: true,
      journal_id: true,
      journal: {
        select: {
          is_deleted: true,
          status: true
        }
      }
    }
  });

  const hasValidJournal = Boolean(statement?.journal && !statement.journal.is_deleted);

  if (
    !statement ||
    (statement.status === bankStatementStatuses.posted && !(hasValidJournal && statement.journal?.status === "DRAFT")) ||
    (hasValidJournal && statement.journal?.status !== "DRAFT") ||
    !statement.bank_account_konto_id
  ) {
    redirectStatements("izvod_greska", statementId);
  }

  const lineIds = formData.getAll("line_id").map((item) => String(item));
  const partnerIds = formData.getAll("partner_id").map((item) => String(item).trim() || null);
  const debitAccountCodes = formData.getAll("debit_account_code").map((item) => String(item).trim() || null);
  const creditAccountCodes = formData.getAll("credit_account_code").map((item) => String(item).trim() || null);
  const lineDirections = formData.getAll("line_direction").map((item) => String(item));
  const allocationTargets = formData.getAll("allocation_target").map((item) => String(item).trim());
  const ignoredIds = new Set(formData.getAll("ignored_line_id").map((item) => String(item)));

  await prisma.$transaction(async (tx) => {
    const current = await lockBankStatement(tx, { userId: user.id, agencyId: agencijaId }, {
      id: statement.id, firma_id: firma.id, poslovna_godina_id: poslovnaGodina.id
    }, ["update"], true);
    if (current.statement.journal_mode === "MANUAL") throw new BankStatementError("izvod_rucni_nalog");
    if (current.statement.updated_at.getTime() !== statement.updated_at.getTime() ||
        (value(formData, "statement_version") && value(formData, "statement_version") !== current.statement.updated_at.toISOString())) {
      throw new BankStatementError("izvod_promijenjen");
    }
    await syncLegacyBankStatementDraft(tx, { userId: user.id, agencyId: agencijaId }, current);
    const affectedKifEntryIds = new Set<string>();
    const affectedKufEntryIds = new Set<string>();

    for (let index = 0; index < lineIds.length; index += 1) {
      const lineId = lineIds[index];
      const lineDirection = lineDirections[index] ?? "";
      const postingStatus = ignoredIds.has(lineId) ? lineStatuses.ignored : lineStatuses.needsReview;
      const debitAccount =
        lineDirection === "OUTFLOW"
          ? await resolveCompanyAccount(tx, firma.id, debitAccountCodes[index] ?? null)
          : null;
      const creditAccount =
        lineDirection === "INFLOW"
          ? await resolveCompanyAccount(tx, firma.id, creditAccountCodes[index] ?? null)
          : null;
      const lineStatus = await resolveStatementLineStatus(tx, firma.id, {
        direction: lineDirection,
        debit_account_code: debitAccountCodes[index] ?? null,
        credit_account_code: creditAccountCodes[index] ?? null,
        partner_id: partnerIds[index] ?? null,
        posting_status: postingStatus
      });

      await tx.bankStatementLine.updateMany({
        where: {
          id: lineId,
          bank_statement_id: statement.id
        },
        data: {
          partner_id: partnerIds[index] ?? null,
          debit_account_id:
            lineDirection === "OUTFLOW"
              ? debitAccount?.id ?? null
              : null,
          credit_account_id:
            lineDirection === "INFLOW"
              ? creditAccount?.id ?? null
              : null,
          match_status: partnerIds[index] ? lineStatuses.matchedPartner : lineStatuses.unmatched,
          posting_status: lineStatus,
          confidence_score: partnerIds[index] ? 85 : 0,
          updated_by: user.id
        }
      });

      const selectedAccount = lineDirection === "INFLOW" ? creditAccount : debitAccount;
      const savedLine = await tx.bankStatementLine.findFirst({
        where: {
          id: lineId,
          bank_statement_id: statement.id
        },
        select: {
          id: true,
          direction: true,
          inflow_amount: true,
          outflow_amount: true,
          partner_id: true,
          counterparty_account_number: true,
          counterparty_account_number_normalized: true,
          description: true,
          payment_code: true,
          reference_number: true,
          allocations: {
            select: {
              kif_entry_id: true,
              kuf_entry_id: true
            }
          }
        }
      });

      if (savedLine) {
        savedLine.allocations.forEach((allocation) => {
          if (allocation.kif_entry_id) {
            affectedKifEntryIds.add(allocation.kif_entry_id);
          }

          if (allocation.kuf_entry_id) {
            affectedKufEntryIds.add(allocation.kuf_entry_id);
          }
        });

        await tx.bankStatementLineAllocation.deleteMany({
          where: {
            bank_statement_line_id: savedLine.id
          }
        });

        const allocationTarget = allocationTargets[index] ?? "";

        if (postingStatus !== lineStatuses.ignored && allocationTarget) {
          const [documentType, entryId] = allocationTarget.split(":");
          const lineAmountCents =
            savedLine.direction === "INFLOW"
              ? decimalToCents(savedLine.inflow_amount)
              : decimalToCents(savedLine.outflow_amount);

          if (documentType === "KIF" && savedLine.direction === "INFLOW" && entryId && savedLine.partner_id) {
            const entry = await tx.kifEntry.findFirst({
              where: {
                id: entryId,
                agencija_id: agencijaId,
                firma_id: firma.id,
                poslovna_godina_id: poslovnaGodina.id,
                is_deleted: false,
                kupac_id: savedLine.partner_id
              },
              select: {
                id: true,
                total_gross: true
              }
            });

            if (entry) {
              const remainingCents = Math.max(0, decimalToCents(entry.total_gross) - await invoiceSettlementPaid(tx, "KIF", entry.id));
              const allocationCents = Math.min(lineAmountCents, remainingCents);

              if (allocationCents > 0) {
                await tx.bankStatementLineAllocation.create({
                  data: {
                    agencija_id: agencijaId,
                    firma_id: firma.id,
                    poslovna_godina_id: poslovnaGodina.id,
                    bank_statement_line_id: savedLine.id,
                    document_type: "KIF",
                    kif_entry_id: entry.id,
                    amount: centsToDecimal(allocationCents),
                    created_by: user.id,
                    updated_by: user.id
                  }
                });
                affectedKifEntryIds.add(entry.id);
              }
            }
          }

          if (documentType === "KUF" && savedLine.direction === "OUTFLOW" && entryId && savedLine.partner_id) {
            const entry = await tx.kufEntry.findFirst({
              where: {
                id: entryId,
                agencija_id: agencijaId,
                firma_id: firma.id,
                poslovna_godina_id: poslovnaGodina.id,
                is_deleted: false,
                dobavljac_id: savedLine.partner_id
              },
              select: {
                id: true,
                total_gross: true
              }
            });

            if (entry) {
              const remainingCents = Math.max(0, decimalToCents(entry.total_gross) - await invoiceSettlementPaid(tx, "KUF", entry.id));
              const allocationCents = Math.min(lineAmountCents, remainingCents);

              if (allocationCents > 0) {
                await tx.bankStatementLineAllocation.create({
                  data: {
                    agencija_id: agencijaId,
                    firma_id: firma.id,
                    poslovna_godina_id: poslovnaGodina.id,
                    bank_statement_line_id: savedLine.id,
                    document_type: "KUF",
                    kuf_entry_id: entry.id,
                    amount: centsToDecimal(allocationCents),
                    created_by: user.id,
                    updated_by: user.id
                  }
                });
                affectedKufEntryIds.add(entry.id);
              }
            }
          }
        }
      }

      if (postingStatus !== lineStatuses.ignored && selectedAccount) {
        const normalizedAccount = savedLine?.counterparty_account_number_normalized;
        const partnerId = partnerIds[index] ?? null;

        if (normalizedAccount) {
          if (partnerId) {
            const owner = await tx.komitent.findFirst({
              where: { id: partnerId, OR: [
                { firma_id: firma.id },
                { firma_id: null, agencija_id: agencijaId },
                { firma_id: null, agencija_id: null, scope: "GLOBAL" }
              ] },
              select: { firma_id: true }
            });
            if (!owner) throw new Error("Partner nije dostupan ovoj firmi.");
            // A private partner can never replace the agency's shared mapping.
            const learnedAccount = await tx.partnerBankAccount.findFirst({
              where: { agencija_id: agencijaId, firma_id: owner.firma_id, normalized_account_number: normalizedAccount },
              select: { id: true }
            });

            if (learnedAccount) {
              await tx.partnerBankAccount.update({
                where: {
                  id: learnedAccount.id
                },
                data: {
                  partner_id: partnerId,
                  account_number: savedLine.counterparty_account_number ?? normalizedAccount,
                  source: "BANK_STATEMENT",
                  is_active: true,
                  updated_by: user.id
                }
              });
            } else {
              await tx.partnerBankAccount.create({
                data: {
                  agencija_id: agencijaId,
                  firma_id: owner.firma_id,
                  partner_id: partnerId,
                  account_number: savedLine.counterparty_account_number ?? normalizedAccount,
                  normalized_account_number: normalizedAccount,
                  source: "BANK_STATEMENT",
                  created_by: user.id,
                  updated_by: user.id
                }
              });
            }
          }

          const existingRule = await tx.bankPostingRule.findFirst({
            where: {
              agencija_id: agencijaId,
              firma_id: firma.id,
              rule_type: "BANK_ACCOUNT",
              direction: lineDirection,
              counterparty_account_number_normalized: normalizedAccount,
              description_contains: null,
              reference_contains: null,
              payment_code: null
            },
            select: {
              id: true
            }
          });

          if (existingRule) {
            await tx.bankPostingRule.update({
              where: {
                id: existingRule.id
              },
              data: {
                partner_id: partnerId,
                counterparty_account_number: savedLine.counterparty_account_number ?? normalizedAccount,
                account_id: selectedAccount.id,
                account_code: selectedAccount.sifra,
                times_used: {
                  increment: 1
                },
                last_used_at: new Date(),
                active: true,
                updated_by: user.id
              }
            });
          } else {
            await tx.bankPostingRule.create({
              data: {
                agencija_id: agencijaId,
                firma_id: firma.id,
                rule_type: "BANK_ACCOUNT",
                direction: lineDirection,
                counterparty_account_number: savedLine.counterparty_account_number ?? normalizedAccount,
                counterparty_account_number_normalized: normalizedAccount,
                description_contains: null,
                reference_contains: null,
                payment_code: null,
                account_id: selectedAccount.id,
                account_code: selectedAccount.sifra,
                partner_id: partnerId,
                priority: 10,
                times_used: 1,
                last_used_at: new Date(),
                created_by: user.id,
                updated_by: user.id
              }
            });
          }
        } else if (savedLine) {
          const paymentCode = normalizeBankPaymentCode(savedLine.payment_code) || null;
          const paymentCodeDefinesAccount = paymentCode === "M02";
          const descriptionContains = paymentCodeDefinesAccount
            ? null
            : learnedDescriptionCondition(savedLine.description);
          const learnedPartnerId = paymentCodeDefinesAccount ? null : partnerId;

          if (descriptionContains || paymentCode) {
            const existingRule = await tx.bankPostingRule.findFirst({
              where: {
                agencija_id: agencijaId,
                firma_id: firma.id,
                rule_type: "ADVANCED",
                direction: lineDirection,
                counterparty_account_number_normalized: null,
                description_contains: descriptionContains,
                reference_contains: null,
                payment_code: paymentCode
              },
              select: {
                id: true
              }
            });

            if (existingRule) {
              await tx.bankPostingRule.update({
                where: {
                  id: existingRule.id
                },
                data: {
                  partner_id: learnedPartnerId,
                  account_id: selectedAccount.id,
                  account_code: selectedAccount.sifra,
                  times_used: {
                    increment: 1
                  },
                  last_used_at: new Date(),
                  active: true,
                  auto_apply: true,
                  requires_review: false,
                  updated_by: user.id
                }
              });
            } else {
              await tx.bankPostingRule.create({
                data: {
                  agencija_id: agencijaId,
                  firma_id: firma.id,
                  rule_type: "ADVANCED",
                  direction: lineDirection,
                  counterparty_account_number: null,
                  counterparty_account_number_normalized: null,
                  description_contains: descriptionContains,
                  reference_contains: null,
                  payment_code: paymentCode,
                  account_id: selectedAccount.id,
                  account_code: selectedAccount.sifra,
                  partner_id: learnedPartnerId,
                  priority: 10,
                  times_used: 1,
                  last_used_at: new Date(),
                  active: true,
                  auto_apply: true,
                  requires_review: false,
                  created_by: user.id,
                  updated_by: user.id
                }
              });
            }
          }
        }
      }
    }

    for (const entryId of affectedKifEntryIds) {
      await refreshBankInvoicePayment(tx, "KIF", entryId, user.id);
    }

    for (const entryId of affectedKufEntryIds) {
      await refreshBankInvoicePayment(tx, "KUF", entryId, user.id);
    }

    const lines = await tx.bankStatementLine.findMany({
      where: {
        bank_statement_id: statement.id
      },
      select: { line_number: true, posting_status: true, direction: true, inflow_amount: true, outflow_amount: true }
    });
    const isReady = bankStatementAmountsReady({ ...current.statement, lines });

    await tx.bankStatement.update({
      where: {
        id: statement.id
      },
      data: {
        status: isReady ? bankStatementStatuses.ready : bankStatementStatuses.needsReview,
        journal_id: current.statement.journal_id,
        posted_at: null,
        posted_by: null,
        updated_by: user.id
      }
    });
    await auditLogInTransaction(tx, {
      korisnikId: user.id, agencijaId, firmaId: firma.id, modul: "agencija.izvodi",
      akcija: "update_lines", tipEntiteta: "BankStatement", entitetId: statement.id
    });
  }).catch(error => {
    if (error instanceof BankStatementError) redirectStatements(error.message, statement.id);
    throw error;
  });

  revalidatePath("/agencija/izvodi");
  redirectStatements("stavke_sacuvane", statement.id);
}

async function applyRulesToStatement(
  actor: BankStatementActor,
  scope: { id: string; firma_id: string; poslovna_godina_id: string; updated_at: Date },
  rules: Awaited<ReturnType<typeof effectiveBankRules>>,
  batch: boolean
) {
  return prisma.$transaction(async (tx) => {
    const current = await lockBankStatement(tx, actor, scope, ["update"], true);
    const { statement } = current;
    if (statement.journal_mode === "MANUAL") throw new BankStatementError("izvod_rucni_nalog");
    if (statement.updated_at.getTime() !== scope.updated_at.getTime() || (batch && statement.status === "POSTED")) {
      throw new BankStatementError("izvod_promijenjen");
    }
    if (!batch) await syncLegacyBankStatementDraft(tx, actor, current);

    // Read only after locking, so a saved manual selection cannot be overwritten.
    const account = { select: { id: true, analitika_obavezna: true } };
    const lines = await tx.bankStatementLine.findMany({
      where: { bank_statement_id: statement.id, posting_status: lineStatuses.needsReview },
      include: { debit_account: account, credit_account: account },
      orderBy: { line_number: "asc" }
    });
    let applied = 0;

    for (const line of lines) {
      const rule = bestBankStatementRuleForLine(
        rules,
        line.direction,
        {
          description: line.description,
          normalizedAccountNumber: line.counterparty_account_number_normalized,
          referenceNumber: line.reference_number,
          paymentCode: line.payment_code
        },
        scope.firma_id
      );

      if (!rule || rule.requires_review) {
        continue;
      }

      const currentAccount = line.direction === "INFLOW" ? line.credit_account : line.debit_account;
      const resolvedRuleAccount = currentAccount
        ? null
        : await resolveCompanyAccount(tx, scope.firma_id, rule.account_code ?? rule.account.sifra);
      const selectedAccount = currentAccount ?? resolvedRuleAccount;
      const partnerId = line.partner_id ?? rule.partner_id ?? null;

      if (!selectedAccount || (selectedAccount.analitika_obavezna && !partnerId)) {
        continue;
      }

      await tx.bankStatementLine.update({
        where: {
          id: line.id
        },
        data: {
          partner_id: partnerId,
          debit_account_id: line.direction === "OUTFLOW" ? selectedAccount.id : null,
          credit_account_id: line.direction === "INFLOW" ? selectedAccount.id : null,
          match_status: partnerId ? lineStatuses.matchedPartner : lineStatuses.unmatched,
          posting_status: lineStatuses.ready,
          confidence_score: 95,
          updated_by: actor.userId
        }
      });

      if (!rule.inherited) await tx.bankPostingRule.update({
        where: {
          id: rule.id
        },
        data: {
          times_used: {
            increment: 1
          },
          last_used_at: new Date(),
          updated_by: actor.userId
        }
      });

      applied += 1;
    }

    if (batch && !applied) return { checked: lines.length, applied };

    const lineStates = await tx.bankStatementLine.findMany({
      where: {
        bank_statement_id: statement.id
      },
      select: { line_number: true, posting_status: true, direction: true, inflow_amount: true, outflow_amount: true }
    });
    const balanceOk =
      decimalToCents(statement.opening_balance) +
        decimalToCents(statement.total_inflow) -
        decimalToCents(statement.total_outflow) ===
      decimalToCents(statement.closing_balance);
    const allLinesReady = bankStatementAmountsReady({ ...statement, lines: lineStates });

    await tx.bankStatement.update({
      where: {
        id: statement.id
      },
      data: {
        status: balanceOk
          ? allLinesReady
            ? bankStatementStatuses.ready
            : bankStatementStatuses.needsReview
          : bankStatementStatuses.imported,
        updated_by: actor.userId
      }
    });

    await auditLogInTransaction(tx, {
      korisnikId: actor.userId, agencijaId: actor.agencyId, firmaId: scope.firma_id, modul: "agencija.izvodi",
      akcija: "reapply_posting_rules", tipEntiteta: "BankStatement", entitetId: statement.id,
      novaVrijednost: { applied_lines: applied }
    });
    return { checked: lines.length, applied };
  }, { timeout: 30000 });
}

export async function reapplyPendingBankRules(companyId: string, yearId: string) {
  const { user, firma, poslovnaGodina } = await getActiveContext("update");
  if (!user.agencija_id || !firma || !poslovnaGodina || companyId !== firma.id || yearId !== poslovnaGodina.id) {
    redirectStatements("izvod_greska");
  }
  if (poslovnaGodina.zakljucena) redirectStatements("godina_zakljucena");

  const actor = { userId: user.id, agencyId: user.agencija_id };
  const [statements, rules] = await Promise.all([
    prisma.bankStatement.findMany({
      where: {
        agencija_id: actor.agencyId, firma_id: firma.id, poslovna_godina_id: poslovnaGodina.id,
        is_deleted: false, status: { not: bankStatementStatuses.posted },
        lines: { some: { posting_status: lineStatuses.needsReview } }
      },
      select: { id: true, firma_id: true, poslovna_godina_id: true, updated_at: true, journal_mode: true },
      orderBy: [{ statement_date: "asc" }, { id: "asc" }]
    }),
    effectiveBankRules(prisma, actor.agencyId, firma.id)
  ]);

  // Keep locks short even when the queue spans many months. Each statement
  // commits its lines, rule usage, readiness and audit together.
  const result = { statements: 0, checked: 0, applied: 0, locked: 0, manual: 0, changed: 0, interrupted: false };
  for (const statement of statements) {
    if (statement.journal_mode === "MANUAL") {
      result.manual++;
      continue;
    }
    try {
      const counts = await applyRulesToStatement(actor, statement, rules, true);
      result.statements++;
      result.checked += counts.checked;
      result.applied += counts.applied;
    } catch (error) {
      if (error instanceof BankStatementError) {
        if (error.message === "pdv_period_zakljucan") { result.locked++; continue; }
        if (error.message === "izvod_rucni_nalog") { result.manual++; continue; }
        if (error.message === "izvod_promijenjen" || error.message === "izvod_greska") { result.changed++; continue; }
        if (error.message === "prava" || error.message === "godina_zakljucena") {
          revalidatePath("/agencija/izvodi", "layout");
          redirectStatements(error.message);
        }
      }
      result.interrupted = true;
      break;
    }
  }
  revalidatePath("/agencija/izvodi");
  revalidatePath("/agencija/izvodi/obrada");
  return result;
}

export async function reapplyBankStatementRules(formData: FormData) {
  const { user, firma, poslovnaGodina } = await getActiveContext("update");
  const statementId = value(formData, "statement_id");

  if (!user.agencija_id || !firma || !poslovnaGodina || !statementId) {
    redirectStatements("izvod_greska");
  }

  if (poslovnaGodina.zakljucena) {
    redirectStatements("godina_zakljucena", statementId);
  }

  const agencijaId = user.agencija_id;
  const statement = await prisma.bankStatement.findFirst({
    where: {
      id: statementId,
      agencija_id: agencijaId,
      firma_id: firma.id,
      poslovna_godina_id: poslovnaGodina.id,
      is_deleted: false,
      OR: [
        { status: { not: bankStatementStatuses.posted } },
        { status: bankStatementStatuses.posted, journal: { is: { status: "DRAFT", is_deleted: false } } }
      ]
    },
    select: { id: true, firma_id: true, poslovna_godina_id: true, updated_at: true }
  });

  if (!statement) {
    redirectStatements("izvod_greska", statementId);
  }

  const rules = await effectiveBankRules(prisma, agencijaId, firma.id);

  const { applied: appliedCount } = await applyRulesToStatement(
    { userId: user.id, agencyId: agencijaId }, statement, rules, false
  ).catch(error => {
    if (error instanceof BankStatementError) redirectStatements(error.message, statement.id);
    throw error;
  });

  revalidatePath("/agencija/izvodi");
  revalidatePath("/agencija/izvodi/obrada");

  const params = new URLSearchParams({
    izvod: statement.id,
    tab: "nalog",
    poruka: appliedCount > 0 ? "pravila_primijenjena" : "pravila_bez_promjene"
  });

  redirect(`/agencija/izvodi?${params.toString()}`);
}

export async function reopenPostedBankStatement(formData: FormData) {
  const { user, firma, poslovnaGodina } = await getActiveContext("post");
  const statementId = value(formData, "statement_id");
  if (!user.agencija_id || !firma || !poslovnaGodina) redirectStatements("izvod_greska");
  try {
    await reopenBankStatement({ userId: user.id, agencyId: user.agencija_id }, {
      statementId, companyId: firma.id, yearId: poslovnaGodina.id
    });
  } catch (error) {
    if (error instanceof BankStatementError) redirectStatements(error.message, statementId);
    throw error;
  }
  revalidatePath("/agencija/izvodi", "layout");
  revalidatePath("/agencija/nalozi", "layout");
  revalidatePath("/agencija/racuni", "layout");
  revalidatePath("/agencija/izvjestaji", "layout");
  redirectStatements("izvod_nacrt", statementId);
}

export async function deleteBankStatement(formData: FormData) {
  const { user, firma, poslovnaGodina } = await getActiveContext("delete");
  const statementId = value(formData, "statement_id");

  if (!user.agencija_id || !firma || !poslovnaGodina || !statementId) {
    redirectStatements("izvod_greska");
  }

  if (poslovnaGodina.zakljucena) {
    redirectStatements("godina_zakljucena", statementId);
  }

  const statement = await prisma.bankStatement.findFirst({
    where: {
      id: statementId,
      agencija_id: user.agencija_id,
      firma_id: firma.id,
      poslovna_godina_id: poslovnaGodina.id,
      is_deleted: false
    },
    select: {
      id: true,
      statement_number: true,
      statement_date: true,
      status: true,
      total_inflow: true,
      total_outflow: true,
      company_bank_account_id: true,
      journal_id: true,
      journal: {
        select: {
          id: true,
          sifra: true,
          is_deleted: true
        }
      },
      _count: {
        select: {
          lines: true
        }
      }
    }
  });

  const hasValidJournal = Boolean(statement?.journal && !statement.journal.is_deleted);

  if (!statement || statement.status === bankStatementStatuses.posted || hasValidJournal) {
    redirectStatements("izvod_greska", statementId);
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.izvodi",
    akcija: "delete",
    tipEntiteta: "BankStatement",
    entitetId: statement.id,
    staraVrijednost: {
      id: statement.id,
      statement_number: statement.statement_number,
      statement_date: statement.statement_date,
      status: statement.status,
      company_bank_account_id: statement.company_bank_account_id,
      total_inflow: statement.total_inflow,
      total_outflow: statement.total_outflow,
      line_count: statement._count.lines
    }
  });

  await prisma.bankStatement.delete({
    where: {
      id: statement.id
    }
  });

  revalidatePath("/agencija/izvodi");
  redirectStatements("izvod_obrisan");
}

export async function saveBankStatementAccountSettings(formData: FormData) {
  await requireRole("admin_agencije");
  const { user, firma, poslovnaGodina } = await getActiveContext("manage");
  const companyBankAccountIds = formData.getAll("company_bank_account_id").map((item) => String(item));
  const bankAccountKontoCodes = formData.getAll("bank_account_konto_code").map((item) => String(item).trim() || null);
  const journalTypeIds = formData.getAll("journal_type_id").map((item) => String(item).trim() || null);

  if (!user.agencija_id || !firma || !poslovnaGodina) {
    redirect("/agencija/izvodi/podesavanja?poruka=podesavanja_greska");
  }
  const agencijaId = user.agencija_id;

  if (poslovnaGodina.zakljucena) {
    redirect("/agencija/izvodi/podesavanja?poruka=godina_zakljucena");
  }

  await prisma.$transaction(async (tx) => {
    for (let index = 0; index < companyBankAccountIds.length; index += 1) {
      const companyBankAccountId = companyBankAccountIds[index];

      if (!companyBankAccountId) {
        continue;
      }

      const companyBankAccount = await tx.firmaBankovniRacun.findFirst({
        where: {
          id: companyBankAccountId,
          agencija_id: agencijaId,
          firma_id: firma.id,
          is_deleted: false,
          aktivan: true
        },
        select: {
          id: true
        }
      });

      if (!companyBankAccount) {
        continue;
      }

      const bankAccountKonto = await resolveCompanyAccount(tx, firma.id, bankAccountKontoCodes[index] ?? null);
      const journalTypeId = journalTypeIds[index] ?? null;
      const journalType = journalTypeId
        ? await tx.vrstaNaloga.findFirst({
            where: {
              id: journalTypeId,
              aktivan: true,
              ...journalTypeScope(agencijaId, firma.id)
            },
            select: {
              id: true
            }
          })
        : null;

      await tx.bankStatementAccountSetting.upsert({
        where: {
          firma_id_company_bank_account_id: {
            firma_id: firma.id,
            company_bank_account_id: companyBankAccount.id
          }
        },
        create: {
          agencija_id: agencijaId,
          firma_id: firma.id,
          company_bank_account_id: companyBankAccount.id,
          bank_account_konto_id: bankAccountKonto?.id ?? null,
          journal_type_id: journalType?.id ?? null,
          created_by: user.id,
          updated_by: user.id
        },
        update: {
          bank_account_konto_id: bankAccountKonto?.id ?? null,
          journal_type_id: journalType?.id ?? null,
          updated_by: user.id
        }
      });
    }
  });

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.izvodi",
    akcija: "save_bank_settings",
    tipEntiteta: "BankStatementAccountSetting"
  });

  revalidatePath("/agencija/izvodi");
  revalidatePath("/agencija/izvodi/podesavanja");
  redirect("/agencija/izvodi/podesavanja?poruka=podesavanja_sacuvana");
}

export async function createBankPostingRule(formData: FormData) {
  const { user, firma, poslovnaGodina } = await getActiveContext("manage");
  const ruleId = nullableValue(formData, "rule_id");
  const scope = value(formData, "scope") === "AGENCY" ? "AGENCY" : "FIRM";
  const accountNumber = nullableValue(formData, "counterparty_account_number");
  const direction = value(formData, "direction");
  const accountCode = nullableValue(formData, "account_code");
  const descriptionContains = nullableValue(formData, "description_contains");
  const referenceContains = nullableValue(formData, "reference_contains");
  const paymentCode = normalizeBankPaymentCode(nullableValue(formData, "payment_code")) || null;
  const priority = Number(value(formData, "priority") || "10");
  const normalizedAccount = normalizeAccountNumber(accountNumber);

  if (
    !user.agencija_id ||
    !firma ||
    !poslovnaGodina ||
    !["INFLOW", "OUTFLOW"].includes(direction) ||
    !accountCode ||
    (!normalizedAccount && !descriptionContains && !referenceContains && !paymentCode) ||
    !Number.isSafeInteger(priority)
  ) {
    redirect("/agencija/izvodi/pravila?poruka=pravilo_obavezno");
  }
  const agencijaId = user.agencija_id;
  const targetFirmaId = scope === "AGENCY" ? null : firma.id;

  if (poslovnaGodina.zakljucena) {
    redirect("/agencija/izvodi/pravila?poruka=godina_zakljucena");
  }

  const editedRule = ruleId
    ? await prisma.bankPostingRule.findFirst({
        where: {
          id: ruleId,
          agencija_id: agencijaId,
          OR: [
            {
              firma_id: firma.id
            },
            {
              firma_id: {
                equals: null
              }
            }
          ]
        },
        select: {
          id: true,
          firma_id: true
        }
      })
    : null;

  if (ruleId && !editedRule) {
    redirect("/agencija/izvodi/pravila?poruka=pravilo_obavezno");
  }

  const account = await prisma.$transaction(async (tx) =>
    resolveCompanyAccount(tx, firma.id, accountCode)
  );

  if (!account) {
    redirect("/agencija/izvodi/pravila?poruka=pravilo_obavezno");
  }

  const ruleType =
    descriptionContains || referenceContains || paymentCode || !normalizedAccount
      ? "ADVANCED"
      : "BANK_ACCOUNT";
  const updateExistingRuleId =
    editedRule && editedRule.firma_id === targetFirmaId
      ? editedRule.id
      : null;
  const duplicateRule = updateExistingRuleId
    ? null
    : await prisma.bankPostingRule.findFirst({
        where: {
          agencija_id: agencijaId,
          firma_id: targetFirmaId
            ? targetFirmaId
            : {
                equals: null
              },
          rule_type: ruleType,
          direction,
          counterparty_account_number_normalized: normalizedAccount || null,
          description_contains: descriptionContains,
          reference_contains: referenceContains,
          payment_code: paymentCode
        },
        select: {
          id: true
        }
      });
  const ruleToUpdateId = updateExistingRuleId ?? duplicateRule?.id ?? null;

  if (ruleToUpdateId) {
    await prisma.bankPostingRule.update({
      where: {
        id: ruleToUpdateId
      },
      data: {
        rule_type: ruleType,
        direction,
        counterparty_account_number: accountNumber,
        counterparty_account_number_normalized: normalizedAccount || null,
        description_contains: descriptionContains,
        reference_contains: referenceContains,
        payment_code: paymentCode,
        account_id: account.id,
        account_code: account.sifra,
        priority,
        active: true,
        auto_apply: true,
        requires_review: false,
        last_used_at: new Date(),
        updated_by: user.id
      }
    });
  } else {
    await prisma.bankPostingRule.create({
      data: {
        agencija_id: agencijaId,
        firma_id: targetFirmaId,
        rule_type: ruleType,
        direction,
        counterparty_account_number: accountNumber,
        counterparty_account_number_normalized: normalizedAccount || null,
        description_contains: descriptionContains,
        reference_contains: referenceContains,
        payment_code: paymentCode,
        account_id: account.id,
        account_code: account.sifra,
        priority,
        times_used: 1,
        last_used_at: new Date(),
        active: true,
        created_by: user.id,
        updated_by: user.id
      }
    });
  }

  await auditLog({
    korisnikId: user.id,
    agencijaId,
    firmaId: firma.id,
    modul: "agencija.izvodi",
    akcija: "create_posting_rule",
    tipEntiteta: "BankPostingRule"
  });

  revalidatePath("/agencija/izvodi/pravila");
  redirect("/agencija/izvodi/pravila?poruka=pravilo_sacuvano");
}

export async function deleteBankPostingRule(formData: FormData) {
  const { user, firma, poslovnaGodina } = await getActiveContext("manage");
  const ruleId = value(formData, "rule_id");

  if (!user.agencija_id || !firma || !poslovnaGodina || !ruleId) {
    redirect("/agencija/izvodi/pravila?poruka=pravilo_obavezno");
  }

  if (poslovnaGodina.zakljucena) {
    redirect("/agencija/izvodi/pravila?poruka=godina_zakljucena");
  }

  const rule = await prisma.bankPostingRule.findFirst({
    where: {
      id: ruleId,
      agencija_id: user.agencija_id,
      active: true,
      OR: [
        {
          firma_id: firma.id
        },
        {
          firma_id: {
            equals: null
          }
        }
      ]
    },
    select: {
      id: true,
      firma_id: true,
      rule_type: true,
      direction: true,
      counterparty_account_number: true,
      counterparty_account_number_normalized: true,
      description_contains: true,
      reference_contains: true,
      payment_code: true,
      account_code: true,
      partner_id: true,
      priority: true
    }
  });

  if (!rule) {
    redirect("/agencija/izvodi/pravila?poruka=pravilo_obavezno");
  }

  await prisma.bankPostingRule.update({
    where: {
      id: rule.id
    },
    data: {
      active: false,
      updated_by: user.id
    }
  });

  await auditLog({
    korisnikId: user.id,
    agencijaId: user.agencija_id,
    firmaId: firma.id,
    modul: "agencija.izvodi",
    akcija: "delete_posting_rule",
    tipEntiteta: "BankPostingRule",
    entitetId: rule.id,
    staraVrijednost: rule
  });

  revalidatePath("/agencija/izvodi/pravila");
  redirect("/agencija/izvodi/pravila?poruka=pravilo_obrisano");
}

class PostingLineError extends BankStatementError {
  constructor(code: string, readonly line: number) { super(code); }
}

type PostingContext = Awaited<ReturnType<typeof getActiveContext>>;
export const postingMessages: Record<string, string> = {
  izvodi_prekinuti: "Dio izvoda je proknjižen. Provjerite pregled prije nastavka.",
  izvodi_isteklo_vrijeme: "Isteklo je vrijeme za knjiženje grupe. Osvježite pregled i nastavite sa preostalim izvodima.",
  izvodi_sukob: "Druga obrada je promijenila podatke. Osvježite pregled i provjerite statuse.",
  ...manualBankMessages,
  izvod_promet_greska: "Promet ili stanje ne odgovaraju stavkama izvoda.",
  izvod_bez_konta: "Nedostaje konto banke.",
  izvod_stavke: "Stavka nije uparena i sačuvana za knjiženje.",
  partner_obavezan: "Nedostaje obavezni partner za izabrano konto.",
  izvod_konto_banke: "Konto banke zahtijeva partnera. Provjerite podešavanje banke.",
  partner_nedostupan: "Partner nije dostupan aktivnoj firmi.",
  vrsta_izvoda_ne_postoji: "Nije podešena aktivna vrsta naloga za izvode.",
  knjizenje_greska: "Grupa nije potvrđena. Provjerite stanje prije nastavka."
};

function readyStatementsForPosting(agencyId: string, companyId: string, yearId: string) {
  return prisma.bankStatement.findMany({
    where: {
      agencija_id: agencyId,
      firma_id: companyId,
      poslovna_godina_id: yearId,
      status: bankStatementStatuses.ready,
      is_deleted: false
    },
    orderBy: [
      {
        statement_date: "asc"
      },
      {
        statement_number: "asc"
      }
    ],
    select: {
      id: true
    }
  });
}

export async function postSelectedBankStatements(formData: FormData, scheduled?: ScheduledBankContext) {
  const run = async () => {
    const context = await getActiveContext("post", scheduled);
    const ids = [...new Set(formData.getAll("statement_id").map(String))];
    const versions = value(formData, "statement_version") ? formData : undefined;
    if (!ids.length) redirectStatements("izvod_nije_izabran");
    if (scheduled) return (await postGroup(context, ids, scheduled, versions)).postedIds;
    return postFromForm(context, ids, versions);
  };
  return scheduled ? withPartnerAgency(scheduled.agencyId, run) : run();
}

export async function postReadyBankStatements() {
  const context = await getActiveContext("post");
  const ids = await readyIds(context);
  return postFromForm(context, ids, undefined, true);
}

async function readyIds({user, firma, poslovnaGodina}: PostingContext) {
  if (!user.agencija_id || !firma || !poslovnaGodina) return [];
  return (await readyStatementsForPosting(user.agencija_id, firma.id, poslovnaGodina.id)).map(row => row.id);
}

// The server-action fallback and single-statement editor keep their existing redirects.
async function postFromForm(context: PostingContext, ids: string[], versions?: FormData, ready = false): Promise<never> {
  let first: string | undefined;
  let issue: GroupResult["issues"][number] | undefined;
  for (let offset = 0; offset < ids.length; offset += postingBatchSize) {
    const batch = await postGroup(context, ids.slice(offset, offset + postingBatchSize), undefined, versions);
    first ??= batch.postedIds[0];
    issue ??= batch.issues[0];
    if (batch.stopCode) redirectStatements(first ? "izvodi_prekinuti" : batch.stopCode);
  }
  if (first) redirectStatements(issue ? "izvodi_proknjizeni_dio_za_provjeru" : "izvodi_proknjizeni", first);
  if (ready && issue?.code === "izvod_promet_greska") redirectStatements("izvodi_za_provjeru");
  if (issue?.code) redirectStatements(issue.code, issue.id);
  redirectStatements("nema_spremnih_izvoda");
}

export async function prepareBankStatementPosting(companyId: string, yearId: string) {
  const context = await getActiveContext("post");
  if (!context.user.agencija_id || context.firma?.id !== companyId || context.poslovnaGodina?.id !== yearId) {
    return null;
  }
  return {
    readyIds: () => readyIds(context),
    async post(ids: string[]): Promise<PostingBatch> {
      const { postedIds, issues, stopCode } = await postGroup(context, ids);
      return {
        posted: postedIds.length, issues,
        ...(stopCode ? { stopped: postingMessages[stopCode] ?? postingMessages.knjizenje_greska } : {})
      };
    }
  };
}

type GroupResult = { postedIds: string[]; issues: (PostingIssue & {code?: string})[]; stopCode?: string };

async function postGroup(
  { user, firma, poslovnaGodina }: PostingContext, statementIds: string[],
  scheduled?: ScheduledBankContext, versions?: FormData
): Promise<GroupResult> {
  const stop = (stopCode: string): GroupResult => ({postedIds: [], issues: [], stopCode});
  if (!user.agencija_id || !firma || !poslovnaGodina) return stop("prava");
  if (poslovnaGodina.zakljucena) return stop("godina_zakljucena");
  if (!statementIds.length || statementIds.length > postingBatchSize) throw Error("Invalid group size");
  const agencijaId = user.agencija_id;
  const firmaId = firma.id;
  const poslovnaGodinaId = poslovnaGodina.id;
  const poslovnaGodinaValue = poslovnaGodina.godina;

  const requestHeaders = scheduled ? null : await headers();
  const run = () => prisma.$transaction(async (tx): Promise<GroupResult> => {
    const postedIds: string[] = [];
    const issues: GroupResult["issues"] = [];
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firmaId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodinaId}::uuid FOR UPDATE`;
    const currentYear = await tx.poslovnaGodina.findFirst({ where: { id: poslovnaGodinaId, firma_id: firmaId, zakljucena: false, firma: { agencija_id: agencijaId, aktivan: true, is_deleted: false } } });
    if (!currentYear) throw new BankStatementError("godina_zakljucena");
    await assertBankStatementAccess(tx, { userId: user.id, agencyId: agencijaId }, firmaId, ["post"]);
    const defaultJournalType = await tx.vrstaNaloga.findFirst({
      where: {
        ...journalTypeScope(agencijaId, firmaId),
        aktivan: true,
        sifra: "BANK_STATEMENT"
      },
      select: {
        id: true,
        prefiks: true
      }
    });

    if (!defaultJournalType) {
      throw new BankStatementError("vrsta_izvoda_ne_postoji");
    }

    const defaultType = defaultJournalType;
    const {datum_od: yearStart, datum_do: yearEnd} = currentYear;
    // A business validation failure rolls back just this statement, including its journal and settlements.
    // Infrastructure, rights and audit failures abort the transaction for the whole group.
    for (const statementId of statementIds) {
      await tx.$queryRaw`SELECT id FROM bank_statements WHERE id=${statementId}::uuid AND agencija_id=${agencijaId}::uuid AND firma_id=${firmaId}::uuid AND poslovna_godina_id=${poslovnaGodinaId}::uuid FOR UPDATE`;
      const statement = await tx.bankStatement.findFirst({
        where: {
          id: statementId,
          agencija_id: agencijaId,
          firma_id: firmaId,
          poslovna_godina_id: poslovnaGodinaId,
          is_deleted: false
        },
        include: {
          lines: {
            orderBy: {
              line_number: "asc"
            }
          }
        }
      });
      if (!statement || statement.status !== bankStatementStatuses.ready || (scheduled && statement.journal_id)) {
        issues.push({ id: statementId, number: statement?.statement_number ?? null, kind: "skipped",
          reason: statement?.status === "POSTED" ? "Već je proknjižen." : "Izvod više nije spreman ili nije dostupan." });
        continue;
      }
      await tx.$executeRaw`SAVEPOINT posting_item`;
      try {
        await postOne(statement);
        postedIds.push(statement.id);
      } catch (error) {
        if (scheduled || !(error instanceof BankStatementError) || error.message === "prava" || error.message === "godina_zakljucena") throw error;
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT posting_item`;
        const code = error.message;
        issues.push({ id: statement.id, number: statement.statement_number, code,
          kind: code === "izvod_promet_greska" ? "skipped" : "error",
          reason: error instanceof PostingLineError ? `Stavka ${error.line} · ${postingMessages[code]}`
            : code === "izvod_promet_greska" ? bankStatementAmountBlockers(statement)[0] ?? postingMessages[code]
            : postingMessages[code] ?? "Izvod nije prošao provjere knjiženja." });
      }
      await tx.$executeRaw`RELEASE SAVEPOINT posting_item`;
    }
    if (!scheduled && postedIds.length) {
      await auditLogInTransaction(tx, {
        korisnikId: user.id, agencijaId, firmaId, modul: "agencija.izvodi", akcija: "post", tipEntiteta: "BankStatement",
        novaVrijednost: { ids: postedIds, skippedInvalidIds: issues.filter(i => i.code === "izvod_promet_greska").map(i => i.id) }
      }, {
        ipAddress: requestHeaders?.get("x-forwarded-for")?.split(",")[0]?.trim() || requestHeaders?.get("x-real-ip"),
        userAgent: requestHeaders?.get("user-agent")
      });
    }
    return {postedIds, issues};

    async function postOne(statement: Prisma.BankStatementGetPayload<{include: {lines: true}}>) {
      if (statement.journal_mode === "MANUAL") {
        // A manually reviewed ledger is authoritative. Never regenerate it
        // from parsed rows, including after reopen or from a batch action.
        await postManualBankJournalInTransaction(tx, { userId: user.id, agencyId: agencijaId, companyId: firmaId, yearId: poslovnaGodinaId }, statement.id, versions);
        return;
      }
      if (!statement.bank_account_konto_id) throw new BankStatementError("izvod_bez_konta");

      if (statement.journal_id) await tx.$queryRaw`SELECT id FROM nalozi WHERE id=${statement.journal_id}::uuid FOR UPDATE`;
      const draftJournal = statement.journal_id ? await assertBankJournalOwnership(tx, statement) : null;
      if (draftJournal && draftJournal.status !== "DRAFT") throw new BankStatementError("izvod_greska");
      const bankSetting = await effectiveBankSetting(tx, firmaId, statement.company_bank_account_id, true);
      const journalType = draftJournal
        ? await tx.vrstaNaloga.findFirstOrThrow({
            where: { id: draftJournal.vrsta_naloga_id, ...journalTypeScope(agencijaId, firmaId) }
          })
        : bankSetting?.journal_type ?? defaultType;

      if (bankStatementAmountBlockers(statement).length > 0) {
        throw new BankStatementError("izvod_promet_greska");
      }

      const totalInflow = decimalToCents(statement.total_inflow);
      const totalOutflow = decimalToCents(statement.total_outflow);

      const activeLines = statement.lines.filter(
        (line) => line.posting_status !== lineStatuses.ignored
      );

      for (const line of activeLines) {
        if (!(line.direction === "INFLOW" ? line.credit_account_id : line.debit_account_id)) {
          throw new PostingLineError("konto_nevalidno", line.line_number);
        }
        if (line.posting_status !== lineStatuses.ready) throw new PostingLineError("izvod_stavke", line.line_number);
      }

      const periods = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firmaId}::uuid AND datum_od<=${statement.statement_date} AND datum_do>=${statement.statement_date} FOR UPDATE`;
      if (periods.some(p => p.status === "LOCKED")) throw new BankStatementError("pdv_period_zakljucan");
      if (statement.statement_date < yearStart || statement.statement_date > yearEnd) throw new BankStatementError("nalog_datum");
      const accountIds = [...new Set([statement.bank_account_konto_id, ...activeLines.map(line => line.direction === "INFLOW" ? line.credit_account_id! : line.debit_account_id!)])];
      const validAccounts = await tx.firmaKonto.findMany({ where: { id: { in: accountIds }, firma_id: firmaId, aktivan: true, tip_konta: "analiticko", override_type: { not: "DEACTIVATED" } } });
      if (validAccounts.length !== accountIds.length) throw new BankStatementError("konto_nevalidno");
      if (validAccounts.some(account => account.koristi_radnu_jedinicu)) {
        if (!statement.poslovna_jedinica_id || !await tx.poslovnaJedinica.findFirst({ where: { id: statement.poslovna_jedinica_id, firma_id: firmaId, agencija_id: agencijaId, aktivna: true, is_deleted: false } })) throw new BankStatementError("poslovna_jedinica_obavezna");
      }
      if (validAccounts.find(account => account.id === statement.bank_account_konto_id)?.analitika_obavezna) throw new BankStatementError("izvod_konto_banke");
      const byId = new Map(validAccounts.map(account => [account.id, account]));
      for (const line of activeLines) {
        const id = line.direction === "INFLOW" ? line.credit_account_id : line.debit_account_id;
        const account = id && byId.get(id);
        if (!account) throw new BankStatementError("konto_nevalidno");
        if (account.analitika_obavezna && !line.partner_id) throw new PostingLineError("partner_obavezan", line.line_number);
      }
      const partnerIds = [...new Set(activeLines.flatMap(line => line.partner_id ? [line.partner_id] : []))];
      if (partnerIds.length && await tx.komitent.count({ where: {
        id: { in: partnerIds }, aktivan: true, OR: [
          { scope: "GLOBAL", agencija_id: null, firma_id: null },
          { scope: "AGENCY", agencija_id: agencijaId, firma_id: null },
          { scope: "COMPANY", agencija_id: agencijaId, firma_id: firmaId }
        ]
      } }) !== partnerIds.length) throw new BankStatementError("partner_nedostupan");
      const broj = draftJournal?.broj ?? parseStatementJournalNumber(statement.statement_number);

      if (!broj) {
        throw new BankStatementError("izvod_broj_naloga_greska");
      }

      const existingJournal = await tx.nalog.findFirst({
        where: {
          agencija_id: agencijaId,
          firma_id: firmaId,
          poslovna_godina_id: poslovnaGodinaId,
          ...(draftJournal ? { id: { not: draftJournal.id } } : {}),
          vrsta_naloga_id: journalType.id,
          broj
        },
        select: {
          id: true
        }
      });

      if (existingJournal) {
        throw new BankStatementError("izvod_broj_naloga_zauzet");
      }

      const sifra = formatJournalCode(journalType.prefiks, poslovnaGodinaValue, broj);

      if (draftJournal) await tx.stavkaNaloga.deleteMany({ where: { nalog_id: draftJournal.id } });
      if (scheduled) await scheduledContext(scheduled);
      const nalog = draftJournal ? await tx.nalog.update({ where: { id: draftJournal.id }, data: {
        datum: statement.statement_date, poslovna_jedinica_id: statement.poslovna_jedinica_id,
        datum_knjizenja: new Date(), status: journalStatuses.posted,
        proknjizen_at: new Date(), proknjizen_by: user.id, updated_by: user.id
      }, select: { id: true } }) : await tx.nalog.create({
        data: {
          agencija_id: agencijaId,
          firma_id: firmaId,
          poslovna_godina_id: poslovnaGodinaId,
          vrsta_naloga_id: journalType.id,
          poslovna_jedinica_id: statement.poslovna_jedinica_id,
          broj,
          sifra,
          datum: statement.statement_date,
          datum_knjizenja: new Date(),
          opis: `Izvod ${statement.statement_number}`,
          status: journalStatuses.posted,
          source_type: "BANK_STATEMENT",
          source_module: "IZVODI",
          izvorni_dokument_id: statement.id,
          kreirao_korisnik_id: user.id,
          created_by: user.id,
          updated_by: user.id,
          proknjizen_at: new Date(),
          proknjizen_by: user.id
        },
        select: {
          id: true
        }
      });

      const settlementProposals = await bankSettlementProposals(tx, {agencyId:agencijaId,companyId:firmaId,yearId:poslovnaGodinaId,userId:user.id}, statement.id);
      const rows: Prisma.StavkaNalogaCreateManyInput[] = [];
      let lineNumber = 1;

      if (totalInflow > 0) {
        rows.push({
          nalog_id: nalog.id,
          konto_id: statement.bank_account_konto_id,
          poslovna_jedinica_id: statement.poslovna_jedinica_id,
          duguje: centsToDecimal(totalInflow),
          potrazuje: "0.00",
          opis: `Ukupan priliv po izvodu ${statement.statement_number}`,
          broj_dokumenta: statement.statement_number,
          datum_dokumenta: statement.statement_date,
          datum_valute: statement.statement_date,
          redni_broj: lineNumber,
          created_by: user.id,
          updated_by: user.id
        });
        lineNumber += 1;
      }

      if (totalOutflow > 0) {
        rows.push({
          nalog_id: nalog.id,
          konto_id: statement.bank_account_konto_id,
          poslovna_jedinica_id: statement.poslovna_jedinica_id,
          duguje: "0.00",
          potrazuje: centsToDecimal(totalOutflow),
          opis: `Ukupan odliv po izvodu ${statement.statement_number}`,
          broj_dokumenta: statement.statement_number,
          datum_dokumenta: statement.statement_date,
          datum_valute: statement.statement_date,
          redni_broj: lineNumber,
          created_by: user.id,
          updated_by: user.id
        });
        lineNumber += 1;
      }

      for (const line of activeLines) {
        const amount =
          decimalToCents(line.inflow_amount) || decimalToCents(line.outflow_amount);
        const accountId =
          line.direction === "INFLOW" ? line.credit_account_id : line.debit_account_id;

        if (!accountId) {
          throw new BankStatementError("konto_nevalidno");
        }

        const account = byId.get(accountId);
        if (!account) throw new BankStatementError("konto_nevalidno");
        rows.push({
          nalog_id: nalog.id,
          konto_id: accountId,
          poslovna_jedinica_id: statement.poslovna_jedinica_id,
          komitent_id: account.analitika_obavezna ? line.partner_id : null,
          duguje: line.direction === "OUTFLOW" ? centsToDecimal(amount) : "0.00",
          potrazuje: line.direction === "INFLOW" ? centsToDecimal(amount) : "0.00",
          opis: line.description,
          broj_dokumenta: settlementProposals.find(p=>p.lineId===line.id)?.document ?? statement.statement_number,
          datum_dokumenta: line.posting_date,
          datum_valute: line.value_date,
          redni_broj: lineNumber,
          created_by: user.id,
          updated_by: user.id
        });
        lineNumber += 1;
      }

      await tx.stavkaNaloga.createMany({data: rows});
      const totals = await tx.stavkaNaloga.aggregate({ where: { nalog_id: nalog.id }, _sum: { duguje: true, potrazuje: true } });
      if (decimalToCents(totals._sum.duguje) !== decimalToCents(totals._sum.potrazuje)) throw new BankStatementError("nalog_nije_balansiran");
      await tx.bankStatement.update({
        where: {
          id: statement.id
        },
        data: {
          journal_id: nalog.id,
          status: bankStatementStatuses.posted,
          posted_at: new Date(),
          posted_by: user.id,
          updated_by: user.id
        }
      });
      await postBankSettlements(tx, {agencyId:agencijaId,companyId:firmaId,yearId:poslovnaGodinaId,userId:user.id}, statement.id);
      await refreshBankPaymentStatuses(tx, statement.id, user.id);
      if (scheduled) await scheduledContext(scheduled);
      await auditLogInTransaction(tx, { korisnikId: user.id, agencijaId, firmaId, modul: "agencija.izvodi", akcija: scheduled ? "AUTO_POST" : "post_statement", tipEntiteta: "BankStatement", entitetId: statement.id, staraVrijednost: draftJournal ?? undefined, novaVrijednost: { journalId: nalog.id, reused: Boolean(draftJournal) }, napomena: scheduled ? "Automatska dnevna obrada" : null });
    }
  }, { isolationLevel: "Serializable", timeout: 30000 });

  // Only a confirmed serialization rollback is safe to retry. Each attempt
  // acquires fresh locks, rechecks permissions/status and starts with empty counters.
  const attempt = (retries: number): Promise<GroupResult> => run().catch(async error => {
    if (scheduled) throw error;
    if (error instanceof BankStatementError) return stop(error.message);
    if (error?.code === "P2028") return stop("izvodi_isteklo_vrijeme");
    if (error?.code === "P2034" || (error?.code === "P2010" && error.meta?.code === "40001")) {
      if (!retries) return stop("izvodi_sukob");
      await new Promise(resolve => setTimeout(resolve, retries === 2 ? 80 : 240));
      return attempt(retries - 1);
    }
    return stop("knjizenje_greska");
  });
  const result = await attempt(2);
  if (!scheduled && result.postedIds.length) {
    revalidatePath("/agencija/izvodi");
    revalidatePath("/agencija/nalozi", "layout");
    revalidatePath("/agencija/racuni", "layout");
    revalidatePath("/agencija/izvjestaji", "layout");
  }
  return result;
}

// Each request processes one message. The browser queue keeps large batches bounded
// and repeats these authorization/context checks for every message.
export async function importBankStatementMailMessage(input: { firmaId: string; yearId: string; folder: string; validity: string; uid: number; mailAccountId: string }, scheduled?: ScheduledBankContext) {
  const automated = scheduled ? await getActiveContext("create", scheduled) : null;
  if (scheduled && (!automated?.firma || automated.firma.id !== input.firmaId || scheduled.yearId !== input.yearId)) throw new Error("Firma ili godina nije dostupna.");
  const { user, firma } = automated?.firma ? { user: automated.user, firma: automated.firma } : await requireImapCompany(input.firmaId);
  await requirePermissionForUser(user, { firmaId: firma.id, modul: "izvodi", akcija: "create" });
  const context = (scheduled ? { poslovnaGodinaId: scheduled.yearId } : await readWorkContext());
  if (context.poslovnaGodinaId !== input.yearId) throw new Error("Aktivna godina je promijenjena. Osvježite stranicu.");
  const year = await prisma.poslovnaGodina.findFirst({ where: { id: input.yearId, firma_id: firma.id } });
  if (!year || year.zakljucena) throw new Error("Izaberite otvorenu poslovnu godinu.");
  const config = (await getCompanyMailConfigs(user.agencija_id!, !!scheduled, firma.id)).find((item) => item.firmaId === firma.id);
  if (!config) throw new Error("Mail pregled firme nije uključen.");
  if (input.mailAccountId !== config.mailAccountId) throw new Error("Mail nalog firme je promijenjen. Osvježite spisak poruka.");
  mailReference(input.uid, input.validity);
  const sourceKey = mailSourceKey(input.folder, input.validity, input.uid, config.mailAccountId);
  const scope = { agencija_id: user.agencija_id!, firma_id: firma.id, poslovna_godina_id: year.id };
  if ((await completedMailKeys(scope, sourceKey)).has(sourceKey)) {
    const saved = await prisma.mailIzvodObrada.findMany({ where: { ...scope, poruka_kljuc: sourceKey }, orderBy: { created_at: "asc" } });
    // Older receipts contain the attachment index in the scoped message key.
    for (const row of saved) {
      const index = Number(row.kljuc.slice(sourceKey.length + 1));
      if (row.imap_uid === null && row.sadrzaj_hash && row.izvod_id &&
          Number.isInteger(index) && index >= 0 && row.kljuc === `${sourceKey}:${index}`) {
        if (scheduled) await scheduledContext(scheduled);
        await prisma.mailIzvodObrada.updateMany({
          where: { ...scope, id: row.id, imap_uid: null },
          data: { imap_uid: BigInt(input.uid), imap_uid_validity: input.validity, imap_folder: input.folder, indeks_priloga: index }
        });
      }
    }
    return saved.map(row => ({ filename: row.naziv_priloga, status: row.status, reason: row.razlog, statementId: row.izvod_id }));
  }
  const results: Array<{ filename: string; status: string; reason: string | null; statementId: string | null }> = [];
  const record = async (index: number, filename: string, hash: string | null, status: string, reason: string | null, statementId: string | null) => {
    const key = `${sourceKey}:${index}`;
    // A retry must not replace the successful origin label with a duplicate label.
    const prior = await prisma.mailIzvodObrada.findUnique({ where: {
      firma_id_poslovna_godina_id_kljuc: { firma_id: firma.id, poslovna_godina_id: year.id, kljuc: key }
    }});
    if (prior?.status === "IMPORTED" && prior.izvod_id && prior.izvod_id === statementId && status === "DUPLICATE") status = "IMPORTED";
    const source = index >= 0 ? {
      imap_uid: BigInt(input.uid), imap_uid_validity: input.validity, imap_folder: input.folder, indeks_priloga: index
    } : {};
    const resetArchive = prior && (prior.izvod_id !== statementId || prior.sadrzaj_hash !== hash)
      ? { arhiva_status: null, arhiva_greska: null, arhiva_pokusaj_at: null, arhiva_item_id: null } : {};
    if (scheduled) await scheduledContext(scheduled);
    await prisma.mailIzvodObrada.upsert({ where: {
      firma_id_poslovna_godina_id_kljuc: { firma_id: firma.id, poslovna_godina_id: year.id, kljuc: key }
    }, create: {
      agencija_id: user.agencija_id!, firma_id: firma.id, poslovna_godina_id: year.id,
      mail_nalog_id: config.mailAccountId, kljuc: key, poruka_kljuc: sourceKey, naziv_priloga: filename.slice(0, 500), sadrzaj_hash: hash,
      ...source, status, razlog: reason, izvod_id: statementId, updated_by: user.id
    }, update: { naziv_priloga: filename.slice(0, 500), sadrzaj_hash: hash, ...source, ...resetArchive, status, razlog: reason, izvod_id: statementId, updated_by: user.id } });
    results.push({ filename, status, reason, statementId });
  };
  try {
    const attachments = (await getMailImportAttachments(input.uid, input.validity, input.folder, config))
      .filter(attachment => supportedStatementAttachment(attachment.filename) && attachment.matchesRules !== false);
    // Logos/body-only messages are not import attempts: no persistent record or audit.
    if (attachments.length === 0) return [{ filename: "Poruka", status: "SKIPPED", reason: "Nema PDF, XML ili HTM/HTML priloga za uvoz.", statementId: null }];
    // Mark before importing any supported attachment so partial imports remain retryable.
    await record(-1, "Poruka", null, "ERROR", "Obrada nije završena. Ponovite uvoz.", null);
    results.pop();
    for (const attachment of attachments) {
      if (config.receiveDocuments) {
        const kind = await classifyMailAttachment(attachment, async () => {
          try { const info=await inspectBankStatementFile(new File([new Uint8Array(attachment.content)],attachment.filename,{type:attachment.contentType}),"");return Boolean(info?.account); }
          catch { return false; }
        });
        if (kind !== "BANK") { await record(attachment.index,attachment.filename,attachmentHash(attachment.content),"SKIPPED","Prilog pripada prijemu dokumentacije, bez automatskog knjiženja.",null);continue; }
      }
      const hash = attachmentHash(attachment.content);
      try {
        const data = new FormData();
        data.set("statement_file", new File([new Uint8Array(attachment.content)], attachment.filename, { type: attachment.contentType }));
        const outcome = await runBankStatementImport(data, { firmaId: firma.id, yearId: year.id }, scheduled);
        if (!outcome) throw new MailImportError("Uvoz nije završen.");
        await record(attachment.index, attachment.filename, hash, outcome.status, null, outcome.statementId);
      } catch (error) {
        await record(attachment.index, attachment.filename, hash, error instanceof MailImportError ? "REVIEW" : "ERROR",
          error instanceof MailImportError ? error.message : "Prilog nije moguće uvesti. Provjerite format ili pokušajte ponovo.", null);
      }
    }
    if (scheduled) await scheduledContext(scheduled);
    if (attachments.length > 0) await prisma.mailIzvodObrada.deleteMany({ where: { ...scope, kljuc: `${sourceKey}:-1` } });
  } catch (error) {
    await record(-1, "Poruka", null, "ERROR", error instanceof MailError ? error.message : "Poruku trenutno nije moguće obraditi. Pokušajte ponovo.", null);
  }
  await operationAudit({ korisnikId: user.id, agencijaId: user.agencija_id, firmaId: firma.id,
    modul: "agencija.izvodi", akcija: "IMAP_IMPORT", tipEntiteta: "MailIzvodObrada",
    novaVrijednost: { statuses: results.map((item) => item.status), count: results.length } }, scheduled);
  if (!scheduled) revalidatePath("/agencija/izvodi/imap");
  return results;
}
