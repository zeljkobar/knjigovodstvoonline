import type { ReactNode } from "react";
import "../accounting-ui.css";
import "./invoice-books.css";

export default function InvoiceBooksLayout({ children }: { children: ReactNode }) {
  return <div className="accounting-ui invoice-books">{children}</div>;
}
