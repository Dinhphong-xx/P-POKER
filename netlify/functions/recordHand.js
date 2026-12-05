// recordHand — records one ba cây hand: every non-chuong player's result
// against the chuong at the hand's bet; a 10-point win pays 2x the
// stealer's bet, and the seat moves to the 'Thắng x2 làm chương' player —
// or to a lone win10 player automatically. When chuong_win10 is set, the
// chuong themself got 10 points: losers pay 2x the bet and the seat stays.
// Requires an active session. Room-scoped. Ported from actions.ts recordHand.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  recordHandRequest,
  requireActiveSession,
  validateBaCayHand,
  fail,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = recordHandRequest.parse(args);
  const db = getDb();
  const parts = await requireActiveSession(
    db,
    parsed.session_id,
    parsed.room_code,
  );
  const chuongId = parts.session.chuongPlayerId;
  if (!chuongId) {
    fail("Chưa chọn chương. Chọn ai cầm chương trước đã.");
  }
  const roster = new Map(parts.players.map((p) => [p.id, p]));
  if (!roster.has(chuongId)) {
    fail("Chương không thuộc ván này — chọn lại chương.");
  }
  const chuongWin10 = parsed.chuong_win10 === true;
  const validated = validateBaCayHand({
    roster,
    chuongId,
    bet: parsed.bet,
    stealBetArg: parsed.steal_bet,
    chuongWin10,
    results: parsed.results,
  });
  const seen = new Set(parsed.results.map((r) => r.player_id));
  const resultsObj = {};
  for (const r of parsed.results) {
    resultsObj[String(r.player_id)] = r.result;
  }
  const participantIds = [
    chuongId,
    ...parts.players
      .map((p) => p.id)
      .filter((id) => id !== chuongId && seen.has(id)),
  ];
  const inserted = await db.execute({
    sql: "INSERT INTO hands (session_id, kind, winner_id, pot, participant_ids, chuong_id, bet, steal_bet, chuong_win10, results_json, created_at) VALUES (?, 'hand', ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
    args: [
      parsed.session_id,
      chuongId,
      validated.gross,
      JSON.stringify(participantIds),
      chuongId,
      parsed.bet,
      validated.stealBet,
      chuongWin10 ? 1 : 0,
      JSON.stringify(resultsObj),
      Date.now(),
    ],
  });
  const row = inserted.rows[0];
  if (!row) fail("Không ghi được ván.");
  // Cướp chương: the stealer holds the seat from the next hand.
  if (validated.stealPlayerId !== null) {
    await db.execute({
      sql: "UPDATE sessions SET chuong_player_id = ? WHERE id = ?",
      args: [validated.stealPlayerId, parsed.session_id],
    });
  }
  return { hand_id: row.id };
});
