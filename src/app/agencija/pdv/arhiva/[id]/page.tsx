import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePdvContext } from "@/lib/pdv-service";
import { money } from "@/lib/pdv";
export default async function PdvVersion({params}:{params:Promise<{id:string}>}) {
 const context=await requirePdvContext("view"),{id}=await params;
 const version=await prisma.pdvVerzija.findFirst({where:{id,pdv_period:{agencija_id:context.agencijaId,firma_id:context.firma.id,poslovna_godina_id:context.poslovnaGodina.id}},include:{pdv_period:true}});
 if(!version)notFound();
 const snapshot=version.snapshot as {prijava:{stavke:Array<{sifra:string;opis:string;kolona:string;sistemska_vrijednost:string;rucna_vrijednost:string|null;razlog_korekcije:string|null}>}};
 return (
   <div className="admin-stack">
     <header className="admin-header">
       <div>
         <h1>PDV — verzija {version.broj}</h1>
         <p>{context.firma.naziv} · {version.pdv_period.mjesec}/{context.poslovnaGodina.godina}</p>
         <p>Sačuvano {version.created_at.toLocaleString("sr-Latn")} · {version.korisnik_ime}</p>
       </div>
       <Link className="secondary-button" href={`/api/pdv/xml?verzija=${version.id}&mjesec=${version.pdv_period.mjesec}`}>
         XML ove verzije
       </Link>
     </header>
     <section className="admin-panel table-wrap">
       <p className="muted-text">Sačuvano stanje pri zaključavanju. Ova verzija se ne mijenja nakon otključavanja.</p>
       <table className="admin-table">
         <thead>
           <tr>
             <th scope="col">Red</th>
             <th scope="col">Opis</th>
             <th scope="col">Kolona</th>
             <th scope="col" className="numeric">Iznos</th>
             <th scope="col">Razlog korekcije</th>
           </tr>
         </thead>
         <tbody>
           {snapshot.prijava.stavke.map(r => (
             <tr key={`${r.sifra}-${r.kolona}`}>
               <td data-label="Red">{r.sifra}</td>
               <td data-label="Opis">{r.opis}</td>
               <td data-label="Kolona">{r.kolona}</td>
               <td data-label="Iznos" className="numeric">{money(Number(r.rucna_vrijednost ?? r.sistemska_vrijednost))}</td>
               <td data-label="Razlog korekcije">{r.razlog_korekcije ?? "—"}</td>
             </tr>
           ))}
         </tbody>
       </table>
     </section>
   </div>
 );
}
