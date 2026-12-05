# netlify/functions/ — P-POKER Netlify Functions

13 functions (ESM `.js`), ported verbatim from `extracted/actions.ts` (v23)
— same helpers, same zod schemas, same Vietnamese error strings — with
only the room-code addition (ROOM-CODE-PLAN.md). Shared logic lives in
`netlify/shared/logic.js`; HTTP plumbing in `netlify/shared/http.js`
(`withJson`), DB access in `netlify/shared/db.js` (`getDb`).

| Function | Request | Response |
|---|---|---|
| `listSessions` | `{room_code}` | `{sessions: [sessionSummary...]}` — that room only |
| `getSession` | `{session_id, room_code}` | `{session: sessionDetail}` |
| `createSession` | `{name, base_bet, player_names, player_avatar_ids?, chuong_index?}` | `{session_id, room_code}` — code generated server-side |
| `addPlayer` | `{session_id, room_code, name, avatar_id?}` | `{player_id}` |
| `setPlayerAvatar` | `{session_id, room_code, player_id, avatar_id}` | `{ok: true}` |
| `setChuong` | `{session_id, room_code, player_id}` | `{ok: true}` |
| `recordHand` | `{session_id, room_code, bet, chuong_win10?, results[], steal_bet?}` | `{hand_id}` |
| `updateHand` | `{session_id, room_code, hand_id, bet, chuong_win10?, results[], steal_bet?}` | `{ok: true, chain_warning}` |
| `adjustBalance` | `{session_id, room_code, player_id, amount != 0, note?}` | `{hand_id}` |
| `deleteHand` | `{session_id, room_code, hand_id}` | `{ok: true}` |
| `setSessionStatus` | `{session_id, room_code, status: "active"\|"settled"}` | `{ok: true}` |
| `deleteSession` | `{session_id, room_code}` | `{ok: true}` |
| `joinRoom` | `{room_code}` | `{session: {id, name, base_bet, status, chuong_player_id, players[]}}` |

## Calling contract (for the client)

- POST JSON to `/.netlify/functions/<name>` with the args object as the body.
- **Success:** HTTP 200, body is exactly the action's response object above
  (no `ok` wrapper except on the actions whose original response has one).
- **Failure:** HTTP 400 with `{ok: false, error: "<message>"}`.
  - `error: "room_not_found"` — wrong room code (or unknown session id);
    never reveals whether the session exists.
  - `error: "invalid-args"` — zod schema validation failed.
  - Any other message is the original actions.ts Vietnamese business error
    (e.g. `"Ván đã chốt. Mở lại ván để sửa tiếp."`, `"Có nhiều người thắng
    10 điểm — chọn đúng một người là 'Thắng x2 làm chương'..."`) — display it.
  - HTTP 405 `method-not-allowed` (non-POST), 400 `invalid-json` (bad body),
    500 `internal-error` (genuine server fault, message hidden).
- Room codes: 6 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0/O, 1/I/L).
- `recordHand`/`addPlayer`/`adjustBalance`/`deleteHand` require an active
  session; `updateHand` and `setPlayerAvatar` also work on settled sessions.

## Local verification

- `node --check` on every function + shared file: OK.
- `TURSO_DATABASE_URL=file:/tmp/p-poker-stage2-test.db node scripts/db-setup.mjs`
  applies 0001–0006 cleanly.
- `node scripts/test-functions.mjs` runs the full local harness (127 checks,
  all passing): create/join, all hand result kinds, validation errors,
  updateHand + chain_warning, adjust, deleteHand seat-return, settled rules,
  room isolation, 10-player cap, HTTP plumbing.
