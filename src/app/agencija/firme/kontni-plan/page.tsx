import { PanelTitle } from "../PanelTitle";
import Link from "next/link";
import {
  createCompanyCustomAccount,
  deactivateCompanyAccount,
  restoreCompanyAccount,
  saveCompanyAccountOverride
} from "../../actions";
import { mergeCompanyAccountPlan } from "@/lib/account-plan";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

type KontniPlanPageProps = {
  searchParams?: Promise<{
    poruka?: string;
    firma?: string;
    q?: string;
  }>;
};

const poruke: Record<string, string> = {
  konto_kreiran: "Specifično konto je dodato za firmu.",
  konto_sacuvan: "Izmjena konta je sačuvana.",
  konto_deaktiviran: "Konto je deaktivirano za firmu.",
  konto_vracen: "Konto je vraceno u upotrebu.",
  konto_obavezno: "Šifra i naziv konta su obavezni.",
  konto_postoji: "Konto sa ovom sifrom već postoji. Za osnovno konto koristite izmjenu naziva.",
  konto_tip_nevalidan: "Tip konta nije validan.",
  konto_greska: "Kontni plan nije sačuvan. Provjerite podatke."
};

function accountTypeLabel(tip: string) {
  return tip === "sinteticko" ? "Sintetičko" : "Analitičko";
}

export default async function KontniPlanPage({ searchParams }: KontniPlanPageProps) {
  const user = await requireRole("admin_agencije");
  const params = await searchParams;
  const message = params?.poruka ? poruke[params.poruka] : null;
  const selectedCompanyId = params?.firma || (await readWorkContext()).firmaId || "";
  const query = (params?.q ?? "").trim().toLowerCase();
  const canManage = user.rola === "admin_agencije";

  if (!user.agencija_id) {
    return null;
  }

  const firme = await prisma.firma.findMany({
    where: {
      agencija_id: user.agencija_id,
      is_deleted: false,
      aktivan: true,
      ...(canManage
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
    orderBy: {
      naziv: "asc"
    },
    select: {
      id: true,
      naziv: true,
      pib: true
    }
  });
  const selectedCompany = firme.find((firma) => firma.id === selectedCompanyId);

  const [baseAccounts, companyOverrides] = selectedCompany
    ? await Promise.all([
        prisma.konto.findMany({
          where: {
            aktivan: true
          },
          orderBy: {
            sifra: "asc"
          },
          select: {
            id: true,
            sifra: true,
            naziv: true,
            klasa: true,
            tip_konta: true,
            analitika_obavezna: true,
            sinteticki_konto: true,
            normalni_saldo: true,
            koristi_radnu_jedinicu: true,
            aktivan: true
          }
        }),
        prisma.firmaKonto.findMany({
          where: {
            firma_id: selectedCompany.id
          },
          orderBy: {
            sifra: "asc"
          },
          select: {
            id: true,
            konto_id: true,
            sifra: true,
            naziv: true,
            tip_konta: true,
            analitika_obavezna: true,
            sinteticki_konto: true,
            normalni_saldo: true,
            koristi_radnu_jedinicu: true,
            override_type: true,
            napomena: true,
            aktivan: true
          }
        })
      ])
    : [[], []];

  const combinedAccounts = mergeCompanyAccountPlan(baseAccounts, companyOverrides);
  const filteredAccounts = query
    ? combinedAccounts.filter(
        (account) =>
          account.sifra.toLowerCase().includes(query) ||
          account.naziv.toLowerCase().includes(query)
      )
    : combinedAccounts;

  return (
    <div className="admin-stack" key={selectedCompany?.id}>
      <header className="admin-header">
        <div>
          <h1>Kontni plan</h1>
        </div>
        <Link className="table-link" href="/agencija/firme">
          Lista firmi
        </Link>
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      <section className="admin-panel">
        <div className="panel-header">
          <PanelTitle icon="search">Izbor firme i pretraga</PanelTitle>
          <span>{filteredAccounts.length} konta</span>
        </div>
        <form className="compact-form account-filter-form" action="/agencija/firme/kontni-plan">
          <label>
            <span>Firma</span>
            <select name="firma" required defaultValue={selectedCompany?.id ?? ""}>
              <option value="">Izaberite firmu</option>
              {firme.map((firma) => (
                <option key={firma.id} value={firma.id}>
                  {firma.naziv}
                  {firma.pib ? ` (${firma.pib})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Pretraga</span>
            <input name="q" placeholder="Šifra ili naziv konta" defaultValue={params?.q ?? ""} />
          </label>
          <button type="submit">Prikaži</button>
        </form>
      </section>

      {selectedCompany && canManage ? (
        <section className="admin-form-section">
          <PanelTitle icon="book">Dodaj specifično konto za firmu</PanelTitle>
          <form className="admin-form ledger-form" action={createCompanyCustomAccount}>
            <input name="firma_id" type="hidden" value={selectedCompany.id} />
            <label>
              <span>Šifra konta</span>
              <input name="sifra" placeholder="npr. 2021" required />
            </label>
            <label>
              <span>Naziv konta</span>
              <input name="naziv" required />
            </label>
            <label>
              <span>Tip konta</span>
              <select name="tip_konta" defaultValue="analiticko" required>
                <option value="analiticko">Analitičko</option>
                <option value="sinteticko">Sintetičko</option>
              </select>
            </label>
            <label>
              <span>Sintetičko konto</span>
              <input name="sinteticki_konto" placeholder="opciono" />
            </label>
            <label>
              <span>Normalni saldo</span>
              <select name="normalni_saldo" defaultValue="">
                <option value="">Nije definisano</option>
                <option value="D">Duguje</option>
                <option value="P">Potražuje</option>
              </select>
            </label>
            <label className="single-checkbox form-checkbox">
              <input name="analitika_obavezna" type="checkbox" />
              <span>Analitika obavezna</span>
            </label>
            <label className="single-checkbox form-checkbox">
              <input name="koristi_radnu_jedinicu" type="checkbox" />
              <span>Radna jedinica</span>
            </label>
            <label className="form-wide">
              <span>Napomena</span>
              <textarea name="napomena" />
            </label>
            <button type="submit">Dodaj konto</button>
          </form>
        </section>
      ) : null}

      <section className="admin-panel">
        <div className="panel-header">
          <PanelTitle icon="list">Kombinovani kontni plan firme</PanelTitle>
          <span>
            {filteredAccounts.length} / {combinedAccounts.length} konta · Osnovni plan + izmjene firme
            {selectedCompany ? `: ${selectedCompany.naziv}` : ""}
          </span>
        </div>

        <form className="compact-form account-table-search-form" action="/agencija/firme/kontni-plan">
          {selectedCompany ? <input name="firma" type="hidden" value={selectedCompany.id} /> : null}
          <label>
            <span>Pretraga konta</span>
            <input
              autoComplete="off"
              name="q"
              placeholder="Unesite šifru ili dio naziva, npr. 4700 ili PDV"
              defaultValue={params?.q ?? ""}
            />
          </label>
          <button type="submit">Pretraži</button>
          {query ? (
            <Link
              className="secondary-button account-search-clear"
              href={`/agencija/firme/kontni-plan${selectedCompany ? `?firma=${selectedCompany.id}` : ""}`}
            >
              Očisti
            </Link>
          ) : null}
        </form>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Šifra</th>
                <th>Naziv</th>
                <th>Tip</th>
                <th>Saldo</th>
                <th>Izvor</th>
                <th>Status</th>
                {canManage ? <th>Izmjena naziva</th> : null}
                {canManage ? <th>Akcija</th> : null}
              </tr>
            </thead>
            <tbody>
              {!selectedCompany || filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 8 : 6}>Nema konta za prikaz.</td>
                </tr>
              ) : (
                filteredAccounts.map((account) => (
                  <tr key={`${account.source}-${account.id}`}>
                    <td data-label="Šifra">
                      <strong>{account.sifra}</strong>
                      <small>Klasa {account.klasa ?? account.sifra.slice(0, 1)}</small>
                    </td>
                    <td data-label="Naziv">
                      {account.naziv}
                      {account.napomena ? <small>{account.napomena}</small> : null}
                    </td>
                    <td data-label="Tip">
                      {accountTypeLabel(account.tip_konta)}
                      {account.analitika_obavezna ? <small>Analitika obavezna</small> : null}
                      {account.koristi_radnu_jedinicu ? <small>Radna jedinica</small> : null}
                    </td>
                    <td data-label="Saldo">{account.normalni_saldo ?? "-"}</td>
                    <td data-label="Izvor">{account.sourceLabel}</td>
                    <td data-label="Status"><span className="firm-state" data-active={account.aktivan}>{account.aktivan ? "Aktivno" : "Neaktivno"}</span></td>
                    {canManage ? (
                      <td data-label="Izmjena naziva">
                        <form className="table-inline-form" action={saveCompanyAccountOverride}>
                          <input name="firma_id" type="hidden" value={selectedCompany.id} />
                          {account.baseAccountId ? (
                            <input name="konto_id" type="hidden" value={account.baseAccountId} />
                          ) : null}
                          {account.companyAccountId ? (
                            <input
                              name="firma_konto_id"
                              type="hidden"
                              value={account.companyAccountId}
                            />
                          ) : null}
                          <input aria-label={`Naziv konta ${account.sifra}`} name="naziv" defaultValue={account.naziv} required />
                          <button className="table-button" type="submit">
                            Sačuvaj
                          </button>
                        </form>
                      </td>
                    ) : null}
                    {canManage ? (
                      <td className="table-actions" data-label="Akcija">
                        {account.companyAccountId && account.source !== "base" ? (
                          <form action={restoreCompanyAccount}>
                            <input name="firma_id" type="hidden" value={selectedCompany.id} />
                            <input
                              name="firma_konto_id"
                              type="hidden"
                              value={account.companyAccountId}
                            />
                            <button className="table-button" type="submit">
                              Vrati
                            </button>
                          </form>
                        ) : null}
                        {account.aktivan ? (
                          <form action={deactivateCompanyAccount}>
                            <input name="firma_id" type="hidden" value={selectedCompany.id} />
                            {account.baseAccountId ? (
                              <input name="konto_id" type="hidden" value={account.baseAccountId} />
                            ) : null}
                            {account.companyAccountId ? (
                              <input
                                name="firma_konto_id"
                                type="hidden"
                                value={account.companyAccountId}
                              />
                            ) : null}
                            <button className="table-button" type="submit">
                              Deaktiviraj
                            </button>
                          </form>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
