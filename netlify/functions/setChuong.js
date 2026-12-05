// setChuong — sets who holds the chuong (dealer) seat for the next hand;
// can be changed by hand at any time. Room-scoped.
// Ported from actions.ts setChuong.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  setChuongRequest,
  loadSessionParts,
  fail,
  ROOM_NOT_FOUND,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = setChuongRequest.parse(args);
  const db = getDb();
  const parts = await loadSessionParts(db, parsed.session_id, parsed.room_code);
  if (!parts) fail(ROOM_NOT_FOUND);
  if (!parts.players.some((p) => p.id === parsed.player_id)) {
    fail("Người chơi không thuộc ván này.");
  }
  await db.execute({
    sql: "UPDATE sessions SET chuong_player_id = ? WHERE id = ?",
    args: [parsed.player_id, parsed.session_id],
  });
  return { ok: true };
});
