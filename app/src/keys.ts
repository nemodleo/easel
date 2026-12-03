// AI-generated with Claude Code, 2026-12-02
// The keyboard shortcut list: the canvas's key handler (keyRef.current in App.tsx) written out, one row per action with every combo
// that does it. test/keys.test.mjs reads the handler and fails when a handled key is missing here or a listed one is not handled, so
// the list cannot drift. Labels are in strings.keys[id]; the project menu › Keyboard shortcuts shows the list by section.

export type Section = "tools" | "edit" | "element" | "move" | "view" | "ai";
export const SECTIONS: Section[] = ["tools", "edit", "element", "move", "view", "ai"];

export const SHORTCUTS: { id: string; section: Section; combos: string[] }[] = [
  { id: "select", section: "tools", combos: ["v"] },
  { id: "hand", section: "tools", combos: ["h"] },
  { id: "board", section: "tools", combos: ["b"] },
  { id: "title", section: "tools", combos: ["t"] },
  { id: "note", section: "tools", combos: ["n"] },
  { id: "rect", section: "tools", combos: ["r"] },
  { id: "oval", section: "tools", combos: ["o"] },
  { id: "line", section: "tools", combos: ["l"] },
  { id: "arrow", section: "tools", combos: ["a"] },
  // One key, two meanings: with a playable board picked it plays it in place, otherwise it is the pen
  { id: "penOrPlay", section: "tools", combos: ["p"] },

  { id: "undo", section: "edit", combos: ["cmd+z"] },
  { id: "redo", section: "edit", combos: ["cmd+shift+z", "cmd+y"] },
  { id: "copy", section: "edit", combos: ["cmd+c"] },
  { id: "paste", section: "edit", combos: ["cmd+v"] },
  { id: "duplicate", section: "edit", combos: ["cmd+d"] },
  { id: "delete", section: "edit", combos: ["delete", "backspace"] },
  { id: "selectAll", section: "edit", combos: ["cmd+a"] },
  { id: "lock", section: "edit", combos: ["cmd+l"] },
  { id: "rename", section: "edit", combos: ["f2"] },
  { id: "front", section: "edit", combos: ["cmd+]"] },
  { id: "back", section: "edit", combos: ["cmd+["] },

  { id: "copyPng", section: "element", combos: ["cmd+shift+c"] },
  { id: "copyProps", section: "element", combos: ["cmd+alt+c"] },
  { id: "pasteProps", section: "element", combos: ["cmd+alt+v"] },
  { id: "flipH", section: "element", combos: ["shift+h"] },
  { id: "flipV", section: "element", combos: ["shift+v"] },
  { id: "wrap", section: "element", combos: ["cmd+g"] },
  { id: "reorder", section: "element", combos: ["alt+arrowup", "alt+arrowdown"] },

  { id: "enter", section: "move", combos: ["enter"] },
  { id: "next", section: "move", combos: ["tab"] },
  { id: "arrows", section: "move", combos: ["arrowup", "arrowdown", "arrowleft", "arrowright"] },
  { id: "escape", section: "move", combos: ["escape"] },
  { id: "regions", section: "move", combos: ["f6"] },

  { id: "zoomIn", section: "view", combos: ["cmd+="] },
  { id: "zoomOut", section: "view", combos: ["cmd+-"] },
  { id: "zoom100", section: "view", combos: ["cmd+0"] },
  { id: "fitAll", section: "view", combos: ["shift+1", "cmd+1"] },
  { id: "zoomSel", section: "view", combos: ["shift+2"] },
  { id: "guides", section: "view", combos: ["ctrl+g"] },
  { id: "minimap", section: "view", combos: ["m"] },
  { id: "prototype", section: "view", combos: ["f"] },
  { id: "panel", section: "view", combos: ["cmd+\\"] },
  { id: "clean", section: "view", combos: ["cmd+shift+\\"] },

  { id: "ai", section: "ai", combos: ["cmd+j"] },
  { id: "find", section: "ai", combos: ["cmd+k"] },
  { id: "comments", section: "ai", combos: ["alt+c"] },
];

const KEY_SIGNS: Record<string, string> = { arrowup: "↑", arrowdown: "↓", arrowleft: "←", arrowright: "→", escape: "Esc", enter: "↵", tab: "Tab", delete: "⌦", backspace: "⌫", f2: "F2", f6: "F6", "=": "+" };

/** "cmd+shift+z" → "⇧⌘Z" (mod is "⌘" on a Mac, "Ctrl+" elsewhere) */
export function keyLabel(combo: string, mod: string): string {
  const parts = combo.split("+");
  // "cmd+=" splits into "cmd", "" and "" when the key itself is "+": the key is always the last part
  const key = combo.endsWith("+") ? "+" : parts[parts.length - 1];
  const has = (m: string) => parts.slice(0, -1).includes(m);
  return `${has("ctrl") ? "⌃" : ""}${has("alt") ? "⌥" : ""}${has("shift") ? "⇧" : ""}${has("cmd") ? mod : ""}${KEY_SIGNS[key] ?? key.toUpperCase()}`;
}
