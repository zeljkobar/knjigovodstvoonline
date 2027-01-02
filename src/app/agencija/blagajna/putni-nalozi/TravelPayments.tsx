import type { PutniNalog, PutnaIsplata } from "@prisma/client";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { bankPaymentFilter, nextTravelPayment } from "@/lib/travel-payments";
import { travelAmount, type TravelData } from "@/lib/travel-orders";
import { settleTravel } from "./actions";

type Order = PutniNalog & { isplate: (PutnaIsplata & { nalog: { sifra: string | null } | null })[] };
export async function TravelPayments({
  row,
  canPost,
  canBank,
  liability,
}: {
  row: Order;
  canPost: boolean;
  canBank: boolean;
  liability?: string;
}) {
  const d = row.podaci as unknown as TravelData;
  const payment = liability ? nextTravelPayment(row) : null;
  if (!payment && !row.isplate.length) return null;
  const bank =
    payment && canPost && canBank && liability
      ? await prisma.stavkaNaloga.findMany({
          where: bankPaymentFilter(row, payment.amount, liability),
          orderBy: { nalog: { datum: "desc" } },
          take: 100,
          select: { id: true, opis: true, redni_broj: true, nalog: { select: { sifra: true, datum: true } } },
        })
      : [];
  const advance = payment?.vrsta === "AKONTACIJA";
  const minDate = advance
    ? row.datum.toISOString().slice(0, 10)
    : [
        row.datum.toISOString().slice(0, 10),
        d.povratak.slice(0, 10),
        ...row.isplate.map((p) => p.datum.toISOString().slice(0, 10)),
      ]
        .sort()
        .at(-1)!;
  const hidden = (
    <>
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="firma_id" value={row.firma_id} />
      <input type="hidden" name="godina_id" value={row.poslovna_godina_id} />
      <input type="hidden" name="verzija" value={row.updated_at.toISOString()} />
      <input type="hidden" name="vrsta" value={payment?.vrsta ?? ""} />
    </>
  );
  return (
    <section className="admin-panel">
      <h3>Akontacija i isplata</h3>
      {liability && !payment && (row.nalog_id || row.isplate.some((p) => p.vrsta === "RAZLIKA")) && (
        <p role="status">Obračun je izmiren. Preostalo 0,00 €.</p>
      )}
      {row.isplate.map((p) => (
        <div key={p.id} className="table-actions">
          <span>
            {p.vrsta === "AKONTACIJA" ? "Akontacija" : p.iznos.isNegative() ? "Povrat" : "Isplata"} ·{" "}
            {p.datum.toLocaleDateString("sr-Latn-ME", { timeZone: "UTC" })} ·{" "}
            {p.iznos.abs().toFixed(2).replace(".", ",")} €
          </span>
          <Link className="table-link" href={"/agencija/nalozi/" + p.nalog_id}>
            {p.nalog?.sifra}
          </Link>
          {p.blagajna ? (
            <Link
              target="_blank"
              className="table-button"
              href={"/stampa/putni-nalozi/" + row.id + "/blagajna/" + p.id}
            >
              {p.iznos.isNegative() ? "Uplatnica" : "Isplatnica"}
            </Link>
          ) : canPost && canBank && (p.vrsta !== "AKONTACIJA" || row.isplate.length === 1) ? (
            <form action={settleTravel}>
              {hidden}
              <input type="hidden" name="veza" value={p.id} />
              <button className="table-button" name="nacin" value="odvezi">
                Ukloni vezu sa izvodom
              </button>
            </form>
          ) : null}
        </div>
      ))}
      {payment && canPost && (
        <>
          <h4>
            {advance ? "Akontacija" : payment.amount < 0 ? "Povrat viška akontacije" : "Za isplatu"} ·{" "}
            {travelAmount(Math.abs(payment.amount))} €
          </h4>
          <p>Ako je iznos već knjižen na izvodu, povežite stavku. Blagajna pravi novi nalog za gotovinu.</p>
          {canBank &&
            (bank.length ? (
              <form action={settleTravel} className="admin-form travel-post">
                {hidden}
                <label>
                  Proknjižena stavka izvoda · {liability}
                  <select name="stavka" required defaultValue="">
                    <option value="">Izaberite stavku</option>
                    {bank.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.nalog.sifra} · {b.nalog.datum.toISOString().slice(0, 10)} · red {b.redni_broj} · {b.opis}
                      </option>
                    ))}
                  </select>
                </label>
                <button name="nacin" value="izvod">
                  Poveži bez novog knjiženja
                </button>
              </form>
            ) : (
              <p>Nema slobodne stavke izvoda na kontu {liability} za taj iznos i smjer.</p>
            ))}
          <details>
            <summary>
              {payment.amount < 0
                ? "Vrati u blagajnu"
                : advance
                  ? "Isplati akontaciju iz blagajne"
                  : "Isplati iz blagajne"}
            </summary>
            <form action={settleTravel} className="admin-form travel-post">
              {hidden}
              <label>
                Datum
                <input required type="date" name="datum" min={minDate} defaultValue={minDate} />
              </label>
              <button name="nacin" value="blagajna">
                {payment.amount < 0 ? "Proknjiži uplatnicu" : "Proknjiži isplatnicu"}
              </button>
            </form>
          </details>
        </>
      )}
    </section>
  );
}
