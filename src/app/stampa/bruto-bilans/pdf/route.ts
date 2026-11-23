import { loadTrialBalancePrint, trialBalancePdfHtml, type TrialBalanceFilters } from "@/lib/trial-balance-print";
import { htmlPdf } from "@/lib/fiscal-pdf";
import { auditLog } from "@/lib/audit";
import { unstable_rethrow } from "next/navigation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const params = Object.fromEntries(new URL(request.url).searchParams) as TrialBalanceFilters;
    const report = await loadTrialBalancePrint(params);
    const bytes = await htmlPdf(trialBalancePdfHtml(report.html));
    await auditLog({ korisnikId: report.user.id, agencijaId: report.user.agencija_id,
      firmaId: report.workContext.firmaId, modul: "izvjestaji", akcija: "download_pdf",
      tipEntiteta: "BrutoBilans", novaVrijednost: { poslovnaGodinaId: report.workContext.poslovnaGodinaId, filteri: params } });
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="bruto-bilans-${report.godina.godina}.pdf"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"
    } });
  } catch (error) {
    unstable_rethrow(error);
    const code = error instanceof Error ? error.message : "";
    const status = code === "BRUTO_PRAVA" ? 403 : code === "BRUTO_KONTEKST" || code === "BRUTO_DATUM" ? 400 : 503;
    return new Response(status === 403 ? "Nemate pravo izvoza bruto bilansa." : status === 400 ? "Izaberite firmu, godinu i ispravan period." : "PDF trenutno nije dostupan. Pokušajte ponovo kasnije.", {status, headers:{"Cache-Control":"private, no-store"}});
  }
}
