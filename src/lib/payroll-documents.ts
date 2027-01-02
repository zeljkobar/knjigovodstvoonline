import { payrollLiabilities, payrollTaxAccount } from "./payroll-liabilities";
import { activeScheme } from "./posting-schemes";
import { byPayrollWorker } from "./payroll-monthly-tax";
import { findMunicipalitySurtax, savedMunicipality } from "./municipalities";
import { payrollStatuses } from "./payroll";
import { prisma } from "./prisma";

export const payrollDocumentStatuses = [
  payrollStatuses.calculated,
  payrollStatuses.reviewed,
  payrollStatuses.posted,
  payrollStatuses.locked
] as const;

type JsonRecord = Record<string, unknown>;

function jsonRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function snapshotText(snapshot: JsonRecord, key: string, fallback: string | null | undefined) {
  const value = snapshot[key];
  return typeof value === "string" && value.trim() ? value : fallback ?? null;
}

function detailNumber(value: unknown, key: string) {
  const record = jsonRecord(value);
  const number = Number(record[key] ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function fullName(person: { ime: string; prezime: string }) {
  return `${person.prezime} ${person.ime}`.trim();
}

function paymentOrderPlace(value: string | null | undefined) {
  const place = value?.split(",")[0]?.trim();
  return place ? place.toLocaleUpperCase("sr-Latn-ME") : null;
}

export async function getPayrollDocumentData({
  agencijaId,
  firmaId,
  poslovnaGodinaId,
  obracunId
}: {
  agencijaId: string;
  firmaId: string;
  poslovnaGodinaId: string;
  obracunId: string;
}) {
  const [firma, obracun] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: firmaId,
        agencija_id: agencijaId,
        is_deleted: false
      },
      select: {
        id: true,
        naziv: true,
        pib: true,
        maticni_broj: true,
        adresa: true,
        opstina: true,
        grad: true,
        telefon: true,
        email: true,
        bankovni_racuni: {
          where: {
            aktivan: true,
            is_deleted: false
          },
          orderBy: [{ glavni: "desc" }, { created_at: "asc" }],
          select: {
            id: true,
            naziv_banke: true,
            broj_racuna: true,
            glavni: true
          }
        },
        odgovorna_lica: {
          where: {
            aktivan: true,
            is_deleted: false,
            primarno: true
          },
          orderBy: { created_at: "asc" },
          take: 1,
          select: { ime_prezime: true }
        }
      }
    }),
    prisma.plateObracun.findFirst({
      where: {
        id: obracunId,
        agencija_id: agencijaId,
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId,
        is_deleted: false
      },
      include: {
        radnici: {
          orderBy: { created_at: "asc" }
        },
        stavke: {
          orderBy: [{ radnik_id: "asc" }, { redni_broj: "asc" }, { created_at: "asc" }]
        }
      }
    })
  ]);

  if (!firma || !obracun) {
    return null;
  }

  const employeeIds = Array.from(
    new Set([
      ...obracun.radnici.map((row) => row.radnik_id),
      ...obracun.stavke.map((row) => row.radnik_id)
    ])
  );
  const employees = employeeIds.length
    ? await prisma.plateRadnik.findMany({
        where: {
          id: { in: employeeIds },
          agencija_id: agencijaId,
          firma_id: firmaId
        }
      })
    : [];
  const employeesById = new Map(employees.map((employee) => [employee.id, employee]));

  const linesByWorker = byPayrollWorker(obracun.stavke);
  const workers = obracun.radnici.map((calculationWorker) => {
    const employee = employeesById.get(calculationWorker.radnik_id);
    const snapshot = jsonRecord(calculationWorker.snapshot);
    const workerLines = linesByWorker.get(calculationWorker.radnik_id) ?? [];
    const identity = {
      id: calculationWorker.radnik_id,
      ime: snapshotText(snapshot, "ime", employee?.ime) ?? "",
      prezime: snapshotText(snapshot, "prezime", employee?.prezime) ?? "",
      jmbg: snapshotText(snapshot, "jmbg", employee?.jmbg),
      adresa: employee?.adresa ?? null,
      opstina: snapshotText(snapshot, "opstina", employee?.opstina),
      poreskaOpstina: snapshotText(snapshot, "poreskaOpstina", employee?.poreska_opstina),
      tekuciRacun: snapshotText(snapshot, "tekuciRacun", employee?.tekuci_racun),
      radnoMjesto: snapshotText(snapshot, "radnoMjesto", employee?.radno_mjesto),
      telefon: employee?.telefon ?? null,
      email: employee?.email ?? null,
      procenatRadnogVremena: Number(employee?.procenat_radnog_vremena ?? 100),
      isplataGotovina: employee?.isplata_gotovina ?? false
    };
    const totals = workerLines.reduce(
      (sum, line) => ({
        osnovicaCent: sum.osnovicaCent + line.osnovica_cent,
        iznosZaObracunCent: sum.iznosZaObracunCent + line.iznos_za_obracun_cent,
        netoCent: sum.netoCent + line.neto_cent,
        brutoCent: sum.brutoCent + line.bruto_cent,
        porezCent: sum.porezCent + line.porez_cent,
        prirezCent: sum.prirezCent + line.prirez_cent,
        zaposleniPioCent: sum.zaposleniPioCent + line.zaposleni_pio_cent,
        zaposleniZdravstvoCent:
          sum.zaposleniZdravstvoCent + line.zaposleni_zdravstvo_cent,
        zaposleniNezaposleniCent:
          sum.zaposleniNezaposleniCent + line.zaposleni_nezaposleni_cent,
        poslodavacPioCent: sum.poslodavacPioCent + line.poslodavac_pio_cent,
        poslodavacZdravstvoCent:
          sum.poslodavacZdravstvoCent + line.poslodavac_zdravstvo_cent,
        poslodavacNezaposleniCent:
          sum.poslodavacNezaposleniCent + line.poslodavac_nezaposleni_cent,
        fondRadaCent: sum.fondRadaCent + line.fond_rada_cent,
        sindikatCent: sum.sindikatCent + line.sindikat_cent,
        privrednaKomoraCent: sum.privrednaKomoraCent + line.privredna_komora_cent,
        doprinosiZaposleniCent:
          sum.doprinosiZaposleniCent + line.doprinosi_zaposleni_cent,
        doprinosiPoslodavacCent:
          sum.doprinosiPoslodavacCent + line.doprinosi_poslodavac_cent,
        ukupniTrosakCent: sum.ukupniTrosakCent + line.ukupni_trosak_cent,
        netoZaIsplatuCent: sum.netoZaIsplatuCent + line.neto_za_isplatu_cent,
        minuliRadCent:
          sum.minuliRadCent + detailNumber(line.detalji, "seniorityAmountCents")
      }),
      {
        osnovicaCent: 0,
        iznosZaObracunCent: 0,
        netoCent: 0,
        brutoCent: 0,
        porezCent: 0,
        prirezCent: 0,
        zaposleniPioCent: 0,
        zaposleniZdravstvoCent: 0,
        zaposleniNezaposleniCent: 0,
        poslodavacPioCent: 0,
        poslodavacZdravstvoCent: 0,
        poslodavacNezaposleniCent: 0,
        fondRadaCent: 0,
        sindikatCent: 0,
        privrednaKomoraCent: 0,
        doprinosiZaposleniCent: 0,
        doprinosiPoslodavacCent: 0,
        ukupniTrosakCent: 0,
        netoZaIsplatuCent: 0,
        minuliRadCent: 0
      }
    );

    return {
      calculationWorker,
      employee: identity,
      name: fullName(identity),
      lines: workerLines,
      totals
    };
  });

  const totals = workers.reduce(
    (sum, worker) => {
      for (const [key, value] of Object.entries(worker.totals)) {
        sum[key as keyof typeof sum] += value;
      }
      return sum;
    },
    {
      osnovicaCent: 0,
      iznosZaObracunCent: 0,
      netoCent: 0,
      brutoCent: 0,
      porezCent: 0,
      prirezCent: 0,
      zaposleniPioCent: 0,
      zaposleniZdravstvoCent: 0,
      zaposleniNezaposleniCent: 0,
      poslodavacPioCent: 0,
      poslodavacZdravstvoCent: 0,
      poslodavacNezaposleniCent: 0,
      fondRadaCent: 0,
      sindikatCent: 0,
      privrednaKomoraCent: 0,
      doprinosiZaposleniCent: 0,
      doprinosiPoslodavacCent: 0,
      ukupniTrosakCent: 0,
      netoZaIsplatuCent: 0,
      minuliRadCent: 0
    }
  );

  const grouped = obracun.zbirni_virmani || obracun.invalidi_cent > 0 ||
    (!["POSTED", "LOCKED"].includes(obracun.status) && !!await activeScheme(prisma, firmaId, obracun.datum_obracuna));
  totals.ukupniTrosakCent += obracun.invalidi_cent;
  return {
    grouped,
    firma,
    obracun,
    workers,
    totals,
    isPreview: ![payrollStatuses.posted, payrollStatuses.locked].includes(
      obracun.status as never
    ),
    isPrintable: payrollDocumentStatuses.includes(obracun.status as never)
  };
}

export type PayrollDocumentData = NonNullable<
  Awaited<ReturnType<typeof getPayrollDocumentData>>
>;

export type PayrollPaymentOrder = {
  amountFromCalculation?: boolean;
  id: string;
  type: string;
  typeLabel: string;
  payerName: string;
  payerLocation: string | null;
  payerAccount: string | null;
  purpose: string;
  recipientName: string;
  recipientLocation: string | null;
  recipientAccount: string | null;
  amountCent: number;
  paymentCode: string | null;
  debitReferenceModel: string | null;
  debitReference: string | null;
  creditReferenceModel: string | null;
  creditReference: string | null;
  paymentDate: Date | null;
  errors: string[];
};

const CHAMBER_ACCOUNT = "520-939100-43";
const UNION_ACCOUNT = "510-105-16";

function paymentOrder({
  data,
  id,
  type,
  typeLabel,
  purpose,
  recipientName,
  recipientLocation = null,
  recipientAccount,
  amountCent,
  paymentCode = null,
  debitReferenceModel = null,
  debitReference = null,
  creditReferenceModel = null,
  creditReference = null,
  extraErrors = []
}: {
  data: PayrollDocumentData;
  id: string;
  type: string;
  typeLabel: string;
  purpose: string;
  recipientName: string;
  recipientLocation?: string | null;
  recipientAccount: string | null;
  amountCent: number;
  paymentCode?: string | null;
  debitReferenceModel?: string | null;
  debitReference?: string | null;
  creditReferenceModel?: string | null;
  creditReference?: string | null;
  extraErrors?: string[];
}): PayrollPaymentOrder {
  const payerAccount = data.firma.bankovni_racuni[0]?.broj_racuna ?? null;
  const paymentDate = data.obracun.datum_isplate ?? data.obracun.datum_obracuna;
  const errors = [...extraErrors];

  if (!payerAccount) errors.push("Firma nema aktivan bankovni račun.");
  if (!recipientAccount) errors.push("Nedostaje račun primaoca.");

  return {
    id,
    type,
    typeLabel,
    amountFromCalculation: data.grouped,
    payerName: data.firma.naziv,
    payerLocation: paymentOrderPlace(data.firma.opstina ?? data.firma.grad),
    payerAccount,
    purpose,
    recipientName,
    recipientLocation,
    recipientAccount,
    amountCent,
    paymentCode,
    debitReferenceModel,
    debitReference,
    creditReferenceModel,
    creditReference,
    paymentDate,
    errors
  };
}

export async function buildPayrollPaymentOrders(data: PayrollDocumentData) {
  const orders: PayrollPaymentOrder[] = [];
  const surtaxOrders: PayrollPaymentOrder[] = [];
  const netOrders: PayrollPaymentOrder[] = [];
  const cashWorkers: string[] = [];
  const month = String(data.obracun.mjesec).padStart(2, "0");
  const period = `${month}.${data.obracun.godina}`;
  const debitReference = `${month}/${data.obracun.godina}    ${data.workers.length}`;
  const companyLocation = paymentOrderPlace(data.firma.opstina ?? data.firma.grad);
  const companyMunicipalitySetting = await findMunicipalitySurtax(
    data.firma.opstina ?? data.firma.grad,
    data.obracun.datum_isplate ?? data.obracun.datum_obracuna
  );
  const companyCreditReference = companyMunicipalitySetting?.djp_sifra
    ? `${data.firma.pib}-${companyMunicipalitySetting.djp_sifra}`
    : data.firma.pib;

  for (const worker of data.workers) {
    if (worker.totals.netoZaIsplatuCent <= 0) continue;

    if (worker.employee.isplataGotovina) {
      cashWorkers.push(worker.name);
      continue;
    }

    netOrders.push(
      paymentOrder({
        data,
        id: `neto-${worker.employee.id}`,
        type: "NET_SALARY",
        typeLabel: "Neto zarada",
        purpose: `Neto zarada za ${period}`,
        recipientName: worker.name,
        recipientAccount: worker.employee.tekuciRacun,
        amountCent: worker.totals.netoZaIsplatuCent,
        paymentCode: "151",
        creditReference: worker.employee.jmbg
      })
    );
  }

  const municipalityGroups = new Map<
    string,
    { municipality: string; surtaxCent: number }
  >();

  for (const worker of data.workers) {
    const municipality =
      savedMunicipality(worker.lines[0]?.detalji) ??
      worker.employee.poreskaOpstina ??
      worker.employee.opstina ??
      data.firma.opstina ??
      data.firma.grad ??
      "";
    const key = municipality.trim().toLocaleLowerCase("sr-Latn-ME");
    const current = municipalityGroups.get(key) ?? {
      municipality,
      surtaxCent: 0
    };
    current.surtaxCent += worker.totals.prirezCent;
    municipalityGroups.set(key, current);
  }

  for (const [key, group] of municipalityGroups) {
    if (group.surtaxCent <= 0) continue;
    const setting = await findMunicipalitySurtax(
      group.municipality,
      new Date(Date.UTC(data.obracun.godina, data.obracun.mjesec - 1, 1))
    );
    const missingMunicipality = setting ? [] : ["Opština nije pronađena u šifarniku prireza."];

    surtaxOrders.push(
      paymentOrder({
        data,
        id: `prirez-${key || "bez-opstine"}`,
        type: "SURTAX",
        typeLabel: "Prirez",
        purpose: `Prirez porezu na dohodak za ${period}`,
        recipientName: setting?.opstina
          ? `Opština ${setting.opstina}`
          : "Opština – prirez porezu na dohodak",
        recipientAccount: setting?.prirez_ziro_racun ?? null,
        amountCent: group.surtaxCent,
        paymentCode: setting?.prirez_sifra_placanja ?? "140",
        debitReferenceModel: "00",
        debitReference,
        creditReferenceModel: "18",
        creditReference: setting?.djp_sifra
          ? `${data.firma.pib}-${setting.djp_sifra}`
          : data.firma.pib,
        recipientLocation: (setting?.opstina ?? group.municipality) || null,
        extraErrors: missingMunicipality
      })
    );
  }

  const expected = payrollLiabilities(data.obracun.stavke, data.obracun.invalidi_cent);
  const taxAndContributionsCent = data.grouped ? expected.amounts.TAX :
    data.totals.porezCent +
    data.totals.zaposleniPioCent +
    data.totals.poslodavacPioCent +
    data.totals.zaposleniNezaposleniCent +
    data.totals.poslodavacNezaposleniCent +
    data.totals.fondRadaCent;

  if (taxAndContributionsCent > 0) {
    orders.push(
      paymentOrder({
        data,
        id: "tax-and-contributions",
        type: "TAX_AND_CONTRIBUTIONS",
        typeLabel: "Porez i doprinosi",
        purpose: `Porez i doprinosi - zbirno ${period}`,
        recipientName: "Porez i doprinosi - zbirno",
        recipientLocation: companyLocation,
        recipientAccount: payrollTaxAccount,
        amountCent: taxAndContributionsCent,
        paymentCode: "140",
        debitReferenceModel: "00",
        debitReference,
        creditReferenceModel: "18",
        creditReference: companyCreditReference
      })
    );
  }

  const otherOrders = [
    [
      "CHAMBER",
      "Privredna komora",
      "Privredna komora Crne Gore",
      CHAMBER_ACCOUNT,
      data.totals.privrednaKomoraCent
    ],
    ["UNION", "Sindikat", "SSSCG", UNION_ACCOUNT, data.totals.sindikatCent]
  ] as const;

  for (const [type, label, recipientName, recipientAccount, amountCent] of otherOrders) {
    if (amountCent <= 0) continue;
    orders.push(
      paymentOrder({
        data,
        id: type.toLocaleLowerCase("en"),
        type,
        typeLabel: label,
        purpose: `Doprinosi na LP ${period}`,
        recipientName,
        recipientLocation: companyLocation,
        recipientAccount,
        amountCent,
        paymentCode: "140",
        debitReferenceModel: "00",
        debitReference,
        creditReferenceModel: "18",
        creditReference: companyCreditReference
      })
    );
  }

  orders.push(...surtaxOrders);
  orders.push(...netOrders);
  const cashCent = data.workers.reduce((sum, w) => sum + (w.employee.isplataGotovina ? w.totals.netoZaIsplatuCent : 0), 0);
  if (data.grouped) {
    const total = (type: string) => orders.reduce((s, o) => s + (o.type === type ? o.amountCent : 0), 0);
    if (total("NET_SALARY") + cashCent !== expected.amounts.NET ||
        total("SURTAX") !== expected.amounts.SURTAX || total("CHAMBER") !== expected.amounts.CHAMBER ||
        total("UNION") !== expected.amounts.UNION || total("TAX_AND_CONTRIBUTIONS") !== expected.amounts.TAX ||
        orders.reduce((s, o) => s + o.amountCent, cashCent) !== expected.cost) {
      for (const order of orders) order.errors.push("Virmani i gotovina se ne slažu sa obračunom. Provjerite stavke.");
    }
  }

  return {
    orders,
    readyOrders: orders.filter((order) => order.errors.length === 0),
    invalidOrders: orders.filter((order) => order.errors.length > 0),
    cashCent,
    cashWorkers
  };
}
