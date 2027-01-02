import { activeScheme } from "@/lib/posting-schemes";
import { books } from "@/lib/scheme-catalog";
import { workPlanId } from "@/lib/chart-period";
import { journalTypeScope } from "@/lib/journal-type-scope";
import { PostingTemplateNotice } from "@/components/PostingTemplateNotice";
import { effectiveDefaultAccounts, effectiveInvoiceType } from "@/lib/posting-template";
import { AccountSearchSelect } from "@/components/AccountSearchSelect";
import Link from "next/link";
import {
  createInvoiceBookType,
  saveFiscalAutomation,
  importInvoiceSettingsFromCompany,
  saveImportPostingScheme,
  saveInvoicePostingRules,
  savePazarPostingScheme
} from "../actions";
import { InvoicePostingRuleRow } from "@/components/InvoicePostingRuleRow";
import {
  invoicePostingDefaultScope,
  invoicePostingDocumentTypes,
  invoicePostingFields,
  invoicePostingForeignTotalField,
  importPostingSchemeFields,
  mergeCompanyAccountPlan
} from "@/lib/account-plan";
import { requireRole } from "@/lib/auth";
import { ensureDefaultInvoiceBookTypes } from "@/lib/invoice-books";
import { isTapeBook, tapeRules, pazarPostingSchemeFields, pazarPostingSubtype } from "@/lib/kif-pazar";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";

type RacuniPodesavanjaPageProps = {
  searchParams?: Promise<{
    poruka?: string;
    vrsta?: string;
  }>;
};

const poruke: Record<string, string> = {
  automatika_sacuvana: "Podešavanja za fiskalizovane račune su sačuvana.",
  kif_vrsta: "Za automatski prenos izaberite aktivnu vrstu KIF knjige ove firme.",
  vrsta_sacuvana: "Vrsta knjige je sačuvana.",
  vrsta_kontekst: "Izaberite aktivnu firmu.",
  vrsta_tip: "Izaberite KIF ili KUF.",
  vrsta_obavezno: "Šifra i naziv vrste su obavezni.",
  vrsta_greska: "Vrsta nije sačuvana. Provjerite podatke.",
  sema_sacuvana: "Šema kontiranja je sačuvana.",
  sema_kontekst: "Izaberite aktivnu firmu.",
  sema_vrsta: "Izaberite vrstu knjige.",
  sema_pdv: "Definišite bar jednu aktivnu PDV stopu.",
  sema_smjer: "Izaberite ispravan smjer knjiženja.",
  sema_izvor: "Izvor konta nije ispravan.",
  sema_vrsta_naloga: "Izaberite vrstu naloga za ovu vrstu knjige.",
  prava: "Nemate pravo za upravljanje podešavanjima KIF/KUF knjiga.",
  sema_ino_konto: "Ino konto mora biti aktivno analitičko konto firme.",
  sema_konto:
    "Šema nije sačuvana: za svako polje sa izvorom 'Izabrano konto' morate izabrati konto.",
  uvoz_sema_sacuvana: "Šema za uvoz je sačuvana.",
  uvoz_podesavanja_sacuvana: "Podešavanja KIF/KUF su uvezena.",
  uvoz_podesavanja_firma: "Izaberite firmu iz koje se uvoze podešavanja.",
  uvoz_sema_konto: "Šema za uvoz nije sačuvana: izabrano konto ne postoji u kontnom planu firme.",
  uvoz_sema_komitent: "Šema za uvoz nije sačuvana: izabrani partner nije komitent ove firme.",
  uvoz_sema_greska: "Šema za uvoz nije sačuvana. Provjerite podatke.",
  pazar_sema_sacuvana: "Konta naplate pazara su sačuvana.",
  pazar_sema_konto: "Konta pazara moraju biti aktivna analitička konta firme."
};

function percentText(value: { toString(): string }) {
  const numeric = Number(value.toString());

  return Number.isFinite(numeric) ? `${numeric.toFixed(2).replace(".", ",")}%` : "0,00%";
}

export default async function RacuniPodesavanjaPage({
  searchParams
}: RacuniPodesavanjaPageProps) {
  const user = await requireRole("admin_agencije");
  const params = await searchParams;
  const message = params?.poruka ? poruke[params.poruka] : null;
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
          id: true, naziv: true, fiskalno_auto_knjizenje: true, fiskalni_kif_vrsta_id: true
        }
      })
    : null;

  if (activeCompany) {
    await ensureDefaultInvoiceBookTypes(activeCompany.id, user.agencija_id, user.id);
  }

  const periodic = activeCompany && workContext.poslovnaGodinaId && await prisma.poslovnaGodina.findFirst({
    where:{id:workContext.poslovnaGodinaId,firma_id:activeCompany.id,periodicno_razduzenje:true}, select:{id:true}
  });
  const [baseAccounts, companyOverrides, vatRates, ownInvoiceTypes, journalTypes, sourceCompanies] = activeCompany
    ? await Promise.all([
        prisma.konto.findMany({
          where: { plan_id: await workPlanId(prisma),
            aktivan: true
          },
          orderBy: {
            sifra: "asc"
          },
          select: {
            id: true,
            sifra: true,
            naziv: true,
            klasa: true,
            tip_konta: true,
            analitika_obavezna: true,
            sinteticki_konto: true,
            normalni_saldo: true,
            koristi_radnu_jedinicu: true,
            aktivan: true
          }
        }),
        prisma.firmaKonto.findMany({
          where: { plan_id: await workPlanId(prisma),
            firma_id: activeCompany.id
          },
          orderBy: {
            sifra: "asc"
          },
          select: {
            id: true,
            konto_id: true,
            sifra: true,
            naziv: true,
            tip_konta: true,
            analitika_obavezna: true,
            sinteticki_konto: true,
            normalni_saldo: true,
            koristi_radnu_jedinicu: true,
            override_type: true,
            napomena: true,
            aktivan: true
          }
        }),
        prisma.pdvStopa.findMany({
          where: {
            agencija_id: user.agencija_id,
            aktivna: true
          },
          orderBy: [
            {
              procenat: "desc"
            },
            {
              redosljed: "asc"
            }
          ],
          select: {
            sifra: true,
            naziv: true,
            procenat: true
          }
        }),
        prisma.racunVrsta.findMany({
          where: {
            agencija_id: user.agencija_id,
            firma_id: activeCompany.id,
            aktivna: true
          },
          orderBy: [
            {
              dokument_tip: "desc"
            },
            {
              redosljed: "asc"
            },
            {
              naziv: "asc"
            }
          ],
          select: {
            id: true,
            vrsta_naloga_id: true,
            dokument_tip: true,
            sifra: true,
            naziv: true,
            opis: true,
            sistemska: true,
            kontiranjePravila: {
              where: {
                aktivno: true
              },
              orderBy: {
                redosljed: "asc"
              },
              select: {
                polje_sifra: true,
                smjer: true,
                konto_izvor: true,
                sifra_konta: true
              }
            }
          }
        }),
        prisma.vrstaNaloga.findMany({
          where: {
            aktivan: true,
            ...journalTypeScope(user.agencija_id, activeCompany.id)
          },
          orderBy: [
            {
              sistemska: "desc"
            },
            {
              naziv: "asc"
            }
          ],
          select: {
            id: true,
            sifra: true,
            naziv: true,
            prefiks: true
          }
        }),
        prisma.firma.findMany({
          where: {
            agencija_id: user.agencija_id,
            is_deleted: false,
            aktivan: true,
            id: {
              not: activeCompany.id
            },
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
          orderBy: {
            naziv: "asc"
          },
          select: {
            id: true,
            naziv: true,
            pib: true
          }
        })
      ])
    : [[], [], [], [], [], []];

  const kifTypes = ownInvoiceTypes.filter(type => type.dokument_tip === "KIF" && !isTapeBook(type));
  const managed=activeCompany&&await activeScheme(prisma,activeCompany.id);
  const invoiceTypes = await Promise.all(ownInvoiceTypes.map(async type => await effectiveInvoiceType(prisma, activeCompany!.id, type.id) ?? type));
  const accounts = mergeCompanyAccountPlan(baseAccounts, companyOverrides).filter(
    (account) => account.aktivan
  );
  const accountOptions = accounts.map((account) => ({
    sifra: account.sifra,
    naziv: account.naziv
  }));
  const importSchemeRows = activeCompany
    ? await effectiveDefaultAccounts(prisma, {
        where: {
          firma_id: activeCompany.id,
          dokument_tip: invoicePostingDocumentTypes.general,
          podvrsta: invoicePostingDefaultScope.subtype,
          pdv_stopa_sifra: invoicePostingDefaultScope.vatRate,
          namjena: {
            in: importPostingSchemeFields.map(([purpose]) => purpose)
          }
        },
        select: {
          namjena: true,
          sifra_konta: true,
          smjer: true,
          komitent_id: true
        }
      })
    : [];
  const pazarSchemeRows = activeCompany
    ? await effectiveDefaultAccounts(prisma, {
        where: {
          firma_id: activeCompany.id,
          dokument_tip: invoicePostingDocumentTypes.kif,
          podvrsta: pazarPostingSubtype,
          pdv_stopa_sifra: invoicePostingDefaultScope.vatRate,
          namjena: {
            in: pazarPostingSchemeFields.map(([purpose]) => purpose)
          }
        },
        select: {
          namjena: true,
          sifra_konta: true
        }
      })
    : [];
  const importKomitenti = activeCompany
    ? await prisma.firmaKomitent.findMany({
        where: {
          firma_id: activeCompany.id,
          aktivan: true
        },
        orderBy: {
          komitent: {
            naziv: "asc"
          }
        },
        select: {
          komitent: {
            select: {
              id: true,
              naziv: true,
              pib: true
            }
          }
        }
      })
    : [];
  const importKomitentOptions = importKomitenti.map((item) => item.komitent);
  const importSchemeByPurpose = new Map(
    importSchemeRows.map((row) => [row.namjena, row.sifra_konta])
  );
  const importDirectionByPurpose = new Map(
    importSchemeRows.map((row) => [row.namjena, row.smjer])
  );
  const importKomitentByPurpose = new Map(
    importSchemeRows.map((row) => [row.namjena, row.komitent_id])
  );
  const pazarSchemeByPurpose = new Map(
    pazarSchemeRows.map((row) => [row.namjena, row.sifra_konta])
  );
  const selectedType =
    invoiceTypes.find((type) => type.id === params?.vrsta) ?? invoiceTypes[0] ?? null;
  const fields = selectedType
    ? invoicePostingFields(selectedType.dokument_tip, vatRates)
    : [];
  const rulesByField = new Map(
    selectedType?.kontiranjePravila.map((rule) => [rule.polje_sifra, rule]) ?? []
  );

  return (
    <div className="admin-stack racuni-podesavanja">
      {activeCompany ? <PostingTemplateNotice companyId={activeCompany.id}/> : null}
      <header className="admin-header">
        <div>
          <h2>Podešavanja računa</h2>
          <p>Vrste KIF/KUF knjiga i šeme kontiranja po poljima.</p>
        </div>
        {activeCompany ? <Link className="secondary-button" href="/agencija/racuni/fiskalni-portali">Fiskalni portali</Link> : null}
      </header>

      {message ? <p className="admin-message">{message}</p> : null}

      {!activeCompany ? (
        <section className="admin-panel">
          <h3>Izaberite firmu</h3>
          <p className="empty-state">
            Vrste i šeme knjiženja se podešavaju za aktivnu firmu iz gornje trake.
          </p>
        </section>
      ) : (
        <>
          <section id="fiskalna-automatika" className="admin-panel">
            <h3>Fiskalizovani računi · {activeCompany.naziv}</h3>
            <p className="muted-text">Važi za redovne izlazne fakture koje agencija fiskalizuje u produkciji.
              Račune sa portala klijenta agencija i dalje može pregledati prije knjiženja.</p>
            <form key={`${activeCompany.id}:${activeCompany.fiskalno_auto_knjizenje}:${activeCompany.fiskalni_kif_vrsta_id}`} action={saveFiscalAutomation} className="admin-form">
              <input type="hidden" name="firma_id" value={activeCompany.id} />
              <label className="checkbox-card form-wide">
                <input type="checkbox" name="knjizenje" defaultChecked={activeCompany.fiskalno_auto_knjizenje} />
                Automatski proknjiži nalog nakon uspješne fiskalizacije
              </label>
              <label className="checkbox-card form-wide">
                <input type="checkbox" name="prenos" defaultChecked={!!activeCompany.fiskalni_kif_vrsta_id} />
                Automatski prenesi fiskalizovani račun u KIF
              </label>
              <label>Vrsta KIF knjige
                <select name="kif_vrsta_id" defaultValue={activeCompany.fiskalni_kif_vrsta_id ?? (kifTypes.length === 1 ? kifTypes[0].id : "")}>
                  <option value="">Izaberite vrstu</option>
                  {kifTypes.map(type => <option key={type.id} value={type.id}>{type.sifra} · {type.naziv}</option>)}
                </select>
              </label>
              {!kifTypes.length || (activeCompany.fiskalni_kif_vrsta_id && !kifTypes.some(type => type.id === activeCompany.fiskalni_kif_vrsta_id))
                ? <p className="admin-hint form-wide">Izaberite aktivnu vrstu ili dodajte novu KIF vrstu ispod.</p> : null}
              <p className="admin-hint form-wide">Nalog koristi šemu izlazne fakture ove firme. Ako je knjiženje isključeno,
                nalog ostaje u nacrtu. Prenos koristi isti nalog i otvara knjigu za mjesec računa ako još ne postoji.</p>
              <div className="form-actions form-wide"><button className="primary-button" type="submit">Sačuvaj podešavanja fiskalizovanih računa</button></div>
            </form>
          </section>
          <section className="admin-form-section">
            <div className="panel-header">
              <h3>Nova vrsta KIF/KUF</h3>
              <span>Korisničke vrste se odmah mogu koristiti u unosu</span>
            </div>
            <form className="admin-form" action={createInvoiceBookType}>
              <label>
                <span>Tip</span>
                <select name="dokument_tip" defaultValue={invoicePostingDocumentTypes.kuf}>
                  <option value={invoicePostingDocumentTypes.kuf}>KUF</option>
                  <option value={invoicePostingDocumentTypes.kif}>KIF</option>
                </select>
              </label>
              <label>
                <span>Šifra</span>
                <input name="sifra" placeholder="npr. AVANSI" required />
              </label>
              <label>
                <span>Naziv</span>
                <input name="naziv" placeholder="npr. KUF avansi" required />
              </label>
              <label>
                <span>Opis</span>
                <input name="opis" placeholder="Kratka napomena" />
              </label>
              <button type="submit">Dodaj vrstu</button>
            </form>
          </section>

          {periodic && <section className="admin-panel">
            <h3>Konta naplate pazara (KIF)</h3>
            <p>Uključen je periodični obračun zaliha. Cijeli pazar duguje na 2419 za sve načine naplate.
              Računi u traci potražuju na 2419. Režim se bira u Završnom računu pod Obračun zaliha.</p>
          </section>}
          {!managed&&<>{!periodic && <section className="admin-panel">
            <div className="panel-header">
              <div>
                <h3>Konta naplate pazara (KIF)</h3>
                <span>
                  Za svaki korišćeni način naplate bira se dugovno konto. Prihodi i izlazni
                  PDV koriste šemu aktivne KIF knjige.
                </span>
              </div>
            </div>

            <form action={savePazarPostingScheme}>
              <div className="table-wrap">
                <table className="import-scheme-table">
                  <thead>
                    <tr>
                      <th>Način naplate</th>
                      <th>D/P</th>
                      <th>Konto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pazarPostingSchemeFields.map(([purpose, label]) => (
                      <tr key={purpose}>
                        <td data-label="Način naplate">{label}</td>
                        <td data-label="D/P">Duguje</td>
                        <td data-label="Konto">
                          <AccountSearchSelect
                            name={`pazar_konto_${purpose}`}
                            defaultValue={pazarSchemeByPurpose.get(purpose) ?? ""}
                          >
                            <option value="">— bez konta —</option>
                            {accountOptions.map((account) => (
                              <option key={account.sifra} value={account.sifra}>
                                {account.sifra} · {account.naziv}
                              </option>
                            ))}
                          </AccountSearchSelect>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="form-actions">
                <button type="submit">Sačuvaj konta pazara</button>
              </div>
            </form>
          </section>}

          <section className="admin-panel">
            <div className="panel-header">
              <div>
                <h3>Uvezi podešavanja iz druge firme</h3>
                <span>
                  Kopira vrste knjiga, šeme kontiranja po poljima, konta pazara i šemu za
                  uvoz na aktivnu firmu.
                </span>
              </div>
            </div>
            <form className="compact-form invoice-settings-import-form" action={importInvoiceSettingsFromCompany}>
              <label>
                <span>Izvorna firma</span>
                <select name="source_firma_id" required>
                  <option value="">Izaberite firmu</option>
                  {sourceCompanies.map((firma) => (
                    <option key={firma.id} value={firma.id}>
                      {firma.naziv}
                      {firma.pib ? ` (${firma.pib})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit">Uvezi podešavanja</button>
            </form>
          </section></>}

          <section className="admin-panel">
            <div className="panel-header">
              <h3>Vrste knjiga</h3>
              <span>{invoiceTypes.length} aktivnih</span>
            </div>
            <div className="table-wrap">
              <table className="book-types-table">
                <thead>
                  <tr>
                    <th>Tip</th>
                    <th>Šifra</th>
                    <th>Naziv</th>
                    <th>Opis</th>
                    <th>Vrsta naloga</th>
                    <th>Šema</th>
                  </tr>
                </thead>
                <tbody>
                  {invoiceTypes.map((type) => (
                    <tr key={type.id} className={selectedType?.id === type.id ? "selected-row" : ""}>
                      <td data-label="Tip">{type.dokument_tip}</td>
                      <td data-label="Šifra">
                        <strong>{type.sifra}</strong>
                      </td>
                      <td data-label="Naziv">{type.naziv}</td>
                      <td data-label="Opis">{type.opis ?? "-"}</td>
                      <td data-label="Vrsta naloga">
                        {journalTypes.find((journalType) => journalType.id === type.vrsta_naloga_id)
                          ?.naziv ?? "-"}
                      </td>
                      <td data-label="Šema">
                        <Link
                          className="table-action"
                          href={`/agencija/racuni/podesavanja?vrsta=${type.id}`}
                        >
                          Otvori
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {selectedType && isTapeBook(selectedType) ? (
            <section className="admin-panel">
              <h3>{selectedType.naziv}</h3>
              <p className="admin-hint">Knjiži se ukupan iznos računa. Prihod i PDV su već u pazaru.</p>
              <table className="admin-table">
                <thead><tr><th>Stavka</th><th>Smjer</th><th>Konto</th></tr></thead>
                <tbody>{tapeRules.map(rule => (
                  <tr key={rule.polje_sifra}><td>{rule.polje_naziv}</td>
                    <td>{rule.smjer === "D" ? "Duguje" : "Potražuje"}</td><td>{rule.sifra_konta}</td></tr>
                ))}</tbody>
              </table>
            </section>
          ) : selectedType && !(managed&&(selectedType.dokument_tip==="KIF"?selectedType.sifra==="KIF":books.includes(selectedType.sifra))) ? (
            <section className="admin-panel">
              <div className="panel-header">
                <div>
                  <h3>Šema kontiranja: {selectedType.naziv}</h3>
                  <span>
                    {selectedType.dokument_tip} · {vatRates.map((rate) => percentText(rate.procenat)).join(", ")}
                  </span>
                </div>
              </div>

              <p className="admin-hint">Konto ukupnog iznosa bira se prema oznaci Domaći / Ino komitent na partneru. PDV tretman određuje se na računu.</p>
              <form action={saveInvoicePostingRules}>
                <input type="hidden" name="racun_vrsta_id" value={selectedType.id} />
                <div className="admin-form single-row-form">
                  <label>
                    <span>Vrsta naloga</span>
                    <select name="vrsta_naloga_id" defaultValue={selectedType.vrsta_naloga_id ?? ""} required>
                      <option value="">Izaberite vrstu naloga</option>
                      {journalTypes.map((journalType) => (
                        <option key={journalType.id} value={journalType.id}>
                          {journalType.naziv}
                          {journalType.prefiks ? ` (${journalType.prefiks})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="table-wrap">
                  <table className="posting-scheme-table">
                    <thead>
                      <tr>
                        <th>Polje</th>
                        <th>D/P</th>
                        <th>Izvor konta</th>
                        <th>Konto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fields.map((field) => {
                        const savedRule = rulesByField.get(field.code);
                        const direction = savedRule?.smjer ?? field.direction;
                        const source = savedRule?.konto_izvor ?? field.accountSource;
                        const selectedAccount = savedRule?.sifra_konta ?? "";

                        return (
                          <InvoicePostingRuleRow
                            key={`${selectedType.id}-${field.code}`}
                            accountOptions={accountOptions}
                            accountValue={selectedAccount}
                            foreignAccountValue={rulesByField.get(invoicePostingForeignTotalField)?.sifra_konta ?? ""}
                            code={field.code}
                            direction={direction}
                            label={field.label}
                            source={source}
                          />
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="form-actions">
                  <button type="submit">Sačuvaj šemu</button>
                </div>
              </form>
            </section>
          ) : null}

          <section className="admin-panel">
            <div className="panel-header">
              <div>
                <h3>Šema za uvoz (KUF)</h3>
                <span>
                  Konta za knjiženje uvoznih faktura: roba/trošak, carina, carinski PDV, ino
                  dobavljač i dobavljač carina.
                </span>
              </div>
            </div>

            <form action={saveImportPostingScheme}>
              {managed&&<><input type="hidden" name="verzija_seme" value={managed.revision}/><p>Na svakom novom uvozu birate Upravu carina ({managed.get("IMPORT.IMPORT_DIRECT_CUSTOMS_ACCOUNT")}) ili špeditera ({managed.get("IMPORT.IMPORT_CUSTOMS_PAYABLE_ACCOUNT")}). Za ino dobavljača i carinsku obavezu partneri iz tabele važe samo za ranije unose bez tog izbora.</p></>}
              <div className="table-wrap">
                <table className="import-scheme-table">
                  <thead>
                    <tr>
                      <th>Stavka</th>
                      <th>D/P</th>
                      <th>Konto</th>
                      <th>Partner</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importPostingSchemeFields.map(([purpose, label, direction]) => (
                      <tr key={purpose}>
                        <td data-label="Stavka">{managed && purpose === "IMPORT_CUSTOMS_PAYABLE_ACCOUNT" ? "Obaveza prema špediteru" : label}</td>
                        <td data-label="D/P">
                          <select
                            disabled={!!managed} name={`uvoz_smjer_${purpose}`}
                            defaultValue={importDirectionByPurpose.get(purpose) ?? direction}
                          >
                            <option value="D">Duguje</option>
                            <option value="P">Potražuje</option>
                          </select>
                        </td>
                        <td data-label="Konto">
                          <AccountSearchSelect
                            disabled={!!managed} name={`uvoz_konto_${purpose}`}
                            defaultValue={importSchemeByPurpose.get(purpose) ?? ""}
                          >
                            <option value="">— bez konta —</option>
                            {accountOptions.map((account) => (
                              <option key={account.sifra} value={account.sifra}>
                                {account.sifra} · {account.naziv}
                              </option>
                            ))}
                          </AccountSearchSelect>
                        </td>
                        <td data-label="Partner">
                          <select
                            name={`uvoz_komitent_${purpose}`}
                            defaultValue={importKomitentByPurpose.get(purpose) ?? ""}
                          >
                            <option value="">— dobavljač sa računa —</option>
                            {importKomitentOptions.map((komitent) => (
                              <option key={komitent.id} value={komitent.id}>
                                {komitent.naziv}
                                {komitent.pib ? ` (${komitent.pib})` : ""}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="form-actions">
                <button type="submit">Sačuvaj šemu za uvoz</button>
              </div>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
