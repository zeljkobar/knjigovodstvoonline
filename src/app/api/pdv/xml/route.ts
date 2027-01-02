import { inconsistentImportDeduction, importDeductionWarning } from "@/lib/pdv";
import { moduleDenied } from "@/lib/module-access";
import {buildPdvXml} from "@/lib/pdv-xml";
import { NextRequest, NextResponse } from "next/server";
import { advanceExportIssue, getPdvContextForApi, normalizePdvMonth } from "@/lib/pdv-service";
import { prisma } from "@/lib/prisma";

function filenamePart(value: string) {
  return value
    .toLowerCase()
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fallbackFilename(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/"/g, "");
}

export async function GET(request: NextRequest) {
  const context = await getPdvContextForApi("export");
  const month = normalizePdvMonth(request.nextUrl.searchParams.get("mjesec"));

  if (!context) {
    return NextResponse.json({ error: "Nemate pravo za izvoz PDV prijave." }, { status: 403 });
  }

  const prijava = await prisma.pdvPrijava.findFirst({
    where: {
      agencija_id: context.agencijaId,
      firma_id: context.firma.id,
      poslovna_godina_id: context.poslovnaGodina.id,
      pdv_period: {
        mjesec: month
      }
    },
    include: {
      stavke: {
        orderBy: {
          redosljed: "asc"
        }
      },
      pdv_period: true
    }
  });

  if (!prijava) {
    return NextResponse.json({ error: "PDV prijava nije generisana." }, { status: 404 });
  }

  const versionId=request.nextUrl.searchParams.get("verzija");
  const version=versionId?await prisma.pdvVerzija.findFirst({where:{id:versionId,pdv_period_id:prijava.pdv_period_id}}):null;
  if(versionId&&!version) return NextResponse.json({error:"Verzija ne postoji u izabranom periodu."},{status:404});
  if (!version && inconsistentImportDeduction(prijava.stavke))
    return NextResponse.json({ error: importDeductionWarning }, { status: 409 });
  if (!version && prijava.pdv_period.status !== "LOCKED") {
    const issue = await advanceExportIssue({
      agencijaId: context.agencijaId, firmaId: context.firma.id,
      poslovnaGodinaId: context.poslovnaGodina.id, godina: context.poslovnaGodina.godina, mjesec: month
    }, prijava.izvor_hash);
    if (issue) return NextResponse.json({ error:issue }, { status:409 });
  }
  if(!version && !await moduleDenied(prisma, context.agencijaId, context.firma.id, ["PDV"])) await prisma.pdvPrijava.update({where:{id:prijava.id},data:{xml_generated_at:new Date()}});
  const rows=version?(version.snapshot as {prijava:{stavke:Array<{sifra:string;rucna_vrijednost:string|null;sistemska_vrijednost:string}>}}).prijava.stavke:prijava.stavke;
  const xml=buildPdvXml(rows);
  const fileMonth = String(month).padStart(2, "0");
  const fileName = `pdv ${filenamePart(context.firma.naziv)} ${fileMonth}-${context.poslovnaGodina.godina}${version ? ` v${version.broj}` : ""}.xml`;
  const asciiFileName = fallbackFilename(fileName) || `pdv ${fileMonth}-${context.poslovnaGodina.godina}${version ? ` v${version.broj}` : ""}.xml`;

  return new Response(xml, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${asciiFileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Content-Type": "application/xml; charset=utf-8"
    }
  });
}
