import { adminGuideFile } from "@/lib/admin-guide-file";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return adminGuideFile(request, "UP-051");
}
