import { localDate } from "@/lib/report-format";
import Link from "next/link";
import { PdvMonthForm } from "../_components";
import { money, vatTransactionLabel } from "@/lib/pdv";
import { loadPdvBooks, normalizePdvMonth, requirePdvContext } from "@/lib/pdv-service";

type PageProps = {
  searchParams?: Promise<{
    mjesec?: string;
  }>;
};

export default async function UlazniPdvPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const month = normalizePdvMonth(params?.mjesec);
  const context = await requirePdvContext("view");
  const { kufBooks } = await loadPdvBooks({
    agencijaId: context.agencijaId,
    firmaId: context.firma.id,
    poslovnaGodinaId: context.poslovnaGodina.id,
    godina: context.poslovnaGodina.godina,
    mjesec: month,
    listOnly: "KUF"
  });
  const rows = kufBooks.flatMap((book) =>
    book.entries.map((entry) => ({
      ...entry,
      bookId: book.id,
      bookNumber: book.internal_kuf_number,
      bookDate: book.kuf_date
    }))
  );

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>Ulazni PDV</h2>
          <p>KUF računi koji ulaze u obračun po datumu KUF knjige.</p>
        </div>
        <PdvMonthForm action="/agencija/pdv/ulazni" month={month} />
      </header>

      <section className="admin-panel table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">KUF</th>
              <th scope="col">Datum KUF-a</th>
              <th scope="col">Račun</th>
              <th scope="col">Dobavljač</th>
              <th scope="col">Tip prometa</th>
              <th scope="col" className="numeric">Osnovica</th>
              <th scope="col" className="numeric">Ulazni PDV</th>
              <th scope="col" className="numeric">Odbitni</th>
              <th scope="col" className="numeric">Neodbitni</th>
              <th scope="col">Uvoz/JCI</th>
              <th scope="col">Detalj</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11}>Nema KUF računa za izabrani mjesec.</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="KUF">{row.bookNumber}</td>
                  <td data-label="Datum KUF-a">{localDate(row.bookDate)}</td>
                  <td data-label="Račun">{row.supplier_invoice_number}</td>
                  <td data-label="Dobavljač">
                    {row.dobavljac.naziv}
                    <small>{row.dobavljac.pib ?? ""}</small>
                  </td>
                  <td data-label="Tip prometa">{vatTransactionLabel(row.vat_transaction_type)}</td>
                  <td data-label="Osnovica" className="numeric">{money(Number(row.total_base.toString()))}</td>
                  <td data-label="Ulazni PDV" className="numeric">{money(Number(row.total_input_vat.toString()))}</td>
                  <td data-label="Odbitni" className="numeric">{money(Number(row.deductible_vat.toString()))}</td>
                  <td data-label="Neodbitni" className="numeric">{money(Number(row.non_deductible_vat.toString()))}</td>
                  <td data-label="Uvoz/JCI">
                    {row.customs_declaration_number ?? "-"}
                    <small>{money(Number(row.customs_vat_amount.toString()))}</small>
                  </td>
                  <td data-label="Detalj">
                    <Link className="secondary-button" href={`/agencija/racuni/kuf/${row.bookId}`}>
                      KUF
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
