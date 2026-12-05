// setSessionStatus — marks a session settled (chốt ván) or reopens it.
// Room-scoped. Ported from actions.ts setSessionStatus.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  setSessionStatusRequest,
  loadSessionParts,
  fail,
  ROOM_NOT_FOUND,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = setSessionStatusRequest.parse(args);
  const db = getDb();
  const parts = await loadSessionParts(db, parsed.session_id, parsed.room_code);
  if (!parts) fail(ROOM_NOT_FOUND);
  await db.execute({
    sql: "UPDATE sessions SET status = ? WHERE id = ?",
    args: [parsed.status, parsed.session_id],
  });
  return { ok: true };
});
