import Link from "next/link";

export default function PayrollArchivePage() {
  return (
    <section className="admin-panel">
      <div className="panel-header">
        <h2>Arhiva obračuna plata</h2>
        <span className="status-pill">U pripremi</span>
      </div>
      <p>Postojeće obračune možete pregledati na stranici <Link href="/agencija/plate/obracun">Obračun plata</Link>.</p>
    </section>
  );
}
