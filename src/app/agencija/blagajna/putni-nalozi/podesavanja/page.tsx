import { activeScheme } from "@/lib/posting-schemes";
import { workPlanId } from "@/lib/chart-period";
import TravelInputForm from "../TravelInputForm";
import { journalTypeScope } from "@/lib/journal-type-scope";
import { effectiveTravelSettings } from "@/lib/posting-template";
import { PostingTemplateNotice } from "@/components/PostingTemplateNotice";
import { AccountSearchSelect } from "@/components/AccountSearchSelect";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { travelAmount, travelDefaults, managedTravelFields, travelPostingFields, type TravelSettings } from "@/lib/travel-orders";
import { travelContext, travelPath } from "../context";
import { saveTravelConfiguration } from "../actions";
import { travelCountries, travelCountrySource } from "@/lib/travel-countries";
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ poruka?: string }> }) {
  const c = await travelContext("manage"),
    p = await searchParams;
  if (c.user.rola !== "admin_agencije") redirect(travelPath);
  const localRow = await prisma.putniPodesavanje.findUnique({ where: { firma_id: c.firma.id } });
  const row = await effectiveTravelSettings(prisma, c.firma.id,c.godina.id),
    s = row ? (row.podaci as unknown as TravelSettings) : travelDefaults;
  const [baseAccounts, overrides, types] = await Promise.all([
    prisma.konto.findMany({
      where: { plan_id: await workPlanId(prisma), aktivan: true, tip_konta: "analiticko" },
      select: { sifra: true, naziv: true },
    }),
    prisma.firmaKonto.findMany({
      where: { plan_id: await workPlanId(prisma), firma_id: c.firma.id },
      select: { sifra: true, naziv: true, aktivan: true, override_type: true, tip_konta: true },
    }),
    prisma.vrstaNaloga.findMany({
      where: { aktivan: true, NOT: { sifra: "OPENING_BALANCE" }, ...journalTypeScope(c.agencyId, c.firma.id) },
      orderBy: { naziv: "asc" },
    }),
  ]);
  const accounts = new Map(baseAccounts.filter((a) => a.sifra.length >= 4).map((a) => [a.sifra, a]));
  for (const a of overrides) {
    if (a.aktivan && a.override_type !== "DEACTIVATED" && a.tip_konta === "analiticko" && a.sifra.length >= 4)
      accounts.set(a.sifra, a);
    else accounts.delete(a.sifra);
  }
  return (
    <div className="admin-stack">
      {c.firma.id ? <PostingTemplateNotice companyId={c.firma.id!} /> : null}
      <header className="admin-header">
        <div>
          <h1>Podešavanja putnih naloga</h1>
          <p>{c.firma.naziv}</p>
        </div>
        <Link className="table-button" href={travelPath}>
          Putni nalozi
        </Link>
      </header>
      {p.poruka ? (
        <p role="status" className="admin-message">
          {p.poruka}
        </p>
      ) : null}
      <TravelInputForm action={saveTravelConfiguration} className="travel-settings">
        <fieldset className="admin-panel" disabled={c.godina.zakljucena}>
          <h2>Obračun i štampa</h2>
          <p>
            Iznosi se predlažu na novim nalozima i mogu se korigovati. Unesite iznose prema vrsti putovanja i
            pravilima koja primjenjuje firma. Za inostranstvo se predlaže zvanična tabela dnevnica. Domaću dnevnicu
            unesite prema pravilima firme.
          </p>
          <input type="hidden" name="firma_id" value={c.firma.id} />
          <input type="hidden" name="godina_id" value={c.godina.id} />
          <input type="hidden" name="verzija" value={localRow?.updated_at.toISOString() ?? ""} />
          <div className="admin-form travel-parameters">
            <label>
              Domaća dnevnica — Crna Gora (EUR)
              <input name="dnevnica" type="number" min="0" step="0.01" defaultValue={s.dnevnica / 100} required />
            </label>
            <label>
              Cijena litra goriva (EUR/l)
              <input
                name="gorivo"
                type="number"
                min="0"
                max="100"
                step="0.01"
                defaultValue={(s.gorivo ?? 0) / 100}
                required
              />
            </label>
            <p className="muted-text">
              Naknada za sopstveno vozilo iznosi 25% cijene litra goriva po kilometru. Za službeno vozilo se ova
              naknada ne obračunava.
            </p>
            <label>
              Polovina dnevnice — preko sati
              <input
                name="polaSati"
                type="number"
                min="0"
                max="23"
                step="0.01"
                defaultValue={s.polaSati}
                required
              />
            </label>
            <label>
              Puna dnevnica — preko sati
              <input
                name="punaSati"
                type="number"
                min="0"
                max="23"
                step="0.01"
                defaultValue={s.punaSati}
                required
              />
            </label>
            <p>
              Svaka puna 24 sata daje jednu dnevnicu. Ostatak se računa prema ovim pragovima. U nalogu možete ručno
              unijeti broj dnevnica.
            </p>
            <label>
              Mjesto izdavanja / obračuna
              <input name="mjesto" defaultValue={s.mjesto} maxLength={200} />
            </label>
            <label>
              Troškovi na teret
              <input name="teret" defaultValue={s.teret} maxLength={200} />
            </label>
          </div>
          <details>
            <summary>Dnevnice po državama</summary>
            <p>
              Početni iznosi su iz priloga Uredbe o naknadi troškova zaposlenih u javnom sektoru.{" "}
              <a href={travelCountrySource} target="_blank" rel="noreferrer">
                Zvanični izvor
              </a>
              . Prazno polje koristi iznos iz priloga. Korekcije važe za ovu firmu. Sačuvani nalozi zadržavaju
              svoje iznose.
            </p>
            <div className="table-wrap">
              <table className="admin-table travel-rates">
                <thead>
                  <tr>
                    <th>Država</th>
                    <th className="amount">Osnovna dnevnica EUR</th>
                    <th className="amount">Iznos za firmu EUR</th>
                  </tr>
                </thead>
                <tbody>
                  {travelCountries
                    .filter((c) => c.kod !== "ME")
                    .sort((a, b) => a.naziv.localeCompare(b.naziv, "sr-Latn"))
                    .map((c) => (
                      <tr key={c.kod}>
                        <td data-label="Država">{c.naziv}</td>
                        <td className="amount" data-label="Osnovna dnevnica EUR">
                          {travelAmount(c.dnevnica ?? 0)}
                        </td>
                        <td className="amount" data-label="Iznos za firmu EUR">
                          <input
                            aria-label={`Dnevnica ${c.naziv}`}
                            name={`drzava_${c.kod}`}
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder={String((c.dnevnica ?? 0) / 100)}
                            defaultValue={
                              s.dnevniceDrzava?.[c.kod] === undefined ? "" : String(s.dnevniceDrzava[c.kod] / 100)
                            }
                          />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
        </fieldset>
        {await activeScheme(prisma,c.firma.id,c.godina.id) ? <section className="admin-panel">
          <h2>Šema knjiženja · {types.find(t=>t.id===s.knjizenje?.vrstaNaloga)?.prefiks}</h2>
          <p>Konta se preuzimaju iz šema knjiženja za izabranu godinu.</p>
          {[...travelPostingFields,...managedTravelFields].map(([key,label])=>
            <p key={key}>{key==="dnevnice"?"Domaće dnevnice — duguje":label} · <strong>{s.knjizenje?.[key]}</strong></p>)}
        </section> : <fieldset className="admin-panel" disabled={c.godina.zakljucena}>
          <h2>Šema knjiženja</h2>
          <p>
            Troškovi duguju, a puna obaveza prema zaposlenom potražuje. Akontacija i isplata knjiže se zasebno.
            Obračun putnog naloga ne kreira KUF ni odbitni PDV.
          </p>
          <div className="admin-form travel-accounts">
            <label>
              Vrsta naloga
              <select name="vrsta_naloga" defaultValue={s.knjizenje?.vrstaNaloga ?? ""}>
                <option value="">Izaberite vrstu naloga</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.naziv} ({t.prefiks})
                  </option>
                ))}
              </select>
            </label>
            {travelPostingFields.map(([key, label]) => (
              <label key={key}>
                {label}
                <AccountSearchSelect name={`konto_${key}`} defaultValue={s.knjizenje?.[key] ?? ""}>
                  <option value="">Izaberite konto</option>
                  {[...accounts.values()]
                    .sort((a, b) => a.sifra.localeCompare(b.sifra))
                    .map((a) => (
                      <option key={a.sifra} value={a.sifra}>
                        {a.sifra} — {a.naziv}
                      </option>
                    ))}
                </AccountSearchSelect>
              </label>
            ))}
          </div>
        </fieldset>}
        {!c.godina.zakljucena ? (
          <button type="submit">Sačuvaj podešavanja</button>
        ) : (
          <p className="admin-message">Poslovna godina je zaključana.</p>
        )}
      </TravelInputForm>
    </div>
  );
}
