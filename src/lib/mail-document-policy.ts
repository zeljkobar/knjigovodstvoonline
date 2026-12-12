import { createHash } from "node:crypto";
import { matchesMailRules, type MailMetadata, type MailRule } from "./company-mail-rules";

export const incomingDocumentPattern = /\.(pdf|tiff?|jpe?g|png|xml|html?|xlsx?|csv|docx?|txt|ods|odt)$/i;
export type IncomingMailAttachment = { index: number; filename: string; content: Buffer; contentType: string; inline?: boolean; matchesRules?: boolean; explicitStatementRule?: boolean };
export function mailReceivedDay(value: string | Date) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("Datum prijema poruke nije dostupan.");
  return new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Podgorica",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
}
export function incomingMailKey(companyId: string, accountId: string, source: string, messageId: string | null, attachment: IncomingMailAttachment) {
  return createHash("sha256").update(JSON.stringify([companyId,accountId,messageId || source,attachment.index,attachment.filename,
    createHash("sha256").update(attachment.content).digest("hex")])).digest("hex");
}
export function attachmentRuleFlags(rules: MailRule[], meta: Omit<MailMetadata,"filenames">, filename: string) {
  const mail = {...meta,filenames:[filename]};
  return {matchesRules:matchesMailRules(rules,mail),explicitStatementRule:rules.some(rule=>Boolean(rule.attachment.trim()) && matchesMailRules([rule],mail))};
}
export async function classifyMailAttachment(attachment: IncomingMailAttachment, inspect: () => Promise<boolean>): Promise<"BANK"|"DOCUMENT"|"IGNORE"> {
  if (!attachment.content.length || attachment.content.length > 20*1024*1024 || !incomingDocumentPattern.test(attachment.filename)) return "IGNORE";
  if (attachment.inline && /^image\//i.test(attachment.contentType)) return "IGNORE";
  if (/\.(pdf|xml|html?)$/i.test(attachment.filename)) {
    if (attachment.explicitStatementRule) return "BANK";
    if (attachment.matchesRules !== false && await inspect()) return "BANK";
  }
  return "DOCUMENT";
}
export function documentMailConfig<T extends {folder:string|null;includeInbox:boolean;rules:MailRule[]}>(config:T) {
  if (!config.folder || config.folder.toUpperCase() === "INBOX") throw new Error("Za dokumente izaberite zaseban mail folder firme.");
  return {...config,includeInbox:false,rules:[]};
}
export function mailFoldersOverlap(a:{folder:string|null;includeSubfolders:boolean},b:{folder:string|null;includeSubfolders:boolean}) {
  if (!a.folder || !b.folder) return false;
  return a.folder === b.folder || ["/","."].some(separator=>
    (a.includeSubfolders && b.folder!.startsWith(a.folder+separator)) ||
    (b.includeSubfolders && a.folder!.startsWith(b.folder+separator)));
}
