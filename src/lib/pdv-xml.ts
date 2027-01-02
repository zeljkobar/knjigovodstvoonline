type XmlRow={sifra:string;rucna_vrijednost:unknown;sistemska_vrijednost:unknown};
function rowAmount(value:unknown){return Number(value?.toString()??0);}
function amountText(value:number){return value.toFixed(4);}
function booleanText(value:number){return value>0?"true":"false";}
export function buildPdvXml(rows:XmlRow[]){
  const valueByRow=new Map(rows.map(row=>[row.sifra,rowAmount(row.rucna_vrijednost??row.sistemska_vrijednost)]));
  const value = (row: string) => valueByRow.get(row) ?? 0;
  const amountTag = (name: string, row: string, fallback = 0) =>
    `  <${name}>${amountText(valueByRow.has(row) ? value(row) : fallback)}</${name}>`;
  // Historic returns only recorded field 21 on the input side. Preserve
  // their export if the stored output total excludes that field.
  const legacy21 = value("21") !== 0 && valueByRow.has("24") &&
    Math.round(value("24") * 100) === [16,17,18].reduce((n,k) => n + Math.round(value(String(k)) * 100), 0);
  const xml = `<?xml version="1.0"?>
<PR_PDV_2025 xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <BezTransakcija>${booleanText(value("9"))}</BezTransakcija>
${amountTag("Iznos10", "10")}
${amountTag("Iznos11", "11")}
${amountTag("Iznos12", "12")}
${amountTag("Iznos13", "13")}
${amountTag("Iznos14", "14")}
${amountTag("Iznos15", "15")}
${amountTag("Iznos16", "16")}
${amountTag("Iznos17", "17")}
${amountTag("Iznos18", "18")}
${amountTag("Iznos19", "19")}
${amountTag("Iznos20", "20")}
${amountTag("Iznos21A", "21")}
${legacy21 ? "  <Iznos21B>0.0000</Iznos21B>" : amountTag("Iznos21B", "21")}
${amountTag("Iznos22", "22")}
${amountTag("Iznos23A", "23")}
  <Iznos23B>0.0000</Iznos23B>
${amountTag("Iznos24", "24")}
${amountTag("Iznos25", "25")}
${amountTag("Iznos26", "26")}
${amountTag("Iznos27", "27")}
${amountTag("Iznos28", "28")}
${amountTag("Iznos29", "29")}
  <ZahtjevamPovracaj>${booleanText(value("30"))}</ZahtjevamPovracaj>
</PR_PDV_2025>
`;

return xml;
}
