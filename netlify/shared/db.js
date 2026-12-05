// Shared Turso (libSQL) access for the Netlify Functions.
// Env vars (set in Netlify, never in code): TURSO_DATABASE_URL, TURSO_AUTH_TOKEN.
// Adapted from the Serenitas deploy (netlify/shared/db.js); Serenitas-specific
// helpers (isAdmin, parseCardsJson, isoFromMs) were dropped — P-POKER functions
// add their own helpers as the extracted source requires.
import { createClient } from "@libsql/client";
import { createHash } from "node:crypto";

let client = null;

export function getDb() {
  if (!client) {
    const url = process.env.TURSO_DATABASE_URL;
    const authToken = process.env.TURSO_AUTH_TOKEN;
    if (!url) throw new Error("TURSO_DATABASE_URL is not set");
    client = createClient({ url, authToken });
  }
  return client;
}

// SHA-256 hex of a code string. Kept from the Serenitas shared module:
// useful if a room code / admin code ever needs to be stored hashed
// instead of in plain text. The code itself is never stored.
export function hashCode(code) {
  return createHash("sha256").update(String(code)).digest("hex");
}
