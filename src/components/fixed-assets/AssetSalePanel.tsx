import { Prisma } from "@prisma/client";
import Link from "next/link";
import { effectiveInvoiceType } from "@/lib/posting-template";
import { prisma } from "@/lib/prisma";
import { type AssetBatchScope as Scope, assetDate } from "@/lib/fixed-assets-batches";
import {
  fixedAssetDecimalToCents as cents,
  fixedAssetMoney,
  parseFixedAssetDate,
  parseFixedAssetMoney,
  fixedAssetCentsToDecimal as decimal,
} from "@/lib/fixed-assets";
import { tapeBookType } from "@/lib/kif-pazar";
import { DisposalForm } from "./DisposalForm";
import { cancelDisposal } from "@/app/agencija/osnovna-sredstva/disposal-actions";

type Props = {
  scope: Scope;
  asset: { id: string; status: string; naziv: string; inventarski_broj: string };
  year: { datum_od: Date; datum_do: Date; zakljucena: boolean };
  q: Record<string, string | undefined>;
  canPost: boolean;
  canKif: boolean;
  canCreate: boolean;
};
const cardName = (a: Props["asset"]) => ({ id: a.id, name: a.inventarski_broj + " · " + a.naziv });
export async function AssetSalePanel({ scope, asset, year, q, canPost, canKif, canCreate }: Props) {
  const first = cardName(asset),
    base = "/agencija/osnovna-sredstva/" + first.id,
    root = base + "/prodaja";
  const header = (
    <>
      <header className="admin-header">
        <div>
          <p className="eyebrow">{first.name}</p>
          <h2>Prodaja i rashodovanje</h2>
        </div>
        <Link href={base} className="secondary-button">
          Kartica sredstva
        </Link>
      </header>
      {q.greska && (
        <p className="admin-note" role="alert">
          {q.greska}
        </p>
      )}
      {q.ponisteno && (
        <p className="admin-note">Isknjiženje je poništeno. Obračunata amortizacija ostaje evidentirana.</p>
      )}
    </>
  );
  const { firma_id, agencija_id } = scope;
  const previous = await prisma.osIsknjizenje.findMany({
    where: { ...scope, promjene: { some: { sredstvo_id: first.id } } },
    select: {
      id: true,
      datum: true,
      ponisteno_at: true,
      kif_entry_id: true,
      nalog: { select: { sifra: true, id: true } },
      storno: { select: { sifra: true } },
    },
    orderBy: { created_at: "desc" },
  });
  const history = previous.map((d) => (
    <section className="admin-panel" key={d.id}>
      <h3>
        {d.kif_entry_id ? "Prodaja" : "Rashodovanje"} · {assetDate(d.datum)}
      </h3>
      <Link href={"/agencija/nalozi/" + d.nalog.id}>{d.nalog.sifra}</Link> ·{" "}
      <Link href={"/stampa/osnovna-sredstva/isknjizenje/" + d.id} target="_blank">
        Štampa zapisnika
      </Link>
      {d.ponisteno_at ? (
        <p>Poništeno · {d.storno?.sifra}</p>
      ) : (
        canPost &&
        !year.zakljucena && (
          <details>
            <summary>Poništi cijelo isknjiženje</summary>
            <form action={cancelDisposal} className="admin-form">
              <p>
                Vraća sve kartice sa zapisnika i stornira isknjiženje. KIF i prethodno obračunata amortizacija ostaju
                evidentirani.
              </p>
              <input type="hidden" name="kartica" value={first.id} />
              <input type="hidden" name="dokument" value={d.id} />
              <input type="hidden" name="ocekivana_firma_id" value={firma_id} />
              <input type="hidden" name="ocekivana_godina_id" value={scope.poslovna_godina_id} />
              <label>
                Razlog poništavanja
                <input name="razlog" required />
              </label>
              <button type="submit" className="secondary-button">
                Potvrdi poništavanje
              </button>
            </form>
          </details>
        )
      )}
    </section>
  ));
  if (asset.status !== "ACTIVE" || year.zakljucena)
    return (
      <div className="admin-stack">
        {header}
        {history}
        {!previous.length && <p>Provjerite poslovnu godinu ili status kartice.</p>}
      </div>
    );
  const writeOff = q.radnja === "rashod";
  const pending = canKif
    ? await prisma.kifEntry.findFirst({
        where: {
          ...scope,
          source_type: "FIXED_ASSET_SALE",
          source_id: first.id,
          is_deleted: false,
          posting_status: "UNPOSTED",
        },
        select: { id: true },
      })
    : null;
  const selected = canKif && !writeOff ? q.racun || pending?.id : undefined;
  const amount = parseFixedAssetMoney(q.iznos ?? "");
  const date = parseFixedAssetDate(q.datum ?? "");
  const where: Prisma.KifEntryWhereInput = {
    ...scope,
    entry_kind: "INVOICE",
    is_deleted: false,
    posting_mode: "KIF_RULES",
    kif_book: { ...scope, is_deleted: false, NOT: { racun_vrsta: tapeBookType } },
    total_base: { gt: 0 },
    os_isknjizenja: { none: { ponisteno_at: null } },
    AND: [
      {
        OR: [
          { source_type: { notIn: ["OUTGOING_INVOICE", "POS_KIF_BATCH"] } },
          { source_type: "OUTGOING_INVOICE", sep_automation: true, journal_id: { not: null } },
        ],
      },
      { OR: [{ source_type: { not: "FIXED_ASSET_SALE" } }, { source_id: first.id }] },
    ],
  };
  const entry =
    selected && /^[0-9a-f-]{36}$/i.test(selected)
      ? await prisma.kifEntry.findFirst({
          where: { ...where, id: selected },
          include: {
            kupac: { select: { naziv: true } },
            kif_book: { select: { racun_vrsta_id: true } },
            tax_lines: { select: { vat_rate_code: true } },
            os_isknjizenja: { where: { ...scope, direktno: true }, select: { snapshot: true }, take: 1 },
          },
        })
      : null;
  const navigation = (
    <div className="asset-actions">
      {canKif && (
        <Link className="secondary-button" href={root}>
          Poveži sa postojećom fakturom
        </Link>
      )}
      {canKif && canCreate && !pending && (
        <Link className="secondary-button" href={root + "?radnja=nova"}>
          Kreiraj novu izlaznu fakturu
        </Link>
      )}
      {!pending && (
        <Link className="secondary-button" href={root + "?radnja=rashod"}>
          Rashodovanje
        </Link>
      )}
    </div>
  );
  if (!entry && !writeOff) {
    const filter: Prisma.KifEntryWhereInput = {
      ...where,
      customer_invoice_number: { contains: q.broj || "", mode: "insensitive" },
      kupac: { naziv: { contains: q.kupac || "", mode: "insensitive" } },
      invoice_date: date ?? undefined,
      ...(amount !== null ? { OR: [{ total_base: decimal(amount) }, { total_gross: decimal(amount) }] } : {}),
    };
    const entries = canKif
      ? await prisma.kifEntry.findMany({
          where: filter,
          take: 50,
          orderBy: [{ invoice_date: "desc" }, { id: "asc" }],
          include: { kupac: { select: { naziv: true } } },
        })
      : [];
    return (
      <div className="admin-stack">
        {header}
        {history}
        {navigation}
        {canKif && (
          <section className="admin-panel">
            <h3>Izlazne fakture · do 50 rezultata</h3>
            <form className="admin-form compact-form">
              <label>
                Broj fakture
                <input name="broj" defaultValue={q.broj} />
              </label>
              <label>
                Kupac
                <input name="kupac" defaultValue={q.kupac} />
              </label>
              <label>
                Datum
                <input type="date" name="datum" defaultValue={q.datum} />
              </label>
              <label>
                Osnovica ili ukupno
                <input name="iznos" inputMode="decimal" defaultValue={q.iznos} />
              </label>
              <button className="primary-button">Pronađi</button>
            </form>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Faktura</th>
                    <th>Datum</th>
                    <th>Kupac</th>
                    <th>Osnovica</th>
                    <th>PDV</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr key={e.id}>
                      <td>
                        {e.customer_invoice_number}
                        {e.sep_automation && " · SEP"}
                      </td>
                      <td>{assetDate(e.invoice_date)}</td>
                      <td>{e.kupac.naziv}</td>
                      <td>{fixedAssetMoney(e.total_base)}</td>
                      <td>{fixedAssetMoney(e.total_output_vat)}</td>
                      <td>{e.journal_id ? "Ima nalog" : "Bez naloga"}</td>
                      <td>
                        <Link className="table-link" href={root + "?racun=" + e.id}>
                          Izaberi
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!entries.length && <p>Nema raspoloživih računa za ovaj izbor.</p>}
          </section>
        )}
      </div>
    );
  }
  const assets = await prisma.osnovnoSredstvo.findMany({
    where: { firma_id, agencija_id, status: "ACTIVE", is_deleted: false },
    orderBy: { inventarski_broj: "asc" },
    select: { id: true, inventarski_broj: true, naziv: true, status: true },
  });
  const source = entry?.journal_id
    ? await prisma.stavkaNaloga.findMany({
        where: {
          nalog: { ...scope },
          nalog_id: entry.journal_id,
          kif_entry_id: entry.id,
          firma_konto: { sifra: { startsWith: "6" } },
        },
        select: { firma_konto: { select: { sifra: true } } },
      })
    : [];
  let revenues = source.map((l) => l.firma_konto.sifra);
  const restored = entry?.os_isknjizenja[0]?.snapshot as { original?: { code: string }[] } | undefined;
  if (restored?.original) revenues = restored.original.map((l) => l.code);
  if (entry?.kif_book && !entry.journal_id && entry.vat_transaction_type === "DOMESTIC" && entry.tax_lines.length > 1) {
    const rules = await effectiveInvoiceType(prisma, firma_id, entry.kif_book.racun_vrsta_id, entry.invoice_date);
    const rates = new Set(entry.tax_lines.map((t) => t.vat_rate_code));
    revenues = (rules?.kontiranjePravila ?? []).flatMap((r) =>
      r.pdv_stopa_sifra &&
      rates.has(r.pdv_stopa_sifra) &&
      r.sifra_konta?.startsWith("6") &&
      /^(OSNOVICA|OSLOBODJENO)_/.test(r.polje_sifra)
        ? [r.sifra_konta]
        : [],
    );
  }
  return (
    <div className="admin-stack">
      {header}
      {navigation}
      <section className="admin-panel">
        {entry ? (
          <>
            <h3>
              {entry.customer_invoice_number} · {entry.kupac.naziv}
              {entry.sep_automation && " · SEP"}
            </h3>
            <p>
              Osnovica {fixedAssetMoney(entry.total_base)} € · PDV {fixedAssetMoney(entry.total_output_vat)} € · Ukupno{" "}
              {fixedAssetMoney(entry.total_gross)} €
            </p>
            <Link href={"/agencija/racuni/kif/" + entry.kif_book_id}>Otvori KIF</Link>
          </>
        ) : (
          <h3>Rashodovanje bez prodaje</h3>
        )}
        {canPost ? (
          <DisposalForm
            key={entry?.id ?? "rashod"}
            assets={assets.map(cardName)}
            first={first}
            date={entry ? assetDate(entry.invoice_date) : assetDate(year.datum_do)}
            firm={firma_id}
            year={scope.poslovna_godina_id}
            min={assetDate(year.datum_od)}
            max={assetDate(year.datum_do)}
            invoice={entry?.id}
            revenues={[...new Set(revenues)]}
            posted={!!entry?.journal_id}
            total={entry ? cents(entry.total_base)! : 0}
          />
        ) : (
          <p>Nemate pravo knjiženja.</p>
        )}
      </section>
    </div>
  );
}
