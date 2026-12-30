import { FiscalRetryControls } from "@/components/FiscalRetryControls";
import { fiscalRetryState } from "@/lib/fiscal-retry";
import { officeWithoutJournal } from "@/lib/office-kif";
import { moduleDenied } from "@/lib/module-access";
import { accountingPaused, canStartSale } from "@/lib/fiscal-sale-subscription";
import { hasPermission } from "@/lib/permissions";
import { InvoiceAdvancePanel } from "@/components/InvoiceAdvancePanel";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OutgoingInvoiceLinesEditor } from "@/components/OutgoingInvoiceLinesEditor";
import { itemPriceTypes } from "@/lib/inventory";
import { isAccountingInvoice, isOrdinaryInvoice, agencyInvoiceLabel } from "@/lib/outgoing-invoice";
import { prisma } from "@/lib/prisma";
import { readWorkContext } from "@/lib/work-context";
import { getInventoryContext, InventoryAccessDenied, MissingInventoryContext } from "../../_shared";
import { deleteOutgoingInvoiceDraft, finalizeOutgoingInvoice, fiscalizeOutgoingInvoice, saveOutgoingInvoiceDraft, updateOutgoingInvoiceHeader } from "../actions";

const messages: Record<string, string> = {
  auto_prava: "Za završetak je potreban korisnik sa pravima za kreiranje naloga i uključene radnje knjiženja i prenosa u KIF.",
  auto_duplikat: "Pronađen je mogući duplikat ili povezana korekcija. Provjerite naloge i KIF prije nastavka.",
  auto_vrsta: "U KIF/KUF → Podešavanja izaberite aktivnu vrstu KIF knjige.",
  auto_vise_knjiga: "Postoji više KIF knjiga iste vrste za ovaj mjesec. Provjerite knjige ili isključite automatski prenos i odaberite knjigu ručno.",
  auto_zatvorena: "Mjesečna KIF knjiga je zatvorena. Provjerite period i status knjige.",
  auto_pdv: "Provjerite aktivne PDV stope i poreske iznose računa.",
  auto_obrada: "Fiskalizacija je potvrđena. Provjerite stanje naloga i KIF-a. Ako se greška ponovi, prijavite broj fakture podršci.",
  auto_provjera: "Obrada je prekinuta zbog druge izmjene ili isteka vremena. Osvježite stranicu i provjerite stanje naloga i KIF-a.",
  godina: "Provjerite poslovnu godinu i datume računa.",
  godina_zakljucena: "Poslovna godina je zaključana.",
  nalog_datum: "Datum naloga nije u poslovnoj godini.",
  pdv_period_zakljucan: "PDV period je zaključan.",
  konto_nevalidno: "Provjerite aktivna analitička konta izlaznih faktura u Robno → Podešavanja.",
  partner_obavezan: "Provjerite kupca i obaveznu analitiku konta.",
  poslovna_jedinica_obavezna: "Konto zahtijeva aktivnu poslovnu jedinicu.",
  nalog_nije_balansiran: "Provjerite ravnotežu šeme knjiženja izlaznih faktura.",
  stavka_iznos: "Provjerite iznose stavki naloga.",
  nalog_greska: "Provjerite status naloga fakture.",
  prava: "Nemate pravo za izmjenu ovog računa.", avans_knjizen: "Nalog avansa je pripremljen. Avans čeka preuzimanje u KIF.", avans: "Provjerite fiskalnu konfiguraciju, PIB kupca i iznos izabranog avansa.", zakljucana: "Poslovna godina je zaključana.", brisanje_nedozvoljeno: "Brisanje nije dozvoljeno: faktura ima povezane dokumente ili potvrđenu fiskalizaciju.", potvrdi_otkazivanje: "Nacrt je još spreman za slanje. Administrator agencije mora posebno potvrditi otkazivanje neposlatog nacrta u Fiscal API-ju.", fiskalni_status_nepotvrdjen: "Brisanje je zaustavljeno: nije potvrđeno da je fiskalizacija odbijena. Provjerite fiskalni status prije ponavljanja.", kreirana: "Nacrt je otvoren. Dodajte stavke računa.", sacuvana: "Stavke i obračun fakture su sačuvani.", zaglavlje: "Podaci računa su sačuvani.", stavke: "Dodajte najmanje jednu stavku.", artikal: "Izabrani artikal nije dostupan.", pdv: "Artikal mora imati podešenu PDV stopu.", iznosi: "Provjerite količine, cijene i rabate.", nije_nacrt: "Mijenjati se može samo nacrt fakture.", magacin: "Izabrani magacin nije dostupan.", magacin_obavezan: "Za fakturu koja sadrži robu izaberite magacin.", pdv_period: "PDV period za datum računa ili prometa je zaključan.", podesavanja: "Prvo podesite sva potrebna konta u Robno → Podešavanja.", vrsta_naloga: "Nije dostupna vrsta naloga Izlazni računi.", konto: "Konto iz šeme nije dostupan.", balans: "Šema fakture nije izbalansirana.", fiskalizacija_obavezna: "Ova firma koristi Summa fiskalizaciju. Faktura se ne može završiti bez uspješne fiskalizacije." };
function money(value: { toString(): string }) { return Number(value.toString()).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
export default async function OutgoingInvoiceDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ poruka?: string; avans_poruka?: string; razmjena?: string }> }) {
  const [{ id }, { poruka, avans_poruka, razmjena }, context, work] = await Promise.all([params, searchParams, getInventoryContext("view"), readWorkContext()]);
  if (!context.firma || !work.poslovnaGodinaId) return <MissingInventoryContext title="Izlazna faktura" />;
  if (!context.allowed) return <InventoryAccessDenied title="Izlazna faktura" />;
  const [invoice, items, warehouses, groups, units, vatRates] = await Promise.all([
    prisma.fiskalniIzlazniRacun.findFirst({ where: { id, agencija_id: context.user.agencija_id!, firma_id: context.firma.id, poslovna_godina_id: work.poslovnaGodinaId, sales_channel: { not: "POS" }, is_deleted: false }, include: { original_invoice: { select: { id: true, broj_racuna: true } }, corrective_invoices: { where: { is_deleted: false }, select: { id: true, fiscal_status: true, document_type: true } }, kupac: true, magacin: true, firma: { select: { fiscalCompanyLink: { select: { fiscal_environment: true, fiscal_api_company_id: true, is_suspended: true } } } }, poslovna_godina: { select: { zakljucena: true } }, stavke: { orderBy: { redni_broj: "asc" } } } }),
    prisma.artikal.findMany({ where: { agencija_id: context.user.agencija_id!, firma_id: context.firma.id, aktivan: true, is_deleted: false }, include: { jedinica_mjere: true, pdv_stopa: true, cijene: { where: { aktivna: true, is_deleted: false, OR: [{ vazi_od: null }, { vazi_od: { lte: new Date() } }], AND: [{ OR: [{ vazi_do: null }, { vazi_do: { gte: new Date() } }] }] }, orderBy: [{ created_at: "desc" }] } }, orderBy: [{ sifra: "asc" }, { naziv: "asc" }] }),
    prisma.magacin.findMany({ where: { agencija_id: context.user.agencija_id!, firma_id: context.firma.id, aktivan: true, is_deleted: false }, orderBy: [{ sifra: "asc" }] }),
    prisma.grupaArtikla.findMany({ where: { agencija_id: context.user.agencija_id!, firma_id: context.firma.id, aktivna: true, is_deleted: false }, orderBy: { naziv: "asc" }, select: { id: true, sifra: true, naziv: true } }),
    prisma.jedinicaMjere.findMany({ where: { aktivna: true }, orderBy: [{ redosljed: "asc" }, { naziv: "asc" }], select: { id: true, sifra: true, naziv: true } }),
    prisma.pdvStopa.findMany({ where: { agencija_id: context.user.agencija_id!, aktivna: true }, orderBy: [{ redosljed: "asc" }, { procenat: "asc" }], select: { id: true, naziv: true, procenat: true } })
  ]);
  if (!invoice) notFound();
  const journal = invoice.nalog_id && poruka?.startsWith("zavrsena:") &&
    await hasPermission(context.user, { firmaId: context.firma.id, modul: "nalozi", akcija: "view" })
    ? await prisma.nalog.findFirst({
    where: { id: invoice.nalog_id, firma_id: context.firma.id, agencija_id: context.user.agencija_id!,
      poslovna_godina_id: work.poslovnaGodinaId, is_deleted: false, izvorni_dokument_id: invoice.id },
    select: { sifra: true, status: true }
  }) : null;
  const recovery = fiscalRetryState(invoice, razmjena);
  const waitingForKif = !invoice.nalog_id && !invoice.kif_entry_id && !!await prisma.fiskalniIzlazniRacun.findFirst({
    where: { ...officeWithoutJournal({ agencija_id: context.user.agencija_id!, firma_id: context.firma.id }),
      id: invoice.id, poslovna_godina_id: work.poslovnaGodinaId },
    select: { id: true }
  });
  const postingContext = await getInventoryContext("post", true);
  const canAccount = postingContext.allowed && await hasPermission(context.user,{firmaId:context.firma.id,modul:"nalozi",akcija:"create"});
  const editContext = await getInventoryContext("update", true);
  const stornoContext = await getInventoryContext(["cancel", "post"], true);
  const reversed = invoice.corrective_invoices.some((item) => item.fiscal_status === "Fiscalized" && item.document_type === "OFFICE_STORNO");
  const isCorrection = invoice.document_type === "OFFICE_STORNO";
  const deleteContext = await getInventoryContext("delete");
  const canDelete = !recovery.review && invoice.document_type === "INVOICE" && deleteContext.allowed && invoice.status === "DRAFT" && !invoice.poslovna_godina.zakljucena && ["DRAFT", "NOT_REQUIRED", "FiscalizationFailed"].includes(invoice.fiscal_status) && (invoice.fiscal_status === "FiscalizationFailed" || !invoice.last_fiscal_attempt_at) && !invoice.nalog_id && !invoice.kif_entry_id;
  const fiscalizedDraft = !waitingForKif && invoice.document_type === "INVOICE" && invoice.fiscal_status === "Fiscalized" &&
    (invoice.status === "DRAFT" || (invoice.status === "FINALIZED" && ["SUBSCRIPTION_DEFERRED", "ACCOUNTING_PENDING"].includes(invoice.kif_status)));
  const scope = { agencijaId: context.user.agencija_id!, firmaId: context.firma.id };
  const summa = invoice.fiskalizacija_rezim === "SUMMA";
  const [paused, inventoryBlocked, postingBlocked, office, fiscalPermission] = await Promise.all([
    accountingPaused(prisma, scope.agencijaId),
    moduleDenied(prisma, scope.agencijaId, scope.firmaId, ["ROBNO"]),
    moduleDenied(prisma, scope.agencijaId, scope.firmaId, ["IZLAZNI_RACUNI", "NALOZI"]),
    summa && canStartSale(prisma, scope, { modul: "fiskalizacija" }),
    summa && hasPermission(context.user, { firmaId: scope.firmaId, modul: "fiskalizacija", akcija: "post" })
  ]);
  const saleEnabled = office && !!invoice.firma.fiscalCompanyLink?.fiscal_api_company_id && !invoice.firma.fiscalCompanyLink.is_suspended;
  const draft = invoice.document_type === "INVOICE" && invoice.status === "DRAFT" && !invoice.poslovna_godina.zakljucena;
  const accountingDraft = !paused && isOrdinaryInvoice(invoice);
  const editable = draft && ["DRAFT", "NOT_REQUIRED"].includes(invoice.fiscal_status) &&
    editContext.allowed && (accountingDraft || saleEnabled || (!summa && !inventoryBlocked && !paused));
  const invoiceCatalog = accountingDraft && !!inventoryBlocked;
  const retry = !!invoice.last_fiscal_attempt_at && ["FiscalizationFailed", "FiscalizationPending"].includes(invoice.fiscal_status);
  const canIssue = summa
    ? fiscalPermission && (saleEnabled || retry)
    : canAccount && !paused && !postingBlocked && (isOrdinaryInvoice(invoice) ? isAccountingInvoice(invoice) : !inventoryBlocked);
  const canFinish = postingContext.allowed && !invoice.poslovna_godina.zakljucena &&
    (fiscalizedDraft || (draft && canIssue));
  const hint = summa
    ? saleEnabled ? "Obavezna fiskalizacija kroz Summa" : "Fiskalizacija trenutno nije dostupna. Možete sačuvati i štampati nacrt."
    : invoice.firma.fiscalCompanyLink?.fiscal_api_company_id
      ? "Provjerite fiskalnu vezu firme prije završavanja fakture."
      : postingBlocked && !paused
        ? "Za završavanje fakture potrebni su Nalozi i KIF."
        : "Bez fiskalizacije kroz Summa";
  const fiscalizationPending = recovery.busy;
  const options = items.filter((item) => item.pdv_stopa).map((item) => {
    const prices = item.cijene; const chosen = prices.find((price) => price.komitent_id === invoice.kupac_id && (!price.magacin_id || price.magacin_id === invoice.magacin_id)) ?? prices.find((price) => price.magacin_id === invoice.magacin_id) ?? prices.find((price) => price.tip === itemPriceTypes.promotional) ?? prices.find((price) => price.tip === itemPriceTypes.retail) ?? prices.find((price) => price.tip === itemPriceTypes.wholesale) ?? prices[0];
    return { id: item.id, code: item.sifra, name: item.naziv, unit: item.jedinica_mjere.oznaka, vat: context.firma!.pdv_obveznik ? Number(item.pdv_stopa!.procenat.toString()) : 0, service: item.usluga, netPrice: chosen?.cijena_bez_pdv.toString() ?? "", grossPrice: chosen?.cijena_sa_pdv.toString() ?? "" };
  });
  return <div className="admin-stack outgoing-invoice-page"><header className="admin-header"><div><p className="eyebrow">Robno / Prodaja / Izlazne fakture</p><h2>{invoice.document_type === "ADVANCE_SETTLEMENT" ? "Umanjenje avansa · " : invoice.vrsta_racuna === "ADVANCE" ? "Avans · " : ""}{invoice.interni_broj}</h2><p className="muted-text">{invoice.kupac.naziv} · {invoice.datum_racuna.toLocaleDateString("sr-Latn-ME")}</p></div><div className="header-actions"><span className="status-pill">{reversed ? "Stornirana" : isCorrection ? "Storno faktura" : recovery.label ?? agencyInvoiceLabel(invoice, waitingForKif)}</span>{["FINALIZED", "WAITING_KIF", "POSTED"].includes(invoice.status)&&["Fiscalized","StornoCreated"].includes(invoice.fiscal_status)?<><Link className="secondary-button" prefetch={false} href={`/agencija/pos/promet/racun/${invoice.id}/pdf`}>Preuzmi PDF</Link><Link className="secondary-button" href={`/agencija/fiskalna-dostava?iz=robno&racun=${invoice.id}`}>Pošalji mejlom</Link></>:null}<Link className="secondary-button" href={`/stampa/robno/izlazne-fakture/${invoice.id}`} target="_blank">Štampa</Link><Link className="secondary-button" href={invoice.vrsta_racuna === "ADVANCE" ? "/agencija/robno/avansni-racuni" : "/agencija/robno/izlazne-fakture"}>Nazad</Link></div></header>
    {waitingForKif && <p className="admin-message">Račun je fiskalizovan. Preuzmite ga u <Link href="/agencija/racuni/pregled-kif">KIF knjizi za mjesec izdavanja</Link> i proknjižite kroz zajednički nalog.</p>}
    {stornoContext.allowed && invoice.vrsta_racuna !== "ADVANCE" && !invoice.avansni_racun_id && invoice.document_type === "INVOICE" && invoice.fiscal_status === "Fiscalized" ? <section className="admin-panel"><Link className="table-button table-button-danger" href={`/agencija/robno/izlazne-fakture/${invoice.id}/storno`}>{invoice.corrective_invoices.length ? "Otvori / nastavi storno" : "Storniraj fakturu"}</Link>{reversed ? <p>Za ovu fakturu postoji potvrđen fiskalni storno. Original i njegove računovodstvene evidencije ostaju sačuvani.</p> : null}</section> : null}
    {isCorrection && invoice.original_invoice ? <section className="admin-panel"><h3>Storno fakture {invoice.original_invoice.broj_racuna}</h3><p>{invoice.correction_reason}</p><Link className="table-link" href={`/agencija/robno/izlazne-fakture/${invoice.original_invoice.id}/storno`}>Status i nastavak storna</Link></section> : null}
    {recovery.review && <p role="status" className="status-banner warning">
      {invoice.fiscal_error_code === "INTERNAL_SERVER_ERROR" || !invoice.fiscal_error_message
        ? "Ishod fiskalizacije nije potvrđen. Provjerite status ovog računa prije novog pokušaja."
        : invoice.fiscal_error_message}
      {invoice.correlation_id && !recovery.retryId ? " ID za podršku " + invoice.correlation_id : ""}
    </p>}
    {poruka && poruka !== "provjereno" && !(recovery.review && poruka === "fiskalizacija_greska") ? <p className="admin-message">{poruka === "pretplata" ? (fiscalizedDraft ? "Fiskalni rezultat je sačuvan. Knjiženje čeka obnovu pretplate agencije." : "Provjerite pretplatu i dostupnost Naloga i KIF-a za ovu firmu.") :
      poruka === "fiskalizacija_greska" && invoice.fiscal_error_code === "FISCAL_READY_TO_SUBMIT" ? invoice.fiscal_error_message :
      poruka === "stale_potvrda" || poruka === "potvrda" ? "Potvrda nedostaje ili je zastarjela. Provjerite trenutni status računa." :
      poruka === "office_licenca" ? "OFFICE licenca nije aktivna za izdavanje novih računa. Obratite se administratoru." :
      poruka === "lokalno_uskladjivanje" ? "Prije knjiženja potrebno je uskladiti lokalne podatke o potvrđenom fiskalnom računu." :
      poruka === "povezan" ? "Dokument je već povezan ili nije predviđen za knjiženje." :
      poruka.startsWith("zavrsena:") ? (journal
        ? `${journal.status === "POSTED" ? "Proknjižen je nalog" : "Kreiran je nacrt naloga"} ${journal.sifra}. ${invoice.kif_entry_id ? "Račun je prenesen u KIF." : "Račun čeka preuzimanje u KIF."}`
        : "Provjerite status fakture.") : poruka.startsWith("lager:") ? `Nema dovoljno robe ${poruka.split(":")[1] ?? ""}. Dostupno: ${poruka.split(":")[2] ?? "0"}.` : poruka.startsWith("nabavna:") ? `Artikal ${poruka.split(":")[1] ?? ""} nema prosječnu nabavnu cijenu.` : poruka === "fiskalizacija_greska" ? `Fiskalizacija nije uspjela: ${invoice.fiscal_error_message ?? "Fiscal API je odbio zahtjev."}${invoice.correlation_id ? ` (Correlation ID: ${invoice.correlation_id})` : ""}` : poruka === "fiskalizacija_u_toku" ? "Fiskalizacija ovog računa je već pokrenuta. Sačekajte odgovor prije novog pokušaja." : messages[poruka] ?? poruka}</p> : null}
    <section className="metric-grid"><article className="metric"><span>Osnovica</span><strong>{money(invoice.ukupno_osnovica)} €</strong></article><article className="metric"><span>PDV</span><strong>{money(invoice.ukupno_izlazni_pdv)} €</strong></article><article className="metric"><span>Za plaćanje</span><strong>{money(invoice.ukupno_sa_pdv)} €</strong></article></section>
    <section className="admin-panel"><div className="panel-header"><div><h3>Podaci računa</h3><p className="muted-text">Kupac: {invoice.kupac.naziv}{invoice.kupac.pib ? ` · PIB ${invoice.kupac.pib}` : ""}</p></div><small className="admin-hint">{draft && !fiscalizedDraft && !retry ? hint : summa ? "Summa fiskalizacija" : "Bez fiskalizacije kroz Summa"}</small></div>{editable ? <form data-review-allowed={saleEnabled ? "" : undefined} action={updateOutgoingInvoiceHeader} className="admin-form"><input type="hidden" name="firma_id" value={context.firma.id} /><input type="hidden" name="faktura_id" value={invoice.id} /><label><span>Magacin za robu</span><select name="magacin_id" defaultValue={invoice.magacin_id ?? (warehouses.length === 1 ? warehouses[0].id : "")}><option value="">Bez magacina (samo usluge)</option>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.sifra} · {warehouse.naziv}</option>)}</select></label><label><span>Način plaćanja</span><select name="nacin_placanja" defaultValue={invoice.nacin_placanja}><option value="BANK_TRANSFER">Virman</option><option value="CASH">Gotovina</option><option value="CARD">Kartica</option><option value="OTHER">Drugo</option></select></label><label className="form-wide"><span>Napomena</span><input name="napomena" defaultValue={invoice.napomena ?? ""} /></label><div className="form-actions form-wide"><button className="secondary-button" type="submit">Sačuvaj podatke računa</button></div></form> : <div className="invoice-summary-grid"><span>Datum prometa <strong>{invoice.datum_prometa.toLocaleDateString("sr-Latn-ME")}</strong></span><span>Datum valute <strong>{invoice.datum_valute?.toLocaleDateString("sr-Latn-ME") ?? "-"}</strong></span><span>Magacin <strong>{invoice.magacin ? `${invoice.magacin.sifra} · ${invoice.magacin.naziv}` : "-"}</strong></span></div>}</section>
    <section className="admin-form-section"><div className="panel-header"><div><h3>Stavke fakture</h3><p className="muted-text">Izaberite artikal, unesite količinu i po potrebi korigujte cijenu ili rabat.</p></div><span>{options.length} aktivnih artikala i usluga</span></div><form data-review-allowed={saleEnabled ? "" : undefined} action={saveOutgoingInvoiceDraft}><input type="hidden" name="firma_id" value={context.firma.id} /><input type="hidden" name="faktura_id" value={invoice.id} /><OutgoingInvoiceLinesEditor quickItemEndpoint={invoiceCatalog ? `/api/inventory/items/quick-create?faktura=${invoice.id}` : undefined} disabled={!editable} items={options} groups={groups.map((group) => ({ id: group.id, label: `${group.sifra} · ${group.naziv}` }))} units={units.map((unit) => ({ id: unit.id, label: `${unit.sifra} · ${unit.naziv}` }))} vatRates={vatRates.map((rate) => ({ id: rate.id, label: `${rate.naziv} (${rate.procenat.toString()}%)` }))} initialLines={invoice.stavke.map((line) => ({ itemId: line.artikal_id, quantity: line.kolicina.toString(), netUnitPrice: line.jedinicna_cijena_bez_pdv.toString(), discountPercent: line.rabat_procenat.toString(), note: line.napomena ?? "" }))} />{editable ? <div className="form-actions"><button className="primary-button" type="submit" aria-keyshortcuts="F8">Sačuvaj nacrt <kbd>F8</kbd></button></div> : null}</form></section>
    {canFinish ? <section className="admin-panel"><div className="panel-header"><div><h3>Završavanje fakture</h3><p className="muted-text">{invoice.vrsta_racuna === "ADVANCE" ? "Avans se knjiži po šemi primljenih avansa i izlaznog PDV-a, bez prihoda ili razduženja lagera." : fiscalizedDraft ? "Fiskalizacija je potvrđena. Nakon provjere izaberite „Završi knjiženje“. Račun se neće ponovo slati Poreskoj upravi." : !summa ? "Završavanjem se kreira nacrt naloga. Faktura čeka preuzimanje u KIF." : "Nakon potvrde fiskalizacije nalog i prenos u KIF obrađuju se prema podešavanjima firme."}</p></div><span>{invoice.fiskalizacija_rezim === "SUMMA" ? `Fiskalno okruženje: ${invoice.firma.fiscalCompanyLink?.fiscal_environment ?? "provjera pri slanju"}` : "Bez Summa fiskalizacije"}</span></div><form data-review-allowed={!fiscalizedDraft && (saleEnabled || (invoice.fiskalizacija_rezim === "SUMMA" && invoice.fiscal_status === "FiscalizationPending")) ? "" : undefined} action={fiscalizedDraft ? finalizeOutgoingInvoice : invoice.fiskalizacija_rezim === "SUMMA" ? fiscalizeOutgoingInvoice : finalizeOutgoingInvoice} className="form-actions"><input type="hidden" name="firma_id" value={context.firma.id} /><input type="hidden" name="faktura_id" value={invoice.id} /><input type="hidden" name="expected_updated_at" value={invoice.updated_at.toISOString()} />
      {recovery.review && summa ? <FiscalRetryControls retryId={recovery.retryId}
        environment={invoice.fiscal_environment ?? invoice.firma.fiscalCompanyLink?.fiscal_environment ?? ""}
        disabled={!invoice.stavke.length} /> : <button className="primary-button" disabled={!invoice.stavke.length || fiscalizationPending} type="submit">{fiscalizedDraft ? "Završi knjiženje" : invoice.fiskalizacija_rezim === "SUMMA" ? fiscalizationPending ? "Fiskalizacija u toku…" : "Fiskalizuj" : "Završi fakturu i kreiraj nalog"}</button>}</form>{invoice.fiskalizacija_rezim === "SUMMA" && !fiscalizedDraft && !recovery.review ? <p className="admin-hint">Dugme automatski koristi aktivno Test ili Production okruženje. U produkciji ovaj klik predstavlja eksplicitnu potvrdu slanja konačnog nacrta.</p> : null}</section> : null}
    {canDelete ? <section className="admin-panel"><h3 id="brisanje-nacrta">Brisanje nacrta</h3><p>Nacrt će biti uklonjen iz pregleda faktura. Njegov interni broj i istorija fiskalnih pokušaja ostaju evidentirani. Za neuspjelu fiskalizaciju sistem prvo provjerava da nije potvrđen fiskalni račun.</p><form action={deleteOutgoingInvoiceDraft} className="compact-form"><input type="hidden" name="firma_id" value={context.firma.id} /><input type="hidden" name="faktura_id" value={invoice.id} /><label className="single-checkbox"><input type="checkbox" required />Potvrđujem brisanje ovog nacrta</label>
      {invoice.fiscal_status === "FiscalizationFailed" && invoice.fiscal_api_invoice_id && context.user.rola === "admin_agencije" ?
        <label className="single-checkbox"><input type="checkbox" name="cancel_unsubmitted" value={invoice.id} />
          Ako nacrt nije poslat Poreskoj upravi, potvrđujem i njegovo trajno otkazivanje u Fiscal API-ju. Ovo nije storno.
        </label> : null}
      <button className="secondary-button" type="submit">Obriši nacrt</button></form></section> : null}
  {saleEnabled || !isOrdinaryInvoice(invoice) || fiscalizedDraft ? <InvoiceAdvancePanel id={invoice.id} context={{agencijaId:context.user.agencija_id!,firmaId:context.firma.id,poslovnaGodinaId:work.poslovnaGodinaId,userId:context.user.id,userName:context.user.korisnicko_ime}} canEdit={editContext.allowed && !invoice.poslovna_godina.zakljucena} canAccount={canAccount && !invoice.poslovna_godina.zakljucena} canSettle={stornoContext.allowed && !invoice.poslovna_godina.zakljucena} message={avans_poruka}/> : null}
</div>;
}
