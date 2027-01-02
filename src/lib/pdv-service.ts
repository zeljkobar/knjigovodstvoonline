import { createHash } from "node:crypto";
import { settlementState } from "./advance-invoice";
import { decimalToScaled } from "./inventory-calculation";
import { tapeBookType } from "@/lib/kif-pazar";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { getCurrentUser, requireAnyRole } from "./auth";
import { hasPermission, type PermissionAction } from "./permissions";
import { prisma } from "./prisma";
import { buildPdvReturnRows, periodDateRange } from "./pdv";
import { readWorkContext } from "./work-context";

export async function requirePdvContext(akcija: PermissionAction = "view") {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  const workContext = await readWorkContext();

  if (!user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    redirect("/agencija/pdv?poruka=pdv_kontekst");
  }

  const allowed = await hasPermission(user, {
    firmaId: workContext.firmaId,
    modul: "pdv",
    akcija
  });

  if (!allowed) {
    redirect("/?greska=prava");
  }

  const [firma, poslovnaGodina] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true
      },
      select: {
        id: true,
        naziv: true,
        pdv_obveznik: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        godina: true,
        zakljucena: true,
        datum_od: true,
        datum_do: true
      }
    })
  ]);

  if (!firma || !poslovnaGodina) {
    redirect("/agencija/pdv?poruka=pdv_kontekst");
  }

  if (!["view", "export"].includes(akcija) && poslovnaGodina.zakljucena) redirect("/agencija/pdv/prijava?poruka=godina_zakljucana");

  return {
    user,
    agencijaId: user.agencija_id,
    firma,
    poslovnaGodina
  };
}

export async function getPdvContextForApi(akcija: PermissionAction = "view") {
  const user = await getCurrentUser();
  const workContext = await readWorkContext();

  if (!user || !user.agencija_id || !workContext.firmaId || !workContext.poslovnaGodinaId) {
    return null;
  }

  const allowed = await hasPermission(user, {
    firmaId: workContext.firmaId,
    modul: "pdv",
    akcija
  });

  if (!allowed) {
    return null;
  }

  const [firma, poslovnaGodina] = await Promise.all([
    prisma.firma.findFirst({
      where: {
        id: workContext.firmaId,
        agencija_id: user.agencija_id,
        is_deleted: false,
        aktivan: true
      },
      select: {
        id: true,
        naziv: true
      }
    }),
    prisma.poslovnaGodina.findFirst({
      where: {
        id: workContext.poslovnaGodinaId,
        firma_id: workContext.firmaId
      },
      select: {
        id: true,
        godina: true
      }
    })
  ]);

  if (!firma || !poslovnaGodina) {
    return null;
  }

  return {
    user,
    agencijaId: user.agencija_id,
    firma,
    poslovnaGodina
  };
}

export function normalizePdvMonth(value?: string | null) {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 ? parsed : 1;
}

export async function findOrCreatePdvPeriod({
  agencijaId,
  firmaId,
  poslovnaGodinaId,
  godina,
  mjesec,
  userId
}: {
  agencijaId: string;
  firmaId: string;
  poslovnaGodinaId: string;
  godina: number;
  mjesec: number;
  userId?: string | null;
}) {
  const { dateFrom, dateTo } = periodDateRange(godina, mjesec);

  const existing = await prisma.pdvPeriod.findFirst({
    where: { agencija_id: agencijaId, firma_id: firmaId, poslovna_godina_id: poslovnaGodinaId, mjesec }
  });
  if (existing) return existing;

  return prisma.pdvPeriod.upsert({
    where: {
      firma_id_poslovna_godina_id_mjesec: {
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId,
        mjesec
      }
    },
    update: {},
    create: {
      agencija_id: agencijaId,
      firma_id: firmaId,
      poslovna_godina_id: poslovnaGodinaId,
      mjesec,
      datum_od: dateFrom,
      datum_do: dateTo,
      created_by: userId ?? null,
      updated_by: userId ?? null
    }
  });
}

export async function loadPdvBooks({
  agencijaId,
  firmaId,
  poslovnaGodinaId,
  godina,
  mjesec,
  listOnly
}: {
  agencijaId: string;
  firmaId: string;
  poslovnaGodinaId: string;
  godina: number;
  mjesec: number;
  listOnly?: "KIF" | "KUF";
}, db: Prisma.TransactionClient = prisma) {
  const { dateFrom, dateTo } = periodDateRange(godina, mjesec);

  const [rawKif, kufBooks] = await Promise.all([
    listOnly === "KUF" ? [] : db.kifBook.findMany({
      where: {
        agencija_id: agencijaId,
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId,
        is_deleted: false,
        NOT: { racun_vrsta: tapeBookType },
        kif_date: {
          gte: dateFrom,
          lte: dateTo
        }
      },
      orderBy: [{ kif_date: "asc" }, { redni_broj: "asc" }],
      select: {
        id: true,
        internal_kif_number: true,
        kif_date: true,
        entries: {
          where: {
            is_deleted: false
          },
          orderBy: {
            redni_broj: "asc"
          },
          select: {
            id: true,
            entry_kind: true,
            source_type: true,
            source_id: true,
            customer_invoice_number: true,
            invoice_date: true,
            internal_kif_number: true,
            kupac: {
              select: {
                naziv: true,
                pib: true
              }
            },
            redni_broj: true,
            total_base: true,
            total_gross: true,
            total_output_vat: true,
            vat_transaction_type: true,
            posting_status: true,
            journal_id: true,
            tax_lines: listOnly ? false : {
              select: {
                output_vat_amount: true,
                tax_base: true,
                vat_rate_code: true,
                vat_rate_percent: true
              }
            }
          }
        }
      }
    }),
    listOnly === "KIF" ? [] : db.kufBook.findMany({
      where: {
        agencija_id: agencijaId,
        firma_id: firmaId,
        poslovna_godina_id: poslovnaGodinaId,
        is_deleted: false,
        kuf_date: {
          gte: dateFrom,
          lte: dateTo
        }
      },
      orderBy: [{ kuf_date: "asc" }, { redni_broj: "asc" }],
      select: {
        id: true,
        internal_kuf_number: true,
        kuf_date: true,
        entries: {
          where: {
            is_deleted: false
          },
          orderBy: {
            redni_broj: "asc"
          },
          select: {
            id: true,
            customs_declaration_number: true,
            customs_vat_amount: true, carinski_pdv_7:true, carinski_pdv_15:true,
            deductible_vat: true,
            dobavljac: {
              select: {
                naziv: true,
                pib: true
              }
            },
            internal_kuf_number: true,
            invoice_date: true,
            non_deductible_vat: true,
            receipt_date: true,
            redni_broj: true,
            supplier_invoice_number: true,
            total_base: true,
            total_gross: true,
            total_input_vat: true,
            vat_transaction_type: true,
            posting_status: true,
            journal_id: true,
            tax_lines: listOnly ? false : {
              select: {
                deductible_vat_amount: true,
                input_vat_amount: true,
                vat_rate_code: true,
                vat_rate_name: true,
                vat_rate_percent: true
              }
            }
          }
        }
      }
    })
  ]);

  // Only KIF is the tax source. Resolve linked documents for their frozen
  // account choices and to verify that a final sale has its negative document.
  const sourceIds = rawKif.flatMap((b) =>
    b.entries.flatMap((e) => (e.source_type === "OUTGOING_INVOICE" && e.source_id ? [e.source_id] : [])),
  );
  const sources =
    !listOnly && sourceIds.length
      ? await db.fiskalniIzlazniRacun.findMany({
          where: {
            agencija_id: agencijaId,
            firma_id: firmaId,
            poslovna_godina_id: poslovnaGodinaId,
            is_deleted: false,
            id: { in: sourceIds },
            OR: [{ vrsta_racuna: "ADVANCE" }, { avansni_racun_id: { not: null } }],
          },
          select: {
            id: true,
            document_type: true,
            vrsta_racuna: true,
            kif_entry_id: true,
            nalog_id: true,
            avans_kontiranje_snapshot: true,
            avansni_racun_id: true,
            avans_umanjenje: true,
            iznos_avansa: true,
            original_invoice_id: true,
            ukupno_osnovica: true,
            ukupno_izlazni_pdv: true,
            ukupno_sa_pdv: true,
            broj_racuna: true,
            kupac_id: true,
          },
        })
      : [];
  const advanceIssues: string[] = [];
  const byId = new Map(sources.map((s) => [s.id, s]));
  // A settlement may originate in an earlier month or year of this firm.
  const originalIds = sources.flatMap((s) => (s.avansni_racun_id ? [s.avansni_racun_id] : []));
  const originals = originalIds.length
    ? await db.fiskalniIzlazniRacun.findMany({
        where: {
          agencija_id: agencijaId,
          firma_id: firmaId,
          id: { in: originalIds },
          is_deleted: false,
          vrsta_racuna: "ADVANCE",
          document_type: "INVOICE",
          kif_entry: {
            agencija_id: agencijaId,
            firma_id: firmaId,
            is_deleted: false,
            source_type: "OUTGOING_INVOICE",
            posting_status: "POSTED",
            kif_book: {
              agencija_id: agencijaId,
              firma_id: firmaId,
              is_deleted: false,
              kif_date: { lte: dateTo },
              NOT: { racun_vrsta: tapeBookType },
            },
          },
        },
        select: {
          id: true,
          kupac_id: true,
          nalog_id: true,
          kif_entry: { select: { source_id: true, journal_id: true } },
        },
      })
    : [];
  const originalById = new Map(originals.map((o) => [o.id, o]));
  const matched = new Set<string>();
  for (const sale of sources) {
    if (!sale.avansni_racun_id || sale.document_type !== "INVOICE" || !sale.iznos_avansa.gt(0)) continue;
    const original = originalById.get(sale.avansni_racun_id);
    if (
      !original?.nalog_id ||
      original.kupac_id !== sale.kupac_id ||
      original.kif_entry?.source_id !== original.id ||
      original.kif_entry.journal_id !== original.nalog_id
    )
      advanceIssues.push(
        "Za konačni račun " + sale.broj_racuna + " provjerite knjiženje izvornog avansa u KIF-u.",
      );
    const ref = settlementState(sale.avans_umanjenje);
    const offset = ref?.localInvoiceId && byId.get(ref.localInvoiceId);
    if (
      !offset ||
      offset.document_type !== "ADVANCE_SETTLEMENT" ||
      !offset.kif_entry_id ||
      offset.original_invoice_id !== sale.avansni_racun_id ||
      offset.kupac_id !== sale.kupac_id ||
      !offset.ukupno_sa_pdv.eq(sale.iznos_avansa.negated()) ||
      matched.has(offset.id)
    ) {
      advanceIssues.push(
        "Konačni račun " + sale.broj_racuna + " nema odgovarajuće umanjenje avansa u KIF-u za ovaj period.",
      );
    } else matched.add(offset.id);
  }
  const regular = rawKif.map((book) => ({
    ...book,
    entries: book.entries.map(({ source_id, source_type, ...entry }) => {
      const source = source_type === "OUTGOING_INVOICE" && source_id ? byId.get(source_id) : null;
      if (!source) return entry;
      if (
        source.kif_entry_id !== entry.id ||
        source.nalog_id !== entry.journal_id ||
        !source.ukupno_sa_pdv.eq(entry.total_gross) ||
        !source.ukupno_izlazni_pdv.eq(entry.total_output_vat) ||
        !source.ukupno_osnovica.eq(entry.total_base)
      )
        advanceIssues.push("Provjerite vezu KIF-a sa računom " + source.broj_racuna + ".");
      if (source.vrsta_racuna !== "ADVANCE") return entry;
      if (source.document_type === "ADVANCE_SETTLEMENT" && !matched.has(source.id))
        advanceIssues.push(
          "Umanjenju " + source.broj_racuna + " nedostaje odgovarajući konačni račun u KIF-u za ovaj period.",
        );
      const snapshot = source.avans_kontiranje_snapshot as {
        rules?: { namjena: string; pdv_stopa_sifra: string; sifra_konta: string }[];
      } | null;
      const rules = snapshot?.rules?.filter((r) => r.namjena === "ADVANCE_OUTPUT_VAT") ?? [];
      const advanceVat: Record<string, string> = {};
      for (const line of entry.tax_lines ?? []) {
        if (!decimalToScaled(line.output_vat_amount, 2)) continue;
        const rule =
          rules.find((r) => r.pdv_stopa_sifra === line.vat_rate_code) ??
          rules.find((r) => r.pdv_stopa_sifra === "GENERAL");
        if (rule?.sifra_konta) advanceVat[line.vat_rate_code] = rule.sifra_konta;
        else advanceIssues.push("Nedostaje izvorno konto PDV-a za avans " + source.broj_racuna + ".");
      }
      return { ...entry, advanceVat };
    }),
  }));
  // POP and OTP have no customer or revenue. Close the VAT accounts saved at posting.
  const stockFilter={where:{agencija_id:agencijaId,firma_id:firmaId,poslovna_godina_id:poslovnaGodinaId,
      datum:{gte:dateFrom,lte:dateTo},} ,select:{id:true,broj:true,datum:true,interni_broj:true,is_deleted:true,status:true,nalog_id:true,
      nalog:{select:{status:true,is_deleted:true,source_type:true,izvorni_dokument_id:true,agencija_id:true,firma_id:true,poslovna_godina_id:true,datum:true}}},orderBy:[{datum:"asc" as const},{broj:"asc" as const}]};
  const [counts,writeOffs]=listOnly==="KUF"?[[],[]]:await Promise.all([
    db.popisRobe.findMany({...stockFilter,where:{...stockFilter.where,kif_manjak:{some:{}}},select:{...stockFilter.select,kif_manjak:{orderBy:{stopa:"desc"}}}}),
    db.otpisRobe.findMany({...stockFilter,where:{...stockFilter.where,kif_otpis:{some:{}}},select:{...stockFilter.select,kif_otpis:{orderBy:{stopa:"desc"}}}})
  ]);
  const entries=[...counts.map(c=>({...c,otp:false})),...writeOffs.map(c=>({...c,otp:true as const,kif_manjak:c.kif_otpis}))];
  const shortages=entries.filter(c=>!c.is_deleted).map(c=>{
    const j=c.nalog,kind=c.otp?"WRITE_OFF":"STOCK_COUNT";
    if(c.status!=="POSTED"||!j||j.status!=="POSTED"||j.is_deleted||j.source_type!==kind||j.izvorni_dokument_id!==c.id||j.firma_id!==firmaId||j.agencija_id!==agencijaId||j.poslovna_godina_id!==poslovnaGodinaId||j.datum.getTime()!==c.datum.getTime())advanceIssues.push("Provjerite nalog dokumenta "+c.interni_broj+".");
    const total_base=c.kif_manjak.reduce((s,l)=>s.plus(l.osnovica),new Prisma.Decimal(0));
    const total_output_vat=c.kif_manjak.reduce((s,l)=>s.plus(l.pdv),new Prisma.Decimal(0));
    const number=(c.otp?"Otpis · ":"Manjak · ")+c.interni_broj;
    return {id:c.id,internal_kif_number:number,kif_date:c.datum,entries:[{
      id:c.id,entry_kind:kind,internal_kif_number:number,customer_invoice_number:c.interni_broj,
      invoice_date:c.datum,kupac:{naziv:c.otp?"Otpis na teret firme":"Manjak na teret firme",pib:null},redni_broj:c.broj,
      total_base,total_output_vat,total_gross:total_base.plus(total_output_vat),
      vat_transaction_type:"DOMESTIC",posting_status:c.status,journal_id:c.nalog_id,
      shortageVat:Object.fromEntries(c.kif_manjak.map(l=>[String(l.stopa),l.konto])),
      tax_lines:c.kif_manjak.map(l=>({output_vat_amount:l.pdv,tax_base:l.osnovica,vat_rate_code:String(l.stopa),vat_rate_percent:new Prisma.Decimal(l.stopa)}))
    }]};
  });
  const kifBooks=[...regular,...shortages].sort((a,b)=>a.kif_date.getTime()-b.kif_date.getTime());
  return {
    dateFrom,
    dateTo,
    hasShortageHistory:entries.length>0,
    hasAdvances:sources.length>0,
    advanceIssues,
    kifBooks,
    kufBooks
  };
}

export async function calculatePdvReturn(input: {
  agencijaId: string;
  firmaId: string;
  poslovnaGodinaId: string;
  godina: number;
  mjesec: number;
}, db: Prisma.TransactionClient = prisma) {
  const books = await loadPdvBooks(input, db);
  const calculation = buildPdvReturnRows(books.kifBooks, books.kufBooks);

  return {
    ...books,
    ...calculation
  };
}

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([key])=>!["payment_status","updated_at","updated_by"].includes(key)).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)]));
  return v;
}
export function sourceHash(v: unknown) {return createHash("sha256").update(JSON.stringify(canonical(JSON.parse(JSON.stringify(v))))).digest("hex");}

// The XML download and IRMS transfer can also be used on an open draft.
export async function advanceExportIssue(input: Parameters<typeof calculatePdvReturn>[0], savedHash: string | null) {
  const books = await loadPdvBooks(input);
  if (books.advanceIssues.length) return books.advanceIssues[0];
  if (books.hasShortageHistory && savedHash !== sourceHash({ kif: books.kifBooks, kuf: books.kufBooks }))
    return "Evidencija manjkova ili otpisa je izmijenjena. Osvježite PDV prijavu prije izvoza.";
  if (books.hasAdvances && savedHash !== sourceHash({ kif: books.kifBooks, kuf: books.kufBooks }))
    return "Evidencije sa avansima su promijenjene. Osvježite PDV prijavu prije izvoza.";
  return null;
}
