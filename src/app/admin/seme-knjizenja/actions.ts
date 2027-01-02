"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkChartActor, field, ChartError, type Level } from "@/lib/chart-management";
import { requireAccountingAgency } from "@/lib/accounting-restriction";
import { requireAccountingWrite } from "@/lib/accounting-write";
import { readWorkContext } from "@/lib/work-context";
import { auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";
import { definitions, modules } from "@/lib/scheme-catalog";
import {
  invalidInheritedCombination,
  importCandidates,
  permissionFor,
  schemeIssues,
  schemeOptions,
} from "@/lib/scheme-controls";
import { loadScheme, marker } from "@/lib/posting-schemes";

export async function saveGlobalScheme(form: FormData) {
  return save("global", form);
}
export async function saveAgencyScheme(form: FormData) {
  return save("agency", form);
}
export async function saveFirmScheme(form: FormData) {
  return save("company", form);
}

async function save(level: Level, form: FormData) {
  const global = level === "global",
    user = await requireRole(global ? "admin" : "admin_agencije");
  const agency = global ? undefined : (user.agencija_id ?? undefined);
  const firm = level === "company" ? ((await readWorkContext()).firmaId ?? undefined) : undefined;
  const plan = Number(field(form, "plan")),
    group = field(form, "modul"),
    operation = field(form, "radnja");
  const path = global ? "/admin/seme-knjizenja" : "/agencija/podesavanja/seme-knjizenja";
  const params = new URLSearchParams({ plan: String(plan), modul: group, nivo: level });
  if (!global) await requireAccountingWrite("NALOZI");
  const metadata = await auditRequestMetadata();
  try {
    if ((!global && !agency) || (level === "company" && (!firm || field(form, "firma") !== firm)))
      throw new ChartError("kontekst");
    if (!Number.isSafeInteger(plan) || plan < 2 || plan > 2147483647 || !Object.hasOwn(modules, group))
      throw new ChartError("podaci");
    await prisma.$transaction(async (tx) => {
      const plans = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM kontni_planovi WHERE id=${plan} FOR UPDATE`;
      if (!plans.length) throw new ChartError("podaci");
      await checkChartActor(tx, user, level);
      if (agency) await requireAccountingAgency(tx, agency, firm ?? null, "NALOZI", permissionFor(group));
      const scope = { agency, firm };
      const before = await loadScheme(tx, plan, scope);
      if (before.revision !== field(form, "verzija")) throw new ChartError("staro");
      const options = await schemeOptions(tx, plan, scope);
      const keys = new Map<string, string | null>();
      if (operation === "activate" || operation === "pause") {
        if (!global || field(form, "potvrda") !== "on") throw new ChartError("prava");
        keys.set(marker, operation === "activate" ? "1" : "0");
      } else if (operation === "import") {
        const source = field(form, "izvor");
        if (
          level !== "agency" ||
          !agency ||
          !/^[a-f0-9-]{36}$/i.test(source) ||
          !(await tx.firma.findFirst({ where: { id: source, agencija_id: agency, aktivan: true, is_deleted: false } }))
        )
          throw new ChartError("kontekst");
        await requireAccountingAgency(tx, agency, source, permissionFor(group));
        const candidates = await importCandidates(tx, plan, agency, source, group);
        for (const raw of form.getAll("izbor")) {
          const key = String(raw),
            code = candidates.get(key);
          if (!code || field(form, "predlog." + key) !== code) throw new ChartError("staro");
          keys.set(key, code);
        }
      } else if (operation === "save" || operation === "reset") {
        const key = field(form, "kljuc"),
          def = definitions.get(key);
        if (!def || def.group !== group) throw new ChartError("podaci");
        const value = field(form, "vrijednost");
        if (
          operation === "save" &&
          (!value || value.length > 150 || value.startsWith("@") || (value === "-" && !def.optional))
        )
          throw new ChartError("podaci");
        keys.set(key, operation === "reset" ? null : value);
      }
      if (!keys.size) throw new ChartError("podaci");
      const where = { plan_id: plan, agencija_id: agency ?? null, firma_id: firm ?? null };
      const changes = [];
      for (const [kljuc, vrijednost] of keys) {
        const old = before.rows.find(
          (r) => r.kljuc === kljuc && r.firma_id === where.firma_id && r.agencija_id === where.agencija_id,
        );
        if (vrijednost === null) {
          if (!old) throw new ChartError("podaci");
          await tx.semaKnjizenja.delete({ where: { id: old.id } });
        } else if (old) await tx.semaKnjizenja.update({ where: { id: old.id }, data: { vrijednost } });
        else await tx.semaKnjizenja.create({ data: { ...where, kljuc, vrijednost } });
        changes.push({ kljuc, prije: old?.vrijednost ?? null, poslije: vrijednost });
      }
      const after = await loadScheme(tx, plan, scope);
      const issues = schemeIssues(after, options);
      const previous = schemeIssues(before, options);
      if (
        operation !== "pause" &&
        [...issues.keys()].some((k) => operation === "activate" || keys.has(k) || !previous.has(k))
      )
        throw new ChartError("neispravno");
      if (
        operation !== "pause" &&
        (await invalidInheritedCombination(tx, after, scope, operation === "activate" ? "ALL" : group))
      )
        throw new ChartError("sukob");
      await auditLogInTransaction(tx, {
        korisnikId: user.id,
        agencijaId: agency,
        firmaId: firm,
        modul: "seme_knjizenja",
        akcija: operation,
        tipEntiteta: "SemaKnjizenja",
        entitetId: (operation === "reset" ? before : after).byKey.get(changes[0].kljuc)?.id,
        staraVrijednost: { verzija: before.revision },
        novaVrijednost: { plan, level, changes, izvor: operation === "import" ? field(form, "izvor") : null },
      }, metadata);
    });
    revalidatePath(path);
    params.set("poruka", "ok");
  } catch (e) {
    if (!(e instanceof ChartError)) throw e;
    params.set("poruka", e.message);
  }
  redirect(path + "?" + params);
}
