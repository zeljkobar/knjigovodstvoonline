"use client";

import { SidebarIcon } from "@/components/WorkspaceSidebar";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./catalog.module.css";

export function SubscriptionMenu() {
  const active = usePathname().startsWith("/admin/pretplate");
  return <details className={styles.menu} open={active}>
    <summary data-active={active}><SidebarIcon section="pretplate" />Pretplate</summary>
    <Link href="/admin/pretplate">Pregled i isteci</Link>
    <Link href="/admin/pretplate?tab=paketi">Paketi i cjenovnik</Link>
    <Link href="/admin/agencije">Pretplate agencija</Link>
    <Link href="/admin/pretplate?tab=agencije">Agencije i izuzeci</Link>
    <Link href="/admin/pretplate/licence">OFFICE i POS licence</Link>
    <Link href="/admin/pretplate?tab=istorija">Istorija promjena</Link>
    <Link href="/admin/pretplate/uputstvo">Uputstvo za pretplate</Link>
  </details>;
}
