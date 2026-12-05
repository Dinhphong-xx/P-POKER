// updateHand — edits one recorded ba cây hand in place (bet, per-player
// results, chuong-10 flag, steal bet); balances, the chuong card and
// settlement re-derive from the new row. Works on settled sessions too
// (the session stays settled). When the edit changes who steals the
// chuong, later hands' chuong follow the new chain where they still
// followed the old one; a chain conflict is reported back as
// chain_warning. Room-scoped. Ported from actions.ts updateHand.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  updateHandRequest,
  loadSessionParts,
  validateBaCayHand,
  effectiveStealer,
  parseResults,
  repairChuongChain,
  fail,
  ROOM_NOT_FOUND,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = updateHandRequest.parse(args);
  const db = getDb();
  // Deliberately NOT requireActiveSession: a hand recorded wrong in
  // an already-settled session must still be fixable in place; the
  // session keeps its settled status and its figures re-derive.
  const parts = await loadSessionParts(db, parsed.session_id, parsed.room_code);
  if (!parts) fail(ROOM_NOT_FOUND);
  const hand = parts.hands.find((h) => h.id === parsed.hand_id);
  if (!hand || hand.kind !== "hand") {
    fail("Không tìm thấy ván cần sửa.");
  }
  const oldResults = parseResults(hand.resultsJson);
  if (oldResults.size === 0) {
    fail("Ván này không có kết quả ba cây để sửa.");
  }
  const chuongId = hand.chuongId ?? hand.winnerId;
  const roster = new Map(parts.players.map((p) => [p.id, p]));
  if (!roster.has(chuongId)) {
    fail("Chương của ván này không còn trong bàn.");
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
  const oldStealer = effectiveStealer(oldResults);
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
  await db.execute({
    sql: "UPDATE hands SET pot = ?, participant_ids = ?, bet = ?, steal_bet = ?, chuong_win10 = ?, results_json = ? WHERE id = ?",
    args: [
      validated.gross,
      JSON.stringify(participantIds),
      parsed.bet,
      validated.stealBet,
      chuongWin10 ? 1 : 0,
      JSON.stringify(resultsObj),
      hand.id,
    ],
  });
  let chainWarning = null;
  if (validated.stealPlayerId !== oldStealer) {
    chainWarning = await repairChuongChain(
      db,
      parts,
      hand.id,
      chuongId,
      oldStealer,
      validated.stealPlayerId,
    );
  }
  return { ok: true, chain_warning: chainWarning };
});
