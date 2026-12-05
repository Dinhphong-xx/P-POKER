// listSessions — lists the sessions of ONE room, newest first, with totals.
// Room-scoped (ROOM-CODE-PLAN.md §3): room_code is required; the full
// session list is never exposed. Ported from actions.ts listSessions.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  listSessionsRequest,
  loadSessionParts,
  sessionToSummary,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = listSessionsRequest.parse(args);
  const db = getDb();
  const res = await db.execute({
    sql: "SELECT id FROM sessions WHERE room_code = ? ORDER BY id DESC",
    args: [parsed.room_code],
  });
  const out = [];
  for (const row of res.rows) {
    const parts = await loadSessionParts(db, row.id, parsed.room_code);
    if (parts) out.push(sessionToSummary(parts));
  }
  return { sessions: out };
});
