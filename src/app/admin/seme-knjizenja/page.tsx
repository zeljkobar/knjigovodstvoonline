import { SchemesPage, type Params } from "@/components/chart/SchemesPage";
export default function Page({ searchParams }: { searchParams: Params }) {
  return <SchemesPage global={true} searchParams={searchParams} />;
}
