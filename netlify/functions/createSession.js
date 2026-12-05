// createSession — creates a new ba cây session with 2-10 players, a locked
// base bet and the first chuong. The room code is generated server-side
// (6 chars, ROOM-CODE-PLAN.md §2); on a UNIQUE collision it retries with
// a fresh code up to 5 times. Returns {session_id, room_code}.
// Ported from actions.ts createSession.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  createSessionRequest,
  generateRoomCode,
  isUniqueRoomCodeError,
  fail,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = createSessionRequest.parse(args);
  const db = getDb();
  let sessionId = null;
  let roomCode = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    roomCode = generateRoomCode();
    try {
      const inserted = await db.execute({
        sql: "INSERT INTO sessions (name, base_bet, status, room_code, created_at) VALUES (?, ?, 'active', ?, ?) RETURNING id",
        args: [parsed.name, parsed.base_bet, roomCode, Date.now()],
      });
      const row = inserted.rows[0];
      if (!row) fail("Không tạo được ván mới.");
      sessionId = row.id;
      break;
    } catch (err) {
      if (isUniqueRoomCodeError(err) && attempt < 4) continue;
      throw err;
    }
  }
  if (sessionId === null || roomCode === null) {
    fail("Không tạo được mã phòng, thử lại sau.");
  }
  const playerIds = [];
  for (const [index, name] of parsed.player_names.entries()) {
    const p = await db.execute({
      sql: "INSERT INTO players (session_id, name, avatar_id, sort_order) VALUES (?, ?, ?, ?) RETURNING id",
      args: [
        sessionId,
        name,
        parsed.player_avatar_ids?.[index] ?? 1,
        index,
      ],
    });
    const prow = p.rows[0];
    if (!prow) fail("Không thêm được người chơi.");
    playerIds.push(prow.id);
  }
  const chuongIndex = Math.min(
    parsed.chuong_index ?? 0,
    playerIds.length - 1,
  );
  const chuongId = playerIds[chuongIndex];
  if (chuongId) {
    await db.execute({
      sql: "UPDATE sessions SET chuong_player_id = ? WHERE id = ?",
      args: [chuongId, sessionId],
    });
  }
  return { session_id: sessionId, room_code: roomCode };
});
