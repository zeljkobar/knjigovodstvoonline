import { moduleDenied } from "./module-access";
import { type ModuleCode, moduleNames } from "./module-policy";
import { readWorkContext } from "./work-context";
import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser } from "./auth";
import { prisma } from "./prisma";
import { accountingChecksEnabled, accountingRestriction } from "./accounting-restriction";

export async function currentRestriction(...codes: ModuleCode[]) {
  if (!accountingChecksEnabled()) return null;
  const user = await getCurrentUser();
  if (!user?.agencija_id || user.rola === "admin") return null;
  const reason = await accountingRestriction(prisma, user.agencija_id);
  if (reason || !codes.length) return reason;
  const { firmaId } = await readWorkContext();
  const disabled = await moduleDenied(prisma, user.agencija_id, firmaId, codes);
  return disabled ? "Usluga „" + moduleNames[disabled] + "“ nije uključena za ovu firmu." : null;
}

// Called outside action catch blocks, before accepting uploads or external side effects.
// The existing authentication, grants, scope and period checks still run independently.
export async function requireAccountingWrite(...codes: ModuleCode[]) {
  const reason = await currentRestriction(...codes);
  if (reason) redirect("/agencija/samo-pregled" + (codes.length ? "?moduli=" + codes.join(",") : ""));
}

export async function accountingWriteDenied(...codes: ModuleCode[]) {
  const reason = await currentRestriction(...codes);
  if (!reason) return null;
  const message = "Samo pregled. " + reason;
  return Response.json({ error: message, message, code: "ACCOUNTING_READ_ONLY" },
    { status: 403, headers: { "Cache-Control": "no-store" } });
}
