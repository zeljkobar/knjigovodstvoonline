import inventory from "../../upustva/plan/evidencija.json";

export type UserGuide = {
  code: string;
  title: string;
  section: string;
  description: string;
  audience: string;
  pdf: string;
  date: string;
};

// Only explicitly published ranges are public, even if an access tag is lost.
const publishedCode = /^UP-0(?:0[1-9]|[1-4]\d|5[4-9])$/;

export const userGuides: UserGuide[] = inventory.cjeline.flatMap(section =>
  section.items.flatMap(item => {
    if (!publishedCode.test(item.oznaka) || "pristup" in item ||
        item.status !== "Završeno" || !("pdf" in item) ||
        typeof item.pdf !== "string" || item.pdf.startsWith("upustva/admin/")) return [];
    return [{ code: item.oznaka, title: item.naziv, section: section.cjelina,
      description: item.obuhvat, audience: item.publika, pdf: item.pdf,
      date: "dopunjeno_datum" in item ? String(item.dopunjeno_datum) : "zavrseno_datum" in item ? String(item.zavrseno_datum) : "" }];
  })
);

export function findUserGuide(code: string) {
  return userGuides.find(guide => guide.code === code.toUpperCase());
}

export function searchUserGuides(query: string, section = "") {
  const normalize = (text: string) => text.toLocaleLowerCase("sr-Latn").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "dj");
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return userGuides.filter(guide => (!section || guide.section === section) &&
    words.every(word => normalize(`${guide.code} ${guide.title} ${guide.section} ${guide.description}`).includes(word)));
}
