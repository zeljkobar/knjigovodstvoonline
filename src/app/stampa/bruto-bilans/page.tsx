import { PrintButton } from "@/components/PrintButton";
import { loadTrialBalancePrint, trialBalancePrintCss, type TrialBalanceFilters } from "@/lib/trial-balance-print";

export default async function BrutoBilansPrintPage({ searchParams }: { searchParams: Promise<TrialBalanceFilters> }) {
  const params = await searchParams;
  const report = await loadTrialBalancePrint(params);
  const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return <>
    <style>{trialBalancePrintCss}</style>
    <div className="print-toolbar" style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
      <PrintButton label="Štampaj" />
      <a className="print-button" href={`/stampa/bruto-bilans/pdf?${query}`}>Preuzmi PDF</a>
    </div>
    <div dangerouslySetInnerHTML={{ __html: report.html }} />
  </>;
}
