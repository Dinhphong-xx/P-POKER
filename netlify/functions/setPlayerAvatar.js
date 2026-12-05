// setPlayerAvatar — changes one player's avatar (allowed even after settle).
// Room-scoped. Ported from actions.ts setPlayerAvatar.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  setPlayerAvatarRequest,
  loadSessionParts,
  fail,
  ROOM_NOT_FOUND,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = setPlayerAvatarRequest.parse(args);
  const db = getDb();
  const parts = await loadSessionParts(db, parsed.session_id, parsed.room_code);
  if (!parts) fail(ROOM_NOT_FOUND);
  if (!parts.players.some((p) => p.id === parsed.player_id)) {
    fail("Người chơi không thuộc ván này.");
  }
  await db.execute({
    sql: "UPDATE players SET avatar_id = ? WHERE id = ?",
    args: [parsed.avatar_id, parsed.player_id],
  });
  return { ok: true };
});
