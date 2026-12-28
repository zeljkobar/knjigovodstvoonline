import type { ReactNode } from "react";
import Administration from "./Administration";
import "./dashboard-sections.css";

export default function DashboardSection({ children }: { children: ReactNode }) {
  return <Administration><div className="dashboard-section">{children}</div></Administration>;
}
