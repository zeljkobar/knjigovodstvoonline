import { workPlanId } from "@/lib/chart-period";
import { effectiveBankRules } from "@/lib/posting-template";
import { AccountSearchSelect } from "@/components/AccountSearchSelect";
import Link from "next/link";
import { RuleEditor } from "./RuleEditor";
import { manualBankMessages } from "@/lib/bank-manual-journal-input";
import { deleteBankPostingRule } from "../actions";
import { displayDate, getIzvodiContext, MissingContext } from "../_shared";
import { mergeCompanyAccountPlan } from "@/lib/account-plan";
import { prisma } from "@/lib/prisma";

const directionLabels: Record<string, string> = {
  INFLOW: "Priliv",
  OUTFLOW: "Odliv",
  BOTH: "Priliv i odliv"
};

type PravilaIzvodaPageProps = {
  searchParams?: Promise<{
    poruka?: string;
    pravilo?: string;
  }>;
};

const messages: Record<string, string> = {
  ...manualBankMessages,
  godina_zakljucena: "Poslovna godina je zaključana.",
  pravilo_obavezno: "Pravilo nije pronađeno ili nije moguće izmijeniti ga.",
  pravilo_obrisano: "Pravilo je obrisano.",
  pravilo_sacuvano: "Pravilo je sačuvano."
};

export default async function PravilaIzvodaPage({ searchParams }: PravilaIzvodaPageProps) {
  const params = await searchParams;
  const { user, firma, godina } = await getIzvodiContext("manage");

  if (!user.agencija_id || !firma || !godina) {
    return <MissingContext title="Pravila knjiženja" />;
  }

  const selectedRuleId = params?.pravilo ?? null;
  const plan_id = await workPlanId(prisma);
  const inheritedRules = (await effectiveBankRules(prisma, user.agencija_id, firma.id, plan_id)).filter(rule => rule.inherited);
  const [rules, selectedRule, baseAccounts, companyOverrides] = await Promise.all([
    prisma.bankPostingRule.findMany({
      where: {
        account: { plan_id },
        agencija_id: user.agencija_id,
        active: true,
        OR: [
          {
            firma_id: firma.id
          },
          {
            firma_id: {
              equals: null
            }
          }
        ]
      },
      orderBy: [
        {
          priority: "desc"
        },
        {
          last_used_at: "desc"
        },
        {
          updated_at: "desc"
        }
      ],
      include: {
        account: {
          select: {
            sifra: true,
            naziv: true
          }
        },
        partner: {
          select: {
            id: true, scope: true,
            naziv: true,
            pib: true
          }
        }
      }
    }),
    selectedRuleId
      ? prisma.bankPostingRule.findFirst({
          where: {
            id: selectedRuleId,
            account: { plan_id },
            agencija_id: user.agencija_id,
            active: true,
            OR: [
              {
                firma_id: firma.id
              },
              {
                firma_id: {
                  equals: null
                }
              }
            ]
          },
          include: {
            account: {
              select: {
                sifra: true
              }
            }
          }
        })
      : null,
    prisma.konto.findMany({
      where: { plan_id: await workPlanId(prisma),
        aktivan: true,
        tip_konta: "analiticko"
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
        firma_id: firma.id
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
  ]);
  const accountOptions = mergeCompanyAccountPlan(baseAccounts, companyOverrides).filter(
    (account) => account.aktivan && account.tip_konta === "analiticko"
  );
  const partner = rules.find(rule => rule.id === selectedRuleId)?.partner;
  const editingSharedRule = Boolean(selectedRule && !selectedRule.firma_id);
  const selectedAccountCode = selectedRule?.account_code ?? selectedRule?.account.sifra ?? "";

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>Pravila knjiženja</h2>
          <p>Pravila za izbor konta i partnera pri uvozu izvoda važe za izabrani kontni plan.</p>
        </div>
      </header>

      {params?.poruka ? <p className="admin-message">{messages[params.poruka] ?? params.poruka}</p> : null}

      {inheritedRules.length ? <section className="admin-panel"><h3>Pravila iz template firme</h3><p>Primjenjuju se kada nema odgovarajućeg pravila ove firme. Izmjene čuvajte kao sopstveno pravilo ili uredite template firmu.</p><div className="table-wrap"><table className="bank-table"><thead><tr><th scope="col">Smjer</th><th scope="col">Uslovi</th><th scope="col">Konto</th><th scope="col" className="bank-amount">Prioritet</th><th scope="col">Primjena</th></tr></thead><tbody>{inheritedRules.map(rule => <tr key={rule.id}><td data-label="Smjer">{directionLabels[rule.direction] ?? rule.direction}</td><td data-label="Uslovi">{[rule.counterparty_account_number, rule.description_contains, rule.payment_code, rule.reference_contains].filter(Boolean).join(" · ") || "Svi prometi"}</td><td data-label="Konto">{rule.account_code ?? rule.account.sifra}</td><td data-label="Prioritet" className="bank-amount">{rule.priority}</td><td data-label="Primjena">{rule.requires_review ? "Za provjeru" : "Automatski"}</td></tr>)}</tbody></table></div></section> : null}
      <section className="admin-panel">
        <div className="section-title-row">
          <div>
            <h3>{selectedRule ? "Izmjena pravila" : "Novo pravilo"}</h3>
            <p>
              {editingSharedRule
                ? "Izmjena zajedničkog pravila se podrazumijevano čuva kao pravilo za aktivnu firmu."
                : "Veći broj ima prednost. Pri jednakom prioritetu odlučuje preciznost, zatim pravilo firme i broj upotreba."}
            </p>
          </div>
          {selectedRule ? (
            <Link className="secondary-button compact-button" href="/agencija/izvodi/pravila">
              Novo pravilo
            </Link>
          ) : null}
        </div>

        <RuleEditor key={selectedRuleId ?? "new"} company={firma.id} year={godina.id}
          priority={selectedRule?.priority} editing={Boolean(selectedRule)}
          partner={partner ? { ...partner, label: partner.naziv } : null}>
          <input name="rule_id" type="hidden" value={selectedRule?.id ?? ""} />
          <label>
            <span>Primjena</span>
            <select name="scope" defaultValue="FIRM">
              <option value="AGENCY">Sve firme agencije</option>
              <option value="FIRM">Samo aktivna firma</option>
            </select>
          </label>
          <label>
            <span>Smjer</span>
            <select name="direction" required defaultValue={selectedRule?.direction ?? "OUTFLOW"}>
              <option value="OUTFLOW">Odliv</option>
              <option value="INFLOW">Priliv</option>
              <option value="BOTH">Priliv i odliv</option>
            </select>
          </label>
          <label>
            <span>Žiro račun</span>
            <input
              name="counterparty_account_number"
              placeholder="npr. 540-000000000853066"
              defaultValue={selectedRule?.counterparty_account_number ?? ""}
            />
          </label>
          <label>
            <span>Opis sadrži</span>
            <input
              name="description_contains"
              placeholder="npr. ATM, Naknada, POREZ"
              defaultValue={selectedRule?.description_contains ?? ""}
            />
          </label>
          <label>
            <span>Šifra plaćanja</span>
            <input name="payment_code" placeholder="npr. 220" defaultValue={selectedRule?.payment_code ?? ""} />
          </label>
          <label>
            <span>Poziv sadrži</span>
            <input
              name="reference_contains"
              placeholder="dio poziva na broj"
              defaultValue={selectedRule?.reference_contains ?? ""}
            />
          </label>
          <label>
            <span>Konto</span>
            <AccountSearchSelect name="account_code" required defaultValue={selectedAccountCode}>
              <option value="">Izaberite konto</option>
              {accountOptions.map((account) => (
                <option key={`${account.sifra}-${account.id}`} value={account.sifra}>
                  {account.sifra} - {account.naziv}
                </option>
              ))}
            </AccountSearchSelect>
          </label>
        </RuleEditor>
      </section>

      <section className="admin-panel">
        <div className="section-title-row">
          <div>
            <h3>Aktivna pravila</h3>
            <p>Svi popunjeni uslovi moraju odgovarati istoj stavci. Šablon se koristi ako nema odgovarajućeg pravila firme ili agencije.</p>
          </div>
          <Link className="secondary-button compact-button" href="/agencija/izvodi/obrada">
            Obradi stavke
          </Link>
        </div>

        {rules.length === 0 ? (
          <p className="empty-state">Još nema zapamćenih pravila. Pri čuvanju stavke izaberite pamćenje pravila ili dodajte pravilo iznad.</p>
        ) : (
          <div className="responsive-table">
            <table className="bank-table">
              <thead>
                <tr>
                  <th scope="col">Žiro račun</th>
                  <th scope="col">Smjer</th>
                  <th scope="col">Uslovi</th>
                  <th scope="col">Primjena</th>
                  <th scope="col" className="bank-amount">Prioritet</th>
                  <th scope="col">Konto</th>
                  <th scope="col">Partner</th>
                  <th scope="col" className="bank-amount">Upotreba</th>
                  <th scope="col">Zadnji put</th>
                  <th scope="col">Akcija</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td data-label="Žiro račun">
                      <strong>{rule.counterparty_account_number ?? "-"}</strong>
                      <small>{rule.counterparty_account_number_normalized ?? ""}</small>
                    </td>
                    <td data-label="Smjer">{directionLabels[rule.direction] ?? rule.direction}</td>
                    <td data-label="Uslovi">
                      {rule.description_contains ? <small>Opis: {rule.description_contains}</small> : null}
                      {rule.payment_code ? <small>Šifra: {rule.payment_code}</small> : null}
                      {rule.reference_contains ? <small>Poziv: {rule.reference_contains}</small> : null}
                      {!rule.description_contains && !rule.payment_code && !rule.reference_contains ? (
                        <small>Samo žiro račun</small>
                      ) : null}
                    </td>
                    <td data-label="Primjena">{rule.firma_id ? "Firma" : "Agencija"}</td>
                    <td data-label="Prioritet" className="bank-amount">{rule.priority}</td>
                    <td data-label="Konto">
                      <strong>{rule.account_code ?? rule.account.sifra}</strong>
                      <small>{rule.account.naziv}</small>
                    </td>
                    <td data-label="Partner">
                      {rule.partner ? (
                        <>
                          <strong>{rule.partner.naziv}</strong>
                          <small>{rule.partner.pib}</small>
                        </>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td data-label="Upotreba" className="bank-amount">{rule.times_used}</td>
                    <td data-label="Zadnji put">{rule.last_used_at ? displayDate(rule.last_used_at) : "-"}</td>
                    <td data-label="Akcija">
                      <div className="table-actions">
                        <Link href={`/agencija/izvodi/pravila?pravilo=${rule.id}`}>Ispravi</Link>
                        <form action={deleteBankPostingRule}>
                          <input name="rule_id" type="hidden" value={rule.id} />
                          <button className="table-button table-button-danger" type="submit">
                            Obriši
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
