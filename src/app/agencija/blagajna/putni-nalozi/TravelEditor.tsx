"use client";
import { useState, type ReactNode } from "react";

// Both posting actions use the saved snapshot. Never post it over unsaved edits.
export function TravelEditor({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  const [dirty, setDirty] = useState(false);
  return (
    <>
      <div onChange={() => setDirty(true)}>{children}</div>
      {dirty ? (
        <p className="admin-message" role="status">
          Sačuvajte izmjene prije knjiženja ili isplate.
        </p>
      ) : (
        actions
      )}
    </>
  );
}
