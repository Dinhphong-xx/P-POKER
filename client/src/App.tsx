import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
useMutation,
useQueries,
useQuery,
useQueryClient,
} from "@tanstack/react-query";
import { api } from "./api";
import { FIELDS } from "./lib/fields";
import { SafeAreaTopScrim } from "./lib/safe-area";
import {
buildSettlementMessage,
computeSettlement,
defaultSessionName,
formatDate,
formatDateTime,
formatMoney,
formatSigned,
formatTime,
parseVoiceTranscript,
type Hand,
type ParsedVoice,
type Player,
type SessionDetail,
} from "./lib";
import logoImg from "./assets/logo.png";
import sunburstImg from "./assets/sunburst.png";
import { FallingDecor } from "./falling-decor";
import { AVATARS, DEFAULT_AVATAR_ID, avatarById } from "./avatars";
import {
  armMusicOnFirstTouch,
  getCurrentTrack,
  isMusicEnabled,
  isShuffleEnabled,
  isSfxName,
  nextTrack,
  playError,
  playHandSavedSounds,
  playSelect,
  playSettle,
  playSfx,
  playTap,
  setMusicEnabled,
  setShuffleEnabled,
  subscribeCurrentTrack,
  subscribeMusicEnabled,
  subscribeShuffleEnabled,
  unlockAudio,
  type SfxName,
} from "./sounds";
import {
  adjustDraftKey,
  clearDraft,
  formatDraftTime,
  handDraftKey,
  handEditDraftKey,
  loadDraft,
  newSessionDraftKey,
  saveDraft,
  useBeforeUnloadWarning,
} from "./drafts";

// ---------- small shared pieces ----------

function ConfirmDialog(props: {
  message: string;
  confirmLabel: string;
  /** Sound for the confirm button: delete dialogs buzz "delete",
      the settle dialog buzzes "confirm" (the settle jingle itself
      plays when the settle succeeds). Defaults to "confirm". */
  confirmSfx?: SfxName;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-label="Xác nhận"
    >
      <div className="w-full max-w-sm rounded-3xl bg-[var(--surface)] p-5 shadow-2xl">
        <p className="text-base font-semibold text-[var(--text)]">
          {props.message}
        </p>
        <div className="mt-5 flex gap-3">
          <button
            type="button"
            data-sfx="close"
            onClick={props.onCancel}
            className="flex-1 rounded-2xl border-2 border-[var(--border)] px-4 py-3 text-base font-bold text-[var(--text)]"
          >
            Hủy
          </button>
          <button
            type="button"
            data-sfx={props.confirmSfx ?? "confirm"}
            onClick={props.onConfirm}
            className="flex-1 rounded-2xl bg-[var(--color-debt)] px-4 py-3 text-base font-bold text-white"
          >
            {props.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Bottom sheet wrapper used by the record-hand and adjust forms. */
function Sheet(props: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
            {props.title}
          </h2>
          <button
            type="button"
            data-sfx="close"
            onClick={props.onClose}
            aria-label="Đóng"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fff3da] text-xl font-black text-[var(--color-bark)]"
          >
            ✕
          </button>
        </div>
        {props.children}
      </div>
    </div>
  );
}

/**
 * Draft notice shown inside a form that autosaves to localStorage:
 * the restore line ("Đã khôi phục bản nháp lúc HH:MM") when the form
 * was reopened onto a saved draft, plus a "Xóa nháp" button whenever
 * the form holds unsaved (dirty) content the user may want to drop.
 */
function DraftNotice(props: {
  restoredAt: number | null;
  dirty: boolean;
  onDiscard: () => void;
}) {
  if (props.restoredAt === null && !props.dirty) return null;
  return (
    <div className="mb-4 flex items-center gap-2 rounded-2xl bg-[#fff3da] px-4 py-2.5">
      <p className="min-w-0 flex-1 text-xs font-semibold text-[var(--color-bark)]">
        {props.restoredAt !== null
          ? `📝 Đã khôi phục bản nháp lúc ${formatDraftTime(props.restoredAt)} — nội dung đang nhập dở được tự lưu trên máy này.`
          : "📝 Đang tự lưu nháp trên máy này — out nhầm rồi mở lại vẫn còn."}
      </p>
      {props.dirty ? (
        <button
          type="button"
          data-sfx="delete"
          onClick={props.onDiscard}
          aria-label="Xóa nháp, nhập lại từ đầu"
          className="shrink-0 rounded-full bg-[#ffe1e1] px-3 py-1.5 text-xs font-black text-[var(--color-debt)]"
        >
          Xóa nháp
        </button>
      ) : null}
    </div>
  );
}

/** Money input that keeps raw digits in state and displays grouped dots. */
function AmountInput(props: {
  label: string;
  digits: string;
  onDigits: (digits: string) => void;
  fieldProps?: Record<string, unknown>;
  autoFocus?: boolean;
}) {
  const display = props.digits
    ? Number(props.digits)
        .toString()
        .replace(/\B(?=(\d{3})+(?!\d))/g, ".")
    : "";
  return (
    <div>
      <label
        htmlFor={props.label}
        className="mb-1 block text-sm font-bold text-[var(--color-bark)]"
      >
        {props.label}
      </label>
      <div className="flex items-center gap-2 rounded-2xl border-2 border-[var(--border)] bg-white px-4 focus-within:border-[var(--color-flame)]">
        <input
          id={props.label}
          aria-label={props.label}
          {...props.fieldProps}
          type="text"
          inputMode="numeric"
          autoFocus={props.autoFocus}
          placeholder="0"
          value={display}
          onChange={(e) =>
            props.onDigits(e.target.value.replace(/\D/g, "").slice(0, 12))
          }
          className="w-full bg-transparent py-3 text-2xl font-extrabold text-[var(--text)] outline-none"
        />
        <span className="text-lg font-bold text-[var(--dim)]">đ</span>
      </div>
    </div>
  );
}

function BalanceText({ value, big }: { value: number; big?: boolean }) {
  const color =
    value > 0
      ? "text-[var(--color-won)]"
      : value < 0
        ? "text-[var(--color-debt)]"
        : "text-[var(--dim)]";
  return (
    <span
      className={`font-extrabold tabular-nums ${color} ${big ? "text-2xl" : "text-xl"}`}
    >
      {formatSigned(value)}
    </span>
  );
}

/** Round avatar image shown next to a player's name everywhere. */
function PlayerAvatar(props: { avatarId: number; size?: number }) {
  const avatar = avatarById(props.avatarId);
  const size = props.size ?? 40;
  return (
    <img
      src={avatar.src}
      alt={avatar.name}
      width={size}
      height={size}
      loading="lazy"
      className="shrink-0 rounded-full border-2 border-[var(--color-sun)] object-cover"
      style={{ width: size, height: size }}
    />
  );
}

/** Gold "Chương" badge shown next to the current chuong's name. */
function ChuongBadge() {
  return (
    <span className="shrink-0 rounded-full bg-[var(--color-sun)] px-2.5 py-0.5 text-xs font-black uppercase tracking-wide text-[var(--color-bark)] ring-2 ring-[var(--color-flame)]">
      👑 Chương
    </span>
  );
}

type HandResultKind =
  | "lose"
  | "win"
  | "win10"
  | "win10steal"
  | "win3"
  | "lose3"
  | "draw";

/**
 * UI pick kinds for the record form's two columns. "lose2" is not a
 * stored kind: it is the plain "lose" result while the "Chương được 10
 * điểm" toggle is on (every loser pays 2×), and the two stay in sync in
 * both directions — picking Thua x2 turns the toggle on, turning the
 * toggle off turns Thua x2 picks back into Thua.
 */
type ResultPick = HandResultKind | "lose2";

const WIN_OPTIONS: {
  kind: HandResultKind;
  label: string;
  hint: string;
}[] = [
  { kind: "win", label: "Thắng", hint: "chương trả 1×" },
  {
    kind: "win10",
    label: "Thắng x2",
    hint: "thắng 10 điểm — chương trả 2× · không cướp chương",
  },
  {
    kind: "win10steal",
    label: "Thắng x2 làm chương",
    hint: "thắng 10 điểm cao hơn — chương trả 2× · cướp chương",
  },
  {
    kind: "win3",
    label: "Thắng x3",
    hint: "sảnh đồng chất / ba con — chương trả 3×",
  },
];

const LOSE_OPTIONS: {
  pick: ResultPick;
  label: string;
  hint: string;
}[] = [
  { pick: "lose", label: "Thua", hint: "trả 1× cho chương" },
  {
    pick: "lose2",
    label: "Thua x2",
    hint: "chương được 10 điểm — trả 2× cho chương",
  },
  {
    pick: "lose3",
    label: "Thua x3",
    hint: "chương có sảnh đồng chất / ba con — trả 3× cho chương",
  },
];

const RESULT_HINTS: Record<HandResultKind, string> = {
  lose: "trả 1× cho chương",
  win: "chương trả 1×",
  win10: "thắng 10 điểm — chương trả 2× · không cướp chương",
  win10steal: "thắng 10 điểm cao hơn — chương trả 2× · cướp chương",
  win3: "sảnh đồng chất / ba con — chương trả 3×",
  lose3: "chương có sảnh đồng chất / ba con — trả 3× cho chương",
  draw: "hòa — không ai mất tiền",
};

function resultLabel(kind: HandResultKind): string {
  // "draw" is no longer offered in the record form (ba cây has no draw),
  // but hands recorded before still carry it and keep their label.
  if (kind === "draw") return "Hòa";
  if (kind === "lose3") return "Thua x3";
  return (
    [...WIN_OPTIONS, ...LOSE_OPTIONS].find(
      (o) => ("kind" in o ? o.kind : o.pick) === kind,
    )?.label ?? kind
  );
}

/**
 * Label for one stored result in context: a plain "lose" inside a
 * chuong-10 hand was paid at 2×, so it reads "Thua x2".
 */
function resultDisplayLabel(
  kind: HandResultKind,
  chuongWin10: boolean,
): string {
  if (kind === "lose" && chuongWin10) return "Thua x2";
  return resultLabel(kind);
}

/** Signed amount for one non-chuong player, mirroring the server rule. */
function resultAmountClient(
  kind: HandResultKind,
  bet: number,
  stealBet: number,
  chuongWin10 = false,
): number {
  switch (kind) {
    case "lose":
      // The chuong themself got 10 points: a loss costs 2x the bet.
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
      return -3 * bet;
    case "draw":
      return 0;
  }
}

/**
 * Avatar picker: scrollable grid of the 100 locked avatars. Tapping a cell
 * marks it (yellow/orange ring); "Chọn avatar này" confirms, ✕ cancels.
 */
function AvatarPickerSheet(props: {
  currentId: number;
  playerLabel: string;
  onPick: (avatarId: number) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(props.currentId);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-3xl bg-[var(--surface)] p-5 pb-safe shadow-2xl sm:rounded-3xl">
        <div className="mb-1 flex items-center justify-between gap-3">
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
            Chọn avatar
          </h2>
          <button
            type="button"
            data-sfx="close"
            onClick={props.onClose}
            aria-label="Đóng bảng chọn avatar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fff3da] text-xl font-black text-[var(--color-bark)]"
          >
            ✕
          </button>
        </div>
        <p className="mb-3 text-sm font-semibold text-[var(--dim)]">
          Avatar cho {props.playerLabel} — chạm để chọn, nhiều người chọn
          trùng nhau cũng được.
        </p>
        <div
          className="grid min-h-0 flex-1 grid-cols-4 gap-2 overflow-y-auto pr-1"
          role="listbox"
          aria-label="Danh sách 100 avatar"
        >
          {AVATARS.map((a) => {
            const isSelected = selected === a.id;
            return (
              <button
                key={a.id}
                type="button"
                data-sfx="select"
                role="option"
                aria-selected={isSelected}
                aria-label={`Chọn avatar ${a.name}`}
                onClick={() => setSelected(a.id)}
                className={`flex h-[6.25rem] flex-col items-center gap-1 rounded-2xl p-1.5 ${
                  isSelected
                    ? "bg-[#fff3da] ring-4 ring-[var(--color-flame)]"
                    : "ring-1 ring-[var(--border)]"
                }`}
              >
                <img
                  src={a.src}
                  alt=""
                  width={64}
                  height={64}
                  loading="lazy"
                  className="h-16 w-16 shrink-0 rounded-full object-cover"
                />
                <span className="w-full truncate text-center text-[11px] font-bold leading-tight text-[var(--color-bark)]">
                  {a.name}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          data-sfx="confirm"
          onClick={() => props.onPick(selected)}
          className="brand-gradient mt-4 w-full shrink-0 rounded-3xl border-b-4 border-[var(--color-bark)] px-5 py-3.5 text-center shadow"
        >
          <span className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)]">
            ✓ Chọn {avatarById(selected).name}
          </span>
        </button>
      </div>
    </div>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }
}

// ---------- recent room codes (this device only) ----------

// Only the 6-character codes are stored (never any game data), newest
// first, at most 5 — so "Tiếp tục ván đang chơi" can offer the rooms
// this device has entered before. The room-code alphabet has no 0/O,
// 1/I/L, but validation here accepts any 6 alphanumerics and lets the
// server decide; a wrong code just reports "room not found".
const RECENT_ROOMS_KEY = "p-poker:recent-rooms";
const MAX_RECENT_ROOMS = 5;

function normalizeRoomCode(value: string): string {
  return value.trim().toUpperCase();
}

function isRoomCode(value: string): boolean {
  return /^[A-Z0-9]{6}$/.test(value);
}

function loadRecentRoomCodes(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_ROOMS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === "string")
      .map(normalizeRoomCode)
      .filter(isRoomCode)
      .slice(0, MAX_RECENT_ROOMS);
  } catch {
    return [];
  }
}

function saveRecentRoomCode(code: string): string[] {
  const next = [
    code,
    ...loadRecentRoomCodes().filter((c) => c !== code),
  ].slice(0, MAX_RECENT_ROOMS);
  try {
    window.localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
  } catch {
    // Private mode etc. — the recent list is best-effort.
  }
  return next;
}

function removeRecentRoomCode(code: string): string[] {
  const next = loadRecentRoomCodes().filter((c) => c !== code);
  try {
    window.localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
  } catch {
    // Best-effort, as above.
  }
  return next;
}

function roomLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}?room=${code}`;
}

// ---------- entry / home screen ----------

function HomeScreen(props: {
  recentCodes: string[];
  joinError: string | null;
  joining: boolean;
  onJoin: (code: string) => void;
  onNew: () => void;
  onHistory: () => void;
}) {
  const [code, setCode] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  // A wrong code never shows a technical error — only the friendly line.
  const error = localError ?? props.joinError;

  const submitJoin = () => {
    const normalized = normalizeRoomCode(code);
    if (!isRoomCode(normalized)) {
      playError();
      setLocalError("Nhập đủ 6 ký tự của mã phòng nhé.");
      return;
    }
    setLocalError(null);
    props.onJoin(normalized);
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#ff6b00]">
      {/* BG-01 sunburst, slowly rotating. A static full-cover copy of the
          same sunburst sits directly under the rotating layer (and the
          root itself is flame orange), so the pale page background can
          never peek through at the corners/edges while the rays turn. */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <img
          src={sunburstImg}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <img
            src={sunburstImg}
            alt=""
            className="sunburst-spin h-[220vmax] w-[220vmax] max-w-none object-cover"
          />
        </div>
      </div>
      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col items-center px-5 pb-10 pt-safe">
        {/* Official logo lockup v2: one exact PNG (black background with a
            golden halo, Joker sticker, P-POKER wordmark whose O is a
            red-orange gradient diamond with a hole in the middle, slogan),
            used as-is — never composed from separate pieces. */}
        <h1 className="sr-only">P-POKER — Thắng làm vua, thua làm con nợ</h1>
        <div className="mt-4 w-full max-w-sm overflow-hidden rounded-[2rem] border-4 border-[var(--color-bark)] shadow-[0_10px_0_rgba(51,36,10,0.9)]">
          <img
            src={logoImg}
            alt="Logo P-POKER: Joker graffiti cầm lá Át rô trên nền đen có hào quang vàng, chữ O của P-POKER là hình thoi gradient đỏ cam có lỗ ở giữa, slogan Thắng làm vua, thua làm con nợ"
            className="block aspect-square w-full object-cover"
          />
        </div>

        <div className="mt-10 flex w-full flex-col gap-3">
          <button
            type="button"
            data-sfx="open"
            onClick={props.onNew}
            className="brand-gradient w-full rounded-3xl border-b-4 border-[var(--color-bark)] px-5 py-4 text-center shadow-lg"
          >
            <span className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
              🃏 Ván mới
            </span>
          </button>

          {/* Nhập mã phòng — the second of the two home boxes. */}
          <div className="w-full rounded-3xl border-2 border-[var(--color-bark)] bg-[var(--surface)] px-5 py-4 shadow">
            <p className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
              🔑 Nhập mã phòng
            </p>
            <div className="mt-3 flex gap-2">
              <input
                value={code}
                onChange={(e) => {
                  setCode(normalizeRoomCode(e.target.value).slice(0, 6));
                  setLocalError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitJoin();
                }}
                placeholder="XXXXXX"
                maxLength={6}
                autoCapitalize="characters"
                autoComplete="off"
                inputMode="text"
                aria-label="Mã phòng 6 ký tự"
                className="min-w-0 flex-1 rounded-2xl border-2 border-[var(--border)] bg-white px-4 py-3 text-center text-2xl font-black uppercase tracking-[0.3em] text-[var(--color-bark)] outline-none placeholder:text-[var(--dim)] focus:border-[var(--color-flame)]"
              />
              <button
                type="button"
                data-sfx="open"
                onClick={submitJoin}
                disabled={props.joining}
                className="brand-gradient shrink-0 rounded-2xl border-b-4 border-[var(--color-bark)] px-5 py-3 font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)] shadow disabled:opacity-60"
              >
                {props.joining ? "Đang vào…" : "Vào bàn"}
              </button>
            </div>
            {error ? (
              <p className="mt-2 text-sm font-bold text-[var(--color-debt)]">
                {error}
              </p>
            ) : (
              <p className="mt-2 text-sm font-semibold text-[var(--dim)]">
                Bạn cùng bàn gửi mã (hoặc link) là vào chung một bàn.
              </p>
            )}
          </div>

          {props.recentCodes.length > 0 ? (
            <div className="w-full rounded-3xl border-2 border-[var(--color-bark)] bg-[var(--surface)] px-5 py-4 shadow">
              <p className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)]">
                ▶ Tiếp tục ván đang chơi
              </p>
              <ul className="mt-3 flex flex-col gap-2">
                {props.recentCodes.map((c) => (
                  <li key={c}>
                    <button
                      type="button"
                      data-sfx="open"
                      onClick={() => props.onJoin(c)}
                      aria-label={`Vào lại bàn ${c}`}
                      className="flex w-full items-center justify-between rounded-2xl bg-[#fff3da] px-4 py-3 text-left ring-1 ring-[var(--border)]"
                    >
                      <span className="text-xl font-black tracking-[0.3em] text-[var(--color-bark)]">
                        {c}
                      </span>
                      <span className="text-sm font-bold text-[var(--dim)]">
                        Vào lại →
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <button
            type="button"
            data-sfx="open"
            onClick={props.onHistory}
            className="w-full rounded-3xl border-2 border-[var(--color-bark)] bg-[var(--surface)] px-5 py-4 text-center shadow"
          >
            <span className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
              📜 Lịch sử ván
            </span>
          </button>
        </div>

        <p className="mt-auto pt-10 text-center text-sm font-medium text-[var(--color-bark)]">
          Ghi tiền từng ván, cuối buổi chốt ai trả ai — gọn trong một nốt nhạc.
        </p>
      </div>
    </div>
  );
}

// ---------- new session ----------

const BET_CHIPS = [5_000, 10_000, 20_000, 50_000, 100_000];

interface NewSessionDraftData {
  name: string;
  betDigits: string;
  entries: { name: string; avatarId: number }[];
  chuongEntryIndex: number;
}

function NewSessionScreen(props: {
  onCreated: (id: number, roomCode: string) => void;
  onBack: () => void;
}) {
  const draftKey = newSessionDraftKey();
  // Draft autosave: a half-filled new-session form survives closing
  // the tab — reopening "Ván mới" restores it (drafts older than 7
  // days are dropped by loadDraft). Pristine = the untouched defaults.
  const [pristineName] = useState(() => defaultSessionName());
  const pristineEntries: { name: string; avatarId: number }[] = [
    { name: "", avatarId: DEFAULT_AVATAR_ID },
    { name: "", avatarId: DEFAULT_AVATAR_ID },
  ];
  const [draft] = useState(() => loadDraft<NewSessionDraftData>(draftKey));
  const [restoredAt, setRestoredAt] = useState<number | null>(
    draft?.savedAt ?? null,
  );
  const [name, setName] = useState(draft?.data.name ?? pristineName);
  const [betDigits, setBetDigits] = useState(draft?.data.betDigits ?? "10000");
  const [entries, setEntries] = useState<{ name: string; avatarId: number }[]>(
    draft?.data.entries?.length
      ? draft.data.entries.map((e) => ({
          name: typeof e.name === "string" ? e.name : "",
          avatarId:
            typeof e.avatarId === "number" ? e.avatarId : DEFAULT_AVATAR_ID,
        }))
      : pristineEntries,
  );
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);
  // Index into `entries` of who holds the chuong seat first (default: the
  // first player); converted to the filled-list index on submit.
  const [chuongEntryIndex, setChuongEntryIndex] = useState(
    draft?.data.chuongEntryIndex ?? 0,
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isDirty =
    name !== pristineName ||
    betDigits !== "10000" ||
    chuongEntryIndex !== 0 ||
    JSON.stringify(entries) !== JSON.stringify(pristineEntries);
  useBeforeUnloadWarning(isDirty);

  // Autosave on every change; a form returned to pristine drops its
  // draft instead of resurrecting an empty one later. The pristine
  // clear only runs after THIS instance was dirty once — a form that
  // opens pristine must never delete a draft it did not restore.
  const wasDirtyRef = useRef(false);
  useEffect(() => {
    if (isDirty) {
      wasDirtyRef.current = true;
      saveDraft<NewSessionDraftData>(draftKey, {
        name,
        betDigits,
        entries,
        chuongEntryIndex,
      });
    } else if (wasDirtyRef.current) {
      clearDraft(draftKey);
    }
    // draftKey is a constant for this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, betDigits, entries, chuongEntryIndex, isDirty]);

  const discardDraft = () => {
    clearDraft(draftKey);
    setRestoredAt(null);
    setName(pristineName);
    setBetDigits("10000");
    setEntries(pristineEntries);
    setChuongEntryIndex(0);
    setError(null);
  };

  const handleBack = () => {
    if (isDirty) {
      setConfirmDiscard(true);
    } else {
      props.onBack();
    }
  };

  const create = useMutation({
    mutationFn: async (input: {
      name: string;
      base_bet: number;
      player_names: string[];
      player_avatar_ids: number[];
      chuong_index: number;
    }) => await api.createSession(input),
    onSuccess: (res) => {
      // The session is saved for real now — its draft must not come back.
      clearDraft(draftKey);
      props.onCreated(res.session_id, res.room_code);
    },
    onError: (e) => {
      playError();
      setError(e.message);
    },
  });

  const submit = () => {
    const filledWithIndex = entries
      .map((e, idx) => ({ entry: e, idx }))
      .filter(({ entry }) => entry.name.trim().length > 0);
    const baseBet = Number(betDigits);
    if (name.trim().length === 0) {
      playError();
      setError("Đặt tên cho ván đã nhé.");
      return;
    }
    if (!baseBet || baseBet < 100) {
      playError();
      setError("Mức cược phải từ 100đ trở lên.");
      return;
    }
    if (filledWithIndex.length < 2) {
      playError();
      setError("Cần ít nhất 2 người chơi có tên.");
      return;
    }
    const chuongFilledPos = filledWithIndex.findIndex(
      ({ idx }) => idx === chuongEntryIndex,
    );
    setError(null);
    create.mutate({
      name: name.trim(),
      base_bet: baseBet,
      player_names: filledWithIndex.map(({ entry }) => entry.name.trim()),
      player_avatar_ids: filledWithIndex.map(({ entry }) => entry.avatarId),
      chuong_index: chuongFilledPos >= 0 ? chuongFilledPos : 0,
    });
  };

  return (
    <div className="isolate mx-auto min-h-dvh w-full max-w-md px-4 pb-10 pt-safe">
      <FallingDecor />
      <div className="flex items-center gap-3 py-4">
        <button
          type="button"
          data-sfx="close"
          onClick={handleBack}
          aria-label="Quay lại"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface)] text-xl font-black text-[var(--color-bark)] shadow"
        >
          ←
        </button>
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-black text-[var(--color-bark)]">
          Ván mới
        </h1>
      </div>

      <DraftNotice
        restoredAt={restoredAt}
        dirty={isDirty}
        onDiscard={discardDraft}
      />

      <div className="flex flex-col gap-5">
        <div>
          <label
            htmlFor="Tên ván"
            className="mb-1 block text-sm font-bold text-[var(--color-bark)]"
          >
            Tên ván
          </label>
          <input
            id="Tên ván"
            aria-label="Tên ván"
            {...FIELDS.createSession.name}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-2xl border-2 border-[var(--border)] bg-white px-4 py-3 text-lg font-semibold outline-none focus:border-[var(--color-flame)]"
          />
        </div>

        <div>
          <AmountInput
            label="Mức cược (khóa cả trận)"
            digits={betDigits}
            onDigits={setBetDigits}
            fieldProps={{ ...FIELDS.createSession.base_bet }}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {BET_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                data-sfx="select"
                onClick={() => setBetDigits(String(chip))}
                aria-label={`Chọn mức cược ${formatMoney(chip)}`}
                className={`rounded-full px-4 py-2 text-sm font-bold ${
                  Number(betDigits) === chip
                    ? "bg-[var(--color-flame)] text-white"
                    : "bg-[#fff3da] text-[var(--color-bark)]"
                }`}
              >
                {formatMoney(chip)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-bold text-[var(--color-bark)]">
            Người chơi (2–10 người)
          </p>
          <div className="flex flex-col gap-2">
            {entries.map((entry, i) => (
              <div key={i} className="flex items-center gap-2">
                <button
                  type="button"
                  data-sfx="open"
                  onClick={() => setPickerIndex(i)}
                  aria-label={`Chọn avatar cho người chơi ${i + 1} (đang là ${avatarById(entry.avatarId).name})`}
                  className="shrink-0 rounded-full ring-2 ring-[var(--color-flame)] ring-offset-1"
                >
                  <PlayerAvatar avatarId={entry.avatarId} size={48} />
                </button>
                <input
                  type="text"
                  maxLength={40}
                  value={entry.name}
                  onChange={(e) => {
                    const next = [...entries];
                    next[i] = { ...entry, name: e.target.value };
                    setEntries(next);
                  }}
                  placeholder={`Tên người chơi ${i + 1}`}
                  aria-label={`Tên người chơi ${i + 1}`}
                  className="w-full rounded-2xl border-2 border-[var(--border)] bg-white px-4 py-3 text-lg font-semibold outline-none focus:border-[var(--color-flame)]"
                />
                {entries.length > 2 ? (
                  <button
                    type="button"
                    data-sfx="delete"
                    onClick={() =>
                      setEntries(entries.filter((_, idx) => idx !== i))
                    }
                    aria-label={`Bỏ người chơi ${i + 1}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#ffe1e1] text-lg font-black text-[var(--color-debt)]"
                  >
                    ✕
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">
            Chạm vào avatar để đổi — chưa chọn thì mặc định là Iron Man.
          </p>
          {entries.length < 10 ? (
            <button
              type="button"
              data-sfx="open"
              onClick={() =>
                setEntries([
                  ...entries,
                  { name: "", avatarId: DEFAULT_AVATAR_ID },
                ])
              }
              className="mt-3 w-full rounded-2xl border-2 border-dashed border-[var(--color-flame)] bg-[#fff3da] px-4 py-3 text-base font-bold text-[var(--color-bark)]"
            >
              + Thêm người chơi
            </button>
          ) : null}
        </div>

        <div>
          <p className="mb-2 text-sm font-bold text-[var(--color-bark)]">
            Ai cầm chương đầu tiên?
          </p>
          <div className="flex flex-wrap gap-2">
            {entries.map((entry, i) => {
              const label = entry.name.trim() || `Người chơi ${i + 1}`;
              const isChuong = chuongEntryIndex === i;
              return (
                <button
                  key={i}
                  type="button"
                  data-sfx="select"
                  onClick={() => setChuongEntryIndex(i)}
                  aria-label={`Chọn ${label} cầm chương đầu tiên`}
                  aria-pressed={isChuong}
                  className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-base font-bold ${
                    isChuong
                      ? "bg-[var(--color-sun)] text-[var(--color-bark)] ring-2 ring-[var(--color-flame)]"
                      : "bg-[#fff3da] text-[var(--color-bark)]"
                  }`}
                >
                  <PlayerAvatar avatarId={entry.avatarId} size={32} />
                  {isChuong ? "👑 " : ""}
                  {label}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">
            Mặc định là người đầu tiên — chạm để đổi. Sau này ai thắng 10
            điểm sẽ cướp chương.
          </p>
        </div>

        {error ? (
          <p className="rounded-2xl bg-[#ffe1e1] px-4 py-3 text-sm font-bold text-[var(--color-debt)]">
            {error}
          </p>
        ) : null}

        <button
          type="button"
          data-sfx="confirm"
          onClick={submit}
          disabled={create.isPending}
          className="brand-gradient w-full rounded-3xl border-b-4 border-[var(--color-bark)] px-5 py-4 text-center shadow-lg disabled:opacity-60"
        >
          <span className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
            {create.isPending ? "Đang tạo…" : "Bắt đầu chơi 🎉"}
          </span>
        </button>
      </div>

      {confirmDiscard ? (
        <ConfirmDialog
          message="Đang lập ván mới dở — bỏ bản nháp và quay lại? Tên ván, mức cược và danh sách người chơi đã nhập sẽ mất."
          confirmLabel="Bỏ nháp"
          confirmSfx="delete"
          onConfirm={() => {
            discardDraft();
            setConfirmDiscard(false);
            props.onBack();
          }}
          onCancel={() => setConfirmDiscard(false)}
        />
      ) : null}

      {pickerIndex !== null && entries[pickerIndex] ? (
        <AvatarPickerSheet
          currentId={entries[pickerIndex].avatarId}
          playerLabel={
            entries[pickerIndex].name.trim() || `người chơi ${pickerIndex + 1}`
          }
          onPick={(avatarId) => {
            const next = [...entries];
            const entry = next[pickerIndex];
            if (entry) next[pickerIndex] = { ...entry, avatarId };
            setEntries(next);
            setPickerIndex(null);
          }}
          onClose={() => setPickerIndex(null)}
        />
      ) : null}
    </div>
  );
}

// ---------- room code after creating a room ----------

/**
 * Shown once right after a room is created: the 6-character room code,
 * big, with copy-code / copy-link buttons — then straight into the
 * session screen.
 */
function CreatedRoomScreen(props: {
  roomCode: string;
  onEnter: () => void;
  onBack: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const copyTimer = useRef<number | null>(null);

  const copy = async (label: string, text: string) => {
    const ok = await copyText(text);
    if (!ok) return;
    setCopied(label);
    if (copyTimer.current !== null) {
      window.clearTimeout(copyTimer.current);
    }
    copyTimer.current = window.setTimeout(() => setCopied(null), 2000);
  };

  return (
    <div className="isolate mx-auto flex min-h-dvh w-full max-w-md flex-col items-center px-4 pb-10 pt-safe">
      <FallingDecor />
      <div className="flex w-full items-center gap-3 py-4">
        <button
          type="button"
          data-sfx="close"
          onClick={props.onBack}
          aria-label="Quay lại"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface)] text-xl font-black text-[var(--color-bark)] shadow"
        >
          ←
        </button>
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-black text-[var(--color-bark)]">
          Ván đã lập xong!
        </h1>
      </div>

      <p className="text-center text-base font-semibold text-[var(--dim)]">
        Gửi mã này (hoặc link) cho bạn cùng bàn để vào chung một bàn.
      </p>
      <p className="mt-6 rounded-3xl bg-[var(--surface)] px-6 py-5 text-center font-[family-name:var(--font-display)] text-6xl font-black tracking-[0.25em] text-[var(--color-bark)] shadow">
        {props.roomCode}
      </p>
      <p className="mt-3 text-sm font-bold text-[var(--dim)]">MÃ PHÒNG</p>

      {copied ? (
        <p className="mt-4 rounded-full bg-[#e8f5ec] px-4 py-2 text-sm font-bold text-[var(--color-won)]">
          ✓ Đã sao chép {copied}
        </p>
      ) : null}

      <div className="mt-6 flex w-full flex-col gap-3">
        <button
          type="button"
          data-sfx="tap"
          onClick={() => void copy("mã phòng", props.roomCode)}
          className="w-full rounded-3xl border-2 border-[var(--color-bark)] bg-[var(--surface)] px-5 py-4 text-center shadow"
        >
          <span className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)]">
            📋 Sao chép mã
          </span>
        </button>
        <button
          type="button"
          data-sfx="tap"
          onClick={() => void copy("link vào bàn", roomLink(props.roomCode))}
          className="w-full rounded-3xl border-2 border-[var(--color-bark)] bg-[var(--surface)] px-5 py-4 text-center shadow"
        >
          <span className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)]">
            🔗 Sao chép link vào bàn
          </span>
        </button>
        <button
          type="button"
          data-sfx="open"
          onClick={props.onEnter}
          className="brand-gradient w-full rounded-3xl border-b-4 border-[var(--color-bark)] px-5 py-4 text-center shadow-lg"
        >
          <span className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
            ▶ Vào bàn ngay
          </span>
        </button>
      </div>
    </div>
  );
}

// ---------- record a hand (ba cây) ----------

interface HandDraftData {
  betDigits: string;
  results: Record<number, HandResultKind | null>;
  outIds: number[];
  stealDigits: string;
  chuong10: boolean;
}

function RecordHandSheet(props: {
  session: SessionDetail;
  /** Room code of this session's room; every hand write sends it. */
  roomCode: string;
  initial?: {
    bet: number;
    presetPlayerId?: number;
    presetResult?: HandResultKind;
  } | null;
  /** When set, the sheet edits this recorded hand in place instead of
      recording a new one: every field starts from the hand's stored
      values and saving calls updateHand (works on settled sessions). */
  editHand?: Hand | null;
  editHandNumber?: number | null;
  onClose: () => void;
  onSaved: () => void;
  /** Surfaces a chuong-chain warning returned by an edit save. */
  onChainWarning?: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const players = props.session.players;
  const editHand = props.editHand ?? null;
  // In edit mode the chuong is the hand's own recorded chuong, not
  // whoever holds the seat now.
  const chuong = editHand
    ? (players.find((p) => p.id === editHand.chuong_id) ?? null)
    : (players.find((p) => p.id === props.session.chuong_player_id) ??
      null);
  const others = players.filter((p) => p.id !== chuong?.id);

  // ---- pristine snapshot: what the form opened with, before any
  // draft. Dirty = current state differs from this; discarding a
  // draft returns the form to exactly this. ----
  const pristineBetDigits = editHand
    ? String(editHand.bet ?? props.session.base_bet)
    : props.initial
      ? String(props.initial.bet)
      : String(props.session.base_bet);
  const pristineResults: Record<number, HandResultKind | null> = (() => {
    const init: Record<number, HandResultKind | null> = {};
    if (editHand) {
      const stored = new Map(
        editHand.results.map((r) => [r.player_id, r.result]),
      );
      for (const p of others) {
        init[p.id] = stored.get(p.id) ?? null;
      }
      return init;
    }
    for (const p of others) {
      init[p.id] =
        props.initial?.presetPlayerId === p.id
          ? (props.initial.presetResult ?? "win")
          : null;
    }
    return init;
  })();
  const pristineOutIds: number[] = editHand
    ? others
        .filter((p) => !editHand.participant_ids.includes(p.id))
        .map((p) => p.id)
    : [];
  const pristineStealDigits =
    editHand?.steal_bet != null && editHand.steal_bet !== editHand.bet
      ? String(editHand.steal_bet)
      : "";
  const pristineChuong10 = editHand?.chuong_win10 ?? false;

  // ---- draft autosave (localStorage, per session; per hand when
  // editing). A voice prefill (props.initial) is a deliberate fresh
  // start, so it never restores over an older draft. ----
  const draftKey = editHand
    ? handEditDraftKey(props.session.id, editHand.id)
    : handDraftKey(props.session.id);
  const [draft] = useState(() =>
    props.initial ? null : loadDraft<HandDraftData>(draftKey),
  );
  const [restoredAt, setRestoredAt] = useState<number | null>(
    draft?.savedAt ?? null,
  );
  const sanitizeDraftResults = (
    raw: Record<string, unknown> | undefined,
  ): Record<number, HandResultKind | null> | null => {
    if (!raw || typeof raw !== "object") return null;
    const kinds: readonly string[] = [
      "lose",
      "win",
      "win10",
      "win10steal",
      "win3",
      "lose3",
      "draw",
    ];
    const out: Record<number, HandResultKind | null> = {};
    for (const p of others) {
      const v = raw[String(p.id)];
      out[p.id] =
        typeof v === "string" && kinds.includes(v)
          ? (v as HandResultKind)
          : null;
    }
    return out;
  };

  const [betDigits, setBetDigits] = useState(
    typeof draft?.data.betDigits === "string"
      ? draft.data.betDigits
      : pristineBetDigits,
  );
  // null = ngồi ngoài ván này (không đấu với chương).
  const [results, setResults] = useState<Record<number, HandResultKind | null>>(
    () =>
      sanitizeDraftResults(
        draft?.data.results as Record<string, unknown> | undefined,
      ) ?? pristineResults,
  );
  const [outIds, setOutIds] = useState<number[]>(
    Array.isArray(draft?.data.outIds)
      ? draft.data.outIds.filter((id) => others.some((p) => p.id === id))
      : pristineOutIds,
  );
  const [stealDigits, setStealDigits] = useState(
    typeof draft?.data.stealDigits === "string"
      ? draft.data.stealDigits
      : pristineStealDigits,
  );
  // True when the chuong themself got 10 points this hand: losers pay
  // 2x and the seat stays. Mutually exclusive with any 10-point win
  // against the chuong (the server rejects the combination too).
  const [chuong10, setChuong10] = useState(
    typeof draft?.data.chuong10 === "boolean"
      ? draft.data.chuong10
      : pristineChuong10,
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const snapshotOf = (
    bet: string,
    res: Record<number, HandResultKind | null>,
    outs: number[],
    steal: string,
    c10: boolean,
  ) =>
    JSON.stringify({
      bet,
      res: others.map((p) => res[p.id] ?? null),
      outs: [...outs].sort((a, b) => a - b),
      steal,
      c10,
    });
  const isDirty =
    snapshotOf(betDigits, results, outIds, stealDigits, chuong10) !==
    snapshotOf(
      pristineBetDigits,
      pristineResults,
      pristineOutIds,
      pristineStealDigits,
      pristineChuong10,
    );
  useBeforeUnloadWarning(isDirty);

  // Autosave on every change; back-to-pristine removes the draft.
  // The pristine clear only runs after THIS sheet instance was dirty
  // once: a sheet opened pristine by a voice prefill (props.initial)
  // deliberately skips restoring the stored draft, and it must not
  // delete that draft either — only a successful save, "Xóa nháp",
  // or reverting this instance's own edits may clear it.
  const wasDirtyRef = useRef(false);
  useEffect(() => {
    if (isDirty) {
      wasDirtyRef.current = true;
      saveDraft<HandDraftData>(draftKey, {
        betDigits,
        results,
        outIds,
        stealDigits,
        chuong10,
      });
    } else if (wasDirtyRef.current) {
      clearDraft(draftKey);
    }
    // draftKey is fixed for this sheet instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [betDigits, results, outIds, stealDigits, chuong10, isDirty]);

  const discardDraft = () => {
    clearDraft(draftKey);
    setRestoredAt(null);
    setBetDigits(pristineBetDigits);
    setResults({ ...pristineResults });
    setOutIds([...pristineOutIds]);
    setStealDigits(pristineStealDigits);
    setChuong10(pristineChuong10);
    setError(null);
  };

  const handleCloseRequest = () => {
    if (isDirty) {
      setConfirmDiscard(true);
    } else {
      props.onClose();
    }
  };

  /**
   * The chuong-10 toggle and the "Thua x2" picks are one state seen two
   * ways: turning the toggle on makes every "Thua" pay 2× (shown as
   * Thua x2), turning it off drops them back to 1×. Turning it on also
   * clears the picks that cannot co-exist with a 10-point chuong: a
   * win10 steal and any lose3 (the chuong's cards cannot be both a
   * 10-point hand and a sảnh).
   */
  const applyChuong10 = (next: boolean) => {
    setChuong10(next);
    if (next) {
      setResults((prev) => {
        const copy = { ...prev };
        for (const p of others) {
          if (
            copy[p.id] === "win10" ||
            copy[p.id] === "win10steal" ||
            copy[p.id] === "lose3"
          ) {
            copy[p.id] = null;
          }
        }
        return copy;
      });
    }
  };

  const toggleChuong10 = () => applyChuong10(!chuong10);

  /** Applies one pick from the Thắng / Thua columns, keeping the sync. */
  const pickResult = (playerId: number, pick: ResultPick) => {
    if (pick === "lose2") {
      // Thua x2 IS the chuong-10 state: store a plain loss and switch
      // the toggle on (which clears win10 / lose3 picks elsewhere).
      setResults((prev) => ({ ...prev, [playerId]: "lose" }));
      if (!chuong10) applyChuong10(true);
      return;
    }
    if (pick === "lose" && chuong10) {
      // Picking plain Thua while the toggle is on asserts the chuong
      // did not get 10 points: the toggle follows the pick back off.
      applyChuong10(false);
    }
    if (pick === "lose3") {
      // The chuong's sảnh cannot be won-x2 against: clear 10-point wins.
      setResults((prev) => {
        const copy = { ...prev, [playerId]: "lose3" as HandResultKind };
        for (const p of others) {
          if (copy[p.id] === "win10" || copy[p.id] === "win10steal") {
            copy[p.id] = null;
          }
        }
        return copy;
      });
      return;
    }
    if (pick === "win10steal") {
      // Only one player takes the seat: a previous "làm chương" pick
      // drops back to plain Thắng x2 (they still hold a 10-point win,
      // just not the higher one), and a sảnh chương cannot be stolen
      // from, so lose3 picks clear too.
      setResults((prev) => {
        const copy = {
          ...prev,
          [playerId]: "win10steal" as HandResultKind,
        };
        for (const p of others) {
          if (p.id === playerId) continue;
          if (copy[p.id] === "win10steal") copy[p.id] = "win10";
          if (copy[p.id] === "lose3") copy[p.id] = null;
        }
        return copy;
      });
      return;
    }
    if (pick === "win10") {
      // A 10-point win cannot happen against a sảnh chương: clear lose3.
      setResults((prev) => {
        const copy = { ...prev, [playerId]: "win10" as HandResultKind };
        for (const p of others) {
          if (copy[p.id] === "lose3") copy[p.id] = null;
        }
        return copy;
      });
      return;
    }
    setResults((prev) => ({ ...prev, [playerId]: pick }));
  };

  const bet = Number(betDigits) || 0;
  // 10-point winners still in this hand, and who takes the seat: the
  // "Thắng x2 làm chương" pick when there is one, else a LONE plain
  // Thắng x2 player steals automatically (the original rule). With 2+
  // ten-point winners and no "làm chương" pick the stealer is undecided
  // and saving is blocked with guidance (see submit).
  const inPlay = others.filter((p) => !outIds.includes(p.id));
  const tenWinners = inPlay.filter(
    (p) => results[p.id] === "win10" || results[p.id] === "win10steal",
  );
  const explicitStealer =
    inPlay.find((p) => results[p.id] === "win10steal") ?? null;
  const stealer =
    explicitStealer ??
    (tenWinners.length === 1 ? (tenWinners[0] ?? null) : null);
  const hasLose3 = others.some((p) => results[p.id] === "lose3");
  const stealBet = stealDigits ? Number(stealDigits) || 0 : bet;

  const chosen = others.filter(
    (p) => !outIds.includes(p.id) && results[p.id],
  );
  const missing = others.filter(
    (p) => !outIds.includes(p.id) && !results[p.id],
  );
  const preview = chosen.map((p) => ({
    player: p,
    amount: resultAmountClient(
      results[p.id] as HandResultKind,
      bet,
      stealBet,
      chuong10,
    ),
  }));
  const chuongDelta = -preview.reduce((s, x) => s + x.amount, 0);

  const save = useMutation({
    mutationFn: async (): Promise<{ chainWarning: string | null }> => {
      const payload = {
        bet,
        results: chosen.map((p) => ({
          player_id: p.id,
          result: results[p.id] as HandResultKind,
        })),
        ...(tenWinners.length > 0 ? { steal_bet: stealBet } : {}),
        chuong_win10: chuong10,
      };
      if (editHand) {
        const res = await api.updateHand({
          session_id: props.session.id,
          room_code: props.roomCode,
          hand_id: editHand.id,
          ...payload,
        });
        return { chainWarning: res.chain_warning };
      }
      await api.recordHand({
        session_id: props.session.id,
        room_code: props.roomCode,
        ...payload,
      });
      return { chainWarning: null };
    },
    onSuccess: (res) => {
      if (!editHand) {
        // Locked sound rules: card-slide (deal) on save, then the
        // user's own normal-hand recording when nobody got x2/x3;
        // the chuong-10 line when the chuong themself got 10 points,
        // "phải chịu, đừng có kêu" for a player's x2 win,
        // "chết rồi con ạ" for an x3 — chuong-10 first, then x2, then
        // x3 when a hand carries several. (An edit save is a quiet
        // correction: no outcome lines.)
        playHandSavedSounds({
          hasNormalWin: chosen.some((p) => results[p.id] === "win"),
          hasWin10: chosen.some(
            (p) =>
              results[p.id] === "win10" || results[p.id] === "win10steal",
          ),
          // A lose3 is the chuong's own x3 (sảnh / ba con): the x3 line
          // plays for it too, after the chuong-10 and x2 lines.
          hasWin3: chosen.some(
            (p) => results[p.id] === "win3" || results[p.id] === "lose3",
          ),
          hasChuong10: chuong10,
        });
      }
      // Saved for real — the draft of this form must not come back.
      clearDraft(draftKey);
      void queryClient.invalidateQueries({
        queryKey: ["session", props.session.id],
      });
      if (res.chainWarning) props.onChainWarning?.(res.chainWarning);
      props.onSaved();
    },
    onError: (e) => {
      playError();
      setError(e.message);
    },
  });

  const submit = () => {
    if (!chuong) {
      playError();
      setError("Chưa có chương — chọn ai cầm chương trước đã.");
      return;
    }
    if (!bet || bet < 100) {
      playError();
      setError("Mức cược ván phải từ 100đ trở lên.");
      return;
    }
    if (chosen.length === 0) {
      playError();
      setError("Chọn kết quả cho ít nhất một người đấu với chương.");
      return;
    }
    if (missing.length > 0) {
      playError();
      setError(
        `Chưa chọn kết quả cho: ${missing.map((p) => p.name).join(", ")}. Ai không chơi thì bấm "Ngồi ngoài".`,
      );
      return;
    }
    if (chuong10 && tenWinners.length > 0) {
      playError();
      setError(
        "Chương đã được 10 điểm thì không ai thắng x2 được — bỏ kết quả thắng x2 đi.",
      );
      return;
    }
    if (chuong10 && hasLose3) {
      playError();
      setError(
        "Chương được 10 điểm thì không có Thua x3 — bài của chương chỉ là một trong hai.",
      );
      return;
    }
    if (hasLose3 && tenWinners.length > 0) {
      playError();
      setError(
        "Chương có sảnh đồng chất / ba con thì không ai thắng x2 được — bỏ kết quả thắng x2 hoặc Thua x3.",
      );
      return;
    }
    if (tenWinners.length >= 2 && !explicitStealer) {
      playError();
      setError(
        `Có ${tenWinners.length} người thắng 10 điểm — chọn đúng một người là "Thắng x2 làm chương" (người có 10 điểm cao hơn) thì mới lưu được. Những người còn lại cứ để "Thắng x2".`,
      );
      return;
    }
    if (tenWinners.length > 0 && (!stealBet || stealBet < 100)) {
      playError();
      setError("Mức cược của người cướp chương phải từ 100đ trở lên.");
      return;
    }
    setError(null);
    save.mutate();
  };

  if (!chuong) {
    return (
      <Sheet title={editHand ? "Sửa ván" : "Ghi ván"} onClose={handleCloseRequest}>
        <p className="rounded-2xl bg-[#ffe1e1] px-4 py-3 text-base font-bold text-[var(--color-debt)]">
          Ván này chưa có chương. Đóng bảng này rồi bấm "Chọn chương" ở danh
          sách người chơi trước nhé.
        </p>
      </Sheet>
    );
  }

  return (
    <Sheet
      title={
        editHand
          ? `Sửa ván ${props.editHandNumber ?? ""}`.trim()
          : "Ghi ván ba cây"
      }
      onClose={handleCloseRequest}
    >
      <DraftNotice
        restoredAt={restoredAt}
        dirty={isDirty}
        onDiscard={discardDraft}
      />
      <div className="mb-4 flex items-center gap-2.5 rounded-2xl bg-[#fff3da] px-4 py-3">
        <PlayerAvatar avatarId={chuong.avatar_id} size={40} />
        <span className="text-base font-bold text-[var(--text)]">
          {chuong.name}
        </span>
        <ChuongBadge />
        <span className="ml-auto text-xs font-semibold text-[var(--dim)]">
          cầm chương ván này
        </span>
      </div>

      {editHand ? (
        <p className="mb-4 rounded-2xl bg-[#fff3da] px-4 py-3 text-sm font-semibold text-[var(--color-bark)]">
          Đang sửa ván đã ghi — lưu lại là số dư cả bàn, kết quả chương và
          phần chốt nợ tính lại theo ván mới. Sửa được cả khi ván đã chốt.
        </p>
      ) : null}

      <button
        type="button"
        data-sfx="select"
        onClick={toggleChuong10}
        aria-pressed={chuong10}
        aria-label="Chương được 10 điểm ván này"
        className={`mb-4 flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left ${
          chuong10
            ? "border-[var(--color-flame)] bg-[#ffe9c9]"
            : "border-[var(--border)] bg-white"
        }`}
      >
        <span className="text-2xl" aria-hidden>
          👑
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold text-[var(--text)]">
            Chương được 10 điểm
          </span>
          <span className="block text-xs font-semibold text-[var(--dim)]">
            Bật khi chính chương ăn 10 điểm: ai thua trả 2× cược, chương
            giữ nguyên ghế — không ai cướp chương được.
          </span>
        </span>
        <span
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-black ${
            chuong10
              ? "bg-[var(--color-flame)] text-white"
              : "bg-[#f3e9d2] text-[var(--dim)]"
          }`}
        >
          {chuong10 ? "Đang bật" : "Tắt"}
        </span>
      </button>

      <AmountInput
        label="Mức cược ván này (chương đặt, chỉ ván này)"
        digits={betDigits}
        onDigits={setBetDigits}
        fieldProps={{
          ...(editHand ? FIELDS.updateHand.bet : FIELDS.recordHand.bet),
        }}
      />
      <div className="mb-1 mt-2 flex flex-wrap gap-2">
        {[1, 2, 3, 5].map((mult) => (
          <button
            key={mult}
            type="button"
            data-sfx="select"
            onClick={() => setBetDigits(String(props.session.base_bet * mult))}
            aria-label={`Chọn mức cược ván ${formatMoney(props.session.base_bet * mult)}`}
            className={`rounded-full px-3.5 py-2 text-sm font-bold ${
              bet === props.session.base_bet * mult
                ? "bg-[var(--color-flame)] text-white"
                : "bg-[#fff3da] text-[var(--color-bark)]"
            }`}
          >
            ×{mult} · {formatMoney(props.session.base_bet * mult)}
          </button>
        ))}
      </div>
      <p className="mb-4 text-xs font-semibold text-[var(--dim)]">
        Mặc định là mức cược khóa của trận ({formatMoney(props.session.base_bet)}).
        Chỉ chương mới đổi được mức cho ván của mình.
      </p>

      <p className="mb-2 text-sm font-bold text-[var(--color-bark)]">
        Kết quả từng người so với chương
      </p>
      <div className="mb-4 flex flex-col gap-3">
        {others.map((p) => {
          const isOut = outIds.includes(p.id);
          const current = results[p.id] ?? null;
          const amount =
            current && !isOut
              ? resultAmountClient(current, bet, stealBet, chuong10)
              : null;
          return (
            <div
              key={p.id}
              className={`rounded-2xl border-2 px-3 py-3 ${
                isOut
                  ? "border-[var(--border)] opacity-60"
                  : "border-[var(--border)] bg-white"
              }`}
            >
              <div className="mb-2 flex items-center gap-2">
                <PlayerAvatar avatarId={p.avatar_id} size={32} />
                <span className="min-w-0 flex-1 truncate text-base font-bold text-[var(--text)]">
                  {p.name}
                </span>
                {amount !== null && bet > 0 ? (
                  <BalanceText value={amount} />
                ) : null}
                <button
                  type="button"
                  data-sfx="select"
                  onClick={() =>
                    setOutIds((prev) =>
                      prev.includes(p.id)
                        ? prev.filter((x) => x !== p.id)
                        : [...prev, p.id],
                    )
                  }
                  aria-label={
                    isOut
                      ? `Cho ${p.name} vào ván`
                      : `Cho ${p.name} ngồi ngoài ván này`
                  }
                  aria-pressed={isOut}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-black ${
                    isOut
                      ? "bg-[var(--color-flame)] text-white"
                      : "bg-[#f3e9d2] text-[var(--dim)]"
                  }`}
                >
                  {isOut ? "Vào ván" : "Ngồi ngoài"}
                </button>
              </div>
              {!isOut ? (
                <div className="grid grid-cols-2 items-start gap-2">
                  <div>
                    <p className="mb-1.5 text-center text-xs font-black uppercase tracking-wide text-[var(--color-won)]">
                      Thắng
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {WIN_OPTIONS.map((opt) => {
                        const selected = current === opt.kind;
                        // Against a 10-point chuong nobody can win x2,
                        // and against a sảnh chương neither — so both
                        // x2 picks are unavailable then.
                        const unavailable =
                          (opt.kind === "win10" ||
                            opt.kind === "win10steal") &&
                          (chuong10 || hasLose3);
                        return (
                          <button
                            key={opt.kind}
                            type="button"
                            disabled={unavailable}
                            data-sfx="select"
                            onClick={() => pickResult(p.id, opt.kind)}
                            aria-label={`Chọn ${p.name} ${opt.label}`}
                            aria-pressed={selected}
                            className={`w-full rounded-xl px-2 py-2 text-sm font-bold ${
                              unavailable
                                ? "cursor-not-allowed bg-[#f3e9d2] text-[var(--dim)] opacity-50"
                                : selected
                                  ? "bg-[var(--color-won)] text-white"
                                  : "bg-[#eafaf0] text-[var(--color-bark)]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-center text-xs font-black uppercase tracking-wide text-[var(--color-debt)]">
                      Thua
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {LOSE_OPTIONS.map((opt) => {
                        // Thua x2 is the chuong-10 toggle seen from this
                        // player's row: a stored "lose" shows as Thua x2
                        // while the toggle is on, as Thua while off.
                        const selected =
                          opt.pick === "lose2"
                            ? current === "lose" && chuong10
                            : opt.pick === "lose"
                              ? current === "lose" && !chuong10
                              : current === opt.pick;
                        // A sảnh chương (Thua x3) cannot be picked while
                        // the chuong-10 toggle is on or while anyone
                        // holds a 10-point win in this hand.
                        const unavailable =
                          opt.pick === "lose3" &&
                          (chuong10 || tenWinners.length > 0);
                        return (
                          <button
                            key={opt.pick}
                            type="button"
                            disabled={unavailable}
                            data-sfx="lose"
                            onClick={() => pickResult(p.id, opt.pick)}
                            aria-label={`Chọn ${p.name} ${opt.label}`}
                            aria-pressed={selected}
                            className={`w-full rounded-xl px-2 py-2 text-sm font-bold ${
                              unavailable
                                ? "cursor-not-allowed bg-[#f3e9d2] text-[var(--dim)] opacity-50"
                                : selected
                                  ? "bg-[var(--color-debt)] text-white"
                                  : "bg-[#ffecec] text-[var(--color-bark)]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs font-semibold text-[var(--dim)]">
                  Ngồi ngoài — không tính tiền ván này.
                </p>
              )}
              {!isOut && current ? (
                <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">
                  {resultDisplayLabel(current, chuong10)}{" "}
                  {current === "lose" && chuong10
                    ? "chương được 10 điểm — trả 2× cho chương"
                    : RESULT_HINTS[current]}
                  {current === "win10steal" ||
                    (current === "win10" && stealer?.id === p.id)
                    ? " — làm chương từ ván sau."
                    : ""}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {tenWinners.length >= 2 && !explicitStealer ? (
        <p className="mb-4 rounded-2xl bg-[#ffe9c9] px-4 py-3 text-sm font-bold text-[var(--color-bark)]">
          Có {tenWinners.length} người thắng 10 điểm — chọn đúng một người
          là "Thắng x2 làm chương" (người có 10 điểm cao hơn) thì mới lưu
          được. Những người còn lại cứ để "Thắng x2": vẫn được chương trả
          2× nhưng không cướp chương.
        </p>
      ) : null}

      {tenWinners.length > 0 ? (
        <div className="mb-4">
          <AmountInput
            label={
              stealer
                ? `Mức cược ${stealer.name} đặt (người cướp chương)`
                : "Mức cược người cướp chương đặt"
            }
            digits={stealDigits || betDigits}
            onDigits={setStealDigits}
          />
          <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">
            {stealer ? (
              <>
                Tiền ván cướp tính theo mức người cướp đặt: chương trả 2×{" "}
                {formatMoney(stealBet)} = {formatMoney(2 * stealBet)} cho
                mỗi người thắng x2 trong ván
                {tenWinners.length > 1
                  ? ` (${tenWinners.map((p) => p.name).join(", ")})`
                  : ` — ${stealer.name}`}
                .
              </>
            ) : (
              <>
                Chọn một người "Thắng x2 làm chương" trước — tiền thắng x2
                của cả ván tính theo mức người đó đặt: chương trả 2×{" "}
                {formatMoney(stealBet)} cho mỗi người thắng x2.
              </>
            )}
          </p>
        </div>
      ) : null}

      <div
        aria-live="polite"
        className={`mb-4 rounded-2xl border-2 px-4 py-3 ${
          chosen.length === 0
            ? "border-[var(--border)] bg-white"
            : chuongDelta >= 0
              ? "border-[var(--color-won)] bg-[#eafaf0]"
              : "border-[var(--color-debt)] bg-[#ffecec]"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <PlayerAvatar avatarId={chuong.avatar_id} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-black uppercase tracking-wide text-[var(--dim)]">
              👑 Kết quả chương ván này
            </span>
            <span className="block truncate text-base font-bold text-[var(--text)]">
              {chuong.name}
              {chuong10 ? " · được 10 điểm" : ""}
            </span>
          </span>
          <span
            className={`shrink-0 font-[family-name:var(--font-display)] text-3xl font-black ${
              chosen.length === 0
                ? "text-[var(--dim)]"
                : chuongDelta >= 0
                  ? "text-[var(--color-won)]"
                  : "text-[var(--color-debt)]"
            }`}
          >
            {chosen.length === 0 ? "0đ" : formatSigned(chuongDelta)}
          </span>
        </div>
        {chosen.length === 0 ? (
          <p className="mt-2 text-xs font-semibold text-[var(--dim)]">
            Chọn kết quả từng người ở trên — chương ăn hay thua bao nhiêu
            hiện ngay ở đây: ai chọn "Thua" thì chương ăn tiền người đó, ai
            chọn "Thắng" thì chương phải trả tiền người đó.
          </p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1 border-t border-[var(--border)] pt-2">
            {preview.map(({ player, amount }) => (
              <li
                key={player.id}
                className="flex items-baseline justify-between gap-2 text-sm font-semibold text-[var(--color-bark)]"
              >
                <span className="min-w-0 truncate">
                  {amount > 0
                    ? `Chương trả ${player.name} (${resultDisplayLabel(results[player.id] as HandResultKind, chuong10)})`
                    : amount < 0
                      ? `Chương ăn của ${player.name} (${resultDisplayLabel(results[player.id] as HandResultKind, chuong10)})`
                      : `${player.name} hòa — không mất tiền`}
                </span>
                <span
                  className={`shrink-0 font-bold ${
                    amount > 0
                      ? "text-[var(--color-debt)]"
                      : amount < 0
                        ? "text-[var(--color-won)]"
                        : "text-[var(--dim)]"
                  }`}
                >
                  {formatSigned(-amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error ? (
        <p className="mb-3 rounded-2xl bg-[#ffe1e1] px-4 py-3 text-sm font-bold text-[var(--color-debt)]">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        onClick={submit}
        disabled={save.isPending}
        className="brand-gradient w-full rounded-3xl border-b-4 border-[var(--color-bark)] px-5 py-4 text-center shadow disabled:opacity-60"
      >
        <span className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
          {save.isPending
            ? "Đang lưu…"
            : editHand
              ? "Lưu lại ✓"
              : "Lưu ván ✓"}
        </span>
      </button>
      {confirmDiscard ? (
        <ConfirmDialog
          message={
            editHand
              ? "Đang sửa ván dở — đóng lại thì phần đã sửa mất (bản nháp cũng bị xóa). Ván đã ghi trước đó vẫn giữ nguyên."
              : "Đang ghi ván dở — đóng lại thì nội dung đã chọn mất (bản nháp cũng bị xóa)."
          }
          confirmLabel="Bỏ và đóng"
          confirmSfx="delete"
          onConfirm={() => {
            discardDraft();
            setConfirmDiscard(false);
            props.onClose();
          }}
          onCancel={() => setConfirmDiscard(false)}
        />
      ) : null}
    </Sheet>
  );
}

// ---------- manual adjust ----------

interface AdjustDraftData {
  sign: 1 | -1;
  digits: string;
  note: string;
}

function AdjustSheet(props: {
  session: SessionDetail;
  /** Room code of this session's room; the adjust write sends it. */
  roomCode: string;
  player: Player;
  onClose: () => void;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  // Draft autosave per session + player, same rules as the other
  // forms: restore on reopen, 7-day expiry, cleared on a real save.
  const draftKey = adjustDraftKey(props.session.id, props.player.id);
  const [draft] = useState(() => loadDraft<AdjustDraftData>(draftKey));
  const [restoredAt, setRestoredAt] = useState<number | null>(
    draft?.savedAt ?? null,
  );
  const [sign, setSign] = useState<1 | -1>(
    draft?.data.sign === -1 ? -1 : 1,
  );
  const [digits, setDigits] = useState(
    typeof draft?.data.digits === "string" ? draft.data.digits : "",
  );
  const [note, setNote] = useState(
    typeof draft?.data.note === "string" ? draft.data.note : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const isDirty = sign !== 1 || digits !== "" || note !== "";
  useBeforeUnloadWarning(isDirty);

  const wasDirtyRef = useRef(false);
  useEffect(() => {
    if (isDirty) {
      wasDirtyRef.current = true;
      saveDraft<AdjustDraftData>(draftKey, { sign, digits, note });
    } else if (wasDirtyRef.current) {
      // Only clear after this instance was dirty once (see the
      // record-hand sheet for why a pristine open must not clear).
      clearDraft(draftKey);
    }
    // draftKey is fixed for this sheet instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sign, digits, note, isDirty]);

  const discardDraft = () => {
    clearDraft(draftKey);
    setRestoredAt(null);
    setSign(1);
    setDigits("");
    setNote("");
    setError(null);
  };

  const handleCloseRequest = () => {
    if (isDirty) {
      setConfirmDiscard(true);
    } else {
      props.onClose();
    }
  };

  const adjust = useMutation({
    mutationFn: async () =>
      await api.adjustBalance({
        session_id: props.session.id,
        room_code: props.roomCode,
        player_id: props.player.id,
        amount: sign * (Number(digits) || 0),
        note: note.trim() ? note.trim() : undefined,
      }),
    onSuccess: () => {
      // Saved for real — the draft of this form must not come back.
      clearDraft(draftKey);
      void queryClient.invalidateQueries({
        queryKey: ["session", props.session.id],
      });
      props.onSaved();
    },
    onError: (e) => {
      playError();
      setError(e.message);
    },
  });

  const submit = () => {
    if (!Number(digits)) {
      playError();
      setError("Nhập số tiền cần chỉnh đã.");
      return;
    }
    setError(null);
    adjust.mutate();
  };

  return (
    <Sheet title={`Chỉnh tay — ${props.player.name}`} onClose={handleCloseRequest}>
      <DraftNotice
        restoredAt={restoredAt}
        dirty={isDirty}
        onDiscard={discardDraft}
      />
      <p className="mb-3 text-sm font-semibold text-[var(--dim)]">
        Số dư hiện tại: <BalanceText value={props.player.balance} />
      </p>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          data-sfx="select"
          onClick={() => setSign(1)}
          aria-label="Cộng tiền"
          aria-pressed={sign === 1}
          className={`rounded-2xl px-4 py-3 text-xl font-black ${
            sign === 1
              ? "bg-[var(--color-won)] text-white"
              : "bg-[#e8f5ec] text-[var(--color-won)]"
          }`}
        >
          + Cộng
        </button>
        <button
          type="button"
          data-sfx="select"
          onClick={() => setSign(-1)}
          aria-label="Trừ tiền"
          aria-pressed={sign === -1}
          className={`rounded-2xl px-4 py-3 text-xl font-black ${
            sign === -1
              ? "bg-[var(--color-debt)] text-white"
              : "bg-[#ffe1e1] text-[var(--color-debt)]"
          }`}
        >
          − Trừ
        </button>
      </div>
      <AmountInput
        label="Số tiền chỉnh"
        digits={digits}
        onDigits={setDigits}
        fieldProps={{ ...FIELDS.adjustBalance.amount }}
      />
      <div className="mb-4 mt-4">
        <label
          htmlFor="Lý do chỉnh"
          className="mb-1 block text-sm font-bold text-[var(--color-bark)]"
        >
          Lý do (không bắt buộc)
        </label>
        <input
          id="Lý do chỉnh"
          aria-label="Lý do chỉnh"
          {...FIELDS.adjustBalance.note}
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="VD: ghi nhầm ván trước"
          className="w-full rounded-2xl border-2 border-[var(--border)] bg-white px-4 py-3 text-base font-semibold outline-none focus:border-[var(--color-flame)]"
        />
      </div>
      {error ? (
        <p className="mb-3 rounded-2xl bg-[#ffe1e1] px-4 py-3 text-sm font-bold text-[var(--color-debt)]">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        data-sfx="confirm"
        onClick={submit}
        disabled={adjust.isPending}
        className="brand-gradient w-full rounded-3xl border-b-4 border-[var(--color-bark)] px-5 py-4 text-center shadow disabled:opacity-60"
      >
        <span className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
          {adjust.isPending ? "Đang lưu…" : "Lưu chỉnh tay ✓"}
        </span>
      </button>
      {confirmDiscard ? (
        <ConfirmDialog
          message="Đang chỉnh tay dở — đóng lại thì số tiền đã nhập mất (bản nháp cũng bị xóa)."
          confirmLabel="Bỏ và đóng"
          confirmSfx="delete"
          onConfirm={() => {
            discardDraft();
            setConfirmDiscard(false);
            props.onClose();
          }}
          onCancel={() => setConfirmDiscard(false)}
        />
      ) : null}
    </Sheet>
  );
}

// ---------- voice entry ----------

interface VoiceResultEvent {
  results: { [index: number]: { [index: number]: { transcript: string } } };
}
interface VoiceRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: VoiceResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type VoiceRecognitionCtor = new () => VoiceRecognition;

function getRecognitionCtor(): VoiceRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: VoiceRecognitionCtor;
    webkitSpeechRecognition?: VoiceRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function VoiceControl(props: {
  session: SessionDetail;
  onParsed: (parsed: ParsedVoice) => void;
}) {
  const [supported] = useState(() => getRecognitionCtor() !== null);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const recognitionRef = useRef<VoiceRecognition | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // already stopped
      }
    };
  }, []);

  if (!supported) return null;

  const startListening = () => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    setFailed(null);
    setHeard(null);
    const rec = new Ctor();
    recognitionRef.current = rec;
    rec.lang = "vi-VN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      setHeard(transcript);
      const parsed = parseVoiceTranscript(transcript, props.session.players);
      if (parsed) {
        props.onParsed(parsed);
      } else {
        setFailed(
          `Chưa hiểu câu "${transcript}". Nói kiểu: "Phong thắng 50 nghìn" nhé.`,
        );
      }
    };
    rec.onerror = () =>
      setFailed("Không nghe được — kiểm tra quyền micro rồi thử lại.");
    rec.onend = () => setListening(false);
    try {
      rec.start();
      setListening(true);
    } catch {
      setFailed("Micro chưa sẵn sàng, thử lại sau một nhịp.");
    }
  };

  return (
    <div className="w-full">
      <button
        type="button"
        onClick={startListening}
        disabled={listening}
        aria-label="Ghi ván bằng giọng nói"
        className={`w-full rounded-3xl border-2 px-5 py-3.5 text-center ${
          listening
            ? "animate-pulse border-[var(--color-debt)] bg-[#ffe1e1]"
            : "border-[var(--color-bark)] bg-[var(--surface)]"
        }`}
      >
        <span className="flex items-center justify-center gap-2 font-[family-name:var(--font-display)] text-xl font-black tracking-widest text-[var(--color-bark)]">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-6 w-6 shrink-0"
          >
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" x2="12" y1="19" y2="22" />
          </svg>
          {listening ? "Đang nghe… nói đi!" : "VOICE"}
        </span>
      </button>
      {heard && !failed ? (
        <p className="mt-2 text-center text-sm font-semibold text-[var(--dim)]">
          Đã nghe: "{heard}"
        </p>
      ) : null}
      {failed ? (
        <p className="mt-2 rounded-2xl bg-[#ffe1e1] px-4 py-3 text-sm font-bold text-[var(--color-debt)]">
          {failed}
        </p>
      ) : null}
    </div>
  );
}

// ---------- settlement ----------

function SettlementPanel(props: { session: SessionDetail }) {
  const transfers = useMemo(
    () => computeSettlement(props.session.players),
    [props.session],
  );
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const doCopy = async () => {
    const ok = await copyText(
      buildSettlementMessage(props.session, transfers),
    );
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) window.setTimeout(() => setCopied(false), 2500);
  };

  return (
    <section
      aria-label="Chốt ván"
      className="rounded-3xl border-2 border-[var(--color-bark)] bg-[var(--surface)] p-4 shadow"
    >
      <h2 className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
        💰 Chốt ván — ai trả ai
      </h2>
      <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
        Đã tính gọn nhất: {transfers.length} lần trả cho cả bàn.
      </p>
      {transfers.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-[#e8f5ec] px-4 py-3 text-base font-bold text-[var(--color-won)]">
          Không ai nợ ai — hòa cả bàn! 🎉
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {transfers.map((t, i) => (
            <li
              key={`${t.fromId}-${t.toId}-${i}`}
              className="flex items-center justify-between gap-3 rounded-2xl bg-[#fff3da] px-4 py-3"
            >
              <span className="flex min-w-0 items-center gap-2 text-base font-bold text-[var(--text)]">
                <PlayerAvatar avatarId={t.fromAvatarId} size={36} />
                <span className="truncate">{t.fromName}</span>
                <span className="shrink-0 text-[var(--color-flame)]">→</span>
                <PlayerAvatar avatarId={t.toAvatarId} size={36} />
                <span className="truncate">{t.toName}</span>
              </span>
              <span className="text-lg font-extrabold tabular-nums text-[var(--color-bark)]">
                {formatMoney(t.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        <p className="mb-2 text-sm font-bold text-[var(--color-bark)]">
          Kết quả từng người
        </p>
        <ul className="flex flex-col gap-1.5">
          {[...props.session.players]
            .sort((a, b) => b.balance - a.balance)
            .map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between text-base font-semibold"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <PlayerAvatar avatarId={p.avatar_id} size={32} />
                  <span className="truncate">{p.name}</span>
                </span>
                <BalanceText value={p.balance} />
              </li>
            ))}
        </ul>
      </div>
      <button
        type="button"
        data-sfx="confirm"
        onClick={() => void doCopy()}
        className="brand-gradient mt-4 w-full rounded-3xl border-b-4 border-[var(--color-bark)] px-5 py-3.5 text-center shadow"
      >
        <span className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)]">
          {copied ? "✅ Đã chép! Dán vào Zalo thôi" : "📋 Chép tin nhắn"}
        </span>
      </button>
      {copyFailed ? (
        <p className="mt-2 text-center text-sm font-bold text-[var(--color-debt)]">
          Chép tự động không được — thử lại nhé.
        </p>
      ) : null}
    </section>
  );
}

// ---------- chuong picker ----------

/** Sheet to pick / hand-change who holds the chuong seat. */
function ChuongPickerSheet(props: {
  session: SessionDetail;
  onPick: (playerId: number) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="Chọn chương" onClose={props.onClose}>
      <p className="mb-3 text-sm font-semibold text-[var(--dim)]">
        Người cầm chương sẽ đấu với cả bàn trong ván tới. Ai thắng 10 điểm
        sẽ tự cướp chương, còn đổi tay ở đây khi cần.
      </p>
      <ul className="flex flex-col gap-2">
        {props.session.players.map((p) => {
          const isCurrent = props.session.chuong_player_id === p.id;
          return (
            <li key={p.id}>
              <button
                type="button"
                data-sfx="select"
                onClick={() => props.onPick(p.id)}
                aria-label={`Chọn ${p.name} cầm chương`}
                aria-pressed={isCurrent}
                className={`flex w-full items-center gap-2.5 rounded-2xl px-4 py-3 text-left ${
                  isCurrent
                    ? "bg-[#fff3da] ring-2 ring-[var(--color-flame)]"
                    : "bg-white ring-1 ring-[var(--border)]"
                }`}
              >
                <PlayerAvatar avatarId={p.avatar_id} size={40} />
                <span className="min-w-0 flex-1 truncate text-lg font-bold text-[var(--text)]">
                  {p.name}
                </span>
                {isCurrent ? <ChuongBadge /> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

// ---------- session (table) screen ----------

function SessionScreen(props: {
  sessionId: number;
  /** Room code, known from the join/create step; getSession also returns
      it on the session itself. Shown small so it can be re-shared.
      Required: every session-scoped action sends it (else the server
      answers room_not_found). */
  roomCode: string;
  onBack: () => void;
  onNew: () => void;
}) {
  const queryClient = useQueryClient();
  const sessionQuery = useQuery({
    queryKey: ["session", props.sessionId],
    queryFn: () =>
      api.getSession({ session_id: props.sessionId, room_code: props.roomCode }),
  });
  const session = sessionQuery.data?.session ?? null;

  const [sheet, setSheet] = useState<"hand" | "settlement" | null>(null);
  const [editHand, setEditHand] = useState<Hand | null>(null);
  const [chainNotice, setChainNotice] = useState<string | null>(null);
  const [adjustPlayer, setAdjustPlayer] = useState<Player | null>(null);
  const [voiceParsed, setVoiceParsed] = useState<ParsedVoice | null>(null);
  const [handToDelete, setHandToDelete] = useState<Hand | null>(null);
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState("");
  const [newPlayerAvatarId, setNewPlayerAvatarId] =
    useState(DEFAULT_AVATAR_ID);
  const [addPlayerPicker, setAddPlayerPicker] = useState(false);
  const [avatarTarget, setAvatarTarget] = useState<Player | null>(null);
  const [showChuongPicker, setShowChuongPicker] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: ["session", props.sessionId],
    });
  };

  const [roomCodeCopied, setRoomCodeCopied] = useState(false);
  const copyRoomCode = async (code: string) => {
    if (!(await copyText(code))) return;
    setRoomCodeCopied(true);
    window.setTimeout(() => setRoomCodeCopied(false), 2000);
  };

  const deleteHand = useMutation({
    mutationFn: async (handId: number) =>
      await api.deleteHand({
        session_id: props.sessionId,
        room_code: props.roomCode,
        hand_id: handId,
      }),
    onSuccess: () => {
      invalidate();
      setHandToDelete(null);
    },
    onError: (e) => {
      playError();
      setHandToDelete(null);
      setActionError(e.message);
    },
  });

  const setStatus = useMutation({
    mutationFn: async (status: "active" | "settled") =>
      await api.setSessionStatus({
        session_id: props.sessionId,
        room_code: props.roomCode,
        status,
      }),
    onSuccess: (_data, status) => {
      if (status === "settled") playSettle();
      invalidate();
      setConfirmEnd(false);
    },
    onError: (e) => {
      playError();
      setConfirmEnd(false);
      setActionError(e.message);
    },
  });

  const addPlayer = useMutation({
    mutationFn: async (name: string) =>
      await api.addPlayer({
        session_id: props.sessionId,
        room_code: props.roomCode,
        name,
        avatar_id: newPlayerAvatarId,
      }),
    onSuccess: () => {
      invalidate();
      setNewPlayerName("");
      setNewPlayerAvatarId(DEFAULT_AVATAR_ID);
      setShowAddPlayer(false);
    },
    onError: (e) => {
      playError();
      setActionError(e.message);
    },
  });

  const setAvatar = useMutation({
    mutationFn: async (input: { playerId: number; avatarId: number }) =>
      await api.setPlayerAvatar({
        session_id: props.sessionId,
        room_code: props.roomCode,
        player_id: input.playerId,
        avatar_id: input.avatarId,
      }),
    onSuccess: () => {
      invalidate();
      setAvatarTarget(null);
    },
    onError: (e) => {
      playError();
      setAvatarTarget(null);
      setActionError(e.message);
    },
  });

  const setChuong = useMutation({
    mutationFn: async (playerId: number) =>
      await api.setChuong({
        session_id: props.sessionId,
        room_code: props.roomCode,
        player_id: playerId,
      }),
    onSuccess: () => {
      invalidate();
      setShowChuongPicker(false);
    },
    onError: (e) => {
      playError();
      setShowChuongPicker(false);
      setActionError(e.message);
    },
  });

  if (sessionQuery.isPending) {
    return (
      <div className="isolate mx-auto flex min-h-dvh w-full max-w-md items-center justify-center px-4 pt-safe">
        <FallingDecor />
        <p className="text-lg font-bold text-[var(--color-bark)]">
          Đang mở bàn…
        </p>
      </div>
    );
  }
  if (!session) {
    return (
      <div className="isolate mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-4 pt-safe">
        <FallingDecor />
        <p className="text-lg font-bold text-[var(--color-bark)]">
          Ván này không còn nữa.
        </p>
        <button
          type="button"
          data-sfx="close"
          onClick={props.onBack}
          className="rounded-2xl bg-[var(--surface)] px-5 py-3 font-bold shadow"
        >
          ← Quay lại
        </button>
      </div>
    );
  }

  const active = session.status === "active";
  // Prefer the code the server returns on the session; fall back to the
  // code used to join/create this room.
  const roomCode = session.room_code || props.roomCode || null;
  const realHands = session.hands.filter((h) => h.kind === "hand");
  const settlementVisible = sheet === "settlement" || !active;

  return (
    <div className="isolate mx-auto min-h-dvh w-full max-w-md px-4 pb-12 pt-safe">
      <FallingDecor />
      {/* header */}
      <div className="flex items-center gap-3 py-4">
        <button
          type="button"
          data-sfx="close"
          onClick={props.onBack}
          aria-label="Quay lại"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-xl font-black text-[var(--color-bark)] shadow"
        >
          ←
        </button>
        <div className="min-w-0">
          <h1 className="truncate font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
            {session.name}
          </h1>
          <p className="text-xs font-semibold text-[var(--dim)]">
            {formatDateTime(session.created_at)} · Mức cược{" "}
            {formatMoney(session.base_bet)}
            {!active ? " · ĐÃ CHỐT" : ""}
          </p>
          {roomCode ? (
            <p className="mt-1 flex items-center gap-2 text-xs font-bold text-[var(--dim)]">
              <span>
                Mã phòng:{" "}
                <span className="tracking-[0.2em]">{roomCode}</span>
              </span>
              <button
                type="button"
                data-sfx="tap"
                onClick={() => void copyRoomCode(roomCode)}
                aria-label="Sao chép mã phòng"
                className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-black text-[var(--color-bark)] shadow ring-1 ring-[var(--border)]"
              >
                {roomCodeCopied ? "✓ Đã sao chép" : "📋 Sao chép"}
              </button>
            </p>
          ) : null}
        </div>
      </div>

      {/* totals */}
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-[var(--color-bark)] px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--color-sun)]">
            Tổng tiền đã chơi
          </p>
          <p className="font-[family-name:var(--font-display)] text-3xl font-black tabular-nums text-white">
            {formatMoney(session.total_pot)}
          </p>
        </div>
        <div className="rounded-3xl bg-[var(--surface)] px-4 py-3 shadow">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
            Số ván đã ghi
          </p>
          <p className="font-[family-name:var(--font-display)] text-3xl font-black tabular-nums text-[var(--color-bark)]">
            {session.hand_count} ván
          </p>
        </div>
      </div>

      {/* players */}
      <section aria-label="Người chơi và số dư">
        <ul className="flex flex-col gap-2">
          {session.players.map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between gap-3 rounded-3xl bg-[var(--surface)] px-4 py-3 shadow"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  data-sfx="open"
                  onClick={() => setAvatarTarget(p)}
                  aria-label={`Đổi avatar của ${p.name} (đang là ${avatarById(p.avatar_id).name})`}
                  className="shrink-0 rounded-full ring-2 ring-[var(--color-flame)] ring-offset-1"
                >
                  <PlayerAvatar avatarId={p.avatar_id} size={44} />
                </button>
                <span className="min-w-0 truncate text-lg font-bold text-[var(--text)]">
                  {p.name}
                </span>
                {session.chuong_player_id === p.id ? <ChuongBadge /> : null}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <BalanceText value={p.balance} big />
                {active ? (
                  <button
                    type="button"
                    data-sfx="open"
                    onClick={() => setAdjustPlayer(p)}
                    aria-label={`Chỉnh tay số dư của ${p.name}`}
                    className="rounded-full bg-[#fff3da] px-3.5 py-2 text-sm font-bold text-[var(--color-bark)]"
                  >
                    ± Chỉnh
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {active && session.players.length < 10 ? (
          showAddPlayer ? (
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                data-sfx="open"
                onClick={() => setAddPlayerPicker(true)}
                aria-label={`Chọn avatar cho người vào sau (đang là ${avatarById(newPlayerAvatarId).name})`}
                className="shrink-0 rounded-full ring-2 ring-[var(--color-flame)] ring-offset-1"
              >
                <PlayerAvatar avatarId={newPlayerAvatarId} size={48} />
              </button>
              <input
                {...FIELDS.addPlayer.name}
                type="text"
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
                placeholder="Tên người vào sau"
                aria-label="Tên người chơi vào sau"
                className="w-full rounded-2xl border-2 border-[var(--border)] bg-white px-4 py-3 text-base font-semibold outline-none focus:border-[var(--color-flame)]"
              />
              <button
                type="button"
                data-sfx="confirm"
                onClick={() => {
                  if (newPlayerName.trim()) {
                    setActionError(null);
                    addPlayer.mutate(newPlayerName.trim());
                  } else {
                    playError();
                    setActionError("Nhập tên người vào sau đã.");
                  }
                }}
                className="shrink-0 rounded-2xl bg-[var(--color-flame)] px-4 py-3 font-bold text-white"
              >
                Thêm
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-sfx="open"
              onClick={() => setShowAddPlayer(true)}
              className="mt-2 w-full rounded-2xl border-2 border-dashed border-[var(--color-flame)] bg-[#fff3da] px-4 py-2.5 text-sm font-bold text-[var(--color-bark)]"
            >
              + Thêm người chơi (vào sau, số dư 0đ)
            </button>
          )
        ) : null}
      </section>

      {/* chuong banner / picker entry */}
      {session.chuong_player_id ? (
        <div className="mt-3 flex items-center gap-2.5 rounded-3xl bg-[#fff3da] px-4 py-3 ring-2 ring-[var(--color-sun)]">
          <span className="text-sm font-bold text-[var(--color-bark)]">
            👑 {session.chuong_player_name} đang cầm chương
          </span>
          {active ? (
            <button
              type="button"
              data-sfx="open"
              onClick={() => setShowChuongPicker(true)}
              aria-label="Đổi chương"
              className="ml-auto shrink-0 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-bold text-[var(--color-bark)] shadow"
            >
              Đổi chương
            </button>
          ) : null}
        </div>
      ) : active ? (
        <div className="mt-3 rounded-3xl bg-[#ffe1e1] px-4 py-3">
          <p className="text-sm font-bold text-[var(--color-debt)]">
            Ván này chưa có chương — chọn ai cầm chương để bắt đầu ghi ván.
          </p>
          <button
            type="button"
            data-sfx="open"
            onClick={() => setShowChuongPicker(true)}
            aria-label="Chọn chương"
            className="brand-gradient mt-2 w-full rounded-2xl border-b-4 border-[var(--color-bark)] px-4 py-2.5 text-center"
          >
            <span className="font-[family-name:var(--font-display)] text-lg font-black text-[var(--color-bark)]">
              👑 Chọn chương
            </span>
          </button>
        </div>
      ) : null}

      {actionError ? (
        <p className="mt-3 rounded-2xl bg-[#ffe1e1] px-4 py-3 text-sm font-bold text-[var(--color-debt)]">
          {actionError}
        </p>
      ) : null}

      {chainNotice ? (
        <div className="mt-3 flex items-start gap-2 rounded-2xl bg-[#ffe9c9] px-4 py-3">
          <p className="min-w-0 flex-1 text-sm font-bold text-[var(--color-bark)]">
            ⚠️ {chainNotice}
          </p>
          <button
            type="button"
            data-sfx="close"
            onClick={() => setChainNotice(null)}
            aria-label="Đóng cảnh báo chuỗi chương"
            className="shrink-0 rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-black text-[var(--color-bark)]"
          >
            ✕
          </button>
        </div>
      ) : null}

      {/* actions */}
      {active ? (
        <div className="mt-4 flex flex-col gap-3">
          <button
            type="button"
            data-sfx="open"
            onClick={() => setSheet("hand")}
            className="brand-gradient w-full rounded-3xl border-b-4 border-[var(--color-bark)] px-5 py-4 text-center shadow-lg"
          >
            <span className="font-[family-name:var(--font-display)] text-2xl font-black text-[var(--color-bark)]">
              ✍️ Ghi ván
            </span>
          </button>
          <VoiceControl
            session={session}
            onParsed={(parsed) => setVoiceParsed(parsed)}
          />
          {!settlementVisible ? (
            <button
              type="button"
              data-sfx="open"
              onClick={() => setSheet("settlement")}
              className="w-full rounded-3xl border-2 border-[var(--color-bark)] bg-[var(--surface)] px-5 py-3.5 text-center"
            >
              <span className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)]">
                💰 Xem chốt ván
              </span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* settlement */}
      {settlementVisible ? (
        <div className="mt-4 flex flex-col gap-3">
          <SettlementPanel session={session} />
          {active ? (
            <>
              <button
                type="button"
                data-sfx="close"
                onClick={() => setSheet(null)}
                className="w-full rounded-2xl bg-[#fff3da] px-4 py-3 text-sm font-bold text-[var(--color-bark)]"
              >
                Chơi tiếp, chưa chốt
              </button>
              <button
                type="button"
                data-sfx="open"
                onClick={() => setConfirmEnd(true)}
                className="w-full rounded-3xl bg-[var(--color-bark)] px-5 py-3.5 text-center"
              >
                <span className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-sun)]">
                  🏁 Chốt & đóng ván này
                </span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-sfx="confirm"
                onClick={() => setStatus.mutate("active")}
                disabled={setStatus.isPending}
                className="w-full rounded-3xl border-2 border-[var(--color-bark)] bg-[var(--surface)] px-5 py-3.5 text-center disabled:opacity-60"
              >
                <span className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)]">
                  ↩️ Mở lại ván
                </span>
              </button>
              <button
                type="button"
                data-sfx="open"
                onClick={props.onNew}
                className="brand-gradient w-full rounded-3xl border-b-4 border-[var(--color-bark)] px-5 py-3.5 text-center shadow"
              >
                <span className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)]">
                  🃏 Ván mới
                </span>
              </button>
            </>
          )}
        </div>
      ) : null}

      {/* hand history */}
      <section aria-label="Lịch sử từng ván" className="mt-6">
        <h2 className="mb-2 font-[family-name:var(--font-display)] text-xl font-black text-[var(--color-bark)]">
          Lịch sử từng ván
        </h2>
        {session.hands.length === 0 ? (
          <p className="rounded-2xl bg-[var(--surface)] px-4 py-4 text-sm font-semibold text-[var(--dim)] shadow">
            Chưa ghi ván nào. Bấm "Ghi ván" sau ván đầu tiên nhé.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {session.hands.map((h) => {
              const handNumber =
                h.kind === "hand"
                  ? realHands.length - realHands.findIndex((x) => x.id === h.id)
                  : null;
              return (
                <li
                  key={h.id}
                  className="flex items-start justify-between gap-3 rounded-2xl bg-[var(--surface)] px-4 py-3 shadow"
                >
                  <PlayerAvatar
                    avatarId={
                      session.players.find((p) => p.id === h.winner_id)
                        ?.avatar_id ?? DEFAULT_AVATAR_ID
                    }
                    size={40}
                  />
                  <div className="min-w-0 flex-1">
                    {h.kind === "hand" && h.results.length > 0 ? (
                      <>
                        <p className="text-base font-bold text-[var(--text)]">
                          Ván {handNumber} · Chương {h.chuong_name} · Cược{" "}
                          {formatMoney(h.bet ?? 0)}
                          {h.steal_bet !== null &&
                          h.steal_bet !== h.bet ? (
                            <> · Cướp đặt {formatMoney(h.steal_bet)}</>
                          ) : null}
                          {h.chuong_win10 ? (
                            <> · 👑 Chương 10 điểm ×2</>
                          ) : null}{" "}
                          · {formatTime(h.created_at)}
                        </p>
                        <ul className="mt-1 flex flex-col gap-0.5">
                          {h.results.map((r) => (
                            <li
                              key={r.player_id}
                              className="flex items-center justify-between gap-2 text-sm font-semibold text-[var(--text)]"
                            >
                              <span className="min-w-0 truncate">
                                {r.player_name} —{" "}
                                {resultDisplayLabel(r.result, h.chuong_win10)}
                                {r.result === "win10steal" ||
                                (r.result === "win10" &&
                                  h.steal_player_id === r.player_id)
                                  ? " · 👑 cướp chương"
                                  : ""}
                              </span>
                              <BalanceText value={r.amount} />
                            </li>
                          ))}
                          <li className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-0.5 text-sm font-bold text-[var(--text)]">
                            <span className="min-w-0 truncate">
                              Chương {h.chuong_name} (tổng ván)
                            </span>
                            <BalanceText value={h.chuong_delta} />
                          </li>
                        </ul>
                      </>
                    ) : h.kind === "hand" ? (
                      <>
                        <p className="text-base font-bold text-[var(--text)]">
                          Ván {handNumber} · {h.winner_name} thắng{" "}
                          {formatMoney(h.pot)}
                        </p>
                        <p className="truncate text-xs font-medium text-[var(--dim)]">
                          {h.participant_ids.length === session.players.length
                            ? "Cả bàn"
                            : h.participant_names.join(", ")}{" "}
                          · {formatTime(h.created_at)}
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-base font-bold text-[var(--text)]">
                          Chỉnh tay · {h.winner_name}{" "}
                          <BalanceText value={h.pot} />
                        </p>
                        <p className="truncate text-xs font-medium text-[var(--dim)]">
                          {h.note ? `${h.note} · ` : ""}
                          {formatTime(h.created_at)}
                        </p>
                      </>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col gap-2">
                    {h.kind === "hand" && h.results.length > 0 ? (
                      <button
                        type="button"
                        data-sfx="open"
                        onClick={() => {
                          setChainNotice(null);
                          setEditHand(h);
                        }}
                        aria-label={`Sửa ván ${handNumber}`}
                        className="rounded-full bg-[#fff3da] px-3.5 py-2 text-sm font-bold text-[var(--color-bark)] ring-1 ring-[var(--border)]"
                      >
                        ✏️ Sửa
                      </button>
                    ) : null}
                    {active ? (
                      <button
                        type="button"
                        onClick={() => setHandToDelete(h)}
                        aria-label={`Xóa ${h.kind === "hand" ? `ván ${handNumber}` : "lần chỉnh tay"} của ${h.winner_name}`}
                        className="flex h-10 w-10 items-center justify-center self-end rounded-full bg-[#ffe1e1] text-base font-black text-[var(--color-debt)]"
                      >
                        🗑
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* sheets & dialogs */}
      {sheet === "hand" ? (
        <RecordHandSheet
          session={session}
          roomCode={props.roomCode}
          onClose={() => setSheet(null)}
          onSaved={() => setSheet(null)}
        />
      ) : null}
      {editHand ? (
        <RecordHandSheet
          session={session}
          roomCode={props.roomCode}
          editHand={editHand}
          editHandNumber={
            editHand.kind === "hand"
              ? realHands.length -
                realHands.findIndex((x) => x.id === editHand.id)
              : null
          }
          onClose={() => setEditHand(null)}
          onSaved={() => setEditHand(null)}
          onChainWarning={(msg) => setChainNotice(msg)}
        />
      ) : null}
      {voiceParsed ? (
        <RecordHandSheet
          session={session}
          roomCode={props.roomCode}
          initial={{
            bet: voiceParsed.amount,
            presetPlayerId:
              voiceParsed.playerId !== session.chuong_player_id
                ? voiceParsed.playerId
                : undefined,
            presetResult: "win",
          }}
          onClose={() => setVoiceParsed(null)}
          onSaved={() => setVoiceParsed(null)}
        />
      ) : null}
      {showChuongPicker ? (
        <ChuongPickerSheet
          session={session}
          onPick={(playerId) => setChuong.mutate(playerId)}
          onClose={() => setShowChuongPicker(false)}
        />
      ) : null}
      {adjustPlayer ? (
        <AdjustSheet
          session={session}
          roomCode={props.roomCode}
          player={adjustPlayer}
          onClose={() => setAdjustPlayer(null)}
          onSaved={() => setAdjustPlayer(null)}
        />
      ) : null}
      {handToDelete ? (
        <ConfirmDialog
          message={
            handToDelete.kind === "hand"
              ? handToDelete.results.length > 0
                ? `Xóa ván này (chương ${handToDelete.chuong_name ?? handToDelete.winner_name})? Số dư cả bàn sẽ tính lại${
                    handToDelete.steal_player_id !== null
                      ? ", và nếu đây là ván mới nhất thì chương quay lại người cũ"
                      : ""
                  }.`
                : `Xóa ván này của ${handToDelete.winner_name} (${formatMoney(handToDelete.pot)})? Số dư cả bàn sẽ tính lại.`
              : `Xóa lần chỉnh tay này của ${handToDelete.winner_name}? Số dư sẽ tính lại.`
          }
          confirmLabel="Xóa"
          confirmSfx="delete"
          onConfirm={() => deleteHand.mutate(handToDelete.id)}
          onCancel={() => setHandToDelete(null)}
        />
      ) : null}
      {avatarTarget ? (
        <AvatarPickerSheet
          currentId={avatarTarget.avatar_id}
          playerLabel={avatarTarget.name}
          onPick={(avatarId) =>
            setAvatar.mutate({ playerId: avatarTarget.id, avatarId })
          }
          onClose={() => setAvatarTarget(null)}
        />
      ) : null}
      {addPlayerPicker ? (
        <AvatarPickerSheet
          currentId={newPlayerAvatarId}
          playerLabel={newPlayerName.trim() || "người vào sau"}
          onPick={(avatarId) => {
            setNewPlayerAvatarId(avatarId);
            setAddPlayerPicker(false);
          }}
          onClose={() => setAddPlayerPicker(false)}
        />
      ) : null}
      {confirmEnd ? (
        <ConfirmDialog
          message="Chốt và đóng ván này? Sau khi đóng vẫn mở lại được nếu cần."
          confirmLabel="Chốt ván"
          confirmSfx="confirm"
          onConfirm={() => setStatus.mutate("settled")}
          onCancel={() => setConfirmEnd(false)}
        />
      ) : null}
    </div>
  );
}

// ---------- history ----------

function HistoryScreen(props: {
  recentCodes: string[];
  onOpen: (code: string) => void;
  onBack: () => void;
  onRemoveCode: (code: string) => void;
}) {
  const queryClient = useQueryClient();
  const [toDelete, setToDelete] = useState<{
    code: string;
    session: SessionDetail;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // No server-side list anymore (public rooms are entered by code only):
  // each recent code on this device is resolved back to its session
  // through joinRoom, so the rows look exactly like before.
  const roomQueries = useQueries({
    queries: props.recentCodes.map((code) => ({
      queryKey: ["room", code],
      queryFn: () => api.joinRoom({ room_code: code }),
    })),
  });

  const deleteSession = useMutation({
    mutationFn: async (input: { code: string; sessionId: number }) =>
      await api.deleteSession({
        session_id: input.sessionId,
        room_code: input.code,
      }),
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: ["room", input.code] });
      props.onRemoveCode(input.code);
      setToDelete(null);
    },
    onError: (e) => {
      playError();
      setToDelete(null);
      setError(e.message);
    },
  });

  return (
    <div className="isolate mx-auto min-h-dvh w-full max-w-md px-4 pb-10 pt-safe">
      <FallingDecor />
      <div className="flex items-center gap-3 py-4">
        <button
          type="button"
          data-sfx="close"
          onClick={props.onBack}
          aria-label="Quay lại"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface)] text-xl font-black text-[var(--color-bark)] shadow"
        >
          ←
        </button>
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-black text-[var(--color-bark)]">
          Lịch sử ván
        </h1>
      </div>

      {error ? (
        <p className="mb-3 rounded-2xl bg-[#ffe1e1] px-4 py-3 text-sm font-bold text-[var(--color-debt)]">
          {error}
        </p>
      ) : null}

      {props.recentCodes.length === 0 ? (
        <p className="rounded-3xl bg-[var(--surface)] px-5 py-6 text-center text-base font-semibold text-[var(--dim)] shadow">
          Chưa có ván nào. Lập ván mới rồi chơi thôi! 🃏
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {props.recentCodes.map((code, i) => {
            const q = roomQueries[i];
            const s = q?.data?.session ?? null;
            return (
              <li
                key={code}
                className="flex items-stretch gap-2 rounded-3xl bg-[var(--surface)] p-4 shadow"
              >
                {s ? (
                  <button
                    type="button"
                    data-sfx="open"
                    onClick={() => props.onOpen(code)}
                    aria-label={`Xem chi tiết ${s.name}`}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="flex items-center gap-2">
                      <span className="truncate text-lg font-bold text-[var(--text)]">
                        {s.name}
                      </span>
                      {s.status === "active" ? (
                        <span className="shrink-0 rounded-full bg-[#e8f5ec] px-2 py-0.5 text-xs font-black text-[var(--color-won)]">
                          ĐANG CHƠI
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-[#f3e9d2] px-2 py-0.5 text-xs font-black text-[var(--dim)]">
                          ĐÃ CHỐT
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-sm font-medium text-[var(--dim)]">
                      {formatDate(s.created_at)} · {s.player_count} người ·{" "}
                      {s.hand_count} ván · Tổng {formatMoney(s.total_pot)}
                      {s.chuong_player_name
                        ? ` · 👑 ${s.chuong_player_name}`
                        : ""}
                    </span>
                    {s.biggest_winner_name ? (
                      <span className="mt-0.5 block text-sm font-semibold text-[var(--color-won)]">
                        🏆 Thắng đậm nhất: {s.biggest_winner_name}{" "}
                        {formatSigned(s.biggest_winner_amount)}
                      </span>
                    ) : null}
                    <span className="mt-0.5 block text-xs font-bold text-[var(--dim)]">
                      Mã phòng:{" "}
                      <span className="tracking-[0.2em]">{code}</span>
                    </span>
                  </button>
                ) : q?.isPending ? (
                  <div className="min-w-0 flex-1">
                    <span className="block text-lg font-black tracking-[0.2em] text-[var(--text)]">
                      {code}
                    </span>
                    <span className="mt-1 block text-sm font-medium text-[var(--dim)]">
                      Đang tải…
                    </span>
                  </div>
                ) : (
                  <div className="min-w-0 flex-1">
                    <span className="block text-lg font-black tracking-[0.2em] text-[var(--text)]">
                      {code}
                    </span>
                    <span className="mt-1 block text-sm font-medium text-[var(--dim)]">
                      Bàn này không còn nữa.
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (s) {
                      setToDelete({ code, session: s });
                    } else {
                      props.onRemoveCode(code);
                    }
                  }}
                  aria-label={
                    s ? `Xóa ván ${s.name}` : `Bỏ mã phòng ${code} khỏi danh sách`
                  }
                  className="flex w-11 shrink-0 items-center justify-center rounded-2xl bg-[#ffe1e1] text-lg font-black text-[var(--color-debt)]"
                >
                  🗑
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {toDelete ? (
        <ConfirmDialog
          message={`Xóa hẳn ván "${toDelete.session.name}"? Toàn bộ lịch sử ván này sẽ mất, không khôi phục được.`}
          confirmLabel="Xóa ván"
          confirmSfx="delete"
          onConfirm={() =>
            deleteSession.mutate({
              code: toDelete.code,
              sessionId: toDelete.session.id,
            })
          }
          onCancel={() => setToDelete(null)}
        />
      ) : null}
    </div>
  );
}

// ---------- music controls ----------

const musicButtonClass =
  "flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface)] text-xl shadow-lg ring-1 ring-[var(--border)]";

/**
 * Floating music controls, top-right: skip ⏭, shuffle 🔀 and the
 * on/off 🎵/🔇 toggle (on/off and shuffle are both remembered). Every
 * time a song starts — playlist advance, a ⏭ tap, or the music coming
 * back on — its name flashes briefly under the buttons.
 */
function MusicToggle() {
  const enabled = useSyncExternalStore(
    subscribeMusicEnabled,
    isMusicEnabled,
    isMusicEnabled,
  );
  const shuffle = useSyncExternalStore(
    subscribeShuffleEnabled,
    isShuffleEnabled,
    isShuffleEnabled,
  );
  const track = useSyncExternalStore(
    subscribeCurrentTrack,
    getCurrentTrack,
    getCurrentTrack,
  );
  const [toastVisible, setToastVisible] = useState(false);
  useEffect(() => {
    if (!track) return;
    setToastVisible(true);
    const timer = window.setTimeout(() => setToastVisible(false), 2600);
    return () => window.clearTimeout(timer);
  }, [track]);
  return (
    <div className="fixed right-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-sfx="tap"
          onClick={() => nextTrack()}
          aria-label="Chuyển bài nhạc nền"
          className={musicButtonClass}
        >
          ⏭️
        </button>
        <button
          type="button"
          data-sfx="toggle"
          onClick={() => setShuffleEnabled(!shuffle)}
          aria-label={shuffle ? "Tắt phát ngẫu nhiên" : "Bật phát ngẫu nhiên"}
          aria-pressed={shuffle}
          className={
            shuffle ? `brand-gradient ${musicButtonClass}` : musicButtonClass
          }
        >
          🔀
        </button>
        <button
          type="button"
          data-sfx="toggle"
          onClick={() => setMusicEnabled(!enabled)}
          aria-label={enabled ? "Tắt nhạc nền" : "Bật nhạc nền"}
          aria-pressed={enabled}
          className={musicButtonClass}
        >
          {enabled ? "🎵" : "🔇"}
        </button>
      </div>
      {enabled && toastVisible && track ? (
        <div
          role="status"
          className="max-w-[70vw] truncate rounded-full bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold shadow-lg ring-1 ring-[var(--border)]"
        >
          🎵 {track.name}
        </div>
      ) : null}
    </div>
  );
}

// ---------- app root ----------

type View =
  | { kind: "home" }
  | { kind: "new" }
  | { kind: "history" }
  | { kind: "created"; id: number; roomCode: string }
  | { kind: "session"; id: number; roomCode: string };

export function App() {
  const [view, setView] = useState<View>({ kind: "home" });
  const [recentCodes, setRecentCodes] = useState<string[]>(() =>
    loadRecentRoomCodes(),
  );
  const [joinError, setJoinError] = useState<string | null>(null);

  const goHome = () => {
    window.history.replaceState(null, "", window.location.pathname);
    setView({ kind: "home" });
  };

  const joinRoom = useMutation({
    mutationFn: async (code: string) =>
      await api.joinRoom({ room_code: code }),
    onSuccess: (res, code) => {
      const s = res.session;
      if (!s) {
        playError();
        setJoinError("Không tìm thấy bàn. Kiểm tra lại mã phòng nhé.");
        return;
      }
      setRecentCodes(saveRecentRoomCode(code));
      setJoinError(null);
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}?room=${code}`,
      );
      setView({ kind: "session", id: s.id, roomCode: code });
    },
    onError: () => {
      playError();
      setJoinError("Không tìm thấy bàn. Kiểm tra lại mã phòng nhé.");
    },
  });

  // Deep link ?room=XXXXXX: join that room once when the app opens.
  // An invalid code reports "room not found" and stays on home.
  const deepLinkTriedRef = useRef(false);
  useEffect(() => {
    if (deepLinkTriedRef.current) return;
    deepLinkTriedRef.current = true;
    const code = normalizeRoomCode(
      new URLSearchParams(window.location.search).get("room") ?? "",
    );
    if (!code) return;
    if (!isRoomCode(code)) {
      setJoinError("Không tìm thấy bàn. Kiểm tra lại mã phòng nhé.");
      return;
    }
    joinRoom.mutate(code);
    // Runs once on mount by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Music starts only after the first touch (browser autoplay rule).
  useEffect(() => {
    armMusicOnFirstTouch();
  }, []);

  // DIVERSE sound feedback for every tap, as the user asked: each kind
  // of action gets its OWN real sound instead of one click everywhere.
  // Delegated at the document level on pointerdown — the moment the
  // finger lands, not after it lifts — so all screens and sheets are
  // covered. An element tagged data-sfx="open|close|select|lose|delete|
  // confirm|toggle|…" plays that action's sound; untagged buttons fall
  // back to the generic tap, and inputs/selects/labels to the select
  // tick (tapping a field is a choice). One pointerdown produces
  // exactly one sound, so nothing double-fires; the specific outcome
  // sounds (deal + the hand-outcome recordings on a saved hand, the
  // settle jingle, the error buzz) fire from the action handlers.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      // Unlock the shared Web Audio context inside this very gesture —
      // on iOS a context resumed outside a tap stays silent forever.
      unlockAudio();
      const target = event.target;
      if (!(target instanceof Element)) return;
      const tagged = target.closest<HTMLElement>("[data-sfx]");
      if (tagged) {
        const name = tagged.dataset.sfx ?? "";
        if (isSfxName(name)) {
          playSfx(name);
          return;
        }
      }
      if (target.closest("button, a, [role='button'], [role='option']")) {
        playTap();
        return;
      }
      if (target.closest("input, select, textarea, summary, label")) {
        playSelect();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    // Belt-and-braces unlock: some webviews fire pointer events without
    // granting media activation, so also resume on touchend/click
    // (resuming is silent — only pointerdown plays the tap sound, so
    // nothing double-fires).
    document.addEventListener("touchend", unlockAudio);
    document.addEventListener("click", unlockAudio);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("touchend", unlockAudio);
      document.removeEventListener("click", unlockAudio);
    };
  }, []);

  return (
    <div className="min-h-dvh bg-[var(--bg)] font-[family-name:var(--font-body)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <MusicToggle />
      {view.kind === "home" ? (
        <HomeScreen
          recentCodes={recentCodes}
          joinError={joinError}
          joining={joinRoom.isPending}
          onJoin={(code) => {
            setJoinError(null);
            joinRoom.mutate(code);
          }}
          onNew={() => setView({ kind: "new" })}
          onHistory={() => setView({ kind: "history" })}
        />
      ) : view.kind === "new" ? (
        <NewSessionScreen
          onBack={goHome}
          onCreated={(id, roomCode) => {
            setRecentCodes(saveRecentRoomCode(roomCode));
            setView({ kind: "created", id, roomCode });
          }}
        />
      ) : view.kind === "created" ? (
        <CreatedRoomScreen
          roomCode={view.roomCode}
          onBack={goHome}
          onEnter={() => {
            window.history.replaceState(
              null,
              "",
              `${window.location.pathname}?room=${view.roomCode}`,
            );
            setView({
              kind: "session",
              id: view.id,
              roomCode: view.roomCode,
            });
          }}
        />
      ) : view.kind === "history" ? (
        <HistoryScreen
          recentCodes={recentCodes}
          onBack={goHome}
          onOpen={(code) => {
            setJoinError(null);
            joinRoom.mutate(code);
          }}
          onRemoveCode={(code) => setRecentCodes(removeRecentRoomCode(code))}
        />
      ) : (
        <SessionScreen
          key={view.id}
          sessionId={view.id}
          roomCode={view.roomCode}
          onBack={goHome}
          onNew={() => setView({ kind: "new" })}
        />
      )}
    </div>
  );
}

