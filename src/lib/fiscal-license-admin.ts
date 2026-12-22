import "server-only";
import { createHash } from "node:crypto";
import { Prisma, type PeriodPretplate, type VrstaPretplate } from "@prisma/client";
import { CatalogError, moneyInput, euros } from "./subscription-catalog";
import { podgoricaBusinessDate } from "./subscription-policy";
import { calendarDay, extendEnd, initialEnd, kinds, periodLabels, rangeText, type DecisionState } from "./agency-subscription-policy";
import { closeBefore } from "./agency-subscription";

type Db = Prisma.TransactionClient;
const changed = "Licenca je promijenjena. Osvježite prikaz i pokušajte ponovo.";

export async function protectedCompanies(db: Db, agency: string, day = podgoricaBusinessDate()) {
  const where = {
    agencija_id: agency, status: { not: "PONISTENA" },
    OR: [{ istice_at: null }, { istice_at: { gte: day } }]
  };
  const [office, pos] = await Promise.all([
    db.firmaOfficeLicenca.findMany({ where, select: { firma_id: true } }),
    db.posLicenca.findMany({ where, select: { firma_id: true } })
  ]);
  return new Set([...office, ...pos].map(l => l.firma_id));
}

export async function fiscalLicenseDecision(
  db: Db, actor: string, agency: string, form: FormData, confirmation?: string
): Promise<DecisionState> {
  const get = (key: string) => String(form.get(key) ?? "").trim();
  const day = podgoricaBusinessDate();
  const firmId = get("firm");
  const scope = { agencija_id: agency, firma_id: firmId };
  // Serialize activation with administrative deactivation and register remapping.
  await db.$queryRaw`SELECT id FROM agencije WHERE id=${agency}::uuid FOR UPDATE`;
  await db.$queryRaw`SELECT id FROM firme WHERE id=${firmId}::uuid AND agencija_id=${agency}::uuid FOR UPDATE`;
  const firm = await db.firma.findFirst({
    where: { id: firmId, agencija_id: agency, is_deleted: false, agencija: { aktivan: true, is_deleted: false } },
    select: { naziv: true, agencija: { select: { naziv: true, is_fiscal_direct_container: true } } }
  });
  if (!firm) throw new CatalogError("Firma ili agencija nije dostupna.");
  const pos = get("channel") === "POS";
  const register = pos ? await db.posRegister.findFirst({
    where: { ...scope, id: get("register"), is_deleted: false },
    select: { id: true, naziv: true, sifra: true, fiscal_business_unit_id: true, updated_at: true }
  }) : null;
  if (pos ? !register : get("channel") !== "OFFICE" || !!get("register")) throw new CatalogError("Provjerite uslugu i kasu.");
  const where = { ...scope, status: { not: "PONISTENA" } };
  const rows = register
    ? await db.posLicenca.findMany({ where: { ...where, pos_register_id: register.id } })
    : await db.firmaOfficeLicenca.findMany({ where });
  const old = rows.find(row => row.id === get("license"));
  if (get("license") && (!old || old.updated_at.toISOString() !== get("version"))) throw new CatalogError(changed);
  const action = get("action");
  const note = get("note") || null;
  if (note && note.length > 1000) throw new CatalogError("Napomena može imati do 1.000 znakova.");
  const summary = [firm.naziv + " · " + (register ? "POS · " + register.sifra + " / " + register.naziv : "OFFICE")];
  if (old) summary.push("Prethodno · " + rangeText(old.pocinje_at, old.istice_at) + " · " + kinds[old.vrsta] +
    " · " + euros(old.ugovorena_cijena) + " · " + (old.platilac === "FIRMA" ? "Firma" : "Agencija"));
  const preview = async (data: unknown, write: () => Promise<void>) => {
    if (note) summary.push("Napomena · " + note);
    const token = createHash("sha256").update(JSON.stringify([
      actor, scope, day, register, old?.id, old?.updated_at, action, data, summary
    ])).digest("hex");
    if (!confirmation) return { token, summary };
    if (token !== confirmation) throw new CatalogError(changed);
    await write();
    return { saved: true };
  };
  if (action === "review") {
    if (!old || (old.istice_at && old.istice_at < day)) throw new CatalogError(changed);
    const data = { samo_pregled: !old.samo_pregled, updated_by: actor, napomena: note ?? old.napomena };
    summary.push(data.samo_pregled ? "Uključi samo pregled" : "Ukloni ručno ograničenje");
    return preview(data, async () => {
      const query = { where: { id: old.id, ...scope }, data };
      if (register) await db.posLicenca.update(query);
      else await db.firmaOfficeLicenca.update(query);
    });
  }
  const months = action === "month" ? 1 : action === "year" ? 12 : 0;
  const changeEnd = action === "date";
  const changeKind = action === "switch";
  if (!months && !changeEnd && !changeKind && action !== "save") throw new CatalogError("Nepoznata radnja.");
  if (changeKind && !old) throw new CatalogError(changed);
  if ((months || changeEnd) && !old?.istice_at) throw new CatalogError("Licenca nema rok za produženje.");
  const renewing = months || changeEnd || changeKind ? old : null;
  if (renewing?.platilac === "AGENCIJA" && renewing.platilac_agencija_id !== agency) {
    throw new CatalogError("Firma je prenesena. Otvorite promjenu uslova i potvrdite platioca novog perioda.");
  }
  const vrsta = !changeKind && renewing ? renewing.vrsta : get("kind") as VrstaPretplate;
  const period = renewing?.period ?? get("period") as PeriodPretplate;
  const platilac = renewing?.platilac ?? get("payer");
  if (!Object.hasOwn(kinds, vrsta) || vrsta === "PROBNA" || !Object.hasOwn(periodLabels, period)) {
    throw new CatalogError("Izaberite važeću vrstu i period. Fiskalne licence nemaju probni rad.");
  }
  if (platilac !== "FIRMA" && (platilac !== "AGENCIJA" || firm.agencija.is_fiscal_direct_container)) {
    throw new CatalogError("Direktnom klijentu platilac je firma.");
  }
  const extend = !changeKind && renewing && renewing.istice_at! >= day;
  const start = renewing ? extend || renewing.pocinje_at > day ? renewing.pocinje_at : day : calendarDay(get("start"));
  const end = renewing && months ? extend ? extendEnd(renewing.istice_at!, months) : initialEnd(day, months)
    : vrsta === "GRATIS_TRAJNO" ? null : calendarDay(get("end"));
  if ((changeEnd && end && end < day) || (!extend && start < day) || (end && end < start) || (old && start < old.pocinje_at)) {
    throw new CatalogError("Provjerite početak i posljednji dan licence.");
  }
  if (rows.some(r => r.id !== old?.id && (!end || r.pocinje_at <= end) && (!r.istice_at || r.istice_at >= start))) {
    throw new CatalogError("Period se preklapa sa drugom licencom iste usluge.");
  }
  const amount = renewing?.ugovorena_cijena ?? new Prisma.Decimal(moneyInput(get("price")));
  const regular = renewing?.redovna_cijena ?? new Prisma.Decimal(moneyInput(get("regular")));
  const data = {
    ...scope, vrsta, period, platilac: platilac === "FIRMA" ? "FIRMA" as const : "AGENCIJA" as const,
    platilac_agencija_id: platilac === "AGENCIJA" ? agency : null,
    pocinje_at: start, istice_at: end, redovna_cijena: regular, ugovorena_cijena: amount,
    cijene_sa_pdv: renewing?.cijene_sa_pdv ?? form.has("vat"), samo_pregled: old?.samo_pregled ?? false,
    napomena: note ?? old?.napomena ?? null, created_by: actor
  };
  summary.push("Novo · " + rangeText(start, end) + " · " + kinds[vrsta],
    "Platilac · " + (platilac === "FIRMA" ? firm.naziv : firm.agencija.naziv) + " · " + periodLabels[period],
    "Redovna " + euros(regular) + " · Ugovorena " + euros(amount) + " · Za naplatu " +
    (vrsta === "REDOVNA" ? euros(amount) : "0,00 €") + (data.cijene_sa_pdv ? " sa PDV-om" : " bez PDV-a"));
  if (data.samo_pregled) summary.push("Ručno ograničenje ostaje uključeno.");
  return preview(data, async () => {
    if (old && (!old.istice_at || old.istice_at >= start)) {
      const query = { where: { id: old.id, ...scope }, data: extend
        ? { istice_at: end, updated_by: actor } : closeBefore(start, old, actor) };
      if (register) await db.posLicenca.update(query);
      else await db.firmaOfficeLicenca.update(query);
      if (extend) return;
    }
    if (register) await db.posLicenca.create({ data: {
      ...data, pos_register_id: register.id, fiscal_business_unit_id: register.fiscal_business_unit_id
    } });
    else await db.firmaOfficeLicenca.create({ data });
  });
}
