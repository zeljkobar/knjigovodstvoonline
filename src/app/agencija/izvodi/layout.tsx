import type { ReactNode } from "react";
import "../accounting-ui.css";
import "./statements.css";

export default function BankStatementsLayout({ children }: { children: ReactNode }) {
  return <div className="accounting-ui bank-statements">{children}</div>;
}
