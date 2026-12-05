// Form draft autosave (localStorage only) — added 2026-12-01.
//
// Diagnosis behind this (verified in inspection 5bad9724): the app
// itself never times out and every SAVED hand/session is durable in
// the server database, but a form that was never submitted lived only
// in React state — closing the tab or leaving by accident lost it.
// Drafts close that gap WITHOUT touching the real save path: only
// unsubmitted form contents land here, keyed per form, and a
// successful submit always clears its draft.
//
// Keys (the two music keys in sounds.ts — p-poker-music-enabled and
// p-poker-music-shuffle — are separate and never touched here):
//   p-poker-draft-new-session            Lập ván mới (one global draft)
//   p-poker-draft-hand-<sessionId>       Ghi ván (new hand, per session)
//   p-poker-draft-hand-edit-<sessionId>-<handId>
//                                         Sửa ván (edit, per hand)
//   p-poker-draft-adjust-<sessionId>-<playerId>
//                                         Chỉnh tay (per session+player)
// A draft older than 7 days is discarded when its form opens.

import { useEffect } from "react";

export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const NEW_SESSION_KEY = "p-poker-draft-new-session";

export function newSessionDraftKey(): string {
  return NEW_SESSION_KEY;
}

export function handDraftKey(sessionId: number): string {
  return `p-poker-draft-hand-${sessionId}`;
}

export function handEditDraftKey(sessionId: number, handId: number): string {
  return `p-poker-draft-hand-edit-${sessionId}-${handId}`;
}

export function adjustDraftKey(sessionId: number, playerId: number): string {
  return `p-poker-draft-adjust-${sessionId}-${playerId}`;
}

interface StoredDraft<T> {
  savedAt: number;
  data: T;
}

export interface LoadedDraft<T> {
  data: T;
  savedAt: number;
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Reads one draft. Returns null when there is none, when storage is
 * unavailable, when the stored value is corrupt, or when the draft is
 * older than 7 days (expired drafts are removed on sight).
 */
export function loadDraft<T>(key: string): LoadedDraft<T> | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraft<T>>;
    if (
      typeof parsed.savedAt !== "number" ||
      !Number.isFinite(parsed.savedAt) ||
      parsed.data === undefined
    ) {
      store.removeItem(key);
      return null;
    }
    if (Date.now() - parsed.savedAt > DRAFT_MAX_AGE_MS) {
      store.removeItem(key);
      return null;
    }
    return { data: parsed.data as T, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

/** Persists one draft with the current time. Never throws. */
export function saveDraft<T>(key: string, data: T): void {
  const store = storage();
  if (!store) return;
  try {
    const payload: StoredDraft<T> = { savedAt: Date.now(), data };
    store.setItem(key, JSON.stringify(payload));
  } catch {
    // Storage full / blocked: the form just behaves as before (no draft).
  }
}

/** Removes one draft (successful submit, or the user discards it). */
export function clearDraft(key: string): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(key);
  } catch {
    // Nothing to clean up if storage itself is unreachable.
  }
}

/** "14:05" — the time shown in "Đã khôi phục bản nháp lúc HH:MM". */
export function formatDraftTime(savedAt: number): string {
  return new Date(savedAt).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Browser leave warning: while `dirty` is true, closing the tab,
 * reloading, or navigating away makes the browser show its native
 * beforeunload confirmation. (pagehide cannot show a dialog — the
 * draft is already persisted on every change, so nothing is lost
 * there; beforeunload is the warning the platform offers.) Inside
 * the app, each form separately confirms before its sheet closes or
 * its back button leaves, because in-app navigation never fires
 * beforeunload.
 */
export function useBeforeUnloadWarning(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}

