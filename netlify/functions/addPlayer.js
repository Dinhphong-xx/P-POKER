// addPlayer — adds a late-joining player to an active session.
// Requires the session to be active (recordHand/addPlayer/adjustBalance/
// deleteHand all do). Room-scoped. Ported from actions.ts addPlayer.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  addPlayerRequest,
  requireActiveSession,
  fail,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = addPlayerRequest.parse(args);
  const db = getDb();
  const parts = await requireActiveSession(
    db,
    parsed.session_id,
    parsed.room_code,
  );
  if (parts.players.length >= 10) {
    fail("Bàn tối đa 10 người.");
  }
  const inserted = await db.execute({
    sql: "INSERT INTO players (session_id, name, avatar_id, sort_order) VALUES (?, ?, ?, ?) RETURNING id",
    args: [
      parsed.session_id,
      parsed.name,
      parsed.avatar_id ?? 1,
      parts.players.length,
    ],
  });
  const row = inserted.rows[0];
  if (!row) fail("Không thêm được người chơi.");
  return { player_id: row.id };
});
