import inventory from "../../upustva/plan/evidencija.json";

// Both the access tag and the permanent code must match before a file is offered.
export function adminGuides(role?: string) {
  if (role !== "admin" && role !== "admin_agencije") return [];
  return inventory.cjeline.flatMap(section => section.items.flatMap(item => {
    if (!("pristup" in item) || item.status !== "Završeno" || !("pdf" in item) ||
        typeof item.pdf !== "string" || !/^upustva\/admin\/UP-\d{3}_[\w-]+\.pdf$/.test(item.pdf) ||
        !item.pdf.startsWith("upustva/admin/" + item.oznaka + "_")) return [];
    const shared = item.pristup === "administratori" && ["UP-052", "UP-053"].includes(item.oznaka);
    const platform = item.pristup === "admin" && ["UP-050", "UP-051", "UP-060"].includes(item.oznaka);
    if (!shared && !(platform && role === "admin")) return [];
    return [{ code: item.oznaka, title: item.naziv, pdf: item.pdf, description: item.obuhvat }];
  })).sort((a, b) => a.code.localeCompare(b.code));
}
