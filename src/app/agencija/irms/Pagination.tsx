type Props = { page: number; pages: number; onChange: (page: number) => void };

export function Pagination({ page, pages, onChange }: Props) {
  if (pages <= 1) return null;
  return (
    <nav className="irms-pages" aria-label="Stranice tabele">
      <button type="button" className="table-button" disabled={page === 1} onClick={() => onChange(page - 1)}>Prethodna</button>
      <span aria-live="polite">Stranica {page} od {pages}</span>
      <button type="button" className="table-button" disabled={page === pages} onClick={() => onChange(page + 1)}>Sljedeća</button>
    </nav>
  );
}
