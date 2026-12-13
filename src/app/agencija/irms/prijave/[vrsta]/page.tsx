import { notFound } from "next/navigation";
import { irmsCategories } from "@/lib/irms-categories";
import { renderIrmsReturnsPage } from "../IrmsReturnsPage";

export const dynamic = "force-dynamic";

export default async function IrmsCategoryPage({ params }: { params: Promise<{ vrsta: string }> }) {
  const { vrsta } = await params;
  const category = irmsCategories.find(c => c.key !== "sve" && c.key === vrsta);
  if (!category) notFound();
  return renderIrmsReturnsPage(category.key);
}
