import Link from "next/link";
import type { bookWindow } from "@/lib/invoice-book-page";

type Window = ReturnType<typeof bookWindow>;

export function bookLink(path: string, view: Window, params: Record<string, string>) {
  const search = new URLSearchParams({ po_strani: String(view.size), strana: String(view.page), ...params });
  if (view.q) search.set("q", view.q);
  return path + "?" + search;
}

export function InvoiceBookPager({ path, view, filters }: { path: string; view: Window; filters?: Record<string, string> }) {
  const { page, pages, size, q, skip, matched } = view;
  const href = (n: number) => bookLink(path, view, { ...filters, strana: String(n) }) + "#zapisi";
  return (
    <div className="panel-header" style={{ flexWrap: "wrap", gap: 12 }}>
      <form method="get" action={path + "#zapisi"} className="table-actions" role="search" style={{ flexWrap: "wrap" }}>
        {filters ? Object.entries(filters).map(([key, value]) => (
          <input key={key} type="hidden" name={key} value={value} />
        )) : null}
        <input className="admin-input" name="q" type="search" defaultValue={q} aria-label="Pretraži cijelu knjigu"
          placeholder="Broj računa, partner, PIB ili konto" style={{ width: "19rem", maxWidth: "100%" }} />
        <label>Po stranici{" "}
          <select name="po_strani" defaultValue={size} className="admin-input" style={{ width: "auto" }}>
            {[25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button className="table-button" type="submit">Prikaži</button>
        {q ? <Link className="table-button" href={bookLink(path, { ...view, q: "", page: 1 }, filters ?? {}) + "#zapisi"}>Poništi pretragu</Link> : null}
      </form>
      <nav className="table-actions" aria-label="Stranice knjige">
        <span>{matched ? skip + 1 : 0}–{Math.min(skip + size, matched)} od {matched}</span>
        {page > 1 ? <Link className="table-button" prefetch={false} href={href(page - 1)}>Prethodna</Link> : null}
        {pages > 1 ? <span>Strana {page} / {pages}</span> : null}
        {page < pages ? <Link className="table-button" prefetch={false} href={href(page + 1)}>Sljedeća</Link> : null}
      </nav>
    </div>
  );
}
