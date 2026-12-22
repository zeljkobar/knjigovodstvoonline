import "server-only";
import { createConnection } from "node:net";
import { parseBackupStatus, type BackupStartStatus } from "./backup-status";

async function call(operation: "status" | "start", request?: { requestId: string; actorId: string }): Promise<unknown> {
  if (process.env.NODE_ENV !== "production" || process.platform !== "linux") throw new Error("BACKUP_SERVER_ONLY");
  return new Promise((resolve, reject) => {
    const sock = createConnection("/run/summa-backup.sock");
    let result = "";
    const fail = () => { sock.destroy(); reject(new Error("BACKUP_UNAVAILABLE")); };
    sock.setEncoding("utf8");
    sock.setTimeout(10000, fail);
    sock.on("connect", () => sock.write(JSON.stringify({operation, ...request}) + "\n"));
    sock.on("error", fail);
    sock.on("data", text => { result += text; if (result.length > 32768) fail(); });
    sock.on("end", () => { try { resolve(JSON.parse(result)); } catch { fail(); } });
  });
}
export async function readBackupControl() {
  return parseBackupStatus(await call("status"));
}
export async function startBackupControl(request: { requestId: string; actorId: string }): Promise<BackupStartStatus> {
  const result = await call("start", request) as { status?: unknown } | null;
  if (!result || !["accepted", "already_running", "already_requested", "cooldown"].includes(String(result.status))) throw new Error("BACKUP_INVALID_RESPONSE");
  return result.status as BackupStartStatus;
}
