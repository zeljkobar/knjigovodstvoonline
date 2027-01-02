import { requireAnyRole } from "@/lib/auth";
import { requirePermissionForUser } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";
import { prisma } from "@/lib/prisma";
export default async function Shortages() {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { firmaId, poslovnaGodinaId } = await readWorkContext();
  if (!user.agencija_id || !firmaId || !poslovnaGodinaId) return <p>Izaberite firmu i godinu.</p>;
  await requirePermissionForUser(user, { firmaId, modul: "izlazni_racuni", akcija: "view" });
  const where = {
    firma_id: firmaId,
    agencija_id: user.agencija_id,
    poslovna_godina_id: poslovnaGodinaId,
    status: "POSTED",
    is_deleted: false,
  };
  const select = { id: true, datum: true, interni_broj: true, nalog: { select: { sifra: true } } };
  const [counts, writeOffs] = await Promise.all([
    prisma.popisRobe.findMany({
      where: { ...where, kif_manjak: { some: {} } },
      select: { ...select, kif_manjak: { orderBy: { stopa: "desc" } } },
    }),
    prisma.otpisRobe.findMany({
      where: { ...where, kif_otpis: { some: {} } },
      select: { ...select, kif_otpis: { orderBy: { stopa: "desc" } } },
    }),
  ]);
  const docs = [...counts, ...writeOffs.map((c) => ({ ...c, kif_manjak: c.kif_otpis }))].sort(
    (a, b) => b.datum.getTime() - a.datum.getTime(),
  );
  return (
    <section className="admin-panel">
      <h2>KIF · PDV na manjkove i otpise</h2>
      <p className="admin-hint">
        Datum dokumenta određuje PDV period. Ispravke se rade kroz izvorni dokument. Iznosi su u eurima.
      </p>
      <div className="table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              {["Dokument", "Datum", "Nalog", "Stopa", "Osnovica", "PDV", "Ukupno", "Konto"].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          {docs.map((c) => (
            <tbody id={c.id} key={c.id}>
              {c.kif_manjak.map((l) => (
                <tr key={l.stopa}>
                  <td>{c.interni_broj}</td>
                  <td>{c.datum.toLocaleDateString("sr-Latn-ME")}</td>
                  <td>{c.nalog?.sifra}</td>
                  <td>{l.stopa}%</td>
                  {[l.osnovica, l.pdv, l.osnovica.plus(l.pdv)].map((n, i) => (
                    <td key={i}>{n.toFixed(2).replace(".", ",")}</td>
                  ))}
                  <td>{l.konto}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {!docs.length && <p>Nema oporezivih manjkova ili otpisa.</p>}
    </section>
  );
}
