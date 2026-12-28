import type { ReactNode } from "react";

const icons = {
  company: "M3 21h18M5 21V4h10v17m0-12h4v12M9 8h2m-2 4h2m-2 9v-5h2v5",
  bank: "M2 9h20L12 3 2 9Zm3 3v6m5-6v6m4-6v6m5-6v6M2 21h20",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5",
  calendar: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2",
  person: "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M8.5 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8ZM16 10h6m-3-3v6",
  book: "M5 18V5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1 0-4h12M9 8h6m-6 4h4",
  contract: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4",
  search: "M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-2 6 6 6"
};

export function PanelTitle({ icon, children }: { icon: keyof typeof icons; children: ReactNode }) {
  return <h2 className="firm-panel-title">
    <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[icon]} />
    </svg>
    {children}
  </h2>;
}
