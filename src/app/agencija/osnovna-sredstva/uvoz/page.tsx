import Link from "next/link";
import { requireAnyRole } from "@/lib/auth";
import { requirePermissionForUser } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { categories } from "@/lib/scheme-catalog";
import { OpeningForm } from "./form";
export default async function Page() {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]),
    ctx = await readWorkContext();
  if (!ctx.firmaId || !ctx.poslovnaGodinaId) return <p>Izaberite firmu i godinu.</p>;
  await requirePermissionForUser(user, { firmaId: ctx.firmaId, modul: "osnovna_sredstva", akcija: "create" });
  return (
    <section className="admin-panel">
      <h2>Početno stanje osnovnih sredstava</h2>
      <p>
        <Link prefetch={false} href="/agencija/osnovna-sredstva/uvoz/obrazac">
          Preuzmi Excel obrazac
        </Link>{" "}
        · <Link href="/agencija/osnovna-sredstva">Registar</Link>
      </p>
      <p>
        Koristite datum u obliku GGGG-MM-DD, godišnju linearnu stopu u procentima i poresku grupu I–V, ACCOUNTING_AMOUNT
        za softver ili EXEMPT za zemljište. Zemljište ima stopu i ispravku nula.
      </p>
      <details>
        <summary>Šifre kategorija</summary>
        {Object.entries(categories).map(([k, n]) => (
          <p key={k}>
            {k} · {n}
          </p>
        ))}
      </details>
      <p>Do 500 kartica u jednom listu. Konta se preuzimaju iz šeme. Potražna salda se prikazuju sa minusom.</p>
      <OpeningForm firm={ctx.firmaId} year={ctx.poslovnaGodinaId} />
    </section>
  );
}
