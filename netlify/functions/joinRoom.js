// joinRoom — NEW action (ROOM-CODE-PLAN.md §2): enters a table by its
// 6-char room code. Returns the session's public fields plus its players
// with avatars (balances derived like everywhere else). No hands, no
// totals. A wrong code returns room_not_found — it never reveals whether
// a session with that id exists.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  joinRoomRequest,
  loadSessionByRoom,
  balancesOf,
  fail,
  ROOM_NOT_FOUND,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = joinRoomRequest.parse(args);
  const db = getDb();
  const parts = await loadSessionByRoom(db, parsed.room_code);
  if (!parts) fail(ROOM_NOT_FOUND);
  const { session, players, hands } = parts;
  const balances = balancesOf(players, hands);
  return {
    session: {
      id: session.id,
      name: session.name,
      base_bet: session.baseBet,
      status: session.status,
      chuong_player_id: session.chuongPlayerId,
      room_code: session.roomCode,
      players: players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar_id: p.avatarId,
        balance: balances.get(p.id) ?? 0,
      })),
    },
  };
});
