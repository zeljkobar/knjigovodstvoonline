import Link from "next/link";
import { requireAnyRole } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { readWorkContext } from "@/lib/work-context";

const books = [
  { code: "KIF", name: "Knjiga izlaznih faktura", module: "izlazni_racuni", href: "/agencija/racuni/pregled-kif" },
  { code: "KUF", name: "Knjiga ulaznih faktura", module: "ulazni_racuni", href: "/agencija/racuni/pregled-kuf" }
] as const;

export default async function RacuniPage() {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const { firmaId, poslovnaGodinaId } = await readWorkContext();
  const ready = firmaId && poslovnaGodinaId;
  const allowed = ready
    ? await Promise.all(books.map(book => hasPermission(user, { firmaId, modul: book.module, akcija: "view" })))
    : [];

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <h1>KIF/KUF</h1>
      </header>
      {allowed.some(Boolean) ? (
        <div className="metric-grid">
          {books.map((book, index) => allowed[index] && (
            <Link className="admin-card book-link" href={book.href} key={book.code}>
              <span>{book.code}</span>
              <h2>{book.name}</h2>
              <span aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
      ) : (
        <p className="admin-message">
          {ready ? "Nemate pravo pregleda knjiga ove firme." : "Izaberite firmu i poslovnu godinu u gornjoj traci."}
        </p>
      )}
    </div>
  );
}
