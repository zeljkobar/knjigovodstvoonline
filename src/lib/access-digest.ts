import { createHmac } from "node:crypto";

export function accessDigest(kind: "session" | "account" | "ip" | "challenge" | "trusted" | "factor" | "alert-browser" | "alert-recipient", value: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET nije podešen.");
  return createHmac("sha256", secret).update(kind + ":" + value).digest("hex");
}
