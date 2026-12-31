/* eslint-disable @typescript-eslint/no-require-imports -- Local Next.js benchmark. */
// Run against an otherwise idle local test server and its dedicated PostgreSQL
// database with pg_stat_statements enabled. Supply only a test session + context.
// No stats resets, SQL text, cookies or response bodies are written to the log.
const { PrismaClient } = require("@prisma/client");
const { createHash } = require("node:crypto");
const { performance } = require("node:perf_hooks");

const url = new URL(process.env.TEST_DATABASE_URL);
const port = Number(process.env.TEST_WORKSPACE_PORT);
const cookie = process.env.TEST_WORKSPACE_COOKIE;
if (!["localhost", "127.0.0.1"].includes(url.hostname) || !/_test(_|$)/.test(url.pathname)
    || !Number.isInteger(port) || port < 1024 || port > 65535 || !cookie) {
  throw Error("Potrebni su lokalna testna baza, port i kolačići probne sesije.");
}
const db = new PrismaClient({ datasourceUrl: url.href });
const pages = [
  ["/agencija", "Pregled agencije"],
  ["/agencija/nalozi", "Nalozi za knjiženje"],
  ["/agencija/nalozi/dnevnik-knjizenja", "Dnevnik knjiženja"]
];

async function statements() {
  const [row] = await db.$queryRaw`
    SELECT coalesce(sum(calls), 0)::bigint AS calls FROM pg_stat_statements
    WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
      AND query NOT ILIKE '%pg_stat_statements%' AND toplevel`;
  return Number(row.calls);
}

async function measure(path, heading) {
  const times = [], counts = [];
  let signature;
  for (let i = -3; i < 15; i++) {
    const before = await statements();
    const start = performance.now();
    const response = await fetch("http://127.0.0.1:" + port + path, {
      headers: { cookie }, redirect: "manual", signal: AbortSignal.timeout(15000)
    });
    const html = await response.text();
    const elapsed = performance.now() - start;
    const count = await statements() - before;
    const text = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "").replace(/<[^>]*>/g, "");
    if (!response.ok || !text.includes(heading) || text.includes("Izaberite firmu i poslovnu godinu")
        || html.includes("NEXT_REDIRECT") || count < 1) {
      throw Error("Provjerite prikaz, sesiju i testnu bazu za " + path);
    }
    const hash = createHash("sha256").update(text).digest("hex").slice(0, 12);
    if (i < 0) continue;
    if (signature && hash !== signature) throw Error("Sadržaj se promijenio tokom mjerenja za " + path);
    signature = hash;
    times.push(elapsed);
    counts.push(count);
  }
  times.sort((a, b) => a - b);
  counts.sort((a, b) => a - b);
  console.log(path, { samples: times.length, medianMs: +times[7].toFixed(1),
    medianSql: counts[7], minSql: counts[0], maxSql: counts.at(-1), signature });
}

async function main() {
  for (const [path, heading] of pages) await measure(path, heading);
}
main().catch(error => {
  console.error(error.code || error.message);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
