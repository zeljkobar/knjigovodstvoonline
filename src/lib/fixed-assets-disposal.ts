import "server-only";
import { Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { auditLogInTransaction } from "./audit";
import { activeScheme } from "./posting-schemes";
import { postingAccount } from "./chart-period";
import { journalTypeScope } from "./journal-type-scope";
import { formatJournalCode } from "./journals";
import { isTapeBook } from "./kif-pazar";
import { assetDay, buildAssetBatch, type AssetBatchScope, type AssetBatchSnapshot } from "./fixed-assets-batches";
import { lockAssetLifecycle } from "./fixed-assets-lifecycle";
import { fixedAssetCentsToDecimal as decimal, fixedAssetDecimalToCents } from "./fixed-assets";
import type { PostingLineInput } from "./invoice-book-posting";

type Tx = Prisma.TransactionClient;
type Scope = AssetBatchScope;
type Line = {
  code: string;
  cents: number;
  side: "D" | "P";
  desc: string;
  partner?: string | null;
  unit?: string | null;
};
type Card = {
  id: string;
  label: string;
  gross: number;
  correction: number;
  depreciation: number;
  price: number;
  result: number;
  version: number;
  change?: string;
};
export type Selection = {
  date: Date;
  invoiceId: string | null;
  cards: { id: string; price: number }[];
  revenue: Record<string, number>;
  committee: string;
  reason: string;
};
export type DisposalRecord = {
  cards: Card[];
  lines: Line[];
  original: Line[];
  invoice: string;
  customer: string;
  reason: string;
  committee: string;
  autoBatch?: string;
  hasFile: boolean;
};
type Direct = { journalId: string; lines: (PostingLineInput & { isRevenueLine: boolean })[] };
const json = (data: unknown) => JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue;
const fingerprint = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const cents = (v: Prisma.Decimal) => {
  const n = fixedAssetDecimalToCents(v);
  if (n === null) throw Error("Neispravan iznos.");
  return n;
};
function balance(lines: Line[]) {
  const side = (s: string) => lines.filter((l) => l.side === s).reduce((n, l) => n + l.cents, 0);
  if (
    !lines.length ||
    !lines.every((l) => Number.isSafeInteger(l.cents) && l.cents && Math.abs(l.cents) <= 99999999999999) ||
    !Number.isSafeInteger(side("D")) ||
    side("D") !== side("P")
  )
    throw Error("Neusaglašene stavke isknjiženja.");
}
async function ledger(
  tx: Tx,
  scope: Scope,
  user: string,
  date: Date,
  year: number,
  typeCode: string,
  source: string,
  id: string,
  description: string,
  lines: Line[],
) {
  balance(lines);
  const types = await tx.vrstaNaloga.findMany({
    where: { ...journalTypeScope(scope.agencija_id, scope.firma_id), sifra: typeCode, aktivan: true },
  });
  if (types.length !== 1) throw Error("Provjerite vrstu naloga " + typeCode + ".");
  const type = types[0];
  await tx.$queryRaw(Prisma.sql`SELECT id FROM vrste_naloga WHERE id=${type.id}::uuid FOR UPDATE`);
  const last = await tx.nalog.findFirst({
    where: { firma_id: scope.firma_id, poslovna_godina_id: scope.poslovna_godina_id, vrsta_naloga_id: type.id },
    orderBy: { broj: "desc" },
  });
  const number = (last?.broj ?? 0) + 1;
  const rows = [];
  for (const line of lines) {
    const account = await postingAccount(tx, scope.firma_id, line.code, date);
    if (!account || (account.analitika_obavezna && !line.partner) || (account.koristi_radnu_jedinicu && !line.unit))
      throw Error("Provjerite konto " + line.code + " i obaveznu analitiku.");
    rows.push({
      konto_id: account.id,
      redni_broj: rows.length + 1,
      komitent_id: line.partner,
      poslovna_jedinica_id: line.unit,
      duguje: line.side === "D" ? decimal(line.cents) : "0",
      potrazuje: line.side === "P" ? decimal(line.cents) : "0",
      opis: line.desc,
      datum_dokumenta: date,
      created_by: user,
      updated_by: user,
    });
  }
  return tx.nalog.create({
    data: {
      ...scope,
      vrsta_naloga_id: type.id,
      broj: number,
      sifra: formatJournalCode(type.prefiks, year, number),
      datum: date,
      datum_knjizenja: date,
      status: "POSTED",
      opis: description,
      source_type: source,
      source_module: "OSNOVNA_SREDSTVA",
      izvorni_dokument_id: id,
      kreirao_korisnik_id: user,
      created_by: user,
      updated_by: user,
      proknjizen_at: new Date(),
      proknjizen_by: user,
      stavke: { create: rows },
    },
  });
}

// Revenue must come from this invoice's own rows, even in an already posted monthly SEP journal.
async function source(tx: Tx, scope: Scope, s: Selection, plan: number) {
  if (!s.invoiceId) return null;
  const entry = await tx.kifEntry.findFirst({
    where: {
      ...scope,
      id: s.invoiceId,
      is_deleted: false,
      entry_kind: "INVOICE",
      posting_mode: "KIF_RULES",
      kif_book: { ...scope, is_deleted: false },
    },
    include: {
      kif_book: { include: { racun_vrsta: true } },
      kupac: { select: { naziv: true } },
      os_isknjizenja: { where: { ...scope }, select: { ponisteno_at: true, direktno: true, snapshot: true } },
    },
  });
  if (
    !entry?.kif_book ||
    isTapeBook(entry.kif_book.racun_vrsta) ||
    +entry.invoice_date !== +s.date ||
    entry.currency !== "EUR" ||
    cents(entry.total_base) <= 0 ||
    cents(entry.total_base) + cents(entry.total_output_vat) !== cents(entry.total_gross) ||
    entry.source_type === "POS_KIF_BATCH" ||
    (entry.source_type === "OUTGOING_INVOICE" && (!entry.sep_automation || !entry.journal_id))
  )
    throw Error("Izaberite redovnu KIF fakturu sa ispravnim datumom i osnovicom.");
  if (entry.os_isknjizenja.some((d) => !d.ponisteno_at))
    throw Error("Faktura je već povezana. Sve kartice rasporedite u jednom koraku.");
  if (entry.source_type === "FIXED_ASSET_SALE" && !s.cards.some((a) => a.id === entry.source_id))
    throw Error("Uključite sredstvo sa kojeg je pripremljena faktura.");
  const total = cents(entry.total_base);
  const sum = s.cards.reduce((n, a) => n + a.price, 0);
  if (!Number.isSafeInteger(sum) || sum > total) throw Error("Zbir cijena prelazi osnovicu fakture.");
  const original: Line[] = [];
  if (entry.journal_id) {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM nalozi WHERE id=${entry.journal_id}::uuid FOR UPDATE`);
    const j = await tx.nalog.findFirst({
      where: {
        ...scope,
        id: entry.journal_id,
        is_deleted: false,
        status: "POSTED",
        source_type: "KIF",
        izvorni_dokument_id: entry.kif_book_id,
      },
      include: {
        stavke: { where: { kif_entry_id: entry.id }, orderBy: { redni_broj: "asc" }, include: { firma_konto: true } },
      },
    });
    if (!j || entry.posting_status !== "POSTED" || !j.stavke.length)
      throw Error("Potrebna je nedvosmislena veza računa sa proknjiženim KIF nalogom.");
    const periods = await tx.$queryRaw<{ status: string }[]>(
      Prisma.sql`SELECT status FROM pdv_periodi WHERE firma_id=${scope.firma_id}::uuid AND datum_od<=${j.datum} AND datum_do>=${j.datum} FOR UPDATE`,
    );
    if (periods.some((p) => p.status === "LOCKED")) throw Error("Period KIF naloga je zaključan.");
    const previous = entry.os_isknjizenja.find((d) => d.direktno);
    if (previous) original.push(...(previous.snapshot as unknown as DisposalRecord).original);
    let buyer = 0,
      vat = 0;
    for (const l of j.stavke) {
      const k = l.firma_konto,
        d = cents(l.duguje),
        p = cents(l.potrazuje);
      if (k.firma_id !== scope.firma_id || k.plan_id !== plan) throw Error("Provjerite plan izvornog naloga.");
      if (k.sifra.startsWith("20") && l.komitent_id === entry.kupac_id) buyer += d - p;
      else if (k.sifra.startsWith("47")) vat += p - d;
      else if (!previous) {
        if (!k.sifra.startsWith("6") || d || p <= 0) throw Error("Stavke prihoda izvornog računa nijesu jednoznačne.");
        original.push({
          code: k.sifra,
          cents: p,
          side: "P",
          desc: "Prihod " + entry.customer_invoice_number,
          partner: l.komitent_id,
          unit: l.poslovna_jedinica_id,
        });
      }
    }
    if (
      buyer !== cents(entry.total_gross) ||
      vat !== cents(entry.total_output_vat) ||
      original.reduce((n, l) => n + l.cents, 0) !== total
    )
      throw Error("Kupac, osnovica ili PDV nijesu usaglašeni sa stavkama KIF naloga.");
  } else if (entry.posting_status !== "UNPOSTED") throw Error("Provjerite status KIF računa.");
  return { entry, original, total, sum };
}

function splitRevenue(original: Line[], sum: number, amounts: Record<string, number>) {
  const used: Line[] = [],
    rest: Line[] = [];
  const byCode = new Map<string, number>();
  for (const l of original) byCode.set(l.code, (byCode.get(l.code) ?? 0) + l.cents);
  const full = original.reduce((n, l) => n + l.cents, 0) === sum;
  if (
    !full &&
    byCode.size > 1 &&
    (Object.keys(amounts).some((k) => !byCode.has(k)) || Object.values(amounts).reduce((a, b) => a + b, 0) !== sum)
  )
    throw Error("Na mješovitoj fakturi rasporedite tačan iznos sredstava po kontima prihoda.");
  for (const [k, max] of byCode) {
    const part = full ? max : byCode.size === 1 ? sum : (amounts[k] ?? 0);
    if (!Number.isSafeInteger(part) || part < 0 || part > max)
      throw Error("Iznos je veći od prihoda na kontu " + k + ".");
    byCode.set(k, part);
  }
  for (const l of original) {
    const part = Math.min(l.cents, byCode.get(l.code)!);
    byCode.set(l.code, byCode.get(l.code)! - part);
    if (part) used.push({ ...l, cents: -part, desc: "Storno · " + l.desc });
    if (part < l.cents) rest.push({ ...l, cents: l.cents - part });
  }
  return { used, rest };
}

type Batch = Awaited<ReturnType<typeof buildAssetBatch>>;
async function automaticAm(
  tx: Tx,
  scope: Scope,
  user: string,
  year: number,
  docId: string,
  to: Date,
  batches: Batch[],
) {
  if (!batches.length) return;
  const coverage = batches.flatMap((b) => b.snapshot.coverage),
    lines = batches.flatMap((b) => b.snapshot.lines);
  const totalCents = lines.reduce((n, l) => n + l.amountCents, 0);
  const snapshot: AssetBatchSnapshot = {
    schema_version: 1,
    coverage,
    lines,
    totalCents,
    excluded: [],
    postingErrors: [],
    debitOverride: null,
    creditOverride: null,
  };
  const from = new Date(coverage.map((c) => c.from).sort()[0]);
  const id = randomUUID();
  const postings: Line[] = [];
  for (const l of lines.filter((l) => l.amountCents)) {
    for (const side of ["D", "P"] as const) {
      const code = (side === "D" ? l.debitLabel : l.creditLabel).split(" · ")[0];
      postings.push({
        code,
        side,
        cents: l.amountCents,
        desc: "Amortizacija · " + l.name,
        partner: l.partner,
        unit: l.unit,
      });
    }
  }
  const j = totalCents
    ? await ledger(
        tx,
        scope,
        user,
        to,
        year,
        "DEPRECIATION",
        "DEPRECIATION",
        id,
        "Amortizacija prije isknjiženja",
        postings,
      )
    : null;
  const batch = await tx.osObracun.create({
    data: {
      id,
      ...scope,
      period_od: from,
      period_do: to,
      obuhvat: docId,
      status: "POSTED",
      ukupna_amortizacija: decimal(totalCents),
      nalog_id: j?.id,
      bez_naloga_razlog: j ? null : "ZERO_AMOUNT",
      ulazni_hash: fingerprint(batches.map((b) => b.hash)),
      snapshot: json(snapshot),
      created_by: user,
      updated_by: user,
      proknjizen_by: user,
      proknjizen_at: new Date(),
    },
  });
  if (lines.length)
    await tx.osObracunStavka.createMany({
      data: lines.map((l) => ({
        ...scope,
        obracun_id: id,
        sredstvo_id: l.assetId,
        period_od: new Date(l.segmentStart),
        period_do: assetDay(new Date(l.segmentEnd), -1),
        iznos: decimal(l.amountCents),
        snapshot: json(l),
      })),
    });
  await tx.osObracunPokrice.createMany({
    data: coverage.map((c) => ({
      ...scope,
      obracun_id: id,
      sredstvo_id: c.assetId,
      period_od: new Date(c.from),
      period_do: new Date(c.to),
    })),
  });
  await auditLogInTransaction(tx, {
    korisnikId: user,
    agencijaId: scope.agencija_id,
    firmaId: scope.firma_id,
    modul: "osnovna_sredstva",
    akcija: "depreciation_before_disposal",
    tipEntiteta: "OsObracun",
    entitetId: id,
    novaVrijednost: batch,
  });
  return id;
}

export async function reviewDisposal(tx: Tx, scope: Scope, s: Selection) {
  if (
    !s.cards.length ||
    new Set(s.cards.map((a) => a.id)).size !== s.cards.length ||
    s.cards.some((a) => !Number.isSafeInteger(a.price) || (s.invoiceId ? a.price <= 0 : a.price !== 0))
  )
    throw Error("Unesite cijenu bez PDV-a jednom za svako sredstvo.");
  if (!s.invoiceId && (!s.reason.trim() || !s.committee.trim())) throw Error("Unesite razlog i članove komisije.");
  const scheme = await activeScheme(tx, scope.firma_id, s.date);
  if (!scheme) throw Error("Za ovu prodaju ili rashodovanje prvo aktivirajte šemu knjiženja za period.");
  const inv = await source(tx, scope, s, scheme.plan);
  const cards: Card[] = [],
    assetLines: Line[] = [],
    batches: Batch[] = [];
  let yearNumber = 0;
  for (const item of [...s.cards].sort((a, b) => a.id.localeCompare(b.id))) {
    const { asset: a, year } = await lockAssetLifecycle(tx, scope, item.id, s.date);
    yearNumber = year.godina;
    const name = a.inventarski_broj + " · " + a.naziv;
    if (
      a.status !== "ACTIVE" ||
      !a.datum_raspolozivosti ||
      a.datum_raspolozivosti > s.date ||
      a.parametri.some((p) => p.vazi_od > s.date) ||
      a.promjene.some((c) => c.status === "CONFIRMED" && c.datum > s.date)
    )
      throw Error(name + " nije aktivno na taj datum ili ima kasnije promjene.");
    const pending = a.promjene.find((c) => c.status === "DRAFT" && c.vrsta === "SALE");
    if (pending && (!inv || (pending.snapshot as { kif_entry_id?: string })?.kif_entry_id !== inv.entry.id))
      throw Error(name + " je već vezano za drugi nacrt prodaje.");
    const category =
      a.kategorija_id &&
      (await tx.osKategorija.findFirst({
        where: {
          id: a.kategorija_id,
          firma_id: scope.firma_id,
          agencija_id: scope.agencija_id,
          is_deleted: false,
          aktivna: true,
        },
      }));
    const p = a.parametri[0];
    if (!p || !category) throw Error(name + " · dopunite kategoriju i konta na kartici.");
    const key = "ASSET." + category.sifra + ".";
    const land = a.vrsta_imovine === "LAND";
    const params = await tx.firmaKonto.findMany({
      where: {
        firma_id: scope.firma_id,
        plan_id: scheme.plan,
        aktivan: true,
        override_type: { not: "DEACTIVATED" },
        tip_konta: "analiticko",
        id: { in: [p.konto_sredstva_id, p.konto_ispravke_id].filter((x): x is string => !!x) },
      },
    });
    const asset = params.find((k) => k.id === p.konto_sredstva_id)?.sifra;
    const correction = params.find((k) => k.id === p.konto_ispravke_id)?.sifra;
    if (
      !asset ||
      !asset.startsWith("0") ||
      (!land && (!correction || !correction.startsWith("0") || asset === correction))
    )
      throw Error(name + " · uskladite konta sredstva i ispravke sa aktivnim planom.");
    const changes = a.promjene.filter((c) => c.status === "CONFIRMED");
    const gross = changes.reduce((n, c) => n + cents(c.delta_nabavna_vrijednost), 0);
    const posted = await tx.osObracunStavka.findMany({
      where: {
        firma_id: scope.firma_id,
        agencija_id: scope.agencija_id,
        sredstvo_id: a.id,
        obracun: { status: "POSTED" },
      },
    });
    let acc =
      changes.reduce((n, c) => n + cents(c.delta_ispravka_vrijednosti), 0) +
      posted.reduce((n, r) => n + cents(r.iznos), 0);
    let depreciation = 0;
    if (!land) {
      let next = a.parametri[a.parametri.length - 1].vazi_od;
      const covered = await tx.osObracunPokrice.findMany({
        where: { agencija_id: scope.agencija_id, firma_id: scope.firma_id, sredstvo_id: a.id, aktivno: true },
        orderBy: { period_od: "asc" },
      });
      for (const interval of covered) {
        if (interval.period_do >= s.date || interval.period_od > next)
          throw Error(name + " · provjerite pokriće amortizacije prije prodaje.");
        next = assetDay(interval.period_do, 1);
      }
      if (next < year.datum_od) throw Error(name + " · nedostaje amortizacija prethodne godine.");
      if (next < s.date) {
        const end = assetDay(s.date, -1);
        const periods = await tx.$queryRaw<{ status: string }[]>(
          Prisma.sql`SELECT status FROM pdv_periodi WHERE firma_id=${scope.firma_id}::uuid AND datum_od<=${end} AND datum_do>=${next} FOR UPDATE`,
        );
        if (periods.some((p) => p.status === "LOCKED")) throw Error("Dio perioda amortizacije je zaključan.");
        const batch = await buildAssetBatch(tx, scope, next, end, null, null, a.id);
        if (batch.snapshot.postingErrors.length) throw Error(batch.snapshot.postingErrors.join(" "));
        depreciation = batch.snapshot.totalCents;
        acc += depreciation;
        batches.push(batch);
      }
    }
    if (gross <= 0 || acc < 0 || acc > gross || (land && acc))
      throw Error(name + " · provjerite nabavnu vrijednost i ispravku.");
    const result = item.price - (gross - acc);
    cards.push({
      id: a.id,
      label: name,
      gross,
      correction: acc,
      price: item.price,
      result,
      depreciation,
      version: a.verzija,
      change: pending?.id,
    });
    if (acc) assetLines.push({ code: correction!, side: "D", cents: acc, desc: name });
    assetLines.push({ code: asset, side: "P", cents: gross, desc: name });
    if (result) {
      const field = !inv ? "disposal" : result > 0 ? "gain" : "loss";
      const fallback = field === "gain" ? "6700" : field === "disposal" ? "5709" : "5700";
      const code = scheme.get(key + field) || fallback;
      if (!code.startsWith(result > 0 ? "67" : "57")) throw Error("Provjerite šemu rezultata isknjiženja.");
      assetLines.push({ code, side: result > 0 ? "P" : "D", cents: Math.abs(result), desc: name });
    }
  }
  const original = inv?.original ?? [];
  const reversal = inv?.entry.journal_id ? splitRevenue(original, inv.sum, s.revenue).used : [];
  const record: DisposalRecord = {
    cards,
    original,
    lines: [...reversal, ...assetLines],
    invoice: inv?.entry.customer_invoice_number ?? "",
    customer: inv?.entry.kupac.naziv ?? "",
    reason: s.reason,
    committee: s.committee,
    hasFile: false,
  };
  const revision = fingerprint([
    scope.agencija_id,
    scope.firma_id,
    scope.poslovna_godina_id,
    s.invoiceId,
    s.date,
    s.cards.map((c) => [c.id, c.price]),
    Object.entries(s.revenue).sort(),
    s.committee,
    s.reason,
    scheme.revision,
    inv?.entry.updated_at,
    inv?.entry.journal_id,
    record,
    batches.map((b) => b.hash),
  ]);
  return { revision, record, batches, scheme, yearNumber, inv };
}

export async function saveDisposal(
  tx: Tx,
  scope: Scope,
  user: string,
  s: Selection,
  revision: string,
  attachment: Uint8Array<ArrayBuffer> | null,
  direct?: Direct,
) {
  const { record, batches, scheme, yearNumber, inv, revision: current } = await reviewDisposal(tx, scope, s);
  if (!revision || current !== revision) throw Error("Podaci su izmijenjeni. Ponovite pregled prije knjiženja.");
  const id = randomUUID();
  let directLines: PostingLineInput[] = [];
  if (inv && !inv.entry.journal_id) {
    if (!direct) throw Error("Prvo pripremite direktno knjiženje KIF-a.");
    record.original = direct.lines
      .filter((l) => l.isRevenueLine)
      .map((l) => {
        if (l.direction !== "P" || !l.accountCode.startsWith("6") || l.amountCents <= 0)
          throw Error("Provjerite šemu prihoda.");
        return {
          code: l.accountCode,
          side: "P",
          cents: l.amountCents,
          partner: l.partnerId,
          unit: l.businessUnitId,
          desc: "Prihod " + record.invoice,
        };
      });
    if (record.original.reduce((n, l) => n + l.cents, 0) !== inv.total) throw Error("Osnovica i KIF se ne slažu.");
    const { used, rest } = splitRevenue(record.original, inv.sum, s.revenue);
    const unchanged = direct.lines.filter((l) => !l.isRevenueLine);
    directLines = [
      ...unchanged,
      ...[...rest, ...record.lines].map((l) => ({
        accountCode: l.code,
        direction: l.side,
        amountCents: l.cents,
        partnerId: l.partner ?? null,
        businessUnitId: l.unit ?? null,
        documentNumber: record.invoice,
        documentDate: s.date,
        dueDate: inv.entry.due_date,
        description: l.desc,
      })),
    ];
    // The compensating journal can restore the original KIF revenue even after direct posting.
    record.lines.unshift(...used);
  } else if (direct) throw Error("Račun je već knjižen.");
  balance(record.lines);
  record.hasFile = !!attachment;
  record.autoBatch = await automaticAm(tx, scope, user, yearNumber, id, assetDay(s.date, -1), batches);
  const journalId =
    direct?.journalId ??
    (
      await ledger(
        tx,
        scope,
        user,
        s.date,
        yearNumber,
        scheme.get("ASSET.kind"),
        "FIXED_ASSET_DISPOSAL",
        id,
        inv ? "Prodaja osnovnih sredstava · " + record.invoice : "Rashodovanje osnovnih sredstava",
        record.lines,
      )
    ).id;
  await tx.osIsknjizenje.create({
    data: {
      id,
      ...scope,
      datum: s.date,
      direktno: !!direct,
      kif_entry_id: s.invoiceId,
      nalog_id: journalId,
      created_by: user,
      snapshot: json(record),
      prilog: attachment,
    },
  });
  for (const card of record.cards) {
    const data = {
      ...scope,
      isknjizenje_id: id,
      sredstvo_id: card.id,
      datum: s.date,
      vrsta: inv ? "SALE" : "WRITE_OFF",
      status: "CONFIRMED",
      razlog: inv ? "Prodaja · " + record.invoice : s.reason,
      delta_nabavna_vrijednost: decimal(-card.gross),
      delta_ispravka_vrijednosti: decimal(-card.correction),
      izvorni_nalog_id: inv?.entry.journal_id ?? journalId,
      snapshot: json({
        kif_entry_id: s.invoiceId,
        sale_price_cents: String(card.price),
        disposal_journal_id: journalId,
      }),
      updated_by: user,
    };
    if (card.change) await tx.osPromjena.update({ where: { id: card.change }, data });
    else await tx.osPromjena.create({ data: { ...data, created_by: user } });
    const change = await tx.osnovnoSredstvo.updateMany({
      where: {
        id: card.id,
        firma_id: scope.firma_id,
        agencija_id: scope.agencija_id,
        status: "ACTIVE",
        verzija: card.version,
        is_deleted: false,
      },
      data: { status: "DISPOSED", datum_isknjizenja: s.date, verzija: { increment: 1 }, updated_by: user },
    });
    if (change.count !== 1) throw Error("Sredstvo je već promijenjeno.");
  }
  await auditLogInTransaction(tx, {
    korisnikId: user,
    agencijaId: scope.agencija_id,
    firmaId: scope.firma_id,
    modul: "osnovna_sredstva",
    akcija: inv ? "dispose_sale" : "dispose_write_off",
    tipEntiteta: "OsIsknjizenje",
    entitetId: id,
    novaVrijednost: { record, journalId, kif: s.invoiceId },
  });
  return { id, directLines };
}

export async function undoDisposal(tx: Tx, scope: Scope, user: string, id: string, reason: string) {
  if (!reason.trim()) throw Error("Unesite razlog poništavanja.");
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM firme WHERE id=${scope.firma_id}::uuid AND agencija_id=${scope.agencija_id}::uuid FOR UPDATE`,
  );
  const doc = await tx.osIsknjizenje.findFirst({
    where: { ...scope, id, ponisteno_at: null },
    include: { nalog: true, promjene: true },
  });
  if (!doc || doc.nalog.is_deleted || doc.nalog.status !== "POSTED") throw Error("Nema aktivnog isknjiženja.");
  const record = doc.snapshot as unknown as DisposalRecord;
  const scheme = await activeScheme(tx, scope.firma_id, doc.datum);
  if (!scheme || record.cards.length !== doc.promjene.length) throw Error("Provjerite šemu ili povezane kartice.");
  let yearNumber = 0;
  for (const card of record.cards) {
    const { asset, year } = await lockAssetLifecycle(tx, scope, card.id, doc.datum);
    yearNumber = year.godina;
    if (
      asset.status !== "DISPOSED" ||
      asset.verzija !== card.version + 1 ||
      !asset.promjene.some((c) => c.isknjizenje_id === id && c.status === "CONFIRMED") ||
      (await tx.osObracunPokrice.count({
        where: { firma_id: scope.firma_id, sredstvo_id: card.id, aktivno: true, period_do: { gte: doc.datum } },
      }))
    )
      throw Error("Kartica ima kasnije promjene ili je već vraćena.");
  }
  const reversal = await ledger(
    tx,
    scope,
    user,
    doc.datum,
    yearNumber,
    scheme.get("ASSET.kind"),
    "FIXED_ASSET_REVERSAL",
    doc.id,
    "Poništavanje isknjiženja · " + reason,
    record.lines.map((l) => ({ ...l, cents: -l.cents })),
  );
  await tx.osPromjena.updateMany({
    where: { ...scope, isknjizenje_id: id },
    data: { status: "REVERSED", updated_by: user },
  });
  await tx.osnovnoSredstvo.updateMany({
    where: { agencija_id: scope.agencija_id, firma_id: scope.firma_id, id: { in: record.cards.map((c) => c.id) } },
    data: { status: "ACTIVE", datum_isknjizenja: null, verzija: { increment: 1 }, updated_by: user },
  });
  await tx.osIsknjizenje.update({
    where: { id },
    data: { ponisteno_at: new Date(), ponistio: user, storno_id: reversal.id },
  });
  await auditLogInTransaction(tx, {
    korisnikId: user,
    agencijaId: scope.agencija_id,
    firmaId: scope.firma_id,
    modul: "osnovna_sredstva",
    akcija: "reverse_disposal",
    tipEntiteta: "OsIsknjizenje",
    entitetId: id,
    staraVrijednost: record,
    novaVrijednost: { reason, storno_id: reversal.id },
  });
}
