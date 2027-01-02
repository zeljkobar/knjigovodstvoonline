import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { getSubNavigation } from "@/lib/navigation";
import { canManageSecurity } from "@/lib/two-factor";

const groups = [
  { title: "Agencija i pristup", paths: ["agencija", "bezbjednost", "pretplata", "uputstva-administratora"] },
  { title: "Pošta i automatizacija", paths: ["mail-nalozi", "email", "sep", "sep-automatika", "automatizacije"] },
  { title: "Knjigovodstvo", paths: ["kontni-plan", "mapiranje-konta", "seme-knjizenja", "podrazumijevana-konta", "pdv-stope", "vrste-naloga"] },
  { title: "Poslovanje", paths: ["sifarnici", "poslovne-jedinice", "magacini", "fiskalizacija"] }
];

export default async function SystemPage() {
  const user = await requireRole("admin_agencije");
  const items = getSubNavigation("podesavanja", user.rola, new Set(), [], canManageSecurity(user));
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div><p className="eyebrow">Podešavanja</p><h1>Sistem</h1></div>
      </header>
      <div className="settings-groups">
        {groups.map(group => (
          <section className="admin-card" key={group.title}>
            <h2>{group.title}</h2>
            {group.paths.map(path => {
              const item = items.find(entry => entry.href.endsWith("/" + path));
              return item && (
                <Link key={path} href={item.href} prefetch={false}>{item.label}<span aria-hidden="true">›</span></Link>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
