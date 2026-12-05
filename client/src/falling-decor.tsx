// FallingDecor — decorative falling background for the new-session,
// history and session screens ONLY (the home screen keeps its sunburst
// untouched). Mini playing cards of many ranks/suits, poker chips in
// gold/orange/red, loose suit glyphs (♥ ♦ ♠ ♣), gems, a crown, gold
// coins, 4-point stars (the logo's star), a die, a four-leaf clover, a
// gold bar and small music notes drift slowly down behind the content,
// each with its own size, fall speed, tilt, sway and opacity.
//
// Everything is drawn with CSS / SVG / text glyphs — no images. The
// layer is fixed to the viewport, sits behind the screen's content
// (negative z-index inside the screen root's isolated stacking
// context), is pointer-events-none and aria-hidden, and is hidden
// entirely when the device asks for reduced motion (see theme.css).

import type { ReactNode } from "react";

const RED = "#c81e1e";
const FLAME = "#ff6b00";
const BARK = "#33240a";
const GOLD = "#ffd400";

type Suit = "♥" | "♦" | "♠" | "♣";

function suitColor(suit: Suit): string {
  if (suit === "♥") return RED;
  if (suit === "♦") return FLAME;
  return BARK;
}

function MiniCard(props: { rank: string; suit: Suit; w: number }) {
  const c = suitColor(props.suit);
  const w = props.w;
  return (
    <div
      className="flex flex-col rounded-[5px] border border-[#e8d5a8] bg-white shadow-[0_2px_6px_rgba(51,36,10,0.18)]"
      style={{ width: w, height: w * 1.38, padding: w * 0.09 }}
    >
      <span
        className="font-extrabold leading-none"
        style={{ color: c, fontSize: w * 0.3 }}
      >
        {props.rank}
      </span>
      <span className="leading-none" style={{ color: c, fontSize: w * 0.24 }}>
        {props.suit}
      </span>
      <span
        className="mt-auto self-center leading-none"
        style={{ color: c, fontSize: w * 0.46 }}
      >
        {props.suit}
      </span>
    </div>
  );
}

function Chip(props: { color: string; size: number }) {
  const s = props.size;
  return (
    <div
      className="flex items-center justify-center rounded-full"
      style={{
        width: s,
        height: s,
        backgroundColor: props.color,
        border: `${Math.max(3, Math.round(s / 9))}px dashed rgba(255,255,255,0.92)`,
        boxShadow: "inset 0 0 0 2px rgba(51,36,10,0.15)",
      }}
    >
      <div
        className="flex items-center justify-center rounded-full bg-[#fff7e8]"
        style={{ width: s * 0.56, height: s * 0.56 }}
      >
        <span
          className="font-black leading-none"
          style={{ color: BARK, fontSize: s * 0.26 }}
        >
          ★
        </span>
      </div>
    </div>
  );
}

function Coin(props: { size: number }) {
  const s = props.size;
  return (
    <div
      className="flex items-center justify-center rounded-full"
      style={{
        width: s,
        height: s,
        background:
          "radial-gradient(circle at 35% 30%, #ffef8a, #ffd400 55%, #f0a500)",
        border: "2px solid #d98e00",
        boxShadow: "inset 0 0 0 3px rgba(255,255,255,0.35)",
      }}
    >
      <span
        className="font-black leading-none"
        style={{ color: "#a86e00", fontSize: s * 0.42 }}
      >
        ★
      </span>
    </div>
  );
}

/** Cut-gem silhouette in warm amber tones (CSS clip-path, no image). */
function Gem(props: { size: number }) {
  return (
    <div
      style={{
        width: props.size,
        height: props.size * 0.82,
        background:
          "linear-gradient(160deg, #ffe97a 0%, #ffb300 45%, #ff6b00 100%)",
        clipPath: "polygon(28% 0, 72% 0, 100% 38%, 50% 100%, 0 38%)",
      }}
    />
  );
}

/** The chuong's crown, drawn as a small gold SVG. */
function Crown(props: { size: number }) {
  const s = props.size;
  return (
    <svg
      width={s}
      height={s * 0.79}
      viewBox="0 0 48 38"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M6 29 L3 10 L15 19 L24 6 L33 19 L45 10 L42 29 Z"
        fill={GOLD}
        stroke={FLAME}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect x="6" y="29" width="36" height="5" rx="2" fill="#ff9e00" />
      <circle cx="3" cy="8" r="3" fill={FLAME} />
      <circle cx="24" cy="4" r="3" fill={FLAME} />
      <circle cx="45" cy="8" r="3" fill={FLAME} />
    </svg>
  );
}

/** Four-point star, the same silhouette as the logo's emblem. */
function Star4(props: { size: number; orange?: boolean }) {
  return (
    <div
      style={{
        width: props.size,
        height: props.size,
        background: props.orange
          ? "linear-gradient(180deg, #ff9e00, #ff6b00)"
          : "linear-gradient(180deg, #ffd400, #ff9e00)",
        clipPath:
          "polygon(50% 0, 63% 37%, 100% 50%, 63% 63%, 50% 100%, 37% 63%, 0 50%, 37% 37%)",
      }}
    />
  );
}

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function Dice(props: { value: number; size: number }) {
  const s = props.size;
  const pips = PIPS[props.value] ?? [4];
  return (
    <div
      className="grid grid-cols-3 grid-rows-3 rounded-[22%] border border-[#e8d5a8] bg-white shadow-[0_2px_6px_rgba(51,36,10,0.18)]"
      style={{ width: s, height: s, padding: s * 0.15 }}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="flex items-center justify-center">
          {pips.includes(i) ? (
            <span
              className="block rounded-full"
              style={{
                width: s * 0.17,
                height: s * 0.17,
                backgroundColor: BARK,
              }}
            />
          ) : null}
        </span>
      ))}
    </div>
  );
}

function Clover(props: { size: number }) {
  const s = props.size;
  return (
    <svg width={s} height={s} viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M24 25 C24 33 21.5 39 16.5 43.5"
        stroke="#3e8e4f"
        strokeWidth="3.5"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="16.5" cy="16" r="8.5" fill="#57ab63" />
      <circle cx="31.5" cy="16" r="8.5" fill="#4da657" />
      <circle cx="16.5" cy="30" r="8.5" fill="#4da657" />
      <circle cx="31.5" cy="30" r="8.5" fill="#57ab63" />
    </svg>
  );
}

/** Gold bar: warm gradient trapezoid (CSS clip-path, no image). */
function GoldBar(props: { size: number }) {
  return (
    <div
      style={{
        width: props.size,
        height: props.size * 0.52,
        background:
          "linear-gradient(180deg, #ffef8a 0%, #ffd400 45%, #f5a300 100%)",
        clipPath: "polygon(22% 0, 78% 0, 100% 100%, 0 100%)",
      }}
    />
  );
}

function SuitGlyph(props: { suit: Suit; size: number }) {
  return (
    <span
      className="font-black leading-none"
      style={{ color: suitColor(props.suit), fontSize: props.size }}
    >
      {props.suit}
    </span>
  );
}

function NoteGlyph(props: { size: number; double?: boolean }) {
  return (
    <span
      className="font-black leading-none"
      style={{ color: "#e8890c", fontSize: props.size }}
    >
      {props.double ? "♫" : "♪"}
    </span>
  );
}

type DecorItem = {
  /** Horizontal position, % of viewport width. */
  left: number;
  /** Seconds for one full top-to-bottom fall. */
  duration: number;
  /** Negative delay (seconds) so items start spread down the screen. */
  delay: number;
  /** Seconds for one side-to-side sway. */
  sway: number;
  /** Base tilt in degrees. */
  tilt: number;
  opacity: number;
  visual: ReactNode;
};

const ITEMS: DecorItem[] = [
  { left: 4, duration: 26, delay: -6, sway: 3.4, tilt: -8, opacity: 0.5, visual: <MiniCard rank="A" suit="♥" w={40} /> },
  { left: 12, duration: 22, delay: -14, sway: 2.8, tilt: 0, opacity: 0.5, visual: <Chip color={FLAME} size={40} /> },
  { left: 20, duration: 19, delay: -3, sway: 3.0, tilt: 5, opacity: 0.45, visual: <SuitGlyph suit="♠" size={30} /> },
  { left: 27, duration: 24, delay: -18, sway: 3.8, tilt: 0, opacity: 0.55, visual: <Coin size={30} /> },
  { left: 34, duration: 29, delay: -10, sway: 4.2, tilt: 10, opacity: 0.45, visual: <MiniCard rank="K" suit="♣" w={36} /> },
  { left: 41, duration: 21, delay: -7, sway: 2.6, tilt: -4, opacity: 0.5, visual: <NoteGlyph size={26} /> },
  { left: 48, duration: 25, delay: -16, sway: 3.2, tilt: 0, opacity: 0.5, visual: <Gem size={30} /> },
  { left: 55, duration: 20, delay: -4, sway: 2.9, tilt: 0, opacity: 0.5, visual: <Chip color={RED} size={34} /> },
  { left: 62, duration: 27, delay: -20, sway: 3.6, tilt: -12, opacity: 0.5, visual: <MiniCard rank="Q" suit="♦" w={38} /> },
  { left: 69, duration: 18, delay: -9, sway: 2.4, tilt: 0, opacity: 0.55, visual: <Star4 size={24} /> },
  { left: 76, duration: 23, delay: -12, sway: 3.1, tilt: 6, opacity: 0.5, visual: <Dice value={5} size={32} /> },
  { left: 83, duration: 20, delay: -2, sway: 2.7, tilt: 0, opacity: 0.5, visual: <SuitGlyph suit="♥" size={26} /> },
  { left: 90, duration: 30, delay: -22, sway: 4.4, tilt: -3, opacity: 0.5, visual: <Crown size={40} /> },
  { left: 8, duration: 31, delay: -25, sway: 3.9, tilt: 0, opacity: 0.45, visual: <Chip color={GOLD} size={30} /> },
  { left: 17, duration: 17, delay: -11, sway: 2.3, tilt: 0, opacity: 0.5, visual: <SuitGlyph suit="♦" size={24} /> },
  { left: 24, duration: 28, delay: -27, sway: 4.0, tilt: 0, opacity: 0.5, visual: <GoldBar size={40} /> },
  { left: 31, duration: 22, delay: -19, sway: 3.3, tilt: 14, opacity: 0.42, visual: <MiniCard rank="J" suit="♠" w={34} /> },
  { left: 38, duration: 27, delay: -23, sway: 3.4, tilt: -10, opacity: 0.42, visual: <Dice value={2} size={26} /> },
  { left: 45, duration: 26, delay: -28, sway: 3.7, tilt: 0, opacity: 0.5, visual: <Clover size={32} /> },
  { left: 52, duration: 19, delay: -13, sway: 2.5, tilt: 0, opacity: 0.45, visual: <SuitGlyph suit="♣" size={28} /> },
  { left: 59, duration: 17, delay: -6, sway: 2.2, tilt: 0, opacity: 0.5, visual: <Coin size={24} /> },
  { left: 66, duration: 24, delay: -24, sway: 3.5, tilt: -6, opacity: 0.45, visual: <MiniCard rank="10" suit="♥" w={36} /> },
  { left: 73, duration: 21, delay: -17, sway: 2.8, tilt: 0, opacity: 0.45, visual: <Chip color={FLAME} size={28} /> },
  { left: 80, duration: 16, delay: -8, sway: 2.1, tilt: 0, opacity: 0.5, visual: <Star4 size={20} orange /> },
  { left: 87, duration: 23, delay: -15, sway: 3.0, tilt: 0, opacity: 0.5, visual: <NoteGlyph size={24} double /> },
  { left: 94, duration: 20, delay: -5, sway: 2.6, tilt: 0, opacity: 0.45, visual: <Gem size={24} /> },
];

export function FallingDecor() {
  return (
    <div
      aria-hidden="true"
      className="decor-layer pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {ITEMS.map((item, i) => (
        <span
          key={i}
          className="decor-fall absolute top-0 block"
          style={{
            left: `${item.left}%`,
            animationDuration: `${item.duration}s`,
            animationDelay: `${item.delay}s`,
          }}
        >
          <span
            className="decor-sway block"
            style={{
              animationDuration: `${item.sway}s`,
              animationDelay: `${(-item.sway / 3).toFixed(2)}s`,
            }}
          >
            <span
              className="block"
              style={{
                transform: `rotate(${item.tilt}deg)`,
                opacity: item.opacity,
              }}
            >
              {item.visual}
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}

