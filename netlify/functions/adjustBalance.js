// adjustBalance — manually corrects one player's balance by a signed amount.
// Stored as a hand with kind = "adjust" (winner = the adjusted player,
// pot = signed amount, note = reason). Requires an active session.
// Room-scoped. Ported from actions.ts adjustBalance.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  adjustBalanceRequest,
  requireActiveSession,
  fail,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = adjustBalanceRequest.parse(args);
  const db = getDb();
  const parts = await requireActiveSession(
    db,
    parsed.session_id,
    parsed.room_code,
  );
  if (!parts.players.some((p) => p.id === parsed.player_id)) {
    fail("Người chơi không thuộc ván này.");
  }
  const inserted = await db.execute({
    sql: "INSERT INTO hands (session_id, kind, winner_id, pot, participant_ids, note, created_at) VALUES (?, 'adjust', ?, ?, ?, ?, ?) RETURNING id",
    args: [
      parsed.session_id,
      parsed.player_id,
      parsed.amount,
      JSON.stringify([parsed.player_id]),
      parsed.note ?? null,
      Date.now(),
    ],
  });
  const row = inserted.rows[0];
  if (!row) fail("Không chỉnh được số dư.");
  return { hand_id: row.id };
});
