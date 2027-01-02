import { podgoricaBusinessDate } from "@/lib/direct-portal-policy";
import { JournalShortcuts } from "../JournalShortcuts";
import { journalTypeScope } from "@/lib/journal-type-scope";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DatedJournalForm } from "./DatedJournalForm";
import { mergeCompanyAccountPlan } from "@/lib/account-plan";
import { requireAnyRole } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

type NoviNalogPageProps = {
  searchParams?: Promise<{
    detalj?: string;
    poruka?: string;
  }>;
};

const poruke: Record<string, string> = {
  datum_godine: "Datum naloga mora pripadati izabranoj poslovnoj godini.",
  plan_promijenjen: "Period plana je promijenjen. Provjerite datum i ponovo izaberite konta.",
  nalog_obavezno: "Izaberite firmu, godinu, vrstu naloga i datum.",
  godina_zakljucena: "Poslovna godina je zaključena.",
  pocetno_postoji: "Za izabranu firmu i godinu već postoji nalog početnog stanja.",
  stavke_obavezne: "Nalog mora imati bar jednu stavku.",
  stavke_nevalidne: "Provjerite konta i iznose na stavkama.",
  stavka_iznos: "Unesite iznos u samo jedno polje po stavci, „Duguje“ ili „Potražuje“.",
  vrsta_nevalidna: "Vrsta naloga nije validna.",
  konto_nevalidno: "Konto ne postoji ili je deaktivirano za firmu.",
  partner_obavezan: "Za analitičko konto morate izabrati partnera.",
  poslovna_jedinica_nevalidna: "Poslovna jedinica nije dostupna u izabranoj firmi.",
  nalog_greska: "Nalog nije sačuvan.",
  prava: "Nemate pravo za kreiranje naloga ove firme."
};

const iso = (date: Date) => date.toISOString().slice(0, 10);

export default async function NoviNalogPage({ searchParams }: NoviNalogPageProps) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const params = await searchParams;
  const message =
    params?.poruka === "partner_obavezan" && params.detalj
      ? `Analitika za konto ${params.detalj} je obavezna.`
      : params?.poruka
        ? poruke[params.poruka]
        : null;
  const workContext = await readWorkContext();

  if (!user.agencija_id) {
    return null;
  }

  const activeCompany = workContext.firmaId
    ? await prisma.firma.findFirst({
        where: {
          id: workContext.firmaId,
          agencija_id: user.agencija_id,
          is_deleted: false,
          aktivan: true,
          ...(user.rola === "admin_agencije"
            ? {}
            : {
                korisnici: {
                  some: {
                    korisnik_id: user.id,
                    is_deleted: false
                  }
                }
              })
        },
        select: {
          id: true,
          naziv: true,
          agencija_id: true
        }
      })
    : null;

  if (
    activeCompany &&
    !(await hasPermission(user, {
      firmaId: activeCompany.id,
      modul: "nalozi",
      akcija: "create"
    }))
  ) {
    redirect("/agencija?greska=prava");
  }

  const canPost = activeCompany
    ? await hasPermission(user, { firmaId: activeCompany.id, modul: "nalozi", akcija: "post" })
    : false;

  const activeYear =
    activeCompany && workContext.poslovnaGodinaId
      ? await prisma.poslovnaGodina.findFirst({
          where: {
            id: workContext.poslovnaGodinaId,
            firma_id: activeCompany.id
          },
          select: {
            id: true,
            godina: true,
            datum_od: true,
            datum_do: true,
            zakljucena: true
          }
        })
      : null;

  const today = podgoricaBusinessDate();
  const initialDate = iso(activeYear && (today < activeYear.datum_od || today > activeYear.datum_do)
    ? activeYear.datum_od : today);
  const plans = activeYear ? await prisma.kontniPlan.findMany({
    where: { AND: [
      { OR: [{ datum_od: null }, { datum_od: { lte: activeYear.datum_do } }] },
      { OR: [{ datum_do: null }, { datum_do: { gte: activeYear.datum_od } }] }
    ] }
  }) : [];
  const plan_id = { in: plans.map(p => p.id) };
  const [journalTypes, base, local] = activeCompany && activeYear ? await Promise.all([
    prisma.vrstaNaloga.findMany({
      where: { aktivan: true, ...journalTypeScope(user.agencija_id, activeCompany.id),
        ...(plans.every(plan => plan.id !== 1) ? { sifra: { not: "FINAL_ACCOUNT" } } : {}) },
      orderBy: { naziv: "asc" },
      select: { id: true, sifra: true, naziv: true, prefiks: true }
    }),
    prisma.konto.findMany({ where: { plan_id, aktivan: true, tip_konta: "analiticko" } }),
    prisma.firmaKonto.findMany({ where: { plan_id, firma_id: activeCompany.id } })
  ]) : [[], [], []];
  const editions = plans.map(plan => ({
    id: plan.id,
    name: plan.naziv,
    from: iso(plan.datum_od ?? activeYear!.datum_od),
    to: iso(plan.datum_do ?? activeYear!.datum_do),
    accounts: mergeCompanyAccountPlan(
      base.filter(a => a.plan_id === plan.id), local.filter(a => a.plan_id === plan.id)
    ).filter(a => a.aktivan && a.tip_konta === "analiticko")
      .map(({ sifra, naziv, analitika_obavezna }) => ({ sifra, naziv, analitika_obavezna }))
  }));
  const businessUnits = activeCompany
    ? await prisma.poslovnaJedinica.findMany({
        where: {
          agencija_id: user.agencija_id,
          firma_id: activeCompany.id,
          aktivna: true,
          is_deleted: false
        },
        select: { id: true, sifra: true, naziv: true },
        orderBy: { sifra: "asc" }
      })
    : [];

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>Novi nalog</h2>
        </div>
        <Link className="table-link" href="/agencija/nalozi">
          Pregled naloga
        </Link>
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      {!activeCompany || !activeYear ? (
        <section className="admin-panel">
          <h3>Izaberite firmu i poslovnu godinu</h3>
          <p className="empty-state">
            Novi nalog se unosi za aktivnu firmu i godinu iz gornje trake.
          </p>
        </section>
      ) : activeYear.zakljucena ? (
        <section className="admin-panel">
          <h3>Godina je zaključena</h3>
          <p className="empty-state">
            Za {activeCompany.naziv} / {activeYear.godina} nije moguće unositi naloge.
          </p>
        </section>
      ) : (
        <DatedJournalForm editions={editions} initialDate={initialDate}>
          <input name="firma_id" type="hidden" value={activeCompany.id} />
          <input name="poslovna_godina_id" type="hidden" value={activeYear.id} />

          <section className="admin-form-section">
            <div className="panel-header">
              <h3>Zaglavlje</h3>
              <JournalShortcuts canPost={canPost} />
            </div>
            <div className="admin-form journal-header-form">
              <label>
                <span>Vrsta naloga</span>
                <select name="vrsta_naloga_id" required>
                  {journalTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.naziv} {type.prefiks ? `(${type.prefiks})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Datum naloga</span>
                <input defaultValue={initialDate} min={iso(activeYear.datum_od)} max={iso(activeYear.datum_do)} name="datum" required type="date" />
              </label>
              {businessUnits.length > 0 ? (
                <label>
                  <span>Poslovna jedinica</span>
                  <select name="poslovna_jedinica_id">
                    <option value="">Bez poslovne jedinice</option>
                    {businessUnits.map((unit) => (
                      <option key={unit.id} value={unit.id}>{unit.sifra} · {unit.naziv}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label>
                <span>Opis naloga</span>
                <input name="opis" placeholder="npr. Ručni nalog za korekciju" />
              </label>
            </div>
          </section>

        </DatedJournalForm>
      )}
    </div>
  );
}
