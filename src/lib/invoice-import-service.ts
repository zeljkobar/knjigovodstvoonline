import { requireAccountingAgency } from "./accounting-restriction";
import { withPartnerAgency } from "./agency-partner-context";
import { linkKufDocument, lockDocumentKufTarget } from "@/lib/dokumentacija";
import { effectiveInvoiceType } from "@/lib/posting-template";
import "server-only";
import type { InvoiceExecution } from "./invoice-execution";
import { invoiceExecutionUser } from "./invoice-execution";
import type { Prisma } from "@prisma/client";
import {
  accountOverrideTypes,
  invoicePostingAccountSources,
  invoicePostingDocumentTypes,
  invoicePostingFields
} from "@/lib/account-plan";
import { isDirectFiscalTenantUser } from "@/lib/auth";
import { normalizeFiscalInvoiceNumber } from "@/lib/invoice-number";
import { dateTimeForMapr, maprHttpError, maprTaxRows } from "@/lib/mapr-request";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { vatTransactionTypes } from "@/lib/vat-transaction";
import { auditLogInTransaction } from "@/lib/audit";


const batchSize = 5;
const maprTimeoutMs = 30000;

type MaprInvoice = {
  success: true;
  seller: {
    name: string;
    tin: string;
  };
  buyer: {
    name: string;
    tin: string;
  } | null;
  identifiers: {
    iic: string;
    fic: string;
    tin: string;
    dateTimeCreated: string;
    qrUrl: string;
  };
  taxes: {
    vatRate: number;
    priceBeforeVat: number;
    vatAmount: number;
  }[];
  total: number;
  invoiceNumber: string;
};

type ImportResult = {
  link: string;
  status: "success" | "error" | "duplicate";
  message: string;
  invoiceNumber?: string;
  partner?: string;
  partnerTin?: string;
  accountCode?: string;
  total?: number;
  entryId?: string;
  requiresAccount?: boolean;
};

export type ImportMetadata = {
  link: string;
  buyerName?: string;
  buyerTin?: string;
  invoiceNumber?: string;
  total?: number;
  invoiceDate?: string;
};

type FiscalLinkIdentity = {
  iic: string;
  tin: string;
  dateTimeCreated: Date;
};

function normalizePib(value: string) {
  const digits = value.replace(/\D/g, "");

  return digits.length === 7 ? `0${digits}` : digits;
}

function partyFromInvoice(invoice: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const party = invoice[key] as Record<string, unknown> | null;

    if (party && typeof party === "object") {
      const name = String(party.name ?? party.nameAddress ?? party.companyName ?? "").trim();
      const tin = normalizePib(String(party.idNum ?? party.tin ?? party.idNumber ?? ""));

      if (name || tin) {
        return { name, tin };
      }
    }
  }

  return null;
}

function fiscalSearchParams(qrUrl: string) {
  let url: URL;

  try {
    url = new URL(qrUrl);
  } catch {
    return null;
  }

  if (url.hostname !== "mapr.tax.gov.me") {
    return null;
  }

  const queryFromSearch = url.search ? url.search.slice(1) : "";
  const hashQueryIndex = url.hash.indexOf("?");
  const queryFromHash = hashQueryIndex >= 0 ? url.hash.slice(hashQueryIndex + 1) : "";
  const query = queryFromSearch || queryFromHash;

  return query ? new URLSearchParams(query) : null;
}

function parseFiscalDate(value: string) {
  const normalized = value.trim().replace(/ (\d{2}:\d{2})$/, "+$1");
  const date = new Date(normalized);

  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function fiscalLinkIdentity(qrUrl: string): FiscalLinkIdentity | null {
  const params = fiscalSearchParams(qrUrl);
  const iic = (params?.get("iic")?.trim() ?? "").toUpperCase();
  const tin = normalizePib(params?.get("tin") ?? "");
  const createdAt = params?.get("crtd")?.trim() ?? "";
  const normalizedCreatedAt = createdAt.replace(/ (\d{2}:\d{2})$/, "+$1");
  const dateTimeCreated = new Date(normalizedCreatedAt);

  if (!iic || !tin || !createdAt || Number.isNaN(dateTimeCreated.getTime())) {
    return null;
  }

  return {
    iic,
    tin,
    dateTimeCreated
  };
}

function fiscalIdentityKey(identity: FiscalLinkIdentity) {
  return `${identity.iic}|${identity.tin}|${identity.dateTimeCreated.toISOString()}`;
}

function dateOnly(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function cents(value: number) {
  return Math.round(value * 100);
}

function centsToDecimal(value: number) {
  return (value / 100).toFixed(2);
}

async function verifyMaprInvoice(qrUrl: string): Promise<MaprInvoice | { success: false; message: string }> {
  const params = fiscalSearchParams(qrUrl);

  if (!params) {
    return { success: false, message: "Neispravan fiskalni URL." };
  }

  const iic = params.get("iic");
  const tin = params.get("tin");
  const crtd = params.get("crtd");

  if (!iic || !tin || !crtd) {
    return { success: false, message: "URL ne sadrži iic, tin ili crtd." };
  }

  const formBody = new URLSearchParams();
  formBody.append("iic", iic);
  formBody.append("tin", tin);
  formBody.append("dateTimeCreated", dateTimeForMapr(crtd));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), maprTimeoutMs);
  try {
    const maprRes = await fetch("https://mapr.tax.gov.me/ic/api/verifyInvoice", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json"
      },
      body: formBody,
      signal: controller.signal
    });

    if (!maprRes.ok) {
      return { success: false, message: maprHttpError(maprRes.status) };
    }

    const invoice = (await maprRes.json()) as Record<string, unknown>;
    const sameTaxes = maprTaxRows(invoice);
    const seller = partyFromInvoice(invoice, ["seller"]);
    const buyer = partyFromInvoice(invoice, ["buyer", "customer", "client"]);

    return {
      success: true,
      seller: {
        name: seller?.name ?? "",
        tin: normalizePib(seller?.tin || tin)
      },
      buyer,
      identifiers: {
        iic: String(invoice.iic ?? iic),
        fic: String(invoice.fic ?? ""),
        tin: normalizePib(tin),
        dateTimeCreated: String(invoice.dateTimeCreated ?? crtd),
        qrUrl
      },
      taxes: sameTaxes.map((tax) => ({
        vatRate: Number(tax.vatRate),
        priceBeforeVat: Number(tax.priceBeforeVat),
        vatAmount: Number(tax.vatAmount)
      })),
      total: Number(invoice.totalPrice ?? invoice.totalPriceToPay ?? 0),
      invoiceNumber: normalizeFiscalInvoiceNumber(String(invoice.invoiceNumber ?? ""))
    };
  } catch {
    return { success: false, message: "Greška pri komunikaciji sa MAPR-om." };
  } finally {
    clearTimeout(timeout);
  }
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
      sifra: true,
      tip_konta: true,
      override_type: true,
      aktivan: true
    }
  });

  if (companyAccount) {
    return companyAccount.aktivan &&
      companyAccount.override_type !== accountOverrideTypes.deactivated &&
      (companyAccount.tip_konta === "analiticko" && companyAccount.sifra.trim().length >= 4)
      ? companyAccount
      : null;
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

  if (!baseAccount?.aktivan || (baseAccount.tip_konta !== "analiticko" || baseAccount.sifra.trim().length < 4)) {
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
      tip_konta: true,
      override_type: true,
      aktivan: true
    }
  });
}

// A staging snapshot is needed only until the fiscal invoice exists in KUF.
// Do not copy its payload into audit: that would retain the duplicate data.
async function removeImportedMaprData(
  tx: Prisma.TransactionClient,
  userId: string,
  agencijaId: string,
  firmaId: string,
  keys: string[]
) {
  if (!keys.length) return;
  const removed = await tx.maprImportPodatak.deleteMany({
    where: { agencija_id: agencijaId, firma_id: firmaId, fiskalni_kljuc: { in: keys } }
  });
  if (removed.count) {
    await auditLogInTransaction(tx, {
      korisnikId: userId,
      agencijaId,
      firmaId,
      modul: "ulazni_racuni",
      akcija: "mapr_cache_consumed",
      tipEntiteta: "MaprImportPodatak",
      novaVrijednost: { uklonjeno: removed.count },
      napomena: "Privremeni MAPR podaci uklonjeni nakon potvrđenog KUF upisa."
    });
  }
}

async function saveKufInvoice(
  userId: string,
  agencijaId: string,
  firmaId: string,
  poslovnaGodinaId: string,
  poslovnaGodina: number,
  kufBookId: string,
  invoice: MaprInvoice,
  accountCodeOverride?: string,
  documentId?: string
): Promise<ImportResult> {
  const fiscalDateTime = parseFiscalDate(invoice.identifiers.dateTimeCreated);
  const invoiceDate = dateOnly(fiscalDateTime);
  const sellerTin = normalizePib(invoice.seller.tin || invoice.identifiers.tin);

  return prisma.$transaction(async (tx) => {
    const scope = { agencija_id: agencijaId, firma_id: firmaId, poslovna_godina_id: poslovnaGodinaId };
    await lockDocumentKufTarget(tx, scope, kufBookId, documentId ? [invoiceDate] : []);
    const duplicate = await tx.kufEntry.findFirst({
      where: {
        firma_id: firmaId,
        fiscal_iic: invoice.identifiers.iic,
        fiscal_seller_tin: sellerTin,
        fiscal_datetime: fiscalDateTime,
        is_deleted: false
      },
      select: {
        id: true,
        internal_kuf_number: true
      }
    });

    if (duplicate) {
      await removeImportedMaprData(tx, userId, agencijaId, firmaId, [
        fiscalIdentityKey({ iic: invoice.identifiers.iic, tin: sellerTin, dateTimeCreated: fiscalDateTime })
      ]);
      return {
        link: invoice.identifiers.qrUrl,
        status: "duplicate",
        entryId: duplicate.id,
        message: `Račun je već unesen kao ${duplicate.internal_kuf_number}.`,
        invoiceNumber: invoice.invoiceNumber,
        partner: invoice.seller.name,
        total: invoice.total
      };
    }

    const partner =
      (sellerTin
        ? await tx.komitent.findFirst({
            where: {
              pib: sellerTin,
              aktivan: true,
              OR: [
                { scope: "GLOBAL" },
                { scope: "AGENCY", agencija_id: agencijaId },
                { scope: "COMPANY", firma_id: firmaId }
              ]
            },
            select: {
              id: true,
              naziv: true
            }
          })
        : null) ??
      (await tx.komitent.create({
        data: {
          naziv: invoice.seller.name || sellerTin || "Dobavljač",
          pib: sellerTin || null,
          scope: "AGENCY",
          agencija_id: agencijaId,
          drzava: "Crna Gora",
          is_foreign: false,
          aktivan: true
        },
        select: {
          id: true,
          naziv: true
        }
      }));

    const companyPartner = await tx.firmaKomitent.upsert({
      where: {
        firma_id_komitent_id: {
          firma_id: firmaId,
          komitent_id: partner.id
        }
      },
      update: {
        tip_komitenta: "dobavljac",
        aktivan: true
      },
      create: {
        firma_id: firmaId,
        komitent_id: partner.id,
        tip_komitenta: "dobavljac",
        aktivan: true
      },
      select: {
        default_kuf_konto_sifra: true
      }
    });

    const selectedAccountCode =
      accountCodeOverride?.trim() || companyPartner.default_kuf_konto_sifra;

    if (!selectedAccountCode) {
      return {
        link: invoice.identifiers.qrUrl,
        status: "error",
        message:
          "Dobavljač nema zapamćen konto knjiženja. Izaberite konto za sve njegove račune.",
        invoiceNumber: invoice.invoiceNumber,
        partner: partner.naziv,
        partnerTin: sellerTin,
        total: invoice.total,
        requiresAccount: true
      };
    }

    const expenseAccount = await resolveCompanyAccount(
      tx,
      firmaId,
      selectedAccountCode
    );

    if (!expenseAccount) {
      return {
        link: invoice.identifiers.qrUrl,
        status: "error",
        message: `Konto ${selectedAccountCode} nije aktivno analitičko konto. Izaberite drugo konto.`,
        invoiceNumber: invoice.invoiceNumber,
        partner: partner.naziv,
        partnerTin: sellerTin,
        accountCode: selectedAccountCode,
        total: invoice.total,
        requiresAccount: true
      };
    }

    if (
      accountCodeOverride &&
      companyPartner.default_kuf_konto_sifra !== selectedAccountCode
    ) {
      await tx.firmaKomitent.update({
        where: {
          firma_id_komitent_id: {
            firma_id: firmaId,
            komitent_id: partner.id
          }
        },
        data: {
          default_kuf_konto_sifra: selectedAccountCode
        }
      });
    }

    const vatRates = await tx.pdvStopa.findMany({
      where: {
        agencija_id: agencijaId,
        aktivna: true
      },
      select: {
        id: true,
        sifra: true,
        naziv: true,
        procenat: true
      }
    });
    const rateByPercent = new Map(vatRates.map((rate) => [Number(rate.procenat.toString()), rate]));
    const taxLines: Prisma.KufEntryTaxLineCreateManyKuf_entryInput[] = [];
    let totalBaseCents = 0;
    let totalVatCents = 0;

    for (const tax of invoice.taxes) {
      const rate = rateByPercent.get(tax.vatRate);

      if (!rate) {
        return {
          link: invoice.identifiers.qrUrl,
          status: "error",
          message: `PDV stopa ${tax.vatRate}% nije aktivna u podešavanjima.`,
          invoiceNumber: invoice.invoiceNumber,
          partner: partner.naziv,
          total: invoice.total
        };
      }

      const baseCents = cents(tax.priceBeforeVat);
      const vatCents = cents(tax.vatAmount);

      if (baseCents === 0 && vatCents === 0) {
        continue;
      }

      totalBaseCents += baseCents;
      totalVatCents += vatCents;
      taxLines.push({
        vat_rate_id: rate.id,
        vat_rate_code: rate.sifra,
        vat_rate_name: rate.naziv,
        vat_rate_percent: rate.procenat,
        tax_base: centsToDecimal(baseCents),
        input_vat_amount: centsToDecimal(vatCents),
        deductible_vat_amount: centsToDecimal(vatCents),
        non_deductible_vat_amount: "0.00",
        total_with_vat: centsToDecimal(baseCents + vatCents),
        created_by: userId
      });
    }

    const totalGrossCents = cents(invoice.total);

    if (taxLines.length === 0 || Math.abs(totalGrossCents - totalBaseCents - totalVatCents) > 1) {
      return {
        link: invoice.identifiers.qrUrl,
        status: "error",
        message: "MAPR iznosi se ne slažu sa osnovicom i PDV-om.",
        invoiceNumber: invoice.invoiceNumber,
        partner: partner.naziv,
        total: invoice.total
      };
    }

    const lastEntry = await tx.kufEntry.findFirst({
      where: {
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId
      },
      orderBy: {
        redni_broj: "desc"
      },
      select: {
        redni_broj: true
      }
    });
    const redniBroj = (lastEntry?.redni_broj ?? 0) + 1;
    const internalNumber = `KUF-${poslovnaGodina}-${String(redniBroj).padStart(4, "0")}`;

    const entry = await tx.kufEntry.create({
      data: {
        agencija_id: agencijaId,
        kuf_book_id: kufBookId,
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId,
        dobavljac_id: partner.id,
        redni_broj: redniBroj,
        internal_kuf_number: internalNumber,
        supplier_invoice_number: invoice.invoiceNumber || invoice.identifiers.iic,
        fiscal_iic: invoice.identifiers.iic,
        fiscal_fic: invoice.identifiers.fic || null,
        fiscal_seller_tin: sellerTin || null,
        fiscal_datetime: fiscalDateTime,
        fiscal_source_url: invoice.identifiers.qrUrl,
        invoice_date: invoiceDate,
        receipt_date: invoiceDate,
        due_date: null,
        vat_transaction_type: vatTransactionTypes.domestic,
        total_base: centsToDecimal(totalBaseCents),
        total_input_vat: centsToDecimal(totalVatCents),
        deductible_vat: centsToDecimal(totalVatCents),
        non_deductible_vat: "0.00",
        total_gross: centsToDecimal(totalGrossCents),
        expense_account_id: expenseAccount.id,
        note: "Import MAPR",
        created_by: userId,
        updated_by: userId,
        tax_lines: {
          createMany: {
            data: taxLines
          }
        }
      },
      select: {
        id: true,
        internal_kuf_number: true
      }
    });

    if (documentId) await linkKufDocument(tx, scope, documentId, entry.id, userId);

    await removeImportedMaprData(tx, userId, agencijaId, firmaId, [
      fiscalIdentityKey({ iic: invoice.identifiers.iic, tin: sellerTin, dateTimeCreated: fiscalDateTime })
    ]);

    return {
      link: invoice.identifiers.qrUrl,
      status: "success",
      entryId: entry.id,
      message: `Uvezeno kao ${entry.internal_kuf_number}.`,
      invoiceNumber: invoice.invoiceNumber,
      partner: partner.naziv,
      partnerTin: sellerTin,
      accountCode: selectedAccountCode,
      total: invoice.total
    };
  });
}

async function saveKifInvoice(
  userId: string,
  agencijaId: string,
  firmaId: string,
  firmaPib: string | null,
  poslovnaGodinaId: string,
  poslovnaGodina: number,
  kifBookId: string,
  invoice: MaprInvoice,
  metadata?: ImportMetadata,
  automation = false,
  beforeWrite?: () => Promise<void>
): Promise<ImportResult> {
  const fiscalDateTime = parseFiscalDate(invoice.identifiers.dateTimeCreated);
  const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Podgorica", year: "numeric", month: "2-digit", day: "2-digit" }).format(fiscalDateTime);
  const invoiceDate = new Date(`${localDay}T00:00:00Z`);
  const sellerTin = normalizePib(invoice.seller.tin || invoice.identifiers.tin);
  const companyTin = normalizePib(firmaPib ?? "");
  const invoiceNumber =
    invoice.invoiceNumber || normalizeFiscalInvoiceNumber(metadata?.invoiceNumber) || invoice.identifiers.iic;

  if (companyTin && sellerTin && sellerTin !== companyTin) {
    return {
      link: invoice.identifiers.qrUrl,
      status: "error",
      message: `Link nije izlazni račun aktivne firme. Prodavac na MAPR-u je PIB ${sellerTin}.`,
      invoiceNumber,
      partner: invoice.seller.name,
      total: invoice.total
    };
  }

  const metadataBuyerTin = normalizePib(metadata?.buyerTin ?? "");
  const metadataBuyerName = String(metadata?.buyerName ?? "").trim();
  const buyerParty = invoice.buyer ?? {
    name: metadataBuyerName,
    tin: metadataBuyerTin
  };

  if (!buyerParty.tin && !buyerParty.name) {
    return {
      link: invoice.identifiers.qrUrl,
      status: "error",
      message: "MAPR nije vratio podatke o kupcu. Ovaj KIF račun unesite ručno ili preko SEP importa.",
      invoiceNumber,
      total: invoice.total
    };
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM firme WHERE id=${firmaId}::uuid AND agencija_id=${agencijaId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodinaId}::uuid FOR UPDATE`;
    await beforeWrite?.();
    await requireAccountingAgency(prisma, agencijaId, firmaId, "IZLAZNI_RACUNI");
    const year = await tx.poslovnaGodina.findFirst({ where: { id: poslovnaGodinaId, firma_id: firmaId, zakljucena: false } });
    if (!year || invoiceDate < year.datum_od || invoiceDate > year.datum_do) throw new Error("Račun nije u otvorenoj poslovnoj godini.");
    const activeRates = await tx.pdvStopa.findMany({
      where: {
        agencija_id: agencijaId,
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

    const kifBook = await tx.kifBook.findFirst({
      where: {
        id: kifBookId,
        agencija_id: agencijaId,
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId,
        status: "OPEN",
        is_deleted: false
      },
      select: {
        id: true,
        kif_date: true,
        mjesec: true,
        racun_vrsta: {
          select: {
            id: true,
            dokument_tip: true,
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
      return {
        link: invoice.identifiers.qrUrl,
        status: "error",
        message: "KIF knjiga nije otvorena za import.",
        invoiceNumber,
        total: invoice.total
      };
    }

    const periods = await tx.$queryRaw<{status: string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firmaId}::uuid AND datum_od<=${kifBook.kif_date}::date AND datum_do>=${kifBook.kif_date}::date FOR UPDATE`;
    if (periods.some(period => period.status === "LOCKED")) throw new Error("PDV period je zaključan. Za dodavanje računa prvo ga otključajte.");
    if (invoiceDate.getUTCMonth() + 1 !== kifBook.mjesec) throw new Error("Datum računa ne pripada mjesecu KIF knjige.");
    if (automation) {
      // Repeat the check under the firm lock. Include deleted and non-canonical IDs
      // so an ambiguous old document goes to review instead of creating a new one.
      const ikof = invoice.identifiers.iic.trim().toUpperCase();
      if (!/^[A-F0-9]{32}$/.test(ikof) || !sellerTin || sellerTin !== companyTin)
        throw new Error("SEP zahtijeva ispravan IKOF i PIB aktivne firme.");
      const collisions = await tx.$queryRaw<{ hit: number }[]>`
        SELECT 1 AS hit FROM fiskalni_izlazni_racuni
        WHERE agencija_id=${agencijaId}::uuid AND firma_id=${firmaId}::uuid AND upper(btrim(iic))=${ikof}
        UNION ALL SELECT 1 AS hit FROM kif_entries
        WHERE agencija_id=${agencijaId}::uuid AND firma_id=${firmaId}::uuid AND upper(btrim(fiscal_iic))=${ikof}
        LIMIT 1`;
      if (collisions.length) throw new Error("IKOF već postoji u evidenciji firme. Provjerite dokument.");
    }
    const knownIic = await tx.kifEntry.findFirst({ where: { agencija_id: agencijaId, firma_id: firmaId, fiscal_iic: invoice.identifiers.iic.toUpperCase(), is_deleted: false }, select: { id: true, internal_kif_number: true } });
    if (knownIic) return { link: invoice.identifiers.qrUrl, status: "duplicate", message: `Račun je već unesen kao ${knownIic.internal_kif_number}.`, entryId: knownIic.id };

    const effectiveType = await effectiveInvoiceType(tx, firmaId, kifBook.racun_vrsta.id);
    if (effectiveType) kifBook.racun_vrsta = effectiveType;
    const fields = invoicePostingFields(kifBook.racun_vrsta.dokument_tip, activeRates);
    const fieldRules = new Map(
      kifBook.racun_vrsta.kontiranjePravila.map((rule) => [rule.polje_sifra, rule])
    );
    const revenueFieldByRateCode = new Map(
      fields
        .filter((field) => field.code.startsWith("OSNOVICA_") || field.code.startsWith("OSLOBODJENO_"))
        .map((field) => [field.vatRateCode, field])
    );
    const revenueAccountCache = new Map<string, Awaited<ReturnType<typeof resolveCompanyAccount>>>();

    async function resolveRevenueAccountForRate(rateCode: string) {
      const field = revenueFieldByRateCode.get(rateCode);
      const rule = field ? fieldRules.get(field.code) : null;
      const source = rule?.konto_izvor ?? field?.accountSource;
      const accountCode = rule?.sifra_konta;

      if (!field || source === invoicePostingAccountSources.inputExpense || !accountCode) {
        return {
          account: null,
          message:
            "U podešavanjima KIF šeme nije definisan fiksni konto prihoda za stopu računa."
        };
      }

      if (!revenueAccountCache.has(accountCode)) {
        revenueAccountCache.set(accountCode, await resolveCompanyAccount(tx, firmaId, accountCode));
      }

      const account = revenueAccountCache.get(accountCode) ?? null;

      return {
        account,
        message: account ? null : `Konto ${accountCode} nije aktivno analitičko konto.`
      };
    }

    const buyerTin = normalizePib(buyerParty.tin);
    const buyer =
      (buyerTin
        ? await tx.komitent.findFirst({
            where: {
              pib: buyerTin,
              aktivan: true,
              OR: [
                { scope: "GLOBAL" },
                { scope: "AGENCY", agencija_id: agencijaId },
                { scope: "COMPANY", firma_id: firmaId }
              ]
            },
            select: {
              id: true,
              naziv: true,
              pib: true
            }
          })
        : null) ??
      (await tx.komitent.create({
        data: {
          naziv: buyerParty.name || buyerTin || "Kupac",
          pib: buyerTin || null,
          scope: "AGENCY",
          agencija_id: agencijaId,
          drzava: "Crna Gora",
          is_foreign: false,
          aktivan: true
        },
        select: {
          id: true,
          naziv: true,
          pib: true
        }
      }));

    await tx.firmaKomitent.upsert({
      where: {
        firma_id_komitent_id: {
          firma_id: firmaId,
          komitent_id: buyer.id
        }
      },
      update: {
        tip_komitenta: "kupac_dobavljac",
        aktivan: true
      },
      create: {
        firma_id: firmaId,
        komitent_id: buyer.id,
        tip_komitenta: "kupac",
        aktivan: true
      }
    });

    const legacyMatches = await tx.kifEntry.findMany({
      where: {
        agencija_id: agencijaId,
        firma_id: firmaId,
        kupac_id: buyer.id,
        customer_invoice_number: invoiceNumber,
        invoice_date: { in: [invoiceDate, dateOnly(fiscalDateTime)] },
        is_deleted: false
      },
      take: 2,
      select: {
        id: true,
        total_gross: true,
        fiscal_iic: true,
        internal_kif_number: true
      }
    });

    if (legacyMatches.length > 1) throw new Error("Više starih KIF računa odgovara ovom broju i datumu. Potrebna je ručna provjera IKOF-a.");
    const duplicate = legacyMatches[0];
    if (duplicate) {
      if (Math.abs(cents(Number(duplicate.total_gross.toString())) - cents(invoice.total)) > 1) throw new Error("Stari KIF račun ima drugačiji iznos. Potrebna je ručna provjera IKOF-a.");
      if (duplicate.fiscal_iic && duplicate.fiscal_iic !== invoice.identifiers.iic.toUpperCase()) throw new Error("Isti broj i datum imaju drugi IKOF. Potrebna je ručna provjera računa.");
      if (!duplicate.fiscal_iic) {
        await tx.kifEntry.update({ where: { id: duplicate.id }, data: { fiscal_iic: invoice.identifiers.iic.toUpperCase(), fiscal_source_url: invoice.identifiers.qrUrl } });
        await auditLogInTransaction(tx, { korisnikId: userId, agencijaId, firmaId, modul: "izlazni_racuni", akcija: "link_fiscal_identity", tipEntiteta: "KifEntry", entitetId: duplicate.id, novaVrijednost: { fiscal_iic: invoice.identifiers.iic.toUpperCase() } });
      }
      return {
        link: invoice.identifiers.qrUrl,
        status: "duplicate",
        message: `Račun je već unesen kao ${duplicate.internal_kif_number}.`,
        entryId: duplicate.id,
        invoiceNumber,
        partner: buyer.naziv,
        total: invoice.total
      };
    }

    const rateByPercent = new Map(activeRates.map((rate) => [Number(rate.procenat.toString()), rate]));
    const taxLines: Prisma.KifEntryTaxLineCreateManyKif_entryInput[] = [];
    let totalBaseCents = 0;
    let totalVatCents = 0;
    let revenueAccountId: string | null = null;

    for (const tax of invoice.taxes) {
      const rate = rateByPercent.get(tax.vatRate);

      if (!rate) {
        return {
          link: invoice.identifiers.qrUrl,
          status: "error",
          message: `PDV stopa ${tax.vatRate}% nije aktivna u podešavanjima.`,
          invoiceNumber,
          partner: buyer.naziv,
          total: invoice.total
        };
      }

      const baseCents = cents(tax.priceBeforeVat);
      const vatCents = cents(tax.vatAmount);

      if (baseCents === 0 && vatCents === 0) {
        continue;
      }

      if (baseCents !== 0) {
        const revenueAccount = await resolveRevenueAccountForRate(rate.sifra);

        if (!revenueAccount.account) {
          return {
            link: invoice.identifiers.qrUrl,
            status: "error",
            message: revenueAccount.message ?? "Konto prihoda nije podešen za KIF import.",
            invoiceNumber,
            partner: buyer.naziv,
            total: invoice.total
          };
        }

        revenueAccountId ??= revenueAccount.account.id;
      }

      totalBaseCents += baseCents;
      totalVatCents += vatCents;
      taxLines.push({
        vat_rate_id: rate.id,
        vat_rate_code: rate.sifra,
        vat_rate_name: rate.naziv,
        vat_rate_percent: rate.procenat,
        tax_base: centsToDecimal(baseCents),
        output_vat_amount: centsToDecimal(vatCents),
        total_with_vat: centsToDecimal(baseCents + vatCents),
        created_by: userId
      });
    }

    const totalGrossCents = cents(invoice.total);

    if (taxLines.length === 0 || Math.abs(totalGrossCents - totalBaseCents - totalVatCents) > 1) {
      return {
        link: invoice.identifiers.qrUrl,
        status: "error",
        message: "MAPR iznosi se ne slažu sa osnovicom i PDV-om.",
        invoiceNumber,
        partner: buyer.naziv,
        total: invoice.total
      };
    }

    const lastEntry = await tx.kifEntry.findFirst({
      where: {
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId
      },
      orderBy: {
        redni_broj: "desc"
      },
      select: {
        redni_broj: true
      }
    });
    const redniBroj = (lastEntry?.redni_broj ?? 0) + 1;
    const internalNumber = `KIF-${poslovnaGodina}-${String(redniBroj).padStart(4, "0")}`;

    const entry = await tx.kifEntry.create({
      data: {
        kif_book_id: kifBookId,
        agencija_id: agencijaId,
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId,
        kupac_id: buyer.id,
        redni_broj: redniBroj,
        internal_kif_number: internalNumber,
        customer_invoice_number: invoiceNumber,
        invoice_date: invoiceDate,
        due_date: null,
        vat_transaction_type: vatTransactionTypes.domestic,
        total_base: centsToDecimal(totalBaseCents),
        total_output_vat: centsToDecimal(totalVatCents),
        total_gross: centsToDecimal(totalGrossCents),
        revenue_account_id: revenueAccountId,
        fiscal_iic: invoice.identifiers.iic.toUpperCase(),
        fiscal_source_url: invoice.identifiers.qrUrl,
        sep_automation: automation,
        note: automation ? "Automatski SEP import" : "Import MAPR",
        created_by: userId,
        updated_by: userId,
        tax_lines: {
          createMany: {
            data: taxLines
          }
        }
      },
      select: {
        id: true,
        internal_kif_number: true
      }
    });
    await auditLogInTransaction(tx, { korisnikId: userId, agencijaId, firmaId, modul: "izlazni_racuni", akcija: automation ? "sep_auto_import" : "import_mapr", tipEntiteta: "KifEntry", entitetId: entry.id, novaVrijednost: { fiscal_iic: invoice.identifiers.iic.toUpperCase(), bookId: kifBookId } });

    return {
      link: invoice.identifiers.qrUrl,
      status: "success",
      message: `Uvezeno kao ${entry.internal_kif_number}.`,
      entryId: entry.id,
      invoiceNumber,
      partner: buyer.naziv,
      total: invoice.total
    };
  });
}

export class InvoiceImportError extends Error { constructor(message: string, readonly status = 400) { super(message); } }
export type InvoiceImportInput = {
    automation?: boolean;
    documentType?: string;
    bookId?: string;
    links?: string[];
    metadata?: ImportMetadata[];
    supplierAccountCodes?: Record<string, string>;
};
type AutomationHooks = {
  beforeWrite: () => Promise<void>;
  onResult: (result: ImportResult) => void;
};

export async function importInvoiceLinks(body: InvoiceImportInput, execution: InvoiceExecution, hooks?: AutomationHooks, documentId?: string) {
  return withPartnerAgency(execution.agencyId, () => runInvoiceLinkImport(body, execution, hooks, documentId));
}

async function runInvoiceLinkImport(body: InvoiceImportInput, execution: InvoiceExecution, hooks?: AutomationHooks, documentId?: string) {
  const user = await invoiceExecutionUser(execution);
  await requireAccountingAgency(prisma, execution.agencyId);

  if (!user || !["admin_agencije", "korisnik_agencije"].includes(user.rola)) {
    throw new InvoiceImportError("Niste prijavljeni.", 401);
  }

  if (isDirectFiscalTenantUser(user)) {
    throw new InvoiceImportError("Ruta nije dostupna u direktnom portalu.", 403);
  }

  const workContext = { firmaId: execution.companyId, poslovnaGodinaId: execution.yearId };

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    throw new InvoiceImportError("Izaberite firmu i poslovnu godinu.", 400);
  }

  const documentType = String(body?.documentType ?? "").toUpperCase();
  const bookId = String(body?.bookId ?? "");
  const links = Array.from(
    new Set((body?.links ?? []).map((link) => String(link).trim()).filter(Boolean))
  );
  const metadataByLink = new Map(
    (body?.metadata ?? [])
      .filter((item) => item?.link)
      .map((item) => [String(item.link).trim(), item])
  );
  const supplierAccountCodes = new Map(
    Object.entries(body?.supplierAccountCodes ?? {})
      .map(([tin, accountCode]) => [
        normalizePib(String(tin)),
        String(accountCode ?? "").trim()
      ] as const)
      .filter(([tin, accountCode]) => tin && accountCode)
  );

  if (
    ![invoicePostingDocumentTypes.kuf, invoicePostingDocumentTypes.kif].includes(
      documentType as "KUF" | "KIF"
    ) ||
    !bookId ||
    links.length === 0
  ) {
    throw new InvoiceImportError("Izaberite knjigu i unesite linkove.", 400);
  }

  const [firma, godina, selectedBook, allowed] = await Promise.all([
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
        pib: true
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
    documentType === invoicePostingDocumentTypes.kuf
      ? prisma.kufBook.findFirst({
          where: {
            id: bookId,
            agencija_id: user.agencija_id,
            firma_id: workContext.firmaId,
            poslovna_godina_id: workContext.poslovnaGodinaId,
            status: "OPEN",
            is_deleted: false
          },
          select: {
            id: true
          }
        })
      : prisma.kifBook.findFirst({
          where: {
            id: bookId,
            agencija_id: user.agencija_id,
            firma_id: workContext.firmaId,
            poslovna_godina_id: workContext.poslovnaGodinaId,
            status: "OPEN",
            is_deleted: false
          },
          select: {
            id: true,
            kif_date: true,
            mjesec: true
          }
        }),
    hasPermission(user, {
      firmaId: workContext.firmaId,
      modul:
        documentType === invoicePostingDocumentTypes.kuf
          ? "ulazni_racuni"
          : "izlazni_racuni",
      akcija: "create"
    })
  ]);

  if (!allowed) {
    throw new InvoiceImportError("Nemate pravo za import računa.", 403);
  }

  if (!firma || !godina || godina.zakljucena || !selectedBook) {
    throw new InvoiceImportError("Knjiga nije otvorena za import.", 400);
  }

  const resultByLink = new Map<string, ImportResult>();
  let linksForMapr = links;
  if (documentType === "KIF" && "kif_date" in selectedBook) {
    const locked = await prisma.pdvPeriod.findFirst({ where: { agencija_id: user.agencija_id, firma_id: firma.id, status: "LOCKED", datum_od: { lte: selectedBook.kif_date }, datum_do: { gte: selectedBook.kif_date } }, select: { id: true } });
    if (locked) throw new InvoiceImportError("PDV period je zaključan. Za dodavanje računa prvo ga otključajte.");
    const identities = links.map(link => ({ link, identity: fiscalLinkIdentity(link) }));
    const rows = await prisma.kifEntry.findMany({ where: { agencija_id: user.agencija_id, firma_id: firma.id, is_deleted: false, fiscal_iic: { in: identities.flatMap(item => item.identity ? [item.identity.iic] : []) } }, select: { id: true, fiscal_iic: true, internal_kif_number: true } });
    const byIic = new Map(rows.map(row => [row.fiscal_iic, row]));
    for (const item of identities) {
      const existing = item.identity ? byIic.get(item.identity.iic) : undefined;
      if (existing) resultByLink.set(item.link, { link: item.link, status: "duplicate", message: `Račun je već unesen kao ${existing.internal_kif_number}. MAPR provjera je preskočena.`, entryId: existing.id });
    }
    const sourceInvoices = await prisma.fiskalniIzlazniRacun.findMany({ where: { agencija_id: user.agencija_id, firma_id: firma.id, is_deleted: false, iic: { in: identities.flatMap(item => item.identity ? [item.identity.iic, item.identity.iic.toLowerCase()] : []) } }, select: { iic: true } });
    const sourceIics = new Set(sourceInvoices.map(invoice => invoice.iic?.toUpperCase()));
    for (const item of identities) {
      if (item.identity && sourceIics.has(item.identity.iic) && !resultByLink.has(item.link)) resultByLink.set(item.link, { link: item.link, status: "error", message: "Račun postoji kao izvorni dokument u aplikaciji. Preuzmite ga kroz KIF da se ne knjiži dvaput." });
    }
    linksForMapr = links.filter(link => !resultByLink.has(link));
  }


  if (documentType === invoicePostingDocumentTypes.kuf) {
    const identitiesByLink = new Map(
      links
        .map((link) => {
          const identity = fiscalLinkIdentity(link);

          return identity ? ([link, identity] as const) : null;
        })
        .filter(
          (entry): entry is readonly [string, FiscalLinkIdentity] =>
            Boolean(entry)
        )
    );
    const identities = Array.from(identitiesByLink.values());

    if (identities.length > 0) {
      const existingEntries = await prisma.kufEntry.findMany({
        where: {
          firma_id: firma.id,
          is_deleted: false,
          OR: identities.map((identity) => ({
            fiscal_iic: identity.iic,
            fiscal_seller_tin: identity.tin,
            fiscal_datetime: identity.dateTimeCreated
          }))
        },
        select: {
          id: true,
          internal_kuf_number: true,
          supplier_invoice_number: true,
          fiscal_iic: true,
          fiscal_seller_tin: true,
          fiscal_datetime: true,
          total_gross: true,
          dobavljac: {
            select: {
              naziv: true
            }
          },
          expense_account: {
            select: {
              sifra: true
            }
          }
        }
      });
      const existingByIdentity = new Map(
        existingEntries
          .filter(
            (entry) =>
              entry.fiscal_iic &&
              entry.fiscal_seller_tin &&
              entry.fiscal_datetime
          )
          .map((entry) => [
            fiscalIdentityKey({
              iic: entry.fiscal_iic ?? "",
              tin: entry.fiscal_seller_tin ?? "",
              dateTimeCreated: entry.fiscal_datetime ?? new Date(0)
            }),
            entry
          ])
      );

      const duplicateKeys: string[] = [];
      for (const [link, identity] of identitiesByLink) {
        const existing = existingByIdentity.get(fiscalIdentityKey(identity));

        if (!existing) {
          continue;
        }

        duplicateKeys.push(fiscalIdentityKey(identity));
        resultByLink.set(link, {
          link,
          status: "duplicate",
          entryId: existing.id,
          message: `Račun je već unesen kao ${existing.internal_kuf_number}. MAPR provjera je preskočena.`,
          invoiceNumber: existing.supplier_invoice_number,
          partner: existing.dobavljac.naziv,
          partnerTin: identity.tin,
          accountCode: existing.expense_account?.sifra,
          total: Number(existing.total_gross.toString())
        });
      }

      if (duplicateKeys.length) {
        await prisma.$transaction((tx) =>
          removeImportedMaprData(tx, user.id, user.agencija_id!, firma.id, duplicateKeys)
        );
      }
      linksForMapr = links.filter((link) => !resultByLink.has(link));
    }
  }

  const verified: Array<{ link: string; invoice: MaprInvoice | null; error?: string }> = [];
  // Reuse trusted server snapshots, never invoice amounts supplied by the browser.
  // The key is fiscal identity, so equivalent QR URLs share the same snapshot.
  const cacheScope = {
    agencija_id: user.agencija_id,
    firma_id: firma.id,
    poslovna_godina_id: godina.id
  };
  if (documentType === invoicePostingDocumentTypes.kuf && linksForMapr.length) {
    const keys = linksForMapr.flatMap((link) => {
      const identity = fiscalLinkIdentity(link);
      return identity ? [fiscalIdentityKey(identity)] : [];
    });
    const stored = keys.length
      ? await prisma.maprImportPodatak.findMany({
          where: { ...cacheScope, verzija: 1, fiskalni_kljuc: { in: keys } },
          select: { fiskalni_kljuc: true, podaci: true }
        })
      : [];
    const savedByKey = new Map(
      stored.map((row) => [row.fiskalni_kljuc, row.podaci as unknown as MaprInvoice])
    );
    linksForMapr = linksForMapr.filter((link) => {
      const identity = fiscalLinkIdentity(link);
      const saved = identity ? savedByKey.get(fiscalIdentityKey(identity)) : undefined;
      if (!saved) return true;
      // Older snapshots used amount due (zero for returns). Recover the signed
      // gross from trusted MAPR tax rows without downloading the invoice again.
      const cachedGross = saved.taxes.reduce((sum, tax) =>
        sum + cents(tax.priceBeforeVat) + cents(tax.vatAmount), 0);
      if (saved.total === 0 && cachedGross < 0) saved.total = cachedGross / 100;
      verified.push({
        link,
        invoice: { ...saved, identifiers: { ...saved.identifiers, qrUrl: link } }
      });
      return false;
    });
  }

  const saveVerified = async (item: (typeof verified)[number]) => {
    if (!item.invoice) {
      resultByLink.set(item.link, {
        link: item.link,
        status: "error",
        message: item.error ?? "Račun nije učitan iz MAPR-a."
      });
      return;
    }

    if (documentType === invoicePostingDocumentTypes.kuf) {
      resultByLink.set(
        item.link,
        await saveKufInvoice(
          user.id,
          cacheScope.agencija_id,
          firma.id,
          godina.id,
          godina.godina,
          selectedBook.id,
          item.invoice,
          supplierAccountCodes.get(
            normalizePib(item.invoice.seller.tin || item.invoice.identifiers.tin)
          ),
          documentId
        )
      );
      return;
    }

    try {
      await invoiceExecutionUser(execution);
      resultByLink.set(
        item.link,
        await saveKifInvoice(
          user.id,
          cacheScope.agencija_id,
          firma.id,
          firma.pib,
          godina.id,
          godina.godina,
          selectedBook.id,
          item.invoice,
          metadataByLink.get(item.link),
          Boolean(body.automation),
          hooks?.beforeWrite
        )
      );
    } catch (error) {
      const allowedMessages = ["Više starih KIF računa odgovara ovom broju i datumu. Potrebna je ručna provjera IKOF-a.", "Stari KIF račun ima drugačiji iznos. Potrebna je ručna provjera IKOF-a.", "Račun nije u otvorenoj poslovnoj godini.", "PDV period je zaključan. Za dodavanje računa prvo ga otključajte.", "Datum računa ne pripada mjesecu KIF knjige.", "Isti broj i datum imaju drugi IKOF. Potrebna je ručna provjera računa."];
      resultByLink.set(item.link, { link: item.link, status: "error", message: error instanceof Error && allowedMessages.includes(error.message) ? error.message : "Upis računa nije završen. Provjerite prava i podatke pa ponovite." });
    }
  };

  // Automated KIF verifies and saves each invoice before the next remote call.
  const automated = documentType === invoicePostingDocumentTypes.kif && body.automation === true;
  if (automated) {
    for (const result of resultByLink.values()) hooks?.onResult(result);
  }
  const verificationSize = automated ? 1 : batchSize;
  for (let index = 0; index < linksForMapr.length; index += verificationSize) {
    if (automated && index > 0) await hooks?.beforeWrite();
    const batch = linksForMapr.slice(index, index + verificationSize);
    const results = await Promise.all(
      batch.map(async (link) => {
        const invoice = await verifyMaprInvoice(link);

        if (!invoice.success) {
          return { link, invoice: null, error: invoice.message };
        }

        if (documentType === invoicePostingDocumentTypes.kif) {
          const identity = fiscalLinkIdentity(link);
          if (!identity || invoice.identifiers.iic.toUpperCase() !== identity.iic || normalizePib(invoice.seller.tin) !== identity.tin || !Number.isFinite(invoice.total) || !invoice.taxes.length || invoice.taxes.some(tax => ![tax.vatRate, tax.priceBeforeVat, tax.vatAmount].every(Number.isFinite))) {
            return { link, invoice: null, error: "MAPR nije vratio potpune podatke koji odgovaraju fiskalnom linku." };
          }
          invoice.identifiers.iic = identity.iic;
          invoice.identifiers.dateTimeCreated = identity.dateTimeCreated.toISOString();
        }
        if (documentType === invoicePostingDocumentTypes.kuf) {
          const identity = fiscalLinkIdentity(link);
          const receivedAt = new Date(
            invoice.identifiers.dateTimeCreated.trim().replace(/ (\d{2}:\d{2})$/, "+$1")
          );
          if (
            !identity ||
            invoice.identifiers.iic !== identity.iic ||
            normalizePib(invoice.seller.tin) !== identity.tin ||
            !Number.isFinite(receivedAt.getTime()) ||
            !Number.isFinite(invoice.total) ||
            !invoice.taxes.length ||
            invoice.taxes.some((tax) =>
              ![tax.vatRate, tax.priceBeforeVat, tax.vatAmount].every(Number.isFinite)
            )
          ) {
            return {
              link,
              invoice: null,
              error: "MAPR nije vratio potpune podatke koji odgovaraju fiskalnom linku."
            };
          }
          // MAPR may return a registration time different from the QR issuing time.
          // IIC + seller identify the invoice; keep QR time canonical for cache/duplicates.
          invoice.identifiers.dateTimeCreated = identity.dateTimeCreated.toISOString();
          // Commit the read before attempting KUF creation: missing account/PDV setup
          // must not throw away a successful, potentially slow external response.
          const fiskalni_kljuc = fiscalIdentityKey(identity);
          const saved = await prisma.$transaction(async (tx) => {
            const created = await tx.maprImportPodatak.createMany({
              data: {
                ...cacheScope,
                fiskalni_kljuc,
                podaci: invoice as unknown as Prisma.InputJsonValue,
                created_by: user.id
              },
              skipDuplicates: true
            });
            const row = await tx.maprImportPodatak.findFirstOrThrow({
              where: { ...cacheScope, fiskalni_kljuc }
            });
            if (created.count) {
              await auditLogInTransaction(tx, {
                korisnikId: user.id,
                agencijaId: cacheScope.agencija_id,
                firmaId: firma.id,
                modul: "ulazni_racuni",
                akcija: "mapr_read",
                tipEntiteta: "MaprImportPodatak",
                entitetId: row.id,
                novaVrijednost: { fiskalni_kljuc, verzija: 1 }
              });
            }
            return row.podaci as unknown as MaprInvoice;
          });
          return {
            link,
            invoice: { ...saved, identifiers: { ...saved.identifiers, qrUrl: link } }
          };
        }
        return { link, invoice };
      })
    );
    if (automated) {
      await saveVerified(results[0]);
      // The next authorization can interrupt the batch. Report committed work now.
      const saved = resultByLink.get(results[0].link);
      if (saved) hooks?.onResult(saved);
    } else {
      verified.push(...results);
    }
  }

  for (const item of verified) await saveVerified(item);
  const importResults = links
    .map((link) => resultByLink.get(link))
    .filter((result): result is ImportResult => Boolean(result));

  return {
    results: importResults,
    summary: {
      total: importResults.length,
      success: importResults.filter((result) => result.status === "success").length,
      duplicate: importResults.filter((result) => result.status === "duplicate").length,
      error: importResults.filter((result) => result.status === "error").length
    }
  };
}
