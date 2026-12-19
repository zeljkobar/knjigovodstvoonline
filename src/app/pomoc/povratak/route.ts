import { getCurrentUser, resolveAuthenticatedHome } from "@/lib/auth";
import { internalRedirect } from "@/lib/internal-redirect";

export async function GET() {
  const user = await getCurrentUser();
  return internalRedirect(user ? await resolveAuthenticatedHome(user.id) : "/");
}
