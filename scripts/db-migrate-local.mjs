// This entry point is for the operator only. Next.js never loads the owner URL.
import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";

const file = join(homedir(), ".config/knjigovodstvoonline/migrations.env");
if (statSync(file).mode & 0o077) throw Error("Konfiguracija migracija mora biti privatna.");
const owner = new URL(parseEnv(readFileSync(file, "utf8")).DATABASE_URL);
const app = new URL(parseEnv(readFileSync(".env", "utf8")).DATABASE_URL);
if (owner.protocol !== "postgresql:" || owner.hostname !== "127.0.0.1" || owner.port !== "5432" ||
    owner.pathname !== "/knjigovodstvoonline" || owner.search || app.protocol !== owner.protocol ||
    app.host !== owner.host || app.pathname !== owner.pathname || app.username !== "knjigovodstvo_app" ||
    owner.username === app.username) throw Error("Provjerite lokalne konekcije za migraciju.");

function run(command, args, env) {
  const result = spawnSync(command, args, { env: { ...process.env, ...env }, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
const prisma = "node_modules/.bin/prisma";
run(prisma, ["migrate", "deploy"], { DATABASE_URL: owner.href });
run("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-h", owner.hostname, "-p", owner.port,
  "-U", decodeURIComponent(owner.username), "-d", owner.pathname.slice(1), "-f", "scripts/db-runtime-grants.sql"],
  { PGPASSWORD: decodeURIComponent(owner.password) });
run(prisma, ["generate"], { DATABASE_URL: app.href });
