"use client";

import { useRef, useState, type ReactNode } from "react";
import { SidebarBrand } from "@/components/WorkspaceSidebar";

export function AdminSidebar({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  return (
    <aside className="admin-sidebar platform-sidebar"
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <div className="platform-brand">
        <SidebarBrand />
        <button ref={toggle} type="button" aria-expanded={open} aria-controls="platform-menu"
          onClick={() => setOpen(!open)}>
          {open ? "Zatvori" : "Meni"}
        </button>
      </div>
      <div id="platform-menu" data-open={open} onClick={event => {
        if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
      }}>
        {children}
      </div>
    </aside>
  );
}
