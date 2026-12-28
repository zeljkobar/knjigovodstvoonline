"use client";

import { useEffect, useRef, useState } from "react";

export type WorkspaceCompany = {
  id: string;
  naziv: string;
  skraceni_naziv?: string | null;
  pib: string | null;
  status_firme?: string;
  pdv_broj?: string | null;
  adresa?: string | null;
  grad?: string | null;
  opstina?: string | null;
  drzava?: string | null;
  odgovorna_lica?: { ime_prezime: string }[];
};

type Preferences = { favorites: string[]; recent: string[] };

function readPreferences(key: string): Preferences {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "null");
    const ids = (list: unknown) => Array.isArray(list)
      ? [...new Set(list.filter((id): id is string => typeof id === "string"))] : [];
    return { favorites: ids(data?.favorites), recent: ids(data?.recent).slice(0, 12) };
  } catch {
    return { favorites: [], recent: [] };
  }
}

function savePreferences(key: string, value: Preferences) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing can disable storage. Keep the selection usable in memory.
  }
}

function normalize(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "dj").trim();
}

const statusNames: Record<string, string> = {
  ACTIVE: "Aktivna", INACTIVE: "Neaktivna", DEACTIVATED: "Deaktivirana", ARCHIVED: "Arhivirana"
};

export function CompanyIcon() {
  return <span className="company-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24"><path d="M7 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M7 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-3M10 7h4m-4 4h4m-4 10v-4a2 2 0 0 1 4 0v4" /></svg>
  </span>;
}

function Preview({ firm }: { firm: WorkspaceCompany }) {
  const address = [firm.adresa, firm.grad || firm.opstina, firm.drzava].filter(Boolean).join(", ");
  return <div className="company-preview" aria-live="polite">
    <div className="company-heading">
      <CompanyIcon />
      <div>
        <h3>{firm.skraceni_naziv?.trim() || firm.naziv}</h3>
        {firm.status_firme && <small>{statusNames[firm.status_firme] ?? firm.status_firme}</small>}
      </div>
    </div>
    <dl>
      <div><dt>PIB</dt><dd>{firm.pib || "—"}</dd></div>
      {firm.status_firme !== undefined && <>
        <div><dt>PDV broj</dt><dd>{firm.pdv_broj || "—"}</dd></div>
        <div><dt>Adresa</dt><dd>{address || "—"}</dd></div>
        <div><dt>Direktor</dt><dd>{firm.odgovorna_lica?.[0]?.ime_prezime || "—"}</dd></div>
      </>}
      {firm.skraceni_naziv?.trim() && firm.skraceni_naziv.trim() !== firm.naziv &&
        <div className="company-full-name"><dt>Puni naziv</dt><dd>{firm.naziv}</dd></div>}
    </dl>
  </div>;
}

type PickerProps = {
  firms: WorkspaceCompany[];
  activeFirmId: string;
  preferenceKey: string;
  busy: boolean;
  error: string;
  onSelect: (id: string) => void;
  onClear: () => void;
  onResetError: () => void;
};

export function CompanyPicker({ firms, activeFirmId, preferenceKey, busy, error, onSelect, onClear, onResetError }: PickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const marked = useRef<HTMLButtonElement>(null);
  const [prefs, setPrefs] = useState<Preferences>({ favorites: [], recent: [] });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("Sve");
  const [selection, setSelection] = useState(activeFirmId);
  const active = firms.find(f => f.id === activeFirmId);

  useEffect(() => {
    const next = readPreferences(preferenceKey);
    if (activeFirmId) {
      next.recent = [activeFirmId, ...next.recent.filter(id => id !== activeFirmId)].slice(0, 12);
      savePreferences(preferenceKey, next);
    }
    setPrefs(next);
    function sync(event: StorageEvent) {
      if (event.key === preferenceKey) setPrefs(readPreferences(preferenceKey));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [activeFirmId, preferenceKey]);

  function toggleFavorite(id: string) {
    const favorites = prefs.favorites.includes(id)
      ? prefs.favorites.filter(item => item !== id) : [...prefs.favorites, id];
    const next = { ...prefs, favorites };
    setPrefs(next);
    savePreferences(preferenceKey, next);
  }

  // Stored IDs only sort or filter the server-authorized list.
  const source = !open ? [] : tab === "Nedavne"
    ? prefs.recent.flatMap(id => firms.filter(f => f.id === id))
    : tab === "Omiljene" ? firms.filter(f => prefs.favorites.includes(f.id)) : firms;
  const term = normalize(query);
  const rows = term ? source.filter(f =>
    normalize([f.naziv, f.skraceni_naziv, f.pib].join(" ")).includes(term)
  ) : source;
  const preview = rows.find(f => f.id === selection) ?? rows[0];

  useEffect(() => {
    if (open) {
      dialog.current?.showModal();
      search.current?.focus();
    } else {
      dialog.current?.close();
    }
  }, [open]);

  useEffect(() => {
    marked.current?.scrollIntoView({ block: "nearest" });
  }, [preview?.id, query, tab]);

  function choose() {
    if (busy || !preview) return;
    if (preview.id === activeFirmId) setOpen(false);
    else onSelect(preview.id);
  }

  return <>
    <button type="button" className="company-trigger" aria-haspopup="dialog"
      aria-label={active ? "Promijeni firmu " + active.naziv : "Izaberi firmu"}
      disabled={busy} onClick={() => {
        onResetError();
        setQuery("");
        setTab("Sve");
        setSelection(activeFirmId);
        setOpen(true);
      }}>
      <CompanyIcon />
      <span className="workspace-identity">
        <strong>{active?.skraceni_naziv?.trim() || active?.naziv || "Izaberi firmu"}</strong>
        <small>{active ? "PIB " + (active.pib || "—") : "Nema izabrane firme"}</small>
      </span>
      <svg className="workspace-arrows" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 9 5-5 5 5M7 15l5 5 5-5"/></svg>
    </button>
    <dialog className="company-picker" ref={dialog} aria-labelledby="company-picker-title"
      onCancel={event => { event.preventDefault(); if (!busy) setOpen(false); }}>
      {open && <>
        <div className="company-picker-header">
          <h2 id="company-picker-title">{active ? "Promijeni firmu" : "Izaberi firmu"}</h2>
          <button type="button" disabled={busy} aria-label="Zatvori izbor firme" onClick={() => setOpen(false)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>
          </button>
        </div>
        <div className="company-picker-body">
          <div className="company-browser">
            <input type="search" ref={search} aria-label="Naziv ili PIB" placeholder="Pretraži po nazivu ili PIB-u"
              value={query} disabled={busy} onChange={event => { setQuery(event.target.value); setSelection(""); }}
              onKeyDown={event => {
                if (!preview || event.nativeEvent.isComposing) return;
                if (event.key === "Enter") { event.preventDefault(); if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) choose(); }
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                  event.preventDefault();
                  const next = rows[rows.indexOf(preview) + (event.key === "ArrowDown" ? 1 : -1)];
                  if (next) setSelection(next.id);
                }
              }} />
            <div className="company-filters" role="group" aria-label="Prikaz firmi">
              {["Sve", "Omiljene", "Nedavne"].map(label =>
                <button type="button" key={label} aria-pressed={label === tab} disabled={busy}
                  onClick={() => { setTab(label); setSelection(label === "Sve" ? activeFirmId : ""); }}>{label}</button>)}
            </div>
            <div className="company-results" aria-label="Firme" role="group">
              {rows.map(f => {
                const name = f.skraceni_naziv?.trim() || f.naziv;
                const selected = f.id === preview?.id;
                return <div className="company-result" key={f.id} data-selected={selected}>
                  <button type="button" ref={selected ? marked : null} aria-pressed={selected} disabled={busy}
                    title={f.naziv} onClick={() => setSelection(f.id)}>
                    <strong>{name}</strong>
                    <small>PIB {f.pib || "—"}</small>
                  </button>
                  {activeFirmId === f.id && <svg role="img" aria-label="Aktivna firma" viewBox="0 0 24 24"><path d="m4 12 5 5L20 6" /></svg>}
                  <button type="button" className="company-star" aria-label={"Omiljena firma " + name}
                    disabled={busy} aria-pressed={prefs.favorites.includes(f.id)} onClick={() => toggleFavorite(f.id)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3 6.4 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 7-1Z"/></svg>
                  </button>
                </div>;
              })}
              {!rows.length && <p role="status">{term ? "Nema rezultata pretrage." :
                tab === "Omiljene" ? "Zvjezdicom označite omiljene firme." :
                tab === "Nedavne" ? "Još nijeste otvarali firme." : "Nema dostupnih firmi."}</p>}
            </div>
          </div>
          <div className="company-details">
            {preview && <Preview firm={preview} />}
            <div className="company-picker-actions">
              {error && <p role="alert">{error}</p>}
              {preview && <button type="button" className="company-confirm" disabled={busy} onClick={choose}>
                {busy ? "Prelazak…" : "Potvrdi izbor"}
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
              </button>}
              {active && <button type="button" className="company-clear" disabled={busy}
                onClick={() => { setOpen(false); onClear(); }}>Poništi izbor firme</button>}
            </div>
          </div>
        </div>
      </>}
    </dialog>
  </>;
}
