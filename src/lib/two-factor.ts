import "server-only";
import { isPlatformOwner, localSecurityEnvironment } from "./platform-owner";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { DrugiFaktor, Prisma, Rola } from "@prisma/client";
import { cookies } from "next/headers";
import { verifySync } from "otplib";
import { accessDigest } from "./access-digest";
import { auditLogInTransaction } from "./audit";
import type { accessRequestMetadata } from "./rate-limit";

type Tx = Prisma.TransactionClient;
type Metadata = Awaited<ReturnType<typeof accessRequestMetadata>>;
const challengeCookie = "sso_2fa";
const trustCookie = "sso_trust";
const challengeSeconds = 300;

type Identity = { id: string; rola: Rola; agencija_id: string | null };

export function factorRole(agency: string | null): "admin" | "admin_agencije" {
  return agency ? "admin_agencije" : "admin";
}

export function securityPath(agency: string | null) {
  return agency ? "/agencija/podesavanja/bezbjednost" : "/admin/bezbjednost";
}

export function trustDays(agency: string | null) {
  return agency ? 30 : 0;
}

// readSession also requires the platform owner's active, unscoped factor.
export function canManageSecurity(user: Identity) {
  if (!/^[a-f0-9]{64}$/i.test(process.env.TOTP_ENCRYPTION_KEY ?? "")) return false;
  if (user.rola === "admin") {
    return isPlatformOwner(user.id, user.agencija_id) &&
      (process.env.NODE_ENV === "production" || localSecurityEnvironment());
  }
  return user.rola === "admin_agencije" && !!user.agencija_id && localSecurityEnvironment();
}

function key() {
  const value = process.env.TOTP_ENCRYPTION_KEY;
  if (!value || !/^[a-f0-9]{64}$/i.test(value)) throw Error("Nedostaje ključ za zaštitu 2FA.");
  return Buffer.from(value, "hex");
}

export function sealSecret(id: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from("totp:" + id));
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

function openSecret(factor: DrugiFaktor) {
  const bytes = Buffer.from(factor.tajna_sifrovana, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from("totp:" + factor.korisnik_id));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
}

export function validStep(factor: DrugiFaktor, code: string) {
  if (!/^\d{6}$/.test(code)) return null;
  const result = verifySync({
    secret: openSecret(factor), token: code, epochTolerance: 30,
    afterTimeStep: factor.zadnji_korak ?? undefined
  });
  return result.valid && "timeStep" in result ? result.timeStep : null;
}

function recoveryDigest(id: string, code: string) {
  return createHash("sha256").update(id + ":" + code.toUpperCase().replace(/[-\s]/g, "")).digest("hex");
}

export function newRecoveryCodes(id: string) {
  const codes = Array.from({ length: 10 }, () => randomBytes(12).toString("hex").toUpperCase().match(/.{6}/g)!.join("-"));
  return { codes, hashes: codes.map(code => recoveryDigest(id, code)) };
}

// All callers serialize consumption by locking the user first.
export async function useFactor(tx: Tx, factor: DrugiFaktor, code: string) {
  const korisnik_id = factor.korisnik_id;
  const step = validStep(factor, code);
  if (step !== null) {
    await tx.drugiFaktor.update({ where: { korisnik_id }, data: { zadnji_korak: step } });
    return "totp";
  }
  const digest = recoveryDigest(korisnik_id, code);
  if (!factor.rezervni_kodovi.includes(digest)) return null;
  await tx.drugiFaktor.update({ where: { korisnik_id }, data: {
    rezervni_kodovi: factor.rezervni_kodovi.filter(item => item !== digest)
  } });
  return "recovery";
}

export function browserName(agent: string | null) {
  const ua = agent || "";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox/.test(ua) ? "Firefox" :
    /Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Preglednik";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" :
    /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? browser + " · " + os : browser;
}

export async function factorAudit(tx: Tx, user: Identity, action: string, metadata: Metadata) {
  await auditLogInTransaction(tx, {
    korisnikId: user.id, agencijaId: user.agencija_id, modul: "auth", akcija: action, tipEntiteta: "Korisnik",
    entitetId: user.id, upisiAktivnost: false
  }, metadata);
}

export async function factorCookie(kind: "challenge" | "trusted") {
  const jar = await cookies();
  const token = jar.get(kind === "challenge" ? challengeCookie : trustCookie)?.value;
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? accessDigest(kind, token) : null;
}

export async function clearFactorCookie(kind: "challenge" | "trusted") {
  (await cookies()).delete(kind === "challenge" ? challengeCookie : trustCookie);
}

async function setToken(name: string, token: string, maxAge: number) {
  (await cookies()).set(name, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge
  });
}

export async function startChallenge(tx: Tx, user: Identity, metadata: Metadata) {
  const id = user.id;
  const token = randomBytes(32).toString("base64url");
  await tx.provjeraPrijave.deleteMany({ where: { korisnik_id: id, expires_at: { lte: new Date() } } });
  await tx.provjeraPrijave.create({ data: {
    korisnik_id: id, token_hash: accessDigest("challenge", token),
    expires_at: new Date(Date.now() + challengeSeconds * 1000)
  } });
  await factorAudit(tx, user, "2fa_challenge", metadata);
  return () => setToken(challengeCookie, token, challengeSeconds);
}

export async function trustBrowser(tx: Tx, user: Identity, metadata: Metadata) {
  const id = user.id;
  if (!user.agencija_id || user.rola !== "admin_agencije") throw Error("Nedozvoljeno povjerenje.");
  const trustSeconds = trustDays(user.agencija_id) * 86400;
  const token = randomBytes(32).toString("base64url");
  await tx.pouzdaniUredjaj.deleteMany({ where: { korisnik_id: id, expires_at: { lte: new Date() } } });
  await tx.pouzdaniUredjaj.create({ data: {
    korisnik_id: id, token_hash: accessDigest("trusted", token), opis: browserName(metadata.userAgent),
    expires_at: new Date(Date.now() + trustSeconds * 1000)
  } });
  await factorAudit(tx, user, "2fa_device_trusted", metadata);
  return () => setToken(trustCookie, token, trustSeconds);
}
