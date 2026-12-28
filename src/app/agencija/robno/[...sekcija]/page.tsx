import Link from "next/link";
import { notFound } from "next/navigation";
import { getSubNavigation } from "@/lib/navigation";
import { getInventoryContext, InventoryAccessDenied, MissingInventoryContext } from "../_shared";

const descriptions: Record<string, string> = {
  kalkulacije: "Ulazni računi, zavisni troškovi i obračun nabavnih cijena.",
  "povrat-dobavljacu": "Povrat robe i odobrenja dobavljača.",
  "izlazne-fakture": "Izrada, pregled i štampa faktura za robu i usluge.",
  "avansni-racuni": "Primljeni avansi i povezani konačni računi.",
  lager: "Raspoložive količine po artiklima i magacinima.",
  "kartica-artikla": "Ulazi, izlazi i stanje izabranog artikla.",
  "vrijednost-zaliha": "Pregled vrijednosti po magacinima i artiklima."
};

export default async function InventorySection({ params }: { params: Promise<{ sekcija: string[] }> }) {
  const { sekcija } = await params;
  const href = "/agencija/robno/" + sekcija.join("/");
  const context = await getInventoryContext("view");
  const group = getSubNavigation("robno", context.user.rola).find(
    item => item.children?.length && (item.href === href || item.children.some(child => child.href === href))
  );
  if (!group) notFound();
  const child = group.children?.find(item => item.href === href);
  const title = child?.label ?? group.label;
  if (!context.firma) return <MissingInventoryContext title={title} />;
  if (!context.allowed) return <InventoryAccessDenied title={title} />;

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Robno{child ? " / " + group.label : ""}</p>
          <h2>{title}</h2>
          <p className="muted-text">Firma: {context.firma.naziv}</p>
        </div>
        {child && <Link className="secondary-button" href={group.href}>{group.label}</Link>}
      </header>
      {child ? (
        <section className="admin-panel"><p className="empty-state">Ova stranica je u pripremi.</p></section>
      ) : (
        <nav aria-label={title} className="inventory-codebook-grid">
          {group.children?.map(item => (
            <Link key={item.href} href={item.href} className="inventory-codebook-card">
              <strong>{item.label}</strong>
              <small>{descriptions[item.href.split("/").pop()!] ?? "U pripremi"}</small>
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
