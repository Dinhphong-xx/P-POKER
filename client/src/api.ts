// Standalone fetch client — replaces the artifact's Hatch SDK action proxy
// (`createActionClient<typeof Actions>()`, which POSTed {action, args} to
// `./actions`). Each method now POSTs its args as JSON to the matching
// Netlify Function at `/.netlify/functions/<name>` and returns the parsed
// JSON response.
//
// Request/response shapes are transcribed from the artifact's
// `server/src/actions.ts` (zod schemas: playerOut, handResultOut, handOut,
// sessionSummary, sessionDetail, okResponse, updateHandResponse, and each
// action's request/response) so client call sites and lib.ts's
// `ApiResponse<typeof api, ...>` derivations keep the exact types the
// artifact's typed RPC client gave them. The Netlify Functions (worker B)
// return the same shapes as the artifact's actions.
async function callFn<T>(name: string, args: unknown): Promise<T> {
  const res = await fetch(`/.netlify/functions/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args ?? {}),
  });
  if (!res.ok) throw new Error(`request failed: ${name} (${res.status})`);
  return (await res.json()) as T;
}

// ---------- shared output shapes (actions.ts) ----------

export type HandResultKind =
  | "lose"
  | "win"
  | "win10"
  | "win10steal"
  | "win3"
  | "lose3"
  | "draw";

export interface PlayerOut {
  id: number;
  name: string;
  avatar_id: number;
  balance: number;
}

export interface HandResultOut {
  player_id: number;
  player_name: string;
  result: HandResultKind;
  /** Signed delta for that player in this hand (đồng). */
  amount: number;
}

export interface HandOut {
  id: number;
  kind: "hand" | "adjust";
  winner_id: number;
  winner_name: string;
  pot: number;
  participant_ids: number[];
  participant_names: string[];
  note: string | null;
  created_at: string;
  /** Ba cây detail (null/empty for adjust rows and legacy poker rows). */
  chuong_id: number | null;
  chuong_name: string | null;
  /** True when the chuong themself got 10 points in this hand. */
  chuong_win10: boolean;
  bet: number | null;
  steal_bet: number | null;
  steal_player_id: number | null;
  results: HandResultOut[];
  /** The chuong's signed delta in this hand. */
  chuong_delta: number;
}

export interface SessionSummary {
  id: number;
  name: string;
  base_bet: number;
  status: "active" | "settled";
  created_at: string;
  player_count: number;
  total_pot: number;
  hand_count: number;
  biggest_winner_name: string | null;
  biggest_winner_amount: number;
  chuong_player_id: number | null;
  chuong_player_name: string | null;
  /** 6-character room code (public link ?room=XXXXXX). */
  room_code: string;
}

export interface SessionDetail extends SessionSummary {
  players: PlayerOut[];
  hands: HandOut[];
}

// ---------- per-action request/response shapes ----------

export interface ListSessionsRequest {
  [key: string]: never;
}
export interface ListSessionsResponse {
  sessions: SessionSummary[];
}

export interface GetSessionRequest {
  session_id: number;
  /** 6-character room code of the room this session belongs to. */
  room_code: string;
}
export interface GetSessionResponse {
  session: SessionDetail | null;
}

export interface JoinRoomRequest {
  /** 6-character room code. */
  room_code: string;
}
export interface JoinRoomResponse {
  session: SessionDetail | null;
}

export interface CreateSessionRequest {
  name: string;
  base_bet: number;
  player_names: string[];
  /** Parallel to player_names; omitted entries default to avatar 1. */
  player_avatar_ids?: number[];
  /** Index into player_names of the first chuong; defaults to 0. */
  chuong_index?: number;
}
export interface CreateSessionResponse {
  session_id: number;
  /** 6-character room code for the new room. */
  room_code: string;
}

export interface AddPlayerRequest {
  session_id: number;
  /** 6-character room code of the room this session belongs to. */
  room_code: string;
  name: string;
  avatar_id?: number;
}
export interface AddPlayerResponse {
  player_id: number;
}

export interface SetPlayerAvatarRequest {
  session_id: number;
  /** 6-character room code of the room this session belongs to. */
  room_code: string;
  player_id: number;
  avatar_id: number;
}
export interface SetChuongRequest {
  session_id: number;
  /** 6-character room code of the room this session belongs to. */
  room_code: string;
  player_id: number;
}
export interface OkResponse {
  ok: true;
}

export interface HandResultInput {
  player_id: number;
  result: HandResultKind;
}

export interface RecordHandRequest {
  session_id: number;
  /** 6-character room code of the room this session belongs to. */
  room_code: string;
  /** The hand's bet; only the chuong may set a different one, for this hand only. */
  bet: number;
  /** True when the chuong themself got 10 points this hand. */
  chuong_win10?: boolean;
  results: HandResultInput[];
  /** The stealer's own bet when a 10-point win happened; defaults to bet. */
  steal_bet?: number;
}
export interface RecordHandResponse {
  hand_id: number;
}

export interface UpdateHandRequest extends RecordHandRequest {
  hand_id: number;
}
export interface UpdateHandResponse {
  ok: true;
  /** Set when fixing the hand's stealer could not be propagated through
      every later hand's chuong chain; null when the chain is consistent. */
  chain_warning: string | null;
}

export interface AdjustBalanceRequest {
  session_id: number;
  /** 6-character room code of the room this session belongs to. */
  room_code: string;
  player_id: number;
  amount: number;
  note?: string;
}
export interface AdjustBalanceResponse {
  hand_id: number;
}

export interface DeleteHandRequest {
  session_id: number;
  /** 6-character room code of the room this session belongs to. */
  room_code: string;
  hand_id: number;
}

export interface SetSessionStatusRequest {
  session_id: number;
  /** 6-character room code of the room this session belongs to. */
  room_code: string;
  status: "active" | "settled";
}

export interface DeleteSessionRequest {
  session_id: number;
  /** 6-character room code of the room this session belongs to. */
  room_code: string;
}

export const api = {
  listSessions: (args: ListSessionsRequest) =>
    callFn<ListSessionsResponse>("listSessions", args),
  getSession: (args: GetSessionRequest) =>
    callFn<GetSessionResponse>("getSession", args),
  joinRoom: (args: JoinRoomRequest) =>
    callFn<JoinRoomResponse>("joinRoom", args),
  createSession: (args: CreateSessionRequest) =>
    callFn<CreateSessionResponse>("createSession", args),
  addPlayer: (args: AddPlayerRequest) =>
    callFn<AddPlayerResponse>("addPlayer", args),
  setPlayerAvatar: (args: SetPlayerAvatarRequest) =>
    callFn<OkResponse>("setPlayerAvatar", args),
  setChuong: (args: SetChuongRequest) =>
    callFn<OkResponse>("setChuong", args),
  recordHand: (args: RecordHandRequest) =>
    callFn<RecordHandResponse>("recordHand", args),
  updateHand: (args: UpdateHandRequest) =>
    callFn<UpdateHandResponse>("updateHand", args),
  adjustBalance: (args: AdjustBalanceRequest) =>
    callFn<AdjustBalanceResponse>("adjustBalance", args),
  deleteHand: (args: DeleteHandRequest) =>
    callFn<OkResponse>("deleteHand", args),
  setSessionStatus: (args: SetSessionStatusRequest) =>
    callFn<OkResponse>("setSessionStatus", args),
  deleteSession: (args: DeleteSessionRequest) =>
    callFn<OkResponse>("deleteSession", args),
};

// Type helpers mirroring the SDK's ApiRequest/ApiResponse re-exports that
// lib.ts imports from "./api" (e.g. ApiResponse<typeof api, "getSession">
// is the awaited return type of that method; ApiRequest<...> is its arg type).
export type ApiResponse<_TApi, TAction extends keyof typeof api> = Awaited<
  ReturnType<(typeof api)[TAction]>
>;
export type ApiRequest<_TApi, TAction extends keyof typeof api> = Parameters<
  (typeof api)[TAction]
>[0];
