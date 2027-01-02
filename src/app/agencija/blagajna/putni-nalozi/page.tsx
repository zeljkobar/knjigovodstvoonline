import { TravelPayments } from "./TravelPayments";
import { TravelEditor } from "./TravelEditor";
import { effectiveTravelSettings } from "@/lib/posting-template";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { jobPositions } from "@/lib/job-positions";
import { travelRoutes } from "@/lib/travel-route-store";
import { travelCosts, travelAmount, travelDefaults, type TravelData, type TravelSettings } from "@/lib/travel-orders";
import { travelContext, travelPath } from "./context";
import TravelForm from "./TravelForm";
import PostTravelButton from "./PostTravelButton";
import { PartnerSearchInput } from "@/components/PartnerSearchInput";
import { saveTravel, postTravel } from "./actions";
import TravelInputForm from "./TravelInputForm";
export default async function TravelPage({
  searchParams,
}: {
  searchParams: Promise<{
    id?: string;
    novi?: string;
    greska?: string;
    poruka?: string;
    strana?: string;
    q?: string;
  }>;
}) {
  const c = await travelContext(),
    p = await searchParams;
  const scope = {
    agencija_id: c.agencyId,
    firma_id: c.firma.id,
    poslovna_godina_id: c.godina.id,
    is_deleted: false,
  };
  const page = Math.max(1, Math.min(100000, Math.trunc(Number(p.strana)) || 1));
  const where = {
    ...scope,
    ...(p.q ? { broj: { contains: p.q.slice(0, 80), mode: "insensitive" as const } } : {}),
  };
  const [rows, count, create, update, remove] = await Promise.all([
    prisma.putniNalog.findMany({
      where,
      include:{isplate:{where:{is_deleted:false},select:{id:true}}},
      orderBy: [{ datum: "desc" }, { created_at: "desc" }],
      take: 30,
      skip: (page - 1) * 30,
    }),
    prisma.putniNalog.count({ where }),
    ...(["create", "update", "delete"] as const).map((akcija) =>
      hasPermission(c.user, { firmaId: c.firma.id, modul: "putni_nalozi", akcija }),
    ),
  ]);
  const canPost =
    (await hasPermission(c.user, { firmaId: c.firma.id, modul: "putni_nalozi", akcija: "post" })) &&
    (await hasPermission(c.user, { firmaId: c.firma.id, modul: "nalozi", akcija: "post" }));
  const units = await prisma.poslovnaJedinica.findMany({
    where: { firma_id: c.firma.id, agencija_id: c.agencyId, aktivna: true, is_deleted: false },
    select: { id: true, naziv: true },
    orderBy: { naziv: "asc" },
  });
  const editing = !!p.id || p.novi === "1";
  const selected = p.id
    ? await prisma.putniNalog.findFirst({
        where: {
          id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.id)
            ? p.id
            : "00000000-0000-0000-0000-000000000000",
          ...scope,
        },
        include:{isplate:{where:{is_deleted:false},include:{nalog:{select:{sifra:true}}},orderBy:{datum:"asc"}}},
      })
    : null;
  const [workers, routes, settings, jobs] = editing
    ? await Promise.all([
        prisma.plateRadnik.findMany({
          where: { agencija_id: c.agencyId, firma_id: c.firma.id, is_deleted: false },
          select: { id: true, ime: true, prezime: true, radno_mjesto: true, radno_mjesto_id: true },
          orderBy: [{ prezime: "asc" }, { ime: "asc" }],
        }),
        travelRoutes(c.agencyId),
        effectiveTravelSettings(prisma, c.firma.id,c.godina.id),
        jobPositions(c.agencyId),
      ])
    : [[], [], null, []];
  const scheme=(settings?.podaci as unknown as TravelSettings|undefined)?.knjizenje;
  const data=selected?.podaci as unknown as TravelData|undefined;
  const onlyKuf=!!data && !data.ukupno && travelCosts(data.troskovi).kuf>0;
  const canPay=canPost&&!c.godina.zakljucena;
  const payments=selected?await TravelPayments({row:selected,canPost:canPay,liability:scheme?.blagajna?scheme.obaveza:undefined,
    canBank:canPay&&await hasPermission(c.user,{firmaId:c.firma.id,modul:"izvodi",akcija:"view"})}):null;
  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h1>Putni nalozi</h1>
          <p>
            {c.firma.naziv} · {c.godina.godina}
          </p>
        </div>
        <div className="table-actions">
          {create && !c.godina.zakljucena && (!editing || selected) ? (
            <Link className="primary-link" href={`${travelPath}?novi=1`}>
              Novi putni nalog
            </Link>
          ) : null}
          {editing ? (
            <Link className="table-button" href={travelPath}>
              Spisak naloga
            </Link>
          ) : null}
          <Link className="table-button" href={`${travelPath}/relacije`}>
            Relacije
          </Link>
          {c.user.rola === "admin_agencije" ? (
            <Link className="table-button" href={`${travelPath}/podesavanja`}>
              Podešavanja
            </Link>
          ) : null}
        </div>
      </header>
      {p.greska ? (
        <p role="alert" className="admin-message">
          {p.greska}
        </p>
      ) : p.poruka ? (
        <p role="status" className="admin-message">
          {p.poruka}
        </p>
      ) : null}
      {c.godina.zakljucena ? (
        <p className="admin-message">Poslovna godina je zaključana. Dostupni su pregled i štampa.</p>
      ) : null}
      {editing ? (
        <section className="admin-panel">
          <h2>{selected ? `Nalog ${selected.broj}` : "Novi putni nalog"}</h2>
          <TravelEditor key={selected?.updated_at.toISOString()??"new"} actions={<>
          {selected?.nalog_id ? (
            <p role="status">
              Proknjižen putni nalog —{" "}
              <Link href={`/agencija/nalozi/${selected.nalog_id}`}>Otvori nalog za knjiženje</Link>. Izmjene i
              brisanje su zaključani.
            </p>
          ) : onlyKuf && selected?.status==="COMPLETED" ? <p className="admin-note">Svi troškovi su već u KUF-u. Nema obaveze ni naloga PN.</p> : selected?.status === "COMPLETED" && canPost && !c.godina.zakljucena ? (
            <TravelInputForm action={postTravel} className="admin-form travel-post">
              <h3 className="form-wide">Knjiženje obračuna</h3>
              <p className="form-wide">
                Troškovi i obaveza prema zaposlenom iznose{" "}
                {travelAmount((selected.podaci as unknown as TravelData).ukupno)} EUR. Akontacija i isplata knjiže
                se zasebno. Knjiži se posljednji sačuvani obračun. Prvo sačuvajte eventualne izmjene.
              </p>
              <input type="hidden" name="id" value={selected.id} />
              <input type="hidden" name="firma_id" value={c.firma.id} />
              <input type="hidden" name="godina_id" value={c.godina.id} />
              <input type="hidden" name="verzija" value={selected.updated_at.toISOString()} />
              <label>
                Datum knjiženja (određuje godinu)
                <input
                  type="date"
                  name="datum_knjizenja"
                  required
                  defaultValue={(selected.podaci as unknown as TravelData).povratak.slice(0, 10)}
                />
              </label>
              {!scheme?.ino && <PartnerSearchInput name="komitent_id" label="Zaposleni kao partner" />}
              {units.length ? (
                <label>
                  Poslovna jedinica
                  <select name="poslovna_jedinica_id">
                    <option value="">Bez poslovne jedinice</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.naziv}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <PostTravelButton />
            </TravelInputForm>
          ) : null}
          {payments}
          </>}>
          {p.id && !selected ? (
            <p>Nalog nije pronađen u izabranom kontekstu.</p>
          ) : (
            <TravelForm
              key={selected?.updated_at.toISOString() ?? "new"}
              firmaId={c.firma.id}
              godinaId={c.godina.id}
              year={c.godina.godina}
              workers={workers.map((w) => ({
                ...w,
                pozicija: jobs.find((j) => j.id === w.radno_mjesto_id)?.naziv ?? w.radno_mjesto ?? "",
              }))}
              routes={routes}
              settings={settings ? (settings.podaci as unknown as TravelSettings) : travelDefaults}
              paidAdvance={!!selected?.isplate.length}
              canSave={!selected?.nalog_id && !selected?.isplate.some(p=>p.vrsta==="RAZLIKA") && !c.godina.zakljucena && (selected ? update : create)}
              record={
                selected
                  ? {
                      id: selected.id,
                      broj: selected.broj,
                      datum: selected.datum.toISOString().slice(0, 10),
                      status: selected.status,
                      verzija: selected.updated_at.toISOString(),
                      data: selected.podaci as unknown as TravelData,
                    }
                  : undefined
              }
            />
          )}
          </TravelEditor>
          {selected ? (
            <div className="table-actions">
              <Link className="table-button" target="_blank" href={`/stampa/putni-nalozi/${selected.id}`}>
                Pregled / štampa
              </Link>
              <Link className="table-button" href={travelPath}>
                Zatvori obrazac
              </Link>
            </div>
          ) : null}
        </section>
      ) : null}
      <section className="admin-panel">
        <div className="panel-header">
          <h2>Spisak naloga</h2>
          <span>{count} ukupno</span>
        </div>
        <form className="admin-form travel-search">
          <label>
            Pretraga po broju
            <input name="q" defaultValue={p.q} maxLength={80} />
          </label>
          <button type="submit">Pretraži</button>
          {p.q ? (
            <Link className="table-button" href={travelPath}>
              Poništi
            </Link>
          ) : null}
        </form>
        <div className="table-wrap">
          <table className="admin-table travel-list">
            <thead>
              <tr>
                <th>Broj / datum</th>
                <th>Zaposleni</th>
                <th>Odredište</th>
                <th>Status</th>
                <th className="amount">Ukupno EUR</th>
                <th>Radnje</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const d = r.podaci as unknown as TravelData;
                return (
                  <tr key={r.id}>
                    <td data-label="Broj / datum">
                      <strong>{r.broj}</strong>
                      <small>{r.datum.toLocaleDateString("sr-Latn-ME", { timeZone: "UTC" })}</small>
                    </td>
                    <td data-label="Zaposleni">{d.radnik}</td>
                    <td data-label="Odredište">{d.odrediste}</td>
                    <td data-label="Status">
                      <span
                        className={`status-pill status-pill--${r.nalog_id ? "success" : r.status === "DRAFT" ? "muted" : "info"}`}
                      >
                        {r.nalog_id ? "Proknjižen" : r.status === "DRAFT" ? "Nacrt" : "Završen obračun"}
                      </span>
                    </td>
                    <td className="amount" data-label="Ukupno EUR">
                      {travelAmount(d.ukupno)}
                    </td>
                    <td data-label="Radnje">
                      <div className="table-actions">
                        <Link className="table-button" href={`${travelPath}?id=${r.id}`}>
                          Otvori
                        </Link>
                        <Link className="table-button" target="_blank" href={`/stampa/putni-nalozi/${r.id}`}>
                          Štampa
                        </Link>
                        {remove && !r.nalog_id && !r.isplate.length && !c.godina.zakljucena ? (
                          <form action={saveTravel}>
                            <input type="hidden" name="firma_id" value={c.firma.id} />
                            <input type="hidden" name="godina_id" value={c.godina.id} />
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="verzija" value={r.updated_at.toISOString()} />
                            <button name="akcija" value="obrisi" className="table-button table-button-danger">
                              Obriši
                            </button>
                          </form>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!rows.length ? (
                <tr>
                  <td colSpan={6}>{p.q ? "Nema naloga za uneseni broj." : "Nema putnih naloga."}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {(page > 1 || count > 30) && (
          <div className="table-actions travel-pages">
            {page > 1 ? (
              <Link href={`${travelPath}?strana=${page - 1}&q=${encodeURIComponent(p.q ?? "")}`}>Prethodna</Link>
            ) : null}
            <span>Strana {page}</span>
            {page * 30 < count ? (
              <Link href={`${travelPath}?strana=${page + 1}&q=${encodeURIComponent(p.q ?? "")}`}>Sljedeća</Link>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
