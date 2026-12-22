import Link from "next/link";
import { AutomationQuotas } from "@/components/AutomationQuotas";
import { countedFirms } from "@/lib/agency-capacity";
import { requireRole } from "@/lib/auth";
import { automationConfiguration, automationOverview } from "@/lib/automation-access";
import { accountingChecksEnabled } from "@/lib/module-access";
import { prisma } from "@/lib/prisma";
import { serviceNames } from "@/lib/subscription-catalog";
import { podgoricaBusinessDate } from "@/lib/subscription-policy";
import { readWorkContext } from "@/lib/work-context";
import { assignAutomation } from "./actions";

const settings = {
  SEP_NOCNI: "/agencija/podesavanja/sep-automatika",
  AUTO_IZVODI: "/agencija/izvodi/podesavanja",
  AUTO_DOKUMENTACIJA: "/agencija/izvodi/podesavanja",
  ONEDRIVE: "/agencija/dokumentacija"
};
const messages: Record<string, string> = {
  sacuvano: "Izbor je sačuvan.", kontekst: "Ponovo izaberite firmu.",
  kvota: "Dodjela nije sačuvana. Provjerite slobodna mjesta i odobrenje za izabranu firmu."
};

export default async function AutomationPage({ searchParams }: { searchParams: Promise<{ poruka?: string }> }) {
  const user = await requireRole("admin_agencije");
  const agency = user.agencija_id!;
  const { firmaId } = await readWorkContext();
  const { poruka } = await searchParams;
  const day = podgoricaBusinessDate();
  const [overview, firms, config] = await Promise.all([
    automationOverview(prisma, agency, day),
    prisma.firma.findMany({ where: { agencija_id: agency, ...countedFirms(day) },
      select: { id: true, naziv: true }, orderBy: { naziv: "asc" } }),
    firmaId ? automationConfiguration(prisma, agency, firmaId) : null
  ]);
  const firm = firms.find(f => f.id === firmaId);
  return <div className="admin-stack">
    <header className="admin-header"><div><p className="eyebrow">Podešavanja</p><h1>Automatizacije i kvote</h1></div></header>
    {poruka && messages[poruka] && <p role="status" className="admin-message">{messages[poruka]}</p>}
    {!accountingChecksEnabled() && <p className="admin-message">Priprema dodjela. Do uključivanja provjera pretplate pozadinski poslovi koriste postojeća operativna podešavanja.</p>}
    {!overview.active && <p className="admin-message">Nema aktivnog ugovora za dodjelu mjesta.</p>}
    <section className="admin-panel"><h2>Agencija</h2><AutomationQuotas quotas={overview.quotas} firms={firms}/></section>
    <section className="admin-panel"><h2>{firm?.naziv ?? "Izaberite aktivnu firmu u gornjoj traci"}</h2>
      {firm && config && <>
        <p>Dodijelite mjesto i provjerite postavke. Uklanjanje dodjele čuva naloge, sertifikate i foldere.</p>
        <div className="table-wrap"><table><thead><tr><th>Usluga</th><th>Dodjela</th><th>Veza i postavke</th><th>Radnja</th></tr></thead>
          <tbody>{overview.quotas.map(q => {
            const chosen = q.selected.has(firm.id);
            const reason = overview.reason(q.code, firm.id);
            return <tr key={q.code}><th>{serviceNames[q.code]}</th><td>{reason ?? (chosen ? "Dodijeljeno" : "Nije dodijeljeno")}</td>
              <td><Link href={settings[q.code]}>{config[q.code] ? "Podešeno" : "Provjerite postavke"}</Link>
                {q.code === "ONEDRIVE" && <> · <Link href={settings.AUTO_IZVODI}>Arhiva izvoda</Link></>}</td>
              <td><form action={assignAutomation}>
                <input type="hidden" name="usluga" value={q.code}/><input type="hidden" name="firma_id" value={firm.id}/>
                <button className="table-button" name="izbor" value={chosen ? "ne" : "da"} disabled={!chosen && !!reason}>
                  {chosen ? "Oslobodi mjesto" : "Dodijeli mjesto"}</button>
              </form></td></tr>;
          })}</tbody></table></div>
      </>}
    </section>
  </div>;
}
