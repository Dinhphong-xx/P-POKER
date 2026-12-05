// getSession — loads one session with players, balances and hand history.
// Room-scoped: the session must belong to the given room_code, otherwise
// room_not_found. Ported from actions.ts getSession.
import { getDb } from "../shared/db.js";
import { withJson } from "../shared/http.js";
import {
  getSessionRequest,
  loadSessionParts,
  sessionToDetail,
  fail,
  ROOM_NOT_FOUND,
} from "../shared/logic.js";

export const handler = withJson(async (args) => {
  const parsed = getSessionRequest.parse(args);
  const db = getDb();
  const parts = await loadSessionParts(db, parsed.session_id, parsed.room_code);
  if (!parts) fail(ROOM_NOT_FOUND);
  return { session: sessionToDetail(parts) };
});
