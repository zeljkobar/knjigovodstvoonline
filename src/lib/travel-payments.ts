import "server-only";
import { type Prisma, type PutniNalog, type PutnaIsplata } from "@prisma/client";
import { travelCosts, TravelError, type TravelData } from "./travel-orders";
import { travelCentsDecimal, travelPostingAccount } from "./travel-posting";
import { formatJournalCode } from "./journals";
import { journalTypeScope } from "./journal-type-scope";
import { activeScheme } from "./posting-schemes";
import { auditLogInTransaction } from "./audit";

type Tx = Prisma.TransactionClient;
type Order = PutniNalog & { isplate: PutnaIsplata[] };
export function nextTravelPayment(row: Order) {
  const d = row.podaci as unknown as TravelData;
  if (d.akontacija > 0 && !row.isplate.some((p) => p.vrsta === "AKONTACIJA"))
    return { vrsta: "AKONTACIJA", amount: d.akontacija };
  const onlyKuf = row.status === "COMPLETED" && !d.ukupno && travelCosts(d.troskovi).kuf > 0;
  if ((row.nalog_id || onlyKuf) && d.razlika && !row.isplate.some((p) => p.vrsta === "RAZLIKA"))
    return { vrsta: "RAZLIKA", amount: d.razlika };
  return null;
}

export function bankPaymentFilter(row: Order, amount: number, code: string): Prisma.StavkaNalogaWhereInput {
  const value = travelCentsDecimal(Math.abs(amount));
  return {
    nalog: {
      firma_id: row.firma_id,
      agencija_id: row.agencija_id,
      status: "POSTED",
      is_deleted: false,
      source_module: "IZVODI",
      source_type: "BANK_STATEMENT",
      datum: { gte: row.datum },
      bankStatements: {
        some: { firma_id: row.firma_id, agencija_id: row.agencija_id, status: "POSTED", is_deleted: false },
      },
    },
    duguje: amount > 0 ? value : "0",
    potrazuje: amount > 0 ? "0" : value,
    putnaIsplata: null,
    firma_konto: { firma_id: row.firma_id, sifra: code },
  };
}
async function paymentYear(tx: Tx, firm: string, datum: Date) {
  const rows = await tx.$queryRaw<
    { id: string; godina: number; zakljucena: boolean }[]
  >`SELECT id,godina,zakljucena FROM poslovne_godine
 WHERE firma_id=${firm}::uuid AND datum_od<=${datum} AND datum_do>=${datum} FOR UPDATE`;
  if (rows.length !== 1 || rows[0].zakljucena) throw new TravelError("Izaberite otvorenu godinu isplate.");
  const periods = await tx.$queryRaw<
    { status: string }[]
  >`SELECT status FROM pdv_periodi WHERE firma_id=${firm}::uuid AND datum_od<=${datum} AND datum_do>=${datum} FOR UPDATE`;
  if (periods.some((p) => p.status === "LOCKED")) throw new TravelError("PDV period je zaključan.");
  return rows[0];
}

// The caller has locked the firm, source year and order, and checked the revision.
export async function payTravel(
  tx: Tx,
  row: Order,
  user: string,
  input: { kind: string; date?: Date; bank?: string; unlink?: string },
) {
  const { firma_id, agencija_id } = row;
  const d = row.podaci as unknown as TravelData;
  const audit = {
    korisnikId: user,
    agencijaId: agencija_id,
    firmaId: firma_id,
    modul: "putni_nalozi",
    tipEntiteta: "PutnaIsplata",
  };
  if (input.unlink) {
    const link = row.isplate.find((p) => p.id === input.unlink && !p.blagajna);
    if (!link || (link.vrsta === "AKONTACIJA" && row.isplate.some((p) => p.vrsta === "RAZLIKA")))
      throw new TravelError("Provjerite vezu izvoda i konačnu isplatu.");
    await paymentYear(tx, firma_id, link.datum);
    await tx.putnaIsplata.update({
      where: { id: link.id },
      data: { is_deleted: true, deleted_at: new Date(), deleted_by: user, nalog_id: null, stavka_id: null },
    });
    await auditLogInTransaction(tx, { ...audit, entitetId: link.id, akcija: "unlink_bank", staraVrijednost: link });
  } else {
    const payment = nextTravelPayment(row);
    if (!payment || payment.vrsta !== input.kind)
      throw new TravelError("Iznos je već evidentiran ili još nije za isplatu.");
    const { amount, vrsta } = payment;
    if (!Number.isSafeInteger(amount) || d.razlika !== d.ukupno - d.akontacija)
      throw new TravelError("Provjerite obračun.");
    const prior = row.isplate.find((p) => p.vrsta === "AKONTACIJA");
    const bank = input.bank
      ? await tx.stavkaNaloga.findFirst({
          where: {
            id: input.bank,
            nalog: { firma_id, agencija_id, status: "POSTED", is_deleted: false, source_type: "BANK_STATEMENT" },
          },
          include: { nalog: true },
        })
      : null;
    if (input.bank && !bank) throw new TravelError("Izaberite dostupnu stavku izvoda.");
    const datum = bank?.nalog.datum ?? input.date;
    if (
      !datum ||
      datum < row.datum ||
      (vrsta === "RAZLIKA" &&
        (!d.povratak || datum.toISOString().slice(0, 10) < d.povratak.slice(0, 10) || (prior && datum < prior.datum)))
    )
      throw new TravelError("Provjerite datum naloga, akontacije i povratka.");
    const year = await paymentYear(tx, firma_id, datum);
    const scheme = await activeScheme(tx, firma_id, datum);
    if (!scheme || scheme.agency !== agencija_id)
      throw new TravelError("Za datum isplate nije aktivna šema putnih naloga.");
    const obaveza = scheme.get("TRAVEL.obaveza");
    const pn = row.nalog_id
      ? await tx.nalog.findFirst({
          where: {
            id: row.nalog_id,
            firma_id,
            agencija_id,
            source_type: "TRAVEL_ORDER",
            status: "POSTED",
            is_deleted: false,
          },
          include: { stavke: { where: { potrazuje: { gt: 0 } }, include: { firma_konto: true } } },
        })
      : null;
    if (pn && vrsta === "AKONTACIJA" && datum > pn.datum)
      throw new TravelError("Datum akontacije ne može biti poslije knjiženja obračuna.");
    if (
      row.nalog_id &&
      (!pn ||
        pn.stavke.length !== 1 ||
        pn.stavke[0].firma_konto.sifra !== obaveza ||
        !pn.stavke[0].potrazuje.equals(travelCentsDecimal(d.ukupno)))
    )
      throw new TravelError("Obaveza u šemi i proknjiženom nalogu se ne slaže.");
    if (
      prior &&
      !(await tx.stavkaNaloga.findFirst({
        where: {
          id: prior.stavka_id!,
          firma_konto: { firma_id, sifra: obaveza },
          nalog: { firma_id, agencija_id, status: "POSTED", is_deleted: false },
        },
      }))
    )
      throw new TravelError("Provjerite ranije knjiženje akontacije.");
    const scope = { firma_id, agencija_id, poslovna_godina_id: year.id };
    const value = travelCentsDecimal(Math.abs(amount));
    let nalog_id: string, stavka_id: string;
    if (bank) {
      const match = await tx.stavkaNaloga.findFirst({
        where: {
          ...bankPaymentFilter(row, amount, obaveza),
          id: bank.id,
          firma_konto: { firma_id, sifra: obaveza, plan_id: scheme.plan },
        },
      });
      if (!match || bank.nalog.poslovna_godina_id !== year.id)
        throw new TravelError("Stavka izvoda nije slobodna ili se konto, smjer i iznos ne slažu.");
      nalog_id = match.nalog_id;
      stavka_id = match.id;
    } else {
      const types = await tx.vrstaNaloga.findMany({
        where: { ...journalTypeScope(agencija_id, firma_id), sifra: "CASH_REGISTER", aktivan: true },
      });
      if (types.length !== 1) throw new TravelError("Provjerite vrstu naloga blagajne.");
      const type = types[0];
      const liability = await travelPostingAccount(tx, firma_id, obaveza, datum);
      const cash = await travelPostingAccount(tx, firma_id, scheme.get("TRAVEL.blagajna"), datum);
      if (
        !liability.sifra.startsWith("4") ||
        !cash.sifra.startsWith("24") ||
        [cash, liability].some((a) => a.analitika_obavezna || (a.koristi_radnu_jedinicu && !pn?.poslovna_jedinica_id))
      )
        throw new TravelError("Provjerite zbirna konta obaveze i blagajne i poslovnu jedinicu.");
      await tx.$queryRaw`SELECT id FROM vrste_naloga WHERE id=${type.id}::uuid FOR UPDATE`;
      const last = await tx.nalog.findFirst({
        where: { firma_id, poslovna_godina_id: year.id, vrsta_naloga_id: type.id },
        orderBy: { broj: "desc" },
      });
      const broj = (last?.broj ?? 0) + 1;
      const opis =
        (amount < 0 ? "Povrat akontacije" : vrsta === "AKONTACIJA" ? "Akontacija" : "Isplata") +
        " · Putni nalog " +
        row.broj +
        " · " +
        d.radnik;
      const journal = await tx.nalog.create({
        data: {
          ...scope,
          vrsta_naloga_id: type.id,
          broj,
          sifra: formatJournalCode(type.prefiks, year.godina, broj),
          datum,
          datum_knjizenja: datum,
          status: "POSTED",
          source_module: "PUTNI_NALOZI",
          source_type: "TRAVEL_CASH",
          izvorni_dokument_id: row.id,
          opis,
          kreirao_korisnik_id: user,
          created_by: user,
          updated_by: user,
          proknjizen_by: user,
          proknjizen_at: new Date(),
          poslovna_jedinica_id: pn?.poslovna_jedinica_id,
          stavke: {
            create: [liability, cash].map((a, i) => ({
              konto_id: a.id,
              redni_broj: i + 1,
              duguje: (i === 0) === amount > 0 ? value : "0",
              potrazuje: (i === 0) === amount > 0 ? "0" : value,
              poslovna_jedinica_id: pn?.poslovna_jedinica_id,
              opis,
              datum_dokumenta: datum,
              broj_dokumenta: row.broj,
              created_by: user,
              updated_by: user,
            })),
          },
        },
        include: { stavke: true },
      });
      nalog_id = journal.id;
      stavka_id = journal.stavke.find((s) => s.konto_id === liability.id)!.id;
      await auditLogInTransaction(tx, {
        ...audit,
        modul: "agencija.nalozi",
        tipEntiteta: "Nalog",
        entitetId: journal.id,
        akcija: "travel_cash",
        novaVrijednost: journal,
      });
    }
    const link = await tx.putnaIsplata.create({
      data: {
        ...scope,
        putni_nalog_id: row.id,
        vrsta,
        iznos: travelCentsDecimal(amount),
        blagajna: !bank,
        datum,
        nalog_id,
        stavka_id,
        created_by: user,
      },
    });
    await auditLogInTransaction(tx, {
      ...audit,
      entitetId: link.id,
      akcija: bank ? "link_bank" : "travel_cash",
      novaVrijednost: link,
    });
  }
  await tx.putniNalog.update({ where: { id: row.id }, data: { updated_by: user } });
}
