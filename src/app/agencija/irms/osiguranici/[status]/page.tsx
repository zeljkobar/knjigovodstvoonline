import { notFound } from "next/navigation";
import { renderInsuredPage } from "../InsuredPage";
export const dynamic = "force-dynamic";
export default async function InsuredStatusPage({ params }: { params: Promise<{ status: string }> }) {
  const { status } = await params;
  if (status !== "aktivni" && status !== "neaktivni") notFound();
  return renderInsuredPage(status);
}
