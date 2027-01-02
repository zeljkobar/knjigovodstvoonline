import { Prisma } from "@prisma/client";
import { decimalToScaled, scaledToDecimal, saleStockValues } from "@/lib/inventory-calculation";

export class PosInventoryError extends Error {
  constructor(
    readonly itemName: string,
    readonly availableMilli: bigint,
    readonly requestedMilli: bigint
  ) {
    super("Nema dovoljno robe na lageru.");
    this.name = "PosInventoryError";
  }
}

type SalesInventoryMovementInput = {
  agencijaId: string;
  firmaId: string;
  poslovnaGodinaId: string;
  magacinId: string | null;
  invoiceId: string;
  datumPrometa: Date;
  allowNegative: boolean;
  userId: string;
};

async function periodicSales(tx:Prisma.TransactionClient,
  input:Pick<SalesInventoryMovementInput,"agencijaId"|"firmaId"|"poslovnaGodinaId">) {
  const year = await tx.$queryRaw<{periodicno_razduzenje:boolean}[]>`SELECT g.periodicno_razduzenje
    FROM poslovne_godine g JOIN firme f ON f.id=g.firma_id WHERE g.id=${input.poslovnaGodinaId}::uuid
    AND f.id=${input.firmaId}::uuid AND f.agencija_id=${input.agencijaId}::uuid FOR SHARE OF g`;
  if (!year.length) throw Error("Neispravna poslovna godina.");
  return year[0].periodicno_razduzenje;
}

async function applySalesInventoryMovement(
  tx: Prisma.TransactionClient,
  input: SalesInventoryMovementInput & {
    documentType: "POS_SALE" | "OUTGOING_INVOICE";
  }
) {
  if (await periodicSales(tx, input)) return { movements: 0, alreadyApplied: false };
  const existing = await tx.prometZaliha.count({
    where: {
      tip_dokumenta: input.documentType,
      dokument_id: input.invoiceId
    }
  });
  if (existing) return { movements: existing, alreadyApplied: true };

  const lines = await tx.stavkaIzlazneFakture.findMany({
    where: { izlazna_faktura_id: input.invoiceId },
    include: {
      artikal: {
        select: { usluga: true, prati_zalihe: true, posljednja_nabavna_cijena: true }
      }
    },
    orderBy: { redni_broj: "asc" }
  });
  const stockLines = lines.filter((line) => !line.artikal.usluga && line.artikal.prati_zalihe);
  if (!stockLines.length) return { movements: 0, alreadyApplied: false };
  if (!input.magacinId) {
    throw new Error("Dokument nema povezan magacin za robu koja prati zalihe.");
  }

  const warehouse = await tx.magacin.findFirstOrThrow({where:{id:input.magacinId, firma_id:input.firmaId,
    agencija_id:input.agencijaId},select:{tip_prodaje:true}});
  for (const line of stockLines) {
    await tx.$queryRaw`SELECT "id" FROM "stanja_zaliha" WHERE "firma_id"=${input.firmaId}::uuid AND "poslovna_godina_id"=${input.poslovnaGodinaId}::uuid AND "magacin_id"=${input.magacinId}::uuid AND "artikal_id"=${line.artikal_id}::uuid FOR UPDATE`;
    const state = await tx.stanjeZaliha.findUnique({
      where: {
        firma_id_poslovna_godina_id_magacin_id_artikal_id: {
          firma_id: input.firmaId,
          poslovna_godina_id: input.poslovnaGodinaId,
          magacin_id: input.magacinId,
          artikal_id: line.artikal_id
        }
      }
    });
    const quantity = decimalToScaled(line.kolicina, 3);
    const available = decimalToScaled(state?.kolicina ?? 0, 3);
    if (!input.allowNegative && available < quantity) {
      throw new PosInventoryError(line.naziv_artikla, available, quantity);
    }

    let unitCost = decimalToScaled(state?.prosjecna_nabavna_cijena ?? 0, 4);
    if (unitCost <= BigInt(0)) unitCost = decimalToScaled(line.artikal.posljednja_nabavna_cijena ?? 0, 4);
    const {cost:lineCost, gross:retailValue, margin:priceDifference, vat:includedVat} =
      saleStockValues(state, available, quantity, unitCost, warehouse.tip_prodaje === "RETAIL");
    const newQuantity = available - quantity;
    const newValue = decimalToScaled(state?.nabavna_vrijednost ?? 0, 2) - lineCost;

    if (state) {
      await tx.stanjeZaliha.update({
        where: { id: state.id },
        data: {
          kolicina: scaledToDecimal(newQuantity, 3),
          nabavna_vrijednost: scaledToDecimal(newValue, 2),
          maloprodajna_vrijednost: { decrement: scaledToDecimal(retailValue, 2) },
          razlika_u_cijeni: { decrement: scaledToDecimal(priceDifference, 2) },
          ukalkulisani_pdv: { decrement: scaledToDecimal(includedVat, 2) }
        }
      });
    } else {
      await tx.stanjeZaliha.create({
        data: {
          agencija_id: input.agencijaId,
          firma_id: input.firmaId,
          poslovna_godina_id: input.poslovnaGodinaId,
          magacin_id: input.magacinId,
          artikal_id: line.artikal_id,
          kolicina: scaledToDecimal(newQuantity, 3),
          prosjecna_nabavna_cijena: scaledToDecimal(unitCost, 4),
          nabavna_vrijednost: scaledToDecimal(newValue, 2),
          maloprodajna_vrijednost: scaledToDecimal(-retailValue, 2),
          razlika_u_cijeni: scaledToDecimal(-priceDifference, 2),
          ukalkulisani_pdv: scaledToDecimal(-includedVat, 2)
        }
      });
    }

    await tx.stavkaIzlazneFakture.update({
      where: { id: line.id },
      data: {
        jedinicna_nabavna_cijena: scaledToDecimal(unitCost, 4),
        nabavna_vrijednost: scaledToDecimal(lineCost, 2),
        updated_by: input.userId
      }
    });
    await tx.prometZaliha.create({
      data: {
        agencija_id: input.agencijaId,
        firma_id: input.firmaId,
        poslovna_godina_id: input.poslovnaGodinaId,
        magacin_id: input.magacinId,
        artikal_id: line.artikal_id,
        tip_dokumenta: input.documentType,
        dokument_id: input.invoiceId,
        stavka_dokumenta_id: line.id,
        datum_prometa: input.datumPrometa,
        smjer: "OUT",
        kolicina: line.kolicina,
        jedinicna_nabavna_cijena: scaledToDecimal(unitCost, 4),
        nabavna_vrijednost: scaledToDecimal(lineCost, 2),
        prodajna_cijena_sa_pdv: line.jedinicna_cijena_sa_pdv,
        prodajna_vrijednost: scaledToDecimal(retailValue, 2),
        razlika_u_cijeni: scaledToDecimal(priceDifference, 2),
        ukalkulisani_pdv: scaledToDecimal(includedVat, 2),
        prosjecna_cijena_nakon: scaledToDecimal(unitCost, 4),
        kolicina_nakon: scaledToDecimal(newQuantity, 3),
        created_by: input.userId
      }
    });
  }
  return { movements: stockLines.length, alreadyApplied: false };
}

export function applyPosInventoryMovement(
  tx: Prisma.TransactionClient,
  input: SalesInventoryMovementInput
) {
  return applySalesInventoryMovement(tx, {
    ...input,
    documentType: "POS_SALE"
  });
}

export function applyOutgoingInvoiceInventoryMovement(
  tx: Prisma.TransactionClient,
  input: SalesInventoryMovementInput
) {
  return applySalesInventoryMovement(tx, {
    ...input,
    documentType: "OUTGOING_INVOICE"
  });
}

export async function applyPosReturnInventoryMovement(
  tx: Prisma.TransactionClient,
  input: {
    agencijaId: string;
    firmaId: string;
    poslovnaGodinaId: string;
    magacinId: string | null;
    correctionInvoiceId: string;
    originalInvoiceId: string;
    datumPrometa: Date;
    userId: string;
  }
) {
  if (await periodicSales(tx, input)) return { movements: 0, alreadyApplied: false };
  const existing = await tx.prometZaliha.count({
    where: { tip_dokumenta: "POS_RETURN", dokument_id: input.correctionInvoiceId }
  });
  if (existing) return { movements: existing, alreadyApplied: true };

  const [correctionLines, originalLines] = await Promise.all([
    tx.stavkaIzlazneFakture.findMany({
      where: { izlazna_faktura_id: input.correctionInvoiceId },
      include: { artikal: { select: { usluga: true, prati_zalihe: true, posljednja_nabavna_cijena: true } } },
      orderBy: { redni_broj: "asc" }
    }),
    tx.stavkaIzlazneFakture.findMany({
      where: { izlazna_faktura_id: input.originalInvoiceId },
      orderBy: { redni_broj: "asc" }
    })
  ]);
  const originalByOrder = new Map(originalLines.map((line) => [line.redni_broj, line]));
  const stockLines = correctionLines.filter((line) => !line.artikal.usluga && line.artikal.prati_zalihe);
  if (!stockLines.length) return { movements: 0, alreadyApplied: false };
  if (!input.magacinId) throw new Error("POS kasa nema povezan magacin za povrat robe.");

  for (const line of stockLines) {
    const original = originalByOrder.get(line.redni_broj);
    await tx.$queryRaw`SELECT "id" FROM "stanja_zaliha" WHERE "firma_id"=${input.firmaId}::uuid AND "poslovna_godina_id"=${input.poslovnaGodinaId}::uuid AND "magacin_id"=${input.magacinId}::uuid AND "artikal_id"=${line.artikal_id}::uuid FOR UPDATE`;
    const state = await tx.stanjeZaliha.findUnique({
      where: { firma_id_poslovna_godina_id_magacin_id_artikal_id: { firma_id: input.firmaId, poslovna_godina_id: input.poslovnaGodinaId, magacin_id: input.magacinId, artikal_id: line.artikal_id } }
    });
    const quantity = decimalToScaled(line.kolicina.abs(), 3);
    let unitCost = decimalToScaled(original?.jedinicna_nabavna_cijena ?? state?.prosjecna_nabavna_cijena ?? line.artikal.posljednja_nabavna_cijena ?? 0, 4);
    const lineCost = original?.nabavna_vrijednost ? decimalToScaled(original.nabavna_vrijednost.abs(), 2) : (quantity * unitCost + BigInt(50000)) / BigInt(100000);
    const oldQuantity = decimalToScaled(state?.kolicina ?? 0, 3);
    const oldValue = decimalToScaled(state?.nabavna_vrijednost ?? 0, 2);
    const newQuantity = oldQuantity + quantity;
    const newValue = oldValue + lineCost;
    if (newQuantity > BigInt(0)) unitCost = (newValue * BigInt(100000) + newQuantity / BigInt(2)) / newQuantity;
    const sold = original && await tx.prometZaliha.findFirst({where:{firma_id:input.firmaId, agencija_id:input.agencijaId,
      poslovna_godina_id:input.poslovnaGodinaId, dokument_id:input.originalInvoiceId, tip_dokumenta:"POS_SALE",
      stavka_dokumenta_id:original.id}});
    const vat = decimalToScaled(sold?.ukalkulisani_pdv ?? line.pdv_iznos.abs(), 2);
    const difference = sold ? decimalToScaled(sold.razlika_u_cijeni, 2) : decimalToScaled(line.osnovica.abs(),2) - lineCost;
    const gross = sold ? decimalToScaled(sold.prodajna_vrijednost, 2) : decimalToScaled(line.ukupno_sa_pdv.abs(), 2);

    await tx.stanjeZaliha.upsert({
      where: { firma_id_poslovna_godina_id_magacin_id_artikal_id: { firma_id: input.firmaId, poslovna_godina_id: input.poslovnaGodinaId, magacin_id: input.magacinId, artikal_id: line.artikal_id } },
      create: { agencija_id: input.agencijaId, firma_id: input.firmaId, poslovna_godina_id: input.poslovnaGodinaId, magacin_id: input.magacinId, artikal_id: line.artikal_id, kolicina: scaledToDecimal(quantity, 3), prosjecna_nabavna_cijena: scaledToDecimal(unitCost, 4), nabavna_vrijednost: scaledToDecimal(lineCost, 2), maloprodajna_vrijednost: scaledToDecimal(gross, 2), razlika_u_cijeni: scaledToDecimal(difference, 2), ukalkulisani_pdv: scaledToDecimal(vat, 2) },
      update: { kolicina: scaledToDecimal(newQuantity, 3), prosjecna_nabavna_cijena: scaledToDecimal(unitCost, 4), nabavna_vrijednost: scaledToDecimal(newValue, 2), maloprodajna_vrijednost: { increment: scaledToDecimal(gross, 2) }, razlika_u_cijeni: { increment: scaledToDecimal(difference, 2) }, ukalkulisani_pdv: { increment: scaledToDecimal(vat, 2) } }
    });
    await tx.stavkaIzlazneFakture.update({ where: { id: line.id }, data: { jedinicna_nabavna_cijena: scaledToDecimal(unitCost, 4), nabavna_vrijednost: scaledToDecimal(-lineCost, 2), updated_by: input.userId } });
    await tx.prometZaliha.create({ data: { agencija_id: input.agencijaId, firma_id: input.firmaId, poslovna_godina_id: input.poslovnaGodinaId, magacin_id: input.magacinId, artikal_id: line.artikal_id, tip_dokumenta: "POS_RETURN", dokument_id: input.correctionInvoiceId, stavka_dokumenta_id: line.id, datum_prometa: input.datumPrometa, smjer: "IN", kolicina: scaledToDecimal(quantity, 3), jedinicna_nabavna_cijena: scaledToDecimal(unitCost, 4), nabavna_vrijednost: scaledToDecimal(lineCost, 2), prodajna_cijena_sa_pdv: line.jedinicna_cijena_sa_pdv, prodajna_vrijednost: scaledToDecimal(gross, 2), razlika_u_cijeni: scaledToDecimal(difference, 2), ukalkulisani_pdv: scaledToDecimal(vat, 2), prosjecna_cijena_nakon: scaledToDecimal(unitCost, 4), kolicina_nakon: scaledToDecimal(newQuantity, 3), created_by: input.userId } });
  }
  return { movements: stockLines.length, alreadyApplied: false };
}
