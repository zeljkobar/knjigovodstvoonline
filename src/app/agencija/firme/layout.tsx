import type { ReactNode } from "react";
import "./firms.css";

export default function FirmsLayout({ children }: { children: ReactNode }) {
  return <div className="firms">{children}</div>;
}
