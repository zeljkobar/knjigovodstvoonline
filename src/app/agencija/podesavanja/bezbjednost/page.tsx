import { AccountSecurity } from "@/components/account-security/AccountSecurity";

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ oporavak?: string }> }) {
  return <AccountSecurity role="admin_agencije" recovery={(await searchParams).oporavak === "1"} />;
}
