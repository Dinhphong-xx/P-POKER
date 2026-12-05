// Shared HTTP plumbing for the Netlify Functions.
// Each function accepts a POST whose JSON body IS the action's args object
// (the client calls /.netlify/functions/<name> with fetch).
// This replaces the artifact's createActionClient POST {action, args} to ./actions.
// Adapted from the Serenitas deploy (netlify/shared/http.js); the
// Serenitas-specific enums (TOPICS / SPREADS / LANGS) were dropped —
// P-POKER functions define their own enums next to their validators.

export function json(statusCode, data) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(data),
  };
}

// Business-rule error: the message is user-facing (Vietnamese) and the
// client displays it (App.tsx onError -> setActionError(e.message)).
// Throw this (via fail() in shared/logic.js) for every error the original
// actions.ts raised with `throw new Error("...")` — same strings, only
// the carrier changes so withJson can return the message instead of a
// generic "internal-error". Anything else stays a 500 internal-error.
export class UserError extends Error {
  constructor(message) {
    super(message);
    this.name = "UserError";
  }
}

export function withJson(fn) {
  return async (event) => {
    try {
      if (event.httpMethod !== "POST") {
        return json(405, { ok: false, error: "method-not-allowed" });
      }
      let args = {};
      if (event.body) {
        try {
          args = JSON.parse(event.body);
        } catch {
          return json(400, { ok: false, error: "invalid-json" });
        }
      }
      const out = await fn(args);
      return json(200, out);
    } catch (err) {
      console.error(err);
      if (err instanceof UserError) {
        return json(400, { ok: false, error: err.message });
      }
      if (err && err.name === "ZodError") {
        return json(400, { ok: false, error: "invalid-args" });
      }
      return json(500, { ok: false, error: "internal-error" });
    }
  };
}

// Small validators (lengths/enums). Mirror the extracted source's schemas.
export function reqStr(v, max, name) {
  if (typeof v !== "string" || v.length < 1 || v.length > max)
    throw new Error(`invalid-${name}`);
  return v;
}
export function optStr(v, max, fallback = "") {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== "string" || v.length > max) throw new Error("invalid-string");
  return v;
}
export function reqEnum(v, list, name) {
  if (!list.includes(v)) throw new Error(`invalid-${name}`);
  return v;
}
export function reqInt(v, min, max, name) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`invalid-${name}`);
  return n;
}
