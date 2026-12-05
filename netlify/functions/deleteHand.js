// deleteHand — deletes one hand or adjustment; balances recalculate.
// Deleting the latest hand that stole the chuong hands the seat back to
// that hand's chuong. Requires an active session. Room-scoped: the delete
// is filtered by session_id as well as hand id, so a hand from another
// room can never be deleted through this room (the original deleted by
// bare hand id; the room filter is the one deliberate hardening).
// Ported from actions.ts deleteHand.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  deleteHandRequest,
  requireActiveSession,
  effectiveStealer,
  parseResults,
  fail,
  ROOM_NOT_FOUND,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = deleteHandRequest.parse(args);
  const db = getDb();
  const parts = await requireActiveSession(
    db,
    parsed.session_id,
    parsed.room_code,
  );
  const hand = parts.hands.find((h) => h.id === parsed.hand_id);
  if (!hand) fail(ROOM_NOT_FOUND);
  await db.execute({
    sql: "DELETE FROM hands WHERE id = ? AND session_id = ?",
    args: [parsed.hand_id, parsed.session_id],
  });
  // If the deleted hand was the newest one and it stole the chuong,
  // the seat goes back to that hand's chuong.
  if (hand.kind === "hand") {
    const stealPlayerId = effectiveStealer(parseResults(hand.resultsJson));
    const isNewest = parts.hands[0]?.id === hand.id;
    if (
      isNewest &&
      stealPlayerId !== null &&
      hand.chuongId !== null &&
      parts.session.chuongPlayerId === stealPlayerId
    ) {
      await db.execute({
        sql: "UPDATE sessions SET chuong_player_id = ? WHERE id = ?",
        args: [hand.chuongId, parsed.session_id],
      });
    }
  }
  return { ok: true };
});
