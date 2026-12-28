export function JournalShortcuts({ canPost, editing = false }: { canPost: boolean; editing?: boolean }) {
  return (
    <ul className="journal-shortcuts" aria-label="Prečice na tastaturi">
      <li><kbd>Enter</kbd> Sljedeće polje ili red</li>
      <li><kbd>F8</kbd> {editing ? "Sačuvaj stavke" : "Sačuvaj nacrt"}</li>
      {canPost && <li><kbd>F9</kbd> Proknjiži sačuvani nacrt</li>}
      <li><kbd>F10</kbd> Popuni razliku</li>
    </ul>
  );
}
