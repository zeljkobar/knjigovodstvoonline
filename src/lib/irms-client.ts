import "server-only";
import https from "node:https";
import { randomBytes, createHash } from "node:crypto";
import type { SepCredentials } from "./sep-secrets";
import type { IrmsReturnRow } from "./irms-types";
import { validateIrmsCardPeriod, type IrmsCardPeriod } from "./irms-card";
import { irmsDebtCents, type IrmsDebtRow } from "./irms-debts-values";
import type { IrmsInsuredRow } from "./irms-insured-types";

const HOST = "irms.tax.gov.me", AUTH = "mtls-eam-irms.tax.gov.me";
const REALM = `https://${AUTH}/realms/public`;
export class IrmsError extends Error {
  constructor(public readonly code: string) { super(code); }
}
type Json = Record<string, unknown>;
function object(value: unknown): Json {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new IrmsError("FORMAT_CHANGED");
  return value as Json;
}
function identifier(value: unknown) {
  const id = String(value ?? "");
  if (!/^\d{1,18}$/.test(id) || typeof value === "number" && !Number.isSafeInteger(value)) throw new IrmsError("FORMAT_CHANGED");
  return id;
}
function text(value: unknown) {
  if (value == null) return "";
  if (!["string", "number"].includes(typeof value) || String(value).length > 500) throw new IrmsError("FORMAT_CHANGED");
  return String(value);
}
export function normalizeIrmsRow(value: unknown, pib: string, taxpayerId: string): IrmsReturnRow {
  const row = object(value);
  if (row.taxpayerUin !== pib || identifier(row.taxpayerId) !== taxpayerId) throw new IrmsError("WRONG_COMPANY");
  return { id: identifier(row.id), type: text(row.returnSheetTypeCode), number: text(row.documentNumber),
    period: text(row.periodName ?? row.periodCode ?? row.period), model: text(row.returnSheetModelName ?? row.returnSheetModelCode),
    created: text(row.createdDate), submitted: text(row.returnDate), amount: text(row.declaredLiability),
    actor: text(row.requestedByActorName), status: text(row.returnSheetStatusName ?? row.returnSheetStatusCode) };
}
type ResponseData = { status: number; location?: string; body: string; bytes?: Buffer; contentType?: string };
type Options = { body?: string; token?: string; accept?: string; json?: boolean; method?: "GET" | "POST" | "PUT" };
export type IrmsTransport = (url: string, options?: Options) => Promise<ResponseData>;
const decode = (value: string) => value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
const attr = (tag: string, name: string) => decode(tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, "i"))?.[1] ?? "");
function json(response: ResponseData) {
  if (response.status !== 200) throw new IrmsError([401, 403, 404].includes(response.status) ? "NOT_AUTHORIZED" : "PORTAL_UNAVAILABLE");
  try { return object(JSON.parse(response.body)); } catch (error) { if (error instanceof IrmsError) throw error; throw new IrmsError("FORMAT_CHANGED"); }
}

// Each import has isolated agents/cookies. No certificate or token reaches the browser or disk.
async function withIrmsTransport<T>(credentials: SepCredentials, work: (request: IrmsTransport, setCookie: (name: string, value: string) => void) => Promise<T>) {
  const pfx = Buffer.from(credentials.pfx, "base64");
  const agents = new Map([[AUTH, new https.Agent({ pfx, passphrase: credentials.password, keepAlive: true, maxSockets: 1 })],
    [HOST, new https.Agent({ keepAlive: true, maxSockets: 1 })]]);
  const cookies = new Map<string, Map<string, string>>();
  const deadline = Date.now() + 120_000;
  const transport: IrmsTransport = (value, options = {}) => new Promise((resolve, reject) => {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port && url.port !== "443" || !agents.has(url.hostname) || url.username || url.password) return reject(new IrmsError("UNEXPECTED_DESTINATION"));
    if (Date.now() >= deadline) return reject(new IrmsError("TIMEOUT"));
    const body = options.body ?? "";
    const req = https.request(url, { method: options.method ?? (body ? "POST" : "GET"), agent: agents.get(url.hostname), headers: {
      Accept: options.accept ?? "application/json", ...(options.token && url.hostname === HOST ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(cookies.get(url.hostname)?.size ? { Cookie: [...cookies.get(url.hostname)!].map(([k,v]) => `${k}=${v}`).join("; ") } : {}),
      ...(body ? { "Content-Type": options.json ? "application/json" : "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(body) } : {})
    } }, res => {
      const jar = cookies.get(url.hostname) ?? new Map<string, string>(); cookies.set(url.hostname, jar);
      for (const line of res.headers["set-cookie"] ?? []) { const pair = line.split(";")[0], at = pair.indexOf("="); if (at > 0) jar.set(pair.slice(0,at),pair.slice(at+1)); }
      const chunks: Buffer[] = []; let size = 0;
      res.on("data", (chunk: Buffer) => { size += chunk.length; if (size > (options.accept === "application/pdf" ? 16 : 8) * 1024 * 1024) res.destroy(new IrmsError("FORMAT_CHANGED")); else chunks.push(chunk); });
      res.on("error", reject);
      res.on("end", () => { const bytes = Buffer.concat(chunks); resolve({ status: res.statusCode ?? 0, location: res.headers.location,
        body: options.accept === "application/pdf" ? "" : bytes.toString("utf8"), bytes, contentType: res.headers["content-type"] }); });
    });
    req.setTimeout(Math.min(options.accept === "application/pdf" ? 60_000 : 20_000, deadline - Date.now()), () => req.destroy(new IrmsError("TIMEOUT")));
    req.on("error", reject); req.end(body);
  });
  try {
    return await work(transport, (name, value) => {
      const jar = cookies.get(HOST) ?? new Map<string, string>(); cookies.set(HOST, jar); jar.set(name, encodeURIComponent(value));
    });
  } catch (error) { if (error instanceof IrmsError) throw error; throw new IrmsError("PORTAL_UNAVAILABLE"); }
  finally { for (const agent of agents.values()) agent.destroy(); cookies.clear(); pfx.fill(0); }
}

async function authorizeIrmsCompany(request: IrmsTransport, credentials: SepCredentials, pib: string, setCookie: (name: string, value: string) => void) {
  if (!/^\d{8}$/.test(pib)) throw new IrmsError("WRONG_COMPANY");
  const env = await request(`https://${HOST}/public/env.js`, { accept: "*/*" });
  const clientId = env.status === 200 && env.body.match(/KEYCLOAK_CLIENT_ID_X509\s*=\s*["']([^"']+)["']/)?.[1];
  if (!clientId) throw new IrmsError("FORMAT_CHANGED");
  const verifier = randomBytes(32).toString("base64url"), state = randomBytes(24).toString("base64url");
  const redirectUri = `https://${HOST}/public/`;
  const authUrl = `${REALM}/protocol/openid-connect/auth?${new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, state,
    response_mode: "query", response_type: "code", scope: "openid", nonce: randomBytes(24).toString("base64url"),
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" })}`;
  let response = await request(authUrl, { accept: "text/html" }), currentUrl = authUrl, code = "", submitted = false;
  for (let hop = 0; hop < 8; hop++) {
    if (response.location && response.status >= 300 && response.status < 400) {
      const next = new URL(response.location, currentUrl);
      if (next.origin === `https://${HOST}` && next.pathname === "/public/") {
        if (next.searchParams.get("state") !== state) throw new IrmsError("LOGIN_FAILED");
        code = next.searchParams.get("code") ?? ""; break;
      }
      if (next.origin !== `https://${AUTH}` || !next.pathname.startsWith("/realms/public/")) throw new IrmsError("LOGIN_FAILED");
      currentUrl = next.href; response = await request(currentUrl, { accept: "text/html" }); continue;
    }
    if (response.status !== 200 || submitted) break;
    const form = [...response.body.matchAll(/<form\b[^>]*>/gi)].find(m => attr(m[0], "action").includes("/login-actions/authenticate"));
    if (!form) break;
    const action = new URL(attr(form[0], "action"), currentUrl);
    if (action.origin !== `https://${AUTH}` || action.pathname !== "/realms/public/login-actions/authenticate") throw new IrmsError("LOGIN_FAILED");
    const inputs = [...response.body.matchAll(/<input\b[^>]*>/gi)].map(m => m[0]);
    if (inputs.some(tag => attr(tag, "type") === "password")) throw new IrmsError("LOGIN_FAILED");
    const formData = new URLSearchParams();
    for (const tag of inputs) if (attr(tag, "name") && !/\bdisabled\b/i.test(tag)) formData.set(attr(tag, "name"), attr(tag, "value"));
    if (formData.get("unique-master-citizen-number") !== credentials.jmbg) throw new IrmsError("LOGIN_FAILED");
    const button = [...response.body.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)].find(m => /^(nastavi(te)?|continue|sign in|log in)$/i.test(m[2].replace(/<[^>]*>/g, " ").trim()));
    if (!button) break;
    if (attr(button[1], "name")) formData.set(attr(button[1], "name"), attr(button[1], "value"));
    submitted = true; currentUrl = action.href; response = await request(currentUrl, { body: formData.toString(), accept: "text/html" });
  }
  if (!code) throw new IrmsError("LOGIN_FAILED");
  const tokens = json(await request(`${REALM}/protocol/openid-connect/token`, { body: new URLSearchParams({ grant_type: "authorization_code", client_id: clientId, code, redirect_uri: redirectUri, code_verifier: verifier }).toString() }));
  if (typeof tokens.access_token !== "string") throw new IrmsError("LOGIN_FAILED");
  const token = tokens.access_token;
  // Claims are used for discovery only; the IRMS API independently verifies both tokens and authorization.
  const claims = object(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")));
  const actor = object(typeof claims.userTaxpayer === "string" ? JSON.parse(claims.userTaxpayer) : claims.userTaxpayer);
  const actorId = identifier(actor.Id);
  async function authorize(target: string) {
    const data = json(await request(`https://${HOST}/public/api/taxpayer/${actorId}/related/${target}/authorization-token`, { token }));
    if (typeof data.authorizationToken !== "string") throw new IrmsError("NOT_AUTHORIZED");
    setCookie(`taxpayer-authorization-token-${actorId}-${target}`, data.authorizationToken);
  }
  await authorize(actorId);
  const rights = json(await request(`https://${HOST}/public/api/tp/${actorId}/taxpayer/${actorId}/authorization`, { token }));
  if (rights.isSuccessfull !== true || !Array.isArray(rights.relatedTaxpayers)) throw new IrmsError("NOT_AUTHORIZED");
  const companies = [actor, ...rights.relatedTaxpayers.map(object)];
  const company = companies.find(c => (c.tin ?? c.Tin) === pib);
  if (!company) throw new IrmsError("NOT_AUTHORIZED");
  const taxpayerId = identifier(company.id ?? company.Id);
  if (taxpayerId !== actorId) await authorize(taxpayerId);
  return { taxpayerId, token };
}

export async function downloadIrmsReturns(credentials: SepCredentials, pib: string) {
  return withIrmsTransport(credentials, (request, setCookie) => fetchIrmsReturns(request, credentials, pib, setCookie));
}

export async function withIrmsCompanySession<T>(credentials:SepCredentials,pib:string,work:(request:IrmsTransport,session:{taxpayerId:string;token:string})=>Promise<T>){
  return withIrmsTransport(credentials,async(request,setCookie)=>work(request,await authorizeIrmsCompany(request,credentials,pib,setCookie)));
}

export async function fetchIrmsReturns(request: IrmsTransport, credentials: SepCredentials, pib: string, setCookie: (name: string, value: string) => void) {
  const { taxpayerId, token } = await authorizeIrmsCompany(request, credentials, pib, setCookie);
  const rows: IrmsReturnRow[] = [], seen = new Set<string>(); let total = -1;
  for (let page = 1; page <= 100; page++) {
    const data = json(await request(`https://${HOST}/public/api/tp/${taxpayerId}/return-sheets/taxpayer/${taxpayerId}?taxpayerId=${taxpayerId}&page=${page}&perPage=100`, { token }));
    if (!Number.isSafeInteger(data.total) || Number(data.total) < 0 || Number(data.total) > 10000 || !Array.isArray(data.results)
      || Number(data.page) !== page || data.results.length > 100) throw new IrmsError("INCOMPLETE_LIST");
    if (total < 0) total = Number(data.total);
    if (data.total !== total || !data.results.length && rows.length !== total) throw new IrmsError("INCOMPLETE_LIST");
    for (const value of data.results) { const row = normalizeIrmsRow(value, pib, taxpayerId); if (seen.has(row.id)) throw new IrmsError("INCOMPLETE_LIST"); seen.add(row.id); rows.push(row); }
    if (rows.length === total) return { taxpayerId, pib, rows, total };
    if (rows.length > total) break;
  }
  throw new IrmsError("INCOMPLETE_LIST");
}

export async function downloadIrmsPdf(credentials: SepCredentials, pib: string, id: string) {
  return withIrmsTransport(credentials, (request, setCookie) => fetchIrmsPdf(request, credentials, pib, id, setCookie));
}

export async function fetchIrmsPdf(request: IrmsTransport, credentials: SepCredentials, pib: string, id: string, setCookie: (name: string, value: string) => void) {
  identifier(id);
  const { taxpayerId, token } = await authorizeIrmsCompany(request, credentials, pib, setCookie);
  const detail = json(await request(`https://${HOST}/public/api/tp/${taxpayerId}/return-sheet-module/${id}/taxpayer/${taxpayerId}`, { token }));
  const row = normalizeIrmsRow(detail.returnSheet, pib, taxpayerId);
  if (row.id !== id) throw new IrmsError("WRONG_RETURN");
  const pdf = await request(`https://${HOST}/public/api/tp/${taxpayerId}/return-sheet/download-returnsheet-pdf/${id}`, { token, accept: "application/pdf" });
  return { bytes: validatedPdf(pdf), row };
}

function validatedPdf(pdf: ResponseData) {
  if (pdf.status !== 200) throw new IrmsError("PDF_UNAVAILABLE");
  if (!pdf.contentType?.toLowerCase().includes("application/pdf") || !pdf.bytes || pdf.bytes.length > 16 * 1024 * 1024
    || pdf.bytes.subarray(0,5).toString("ascii") !== "%PDF-") throw new IrmsError("INVALID_PDF");
  return pdf.bytes;
}

export async function downloadIrmsAnalyticalCard(credentials: SepCredentials, pib: string, period: IrmsCardPeriod) {
  validateIrmsCardPeriod(period);
  return withIrmsTransport(credentials, (request, setCookie) => fetchIrmsAnalyticalCard(request, credentials, pib, period, setCookie));
}

export async function fetchIrmsAnalyticalCard(request: IrmsTransport, credentials: SepCredentials, pib: string, value: IrmsCardPeriod, setCookie: (name: string, value: string) => void) {
  const period = validateIrmsCardPeriod(value);
  const { taxpayerId, token } = await authorizeIrmsCompany(request, credentials, pib, setCookie);
  const payload = { p_identificationnumber: pib, p_revenuecode: "-1", p_datebooked_from: period.from,
    p_datebooked_to: period.to, p_datesettlement_from: null, p_datesettlement_to: period.dueTo || null, ReportFormat: "pdf" };
  const pdf = await request(`https://${HOST}/public/api/tp/${taxpayerId}/reports/download-report`, {
    token, accept: "application/pdf", json: true, body: JSON.stringify(payload),
  });
  return { bytes: validatedPdf(pdf) };
}

export async function downloadIrmsDebts(credentials: SepCredentials, pib: string, date: string) {
  validateIrmsCardPeriod({ from: date, to: date, dueTo: "" });
  return withIrmsTransport(credentials, (request, setCookie) => fetchIrmsDebts(request, credentials, pib, date, setCookie));
}

export async function downloadIrmsInsured(credentials: SepCredentials, pib: string) {
  return withIrmsTransport(credentials, (request, setCookie) => fetchIrmsInsured(request, credentials, pib, setCookie));
}

export async function fetchIrmsInsured(request: IrmsTransport, credentials: SepCredentials, pib: string, setCookie: (name: string, value: string) => void) {
  const { taxpayerId, token } = await authorizeIrmsCompany(request, credentials, pib, setCookie);
  const base = `https://${HOST}/public/api/tp/${taxpayerId}`;
  const rows: IrmsInsuredRow[] = [], seen = new Set<string>(); let total = -1;
  // The portal's full register includes terminated registrations. The insured-persons
  // lookup used by registration forms omits that history and must not be used here.
  for (let page = 1; page <= 100; page++) {
    const data = json(await request(`${base}/taxpayer/${taxpayerId}/employees?page=${page}&perPage=100`, { token }));
    if (!Number.isSafeInteger(data.total) || Number(data.total) < 0 || Number(data.total) > 10000 || !Array.isArray(data.results)
      || data.results.length > 100 || Number(data.page) !== page) throw new IrmsError("INCOMPLETE_LIST");
    if (total < 0) total = Number(data.total);
    if (data.total !== total || !data.results.length && rows.length !== total) throw new IrmsError("INCOMPLETE_LIST");
    for (const value of data.results) {
      const row = object(value), id = identifier(row.id);
      if (seen.has(id)) throw new IrmsError("INCOMPLETE_LIST");
      seen.add(id);
      if (identifier(row.taxpayerId) !== taxpayerId || row.taxpayerUin != null && row.taxpayerUin !== pib) throw new IrmsError("WRONG_COMPANY");
      if (row.hasInsurance !== 1 && row.hasInsurance !== 2) throw new IrmsError("FORMAT_CHANGED");
      const idNumber = text(row.personIdNumber), fullName = text(row.personFullName);
      if (!idNumber || !fullName) throw new IrmsError("FORMAT_CHANGED");
      rows.push({ id, idNumber, fullName, active: row.hasInsurance === 1,
        municipality: text(row.municipality), insuranceCode: text(row.insuranceCode), insuranceBasis: text(row.insuranceType),
        weeklyHours: text(row.weeklyHours), education: text(row.educationLevel), qualification: text(row.educationQualification),
        workplaceEducation: text(row.workplaceEducationLevel), workplaceQualification: text(row.workplaceEducationQualification),
        startDate: text(row.validFrom), endDate: text(row.validTo), termination: text(row.insuranceTerminationType),
        jprkStatus: text(row.externalInsuranceStatus) });
    }
    if (rows.length === total) return { rows, total };
    if (rows.length > total) break;
  }
  throw new IrmsError("INCOMPLETE_LIST");
}

export async function fetchIrmsDebts(request: IrmsTransport, credentials: SepCredentials, pib: string, date: string, setCookie: (name: string, value: string) => void) {
  validateIrmsCardPeriod({ from: date, to: date, dueTo: "" });
  const { taxpayerId, token } = await authorizeIrmsCompany(request, credentials, pib, setCookie);
  const response = await request(`https://${HOST}/public/api/tp/${taxpayerId}/taxpayer/${taxpayerId}/real-time-debits?${new URLSearchParams({ dateTo: `${date}T00:00:00.000Z` })}`, { token });
  if (response.status !== 200) throw new IrmsError("PORTAL_UNAVAILABLE");
  const data: unknown = JSON.parse(response.body);
  if (!Array.isArray(data) || data.length > 10000) throw new IrmsError("FORMAT_CHANGED");
  const seen = new Set<string>();
  return data.map((value): IrmsDebtRow => {
    const row = object(value);
    const revenueCode = text(row.revenueCode);
    if (!revenueCode || seen.has(revenueCode)) throw new IrmsError("FORMAT_CHANGED");
    if (row.taxpayerId != null && identifier(row.taxpayerId) !== taxpayerId || row.taxpayerUin != null && row.taxpayerUin !== pib) throw new IrmsError("WRONG_COMPANY");
    seen.add(revenueCode);
    try {
      return { revenueCode, mainDebit: irmsDebtCents(row.mainDebit), bookedInterest: irmsDebtCents(row.bookedInterest),
        notBookedInterest: irmsDebtCents(row.notBookedInterest), totalPerRevenueCode: irmsDebtCents(row.totalPerRevenueCode) };
    } catch { throw new IrmsError("FORMAT_CHANGED"); }
  });
}
