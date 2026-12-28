import type { ReactNode } from "react";
import "../accounting-ui.css";
import "./putni-nalozi/travel.css";

export default function CashLayout({ children }: { children: ReactNode }) {
  return <div className="accounting-ui cash-office">{children}</div>;
}
