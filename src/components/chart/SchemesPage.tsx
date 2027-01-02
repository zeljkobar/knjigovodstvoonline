import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { effectiveBankSetting } from "@/lib/posting-template";
import { loadScheme } from "@/lib/posting-schemes";
import { catalog, definitions, modules } from "@/lib/scheme-catalog";
import { importCandidates, permissionFor, problem, schemeIssues, schemeOptions } from "@/lib/scheme-controls";
import { moduleAccess, accountingChecksEnabled } from "@/lib/module-access";
import { saveAgencyScheme, saveGlobalScheme, saveFirmScheme } from "@/app/admin/seme-knjizenja/actions";
import "./chart.css";
import "./schemes.css";

export type Params = Promise<{ plan?: string; nivo?: string; modul?: string; poruka?: string; izvor?: string }>;
export async function SchemesPage({ global, searchParams }: { global: boolean; searchParams: Params }) {
  const user = await requireRole(global ? "admin" : "admin_agencije");
  const agency = global ? undefined : (user.agencija_id ?? undefined);
  if (!global && !agency) return null;
  const params = await searchParams;
  const level = global ? "global" : params.nivo === "company" ? "company" : "agency";
  const ctx = global ? null : await readWorkContext();
  const companies = agency
    ? await prisma.firma.findMany({
        where: { agencija_id: agency, aktivan: true, is_deleted: false },
        select: { id: true, naziv: true, pdv_obveznik: true },
        orderBy: { naziv: "asc" },
      })
    : [];
  const target = companies.find((c) => c.id === ctx?.firmaId);
  const firm = level === "company" ? target?.id : undefined;
  const plans = await prisma.kontniPlan.findMany({ where: { id: { gte: 2 } }, orderBy: { datum_od: "desc" } });
  const plan = plans.find((p) => p.id === Number(params.plan)) ?? plans.find((p) => p.id === 2) ?? plans[0];
  if (!plan) return <p>Dodajte kontni plan za novi period.</p>;
  const base = global ? "/admin/seme-knjizenja" : "/agencija/podesavanja/seme-knjizenja";
  const url = (g: string, l = level) => base + "?plan=" + plan.id + "&nivo=" + l + "&modul=" + g;
  if (level === "company" && !firm)
    return (
      <div className="admin-panel">
        Izaberite aktivnu firmu u gornjem meniju. <Link href={url("", "agency")}>Šeme agencije</Link>
      </div>
    );
  const scope = { agency, firm };
  const [scheme, options, access] = await Promise.all([
    loadScheme(prisma, plan.id, scope),
    schemeOptions(prisma, plan.id, scope),
    agency && accountingChecksEnabled() ? moduleAccess(prisma, agency, firm ?? null) : null,
  ]);
  const group = params.modul && Object.hasOwn(modules, params.modul) ? params.modul : "";
  const issues = schemeIssues(scheme, options);
  const action = global ? saveGlobalScheme : firm ? saveFirmScheme : saveAgencyScheme;
  const hidden = (
    <>
      <input type="hidden" name="plan" value={plan.id} />
      <input type="hidden" name="firma" value={firm ?? ""} />
      <input type="hidden" name="verzija" value={scheme.revision} />
      <input type="hidden" name="modul" value={group || "GENERAL"} />
    </>
  );
  const own = (k: string) => {
    const r = scheme.byKey.get(k);
    return r && r.firma_id === (firm ?? null) && r.agencija_id === (agency ?? null);
  };
  const origin = (k: string): string => {
    const r = scheme.byKey.get(k);
    if (!r && scheme.raw(k).startsWith("@")) return origin(scheme.raw(k).slice(1));
    return r?.firma_id ? "Firma" : r?.agencija_id ? "Agencija" : r ? "Globalno" : "Osnovno";
  };
  const warning = new Map<string, string>();
  if (firm) {
    const [year, banks, rates, assets] = await Promise.all([
      prisma.poslovnaGodina.findFirst({
        where: {
          firma_id: firm,
          ...(plan.datum_do ? { datum_od: { lte: plan.datum_do } } : {}),
          ...(plan.datum_od ? { datum_do: { gte: plan.datum_od } } : {}),
          zakljucena: false,
        },
      }),
      prisma.firmaBankovniRacun.findMany({
        where: { firma_id: firm, aktivan: true, is_deleted: false },
        select: { id: true },
      }),
      prisma.pdvStopa.findMany({ where: { agencija_id: agency, aktivna: true } }),
      prisma.osParametar.count({
        where: {
          firma_id: firm,
          OR: [{ konto_troska: { plan_id: { not: plan.id } } }, { konto_ispravke: { plan_id: { not: plan.id } } }],
        },
      }),
    ]);
    if (!year) warning.set("GENERAL", "Otvorite poslovnu godinu za ovaj plan.");
    if (!banks.length) warning.set("BANK", "Povežite bankovni račun.");
    else if (scheme.active) {
      const links = await Promise.all(banks.map(b => effectiveBankSetting(prisma, firm, b.id, false, plan.id)));
      if (links.some(l => !l?.bank_account_konto || !l.journal_type))
        warning.set("BANK", "Provjerite konto i vrstu naloga svakog računa u podešavanjima izvoda.");
    } else {
      const links = await prisma.bankStatementAccountSetting.findMany({
        where: { firma_id: firm, plan_id: plan.id, company_bank_account_id: { in: banks.map((b) => b.id) } },
        include: { bank_account_konto: true },
      });
      if (
        links.length !== banks.length ||
        links.some((l) => !l.bank_account_konto || !options.accounts.has(l.bank_account_konto.sifra))
      )
        warning.set("BANK", "Provjerite vezu svakog računa sa bankom.");
    }
    if (!rates.length || rates.some((r) => ![0, 7, 15, 21].includes(Number(r.procenat))))
      warning.set("VAT", "Provjerite stope PDV-a agencije.");
    if (assets) warning.set("ASSET", "Postoje parametri amortizacije iz drugog plana.");
    warning.set("PAY", "Posebno provjerite obračunska pravila i ograničenja za godinu.");
  }
  const source = level === "agency" ? companies.find((c) => c.id === params.izvor) : null;
  const candidates =
    source && agency && group
      ? await importCandidates(prisma, plan.id, agency, source.id, group)
      : new Map<string, string>();
  const disabled = (g: string) =>
    access?.blocked.includes(permissionFor(g)) || (firm && !target?.pdv_obveznik && g === "PDV");
  const messages: Record<string, string> = {
    ok: "Izmjena je sačuvana.",
    staro: "Podešavanja su u međuvremenu izmijenjena. Ponovite izbor.",
    neispravno:
      "Provjerite aktivnost i namjenu konta. PDV konta moraju biti različita, a aktivna pravila plata moraju imati obje strane.",
    kontekst: "Provjerite izabranu firmu.",
    sukob:
      "Promjena bi dovela do neispravne kombinacije sa postojećim izuzetkom agencije ili firme. Provjerite naslijeđena konta.",
  };
  return (
    <div className="admin-stack chart-register schemes" key={scheme.revision + group + level}>
      <header className="admin-header">
        <div>
          <h1>
            {firm ? "Spremnost firme i šeme knjiženja" : global ? "Globalne šeme knjiženja" : "Šeme knjiženja agencije"}
          </h1>
          <p>
            {firm
              ? target?.naziv
              : global
                ? "Postavite pravila koja će agencije i firme naslijediti."
                : "Sačuvajte samo razlike u odnosu na globalna pravila."}
          </p>
        </div>
        <strong className="scheme-tag">{scheme.active ? "Aktivno" : "Priprema"}</strong>
      </header>
      {params.poruka && (
        <p className="admin-message" role="status">
          {messages[params.poruka] ?? "Izmjena nije sačuvana. Provjerite podatke i prava."}
        </p>
      )}
      <section className="admin-panel">
        <form className="plan-grid">
          <label>
            Kontni plan
            <select name="plan" defaultValue={plan.id}>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.naziv}
                </option>
              ))}
            </select>
          </label>
          {!global && (
            <label>
              Nivo
              <select name="nivo" defaultValue={level}>
                <option value="agency">Agencija</option>
                <option value="company">Firma · {target?.naziv ?? "izaberite firmu"}</option>
              </select>
            </label>
          )}
          <label>
            Modul
            <select name="modul" defaultValue={group}>
              <option value="">Pregled i kontrole</option>
              {Object.entries(modules).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <button className="primary-button">Prikaži</button>
        </form>
        <p>
          {scheme.active
            ? "Promjene se primjenjuju na buduća knjiženja za ovaj plan."
            : "Dok administrator ne aktivira šeme, knjiženje koristi postojeća podešavanja i šablonsku firmu."}{" "}
          {group && <Link href={url("")}>Nazad na pregled</Link>}
        </p>
        {!global && (
          <Link href={url(group, firm ? "agency" : "company")}>
            {firm ? "Šeme agencije" : "Spremnost i šeme firme"}
          </Link>
        )}
      </section>
      {!group && (
        <>
          <section className="admin-panel">
            <h2>Pregled pravila · {plan.naziv}</h2>
            <p>
              Kontrola provjerava konta i vrste naloga. Prije knjiženja provjerite i poslovne podatke firme, partnere,
              poreske postavke i dokumente.
            </p>
            <div className="scheme-grid">
              {Object.entries(modules).map(([k, v]) => {
                const rows = catalog.filter((r) => r.group === k),
                  bad = rows.filter((r) => issues.has(r.key));
                const status = disabled(k)
                  ? "Modul se ne koristi"
                  : bad.length
                    ? bad.length + " za ispravku"
                    : (warning.get(k) ?? "Pravila provjerena");
                return (
                  <Link href={url(k)} key={k} data-group={k}>
                    <strong>{v}</strong>
                    <small>
                      {rows.length} stavki · {rows.filter((r) => own(r.key)).length} izmjena na ovom nivou
                    </small>
                    <span className={disabled(k) ? "" : bad.length || warning.has(k) ? "attention" : "valid"}>
                      {status}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
          {global && (
            <section className="admin-panel">
              <h2>{scheme.active ? "Povratak na ranija podešavanja" : "Aktivacija za sve agencije"}</h2>
              <p>
                Standardne šeme ovog plana zamjenjuju dosadašnja zajednička podešavanja za standardne knjige i module.
                Posebne knjige, konkretni bankovni računi, lokalna bankarska pravila i podaci partnera ostaju zasebni.
                Istorijska knjiženja se ne mijenjaju.
              </p>
              <form action={action} className="plan-buttons">
                {hidden}
                <label>
                  <input required type="checkbox" name="potvrda" /> Provjerio sam pravila i potvrđujem promjenu za{" "}
                  {plan.naziv}.
                </label>
                <button
                  className="primary-button"
                  name="radnja"
                  value={scheme.active ? "pause" : "activate"}
                  disabled={!scheme.active && issues.size > 0}
                >
                  {scheme.active ? "Pauziraj šeme" : "Aktiviraj šeme"}
                </button>
              </form>
            </section>
          )}
        </>
      )}
      {group && (
        <section className="admin-panel">
          <h2>{modules[group]}</h2>
          {warning.has(group) && <p role="status">{warning.get(group)}</p>}
          {[
            "KIF",
            "KUF",
            "IMPORT",
            "OUTGOING_INVOICE",
            "ADVANCE_INVOICE",
            "CALCULATION",
            "SUPPLIER_RETURN",
            "PDV",
          ].includes(group) && (
            <p>
              PDV se određuje prema stopi iz <Link href={url("VAT")}>zajedničke PDV šeme</Link>.{" "}
              {group === "KUF" && "Trošak se preuzima sa ulaznog računa."}
            </p>
          )}
          {group === "IMPORT" && (
            <p>
              U KUF-u za svaki uvoz birate da li carinu i PDV plaćate direktno Upravi carina ili špediteru.
              Za špeditera se bira partner na računu.
            </p>
          )}
          {group === "BANK" && (
            <p>
              Za provizije, takse i kartice predlog mora biti pregledan. Posebna pravila i računi firme imaju prednost.
            </p>
          )}
          {level === "agency" && (
            <details open={!!source}>
              <summary>Preuzmi podešavanja iz firme</summary>
              <p>
                Pregledajte razlike. Za plate i PDV prikazane su šifre iz posljednje podešene godine. Provjerite
                značenje u novom planu prije preuzimanja. Prenose se samo označene šifre. Posebni partneri i podaci o
                plaćanju ostaju u firmi.
              </p>
              <form className="plan-buttons">
                <input type="hidden" name="plan" value={plan.id} />
                <input type="hidden" name="modul" value={group} />
                <select required name="izvor" defaultValue={source?.id ?? ""}>
                  <option value="">Izaberite firmu</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.naziv}
                    </option>
                  ))}
                </select>
                <button className="table-button">Uporedi</button>
              </form>
              {source && (
                <form action={action}>
                  {hidden}
                  <input type="hidden" name="izvor" value={source.id} />
                  {[...candidates]
                    .filter(([key, v]) => v !== scheme.get(key))
                    .map(([key, v]) => {
                      const d = definitions.get(key)!;
                      return (
                        <p key={key}>
                          <label>
                            <input type="checkbox" name="izbor" value={key} disabled={!!problem(d, v, options)} />
                            {d.label} · {scheme.get(key)} → {v} {problem(d, v, options)}
                          </label>
                          <input type="hidden" name={"predlog." + key} value={v} />
                        </p>
                      );
                    })}
                  {[...candidates].some(([k, v]) => v !== scheme.get(k)) ? (
                    <button className="table-button" name="radnja" value="import">
                      Preuzmi označene razlike
                    </button>
                  ) : (
                    <p>Nema razlika koje se mogu preuzeti.</p>
                  )}
                </form>
              )}
            </details>
          )}
          <datalist id="scheme-accounts">
            {[...options.accounts.values()]
              .sort((a, b) => a.sifra.localeCompare(b.sifra))
              .map((a) => (
                <option key={a.sifra} value={a.sifra} label={a.naziv} />
              ))}
          </datalist>
          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Namjena</th>
                  <th>Trenutna vrijednost</th>
                  <th>Izvor</th>
                  <th>Podešavanje</th>
                </tr>
              </thead>
              <tbody>
                {catalog
                  .filter((r) => r.group === group)
                  .map((d) => {
                    const value = scheme.get(d.key),
                      key = d.key;
                    const name =
                      d.kind === "account"
                        ? options.accounts.get(value)?.naziv
                        : d.kind === "journal"
                          ? options.kinds.find((t) => t.sifra === value)?.naziv
                          : "";
                    return (
                      <tr key={key} data-key={key}>
                        <td>
                          {d.label}
                          {d.side && <small>{d.side === "D" ? "Duguje" : "Potražuje"}</small>}
                        </td>
                        <td>
                          <strong>
                            {d.kind === "switch" ? (value === "1" ? "Uključeno" : "Isključeno") : value || "—"}
                          </strong>{" "}
                          {name}
                          {issues.has(key) && <small className="attention">{issues.get(key)}</small>}
                        </td>
                        <td>
                          {origin(key)}
                          {scheme.raw(key).startsWith("@") && <small>Preko partnera</small>}
                        </td>
                        <td>
                          {!disabled(group) && (
                            <form className="plan-buttons" action={action}>
                              {hidden}
                              <input type="hidden" name="kljuc" value={key} />
                              {d.kind === "switch" ? (
                                <select name="vrijednost" aria-label={d.label} defaultValue={value}>
                                  <option value="1">Da</option>
                                  <option value="0">Ne</option>
                                </select>
                              ) : d.kind === "journal" ? (
                                <select aria-label={d.label} name="vrijednost" defaultValue={value}>
                                  {options.kinds.map((k) => (
                                    <option key={k.sifra} value={k.sifra}>
                                      {k.naziv}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  aria-label={d.label}
                                  name="vrijednost"
                                  list="scheme-accounts"
                                  defaultValue={value || "-"}
                                  required
                                  maxLength={16}
                                />
                              )}
                              <button className="table-button" name="radnja" value="save">
                                Sačuvaj
                              </button>
                              {own(key) && (
                                <button className="table-button" formNoValidate name="radnja" value="reset">
                                  {global ? "Vrati osnovno" : "Vrati naslijeđeno"}
                                </button>
                              )}
                            </form>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
