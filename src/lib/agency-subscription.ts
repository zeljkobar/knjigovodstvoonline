import { cents, euroCents, seatAmount, seatTerms } from "./automation-pricing";
import { automations, contractServices as serviceNames, extraNames, isAutomation } from "./automation-policy";
import { countedFirms } from "./agency-capacity";
import "server-only";
import { createHash } from "node:crypto";
import { Prisma, type VrstaPretplate, type AgencijaPretplataStavka } from "@prisma/client";
import { CatalogError, euros, limitInput, moneyInput } from "./subscription-catalog";
import { prepareCatalogAssignment, type CatalogContract } from "./subscription-catalog-service";
import { podgoricaBusinessDate } from "./subscription-policy";
import {
  calendarDay, extendEnd, initialEnd, kinds, periodLabels, rangeText, shiftDays, trialServices, type DecisionState
} from "./agency-subscription-policy";

type Db = Prisma.TransactionClient;
const changed = "Podaci su promijenjeni. Osvježite stranicu i ponovite pregled.";
const fail = (message: string): never => { throw new CatalogError(message); };
const limit = (n: number | null) => n === null ? "bez limita" : String(n);
const paid = (kind: VrstaPretplate, amount: Prisma.Decimal) => kind === "REDOVNA" ? euros(amount) : "0,00 €";
const currentScope = (agencija_id: string, day: Date) => ({ agencija_id, ...countedFirms(day) });

export async function eligibleFirms(db: Db, agency: string, day: Date) {
  return db.firma.findMany({
    where: currentScope(agency, day), orderBy: { naziv: "asc" },
    select: { id: true, naziv: true }
  });
}

export async function trialHistory(db: Db, agency: string, pib: string | null) {
  const admins = await db.korisnik.findMany({
    where: { agencija_id: agency, rola: "admin_agencije" }, select: { email: true }
  });
  const emails = admins.flatMap(a => a.email ? [a.email.trim()] : []);
  return db.agencijaPretplata.count({
    where: { vrsta: "PROBNA", OR: [
      { agencija_id: agency },
      ...(pib ? [{ agencija: { pib } }] : []),
      { agencija: { korisnici: { some: { rola: "admin_agencije", email: { in: emails, mode: "insensitive" } } } } }
    ] }
  });
}

type Span = { vrsta: VrstaPretplate; pocinje_at: Date; istice_at: Date | null };
function span(kind: VrstaPretplate, start: Date, end: Date | null): Span {
  if (end && end < start) fail("Posljednji dan ne može biti prije početka.");
  if ((kind === "GRATIS_TRAJNO") !== (end === null)) fail("Samo trajni GRATIS nema posljednji dan.");
  return { vrsta: kind, pocinje_at: start, istice_at: end };
}

// Never hard-delete a period. A same-day replacement leaves an audited cancelled row.
export function closeBefore(start: Date, old: { pocinje_at: Date; vrsta: VrstaPretplate | null }, actor: string) {
  if (old.pocinje_at >= start) return { status: "PONISTENA", updated_by: actor };
  return {
    istice_at: shiftDays(start, -1), updated_by: actor,
    ...(old.vrsta === "GRATIS_TRAJNO" ? { vrsta: "GRATIS_PRIVREMENO" as const } : {})
  };
}

function itemCopy(item: AgencijaPretplataStavka) {
  const { usluga, firma_id, ukljucena, kvota, period, redovna_cijena, ugovorena_cijena,
    cijene_sa_pdv, samo_pregled, napomena, status } = item;
  return { prati_pretplatu: item.prati_pretplatu, usluga, firma_id, ukljucena, kvota, period, redovna_cijena, ugovorena_cijena,
    cijene_sa_pdv, samo_pregled, napomena, status };
}

export async function agencyDecision(
  db: Db, actor: string, agency: string, form: FormData, confirmation?: string
): Promise<DecisionState> {
  const day = podgoricaBusinessDate();
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const op = field("operation");
  const note = field("note") || null;
  if (note && note.length > 1000) fail("Napomena može imati do 1.000 znakova.");
  if (confirmation || op === "office" || op === "pos") await db.$queryRaw`SELECT id FROM agencije WHERE id=${agency}::uuid FOR UPDATE`;
  const owner = await db.agencija.findFirst({
    where: { id: agency, is_deleted: false, is_fiscal_direct_container: false },
    select: { id: true, naziv: true, pib: true, aktivan: true }
  });
  if (!owner) throw new CatalogError("Agencija nije dostupna.");
  const kind = field("kind") as VrstaPretplate;
  const dates = () => {
    if (!Object.hasOwn(kinds, kind)) fail("Nepoznata vrsta pretplate.");
    const start = calendarDay(field("start"));
    if (start < day) fail("Početak novog perioda ne može biti u prošlosti.");
    return span(kind, start, kind === "GRATIS_TRAJNO" ? null : calendarDay(field("end")));
  };
  const period = (): "MJESECNI" | "GODISNJI" => {
    const value = field("period");
    if (value !== "MJESECNI" && value !== "GODISNJI") throw new CatalogError("Izaberite mjesečni ili godišnji period.");
    return value;
  };
  const amount = (key: string) => new Prisma.Decimal(moneyInput(field(key)));
  const contractId = field("contract");
  const old = contractId ? await db.agencijaPretplata.findFirst({
    where: { id: contractId, agencija_id: agency, status: { not: "PONISTENA" } },
    include: { stavke: { where: { status: { not: "PONISTENA" } }, orderBy: { id: "asc" } } }
  }) : null;
  if (contractId && (!old || field("version") !== old.updated_at.toISOString())) fail(changed);
  const previous = old ? rangeText(old.pocinje_at, old.istice_at) : "Nema evidentirane pretplate";
  const decide = async (summary: string[], input: unknown, save: () => Promise<void>): Promise<DecisionState> => {
    const title = form.has("overview") && old && op !== "addon" ? owner.naziv + " · Knjigovodstvo · " + old.paket : owner.naziv;
    const lines = [title, ...summary, ...(note ? ["Napomena · " + note] : [])];
    const token = createHash("sha256").update(JSON.stringify([
      actor, agency, day, op, old?.id, old?.updated_at, old?.stavke.map(s => [s.id, s.updated_at]), lines, input
    ])).digest("hex");
    if (!confirmation) return { token, summary: lines };
    if (token !== confirmation) fail(changed);
    await save();
    return { saved: true };
  };
  const scope = { agencija_id: agency };
  const info = (range: Span) => ["Prethodno · " + previous, "Novo · " + rangeText(range.pocinje_at, range.istice_at)];
  const created_by = actor, updated_by = actor;

  // Step 04 only changes the free/paid terms of an already configured licence.
  if (op === "office" || op === "pos") {
    if (!owner.aktivan) fail("Agencija nije aktivna.");
    const range = dates();
    if (kind === "PROBNA") fail("Fiskalne licence nemaju probni rad.");
    const where = { ...scope, id: field("license"), firma_id: field("firm"), status: { not: "PONISTENA" },
      firma: { agencija_id: agency, is_deleted: false } };
    const register = op === "pos" ? await db.posLicenca.findFirst({ where: { ...where, kasa: { ...scope, is_deleted: false } },
        include: { firma: { select: { naziv: true } }, kasa: { select: { naziv: true, sifra: true } } } }) : null;
    const license = op === "pos" ? register : await db.firmaOfficeLicenca.findFirst({ where, include: { firma: { select: { naziv: true } } } });
    if (!license || license.updated_at.toISOString() !== field("version") ||
        license.pocinje_at > day || (license.istice_at && license.istice_at < day)) throw new CatalogError(changed);
    if (license.vrsta === "REDOVNA" && kind === "REDOVNA") fail("Odaberite GRATIS za postojeću licencu.");
    if (license.istice_at && range.pocinje_at > license.istice_at) fail("Početak mora biti unutar važeće licence.");
    const { firma_id, platilac, platilac_agencija_id, period, redovna_cijena, ugovorena_cijena,
      cijene_sa_pdv, samo_pregled, status } = license;
    const data = { ...scope, firma_id, platilac, platilac_agencija_id, period, redovna_cijena, ugovorena_cijena,
      cijene_sa_pdv, samo_pregled, status, ...range, napomena: note, created_by };
    return decide([license.firma.naziv + " · " + (register ? register.kasa.naziv + " / " + register.kasa.sifra : "OFFICE"),
      "Prethodno · " + rangeText(license.pocinje_at, license.istice_at), "Novo · " + rangeText(range.pocinje_at, range.istice_at),
      kinds[kind] + " · Za naplatu " + paid(kind, ugovorena_cijena)], [license.id, license.updated_at, data], async () => {
      const update = { where: { ...scope, id: license.id }, data: closeBefore(range.pocinje_at, license, actor) };
      if (register) {
        await db.posLicenca.update(update);
        await db.posLicenca.create({ data: { ...data, pos_register_id: register.pos_register_id,
          fiscal_business_unit_id: register.fiscal_business_unit_id } });
      } else {
        await db.firmaOfficeLicenca.update(update);
        await db.firmaOfficeLicenca.create({ data });
      }
    });
  }

  if (op === "assign") {
    const range = dates();
    const trial = kind === "PROBNA";
    const repeated = trial && await trialHistory(db, agency, owner.pib);
    if (repeated && !note) fail("Za ponovljeni probni rad navedite razlog u napomeni.");
    const { stavke, ...offer } = await prepareCatalogAssignment(db, field("package"), agency, range.pocinje_at, period());
    if (offer.paket_id !== field("offer")) fail("Za taj datum važi druga ponuda. Ponovo izaberite paket.");
    const terms = {
      ...scope, ...offer, ...range, max_firmi: limitInput(field("firms")), max_korisnika: limitInput(field("users")),
      ugovorena_cijena: amount("price"), cijene_sa_pdv: form.has("vat"), napomena: note,
      status: "AKTIVNA", samo_pregled: old?.samo_pregled ?? false, created_by
    };
    const firms = trial ? await eligibleFirms(db, agency, range.pocinje_at) : [];
    const chosen = firms.find(f => f.id === field("trialFirm"));
    if (trial && !chosen && (firms.length || field("trialFirm"))) fail("Izaberite aktivnu firmu za probni rad.");
    const items: Prisma.AgencijaPretplataStavkaCreateManyInput[] = [];
    for (const item of stavke) {
      const data = { ...scope, ...range, ...item, prati_pretplatu: true, pretplata_id: "", created_by };
      if (trial && trialServices.includes(item.usluga)) {
        items.push({ ...data, ukljucena: false, kvota: 0 });
        if (chosen && form.has(item.usluga)) items.push({ ...data, firma_id: chosen.id, ukljucena: true, kvota: 1 });
      } else {
        items.push(trial && item.usluga === "ROBNO" ? { ...data, ukljucena: true, kvota: null } : data);
      }
    }
    return decide([...info(range), offer.paket + " · " + kinds[kind] + " · " + periodLabels[offer.period],
      "Redovna " + euros(offer.redovna_cijena) + " · Ugovorena " + euros(terms.ugovorena_cijena) +
      " · Za naplatu " + paid(kind, terms.ugovorena_cijena) + (terms.cijene_sa_pdv ? " sa PDV-om" : " bez PDV-a"),
      "Firme " + limit(terms.max_firmi) + " · Korisnici " + limit(terms.max_korisnika),
      ...(trial ? ["Probne automatizacije · " + (chosen?.naziv ?? "Nema aktivne firme") +
        " · " + trialServices.filter(k => form.has(k)).map(k => serviceNames[k]).join(", ")] : []),
      ...(old ? ["Nova dodjela preuzima stavke iz cjenovnika. Posebni uslovi prethodnog paketa se ne prenose."] : [])
    ], [terms, items], async () => {
      await replaceContract(db, old, terms, items);
    });
  }

  if (!old || !old.vrsta || !old.paket_id || !old.ugovorena_cijena || !old.redovna_cijena || !old.period) {
    throw new CatalogError("Prvo potvrdite paket i uslove pretplate.");
  }
  const where = { id: old.id, ...scope };
  const changedNote = note ?? old.napomena;
  if (op === "review") {
    const data = { samo_pregled: !old.samo_pregled, updated_by, napomena: changedNote };
    return decide(["Period ostaje · " + previous, data.samo_pregled ? "Uključi samo pregled" : "Ukloni ručno ograničenje"],
      data, async () => { await db.agencijaPretplata.update({ where, data }); });
  }
  const expired = !!old.istice_at && old.istice_at < day;
  if (op === "terms") {
    if (expired) fail("Za istekli period prvo obnovite pretplatu.");
    const data = { max_firmi: limitInput(field("firms")), max_korisnika: limitInput(field("users")),
      ugovorena_cijena: amount("price"), cijene_sa_pdv: form.has("vat"), napomena: note, updated_by };
    return decide(["Period ostaje · " + previous,
      "Cijena " + euros(old.ugovorena_cijena) + " → " + euros(data.ugovorena_cijena) + (data.cijene_sa_pdv ? " sa PDV-om" : " bez PDV-a"),
      "Za naplatu " + paid(old.vrsta, data.ugovorena_cijena),
      "Firme " + limit(old.max_firmi) + " → " + limit(data.max_firmi),
      "Korisnici " + limit(old.max_korisnika) + " → " + limit(data.max_korisnika)],
    data, async () => { await db.agencijaPretplata.update({ where, data }); });
  }
  const saveItem = async (prior: AgencijaPretplataStavka | undefined, data: Prisma.AgencijaPretplataStavkaUncheckedCreateInput) => {
    if (prior) await db.agencijaPretplataStavka.update({
      where: { id: prior.id, ...scope, pretplata_id: old.id }, data: closeBefore(new Date(data.pocinje_at), prior, actor)
    });
    await db.agencijaPretplataStavka.create({ data });
  };
  if (op === "addon") {
    const row = old.stavke.find(r => r.id === field("item") && !r.prati_pretplatu && r.ukljucena);
    if (!row || row.updated_at.toISOString() !== field("itemVersion")) throw new CatalogError(changed);
    if (expired) fail("Prvo obnovite pretplatu agencije.");
    const firm = row.firma_id && await db.firma.findFirst({
      where: { id: row.firma_id, ...scope, is_deleted: false }, select: { naziv: true }
    });
    if (row.firma_id && !firm) fail("Firma više nije dostupna u agenciji.");
    const title = serviceNames[row.usluga] + " · " + (firm ? firm.naziv : "Cijela agencija");
    const action = field("action");
    const itemWhere = { id: row.id, ...scope, pretplata_id: old.id };
    const lapsed = !!row.istice_at && row.istice_at < day;
    if (action === "review" && !lapsed) {
      const data = { samo_pregled: !row.samo_pregled, updated_by };
      return decide([title, rangeText(row.pocinje_at, row.istice_at),
        data.samo_pregled ? "Uključi samo pregled" : "Ukloni ručno ograničenje"], data,
        async () => { await db.agencijaPretplataStavka.update({ where: itemWhere, data }); });
    }
    const months = action === "month" ? 1 : action === "year" ? 12 : 0;
    const switching = action === "switch";
    if ((!months && !switching && action !== "date") || (!row.istice_at && !switching)) fail("Provjerite radnju za dodatak.");
    if (switching && (!Object.hasOwn(kinds, kind) || kind === "PROBNA")) fail("Provjerite vrstu dodatka.");
    const start = (lapsed || switching) && row.pocinje_at < day ? day : row.pocinje_at;
    const end = months ? lapsed ? initialEnd(start, months) : extendEnd(row.istice_at!, months)
      : switching && kind === "GRATIS_TRAJNO" ? null : calendarDay(field("end"));
    const range = span(switching ? kind : row.vrsta, start, end);
    if (end && end < day) fail("Izaberite današnji ili kasniji datum.");
    if (old.stavke.some(r => r.id !== row.id && r.usluga === row.usluga && r.firma_id === row.firma_id &&
        (!end || r.pocinje_at <= end) && (!r.istice_at || r.istice_at >= start))) fail("Period se preklapa sa drugom stavkom.");
    const data = { ...scope, ...itemCopy(row), ...range, pretplata_id: old.id, created_by };
    const due = Object.hasOwn(extraNames, row.usluga)
      ? euroCents(seatAmount(cents(row.ugovorena_cijena.toFixed(2)), row.kvota, range.vrsta))
      : paid(range.vrsta, row.ugovorena_cijena);
    return decide([title, "Prethodno · " + rangeText(row.pocinje_at, row.istice_at),
      "Novo · " + rangeText(start, end) + " · " + kinds[range.vrsta] + " · Za naplatu " + due,
      "Dodatak se koristi samo uz aktivnu pretplatu agencije."], data, async () => {
      if (lapsed || switching) await saveItem(lapsed ? undefined : row, data);
      else await db.agencijaPretplataStavka.update({ where: itemWhere, data: { istice_at: end, updated_by } });
    });
  }
  if (op === "seats") {
    if (expired) fail("Za istekli period prvo obnovite pretplatu.");
    const start = old.pocinje_at > day ? old.pocinje_at : day;
    const changes: { prior?: AgencijaPretplataStavka; data: Prisma.AgencijaPretplataStavkaUncheckedCreateInput }[] = [];
    const lines = [];
    for (const code of automations) {
      if (!form.has(code)) continue;
      const terms = seatTerms(old, code, start);
      const qty = limitInput(field(code));
      if (!terms?.editable || qty === null || field(code + "_previous") !== (terms.prior?.id ?? "")) {
        throw new CatalogError(changed);
      }
      const { prior, source, end, kind, price, quantity, service } = terms;
      if (qty === quantity) continue;
      if (terms.unlimitedBase && qty > (quantity ?? 0)) fail("Osnovna kvota je već neograničena.");
      if (kind === "PROBNA" && old.vrsta !== "PROBNA") fail("Probne stavke važe samo uz probnu pretplatu.");
      const unit = cents(price.toFixed(2));
      const total = seatAmount(unit, qty, kind);
      const data = {
        ...scope, ...span(kind, start, end), pretplata_id: old.id, usluga: service, kvota: qty,
        ukljucena: qty > 0, period: source.period, cijene_sa_pdv: source.cijene_sa_pdv,
        redovna_cijena: source.redovna_cijena, ugovorena_cijena: price, napomena: prior?.napomena, created_by
      };
      changes.push({ prior, data });
      lines.push(serviceNames[service] + " · " + quantity + " → " + qty + " · " + kinds[kind] + " · " + rangeText(start, end),
        periodLabels[data.period] + " · " + qty + " × " + euroCents(unit) + " · Za naplatu " + euroCents(total) +
        (data.cijene_sa_pdv ? " sa PDV-om" : " bez PDV-a"));
    }
    if (!changes.length) fail("Promijenite broj dodatnih mjesta.");
    return decide(lines, changes.map(c => c.data), async () => {
      for (const { prior, data } of changes) await saveItem(prior, data);
    });
  }
  if (op === "item") {
    const range = dates();
    if (kind === "PROBNA" && old.vrsta !== "PROBNA") fail("Probne stavke važe samo uz probnu pretplatu.");
    if (range.pocinje_at < old.pocinje_at || (old.istice_at && range.pocinje_at > old.istice_at)) {
      fail("Početak stavke mora biti unutar pretplate.");
    }
    const usluga = field("service");
    if (!Object.hasOwn(serviceNames, usluga)) fail("Nepoznata stavka.");
    const firma_id = field("firm") || null;
    const firm = firma_id ? await db.firma.findFirst({
      where: { ...currentScope(agency, day), id: firma_id }, select: { naziv: true }
    }) : null;
    if (firma_id && !firm) fail("Firma nije dostupna u ovoj agenciji.");
    if (firma_id && Object.hasOwn(extraNames, usluga)) fail("Dodatna mjesta se odobravaju agenciji. Za pojedinačnu firmu odaberite osnovnu uslugu.");
    const rows = old.stavke.filter(row => row.firma_id === firma_id && row.usluga === usluga);
    const prior = rows.find(row => row.pocinje_at <= range.pocinje_at && (!row.istice_at || row.istice_at >= range.pocinje_at));
    if (rows.some(row => row.pocinje_at > range.pocinje_at && (!range.istice_at || row.pocinje_at <= range.istice_at))) {
      fail("Stavka se preklapa sa budućim periodom.");
    }
    const ukljucena = form.has("enabled");
    const data = {
      ...scope, ...range, pretplata_id: old.id, firma_id, usluga, ukljucena, period: period(),
      kvota: !ukljucena ? 0 : firma_id && isAutomation(usluga) ? 1 : limitInput(field("quota")), redovna_cijena: amount("regular"),
      ugovorena_cijena: amount("price"), cijene_sa_pdv: form.has("vat"), napomena: note, created_by,
      samo_pregled: prior?.samo_pregled ?? false, status: prior?.status ?? "AKTIVNA"
    };
    const extra = Object.hasOwn(extraNames, usluga);
    const line = extra ? euroCents(seatAmount(cents(data.ugovorena_cijena.toFixed(2)), data.kvota, kind))
      : ukljucena ? paid(kind, data.ugovorena_cijena) : "0,00 €";
    return decide([serviceNames[usluga] + " · " + (firm?.naziv ?? "Cijela agencija"),
      "Prethodno · " + (prior ? rangeText(prior.pocinje_at, prior.istice_at) : "Nema posebne stavke"),
      "Novo · " + rangeText(range.pocinje_at, range.istice_at) + " · " + kinds[kind],
      (ukljucena ? "Uključeno · Kvota " + limit(data.kvota) : "Isključeno") + " · " + periodLabels[data.period],
      "Redovna " + euros(data.redovna_cijena) + " · Ugovorena " + euros(data.ugovorena_cijena) +
      (extra ? data.kvota === null ? " paušalno" : " × " + data.kvota : "") +
      " · Za naplatu " + line +
      (data.cijene_sa_pdv ? " sa PDV-om" : " bez PDV-a")], data, () => saveItem(prior, data));
  }

  const renewed = { zadnja_obnova_at: new Date(), obnovio_korisnik_id: actor };
  const months = op === "year" ? 12 : op === "month" ? 1 : 0;
  const extraDays = op === "trialDays" ? Number(field("days")) : 0;
  if (op === "trialDays" && (old.vrsta !== "PROBNA" || ![7, 15, 30].includes(extraDays))) fail("Provjerite produženje probe.");
  const renewal = months > 0 || extraDays > 0;
  if (!renewal && op !== "date" && op !== "switch") fail("Nepoznata radnja.");
  if (op === "switch" && kind === "PROBNA") fail("Za probni rad koristite novu dodjelu.");
  if (old.vrsta === "PROBNA" && op === "switch") fail("Nakon probe izaberite paket i potvrdite nove uslove.");
  if (!old.istice_at && op !== "switch") fail("Trajni GRATIS nema datum isteka.");
  const start = expired ? day : old.pocinje_at;
  const newEnd = renewal
    ? extraDays ? shiftDays(expired ? shiftDays(day, -1) : old.istice_at!, extraDays)
      : expired ? initialEnd(day, months) : extendEnd(old.istice_at!, months)
    : null;
  const range = op === "switch" ? dates() : span(old.vrsta, start, newEnd ?? calendarDay(field("end")));
  if (range.pocinje_at < old.pocinje_at) fail("Provjerite početak perioda.");
  if (range.istice_at && range.istice_at < shiftDays(day, -1)) fail("Najraniji završetak je juče.");
  const successor = await db.agencijaPretplata.findFirst({
    where: { ...scope, status: { not: "PONISTENA" }, pocinje_at: { gt: old.pocinje_at } }, orderBy: { pocinje_at: "asc" }
  });
  if (successor && (!range.istice_at || range.istice_at >= successor.pocinje_at)) fail("Postoji naredni ugovoreni period.");
  const summary = [...info(range), old.paket + " · " + kinds[range.vrsta] + " · Za naplatu " + paid(range.vrsta, old.ugovorena_cijena)];
  if (op !== "switch" && !expired) {
    const data = { istice_at: range.istice_at, updated_by, napomena: changedNote };
    return decide(summary, data, async () => {
      await db.agencijaPretplata.update({ where, data: { ...data, ...(renewal ? renewed : {}) } });
      for (const row of old.stavke) {
        const itemWhere = { ...scope, id: row.id, pretplata_id: old.id };
        if (range.istice_at && row.pocinje_at > range.istice_at) fail("Stavka počinje nakon novog isteka. Provjerite period.");
        if (row.prati_pretplatu) {
          await db.agencijaPretplataStavka.update({ where: itemWhere, data: { istice_at: range.istice_at, updated_by } });
        }
      }
    });
  }

  const terms = {
    ...scope, ...range, paket_id: old.paket_id, paket: old.paket, period: old.period,
    redovna_cijena: old.redovna_cijena, ugovorena_cijena: old.ugovorena_cijena, cijene_sa_pdv: old.cijene_sa_pdv,
    max_firmi: old.max_firmi, max_korisnika: old.max_korisnika, status: old.status === "ISTEKLA" ? "AKTIVNA" : old.status,
    samo_pregled: old.samo_pregled, napomena: changedNote, created_by
  };
  const items = old.stavke.flatMap(row => {
    const follows = row.prati_pretplatu;
    if (!follows && row.istice_at && row.istice_at < range.pocinje_at) return [];
    if (row.pocinje_at > range.pocinje_at) fail("Postoji buduća stavka. Provjerite datum promjene.");
    const dates = follows ? range : span(row.vrsta, range.pocinje_at, row.istice_at);
    return [{ ...scope, ...itemCopy(row), ...dates, pretplata_id: "", created_by }];
  });
  return decide(summary, [terms, items], async () => {
    await replaceContract(db, old, { ...terms, ...(renewal ? renewed : {}) }, items);
  });
}

async function replaceContract(
  db: Db, old: CatalogContract | null, terms: Prisma.AgencijaPretplataUncheckedCreateInput,
  items: Prisma.AgencijaPretplataStavkaCreateManyInput[]
) {
  const start = new Date(terms.pocinje_at);
  const actor = terms.created_by!;
  if (old) {
    if (start < old.pocinje_at) fail("Novi period ne može početi prije prethodnog.");
    for (const row of old.stavke) {
      if (row.istice_at && row.istice_at < start) continue;
      if (row.pocinje_at > start) fail("Ugovor ima buduću stavku. Provjerite datum zamjene.");
      await db.agencijaPretplataStavka.update({
        where: { id: row.id, agencija_id: old.agencija_id, pretplata_id: old.id }, data: closeBefore(start, row, actor)
      });
    }
    if (!old.istice_at || old.istice_at >= start) {
      await db.agencijaPretplata.update({
        where: { id: old.id, agencija_id: old.agencija_id }, data: closeBefore(start, old, actor)
      });
    }
  }
  const contract = await db.agencijaPretplata.create({ data: terms });
  await db.agencijaPretplataStavka.createMany({ data: items.map(item => ({ ...item, pretplata_id: contract.id })) });
}
