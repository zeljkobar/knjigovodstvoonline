import type { automationOverview } from "@/lib/automation-access";
import { serviceNames } from "@/lib/subscription-catalog";

const quantity = (n: number | null) => n === null ? "Bez limita" : n;
export function AutomationQuotas({ quotas, firms }: {
  quotas: Awaited<ReturnType<typeof automationOverview>>["quotas"];
  firms: { id: string; naziv: string }[];
}) {
  const names = new Map(firms.map(f => [f.id, f.naziv]));
  return <>
    <p>Jedno mjesto pokriva jednu firmu. Prijem i knjiženje izvoda koriste isto mjesto. OneDrive pokriva i izvode i KUF.</p>
    <div className="table-wrap"><table>
      <thead><tr><th>Usluga</th><th>Osnovna kvota</th><th>Dodatna mjesta</th><th>Za određene firme</th>
        <th>Ugovoreno</th><th>Iskorišćeno</th><th>Slobodno za druge firme</th></tr></thead>
      <tbody>{quotas.map(q => <tr key={q.code}>
        <th>{serviceNames[q.code]}</th><td>{quantity(q.included)}</td><td>{quantity(q.extra)}</td>
        <td>{q.dedicated.length}</td><td>{quantity(q.total)}</td>
        <td><AutomationUsage q={q} names={names}/></td>
        <td>{q.limit === null ? "Bez limita" : q.limit - q.sharedUsed}</td>
      </tr>)}</tbody>
    </table></div>
    <p className="muted-text">Mjesto je zauzeto dok je firma odabrana i ima odobrenje, čak i ako podešavanje još traje. Pri smanjenju kvote prednost imaju ranije dodjele.</p>
  </>;
}

export function AutomationUsage({ q, names }: {
  q: Awaited<ReturnType<typeof automationOverview>>["quotas"][number];
  names: Map<string, string>;
}) {
  return q.selected.size ? <details><summary>{q.used.size} {q.selected.size > q.used.size && " · na čekanju " + (q.selected.size - q.used.size)}</summary>
          <ul>{[...q.selected].map(id => <li key={id}>{names.get(id)}
            {q.used.has(id) ? "" : " · " + q.reason(id)}</li>)}</ul></details> : 0;
}
