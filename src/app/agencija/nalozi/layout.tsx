import type { ReactNode } from "react";
import "../accounting-ui.css";
import "./journals.css";

export default function JournalsLayout({ children }: { children: ReactNode }) {
  return <div className="accounting-ui journals">{children}</div>;
}
