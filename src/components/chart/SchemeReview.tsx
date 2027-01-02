import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { ChartMap } from "@/lib/chart-mapping";
import { reviewSchemes, settings } from "@/lib/chart-review";

export async function SchemeReview({agency,firm,map}:{agency:string;firm:string;map:ChartMap}) {
  const {checked,issues}=await reviewSchemes(prisma,agency,firm,map);
  return <section className="admin-panel">
    <details><summary>Provjera šema knjiženja i obrazaca · {issues.length} za pregled</summary>
      <p>Provjereno je {checked} veza. Pregled obuhvata izvorni plan, šablone, ranije godine i stare obrasce. {map.to>1&&<Link href={"/agencija/podesavanja/seme-knjizenja?nivo=company&plan="+map.to}>Provjerite spremnost firme za ciljni plan</Link>}</p>
      {[...new Set(issues.map(i=>i.module))].map(module=>{
        const rows=issues.filter(i=>i.module===module);
        return <details key={module}>
          <summary>{module} · {rows.length}</summary>
          <Link href={"/agencija/"+settings[module]}>Otvori podešavanja</Link>
          <div className="table-wrap"><table className="admin-table"><thead><tr><th>Polje</th><th>Izvor</th><th>Promjene i mogući ciljevi</th><th>Razlog</th></tr></thead>
            <tbody>{rows.map(({field,code,target,reason},i)=><tr key={i}>
              <td>{field}</td><td>{code}</td><td>{target}</td><td>{reason}</td>
            </tr>)}</tbody></table></div>
        </details>;
      })}
    </details>
    <Link href="/agencija/zavrsni-racun/uporedna-konta">Uporedni podaci za izabranu godinu</Link>
  </section>;
}
