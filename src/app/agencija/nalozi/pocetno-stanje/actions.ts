"use server";

import { postingAccount } from "@/lib/chart-period";
import { journalTypeScope } from "@/lib/journal-type-scope";
import { requireAccountingWrite } from "@/lib/accounting-write";

import { carrySettlementDetails } from "@/lib/settlements";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { permittedTarget } from "@/lib/chart-mapping";
import { allocation, decimal as centsToDecimal } from "@/lib/chart-allocation";
import { auditLogInTransaction, auditRequestMetadata } from "@/lib/audit";
import { requireAnyRole } from "@/lib/auth";
import { formatJournalCode, journalStatuses } from "@/lib/journals";
import {
  openingBalanceJournalType,
  openingBalanceSourceModule,
  openingBalanceSourceType,
  openingBalanceTotals
} from "@/lib/opening-balance";
import { combineResultLines, openingSource } from "@/lib/opening-result";
import { readWorkContext } from "@/lib/work-context";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function redirectOpeningBalance(message: string): never {
  redirect(`/agencija/nalozi/pocetno-stanje?poruka=${encodeURIComponent(message)}`);
}

const openingBalanceErrors = new Set([
  "godina_zakljucena", "pdv_zakljucan",
  "kontekst",
  "nema_salda",
  "pocetno_postoji",
  "prethodna_godina",
  "prava",
  "saldo_nebalansiran",
  "zakljucenje_nepotpuno",
  "rezultat_konto",
  "drugi_plan",
  "vrsta_naloga"
]);

export async function generateOpeningBalance(formData: FormData) {
  await requireAccountingWrite("NALOZI");
  const firmaId = value(formData, "firma_id");
  const poslovnaGodinaId = value(formData, "poslovna_godina_id");
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);

  const context = await readWorkContext();
  if (!user.agencija_id || !firmaId || !poslovnaGodinaId ||
      context.firmaId !== firmaId || context.poslovnaGodinaId !== poslovnaGodinaId) {
    redirectOpeningBalance("kontekst");
  }

  const allowed = await hasPermission(user, {
    firmaId,
    modul: "nalozi",
    akcija: "create"
  });

  if (!allowed) {
    redirectOpeningBalance("prava");
  }

  const accessFilter =
    user.rola === "admin_agencije"
      ? {}
      : {
          korisnici: {
            some: {
              korisnik_id: user.id,
              is_deleted: false
            }
          }
        };

  const metadata=await auditRequestMetadata();
  let result: {
    journal: {
      id: string;
      sifra: string | null;
      status: string;
    };
    sourceYear: number;
    targetYear: number;
    lineCount: number;
    totalCents: number;
  };

  try {
    result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM firme WHERE id=${firmaId}::uuid AND agencija_id=${user.agencija_id}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${poslovnaGodinaId}::uuid AND firma_id=${firmaId}::uuid FOR UPDATE`;
      const targetYear = await tx.poslovnaGodina.findFirst({
        where: {
          id: poslovnaGodinaId,
          firma_id: firmaId,
          firma: {
            agencija_id: user.agencija_id!,
            is_deleted: false,
            aktivan: true,
            ...accessFilter
          }
        },
        select: {
          id: true,
          godina: true,
          datum_od: true,
          zakljucena: true,
          firma: {
            select: {
              id: true,
              agencija_id: true
            }
          }
        }
      });

      if (!targetYear) {
        throw new Error("kontekst");
      }

      if (targetYear.zakljucena) {
        throw new Error("godina_zakljucena");
      }

      await tx.$executeRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(
          hashtext(${targetYear.firma.id}),
          hashtext(${targetYear.id})
        )`
      );

      const [sourceYear, journalType, existingJournal] = await Promise.all([
        tx.poslovnaGodina.findUnique({
          where: {
            firma_id_godina: {
              firma_id: firmaId,
              godina: targetYear.godina - 1
            }
          },
          select: {
            id: true,
            godina: true,
            datum_do: true
          }
        }),
        tx.vrstaNaloga.findFirst({
          where: {
            sifra: openingBalanceJournalType,
            aktivan: true,
            ...journalTypeScope(user.agencija_id!, firmaId)
          },
          select: {
            id: true,
            prefiks: true
          }
        }),
        tx.nalog.findFirst({
          where: {
            firma_id: firmaId,
            poslovna_godina_id: targetYear.id,
            is_deleted: false,
            vrsta_naloga: {
              sifra: openingBalanceJournalType
            }
          },
          select: {
            id: true
          }
        })
      ]);

      if (!sourceYear) {
        throw new Error("prethodna_godina");
      }

      await tx.$queryRaw`SELECT id FROM poslovne_godine WHERE id=${sourceYear.id}::uuid AND firma_id=${firmaId}::uuid FOR UPDATE`;
      const periods=await tx.$queryRaw<{status:string}[]>`SELECT status FROM pdv_periodi WHERE firma_id=${firmaId}::uuid AND datum_od<=${targetYear.datum_od.toISOString().slice(0,10)}::date AND datum_do>=${targetYear.datum_od.toISOString().slice(0,10)}::date FOR UPDATE`;
      if(periods.some(p=>p.status==="LOCKED")) throw Error("pdv_zakljucan");
      if (!journalType) {
        throw new Error("vrsta_naloga");
      }

      if (existingJournal) {
        throw new Error("pocetno_postoji");
      }

      await tx.$queryRaw`SELECT id FROM kontni_planovi ORDER BY id FOR SHARE`;
      const resultSource = await openingSource(tx, targetYear.firma.agencija_id, firmaId, sourceYear, targetYear.datum_od, true);
      const { enabled, targetPlan, mapping, routes, priorCodes, transfers, unclosed, to } = resultSource;
      if (resultSource.invalid) throw Error("rezultat_konto");
      let lines = resultSource.lines;
      let totals = openingBalanceTotals(lines);
      if (totals.debitCents !== totals.creditCents) throw Error("saldo_nebalansiran");
      if (enabled && unclosed.length) throw Error("zakljucenje_nepotpuno");
      if (!lines.length || !totals.debitCents) throw Error("nema_salda");

      const destinations=new Map<string,string>();
      const distribution:{source:string;partner:string|null;target:string;cents:number}[]=[];
      if (mapping) {
        if (value(formData,"potvrda_plana")!==String(targetPlan) || value(formData,"verzija")!==mapping.revision)
          throw Error("drugi_plan");
        const output:typeof lines=[];
        const cache=new Map<string,NonNullable<Awaited<ReturnType<typeof postingAccount>>>>();
        for(const {line,key,single,map} of mapping.rows) {
          let input:unknown;
          try {input=JSON.parse(value(formData,key));} catch {throw Error("drugi_plan");}
          const parts=allocation(input,line.debitCents||line.creditCents);
          const route = routes.get(line.accountCode);
          if(!parts || ((single || route) && parts.length!==1)) throw Error("drugi_plan");
          for(const {code: mapped, cents} of parts) {
            if(!permittedTarget(map,line.accountCode,mapped)) throw Error("drugi_plan");
            if (route && mapped !== route.current && mapped !== route.prior) throw Error("rezultat_konto");
            const code = route?.prior ?? mapped;
            if (enabled && (!/^[0-4]/.test(code) || code === to.profit || code === to.loss)) throw Error("drugi_plan");
            const account=cache.get(code)??await postingAccount(tx,firmaId,code,targetPlan);
            if(!account || account.koristi_radnu_jedinicu || (account.analitika_obavezna && !line.partnerId) ||
               (single && (!account.analitika_obavezna || !/^[24]/.test(code)))) throw Error("drugi_plan");
            cache.set(code,account);
            if(single) destinations.set(key,account.id);
            output.push({...line,accountId:account.id,accountCode:code,accountName:account.naziv,
              debitCents:line.debitCents?cents:0,creditCents:line.creditCents?cents:0});
            distribution.push({source:line.accountCode,partner:line.partnerId,target:code,cents});
          }
        }
        lines = enabled ? combineResultLines(output, priorCodes) : output;
        totals = openingBalanceTotals(lines);
        if (totals.debitCents !== totals.creditCents) throw Error("saldo_nebalansiran");
        if (!lines.length || !totals.debitCents) throw Error("nema_salda");
      }

      const lastJournal = await tx.nalog.findFirst({
        where: {
          firma_id: firmaId,
          poslovna_godina_id: targetYear.id,
          vrsta_naloga_id: journalType.id
        },
        orderBy: {
          broj: "desc"
        },
        select: {
          broj: true
        }
      });
      const number = (lastJournal?.broj ?? 0) + 1;
      const journal = await tx.nalog.create({
        data: {
          agencija_id: targetYear.firma.agencija_id,
          firma_id: firmaId,
          poslovna_godina_id: targetYear.id,
          vrsta_naloga_id: journalType.id,
          broj: number,
          sifra: formatJournalCode(journalType.prefiks, targetYear.godina, number),
          datum: targetYear.datum_od,
          opis: `Početno stanje preneseno iz ${sourceYear.godina}. godine`,
          status: journalStatuses.draft,
          source_type: openingBalanceSourceType,
          izvorni_dokument_id: enabled ? sourceYear.id : null,
          source_module: openingBalanceSourceModule,
          kreirao_korisnik_id: user.id,
          created_by: user.id,
          updated_by: user.id,
          stavke: {
            create: lines.map((line, index) => ({
              konto_id: line.accountId,
              komitent_id: line.partnerId,
              duguje: centsToDecimal(line.debitCents),
              potrazuje: centsToDecimal(line.creditCents),
              opis: `Početno stanje ${line.accountCode}${
                line.partnerName ? ` - ${line.partnerName}` : ""
              }`,
              redni_broj: index + 1,
              created_by: user.id,
              updated_by: user.id
            }))
          }
        },
        select: {
          id: true,
          sifra: true,
          status: true
        }
      });

      await carrySettlementDetails(tx, {agencyId: targetYear.firma.agencija_id, companyId: firmaId, yearId: targetYear.id, userId: user.id}, sourceYear.id, journal.id,destinations);
      await auditLogInTransaction(tx,{korisnikId:user.id,agencijaId:targetYear.firma.agencija_id,firmaId,
        modul:"agencija.nalozi",akcija:"generate_opening_balance",tipEntiteta:"Nalog",entitetId:journal.id,
        novaVrijednost:{journal,sourceYear:sourceYear.godina,targetYear:targetYear.godina,
          lineCount:lines.length,totalCents:totals.debitCents,targetPlan,distribution,transfers}},metadata);
      return {
        journal,
        sourceYear: sourceYear.godina,
        targetYear: targetYear.godina,
        lineCount: lines.length,
        totalCents: totals.debitCents
      };
    },{timeout:30000});
  } catch (error) {
    const message =
      error instanceof Error && openingBalanceErrors.has(error.message)
        ? error.message
        : "greska";

    redirectOpeningBalance(message);
  }

  revalidatePath("/agencija/nalozi");
  revalidatePath("/agencija/nalozi/pocetno-stanje");
  revalidatePath("/agencija/nalozi/bruto-bilans");
  redirect(`/agencija/nalozi/${result.journal.id}?poruka=nalog_kreiran`);
}
