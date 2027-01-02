import { localDate } from "@/lib/report-format";
import Link from "next/link";
import { PdvMonthForm } from "../_components";
import { kifEntryKinds } from "@/lib/kif-pazar";
import { money, vatTransactionLabel } from "@/lib/pdv";
import { loadPdvBooks, normalizePdvMonth, requirePdvContext } from "@/lib/pdv-service";

type PageProps = {
  searchParams?: Promise<{
    mjesec?: string;
  }>;
};

export default async function IzlazniPdvPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const month = normalizePdvMonth(params?.mjesec);
  const context = await requirePdvContext("view");
  const { kifBooks } = await loadPdvBooks({
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    poslovnaGodinaId: context.poslovnaGodina.id,
    godina: context.poslovnaGodina.godina,
    mjesec: month,
    listOnly: "KIF"
  });
  const rows = kifBooks.flatMap((book) =>
    book.entries.map((entry) => ({
      ...entry,
      bookId: book.id,
      bookNumber: book.internal_kif_number,
      bookDate: book.kif_date
    }))
  );

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>Izlazni PDV</h2>
          <p>Računi i pazari ulaze u obračun po datumu KIF knjige, a oporezivi manjkovi i otpisi po datumu dokumenta.</p>
        </div>
        <PdvMonthForm action="/agencija/pdv/izlazni" month={month} />
      </header>

      <section className="admin-panel table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">KIF</th>
              <th scope="col">Datum KIF-a</th>
              <th scope="col">Račun</th>
              <th scope="col">Kupac</th>
              <th scope="col">Tip prometa</th>
              <th scope="col" className="numeric">Osnovica</th>
              <th scope="col" className="numeric">Izlazni PDV</th>
              <th scope="col" className="numeric">Ukupno</th>
              <th scope="col">Detalj</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9}>Nema izlaznog prometa za izabrani mjesec.</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="KIF">{row.bookNumber}</td>
                  <td data-label="Datum KIF-a">{localDate(row.bookDate)}</td>
                  <td data-label="Račun">
                    {row.entry_kind === kifEntryKinds.pazar
                      ? `Pazar · ${row.customer_invoice_number}`
                      : row.customer_invoice_number}
                  </td>
                  <td data-label="Kupac">
                    {row.kupac.naziv}
                    <small>{row.kupac.pib ?? ""}</small>
                  </td>
                  <td data-label="Tip prometa">
                    {row.entry_kind === kifEntryKinds.pazar
                      ? "Pazar"
                      : row.entry_kind==="WRITE_OFF"?"Otpis":row.entry_kind==="STOCK_COUNT"?"Manjak":vatTransactionLabel(row.vat_transaction_type)}
                  </td>
                  <td data-label="Osnovica" className="numeric">{money(Number(row.total_base.toString()))}</td>
                  <td data-label="Izlazni PDV" className="numeric">{money(Number(row.total_output_vat.toString()))}</td>
                  <td data-label="Ukupno" className="numeric">{money(Number(row.total_gross.toString()))}</td>
                  <td data-label="Detalj">
                    <Link className="secondary-button" href={(row.entry_kind==="STOCK_COUNT"||row.entry_kind==="WRITE_OFF")?"/agencija/racuni/kif/manjkovi#"+row.id:`/agencija/racuni/kif/${row.bookId}`}>
                      KIF
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
