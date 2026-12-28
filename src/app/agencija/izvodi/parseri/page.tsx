import { getIzvodiContext, MissingContext } from "../_shared";
import { prisma } from "@/lib/prisma";

function parserFromNotes(notes: string | null) {
  const match = notes?.match(/Parser:\s*([^|]+)/i);
  return match?.[1]?.trim() || "Nepoznato";
}

export default async function ParseriBanakaPage() {
  const { user, firma, godina } = await getIzvodiContext();

  if (!user.agencija_id || !firma || !godina) {
    return <MissingContext title="Parseri banaka" />;
  }

  const statements = await prisma.bankStatement.findMany({
    where: {
      agencija_id: user.agencija_id,
      firma_id: firma.id,
      poslovna_godina_id: godina.id,
      is_deleted: false
    },
    select: {
      id: true,
      parse_notes: true,
      file_type: true,
      _count: {
        select: {
          lines: true
        }
      }
    }
  });
  const parserStats = new Map<string, { files: number; lines: number }>();

  for (const statement of statements) {
    const parser = parserFromNotes(statement.parse_notes);
    const current = parserStats.get(parser) ?? { files: 0, lines: 0 };
    current.files += 1;
    current.lines += statement._count.lines;
    parserStats.set(parser, current);
  }

  const rows = [
    {
      name: "NLB_XML",
      status: "Aktivan",
      description: "XML parser za NLB izvode iz uzorka u zadaci/nlb izvodi xml.",
      stats: parserStats.get("NLB_XML")
    },
    {
      name: "NLB_PDF",
      status: "Aktivan",
      description: "PDF parser za NLB izvode sa tabelarnim prometom po računu.",
      stats: parserStats.get("NLB_PDF")
    },
    {
      name: "ERSTE_HTM",
      status: "Aktivan",
      description: "HTML parser za Erste izvode (.htm/.html) sa prometom po računu.",
      stats: parserStats.get("ERSTE_HTM")
    },
    {
      name: "CKB_PDF",
      status: "Aktivan",
      description: "PDF parser za CKB izvode; ukupni priliv i odliv čita iz zaglavlja izvoda.",
      stats: parserStats.get("CKB_PDF")
    },
    {
      name: "HIPOTEKARNA_PDF",
      status: "Aktivan",
      description: "PDF parser za Hipotekarnu banku; podržava i kartične stavke bez žiro računa.",
      stats: parserStats.get("HIPOTEKARNA_PDF")
    },
    {
      name: "LOVCEN_PDF",
      status: "Aktivan",
      description: "PDF parser za Lovćen banku; kartične stavke sa M02 uvozi bez žiro računa.",
      stats: parserStats.get("LOVCEN_PDF")
    },
    {
      name: "PRVA_PDF",
      status: "Aktivan",
      description: "PDF parser za Prvu banku; čita tabelarni izvod i rekapitulaciju stanja.",
      stats: parserStats.get("PRVA_PDF")
    },
    {
      name: "TEXT_FALLBACK",
      status: "Aktivan",
      description: "Ručni tekst: datum; opis; žiro račun; odliv; priliv.",
      stats: parserStats.get("TEXT_FALLBACK")
    }
  ];

  return (
    <div className="admin-stack">
      <header className="admin-header">
        <div>
          <h2>Parseri banaka</h2>
          <p>Pregled podržanih parsera i koliko je izvoda prošlo kroz njih.</p>
        </div>
      </header>

      <section className="admin-panel">
        <div className="responsive-table">
          <table className="bank-table">
            <thead>
              <tr>
                <th scope="col">Parser</th>
                <th scope="col">Status</th>
                <th scope="col">Opis</th>
                <th scope="col" className="bank-amount">Izvoda</th>
                <th scope="col" className="bank-amount">Stavki</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.name}>
                  <td data-label="Parser">
                    <strong>{row.name}</strong>
                  </td>
                  <td data-label="Status">{row.status}</td>
                  <td data-label="Opis">{row.description}</td>
                  <td data-label="Izvoda" className="bank-amount">{row.stats?.files ?? 0}</td>
                  <td data-label="Stavki" className="bank-amount">{row.stats?.lines ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
