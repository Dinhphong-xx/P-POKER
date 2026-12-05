// P-POKER sound engine: background music playlist + DIVERSE sound effects
// + the two locked voice lines.
//
// Music controls (user request 2026-12-01): the 5 approved tracks can
// be skipped with nextTrack() (the ⏭ button) and played in random
// order with shuffle on (the 🔀 button, persisted like the music
// toggle; shuffle-bag order — all 5 play before any repeats, and the
// just-played song never comes straight back). Every track start
// notifies getCurrentTrack() subscribers so the UI can flash the
// song's name next to the music buttons.
//
// INSTANT SWITCHING (fix 2026-12-01, user: "đổi bài chậm quá đợi mãi
// chưa thấy ra nhạc khác"): the tracks are 1.8–3.5 MB each and the old
// player only ever downloaded the one file it was playing, so a skip
// (or an auto-advance) set a fresh src and then sat silent while the
// phone pulled down a whole new song. Now all 5 tracks are fetched
// into memory as blob URLs as soon as the app arms the music (next
// song first, then the rest, one at a time so the download never
// floods the connection); playCurrentTrack() plays the blob URL when
// it has arrived, so switching is instant, and falls back to the
// plain file URL for a song whose download has not finished yet.
//
// Sound effects are REAL recordings (Kenney CC0), one distinct sound per
// action so every tap sounds different — the user complained the old
// single click sounded the same everywhere ("sound nào cũng giống nhau").
// Mapping (locked by the brief 2026-12-01):
//   tap     — generic button press
//   select  — picking a result / avatar / option cell
//   open    — opening a form / sheet / modal
//   close   — closing / going back
//   toggle  — the 🎵/🔇 music button
//   deal    — saving a hand (real card-slide sound, replaces card-flip)
//   lose    — picking "Thua" in the record-hand form
//   delete  — deleting a hand / session
//   confirm — creating a session / confirming an action
//   settle  — settling (chốt ván) a session (replaces fanfare)
//   error   — invalid / missing input
// Voice lines: a regular player's win10 (x2) = the user's own
// recording "Phải chịu, đừng có kêu"; the CHUONG's own 10-point hand
// (x2, seat stays) = the user's sfx-chuong-10x2 recording; win3 (x3) =
// "Chết rồi con ạ"; and after a NORMAL hand (nobody got x2 or x3) the
// user's own sfx-hand-normal recording plays instead of the old chips
// sound (chips retired 2026-12-01).
//
// WHY WEB AUDIO (kept from the 2026-12-01 rewrite): one shared
// AudioContext, resumed inside the user's tap plus a silent-buffer
// unlock, with every short clip pre-decoded into an AudioBuffer — so
// playback works from ANY callback (mutation callbacks included) on
// iOS, where per-element <audio>.play() was silently rejected. The long
// music tracks stream through an <audio> element routed INTO the same
// context, so the single unlock drives everything. If Web Audio is
// unavailable, playback falls back to per-element play().

import bgm1 from "./assets/sounds/nhac-nen-1-monkeys.mp3";
import bgm2 from "./assets/sounds/nhac-nen-2-sneaky-snitch.mp3";
import bgm3 from "./assets/sounds/nhac-nen-3-sneaky-adventure.mp3";
import bgm4 from "./assets/sounds/nhac-nen-4-scheming-weasel.mp3";
import bgm5 from "./assets/sounds/nhac-nen-6-fluffing-a-duck.mp3";
import voiceWin10Url from "./assets/sounds/phai-chiu-dung-co-keu-vua.mp3";
import voiceChuong10Url from "./assets/sounds/sfx-chuong-10x2.mp3";
import voiceWin3Url from "./assets/sounds/chet-roi-con-a-v1.mp3";
import voiceHandNormalUrl from "./assets/sounds/sfx-hand-normal.mp3";
import sfxTapUrl from "./assets/sounds/sfx-tap.mp3";
import sfxSelectUrl from "./assets/sounds/sfx-select.mp3";
import sfxOpenUrl from "./assets/sounds/sfx-open.mp3";
import sfxCloseUrl from "./assets/sounds/sfx-close.mp3";
import sfxDealUrl from "./assets/sounds/sfx-deal.mp3";
import sfxLoseUrl from "./assets/sounds/sfx-lose.mp3";
import sfxDeleteUrl from "./assets/sounds/sfx-delete.mp3";
import sfxConfirmUrl from "./assets/sounds/sfx-confirm.mp3";
import sfxSettleUrl from "./assets/sounds/sfx-settle.mp3";
import sfxErrorUrl from "./assets/sounds/sfx-error.mp3";
import sfxToggleUrl from "./assets/sounds/sfx-toggle.mp3";

const BGM_TRACKS = [bgm1, bgm2, bgm3, bgm4, bgm5];
/** Display names, parallel to BGM_TRACKS — the 5 approved Kevin
    MacLeod pieces, in playlist order. Shown briefly whenever a track
    starts so the user knows what is playing. */
const BGM_TRACK_NAMES = [
  "Monkeys Spinning Monkeys",
  "Sneaky Snitch",
  "Sneaky Adventure",
  "Scheming Weasel (faster)",
  "Fluffing a Duck",
];
const BGM_VOLUME = 0.25;
const STORAGE_KEY = "p-poker-music-enabled";
const SHUFFLE_STORAGE_KEY = "p-poker-music-shuffle";

// ---------- the diverse SFX set ----------

export type SfxName =
  | "tap"
  | "select"
  | "open"
  | "close"
  | "toggle"
  | "deal"
  | "lose"
  | "delete"
  | "confirm"
  | "settle"
  | "error";

const SFX_URLS: Record<SfxName, string> = {
  tap: sfxTapUrl,
  select: sfxSelectUrl,
  open: sfxOpenUrl,
  close: sfxCloseUrl,
  toggle: sfxToggleUrl,
  deal: sfxDealUrl,
  lose: sfxLoseUrl,
  delete: sfxDeleteUrl,
  confirm: sfxConfirmUrl,
  settle: sfxSettleUrl,
  error: sfxErrorUrl,
};

export function isSfxName(value: string): value is SfxName {
  return value in SFX_URLS;
}

// ---------- shared Web Audio context ----------

let actx: AudioContext | null = null;
let masterGain: GainNode | null = null;

function ensureCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!actx) {
    try {
      actx = new Ctor();
      masterGain = actx.createGain();
      masterGain.gain.value = 1;
      masterGain.connect(actx.destination);
    } catch {
      actx = null;
      masterGain = null;
      return null;
    }
  }
  return actx;
}

/**
 * Unlocks audio. MUST be called from inside a user-gesture handler (App
 * calls it on every pointerdown, plus touchend/click as belt-and-braces
 * for webviews where pointer events fire without granting media
 * activation). Resumes the context and plays a one-sample silent buffer
 * — the classic iOS unlock — then nudges the music, all inside the same
 * gesture. Safe to call on every tap: once the context is running it is
 * a no-op.
 */
export function unlockAudio(): void {
  const ctx = ensureCtx();
  if (ctx) {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {
        // Still blocked: the next tap retries.
      });
    }
    try {
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Unlock nicety only; playback paths below still try.
    }
  }
  startMusic();
}

// ---------- pre-decoded short clips ----------

const buffers = new Map<string, AudioBuffer>();
const buffersFailed = new Set<string>();

function loadBuffer(url: string): void {
  const ctx = ensureCtx();
  if (!ctx || buffers.has(url) || buffersFailed.has(url)) return;
  void (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.arrayBuffer();
      const buffer = await ctx.decodeAudioData(data);
      buffers.set(url, buffer);
    } catch {
      // Decode/fetch failed: playClip falls back to an <audio> element.
      buffersFailed.add(url);
    }
  })();
}

const SHORT_CLIPS = [
  ...Object.values(SFX_URLS),
  voiceWin10Url,
  voiceChuong10Url,
  voiceWin3Url,
  voiceHandNormalUrl,
];
// Decode up front (fetch + decodeAudioData need no gesture), so the very
// first tap already plays from a buffer instead of a cold element.
for (const url of SHORT_CLIPS) loadBuffer(url);

// ---------- playback ----------

/** Old-style fallback: one throwaway <audio> element per play. */
function playViaElement(url: string, volume: number): HTMLAudioElement {
  const audio = new Audio(url);
  audio.volume = volume;
  void audio.play().catch(() => {
    // Not allowed or failed: sound is decoration, never block the UI.
  });
  return audio;
}

/**
 * Plays one short clip and resolves when it ends (or after a safety
 * timeout, so a stuck clip can never swallow a queued sequence). Uses
 * the decoded buffer when available; falls back to an <audio> element
 * while the buffer is still decoding or if Web Audio is missing.
 */
function playClip(url: string, volume = 1): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const ctx = ensureCtx();
    const buffer = buffers.get(url);
    if (ctx && masterGain && buffer) {
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const gain = ctx.createGain();
        gain.gain.value = volume;
        src.connect(gain);
        gain.connect(masterGain);
        src.onended = settle;
        window.setTimeout(settle, buffer.duration * 1000 + 600);
        src.start(0);
        return;
      } catch {
        // fall through to the element path
      }
    }
    loadBuffer(url); // warm the buffer for next time
    const audio = playViaElement(url, volume);
    audio.addEventListener("ended", settle);
    audio.addEventListener("error", settle);
    window.setTimeout(settle, 5000);
  });
}

/** Plays one named sound effect from the diverse set. */
export function playSfx(name: SfxName, volume = 1): void {
  void playClip(SFX_URLS[name], volume);
}

export function playTap(): void {
  playSfx("tap");
}

export function playSelect(): void {
  playSfx("select");
}

export function playOpen(): void {
  playSfx("open");
}

export function playClose(): void {
  playSfx("close");
}

export function playToggle(): void {
  playSfx("toggle");
}

export function playLose(): void {
  playSfx("lose");
}

export function playDelete(): void {
  playSfx("delete");
}

export function playConfirm(): void {
  playSfx("confirm");
}

export function playSettle(): void {
  playSfx("settle", 0.95);
}

export function playError(): void {
  playSfx("error");
}

/**
 * Sounds for a freshly saved hand, in order:
 * deal (real card-slide, the hand is saved) → then:
 *  - a NORMAL hand (nobody got x2 or x3): the user's own
 *    sfx-hand-normal recording;
 *  - otherwise the special lines that apply, in this order: the
 *    chuong's own 10-point line (sfx-chuong-10x2 — the chuong got 10,
 *    x2, seat unchanged), then "phải chịu, đừng có kêu" (a regular
 *    player's win10 steal — the user's OWN recorded voice), then
 *    "chết rồi con ạ" (win3 / x3). A hand can carry the chuong-10 line
 *    together with an x3 line; a steal and a chuong-10 never co-occur
 *    (the server rejects that combination).
 * hasNormalWin is still passed by the caller for context but no longer
 * gates anything: every normal hand gets the recording, win or lose.
 */
export function playHandSavedSounds(outcome: {
  hasNormalWin: boolean;
  hasWin10: boolean;
  hasWin3: boolean;
  hasChuong10?: boolean;
}): void {
  const queue: string[] = [sfxDealUrl];
  if (!outcome.hasWin10 && !outcome.hasWin3 && !outcome.hasChuong10) {
    queue.push(voiceHandNormalUrl);
  } else {
    if (outcome.hasChuong10) queue.push(voiceChuong10Url);
    if (outcome.hasWin10) queue.push(voiceWin10Url);
    if (outcome.hasWin3) queue.push(voiceWin3Url);
  }
  void (async () => {
    for (const url of queue) {
      await playClip(url, 1);
    }
  })();
}

// ---------- music on/off state (persisted) ----------

function readStoredEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

let musicEnabled = readStoredEnabled();
const listeners = new Set<(enabled: boolean) => void>();

export function isMusicEnabled(): boolean {
  return musicEnabled;
}

export function subscribeMusicEnabled(
  listener: (enabled: boolean) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setMusicEnabled(enabled: boolean): void {
  musicEnabled = enabled;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // storage unavailable: the choice just won't persist
  }
  if (enabled) {
    unlockAudio();
  } else {
    bgmAudio?.pause();
  }
  for (const listener of listeners) listener(enabled);
}

// ---------- shuffle state (persisted, like the music toggle) ----------

function readStoredShuffle(): boolean {
  try {
    return window.localStorage.getItem(SHUFFLE_STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

let shuffleEnabled = readStoredShuffle();
const shuffleListeners = new Set<(enabled: boolean) => void>();

export function isShuffleEnabled(): boolean {
  return shuffleEnabled;
}

export function subscribeShuffleEnabled(
  listener: (enabled: boolean) => void,
): () => void {
  shuffleListeners.add(listener);
  return () => {
    shuffleListeners.delete(listener);
  };
}

export function setShuffleEnabled(enabled: boolean): void {
  shuffleEnabled = enabled;
  try {
    window.localStorage.setItem(SHUFFLE_STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // storage unavailable: the choice just won't persist
  }
  // A fresh bag on every toggle, so the random order starts clean.
  shuffleBag = [];
  for (const listener of shuffleListeners) listener(enabled);
}

// ---------- now-playing notifications (for the track-name toast) ----------

export interface CurrentTrack {
  index: number;
  name: string;
  /** Date.now() of the moment this track started; changes on every
      start, so the UI pops the name toast even when a song returns. */
  startedAt: number;
}

let currentTrack: CurrentTrack | null = null;
const trackListeners = new Set<() => void>();

export function getCurrentTrack(): CurrentTrack | null {
  return currentTrack;
}

export function subscribeCurrentTrack(listener: () => void): () => void {
  trackListeners.add(listener);
  return () => {
    trackListeners.delete(listener);
  };
}

function notifyTrackStarted(): void {
  const name = BGM_TRACK_NAMES[bgmIndex];
  if (!name) return;
  currentTrack = { index: bgmIndex, name, startedAt: Date.now() };
  for (const listener of trackListeners) listener();
}

// ---------- background music player ----------

let bgmAudio: HTMLAudioElement | null = null;
let bgmIndex = 0;
let bgmRouted = false;
/**
 * Remaining tracks of the current shuffle cycle: a shuffled order of
 * every track except the one playing when the bag was filled. In
 * shuffle mode all 5 songs therefore play before any repeats, and the
 * song that just finished never comes straight back.
 */
let shuffleBag: number[] = [];

// ---------- whole-track preloading (instant track switches) ----------

/** Blob object URL per track, filled in by preloadBgmTracks(). */
const bgmObjectUrls: (string | undefined)[] = BGM_TRACKS.map(
  () => undefined,
);
let bgmPreloadStarted = false;

/** The URL the player should use for a track: its in-memory blob URL
    once downloaded (instant start, no network), else the plain file. */
function trackSource(index: number): string {
  return bgmObjectUrls[index] ?? BGM_TRACKS[index] ?? "";
}

/**
 * Downloads every BGM track into memory, one at a time, starting with
 * the song after the current one (the one ⏭ / auto-advance will ask
 * for first). Runs in the background from the moment the music is
 * armed; failures simply leave that track streaming from its file
 * URL, exactly as before. Idempotent.
 */
function preloadBgmTracks(): void {
  if (bgmPreloadStarted) return;
  bgmPreloadStarted = true;
  const order = BGM_TRACKS.map(
    (_, i) => (bgmIndex + 1 + i) % BGM_TRACKS.length,
  );
  void (async () => {
    for (const i of order) {
      const url = BGM_TRACKS[i];
      if (!url || bgmObjectUrls[i]) continue;
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const blob = await res.blob();
        bgmObjectUrls[i] = URL.createObjectURL(blob);
      } catch {
        // Offline / blocked: that track keeps its plain file URL.
      }
    }
  })();
}

function refillShuffleBag(): void {
  const rest = BGM_TRACKS.map((_, i) => i).filter((i) => i !== bgmIndex);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = rest[i];
    const b = rest[j];
    if (a !== undefined && b !== undefined) {
      rest[i] = b;
      rest[j] = a;
    }
  }
  shuffleBag = rest;
}

/** Moves bgmIndex to the next track: plain playlist order, or the
    next song out of the shuffle bag while shuffle is on. */
function advanceTrack(): void {
  if (shuffleEnabled) {
    if (shuffleBag.length === 0) refillShuffleBag();
    const next = shuffleBag.pop();
    if (next !== undefined) {
      bgmIndex = next;
      return;
    }
  }
  bgmIndex = (bgmIndex + 1) % BGM_TRACKS.length;
}

function ensureBgmAudio(): HTMLAudioElement {
  if (!bgmAudio) {
    bgmAudio = new Audio();
    bgmAudio.volume = BGM_VOLUME;
    bgmAudio.preload = "auto";
    bgmAudio.addEventListener("ended", () => {
      advanceTrack();
      playCurrentTrack();
    });
    // A track that fails to load must not stall the playlist.
    bgmAudio.addEventListener("error", () => {
      advanceTrack();
      playCurrentTrack();
    });
    // Route the element into the shared context so the one gesture
    // unlock drives the music too. Same-origin bundled assets, so
    // createMediaElementSource needs no CORS. If routing fails the
    // element keeps its direct output, exactly as before.
    const ctx = ensureCtx();
    if (ctx && masterGain && !bgmRouted) {
      try {
        const source = ctx.createMediaElementSource(bgmAudio);
        source.connect(masterGain);
        bgmRouted = true;
      } catch {
        // keep direct element output
      }
    }
  }
  return bgmAudio;
}

function playCurrentTrack(): void {
  const audio = ensureBgmAudio();
  const src = trackSource(bgmIndex);
  if (!src) return;
  // audio.src comes back as the fully resolved absolute URL, so a
  // plain file source matches by suffix; a blob: source matches whole.
  const srcChanged = !(audio.src === src || audio.src.endsWith(src));
  if (srcChanged) {
    audio.src = src;
  }
  const wasPaused = audio.paused;
  void audio.play().catch(() => {
    // Autoplay still blocked (no gesture yet): the next pointerdown
    // retries via startMusic().
  });
  // A genuinely new start (fresh track, or resuming from a pause)
  // tells the UI which song is playing so it can flash the name.
  if (srcChanged || wasPaused) notifyTrackStarted();
}

/**
 * Skips to the next song right away (the ⏭ button): playlist order,
 * or the next song out of the shuffle bag while shuffle is on.
 * Playback continues without a gap. With the music off it only moves
 * the playlist position, so the new song is what plays when the music
 * comes back on.
 */
export function nextTrack(): void {
  advanceTrack();
  if (musicEnabled) playCurrentTrack();
}

function startMusic(): void {
  if (!musicEnabled) return;
  preloadBgmTracks();
  const ctx = ensureCtx();
  if (ctx && ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
  const audio = ensureBgmAudio();
  if (!audio.paused) return;
  playCurrentTrack();
}

let firstTouchArmed = false;

/**
 * Arms the first-touch listener that starts the music (the browser
 * requires a user gesture before any audio may play). The listener
 * stays armed for the app's lifetime: if an early attempt was blocked,
 * the next touch retries. Safe to call more than once.
 */
export function armMusicOnFirstTouch(): void {
  if (firstTouchArmed) return;
  firstTouchArmed = true;
  // Start pulling the songs into memory right away (fetching needs no
  // gesture — only playback does), so the first ⏭ tap is instant too.
  if (musicEnabled) preloadBgmTracks();
  window.addEventListener("pointerdown", unlockAudio);
  window.addEventListener("keydown", unlockAudio);
}

