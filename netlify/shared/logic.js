// Shared logic for the P-POKER Netlify Functions.
// Ported VERBATIM from extracted/actions.ts (v23, 1067 lines) — same
// helpers, same zod schemas, same Vietnamese error strings — with only
// two mechanical translations:
//   1. drizzle-orm calls -> raw @libsql/client SQL (no drizzle in the
//      function bundle; the bundle stays small for the 10s limit).
//   2. Every session lookup is scoped by room_code:
//      WHERE sessions.id = ? AND sessions.room_code = ?
//      A miss (wrong id OR wrong room) throws room_not_found — the
//      caller never learns whether the session exists.
// Business errors are thrown with fail() (a UserError): withJson turns
// them into HTTP 400 {ok:false, error:"<same Vietnamese message>"} so
// the client can display them (App.tsx onError -> setActionError).
// Genuine internal errors still become 500 internal-error.
import { z } from "zod";
import { randomInt } from "node:crypto";
import { UserError } from "./http.js";

export function fail(message) {
  throw new UserError(message);
}

export const ROOM_NOT_FOUND = "room_not_found";

// ---------- room codes (ROOM-CODE-PLAN.md §2) ----------

// 31 chars: no 0/O, no 1/I/L (easy to misread).
export const ROOM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateRoomCode() {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += ROOM_ALPHABET[randomInt(ROOM_ALPHABET.length)];
  }
  return code;
}

export const roomCode = z.string().length(6);

// ---------- shared shapes (verbatim from actions.ts) ----------

const playerOut = z.object({
  id: z.number(),
  name: z.string(),
  avatar_id: z.number(),
  balance: z.number(),
});

/** Avatar ids run 1..100 in the locked avatar set; 1 (Iron Man) is default. */
const avatarId = z.number().int().min(1).max(100);

const handResultKind = z.enum([
  "lose",
  "win",
  "win10",
  "win10steal",
  "win3",
  "lose3",
  "draw",
]);

const handResultOut = z.object({
  player_id: z.number(),
  player_name: z.string(),
  result: handResultKind,
  // Signed delta for that player in this hand (đồng).
  amount: z.number(),
});

const handOut = z.object({
  id: z.number(),
  kind: z.enum(["hand", "adjust"]),
  winner_id: z.number(),
  winner_name: z.string(),
  pot: z.number(),
  participant_ids: z.array(z.number()),
  participant_names: z.array(z.string()),
  note: z.string().nullable(),
  created_at: z.string(),
  // Ba cây detail (null/empty for adjust rows and legacy poker rows).
  chuong_id: z.number().nullable(),
  chuong_name: z.string().nullable(),
  // True when the chuong themself got 10 points in this hand (losers
  // paid 2x; the seat did not move).
  chuong_win10: z.boolean(),
  bet: z.number().nullable(),
  steal_bet: z.number().nullable(),
  steal_player_id: z.number().nullable(),
  results: z.array(handResultOut),
  // The chuong's signed delta in this hand.
  chuong_delta: z.number(),
});

const sessionSummary = z.object({
  id: z.number(),
  name: z.string(),
  base_bet: z.number(),
  status: z.enum(["active", "settled"]),
  created_at: z.string(),
  player_count: z.number(),
  total_pot: z.number(),
  hand_count: z.number(),
  biggest_winner_name: z.string().nullable(),
  biggest_winner_amount: z.number(),
  chuong_player_id: z.number().nullable(),
  chuong_player_name: z.string().nullable(),
  room_code: z.string(),
});

const sessionDetail = sessionSummary.extend({
  players: z.array(playerOut),
  hands: z.array(handOut),
});

export const okResponse = z.object({ ok: z.literal(true) });

export const updateHandResponse = z.object({
  ok: z.literal(true),
  // Set when fixing the hand's stealer could not be propagated through
  // every later hand's chuong chain; null when the chain is consistent.
  chain_warning: z.string().nullable(),
});

// ---------- per-action request schemas (verbatim + room_code) ----------

export const listSessionsRequest = z.object({ room_code: roomCode });

export const getSessionRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
});

export const createSessionRequest = z.object({
  name: z.string().trim().min(1).max(80),
  base_bet: z.number().int().min(100).max(100_000_000),
  player_names: z
    .array(z.string().trim().min(1).max(40))
    .min(2)
    .max(10),
  // Parallel to player_names; omitted entries default to avatar 1.
  player_avatar_ids: z.array(avatarId).max(10).optional(),
  // Index into player_names of the first chuong; defaults to 0.
  chuong_index: z.number().int().min(0).max(9).optional(),
});

export const addPlayerRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
  name: z.string().trim().min(1).max(40),
  avatar_id: avatarId.optional(),
});

export const setPlayerAvatarRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
  player_id: z.number().int().positive(),
  avatar_id: avatarId,
});

export const setChuongRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
  player_id: z.number().int().positive(),
});

const handResultsInput = z
  .array(
    z.object({
      player_id: z.number().int().positive(),
      result: handResultKind,
    }),
  )
  .min(1)
  .max(9);

export const recordHandRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
  // The hand's bet: defaults to the session base bet in the UI; only
  // the chuong may set a different one, for this hand only.
  bet: z.number().int().min(100).max(1_000_000_000),
  // True when the chuong themself got 10 points this hand: every
  // "lose" result pays 2x the bet; the chuong seat does not move.
  chuong_win10: z.boolean().optional(),
  results: handResultsInput,
  // The stealer's own bet when a 10-point win happened; defaults to bet.
  steal_bet: z.number().int().min(100).max(1_000_000_000).optional(),
});

export const updateHandRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
  hand_id: z.number().int().positive(),
  bet: z.number().int().min(100).max(1_000_000_000),
  chuong_win10: z.boolean().optional(),
  results: handResultsInput,
  steal_bet: z.number().int().min(100).max(1_000_000_000).optional(),
});

export const adjustBalanceRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
  player_id: z.number().int().positive(),
  amount: z
    .number()
    .int()
    .min(-1_000_000_000)
    .max(1_000_000_000)
    .refine((v) => v !== 0, { message: "Số tiền chỉnh phải khác 0." }),
  note: z.string().trim().max(200).optional(),
});

export const deleteHandRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
  hand_id: z.number().int().positive(),
});

export const setSessionStatusRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
  status: z.enum(["active", "settled"]),
});

export const deleteSessionRequest = z.object({
  session_id: z.number().int().positive(),
  room_code: roomCode,
});

export const joinRoomRequest = z.object({ room_code: roomCode });

// joinRoom response shape (ROOM-CODE-PLAN.md §2): the session's public
// fields plus its players with avatars (playerOut shape, balances
// derived like everywhere else). No hands, no totals.
export const joinRoomResponse = z.object({
  session: z.object({
    id: z.number(),
    name: z.string(),
    base_bet: z.number(),
    status: z.enum(["active", "settled"]),
    chuong_player_id: z.number().nullable(),
    room_code: z.string(),
    players: z.array(playerOut),
  }),
});

// ---------- helpers (verbatim from actions.ts) ----------

function parseParticipants(raw) {
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value)) {
      return value.filter((v) => typeof v === "number");
    }
  } catch {
    // fall through
  }
  return [];
}

const RESULT_KINDS = [
  "lose",
  "win",
  "win10",
  "win10steal",
  "win3",
  "lose3",
  "draw",
];

/** Parses the stored results JSON into a player-id -> result map. */
export function parseResults(raw) {
  const out = new Map();
  try {
    const value = JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [key, v] of Object.entries(value)) {
        const id = Number(key);
        if (Number.isInteger(id) && typeof v === "string" && RESULT_KINDS.includes(v)) {
          out.set(id, v);
        }
      }
    }
  } catch {
    // fall through: no ba cây results
  }
  return out;
}

/**
 * Signed delta for one non-chuong player in a ba cây hand.
 * win10 pays 2x the stealer's own bet (stealBet), everything else uses
 * the hand's bet. When the chuong themself got 10 points (chuongWin10),
 * a loss costs 2x the bet instead of 1x; wins against the chuong are
 * unaffected (a win3 still beats the chuong's 10 at 3x).
 */
function resultAmount(result, bet, stealBet, chuongWin10 = false) {
  switch (result) {
    case "lose":
      return chuongWin10 ? -2 * bet : -bet;
    case "win":
      return bet;
    case "win10":
      return 2 * stealBet;
    case "win10steal":
      return 2 * stealBet;
    case "win3":
      return 3 * bet;
    case "lose3":
      // The chuong has a straight flush / three of a kind: this player
      // pays 3x the bet. Picked per player; never combines with a win10
      // steal or with the chuong's own 10-point hand (both rejected in
      // recordHand — the chuong's cards are one thing or the other).
      return -3 * bet;
    case "draw":
      return 0;
  }
}

/**
 * Who actually takes the chuong seat after a hand with these results:
 * the win10steal player when one is marked; otherwise a LONE win10
 * player steals automatically (the original rule); otherwise nobody
 * (no ten-point winner, or several win10 with the seat decided by a
 * win10steal pick — already covered by the first case).
 */
export function effectiveStealer(results) {
  let stealPickId = null;
  const tenWinnerIds = [];
  for (const [pid, r] of results) {
    if (r === "win10steal") stealPickId = pid;
    else if (r === "win10") tenWinnerIds.push(pid);
  }
  if (stealPickId !== null) return stealPickId;
  return tenWinnerIds.length === 1 ? (tenWinnerIds[0] ?? null) : null;
}

/**
 * Shared rule check for recordHand and updateHand: roster membership,
 * one result per player, the win10 / win10steal seat rules, and the
 * chuong-10 / lose3 contradictions. Throws the user-facing message.
 */
export function validateBaCayHand(input) {
  const seen = new Set();
  let stealPickId = null;
  const tenWinnerIds = [];
  let hasLose3 = false;
  for (const r of input.results) {
    if (r.player_id === input.chuongId) {
      fail("Chương không tự đấu với chính mình.");
    }
    if (!input.roster.has(r.player_id)) {
      fail("Có người chơi không thuộc ván này.");
    }
    if (seen.has(r.player_id)) {
      fail("Mỗi người chỉ có một kết quả trong ván.");
    }
    seen.add(r.player_id);
    if (r.result === "win10steal") {
      if (stealPickId !== null) {
        fail("Một ván chỉ có một người 'Thắng x2 làm chương'.");
      }
      stealPickId = r.player_id;
      tenWinnerIds.push(r.player_id);
    } else if (r.result === "win10") {
      tenWinnerIds.push(r.player_id);
    }
    if (r.result === "lose3") hasLose3 = true;
  }
  // Several 10-point winners: exactly one must be marked as the higher
  // 10 who takes the seat — a plain tie of win10 picks is not enough.
  if (tenWinnerIds.length >= 2 && stealPickId === null) {
    fail(
      "Có nhiều người thắng 10 điểm — chọn đúng một người là 'Thắng x2 làm chương' (người có 10 điểm cao hơn).",
    );
  }
  if (input.chuongWin10 && tenWinnerIds.length > 0) {
    fail(
      "Ván này chương đã được 10 điểm thì không ai thắng x2 được nữa.",
    );
  }
  // A lose3 means the chuong holds a straight flush / three of a
  // kind — the chuong's cards cannot also be a 10-point hand, and
  // nobody can win x2 against a sảnh chương either.
  if (hasLose3 && input.chuongWin10) {
    fail(
      "Chương có sảnh đồng chất / ba con thì không phải ván chương 10 điểm — tắt công tắc chương 10 điểm.",
    );
  }
  if (hasLose3 && tenWinnerIds.length > 0) {
    fail(
      "Chương có sảnh đồng chất / ba con thì không ai thắng x2 được trong ván này.",
    );
  }
  const stealPlayerId =
    stealPickId ??
    (tenWinnerIds.length === 1 ? (tenWinnerIds[0] ?? null) : null);
  const stealBet =
    tenWinnerIds.length > 0 ? (input.stealBetArg ?? input.bet) : null;
  let gross = 0;
  for (const r of input.results) {
    gross += Math.abs(
      resultAmount(
        r.result,
        input.bet,
        stealBet ?? input.bet,
        input.chuongWin10,
      ),
    );
  }
  return { stealPlayerId, tenWinnerIds, stealBet, gross };
}

/**
 * Per-player deltas of one hand row.
 * - adjust rows: the signed amount lands on the adjusted player.
 * - ba cây rows (results present): each non-chuong player settles against
 *   the chuong; the chuong takes the exact opposite of the sum.
 * - legacy poker rows (no results stored): the old v1 rule — winner took
 *   the pot, the loss split equally — kept so pre-switch history still
 *   balances exactly as it did when it was recorded.
 */
export function handDeltas(hand) {
  const deltas = new Map();
  if (hand.kind === "adjust") {
    deltas.set(hand.winnerId, hand.pot);
    return deltas;
  }
  const results = parseResults(hand.resultsJson);
  const chuongId = hand.chuongId ?? hand.winnerId;
  if (results.size > 0) {
    const bet = hand.bet ?? hand.pot;
    const stealBet = hand.stealBet ?? bet;
    const chuongWin10 = hand.chuongWin10 === 1;
    let othersTotal = 0;
    for (const [playerId, result] of results) {
      const amount = resultAmount(result, bet, stealBet, chuongWin10);
      deltas.set(playerId, (deltas.get(playerId) ?? 0) + amount);
      othersTotal += amount;
    }
    deltas.set(chuongId, (deltas.get(chuongId) ?? 0) - othersTotal);
    return deltas;
  }
  const participants = parseParticipants(hand.participantIds);
  const losers = participants.filter((id) => id !== hand.winnerId);
  deltas.set(hand.winnerId, (deltas.get(hand.winnerId) ?? 0) + hand.pot);
  if (losers.length > 0) {
    const share = hand.pot / losers.length;
    for (const id of losers) {
      deltas.set(id, (deltas.get(id) ?? 0) - share);
    }
  }
  return deltas;
}

/** Gross money moved in one hand (one side counted once), for totals. */
function handGross(hand) {
  if (hand.kind !== "hand") return 0;
  const results = parseResults(hand.resultsJson);
  if (results.size > 0) {
    const bet = hand.bet ?? hand.pot;
    const stealBet = hand.stealBet ?? bet;
    const chuongWin10 = hand.chuongWin10 === 1;
    let gross = 0;
    for (const result of results.values()) {
      gross += Math.abs(resultAmount(result, bet, stealBet, chuongWin10));
    }
    return gross;
  }
  return hand.pot;
}

export function balancesOf(players, hands) {
  const balances = new Map(players.map((p) => [p.id, 0]));
  for (const hand of hands) {
    for (const [playerId, delta] of handDeltas(hand)) {
      balances.set(playerId, (balances.get(playerId) ?? 0) + delta);
    }
  }
  return balances;
}

function toSummary(session, players, hands) {
  const balances = balancesOf(players, hands);
  let biggestName = null;
  let biggestAmount = 0;
  for (const p of players) {
    const b = balances.get(p.id) ?? 0;
    if (b > biggestAmount) {
      biggestAmount = b;
      biggestName = p.name;
    }
  }
  const realHands = hands.filter((h) => h.kind === "hand");
  const chuongPlayer = session.chuongPlayerId
    ? (players.find((p) => p.id === session.chuongPlayerId) ?? null)
    : null;
  return {
    id: session.id,
    name: session.name,
    base_bet: session.baseBet,
    status: session.status,
    created_at: session.createdAt.toISOString(),
    player_count: players.length,
    total_pot: realHands.reduce((sum, h) => sum + handGross(h), 0),
    hand_count: realHands.length,
    biggest_winner_name: biggestName,
    biggest_winner_amount: biggestAmount,
    chuong_player_id: chuongPlayer?.id ?? null,
    chuong_player_name: chuongPlayer?.name ?? null,
    room_code: session.roomCode,
  };
}

/** Full sessionDetail shape (summary + players with balances + hands). */
export function sessionToSummary(parts) {
  return toSummary(parts.session, parts.players, parts.hands);
}

export function sessionToDetail(parts) {
  const { session, players, hands } = parts;
  const balances = balancesOf(players, hands);
  const nameOf = new Map(players.map((p) => [p.id, p.name]));
  const summary = toSummary(session, players, hands);
  return {
    ...summary,
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar_id: p.avatarId,
      balance: balances.get(p.id) ?? 0,
    })),
    hands: hands.map((h) => {
      const ids = parseParticipants(h.participantIds);
      const results = parseResults(h.resultsJson);
      const chuongId = h.kind === "hand" ? (h.chuongId ?? null) : null;
      const bet = h.bet ?? null;
      const stealBet = h.stealBet ?? null;
      const stealPlayerId =
        h.kind === "hand" ? effectiveStealer(results) : null;
      const chuongWin10 = h.chuongWin10 === 1;
      const resultRows = [];
      let othersTotal = 0;
      if (bet !== null) {
        for (const [pid, r] of results) {
          const amount = resultAmount(
            r,
            bet,
            stealBet ?? bet,
            chuongWin10,
          );
          othersTotal += amount;
          resultRows.push({
            player_id: pid,
            player_name: nameOf.get(pid) ?? "?",
            result: r,
            amount,
          });
        }
        resultRows.sort(
          (a, b) =>
            ids.indexOf(a.player_id) - ids.indexOf(b.player_id),
        );
      }
      return {
        id: h.id,
        kind: h.kind,
        winner_id: h.winnerId,
        winner_name: nameOf.get(h.winnerId) ?? "?",
        pot: h.pot,
        participant_ids: ids,
        participant_names: ids.map((id) => nameOf.get(id) ?? "?"),
        note: h.note,
        created_at: h.createdAt.toISOString(),
        chuong_id: chuongId,
        chuong_name:
          chuongId !== null ? (nameOf.get(chuongId) ?? null) : null,
        chuong_win10: h.kind === "hand" && chuongWin10,
        bet,
        steal_bet: stealBet,
        steal_player_id: stealPlayerId,
        results: resultRows,
        chuong_delta: results.size > 0 ? -othersTotal : 0,
      };
    }),
  };
}

export { sessionSummary, sessionDetail };

// ---------- DB layer (drizzle -> raw @libsql/client SQL) ----------
// Rows are mapped to the same camelCase shape drizzle's $inferSelect
// produced, so every helper above works unchanged. created_at is stored
// as integer ms; it is rehydrated to a Date here, exactly as drizzle's
// timestamp_ms mode did.

// Map a raw libsql row to the drizzle-shaped session object.
function mapSessionRow(r) {
  return {
    id: r.id,
    name: r.name,
    baseBet: r.base_bet,
    status: r.status,
    chuongPlayerId: r.chuong_player_id,
    createdAt: new Date(r.created_at),
    roomCode: r.room_code,
  };
}

function mapPlayerRow(r) {
  return {
    id: r.id,
    sessionId: r.session_id,
    name: r.name,
    avatarId: r.avatar_id,
    sortOrder: r.sort_order,
  };
}

function mapHandRow(r) {
  return {
    id: r.id,
    sessionId: r.session_id,
    kind: r.kind,
    winnerId: r.winner_id,
    pot: r.pot,
    participantIds: r.participant_ids,
    note: r.note,
    createdAt: new Date(r.created_at),
    chuongId: r.chuong_id,
    bet: r.bet,
    stealBet: r.steal_bet,
    chuongWin10: r.chuong_win10,
    resultsJson: r.results_json,
  };
}

/**
 * Loads a session + its players (sort order) + hands (newest first),
 * scoped to one room. Returns null when the id/room pair matches no
 * session — callers turn that into room_not_found (never "session does
 * not exist", so a wrong code reveals nothing).
 */
export async function loadSessionParts(db, sessionId, roomCode) {
  const sessionRes = await db.execute({
    sql: "SELECT id, name, base_bet, status, chuong_player_id, created_at, room_code FROM sessions WHERE id = ? AND room_code = ? LIMIT 1",
    args: [sessionId, roomCode],
  });
  const sRow = sessionRes.rows[0];
  if (!sRow) return null;
  const session = mapSessionRow(sRow);
  const playersRes = await db.execute({
    sql: "SELECT id, session_id, name, avatar_id, sort_order FROM players WHERE session_id = ? ORDER BY sort_order ASC, id ASC",
    args: [sessionId],
  });
  const players = playersRes.rows.map(mapPlayerRow);
  const handsRes = await db.execute({
    sql: "SELECT id, session_id, kind, winner_id, pot, participant_ids, note, created_at, chuong_id, bet, steal_bet, chuong_win10, results_json FROM hands WHERE session_id = ? ORDER BY id DESC",
    args: [sessionId],
  });
  const hands = handsRes.rows.map(mapHandRow);
  return { session, players, hands };
}

/** Same as loadSessionParts but keyed by room code alone (joinRoom). */
export async function loadSessionByRoom(db, roomCodeValue) {
  const sessionRes = await db.execute({
    sql: "SELECT id, name, base_bet, status, chuong_player_id, created_at, room_code FROM sessions WHERE room_code = ? LIMIT 1",
    args: [roomCodeValue],
  });
  const sRow = sessionRes.rows[0];
  if (!sRow) return null;
  return loadSessionParts(db, sRow.id, roomCodeValue);
}

export async function requireActiveSession(db, sessionId, roomCodeValue) {
  const parts = await loadSessionParts(db, sessionId, roomCodeValue);
  if (!parts) fail(ROOM_NOT_FOUND);
  if (parts.session.status !== "active") {
    fail("Ván đã chốt. Mở lại ván để sửa tiếp.");
  }
  return parts;
}

/** True when a libsql error is the UNIQUE violation on room_code. */
export function isUniqueRoomCodeError(err) {
  const msg = err && typeof err.message === "string" ? err.message : "";
  return (
    msg.includes("UNIQUE constraint failed") && msg.includes("room_code")
  );
}

/**
 * After an edited hand changes who steals the chuong seat, walk the
 * later hands (oldest first) and move each hand's chuong along the NEW
 * chain — but only where that hand's chuong still matches the OLD
 * chain's seat, i.e. it got there by following the previous steal. A
 * hand whose chuong matches neither chain was set by hand in between:
 * propagation stops there and everything after it stays as recorded.
 * A hand whose results already contain the new chuong as a challenger
 * cannot be reassigned (a player cannot đấu with themself): propagation
 * stops and a warning text is returned for the UI. When propagation
 * reaches the newest hand, the session's seat follows the new chain —
 * unless it was changed by hand after the fact, which also wins.
 */
export async function repairChuongChain(
  db,
  parts,
  editedHandId,
  editedChuongId,
  oldStealer,
  newStealer,
) {
  const nameOf = new Map(parts.players.map((p) => [p.id, p.name]));
  const asc = [...parts.hands].sort((a, b) => a.id - b.id);
  const startIdx = asc.findIndex((h) => h.id === editedHandId);
  if (startIdx < 0) return null;
  const realAsc = asc.filter((h) => h.kind === "hand");
  let oldSeat = oldStealer ?? editedChuongId;
  let newSeat = newStealer ?? editedChuongId;
  let warning = null;
  let reachedEnd = true;
  for (let i = startIdx + 1; i < asc.length; i += 1) {
    const h = asc[i];
    if (!h || h.kind !== "hand") continue;
    const hChuong = h.chuongId ?? h.winnerId;
    const hResults = parseResults(h.resultsJson);
    const hStealer = effectiveStealer(hResults);
    if (hChuong === newSeat) {
      // Already on the new chain (the two chains converge here).
      oldSeat = hStealer ?? hChuong;
      newSeat = hStealer ?? hChuong;
      continue;
    }
    if (hChuong !== oldSeat) {
      // Set by hand between the two hands — respect it and stop.
      reachedEnd = false;
      break;
    }
    if (hResults.has(newSeat)) {
      const handNo = realAsc.findIndex((x) => x.id === h.id) + 1;
      warning = `Ván ${handNo} sau đó không tự đổi chương được: ${nameOf.get(newSeat) ?? "người cướp chương mới"} đã có kết quả đấu chương trong ván đó. Kiểm tra lại chương của các ván sau nhé.`;
      reachedEnd = false;
      break;
    }
    const holderIds = parseParticipants(h.participantIds).filter(
      (id) => id !== hChuong && id !== newSeat,
    );
    await db.execute({
      sql: "UPDATE hands SET chuong_id = ?, winner_id = ?, participant_ids = ? WHERE id = ?",
      args: [newSeat, newSeat, JSON.stringify([newSeat, ...holderIds]), h.id],
    });
    oldSeat = hStealer ?? hChuong;
    newSeat = hStealer ?? newSeat;
  }
  if (reachedEnd && parts.session.chuongPlayerId === oldSeat) {
    await db.execute({
      sql: "UPDATE sessions SET chuong_player_id = ? WHERE id = ?",
      args: [newSeat, parts.session.id],
    });
  }
  return warning;
}
