import { activeScheme } from "@/lib/posting-schemes";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { companyPostingTemplate } from "@/lib/posting-template";

export async function PostingTemplateNotice({ companyId }: { companyId: string }) {
  const scheme = await activeScheme(prisma, companyId);
  if (scheme)
    return (
      <p className="admin-message">
        Aktivne su šeme kontnog plana.{" "}
        <Link href={"/agencija/podesavanja/seme-knjizenja?nivo=company&plan=" + scheme.plan}>
          Pregled i prilagođavanje za firmu
        </Link>
      </p>
    );
  const source = await companyPostingTemplate(prisma, companyId);
  return source ? (
    <p className="admin-message">
      Za nepodešena konta i šeme koristi se template firma <strong>{source.naziv}</strong>. Podešavanja ove firme imaju
      prednost. <Link href="/agencija/podesavanja/agencija">Izbor template firme</Link>
    </p>
  ) : null;
}
