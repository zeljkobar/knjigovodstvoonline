import AnalitickeKarticePage from "../../nalozi/analiticke-kartice/page";

type PageProps = {
  searchParams?: Promise<{
    strana?: string;
    datum_do?: string;
    datum_od?: string;
    jedinica?: string;
    konto?: string;
    konto_q?: string;
    konto_prefix?: string;
    partner?: string;
    partner_q?: string;
    sva_konta?: string;
  }>;
};

export default async function ReportsAccountCardsPage({ searchParams }: PageProps) {
  const params = await searchParams;

  return (
    <div className="journals">
      <AnalitickeKarticePage
        searchParams={Promise.resolve({ ...params, prikaz: "account" })}
      />
    </div>
  );
}
