// Shared client logic: money formatting, settlement, voice parsing.
//
// The settlement algorithm works off net balances, which the server
// derives from ba cây hands (see server/src/actions.ts handDeltas): every
// non-chuong player settles against the chuong at the hand's bet —
// lose 1x, win 1x, win10 2x (no seat), win10steal 2x + steal the
// chuong seat (a lone win10 steals automatically), win3 3x, draw 0.
// If the chuong themself got 10 points (hand flag chuong_win10), a
// loss costs 2x and the seat does not move.

import type { ApiResponse } from "./api";
import type { api } from "./api";

export type SessionDetail = NonNullable<
  ApiResponse<typeof api, "getSession">["session"]
>;
export type SessionSummary = ApiResponse<
  typeof api,
  "listSessions"
>["sessions"][number];
export type Player = SessionDetail["players"][number];
export type Hand = SessionDetail["hands"][number];

/** 50000 -> "50.000đ"; -12500 -> "−12.500đ" */
export function formatMoney(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "−" : "";
  const digits = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}${digits}đ`;
}

/** Like formatMoney but always shows + or − for non-zero values. */
export function formatSigned(value: number): string {
  const rounded = Math.round(value);
  if (rounded === 0) return "0đ";
  if (rounded > 0) return `+${formatMoney(rounded)}`;
  return formatMoney(rounded);
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatDateTime(iso: string): string {
  return `${formatTime(iso)} · ${formatDate(iso)}`;
}

/** Default session name: "Ván 01/12 · 20:30" from the current moment. */
export function defaultSessionName(now = new Date()): string {
  const date = now.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
  });
  const time = now.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `Ván ${date} · ${time}`;
}

// ---------- settlement ----------

export interface Transfer {
  fromId: number;
  fromName: string;
  fromAvatarId: number;
  toId: number;
  toName: string;
  toAvatarId: number;
  amount: number;
}

/**
 * Minimal transfer list via the greedy algorithm: repeatedly match the
 * largest debtor with the largest creditor. Amounts are rounded to whole
 * đồng (balances can carry fractions from equal splits); the rounding
 * remainder is absorbed by the largest creditor so transfers always sum
 * to zero.
 */
export function computeSettlement(
  players: { id: number; name: string; avatar_id: number; balance: number }[],
): Transfer[] {
  const debtors = players
    .filter((p) => Math.round(p.balance) < 0)
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatarId: p.avatar_id,
      amount: -Math.round(p.balance),
    }))
    .sort((a, b) => b.amount - a.amount);
  const creditors = players
    .filter((p) => Math.round(p.balance) > 0)
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatarId: p.avatar_id,
      amount: Math.round(p.balance),
    }))
    .sort((a, b) => b.amount - a.amount);

  // Absorb rounding drift into the largest creditor.
  const totalDebt = debtors.reduce((s, d) => s + d.amount, 0);
  const totalCredit = creditors.reduce((s, c) => s + c.amount, 0);
  const drift = totalCredit - totalDebt;
  const firstCreditor = creditors[0];
  if (drift !== 0 && firstCreditor) {
    firstCreditor.amount -= drift;
    if (firstCreditor.amount <= 0) creditors.shift();
  }

  const transfers: Transfer[] = [];
  let di = 0;
  let ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const debtor = debtors[di];
    const creditor = creditors[ci];
    if (!debtor || !creditor) break;
    const amount = Math.min(debtor.amount, creditor.amount);
    if (amount > 0) {
      transfers.push({
        fromId: debtor.id,
        fromName: debtor.name,
        fromAvatarId: debtor.avatarId,
        toId: creditor.id,
        toName: creditor.name,
        toAvatarId: creditor.avatarId,
        amount,
      });
    }
    debtor.amount -= amount;
    creditor.amount -= amount;
    if (debtor.amount <= 0) di += 1;
    if (creditor.amount <= 0) ci += 1;
  }
  return transfers;
}

/** Zalo-ready settlement message for the copy button. */
export function buildSettlementMessage(
  session: SessionDetail,
  transfers: Transfer[],
): string {
  const lines: string[] = [
    `🃏 P-POKER — CHỐT VÁN`,
    `Ván: ${session.name}`,
    `Ngày: ${formatDate(session.created_at)}`,
    `Tổng tiền đã chơi: ${formatMoney(session.total_pot)} · ${session.hand_count} ván`,
    ``,
    `KẾT QUẢ:`,
  ];
  const sorted = [...session.players].sort((a, b) => b.balance - a.balance);
  for (const p of sorted) {
    lines.push(`• ${p.name}: ${formatSigned(p.balance)}`);
  }
  lines.push(``, `AI TRẢ AI:`);
  if (transfers.length === 0) {
    lines.push(`Không ai nợ ai — hòa cả bàn! 🎉`);
  } else {
    for (const t of transfers) {
      lines.push(`• ${t.fromName} trả ${t.toName} ${formatMoney(t.amount)}`);
    }
  }
  lines.push(``, `Thắng làm vua, thua làm con nợ 😄`);
  return lines.join("\n");
}

// ---------- voice entry (Web Speech API, vi-VN) ----------

export interface ParsedVoice {
  /** The player named in the phrase (may be the chuong or a challenger). */
  playerId: number;
  playerName: string;
  /** The bet amount heard in the phrase. */
  amount: number;
  raw: string;
}

const VI_DIGITS: Record<string, number> = {
  "không": 0,
  "một": 1,
  "mốt": 1,
  "hai": 2,
  "ba": 3,
  "bốn": 4,
  "tư": 4,
  "năm": 5,
  "lăm": 5,
  "sáu": 6,
  "bảy": 7,
  "bẩy": 7,
  "tám": 8,
  "chín": 9,
};

/** Parses a small Vietnamese number phrase like "năm mươi", "một trăm hai mươi". */
function parseVietnameseNumber(phrase: string): number | null {
  const words = phrase.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  let total = 0;
  let current = 0;
  let seen = false;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i] ?? "";
    if (w === "nghìn" || w === "ngàn") {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      seen = true;
    } else if (w === "trăm") {
      current = (current === 0 ? 1 : current) * 100;
      seen = true;
    } else if (w === "mươi") {
      current = current * 10;
      seen = true;
    } else if (w === "mười") {
      current += 10;
      seen = true;
    } else if (w === "lẻ" || w === "linh") {
      // connector word, no value
    } else if (w in VI_DIGITS) {
      current += VI_DIGITS[w] ?? 0;
      seen = true;
    } else {
      return null;
    }
  }
  return seen ? total + current : null;
}

/**
 * Extracts an amount in đồng from a spoken phrase.
 * Handles: "50 nghìn", "50k", "50 ngàn", "100" (bare = nghìn when the
 * phrase is a voice entry), "một trăm nghìn", "hai trăm năm mươi nghìn",
 * "1 triệu", "500.000".
 */
export function parseVoiceAmount(text: string): number | null {
  const t = ` ${text.toLowerCase()} `;

  // "1 triệu" / "một triệu" / "2,5 triệu"
  const million = t.match(/([\d.,]+|\S+)\s*triệu/);
  if (million?.[1]) {
    const raw = million[1].replace(/\./g, "").replace(",", ".");
    const n = Number(raw);
    if (!Number.isNaN(n) && n > 0) return Math.round(n * 1_000_000);
    const words = parseVietnameseNumber(million[1]);
    if (words !== null && words > 0) return words * 1_000_000;
  }

  // "50 nghìn" / "50 ngàn" / "50k" / spelled-out "năm mươi nghìn"
  const thousand = t.match(
    /([\d.,]+|[a-zà-ỹ\s]+?)\s*(nghìn|ngàn|k)\b/,
  );
  if (thousand?.[1]) {
    const chunk = thousand[1].trim();
    const numeric = Number(chunk.replace(/\./g, "").replace(",", "."));
    if (!Number.isNaN(numeric) && numeric > 0) {
      return Math.round(numeric * 1000);
    }
    const words = parseVietnameseNumber(chunk);
    if (words !== null && words > 0) return words * 1000;
  }

  // Explicit full amount: "500000" or "500.000"
  const full = t.match(/\b\d{1,3}(?:\.\d{3})+\b|\b\d{5,}\b/);
  if (full?.[0]) {
    const n = Number(full[0].replace(/\./g, ""));
    if (n > 0) return n;
  }

  // Bare small number: "thắng 50" means 50 nghìn at this table.
  const bare = t.match(/\b(\d{1,4})\b/);
  if (bare?.[1]) {
    const n = Number(bare[1]);
    if (n > 0) return n * 1000;
  }
  return null;
}

/**
 * Parses a transcript like "Phong thắng 50 nghìn" against the roster:
 * the named player and the amount become a prefilled ba cây hand form —
 * if the named player is not the chuong, they are preset as beating the
 * chuong at that bet; the user confirms the other results before saving.
 */
export function parseVoiceTranscript(
  transcript: string,
  players: { id: number; name: string }[],
): ParsedVoice | null {
  const lower = transcript.toLowerCase();
  const named = players.find((p) =>
    lower.includes(p.name.trim().toLowerCase()),
  );
  if (!named) return null;
  const amount = parseVoiceAmount(transcript);
  if (amount === null) return null;
  return {
    playerId: named.id,
    playerName: named.name,
    amount,
    raw: transcript,
  };
}
