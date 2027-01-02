import { pathRestriction, type ModuleCode } from "./module-policy";
import type { SessionUser } from "./session";
import { permissionKey } from "./permission-policy";
import { irmsCategories } from "./irms-categories";
import { insuredViews } from "./irms-insured-types";

type Role = SessionUser["rola"];

export type NavigationItem = {
  href: string;
  icon: string;
  label: string;
  roles: Role[];
  section: string;
  permissions?: Array<{
    modul: string;
    akcija: string;
  }>;
  permissionMode?: "all" | "any";
};

export type SubNavigationItem = {
  href: string;
  label: string;
  children?: SubNavigationItem[];
  roles?: Role[];
  permissions?: Array<{
    modul: string;
    akcija: string;
  }>;
  permissionMode?: "all" | "any";
};

const agencyRoles: Role[] = ["admin_agencije", "korisnik_agencije"];
const posRoles: Role[] = ["admin_agencije", "korisnik_agencije", "klijent"];
const adminOnly: Role[] = ["admin_agencije"];

export const agencyNavigation: NavigationItem[] = [
  {
    href: "/agencija",
    icon: "▦",
    label: "Dashboard",
    roles: agencyRoles,
    section: "dashboard"
  },
  {
    href: "/agencija/dokumentacija", icon: "▤", label: "Dokumentacija",
    roles: agencyRoles, section: "dokumentacija",
    permissions: [{ modul: "dokumentacija", akcija: "view" }]
  },
  {
    href: "/agencija/firme",
    icon: "▣",
    label: "Firme",
    roles: adminOnly,
    section: "firme"
  },
  {
    href: "/agencija/nalozi",
    icon: "▤",
    label: "Nalozi",
    roles: agencyRoles,
    section: "nalozi",
    permissions: [{ modul: "nalozi", akcija: "view" }]
  },
  {
    href: "/agencija/racuni",
    icon: "▥",
    label: "KIF/KUF",
    roles: agencyRoles,
    section: "racuni",
    permissions: [
      { modul: "izlazni_racuni", akcija: "view" },
      { modul: "ulazni_racuni", akcija: "view" }
    ],
    permissionMode: "any"
  },
  {
    href: "/agencija/pdv",
    icon: "◇",
    label: "PDV",
    roles: agencyRoles,
    section: "pdv",
    permissions: [{ modul: "pdv", akcija: "view" }]
  },
  {
    href: "/agencija/izvodi",
    icon: "≋",
    label: "Izvodi",
    roles: agencyRoles,
    section: "izvodi",
    permissions: [{ modul: "izvodi", akcija: "view" }]
  },
  { href: "/agencija/blagajna", icon: "▤", label: "Blagajna", roles: agencyRoles, section: "blagajna", permissions: [{ modul: "putni_nalozi", akcija: "view" }] },
  {
    href: "/agencija/pos",
    icon: "▦",
    label: "POS / Kasa",
    roles: posRoles,
    section: "pos",
    permissions: [{ modul: "pos", akcija: "view" }]
  },
  {
    href: "/agencija/robno",
    icon: "▧",
    label: "Robno",
    roles: agencyRoles,
    section: "robno",
    permissions: [{ modul: "robno", akcija: "view" }]
  },
  {
    href: "/agencija/plate",
    icon: "◫",
    label: "Plate",
    roles: agencyRoles,
    section: "plate",
    permissions: [{ modul: "plate", akcija: "view" }]
  },
  {
    href: "/agencija/osnovna-sredstva",
    icon: "▱",
    label: "Osnovna sredstva",
    roles: agencyRoles,
    section: "osnovna-sredstva",
    permissions: [{ modul: "osnovna_sredstva", akcija: "view" }]
  },
  {
    href: "/agencija/zavrsni-racun",
    icon: "▨",
    label: "Završni račun",
    roles: agencyRoles,
    section: "zavrsni-racun",
    permissions: [{ modul: "zavrsni_racun", akcija: "view" }]
  },
  {
    href: "/agencija/izvjestaji",
    icon: "◈",
    label: "Izvještaji",
    roles: agencyRoles,
    section: "izvjestaji",
    permissions: [{ modul: "izvjestaji", akcija: "view" }]
  },
  {
    href: "/agencija/irms",
    icon: "▤",
    label: "IRMS",
    roles: adminOnly,
    section: "irms",
    permissions: [{ modul: "izvjestaji", akcija: "view" }]
  },
  {
    href: "/agencija/korisnici",
    icon: "◉",
    label: "Korisnici i prava",
    roles: adminOnly,
    section: "korisnici"
  },
  {
    href: "/agencija/podesavanja",
    icon: "⚙",
    label: "Podešavanja",
    roles: adminOnly,
    section: "podesavanja"
  }
];

export const subNavigation: Record<string, SubNavigationItem[]> = {
  irms: [{ href: "/agencija/irms/prijave", label: "Poreske prijave", roles: adminOnly,
    children: irmsCategories.map(({ href, label }) => ({ href, label })) },
    { href: "/agencija/irms/analiticka-kartica", label: "Analitička kartica", roles: adminOnly },
    { href: "/agencija/irms/obaveze", label: "Obaveze u stvarnom vremenu", roles: adminOnly },
    { href: "/agencija/irms/osiguranici", label: "Osiguranici", roles: adminOnly,
      children: insuredViews.map(({href,label})=>({href,label})) }],
  blagajna: [{ href: "/agencija/blagajna/putni-nalozi", label: "Putni nalozi", children: [
    { href: "/agencija/blagajna/putni-nalozi", label: "Spisak naloga" },
    { href: "/agencija/blagajna/putni-nalozi?novi=1", label: "Novi nalog", permissions: [{ modul: "putni_nalozi", akcija: "create" }] },
    { href: "/agencija/blagajna/putni-nalozi/relacije", label: "Relacije i kilometraža" },
    { href: "/agencija/blagajna/putni-nalozi/podesavanja", label: "Podešavanja", roles: adminOnly }
  ] }],
  pos: [
    { href: "/agencija/pos", label: "Prodaja" },
    { href: "/agencija/pos/racuni", label: "Fiskalni računi" },
    { href: "/agencija/pos/izvjestaji", label: "Izvještaji" },
    { href: "/agencija/pos/podesavanja", label: "Podešavanja", roles: adminOnly }
  ],
  dashboard: [
    { href: "/agencija", label: "Pregled" },
    { href: "/agencija/podesavanja/pretplata", label: "Moja pretplata", roles: adminOnly },
    { href: "/agencija/virmani", label: "Virmani", permissions: [{ modul: "virmani", akcija: "view" }] },
    { href: "/agencija/rokovi", label: "Rokovi" },
    { href: "/agencija/automatski-obradjena-dokumenta", label: "Automatski obrađena dokumenta", roles: adminOnly },
    { href: "/agencija/aktivnosti", label: "Aktivnosti radnika", roles: adminOnly },
    { href: "/agencija/upozorenja", label: "Upozorenja" },
    { href: "/agencija/statistika", label: "Statistika" }
  ],
  firme: [
    { href: "/agencija/firme", label: "Lista firmi" },
    { href: "/agencija/firme/nova", label: "Dodaj firmu" },
    { href: "/agencija/firme/poslovne-godine", label: "Poslovne godine" },
    { href: "/agencija/firme/radnici", label: "Radnici na firmama" },
    { href: "/agencija/firme/klijenti", label: "Klijentski korisnici" },
    { href: "/agencija/firme/bankovni-racuni", label: "Bankovni računi" },
    { href: "/agencija/firme/ugovori", label: "Ugovor i cijena" },
    { href: "/agencija/firme/kontni-plan", label: "Kontni plan firme" },
    { href: "/agencija/firme/podesavanja", label: "Podešavanja firme" }
  ],
  nalozi: [
    { href: "/agencija/nalozi", label: "Pregled naloga" },
    { href: "/agencija/nalozi/dnevnik-knjizenja", label: "Dnevnik knjiženja" },
    { href: "/agencija/nalozi/novi", label: "Novi nalog" },
    { href: "/agencija/nalozi?status=DRAFT", label: "Nacrti" },
    { href: "/agencija/nalozi/zamjena-konta", label: "Zamjena konta", permissions: [{ modul: "nalozi", akcija: "view" }, { modul: "nalozi", akcija: "update" }, { modul: "nalozi", akcija: "post" }] },
    { href: "/agencija/nalozi/vrste", label: "Vrste naloga", roles: adminOnly },
    { href: "/agencija/nalozi/pocetno-stanje", label: "Početno stanje" },
    { href: "/agencija/nalozi/partneri", label: "Partneri" },
    { href: "/agencija/nalozi/bruto-bilans", label: "Bruto bilans" },
    { href: "/agencija/nalozi/analiticke-kartice", label: "Kartice konta" },
    { href: "/agencija/nalozi/zatvaranje-stavki", label: "Zatvaranje stavki" },
    { href: "/agencija/nalozi/kupci-dobavljaci", label: "Kupci / dobavljači" }
  ],
  robno: [
    { href: "/agencija/robno", label: "Pregled" },
    {
      href: "/agencija/robno/sifarnici",
      label: "Šifarnici",
      children: [
        { href: "/agencija/robno/artikli", label: "Artikli" },
        { href: "/agencija/robno/grupe", label: "Grupe artikala" },
        { href: "/agencija/robno/cijene", label: "Cijene" },
        { href: "/agencija/robno/magacini", label: "Magacini" }
      ]
    },
    {
      href: "/agencija/robno/nabavka",
      label: "Nabavka",
      children: [
        { href: "/agencija/robno/kalkulacije", label: "Kalkulacije" },
        { href: "/agencija/robno/uvozne-kalkulacije", label: "Uvozne kalkulacije" },
        { href: "/agencija/robno/povrat-dobavljacu", label: "Povrat dobavljaču" }
      ]
    },
    {
      href: "/agencija/robno/prodaja",
      label: "Prodaja",
      children: [
        { href: "/agencija/robno/izlazne-fakture", label: "Izlazne fakture" },
        { href: "/agencija/robno/avansni-racuni", label: "Avansni računi" },
        { href: "/agencija/robno/razduzenja-lagera", label: "Razduženja lagera" },
        { href: "/agencija/robno/povrat-kupca", label: "Povrat kupca" }
      ]
    },
    {
      href: "/agencija/robno/promet",
      label: "Promet robe",
      children: [
        { href: "/agencija/robno/prenos", label: "Prenos robe" },
        { href: "/agencija/robno/popis", label: "Popis" },
        { href: "/agencija/robno/otpis", label: "Otpis" },
        { href: "/agencija/robno/nivelacija", label: "Nivelacija" }
      ]
    },
    {
      href: "/agencija/robno/zalihe",
      label: "Zalihe",
      children: [
        { href: "/agencija/robno/lager", label: "Lager lista" },
        { href: "/agencija/robno/kartica-artikla", label: "Kartica artikla" },
        { href: "/agencija/robno/vrijednost-zaliha", label: "Vrijednost zaliha" },
        { href: "/agencija/robno/kontrole", label: "Kontrole" }
      ]
    },
    { href: "/agencija/robno/podesavanja", label: "Podešavanja", roles: adminOnly }
  ],
  racuni: [
    { href: "/agencija/racuni/sep", label: "Preuzmi sa SEP-a", roles: adminOnly },
    { href: "/agencija/racuni/kif", label: "Novi KIF", permissions: [{ modul: "izlazni_racuni", akcija: "view" }] },
    { href: "/agencija/racuni/kuf", label: "Novi KUF", permissions: [{ modul: "ulazni_racuni", akcija: "view" }] },
    { href: "/agencija/racuni/pregled-kif", label: "Pregled KIF", permissions: [{ modul: "izlazni_racuni", akcija: "view" }] },
    { href: "/agencija/racuni/pregled-kuf", label: "Pregled KUF", permissions: [{ modul: "ulazni_racuni", akcija: "view" }] },
    {
      href: "/agencija/racuni/neproknjizeno",
      label: "Neproknjiženo",
      permissions: [
        { modul: "izlazni_racuni", akcija: "view" },
        { modul: "ulazni_racuni", akcija: "view" }
      ],
      permissionMode: "any"
    },
    {
      href: "/agencija/racuni/import",
      label: "Import",
      permissions: [
        { modul: "izlazni_racuni", akcija: "create" },
        { modul: "ulazni_racuni", akcija: "create" }
      ],
      permissionMode: "any"
    },
    { href: "/agencija/racuni/podesavanja", label: "Podešavanja", roles: adminOnly }
  ],
  pdv: [
    { href: "/agencija/pdv", label: "PDV pregled" },
    { href: "/agencija/pdv/ulazni", label: "Ulazni PDV" },
    { href: "/agencija/pdv/izlazni", label: "Izlazni PDV" },
    { href: "/agencija/pdv/prijava", label: "PDV prijava" },
    { href: "/agencija/pdv/kontrole", label: "Kontrole" },
    { href: "/agencija/pdv/arhiva", label: "Arhiva prijava" },
    { href: "/agencija/pdv/podesavanja", label: "Podešavanja PDV-a", roles: adminOnly }
  ],
  plate: [
    { href: "/agencija/plate", label: "Zaposleni" },
    { href: "/agencija/plate/ugovori", label: "Ugovori o radu" },
    { href: "/agencija/plate/obracun", label: "Obračun plata" },
    { href: "/agencija/plate/kalkulator", label: "Kalkulator zarada" },
    {
      href: "/agencija/plate/obrasci",
      label: "Obrasci",
      children: [
        { href: "/agencija/plate/obrasci/m4", label: "M-4" },
        { href: "/agencija/plate/obrasci/opp-nd", label: "OPP-ND" },
        { href: "/agencija/plate/obrasci/ioppd", label: "IOPPD" }
      ]
    },
    { href: "/agencija/plate/obustave", label: "Obustave" },
    { href: "/agencija/plate/arhiva", label: "Arhiva obračuna" },
    { href: "/agencija/plate/podesavanja", label: "Podešavanja plata", roles: adminOnly }
  ],
  "osnovna-sredstva": [
    { href: "/agencija/osnovna-sredstva", label: "Registar" },
    { href: "/agencija/osnovna-sredstva/obracuni", label: "Obračuni" },
    { href: "/agencija/osnovna-sredstva/poreska-amortizacija", label: "Poreska amortizacija" },
    { href: "/agencija/osnovna-sredstva/podesavanja", label: "Podešavanja", roles: adminOnly }
  ],
  izvodi: [
    { href: "/agencija/izvodi", label: "Pregled izvoda" },
    { href: "/agencija/izvodi/obrada", label: "Obrada stavki" },
    {
      href: "/agencija/izvodi/pravila",
      label: "Pravila knjiženja",
      permissions: [{ modul: "izvodi", akcija: "manage" }]
    },
    { href: "/agencija/izvodi/parseri", label: "Parseri banaka" },
    { href: "/agencija/izvodi/ziro-racuni", label: "Žiro računi komitenata" },
    { href: "/agencija/izvodi/kartica-banke", label: "Kartica banke" },
    { href: "/agencija/izvodi/kontrole", label: "Kontrole" },
    { href: "/agencija/izvodi/imap", label: "Mailovi", roles: adminOnly },
    { href: "/agencija/izvodi/podesavanja", label: "Podešavanja", roles: adminOnly }
  ],
  "zavrsni-racun": [
    { href: "/agencija/zavrsni-racun", label: "Priprema" },
    { href: "/agencija/zavrsni-racun/kontrole", label: "Kontrole" },
    { href: "/agencija/zavrsni-racun/bruto-bilans", label: "Bruto bilans" },
    { href: "/agencija/zavrsni-racun/obracun-zaliha", label: "Obračun zaliha" },
    { href: "/agencija/zavrsni-racun/zakljucna-knjizenja", label: "Zaključna knjiženja" },
    { href: "/agencija/zavrsni-racun/obrasci", label: "Obrasci" },
    { href: "/agencija/zavrsni-racun/porez-na-dobit", label: "Porez na dobit" },
    { href: "/agencija/zavrsni-racun/podesavanja", label: "Podešavanja", roles: adminOnly },
    { href: "/agencija/zavrsni-racun/xml", label: "XML / izvoz" },
    { href: "/agencija/zavrsni-racun/arhiva", label: "Arhiva završnih računa" }
  ],
  izvjestaji: [
    { href: "/agencija/izvjestaji", label: "Bruto bilans" },
    { href: "/agencija/izvjestaji/kartice-konta", label: "Kartice konta" },
    { href: "/agencija/izvjestaji/kartice-partnera", label: "Kartice partnera" },
    { href: "/agencija/izvjestaji/ios", label: "IOS", permissions: [{ modul: "izvjestaji", akcija: "view" }, { modul: "nalozi", akcija: "view" }] },
    { href: "/agencija/izvjestaji/rezultat-po-jedinicama", label: "Rezultat po jedinicama" },
    { href: "/agencija/izvjestaji/kupci", label: "Kupci" },
    { href: "/agencija/izvjestaji/dobavljaci", label: "Dobavljači" },
    { href: "/agencija/izvjestaji/lager", label: "Lager lista" },
    { href: "/agencija/izvjestaji/kartica-artikla", label: "Kartica artikla" },
    { href: "/agencija/izvjestaji/pdv", label: "PDV izvještaji" },
    { href: "/agencija/izvjestaji/plate", label: "Plate izvještaji" },
    { href: "/agencija/izvjestaji/finansijski", label: "Finansijski izvještaji" }
  ],
  korisnici: [
    { href: "/agencija/korisnici", label: "Radnici" },
    { href: "/agencija/korisnici?tip=klijenti", label: "Klijenti" },
    { href: "/agencija/korisnici/audit-log", label: "Dnevnik aktivnosti" }
  ],
  podesavanja: [
    { href: "/uputstva-administratora", label: "Administratorska uputstva", roles: adminOnly },
    { href: "/agencija/podesavanja/pretplata", label: "Moja pretplata", roles: adminOnly },
    { href: "/agencija/podesavanja/mail-nalozi", label: "Mail nalozi", roles: adminOnly },
    { href: "/agencija/podesavanja/sep", label: "SEP sertifikat", roles: adminOnly },
    { href: "/agencija/podesavanja/automatizacije", label: "Automatizacije i kvote", roles: adminOnly },
    { href: "/agencija/podesavanja/sep-automatika", label: "SEP automatika", roles: adminOnly },
    { href: "/agencija/podesavanja/agencija", label: "Agencija", roles: adminOnly },
    { href: "/agencija/podesavanja/kontni-plan", label: "Kontni plan agencije" },
    { href: "/agencija/podesavanja/mapiranje-konta", label: "Mapiranje kontnih planova" },
    { href: "/agencija/podesavanja/seme-knjizenja", label: "Šeme knjiženja" },
    { href: "/agencija/podesavanja/podrazumijevana-konta", label: "Podrazumijevana konta" },
    { href: "/agencija/podesavanja/pdv-stope", label: "PDV stope" },
    { href: "/agencija/podesavanja/vrste-naloga", label: "Vrste naloga" },
    { href: "/agencija/podesavanja/sifarnici", label: "Šifarnici" },
    { href: "/agencija/podesavanja/poslovne-jedinice", label: "Poslovne jedinice" },
    { href: "/agencija/podesavanja/magacini", label: "Magacini" },
    { href: "/agencija/podesavanja/fiskalizacija", label: "Fiskalizacija" },
    { href: "/agencija/podesavanja/email", label: "Email podešavanja" },
    { href: "/agencija/podesavanja/sistem", label: "Sistem" }
  ]
};

export function canAccessAgencyNavigationItem(
  item: NavigationItem,
  permissionKeys: ReadonlySet<string>
) {
  if (!item.permissions?.length) {
    return true;
  }

  const checks = item.permissions.map((permission) =>
    permissionKeys.has(permissionKey(permission.modul, permission.akcija))
  );

  return item.permissionMode === "any"
    ? checks.some(Boolean)
    : checks.every(Boolean);
}

export function getAgencyNavigation(
  rola: Role,
  permissionKeys: ReadonlySet<string> = new Set(),
  blocked: readonly ModuleCode[] = []
) {
  return agencyNavigation.filter(
    (item) =>
      item.roles.includes(rola) &&
      (rola === "admin_agencije" ||
        canAccessAgencyNavigationItem(item, permissionKeys))
  ).map(item => pathRestriction(item.href, blocked)
    ? { ...item, label: item.label + " · pregled" } : item);
}

// Resolve auxiliary routes to a visible parent before highlighting either menu.
export function agencyMenuPath(pathname: string, params: Pick<URLSearchParams, "get">) {
  if (pathname === "/agencija/bilansi") return "/agencija/nalozi/bruto-bilans";
  if (pathname === "/agencija/racuni/fiskalni-portali") return "/agencija/racuni/podesavanja";
  if (pathname === "/agencija/fiskalna-dostava") {
    if (params.get("iz") === "robno") return "/agencija/robno/izlazne-fakture";
    return params.get("racun") || params.get("iz") === "racuni" ? "/agencija/pos/racuni" : "/agencija/pos/izvjestaji";
  }
  if (pathname === "/agencija/samo-pregled") {
    const code = params.get("moduli")?.split(",")[0];
    return agencyNavigation.find(item => item.permissions?.some(p => p.modul.toUpperCase() === code))?.href ?? "";
  }
  return pathname;
}

export function getSectionFromPath(pathname: string) {
  if (!pathname) return "";
  const match = agencyNavigation
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];

  return match?.section ?? "dashboard";
}

function filterSubNavigation(
  items: SubNavigationItem[],
  rola: Role,
  permissionKeys: ReadonlySet<string>,
  blocked: readonly ModuleCode[]
): SubNavigationItem[] {
  return items
    .filter((item) => {
      if (pathRestriction(item.href, blocked) && (item.label.startsWith("Novi ") ||
          item.href === "/agencija/racuni/import" || item.href === "/agencija/racuni/sep")) return false;
      if (item.roles && !item.roles.includes(rola)) {
        return false;
      }

      if (rola === "admin_agencije" || !item.permissions?.length) {
        return true;
      }

      const checks = item.permissions.map((permission) =>
        permissionKeys.has(permissionKey(permission.modul, permission.akcija))
      );

      return item.permissionMode === "any"
        ? checks.some(Boolean)
        : checks.every(Boolean);
    })
    .map((item) => ({
      ...item,
      ...(item.children
        ? { children: filterSubNavigation(item.children, rola, permissionKeys, blocked) }
        : {})
    }));
}

export function getSubNavigation(
  section: string,
  rola: Role,
  permissionKeys: ReadonlySet<string> = new Set(),
  blocked: readonly ModuleCode[] = [],
  showAccountSecurity = false
): SubNavigationItem[] {
  const items = filterSubNavigation(subNavigation[section] ?? [], rola, permissionKeys, blocked);
  if (showAccountSecurity && section === "podesavanja" && rola === "admin_agencije") {
    items.unshift({ href: "/agencija/podesavanja/bezbjednost", label: "Bezbjednost naloga", roles: adminOnly });
  }
  return items;
}

// A detail route belongs to the most specific visible tab. Some tabs share a path
// and only differ by a query parameter (e.g. Radnici / Klijenti).
export function getActiveSubNavigation(
  items: SubNavigationItem[],
  pathname: string,
  params: Pick<URLSearchParams, "get">
) {
  if (pathname === "/agencija/pos/promet" || pathname.startsWith("/agencija/pos/promet/")) {
    pathname = "/agencija/pos/izvjestaji";
  } else if (pathname === "/agencija/pos/obrada") {
    pathname = "/agencija/pos/racuni";
  }
  if (pathname === "/agencija/robno/nova-izlazna-faktura") {
    pathname = params.get("tip") === "avans" ? "/agencija/robno/avansni-racuni" : "/agencija/robno/izlazne-fakture";
  }
  let active: SubNavigationItem | undefined;
  let nested: SubNavigationItem | undefined;
  let bestLength = -1;
  for (const parent of items) {
    for (const item of [parent, ...(parent.children ?? [])]) {
      const [path, query] = item.href.split("?");
      if (pathname !== path && !pathname.startsWith(path + "/")) continue;
      if (query && (pathname !== path || Array.from(new URLSearchParams(query)).some(
        ([key, value]) => params.get(key) !== value
      ))) continue;
      if (item.href.length < bestLength) continue;
      bestLength = item.href.length;
      active = parent;
      nested = item === parent ? undefined : item;
    }
  }
  return { active, nested };
}
