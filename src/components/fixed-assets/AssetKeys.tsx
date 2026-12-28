export function AssetKeys({ notes = false }: { notes?: boolean }) {
  return (
    <span className="asset-keys">
      <kbd>Enter</kbd> Sljedeće polje
      {notes && <><kbd>Shift + Enter</kbd> Novi red u opisu</>}
    </span>
  );
}
