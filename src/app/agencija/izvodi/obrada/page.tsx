import { ruleReasons } from "@/lib/bank-rule-display";
import Link from "next/link";
import {
  displayDate,
  getIzvodiContext,
  lineStatusLabels,
  MissingContext,
  money
} from "../_shared";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { ReviewQueueHeader } from "./ReviewQueueHeader";

export default async function ObradaIzvodaPage() {
  const { user, firma, godina } = await getIzvodiContext();

  if (!user.agencija_id || !firma || !godina) {
    return <MissingContext title="Obrada stavki" />;
  }

  const canUpdate = !godina.zakljucena && await hasPermission(user, {
    firmaId: firma.id, modul: "izvodi", akcija: "update"
  });
  const lines = await prisma.bankStatementLine.findMany({
    where: {
      posting_status: {
        notIn: ["READY", "IGNORED"]
      },
      bank_statement: {
        agencija_id: user.agencija_id,
        firma_id: firma.id,
        poslovna_godina_id: godina.id,
        status: {
          not: "POSTED"
        },
        is_deleted: false
      }
    },
    orderBy: [
      {
        posting_date: "desc"
      },
      {
        line_number: "asc"
      }
    ],
    include: {
      bank_statement: {
        select: {
          id: true,
          statement_number: true,
          statement_date: true,
          company_bank_account: {
            select: {
              naziv_banke: true,
              broj_racuna: true
            }
          }
        }
      },
      partner: {
        select: {
          naziv: true,
          pib: true
        }
      },
      debit_account: {
        select: {
          sifra: true,
          naziv: true
        }
      },
      credit_account: {
        select: {
          sifra: true,
          naziv: true
        }
      }
    }
  });

  const reasons = await ruleReasons(user.agencija_id, firma.id, lines, godina.id);
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>Obrada stavki</h2>
          <p>Neriješene stavke izvoda za aktivnu firmu i godinu.</p>
        </div>
      </header>

      <section className="admin-panel">
        <ReviewQueueHeader key={firma.id + godina.id} companyId={firma.id} yearId={godina.id}
          count={lines.length} canUpdate={canUpdate} />

        {lines.length === 0 ? (
          <p className="empty-state">Nema stavki izvoda za obradu.</p>
        ) : (
          <div className="responsive-table">
            <table className="bank-table">
              <thead>
                <tr>
                  <th scope="col">Izvod</th>
                  <th scope="col">Datum</th>
                  <th scope="col">Opis</th>
                  <th scope="col">Partner</th>
                  <th scope="col">Konto</th>
                  <th scope="col" className="bank-amount">Odliv</th>
                  <th scope="col" className="bank-amount">Priliv</th>
                  <th scope="col">Status</th>
                  <th scope="col">Akcija</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => {
                  const account = line.direction === "INFLOW" ? line.credit_account : line.debit_account;

                  return (
                    <tr key={line.id}>
                      <td data-label="Izvod">
                        <strong>{line.bank_statement.statement_number}</strong>
                        <small>
                          {line.bank_statement.company_bank_account.naziv_banke} ·{" "}
                          {line.bank_statement.company_bank_account.broj_racuna}
                        </small>
                      </td>
                      <td data-label="Datum">{displayDate(line.posting_date)}</td>
                      <td data-label="Opis">
                        <strong>{line.description}</strong>
                        <details className="bank-rule-reason"><summary>Zašto ovaj izbor?</summary>{reasons.get(line.id)}</details>
                        <small>
                          {line.counterparty_account_number ?? "-"}
                          {line.payment_code ? ` · šifra ${line.payment_code}` : ""}
                        </small>
                      </td>
                      <td data-label="Partner">
                        {line.partner ? (
                          <>
                            <strong>{line.partner.naziv}</strong>
                            <small>{line.partner.pib}</small>
                          </>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td data-label="Konto">{account ? `${account.sifra} - ${account.naziv}` : "-"}</td>
                      <td data-label="Odliv" className="bank-amount">{money(Number(line.outflow_amount))}</td>
                      <td data-label="Priliv" className="bank-amount">{money(Number(line.inflow_amount))}</td>
                      <td data-label="Status"><span className="status-pill">{lineStatusLabels[line.posting_status] ?? line.posting_status}</span></td>
                      <td data-label="Akcija">
                        <Link
                          className="secondary-button compact-button"
                          href={`/agencija/izvodi?izvod=${line.bank_statement.id}&tab=nalog`}
                        >
                          Otvori
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
