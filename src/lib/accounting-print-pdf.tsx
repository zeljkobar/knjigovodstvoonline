import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Children, cloneElement, isValidElement, type ReactNode, type ReactElement } from "react";
import { unstable_rethrow } from "next/navigation";
import { requireAnyRole } from "./auth";
import { readWorkContext } from "./work-context";
import { hasAnyPermissionSet } from "./permissions";
import { prisma } from "./prisma";
import { auditLog } from "./audit";
import { htmlPdf } from "./fiscal-pdf";
import Dnevnik from "@/components/accounting-print/dnevnik-knjizenja";
import Kartica from "@/components/accounting-print/kartica-konta";
import Kif from "@/components/accounting-print/kif";
import Kuf from "@/components/accounting-print/kuf";
import Nalog from "@/components/accounting-print/nalozi";

export type AccountingPrintKind = "dnevnik-knjizenja" | "kartica-konta" | "kif" | "kuf" | "nalozi";

// Node's static renderer is used only for an already authorized, fully loaded
// print document. No HTTP loopback, session forwarding or browser navigation.
const nodeRequire = process.getBuiltinModule("module").createRequire(path.join(process.cwd(), "package.json"));
const { renderToStaticMarkup } = nodeRequire("react-dom/server") as typeof import("react-dom/server");

export function printDocumentOnly(node: ReactNode): ReactNode {
  if (Array.isArray(node)) return Children.map(node, printDocumentOnly);
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<{ className?: string; children?: ReactNode }>;
  if (element.props.className?.split(/\s+/).includes("print-toolbar")) return null;
  return cloneElement(element, {}, printDocumentOnly(element.props.children));
}

export async function accountingPrintHtml(document: ReactNode) {
  const [globalCss, journalCss] = await Promise.all([
    readFile(path.join(process.cwd(), "src/app/globals.css"), "utf8"),
    readFile(path.join(process.cwd(), "src/app/stampa/dnevnik-knjizenja/print.css"), "utf8")
  ]);
  const markup = renderToStaticMarkup(printDocumentOnly(document));
  if (markup.length > 6_000_000) throw Error("PDF_PREVELIK");
  return `<!doctype html><html lang="sr-Latn" data-mode="light"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Knjigovodstveni izvještaj</title><style>${globalCss}\n${journalCss}\n
  @page { size: A4 landscape; margin: 14mm 12mm 18mm; }
  @page postingJournal { size: A4 landscape; margin: 14mm 12mm 18mm; }
  html,body { margin:0; padding:0; background:white; font-family:Arial,Helvetica,sans-serif; }
  @media print {
    .print-page { margin:0; padding:0; min-height:0; background:white; }
    .ledger-print-document,.journal-print-document,.account-card-print-document { width:100%; min-height:0; margin:0; padding:0; border-radius:0; box-shadow:none; }
    table { width:100%; } thead { display:table-header-group; } tfoot { display:table-row-group; }
    tr { break-inside:avoid; page-break-inside:avoid; }
  }
  </style></head><body>${markup}</body></html>`;
}

function validateFilters(params: Record<string, string>) {
  for (const [key, value] of Object.entries(params)) {
    if (value.length > 500) throw Error("PDF_FILTER");
    if (["datum_od", "datum_do", "datum_dokumenta"].includes(key) && value) {
      const date = new Date(`${value}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== value) throw Error("PDF_FILTER");
    }
  }
  if (params.datum_od && params.datum_do && params.datum_od > params.datum_do) throw Error("PDF_FILTER");
}

export async function accountingPdfResponse(request: Request, kind: AccountingPrintKind, id?: string) {
  const user = await requireAnyRole(["admin_agencije", "korisnik_agencije"]);
  try {
    const params = Object.fromEntries(new URL(request.url).searchParams);
    validateFilters(params);
    let firmaId: string | null | undefined;
    let godinaId: string | null | undefined;
    if (kind === "nalozi") {
      if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw Error("PDF_SCOPE");
      const journal = await prisma.nalog.findFirst({where:{id,agencija_id:user.agencija_id!,is_deleted:false},select:{firma_id:true,poslovna_godina_id:true}});
      firmaId = journal?.firma_id; godinaId = journal?.poslovna_godina_id;
    } else {
      const context = await readWorkContext(); firmaId=context.firmaId; godinaId=context.poslovnaGodinaId;
    }
    if (!user.agencija_id || !firmaId || !godinaId) throw Error("PDF_SCOPE");
    const modules = kind === "kif" ? ["izlazni_racuni"] : kind === "kuf" ? ["ulazni_racuni"] : kind === "kartica-konta" ? ["nalozi", "izvjestaji"] : ["nalozi"];
    if (!await hasAnyPermissionSet(user, modules.map(modul => ([{firmaId: firmaId!,modul,akcija:"view"},{firmaId:firmaId!,modul,akcija:"export"}])))) throw Error("PDF_PRAVA");
    // Reuse the print loaders themselves: assignment, tenant, account/partner,
    // POSTED and year filters remain exactly those of the existing print view.
    const props = { searchParams: Promise.resolve(params) };
    const document = kind === "nalozi" ? await Nalog({params:Promise.resolve({id:id!})})
      : kind === "dnevnik-knjizenja" ? await Dnevnik(props)
      : kind === "kartica-konta" ? await Kartica(props)
      : kind === "kif" ? await Kif(props) : await Kuf(props);
    if (!isValidElement(document) || !(document.props as Record<string,unknown>)["data-pdf-ready"]) throw Error("PDF_SCOPE");
    const bytes = await htmlPdf(await accountingPrintHtml(document));
    await auditLog({korisnikId:user.id,agencijaId:user.agencija_id,firmaId,modul:kind==="kif"?"izlazni_racuni":kind==="kuf"?"ulazni_racuni":"nalozi",akcija:"download_pdf",tipEntiteta:"KnjigovodstvenaStampa",entitetId:id,novaVrijednost:{izvjestaj:kind,poslovnaGodinaId:godinaId,filteri:params}});
    return new Response(new Uint8Array(bytes), {headers:{"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${kind}.pdf"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  } catch (error) {
    unstable_rethrow(error);
    const code=error instanceof Error?error.message:"";
    const status=code==="PDF_PRAVA"?403:code==="PDF_SCOPE"?404:code==="PDF_FILTER"?400:503;
    return new Response(status===403?"Nemate pravo izvoza ovog dokumenta.":status===404?"Dokument ili izabrani kontekst nije dostupan.":status===400?"Provjerite filtere i period izvještaja.":"PDF trenutno nije dostupan. Pokušajte ponovo kasnije.",{status,headers:{"Cache-Control":"private, no-store"}});
  }
}
