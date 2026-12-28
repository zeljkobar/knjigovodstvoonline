import type { ReactNode } from "react";
import Administration from "../Administration";
import "./pos.css";

export default function PosLayout({ children }: { children: ReactNode }) {
  return <Administration><div className="pos-ui">{children}</div></Administration>;
}
