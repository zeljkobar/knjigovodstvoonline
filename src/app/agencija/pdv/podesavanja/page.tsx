import { activeScheme } from "@/lib/posting-schemes";
import { workPlanId } from "@/lib/chart-period";
import { journalTypeScope } from "@/lib/journal-type-scope";
import { effectivePdvSettings } from "@/lib/posting-template";
import { PostingTemplateNotice } from "@/components/PostingTemplateNotice";
import { AccountSearchSelect } from "@/components/AccountSearchSelect";
import { savePdvSettings } from "../actions";
import { mergeCompanyAccountPlan } from "@/lib/account-plan";
import { requireRole } from "@/lib/auth";
import { buildPdvPostingFields } from "@/lib/pdv";
import { prisma } from "@/lib/prisma";
import { requirePdvContext } from "@/lib/pdv-service";

const poruke: Record<string, string> = {
  vrsta_nedostupna: "Izaberite važeću vrstu naloga za ovu firmu.",
  podesavanja_sacuvana: "PDV podešavanja su sačuvana."
};

type PageProps = {
  searchParams?: Promise<{
    poruka?: string;
  }>;
};

export default async function PdvPodesavanjaPage({ searchParams }: PageProps) {
  await requireRole("admin_agencije");
  const params = await searchParams;
  const context = await requirePdvContext("manage");
  if(await activeScheme(prisma,context.firma.id))return <div className="admin-stack"><h1>Šema knjiženja PDV prijave</h1><PostingTemplateNotice companyId={context.firma.id}/></div>;
  const [settings, journalTypes, baseAccounts, companyAccounts, vatRates] = await Promise.all([
    effectivePdvSettings(prisma, context.firma.id, context.poslovnaGodina.id),
    prisma.vrstaNaloga.findMany({
      where: {
        aktivan: true,
        ...journalTypeScope(context.agencijaId, context.firma.id)
      },
      orderBy: {
        sifra: "asc"
      }
    }),
    prisma.konto.findMany({
      where: { plan_id: await workPlanId(prisma),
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
      where: { plan_id: await workPlanId(prisma),
        firma_id: context.firma.id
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
    }),
    prisma.pdvStopa.findMany({
      where: {
        agencija_id: context.agencijaId,
        aktivna: true
      },
      orderBy: [
        {
          procenat: "desc"
        },
        {
          redosljed: "asc"
        }
      ],
      select: {
        naziv: true,
        procenat: true,
        sifra: true
      }
    })
  ]);
  const accounts = mergeCompanyAccountPlan(baseAccounts, companyAccounts).filter(
    (account) => account.aktivan
  );
  const postingRows = buildPdvPostingFields(vatRates);
  const ruleMap = new Map(settings?.pravila.map((rule) => [rule.polje_sifra, rule]) ?? []);

  return (
    <div className="admin-stack">
      {context.firma.id ? <PostingTemplateNotice companyId={context.firma.id!}/> : null}
      <header className="admin-header">
        <div>
          <h2>Podešavanja PDV-a</h2>
          <p>Vrsta naloga i konta za knjiženje mjesečne PDV prijave.</p>
        </div>
      </header>

      {params?.poruka && poruke[params.poruka] ? (
        <p className="admin-message">{poruke[params.poruka]}</p>
      ) : null}

      <section className="admin-panel">
        <form className="admin-form pdv-settings-form" action={savePdvSettings}>
          <label className="form-wide">
            <span>Vrsta naloga za PDV prijavu</span>
            <select name="vrsta_naloga_id" defaultValue={settings?.vrsta_naloga_id ?? ""}>
              <option value="">Izaberite vrstu naloga</option>
              {journalTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.sifra} - {type.naziv}
                </option>
              ))}
            </select>
          </label>

          <div className="form-wide">
            <h3>Šema knjiženja PDV prijave</h3>
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Stavka</th>
                  <th scope="col">Smjer</th>
                  <th scope="col">Konto</th>
                </tr>
              </thead>
              <tbody>
                {postingRows.map((row) => (
                  <tr key={row.code}>
                    <td data-label="Stavka">{row.label}</td>
                    <td data-label="Smjer">
                      <input name="polje_sifra" type="hidden" value={row.code} />
                      <input name="polje_naziv" type="hidden" value={row.label} />
                      <input name="pdv_stopa_sifra" type="hidden" value={row.rateCode ?? ""} />
                      <input name="redosljed" type="hidden" value={row.order} />
                      <select
                        aria-label={`Smjer za ${row.label}`}
                        name="smjer"
                        defaultValue={ruleMap.get(row.code)?.smjer ?? row.defaultDirection}
                      >
                        <option value="D">Duguje</option>
                        <option value="P">Potražuje</option>
                      </select>
                    </td>
                    <td data-label="Konto">
                      <AccountSearchSelect
                        aria-label={`Konto za ${row.label}`}
                        name="konto_id"
                        defaultValue={
                          ruleMap.get(row.code)?.inherited
                            ? (() => { const account = accounts.find(account => account.sifra === ruleMap.get(row.code)?.konto?.sifra); return account?.companyAccountId ? `company:${account.companyAccountId}` : account?.baseAccountId ? `base:${account.baseAccountId}` : ""; })()
                            : ruleMap.get(row.code)?.konto_id
                            ? `company:${ruleMap.get(row.code)?.konto_id}`
                            : ""
                        }
                      >
                        <option value="">Izaberite konto</option>
                        {accounts.map((account) => {
                          const accountValue = account.companyAccountId
                            ? `company:${account.companyAccountId}`
                            : `base:${account.baseAccountId}`;

                          return (
                            <option key={accountValue} value={accountValue}>
                              {account.sifra} - {account.naziv}
                            </option>
                          );
                        })}
                      </AccountSearchSelect>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <label>
            <span>Opis naloga</span>
            <input
              name="opis_naloga"
              defaultValue={settings?.opis_naloga ?? "PDV prijava za period {period}"}
            />
          </label>

          <button className="primary-button" type="submit">
            Sačuvaj podešavanja
          </button>
        </form>
      </section>
    </div>
  );
}
