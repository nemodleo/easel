// AI-generated with Claude Code, 2026-11-29
// The canvas hint ("Click selects · Double-click edits text · Esc deselects") teaches; once learned it is only chrome. It goes for
// good when the person has clicked an element on a board twice and edited text in place twice, or after three sessions in which it
// was on screen for 8 seconds. Canvas hints in the View menu brings it back (and keeps it) or puts it away. The first-run hint is
// separate and unchanged. Kept per browser in localStorage, like the other design-canvas:* keys.
import { useSyncExternalStore } from "react";

export const HINT_KEY = "design-canvas:hint";
/** How often each thing is done before the hint goes, and the sessions after which it goes anyway */
export const HINT_RETIRE = { picks: 2, edits: 2, sessions: 3 } as const;
/** How long the hint must be on screen in one page load for that load to count as a session that showed it */
export const HINT_SESSION_MS = 8000;

/** on: turned on in the View menu (never goes by itself); off: turned off there */
export type HintState = { picks: number; edits: number; sessions: number; on?: boolean; off?: boolean };

const empty: HintState = { picks: 0, edits: 0, sessions: 0 };
function read(): HintState {
  try {
    const v = JSON.parse(localStorage.getItem(HINT_KEY) ?? "null");
    return v && typeof v === "object" ? { ...empty, ...v } : empty;
  } catch {
    return empty;
  }
}
let state: HintState = typeof window === "undefined" ? empty : read();
const listeners = new Set<() => void>();
function set(next: HintState) {
  state = next;
  try {
    localStorage.setItem(HINT_KEY, JSON.stringify(next));
  } catch {
    /* private mode: counts last until reload */
  }
  for (const l of listeners) l();
}

/** The hint has been learned (or turned off) */
export const hintRetired = (h: HintState) => !h.on && (!!h.off || (h.picks >= HINT_RETIRE.picks && h.edits >= HINT_RETIRE.edits) || h.sessions >= HINT_RETIRE.sessions);

/** Count one more of a thing the hint teaches (or one more session that showed it); nothing changes once it has gone */
export function bumpHint(k: "picks" | "edits" | "sessions") {
  if (hintRetired(state) || state.on) return;
  set({ ...state, [k]: state[k] + 1 });
}
/** The View menu's Canvas hints */
export function setHintsShown(shown: boolean) {
  set({ ...state, on: shown || undefined, off: shown ? undefined : true });
}

export function useHintState() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => state,
    () => state,
  );
}
