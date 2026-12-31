import { byPayrollWorker } from "@/lib/payroll-monthly-tax";
import { hasPermission } from "@/lib/permissions";
import { savedEmployeeIssues } from "@/lib/employee-contract-fields";
import { EmployeeForm, EmployeeError } from "./EmployeeForm";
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

const employeeDate = new Intl.DateTimeFormat("sr-Latn-ME", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC"
});

type PageProps = {
  searchParams?: Promise<{
    novi?: string;
    poruka?: string;
    tab?: string;
    edit?: string;
    dopuni?: string;
  }>;
};

const fieldNames: Record<string, string> = {
  ime: "ime", prezime: "prezime", jmbg: "JMBG", opstina: "opština", adresa: "adresa",
  mjesto_rada: "mjesto rada", datum_pocetka: "datum zaposlenja", tip_ugovora: "trajanje ugovora",
  ugovoreni_istek: "istek ugovora", datum_prestanka: "datum prestanka", vrsta_radnog_vremena: "radno vrijeme",
  mjesecni_sati: "mjesečni sati", radno_mjesto_id: "radno mjesto", podrazumijevana_sifra_id: "šifra primanja",
  podrazumijevana_vrsta_id: "vrsta obračuna", neto_iznos: "neto iznos", bruto_iznos: "bruto iznos",
  fiksni_dio: "vrijednost koeficijenta", koeficijent_slozenosti: "koeficijent složenosti",
  minuli_rad_godina: "godine staža", koeficijent_minuli_rad: "koeficijent minulog rada"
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

  const [employees, incomeTypes, calculationTypes, jobs, terminationAccess, editAccess, terminations] = await Promise.all([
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
    }),
    jobPositions(context.user.agencija_id), hasPermission(context.user, { firmaId: context.firma.id, modul: "plate", akcija: "delete" }), hasPermission(context.user, { firmaId: context.firma.id, modul: "plate", akcija: "update" }),
    prisma.otkazORadu.findMany({where:{agencija_id:context.user.agencija_id,firma_id:context.firma.id},orderBy:{created_at:"desc"},select:{id:true,radnik_id:true,vrsta:true,datum_prestanka:true}})
  ]);
  const canEdit = editAccess && !context.godina.zakljucena;
  const admin = context.user.rola === "admin_agencije";
  const terminationsByWorker = byPayrollWorker(terminations);
  const terminationLinks=(employeeId:string)=>(terminationsByWorker.get(employeeId) ?? []).map(t=><a key={t.id} className="table-button" href={`/stampa/plate/otkazi/${t.id}`} target="_blank" rel="noreferrer">{terminationTypes[t.vrsta as TerminationType]} · {dateInputValue(t.datum_prestanka)} — štampa</a>);
  const editedEmployee = params?.edit
    ? employees.find((employee) => employee.id === params.edit) ?? null
    : null;
  const showForm = params?.novi === "1" || Boolean(editedEmployee);
  const activeEmployees = employees.filter((employee) => employee.aktivan && employee.zaposlen);
  const inactiveEmployees = employees.filter((employee) => !employee.aktivan || !employee.zaposlen);
  const regularCodes = incomeTypes.filter(type => type.sifra === "001" && type.kategorija === "REDOVAN_RAD")
    .sort((a,b) => b.valid_from.getTime() - a.valid_from.getTime());
  const defaultIncome = regularCodes.find(type => type.firma_id) ?? regularCodes.find(type => type.agencija_id) ?? regularCodes[0];
  const employeeIncomeTypes = incomeTypes.filter((type, index, allTypes) => {
    if (type.id === editedEmployee?.podrazumijevana_sifra_id) {
      return true;
    }

    return allTypes.findIndex((candidate) => candidate.sifra === type.sifra) === index;
  });
  const activeTab = params?.tab === "neaktivni" ? "neaktivni" : "aktivni";
  const incomeById = new Map(incomeTypes.map(type => [type.id, type]));
  const payById = new Map(calculationTypes.map(type => [type.id, type]));
  const jobById = new Map(jobs.map(job => [job.id, job]));

  function issuesFor(employee: typeof employees[number]) {
    const income = employee.podrazumijevana_sifra_id ? incomeById.get(employee.podrazumijevana_sifra_id) : defaultIncome;
    const pay = payById.get(employee.podrazumijevana_vrsta_id ?? income?.vrsta_obracuna_id ?? "");
    return savedEmployeeIssues(employee, income ?? null, pay ?? null, jobById.get(employee.radno_mjesto_id ?? ""));
  }

  function employeeNotice(employee: typeof employees[number]) {
    const { errors, jobId } = issuesFor(employee);
    const fields = Object.keys(errors).filter(key => !jobId || key !== "radno_mjesto_id");
    const missingAccount = employee.aktivan && employee.zaposlen && !employee.tekuci_racun?.trim();
    if (!fields.length && !jobId && !missingAccount) return null;
    const url = `/agencija/plate?tab=${activeTab}&edit=${employee.id}`;
    const labels = fields.map(key => fieldNames[key] ?? errors[key]).join(", ");
    return (
      <div className="employee-notice">
        {fields.length > 0 && <div>
          {canEdit ? <a href={`${url}&dopuni=podaci`}>Dopuni</a> : "Provjeriti"} · {labels}
        </div>}
        {jobId && <div>{admin
          ? <a href={`/agencija/plate/ugovori/radna-mjesta?edit=${jobId}#nivo-${jobId}`} title={errors.radno_mjesto_id}>Dopuni nivo kvalifikacije</a>
          : "Nedostaje nivo kvalifikacije. Obratite se administratoru agencije."}</div>}
        {missingAccount && <div className="employee-account">
          {canEdit ? <a href={`${url}&dopuni=virman`}>Dodaj račun za virman</a> : "Nedostaje račun za virman"}
        </div>}
      </div>
    );
  }

  const supplement = editedEmployee && canEdit && (params?.dopuni === "podaci" || params?.dopuni === "virman")
    ? issuesFor(editedEmployee) : null;
  const formQuery = showForm && !editedEmployee ? "&novi=1" : "";
  const closeFormHref = `/agencija/plate?tab=${activeTab}`;
  const openCreateHref = `/agencija/plate?tab=${activeTab}&novi=1`;

  return (
    <div className={`admin-stack ${styles.page}`}>
      <header className="admin-header">
        <div>
          <h2>Zaposleni</h2>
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
          <EmployeeForm
            key={`${context.godina.id}-${editedEmployee?.id ?? "new"}-${params?.dopuni ?? ""}`}
            save={editedEmployee ? updatePayrollEmployee : createPayrollEmployee}
            initialIssues={supplement ? { errors: supplement.errors, jobId: admin ? supplement.jobId : undefined } : undefined}
            focusAccount={!!supplement && params?.dopuni === "virman"}
          >
            <input type="hidden" name="firma_id" value={context.firma.id}/>
            <input type="hidden" name="godina_id" value={context.godina.id}/>
            <input type="hidden" name="verzija" value={editedEmployee?.updated_at.toISOString()??""}/>
            {editedEmployee ? <input name="radnik_id" type="hidden" value={editedEmployee.id} /> : null}
            <h4 className="form-wide">Lični podaci</h4>
            <label>
              <span>Ime</span>
              <input name="ime" defaultValue={editedEmployee?.ime ?? ""} required />
              <EmployeeError field="ime"/>
            </label>
            <label>
              <span>Prezime</span>
              <input name="prezime" defaultValue={editedEmployee?.prezime ?? ""} required />
              <EmployeeError field="prezime"/>
            </label>
            <label>
              <span>Ime roditelja</span>
              <input name="ime_roditelja" defaultValue={editedEmployee?.ime_roditelja ?? ""} />
            </label>
            <label>
              <span>JMBG</span>
              <input name="jmbg" inputMode="numeric" defaultValue={editedEmployee?.jmbg ?? ""} />
              <EmployeeError field="jmbg"/>
            </label>
            <label>
              <span>Lični broj osiguranika (M-4)</span>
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
              <EmployeeError field="opstina"/>
            </label>
            <label>
              <span>Poreska opština</span>
              <input name="poreska_opstina" placeholder="npr. BAR" defaultValue={editedEmployee?.poreska_opstina ?? ""} />
            </label>
            <h4 className="form-wide">Zaposlenje i ugovor</h4>
            <label>
              <span>Datum zaposlenja</span>
              <input name="datum_pocetka" type="date" defaultValue={dateInputValue(editedEmployee?.datum_pocetka)} />
              <EmployeeError field="datum_pocetka"/>
            </label>
            <EmploymentFields jobs={jobs} employee={editedEmployee ? {
              jobId:editedEmployee.radno_mjesto_id??"",jobName:editedEmployee.radno_mjesto??"",
              address:editedEmployee.adresa??"",location:editedEmployee.mjesto_rada??"",type:editedEmployee.tip_ugovora??"",
              end:dateInputValue(editedEmployee.ugovoreni_istek),schedule:editedEmployee.vrsta_radnog_vremena??"",
              percentage:editedEmployee.procenat_radnog_vremena.toString(),monthly:editedEmployee.mjesecni_sati?.toString()??""
            }:undefined}/>
            <h4 className="form-wide">Podaci za obračun</h4>
            <label>
              <span>Neto iznos</span>
              <input id="neto_iznos" name="neto_iznos" defaultValue={editedEmployee ? moneyInput(editedEmployee.neto_iznos_cent) : "0,00"} />
              <EmployeeError field="neto_iznos"/>
            </label>
            <label>
              <span>Bruto iznos</span>
              <input id="bruto_iznos" name="bruto_iznos" defaultValue={editedEmployee ? moneyInput(editedEmployee.bruto_iznos_cent) : "0,00"} />
              <EmployeeError field="bruto_iznos"/>
            </label>
            <label>
              <span title="Za bruto po koeficijentu, 0 koristi 90 € za 2026. i 100 € od 2027.">Vrijednost koeficijenta (€)</span>
              <input name="fiksni_dio" defaultValue={editedEmployee ? moneyInput(editedEmployee.fiksni_dio_cent) : "0,00"} />
              <EmployeeError field="fiksni_dio"/>
            </label>
            <label>
              <span>Koeficijent složenosti</span>
              <input
                id="koeficijent_slozenosti" name="koeficijent_slozenosti"
                type="number"
                step="0.000001"
                defaultValue={decimalInput(editedEmployee?.koeficijent_slozenosti)}
              />
              <EmployeeError field="koeficijent_slozenosti"/>
            </label>
            <label>
              <span>Minuli rad godina</span>
              <input id="minuli_rad_godina" name="minuli_rad_godina" type="number" defaultValue={editedEmployee?.minuli_rad_godina ?? 0} min="0" />
              <EmployeeError field="minuli_rad_godina"/>
            </label>
            <label>
              <span>Koef. minulog rada</span>
              <input
                name="koeficijent_minuli_rad"
                type="number"
                step="0.0001"
                defaultValue={decimalInput(editedEmployee?.koeficijent_minuli_rad) || "0"}
              />
              <EmployeeError field="koeficijent_minuli_rad"/>
            </label>
            <label>
              <span>IOPPD šifra / šifra primanja</span>
              <select name="podrazumijevana_sifra_id" defaultValue={editedEmployee?.podrazumijevana_sifra_id ?? ""}>
                <option value="" data-code="001" data-pay={defaultIncome?.vrsta_obracuna_id}>Podrazumijevano: 001 Zarada</option>
                {employeeIncomeTypes.map((type) => (
                  <option key={type.id} value={type.id} data-code={type.sifra} data-regular={type.kategorija === "REDOVAN_RAD"} data-pay={type.vrsta_obracuna_id}>
                    {type.sifra} - {type.naziv}
                  </option>
                ))}
              </select>
              <EmployeeError field="podrazumijevana_sifra_id"/>
            </label>
            <label>
              <span>Vrsta obračuna</span>
              <select name="podrazumijevana_vrsta_id" defaultValue={editedEmployee?.podrazumijevana_vrsta_id ?? ""}>
                <option value="">Podrazumijevano iz šifre primanja</option>
                {calculationTypes.map((type) => (
                  <option key={type.id} value={type.id}
                    data-field={type.koristi_koeficijent ? "koeficijent_slozenosti" : type.input_type === "GROSS" ? "bruto_iznos" : "neto_iznos"}
                    data-automatic={type.algoritam === "COEFFICIENT_TO_GROSS"}>
                    {type.naziv}
                  </option>
                ))}
              </select>
              <EmployeeError field="podrazumijevana_vrsta_id"/>
            </label>
            <label>
              <span>Tekući račun (za virman)</span>
              <input name="tekuci_racun" defaultValue={editedEmployee?.tekuci_racun ?? ""} />
            </label>
            {editedEmployee ? (
              <label>
                <span>Datum prestanka</span>
                <input name="datum_prestanka" type="date" defaultValue={dateInputValue(editedEmployee.datum_prestanka)} />
              <EmployeeError field="datum_prestanka"/>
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
            <div className="form-wide form-actions">
              <button type="submit" aria-keyshortcuts={editedEmployee ? "F8" : undefined}>
                {editedEmployee ? <>Sačuvaj izmjene <kbd>F8</kbd></> : "Dodaj zaposlenog"}
              </button>
              <span className="payroll-keys"><kbd>Enter</kbd> Sljedeće polje</span>
            </div>
          </EmployeeForm>
        </section>
      ) : null}

      <section className="admin-panel">
        <div className="panel-header">
          <h3>Spisak zaposlenih</h3>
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

        <div className="table-wrap employee-list">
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
                        {employee.radno_mjesto && <small>{employee.radno_mjesto}</small>}
                        {employeeNotice(employee)}
                      </td>
                      <td>{employee.jmbg ?? "-"}</td>
                      <td>{employee.datum_pocetka ? employeeDate.format(employee.datum_pocetka) : "-"}</td>
                      <td>{employee.poreska_opstina ?? employee.opstina ?? "-"}</td>
                      <td>
                        {employee.mjesecni_sati ?? "-"} / {employee.procenat_radnog_vremena.toString()}%
                      </td>
                      <td>{money(employee.neto_iznos_cent)}</td>
                      <td>{money(employee.bruto_iznos_cent)}</td>
                      <td>Aktivan</td>
                      <td>
                        <div className="table-actions">
                          {canEdit && <a className="table-button" href={`/agencija/plate?tab=aktivni&edit=${employee.id}`}>
                            Izmijeni
                          </a>}
                          <a className="table-button" href={`/agencija/plate/ugovori?radnik=${employee.id}`}>Ugovor o radu</a>
                          {terminationAccess && !context.godina!.zakljucena ? (
                            <details className="employee-termination">
                              <summary className="table-button">Odjava</summary>
                              <form className="table-inline-form payroll-deactivate-form" action={deactivatePayrollEmployee}>
                                <input name="radnik_id" type="hidden" value={employee.id} />
                                <input type="hidden" name="firma_id" defaultValue={context.firma!.id} />
                                <input type="hidden" name="godina_id" defaultValue={context.godina!.id} />
                                <input type="hidden" name="verzija" defaultValue={employee.updated_at.toISOString()} />
                                <TerminationFields expiry={dateInputValue(employee.ugovoreni_istek)} />
                                <button className="table-button table-button-danger" type="submit">
                                  Odjavi i napravi dokument
                                </button>
                              </form>
                            </details>
                          ) : null}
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
                        {employee.radno_mjesto && <small>{employee.radno_mjesto}</small>}
                        {employeeNotice(employee)}
                      </td>
                      <td>{employee.jmbg ?? "-"}</td>
                      <td>{employee.datum_pocetka ? employeeDate.format(employee.datum_pocetka) : "-"}</td>
                      <td>{employee.datum_prestanka ? employeeDate.format(employee.datum_prestanka) : "-"}</td>
                      <td>{employee.poreska_opstina ?? employee.opstina ?? "-"}</td>
                      <td>{money(employee.neto_iznos_cent)}</td>
                      <td>{employee.zaposlen ? "Neaktivan" : "Bivši radnik"}</td>
                      <td>
                        <div className="table-actions">
                          {canEdit && <a className="table-button" href={`/agencija/plate?tab=neaktivni&edit=${employee.id}`}>
                            Izmijeni
                          </a>}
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
