// easel.d-t-it.com
// 1. Hero: a staged scene on the demo's real boards (examples/demo), a pure function of time t, so it can pause, jump to a step
//    and loop cleanly. Within the first five seconds the three agents are writing and you have pointed at the bar.
// 2. The 19 Nov 2026 run, replayed by scroll from its log (#run-data, written by site/build.mjs from site/run/run.json).
// 3. Point: click an element on a real board. 4. One line in the file. 5. Beside the app. 6. Install lines from README.md.

const RM = matchMedia("(prefers-reduced-motion: reduce)");
const NARROW = matchMedia("(max-width: 720px)");
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2); // in-out cubic: camera, pointer
const out = (p) => 1 - Math.pow(1 - p, 3); // out cubic: things arriving
const prog = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, p) => a + (b - a) * p;
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ICON_DONE = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_ACT = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10v6H7l-3 2.5v-2.5H3z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`;

/** Calls fn once el comes within a viewport of the screen */
function whenNear(target, fn, margin = "100% 0px") {
  const io = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) {
      io.disconnect();
      fn();
    }
  }, { rootMargin: margin });
  io.observe(target);
}

/* ============================================================================================================================
   1. HERO
   ========================================================================================================================== */
const T = 16.5; // loop length (s)
const STEPS = [
  { at: 0, t: "Three agents start" },
  { at: 1.9, t: "You point" },
  { at: 4.0, t: "One writer per board" },
  { at: 6.3, t: "Notes on the board" },
  { at: 7.9, t: "One agent fixes it" },
];
const STILL_T = 9.45; // the composed still for reduced motion: your note answered, Cursor's note on the Ticket, Codex's fork beside it

// The boards (world px, as on Easel's canvas: 390×844 phones 80 apart). Fork name and title as server/forks.mjs makes them.
const BOARDS = {
  home: { file: "home.html", title: "My cut", x: 0, src: "demo/screens/home.html", born: 0.15, write: [0.3, 2.3] },
  empty: { file: "empty-day.html", title: "Empty day", x: 470, src: "demo/screens/empty-day.html", born: 0.3, write: [0.5, 3.0] },
  ticket: { file: "ticket.html", title: "Ticket", x: 940, src: "demo/screens/ticket.html", born: -1, rewrite: [0.6, 5.6] },
  fork: { file: "ticket-codex.html", title: "Ticket · Codex", x: 1410, src: "demo/screens/ticket.html", born: 4.1, rewrite: [4.4, 7.8], cancelled: true },
};
// Who is on which board, when (Easel's labels: "X is editing…", "X · done 14:02", "You · editing", activity "X · now · 1 change")
const TAGS = {
  home: [
    [0.15, 2.9, "edit", "Claude Code"],
    [2.9, 3.35, "done", "Claude Code", "14:02"],
    [3.35, 7.9, "you"],
    [7.9, 9.3, "edit", "Claude Code"],
    [9.3, 99, "act", "Claude Code", "now · 1 change"],
  ],
  empty: [[0.3, 3.6, "edit", "Codex"], [3.6, 99, "done", "Codex", "14:02"]],
  ticket: [[0.6, 6.2, "edit", "Cursor"], [6.2, 99, "done", "Cursor", "14:03"]],
  fork: [[4.1, 8.4, "edit", "Codex"], [8.4, 99, "done", "Codex", "14:03"]],
};
// Camera: world rectangles to frame, held from..to, eased between
const R3 = [-24, -10, 1374, 864];
const R4 = [-24, -10, 1858, 864];
const CAM_WIDE = [[0, 3.4, R3], [4.1, 99, R4]]; // used only when four boards would be much smaller than three
const CAM_NARROW = [
  [0, 1.6, [-12, -10, 1344, 864]],
  [2.4, 10.8, [-30, -10, 450, 1180]], // My cut, with the bottom of the stage left for the note sheet
  [11.6, 14.6, [900, -10, 930, 864]], // Ticket and Codex's fork
  [15.4, 99, [-12, -10, 1344, 864]],
];
const NOTE = "Ink, not red. Red is only for the next film.";
const REPLY = "Done. The bar uses Ink now; nothing else on My cut changed.";
const CURSOR_NOTE = "Ticket is polished. Codex's cancelled state is in its fork beside it; keep the one you need.";
const FORK_CAP = "Forked 14:02 — Codex started while Cursor was editing";

const stage = document.getElementById("stage");
const world = document.getElementById("world");
const overlay = document.getElementById("overlay");
const playBtn = document.getElementById("play");
const stepsEl = document.getElementById("steps");
const heroEl = document.querySelector(".hero");

const hero = { t: 0, playing: !RM.matches, still: RM.matches, W: 0, H: 0, ready: 0, visible: true, last: 0, raf: 0, user: false };

// Codex's fork: the Ticket's cancelled state, written with the board's own classes and tokens. Each change shows once Codex's pass
// reaches the block that holds it.
const FORK_CSS = `.cx-n{display:none}.cx .cx-o{display:none}.cx .cx-n{display:inline}
.qr-panel{position:relative}.qr-panel .stamp{position:absolute;left:16px;top:0;width:264px;height:264px;flex-direction:column;justify-content:center;gap:16px;padding:0 24px;background:var(--field);color:var(--ink)}
.cx .cx-n.stamp{display:flex}.stamp .display{font-size:52px}.stamp .mono{color:var(--muted)}
.qr-panel.cx .qr{opacity:.25}.qr-panel.cx .qr-side{opacity:.4}`;
function cancelTicket(doc, b) {
  const st = doc.createElement("style");
  st.textContent = FORK_CSS;
  doc.head.append(st);
  const swap = (e, now) => {
    if (!e) return;
    e.innerHTML = `<span class="cx-o">${esc(e.textContent)}</span><span class="cx-n">${esc(now)}</span>`;
    return e;
  };
  const head = doc.querySelector(".ticket-title > .mono");
  swap(head, "Cancelled · Sat 06.03 · 19:30");
  const scan = doc.querySelectorAll(".scan > span");
  swap(scan[0], "Screening cancelled");
  swap(scan[1], "Rebook from Film");
  const qr = doc.querySelector(".qr-panel");
  qr?.append(Object.assign(doc.createElement("div"), { className: "cx-n stamp", innerHTML: `<span class="display">Cancelled</span><span class="mono">This code no longer scans</span>` }));
  b.changed = new Set([head, doc.querySelector(".scan"), qr].filter(Boolean));
}

// --- boards: frames + iframes + label overlays
for (const [k, b] of Object.entries(BOARDS)) {
  const d = el("div", "bd");
  d.style.left = b.x + "px";
  const f = el("iframe");
  f.src = b.src;
  f.title = b.title;
  f.tabIndex = -1;
  f.setAttribute("scrolling", "no");
  f.setAttribute("aria-hidden", "true");
  d.append(f);
  world.append(d);
  Object.assign(b, { key: k, el: d, frame: f, blocks: [], state: {}, changed: new Set() });
  f.addEventListener("load", async () => {
    const doc = f.contentDocument;
    if (!doc?.querySelector("main")) return;
    // blocks in reading order: the screen's children, with rows of a list (days, facts, film rows) one by one
    for (const c of doc.querySelector("main").children) {
      if (c.children.length >= 3 && /^(SECTION|NAV|DIV|HEADER|FOOTER)$/.test(c.tagName) && !c.classList.contains("status")) b.blocks.push(...c.children);
      else b.blocks.push(c);
    }
    if (b.cancelled) cancelTicket(doc, b);
    b.cxBlocks = b.blocks.map((x) => [...b.changed].some((c) => c === x || x.contains(c) || c.contains(x)));
    for (const x of b.blocks) x.style.willChange = "opacity, transform";
    splice(doc);
    await doc.fonts?.ready;
    b.loaded = true;
    hero.ready++;
    measure();
    if (hero.ready >= 4) stage.classList.add("ready");
    render(true);
    schedule();
  });
  const lab = el("div", "lab");
  lab.innerHTML = `<div class="tags"></div><div class="lab-row"><span class="lab-title">${esc(b.title)}</span><span class="lab-file">${esc(b.file)}</span></div>`;
  overlay.append(lab);
  b.lab = lab;
  b.tagsEl = lab.querySelector(".tags");
  b.row = lab.querySelector(".lab-row");
  if (k === "ticket" || k === "fork") {
    const u = el("span", "lab-use", `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Use this one`);
    b.row.append(u);
    b.use = u;
  }
}
// fork arrow and its caption (Easel: dashed arrow from the original, one caption under the block of forks)
const forkArrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
forkArrow.setAttribute("class", "fork-arrow");
forkArrow.setAttribute("height", "16");
forkArrow.innerHTML = `<path d=""/><path class="head" d=""/>`;
overlay.append(forkArrow);
const forkCap = el("div", "fork-cap", FORK_CAP);
overlay.append(forkCap);
// comments: Cursor's on Ticket, yours on My cut (with Claude Code's reply)
const pinT = el("div", "pin", "1");
const pinH = el("div", "pin you", "1");
const bubT = el("div", "bubble", `<b>Cursor</b><p>${esc(CURSOR_NOTE)}</p>`);
const bubH = el("div", "bubble");
// you: hover and selection outlines, element toolbar, comment composer, pointer
const hov = el("div", "sel hover");
const sel = el("div", "sel", "<i></i><i></i><i></i><i></i>");
const etb = el("div", "etb", `<span>Text</span><span><span class="sw"></span></span><span>Radius</span><span>Spacing</span><span class="sep"></span><span>Ask AI</span><span class="cbtn">Comment</span>`);
const comp = el("div", "composer", `<div class="c-what">Comment on <b>Link · SHOW TICKET</b></div><div class="c-text"><span class="typed"></span><span class="caret"></span></div><div class="c-foot"><span class="c-post">Post</span></div>`);
const ptr = el("div", "ptr", `<svg viewBox="0 0 22 22" width="22" height="22"><path d="M4 2.5v15.2l4.1-3.9 2.7 6 2.6-1.2-2.7-5.9 5.7-.3z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>`);
const rip = el("div", "ripple");
const touch = el("div", "touch");
for (const x of [pinT, pinH, hov, sel, etb, bubT, bubH, comp, ptr, rip, touch]) overlay.append(x);
const typed = comp.querySelector(".typed");
const cbtn = etb.querySelector(".cbtn");
const cpost = comp.querySelector(".c-post");

// steps dock
STEPS.forEach((s, i) => {
  const li = el("li");
  const b = el("button", "step", `<span class="n" aria-hidden="true">${i + 1}</span><span class="t">${esc(s.t)}</span><span class="bar" aria-hidden="true"><i></i></span>`);
  b.type = "button";
  b.setAttribute("aria-label", `Step ${i + 1}: ${s.t}`);
  b.addEventListener("click", () => jump(i));
  li.append(b);
  stepsEl.append(li);
  s.btn = b;
  s.fill = b.querySelector(".bar i");
});

const narrow = () => NARROW.matches;
let rects = {}; // element rectangles inside boards (board px)
function measure() {
  const r = stage.getBoundingClientRect();
  hero.W = r.width;
  hero.H = r.height;
  const rect = (b, q) => {
    const e = b.frame.contentDocument?.querySelector(q);
    if (!e) return null;
    const x = e.getBoundingClientRect();
    return { x: b.x + x.left, y: x.top, w: x.width, h: x.height };
  };
  if (BOARDS.home.loaded) rects.bar = rect(BOARDS.home, ".ticket-bar");
  if (BOARDS.ticket.loaded) rects.qr = rect(BOARDS.ticket, ".qr-panel");
}

const frameOf = (r) => {
  const n = narrow();
  const top = n ? 64 : 70, bottom = n ? 20 : 40, side = n ? 12 : 32;
  const s = Math.min((hero.W - side * 2) / r[2], (hero.H - top - bottom) / r[3], 0.95);
  const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2;
  return { s, tx: hero.W / 2 - cx * s, ty: top + (hero.H - top - bottom) / 2 - cy * s };
};
// camera at time t → {s, tx, ty}
function camera(t) {
  if (hero.still) return frameOf(narrow() ? CAM_NARROW[0][2] : R4);
  if (!narrow() && frameOf(R4).s >= frameOf(R3).s * 0.9) return frameOf(R4); // four boards fit as large as three: hold still
  const keys = narrow() ? CAM_NARROW : CAM_WIDE;
  let r = keys[keys.length - 1][2];
  for (let i = 0; i < keys.length; i++) {
    const [a, b, rr] = keys[i];
    if (t <= b) {
      if (t >= a || i === 0) r = rr;
      else {
        const pr = keys[i - 1];
        const p = ease(prog(t, pr[1], a));
        r = pr[2].map((v, j) => lerp(v, rr[j], p));
      }
      break;
    }
  }
  return frameOf(r);
}

function tagsAt(k, t) {
  const n = narrow();
  return TAGS[k].filter(([a, b]) => t >= a && t < b).map(([, , kind, who, extra]) => {
    if (kind === "you") return { kind, text: n ? "You" : "You · editing" };
    if (kind === "edit") return { kind, text: n ? who : `${who} is editing…` };
    if (kind === "done") return { kind, text: n ? who : `${who} · done ${extra}` };
    return { kind, text: n ? who : `${who} · ${extra}` };
  });
}

const show = (e, on) => {
  if (e._on !== on) {
    e._on = on;
    e.style.display = on ? "" : "none";
  }
};
const place = (e, x, y) => {
  e.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
};

function render(force = false) {
  if (!hero.W) return;
  const t = hero.still ? STILL_T : hero.t;
  const n = narrow();
  const { s, tx, ty } = camera(t);
  world.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s.toFixed(4)})`;
  const X = (x) => tx + x * s, Y = (y) => ty + y * s;
  // loop seam: fade out at the end, in at the start
  const fade = hero.still ? 1 : Math.min(out(prog(t, 0, 0.3)), 1 - prog(t, T - 0.7, T - 0.2));
  if (Math.abs((hero.fade ?? -1) - fade) > 0.004 || force) {
    hero.fade = fade;
    world.style.opacity = overlay.style.opacity = fade.toFixed(3);
  }

  // boards
  for (const [k, b] of Object.entries(BOARDS)) {
    const born = b.born < 0 || hero.still ? 1 : out(prog(t, b.born, b.born + 0.3));
    const op = born.toFixed(3);
    if (b.state.op !== op) {
      b.state.op = op;
      b.el.style.opacity = op;
      b.el.style.transform = `scale(${(0.97 + 0.03 * born).toFixed(4)})`;
      b.lab.style.opacity = op;
    }
    if (b.loaded) writeBlocks(b, t);
    // label
    const bw = 390 * s;
    place(b.lab, X(b.x), Y(0));
    b.lab.style.transform += " translateY(-100%)";
    const w = Math.round(bw) + "px";
    if (b.lab.style.width !== w) b.lab.style.width = w;
    // tags may run into the gap to the next board, so a name is never cut on a phone
    const tw = Math.round(bw + 80 * s - 6) + "px";
    if (b.tagsEl.style.width !== tw) b.tagsEl.style.width = tw;
    const tiny = bw < 170;
    if (b.state.tiny !== tiny) {
      b.state.tiny = tiny;
      b.row.querySelector(".lab-file").style.display = tiny ? "none" : "";
      if (b.use) b.use.style.display = tiny ? "none" : "";
    }
    const list = tagsAt(k, t);
    const key = list.map((x) => x.kind + x.text).join("|");
    if (b.state.tags !== key) {
      const before = new Set((b.state.tags ?? "").split("|"));
      b.state.tags = key;
      b.tagsEl.replaceChildren(
        ...list.map((x) => {
          const g = el("span", `tag ${x.kind === "done" ? "done" : x.kind === "you" ? "you" : x.kind === "act" ? "act" : ""}`);
          g.innerHTML = (x.kind === "edit" ? `<span class="spin"></span>` : x.kind === "done" ? ICON_DONE : x.kind === "act" ? ICON_ACT : "") + `<span>${esc(x.text)}</span>`;
          if (!before.has(x.kind + x.text) && !hero.still && !force) g.classList.add("in");
          return g;
        }),
      );
      b.tagsEl.style.display = list.length ? "" : "none";
    }
    if (b.use) {
      b.use.style.visibility = t >= 4.1 ? "" : "hidden";
      b.use.classList.toggle("ready", t >= 8.4 && !hero.still);
    }
  }

  // fork arrow + caption
  const fp = hero.still ? 1 : out(prog(t, 4.2, 4.6));
  show(forkArrow, fp > 0);
  show(forkCap, fp > 0);
  if (fp > 0) {
    const x1 = X(940 + 390) + 6, x2 = X(1410) - 6, y = Y(70);
    forkArrow.setAttribute("width", Math.max(1, Math.round(x2 - x1)));
    forkArrow.style.transform = `translate(${Math.round(x1)}px, ${Math.round(y - 8)}px)`;
    const len = Math.max(0, (x2 - x1) * fp);
    forkArrow.firstChild.setAttribute("d", `M0 8 H${len.toFixed(1)}`);
    forkArrow.lastChild.setAttribute("d", fp > 0.95 ? `M${(len - 6).toFixed(1)} 3 L${len.toFixed(1)} 8 L${(len - 6).toFixed(1)} 13` : "");
    forkArrow.style.opacity = fp;
    forkCap.style.opacity = fp;
    const cap = n ? "Forked 14:02" : FORK_CAP;
    if (forkCap.textContent !== cap || !forkCap._w) {
      forkCap.textContent = cap;
      forkCap._w = forkCap.offsetWidth;
    }
    // under the fork, held inside the stage: it ends at the fork's right edge when it would run past the stage
    place(forkCap, Math.max(8, Math.min(X(1410), hero.W - 12 - forkCap._w, X(1800) - forkCap._w)), Y(844) + 10);
  }

  // Cursor's comment on the Ticket: beside it on a wide stage, as a sheet when a phone's camera is on the Ticket
  const pt = rects.qr && t >= 6.4;
  show(pinT, !!pt);
  if (pt) {
    const pp = hero.still ? 1 : out(prog(t, 6.4, 6.7));
    place(pinT, X(rects.qr.x + rects.qr.w - 8), Y(rects.qr.y + 8) - 6 * (1 - pp));
    pinT.style.opacity = pp;
  }
  const [b0, b1] = n ? [11.8, 14.4] : [6.45, 9.6];
  const bt = pt && t >= b0 && t < b1 && !(n && hero.still);
  show(bubT, !!bt);
  if (bt) {
    const bp = hero.still ? 1 : Math.min(out(prog(t, b0, b0 + 0.3)), 1 - prog(t, b1 - 0.3, b1));
    bubT.style.opacity = bp;
    bubT.classList.toggle("sheet", n);
    if (n) bubT.style.transform = `translateY(${(1 - bp) * 6}px)`;
    // over the Ticket it polished, under its pin, so Codex's fork beside it stays in view
    else place(bubT, Math.max(12, X(940 + 390) - 264 - 8), Y(rects.qr.y + 8) + 10 + (1 - bp) * 6);
  }

  // You: pointer, hover, selection, toolbar, composer
  const bar = rects.bar;
  if (bar) {
    const bx = X(bar.x), by = Y(bar.y), bw = bar.w * s, bh = bar.h * s;
    const hv = !hero.still && t >= 2.9 && t < 3.35;
    show(hov, hv);
    if (hv) {
      place(hov, bx, by);
      hov.style.width = bw + "px";
      hov.style.height = bh + "px";
    }
    const sv = t >= 3.35 && t < 9.9;
    show(sel, sv);
    if (sv) {
      place(sel, bx - 1, by - 1);
      sel.style.width = bw + 2 + "px";
      sel.style.height = bh + 2 + "px";
      sel.style.opacity = hero.still ? 1 : 1 - prog(t, 9.6, 9.9);
    }
    // toolbar (wide only)
    const tv = !n && t >= 3.5 && t < 7.3 && !hero.still;
    show(etb, tv);
    if (tv) {
      const tp = out(prog(t, 3.5, 3.7));
      place(etb, clamp(bx, 12, hero.W - 420), by + bh + 10 + (1 - tp) * 4);
      etb.style.opacity = tp * (1 - prog(t, 7.1, 7.3));
      cbtn.classList.toggle("on", t >= 4.35);
    }
    // composer → then the comment bubble in the same place
    const cx = n ? 0 : clamp(bx - 8, 12, hero.W - 296), cy = n ? 0 : by - 16; // above the selection, bottom edge 16px over it
    const cv = !hero.still && t >= 4.45 && t < 7.35;
    show(comp, cv);
    if (cv) {
      const cp = out(prog(t, 4.45, 4.65));
      comp.classList.toggle("sheet", n);
      if (n) comp.style.transform = `translateY(${(1 - cp) * 8}px)`;
      else {
        place(comp, cx, cy + (1 - cp) * 6);
        comp.style.transform += " translateY(-100%)";
      }
      comp.style.opacity = cp;
      const chars = Math.round(NOTE.length * prog(t, 4.6, 6.8));
      if (typed._n !== chars) {
        typed._n = chars;
        typed.textContent = NOTE.slice(0, chars);
      }
      cpost.classList.toggle("on", t >= 7.2);
    }
    const [h1, h2] = n ? [7.35, 10.8] : [7.35, 15.4];
    const hb = t >= h1 && t < h2;
    show(bubH, hb);
    show(pinH, t >= 7.35);
    if (t >= 7.35) place(pinH, bx + bw - 6, by + 4);
    if (hb) {
      const hp = hero.still ? 1 : Math.min(out(prog(t, h1, h1 + 0.2)), 1 - prog(t, h2 - 0.4, h2));
      bubH.style.opacity = hp;
      bubH.classList.toggle("sheet", n);
      if (n) bubH.style.transform = "";
      else {
        place(bubH, cx, cy);
        bubH.style.transform += " translateY(-100%)";
      }
      const st = t < 7.9 ? 0 : t < 9.3 ? 1 : 2;
      if (bubH._st !== st) {
        bubH._st = st;
        bubH.innerHTML = `<b>You</b><p>${esc(NOTE)}</p>` + (st === 1 ? `<b>Claude Code</b><p class="typing">Reading your note…</p>` : st === 2 ? `<b>Claude Code</b><p>${esc(REPLY)}</p>` : "");
      }
    }
    // the fix: the bar goes from Safelight to Ink, nothing else changes
    const fx = ease(prog(t, 8.6, 9.1));
    if (BOARDS.home.state.fx !== fx) {
      BOARDS.home.state.fx = fx;
      const e = BOARDS.home.frame.contentDocument?.querySelector(".ticket-bar");
      if (e) e.style.background = fx === 0 ? "" : `color-mix(in srgb, #ffffff ${Math.round(fx * 100)}%, #ff3d14)`;
    }
    // pointer path (stage px): in from the lower right → the bar → Comment → Post → out
    const pv = !hero.still && !n && t >= 1.9 && t < 8.0;
    show(ptr, pv);
    show(rip, false);
    show(touch, false);
    if (pv) {
      const start = { x: hero.W - 120, y: hero.H - 40 };
      const onBar = { x: bx + bw * 0.62, y: by + bh * 0.55 };
      const sr = stage.getBoundingClientRect();
      const cr = tv ? cbtn.getBoundingClientRect() : null;
      const onC = cr ? { x: cr.left - sr.left + cr.width / 2, y: cr.top - sr.top + cr.height / 2 } : (hero._c ?? { x: bx + 330, y: by + bh + 30 });
      if (cr) hero._c = onC;
      const pr = cv ? cpost.getBoundingClientRect() : null;
      const onPost = pr ? { x: pr.left - sr.left + pr.width / 2, y: pr.top - sr.top + pr.height / 2 } : (hero._post ?? { x: cx + 252, y: cy - 24 });
      if (pr) hero._post = onPost;
      const end = { x: hero.W - 60, y: hero.H - 30 };
      const seg = [[1.9, 2.9, start, onBar], [3.8, 4.3, onBar, onC], [6.8, 7.2, onC, onPost], [7.4, 8.0, onPost, end]];
      let p = start;
      for (const [a, b, f, g] of seg) if (t >= a) p = t <= b ? { x: lerp(f.x, g.x, ease(prog(t, a, b))), y: lerp(f.y, g.y, ease(prog(t, a, b))) } : g;
      place(ptr, p.x - 3, p.y - 2);
      ptr.style.opacity = Math.min(prog(t, 1.9, 2.2), 1 - prog(t, 7.7, 8.0));
      for (const c of [3.3, 4.35, 7.25]) {
        if (t >= c && t < c + 0.45) {
          show(rip, true);
          const q = prog(t, c, c + 0.45);
          place(rip, p.x, p.y);
          rip.style.opacity = 1 - q;
          rip.style.scale = 0.5 + q * 0.7;
        }
      }
    }
    if (n && !hero.still) {
      for (const c of [3.3, 7.25]) {
        if (t >= c - 0.15 && t < c + 0.4) {
          show(touch, true);
          const q = prog(t, c - 0.15, c + 0.4);
          if (c < 5) place(touch, bx + bw * 0.6, by + bh / 2);
          else {
            const r = cpost.getBoundingClientRect(), sr = stage.getBoundingClientRect();
            place(touch, r.left - sr.left + r.width / 2, r.top - sr.top + r.height / 2);
          }
          touch.style.opacity = Math.sin(q * Math.PI);
        }
      }
    }
  }

  // dock
  let cur = 0;
  STEPS.forEach((st, i) => {
    if (t >= st.at) cur = i;
  });
  STEPS.forEach((st, i) => {
    const on = i === cur;
    if (st._on !== on) {
      st._on = on;
      st.btn.classList.toggle("on", on);
      if (on) st.btn.setAttribute("aria-current", "step");
      else st.btn.removeAttribute("aria-current");
    }
    if (on) {
      const end = STEPS[i + 1]?.at ?? T;
      st.fill.style.transform = `scaleX(${hero.still ? 1 : prog(t, st.at, end).toFixed(3)})`;
    }
  });
}

// Blocks inside a board, by time: an agent writing a new board fills it in bursts; one rewriting a board passes over its blocks
function writeBlocks(b, t) {
  const N = b.blocks.length;
  b.blocks.forEach((e, i) => {
    let o = 1, y = 0, cx = false;
    if (hero.still) cx = b.cxBlocks[i];
    else if (b.write) {
      const [a, z] = b.write;
      const burst = Math.floor((i / N) * 3); // three writes
      const at = a + (burst / 2) * (z - a) + (i - Math.ceil((burst * N) / 3)) * 0.05;
      const p = out(prog(t, at, at + 0.32));
      o = p;
      y = (1 - p) * 10;
    } else if (b.rewrite && b.born < t) {
      const [a, z] = b.rewrite;
      const at = a + (i / N) * (z - a);
      const q = prog(t, at, at + 0.55);
      const dip = q > 0 && q < 1 ? Math.sin(q * Math.PI) : 0;
      o = 1 - dip * 0.7;
      y = dip * 4;
      cx = b.cxBlocks[i] && t >= at + 0.27;
    }
    const k = o.toFixed(3) + "/" + y.toFixed(1) + (cx ? "x" : "");
    if (e._k !== k) {
      e._k = k;
      e.style.opacity = o;
      e.style.transform = y ? `translateY(${y}px)` : "";
      if (b.cxBlocks[i]) e.classList.toggle("cx", cx);
    }
  });
}

// The splice (an SVG filter that cuts the boards' display type at the waist) drew the same in Chromium, WebKit and Firefox when
// checked with Playwright on 29 Nov 2026. An engine that cannot filter HTML with SVG gets the plain, uncut type instead.
function splice(doc) {
  const e = doc.querySelector(".splice");
  if (!e || CSS.supports("filter", "url(#splice)")) return;
  doc.head.append(Object.assign(doc.createElement("style"), { textContent: ".splice{filter:none}" }));
}

function setPlaying(on) {
  hero.playing = on;
  heroEl.classList.toggle("paused", !on && !hero.still);
  playBtn.setAttribute("aria-label", hero.still ? "Play the scene" : on ? "Pause the scene" : "Play the scene");
  schedule();
}
function leaveStill() {
  if (!hero.still) return;
  hero.still = false;
  heroEl.classList.remove("still");
  for (const b of Object.values(BOARDS)) b.state = {};
}
function jump(i) {
  leaveStill();
  hero.user = true;
  hero.t = STEPS[i].at + 0.02;
  setPlaying(true);
  render(true);
}
playBtn.addEventListener("click", () => {
  hero.user = true;
  if (hero.still) {
    leaveStill();
    hero.t = 0;
    setPlaying(true);
    render(true);
    return;
  }
  setPlaying(!hero.playing);
});
if (hero.still) {
  heroEl.classList.add("still");
  setPlaying(false);
}
RM.addEventListener("change", () => {
  hero.still = RM.matches;
  heroEl.classList.toggle("still", hero.still);
  for (const b of Object.values(BOARDS)) b.state = {};
  setPlaying(!hero.still);
  render(true);
});
new ResizeObserver(() => {
  measure();
  render(true);
}).observe(stage);
NARROW.addEventListener("change", () => {
  for (const b of Object.values(BOARDS)) b.state = {};
  render(true);
});
new IntersectionObserver(([e]) => {
  hero.visible = e.isIntersecting;
  schedule();
}).observe(stage);
document.addEventListener("visibilitychange", schedule);

// The clock only runs while the scene plays, shows and the tab is in front
function schedule() {
  const run = hero.playing && hero.visible && !document.hidden && hero.ready >= 4;
  if (run && !hero.raf) {
    hero.last = 0;
    hero.raf = requestAnimationFrame(frame);
  } else if (!run && hero.raf) {
    cancelAnimationFrame(hero.raf);
    hero.raf = 0;
  }
}
function frame(now) {
  const dt = hero.last ? Math.min(0.1, (now - hero.last) / 1000) : 0;
  hero.last = now;
  hero.t += dt;
  if (hero.t >= T) {
    hero.t = 0;
    for (const b of Object.values(BOARDS)) b.state.tags = null;
  }
  render();
  hero.raf = requestAnimationFrame(frame);
}
// for site/stills.mjs and the capture scripts
window.__hero = {
  set(t) { hero.t = t; render(true); },
  pause() { setPlaying(false); },
  play() { setPlaying(true); },
  get t() { return hero.t; },
  get ready() { return hero.ready >= 4 && document.fonts.status === "loaded"; },
};

/* ============================================================================================================================
   2. RECORDED FORK RULE (#run-data, from site/run/run.json)
   ========================================================================================================================== */
const RUN = JSON.parse(document.getElementById("run-data").textContent);
const T0 = Date.parse(RUN.t0);
const recTrack = document.getElementById("rec-track");
const recBoards = document.getElementById("rec-boards");
const lanes = document.getElementById("lanes");
const recClock = document.getElementById("rec-clock");
const recSay = document.getElementById("rec-say");
const clockAt = (s) => new Date(T0 + s * 1000).toLocaleTimeString("en-GB", { timeZone: "Asia/Seoul", hour12: false });
const hhmm = (s) => clockAt(s).slice(0, 5);
const hhmmIso = (iso) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Asia/Seoul", hour12: false }).slice(0, 5);

for (const a of RUN.agents) {
  const d = el("div", "rb");
  d.innerHTML = `<div class="rb-lab lab"><div class="tags"></div><div class="lab-row"><span class="lab-title">${esc(a.title)}</span><span class="lab-file">${esc(a.file)}</span></div></div><div class="rb-frame"></div>`;
  recBoards.append(d);
  // versions shown in turn: the board as it was (only the original shows it), then what each write left
  a.versions = [{ t: -1, src: RUN.before }, ...a.writes.map((w) => ({ t: w.t, src: `run/screens/${w.shows}` }))];
  Object.assign(a, { el: d, frame: d.querySelector(".rb-frame"), tags: d.querySelector(".tags"), lab: d.querySelector(".rb-lab") });
  a.pin = el("div", "pin", "1");
  recBoards.append(a.pin);
  a.bub = el("div", "rec-bub off", `<b>${esc(a.name)}</b><span title="${esc(a.comment.text)}">${esc(a.comment.text)}</span>`);
  recBoards.append(a.bub);
  if (a.forked) {
    a.cap = el("div", "rec-cap");
    recBoards.append(a.cap);
  }
}
// the frames load only once the section is near
whenNear(recTrack, () => {
  for (const a of RUN.agents) {
    for (const v of a.versions) {
      v.frame = el("iframe");
      v.frame.tabIndex = -1;
      v.frame.setAttribute("aria-hidden", "true");
      v.frame.setAttribute("scrolling", "no");
      v.frame.src = v.src;
      v.frame.addEventListener("load", () => splice(v.frame.contentDocument));
      a.frame.append(v.frame);
    }
  }
  recLast = -1;
  recRender();
});
for (const a of RUN.agents) {
  const row = el("div", "lane");
  row.innerHTML = `<span class="lane-name">${esc(a.name)}</span><div class="lane-track"><div class="lane-fill"></div></div><span class="lane-say"></span>`;
  const track = row.querySelector(".lane-track");
  a.fill = row.querySelector(".lane-fill");
  a.say = row.querySelector(".lane-say");
  a.ticks = a.calls.map(([t, name, , placed]) => {
    const k = el("i", `tick${/claim|write|comment/.test(name) ? " k" : ""}${placed ? " placed" : ""}`);
    k.style.left = (t / RUN.end) * 100 + "%";
    track.append(k);
    return k;
  });
  a.track = track;
  lanes.append(row);
}
lanes.append(el("div", "lanes-axis", `<span></span><div><span>0 s</span><span>60</span><span>120</span><span>${RUN.end} s</span></div><span></span>`));
const head = el("div", "playhead");
lanes.append(head);

const recGap = (W) => (W < 500 ? 40 : 80);
function recLayout() {
  const W = recBoards.clientWidth, H = recBoards.clientHeight;
  const gap = recGap(W);
  const s = Math.min((W - 8) / (390 * 3 + gap * 2), (H - 64 - 44) / 844); // room under the boards for a two-line fork caption
  RUN.agents.forEach((a, i) => {
    const x = i * (390 + gap) * s;
    a.x = x;
    a.el.style.transform = `translate(${x}px, 0) scale(${s})`;
    a.lab.style.transform = `scale(${1 / s})`;
    a.lab.style.width = 390 * s + "px";
    a.lab.querySelector(".lab-file").style.display = 390 * s < 170 ? "none" : "";
    a.tags.style.width = (390 + gap) * s - 4 + "px";
  });
  recBoards._s = s;
}
let recLast = -1, recFixed = null;
function recRender() {
  const r = recTrack.getBoundingClientRect();
  const span = recTrack.offsetHeight - innerHeight;
  const p = recFixed ?? clamp(-r.top / Math.max(1, span * 0.92));
  const tt = p * RUN.end;
  if (Math.abs(tt - recLast) < 0.05) return;
  recLast = tt;
  recClock.textContent = clockAt(tt);
  const say = [...RUN.says].reverse().find(([at]) => tt >= at)?.[1] ?? RUN.says[0][1];
  if (recSay.textContent !== say) recSay.textContent = say;
  const s = recBoards._s;
  const latest = RUN.agents.filter((o) => tt >= o.comment.t).sort((a, c) => c.comment.t - a.comment.t)[0];
  RUN.agents.forEach((a, i) => {
    const claimed = tt >= a.claim;
    const vis = i === 0 || claimed;
    a.frame.classList.toggle("wait", !vis);
    // the original shows the demo's board until its own write; a fork starts as that same board
    const cur = [...a.versions].reverse().find((v) => tt >= v.t);
    for (const v of a.versions) v.frame?.classList.toggle("on", v === cur);
    const done = tt >= a.done;
    const short = recBoards.clientWidth < 500; // phone: the icon says editing or done, the name stays whole
    const tag = !claimed ? "" : done ? `<span class="tag done">${ICON_DONE}<span>${esc(a.name)}${short ? "" : ` · done ${hhmm(a.done)}`}</span></span>` : `<span class="tag"><span class="spin"></span><span>${esc(a.name)}${short ? "" : " is editing…"}</span></span>`;
    if (a._tag !== tag) {
      a._tag = tag;
      a.tags.innerHTML = tag;
      a.tags.style.display = tag ? "" : "none";
    }
    a.lab.style.opacity = vis ? 1 : 0;
    // comment pin + bubble (the latest one open)
    const cm = tt >= a.comment.t;
    a.pin.style.display = cm ? "" : "none";
    a.pin.style.transform = `translate(${a.x + (390 - 40) * s}px, ${64 + 60 * s}px)`;
    a.bub.classList.toggle("off", latest !== a);
    a.bub.style.left = Math.max(0, Math.min(a.x + 12, recBoards.clientWidth - a.bub.offsetWidth)) + "px";
    a.bub.style.top = 64 + 844 * s * 0.42 + "px";
    if (a.cap) {
      a.cap.style.display = claimed ? "" : "none";
      a.cap.style.left = a.x + "px";
      a.cap.style.top = 64 + 844 * s + 8 + "px";
      a.cap.style.width = (390 + recGap(recBoards.clientWidth) * 0.8) * s + "px";
      const at = hhmmIso(a.forkAt);
      a.cap.textContent = recBoards.clientWidth < 500 ? `Forked ${at}` : `Forked ${at} — ${a.name} started while ${a.forkWhile} was editing`;
    }
  });
  RUN.agents.forEach((a) => {
    a.fill.style.width = (Math.min(tt, a.done) / RUN.end) * 100 + "%";
    a.ticks.forEach((k, i) => k.classList.toggle("on", tt >= a.calls[i][0]));
    const lastCall = [...a.calls].reverse().find((c) => tt >= c[0]);
    const txt = tt >= a.done ? `done at ${a.done} s` : lastCall ? `${lastCall[1]} ${lastCall[2]}` : "";
    if (a.say.textContent !== txt) a.say.textContent = txt;
  });
  const lr = lanes.getBoundingClientRect(), tr = RUN.agents[0].track.getBoundingClientRect();
  head.style.top = tr.top - lr.top - 6 + "px";
  head.style.left = tr.left - lr.left + (tt / RUN.end) * tr.width + "px";
  head.style.height = RUN.agents.at(-1).track.getBoundingClientRect().bottom - tr.top + 12 + "px";
}
new ResizeObserver(() => {
  recLayout();
  recLast = -1;
  recRender();
}).observe(recBoards);
let recQueued = false;
addEventListener("scroll", () => {
  if (recQueued) return;
  recQueued = true;
  requestAnimationFrame(() => {
    recQueued = false;
    recRender();
  });
}, { passive: true });
window.__rec = { fix(p) { recFixed = p; recLast = -1; recRender(); }, at(p) { const span = recTrack.offsetHeight - innerHeight; scrollTo(0, recTrack.offsetTop + p * span * 0.92); } };

/* ============================================================================================================================
   3. POINT: click an element on a real board
   ========================================================================================================================== */
const pf = document.querySelector("#pframe iframe");
const $ = (id) => document.getElementById(id);
const psel = $("psel"), phov = $("phover"), ppins = $("ppins");
const noteKind = $("note-kind"), notePath = $("note-path"), noteText = $("note-text"), notePost = $("note-post"), noteHint = $("note-hint"), reads = $("reads"), tryEl = $("try");
const PS = 0.9;
let picked = null, pins = 0;
const kindOf = (e) => (e.tagName === "A" || e.tagName === "BUTTON" ? "Link" : e.tagName === "IMG" || e.tagName === "svg" ? "Image" : e.children.length === 0 && e.textContent.trim() ? "Text" : "Container");
const nameOf = (e) => e.tagName.toLowerCase() + (e.classList.length ? "." + [...e.classList].join(".") : "");
const boxOf = (e) => {
  const r = e.getBoundingClientRect();
  return { x: r.left * PS, y: r.top * PS, w: r.width * PS, h: r.height * PS };
};
const setBox = (n, b) => {
  n.hidden = false;
  Object.assign(n.style, { left: b.x - 1 + "px", top: b.y - 1 + "px", width: b.w + 2 + "px", height: b.h + 2 + "px" });
};
function initPoint() {
  const doc = pf.contentDocument;
  if (!doc?.querySelector(".qr-panel") || doc._easel) return;
  doc._easel = true;
  splice(doc);
  const pick = (e) => {
    let x = e;
    while (x && x !== doc.body && (x.tagName === "MAIN" || x.getBoundingClientRect().width < 6)) x = x.parentElement;
    return x && x !== doc.body && x.tagName !== "MAIN" ? x : null;
  };
  const select = (x) => {
    picked = x;
    phov.hidden = true;
    setBox(psel, boxOf(x));
    const path = [];
    for (let c = x; c && c !== doc.body; c = c.parentElement) path.unshift([...c.parentElement.children].indexOf(c));
    const crumbs = [];
    for (let c = x; c && c !== doc.body; c = c.parentElement) crumbs.unshift(nameOf(c));
    const text = x.textContent.replace(/\s+/g, " ").trim();
    const label = (x.getAttribute("aria-label") || x.getAttribute("alt") || text || nameOf(x)).slice(0, 40);
    noteKind.textContent = `${kindOf(x)} · ${label.toUpperCase().slice(0, 32)}`;
    notePath.textContent = crumbs.join(" › ");
    noteText.disabled = false;
    notePost.disabled = !noteText.value.trim();
    noteText.focus({ preventScroll: true });
    tryEl.textContent = "Now say what should change, in a few words.";
    const cs = doc.defaultView.getComputedStyle(x);
    const j = (k, v) => `  <span class="k">"${k}"</span>: ${typeof v === "string" ? `<span class="s">"${esc(v)}"</span>` : esc(JSON.stringify(v))}`;
    reads.innerHTML = `{\n${[j("file", "ticket.html"), j("path", path), j("tag", x.tagName.toLowerCase()), j("kind", kindOf(x)), j("label", label), j("text", text.slice(0, 48) + (text.length > 48 ? "…" : "")), `  <span class="k">"styles"</span>: {\n    <span class="k">"color"</span>: <span class="s">"${cs.color}"</span>,\n    <span class="k">"background"</span>: <span class="s">"${cs.backgroundColor}"</span>,\n    <span class="k">"font-size"</span>: <span class="s">"${cs.fontSize}"</span>\n  }`].join(",\n")}\n}`;
    reads.classList.remove("flash");
    void reads.offsetWidth;
    reads.classList.add("flash");
  };
  doc.addEventListener("mousemove", (ev) => {
    const x = pick(ev.target);
    if (x && x !== picked) setBox(phov, boxOf(x));
    else phov.hidden = true;
  });
  doc.addEventListener("mouseleave", () => (phov.hidden = true));
  // keyboard: Tab reaches the board's links; focus outlines them, Enter selects
  doc.addEventListener("focusin", (ev) => {
    const x = pick(ev.target);
    if (x) setBox(phov, boxOf(x));
  });
  doc.addEventListener("focusout", () => (phov.hidden = true));
  doc.addEventListener("click", (ev) => {
    ev.preventDefault();
    const x = pick(ev.target);
    if (x) select(x);
  });
}
pf.addEventListener("load", initPoint);
initPoint();
noteText.addEventListener("input", () => (notePost.disabled = !picked || !noteText.value.trim()));
$("note").addEventListener("submit", (ev) => {
  ev.preventDefault();
  if (!picked || !noteText.value.trim()) return;
  const b = boxOf(picked);
  const p = el("div", "pin you", String(++pins));
  p.style.left = Math.min(b.x + b.w - 6, 351 - 26) + "px";
  p.style.top = b.y + 4 + "px";
  p.title = noteText.value.trim();
  ppins.append(p);
  noteHint.textContent = `Saved as comment ${pins} on ticket.html. Agents find it with list_comments, on this element.`;
  noteText.value = "";
  notePost.disabled = true;
});

/* ============================================================================================================================
   4. ONE LINE IN THE FILE: the diff is in the page (site/build.mjs); the thumbnail and the added line take turns
   ========================================================================================================================== */
const diffBody = $("diff-body");
const fthumb = $("fthumb");
const filePlay = $("file-play");
let fileTimer = 0, fileState = 0;
function fileTick(flip = true) {
  if (flip) fileState ^= 1;
  const ink = fileState === 1 || RM.matches;
  diffBody.querySelector(".add")?.classList.toggle("hide", !ink);
  const e = fthumb.contentDocument?.querySelector(".ticket-bar");
  if (e) {
    e.style.transition = RM.matches ? "" : "background 420ms cubic-bezier(.2,0,0,1)";
    e.style.background = ink ? "#ffffff" : "";
  }
}
fthumb.addEventListener("load", () => {
  splice(fthumb.contentDocument);
  fileState = 0;
  fileTick(false);
});
diffBody.querySelector(".add")?.classList.add("hide");
new IntersectionObserver(([e]) => {
  clearInterval(fileTimer);
  if (e.isIntersecting && !RM.matches) fileTimer = setInterval(fileTick, 2400);
  else if (RM.matches) fileTick(false);
}, { threshold: 0.4 }).observe(filePlay);

/* ============================================================================================================================
   5. BESIDE THE APP
   ========================================================================================================================== */
const chatEl = $("chat"), winStage = $("win-stage"), winName = $("win-name"), besideNote = $("beside-note");
const ask = chatEl.querySelector(".me").outerHTML;
function setApp(btn) {
  const k = btn.dataset.app;
  winStage.dataset.app = k;
  winStage.setAttribute("aria-labelledby", btn.id);
  winName.textContent = btn.dataset.name;
  besideNote.textContent = btn.dataset.note;
  const a = RUN.agents.find((x) => x.key === k);
  chatEl.innerHTML = `${ask}<div class="calls">${a.calls
    .filter((c) => !/screenshot|list_boards|get_tokens/.test(c[1]))
    .slice(0, 7)
    .map((c) => `<span><b>${esc(c[1])}</b> ${esc(c[2])}</span>`)
    .join("")}</div><div class="say">${esc(a.comment.text)}</div>`;
}

/* ============================================================================================================================
   6. INSTALL, and the tab lists (arrow keys move between tabs)
   ========================================================================================================================== */
function tablist(list, onSelect) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const choose = (tab, focus) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
    }
    if (focus) tab.focus();
    onSelect(tab);
  };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => choose(t));
    t.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1, Home: -i, End: tabs.length - 1 - i }[e.key];
      if (d == null) return;
      e.preventDefault();
      choose(tabs[(i + d + tabs.length) % tabs.length], true);
    });
  });
  choose(tabs.find((t) => t.getAttribute("aria-selected") === "true") ?? tabs[0]);
}
tablist(document.querySelector(".seg"), setApp);
tablist(document.querySelector(".tabs"), (tab) => {
  for (const p of document.querySelectorAll(".ipanel")) p.hidden = p.id !== tab.getAttribute("aria-controls");
});

document.querySelectorAll(".cmd .copy").forEach((b) => {
  const c = b.closest(".cmd");
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(c.dataset.copy);
      b.textContent = "Copied";
    } catch {
      // no clipboard (an older browser, or not allowed): select the line so ⌘C / Ctrl+C copies it
      const r = document.createRange();
      r.selectNodeContents(c.querySelector("code"));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      b.textContent = "Selected";
    }
    setTimeout(() => (b.textContent = "Copy"), 1600);
  });
});
