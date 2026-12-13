// AI-generated with Claude Code, 2026-10-09, reviewed by Hyun Park
// App shell: board.json state; the canvas fills the window and the tools float on it (direction A): the left card (project, pages,
// boards), the navigation card (minimap, zoom), the inspector card (Share, Ask AI, View; Properties or AI), the dock (new board, tools,
// undo) and the context line above it (hint or element toolbar). Context menus, a single undo history. docs/dev/PLAN.md section 5.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { BoardTags, ChangeOutline, HistoryMenu, TagPopover, useActivity, type GuestGroup, type Step, type Tag } from "./activity";
import { api, clientId, connectEvents, reportEditing, sendLiveSelect, sendLiveView, setAuthorName, type ServerEvent, type UpdateInfo } from "./api";
import { Canvas, clamp, fitView, isTyping, MAX_ZOOM, MIN_ZOOM, type BoardAction, type ContextTarget, type Rect } from "./Canvas";
import { AssetGrid, AssetPicker, uploadAssets, type Asset } from "./assets";
import { ChatPanel, type Attach, type ChatEvent, type ChatHandle, type RunEnd } from "./chat";
import { InlineAsk, ResultMarker, RunningMarker } from "./InlineAsk";
import { ELEMENT_GAP, placeBeside, type Bounds, type Box } from "./anchor";
import { Compare, stepBefore } from "./compare";
import { CheckList, checkA11y, readTweaks, TokenCheckOff, TokenPanel, TweaksPanel, useTokens, type A11yItem, type LintItem, type Tokens } from "./ds";
import { GuidesEditor, GuidesOverlay, MAX_NOTES, NoteOptions, ShapeDrawer, ShapeOptions, ShapesLayer } from "./drawing";
import { crumbPaths } from "./directSelect";
import { boardVars, Crumbs, ElementBar } from "./ElementBar";
import { alignOps, EditHandles, type DropPlan } from "./elementDrag";
import { elementAt, inlineStyles, pathOf, rectOf } from "./editor";
import { Icon, type IconName } from "./icons";
import { Inspector, type Comment } from "./Inspector";
import { busyIn, choiceGroup, ForkLinks, listDot, OccTags, shortTitle, UseButton, UseConfirm, writersOn, type Occupancy } from "./occupancy";
import { Layers, PageOutline } from "./Layers";
import { applyLive, createEcho, isPatched, shownHash, type EditResult } from "./livePatch";
import { BoardActions, BoardOptions, LeftPanel, MinimapOf } from "./panels";
import { Play } from "./Play";
import { pKey } from "./playKey";
import { pngFailure, pngName, shortReason } from "./exportPng";
import { Properties } from "./Properties";
import { hasMarker, inClaudeDesktop, IntroCard, isReq, ReqCount, RequestComposer, RequestMarker, RequestsPanel, useDismissed, useRequests, waitingOn, WaitingTag, type ComposerTarget, type StatusActions } from "./requests";
import { cloudEvent } from "./cloud";
import { FollowFrame, followPerson, LiveSelBoxes, OwnerCursors, ownerViews, refreshLive, SHARE_VIEW_MS, useFollow, useLiveEdited, useLiveSels, useLiveState, useOwnerCursor, useShareView, liveEvent } from "./live";
import { ShareButton } from "./share";
import { FullView, type FullMode } from "./FullView";
import { CommentComposer, PinCard } from "./CommentPop";
import { CodePanel } from "./Code";
import { useView, useViewStore, useViewValue, useViewWhen, type ViewStore } from "./viewStore";
import { ContextMenu, Dialog, snapWidths, useCentred, useDialog, useToast, type MenuItem, type MenuState, Collapsible } from "./ui";
import { elementsInside, elementUnder, kindLabel, useElementSelect } from "./useElementSelect";
import type { Board, BoardItem, BoardResponse, LayoutGuide, Note, Shape, ShapeKind, Tool, View } from "./types";
import { lang, LANGUAGES, setLang, strings } from "./strings";
import { bumpHint } from "./hints";
import { keyLabel, SECTIONS, SHORTCUTS } from "./keys";

const DRAFT_SAVE_DELAY = 400;
/** sessionStorage: the version a one-click update is going to, so the reloaded page can say it once */
const UPDATING = "design-canvas:updating";
const mod = navigator.platform.includes("Mac") ? "⌘" : "Ctrl+";

/** left: the left card at wide windows (localStorage and this tab); leftPane: at pane widths, this tab only (sessionStorage) */
type Saved = { view?: View; page?: string | null; left?: boolean; leftPane?: boolean; minimap?: boolean };
/** Pane width (1200 or less): Easel in the browser pane beside an agent's chat (about 990 next to a 1440 laptop's chat, up to 1200
 * on a larger screen). The left card rests as its header and opens over the canvas, the shapes fold into one button */
export const PANE_MAX = 1200;
/** The top-right card's folding steps, first to last: 1 Share keeps its icon only (it is opened rarely and its icon is the common one);
 * 2 Ask AI reads AI (the same in Korean); 3 the comment count and the page count step out (the column and the page list
 * have them); 4 ▷ steps out (each board's label has its own ▷, which opens the same menu); 5 the prototype view's restart, export and
 * link fold into one ⋯ menu; 6 the project's name and › leave the top-left card (rather than both names cut under four letters): the
 * page's menu opens with the project's; 7, the last, the right card moves under the left one instead of reaching it (the left card
 * has the row to itself, and the project's name comes back) */
const RIGHT_STEPS = 7;
/** How much of the project's name (its button) the top-left card keeps before the right card folds; under that, and at the last
 * step, the name is cut short first (to 56, then the page's name) */
const PROJECT_KEEP = 120;
/** The right column's width (Claude Design's panel measures 335 at 835 and at 1003 wide) */
export const COL_W = 335;
const stateKey = (title: string) => `design-canvas:${title}`;
/** This tab's own copy comes first: localStorage is shared by every tab, so a reload would otherwise land on the view another tab
 * (another window size) saved last, often an empty area */
function loadSaved(title: string): Saved {
  try {
    return JSON.parse(sessionStorage.getItem(stateKey(title)) ?? localStorage.getItem(stateKey(title)) ?? "{}");
  } catch {
    return {};
  }
}

type BoardError = { kind: string; message: string; line?: number };
/** What an Ask AI asks about in host mode: a target for the composer, an action (a comment's Send to AI), or nothing (the AI tab) */
type AskTarget = ComposerTarget | (() => void) | null;
/** The New board menu (server/boards.mjs TEMPLATES), in groups split by a line: blank, screens from small to large, page-shaped */
const TEMPLATES = [
  { id: "blank", label: strings.templates.blank, size: "390×844", w: 390, h: 844, group: 0 },
  { id: "watch", label: strings.templates.watch, size: "198×242", w: 198, h: 242, group: 1 },
  { id: "mobile", label: strings.templates.mobile, size: "390×844", w: 390, h: 844, group: 1 },
  { id: "tablet", label: strings.templates.tablet, size: "834×1194", w: 834, h: 1194, group: 1 },
  { id: "desktop", label: strings.templates.desktop, size: "1440×900", w: 1440, h: 900, group: 1 },
  { id: "doc", label: strings.templates.doc, size: "800×1000", w: 800, h: 1000, group: 2 },
  { id: "email", label: strings.templates.email, size: "600×1200", w: 600, h: 1200, group: 2 },
] as const;

const TOOLS: { id: Tool; icon: IconName; label: string; hint: string; key: string }[] = [
  { id: "select", icon: "select", label: strings.tools.select, hint: strings.toolHints.select, key: "V" },
  { id: "hand", icon: "hand", label: strings.tools.hand, hint: strings.toolHints.hand, key: "H" },
  { id: "board", icon: "board", label: strings.tools.board, hint: strings.toolHints.board, key: "B" },
  { id: "title", icon: "title", label: strings.tools.title, hint: strings.toolHints.title, key: "T" },
  { id: "sticky", icon: "sticky", label: strings.tools.sticky, hint: strings.toolHints.sticky, key: "N" },
  { id: "rect", icon: "rect", label: strings.tools.rect, hint: strings.toolHints.rect, key: "R" },
  { id: "oval", icon: "oval", label: strings.tools.oval, hint: strings.toolHints.oval, key: "O" },
  { id: "line", icon: "line", label: strings.tools.line, hint: strings.toolHints.line, key: "L" },
  { id: "arrow", icon: "arrow", label: strings.tools.arrow, hint: strings.toolHints.arrow, key: "A" },
  { id: "pen", icon: "pen", label: strings.tools.pen, hint: strings.toolHints.pen, key: "P" },
];
const SHAPE_TOOLS: Tool[] = ["rect", "oval", "line", "arrow", "pen"];
type Theme = "system" | "light" | "dark";

export function App() {
  const [data, setData] = useState<BoardResponse | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  // The view lives in a store: a pan or zoom step re-renders the canvas, the minimap and the zoom row, not the whole app
  const viewStore = useViewStore({ x: 0, y: 0, zoom: 0.1 });
  // Live share: guests' cursors on the canvas, and ours sent to them while a room is on
  const liveState = useLiveState();
  const liveOn = liveState.status === "on";
  // Edit links: what each guest has selected (drawn on that board), and the last element a guest saved
  const liveSels = useLiveSels();
  const liveEdited = useLiveEdited();
  useOwnerCursor(viewStore, liveOn);
  useEffect(() => void refreshLive(), []);
  const setView = viewStore.set;
  const [page, setPage] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<string[]>([]);
  const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  /** Single selected note (options panel, arrow keys); null when none or several */
  const selectedNote = selectedNotes.length === 1 ? selectedNotes[0] : null;
  const setSelectedNote = (id: string | null) => setSelectedNotes(id ? [id] : []);
  /** The board this tab has an element selected on (or a text being edited); null while only boards, notes or shapes are selected */
  const [editFile, setEditFile] = useState<string | null>(null);
  /** The board whose text is being edited in place right now */
  const [typing, setTyping] = useState<string | null>(null);
  /** The element under the pointer on any live board (hover outline) */
  const [hover, setHover] = useState<{ file: string; path: string; rect: Rect } | null>(null);
  /** Shift-drag over the board in element selection: the rectangle in the board's own coordinates */
  const [elMarquee, setElMarquee] = useState<{ file: string; rect: Rect } | null>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const [playFile, setPlayFile] = useState<string | null>(null);
  const [inlinePlay, setInlinePlay] = useState<string | null>(null);
  /** Boards whose PNG is rendering: the ref stops a second click before the state lands, the state shows it on the board and menu */
  const pngBusy = useRef(new Set<string>());
  const [exportingPng, setExportingPng] = useState<string[]>([]);
  const [firstRunHint, setFirstRunHint] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [focusFile, setFocusFile] = useState<string | null>(null);
  /** The board open in a full window (its label's ⤢), and how it sits there */
  const [fullFile, setFullFile] = useState<string | null>(null);
  const [fullMode, setFullMode] = useState<FullMode>("fit");
  /** Restart in the prototype view: the board's page loads again from the start */
  const [protoKey, setProtoKey] = useState(0);
  const [leftOpen, setLeftOpen] = useState(true);
  /** The window: no bar above the canvas (2026-12-02, headerless); the canvas reaches the window's top and the two cards float over it */
  const [winRaw, setWin] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  /** Narrow window (1000px or less): cards sit 8px from the edge and rest as their headers; the navigation card goes (zoom in View) */
  const narrow = winRaw.w <= 1000;
  /** Phone width (480 or less): the canvas tools fold into one button and the inspector opens as a sheet from the foot */
  const phone = winRaw.w <= 480;
  /** Pane width (PANE_MAX): the left card rests as its header and, opened, lies over the canvas until a pick, Esc or a canvas click */
  const pane = winRaw.w <= PANE_MAX;
  /** Resting bars at every width (2026-11-30, Claude Design's arrangement): the two canvas cards 36 tall at 12 from the edges (8 on a
   * phone), the dock 40 with 32 px buttons, the context line 32 at pane width (36 wider). ctxBottom: the context line's foot, 8px above
   * the dock. Panels keep their roomy sizes */
  const barH = 36;
  const ctxH = pane ? 32 : 36;
  const edge = phone ? 8 : 12;
  const ctxBottom = edge + 40 + 8;
  /** The left card as last set at a wide window: what localStorage keeps, and what comes back when the window widens again */
  const wideLeft = useRef(true);
  /** Clean view (⇧⌘\ or View): every card, the dock and the context line step away; Esc, the same key or the handle bring them back */
  const [clean, setClean] = useState(false);
  /** The canvas area: the whole window */
  const win = winRaw;
  /** The comment opened from its pin: highlighted in the inspector's list */
  const [openCmt, setOpenCmt] = useState<string | null>(null);
  const [minimapOpen, setMinimapOpen] = useState(true);
  /** The left card's foot and the dock's width, measured: the navigation card keeps clear of both (see navLift and mapTop below) */
  const [leftEl, setLeftEl] = useState<HTMLElement | null>(null);
  const [leftBottom, setLeftBottom] = useState(0);
  useLayoutEffect(() => {
    if (!leftEl) return;
    const read = () => setLeftBottom(Math.round(leftEl.getBoundingClientRect().bottom));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(leftEl);
    return () => ro.disconnect();
  }, [leftEl, win.w, win.h]);
  /** The hint's height in the context line: 36 like the element toolbar, taller where the first-run hints stack */
  const [hintH, setHintH] = useState(0);
  /** The hint's width: the first-run hints can reach past the folded dock into the left column (the navigation card then rises) */
  const [hintW, setHintW] = useState(0);
  const onHintSize = useCallback((h: number, w: number) => {
    setHintH(h);
    setHintW(w);
  }, []);
  const [dockW, setDockW] = useState(0);
  /** Where the minimap would be (set while rendering, below) and whether what is on the context line now reaches over it: measured,
   *  the map yields only while that is on screen */
  const mapRect = useRef<{ left: number; right: number; top: number; bottom: number } | null>(null);
  const [ctxOverMap, setCtxOverMap] = useState(false);
  useLayoutEffect(() => {
    const w = document.querySelector<HTMLElement>(".oc .oc-dock")?.offsetWidth ?? 0;
    if (w !== dockW) setDockW(w);
    const m = mapRect.current;
    const over =
      !!m &&
      [...document.querySelectorAll<HTMLElement>(".oc .etb.oc-anchored, .oc .canvas-hint, .oc .oc-ask, .oc .oc-result")].some((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.left < m.right + 8 && r.right > m.left - 8 && r.top < m.bottom + 8 && r.bottom > m.top - 8;
      });
    if (over !== ctxOverMap) setCtxOverMap(over);
  });
  const [menu, setMenu] = useState<MenuState>(null);
  const [hist, setHist] = useState({ canUndo: false, canRedo: false, undo: [] as string[], redo: [] as string[] });
  /** reloadKeys: bumped to reload a board's iframe. versions: bumped whenever a board's file changed, reloaded or patched in place
   *  (what is derived from its content: layers, lint, tweaks; the thumbnail follows the server's stamps below) */
  const [reloadKeys, setReloadKeys] = useState<Record<string, number>>({});
  const [versions, setVersions] = useState<Record<string, number>>({});
  /** Each board's render stamp from the server (the board list, then file-changed events): its thumbnail's URL carries it */
  const [stamps, setStamps] = useState<Record<string, string>>({});
  const bump = (f: string) => (k: Record<string, number>) => ({ ...k, [f]: (k[f] ?? 0) + 1 });
  /** The app's own edits shown in place, and the watcher's echoes they make (livePatch.ts) */
  const echo = useRef(createEcho()).current;
  /** A board's file is at hash (an echo; current: asked just now): keep the board when it already shows that, else reload it */
  const boardChanged = useRef<(file: string, hash: string | undefined, current?: boolean) => void>(() => {});
  boardChanged.current = (file, hash, current = false) => {
    const frame = frames.current.get(file);
    const d = echo.decide(file, hash, { shown: shownHash(frame, file), patched: isPatched(frame, file) }, current);
    if (d === "queue" || d === "keep") return;
    if (d === "check")
      return void api
        .get<{ hash: string }>(`/api/file-hash?f=${encodeURIComponent(file)}`)
        .then((r) => boardChanged.current(file, r.hash, true))
        .catch(() => boardChanged.current(file, undefined));
    echo.reset(file);
    setReloadKeys(bump(file));
  };
  const [error, setError] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number } | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  /* ---------- AI requests for the agent you're talking to (host mode, requests.tsx) ---------- */
  const req = useRequests();
  /** The request composer in the context line (where the element toolbar sat): replaced by the inline composer, kept empty */
  const [composer, setComposer] = useState<ComposerTarget | null>(null);
  /** AI at the element (2026-12-02): the inline composer's place and what it is about; a run sent from it; its result marker */
  type InlineAt = { kind: "element" | "board" | "canvas"; file?: string; path?: string; about: string; target: ComposerTarget | null };
  const [inlineAt, setInlineAt] = useState<InlineAt | null>(null);
  const runAt = useRef<{ id: string; at: InlineAt } | null>(null);
  /** The run sent from the inline composer while it works: a marker where its result will appear */
  const [running, setRunning] = useState<{ id: string; at: InlineAt } | null>(null);
  const [result, setResult] = useState<(RunEnd & { at: InlineAt }) | null>(null);
  /** Requests left for your agent, at their elements (2026-12-04): which markers are open, and the finished ones put away */
  const [mkOpen, setMkOpen] = useState<ReadonlySet<string>>(new Set());
  const [mkDismissed, dismissMarkers] = useDismissed();
  const reqStates = useRef<Map<string, string> | null>(null);
  const chatHandle = useRef<ChatHandle | null>(null);
  /** The one-time Switch / Keep Easel chat card, holding the Ask AI that opened it */
  const [intro, setIntro] = useState<{ target: AskTarget; chat: () => void } | null>(null);
  /** Host mode, after Use Easel chat: the AI tab shows Easel's chat until Back to requests */
  const [chatOnce, setChatOnce] = useState(false);
  const [rightTab, setRightTab] = useState<"inspect" | "chat">("inspect");
  const [chatDraft, setChatDraft] = useState("");
  const [chatAttach, setChatAttach] = useState<Attach>({ comments: [], refs: [] });
  const [errors, setErrors] = useState<Record<string, BoardError[]>>({});
  const chatListeners = useRef(new Set<(id: string, ev: ChatEvent) => void>());
  const chatSubscribe = useCallback((fn: (id: string, ev: ChatEvent) => void) => {
    chatListeners.current.add(fn);
    return () => void chatListeners.current.delete(fn);
  }, []);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const savingRef = useRef(0);
  const [leftTab, setLeftTab] = useState<"boards" | "assets" | "tokens">("boards");
  const [assetsVersion, setAssetsVersion] = useState(0);
  const [picker, setPicker] = useState<null | ((a: Asset) => void)>(null);
  const [selectedShapes, setSelectedShapes] = useState<string[]>([]);
  /** Single selected shape (options panel); null when none or several */
  const selectedShape = selectedShapes.length === 1 ? selectedShapes[0] : null;
  const setSelectedShape = (id: string | null) => setSelectedShapes(id ? [id] : []);
  const [tokensVersion, setTokensVersion] = useState(0);
  const tokens = useTokens(tokensVersion);
  const [author, setAuthor] = useState<string>(() => {
    try {
      return localStorage.getItem("design-canvas:author") ?? "";
    } catch {
      return "";
    }
  });
  useEffect(() => {
    if (!author) api.get<{ name: string }>("/api/me").then((r) => r.name && setAuthor(r.name)).catch(() => {});
  }, []);
  useEffect(() => setAuthorName(author), [author]);
  const me = author || strings.app.defaultAuthor;
  // A marker opens by itself when you leave a request (one by you that was not there before) and when one finishes; the first read of
  // the comments (a reload) opens nothing
  useEffect(() => {
    if (!commentsRead.current) return;
    const now = new Map(comments.filter(isReq).map((c) => [c.id, c.request!.state]));
    const prev = reqStates.current;
    reqStates.current = now;
    if (!prev) return;
    const opened = comments.filter((c) => {
      if (!isReq(c)) return false;
      const was = prev.get(c.id);
      const st = c.request!.state;
      return was ? was !== st && (st === "done" || st === "failed") : st === "waiting" && c.author === me;
    });
    if (opened.length) setMkOpen((s) => new Set([...s, ...opened.map((c) => c.id)]));
  }, [comments]);
  const [lint, setLint] = useState<LintItem[] | null>(null);
  const [a11y, setA11y] = useState<A11yItem[] | null>(null);
  const pendingPick = useRef<{ file: string; paths: string[] } | null>(null);
  // The newest click handler, for a click that had to wait for its board to load
  const pickAtRef = useRef<(f: string, at: { clientX: number; clientY: number }, how: { add: boolean; double: boolean }) => void>(() => {});
  const [guidesOn, setGuidesOn] = useState(true);
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return (localStorage.getItem("design-canvas:theme") as Theme) || "system";
    } catch {
      return "system";
    }
  });
  useEffect(() => {
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("design-canvas:theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);
  /** When we must go to new boards not yet in board.json (e.g. N variants): go once they arrive */
  const [locate, setLocate] = useState<string[] | null>(null);
  const restored = useRef(false);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const [frameTick, setFrameTick] = useState(0);
  const boardNodes = useNodeCache();
  const searchRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const ask = useDialog();
  /** The one way to change your name: comments, and the name live-share guests see (saved on this computer, not in the folder) */
  /** title: the dialog's own (from the Share popover it reads as the name guests see) */
  const renameAuthor = async (title: string = strings.dialog.authorTitle) => {
    const r = await ask.prompt({ title, label: strings.dialog.name, value: author, ok: strings.dialog.save });
    if (!r?.value.trim()) return;
    setAuthor(r.value.trim());
    try {
      localStorage.setItem("design-canvas:author", r.value.trim());
    } catch {
      /* ignore */
    }
  };
  // New-version notice: a dot beside the project's name and a row on top of the project menu while a newer Easel exists (no toast at
  // launch). Asked when the page loads, every three hours, and when the server says the update moved on. The row updates in one click
  // where Easel can replace itself (npx's cache, a global install), else copies the command. Across the restart the page waits for the
  // new server, reloads to the same link and says it once
  const [upd, setUpd] = useState<UpdateInfo | null>(null);
  const loadUpd = useCallback(() => api.update().then((u) => (setUpd(u), u), () => null), []);
  useEffect(() => {
    void loadUpd().then((u) => {
      let was: { to: string } | null = null;
      try {
        was = JSON.parse(sessionStorage.getItem(UPDATING) ?? "null");
        sessionStorage.removeItem(UPDATING);
      } catch {}
      if (was && u && u.current === was.to) toast({ tone: "ok", text: strings.update.done(was.to), ms: 6000 });
    });
    const t = window.setInterval(() => void loadUpd(), 3 * 60 * 60 * 1000);
    return () => window.clearInterval(t);
  }, [loadUpd, toast]);
  const updWhy = (why?: string) => (why && strings.update.why[why]) || strings.update.why.failed;
  const copyUpdate = (command: string) =>
    void navigator.clipboard.writeText(command).then(
      () => toast({ tone: "ok", text: strings.update.copied, code: command, ms: 8000 }),
      () => toast({ text: strings.update.copied, code: command, ms: 12000 }),
    );
  /** The row's click: one-click where it can, else the command */
  const runUpdate = async () => {
    const u = upd?.update;
    if (!u) return;
    if (!u.self) return copyUpdate(u.command);
    const { pid } = await api.health().catch(() => ({ pid: 0 }));
    const r = await api.applyUpdate().catch(() => ({ status: 0, body: {} as { why?: string; command?: string } }));
    if (r.status !== 202) {
      void loadUpd();
      return toast({ tone: "error", text: strings.update.failed(u.latest, updWhy(r.body.why)), action: { label: strings.update.copy, run: () => copyUpdate(r.body.command ?? u.command) }, ms: 12000, slot: "update" });
    }
    try {
      sessionStorage.setItem(UPDATING, JSON.stringify({ to: u.latest }));
    } catch {}
    setUpd((x) => (x ? { ...x, state: { phase: "installing", to: u.latest } } : x));
    toast({ dot: true, text: strings.update.updating(u.latest), ms: 600000, slot: "update" });
    // Wait for the new server (another pid on the same port), then reload to the same link; a failure comes back as the state
    for (let i = 0; i < 600; i++) {
      await new Promise((res) => setTimeout(res, 1000));
      const h = await api.health().catch(() => null);
      if (h && pid && h.pid !== pid) return window.location.reload();
      if (!h) continue;
      const now = await loadUpd();
      if (now?.state?.phase === "failed") {
        try {
          sessionStorage.removeItem(UPDATING);
        } catch {}
        return toast({ tone: "error", text: strings.update.failed(u.latest, updWhy(now.state.why)), action: { label: strings.update.copy, run: () => copyUpdate(now.state?.command ?? u.command) }, ms: 15000, slot: "update" });
      }
    }
  };
  /** The project menu's top row (and the dot's), or nothing while up to date */
  const updateRows = (info: UpdateInfo | null = upd): MenuItem[] => {
    const u = info?.update;
    if (!u) return [];
    const st = info?.state;
    const going = st && st.phase !== "failed";
    const row: MenuItem = going
      ? { label: strings.update.updating(u.latest), note: strings.update.versions(u.current, u.latest), dot: true, disabled: true, run: () => {} }
      : st?.phase === "failed"
        ? { label: strings.update.copyRow, note: updWhy(st.why), dot: true, run: () => copyUpdate(st.command ?? u.command) }
        : !u.self
          ? { label: strings.update.row(u.latest), note: `${strings.update.versions(u.current, u.latest)} · ${updWhy(u.why)}`, dot: true, tip: u.command, run: () => copyUpdate(u.command) }
          : info?.busy
            ? { label: strings.update.row(u.latest), note: strings.update.why.busy, dot: true, disabled: true, run: () => {} }
            : { label: strings.update.row(u.latest), note: strings.update.versions(u.current, u.latest), dot: true, run: () => void runUpdate() };
    // After a failure: the command first (what works for sure), then trying again (the network came back, a folder was made writable)
    const retry: MenuItem[] = st?.phase === "failed" && u.self && !info?.busy ? [{ label: strings.update.retry, run: () => void runUpdate() }] : [];
    return [row, ...retry, "sep"];
  };
  const getFrame = useCallback((f: string) => frames.current.get(f) ?? null, [frameTick]);
  const editRef = useRef<ReturnType<typeof useElementSelect> | null>(null);
  const boardRef = useRef<Board | null>(null);
  boardRef.current = board;
  const draftTimer = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api.board();
      setData(d);
      setStamps(d.stamps ?? {});
      setBoard((prev) => keepUnchanged(prev, d.board));
      setError(null);
    } catch (e) {
      setError(String((e as Error).message));
    }
  }, []);
  const commentsRead = useRef(false);
  const loadComments = useCallback(
    () =>
      api
        .get<{ comments: Comment[] }>("/api/comments")
        .then((r) => {
          commentsRead.current = true;
          setComments(r.comments);
        })
        .catch(() => {}),
    [],
  );
  const loadHistory = useCallback(() => api.get<typeof hist>("/api/history").then(setHist).catch(() => {}), []);
  // Every board that loads reports its errors, so this runs once per new iframe: the same list keeps the same object (no render)
  const loadErrors = useCallback(() => api.get<{ errors: Record<string, BoardError[]> }>("/api/errors").then((r) => setErrors((cur) => (JSON.stringify(cur) === JSON.stringify(r.errors) ? cur : r.errors))).catch(() => {}), []);
  /* ---------- Who changed what: board tags and the History menu ---------- */
  const act = useActivity(data?.dir ?? null);
  const [tagPop, setTagPop] = useState<{ file: string; key: string; conflict: string[] | null; busy: boolean } | null>(null);
  const [tagCmp, setTagCmp] = useState<{ file: string; step: string; added: boolean } | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  /* ---------- Who is on which board, and picking a version (Use this) ---------- */
  const [occ, setOcc] = useState<Occupancy>({});
  const [useOpen, setUseOpen] = useState<{ file: string; busy: boolean } | null>(null);
  const [histBusy, setHistBusy] = useState(false);
  const caretRef = useRef<HTMLButtonElement>(null);
  // Card rows with text buttons: widths rounded up so every control starts on a whole pixel
  const leftTabsRef = useRef<HTMLDivElement>(null);
  const rightTabsRef = useRef<HTMLDivElement>(null);
  const rheadRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    snapWidths(leftTabsRef.current);
    snapWidths(rightTabsRef.current);
    snapWidths(rheadRef.current);
    // The top-right card's buttons (Comments to the zoom percent) as wide as they are now; the resting card's width
    const rh = rheadRef.current;
    const first = rh?.querySelector<HTMLElement>(".oc-cmts");
    if (!rh || !first) return;
    // Out of sight (clean view): nothing to measure
    const last = [...rh.children].filter((e) => e.getClientRects().length).pop();
    if (!last || !first.getClientRects().length) return;
    const buttonsW = Math.ceil(last.getBoundingClientRect().right - first.getBoundingClientRect().left);
    const w = rh.closest<HTMLElement>(".oc-right.is-rest")?.offsetWidth ?? 0;
    if (w !== restRightW) setRestRightW(w);
    // What the top-left card needs at least: its buttons, the divider and ›, and a few letters of the project's and the page's names
    const head = document.querySelector<HTMLElement>(".oc-left .oc-head");
    const lcard = head?.closest<HTMLElement>(".oc-left");
    if (!head || !lcard) return;
    // Each name as wide as it would be uncut (the button less its cut text plus the text's own width); the project's counted up to
    // PROJECT_KEEP, the page's whole: the right card folds before the page's name is cut, and before the project's goes under that
    // A name's button less its text: from the button's left to its last part's right, and its right padding (not the button's own
    // width, which its min-width may stretch past its contents)
    const chromeOf = (e: HTMLElement, x: HTMLElement) => {
      const end = [...e.children].filter((c) => c.getClientRects().length).pop()!.getBoundingClientRect().right;
      return end - e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingRight) - x.getBoundingClientRect().width;
    };
    const natural = (e: HTMLElement | null, t: string) => {
      const x = e?.querySelector<HTMLElement>(t);
      // scrollWidth is rounded (down, too): an uncut name's own fractional width is the larger
      return e && x ? Math.ceil(chromeOf(e, x) + Math.max(x.scrollWidth, x.getBoundingClientRect().width)) : 0;
    };
    const proj = head.querySelector<HTMLElement>(".oc-project");
    const page = head.querySelector<HTMLElement>(".oc-page");
    const named = (proj?.getBoundingClientRect().width ?? 0) + (page?.getBoundingClientRect().width ?? 0);
    // The least a name is cut to: its first four letters and … (a shorter name whole). Held as the button's min-width, so no name
    // ever shows less
    const least = (e: HTMLElement | null, t: string) => {
      const x = e?.querySelector<HTMLElement>(t);
      if (!e || !x) return 0;
      // Four letters that show: spaces do not count ("02 영…" is three)
      const letters = [...(x.textContent ?? "")];
      let n = 0;
      const cut = letters.findIndex((ch) => /\S/.test(ch) && ++n > 4);
      if (cut < 0) return natural(e, t);
      const c = (measureCtx.current ??= document.createElement("canvas").getContext("2d"));
      if (!c) return 0;
      c.font = getComputedStyle(x).font;
      return Math.ceil(chromeOf(e, x) + c.measureText(letters.slice(0, cut).join("").trimEnd() + "…").width);
    };
    const projLeast = least(proj, ".app-title");
    const pageLeast = least(page, ".oc-page-name");
    if (proj && proj.style.minWidth !== `${projLeast}px`) proj.style.minWidth = `${projLeast}px`;
    if (page && page.style.minWidth !== `${pageLeast}px`) page.style.minWidth = `${pageLeast}px`;
    // Steps 3 to 5 (the counts, ▷, the prototype view's three) wait until both names are down to four letters: a count says more than
    // the rest of a name. From step 6 the project's name is out of the card (its menu opens from the top of the page's): the page's
    // name alone
    const want = (step: number) =>
      step < 2 ? Math.min(natural(proj, ".app-title"), PROJECT_KEEP) + natural(page, ".oc-page-name") : step < 6 ? projLeast + pageLeast : pageLeast;
    // The row as long as its contents (from the card's left to its last part's right, and the padding), also when the card cuts it
    // or is wider than it; less the names
    const rowEnd = [...head.children].filter((c) => c.getClientRects().length).pop()?.getBoundingClientRect().right ?? 0;
    const fixed = rowEnd - head.getBoundingClientRect().left + parseFloat(getComputedStyle(head).paddingRight) - named;
    const collapsed = lcard.classList.contains("is-collapsed");
    // The row's whole width, names uncut: the resting card is that (up to its room), and so is the open panel when wider than 240, so
    // the row (the same row) does not change when the panel opens
    const rowW = Math.ceil(fixed + Math.min(200, natural(proj, ".app-title")) + natural(page, ".oc-page-name")); // 200: the name's max-width
    if (rowW !== restLeftW) setRestLeftW(rowW);
    // Room for the right card's buttons at a step: from 8px after the left card to the window's right edge less the card's inset and padding
    // and, on the canvas, never more than the open column's row holds (4 and 16 in), so opening the column moves none of them (the
    // prototype view's card stays a card over an open column: see style.css)
    const room = (step: number) => (step >= RIGHT_STEPS ? Infinity : Math.min(focusFile ? Infinity : COL_W - 4 - 16, winRaw.w - edge * 2 - 8 - 8 - (collapsed ? fixed + want(step) : lcard.offsetWidth)));
    // Whenever what decides the fit changes (the window's width, the left card opening or closing, the view, the names, the counts),
    // start again from all labels and fold step by step: layout effects re-render before paint, so no step is ever seen
    const key = [winRaw.w, collapsed, focusFile, board?.title, currentPage, openComments, rest].join("|");
    if (key !== stepKey.current) {
      stepKey.current = key;
      if (rightStep !== 0) return setRightStep(0);
    }
    if (buttonsW > room(rightStep) && rightStep < RIGHT_STEPS) setRightStep(rightStep + 1);
  });
  const [restRightW, setRestRightW] = useState(0);
  /** Other Easel canvases running on this machine, for the project menu (server: /api/projects); fetched on load and on focus */
  type Other = { port: number; title: string; root: string };
  const [others, setOthers] = useState<Other[]>([]);
  const loadOthers = () => api.get<{ projects: Other[] }>("/api/projects").then((r) => setOthers(r.projects), () => setOthers([]));
  useEffect(() => {
    void loadOthers();
    window.addEventListener("focus", loadOthers);
    return () => window.removeEventListener("focus", loadOthers);
  }, []);
  /** How far the top-right card has folded its labels to keep clear of the top-left card (0: all labels; see RIGHT_STEPS) */
  const [rightStep, setRightStep] = useState(0);
  const stepKey = useRef("");
  const measureCtx = useRef<CanvasRenderingContext2D | null>(null);
  const [restLeftW, setRestLeftW] = useState(240);

  useEffect(() => {
    void load();
    void loadComments();
    void loadHistory();
    void loadErrors();
  }, [load, loadComments, loadHistory, loadErrors]);
  // Tab title: the canvas (project) name first, so several canvases are told apart
  useEffect(() => {
    document.title = board?.title ? strings.app.docTitle(board.title) : strings.app.title;
  }, [board?.title]);

  // Collect errors inside boards: sent by the script the server injects into screen HTML (start → errors → loaded; later errors arrive immediately)
  useEffect(() => {
    const live = new Map<string, { list: BoardError[]; loaded: boolean; t?: number }>();
    const flush = (file: string) => {
      const st = live.get(file)!;
      window.clearTimeout(st.t);
      st.t = window.setTimeout(() => void api.put("/api/errors", { file, errors: st.list }).catch(() => {}), 200);
    };
    const onMsg = (e: MessageEvent) => {
      const d = e.data;
      if (!d || d.type !== "dc-error" || typeof d.file !== "string") return;
      if (d.start) return void live.set(d.file, { list: [], loaded: false });
      const st = live.get(d.file) ?? { list: [], loaded: true };
      live.set(d.file, st);
      if (d.loaded) {
        st.loaded = true;
        return flush(d.file);
      }
      if (st.list.length < 20 && !st.list.some((x) => x.message === d.message)) st.list.push({ kind: d.kind, message: d.message, line: d.line });
      if (st.loaded) flush(d.file);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  /* ---------- Save and undo ---------- */
  /** Updates state. With a label it saves right away and records it in undo history. "draft" saves a bit later without a history entry (while typing) */
  const update = useCallback(
    (fn: (b: Board) => Board, label?: string | "draft") => {
      const prev = boardRef.current;
      if (!prev) return;
      const next = fn(prev);
      boardRef.current = next;
      setBoard(next);
      if (!label) return;
      if (draftTimer.current) window.clearTimeout(draftTimer.current);
      const save = () => {
        savingRef.current++;
        return api
          .saveBoard(boardRef.current!, label === "draft" ? undefined : label)
          .catch((e) => toast({ tone: "error", text: strings.toast.saveFailed(e.message) }))
          .finally(() => savingRef.current--);
      };
      if (label === "draft")
        draftTimer.current = window.setTimeout(() => {
          draftTimer.current = null;
          void save();
        }, DRAFT_SAVE_DELAY);
      else void save();
    },
    [toast],
  );

  const undoRedo = useCallback(
    async (dir: "undo" | "redo") => {
      try {
        const r = await api.post<{ label: string | null }>(`/api/history/${dir}`, {});
        if (r.label) toast({ text: strings.toast.undoRedoDone(dir, strings.activity.stepName(r.label)) });
        else toast({ text: dir === "undo" ? strings.toast.nothingToUndo : strings.toast.nothingToRedo });
        await load();
      } catch (e) {
        toast({ tone: "error", text: String((e as Error).message) });
      }
      void loadHistory();
    },
    [toast, load, loadHistory],
  );
  const undoAction = { label: strings.toast.undoAction, run: () => void undoRedo("undo") };

  /* ---------- HTML editing ---------- */
  const doEdit = useCallback(
    async (payload: Record<string, unknown>, file: string | null = editFile) => {
      if (!file) return false;
      // An echo of this write that arrives before the answer waits for it: the answer may let the board keep its patched DOM
      echo.begin(file);
      try {
        const r = await api.post<EditResult>("/api/edit", { file, ...payload });
        if (r.base && r.hash && applyLive(frames.current.get(file), file, r)) {
          echo.patched(file, r.base, r.hash);
          setVersions(bump(file));
        }
        return true;
      } catch (e) {
        editRef.current?.setError(String((e as Error).message));
        toast({ tone: "error", text: String((e as Error).message) });
        return false;
      } finally {
        for (const h of echo.end(file)) boardChanged.current(file, h);
      }
    },
    [editFile, toast, echo],
  );
  /** Double-click: edit a text-only element in place. Enter during IME composition is ignored. While typing the board takes the
   *  pointer (to place the caret); its links and buttons still do nothing, and a press outside the text ends the edit */
  const onTextEdit = useCallback(
    (file: string, el: HTMLElement, path: string) => {
      if (Array.from(el.children).some((c) => c.tagName !== "BR")) {
        editRef.current?.setError(strings.toast.textOnly);
        return;
      }
      const before = el.innerText ?? "";
      bumpHint("edits");
      setTyping(file);
      const ownEditable = el.getAttribute("contenteditable");
      el.contentEditable = "true";
      el.focus();
      const doc = el.ownerDocument;
      const r = doc.createRange();
      r.selectNodeContents(el);
      doc.getSelection()?.removeAllRanges();
      doc.getSelection()?.addRange(r);
      const guard = (e: Event) => {
        if (el.contains(e.target as Node)) return void (e.type === "click" && e.preventDefault());
        e.preventDefault();
        e.stopPropagation();
        if (e.type === "mousedown") el.blur();
      };
      doc.addEventListener("mousedown", guard, true);
      doc.addEventListener("click", guard, true);
      let cancelled = false;
      const finish = async () => {
        el.removeEventListener("keydown", onKey);
        doc.removeEventListener("mousedown", guard, true);
        doc.removeEventListener("click", guard, true);
        // Back to the attribute the file has: a board kept without a reload must match its source
        if (ownEditable == null) el.removeAttribute("contenteditable");
        else el.setAttribute("contenteditable", ownEditable);
        setTyping(null);
        // Focus left in the board would keep the app's shortcuts (Esc, ⌘Z) from the window
        if (document.activeElement === doc.defaultView?.frameElement) focusCanvas();
        const text = (el.innerText ?? "").replace(/\n$/, "");
        if (cancelled || text === before) {
          if (cancelled) el.innerText = before;
          return;
        }
        const hash = await hashOf(file, path);
        if (!(await doEdit({ op: "setText", path, hash, text }, file))) el.innerText = before; // Shift+Enter line breaks become <br> in the source
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.isComposing || e.keyCode === 229) return; // Enter during composition only commits the character
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          el.blur();
        } else if (e.key === "Escape") {
          cancelled = true;
          el.blur();
        }
      };
      // If focus leaves during IME composition, wait until composition ends, then save
      let composing = false;
      let blurWhileComposing = false;
      const onStart = () => (composing = true);
      const onEnd = () => {
        composing = false;
        if (blurWhileComposing) done();
      };
      const done = () => {
        el.removeEventListener("compositionstart", onStart);
        el.removeEventListener("compositionend", onEnd);
        el.removeEventListener("blur", onBlur);
        void finish();
      };
      const onBlur = () => {
        if (composing) blurWhileComposing = true;
        else done();
      };
      el.addEventListener("compositionstart", onStart);
      el.addEventListener("compositionend", onEnd);
      el.addEventListener("keydown", onKey);
      el.addEventListener("blur", onBlur);
    },
    [doEdit],
  );
  /** An element's hash for the next edit. Also the safety net for a board patched in place: when the file is not the version the board
   *  shows (nothing on the way to say so), the board reloads */
  const hashOf = (file: string, path: string) =>
    api.get<{ hash: string; fileHash?: string }>(`/api/element?f=${encodeURIComponent(file)}&path=${encodeURIComponent(path)}`).then((r) => {
      if (r.fileHash && isPatched(frames.current.get(file), file)) boardChanged.current(file, r.fileHash, true);
      return r.hash;
    });
  /** Move element: compute the new path after moving and reselect it */
  const moveElement = async (path: string, plan: DropPlan) => {
    if (!editFile) return;
    const hash = await hashOf(editFile, path);
    if (!(await doEdit({ op: "move", path, hash, ...plan }))) return;
    void editRef.current?.select([movedPath(path, plan.toParentPath, plan.index)]);
    toast({ text: plan.freeze.length ? strings.toast.movedFrozen : strings.toast.moved, action: undoAction });
  };
  /** ⌘C: put the element source on the app clipboard (works across boards) and the system clipboard */
  const copyElement = async () => {
    const sel = edit.state.selection;
    if (!editFile || !sel) return;
    const { source } = await api.get<{ source: string }>(`/api/element?f=${encodeURIComponent(editFile)}&path=${encodeURIComponent(sel.path)}&full=1`);
    try {
      localStorage.setItem("design-canvas:clip", JSON.stringify({ source, file: editFile, path: sel.path, tag: sel.tag }));
    } catch {
      /* ignore */
    }
    await navigator.clipboard?.writeText(source).catch(() => {});
    toast({ tone: "ok", text: strings.toast.copiedElement(sel.tag, mod) });
  };
  /** ⌘V: paste after the selected element (or at the end of body) */
  const pasteElement = async () => {
    if (!editFile) return;
    let clip: { source: string; file: string; tag: string } | null = null;
    try {
      clip = JSON.parse(localStorage.getItem("design-canvas:clip") ?? "null");
    } catch {
      clip = null;
    }
    if (!clip) return toast({ text: strings.toast.nothingCopied });
    const sel = edit.state.selection;
    const path = sel?.file === editFile ? sel.path : "";
    if (await doEdit({ op: "insert", path, hash: path ? sel!.hash : undefined, position: "after", html: clip.source })) {
      toast({ tone: "ok", text: strings.toast.pasted(clip.file, clip.tag), action: undoAction });
      if (path) {
        const parts = path.split("/");
        parts[parts.length - 1] = String(Number(parts[parts.length - 1]) + 1);
        setTimeout(() => void editRef.current?.select([parts.join("/")]), 600);
      }
    }
  };
  const replaceImage = (path: string, isImg: boolean) =>
    setPicker(() => async (a: Asset) => {
      setPicker(null);
      if (!editFile) return;
      const hash = await hashOf(editFile, path);
      const ok = isImg ? await doEdit({ op: "setAttr", path, hash, name: "src", value: a.ref }) : await doEdit({ op: "setStyle", path, hash, prop: "background-image", value: `url("${a.ref}")` });
      if (ok) toast({ tone: "ok", text: strings.toast.imageReplaced(a.name), action: undoAction });
    });

  const elementMenuRef = useRef<((path: string, at: { clientX: number; clientY: number }) => void) | null>(null);
  const edit = useElementSelect(editFile, getFrame);
  editRef.current = edit;
  // Live share with editing open: guests see what the owner has selected ("(owner) editing"); a guest saving that element is told here
  const ownSel = editFile && edit.state.paths.length === 1 ? `${editFile}\n${edit.state.paths[0]}` : "";
  useEffect(() => {
    if (!liveOn || liveState.edit !== "on") return;
    const [file, path] = ownSel ? ownSel.split("\n") : [];
    sendLiveSelect(ownSel ? { file, path } : null);
  }, [ownSel, liveOn, liveState.edit]);
  useEffect(() => {
    if (!liveEdited || Date.now() - liveEdited.at > 2000) return;
    if (liveEdited.file === editFile && edit.state.paths.includes(liveEdited.path)) toast({ tone: "info", text: strings.live.changedBy(liveEdited.name) });
  }, [liveEdited]);
  /** Each change from the toolbar or the panel: a fresh hash, then one edit (one undo step), one after another */
  const styleQueue = useRef<Promise<unknown>>(Promise.resolve());
  const setElementStyle = (prop: string, value: string) => {
    const file = editFile;
    const path = edit.state.selection?.path;
    if (!file || !path) return;
    styleQueue.current = styleQueue.current.then(async () => {
      const hash = await hashOf(file, path).catch(() => null);
      if (hash) await doEdit({ op: "setStyle", path, hash, prop, value }, file);
    });
  };

  // Server notifications: redraw only boards whose files changed; reload board.json if it changed externally
  useEffect(
    () =>
      connectEvents((e: ServerEvent) => {
        liveEvent(e);
        cloudEvent(e);
        if (e.type === "file-changed") {
          setVersions(bump(e.file));
          if (e.stamp) setStamps((s) => (s[e.file] === e.stamp ? s : { ...s, [e.file]: e.stamp! }));
          if (e.kind !== "change") {
            echo.reset(e.file);
            setReloadKeys(bump(e.file));
            void load();
          } else boardChanged.current(e.file, e.hash);
        } else if (e.type === "board-changed" && e.source !== clientId) {
          void load();
          act.reload();
        } else if (e.type === "comments-changed") void loadComments();
        else if (e.type === "update-state") void loadUpd();
        else if (e.type === "history-changed") {
          void loadComments(); // a done request's Undo the change follows the history (undone, or gone)
          void loadHistory();
          act.reload();
        }
        else if (e.type === "errors-changed") void loadErrors();
        else if (e.type === "assets-changed") setAssetsVersion((v) => v + 1);
        else if (e.type === "tokens-changed") setTokensVersion((v) => v + 1);
        else if (e.type === "app-changed") window.location.reload();
        else if (e.type === "chat") for (const fn of chatListeners.current) fn(e.id, e.ev);
        // Sent on every (re)connect: the chat notices when the server restarted and its undo history is gone
        else if (e.type === "hello") for (const fn of chatListeners.current) fn("", { kind: "boot", boot: e.boot });
        else if (e.type === "occupancy") setOcc(e.boards);
        else if (e.type === "requests-settings" || e.type === "agents-changed") req.reload();
      }),
    [load, loadComments, loadHistory, loadErrors, act.reload, req.reload],
  );

  /* ---------- Pages and visibility ---------- */
  const pages = board?.pages ?? [];
  const currentPage = pages.find((p) => p.id === page)?.id ?? pages[0]?.id ?? null;
  const onPage = useCallback((item: { page?: string }) => !pages.length || (item.page ?? pages[0].id) === currentPage, [pages, currentPage]);
  // Set: a file listed twice in board.json order must not render two boards with one key (React #185 loop)
  const visibleBoards = useMemo(() => (board ? [...new Set(board.order)].filter((f) => board.boards[f] && onPage(board.boards[f])) : []), [board, onPage]);
  const visibleNotes = useMemo(() => (board ? Object.keys(board.notes).filter((id) => onPage(board.notes[id])) : []), [board, onPage]);
  const size = canvasSize ?? win;
  /** Lint and a11y checks run again when boards cross the live threshold */
  const liveZoom = useViewValue(viewStore, (v) => v.zoom >= 0.25);
  /** The fork arrows, drawn under the boards; the canvas gives them its zoom */
  const underLayer = useCallback((zoom: number) => (board ? <ForkLinks board={board} files={visibleBoards} zoom={zoom} /> : null), [board, visibleBoards]);
  /** Decision c: boards run under the cards, but Fit all and zoom-to-selection keep to the clear area between them and above the
   * context line (x 264 to 1140 at 1440 wide with both cards). The inspector's column counts even at rest: its header stands at the top */
  const clearArea = (): Rect => {
    const inset = edge;
    if (clean) return { x: 0, y: 0, w: size.w, h: size.h };
    const x = !pane && leftOpen ? inset + 240 + inset : 0;
    const right = !pane && rightOpen ? size.w - COL_W : size.w;
    const y = inset + barH;
    const bottom = size.h - ctxBottom - ctxH;
    return { x, y, w: right - x, h: bottom - y };
  };
  /** Centre a board point in the clear area (minimap jumps) */
  const centreOn = (x: number, y: number) => {
    const a = clearArea();
    setView((v) => ({ ...v, x: Math.round(a.x + a.w / 2 - x * v.zoom), y: Math.round(a.y + a.h / 2 - y * v.zoom) }));
  };

  // First run: restore the saved view (zoom, position, page, panels) or fit all. Follows the launch setting if there is one
  useEffect(() => {
    if (restored.current || !board || !canvasSize) return;
    restored.current = true;
    const s = loadSaved(board.title);
    if (s.left != null) wideLeft.current = s.left;
    // Pane widths start with the card at rest, whatever a wide window saved; a choice made at pane width lasts for this tab only
    if (window.innerWidth <= PANE_MAX) setLeftOpen(s.leftPane ?? false);
    else if (s.left != null) setLeftOpen(s.left);
    if (s.minimap != null) setMinimapOpen(s.minimap);
    const launch = board.launch;
    if (launch?.page) setPage(launch.page);
    else if (s.page) setPage(s.page);
    if (launch?.view === "focused" && launch.file && board.boards[launch.file]) setFocusFile(launch.file);
    if (s.view && !launch?.page) setView(s.view);
    else if (!s.view && board.order.length > 0) {
      // True first run: land on the first board at a readable size, not on 98 boards at 4%
      const firstFile = board.order.find((f) => board.boards[f] && onPage(board.boards[f])) ?? board.order[0];
      const first = board.boards[firstFile];
      if (first) {
        const v = fitView([first], canvasSize, 80, clearArea());
        setView({ ...v, zoom: Math.min(v.zoom, 1) });
        // Nothing picked on arrival (2026-12-02): the board is in view; the first click is the person's
        setFirstRunHint(true);
      } else setView(fitView(Object.values(board.boards), canvasSize, 60, clearArea()));
    } else setView(fitView(Object.values(board.boards), canvasSize, 60, clearArea()));
    // A link with a fragment wins over the saved view
    if (location.hash) applyHash(location.hash);
  }, [board, canvasSize]);
  useEffect(() => {
    const on = () => applyHash(location.hash);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  });
  // The URL's fragment follows where you are: a new history step for a page or the prototype view, the same step for a pick
  const lastHash = useRef<{ hash: string; step: string } | null>(null);
  useEffect(() => {
    if (!board || !restored.current) return;
    // Editing inside a board (an element picked) is still that board: its #artboard- link stays
    const one = editFile ?? (selected.length === 1 ? selected[0] : null);
    const hash = focusFile ? `#play-${encodeURIComponent(focusFile)}` : one ? `#artboard-${encodeURIComponent(one)}` : currentPage && pages.length > 1 ? `#page-${encodeURIComponent(currentPage)}` : "";
    // A step is the page and the view: a pick on the same page rewrites the current step
    const step = `${focusFile ? "play" : "canvas"}:${currentPage ?? ""}:${focusFile ?? ""}`;
    const prev = lastHash.current;
    lastHash.current = { hash, step };
    if (location.hash === hash || (!hash && !location.hash)) return;
    const url = `${location.pathname}${location.search}${hash}`;
    if (prev && prev.step !== step && !applyingHash.current) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
  }, [board, currentPage, focusFile, selected, editFile, pages.length]);
  // Remember view state (300ms after the view or the panels last changed)
  useEffect(() => {
    if (!board) return;
    let t = 0;
    const save = () => {
      window.clearTimeout(t);
      // Not before the saved view has been restored (the first view is a placeholder)
      if (!restored.current) return;
      t = window.setTimeout(() => {
        try {
          const saved = { view: viewStore.get(), page: currentPage, left: pane ? wideLeft.current : leftOpen, minimap: minimapOpen } satisfies Saved;
          localStorage.setItem(stateKey(board.title), JSON.stringify(saved));
          sessionStorage.setItem(stateKey(board.title), JSON.stringify({ ...saved, leftPane: pane ? leftOpen : undefined } satisfies Saved));
        } catch {
          /* Failing to save does not affect behavior */
        }
      }, 300);
    };
    save();
    const off = viewStore.subscribe(save);
    return () => {
      off();
      window.clearTimeout(t);
    };
  }, [currentPage, leftOpen, minimapOpen, board?.title, pane]);
  // Crossing PANE_MAX (the pane beside the chat dragged wider or narrower): the card rests at pane width and comes back as it was
  // at wide widths; at wide widths every change of it is the one remembered
  const prevPane = useRef(pane);
  useEffect(() => {
    if (prevPane.current !== pane) {
      prevPane.current = pane;
      if (restored.current) setLeftOpen(pane ? false : wideLeft.current);
      return;
    }
    if (!pane && restored.current) wideLeft.current = leftOpen;
  }, [pane, leftOpen]);

  // Report canvas state to the server (mode, page, visibleArtboards, selectedArtboards, dirty for MCP get_selection)
  useEffect(() => {
    if (!board) return;
    let t = 0;
    const report = () => {
     window.clearTimeout(t);
     t = window.setTimeout(() => {
      const view = viewStore.get();
      const vx = -view.x / view.zoom;
      const vy = -view.y / view.zoom;
      const vw = size.w / view.zoom;
      const vh = size.h / view.zoom;
      const visibleArtboards = fullFile ? [fullFile] : focusFile ? [focusFile] : visibleBoards.filter((f) => {
        const b = board.boards[f];
        return b.x < vx + vw && b.x + b.w > vx && b.y < vy + vh && b.y + b.h > vy;
      });
      void api
        .put("/api/context", {
          mode: playFile ? "play" : focusFile || fullFile ? "focus" : editFile ? "edit" : "canvas",
          page: currentPage,
          pageName: pages.find((p) => p.id === currentPage)?.name ?? null,
          visibleArtboards,
          selectedArtboards: selected,
          dirty: savingRef.current > 0 || !!draftTimer.current,
        })
        .catch(() => {});
     }, 300);
    };
    report();
    const off = viewStore.subscribe(report);
    return () => {
      off();
      window.clearTimeout(t);
    };
  }, [currentPage, selected, editFile, focusFile, fullFile, playFile, visibleBoards, size.w, size.h]);

  useEffect(() => {
    if (!locate || !board || !locate.every((f) => board.boards[f])) return;
    setSelected(locate);
    setView(fitView(locate.map((f) => board.boards[f]), size, 80, clearArea()));
    setLocate(null);
  }, [locate, board]);

  const noteRect = (n: Note) => ({ x: n.x, y: n.y, w: n.w ?? n.maxW ?? 400, h: n.kind === "title" ? 90 : 200 });
  const fitAll = () => {
    if (!board) return;
    setView(fitView([...visibleBoards.map((f) => board.boards[f]), ...visibleNotes.map((id) => noteRect(board.notes[id]))], size, 60, clearArea()));
  };
  const goTo = (files: string[]) => {
    if (!board || !files.length) return;
    setView(fitView(files.map((f) => board.boards[f]).filter(Boolean), size, 80, clearArea()));
  };
  const zoomBy = (k: number) =>
    setView((v) => {
      const z = clamp(v.zoom * k, MIN_ZOOM, MAX_ZOOM);
      const a = clearArea();
      const cx = a.x + a.w / 2;
      const cy = a.y + a.h / 2;
      return { zoom: z, x: Math.round(cx - ((cx - v.x) / v.zoom) * z), y: Math.round(cy - ((cy - v.y) / v.zoom) * z) };
    });
  const zoomTo = (z: number) => zoomBy(z / viewStore.get().zoom);

  /* ---------- Board actions ---------- */
  useEffect(() => {
    if (!firstRunHint) return;
    // Arm the dismiss only after the page has settled, so load-time events don't eat the hint
    let armed = false;
    const arm = window.setTimeout(() => (armed = true), 1500);
    const off = () => armed && setFirstRunHint(false);
    const t = window.setTimeout(() => setFirstRunHint(false), 8000);
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", off, true);
    return () => {
      window.clearTimeout(arm);
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", off, true);
      window.removeEventListener("keydown", off, true);
    };
  }, [firstRunHint]);
  /** Select boards; replacing the selection also lets go of a selected element (the board itself is selected) */
  const select = (files: string[], m: "replace" | "toggle" | "add" = "replace") => {
    setSelected((cur) => (m === "replace" ? files : m === "add" ? [...new Set([...cur, ...files])] : files.reduce((a, f) => (a.includes(f) ? a.filter((x) => x !== f) : [...a, f]), cur)));
    if (m === "replace") setEditFile(null);
    if (files.length && m === "replace") {
      setSelectedNotes([]);
      setSelectedShapes([]);
    }
  };
  const pageField = () => (pages.length && currentPage ? { page: currentPage } : {});

  const createBoard = async (r: Partial<Rect> & { near?: boolean; beside?: string }, template = "blank") => {
    try {
      const made = await api.post<{ file: string; x: number; y: number; w: number; h: number }>("/api/boards/create", { ...r, template, ...pageField() });
      await load();
      setSelected([made.file]);
      setTool("select");
      toast({ tone: "ok", text: strings.toast.boardCreated(made.file), action: undoAction });
      return made;
    } catch (e) {
      toast({ tone: "error", text: strings.toast.boardCreateFailed((e as Error).message) });
      return null;
    }
  };
  const deleteBoards = async (files: string[]) => {
    if (!files.length || !board) return;
    const names = files.map((f) => board.boards[f]?.title ?? f);
    const ok = await ask.confirm({
      title: strings.dialog.deleteBoardsTitle(files.length, names[0]),
      body: strings.dialog.deleteBoardsBody,
      ok: strings.dialog.delete,
      danger: true,
    });
    if (!ok) return;
    try {
      await api.post("/api/boards/delete", { files });
      if (editFile && files.includes(editFile)) setEditFile(null);
      setSelected([]);
      await load();
      toast({ text: strings.toast.boardsDeleted(files.length), action: undoAction });
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
    }
  };
  const duplicateBoard = async (file: string) => {
    try {
      const r = await api.post<{ file: string }>("/api/boards/duplicate", { file });
      await load();
      setSelected([r.file]);
      toast({ tone: "ok", text: strings.toast.duplicated(r.file), action: undoAction });
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
    }
  };
  const renameBoard = async (file: string) => {
    const b = boardRef.current?.boards[file];
    if (!b) return;
    const r = await ask.prompt({ title: strings.dialog.renameBoardTitle, label: strings.dialog.name, value: b.title ?? file.replace(/\.html$/, ""), ok: strings.dialog.rename });
    if (!r || r.value.trim() === (b.title ?? "")) return;
    try {
      await api.post("/api/boards/rename", { file, title: r.value.trim() });
      await load();
      toast({ tone: "ok", text: strings.toast.renamed, action: undoAction });
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
    }
  };
  const renameFile = async (file: string) => {
    const { refs } = await api.get<{ refs: { file: string; count: number }[] }>(`/api/boards/refs?file=${encodeURIComponent(file)}`).catch(() => ({ refs: [] }));
    const r = await ask.prompt({
      title: strings.dialog.renameFileTitle,
      label: strings.dialog.fileName,
      value: file,
      hint: refs.length ? strings.dialog.renameFileRefs(refs.map((x) => x.file).join(", ")) : strings.dialog.renameFileNoRefs,
      ok: strings.dialog.rename,
      extra: refs.length ? { label: strings.dialog.renameFileExtra(refs.reduce((a, x) => a + (x.count ?? 1), 0)), checked: true } : undefined,
    });
    if (!r) return;
    let newFile = r.value.trim();
    if (!newFile.endsWith(".html")) newFile += ".html";
    if (newFile === file) return;
    try {
      await api.post("/api/boards/rename", { file, newFile, updateRefs: r.extra });
      if (editFile === file) setEditFile(newFile);
      setSelected([newFile]);
      await load();
      toast({ tone: "ok", text: strings.toast.fileRenamed(newFile, !!r.extra), action: undoAction });
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
    }
  };
  /** New board from a template at the centre of the clear area */
  const createFromTemplate = (t: (typeof TEMPLATES)[number]) => {
    const a = clearArea();
    const view = viewStore.get();
    const cx = (a.x + a.w / 2 - view.x) / view.zoom;
    const cy = (a.y + a.h / 2 - view.y) / view.zoom;
    // Beside the one board picked, else near the view's centre; the server finds free space either way, and the view goes to it
    const one = selected.length === 1 && board?.boards[selected[0]] ? selected[0] : null;
    const r = one ? { beside: one, w: t.w, h: t.h } : { x: Math.round(cx - t.w / 2), y: Math.round(cy - t.h / 2), w: t.w, h: t.h, near: true };
    void createBoard(r, t.id).then((m) => m && setView(fitView([{ x: m.x, y: m.y, w: m.w, h: m.h }], size, 80, clearArea())));
  };
  const templateMenu = (at: { clientX: number; clientY: number }) =>
    setMenu({
      x: at.clientX,
      y: at.clientY,
      up: true,
      title: strings.menu.newBoard,
      items: TEMPLATES.flatMap((t, i): MenuItem[] => [
        ...(i && TEMPLATES[i - 1].group !== t.group ? ["sep" as const] : []),
        { label: `${t.label} · ${t.size}`, shortcut: t.id === "blank" ? strings.menu.drawWithB : undefined, run: () => createFromTemplate(t) },
      ]),
    });
  /** Open chat (with an optional draft and attachments) */
  const openChat = (draft?: string, files?: string[]) => {
    setRightTab("chat");
    setRightOpen(true); // a card closed by × or ⌘\ grows again
    if (files?.length) setSelected(files);
    if (draft != null) setChatDraft(draft);
    setTimeout(() => chatInputRef.current?.focus(), 0);
  };
  /** The selected element as a request target */
  const elementTarget = (): ComposerTarget | null => {
    const sel = edit.state.selection;
    if (!editFile || !sel || sel.file !== editFile) return null;
    const kind = strings.inspector.kindName(sel.kind ?? sel.tag);
    return { file: editFile, path: sel.path, kind: "element", label: sel.label ? `${kind} “${sel.label.slice(0, 40)}”` : kind };
  };
  const boardTarget = (file: string, kind: ComposerTarget["kind"] = "board", text?: string, boards?: string[]): ComposerTarget => ({
    file,
    path: "",
    kind,
    label: kind === "board" ? (board?.boards[file]?.title ?? file) : `${board?.boards[file]?.title ?? file} · ${strings.requests.kind[kind]}`,
    ...(text ? { text } : {}),
    ...(boards && boards.length > 1 ? { boards } : {}),
  });
  /**
   * Every Ask AI goes through here. Host mode: a request for the agent you're talking to (the composer; with no target, the AI tab's
   * list). Easel-chat mode: chat() as before, except once in Claude desktop with an agent from this project connected, where the
   * Switch / Keep Easel chat card asks first. It never switches by itself
   */
  const askAi = (target: AskTarget, chat: () => void) => {
    if (req.host) return hostAsk(target);
    if (req.ready && !req.settings.intro && inClaudeDesktop() && req.agents.some((a) => a.here)) return void setIntro({ target, chat });
    chat();
  };
  /** Host mode: a target opens the composer, an action runs (Send to AI on a comment), nothing opens the AI tab's list */
  const hostAsk = (target: AskTarget) => {
    setIntro(null);
    if (typeof target === "function") target();
    else openInline(target);
  };
  /** The inline composer: at the element, at a board, or (nothing picked) under the top-right AI for the boards in view */
  const openInline = (target: ComposerTarget | null) => {
    setResult(null);
    chatHandle.current?.check();
    if (target && target.kind === "element") return setInlineAt({ kind: "element", file: target.file, path: target.path, about: target.label, target });
    if (target) return setInlineAt({ kind: "board", file: target.file, about: target.label, target });
    const v = viewStore.get();
    const vx = -v.x / v.zoom, vy = -v.y / v.zoom, vw = size.w / v.zoom, vh = size.h / v.zoom;
    const inView = visibleBoards.filter((f) => { const b = board!.boards[f]; return b.x < vx + vw && b.x + b.w > vx && b.y < vy + vh && b.y + b.h > vy; });
    setInlineAt({ kind: "canvas", about: strings.inline.visible(inView.length), target: inView.length ? boardTarget(inView[0], "board", undefined, inView) : null });
  };
  /** Sends from the inline composer: a request in host mode, an Easel chat run otherwise (the column stays as it is) */
  const sendInline = async (at: InlineAt, text: string): Promise<string | null> => {
    if (req.host) {
      const t = at.target ?? (visibleBoards[0] ? boardTarget(visibleBoards[0], "board", undefined, visibleBoards) : null);
      if (!t) return strings.app.emptyPage;
      try {
        await api.post("/api/requests", { action: "create", file: t.file, path: t.path, text, author: me, attach: { kind: t.kind, label: t.label, ...(t.boards ? { boards: t.boards } : {}) } });
        // The marker at the element says it was sent (and what to do next); no toast
        setInlineAt(null);
        return null;
      } catch (e) {
        return (e as Error).message;
      }
    }
    const h = chatHandle.current;
    if (!h) return "";
    const r = await h.send(text);
    if ("error" in r) return r.error;
    runAt.current = { id: r.id, at };
    setRunning({ id: r.id, at });
    setInlineAt(null);
    return null;
  };
  const onRunEnd = (r: RunEnd) => {
    if (runAt.current?.id !== r.id) return;
    setResult({ ...r, at: runAt.current.at });
    setRunning(null);
    runAt.current = null;
  };
  const requestError = (e: unknown) => toast({ tone: "error", text: (e as Error).message });
  /** Easel chat with a comment attached (the comment's Send to AI in Easel-chat mode, and Use Easel chat on a request) */
  const sendCommentToChat = (c: Comment) => {
    setChatAttach((a) => ({ ...a, comments: a.comments.some((x) => x.id === c.id) ? a.comments : [...a.comments, { id: c.id, text: c.text, file: c.file }] }));
    openChat(chatDraft || strings.prompts.fixComment, [c.file]);
  };
  /** Send to AI on a comment, in host mode: the comment itself is marked For AI */
  const markComment = (c: Comment) =>
    void api
      .post("/api/requests", { action: "mark", id: c.id, attach: { kind: c.path ? "element" : "comment" } })
      .then(() => toast({ tone: "ok", text: strings.requests.added }))
      .catch(requestError);
  const submitRequest = async (t: ComposerTarget, text: string) => {
    try {
      await api.post("/api/requests", { action: "create", file: t.file, path: t.path, text, author: me, attach: { kind: t.kind, label: t.label, ...(t.boards ? { boards: t.boards } : {}) } });
      setComposer(null);
      toast({ tone: "ok", text: strings.requests.added });
    } catch (e) {
      requestError(e);
    }
  };
  const reqActions: StatusActions = {
    onCancel: (c) =>
      void api
        .post("/api/requests", { action: "cancel", id: c.id })
        .then(() => toast({ text: strings.requests.cancelled }))
        .catch(requestError),
    onChat: (c) =>
      void api
        .post("/api/requests", { action: "chat", id: c.id })
        .then(() => {
          setChatOnce(true);
          sendCommentToChat(c);
        })
        .catch(requestError),
    onRetry: (c) => void api.post("/api/requests", { action: "retry", id: c.id }).catch(requestError),
    // Undo the change: exactly the undo steps the agent made for this request (two writes are two steps, both undone; nothing it did
    // before), through the same route as a board tag's Undo. Without recorded steps, the agent's own tag on the board
    undoFor: (c) => {
      const r = c.request;
      const f = r?.changed?.[0];
      if (!r || !f) return null;
      if (r.steps?.length && r.undo !== "ready") return null;
      if (r.steps?.length)
        return () =>
          void api
            .post("/api/history/undo-steps", { ids: r.steps })
            .then(async () => {
              toast({ text: strings.toast.undoRedoDone("undo", r.steps!.length === 1 ? (board?.boards[f]?.title ?? f) : strings.activity.changes(r.steps!.length)), action: { label: strings.toolbar.redo, run: () => void undoRedo("redo") } });
              await load();
              void loadHistory();
              act.reload();
            })
            .catch(requestError);
      const t = act.tagsOf(f).find((x) => (r.by ? x.by === r.by : x.outside));
      if (!t) return null;
      return () => {
        setLocate([f]);
        window.setTimeout(() => openTagStable(f, t.key), 450);
      };
    },
    onBoard: (f) => {
      setSelected([f]);
      setLocate([f]);
    },
    titleOf: (f) => board?.boards[f]?.title ?? f,
    connected: req.agents.length,
  };
  const askFix = (files: string[]) => {
    const text = strings.prompts.fixErrors(files.map((f) => `- ${f}: ${(errors[f] ?? [{ message: data?.missing.includes(f) ? strings.menu.fileMissing : strings.prompts.error }])[0].message}`).join("\n"));
    const on = files.filter((f) => board?.boards[f]);
    askAi(on.length ? boardTarget(on[0], "errors", text, on) : null, () => openChat(text, on));
  };

  /** Bring to front (end of order) or send to back (start of order) */
  const reorder = (files: string[], to: "front" | "back") =>
    update((b) => {
      const rest = b.order.filter((f) => !files.includes(f));
      const moved = b.order.filter((f) => files.includes(f));
      return { ...b, order: to === "front" ? [...rest, ...moved] : [...moved, ...rest] };
    }, to === "front" ? strings.history.front : strings.history.back);
  const patchBoard = (file: string, patch: Partial<BoardItem>, label: string = strings.history.boardOptions) =>
    update((b) => {
      const it: BoardItem = { ...b.boards[file], ...patch };
      for (const k of Object.keys(it) as (keyof BoardItem)[]) if (it[k] === undefined) delete it[k];
      return { ...b, boards: { ...b.boards, [file]: it } };
    }, label);
  /** Shift the selected boards and notes together by (dx, dy) */
  const shifted = (b: Board, dx: number, dy: number, files = selected, notes = selectedNotes, shapeIds = selectedShapes): Board => ({
    ...b,
    boards: { ...b.boards, ...Object.fromEntries(files.filter((f) => b.boards[f]).map((f) => [f, { ...b.boards[f], x: b.boards[f].x + dx, y: b.boards[f].y + dy, autoPlaced: undefined }])) },
    notes: { ...b.notes, ...Object.fromEntries(notes.filter((id) => b.notes[id]).map((id) => [id, { ...b.notes[id], x: b.notes[id].x + dx, y: b.notes[id].y + dy }])) },
    shapes: { ...(b.shapes ?? {}), ...Object.fromEntries(shapeIds.filter((id) => b.shapes?.[id]).map((id) => [id, { ...b.shapes![id], x: b.shapes![id].x + dx, y: b.shapes![id].y + dy }])) },
  });
  const nudge = (dx: number, dy: number) => update((b) => shifted(b, dx, dy, selected.filter((f) => !b.boards[f]?.locked), selectedNotes.filter((id) => !b.notes[id]?.locked)), selected.length ? strings.history.moveBoard : selectedNotes.length ? strings.history.moveNote : strings.history.moveShape);

  /* ---------- Notes ---------- */
  const newNoteId = () => {
    let id = "";
    do id = `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    while (boardRef.current?.notes[id]);
    return id;
  };
  const createNote = (kind: Note["kind"], at: { x: number; y: number }) => {
    if (Object.keys(boardRef.current?.notes ?? {}).length >= MAX_NOTES) return toast({ tone: "error", text: strings.toast.notesMax(MAX_NOTES) });
    const id = newNoteId();
    const x = Math.round(at.x);
    const y = Math.round(at.y);
    update(
      (b) => ({
        ...b,
        notes: { ...b.notes, [id]: kind === "title" ? { kind, x, y, text: strings.defaults.newTitle, maxW: 2000, ...pageField() } : { kind, x, y, text: strings.defaults.note, w: 400, ...pageField() } },
      }),
      kind === "title" ? strings.history.addTitle : strings.history.addNote,
    );
    setSelectedNote(id);
    setSelected([]);
    setTool("select");
  };
  const deleteNotes = (ids: string[]) => {
    update((b) => {
      const rest = { ...b.notes };
      for (const id of ids) delete rest[id];
      return { ...b, notes: rest };
    }, strings.history.deleteNote);
    setSelectedNotes([]);
    toast({ text: strings.toast.noteDeleted, action: undoAction });
  };

  /* ---------- Pages ---------- */
  /* ---------- Shapes ---------- */
  const shapes = board?.shapes ?? {};
  const visibleShapes = useMemo(
    () => Object.keys(shapes).filter((id) => onPage(shapes[id])).sort((a, b) => (shapes[a].z ?? 0) - (shapes[b].z ?? 0) || (a < b ? -1 : 1)),
    [shapes, onPage],
  );
  const addShape = (sh: Shape, label: string = strings.history.addShape) => {
    let id = "";
    do id = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    while (boardRef.current?.shapes?.[id]);
    const z = Math.max(0, ...Object.values(boardRef.current?.shapes ?? {}).map((x) => x.z ?? 0)) + 1;
    update((b) => ({ ...b, shapes: { ...(b.shapes ?? {}), [id]: { ...sh, z, ...pageField() } } }), label);
    setSelectedShape(id);
    setSelected([]);
    setSelectedNote(null);
    setTool("select");
    return id;
  };
  const patchShape = (id: string, patch: Partial<Shape>, label?: string) => update((b) => ({ ...b, shapes: { ...(b.shapes ?? {}), [id]: { ...b.shapes![id], ...patch } } }), label);
  const deleteShapes = (ids: string[]) => {
    update((b) => {
      const rest = { ...(b.shapes ?? {}) };
      for (const id of ids) delete rest[id];
      return { ...b, shapes: rest };
    }, strings.history.deleteShape);
    setSelectedShapes([]);
    toast({ text: ids.length === 1 ? strings.toast.shapeDeleted : strings.toast.shapesDeleted(ids.length), action: undoAction });
  };
  const shapeZ = (id: string, to: "front" | "back") => {
    const zs = Object.values(boardRef.current?.shapes ?? {}).map((x) => x.z ?? 0);
    patchShape(id, { z: to === "front" ? Math.max(0, ...zs) + 1 : Math.min(0, ...zs) - 1 }, to === "front" ? strings.history.shapeFront : strings.history.shapeBack);
  };
  /** Image shape: picked from assets or pasted */
  const addImageShape = (a: { ref: string; url: string }, at?: { x: number; y: number }) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * k) || 300;
      const h = Math.round(img.naturalHeight * k) || 200;
      const view = viewStore.get();
      const c = at ?? { x: (size.w / 2 - view.x) / view.zoom - w / 2, y: (size.h / 2 - view.y) / view.zoom - h / 2 };
      addShape({ kind: "image", x: Math.round(c.x), y: Math.round(c.y), w, h, src: a.ref }, strings.history.addImage);
    };
    img.onerror = () => toast({ tone: "error", text: strings.toast.imageReadFailed });
    img.src = a.url;
  };
  // Images pasted onto the canvas are uploaded as assets and added as image shapes
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      if (editFile || (e.target as HTMLElement)?.closest?.("input,textarea,[contenteditable=true]")) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      try {
        const [a] = await uploadAssets(files.map((f) => (f.name ? f : new File([f], strings.defaults.pastedImage, { type: f.type }))));
        addImageShape(a);
      } catch (err) {
        toast({ tone: "error", text: String((err as Error).message) });
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  /** Import: HTML becomes a new board (file as is), images become assets plus image shapes */
  const importFiles = async (files: File[], at: { x: number; y: number }) => {
    let x = Math.round(at.x);
    const made: string[] = [];
    for (const f of files) {
      try {
        if (/\.html?$/i.test(f.name)) {
          const html = await f.text();
          const m = html.match(/<meta[^>]+name=["']board-size["'][^>]+content=["'](\d+)x(\d+)/i);
          const w = m ? Number(m[1]) : 390;
          const h = m ? Number(m[2]) : 844;
          const title = html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() || f.name.replace(/\.html?$/i, "");
          const file = f.name.toLowerCase().replace(/\.htm$/, ".html").replace(/[^a-z0-9._-]+/g, "-");
          const r = await api.post<{ file: string }>("/api/boards/create", { file, html, title, x, y: Math.round(at.y), w, h, ...pageField() });
          made.push(r.file);
          x += w + 80;
        } else if (f.type.startsWith("image/")) {
          const [a] = await uploadAssets([f]);
          addImageShape(a, { x, y: at.y });
          x += 400;
        } else toast({ tone: "error", text: strings.toast.importOnly(f.name) });
      } catch (e) {
        toast({ tone: "error", text: `${f.name}: ${(e as Error).message}` });
      }
    }
    if (made.length) {
      await load();
      setLocate(made);
      toast({ tone: "ok", text: strings.toast.imported(made.length), action: undoAction });
    }
  };

  /* ---------- Pages (server history) ---------- */
  const renameGroup = async (key: string) => {
    if (!board) return;
    const r = await ask.prompt({ title: strings.dialog.renameGroupTitle, label: strings.dialog.name, value: board.groupNames?.[key] ?? key, ok: strings.dialog.save });
    if (!r?.value.trim()) return;
    update((b) => ({ ...b, groupNames: { ...(b.groupNames ?? {}), [key]: r.value.trim() } }), strings.history.renameGroup);
  };
  const pageApi = async (body: Record<string, unknown>, okText?: string) => {
    try {
      const r = await api.post<{ id?: string }>("/api/pages", body);
      await load();
      if (okText) toast({ tone: "ok", text: okText, action: undoAction });
      return r;
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
      return null;
    }
  };

  const addPage = async () => {
    if (pages.length >= 40) return toast({ tone: "error", text: strings.toast.pagesMax });
    const r = await ask.prompt({ title: strings.dialog.newPageTitle, label: strings.dialog.name, value: strings.dialog.newPageName(Math.max(pages.length, 1) + 1), ok: strings.dialog.create });
    if (!r?.value.trim()) return;
    const res = await pageApi({ action: "add", name: r.value.trim() });
    if (res?.id) setPage(res.id);
  };
  const renamePage = async (id: string) => {
    const p = pages.find((x) => x.id === id);
    const r = await ask.prompt({ title: strings.dialog.renamePageTitle, label: strings.dialog.name, value: p?.name ?? "", ok: strings.dialog.rename });
    if (!r?.value.trim() || r.value.trim() === p?.name) return;
    await pageApi({ action: "rename", id, name: r.value.trim() });
  };
  const deletePage = async (id: string) => {
    const p = pages.find((x) => x.id === id);
    const n = Object.values(board?.boards ?? {}).filter((b) => (b.page ?? pages[0]?.id) === id).length;
    if (!(await ask.confirm({ title: strings.dialog.deletePageTitle(p?.name ?? ""), body: strings.dialog.deletePageBody(n), ok: strings.dialog.delete, danger: true }))) return;
    if (currentPage === id) setPage(null);
    await pageApi({ action: "delete", id }, strings.toast.pageDeleted);
  };
  const movePage = (id: string, index: number) => void pageApi({ action: "move", id, index });
  const pageMenu = (id: string, at: { clientX: number; clientY: number }) => {
    const i = pages.findIndex((p) => p.id === id);
    setMenu({
      x: at.clientX,
      y: at.clientY,
      title: pages[i]?.name,
      items: [
        { label: strings.toolbar.copyPageLink, run: () => void copyLink(linkTo("page", id)) },
        { label: strings.menu.rename, run: () => void renamePage(id) },
        { label: strings.menu.moveUp, disabled: i <= 0, run: () => movePage(id, i - 1) },
        { label: strings.menu.moveDown, disabled: i >= pages.length - 1, run: () => movePage(id, i + 1) },
        { label: board?.launch?.page === id ? strings.menu.unsetLaunchPage : strings.menu.setLaunchPage, run: () => update((b) => ({ ...b, launch: { ...(b.launch ?? { view: "canvas" }), page: b.launch?.page === id ? undefined : id } }), strings.history.launchPage) },
        ...(selected.length ? [{ label: strings.menu.moveSelectedToPage(selected.length), run: () => update((b) => ({ ...b, boards: { ...b.boards, ...Object.fromEntries(selected.map((f) => [f, { ...b.boards[f], page: id === pages[0]?.id ? undefined : id }])) } }), strings.history.moveToPage) }] : []),
        "sep",
        { label: strings.menu.delete, danger: true, disabled: pages.length <= 1, run: () => void deletePage(id) },
      ],
    });
  };

  /** Export PNG: the server renders the board (2×, full page) and the browser downloads it. Nothing is written to board.json */
  const exportPng = async (file: string) => {
    if (pngBusy.current.has(file)) return;
    pngBusy.current.add(file);
    setExportingPng([...pngBusy.current]);
    const name = pngName(file);
    toast({ text: strings.toast.pngExporting(name) });
    try {
      const png = await api.blob("/api/screenshot", { file, inline: true });
      const href = URL.createObjectURL(png);
      const a = document.createElement("a");
      a.href = href;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 10000);
      toast({ tone: "ok", text: strings.toast.pngExported(name) });
    } catch (e) {
      const err = e as Error & { status?: number };
      if (pngFailure(err.status, err.message) === "browser") toast({ tone: "error", text: strings.toast.pngNeedsBrowser, code: "npx playwright install chromium", ms: 10000 });
      else toast({ tone: "error", text: strings.toast.pngFailed(shortReason(err.message)) });
    } finally {
      pngBusy.current.delete(file);
      setExportingPng([...pngBusy.current]);
    }
  };

  /** Whether a board declares adjustable values, read once per loaded page (the canvas asks on every pan step) */
  const tweakCache = useRef(new WeakMap<Document, boolean>());
  const hasTweaks = useCallback((f: string) => {
    const d = frames.current.get(f)?.contentDocument;
    if (!d) return false;
    let v = tweakCache.current.get(d);
    if (v === undefined) {
      v = !!readTweaks(d);
      if (d.readyState === "complete") tweakCache.current.set(d, v);
    }
    return v;
  }, []);
  /* ---------- Deep links (batch 4) ----------
   * The URL's fragment says where you are: #page-<id> (a page of the canvas), #artboard-<file> (one board selected on the canvas),
   * #play-<file> (that board in the prototype view). A page or the prototype view is a step in the browser's history (back and forward
   * walk them); picking a board only rewrites the current step. A link opened later, or pasted into another tab of the same canvas,
   * lands there. Links are local: http://localhost:<port>/ is this project's canvas only while it runs on that port */
  const linkTo = (kind: "page" | "artboard" | "play", id: string) => `${location.origin}${location.pathname}${location.search}#${kind}-${encodeURIComponent(id)}`;
  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast({ tone: "ok", text: strings.toast.linkCopied });
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
    }
  };
  /** While a fragment is being applied, the view it sets is not written back as a new step */
  const applyingHash = useRef(false);
  const applyHash = (hash: string) => {
    if (!board) return false;
    const m = /^#(page|artboard|play)-(.+)$/.exec(hash);
    if (!m) return false;
    const id = decodeURIComponent(m[2]);
    const pageOf = (f: string) => board.boards[f]?.page ?? pages[0]?.id ?? null;
    applyingHash.current = true;
    window.setTimeout(() => (applyingHash.current = false), 0);
    if (m[1] === "page") {
      if (!pages.some((p) => p.id === id)) return false;
      setFullFile(null);
      setFocusFile(null);
      setPage(id);
      return true;
    }
    if (!board.boards[id]) return false;
    setFullFile(null);
    setPage(pageOf(id));
    if (m[1] === "play") {
      setFocusFile(id);
      return true;
    }
    setFocusFile(null);
    setEditFile(null);
    setLocate([id]);
    return true;
  };
  /** Back from the full window: the board stays selected, the canvas where it was */
  const closeFull = () => {
    if (fullFile) setSelected([fullFile]);
    setFullFile(null);
  };
  /** The prototype view's boards: every page in order, each page's boards in the canvas's order (← → walk them) */
  const protoList = useMemo(() => {
    if (!board) return [] as { page: string | null; files: string[] }[];
    const ids = pages.length ? pages.map((p) => p.id) : [null];
    return ids.map((id) => ({ page: id, files: board.order.filter((f) => board.boards[f] && (id === null || (board.boards[f].page ?? pages[0]?.id) === id)) }));
  }, [board, pages]);
  const openProto = (f: string) => {
    restRight();
    setFullFile(null);
    setFocusFile(f);
  };
  /** Back to the canvas: the board selected, the canvas where it was */
  const closeProto = () => {
    if (focusFile) setSelected([focusFile]);
    setFocusFile(null);
  };
  const stepProto = (d: number) => {
    const flat = protoList.flatMap((g) => g.files);
    const i = flat.indexOf(focusFile ?? "");
    const n = flat[i + d];
    if (n) setFocusFile(n);
  };
  /** The board switcher in the prototype view's top-left card: every board, grouped by page */
  const protoBoardsMenu = (at: { clientX: number; clientY: number }) =>
    setMenu({
      x: at.clientX,
      y: at.clientY,
      title: titled(strings.toolbar.protoBoards, at).title,
      className: "proto-menu",
      items: [...titled(strings.toolbar.protoBoards, at).items, ...protoList.flatMap((g) => [
        ...(pages.length > 1 ? [{ label: pages.find((p) => p.id === g.page)?.name ?? "", heading: true, run: () => {} }] : []),
        ...g.files.map((f) => ({ label: board!.boards[f].title ?? f, tip: f, check: f === focusFile, run: () => setFocusFile(f) })),
      ])],
    });
  /** At the narrowest the project's name leaves the top-left card: the page's (or the board's) menu opens with a row for it, which opens
   *  the project menu in its place */
  const projectRow = (at: { clientX: number; clientY: number }): MenuItem[] =>
    rightStep === 6 && board
      ? [{ label: board.title ?? "", shortcut: "›", dot: !!upd?.update, aria: strings.toolbar.projectMenu(board.title ?? ""), tip: data?.dir ?? board.title, run: () => window.setTimeout(() => void projectMenu(at), 0) }, "sep"]
      : [];
  /** A menu's title, or, with the project's row on top, a heading after that row (the title would read as the project's) */
  const titled = (title: string, at: { clientX: number; clientY: number }) =>
    projectRow(at).length ? { items: [...projectRow(at), { label: title, heading: true, run: () => {} } as MenuItem] } : { title, items: [] as MenuItem[] };
  /** ▷ in the top-right card: this page's prototypes (boards marked playable), then its static boards; a choice opens it in the
   *  prototype view */
  const playMenu = (at: { clientX: number; clientY: number }) => {
    const protos = visibleBoards.filter((f) => board!.boards[f]?.is_interactive);
    const statics = visibleBoards.filter((f) => !board!.boards[f]?.is_interactive);
    const row = (f: string) => ({ label: board!.boards[f].title ?? f, tip: f, check: focusFile ? f === focusFile : undefined, run: () => openProto(f) });
    setMenu({
      x: at.clientX,
      y: at.clientY,
      right: true,
      className: "play-menu oc-menu",
      title: strings.toolbar.playMenu,
      items: [
        ...(protos.length ? [{ label: strings.toolbar.protoHeading, heading: true, run: () => {} }, ...protos.map(row)] : []),
        ...(protos.length && statics.length ? ["sep" as const] : []),
        ...(statics.length ? [{ label: strings.toolbar.staticHeading, heading: true, run: () => {} }, ...statics.map(row)] : []),
        ...(!visibleBoards.length ? [{ label: strings.toolbar.noBoards, disabled: true, run: () => {} }] : []),
      ],
    });
  };
  /** A board label's own controls (Canvas onBoardAction) */
  const boardAction = (f: string, a: BoardAction, at: { clientX: number; clientY: number }) => {
    if (a === "export") return void exportPng(f);
    if (a === "expand") return setFullFile(f);
    if (a === "tweaks") {
      setPanelTab("tweaks");
      setCmtAll(false);
      setEditFile(null);
      setSelected([f]);
      setSelectedNotes([]);
      setSelectedShapes([]);
      setRightTab("inspect");
      setRightOpen(true);
      return;
    }
    setMenu({
      x: at.clientX,
      y: at.clientY,
      className: "play-menu",
      items: [
        { label: strings.menu.playInPlace, shortcut: "P", run: () => (inlinePlay === f ? stopInline() : setInlinePlay(f)) },
        { label: strings.menu.playFullScreen, run: () => setPlayFile(f) },
      ],
    });
  };

  /* ---------- Lock, copy as, properties, flip (batch 8) ---------- */
  /** ⌘L: the picked boards and notes lock (or, all locked already, unlock); stored in board.json */
  const lockTargets = (files = selected, notes = selectedNotes) => {
    if (!board || (!files.length && !notes.length)) return;
    const all = files.every((f) => board.boards[f]?.locked) && notes.every((id) => board.notes[id]?.locked);
    const set = <T extends { locked?: boolean }>(o: T): T => {
      const n = { ...o };
      if (all) delete n.locked;
      else n.locked = true;
      return n;
    };
    update((b) => ({
      ...b,
      boards: { ...b.boards, ...Object.fromEntries(files.filter((f) => b.boards[f]).map((f) => [f, set(b.boards[f])])) },
      notes: { ...b.notes, ...Object.fromEntries(notes.filter((id) => b.notes[id]).map((id) => [id, set(b.notes[id])])) },
    }), all ? strings.history.unlock : strings.history.lock);
  };
  const copyPng = async (file: string, path?: string) => {
    try {
      const png = await api.blob("/api/screenshot", { file, path: path ?? "", inline: true });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      toast({ tone: "ok", text: strings.toast.copiedPng });
    } catch (e) {
      const err = e as Error & { status?: number };
      toast({ tone: "error", text: pngFailure(err.status, err.message) === "browser" ? strings.toast.pngNeedsBrowser : strings.toast.pngFailed(shortReason(err.message)) });
    }
  };
  /** A board's own HTML, as the file has it (the canvas's injected probe left out) */
  const copyBoardHtml = async (file: string) => {
    const html = (await (await fetch(`/screens/${encodeURIComponent(file)}`)).text()).replace(/<script data-dc-probe[\s\S]*?<\/script>/, "");
    await navigator.clipboard.writeText(html);
    toast({ tone: "ok", text: strings.toast.copiedHtml });
  };
  /** ⌥⌘C / ⌥⌘V: the element's inline style, to paste onto other elements (each write changes only their style attribute) */
  const copyProps = () => {
    const sel = edit.state.selection;
    const doc = editFile ? frames.current.get(editFile)?.contentDocument : null;
    const el = sel && doc ? elementAt(doc, sel.path) : null;
    if (!el) return;
    try {
      localStorage.setItem("design-canvas:props", el.getAttribute("style") ?? "");
    } catch {
      /* ignore */
    }
    toast({ tone: "ok", text: strings.toast.copiedProps });
  };
  const pasteProps = async () => {
    let style: string | null = null;
    try {
      style = localStorage.getItem("design-canvas:props");
    } catch {
      /* ignore */
    }
    if (style == null || !editFile) return;
    for (const p of edit.state.paths) {
      const hash = await hashOf(editFile, p).catch(() => null);
      if (hash) await doEdit({ op: "setStyleText", path: p, hash, text: style }, editFile);
    }
  };
  /** ⇧H / ⇧V: mirror the element (a scale in its inline transform, toggled) */
  const flip = (axis: "x" | "y") => {
    const sel = edit.state.selection;
    const doc = editFile ? frames.current.get(editFile)?.contentDocument : null;
    const el = sel && doc ? (elementAt(doc, sel.path) as HTMLElement | null) : null;
    if (!el) return;
    const word = axis === "x" ? "scaleX(-1)" : "scaleY(-1)";
    const cur = el.style.transform || "";
    const next = cur.includes(word) ? cur.replace(word, "").trim() : `${cur} ${word}`.trim();
    setElementStyle("transform", next);
  };

  /* ---------- Context menus ---------- */
  const boardMenuItems = (file: string): MenuItem[] => {
    const files = selected.includes(file) ? selected : [file];
    const many = files.length > 1;
    return [
      { label: strings.menu.selectInside, shortcut: "Enter", disabled: many, run: () => selectInside(file) },
      { label: strings.menu.focusView, shortcut: "F", disabled: many, run: () => openProto(file) },
      { label: strings.menu.goToBoard, shortcut: "⇧2", run: () => goTo(files) },
      "sep",
      // Any board plays: trying a board is viewing it, so it needs no flag in board.json (is_interactive only shows the ▶ on its label)
      { label: inlinePlay === file ? strings.menu.stopPlay : strings.menu.playInPlace, shortcut: "P", disabled: many, run: () => (inlinePlay === file ? stopInline() : setInlinePlay(file)) },
      { label: strings.menu.playFullScreen, disabled: many, run: () => setPlayFile(file) },
      "sep",
      { label: strings.menu.rename, shortcut: "F2", disabled: many, run: () => void renameBoard(file) },
      { label: strings.menu.renameFile, disabled: many, run: () => void renameFile(file) },
      { label: strings.menu.duplicate, shortcut: `${mod}D`, disabled: many, run: () => void duplicateBoard(file) },
      { label: files.every((f) => board?.boards[f]?.locked) ? strings.menu.unlock : strings.menu.lock, shortcut: `${mod}L`, run: () => lockTargets(files, []) },
      "sep",
      { label: strings.toolbar.copyLink, disabled: many, run: () => void copyLink(linkTo("artboard", file)) },
      { label: strings.menu.copyPng, shortcut: `⇧${mod}C`, disabled: many || !!data?.missing.includes(file), run: () => void copyPng(file) },
      { label: strings.menu.copyHtml, disabled: many, run: () => void copyBoardHtml(file) },
      { label: exportingPng.includes(file) ? strings.menu.exportingPng : strings.menu.exportPng, disabled: many || exportingPng.includes(file) || !!data?.missing.includes(file), run: () => void exportPng(file) },
      "sep",
      { label: strings.menu.front, shortcut: `${mod}]`, run: () => reorder(files, "front") },
      { label: strings.menu.back, shortcut: `${mod}[`, run: () => reorder(files, "back") },
      "sep",
      { label: strings.menu.askReview, run: () => askAi(boardTarget(file, "review", strings.prompts.review, files), () => openChat(strings.prompts.review, files)) },
      { label: strings.menu.askAI, aria: strings.menu.askAIAria, shortcut: `${mod}J`, run: () => askAi(boardTarget(file, "board", undefined, files), () => openInline(boardTarget(file, "board", undefined, files))) },
      ...(errors[file] || data?.missing.includes(file) ? [{ label: strings.menu.askFixErrors, run: () => askFix([file]) }] : []),
      "sep",
      { label: many ? strings.menu.deleteBoards(files.length) : strings.menu.delete, shortcut: "⌫", danger: true, run: () => void deleteBoards(files) },
    ];
  };
  const onContext = (t: ContextTarget, at: { clientX: number; clientY: number }) => {
    if (!board) return;
    if (t.type === "board") {
      if (!selected.includes(t.file)) select([t.file]);
      setMenu({ x: at.clientX, y: at.clientY, title: board.boards[t.file]?.title ?? t.file, items: boardMenuItems(t.file) });
    } else if (t.type === "note") {
      setSelectedNote(t.id);
      setMenu({
        x: at.clientX,
        y: at.clientY,
        title: board.notes[t.id]?.kind === "title" ? strings.menu.title : strings.menu.note,
        items: [
          { label: strings.menu.duplicateInFront, shortcut: `${mod}D`, run: () => { const n = board.notes[t.id]; const id = newNoteId(); update((b) => ({ ...b, notes: { ...b.notes, [id]: { ...n, x: n.x + 40, y: n.y + 40 } } }), strings.history.duplicateNote); setSelectedNote(id); } },
          { label: board.notes[t.id]?.locked ? strings.menu.unlock : strings.menu.lock, shortcut: `${mod}L`, run: () => lockTargets([], [t.id]) },
          "sep",
          { label: strings.menu.delete, shortcut: "⌫", danger: true, run: () => deleteNotes([t.id]) },
        ],
      });
    } else {
      setMenu({
        x: at.clientX,
        y: at.clientY,
        items: [
          { label: strings.menu.newBoardHere, shortcut: "B", run: () => void createBoard({ x: Math.round(t.x), y: Math.round(t.y), w: 390, h: 844 }) },
          { label: strings.menu.mobileFrameHere, run: () => void createBoard({ x: Math.round(t.x), y: Math.round(t.y) }, "mobile") },
          { label: strings.menu.titleHere, shortcut: "T", run: () => createNote("title", t) },
          { label: strings.menu.noteHere, shortcut: "N", run: () => createNote("sticky", t) },
          "sep",
          { label: strings.menu.selectAll, shortcut: `${mod}A`, run: () => select(visibleBoards) },
          { label: strings.menu.fitAll, shortcut: "⇧1", run: fitAll },
          { label: strings.menu.zoom100, shortcut: `${mod}0`, run: () => zoomTo(1) },
          "sep",
          { label: strings.menu.undo, shortcut: `${mod}Z`, disabled: !hist.canUndo, run: () => void undoRedo("undo") },
          { label: strings.menu.redo, shortcut: `⇧${mod}Z`, disabled: !hist.canRedo, run: () => void undoRedo("redo") },
        ],
      });
    }
  };
  // Right-click on an element inside the board being edited
  elementMenuRef.current = (path, at) => {
    if (!editFile) return;
    const getHash = () => hashOf(editFile, path);
    const el = frames.current.get(editFile)?.contentDocument ? elementAt(frames.current.get(editFile)!.contentDocument!, path) : null;
    const up = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : null;
    setMenu({
      x: at.clientX,
      y: at.clientY,
      title: el ? `<${el.tagName.toLowerCase()}>` : strings.menu.element,
      items: [
        // The long list of the element's properties is the column's: one item opens it (the toolbar's ⋯ and the right-click menu)
        { label: strings.menu.openProps, shortcut: `${mod}\\`, run: () => { setRightTab("inspect"); setPanelTab("props"); setCmtAll(false); setPanelForced(true); setRightOpen(true); } },
        "sep",
        { label: strings.menu.editText, disabled: !el || el.children.length > 0, run: () => el && onTextEdit(editFile, el as HTMLElement, path) },
        { label: strings.menu.selectParent, shortcut: "↑", disabled: up == null, run: () => up != null && void edit.select([up]) },
        ...(el?.tagName === "IMG" ? [{ label: strings.menu.replaceImage, run: () => replaceImage(path, true) }] : []),
        "sep",
        { label: strings.menu.copy, shortcut: `${mod}C`, run: () => void copyElement() },
        { label: strings.menu.pasteAfter, shortcut: `${mod}V`, run: () => void pasteElement() },
        { label: strings.menu.duplicate, shortcut: `${mod}D`, run: async () => void doEdit({ op: "duplicate", path, hash: await getHash() }) },
        "sep",
        { label: strings.menu.copyPng, shortcut: `⇧${mod}C`, run: () => void copyPng(editFile, path) },
        { label: strings.menu.copyProps, shortcut: `⌥${mod}C`, run: copyProps },
        { label: strings.menu.pasteProps, shortcut: `⌥${mod}V`, run: () => void pasteProps() },
        { label: strings.menu.copyForAI, run: () => void navigator.clipboard.writeText(`${editFile} ${path} <${el?.tagName.toLowerCase()}> "${(el?.textContent ?? "").trim().slice(0, 60)}"`).then(() => toast({ tone: "ok", text: strings.toast.copied })) },
        "sep",
        { label: strings.menu.flipH, shortcut: "⇧H", run: () => flip("x") },
        { label: strings.menu.flipV, shortcut: "⇧V", run: () => flip("y") },
        "sep",
        {
          label: strings.menu.delete,
          shortcut: "⌫",
          danger: true,
          run: async () => {
            if (await doEdit({ op: "delete", path, hash: await getHash() })) {
              void edit.select([]);
              toast({ text: strings.toast.elementDeleted, action: undoAction });
            }
          },
        },
      ],
    });
  };

  /** End Play in place: if the user navigated to another screen, go back to the original */
  const stopInline = () => {
    const f = inlinePlay;
    setInlinePlay(null);
    // If focus stays inside the iframe, shortcuts never reach the app
    (document.activeElement as HTMLElement | null)?.blur?.();
    focusCanvas();
    if (f) {
      echo.reset(f);
      setReloadKeys(bump(f));
      setVersions(bump(f));
    }
  };
  // During Play in place, also catch Esc pressed inside the iframe (even after navigating)
  useEffect(() => {
    if (!inlinePlay) return;
    const frame = frames.current.get(inlinePlay);
    if (!frame) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && stopInlineRef.current();
    let doc: Document | null = null;
    const attach = () => {
      doc?.removeEventListener("keydown", onKey, true);
      doc = frame.contentDocument;
      doc?.addEventListener("keydown", onKey, true);
    };
    attach();
    frame.addEventListener("load", attach);
    return () => {
      frame.removeEventListener("load", attach);
      doc?.removeEventListener("keydown", onKey, true);
    };
  }, [inlinePlay, frameTick]);
  const stopInlineRef = useRef(() => {});
  stopInlineRef.current = stopInline;
  /** ⌘\: hide or show both panels together. At pane width (PANE_MAX) the card rests as its header and opens on demand: Properties
   * or AI in its header, Comment in the element toolbar, a pin, ⌘J. It goes back to its header on Esc and when the person turns back
   * to the canvas (paneTurnBack). The wide window's choice comes back when the window widens again */
  /** The column opens only from the panel toggle, Comments and the AI history (2026-12-02, actions on the element): picking never opens it */
  const [rightOpen, setRightOpen] = useState(false);
  // Live share, following: what this canvas looks at goes to the guests (they can follow the owner), and the owner can follow a guest
  // (Share › Live share › a person). Only the view moves: nothing is written, and the boards do not render for it
  const clearRef = useRef(clearArea);
  clearRef.current = clearArea;
  const pageIds = useMemo(() => pages.map((p) => p.id), [pages]);
  useShareView({ view: viewStore, on: liveOn, area: () => clearRef.current(), page: pages.length ? currentPage : null, ms: SHARE_VIEW_MS.owner, send: sendLiveView, resend: `${leftOpen}${rightOpen}${pane}${size.w}x${size.h}` });
  const following = useFollow({
    view: viewStore,
    views: ownerViews,
    present: liveOn ? liveState.guests.map((g) => g.id) : [],
    area: () => clearRef.current(),
    page: pages.length ? currentPage : null,
    pages: pageIds,
    setPage,
    min: MIN_ZOOM,
    max: MAX_ZOOM,
    onGone: (name) => toast({ text: strings.live.followGone(name) }),
  });
  const followed = following == null ? null : liveState.guests.find((g) => g.id === following) ?? null;
  /** The panel toggle (⌘\\) opened it with nothing picked: it stays, showing the page's comments, until toggled or Esc */
  const [panelForced, setPanelForced] = useState(false);
  /** The app bar's Comments: the panel lists every comment on the page (until a pick, a toggle or Esc) */
  const [cmtAll, setCmtAll] = useState(false);
  /** The right column's tab (2026-12-01, as Claude Design): Properties, Code, Tweaks; Layers too in the phone sheet. Comments and AI
   * are views of their own, opened from the app bar */
  const [panelTab, setPanelTab] = useState<"props" | "code" | "tweaks" | "layers">("props");
  /** A pin or the element toolbar's Comment picks something and opens the comments view in one step: that pick keeps the view */
  const keepCmt = useRef(0);
  /** Comment mode (batch 7, the app bar's Comments or ⌥C): the comments view stays open and a press on a board or an element drops a
   * pin there instead of picking it. The element toolbar's Comment and a pin open the comments view without the mode */
  const [cmtMode, setCmtMode] = useState(false);
  /** Comment mode: the composer dropped at a press */
  const [draft, setDraft] = useState<{ file: string; path: string; x: number; y: number; crumbs: string[] } | null>(null);
  /** A pin pressed while the column is closed: its thread beside it */
  const [popCmt, setPopCmt] = useState<{ id: string; x: number; y: number } | null>(null);
  const wideRight = useRef(false);
  const prevPaneR = useRef(pane);
  useEffect(() => {
    if (prevPaneR.current !== pane) {
      prevPaneR.current = pane;
      setRightOpen(pane ? false : wideRight.current);
      return;
    }
    if (!pane) wideRight.current = rightOpen;
  }, [pane, rightOpen]);
  /** Boards in view, for the chat's "visible boards" chip: followed only while the chat is open */
  const visibleCount = useViewValue(viewStore, (v) => {
    if (!board || !rightOpen || rightTab !== "chat") return 0;
    const vx = -v.x / v.zoom, vy = -v.y / v.zoom, vw = size.w / v.zoom, vh = size.h / v.zoom;
    return visibleBoards.filter((f) => { const b = board.boards[f]; return b.x < vx + vw && b.x + b.w > vx && b.y < vy + vh && b.y + b.h > vy; }).length;
  });
  /** The phone sheet sits under the selection, so it follows the view while it is open */
  const sheetView = useViewWhen(viewStore, phone && rightOpen);
  // Pane width: a pick opens Properties at once (one action, one result), not on the restore of a saved selection. A pick while the
  // request list or a thread shows switches to Properties (Easel chat keeps its tab: picks are its context)
  const settledRef = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => (settledRef.current = true), 1500);
    return () => clearTimeout(t);
  }, []);
  /** Programmatic selections (a request in the AI list shows its board) do not open Properties over that list */
  const quietPick = useRef(false);
  /** A press on what is already picked, at rest: asked for Properties again once; the column no longer opens on a pick (it opens from the
   *  panel toggle only), so this is kept for the callers and does nothing */
  const [openAsk, setOpenAsk] = useState(0);
  void openAsk;
  const elReady = !editFile || edit.state.selection?.file === editFile;
  // Pane width: with nothing picked Properties has nothing to show, so the card goes back to its header (unless the toggle or Comments
  // opened it for the page's comments)
  // (Pane width used to put the column away when nothing was picked: it is the person's now, open until they close it)
  // A pick turns the page's comment list back into Properties
  useEffect(() => {
    if (Date.now() - keepCmt.current < 600) return;
    if (editFile || selected.length || selectedNotes.length || selectedShapes.length) setCmtAll(false);
  }, [editFile, selected, selectedNotes, selectedShapes]);
  // Narrow windows: only one drawer is open at a time
  useEffect(() => {
    if (narrow && leftOpen) setRightOpen(false);
  }, [narrow, leftOpen]);
  useEffect(() => {
    if (narrow && rightOpen) setLeftOpen(false);
  }, [narrow, rightOpen]);
  const toggleClean = () => {
    setAnnounce(clean ? strings.app.cleanOff : strings.app.cleanOn);
    setClean(!clean);
  };
  // The everyday hint is gone (2026-11-30): nothing explains the canvas at rest. The first run's two hints show once, for 8 seconds or
  // until the first press or key
  /** F6: cycle focus between the dock → left card → canvas → inspector card */
  const cycleFocus = (back: boolean) => {
    const regions = [".oc-left", ".canvas", ".oc-right", ".oc-dock"].map((q) => document.querySelector<HTMLElement>(q)).filter(Boolean) as HTMLElement[];
    const cur = regions.findIndex((r) => r.contains(document.activeElement));
    const next = regions[(cur + (back ? -1 : 1) + regions.length) % regions.length];
    const target = next.matches(".canvas") ? next : next.querySelector<HTMLElement>("button:not([disabled]), input, select, textarea, [tabindex]");
    if (next.matches(".canvas")) next.tabIndex = -1;
    (target ?? next).focus();
  };
  const wrapSelected = async (display: "flex" | "grid") => {
    if (!editFile) return;
    const ordered = [...edit.state.paths].sort((a, b) => Number(a.split("/").pop()) - Number(b.split("/").pop()));
    const hashes = await Promise.all(ordered.map((p) => hashOf(editFile, p)));
    if (await doEdit({ op: "wrap", paths: ordered, hashes, display })) {
      void edit.select([ordered[0]]);
      toast({ tone: "ok", text: strings.toast.wrapped(display), action: undoAction });
    }
  };

  /* ---------- Design system, checks, snapshots ---------- */
  const saveTokens = async (t: Tokens, label: string) => {
    try {
      await api.put("/api/tokens", { ...t, label });
      setTokensVersion((v) => v + 1);
      toast({ tone: "ok", text: label === strings.history.changeTheme ? strings.toast.theme(t.active) : strings.toast.tokensSaved, action: undoAction });
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
    }
  };
  /** Select elements on a board (a click on the canvas, the check lists, Layers, the breadcrumb): the board becomes the one selected */
  const pickElement = (file: string, paths: string[]) => {
    if (editFile === file) {
      if (paths.join() !== edit.state.paths.join()) void edit.select(paths);
      return;
    }
    pendingPick.current = { file, paths };
    setEditFile(file);
    setSelected([file]);
    setSelectedNotes([]);
    setSelectedShapes([]);
  };
  const pickPath = (file: string, path: string) => pickElement(file, [path]);
  /** A click on a live board: the element under the pointer */
  const pickAt = (f: string, at: { clientX: number; clientY: number }, how: { add: boolean; double: boolean }) => {
    const hit = elementUnder(frames.current.get(f), at.clientX, at.clientY);
    // The page itself (no element under the pointer): the board stays selected on its own
    if (!hit) return void (!how.add && editFile === f && setEditFile(null));
    if (how.add && editFile === f) {
      const cur = edit.state.paths;
      return void edit.select(cur.includes(hit.path) ? cur.filter((x) => x !== hit.path) : [...cur, hit.path]);
    }
    pickElement(f, [hit.path]);
    if (!how.double) bumpHint("picks");
    if (how.double) onTextEdit(f, hit.el as HTMLElement, hit.path);
  };
  pickAtRef.current = pickAt;
  // The pick lands once the board is the selected one and its page has loaded (a board zoomed out to a thumbnail is drawn live first)
  useEffect(() => {
    const p = pendingPick.current;
    const frame = p && editFile === p.file ? frames.current.get(p.file) : null;
    if (!p || !frame) return;
    const go = () => {
      pendingPick.current = null;
      void edit.select(p.paths);
    };
    if (frame.contentDocument?.readyState === "complete" && frame.contentDocument.body?.childElementCount) return go();
    frame.addEventListener("load", go, { once: true });
    return () => frame.removeEventListener("load", go);
  }, [editFile, frameTick]);
  /** Enter on a board: its first element (not a script or style) */
  const selectInside = (file: string) => {
    const doc = frames.current.get(file)?.contentDocument;
    const first = doc ? Array.from(doc.body?.children ?? []).find((c) => !/^(SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName)) : null;
    const path = first ? pathOf(first) : "0";
    if (path != null) pickElement(file, [path]);
  };
  // An element selection lives only while its board is the one selected board
  useEffect(() => {
    if (editFile && !(selected.length === 1 && selected[0] === editFile)) setEditFile(null);
  }, [selected]);
  useEffect(() => {
    setHover(null);
    setElMarquee(null);
  }, [editFile, tool]);
  // Play in place takes the board's clicks: an element selected on it is let go
  useEffect(() => {
    if (inlinePlay && editFile === inlinePlay) setEditFile(null);
  }, [inlinePlay]);
  const lintTarget = editFile ?? (selected.length === 1 ? selected[0] : null);
  /** The board's own CSS variables: choosing a token writes the variable the board already has for it */
  const vars = useMemo(() => boardVars(editFile ? frames.current.get(editFile)?.contentDocument : null), [editFile, frameTick, versions[editFile ?? ""], edit.state.selection?.hash]);
  useEffect(() => {
    if (!lintTarget) return setLint(null);
    api.get<{ files: Record<string, LintItem[]> }>(`/api/lint?f=${encodeURIComponent(lintTarget)}`).then((r) => setLint(r.files[lintTarget] ?? [])).catch(() => setLint(null));
  }, [lintTarget, versions[lintTarget ?? ""], tokensVersion]);
  useEffect(() => {
    if (!lintTarget) return setA11y(null);
    const run = () => {
      const doc = frames.current.get(lintTarget)?.contentDocument;
      setA11y(doc?.readyState === "complete" ? checkA11y(doc, tokens?.minTarget ?? 48) : null);
    };
    const t = window.setTimeout(run, 600);
    return () => window.clearTimeout(t);
  }, [lintTarget, frameTick, versions[lintTarget ?? ""], tokens?.minTarget, liveZoom]);
  /** Menus that open from the dock rise 8px above it, from the button's left edge */
  const fromDock = (e: { currentTarget: Element }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const dock = e.currentTarget.closest(".oc-dock")?.getBoundingClientRect() ?? r;
    return { clientX: r.left, clientY: dock.top - 8 };
  };
  /** Under 480px the five canvas tools fold into one button (Shapes keeps its own) */
  const toolsMenu = (at: { clientX: number; clientY: number }) =>
    setMenu({
      x: at.clientX,
      y: at.clientY,
      up: true,
      title: strings.toolbar.canvasTools,
      icons: true,
      items: TOOLS.slice(0, 5).map((t) => ({ label: t.label, icon: t.icon, shortcut: t.key, check: tool === t.id, run: () => setTool(t.id) })),
    });
  /** At pane width the shapes fold into one button; Insert image stays in its menu */
  const shapesMenu = (at: { clientX: number; clientY: number }) =>
    setMenu({
      x: at.clientX,
      y: at.clientY,
      up: true,
      title: strings.toolbar.shapes,
      icons: true,
      items: [
        ...TOOLS.slice(5).map((t) => ({ label: t.label, icon: t.icon, shortcut: t.key, check: tool === t.id, run: () => setTool(t.id) })),
        "sep" as const,
        { label: strings.toolbar.insertImage, icon: "image" as IconName, run: () => setPicker(() => (a: Asset) => { setPicker(null); addImageShape(a); }) },
      ],
    });

  /** The zoom menu, from the percent in the top-right card (and the percent on the minimap): steps, fits, presets, then what the canvas
   * shows. Easel's own shortcuts where it had them (guides ⌃G) */
  const zoomMenu = (at: { clientX: number; clientY: number }, up = false) => {
    const pct = Math.round(viewStore.get().zoom * 100);
    setMenu({
      x: at.clientX,
      y: at.clientY,
      right: !up,
      up,
      className: "zoom-menu oc-menu",
      items: [
        { label: strings.toolbar.zoomIn, shortcut: `${mod}+`, run: () => zoomBy(2) },
        { label: strings.toolbar.zoomOut, shortcut: `${mod}−`, run: () => zoomBy(1 / 2) },
        { label: strings.toolbar.fitAll, shortcut: "⇧1", run: fitAll },
        { label: strings.toolbar.zoomToSelection, shortcut: "⇧2", disabled: !selected.length, run: () => goTo(selected) },
        "sep",
        { label: strings.toolbar.zoomNow(pct), disabled: true, run: () => {} },
        ...[50, 100, 200].map((z) => ({ label: `${z}%`, shortcut: z === 100 ? `${mod}0` : undefined, check: pct === z, run: () => zoomTo(z / 100) })),
        "sep",
        { label: strings.toolbar.layoutGuides, shortcut: "⌃G", check: guidesOn, run: () => setGuidesOn((v) => !v) },
        { label: strings.toolbar.minimap, shortcut: "M", check: minimapOpen, run: toggleMinimap },
        { label: strings.toolbar.cleanView, shortcut: `⇧${mod}\\`, check: clean, run: toggleClean },
      ],
    });
  };
  const toggleMinimap = () => setMinimapOpen((v) => !v);
  /** Every shortcut in one list (from the project menu): reading it is the point, a row does nothing */
  /** The keyboard shortcuts, section by section: keys.ts, which test/keys.test.mjs keeps equal to the key handler below */
  const shortcutsMenu = (at: { clientX: number; clientY: number }) =>
    setMenu({
      x: at.clientX,
      y: at.clientY,
      title: strings.toolbar.shortcuts,
      className: "keys-menu",
      items: SECTIONS.flatMap((sec): MenuItem[] => [
        { label: strings.keys.sections[sec], heading: true, run: () => {} },
        ...SHORTCUTS.filter((r) => r.section === sec).map((r) => ({ label: strings.keys.rows[r.id], shortcut: r.combos.map((c) => keyLabel(c, mod)).join(" "), run: () => {} })),
      ]),
    });
  /** The project's title menu in the app bar: what the old View menu and the left card's project button held (find, share, snapshot,
   * appearance, theme, language, where AI requests go) and the shortcut list. The folder it serves is its title */
  const projectMenu = async (at: { clientX: number; clientY: number }) => {
    // The new-version row says whether an AI run is going now: asked first (a local GET, no registry unless the answer is an hour old)
    const u = upd?.update ? await Promise.race([loadUpd(), new Promise((r) => setTimeout(r, 400))]).then((x) => (x as UpdateInfo | null) ?? upd) : upd;
    const themeNames = tokens ? Object.keys(tokens.themes) : [];
    void loadOthers(); // for the next opening: the list shown is the one fetched last (on load, on focus, on the last opening)
    // A name that is not unique (another project's, or this one's) gets its folder's name after it
    const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
    const named = (o: Other) => (others.some((x) => x !== o && x.title === o.title) || o.title === board?.title ? `${o.title} · ${base(o.root)}` : o.title);
    setMenu({
      x: at.clientX,
      y: at.clientY,
      title: data?.dir ?? board?.title,
      className: "project-menu oc-menu",
      items: [
        ...updateRows(u),
        { label: strings.boardList.search, shortcut: `${mod}K`, run: () => { setLeftTab("boards"); setLeftOpen(true); setTimeout(() => searchRef.current?.focus(), 0); } },
        { label: strings.toolbar.shareMenu, run: () => document.querySelector<HTMLButtonElement>(".oc-rhead .share-btn")?.click() },
        { label: strings.toolbar.snapshot, run: () => void snapshotMenu(at) },
        ...(narrow ? [{ label: strings.toolbar.history, run: () => openHist() }] : []),
        "sep",
        { label: strings.toolbar.appearance(theme), run: () => setTheme((t) => (t === "system" ? "light" : t === "light" ? "dark" : "system")) },
        ...(themeNames.length > 1
          ? themeNames.map((n) => ({ label: strings.toolbar.themeOption(n), check: tokens!.active === n, run: () => void saveTokens({ ...tokens!, active: n }, strings.history.changeTheme) }))
          : []),
        // The UI language, named in itself; switching reloads, because labels are read once when the app loads
        { label: strings.toolbar.language(LANGUAGES.find((l) => l.id === lang)!.name), run: () => setLang(LANGUAGES[(LANGUAGES.findIndex((l) => l.id === lang) + 1) % LANGUAGES.length].id) },
        "sep",
        // Where AI requests go, for this project (the AI tab says more in host mode)
        { label: strings.requests.menuChat, check: !req.host, run: () => void req.save({ mode: "chat", intro: true }) },
        { label: strings.requests.menuHost, check: req.host, run: () => void req.save({ mode: "host", intro: true }) },
        // Easel chat's agent and model live here now (2026-12-02): the column's AI view is the conversation only
        ...(!req.host && chatHandle.current
          ? (() => {
              const h = chatHandle.current!;
              return [
                { label: strings.inline.agentItem(h.label), run: () => window.setTimeout(() => h.openAgentMenu({ right: Math.max(8, window.innerWidth - at.clientX - 340), top: at.clientY }), 0) },
                ...(!h.isCustom
                  ? [
                      {
                        label: strings.inline.modelItem(h.model),
                        run: () =>
                          void ask.prompt({ title: strings.inline.modelTitle, label: strings.inline.modelLabel, value: h.model, ok: strings.dialog.ok }).then((r) => r && chatHandle.current?.setModel(r.value.trim())),
                      },
                    ]
                  : []),
              ];
            })()
          : []),
        "sep",
        { label: strings.toolbar.shortcuts, run: () => window.setTimeout(() => shortcutsMenu(at), 0) },
        // Other canvases running on this machine (what easel-canvas status lists): one opens in this tab. None, no section
        ...(others.length
          ? [
              "sep" as const,
              { label: strings.toolbar.otherProjects, heading: true, run: () => {} },
              ...others.map((o) => ({ label: named(o), tip: o.root, run: () => window.location.assign(`http://localhost:${o.port}/`) })),
            ]
          : []),
      ],
    });
  };
  /** The page switcher in the top-left card: every page in order (the current one checked, each with its ⋯ for the page menu), then
   *  New page. A canvas without pages shows its one page (Main) the same way. The list in the open left card is the same pages */
  const pagesMenu = (at: { clientX: number; clientY: number }) =>
    setMenu({
      x: at.clientX,
      y: at.clientY,
      title: titled(strings.boardList.pages, at).title,
      className: "pages-menu",
      items: [
        ...titled(strings.boardList.pages, at).items,
        ...(pages.length
          ? pages.map((pg) => ({
              label: pg.name,
              tip: pg.name,
              check: pg.id === currentPage,
              run: () => setPage(pg.id),
              more: { label: strings.boardList.pageMore(pg.name), open: (a: { clientX: number; clientY: number }) => pageMenu(pg.id, a) },
            }))
          : [{ label: strings.boardList.mainPage, check: true, run: () => {} }]),
        "sep" as const,
        { label: strings.boardList.newPage, disabled: pages.length >= 40, run: () => void addPage() },
      ],
    });
  /** Boards that cannot be read: jump to one, ask the AI to fix them, or clean up missing files */
  const errorsMenu = (at: { clientX: number; clientY: number }, files: string[]) => {
    if (!board || !data) return;
    setMenu({
      x: at.clientX,
      y: at.clientY,
      title: strings.toolbar.erroredBoardsN(files.length),
      items: [
        ...files.slice(0, 12).map((f) => ({ label: `${board.boards[f]?.title ?? f} — ${(errors[f]?.[0]?.message ?? strings.menu.fileMissing).slice(0, 40)}`, run: () => { select([f]); goTo([f]); } })),
        "sep" as const,
        { label: strings.menu.askFixAll, run: () => askFix(files) },
        ...(data.missing.length
          ? [
              {
                label: strings.menu.cleanMissing(data.missing.length),
                danger: true,
                run: () => {
                  update((b) => {
                    const boards = { ...b.boards };
                    for (const f of data.missing) delete boards[f];
                    return { ...b, boards, order: b.order.filter((f) => !data.missing.includes(f)) };
                  }, strings.history.cleanMissing);
                  toast({ text: strings.toast.cleanedUp(data.missing.length), action: undoAction });
                },
              },
            ]
          : []),
      ],
    });
  };

  const snapshotMenu = async (at: { clientX: number; clientY: number }, right = false) => {
    const s = await api.get<{ git: boolean; branch?: string; changed: number; snapshots: { hash: string; author: string; when: string; subject: string }[] }>("/api/snapshots").catch(() => null);
    if (!s?.git) return setMenu({ x: at.clientX, y: at.clientY, right, title: strings.menu.snapshot, items: [{ label: strings.menu.notGit, disabled: true, run: () => {} }] });
    setMenu({
      x: at.clientX,
      y: at.clientY,
      right,
      title: strings.menu.snapshotStatus(s.branch ?? "", s.changed),
      items: [
        {
          label: s.changed ? strings.menu.snapshotNow : strings.menu.nothingChanged,
          disabled: !s.changed,
          run: async () => {
            const r = await ask.prompt({ title: strings.dialog.snapshotTitle, label: strings.dialog.snapshotLabel, value: strings.dialog.snapshotMessage(new Date().toLocaleDateString("en-CA")), hint: strings.dialog.snapshotHint, ok: strings.dialog.commit });
            if (!r) return;
            try {
              const res = await api.post<{ hash?: string; nothing?: boolean }>("/api/snapshot", { message: r.value });
              toast({ tone: "ok", text: res.nothing ? strings.toast.nothingChanged : strings.toast.snapshot(res.hash ?? "") });
            } catch (e) {
              toast({ tone: "error", text: String((e as Error).message) });
            }
          },
        },
        "sep",
        ...s.snapshots.slice(0, 10).map((x) => ({ label: `${x.hash} ${x.subject.slice(0, 40)} · ${x.when}`, disabled: true, run: () => {} })),
      ],
    });
  };

  // A person is editing a board while this tab has an element selected on it (or is typing in it): "You · editing" here, "<name> · editing" elsewhere
  useEffect(() => reportEditing(editFile), [editFile]);
  /** Use this / Use this one: the chosen version becomes the original board and the rest go to trash, as one history step */
  const applyUse = async (file: string) => {
    const b = boardRef.current;
    const g = b && choiceGroup(b, file);
    if (!b || !g) return;
    const title = (f: string) => b.boards[f]?.title ?? f;
    setUseOpen((c) => c && { ...c, busy: true });
    try {
      const r = await api.post<{ step: string | null }>("/api/boards/use", { file });
      setUseOpen(null);
      if (editFile && g.alts.includes(editFile)) setEditFile(null);
      await load();
      setLocate([g.original]); // the original, now holding the chosen version, comes into view selected
      const text = g.chosen === g.original ? strings.occupancy.kept(title(g.original), g.alts.length) : strings.occupancy.applied(shortTitle(title(g.chosen)), title(g.original));
      toast({ tone: "ok", text, action: r.step ? { label: strings.occupancy.undo, run: () => void undoStep(r.step!, text, [g.original, ...g.alts]) } : undoAction });
    } catch (e) {
      setUseOpen((c) => c && { ...c, busy: false });
      toast({ tone: "error", text: String((e as Error).message) });
    }
    void loadHistory();
    act.reload();
  };
  /** Keep all: the variants (or the fork) stay as ordinary boards; nothing is deleted */
  const keepAll = async (file: string) => {
    const b = boardRef.current;
    const g = b && choiceGroup(b, file);
    if (!b || !g) return;
    setUseOpen((c) => c && { ...c, busy: true });
    try {
      const r = await api.post<{ step: string | null }>("/api/boards/keep", { file });
      setUseOpen(null);
      await load();
      const text = strings.occupancy.keptAll(g.kind, g.alts.length);
      toast({ text, action: r.step ? { label: strings.occupancy.undo, run: () => void undoStep(r.step!, text) } : undoAction });
    } catch (e) {
      setUseOpen((c) => c && { ...c, busy: false });
      toast({ tone: "error", text: String((e as Error).message) });
    }
    void loadHistory();
    act.reload();
  };
  /** The toast's Undo: that one step, a plain undo when it is the newest (else only its own files, like a tag's Undo); focus: boards to bring back into view */
  const undoStep = async (id: string, name: string, focus: string[] = []) => {
    try {
      await api.post("/api/history/undo-steps", { ids: [id], mode: "rest" });
      await load();
      if (focus.length) setLocate(focus);
      toast({ text: strings.toast.undoRedoDone("undo", name), action: { label: strings.toolbar.redo, run: () => void undoRedo("redo") } });
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
    }
    void loadHistory();
    act.reload();
  };

  // A board selected or entered after it changed: its tags count as seen (they fade)
  const prevSel = useRef<string[]>([]);
  useEffect(() => {
    const cur = [...selected, ...(editFile ? [editFile] : [])];
    const added = cur.filter((f) => !prevSel.current.includes(f));
    prevSel.current = cur;
    for (const f of added) act.markSeen(act.tagsOf(f).flatMap((t) => t.steps));
  }, [selected, editFile]);
  const tagOf = (file: string, key: string) => act.tagsOf(file).find((t) => t.key === key) ?? null;
  const openTag = (file: string, key: string) => {
    if (!tagOf(file, key)) return;
    setTagPop((cur) => (cur?.file === file && cur.key === key ? null : { file, key, conflict: null, busy: false }));
  };
  const openTagRef = useRef(openTag);
  openTagRef.current = openTag;
  const openTagStable = useCallback((file: string, key: string) => openTagRef.current(file, key), []);
  // A tag whose popover was opened counts as seen once the popover closes (while open it stays fresh and keeps its outline)
  const openedTag = useRef<{ id: string; steps: string[] } | null>(null);
  useEffect(() => {
    const prev = openedTag.current;
    const t = tagPop && tagOf(tagPop.file, tagPop.key);
    openedTag.current = t ? { id: `${tagPop.file}|${t.key}`, steps: t.steps } : null;
    if (prev && prev.id !== openedTag.current?.id) act.markSeen(prev.steps);
  }, [tagPop?.file, tagPop?.key]);
  /** Undo from a tag: a chat run goes through Undo this run (the chat row follows), anything else through undo-steps; same rule either way */
  const undoTag = async (file: string, t: Tag, mode?: "rest" | "all") => {
    setTagPop((p) => p && { ...p, busy: true });
    const name = strings.activity.stepName(act.data?.steps.find((s) => s.id === t.steps[0])?.name ?? "");
    try {
      const steps = () => api.post("/api/history/undo-steps", { ids: t.steps, mode });
      if (t.run) await api.post("/api/chat/undo-run", { id: t.run, mode }).catch((e: Error & { status?: number }) => (e.status === 404 ? steps() : Promise.reject(e)));
      else await steps();
      setTagPop(null);
      toast({ text: strings.toast.undoRedoDone("undo", t.steps.length === 1 ? name : strings.activity.changes(t.steps.length)), action: { label: strings.toolbar.redo, run: () => void undoRedo("redo") } });
      await load();
    } catch (e) {
      const err = e as Error & { status?: number; body?: { conflicts?: { file: string }[] } };
      const conflicts = err.status === 409 ? err.body?.conflicts : undefined;
      if (conflicts) setTagPop((p) => p && { ...p, busy: false, conflict: [...new Set(conflicts.map((c) => (c.file.endsWith(".html") ? (boardRef.current?.boards[c.file]?.title ?? c.file) : c.file)))] });
      else {
        setTagPop((p) => p && { ...p, busy: false });
        toast({ tone: "error", text: err.message });
      }
    }
    void loadHistory();
    act.reload();
  };
  /** History › Go back to here: walks the undo stack to that step; Redo brings everything back */
  const goBack = async (s: Step) => {
    setHistBusy(true);
    try {
      await api.post("/api/history/goto", { id: s.id });
      toast({ text: strings.activity.wentBack(strings.activity.stepName(s.name)) });
      await load();
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
    } finally {
      setHistBusy(false);
      void loadHistory();
      act.reload();
    }
  };
  /** History › a live-share guest's group › Undo all: their changes still standing, taken back as one step of yours */
  const undoGuest = async (g: GuestGroup) => {
    setHistBusy(true);
    try {
      const r = await api.post<{ done: number; blocked: number }>("/api/live/undo-guest", { key: g.key });
      toast(r.done ? { tone: "ok", text: strings.live.undoAllDone(g.name, r.done, r.blocked) } : { text: strings.live.undoAllNone(g.name) });
      await load();
    } catch (e) {
      toast({ tone: "error", text: String((e as Error).message) });
    } finally {
      setHistBusy(false);
      void loadHistory();
      act.reload();
    }
  };
  const closeHist = useCallback(() => setHistOpen(false), []);
  const openHist = () => {
    act.reload();
    setHistOpen(true);
  };
  // A tag that went away (undone, cleared) closes its popover
  useEffect(() => {
    if (tagPop && !tagOf(tagPop.file, tagPop.key)) setTagPop(null);
  }, [act.data, act.now]);

  /* ---------- Shortcuts ---------- */
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (!board || ask.state || playFile) return;
    // The prototype view: ← → between boards, Esc back to the canvas where it was; the canvas's keys wait
    if (focusFile) {
      if (isTyping(e) || menu || document.activeElement?.closest(".menu")) return;
      if (e.altKey && e.code === "KeyC") {
        e.preventDefault();
        return toggleComments();
      }
      if (e.key === "Escape" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        if (e.key === "Escape") closeProto();
        else stepProto(e.key === "ArrowLeft" ? -1 : 1);
      }
      return;
    }
    // The full window: Esc goes back to the canvas with the board selected; the canvas's keys wait
    if (fullFile) {
      if (e.key === "Escape" && !isTyping(e)) {
        e.preventDefault();
        closeFull();
      }
      return;
    }
    // ⌘\ puts the column away from inside it too (its text fields included): \ typed with ⌘ writes nothing
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === "\\" && !e.isComposing && isTyping(e)) {
      e.preventDefault();
      return togglePanel();
    }
    if (isTyping(e) || e.isComposing) return;
    // Enter or Space on a focused button is that button's (a pin, a label control), not the canvas's
    if ((e.key === "Enter" || e.key === " ") && e.target instanceof Element && e.target.closest("button, a[href], [role=button]")) return;
    const cmd = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    const one = selected.length === 1 ? selected[0] : null;
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    if (cmd && k === "z") return run(() => void undoRedo(e.shiftKey ? "redo" : "undo"));
    if (cmd && k === "y") return run(() => void undoRedo("redo"));
    if (cmd && k === "j") return run(() => (rightTab === "chat" && pane && !rest ? restRight() : rightTab === "chat" && !pane ? setRightTab("inspect") : askAi(elementTarget() ?? (one ? boardTarget(one) : null), () => openInline(elementTarget() ?? (one ? boardTarget(one) : null)))));
    if (cmd && k === "k") return run(() => { setLeftOpen(true); setTimeout(() => searchRef.current?.focus(), 0); });
    if (cmd && k === "a" && !editFile) return run(() => select(visibleBoards));
    // ⌘A while editing: all siblings of the selected element (or the board's top-level elements)
    if (cmd && k === "a" && editFile) {
      const doc = frames.current.get(editFile)?.contentDocument;
      const cur = edit.state.selection?.path;
      const parentEl = doc && (cur ? elementAt(doc, cur)?.parentElement : doc.body.firstElementChild);
      const kids = parentEl ? Array.from(parentEl.children).filter((c) => !/^(SCRIPT|STYLE)$/.test(c.tagName)).map((c) => pathOf(c)).filter((x): x is string => x != null) : [];
      return run(() => kids.length && void edit.select(kids));
    }
    if (cmd && k === "l" && (selected.length || selectedNotes.length)) return run(() => lockTargets());
    if (cmd && e.altKey && e.code === "KeyC" && editFile && edit.state.selection) return run(copyProps);
    if (cmd && e.altKey && e.code === "KeyV" && editFile && edit.state.paths.length) return run(() => void pasteProps());
    if (cmd && e.shiftKey && k === "c" && editFile && edit.state.selection) return run(() => void copyPng(editFile, edit.state.selection!.path));
    if (cmd && e.shiftKey && k === "c" && one && !editFile) return run(() => void copyPng(one));
    if (!cmd && e.shiftKey && (k === "h" || k === "v") && editFile && edit.state.selection) return run(() => flip(k === "h" ? "x" : "y"));
    if (cmd && k === "c" && editFile && edit.state.selection) return run(() => void copyElement());
    if (cmd && k === "v" && editFile) return run(() => void pasteElement());
    if (cmd && k === "d" && editFile && edit.state.selection) {
      const sel = edit.state.selection;
      return run(() => void doEdit({ op: "duplicate", path: sel.path, hash: sel.hash }));
    }
    if (cmd && k === "d" && one && !editFile) return run(() => void duplicateBoard(one));
    if (cmd && e.key === "]" && selected.length) return run(() => reorder(selected, "front"));
    if (cmd && e.key === "[" && selected.length) return run(() => reorder(selected, "back"));
    if (cmd && e.key === "0") return run(() => zoomTo(1));
    if (cmd && e.key === "1") return run(fitAll);
    if (cmd && (e.key === "=" || e.key === "+")) return run(() => zoomBy(2));
    if (cmd && e.key === "-") return run(() => zoomBy(1 / 2));
    if (cmd && e.shiftKey && e.code === "Backslash") return run(() => toggleClean());
    if (cmd && e.key === "\\") return run(() => togglePanel());
    if (e.ctrlKey && !e.metaKey && k === "g") return run(() => setGuidesOn((v) => !v));
    if (cmd && k === "g" && editFile && edit.state.paths.length >= 2) return run(() => void wrapSelected("flex"));
    if (cmd) return;
    if (e.shiftKey && e.code === "Digit1") return run(fitAll);
    if (e.shiftKey && e.code === "Digit2") return run(() => goTo(selected));
    if (e.altKey && !cmd && e.code === "KeyC") return run(toggleComments);
    if (e.key === "Escape") {
      if (draft) return run(() => setDraft(null));
      if (popCmt) return run(closePop);
      // Comment mode ends with Esc too (after the composer and an open thread)
      if (cmtMode) return run(() => setCmtMode(false));
      if (clean) return run(() => toggleClean());
      if (inlinePlay) return run(() => stopInline());
      // At pane width the open left card lies over the canvas: Esc puts it away first
      if (pane && leftOpen) return run(() => setLeftOpen(false));
      // ...and the open right card goes back to its header (the selection stays; the next Esc lets go of it)
      // ...wider, the column the toggle, Comments or AI opened goes back too (not while you work inside it: an Esc there is its own)
      // (the card's own row is not inside: Comments, AI and the toggle keep the focus after a press there)
      const inside = !!document.activeElement?.closest(".oc-right") && !document.activeElement?.closest(".oc-rhead");
      if (!rest && (pane || ((nothingPicked || cmtAll || rightTab === "chat") && !inside))) return run(restRight);
      // Esc lets go of the element (the board stays selected), the next Esc of the board
      if (editFile) return run(() => setEditFile(null));
      if (tool !== "select") return run(() => setTool("select"));
      setSelected([]);
      setSelectedNote(null);
      setSelectedShape(null);
      return;
    }
    if (e.key === "F6") return run(() => cycleFocus(e.shiftKey));
    // Tab: from a selected element into its toolbar; otherwise next/previous board when the canvas has focus. Enter: select inside (on an element: first child, Shift for parent)
    const ae = document.activeElement as HTMLElement | null;
    const inCanvas = !ae || ae === document.body || !!ae.closest?.(".canvas") || ae.tagName === "IFRAME";
    if (e.key === "Tab" && !e.shiftKey && inCanvas && editFile && edit.state.selection) {
      const b = document.querySelector<HTMLElement>('.etb button[tabindex="0"]');
      if (b) return run(() => b.focus());
    }
    if (e.key === "Tab" && inCanvas && !editFile && visibleBoards.length) {
      const i = selected.length ? visibleBoards.indexOf(selected[selected.length - 1]) : -1;
      const n = visibleBoards[(i + (e.shiftKey ? -1 : 1) + visibleBoards.length) % visibleBoards.length];
      return run(() => {
        select([n]);
        goTo([n]);
        setAnnounce(strings.app.announceBoard(board.boards[n]?.title ?? n, visibleBoards.indexOf(n) + 1, visibleBoards.length));
      });
    }
    if (e.key === "Enter" && !editFile && selected.length === 1 && inCanvas) return run(() => selectInside(selected[0]));
    if (e.key === "Enter" && editFile && edit.state.selection) {
      const doc = frames.current.get(editFile)?.contentDocument;
      const el = doc && elementAt(doc, edit.state.selection.path);
      const t = e.shiftKey ? el?.parentElement : el?.firstElementChild;
      const tp = t && t !== doc?.body ? pathOf(t) : null;
      if (tp != null) return run(() => void edit.select([tp]));
      return;
    }
    if (k === "p" && !cmd && pKey(selected, board.boards) === "play") return run(() => (inlinePlay === selected[0] ? stopInline() : setInlinePlay(selected[0])));
    if ((e.key === "Delete" || e.key === "Backspace") && selectedShapes.length && !editFile) return run(() => deleteShapes(selectedShapes));
    if (e.key === "Delete" || e.key === "Backspace") {
      if (editFile && edit.state.selection) {
        const sel = edit.state.selection;
        return run(async () => {
          if (await doEdit({ op: "delete", path: sel.path, hash: sel.hash })) {
            void edit.select([]);
            toast({ text: strings.toast.elementDeleted, action: undoAction });
          }
        });
      }
      if (selectedNotes.length || (selected.length && !editFile)) {
        return run(() => {
          if (selectedNotes.length) deleteNotes(selectedNotes);
          if (selected.length && !editFile) void deleteBoards(selected);
        });
      }
      return;
    }
    // Arrows on a selected element: ↑ its parent, ↓ its first child, ←→ its siblings; Alt+↑↓ reorders among siblings
    if ((e.key.startsWith("Arrow") || e.key === "Enter") && editFile && edit.state.selection) {
      const sel = edit.state.selection;
      const doc = frames.current.get(editFile)?.contentDocument;
      const el = doc && elementAt(doc, sel.path);
      if (!el) return;
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        const parent = sel.path.includes("/") ? sel.path.slice(0, sel.path.lastIndexOf("/")) : "";
        const i = Number(sel.path.split("/").pop());
        const to = e.key === "ArrowUp" ? i - 1 : i + 1;
        if (to < 0 || to >= (el.parentElement?.children.length ?? 0)) return run(() => {});
        return run(() => void moveElement(sel.path, { toParentPath: parent, index: to, freeze: [] }));
      }
      const target =
        e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey) ? el.parentElement : e.key === "ArrowDown" || e.key === "Enter" ? el.firstElementChild : e.key === "ArrowRight" ? el.nextElementSibling : el.previousElementSibling;
      if (target && target !== doc.body) {
        const tp = pathOf(target);
        if (tp != null) return run(() => void edit.select([tp]));
      }
      return run(() => {});
    }
    if (e.key.startsWith("Arrow") && (selected.length || selectedNotes.length || selectedShapes.length) && !editFile) {
      const d = e.altKey ? 100 : e.shiftKey ? 10 : 1;
      return run(() => nudge(e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0, e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0));
    }
    if (e.key === "F2" && one) return run(() => void renameBoard(one));
    if (k === "f" && one) return run(() => openProto(one));
    if (k === "m") return run(toggleMinimap);
    const t = TOOLS.find((x) => x.key.toLowerCase() === k);
    if (t) return run(() => setTool(t.id));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ---------- What a board frame tells a host's element picker (data-easel-*; resolve_pick reads it) ---------- */
  const frameCache = useRef(new Map<string, { sig: string; v: { file: string; path?: string; element?: string; label: string } }>());
  const frameInfo = (f: string) => {
    if (!data || !board) return null;
    const title = board.boards[f]?.title ?? f;
    const sel = editFile === f && edit.state.selection?.file === f ? edit.state.selection : null;
    const element = sel ? `${strings.inspector.kindName(sel.kind ?? sel.tag)}${sel.label ? ` "${sel.label.slice(0, 40)}"` : ""}` : undefined;
    const v = { file: `${data.screens ?? "screens"}/${f}`, ...(sel ? { path: sel.path, element } : {}), label: element ? strings.requests.frameElement(title, element) : strings.requests.frameBoard(title) };
    const sig = JSON.stringify(v);
    const hit = frameCache.current.get(f);
    if (hit?.sig === sig) return hit.v;
    frameCache.current.set(f, { sig, v });
    return v;
  };

  /** A pin opens its comment where it can be read and acted on: the inspector's comment list, that thread highlighted, with the
   * element (or the board) selected. The view does not move, except at pane width where the card would cover the pin */
  const openPin = (c: Comment) => {
    // The column closed: the thread opens beside its pin (it never shows in both places)
    if (rest) {
      const r = document.querySelector(`.pin-layer [data-comment="${c.id}"]`)?.getBoundingClientRect();
      setPopCmt({ id: c.id, x: r ? r.right : win.w / 2, y: r ? r.top : 80 });
      setOpenCmt(c.id);
      return;
    }
    setPopCmt(null);
    setOpenCmt(c.id);
    setRightOpen(true);
    setRightTab("inspect");
    keepCmt.current = Date.now();
    setCmtAll(true);
    if (c.path) pickElement(c.file, [c.path]);
    else {
      setEditFile(null);
      setSelected([c.file]);
      setSelectedNotes([]);
      setSelectedShapes([]);
    }
    window.setTimeout(() => {
      const pin = document.querySelector(`.pin-layer [data-comment="${c.id}"]`)?.getBoundingClientRect();
      const card = document.querySelector(".oc-right")?.getBoundingClientRect();
      if (!pin || !card || pin.right + 12 <= card.left || pin.left >= card.right) return;
      const dx = pin.right + 24 - card.left;
      setView((v) => ({ ...v, x: v.x - dx }));
    }, 260);
  };

  /** Comment pins, above the board so the frame's clip never cuts a pin, its ring or the For AI flag. A pin keeps its size on screen.
   * A pin is a button with the select tool; with a drawing tool or the hand, during Play and in clean view it lets the gesture through */
  const renderPins = (f: string, zoom: number) => {
    // A finished request keeps its pin (done or failed look) while its marker is not put away
    const pins = comments.filter((c) => c.file === f && (!c.resolved || hasMarker(c, mkDismissed)));
    if (!pins.length) return null;
    const doc = frames.current.get(f)?.contentDocument;
    const live = tool === "select" && !clean && inlinePlay !== f && !playFile;
    return (
      <div className={`pins ${live ? "live" : ""}`}>
        {pins.map((c, i) => {
          const el = doc && c.path ? elementAt(doc, c.path) : null;
          const r = el ? rectOf(el) : null;
          // pins on the board itself: a column 8 px in from the top right on screen, 30 px apart, whatever the zoom
          const k = 1 / Math.max(zoom, 0.25);
          return (
            <button
              key={c.id}
              className={`pin ${isReq(c) ? `req-pin is-${c.request!.state}` : ""} ${openCmt === c.id ? "on" : ""}`}
              title={c.text}
              aria-label={isReq(c) ? strings.requests.pinLabel(i + 1, c.request!.state === "waiting", c.text.split("\n")[0].slice(0, 80)) : strings.comments.pinLabel(i + 1, c.author, c.text.split("\n")[0].slice(0, 80))}
              aria-pressed={openCmt === c.id}
              tabIndex={live ? 0 : -1}
              data-comment={c.id}
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              // A request's pin opens its card at the element (the comment is one press further, in the card)
              onClick={() => (hasMarker(c, mkDismissed) ? openReqOf(c) : openPin(c))}
              // A pin grows from its tail (bottom left) to keep its size on screen; its top never rises above the board, so the
              // label row and its play button stay clear (a pin on an element at the board's top edge sits just inside it)
              style={r ? { left: r.x + r.w - 12, top: Math.max(r.y - 12, 24 / Math.max(zoom, 0.25) - 24), transform: `scale(${1 / Math.max(zoom, 0.25)})` } : { right: 32 * k - 24, top: (8 + i * 30) * k + 24 * k - 24, transform: `scale(${k})` }}
            >
              {i + 1}
              {/* A request: the AI flag, turning while an agent works on it */}
              {isReq(c) && (
                <span className="req-flag" aria-hidden="true" title={strings.requests.forAi}>
                  {c.request!.state === "taken" ? <span className="spinner" aria-hidden="true" /> : <Icon name={c.request!.state === "waiting" ? "clock" : c.request!.state === "done" ? "check" : "warn"} size={14} />}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  /* ---------- Overlays on boards: hover and selection outlines (the pins have their own layer, renderPins) ---------- */
  const renderOverlay = (f: string, zoom: number) => {
    const doc = frames.current.get(f)?.contentDocument;
    const editing = editFile === f;
    const lg = guidesOn ? (board?.guides?.[f] ?? []).filter((g) => !g.hidden) : [];
    // The newest unseen change by someone else, outlined (dashed, set off) while its tag is fresh
    const changed = inlinePlay === f ? undefined : act.tagsOf(f).find((t) => t.paths.length && act.stateOf(t) === "fresh");
    const hov = hover?.file === f && inlinePlay !== f && !(editing && edit.state.paths.includes(hover.path)) ? hover : null;
    const mq = elMarquee?.file === f ? elMarquee.rect : null;
    const png = exportingPng.includes(f);
    // The elements requests point at, outlined while their marker is out (a finished one has the change's own outline)
    const reqEls = doc && !clean && inlinePlay !== f ? [...new Set(comments.filter((c) => c.file === f && c.path && c.request?.state !== "done" && hasMarker(c, mkDismissed)).map((c) => c.path))].map((p) => elementAt(doc, p)).filter((e): e is Element => !!e) : [];
    const sels = liveSels.filter((x) => x.file === f);
    if (!editing && !lg.length && !changed && !hov && !mq && !png && !reqEls.length && !sels.length) return null;
    // Outlines stay the same width on screen whatever the zoom
    const px = 1 / Math.max(zoom, 0.05);
    return (
      <div className="overlay">
        {png && <div className="export-badge" role="status" style={{ transform: `scale(${1 / Math.max(zoom, 0.25)})` }}>{strings.canvas.exportingPng}</div>}
        {changed && <ChangeOutline frame={frames.current.get(f) ?? null} paths={changed.paths} zoom={zoom} />}
        {lg.length > 0 && board && <GuidesOverlay guides={lg} w={board.boards[f].w} h={board.boards[f].h} />}
        {reqEls.map((e, i) => <Box key={`req${i}`} r={rectOf(e)} cls="req-out" px={px} />)}
        {hov && <Box r={hov.rect} cls="hover" px={px} />}
        {editing && edit.state.rects.map((r, i) => <Box key={i} r={r} cls="sel" px={px} />)}
        {sels.length > 0 && <LiveSelBoxes sels={sels} frame={frames.current.get(f)} zoom={zoom} />}
        {mq && <Box r={mq} cls="marquee-el" px={px} />}
        {editing && typing !== f && doc && edit.state.paths.length === 1 && edit.state.rects[0] && (
          <EditHandles
            doc={doc}
            path={edit.state.paths[0]}
            rect={edit.state.rects[0]}
            zoom={zoom}
            onMove={(plan) => void moveElement(edit.state.paths[0], plan)}
            onPosition={async (left, top) => {
              const path = edit.state.paths[0];
              const hash = await hashOf(f, path);
              await doEdit({ op: "batch", ops: [{ op: "setStyle", path, hash, prop: "left", value: `${left}px` }, { op: "setStyle", path, hash, prop: "top", value: `${top}px` }] });
            }}
            onResize={async (w, h) => {
              const path = edit.state.paths[0];
              const hash = await hashOf(f, path);
              await doEdit({ op: "batch", ops: [{ op: "setStyle", path, hash, prop: "width", value: `${w}px` }, { op: "setStyle", path, hash, prop: "height", value: `${h}px` }] });
            }}
          />
        )}
      </div>
    );
  };

  if (!board || !data)
    return (
      <div className="loading" role="status">
        {error ? (
          <>
            <Icon name="warn" /> {strings.app.loadFailed} {error}
            <button onClick={() => void load()}>{strings.app.retry}</button>
          </>
        ) : (
          <>
            <span className="spinner" aria-hidden="true" /> {strings.app.loadingBoards}
          </>
        )}
      </div>
    );

  const one = selected.length === 1 ? selected[0] : null;
  const erroredFiles = [...new Set([...data.missing, ...Object.keys(errors)])];
  const leftTabs = (
    <div className="oc-tabs" role="tablist" aria-label={strings.tabs.left} ref={leftTabsRef}>
      <button role="tab" aria-selected={leftTab === "boards"} className={leftTab === "boards" ? "on" : ""} onClick={() => setLeftTab("boards")}>
        {strings.tabs.boards}
      </button>
      <button role="tab" aria-selected={leftTab === "assets"} className={leftTab === "assets" ? "on" : ""} onClick={() => setLeftTab("assets")}>
        {strings.tabs.assets}
      </button>
      <button role="tab" aria-selected={leftTab === "tokens"} className={leftTab === "tokens" ? "on" : ""} onClick={() => setLeftTab("tokens")}>
        {strings.tabs.tokens}
      </button>
    </div>
  );
  const rects = visibleBoards.map((f) => ({ file: f, ...board.boards[f] }));
  const nothingPicked = !editFile && !selected.length && !selectedNotes.length && !selectedShapes.length;
  /** Decision b: with nothing selected and the AI tab closed the inspector is only its header (closed with × or ⌘\ too) */
  /** Pane width: while a picked element's properties are still on their way the card stays a header, so it opens once, whole */
  const elPending = pane && rightTab === "inspect" && !!editFile && !(edit.state.selection?.file === editFile && edit.state.paths.length > 0);
  const rest = !rightOpen || elPending;
  /** Under 480 the open inspector is a sheet from the foot; the dock and the context line step aside while it is open */
  const sheet = phone && !rest;
  const inset = edge;
  /** Pane width: the card goes back to its header (what is picked stays picked) */
  const restRight = () => {
    setRightOpen(false);
    setOpenCmt(null);
    setPanelForced(false);
    setCmtAll(false);
  };
  /** The panel toggle in the top-right card (⌘\\): the open panel goes back to its card; a resting one opens on Properties, or on the
   * page's comments when nothing is picked */
  const togglePanel = () => {
    if (!rest) return restRight();
    setRightTab("inspect");
    setCmtAll(false);
    setPanelForced(true);
    setRightOpen(true);
  };
  /** The app bar's Comments: every comment on the page in the panel; pressed again, the panel goes back */
  const closePop = () => {
    setPopCmt(null);
    setOpenCmt(null);
  };
  /** A comment's ⋯: Edit (its text, in a dialog) and Delete */
  const commentMenu = (c: Comment, at: { clientX: number; clientY: number }) =>
    setMenu({
      x: at.clientX,
      y: at.clientY,
      items: [
        {
          label: strings.comments.edit,
          run: async () => {
            const r = await ask.prompt({ title: strings.comments.edit, label: strings.comments.title, value: c.text, ok: strings.dialog.save });
            if (r?.value.trim() && r.value.trim() !== c.text) await api.post("/api/comments", { action: "edit", id: c.id, text: r.value.trim() });
          },
        },
        "sep",
        {
          label: strings.comments.deleteThread,
          danger: true,
          run: async () => {
            if (popCmt?.id === c.id) closePop();
            await api.post("/api/comments", { action: "delete", id: c.id });
          },
        },
      ],
    });
  /** The bubble and ⌥C: comment mode on or off (a press drops a pin and opens the composer there). The column stays as it is: the
   *  list of all comments opens from the bubble's ⌄ (2026-12-02, the column opens only by hand) */
  const toggleComments = () => {
    setDraft(null);
    setPopCmt(null);
    setCmtMode((m) => !m);
  };
  /** The bubble's ⌄: every comment on the page in the column; pressed again, the column goes back */
  const showAllComments = () => {
    if (cmtAll && !rest) return restRight();
    setOpenCmt(null);
    setRightTab("inspect");
    setCmtAll(true);
    setRightOpen(true);
  };
  /** The view toggle: Prototype is the Focus view for now (one board at a time); batch 3 brings the full prototype view */
  const prototypeOf = editFile ?? one ?? visibleBoards[0] ?? null;
  /** Easel's own chat (not the host-mode request list): a conversation, so it keeps the card's full height and stays through pans */
  const easelChat = rightTab === "chat" && (!req.host || chatOnce);
  /** A thread opened from its pin, shown alone at pane width */
  const threadOnly = pane && rightTab === "inspect" && !!openCmt && comments.some((c) => c.id === openCmt);
  /**
   * Pane width: the person turns back to the canvas. A press on its empty background puts the open card away; a pan (hand tool, Space,
   * middle button, wheel) or a zoom does not, since 2026-12-02 (the column is opened and put away by hand). A press on a board or an element keeps Properties and Easel chat (they follow the pick)
   * but puts away the request list and a thread, which are read, not worked in. A wheel never does while a field in the card has
   * focus (mid-edit) or over the board whose element is picked (it scrolls that board's page); Easel chat stays through pans and zooms
   * (it is watched while it works). A pin is never a turn back (it opens its own thread)
   */
  const paneTurnBack = (e: { target: EventTarget | null; button?: number; type: string }) => {
    if (!pane || clean) return;
    const t = e.target instanceof Element ? e.target : null;
    if (!t || t.closest(".pin, .oc-card, .etb, .req-composer, .oc-dock")) return;
    // At rest, a press on a board or an element opens Properties again (also on what is already picked, after an Esc)
    if (rest) {
      if (e.type === "pointerdown" && e.button === 0 && !t.matches(".canvas, .pan-capture") && t.closest(".board") && !document.querySelector(".canvas.tool-hand")) {
        setOpenCmt(null);
        setOpenAsk((n) => n + 1);
      }
      return;
    }
    const reading = (rightTab === "chat" && !easelChat) || threadOnly;
    // A wheel pan or zoom leaves it (2026-12-02): the column is opened by hand now, and stays until put away by hand
    if (e.type === "wheel") return;
    // A pan (hand tool, Space, middle button) never puts it away either: the column is opened and put away by hand (2026-12-02)
    const pan = e.button === 1 || !!document.querySelector(".canvas.tool-hand");
    if (pan) return;
    if (t.matches(".canvas, .pan-capture") || reading) restRight();
  };
  /** The open card's width (the context line and the dock keep left of it in narrow windows) */
  const rightW = COL_W;
  /** Pane width: resting bars keep their place, open panels fit around them. The open card is as tall as what it shows, down to 8px
   * above the context line (so the dock and the line above it never move for it); short content, a short card */
  /** The open right column: flush right and full height under the app bar, always. Where the dock (centred on the window, it never
   * moves) and the context line reach over it, they float above the column's foot, and the column's contents end 8px above them */
  const colOpen = !rest && !sheet;
  /** overBand: from the canvas area's foot to 8px above the context line (the dock, 8, the context line or the stacked first-run hints, 8) */
  const overBand = ctxBottom + Math.max(ctxH, hintH) + 8;
  /** The minimap, on by default at every width that can hold it: a compact card at the bottom left (144 × 96 at pane width, 192 × 128
   * wider), the −, percent, +, fit over its foot. Beside the dock where it fits left of it with 8 between; else directly above the
   * dock row (8 over the dock's top). Which of the two depends only on the window and the dock (which never moves), so it never
   * jumps while panels open and close. It steps away while the left card is open over it (pane width), under the phone sheet, in the
   * prototype view, where the window is too short to hold it under the top-left card, and while the context line (the element
   * toolbar, a hint, the request composer) reaches over it */
  const MAP_W = pane ? 144 : 192;
  const MAP_H = pane ? 96 : 128;
  const mapBeside = dockW > 0 && Math.floor((win.w - dockW) / 2) >= inset + MAP_W + 8;
  const mapBottom = mapBeside ? inset : ctxBottom;
  const mapRoom = dockW > 0 && win.h - mapBottom - MAP_H >= inset + barH + 8;
  mapRect.current = mapRoom ? { left: inset, right: inset + MAP_W, top: win.h - mapBottom - MAP_H, bottom: win.h - mapBottom } : null;
  /** At pane width the open left card lies over the map's corner (the map steps away); wider, the left card ends 8px above the map */
  const paneMap = mapRoom && minimapOpen && rects.length > 0 && (!leftOpen || !pane) && !sheet && !focusFile && !ctxOverMap;
  /** The left card ends under its last row; a long list scrolls inside, above the context line (or the map, wider) */
  const leftMax = Math.max(barH, win.h - inset - (paneMap && !pane ? mapBottom + MAP_H + 8 : overBand));
  /** The prototype view keeps the top-left card as its bar: the left panel stays folded under it (and comes back after) */
  const leftShown = leftOpen && !focusFile;
  const leftCls = `oc-card oc-left ${leftShown ? "" : "is-collapsed"} ${leftShown && leftTab !== "boards" ? "is-tall" : ""}`;
  /** Room for the resting left card beside the resting inspector (both are headers along the top): under about 420 the two would meet */
  /** Room for the resting top-left card: up to 8px short of the top-right card (or of the open column, which runs to the window's top) */
  const leftRoom = Math.max(0, win.w - inset - 8 - (!rest && !sheet ? COL_W : rightStep >= RIGHT_STEPS ? inset - 8 : restRightW > 0 ? restRightW + inset : 0));
  /** The open left card: 240, or as wide as its resting row when that is wider, so opening it changes nothing in the row */
  const openLeftW = Math.max(240, Math.min(restLeftW, leftRoom));
  const leftHeader = (
    <>
      {/* The top-left card: the view toggle, the left panel's button, then the page (its count when there are several) ⌄, which the
          prototype view turns into its board switcher. The part that changes width comes last, so the toggle never moves. It stays
          36 tall and in place when the panel opens under it */}
      <div className="oc-head">
        <div className="oc-views" role="radiogroup" aria-label={strings.toolbar.viewToggle}>
          <button role="radio" aria-checked={!focusFile} className={`icon-btn oc-vb ${!focusFile ? "on" : ""}`} aria-label={strings.toolbar.viewCanvas} title={strings.toolbar.viewCanvas} onClick={() => focusFile && closeProto()}>
            <Icon name="canvas" />
          </button>
          <button role="radio" aria-checked={!!focusFile} className={`icon-btn oc-vb ${focusFile ? "on" : ""}`} aria-label={strings.toolbar.viewPrototype} title={strings.toolbar.viewPrototypeTitle} disabled={!prototypeOf} onClick={() => !focusFile && prototypeOf && openProto(prototypeOf)}>
            <Icon name="focus" />
          </button>
        </div>
        {/* The left panel's button follows the view toggle; the prototype view has no left panel, so it leaves (the toggle, first, stays put) */}
        {!focusFile && (
        <button className={`icon-btn oc-ib oc-lp ${leftShown ? "on" : ""}`} aria-label={strings.toolbar.boardsPanel} aria-pressed={leftShown} title={strings.toolbar.boardsPanel} onClick={() => setLeftOpen((v) => !v)}>
          <Icon name="panel" />
        </button>
        )}
        <span className="oc-hsep" aria-hidden="true" />
        {/* The project's name opens the project menu; then › and the page (or, in the prototype view, the board). The project's name
            only changes with the project, so the page after it stays put while pages are switched; it is the first to be cut short */}
        {rightStep !== 6 && (
        <button
          className="oc-project"
          title={data?.dir ?? board.title}
          aria-haspopup="menu"
          aria-label={strings.toolbar.projectMenu(board.title ?? "")}
          aria-expanded={!!menu?.className?.startsWith("project")}
          onClick={(e) => {
            const r = e.currentTarget.closest(".oc-head")!.getBoundingClientRect();
            void projectMenu({ clientX: r.left, clientY: r.bottom + 8 });
          }}
        >
          <span className="app-title">{board.title}</span>
          <Icon name="chevronDown" size={16} />
          {upd?.update && <span className="oc-news" role="img" aria-label={strings.update.dotTitle(upd.update.latest)} title={strings.update.dotTitle(upd.update.latest)} />}
        </button>
        )}
        {rightStep !== 6 && <span className="oc-crumb" aria-hidden="true"><Icon name="chevronRight" size={14} /></span>}
        {focusFile && board.boards[focusFile] ? (
          <button
            className="oc-page oc-proto-board"
            title={`${board.boards[focusFile].title ?? focusFile} · ${focusFile}`}
            aria-haspopup="menu"
            aria-label={strings.toolbar.protoBoard(board.boards[focusFile].title ?? focusFile)}
            onClick={(e) => {
              const r = e.currentTarget.closest(".oc-head")!.getBoundingClientRect();
              protoBoardsMenu({ clientX: r.left, clientY: r.bottom + 8 });
            }}
          >
            <span className="oc-page-name">{board.boards[focusFile].title ?? focusFile}</span>
            <Icon name="chevronDown" size={16} />
          {rightStep === 6 && upd?.update && <span className="oc-news" role="img" aria-label={strings.update.dotTitle(upd.update.latest)} title={strings.update.dotTitle(upd.update.latest)} />}
          </button>
        ) : (
        <button
          className="oc-page"
          title={pages.find((p) => p.id === currentPage)?.name ?? strings.boardList.mainPage}
          aria-haspopup="menu"
          aria-label={strings.boardList.pageSwitch(pages.find((p) => p.id === currentPage)?.name ?? strings.boardList.mainPage)}
          onClick={(e) => {
            const r = e.currentTarget.closest(".oc-head")!.getBoundingClientRect();
            pagesMenu({ clientX: r.left, clientY: r.bottom + 8 });
          }}
        >
          {pages.length > 1 && <span className="oc-pcount" aria-label={strings.toolbar.pageCount(pages.length)}>{pages.length}</span>}
          <span className="oc-page-name">{pages.find((p) => p.id === currentPage)?.name ?? strings.boardList.mainPage}</span>
          <Icon name="chevronDown" size={16} />
          {rightStep === 6 && upd?.update && <span className="oc-news" role="img" aria-label={strings.update.dotTitle(upd.update.latest)} title={strings.update.dotTitle(upd.update.latest)} />}
        </button>
        )}
      </div>
      {(erroredFiles.length > 0 || error) && (
        <div className="oc-status">
          {erroredFiles.length > 0 && (
            <button className="err-chip" aria-haspopup="menu" title={strings.toolbar.erroredBoards} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); errorsMenu({ clientX: r.left, clientY: r.bottom + 8 }, erroredFiles); }}>
              <Icon name="warn" size={16} /> {strings.toolbar.errors(erroredFiles.length)}
            </button>
          )}
          {error && <span className="warn">{error}</span>}
        </div>
      )}
      {leftShown && leftTabs}
    </>
  );
  // The element toolbar takes the context line when exactly one element is selected (and it is not being typed in or played)
  const etbSel = edit.state.selection;
  /** Where things at the element may go: under the top cards, above the dock (8 over it), inside the edges, left of an open column */
  const anchorBounds: Bounds = { left: inset, top: edge + barH + 8, right: win.w - inset - (!rest && !sheet ? COL_W : 0), bottom: win.h - ctxBottom };
  /** The picked element's box in window px (the canvas starts at the window's corner), from the view as it is now */
  const elementBox = (): Box | null => {
    const r = editFile ? edit.state.rects[0] : null;
    const b = editFile ? board.boards[editFile] : null;
    if (!r || !b) return null;
    const v = viewStore.get();
    return { x: v.x + (b.x + r.x) * v.zoom, y: v.y + (b.y + r.y) * v.zoom, w: r.w * v.zoom, h: r.h * v.zoom };
  };
  /** A board's box with its label above it (28): what sits at a board goes above its name */
  const boardBox = (f: string): Box | null => {
    const b = board.boards[f];
    if (!b) return null;
    const v = viewStore.get();
    return { x: v.x + b.x * v.zoom, y: v.y + b.y * v.zoom - 28, w: b.w * v.zoom, h: b.h * v.zoom + 28 };
  };
  /** The top-right AI button's box: the canvas-wide composer and result hang under it */
  const aiButtonBox = (): Box | null => {
    const r = document.querySelector<HTMLElement>(".oc-rhead .ask-ai")?.getBoundingClientRect();
    return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
  };
  /** Requests with a marker, by where they point: the element when its board is live and it is there, else the board's name. One
   * marker per place, with a count (never two on top of each other) */
  const reqMarkers = (() => {
    if (sheet || playFile) return [];
    const on = new Set(visibleBoards);
    const groups = new Map<string, Comment[]>();
    for (const c of comments) {
      if (!on.has(c.file) || !hasMarker(c, mkDismissed)) continue;
      const doc = c.path ? frames.current.get(c.file)?.contentDocument : null;
      const key = `${c.file}|${doc && elementAt(doc, c.path) ? c.path : ""}`;
      groups.set(key, [...(groups.get(key) ?? []), c]);
    }
    // Elements first: a board's marker that would cover one moves on past it
    return [...groups].map(([key, items]) => ({ key, file: items[0].file, path: key.slice(items[0].file.length + 1), items })).sort((x, y) => Number(!x.path) - Number(!y.path));
  })();
  /** Opens the card of the marker a request belongs to (its pin, its board's tag) */
  const openReqOf = (c: Comment) => {
    const g = reqMarkers.find((x) => x.items.some((y) => y.id === c.id));
    setMkOpen(new Set((g?.items ?? [c]).map((x) => x.id)));
  };
  /** A request marker's place: the element's box from its board's page, or the board with its name; none while it is out of sight */
  const reqBox = (file: string, path: string): Box | null => {
    const b = board.boards[file];
    if (!b) return null;
    const doc = path ? frames.current.get(file)?.contentDocument : null;
    const el = doc ? elementAt(doc, path) : null;
    let box: Box | null;
    if (el) {
      const r = rectOf(el);
      const v = viewStore.get();
      box = { x: v.x + (b.x + r.x) * v.zoom, y: v.y + (b.y + r.y) * v.zoom, w: r.w * v.zoom, h: r.h * v.zoom };
    } else {
      // The board's label: after its first row of tags ("1 waiting", who changed it), or after its title when there are none. Beside
      // it, so it covers neither the name nor the board
      const label = document.querySelector(`.board[data-file="${CSS.escape(file)}"] .board-label`);
      const tags = [...(label?.querySelectorAll<HTMLElement>(".act-tags > *") ?? [])].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      const row = tags.length ? tags.filter((r) => Math.abs(r.top - tags[0].top) < 4) : [label?.querySelector(".board-title")?.getBoundingClientRect()].filter((r): r is DOMRect => !!r && r.width > 0);
      if (!row.length) return null;
      const x0 = Math.min(...row.map((r) => r.left)), x1 = Math.max(...row.map((r) => r.right));
      box = { x: x0, y: row[0].top, w: x1 - x0, h: row[0].height };
      // Out of sight only with the board itself (its tags may sit behind the top cards: then it stays just under them)
      const v = viewStore.get();
      const bx = v.x + b.x * v.zoom, by = v.y + b.y * v.zoom;
      if (bx + b.w * v.zoom < anchorBounds.left || bx > anchorBounds.right || by + b.h * v.zoom < anchorBounds.top || by - 56 > anchorBounds.bottom) return null;
      return box;
    }
    if (!box || box.x + box.w < anchorBounds.left || box.x > anchorBounds.right || box.y + box.h < anchorBounds.top || box.y > anchorBounds.bottom) return null;
    return box;
  };
  const boxOf = (at: { kind: string; file?: string; path?: string }): Box | null => {
    if (at.kind === "element" && at.file === editFile && edit.state.selection?.path === at.path) return elementBox();
    if (at.file) return boardBox(at.file);
    return aiButtonBox();
  };
  const etbOn = !!editFile && !!board.boards[editFile] && !!etbSel && etbSel.file === editFile && edit.state.paths.length === 1 && !typing && tool === "select" && inlinePlay !== editFile;
  /** A menu from the dock (History, New board, tools, shapes) takes the slot above the dock: the context line is empty meanwhile */
  const dockMenu = histOpen || !!menu?.up;
  /** The first-run hint stays as before; the everyday hint only until it has been learned (hints.ts) */
  const firstHint = firstRunHint && visibleBoards.length > 0;
  const hintOn = !etbOn && tool === "select" && !typing && !dockMenu && !(one && inlinePlay === one) && firstHint;
  /** What the column keeps clear at its foot: only what actually floats over it. The dock (centred, it never moves) reaches the column:
   * its height and 8; the context line on screen too (the element toolbar, the hint, the request composer): up to its top and 8.
   * Nothing reaches it: nothing kept */
  const dockOver = dockW > 0 && (win.w + dockW) / 2 > win.w - COL_W;
  const ctxShown = !sheet && (!!intro || hintOn);
  const colBottom = !dockOver ? 0 : ctxShown ? ctxBottom + ctxH + 8 : ctxBottom;
  /** The sheet's top: 8px under the selection's handles, so what you picked stays in view above it */
  const sheetTop = (() => {
    if (!sheet) return 0;
    const b = editFile ? board.boards[editFile] : one ? board.boards[one] : null;
    const r = editFile ? edit.state.rects[0] : null;
    const view = sheetView ?? viewStore.get();
    const bottom = b ? view.y + (b.y + (r ? r.y + r.h : b.h)) * view.zoom + 4 : 0;
    // The chat needs its head, a few lines of thread and the composer: it keeps 480px when the window allows
    return Math.round(clamp(bottom + 8, inset + barH + inset, win.h - 8 - (rightTab === "chat" ? 480 : 280)));
  })();
  const elSel = editFile && edit.state.selection?.file === editFile ? edit.state.selection : null;
  /** The picked board's layer tree in Properties: picking a row selects that element */
  const layersOf = () => !sheet && (editFile ?? (selectedShapes.length || selectedNotes.length ? null : one)) && (() => {
            // Layers of the selected board: picking a row selects that element
            const lf = (editFile ?? one)!;
            return (
              <Layers
                file={lf}
                version={versions[lf] ?? 0}
                selected={editFile ? edit.state.paths : []}
                onSelect={(p, add) => {
                  const cur = editFile ? edit.state.paths : [];
                  pickElement(lf, add ? (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]) : [p]);
                }}
                onMove={async (path, toParentPath, index) => {
                  const hash = await hashOf(lf, path);
                  if (await doEdit({ op: "move", path, hash, toParentPath, index }, lf)) pickElement(lf, [toParentPath ? `${toParentPath}/${index}` : String(index)]);
                }}
              />
            );
  })();

  /** Token check and accessibility stay quiet until they have findings */
  const checks = lintTarget && board.boards[lintTarget] && (lint?.length ?? 0) + (a11y?.length ?? 0) > 0 && (
    <section className="pp-group">
      <h3 className="pp-group-h">{strings.sections.checks}</h3>
      {tokens && !tokens.registered ? (
        <Collapsible variant="row" id="token-check" title={strings.sections.tokenCheck} count={strings.checks.off}>
          <TokenCheckOff onSetUp={() => { setLeftTab("tokens"); setLeftOpen(true); }} />
        </Collapsible>
      ) : (
        <Collapsible variant="row" id="token-check" title={strings.sections.tokenCheck} count={lint?.length ?? 0}>
          <CheckList title={strings.checks.tokenCheck(tokens?.active ?? "")} items={lint} empty={strings.checks.noOffToken} onPick={(p) => pickPath(lintTarget, p)} onAskAI={() => {
            const text = strings.prompts.fixTokens((lint ?? []).slice(0, 12).map((x) => `- ${x.path ?? strings.prompts.line + x.line}: ${x.message}`).join("\n"));
            askAi(boardTarget(lintTarget, "tokens", text), () => openChat(text, [lintTarget]));
          }} />
        </Collapsible>
      )}
      <Collapsible variant="row" id="a11y" title={strings.sections.a11y} count={a11y?.length ?? 0}>
        <CheckList title={strings.checks.a11y} items={a11y} empty={strings.checks.a11yOk} onPick={(p) => pickPath(lintTarget, p)} onAskAI={() => {
          const text = strings.prompts.fixA11y((a11y ?? []).slice(0, 12).map((x) => `- ${x.path}: ${x.message}`).join("\n"));
          askAi(boardTarget(lintTarget, "a11y", text), () => openChat(text, [lintTarget]));
        }} />
      </Collapsible>
    </section>
  );

  /** Unresolved comments on this page: the app bar's Comments count */
  const openComments = comments.filter((c) => !c.resolved && visibleBoards.includes(c.file)).length;
  return (
    <>
    <div className={`app oc oc-cd rs-${rightStep} ${cmtMode ? "is-cmt-mode" : ""} ${narrow ? "oc-n" : ""} ${pane ? "oc-pane" : ""} ${win.w <= 760 ? "narrow" : ""} ${phone ? "oc-phone" : ""} ${clean ? "oc-clean" : ""} ${focusFile ? "is-proto" : ""} ${inlinePlay ? "is-playing" : ""}`}>
      {leftShown && leftTab === "tokens" ? (
        <aside ref={setLeftEl} className={leftCls} style={{ maxHeight: leftMax, width: openLeftW }} aria-label={strings.app.tokensAside}>
          {leftHeader}
          {tokens ? <TokenPanel tokens={tokens} onSave={(t, label) => void saveTokens(t, label)} /> : <p className="oc-empty">{strings.app.loading}</p>}
        </aside>
      ) : leftShown && leftTab === "assets" ? (
        <aside ref={setLeftEl} className={leftCls} style={{ maxHeight: leftMax, width: openLeftW }} aria-label={strings.app.assetsAside}>
          {leftHeader}
          <AssetGrid version={assetsVersion} onError={(m) => toast({ tone: "error", text: m })} onUploaded={(a) => toast({ tone: "ok", text: strings.toast.uploaded(a.map((x) => x.name).join(", ")) })} />
        </aside>
      ) : !leftShown ? (
        <aside ref={setLeftEl} className={leftCls} style={!leftShown && leftRoom > 0 ? { maxWidth: leftRoom } : undefined} aria-label={strings.boardList.aria}>
          {leftHeader}
        </aside>
      ) : (
          <LeftPanel
            cardRef={setLeftEl}
            className={leftCls}
            style={{ maxHeight: leftMax, width: openLeftW }}
            header={leftHeader}
            ref={searchRef}
            board={board}
            pages={pages}
            currentPage={currentPage}
            selected={selected}
            missing={erroredFiles}
            onPage={setPage}
            onAddPage={() => void addPage()}
            onPageMenu={pageMenu}
            onMovePage={movePage}
            onPick={(f, add) => {
              const b = board.boards[f];
              if (pages.length && b && (b.page ?? pages[0].id) !== currentPage) setPage(b.page ?? pages[0].id);
              select([f], add ? "toggle" : "replace");
              if (!add) goTo([f]);
              if (pane && !add) setLeftOpen(false);
            }}
            onGroupRename={(key) => void renameGroup(key)}
            onGroupMenu={(key, files, at) =>
              setMenu({
                x: at.clientX,
                y: at.clientY,
                title: (key && board.groupNames?.[key]) || key || strings.boardList.otherGroup,
                items: [
                  ...(key
                    ? [{
                        label: strings.menu.renameGroup,
                        run: () => void renameGroup(key),
                      }]
                    : []),
                  {
                    label: strings.menu.pageFromGroup,
                    run: async () => {
                      // With no pages yet, the rest of the boards need a page of their own first
                      if (!pages.length && !(await pageApi({ action: "add", name: strings.boardList.mainPage }))) return;
                      const res = await pageApi({ action: "add", name: (key && board.groupNames?.[key]) || key || strings.boardList.otherGroup });
                      if (!res?.id) return;
                      update((b) => ({ ...b, boards: { ...b.boards, ...Object.fromEntries(files.filter((f) => b.boards[f]).map((f) => [f, { ...b.boards[f], page: res.id }])) } }), strings.history.pageFromGroup);
                      setPage(res.id);
                    },
                  },
                ],
              })
            }
            dotOf={(f) => listDot(occ, f)}
            onBoardMenu={(f, at) => {
              if (!selected.includes(f)) select([f]);
              setMenu({ x: at.clientX, y: at.clientY, title: board.boards[f]?.title ?? f, items: boardMenuItems(f) });
            }}
          />
      )}
        <div
          className="canvas-wrap"
          // At pane width the open left card lies over the canvas: a press on the canvas puts it away
          onPointerDownCapture={(e) => {
            // Comment mode: a press on a board or an element (not on a pin) drops a pin there and opens the composer
            const tgt = e.target instanceof Element ? e.target : null;
            const onBoard = tgt?.closest<HTMLElement>(".board");
            if (cmtMode && tool === "select" && e.button === 0 && onBoard && !tgt!.closest(".pin, .board-btns, .board-resize")) {
              e.stopPropagation();
              e.preventDefault();
              const f = onBoard.dataset.file!;
              const hit = elementUnder(frames.current.get(f), e.clientX, e.clientY);
              const el = hit && tgt!.closest(".board-frame") ? hit : null;
              const name = el ? (() => { const { kind, label } = kindLabel(el.el); return label ? `${strings.inspector.kindName(kind)} “${label.slice(0, 24)}”` : strings.inspector.kindName(kind); })() : null;
              setPopCmt(null);
              setDraft({ file: f, path: el?.path ?? "", x: e.clientX, y: e.clientY, crumbs: [board.boards[f]?.title ?? f, ...(name ? [name] : [])] });
              return;
            }
            if (pane && leftOpen) setLeftOpen(false);
            paneTurnBack(e);
          }}
          onWheelCapture={paneTurnBack}
          onDragOver={(e) => {
            if (Array.from(e.dataTransfer.items).some((i) => i.kind === "file")) e.preventDefault();
          }}
          onDrop={(e) => {
            const files = Array.from(e.dataTransfer.files);
            if (!files.length) return;
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            const view = viewStore.get();
            const at = { x: (e.clientX - r.left - view.x) / view.zoom, y: (e.clientY - r.top - view.y) / view.zoom };
            void importFiles(files, at);
          }}
        >
          <Canvas
            board={board}
            files={data.files}
            view={viewStore}
            tool={tool}
            setTool={setTool}
            visibleBoards={visibleBoards}
            visibleNotes={visibleNotes}
            selected={selected}
            selectedNotes={selectedNotes}
            editFile={editFile}
            reloadKeys={reloadKeys}
            stamps={stamps}
            onSelect={select}
            onSelectNote={(id, add) => {
              if (!id) return setSelectedNotes([]);
              setSelectedNotes((cur) => (add ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : [id]));
              if (!add) {
                setSelected([]);
                setSelectedShapes([]);
              }
            }}
            onMarquee={(hit, additive) => {
              setSelected((cur) => (additive ? [...new Set([...cur, ...hit.boards])] : hit.boards));
              setSelectedNotes((cur) => (additive ? [...new Set([...cur, ...hit.notes])] : hit.notes));
              setSelectedShapes((cur) => (additive ? [...new Set([...cur, ...hit.shapes])] : hit.shapes));
            }}
            onMoveBoards={(patches, done) =>
              update(
                (b) => {
                  const entries = Object.entries(patches);
                  const isMove = entries.length > 0 && entries.every(([, p]) => p.w == null && p.h == null && p.x != null && p.y != null);
                  // A move of selected boards carries the selected notes along by the same amount
                  const [f0, p0] = entries[0] ?? [];
                  const dx = isMove && f0 && b.boards[f0] ? p0!.x! - b.boards[f0].x : 0;
                  const dy = isMove && f0 && b.boards[f0] ? p0!.y! - b.boards[f0].y : 0;
                  const base = isMove && selectedNotes.length && entries.every(([f]) => selected.includes(f)) ? shifted(b, dx, dy, [], selectedNotes) : b;
                  return { ...base, boards: { ...base.boards, ...Object.fromEntries(entries.map(([f, p]) => [f, { ...base.boards[f], ...p, autoPlaced: undefined }])) } };
                },
                done ? (Object.values(patches).some((p) => p.w != null) ? strings.history.resizeBoard : strings.history.moveBoard) : undefined,
              )
            }
            onMoveNote={(id, patch, done) =>
              update((b) => {
                const cur = b.notes[id];
                // Dragging one note of a multi-selection moves the others by the same amount
                const dx = patch.x != null ? patch.x - cur.x : 0;
                const dy = patch.y != null ? patch.y - cur.y : 0;
                const inGroup = (dx || dy) && !("text" in patch) && selectedNotes.includes(id);
                const base = inGroup ? shifted(b, dx, dy, selected, selectedNotes.filter((k) => k !== id)) : b;
                return { ...base, notes: { ...base.notes, [id]: { ...cur, ...patch } } };
              }, done ? ("text" in patch ? strings.history.editNote : strings.history.moveNote) : undefined)
            }
            onDeleteNote={(id) => deleteNotes([id])}
            onPlay={(f) => (inlinePlay === f ? stopInline() : setInlinePlay(f))}
            onBoardAction={boardAction}
            hasTweaks={hasTweaks}
            playing={inlinePlay}
            typing={typing}
            onPickElement={(f, at, how) => {
              const frame = frames.current.get(f);
              const doc = frame?.contentDocument;
              // Between two loads (its file just changed) the board has no page to hit: the click lands once the page is back
              if (frame && (!doc?.body || doc.readyState === "loading")) {
                const later = { clientX: at.clientX, clientY: at.clientY };
                return frame.addEventListener("load", () => pickAtRef.current(f, later, how), { once: true });
              }
              pickAt(f, at, how);
            }}
            onHoverElement={(f, at) => {
              const hit = f && at ? elementUnder(frames.current.get(f), at.clientX, at.clientY) : null;
              setHover((h) => (!hit || !f ? null : h?.file === f && h.path === hit.path ? h : { file: f, path: hit.path, rect: rectOf(hit.el) }));
            }}
            onElementMarquee={(f, r, done) => {
              const frame = frames.current.get(f);
              const doc = frame?.contentDocument;
              if (!frame || !doc || !r) return setElMarquee(null);
              const fr = frame.getBoundingClientRect();
              const k = fr.width / (frame.offsetWidth || fr.width) || 1;
              const rect = { x: (r.x - fr.left) / k, y: (r.y - fr.top) / k, w: r.w / k, h: r.h / k };
              if (!done) return setElMarquee({ file: f, rect });
              setElMarquee(null);
              const cur = editFile === f ? edit.state.paths : [];
              const hits = elementsInside(doc, rect);
              pickElement(f, [...cur, ...hits.filter((x) => !cur.includes(x))]);
            }}
            onElementContext={(f, at) => {
              const hit = elementUnder(frames.current.get(f), at.clientX, at.clientY);
              if (!hit) return false;
              if (!(editFile === f && edit.state.paths.includes(hit.path))) pickElement(f, [hit.path]);
              // After the pick has rendered, so the menu acts on this board
              window.setTimeout(() => elementMenuRef.current?.(hit.path, at), 0);
              return true;
            }}
            onRename={(f) => void renameBoard(f)}
            onCreateBoard={(r) => void createBoard(r)}
            onCreateNote={createNote}
            onContext={onContext}
            onSize={setCanvasSize}
            renderBoardOverlay={renderOverlay}
            renderBoardPins={renderPins}
            frameInfo={frameInfo}
            renderBoardTags={(f) => {
              const tags = act.tagsOf(f);
              // Host mode: "N waiting for your agent" leads the row
              const waiting = req.host ? waitingOn(comments, f) : 0;
              // A request on the board itself: the tag is its marker (opens its card, turns while an agent works on it)
              const onBoard = comments.filter((c) => c.file === f && !c.path && hasMarker(c, mkDismissed));
              const taken = onBoard.find((c) => c.request!.state === "taken");
              const working = taken ? (taken.request!.by ?? "AI") : null;
              if (!tags.length && !occ[f]?.length && !waiting && !working) return null;
              // The same tags as last time give the same element, so the board does not render again
              const open = tagPop?.file === f ? tagPop.key : null;
              const sig = JSON.stringify([occ[f], me, open, waiting, working, onBoard.map((c) => c.id), tags.map((t) => [t.key, t.by, t.person, t.outside, t.count, t.newBoard, strings.activity.ago(act.now - t.at), act.stateOf(t)])]);
              const lead = waiting || working || occ[f]?.length ? (
                <>
                  <WaitingTag n={waiting} working={working} short={!!occ[f]?.length} onOpen={onBoard.length ? () => setMkOpen(new Set(onBoard.map((c) => c.id))) : undefined} />
                  {occ[f]?.length ? <OccTags list={occ[f]} /> : null}
                </>
              ) : null;
              return boardNodes(`tags:${f}`, sig, () => <BoardTags file={f} act={act} me={me} onOpen={openTagStable} open={open} lead={lead} />);
            }}
            renderBoardButtons={(f, compact) => {
              const g = choiceGroup(board, f);
              if (!g) return null;
              const busy = busyIn(occ, g);
              const open = useOpen?.file === f;
              return boardNodes(`use:${f}`, JSON.stringify([g, busy, compact, open]), () => <UseButton file={f} group={g} busy={busy} compact={compact} open={open} onOpen={() => setUseOpen((c) => (c?.file === f ? null : { file: f, busy: false }))} />);
            }}
            boardRing={(f) => (writersOn(occ, f).length ? "var(--line-strong)" : null)}
            underLayer={underLayer}
            worldLayer={(zoom) => (
              <>
              <ShapesLayer
                shapes={shapes}
                ids={visibleShapes}
                zoom={zoom}
                selected={selectedShapes}
                interactive={tool === "select"}
                onSelect={(id, add) => {
                  setSelectedShapes((cur) => (add ? (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]) : cur.includes(id) ? cur : [id]));
                  if (!add) {
                    setSelected([]);
                    setSelectedNotes([]);
                  }
                }}
                onChange={(id, patch, done) =>
                  update((b) => {
                    const cur = b.shapes?.[id];
                    if (!cur) return b;
                    // Dragging one selected shape moves the rest of the selection along
                    const dx = patch.x != null ? patch.x - cur.x : 0;
                    const dy = patch.y != null ? patch.y - cur.y : 0;
                    const inGroup = (dx || dy) && patch.w == null && selectedShapes.includes(id);
                    const base = inGroup ? shifted(b, dx, dy, selected, selectedNotes, selectedShapes.filter((k) => k !== id)) : b;
                    return { ...base, shapes: { ...(base.shapes ?? {}), [id]: { ...cur, ...patch } } };
                  }, done ? (patch.w != null ? strings.history.resizeShape : strings.history.moveShape) : undefined)
                }
                onContext={(id, at) =>
                  setMenu({
                    x: at.clientX,
                    y: at.clientY,
                    title: strings.menu.shape,
                    items: [
                      { label: strings.menu.front, shortcut: `${mod}]`, run: () => shapeZ(id, "front") },
                      { label: strings.menu.back, shortcut: `${mod}[`, run: () => shapeZ(id, "back") },
                      "sep",
                      { label: strings.menu.delete, shortcut: "⌫", danger: true, run: () => deleteShapes([id]) },
                    ],
                  })
                }
              />
              {liveOn && <OwnerCursors zoom={zoom} />}
              </>
            )}
            iframeRef={(f, el) => {
              // The ref callback is called again with null → el on every render. Update only for a genuinely new iframe, and render the
              // app only for a board whose page it reads (edited, played, checked, tweaked, comment pins, change outlines): not for each one a pan loads
              if (el && frames.current.get(f) !== el) {
                frames.current.set(f, el);
                const readsPage = f === editFile || f === inlinePlay || f === lintTarget || f === one || comments.some((c) => c.file === f && !c.resolved) || act.tagsOf(f).some((t) => t.paths.length);
                if (readsPage) setFrameTick((t) => t + 1);
              }
            }}
          />
          {SHAPE_TOOLS.includes(tool) && <ShapeDrawerOf store={viewStore} tool={tool as ShapeKind} onDone={(sh) => addShape(sh)} />}
          {visibleBoards.length === 0 && visibleNotes.length === 0 && visibleShapes.length === 0 && (
            <div className="canvas-empty">
              <Icon name="board" size={32} />
              <p>{strings.app.emptyPage}</p>
              <button className="primary" onClick={() => setTool("board")}>
                {strings.app.drawBoard} <kbd>B</kbd>
              </button>
            </div>
          )}
          {followed && <FollowFrame name={followed.name} color={followed.color} onStop={() => followPerson(null)} />}
        </div>
        {/* The context line keeps the request intro and the first-run hints; the element toolbar, the AI composer and a run's result sit
            at the element (2026-12-02, actions on the element) */}
        {!sheet && intro ? (
          <IntroCard
            win={win}
            bottom={ctxBottom}
            room={narrow && !rest ? win.w - inset - rightW : win.w}
            onSwitch={() => {
              const t = intro!.target;
              void req.save({ mode: "host", intro: true }).then(() => hostAsk(t));
            }}
            onKeep={() => {
              const chat = intro!.chat;
              setIntro(null);
              void req.save({ intro: true });
              chat();
            }}
          />
        ) : (
          !sheet && hintOn && <CanvasHint win={win} first={firstHint} onSize={onHintSize} />
        )}
        {!sheet && etbOn && etbSel && !dockMenu && !inlineAt && !result && !(running && running.at.kind === "element" && running.at.file === editFile && running.at.path === etbSel.path) && (
          <ElementBar
            store={viewStore}
            target={elementBox}
            bounds={anchorBounds}
            selection={etbSel}
            inline={(() => {
              const doc = frames.current.get(editFile!)?.contentDocument;
              const el = doc ? elementAt(doc, etbSel.path) : null;
              return el ? inlineStyles(el) : {};
            })()}
            tokens={tokens}
            vars={vars}
            onStyle={setElementStyle}
            onAskAi={() => askAi(elementTarget(), () => openInline(elementTarget()))}
            onComment={() => {
              // The comment composer beside the element; the column stays as it is
              const b = elementBox();
              const f = editFile!;
              setDraft({ file: f, path: etbSel.path, x: b ? b.x + b.w : win.w / 2, y: b ? b.y : 80, crumbs: [board.boards[f]?.title ?? f, ...(etbSel.label ? [etbSel.label] : [])] });
            }}
            onMore={(at) => elementMenuRef.current?.(etbSel.path, at)}
          />
        )}
        {inlineAt && (
          <InlineAsk
            key={`${inlineAt.kind}:${inlineAt.file ?? ""}:${inlineAt.path ?? ""}`}
            store={viewStore}
            target={() => boxOf(inlineAt)}
            bounds={anchorBounds}
            gap={inlineAt.kind === "element" ? ELEMENT_GAP : 8}
            about={inlineAt.about}
            onSend={(text) => sendInline(inlineAt, text)}
            onClose={() => setInlineAt(null)}
            onHistory={inlineAt.kind === "canvas" ? () => { setInlineAt(null); openChat(); } : undefined}
            initial={inlineAt.target?.text}
            sendLabel={req.host ? strings.requests.addForAi : undefined}
          />
        )}
        {running && !result && !inlineAt && (
          <RunningMarker
            key={running.id}
            store={viewStore}
            target={() => boxOf(running.at)}
            bounds={anchorBounds}
            gap={running.at.kind === "element" && running.at.file === editFile && edit.state.selection?.path === running.at.path ? ELEMENT_GAP : 8}
            onOpen={() => openChat()}
          />
        )}
        {result && !inlineAt && (
          <ResultMarker
            key={result.id}
            store={viewStore}
            target={() => boxOf(result.at)}
            bounds={anchorBounds}
            gap={result.at.kind === "element" && result.at.file === editFile && edit.state.selection?.path === result.at.path ? ELEMENT_GAP : 8}
            status={result.status}
            reply={result.reply}
            onUndo={result.files.length || result.at.file ? () => chatHandle.current?.undo(result.id) ?? Promise.resolve() : undefined}
            onOpen={() => { setResult(null); openChat(); }}
            onClose={() => setResult(null)}
          />
        )}
        {reqMarkers.map((g) => {
          // The inline composer on the same place takes it while open; the element toolbar keeps its place above, the marker goes below
          if (inlineAt && inlineAt.file === g.file && (inlineAt.kind === "element" ? inlineAt.path === g.path : !g.path)) return null;
          const barHere = !!g.path && etbOn && editFile === g.file && etbSel?.path === g.path;
          const selHere = !!g.path && editFile === g.file && edit.state.selection?.path === g.path;
          const open = g.items.some((c) => mkOpen.has(c.id));
          // At rest the pin and the outline (or the board's tag) say it all; only a request being worked on keeps a small pill, beside the
          // board so it covers nothing that follows the element
          const working = !!g.path && g.items.some((c) => c.request!.state === "taken");
          if (!open && !working) return null;
          return (
            <RequestMarker
              key={g.key}
              store={viewStore}
              target={() => reqBox(g.file, g.path)}
              bounds={anchorBounds}
              // Under its element (the toolbar keeps the place above, and the board's name stays clear), above when there is no room
              gap={g.path ? { ...(barHere || selHere ? (ELEMENT_GAP as { above: number; below: number }) : { above: 8, below: 8 }), first: "below" } : { above: 8, below: 8, side: "right" }}
              placer={(t, size, bounds) => {
                const b = board.boards[g.file];
                const v = viewStore.get();
                const scr = (o: { x: number; y: number; w: number; h: number }) => ({ x: v.x + o.x * v.zoom, y: v.y + o.y * v.zoom, w: o.w * v.zoom, h: o.h * v.zoom });
                // Other boards with their names and tags over them (56 on screen)
                const others = visibleBoards.filter((f) => f !== g.file && board.boards[f]).map((f) => scr(board.boards[f])).map((o) => ({ ...o, y: o.y - 56, h: o.h + 56 }));
                return placeBeside(t, scr(b), size, bounds, barHere, others);
              }}
              items={g.items}
              open={open}
              onOpen={(o) =>
                setMkOpen((s) => {
                  const n = new Set(s);
                  for (const c of g.items) o ? n.add(c.id) : n.delete(c.id);
                  return n;
                })
              }
              a={reqActions}
              onDismiss={dismissMarkers}
              onComment={(c) => {
                setMkOpen(new Set());
                window.setTimeout(() => openPin(c), 0);
              }}
            />
          );
        })}
        {paneMap && (
          <nav className="oc-card oc-nav oc-nav-c" style={{ left: inset, bottom: mapBottom, width: MAP_W }} aria-label={strings.app.navigation}>
            <MinimapOf store={viewStore} className="oc-map" w={MAP_W} h={MAP_H} inset={6} reserve={32} rects={rects} selected={selected} size={size} onJump={centreOn} />
            <ZoomRowOf store={viewStore} onZoom={zoomBy} onPct={(e) => { const r = e.currentTarget.getBoundingClientRect(); zoomMenu({ clientX: r.left, clientY: r.top - 8 }, true); }} onFit={fitAll} over />
          </nav>
        )}
        <aside
          className={`oc-card oc-right ${rest ? "is-rest" : ""} ${sheet ? "oc-sheet" : ""} ${colOpen ? "is-col" : ""} ${colOpen && colBottom ? "is-short" : ""}`}
          aria-label={strings.app.inspectorAside}
          style={sheet ? { top: sheetTop, height: win.h - sheetTop - 8 } : colOpen ? { width: COL_W, bottom: 0, paddingBottom: colBottom } : undefined}
        >
          {/* The top-right card: Comments, AI, Share, then ▷, the panel toggle, the zoom percent ⌄. 36 tall, right-aligned, in place when
              the panel opens under it */}
          <div className="oc-rhead" ref={rheadRef}>
            {/* What used to be the app bar's: Comments (with the open count), AI, Share. Labels give way to icons as the window narrows
                (compact steps, see rightStep), before anything could reach the top-left card */}
            <span className="oc-cmts-pair">
              <button className={`oc-abtn oc-cmts ${cmtMode ? "on" : ""}`} aria-label={strings.toolbar.commentsTitle(openComments)} aria-pressed={cmtMode} title={strings.comments.modeTitle} onClick={toggleComments}>
                <Icon name="comment" />
                {openComments > 0 && <span className="oc-acount">{openComments}</span>}
              </button>
              <button className={`oc-abtn oc-cmts-all ${cmtAll && !rest ? "on" : ""}`} aria-label={strings.comments.allTitle} aria-pressed={cmtAll && !rest} title={strings.comments.allTitle} onClick={showAllComments}>
                <Icon name="chevronDown" size={14} />
              </button>
            </span>
            <button className={`ask-ai ${(rightTab === "chat" && !rest) || inlineAt?.kind === "canvas" ? "on" : ""}`} aria-label={strings.toolbar.aiChat} aria-pressed={(rightTab === "chat" && !rest) || inlineAt?.kind === "canvas"} title={strings.toolbar.aiChatTitle(mod)} onClick={() => (inlineAt?.kind === "canvas" ? setInlineAt(null) : rightTab === "chat" && !rest ? (pane ? restRight() : setRightTab("inspect")) : askAi(null, () => openInline(null)))}>
              <span className="ask-ai-label">{strings.toolbar.askAi}</span>
              <span className="ask-ai-short" aria-hidden="true">AI</span>
              {req.host && <ReqCount n={waitingOn(comments)} />}
            </button>
            <ShareButton pages={pages} currentPage={currentPage} selected={selected} owner={author} onRename={() => void renameAuthor(strings.live.shownAs)} />
            {!focusFile && (
            <button
              className={`icon-btn oc-ib oc-play ${menu?.className?.startsWith("play-menu") ? "on" : ""}`}
              aria-label={strings.toolbar.playMenu}
              aria-haspopup="menu"
              aria-expanded={!!menu?.className?.startsWith("play-menu")}
              title={strings.toolbar.playMenu}
              disabled={!visibleBoards.length}
              onClick={(e) => {
                const r = e.currentTarget.closest(".oc-rhead")!.getBoundingClientRect();
                playMenu({ clientX: r.right, clientY: r.bottom + 8 });
              }}
            >
              <Icon name="play" />
            </button>
            )}
            {focusFile ? (
              <>
                {/* The prototype view's own: start the board again, export it, copy its link (the left picker lists the boards) */}
                {rightStep >= 5 ? (
                  <button
                    className={`icon-btn oc-ib oc-proto-more ${menu?.className === "proto-more" ? "on" : ""}`}
                    aria-label={strings.toolbar.protoMore}
                    aria-haspopup="menu"
                    title={strings.toolbar.protoMore}
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setMenu({ x: r.left, y: r.bottom + 8, className: "proto-more", items: [
                        { label: strings.toolbar.restart, run: () => setProtoKey((k) => k + 1) },
                        { label: strings.canvas.exportBoard, run: () => void exportPng(focusFile) },
                        { label: strings.toolbar.copyLink, run: () => void copyLink(linkTo("play", focusFile)) },
                      ] });
                    }}
                  >
                    <Icon name="more" />
                  </button>
                ) : (
                  <>
                    <button className="icon-btn oc-ib oc-restart" aria-label={strings.toolbar.restart} title={strings.toolbar.restart} onClick={() => setProtoKey((k) => k + 1)}>
                      <Icon name="restore" />
                    </button>
                    <button className="icon-btn oc-ib oc-export" aria-label={strings.canvas.exportBoard} title={strings.canvas.exportBoard} onClick={() => void exportPng(focusFile)}>
                      <Icon name="download" />
                    </button>
                    <button className="icon-btn oc-ib oc-copylink" aria-label={strings.toolbar.copyLink} title={strings.toolbar.copyLink} onClick={() => void copyLink(linkTo("play", focusFile))}>
                      <Icon name="link" />
                    </button>
                  </>
                )}
                <button className="icon-btn oc-ib oc-prev" aria-label={strings.toolbar.prevBoard} title={strings.toolbar.prevBoard} disabled={protoList.flatMap((g) => g.files)[0] === focusFile} onClick={() => stepProto(-1)}>
                  <Icon name="chevronLeft" />
                </button>
                <button className="icon-btn oc-ib oc-next" aria-label={strings.toolbar.nextBoard} title={strings.toolbar.nextBoard} disabled={protoList.flatMap((g) => g.files).slice(-1)[0] === focusFile} onClick={() => stepProto(1)}>
                  <Icon name="chevronRight" />
                </button>
                <div className="oc-seg oc-full-mode" role="radiogroup" aria-label={strings.full.mode}>
                  {(["fill", "fit"] as const).map((m) => (
                    <button key={m} role="radio" aria-checked={fullMode === m} className={fullMode === m ? "on" : ""} title={m === "fill" ? strings.full.fillTitle : strings.full.fitTitle} onClick={() => setFullMode(m)}>
                      {m === "fill" ? strings.full.fill : strings.full.fit}
                    </button>
                  ))}
                </div>
              </>
            ) : (
            <>
            <button className={`icon-btn oc-ib oc-ptoggle ${!rest ? "on" : ""}`} aria-label={strings.toolbar.panelToggle} aria-pressed={!rest} title={strings.toolbar.panelToggleTitle(mod)} onClick={togglePanel}>
              <Icon name="panelRight" />
            </button>
            <ZoomButtonOf store={viewStore} expanded={!!menu?.className?.startsWith("zoom")} onOpen={(e) => { const r = e.currentTarget.getBoundingClientRect(); zoomMenu({ clientX: r.right, clientY: r.bottom + 8 }); }} />
            </>
            )}
          </div>
          {/* Open, the column (or the phone sheet) has its own row under the card's: its tabs, or the view's name. The card's row is
              too full now to share (Comments, AI, Share joined it), and it stays where it rests */}
          {!rest && (
              <div className="oc-col-head">
                {rightTab === "chat" ? (
                  <h2 className="oc-col-title">{strings.tabs.ai}</h2>
                ) : cmtAll ? (
                  <h2 className="oc-col-title">{strings.comments.title}</h2>
                ) : (
                  <div className="oc-tabs oc-col-tabs" role="tablist" aria-label={strings.tabs.right} ref={rightTabsRef}>
                    {(sheet ? (["props", "layers", "code", "tweaks"] as const) : (["props", "code", "tweaks"] as const)).map((t) => (
                      <button key={t} role="tab" aria-selected={panelTab === t} className={panelTab === t ? "on" : ""} onClick={() => setPanelTab(t)}>
                        {t === "props" ? strings.tabs.properties : t === "code" ? strings.tabs.code : t === "tweaks" ? strings.tabs.tweaks : strings.tabs.layers}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          {rightTab === "chat" && !rest && req.host && !chatOnce && (
            <RequestsPanel
              req={req}
              comments={comments}
              actions={reqActions}
              compact={pane}
              onOpen={(c) => {
                quietPick.current = true;
                window.setTimeout(() => (quietPick.current = false), 0);
                setSelected([c.file]);
                setLocate([c.file]);
              }}
            />
          )}
          <div className="chat-wrap" hidden={rest || rightTab !== "chat" || (req.host && !chatOnce)}>
            {req.host && chatOnce && (
              <button className="req-back" onClick={() => setChatOnce(false)}>
                <Icon name="parent" size={14} /> {strings.requests.backToRequests}
              </button>
            )}
            <ChatPanel
              selection={editFile && edit.state.selection?.file === editFile ? edit.state.selection : null}
              boards={editFile ? [editFile] : selected}
              visibleCount={visibleCount}
              titleOf={(f) => board.boards[f]?.title ?? f}
              sizeOf={(f) => (board.boards[f] ? { w: board.boards[f].w, h: board.boards[f].h } : null)}
              storeKey={data?.dir ?? null}
              confirm={ask.confirm}
              attach={chatAttach}
              setAttach={setChatAttach}
              draft={chatDraft}
              setDraft={setChatDraft}
              subscribe={chatSubscribe}
              onLocate={setLocate}
              inputRef={chatInputRef}
              open={rightTab === "chat" && !rest}
              handle={chatHandle}
              onRunEnd={onRunEnd}
              settingsElsewhere
            />
          </div>
          {rightTab === "inspect" && !rest && !cmtAll && panelTab === "code" && (() => {
            // The Code tab: the picked element's inline style as text; a board, a note or nothing picked: its empty state
            const doc = editFile ? frames.current.get(editFile)?.contentDocument : null;
            const el = elSel && editFile && doc ? elementAt(doc, elSel.path) : null;
            return el && elSel && editFile ? (
              <CodePanel
                key={`${editFile}:${elSel.path}`}
                el={el}
                tag={elSel.tag}
                label={elSel.label}
                path={elSel.path}
                onSave={async (text) => {
                  const hash = await hashOf(editFile, elSel.path).catch(() => null);
                  return !!hash && !!(await doEdit({ op: "setStyleText", path: elSel.path, hash, text }, editFile));
                }}
              />
            ) : (
              <div className="pp inspector oc-code">
                <p className="oc-empty oc-col-empty">{strings.tabs.codeEmpty}</p>
              </div>
            );
          })()}
          {rightTab === "inspect" && !rest && !cmtAll && panelTab === "tweaks" && (() => {
            const tf = editFile ?? one;
            const doc = tf ? frames.current.get(tf)?.contentDocument : null;
            return (
              <div className="pp inspector oc-tweaks">
                {tf && readTweaks(doc) ? (
                  <div className="pp-scroll">
                    <TweaksPanel
                      key={`${tf}-${versions[tf] ?? 0}-${frameTick}`}
                      doc={doc!}
                      onSave={async (values) => {
                        try {
                          await api.post("/api/edit", { file: tf, op: "setTweaks", values });
                          toast({ tone: "ok", text: strings.toast.tweaksSaved, action: undoAction });
                        } catch (e) {
                          toast({ tone: "error", text: String((e as Error).message) });
                        }
                      }}
                    />
                  </div>
                ) : (
                  <p className="oc-empty oc-col-empty">{strings.tabs.tweaksEmpty}</p>
                )}
              </div>
            );
          })()}
          {rightTab === "inspect" && !rest && !cmtAll && panelTab === "layers" && sheet && (
            <div className="pp inspector oc-layers-tab">
              <div className="pp-scroll">
                {(editFile ?? one) ? (
                  <Layers
                    file={(editFile ?? one)!}
                    version={versions[(editFile ?? one)!] ?? 0}
                    selected={editFile ? edit.state.paths : []}
                    onSelect={(p, add) => {
                      const lf = (editFile ?? one)!;
                      const cur = editFile ? edit.state.paths : [];
                      pickElement(lf, add ? (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]) : [p]);
                    }}
                    onMove={() => {}}
                  />
                ) : (
                  <PageOutline boards={visibleBoards.map((f) => ({ file: f, title: board.boards[f].title ?? f }))} versions={versions} onPickBoard={(f) => select([f])} onPickElement={(f, path) => pickElement(f, [path])} />
                )}
              </div>
            </div>
          )}
          {rightTab === "inspect" && !rest && (cmtAll || panelTab === "props" || (panelTab === "layers" && !sheet)) && (
        <Inspector
          section={cmtAll ? "comments" : "props"}
          author={author || strings.app.defaultAuthor}
          onAuthor={() => void renameAuthor()}
          onAskAI={(c) => askAi(() => markComment(c), () => sendCommentToChat(c))}
          host={req.host}
          onAddForAi={async (text, path) => {
            await api.post("/api/requests", { action: "create", file: editFile ?? one, path, text, author: me, attach: { kind: path ? "element" : "board", ...(path && elementTarget()?.path === path ? { label: elementTarget()!.label } : {}) } });
            toast({ tone: "ok", text: strings.requests.added });
          }}
          reqActions={reqActions}
          file={editFile ?? one}
          selection={edit.state.selection}
          crumbs={(() => {
            const sel = edit.state.selection;
            const doc = editFile ? frames.current.get(editFile)?.contentDocument : null;
            if (!editFile || !sel || sel.file !== editFile || !doc) return null;
            const name = (el: Element | null) => {
              if (!el) return "";
              const { kind, label } = kindLabel(el);
              if (kind !== "container") return label ? `${strings.inspector.kindName(kind)} "${label.slice(0, 24)}"` : strings.inspector.kindName(kind);
              const cls = el.classList[0];
              return `${strings.inspector.kindName(kind)}${el.id ? ` #${el.id}` : cls ? ` .${cls}` : ""}`;
            };
            const { paths, skipped } = crumbPaths(sel.path);
            return (
              <Crumbs
                board={board.boards[editFile]?.title ?? editFile}
                parents={paths.map((p) => ({ path: p, name: name(elementAt(doc, p)) }))}
                skipped={skipped}
                current={name(elementAt(doc, sel.path))}
                title={strings.inspector.crumbElement(sel.tag, sel.path)}
                onBoard={() => setEditFile(null)}
                onPath={(p) => void edit.select([p])}
              />
            );
          })()}
          commentRef={commentRef}
          multi={edit.state.paths.length}
          error={edit.state.error}
          comments={comments}
          listAll={cmtAll && !(editFile ?? one) ? "comments" : null}
          titleOf={(f) => board.boards[f]?.title ?? f}
          pageFiles={visibleBoards}
          onCommentMenu={commentMenu}
          focusComment={openCmt}
          nameOf={(f, p) => {
            const doc = frames.current.get(f)?.contentDocument;
            const el = doc ? elementAt(doc, p) : null;
            if (!el) return null;
            const { kind, label } = kindLabel(el);
            return label ? `${strings.inspector.kindName(kind)} “${label.slice(0, 24)}”` : strings.inspector.kindName(kind);
          }}
          compact={pane}
          threadOnly={threadOnly}
          onOpenThread={(c) => (cmtAll && !(editFile ?? one) ? openPin(c) : setOpenCmt(c.id))}
          onAllComments={() => setOpenCmt(null)}
          onSelectPath={(p) => {
            const f = editFile ?? one;
            if (f) pickElement(f, [p]);
          }}
          onDuplicate={elSel ? () => void doEdit({ op: "duplicate", path: elSel.path, hash: elSel.hash }) : undefined}
          onDelete={
            elSel
              ? async () => {
                  if (await doEdit({ op: "delete", path: elSel.path, hash: elSel.hash })) void edit.select([]);
                }
              : undefined
          }
          footer={
            !editFile && one && board.boards[one] ? (
              <BoardActions onFocus={() => openProto(one)} onDuplicate={() => void duplicateBoard(one)} onFront={() => reorder([one], "front")} onBack={() => reorder([one], "back")} onDelete={() => void deleteBoards([one])} />
            ) : undefined
          }
        >
          {nothingPicked && (
            <PageOutline
              boards={visibleBoards.map((f) => ({ file: f, title: board.boards[f].title ?? f }))}
              versions={versions}
              onPickBoard={(f) => select([f])}
              onPickElement={(f, path) => pickElement(f, [path])}
            />
          )}
          {/* An element: its layer tree first, under its name (as Claude Design); a board: its own name and options first, its layers last */}
          {editFile && layersOf()}
          {!editFile && selectedShape && shapes[selectedShape] && (
            <ShapeOptions shape={shapes[selectedShape]} onPatch={(pt) => patchShape(selectedShape, pt, strings.history.shapeStyle)} onDelete={() => deleteShapes([selectedShape])} onFront={() => shapeZ(selectedShape, "front")} onBack={() => shapeZ(selectedShape, "back")} />
          )}
          {!editFile && selectedNote && board.notes[selectedNote] && (
            <NoteOptions
              note={board.notes[selectedNote]}
              onPatch={(pt) =>
                update((b) => {
                  const n: Note = { ...b.notes[selectedNote], ...pt };
                  for (const k of Object.keys(n) as (keyof Note)[]) if (n[k] === undefined) delete n[k];
                  return { ...b, notes: { ...b.notes, [selectedNote]: n } };
                }, strings.history.noteStyle)
              }
              onDelete={() => deleteNotes([selectedNote])}
            />
          )}
          {!editFile && one && board.boards[one] && (
            <BoardOptions
              file={one}
              item={board.boards[one]}
              pages={pages}
              isLaunch={board.launch?.view === "focused" && board.launch.file === one}
              onPatch={(patch) => patchBoard(one, patch)}
              onRename={() => void renameBoard(one)}
              onRenameFile={() => void renameFile(one)}
              onLaunch={(on) => update((b) => ({ ...b, launch: on ? { view: "focused", file: one } : { view: "canvas" } }), strings.history.launchScreen)}
            />
          )}
          {!editFile && checks}
          {!editFile && one && board.boards[one] && (
            <Collapsible id="guides" title={strings.sections.guides} count={(board.guides?.[one] ?? []).length}>
              <GuidesEditor
              guides={board.guides?.[one] ?? []}
              onChange={(g: LayoutGuide[], label) => update((b) => ({ ...b, guides: { ...(b.guides ?? {}), [one]: g } }), label)}
            />
            </Collapsible>
          )}

          {!editFile && selectedShapes.length > 1 && (
            <section className="pp-group">
              <h3 className="pp-group-h">{strings.shapes.selectedN(selectedShapes.length)}</h3>
              <div className="btn-row">
                <button className="icon-btn danger" aria-label={strings.shapes.deleteAll} title={strings.shapes.deleteAll} onClick={() => deleteShapes(selectedShapes)}><Icon name="trash" /></button>
              </div>
            </section>
          )}
          {!editFile && selectedNotes.length > 1 && (
            <section className="pp-group">
              <h3 className="pp-group-h">{strings.notes.selectedN(selectedNotes.length)}</h3>
              <div className="btn-row">
                <button className="icon-btn danger" aria-label={strings.notes.deleteAll} title={strings.notes.deleteAll} onClick={() => deleteNotes(selectedNotes)}><Icon name="trash" /></button>
              </div>
            </section>
          )}
          {!editFile && selected.length > 1 && (
            <section className="pp-group">
              <h3 className="pp-group-h">{strings.boardOptions.selectedN(selected.length)}</h3>
              <div className="btn-row">
                <button className="icon-btn" aria-label={strings.boardOptions.front} title={strings.boardOptions.frontTitleMod(mod)} onClick={() => reorder(selected, "front")}><Icon name="front" /></button>
                <button className="icon-btn" aria-label={strings.boardOptions.back} title={strings.boardOptions.backTitleMod(mod)} onClick={() => reorder(selected, "back")}><Icon name="back" /></button>
                <button className="icon-btn" aria-label={strings.boardOptions.goToSelected} title={strings.boardOptions.goToSelectedTitle} onClick={() => goTo(selected)}><Icon name="fit" /></button>
                <button className="icon-btn danger" aria-label={strings.boardOptions.delete} title={strings.boardOptions.deleteTitleKey} onClick={() => void deleteBoards(selected)}><Icon name="trash" /></button>
              </div>
            </section>
          )}
          {editFile && edit.state.selection && edit.state.selection.file === editFile && (() => {
            const sel = edit.state.selection;
            const el = frames.current.get(editFile)?.contentDocument ? elementAt(frames.current.get(editFile)!.contentDocument!, sel.path) : null;
            const attrs: Record<string, string> = {};
            if (el) for (const a of Array.from(el.attributes)) attrs[a.name] = a.value;
            const paths = edit.state.paths;
            return (
              <Properties
                tokens={tokens}
                bg={(() => {
                  let n: Element | null = el;
                  const w = el?.ownerDocument.defaultView;
                  for (; n && w; n = n.parentElement) {
                    const c = w.getComputedStyle(n).backgroundColor;
                    if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c;
                  }
                  return "rgb(255, 255, 255)";
                })()}
                onAlign={async (dir) => {
                  const d = frames.current.get(editFile)?.contentDocument;
                  const ops = d && alignOps(d, sel.path, sel.hash, dir);
                  if (!ops) return toast({ text: strings.toast.blockFlow });
                  await doEdit({ op: "batch", ops });
                }}
                onExport={async () => {
                  try {
                    const png = await api.blob("/api/screenshot", { file: editFile, path: sel.path, inline: true });
                    const href = URL.createObjectURL(png);
                    const a = document.createElement("a");
                    a.href = href;
                    a.download = `${pngName(editFile).replace(/\.png$/, "")}-${sel.tag}.png`;
                    document.body.append(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(href), 10000);
                  } catch (e) {
                    const err = e as Error & { status?: number };
                    if (pngFailure(err.status, err.message) === "browser") toast({ tone: "error", text: strings.toast.pngNeedsBrowser, code: "npx playwright install chromium", ms: 10000 });
                    else toast({ tone: "error", text: strings.toast.pngFailed(shortReason(err.message)) });
                  }
                }}
                onReplaceImage={sel.tag === "img" || /url\(/.test(sel.styles["background-image"] ?? "") ? () => replaceImage(sel.path, sel.tag === "img") : null}
                selection={sel}
                inline={el ? inlineStyles(el) : {}}
                attrs={attrs}
                canWrap={paths.length >= 2}
                vars={vars}
                onStyle={setElementStyle}
                onAttr={(name, value) => void doEdit({ op: "setAttr", path: sel.path, hash: sel.hash, name, value })}
                onWrap={async (display) => {
                  const ordered = [...paths].sort((a, b) => Number(a.split("/").pop()) - Number(b.split("/").pop()));
                  const hashes = await Promise.all(ordered.map((p) => hashOf(editFile, p)));
                  if (await doEdit({ op: "wrap", paths: ordered, hashes, display })) void edit.select([ordered[0]]);
                }}
              >
                {checks}
              </Properties>
            );
          })()}
          {!editFile && layersOf()}
        </Inspector>
          )}
        </aside>
      {!sheet && (
        <Dock
          tool={tool}
          setTool={setTool}
          phone={phone}
          foldShapes
          win={win}
          room={win.w} // a resting bar keeps its place: open panels fit around it
          hist={hist}
          histOpen={histOpen}
          caretRef={caretRef}
          onNewBoard={(e) => templateMenu(fromDock(e))}
          onToolsMenu={(e) => toolsMenu(fromDock(e))}
          onShapesMenu={(e) => shapesMenu(fromDock(e))}
          onInsertImage={() => setPicker(() => (a: Asset) => { setPicker(null); addImageShape(a); })}
          onUndo={() => void undoRedo("undo")}
          onRedo={() => void undoRedo("redo")}
          onHistory={() => (histOpen ? closeHist() : openHist())}
        />
      )}
      {playFile && (
        <Play
          board={board}
          file={playFile}
          onClose={() => setPlayFile(null)}
          onLocate={(f) => {
            setSelected([f]);
            goTo([f]);
          }}
        />
      )}
      {fullFile && board.boards[fullFile] && (
        <FullView board={board} file={fullFile} mode={fullMode} onMode={setFullMode} onClose={closeFull} onExport={() => void exportPng(fullFile)} />
      )}
      {focusFile && board.boards[focusFile] && (
        <FullView bare className="is-proto" board={board} file={focusFile} mode={fullMode} onMode={setFullMode} onClose={closeProto} reloadKey={protoKey} style={colOpen ? { right: COL_W } : undefined} onKey={(k) => (k === "Escape" ? closeProto() : stepProto(k === "ArrowLeft" ? -1 : 1))} />
      )}
      <AssetPicker open={!!picker} version={assetsVersion} onClose={() => setPicker(null)} onPick={(a) => picker?.(a)} onError={(m) => toast({ tone: "error", text: m })} />
      {clean && (
        <button className="icon-btn calm-handle" aria-label={strings.toolbar.showTools} title={strings.toolbar.showToolsTitle(mod)} onClick={toggleClean}>
          <Icon name="eye" size={16} />
        </button>
      )}
      <div className="sr-only" role="status" aria-live="polite">
        {announce}
      </div>
      <ContextMenu menu={menu} onClose={() => setMenu(null)} />
      {tagPop && !playFile && (() => {
        const t = tagOf(tagPop.file, tagPop.key);
        return t ? (
          <TagPopover
            file={tagPop.file}
            tag={t}
            me={me}
            now={act.now}
            conflict={tagPop.conflict}
            busy={tagPop.busy}
            onCompare={() => setTagCmp({ file: tagPop.file, step: t.steps[t.steps.length - 1], added: t.newBoard })}
            onUndo={(mode) => void undoTag(tagPop.file, t, mode)}
            onCancelConflict={() => setTagPop((p) => p && { ...p, conflict: null })}
            onClose={() => setTagPop(null)}
          />
        ) : null;
      })()}
      {useOpen && !playFile && (() => {
        const g = choiceGroup(board, useOpen.file);
        return g ? <UseConfirm file={useOpen.file} group={g} board={board} busy={useOpen.busy} onApply={() => void applyUse(useOpen.file)} onKeepAll={() => void keepAll(useOpen.file)} onClose={() => setUseOpen(null)} /> : null;
      })()}
      {tagCmp && board.boards[tagCmp.file] && (
        <Compare
          before={stepBefore(tagCmp.step)}
          notBefore={strings.compare.notBeforeChange}
          boards={[{ file: tagCmp.file, kind: tagCmp.added ? "added" : "changed", title: board.boards[tagCmp.file].title ?? tagCmp.file, w: board.boards[tagCmp.file].w, h: board.boards[tagCmp.file].h }]}
          onClose={() => setTagCmp(null)}
        />
      )}
      {histOpen && <HistoryMenu steps={act.data?.steps ?? []} me={me} now={act.now} anchor={caretRef.current?.getBoundingClientRect() ?? null} busy={histBusy} onGo={(s) => void goBack(s)} onClose={closeHist} guests={act.data?.guests} onUndoGuest={(g) => void undoGuest(g)} />}
      {draft && board.boards[draft.file] && (
        <CommentComposer
          at={{ x: draft.x, y: draft.y }}
          crumbs={draft.crumbs}
          host={req.host}
          onCancel={() => setDraft(null)}
          onSubmit={async (text, forAi) => {
            if (req.host && forAi) await api.post("/api/requests", { action: "create", file: draft.file, path: draft.path, text, author: me, attach: { kind: draft.path ? "element" : "board" } });
            else await api.post("/api/comments", { file: draft.file, path: draft.path, text, author: author || strings.app.defaultAuthor });
            setDraft(null);
          }}
        />
      )}
      {/* never twice: with the column open the thread shows there */}
      {popCmt && rest && comments.some((c) => c.id === popCmt.id) && (
        <PinCard at={{ x: popCmt.x, y: popCmt.y }} onClose={closePop}>
          <Inspector
            author={author || strings.app.defaultAuthor}
            onAuthor={() => {}}
            file={comments.find((c) => c.id === popCmt.id)!.file}
            selection={null}
            multi={0}
            error={null}
            comments={comments}
            focusComment={popCmt.id}
            threadOnly
            section="comments"
            host={req.host}
            reqActions={reqActions}
            onAskAI={(c) => askAi(() => markComment(c), () => sendCommentToChat(c))}
            onCommentMenu={commentMenu}
            nameOf={(f, p) => {
              const doc = frames.current.get(f)?.contentDocument;
              const el = doc ? elementAt(doc, p) : null;
              if (!el) return null;
              const { kind, label } = kindLabel(el);
              return label ? `${strings.inspector.kindName(kind)} “${label.slice(0, 24)}”` : strings.inspector.kindName(kind);
            }}
            onSelectPath={(p) => {
              const c = comments.find((x) => x.id === popCmt.id)!;
              closePop();
              pickElement(c.file, [p]);
            }}
          />
        </PinCard>
      )}
      <Dialog state={ask.state} onClose={ask.close} />
    </div>
    </>
  );
}

/** Element path after a move: index within the same parent; ancestor indexes after the cut position shift down by one */
export function movedPath(from: string, toParent: string, index: number) {
  const f = from.split("/").map(Number);
  const t = toParent === "" ? [] : toParent.split("/").map(Number);
  // If the target parent path passes under a later sibling of the cut element, decrement that step's index
  const depth = f.length - 1;
  if (t.length > depth && t.slice(0, depth).every((v, i) => v === f[i]) && t[depth] > f[depth]) t[depth]--;
  return [...t, index].join("/");
}

/** An outline over an element in board coordinates; px is one screen pixel at the current zoom */
function Box({ r, cls, px = 1 }: { r: { x: number; y: number; w: number; h: number }; cls: string; px?: number }) {
  return <div className={`box ${cls}`} style={{ left: r.x, top: r.y, width: r.w, height: r.h, ["--px" as string]: `${px}px` }} />;
}

/** Focus back on the canvas (after Play in place or a text edit) so the app's shortcuts get the keys again */
function focusCanvas() {
  const c = document.querySelector<HTMLElement>(".canvas");
  if (!c) return;
  c.tabIndex = -1;
  c.focus({ preventScroll: true });
}

/** − percent + fit, laid over the minimap's foot (no row of its own); the buttons take the pointer, the gaps between them let it
 * through to the map. The percent opens the same zoom menu as the top-right card's */
function ZoomRow(p: { zoom: number; onZoom: (k: number) => void; onPct: (e: React.MouseEvent<HTMLButtonElement>) => void; onFit: () => void; over?: boolean }) {
  return (
    <div className={`oc-zoom ${p.over ? "is-over" : ""}`}>
      <button className="icon-btn oc-ib" aria-label={strings.toolbar.zoomOut} title={strings.toolbar.zoomOutTitle(mod)} onClick={() => p.onZoom(1 / 2)}>
        <Icon name="minus" />
      </button>
      <button className="zoom" aria-haspopup="menu" aria-label={strings.toolbar.zoomMenu(Math.round(p.zoom * 100))} onClick={p.onPct}>
        {Math.round(p.zoom * 100)}%
      </button>
      <button className="icon-btn oc-ib" aria-label={strings.toolbar.zoomIn} title={strings.toolbar.zoomInTitle(mod)} onClick={() => p.onZoom(2)}>
        <Icon name="plus" />
      </button>
      <button className="icon-btn oc-ib oc-fit" aria-label={strings.toolbar.fitAll} title={strings.toolbar.fitAllTitle} onClick={p.onFit}>
        <Icon name="fit" />
      </button>
    </div>
  );
}

/** The zoom percent ⌄ in the top-right card, following the view on its own */
function ZoomButtonOf({ store, expanded, onOpen }: { store: ViewStore; expanded: boolean; onOpen: (e: React.MouseEvent<HTMLButtonElement>) => void }) {
  const pct = Math.round(useViewValue(store, (v) => v.zoom) * 100);
  return (
    <button className={`oc-zoom-btn ${expanded ? "on" : ""}`} aria-haspopup="menu" aria-expanded={expanded} aria-label={strings.toolbar.zoomMenu(pct)} onClick={onOpen}>
      <span className="zoom-pct">{pct}%</span>
      <Icon name="chevronDown" size={16} />
    </button>
  );
}

/** The hint in the context line when no element toolbar is there (decision a). On the first run it carries both first-run hints,
 * split by a hairline, as wide as the dock under it; where one line does not fit the window they stack (the slot grows upward) */
function CanvasHint({ win, first, onSize }: { win: { w: number; h: number }; first: boolean; onSize?: (h: number, w: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);
  const [dockW, setDockW] = useState(0);
  useLayoutEffect(() => setStacked(false), [win.w, first]);
  // Its height, for the cards that keep above the context line (0 once it is gone)
  useLayoutEffect(() => {
    if (ref.current) onSize?.(ref.current.offsetHeight, ref.current.offsetWidth);
  });
  useEffect(() => () => onSize?.(0, 0), []);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!first || !el) return;
    const w = document.querySelector<HTMLElement>(".oc-dock")?.offsetWidth ?? 0;
    if (w !== dockW) setDockW(w);
    if (!stacked && el.scrollWidth > win.w - 16) setStacked(true);
  });
  const left = useCentred(ref, win.w);
  const place = { left: left ?? undefined, visibility: left == null ? ("hidden" as const) : undefined };
  if (!first)
    return (
      <div ref={ref} className="canvas-hint" aria-hidden="true" style={place}>
        {strings.canvas.hint}
      </div>
    );
  const key = `${mod}J`;
  const [before, after] = strings.app.firstRunAi(mod).split(key);
  return (
    <div ref={ref} className={`canvas-hint oc-first ${stacked ? "is-stacked" : ""}`} role="status" style={{ ...place, minWidth: stacked ? undefined : dockW || undefined }}>
      <span className="oc-fr">
        <Icon name="select" />
        <span>{strings.app.firstRunEdit}</span>
      </span>
      <span className="oc-fr-sep" aria-hidden="true" />
      <span className="oc-fr">
        <Icon name="ai" />
        <span>
          {before}
          <kbd>{key}</kbd>
          {after}
        </span>
      </span>
    </div>
  );
}

/** The dock at the bottom centre: New board, the canvas tools, the shapes, Undo · History · Redo. Folds as the window narrows:
 * shapes (and Insert image) into one button at pane width (PANE_MAX, 1200 or less), the canvas tools into one below 480 (Shapes
 * stays), New board's label away below 480 */
function Dock(p: {
  tool: Tool;
  setTool: (t: Tool) => void;
  phone: boolean;
  foldShapes: boolean;
  win: { w: number; h: number };
  /** Narrow windows: where the open inspector begins (the dock keeps left of it) */
  room: number;
  hist: { canUndo: boolean; canRedo: boolean; undo: string[]; redo: string[] };
  histOpen: boolean;
  caretRef: React.RefObject<HTMLButtonElement | null>;
  onNewBoard: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onToolsMenu: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onShapesMenu: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onInsertImage: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onHistory: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const left = useCentred(ref, p.win.w, p.room);
  const tool = (t: (typeof TOOLS)[number], title: string) => (
    <button key={t.id} role="radio" aria-checked={p.tool === t.id} aria-label={strings.toolbar.tool(t.label, t.key)} title={title} className={`icon-btn tool ${p.tool === t.id ? "on" : ""}`} onClick={() => p.setTool(t.id)}>
      <Icon name={t.icon} />
    </button>
  );
  const canvasTool = TOOLS.slice(0, 5).find((t) => t.id === p.tool);
  const shapeTool = TOOLS.slice(5).find((t) => t.id === p.tool);
  return (
    <div ref={ref} className="oc-dock" role="toolbar" aria-label={strings.toolbar.aria} style={{ left: left ?? undefined, visibility: left == null ? "hidden" : undefined }}>
      <button className="new-board" aria-haspopup="menu" aria-label={p.phone ? strings.toolbar.newBoard : undefined} title={strings.toolbar.newBoardTitle} onClick={p.onNewBoard}>
        <Icon name="plus" />
        {!p.phone && <span>{strings.toolbar.newBoard}</span>}
        <Icon name="chevronDown" size={16} className="s" />
      </button>
      <span className="oc-sep" aria-hidden="true" />
      {p.phone ? (
        <button className={`icon-btn tool oc-fold ${canvasTool ? "on" : ""}`} aria-label={strings.toolbar.canvasTools} aria-haspopup="menu" title={strings.toolbar.canvasTools} onClick={p.onToolsMenu}>
          <Icon name={canvasTool?.icon ?? "select"} />
          <Icon name="chevronDown" size={16} className="s" />
        </button>
      ) : (
        <div className="oc-group" role="radiogroup" aria-label={strings.toolbar.canvasTools}>
          {TOOLS.slice(0, 2).map((t) => tool(t, strings.toolbar.tool(t.hint, t.key)))}
          <span className="oc-sep" aria-hidden="true" />
          {TOOLS.slice(2, 5).map((t) => tool(t, strings.toolbar.tool(t.hint, t.key)))}
        </div>
      )}
      <span className="oc-sep" aria-hidden="true" />
      {p.foldShapes ? (
        <button className={`icon-btn tool oc-fold ${shapeTool ? "on" : ""}`} aria-label={strings.toolbar.shapes} aria-haspopup="menu" title={strings.toolbar.shapes} onClick={p.onShapesMenu}>
          <Icon name={shapeTool?.icon ?? "rect"} />
          <Icon name="chevronDown" size={16} className="s" />
        </button>
      ) : (
        <div className="oc-group" role="radiogroup" aria-label={strings.toolbar.shapes}>
          {TOOLS.slice(5).map((t) => tool(t, strings.toolbar.shapeToolTitle(t.hint, t.key)))}
          <button className="icon-btn" aria-label={strings.toolbar.insertImage} title={strings.toolbar.insertImageTitle} onClick={p.onInsertImage}>
            <Icon name="image" />
          </button>
        </div>
      )}
      <span className="oc-sep" aria-hidden="true" />
      <div className="oc-group undo-split">
        <button className="icon-btn" aria-label={strings.toolbar.undo} title={strings.toolbar.undoTitle(p.hist.undo.length ? strings.activity.stepName(p.hist.undo[p.hist.undo.length - 1]) : undefined, mod)} disabled={!p.hist.canUndo} onClick={p.onUndo}>
          <Icon name="undo" />
        </button>
        <button ref={p.caretRef} className={`icon-btn caret-btn ${p.histOpen ? "on" : ""}`} aria-label={strings.activity.historyButton} aria-haspopup="menu" aria-expanded={p.histOpen} title={strings.activity.historyButton} onClick={p.onHistory}>
          <Icon name="chevronDown" size={16} />
        </button>
        <button className="icon-btn" aria-label={strings.toolbar.redo} title={strings.toolbar.redoTitle(p.hist.redo.length ? strings.activity.stepName(p.hist.redo[p.hist.redo.length - 1]) : undefined, mod)} disabled={!p.hist.canRedo} onClick={p.onRedo}>
          <Icon name="redo" />
        </button>
      </div>
    </div>
  );
}

/** The zoom row, following the view on its own */
function ZoomRowOf({ store, ...p }: { store: ViewStore } & Omit<Parameters<typeof ZoomRow>[0], "zoom">) {
  return <ZoomRow {...p} zoom={useViewValue(store, (v) => v.zoom)} />;
}

function ShapeDrawerOf({ store, ...p }: { store: ViewStore } & Omit<Parameters<typeof ShapeDrawer>[0], "view">) {
  return <ShapeDrawer {...p} view={useView(store)} />;
}

/** Elements drawn on boards (tags, Use buttons), kept while their signature is the same: a memoised board then skips rendering */
function useNodeCache() {
  const cache = useRef(new Map<string, { sig: string; node: React.ReactNode }>());
  return useCallback((key: string, sig: string, make: () => React.ReactNode) => {
    const hit = cache.current.get(key);
    if (hit && hit.sig === sig) return hit.node;
    const node = make();
    cache.current.set(key, { sig, node });
    return node;
  }, []);
}

/** A board read again from the server keeps the objects of the boards, notes and shapes that did not change (all of it when nothing
 * did), so memoised boards skip rendering after a save or another client's edit */
export function keepUnchanged(prev: Board | null, next: Board): Board {
  if (!prev) return next;
  if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
  const same = <T,>(a: Record<string, T> | undefined, b: Record<string, T> | undefined) => {
    if (!a || !b) return b;
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(b)) out[k] = a[k] !== undefined && JSON.stringify(a[k]) === JSON.stringify(v) ? a[k] : v;
    return out;
  };
  return { ...next, boards: same(prev.boards, next.boards)!, notes: same(prev.notes, next.notes)!, shapes: same(prev.shapes, next.shapes) };
}
