import "server-only";
import { createConnection } from "node:net";
import { parseDeployCatalog, type DeployStartStatus, type DeploySite } from "./deploy-status";

async function call(operation: "catalog-v3" | "start", request?: { site: DeploySite; requestId: string; actorId: string }): Promise<unknown> {
  if (process.env.NODE_ENV !== "production" || process.platform !== "linux") throw new Error("DEPLOY_SERVER_ONLY");
  return new Promise((resolve, reject) => {
    const sock = createConnection("/run/summa-deploy.sock");
    let result = "";
    const fail = () => { sock.destroy(); reject(new Error("DEPLOY_UNAVAILABLE")); };
    sock.setEncoding("utf8");
    sock.setTimeout(10000, fail);
    sock.on("connect", () => sock.write(JSON.stringify({operation, ...request}) + "\n"));
    sock.on("error", fail);
    sock.on("data", text => { result += text; if (result.length > 32768) fail(); });
    sock.on("end", () => { try { resolve(JSON.parse(result)); } catch { fail(); } });
  });
}
export async function readDeployControl() { return parseDeployCatalog(await call("catalog-v3")); }
export async function startDeployControl(request: { site: DeploySite; requestId: string; actorId: string }): Promise<DeployStartStatus> {
  const value = await call("start", request) as { status?: unknown } | null;
  if (!value || !["accepted", "already_running", "already_requested", "cooldown", "setup_required"].includes(String(value.status))) throw new Error("DEPLOY_INVALID_RESPONSE");
  return value.status as DeployStartStatus;
}
