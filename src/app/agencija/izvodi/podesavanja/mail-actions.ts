"use server";

import { accountingChecksEnabled } from "@/lib/module-access";
import { AutomationDenied, lockAutomation, setAutomation } from "@/lib/automation-access";
import { requireAccountingWrite } from "@/lib/accounting-write";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireImapCompany, requireImapAgency } from "../imap/access";
import { getIzvodiContext } from "../_shared";
import { prisma } from "@/lib/prisma";
import { auditLogInTransaction } from "@/lib/audit";
import { listMailFolders, MailError } from "@/lib/imap-mail";
import { mailAccountOptions } from "@/lib/mail-accounts";
import { mailFoldersOverlap } from "@/lib/mail-document-policy";
import { receiveCompanyMailDocuments } from "@/lib/mail-document-reception";
import { requirePermissionForUser } from "@/lib/permissions";
import { parseMailRules } from "@/lib/company-mail-rules";

export async function loadCompanyMailFolders(accountId: string) {
  const user = await requireImapAgency();
  try { return { ok: true as const, folders: await listMailFolders(user.agencija_id!, accountId) }; }
  catch (error) { return { ok: false as const, message: error instanceof MailError ? error.message : "Foldere nije moguće učitati." }; }
}

export async function saveCompanyMailSettings(_previous: { message: string; ok: boolean }, form: FormData) {
  await requireAccountingWrite("IZVODI");
  const { user, firma } = await requireImapCompany(String(form.get("firma_id") || "missing"));
  const context = await getIzvodiContext("manage");
  if (!context.godina || context.firma?.id !== firma.id || String(form.get("godina_id")) !== context.godina.id) return { ok: false, message: "Radni kontekst je promijenjen. Osvježite stranicu." };
  if (context.godina.zakljucena) return { ok: false, message: "Poslovna godina je zaključena." };
  const accountId = String(form.get("mail_nalog_id") ?? "");
  try { await mailAccountOptions(user.agencija_id!, accountId); } catch { return { ok: false, message: "Izaberite aktivni mail nalog svoje agencije." }; }
  const folder = String(form.get("folder") || "").trim() || null;
  if (folder && (folder.length > 1024 || /[\x00\r\n]/.test(folder))) return { ok: false, message: "Neispravan folder." };
  const receiveDocuments = form.get("prijem_dokumenata") === "on";
  const fromRaw=String(form.get("dokumenti_od") || "");
  const documentsFrom=fromRaw ? new Date(`${fromRaw}T00:00:00Z`) : null;
  if (receiveDocuments && (!folder || folder.toUpperCase()==="INBOX" || !documentsFrom || Number.isNaN(documentsFrom.getTime()) || documentsFrom.toISOString().slice(0,10)!==fromRaw)) return {ok:false,message:"Za prijem dokumenata izaberite zaseban folder firme i ispravan početni datum."};
  if (receiveDocuments) {
    await requirePermissionForUser(user,{firmaId:firma.id,modul:"dokumentacija",akcija:"create"});
    if (!await prisma.dokumentaFolder.count({where:{firma_id:firma.id,agencija_id:user.agencija_id!}})) return {ok:false,message:"Prvo povežite osnovni OneDrive folder firme u Dokumentaciji."};
  }
  const includeInbox = form.get("ukljuci_inbox") === "on";
  if (!folder && !includeInbox) return { ok: false, message: "Izaberite folder ili uključite INBOX." };
  let rules;
  try {
    const value = String(form.get("pravila") || "[]");
    if (value.length > 25000) throw new Error("Previše podataka u pravilima.");
    rules = parseMailRules(JSON.parse(value));
  } catch { return { ok: false, message: "Provjerite pravila: do 20 redova, polja do 320 znakova, pošiljalac je puna email adresa ili prazno." }; }
  try {
    if (folder) {
      const folders = await listMailFolders(user.agencija_id!, accountId);
      if (!folders.some((item) => item.path === folder)) return { ok: false, message: "Folder nije pronađen na mail serveru. Ponovo učitajte foldere." };
    }
    const data = { prijem_dokumenata:receiveDocuments,dokumenti_od:receiveDocuments ? documentsFrom : null,mail_nalog_id: accountId, folder, ukljuci_inbox: includeInbox, ukljuci_podfoldere: form.get("ukljuci_podfoldere") === "on",
      aktivno: form.get("aktivno") === "on", pravila: rules, updated_by: user.id };
    await prisma.$transaction(async (tx) => {
      if (accountingChecksEnabled()) await lockAutomation(tx, user.agencija_id!);
      // Coordinate with company purge and verify tenant again before writing.
      const scope = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM firme WHERE id = ${firma.id}::uuid AND agencija_id = ${user.agencija_id}::uuid AND aktivan = true AND is_deleted = false FOR UPDATE`;
      if (!scope.length) throw new Error("scope");
      const year = await tx.poslovnaGodina.findFirst({ where: { id: context.godina!.id, firma_id: firma.id, zakljucena: false } });
      if (!year) throw new Error("year");
      const account = await tx.agencijaMailNalog.findFirst({ where: { id: accountId, agencija_id: user.agencija_id!, aktivan: true, is_deleted: false } });
      if (!account) throw new Error("account");
      if (receiveDocuments) {
        const others=await tx.firmaMailPodesavanje.findMany({where:{agencija_id:user.agencija_id!,mail_nalog_id:accountId,firma_id:{not:firma.id},aktivno:true,is_deleted:false}});
        if(others.some(other=>mailFoldersOverlap({folder,includeSubfolders:data.ukljuci_podfoldere},{folder:other.folder,includeSubfolders:other.ukljuci_podfoldere}))) throw new Error("overlap");
      }
      const old = await tx.firmaMailPodesavanje.findUnique({ where: { firma_id: firma.id } });
      if (old && old.agencija_id !== user.agencija_id) throw new Error("scope");
      if ((old?.updated_at.toISOString() || "") !== String(form.get("version") || "")) throw new Error("stale");
      if (accountingChecksEnabled() && (receiveDocuments !== !!old?.prijem_dokumenata || data.aktivno !== !!old?.aktivno)) {
        if (receiveDocuments || old?.prijem_dokumenata) {
          await setAutomation(tx, user.agencija_id!, firma.id, user.id, "AUTO_DOKUMENTACIJA", receiveDocuments && data.aktivno);
        }
      }
      const updated = await tx.firmaMailPodesavanje.upsert({ where: { firma_id: firma.id },
        create: { ...data, agencija_id: user.agencija_id!, firma_id: firma.id, created_by: user.id },
        update: { ...data, is_deleted: false, deleted_at: null, deleted_by: null }
      });
      await auditLogInTransaction(tx, { korisnikId: user.id, agencijaId: user.agencija_id, firmaId: firma.id,
        modul: "izvodi", akcija: "MAIL_SETTINGS_UPDATE", tipEntiteta: "FirmaMailPodesavanje", entitetId: updated.id,
        staraVrijednost: old, novaVrijednost: updated });
    });
    revalidatePath("/agencija/izvodi/podesavanja");
    revalidatePath("/agencija/izvodi/imap");
  } catch (error) {
    if (error instanceof AutomationDenied) return { ok: false, message: error.reason };
    return { ok: false, message: error instanceof MailError ? error.message : "Podešavanja nijesu sačuvana ili potvrđena. Osvježite stranicu i provjerite kontekst i posljednje izmjene." };
  }
  redirect("/agencija/izvodi/podesavanja?poruka=mail_sacuvana");
}

export async function receiveMailDocumentsNow(form:FormData) {
  await requireAccountingWrite("DOKUMENTACIJA");
  const {user,firma}=await requireImapCompany(String(form.get("firma_id") || "missing"));
  await requirePermissionForUser(user,{firmaId:firma.id,modul:"dokumentacija",akcija:"create"});
  let message="dokumenti_primljeni";
  try { const result=await receiveCompanyMailDocuments({userId:user.id,agencyId:user.agencija_id!,companyId:firma.id}); if(result.errors)message="dokumenti_provjera"; }
  catch {message="dokumenti_greska";}
  revalidatePath("/agencija/dokumentacija");
  revalidatePath("/agencija/izvodi/podesavanja");
  redirect(`/agencija/izvodi/podesavanja?poruka=${message}`);
}
