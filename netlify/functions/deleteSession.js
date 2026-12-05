// deleteSession — deletes a session with all its players and hands.
// Room-scoped: the session must belong to the room, otherwise
// room_not_found (the original deleted without any existence check).
// Ported from actions.ts deleteSession.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  deleteSessionRequest,
  loadSessionParts,
  fail,
  ROOM_NOT_FOUND,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = deleteSessionRequest.parse(args);
  const db = getDb();
  const parts = await loadSessionParts(db, parsed.session_id, parsed.room_code);
  if (!parts) fail(ROOM_NOT_FOUND);
  await db.batch([
    {
      sql: "DELETE FROM hands WHERE session_id = ?",
      args: [parsed.session_id],
    },
    {
      sql: "DELETE FROM players WHERE session_id = ?",
      args: [parsed.session_id],
    },
    {
      sql: "DELETE FROM sessions WHERE id = ? AND room_code = ?",
      args: [parsed.session_id, parsed.room_code],
    },
  ]);
  return { ok: true };
});
