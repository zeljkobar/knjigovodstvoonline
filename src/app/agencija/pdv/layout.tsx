import type { ReactNode } from "react";
import "../accounting-ui.css";
import "./pdv.css";

export default function PdvLayout({ children }: { children: ReactNode }) {
  return <div className="accounting-ui pdv">{children}</div>;
}
