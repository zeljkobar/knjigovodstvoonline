import {TerminationFields} from "./TerminationFields";
import {terminationTypes,type TerminationType} from "@/lib/employment-termination";
import styles from "./employees.module.css";
import {jobPositions} from "@/lib/job-positions";
import {EmploymentFields} from "./EmploymentFields";
import {
  createPayrollEmployee,
  deactivatePayrollEmployee,
  reactivatePayrollEmployee,
  updatePayrollEmployee
} from "./actions";
import { getPlateContext, MissingPlateContext } from "./_shared";
import { dateInputValue, money } from "@/lib/payroll";
import { prisma } from "@/lib/prisma";

type PageProps = {
  searchParams?: Promise<{
    novi?: string;
    poruka?: string;
    tab?: string;
    edit?: string;
  }>;
};

const messages: Record<string, string> = {
  radnik_dodat: "Zaposleni je dodat.",
  radnik_izmijenjen: "Podaci zaposlenog su sačuvani.",
  radnik_odjavljen: "Radnik je odjavljen i premješten u neaktivne/bivše.",
  radnik_reaktiviran: "Radnik je reaktiviran.",
  radnik_nevalidan: "Provjerite ime, prezime, iznose, radno mjesto, radno vrijeme i datume ugovora.",
  odjava_nevalidna: "Izaberite vrstu prestanka i ispravne datume u izabranoj godini. Datum dokumenta ne može biti poslije prestanka ni prije zaposlenja.",
  otkaz_rok: "Za otkaz radnika unesite najmanje 30 dana između datuma izjave i prestanka ili označite dogovoreni kraći rok.",
  otkaz_istek: "Istek je moguć samo za ugovor na određeno vrijeme, na datum isteka upisan na kartici zaposlenog.",
  otkaz_zastarjelo: "Zaposleni je već odjavljen ili su mu podaci promijenjeni. Osvježite stranicu.",
  otkaz_podaci: "Za dokument dopunite PIB, adresu, grad i direktora firme, te JMBG, adresu i radno mjesto zaposlenog.",
  kontekst: "Izaberite firmu i poslovnu godinu.",
  prava: "Nemate pravo za rad sa platama.",
  godina_zakljucena: "Poslovna godina je zaključana."
};

function moneyInput(cents: number) {
  return (cents / 100).toFixed(2);
}

function decimalInput(value: { toString(): string } | null | undefined) {
  return value?.toString() ?? "";
}

export default async function PlatePage({ searchParams }: PageProps) {
  const context = await getPlateContext("view");
  const params = await searchParams;
  const message = params?.poruka ? messages[params.poruka] : null;

  if (!context.firma || !context.godina || !context.user.agencija_id) {
    return <MissingPlateContext title="Plate" />;
  }

  if (!context.allowed) {
    return (
      <section className="admin-panel">
        <p className="empty-state">Nemate pravo za pregled modula plate ove firme.</p><a className="secondary-button" href="/agencija/plate/kopiranje">Kopiraj obračune dostupnih firmi</a>
      </section>
    );
  }

  const [employees, incomeTypes, calculationTypes] = await Promise.all([
    prisma.plateRadnik.findMany({
      where: {
        agencija_id: context.user.agencija_id,
        firma_id: context.firma.id,
        is_deleted: false
      },
      orderBy: [
        {
          prezime: "asc"
        },
        {
          ime: "asc"
        }
      ]
    }),
    prisma.plateSifraPrimanja.findMany({
      where: {
        aktivan: true,
        OR: [
          {
            agencija_id: context.user.agencija_id,
            firma_id: context.firma.id
          },
          {
            agencija_id: context.user.agencija_id,
            firma_id: null
          },
          {
            agencija_id: null,
            firma_id: null
          }
        ]
      },
      orderBy: {
        sifra: "asc"
      }
    }),
    prisma.plateVrstaObracuna.findMany({
      where: {
        aktivan: true
      },
      orderBy: {
        naziv: "asc"
      }
    })
  ]);
  const jobs = await jobPositions(context.user.agencija_id);
  const terminationAccess = await getPlateContext("delete");
  const terminations = await prisma.otkazORadu.findMany({where:{agencija_id:context.user.agencija_id,firma_id:context.firma.id},orderBy:{created_at:"desc"},select:{id:true,radnik_id:true,vrsta:true,datum_prestanka:true}});
  const terminationLinks=(employeeId:string)=>terminations.filter(t=>t.radnik_id===employeeId).map(t=><a key={t.id} className="table-button" href={`/stampa/plate/otkazi/${t.id}`} target="_blank" rel="noreferrer">{terminationTypes[t.vrsta as TerminationType]} · {dateInputValue(t.datum_prestanka)} — štampa</a>);
  const editedEmployee = params?.edit
    ? employees.find((employee) => employee.id === params.edit) ?? null
    : null;
  const showForm = params?.novi === "1" || Boolean(editedEmployee);
  const activeEmployees = employees.filter((employee) => employee.aktivan && employee.zaposlen);
  const inactiveEmployees = employees.filter((employee) => !employee.aktivan || !employee.zaposlen);
  const employeeIncomeTypes = incomeTypes.filter((type, index, allTypes) => {
    if (type.id === editedEmployee?.podrazumijevana_sifra_id) {
      return true;
    }

    return allTypes.findIndex((candidate) => candidate.sifra === type.sifra) === index;
  });
  const activeTab = params?.tab === "neaktivni" ? "neaktivni" : "aktivni";
  const formQuery = showForm && !editedEmployee ? "&novi=1" : "";
  const closeFormHref = `/agencija/plate?tab=${activeTab}`;
  const openCreateHref = `/agencija/plate?tab=${activeTab}&novi=1`;

  return (
    <div className={`admin-stack ${styles.page}`}>
      <header className="admin-header">
        <div>
          <h2>Plate - zaposleni</h2>
          <p>
            {context.firma.naziv} / {context.godina.godina}
          </p>
        </div>
        <div className="header-actions"><a className="secondary-button" href="/agencija/plate/kopiranje">Kopiraj obračune</a>
        {context.user.rola === "admin_agencije" ? <a className="secondary-button" href={`/agencija/plate/irms-poredjenje?firma_id=${context.firma.id}`}>Pregled razlika sa IRMS-om</a> : null}
        <a className="primary-button" href={showForm ? closeFormHref : openCreateHref}>
          {showForm ? "Zatvori formu" : "Dodaj radnika"}
        </a></div>
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      {showForm ? (
        <section className="admin-form-section">
          <div className="panel-header compact-panel-header">
            <h3>{editedEmployee ? "Izmjena zaposlenog" : "Novi zaposleni"}</h3>
            {editedEmployee ? (
              <a className="table-link" href={closeFormHref}>
                Odustani
              </a>
            ) : null}
          </div>
          <form className="admin-form" action={editedEmployee ? updatePayrollEmployee : createPayrollEmployee}>
            <input type="hidden" name="firma_id" value={context.firma.id}/>
            <input type="hidden" name="godina_id" value={context.godina.id}/>
            <input type="hidden" name="verzija" value={editedEmployee?.updated_at.toISOString()??""}/>
            {editedEmployee ? <input name="radnik_id" type="hidden" value={editedEmployee.id} /> : null}
            <label>
              <span>Ime</span>
              <input name="ime" defaultValue={editedEmployee?.ime ?? ""} required />
            </label>
            <label>
              <span>Prezime</span>
              <input name="prezime" defaultValue={editedEmployee?.prezime ?? ""} required />
            </label>
            <label>
              <span>Ime roditelja</span>
              <input name="ime_roditelja" defaultValue={editedEmployee?.ime_roditelja ?? ""} />
            </label>
            <label>
              <span>JMBG</span>
              <input name="jmbg" defaultValue={editedEmployee?.jmbg ?? ""} />
            </label>
            <label>
              <span>Lični broj osiguranika (ako nema JMBG)</span>
              <input
                name="licni_broj_osiguranika"
                defaultValue={editedEmployee?.licni_broj_osiguranika ?? ""}
              />
            </label>
            <label>
              <span>M-4 oznaka staža</span>
              <input
                name="m4_oznaka_staza"
                inputMode="numeric"
                maxLength={2}
                defaultValue={editedEmployee?.m4_oznaka_staza ?? "01"}
              />
            </label>
            <label>
              <span>Opština</span>
              <input name="opstina" placeholder="npr. BAR" defaultValue={editedEmployee?.opstina ?? ""} />
            </label>
            <label>
              <span>Poreska opština</span>
              <input name="poreska_opstina" placeholder="npr. BAR" defaultValue={editedEmployee?.poreska_opstina ?? ""} />
            </label>
            <label>
              <span>Tekući račun</span>
              <input name="tekuci_racun" defaultValue={editedEmployee?.tekuci_racun ?? ""} />
            </label>
            <label>
              <span>Datum zaposlenja</span>
              <input name="datum_pocetka" type="date" defaultValue={dateInputValue(editedEmployee?.datum_pocetka)} />
            </label>
            <EmploymentFields jobs={jobs} employee={editedEmployee ? {
              jobId:editedEmployee.radno_mjesto_id??"",jobName:editedEmployee.radno_mjesto??"",
              address:editedEmployee.adresa??"",location:editedEmployee.mjesto_rada??"",type:editedEmployee.tip_ugovora??"",
              end:dateInputValue(editedEmployee.ugovoreni_istek),schedule:editedEmployee.vrsta_radnog_vremena??"",
              percentage:editedEmployee.procenat_radnog_vremena.toString(),monthly:editedEmployee.mjesecni_sati?.toString()??""
            }:undefined}/>
            <label>
              <span>Neto iznos</span>
              <input name="neto_iznos" defaultValue={editedEmployee ? moneyInput(editedEmployee.neto_iznos_cent) : "0,00"} />
            </label>
            <label>
              <span>Bruto iznos</span>
              <input name="bruto_iznos" defaultValue={editedEmployee ? moneyInput(editedEmployee.bruto_iznos_cent) : "0,00"} />
            </label>
            <label>
              <span>Fiksni dio</span>
              <input name="fiksni_dio" defaultValue={editedEmployee ? moneyInput(editedEmployee.fiksni_dio_cent) : "0,00"} />
            </label>
            <label>
              <span>Koeficijent složenosti</span>
              <input
                name="koeficijent_slozenosti"
                type="number"
                step="0.000001"
                defaultValue={decimalInput(editedEmployee?.koeficijent_slozenosti)}
              />
            </label>
            <label>
              <span>Minuli rad godina</span>
              <input name="minuli_rad_godina" type="number" defaultValue={editedEmployee?.minuli_rad_godina ?? 0} min="0" />
            </label>
            <label>
              <span>Koef. minulog rada</span>
              <input
                name="koeficijent_minuli_rad"
                type="number"
                step="0.0001"
                defaultValue={decimalInput(editedEmployee?.koeficijent_minuli_rad) || "0"}
              />
            </label>
            <label>
              <span>IOPPD šifra / šifra primanja</span>
              <select name="podrazumijevana_sifra_id" defaultValue={editedEmployee?.podrazumijevana_sifra_id ?? ""}>
                <option value="">Podrazumijevano: 001 Zarada</option>
                {employeeIncomeTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.sifra} - {type.naziv}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Vrsta obračuna</span>
              <select name="podrazumijevana_vrsta_id" defaultValue={editedEmployee?.podrazumijevana_vrsta_id ?? ""}>
                <option value="">Podrazumijevano iz šifre primanja</option>
                {calculationTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.naziv}
                  </option>
                ))}
              </select>
            </label>
            {editedEmployee ? (
              <label>
                <span>Datum prestanka</span>
                <input name="datum_prestanka" type="date" defaultValue={dateInputValue(editedEmployee.datum_prestanka)} />
              </label>
            ) : null}
            <label className="single-checkbox form-checkbox">
              <input name="koristi_minuli_rad" type="checkbox" defaultChecked={editedEmployee?.koristi_minuli_rad ?? false} />
              <span>Koristi minuli rad</span>
            </label>
            {editedEmployee ? (
              <>
                <label className="single-checkbox form-checkbox">
                  <input name="aktivan" type="checkbox" defaultChecked={editedEmployee.aktivan} />
                  <span>Aktivan</span>
                </label>
                <label className="single-checkbox form-checkbox">
                  <input name="zaposlen" type="checkbox" defaultChecked={editedEmployee.zaposlen} />
                  <span>Trenutno zaposlen</span>
                </label>
              </>
            ) : null}
            <button type="submit">{editedEmployee ? "Sačuvaj izmjene" : "Dodaj zaposlenog"}</button>
          </form>
        </section>
      ) : null}

      <section className="admin-panel">
        <div className="panel-header">
          <h3>Zaposleni</h3>
          <span>
            {activeEmployees.length + inactiveEmployees.length} ukupno
          </span>
        </div>

        <div className="tabs-row">
          <a
            className={activeTab === "aktivni" ? "tab-link active" : "tab-link"}
            href={`/agencija/plate?tab=aktivni${formQuery}`}
          >
            Aktivni ({activeEmployees.length})
          </a>
          <a
            className={activeTab === "neaktivni" ? "tab-link active" : "tab-link"}
            href={`/agencija/plate?tab=neaktivni${formQuery}`}
          >
            Neaktivni / bivši ({inactiveEmployees.length})
          </a>
        </div>

        <div className="table-wrap">
          {activeTab === "aktivni" ? (
            <table>
              <thead>
                <tr>
                  <th>Prezime i ime</th>
                  <th>JMBG</th>
                  <th>Datum zaposlenja</th>
                  <th>Opština</th>
                  <th>Sati/%</th>
                  <th>Neto</th>
                  <th>Bruto</th>
                  <th>Status</th>
                  <th>Akcija</th>
                </tr>
              </thead>
              <tbody>
                {activeEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={9}>Nema aktivnih zaposlenih za aktivnu firmu.</td>
                  </tr>
                ) : (
                  activeEmployees.map((employee) => (
                    <tr key={employee.id}>
                      <td>
                        <strong>
                          {employee.prezime} {employee.ime}
                        </strong>
                        <small>{employee.radno_mjesto ?? "-"}</small>
                      </td>
                      <td>{employee.jmbg ?? "-"}</td>
                      <td>{dateInputValue(employee.datum_pocetka) || "-"}</td>
                      <td>{employee.poreska_opstina ?? employee.opstina ?? "-"}</td>
                      <td>
                        {employee.mjesecni_sati ?? "-"} / {employee.procenat_radnog_vremena.toString()}%
                      </td>
                      <td>{money(employee.neto_iznos_cent)}</td>
                      <td>{money(employee.bruto_iznos_cent)}</td>
                      <td>Aktivan</td>
                      <td>
                        <div className="table-actions">
                          <a className="table-button" href={`/agencija/plate?tab=aktivni&edit=${employee.id}`}>
                            Izmijeni
                          </a>
                          <a className="table-button" href={`/agencija/plate/ugovori?radnik=${employee.id}`}>Ugovor o radu</a>
                          {terminationAccess.allowed&&!context.godina!.zakljucena?<form className="table-inline-form payroll-deactivate-form" action={deactivatePayrollEmployee}>
                            <input name="radnik_id" type="hidden" value={employee.id} />
                            <input type="hidden" name="firma_id" defaultValue={context.firma!.id}/><input type="hidden" name="godina_id" defaultValue={context.godina!.id}/><input type="hidden" name="verzija" defaultValue={employee.updated_at.toISOString()}/>
                            <TerminationFields expiry={dateInputValue(employee.ugovoreni_istek)}/>
                            <button className="table-button table-button-danger" type="submit">
                              Odjavi i napravi dokument
                            </button>
                          </form>:null}
                          {terminationLinks(employee.id)}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Prezime i ime</th>
                  <th>JMBG</th>
                  <th>Datum zaposlenja</th>
                  <th>Datum prestanka</th>
                  <th>Opština</th>
                  <th>Zadnji neto</th>
                  <th>Status</th>
                  <th>Akcija</th>
                </tr>
              </thead>
              <tbody>
                {inactiveEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={8}>Nema bivših ili neaktivnih radnika.</td>
                  </tr>
                ) : (
                  inactiveEmployees.map((employee) => (
                    <tr key={employee.id}>
                      <td>
                        <strong>
                          {employee.prezime} {employee.ime}
                        </strong>
                        <small>{employee.radno_mjesto ?? "-"}</small>
                      </td>
                      <td>{employee.jmbg ?? "-"}</td>
                      <td>{dateInputValue(employee.datum_pocetka) || "-"}</td>
                      <td>{dateInputValue(employee.datum_prestanka) || "-"}</td>
                      <td>{employee.poreska_opstina ?? employee.opstina ?? "-"}</td>
                      <td>{money(employee.neto_iznos_cent)}</td>
                      <td>{employee.zaposlen ? "Neaktivan" : "Bivši radnik"}</td>
                      <td>
                        <div className="table-actions">
                          <a className="table-button" href={`/agencija/plate?tab=neaktivni&edit=${employee.id}`}>
                            Izmijeni
                          </a>
                          {terminationLinks(employee.id)}
                          <form action={reactivatePayrollEmployee}>
                            <input name="radnik_id" type="hidden" value={employee.id} />
                            <button className="table-button" type="submit">
                              Reaktiviraj
                            </button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
