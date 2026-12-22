import { moduleCodes } from "@/lib/module-policy";
import Link from "next/link";
import { currentRestriction } from "@/lib/accounting-write";

export default async function ReadOnlyPage({ searchParams }: { searchParams: Promise<{ moduli?: string }> }) {
  const requested = (await searchParams).moduli;
  const codes = typeof requested === "string" ? requested.split(",") : [];
  const reason = await currentRestriction(...moduleCodes.filter(code => codes.includes(code)));
  return <section className="admin-panel">
    <h2>Izmjena nije sačuvana</h2>
    <p>{reason ?? "Ograničenje je uklonjeno. Ponovo otvorite dokument prije izmjene."}</p>
    <Link href="/agencija">Pregled agencije</Link>
  </section>;
}
