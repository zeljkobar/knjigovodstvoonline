import { workPlanId } from "@/lib/chart-period";
import { journalTypeScope } from "@/lib/journal-type-scope";
import Link from "next/link";
import { driveChildren, driveItemPath, graph, oneDriveAccess, type DriveItem } from "@/lib/dokumentacija-onedrive";
import { saveStatementArchiveFolder } from "./archive-actions";
import { effectiveBankSetting } from "@/lib/posting-template";
import { PostingTemplateNotice } from "@/components/PostingTemplateNotice";
import { AccountSearchSelect } from "@/components/AccountSearchSelect";
import { saveBankStatementAccountSettings, saveAutomaticSettlements } from "../actions";
import { getIzvodiContext, MissingContext } from "../_shared";
import { mergeCompanyAccountPlan } from "@/lib/account-plan";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import MailSettingsForm from "./MailSettingsForm";
import { agencyMailAccounts } from "@/lib/mail-accounts";
import { canAccessAgencyImap } from "@/lib/imap-access-policy";
import { parseMailRules } from "@/lib/company-mail-rules";
import styles from "./settings.module.css";

type PodesavanjaIzvodaPageProps = {
  searchParams?: Promise<{
    poruka?: string;
    banka?: string;
    folder?: string;
  }>;
};

const messages: Record<string, string> = {
  arhiva_sacuvana: "OneDrive podešavanje izvoda je sačuvano.",
  arhiva_greska: "Folder nije sačuvan. Provjerite OneDrive vezu i da li je folder već dodijeljen drugom računu ili godini.",
  dokumenti_primljeni: "Provjera mail dokumenata je završena. Pogledajte Dokumentaciju i evidenciju prijema ispod.",
  dokumenti_provjera: "Dio poruka čeka provjeru. Pogledajte evidenciju prijema dokumenata ispod.",
  dokumenti_greska: "Prijem nije pokrenut. Provjerite zaseban mail folder, OneDrive vezu, prava i podešavanja.",
  mail_sacuvana: "Mail podešavanja su sačuvana. Otvorite Mailovi za pregled filtriranih poruka.",
  godina_zakljucena: "Poslovna godina je zaključena.",
  zatvaranje_sacuvano: "Podešavanje zatvaranja stavki je sačuvano.",
  zatvaranje_promijenjeno: "Podešavanje ili firma su se promijenili. Provjerite trenutno stanje.",
  banka_konto: "Za svaku banku izaberite poseban konto i vrstu naloga. Konta za prenos, pazar i POS moraju ostati odvojena.",
  podesavanja_greska: "Podešavanja nije moguće sačuvati.",
  podesavanja_sacuvana: "Podešavanja izvoda su sačuvana."
};

export default async function PodesavanjaIzvodaPage({
  searchParams
}: PodesavanjaIzvodaPageProps) {
  await requireRole("admin_agencije");
  const { user, firma, godina } = await getIzvodiContext();
  const params = await searchParams;

  if (!user.agencija_id || !firma || !godina) {
    return <MissingContext title="Podešavanja izvoda" />;
  }

  const mailEnabled = canAccessAgencyImap(user, user.agencija_id ?? undefined);
  const mailAccounts = mailEnabled ? await agencyMailAccounts(user.agencija_id!, true) : [];
  const mailSettings = mailEnabled ? await prisma.firmaMailPodesavanje.findFirst({
    where: { firma_id: firma.id, agencija_id: user.agencija_id, is_deleted: false }
  }) : null;
  const documentReceipts = mailEnabled ? await prisma.mailDokumentPrijem.findMany({where:{firma_id:firma.id,agencija_id:user.agencija_id!},orderBy:{updated_at:"desc"},take:20}) : [];
  const [bankAccounts, settings, baseAccounts, companyOverrides, journalTypes] =
    await Promise.all([
      prisma.firmaBankovniRacun.findMany({
        where: {
          agencija_id: user.agencija_id,
          firma_id: firma.id,
          is_deleted: false,
          aktivan: true
        },
        orderBy: [
          {
            glavni: "desc"
          },
          {
            naziv_banke: "asc"
          }
        ],
        select: {
          id: true,
          naziv_banke: true,
          broj_racuna: true,
          glavni: true
        }
      }),
      prisma.bankStatementAccountSetting.findMany({
        where: {
          plan_id: await workPlanId(prisma),
          agencija_id: user.agencija_id,
          firma_id: firma.id
        },
        include: {
          bank_account_konto: {
            select: {
              sifra: true
            }
          },
          journal_type: {
            select: {
              id: true
            }
          }
        }
      }),
      prisma.konto.findMany({
        where: { plan_id: await workPlanId(prisma),
          aktivan: true,
          tip_konta: "analiticko"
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
          firma_id: firma.id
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
      prisma.vrstaNaloga.findMany({
        where: {
          aktivan: true,
          ...journalTypeScope(user.agencija_id, firma.id)
        },
        orderBy: {
          naziv: "asc"
        },
        select: {
          id: true,
          sifra: true,
          naziv: true,
          prefiks: true
        }
      })
    ]);
  let managed = false;
  const defaultsByBank = new Map<string, { account: string; kind: string }>();
  for (const bank of bankAccounts) {
    const effective = await effectiveBankSetting(prisma, firma.id, bank.id);
    if (effective) {
      if ("managed" in effective) {
        managed = true;
        // Keep the two local selections separate from their live defaults.
        if (effective.schemeDefaults) defaultsByBank.set(bank.id, effective.schemeDefaults);
        continue;
      }
      const existingIndex = settings.findIndex(row => row.company_bank_account_id === bank.id);
      if (existingIndex >= 0) settings[existingIndex] = effective;
      else settings.push(effective);
    }
  }

  const accountOptions = mergeCompanyAccountPlan(baseAccounts, companyOverrides).filter(
    (account) => account.aktivan && account.tip_konta === "analiticko"
  );
  const settingByBankAccount = new Map(
    settings.map((setting) => [setting.company_bank_account_id, setting])
  );

  const archiveScope = { agencija_id: user.agencija_id, firma_id: firma.id, poslovna_godina_id: godina.id };
  const [connection, folders, archiveIssues] = await Promise.all([
    prisma.dokumentaOneDrive.findUnique({ where: { agencija_id: user.agencija_id }, select: { drive_id: true } }),
    prisma.bankStatementArchiveFolder.findMany({ where: archiveScope }),
    prisma.mailIzvodObrada.findMany({
      where: { ...archiveScope, arhiva_status: { in: ["REVIEW", "RETRY"] },
        izvod: { ...archiveScope, is_deleted: false, status: "POSTED" } },
      select: { id: true, naziv_priloga: true, arhiva_greska: true, arhiva_status: true,
        izvod: { select: { statement_number: true } } },
      orderBy: { arhiva_pokusaj_at: "desc" }, take: 30
    })
  ]);
  const selectedBank = bankAccounts.find(bank => bank.id === params?.banka);
  let currentFolder: DriveItem | undefined;
  let children: DriveItem[] = [];
  let folderError = false;
  if (connection && selectedBank && params?.folder) {
    try {
      const { token, driveId } = await oneDriveAccess(user.agencija_id);
      currentFolder = await graph<DriveItem>(token, params.folder === "root"
        ? `drives/${encodeURIComponent(driveId)}/root` : driveItemPath(driveId, params.folder));
      if (currentFolder.folder) children = (await driveChildren(token, driveId, currentFolder.id)).filter(child => child.folder);
    } catch {
      folderError = true;
    }
  }
  const browseLink = (bank: string, folder: string) => `?banka=${encodeURIComponent(bank)}&folder=${encodeURIComponent(folder)}#onedrive-izvodi`;

  return (
    <div className={`admin-stack ${styles.page}`}>
      <PostingTemplateNotice companyId={firma.id}/>
      <header className="admin-header">
        <div>
          <h2>Podešavanja izvoda</h2>
          <p>Za svaki račun izaberite zaseban konto banke i vrstu naloga. Izbor važi za tekući kontni plan.</p>
        </div>
      </header>

      {params?.poruka ? <p className="admin-message">{messages[params.poruka] ?? params.poruka}</p> : null}

      <section className={`admin-panel ${styles.panel}`}>
        <h3>Automatsko zatvaranje stavki</h3>
        <form action={saveAutomaticSettlements} key={firma.id + String(firma.automatsko_zatvaranje_izvoda)}>
          <input type="hidden" name="firma_id" value={firma.id} />
          <input type="hidden" name="godina_id" value={godina.id} />
          <input type="hidden" name="prethodno" value={String(firma.automatsko_zatvaranje_izvoda)} />
          <label>
            <input type="checkbox" name="ukljuceno" value="da" defaultChecked={firma.automatsko_zatvaranje_izvoda} disabled={godina.zakljucena} />
            {" "}Pri knjiženju izvoda automatski poveži uplate i račune firme {firma.naziv}
          </label>
          <p>Važi za sve banke i godine ove firme, uključujući grupno i zakazano knjiženje. Program traži broj računa ili jedinstven tačan iznos za istog partnera i konto.</p>
          <p>Kad je isključeno, ostaju ranija zatvaranja i ručno izabrane veze. Sam broj dokumenta na nalogu neće zatvoriti račun.</p>
          <button className="secondary-button" type="submit" disabled={godina.zakljucena}>Sačuvaj zatvaranje stavki</button>
        </form>
      </section>

      <section className={`admin-panel ${styles.panel}`}>
        {bankAccounts.length === 0 ? (
          <p className="empty-state">Firma nema aktivnih bankovnih računa.</p>
        ) : (
          <form action={saveBankStatementAccountSettings}>
            <input type="hidden" name="firma_id" value={firma.id} />
            <input type="hidden" name="godina_id" value={godina.id} />
            <input type="hidden" name="bank_mode" value={managed ? "scheme" : "legacy"} />
            {managed && <p>Prva četiri računa po datumu dodavanja nasljeđuju šemu. Za vraćanje na šemu izaberite „Naslijedi“ kod konta ili vrste naloga. Za dodatne račune odaberite obje vrijednosti. POS priliv se knjiži u punom iznosu sa izvoda.</p>}
            <div>
              <table className={styles.table}>
                <colgroup><col className={styles.bankColumn} /><col className={styles.accountColumn} /><col className={styles.typeColumn} /></colgroup>
                <thead>
                  <tr>
                    <th>Bankovni račun</th>
                    <th>Konto banke</th>
                    <th>Vrsta naloga</th>
                  </tr>
                </thead>
                <tbody>
                  {bankAccounts.map((bankAccount) => {
                    const setting = settingByBankAccount.get(bankAccount.id);
                    const defaults = defaultsByBank.get(bankAccount.id);
                    const kind = journalTypes.find(t => t.sifra === defaults?.kind);
                    const fallback = defaults ? "@scheme" : "";
                    const code = setting?.bank_account_konto?.sifra;
                    const typeId = setting?.journal_type?.id;

                    return (
                      <tr key={[bankAccount.id, setting?.updated_at.toISOString(), defaults?.account, defaults?.kind].join("/")}>
                        <td data-label="Bankovni račun">
                          <strong>{bankAccount.naziv_banke}</strong>
                          <small>
                            {bankAccount.broj_racuna}
                            {bankAccount.glavni ? " · glavni" : ""}
                          </small>
                          <input name="company_bank_account_id" type="hidden" value={bankAccount.id} />
                        </td>
                        <td data-label="Konto banke">
                          <AccountSearchSelect
                            aria-label={`Konto banke za ${bankAccount.broj_racuna}`}
                            defaultValue={code ?? fallback}
                            name="bank_account_konto_code"
                          >
                            <option value={fallback}>{defaults ? "Naslijedi · " + defaults.account : "Izaberite konto"}</option>
                            {managed && code && !accountOptions.some(a => a.sifra === code) &&
                              <option value={code}>Nedostupno konto · {code}</option>}
                            {accountOptions.map((account) => (
                              <option key={`${account.sifra}-${account.id}`} value={account.sifra}>
                                {account.sifra} - {account.naziv}
                              </option>
                            ))}
                          </AccountSearchSelect>
                        </td>
                        <td data-label="Vrsta naloga">
                          <select aria-label={`Vrsta naloga za ${bankAccount.broj_racuna}`} defaultValue={typeId ?? fallback} name="journal_type_id">
                            <option value={fallback}>{defaults ? "Naslijedi · " + (kind?.prefiks || kind?.naziv || defaults.kind) : managed ? "Izaberite vrstu naloga" : "Podrazumijevano: Izvodi"}</option>
                            {managed && typeId && !journalTypes.some(t => t.id === typeId) &&
                              <option value={typeId}>Nedostupna vrsta naloga</option>}
                            {journalTypes.map((journalType) => (
                              <option key={journalType.id} value={journalType.id}>
                                {journalType.naziv} {journalType.prefiks ? `(${journalType.prefiks})` : ""}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <button className="primary-button" type="submit">
              Sačuvaj podešavanja
            </button>
          </form>
        )}
      </section>
      <section id="onedrive-izvodi" className={`admin-panel ${styles.panel}`}>
        <h3>OneDrive arhiva izvoda · {godina.godina}</h3>
        <p>Originalni mail prilozi čuvaju se nakon knjiženja. Odaberite folder za svaki bankovni račun u ovoj godini.</p>
        {!connection && <Link href="/agencija/dokumentacija">Poveži OneDrive u Dokumentaciji</Link>}
        {connection && bankAccounts.length > 0 && <div className="table-wrap"><table className={styles.table}>
          <thead><tr><th>Bankovni račun</th><th>OneDrive folder</th><th>Podešavanje</th></tr></thead>
          <tbody>{bankAccounts.map(bank => {
            const folder = folders.find(item => item.bankovni_racun_id === bank.id);
            return <tr key={bank.id}>
              <td data-label="Bankovni račun"><strong>{bank.naziv_banke}</strong><small>{bank.broj_racuna}</small></td>
              <td data-label="OneDrive folder">{folder?.naziv ?? "Nije podešen"}</td>
              <td data-label="Podešavanje"><Link className="table-button" href={browseLink(bank.id, "root")} prefetch={false}>Odaberi folder</Link>
                {folder && <form action={saveStatementArchiveFolder}>
                  <input type="hidden" name="bankId" value={bank.id} />
                  <input type="hidden" name="firmaId" value={firma.id} />
                  <input type="hidden" name="yearId" value={godina.id} />
                  <button className="table-button" name="unlink" value="true" type="submit">Ukloni vezu</button>
                </form>}
              </td>
            </tr>;
          })}</tbody>
        </table></div>}
        {folderError && <p role="alert">OneDrive folder trenutno nije dostupan.</p>}
        {selectedBank && currentFolder?.folder && !folderError && <div className="admin-stack">
          <strong>{selectedBank.naziv_banke} · {selectedBank.broj_racuna} · {currentFolder.name}</strong>
          {currentFolder.parentReference?.id && <>
            <Link href={browseLink(selectedBank.id, currentFolder.parentReference.id)} prefetch={false}>Nazad</Link>
            <form action={saveStatementArchiveFolder}>
              <input type="hidden" name="bankId" value={selectedBank.id} />
              <input type="hidden" name="firmaId" value={firma.id} />
              <input type="hidden" name="yearId" value={godina.id} />
              <input type="hidden" name="folderId" value={currentFolder.id} />
              <button className="primary-button" type="submit">Poveži ovaj folder</button>
            </form>
          </>}
          <ul>{children.map(child => <li key={child.id}>
            <Link href={browseLink(selectedBank.id, child.id)} prefetch={false}>{child.name}</Link>
          </li>)}</ul>
        </div>}
        {archiveIssues.length > 0 && <>
          <h4>Izvodi koji čekaju arhiviranje</h4>
          <ul>{archiveIssues.map(issue => <li key={issue.id}>
            Izvod {issue.izvod?.statement_number} ({issue.naziv_priloga}) · {issue.arhiva_status === "RETRY" ? "Čeka ponovni pokušaj" : "Potrebna provjera"} · {issue.arhiva_greska}
          </li>)}</ul>
          {archiveIssues.some(issue => issue.arhiva_status === "REVIEW") && <p>Nakon što riješite problem, ponovo povežite folder da pokrenete novi pokušaj.</p>}
        </>}
      </section>
      {mailEnabled && <p>Za automatske izvode, prijem priloga i arhiviranje provjerite <Link href="/agencija/podesavanja/automatizacije">dodjele i kvote firme</Link>.</p>}
      {mailEnabled && <MailSettingsForm key={`${firma.id}-${mailSettings?.updated_at.toISOString() || "new"}`} firmaId={firma.id} godinaId={godina.id} accounts={mailAccounts.map(a => ({ id: a.id, naziv: a.naziv, username: a.korisnicko_ime }))}
        initial={{ receiveDocuments:mailSettings?.prijem_dokumenata ?? false,documentsFrom:mailSettings?.dokumenti_od?.toISOString().slice(0,10) ?? "",mailAccountId: mailSettings?.mail_nalog_id ?? "", folder: mailSettings?.folder || "", subfolders: mailSettings?.ukljuci_podfoldere || false,
          inbox: mailSettings?.ukljuci_inbox ?? true, active: mailSettings?.aktivno ?? true,
          rules: parseMailRules(mailSettings?.pravila || []), version: mailSettings?.updated_at.toISOString() || "" }} />}
      {mailEnabled && documentReceipts.length > 0 && <section className="admin-panel"><h3>Prijem ostalih dokumenata iz maila</h3>
        <div className="table-wrapper"><table className="bank-table"><thead><tr><th scope="col">Poruka</th><th scope="col">Primljeno</th><th scope="col">Za tok izvoda</th><th scope="col">Preskočeno</th><th scope="col">Stanje</th></tr></thead><tbody>
        {documentReceipts.map(row=>{const meta=row.podaci as {subject?:string;from?:string;received?:string}|null;return <tr key={row.id}><td data-label="Poruka">{meta?.subject || "Mail poruka"}<small>{meta?.from}</small></td><td data-label="Primljeno">{row.primljeno}</td><td data-label="Za tok izvoda">{row.izvodi}</td><td data-label="Preskočeno">{row.preskoceno}</td><td data-label="Stanje">{row.status==="DONE" ? "Završeno" : row.greska || "Čeka ponovni pokušaj"}</td></tr>;})}
        </tbody></table></div></section>}

    </div>
  );
}
