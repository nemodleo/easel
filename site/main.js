// easel.d-t-it.com
// 1. Hero: the 29 Nov 2026 run (Claude Code, Codex and Cursor at once, you pointing, Claude Code fixing), replayed from its files
//    and logs (#hero-data, from site/run2/run.json); a pure function of time t, so it can pause, jump to a step and loop cleanly.
// 2. An earlier run (19 Nov 2026, three agents on the same board), replayed by scroll from its log (#run-data, site/run/run.json).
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
   1. HERO: the 29 Nov 2026 run, replayed. Data: #hero-data (site/build.mjs, from site/run2/run.json). Every board state is a file
   the run wrote (site/run2/screens), every label, pin and comment is from the run's logs, at the run's times. What is drawn for the
   page: the boards side by side (on the canvas two of them overlapped), the pointer's path, the camera, and the time: the run's
   1 min 50 s is played in about 15 s by a piecewise-linear map (KEYS), slower while you point, faster while the agents think.
   ========================================================================================================================== */
const D = JSON.parse(document.getElementById("hero-data").textContent);
const T0R = Date.parse(D.t0);
const kst = (real, sec = false) => new Date(T0R + real * 1000).toLocaleTimeString("en-GB", { timeZone: "Asia/Seoul", hour12: false }).slice(0, sec ? 8 : 5);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const B = Object.fromEntries(D.boards.map((b) => [b.key, b]));
const P = D.person;
const C = D.comments;
const cmt = (author, file) => C.find((c) => c.author === author && c.file === file);
const cYou = cmt("You", "home.html");
const cReply = cYou.replies[0];
const cClaude = cmt("Claude Code", "home.html");
const c2read = D.claude2Read; // Claude Code ② read your selection and the comments (get_selection, list_comments)

// real seconds → shown seconds: [real, shown] pairs, each an event of the run
const KEYS = [
  [0, 0],
  [B.fork.fork.t, 1.5], // Codex claims the Ticket while Cursor holds it: a fork
  [B.home.versions[0].t, 1.8], // Claude Code makes My cut (blank)
  [B.home.versions[1].t, 3.1], // ... and writes it
  [cClaude.t, 3.6],
  [D.agents.claude1.done, 4.3],
  [P.click, 4.9], // you point
  [P.post, 8.0], // ... and post (shown at about half the real speed)
  [c2read, 8.6],
  [B.empty.versions[1].t, 9.4], // Codex writes Empty day and its fork
  [C.find((c) => c.author === "Codex").t, 10.2],
  [B.ticket.versions[2].t, 10.6],
  [B.home.versions[2].t, 11.2], // Claude Code ② fixes the bar
  [cReply.t, 12.0],
  [cmt("Cursor", "ticket.html").t, 13.6],
  [D.end, 14.3],
];
const T = 18; // loop length (s)
const S = (r) => {
  if (r <= KEYS[0][0]) return KEYS[0][1];
  for (let i = 1; i < KEYS.length; i++) if (r <= KEYS[i][0]) return lerp(KEYS[i - 1][1], KEYS[i][1], (r - KEYS[i - 1][0]) / (KEYS[i][0] - KEYS[i - 1][0]));
  return KEYS.at(-1)[1] + (r - KEYS.at(-1)[0]);
};
const R = (s) => {
  if (s <= 0) return 0;
  for (let i = 1; i < KEYS.length; i++) if (s <= KEYS[i][1]) return lerp(KEYS[i - 1][0], KEYS[i][0], (s - KEYS[i - 1][1]) / (KEYS[i][1] - KEYS[i - 1][1]));
  return Math.min(D.end, KEYS.at(-1)[0]);
};
const STEPS = [
  { at: 0, t: "Three agents start" },
  { at: 1.45, t: "One writer per board" },
  { at: 4.8, t: "You point" },
  { at: 9.42, t: "Notes on the board" },
  { at: 11.0, t: "One agent fixes it" },
];
const STILL_T = 15.8; // reduced motion: the run's end state, every comment in

// The boards side by side (world px, as on Easel's canvas: 390×844 phones 80 apart)
const ORDER = ["home", "empty", "ticket", "fork"];
ORDER.forEach((k, i) => (B[k].x = i * 470));
const R4 = [-24, -10, 1858, 864];
const CAM_NARROW = [
  [0, 3.9, [900, -10, 930, 864]], // the Ticket, then Codex's fork beside it
  [4.5, 13.0, [-30, -10, 450, 1100]], // My cut, the bottom of the stage left for the note sheet
  [13.4, 14.9, [900, -10, 930, 864]], // Cursor's note about the fork
  [15.6, 99, [-12, -10, 922, 864]], // My cut and Empty day: two boards, so every label reads in full on a phone
];
const FEED_MIN = 1000; // stage width from which the comments sit in a side panel; below, one at a time in a sheet
const FEED_W = 288;

const stage = document.getElementById("stage");
const world = document.getElementById("world");
const overlay = document.getElementById("overlay");
const playBtn = document.getElementById("play");
const stepsEl = document.getElementById("steps");
const heroEl = document.querySelector(".hero");

const hero = { t: 0, playing: !RM.matches, still: RM.matches, W: 0, H: 0, ready: 0, need: 0, visible: true, last: 0, raf: 0, user: false };

// --- boards: a frame per version the run wrote, stacked, the newest fading in at its time
for (const k of ORDER) {
  const b = B[k];
  const d = el("div", "bd");
  d.style.left = b.x + "px";
  world.append(d);
  b.el = d;
  b.frames = b.versions.map((v, i) => {
    const f = el("iframe");
    f.src = v.src;
    f.title = `${b.title}, version ${i}`;
    f.tabIndex = -1;
    f.setAttribute("scrolling", "no");
    f.setAttribute("aria-hidden", "true");
    f.style.zIndex = String(i);
    d.append(f);
    hero.need++;
    f.addEventListener("load", async () => {
      const doc = f.contentDocument;
      if (doc) splice(doc);
      await doc?.fonts?.ready;
      hero.ready++;
      measure();
      if (hero.ready >= hero.need) stage.classList.add("ready");
      render(true);
      schedule();
    });
    return f;
  });
  b.state = {};
  const lab = el("div", "lab");
  lab.innerHTML = `<div class="tags"></div><div class="lab-row"><span class="lab-title">${esc(b.title)}</span><span class="lab-file">${esc(b.file)}</span></div>`;
  overlay.append(lab);
  Object.assign(b, { lab, tagsEl: lab.querySelector(".tags"), row: lab.querySelector(".lab-row") });
  if (k === "ticket" || k === "fork") {
    b.use = el("span", "lab-use", `${ICON_DONE.replace("<svg ", '<svg width="12" height="12" ')}Use this one`);
    b.row.append(b.use);
  }
  b.born = b.versions[0].t < 0 ? -1 : S(b.versions[0].t);
}
const forkArrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
forkArrow.setAttribute("class", "fork-arrow");
forkArrow.setAttribute("height", "16");
forkArrow.innerHTML = `<path d=""/><path class="head" d=""/>`;
overlay.append(forkArrow);
const FORK_CAP = `Forked ${kst(B.fork.fork.t)} — ${B.fork.fork.by} started while ${B.fork.fork.while} was editing`;
const forkCap = el("div", "fork-cap", FORK_CAP);
overlay.append(forkCap);

// --- comments: a pin on the board (on the element for yours), an entry in the side panel or a sheet
const boardKey = (file) => ORDER.find((k) => B[k].file === file);
const nOn = {};
for (const c of C) {
  c.k = boardKey(c.file);
  c.n = nOn[c.k] = (nOn[c.k] ?? 0) + 1;
  c.s = S(c.t);
  c.you = c.author === "You";
  c.pin = el("div", `pin${c.you ? " you" : ""}`, String(c.n));
  overlay.append(c.pin);
}
const feed = el("div", "feed", `<div class="feed-h"><span>Comments</span><span class="feed-n mono"></span></div><ol class="feed-list"></ol><p class="feed-none">No comments yet</p>`);
const feedNone = feed.querySelector(".feed-none");
const feedList = feed.querySelector(".feed-list");
const feedN = feed.querySelector(".feed-n");
const item = (c) => {
  const li = el("li", `fi${c.you ? " you" : ""}`);
  li.innerHTML = `<div class="fi-h"><span class="fi-pin${c.you ? " you" : ""}">${c.n}</span><b>${esc(c.author)}</b><span class="fi-where mono">${esc(c.file)} · ${kst(c.t, true)}</span></div><p>${esc(c.text)}</p>`;
  if (c.you) {
    c.readEl = el("p", "fi-read mono", `Claude Code read it · get_selection, list_comments · ${kst(c2read, true)}`);
    c.replyEl = el("div", "fi-reply", `<div class="fi-h"><b>${esc(cReply.author)}</b><span class="fi-where mono">${kst(cReply.t, true)}</span></div><p>${esc(cReply.text)}</p>`);
    li.append(c.readEl, c.replyEl);
  }
  return li;
};
for (const c of [...C].sort((a, b) => a.t - b.t)) {
  c.li = item(c);
  feedList.append(c.li);
}
overlay.append(feed);
const sheet = el("div", "bubble sheet csheet");
overlay.append(sheet);
// the real-time clock
const rclock = el("div", "rclock mono");
overlay.append(rclock);

// --- you: hover and selection outlines, element toolbar, comment composer, pointer
const hov = el("div", "sel hover");
const sel = el("div", "sel", "<i></i><i></i><i></i><i></i>");
const etb = el("div", "etb", `<span>Text</span><span><span class="sw"></span></span><span>Radius</span><span>Spacing</span><span class="sep"></span><span>Ask AI</span><span class="cbtn">Comment</span>`);
// the comment box: in Easel it is the right panel's, under the comments, for the selected element
const comp = el("div", "composer", `<div class="c-what">Comment on the selected element <b class="mono">(${esc(P.element.path)})</b></div><div class="c-text"><span class="typed"></span><span class="caret"></span></div><div class="c-foot"><span class="c-who">Author: You</span><span class="c-post">Comment</span></div>`);
const ptr = el("div", "ptr", `<svg viewBox="0 0 22 22" width="22" height="22"><path d="M4 2.5v15.2l4.1-3.9 2.7 6 2.6-1.2-2.7-5.9 5.7-.3z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>`);
const youChip = el("span", "tag you you-chip", "<span>You</span>");
const rip = el("div", "ripple");
const touch = el("div", "touch");
for (const x of [hov, sel, youChip, etb, comp, ptr, rip, touch]) overlay.append(x);
const typed = comp.querySelector(".typed");
const cbtn = etb.querySelector(".cbtn");
const cpost = comp.querySelector(".c-post");
// the person's beats in shown time (the run's real clicks, at the run's times)
const sClick = S(P.click), sSel = S(P.selected), sCmt = S(P.commentButton), sPost = S(P.post);
const sType0 = S(P.typeFrom), sType1 = S(P.typeTo);

const c2readOn = (real) => (!hero.still && real >= c2read && real < cReply.t ? 1 : 0);
/** Older entries to one line, oldest first, until the list fits; the newest stays whole */
function condense() {
  const on = C.filter((c) => c.li._on).sort((a, b) => a.t - b.t);
  for (const c of on) c.li.classList.remove("short");
  for (const c of on.slice(0, -1)) {
    if (feedList.scrollHeight <= feedList.clientHeight + 1) break;
    c.li.classList.add("short");
  }
}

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
const withFeed = () => hero.W >= FEED_MIN;
let rects = {}; // element rectangles inside boards (board px)
function measure() {
  const r = stage.getBoundingClientRect();
  hero.W = r.width;
  hero.H = r.height;
  const doc = B.home.frames[1]?.contentDocument;
  const e = doc?.querySelector(".ticket-bar");
  if (e) {
    const x = e.getBoundingClientRect();
    rects.bar = { x: B.home.x + x.left, y: x.top, w: x.width, h: x.height };
  }
}

const frameOf = (r) => {
  const n = narrow();
  const top = n ? 92 : 70, bottom = n ? 20 : 40, side = n ? 12 : 32; // narrow: room for the clock above the labels
  const right = withFeed() ? FEED_W + 32 : 0;
  const s = Math.min((hero.W - side * 2 - right) / r[2], (hero.H - top - bottom) / r[3], 0.95);
  const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2;
  return { s, tx: (hero.W - right) / 2 - cx * s, ty: top + (hero.H - top - bottom) / 2 - cy * s };
};
function camera(t) {
  if (!narrow()) return frameOf(R4);
  if (hero.still) return frameOf(CAM_NARROW[0][2]);
  let r = CAM_NARROW.at(-1)[2];
  for (let i = 0; i < CAM_NARROW.length; i++) {
    const [a, b, rr] = CAM_NARROW[i];
    if (t <= b) {
      if (t >= a || i === 0) r = rr;
      else {
        const pr = CAM_NARROW[i - 1];
        const p = ease(prog(t, pr[1], a));
        r = pr[2].map((v, j) => lerp(v, rr[j], p));
      }
      break;
    }
  }
  return frameOf(r);
}

// Easel's labels: "X is editing…" from the claim to the agent's exit, then "X · done hh:mm"; "You · editing" while you have
// an element selected on the board
function tagsAt(k, real) {
  const n = narrow();
  const out = [];
  const spans = D.spans[k];
  for (const who of [...new Set(spans.map((s) => s.who))]) {
    const mine = spans.filter((s) => s.who === who);
    const on = mine.find((s) => real >= s.from && real < s.to);
    if (on && on.kind === "you" && n) continue; // on a phone "You" sits on the selection instead (youChip), so names stay whole
    if (on) out.push(on.kind === "you" ? { kind: "you", text: "You · editing" } : { kind: "edit", text: n ? who : `${who} is editing…` });
    else {
      const past = mine.filter((s) => real >= s.to).at(-1);
      if (past && past.kind !== "you") out.push({ kind: "done", text: n ? who : `${who} · done ${kst(past.to)}` });
    }
  }
  // two tags on one phone-sized label: names only, the spinner or the tick says the rest
  if (out.length > 1) for (const x of out) x.text = x.kind === "you" ? "You" : x.text.replace(/ is editing…$| · done \d\d:\d\d$/, "");
  return out;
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
  const real = R(t);
  const n = narrow();
  const fw = withFeed();
  const { s, tx, ty } = camera(t);
  world.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s.toFixed(4)})`;
  const X = (x) => tx + x * s, Y = (y) => ty + y * s;
  const fade = hero.still ? 1 : Math.min(out(prog(t, 0, 0.3)), 1 - prog(t, T - 0.7, T - 0.2));
  if (Math.abs((hero.fade ?? -1) - fade) > 0.004 || force) {
    hero.fade = fade;
    world.style.opacity = overlay.style.opacity = fade.toFixed(3);
  }
  const clock = `${kst(real, true)} · ${mmss(real)} / ${mmss(D.end)}`;
  if (rclock.textContent !== clock) rclock.textContent = clock;

  // boards: born at their first file, each later version fades in at the second the run wrote it
  for (const k of ORDER) {
    const b = B[k];
    const born = b.born < 0 || hero.still ? 1 : out(prog(t, b.born, b.born + 0.3));
    const op = born.toFixed(3);
    if (b.state.op !== op) {
      b.state.op = op;
      b.el.style.opacity = op;
      b.el.style.transform = `scale(${(0.97 + 0.03 * born).toFixed(4)})`;
      b.lab.style.opacity = op;
    }
    let top = 0;
    b.versions.forEach((v, i) => {
      if (i && real >= v.t) top = i;
    });
    b.frames.forEach((f, i) => {
      const v = b.versions[i];
      const o = i === 0 ? 1 : i > top + 1 ? 0 : hero.still ? (i <= top ? 1 : 0) : out(prog(t, S(v.t), S(v.t) + 0.35));
      const vis = i >= top - 1 && o > 0; // the one below the newest stays drawn while the newest fades in
      const key = vis ? o.toFixed(3) : "x";
      if (f._k !== key) {
        f._k = key;
        f.style.visibility = vis ? "" : "hidden";
        f.style.opacity = vis ? key : "0";
      }
    });
    const bw = 390 * s;
    place(b.lab, X(b.x), Y(0));
    b.lab.style.transform += " translateY(-100%)";
    const w = Math.round(bw) + "px";
    if (b.lab.style.width !== w) b.lab.style.width = w;
    const tw = Math.round(bw + 80 * s - 6) + "px";
    if (b.tagsEl.style.width !== tw) b.tagsEl.style.width = tw;
    const tiny = bw < 170;
    if (b.state.tiny !== tiny) {
      b.state.tiny = tiny;
      b.row.querySelector(".lab-file").style.display = tiny ? "none" : "";
      if (b.use) b.use.style.display = tiny ? "none" : "";
    }
    const list = born > 0 ? tagsAt(k, real) : [];
    const key = list.map((x) => x.kind + x.text).join("|");
    if (b.state.tags !== key) {
      const before = new Set((b.state.tags ?? "").split("|"));
      b.state.tags = key;
      b.tagsEl.replaceChildren(
        ...list.map((x) => {
          const g = el("span", `tag ${x.kind === "done" ? "done" : x.kind === "you" ? "you" : ""}`);
          g.innerHTML = (x.kind === "edit" ? `<span class="spin"></span>` : x.kind === "done" ? ICON_DONE : "") + `<span>${esc(x.text)}</span>`;
          if (!before.has(x.kind + x.text) && !hero.still && !force) g.classList.add("in");
          return g;
        }),
      );
      b.tagsEl.style.display = list.length ? "" : "none";
    }
    if (b.use) {
      b.use.style.visibility = real >= B.fork.fork.t ? "" : "hidden";
      b.use.classList.toggle("ready", real >= D.end && !hero.still);
    }
  }

  // fork arrow + caption
  const sf = S(B.fork.fork.t);
  const fp = hero.still ? 1 : out(prog(t, sf + 0.1, sf + 0.5));
  show(forkArrow, fp > 0);
  show(forkCap, fp > 0);
  if (fp > 0) {
    const x1 = X(B.ticket.x + 390) + 6, x2 = X(B.fork.x) - 6, y = Y(70);
    forkArrow.setAttribute("width", Math.max(1, Math.round(x2 - x1)));
    forkArrow.style.transform = `translate(${Math.round(x1)}px, ${Math.round(y - 8)}px)`;
    const len = Math.max(0, (x2 - x1) * fp);
    forkArrow.firstChild.setAttribute("d", `M0 8 H${len.toFixed(1)}`);
    forkArrow.lastChild.setAttribute("d", fp > 0.95 ? `M${(len - 6).toFixed(1)} 3 L${len.toFixed(1)} 8 L${(len - 6).toFixed(1)} 13` : "");
    forkArrow.style.opacity = fp;
    forkCap.style.opacity = fp;
    const cap = n || 390 * s < 200 ? `Forked ${kst(B.fork.fork.t)}` : FORK_CAP;
    if (forkCap.textContent !== cap || !forkCap._w) {
      forkCap.textContent = cap;
      forkCap._w = forkCap.offsetWidth;
    }
    place(forkCap, Math.max(8, Math.min(X(B.fork.x), (fw ? hero.W - FEED_W - 32 : hero.W - 12) - forkCap._w, X(B.fork.x + 390 + 390) - forkCap._w)), Y(844) + 10);
  }

  // comments: pins, the side panel (wide) or a sheet (narrow, the latest for a moment)
  const bar = rects.bar;
  let shown = 0, latest = null;
  for (const c of C) {
    const on = hero.still || t >= c.s;
    show(c.pin, on && (!c.you || !!bar));
    if (on) {
      shown++;
      if (!latest || c.s > latest.s) latest = c;
      const bx = B[c.k].x;
      const pp = hero.still ? 1 : out(prog(t, c.s, c.s + 0.3));
      if (c.you && bar) place(c.pin, X(bar.x + bar.w) - 6, Y(bar.y) + 4 - 6 * (1 - pp));
      else place(c.pin, X(bx + 390) - 4 - (c.n - 1) * 0, Y(0) + 30 * s + 22 - 6 * (1 - pp));
      c.pin.style.opacity = pp;
    }
  }
  show(feed, fw);
  if (fw) {
    feed.style.height = Math.max(120, hero.H - 24) + "px";
    for (const c of C) {
      const on = hero.still || t >= c.s;
      if (c.li._on !== on) {
        c.li._on = on;
        c.li.style.display = on ? "" : "none";
        if (on && !hero.still && !force) {
          c.li.classList.remove("in");
          void c.li.offsetWidth;
          c.li.classList.add("in");
        }
      }
      if (c.you) {
        show(c.readEl, !hero.still && real >= c2read && real < cReply.t); // until the reply answers it
        show(c.replyEl, hero.still || real >= cReply.t);
      }
    }
    show(feedNone, shown === 0);
    const fkey = `${C.map((c) => (c.li._on ? 1 : 0)).join("")}${c2readOn(real)}${hero.still || real >= cReply.t ? 1 : 0}|${Math.round(hero.H)}|${Math.round(hero.W)}`;
    if (feed._k !== fkey) {
      feed._k = fkey;
      condense();
    }
    const nn = shown ? `${shown}` : "";
    if (feedN.textContent !== nn) feedN.textContent = nn;
  }
  // narrow: one note at a time in a sheet, while the composer is not up
  const replyOn = real >= cReply.t;
  const notes = [...C, { ...cReply, reply: true, s: S(cReply.t) }].sort((a, b) => a.s - b.s);
  notes.forEach((c, i) => (c.e = Math.min(c.s + 2.4, notes[i + 1]?.s ?? c.s + 2.4)));
  const sheetC = !fw && !hero.still ? notes.filter((c) => t >= c.s && t < c.e).at(-1) ?? null : null;
  const composing = !hero.still && t >= sCmt && t < sPost + 0.05;
  const sh = !fw && !composing && (hero.still ? true : !!sheetC);
  show(sheet, sh);
  if (sh) {
    const c = hero.still ? cYou : sheetC;
    const key = c.reply ? "r" : c.id + (hero.still ? "s" : "");
    if (sheet._k !== key) {
      sheet._k = key;
      sheet.innerHTML = c.reply
        ? `<b>You</b><p>${esc(cYou.text)}</p><b>${esc(cReply.author)}</b><p>${esc(cReply.text)}</p>`
        : `<b>${esc(c.author)} <span class="fi-where mono">${esc(c.file)}</span></b><p>${esc(c.text)}</p>` + (hero.still && replyOn ? `<b>${esc(cReply.author)}</b><p>${esc(cReply.text)}</p>` : "");
    }
    const sp = hero.still ? 1 : Math.min(out(prog(t, sheetC.s, sheetC.s + 0.25)), sheetC.e - sheetC.s < 2.4 ? 1 : 1 - prog(t, sheetC.e - 0.25, sheetC.e));
    sheet.style.opacity = sp;
    sheet.style.transform = `translateY(${(1 - sp) * 6}px)`;
  }

  // you: pointer, hover, selection, toolbar, composer, at the run's own clicks
  if (bar) {
    const bx = X(bar.x), by = Y(bar.y), bw = bar.w * s, bh = bar.h * s;
    const hv = !hero.still && t >= sClick - 0.45 && t < sClick;
    show(hov, hv);
    if (hv) {
      place(hov, bx, by);
      hov.style.width = bw + "px";
      hov.style.height = bh + "px";
    }
    // the selection stayed on the bar until the run ended (Claude Code ② read it with get_selection)
    const sv = !hero.still && t >= sClick;
    show(sel, sv);
    if (sv) {
      place(sel, bx - 1, by - 1);
      sel.style.width = bw + 2 + "px";
      sel.style.height = bh + 2 + "px";
    }
    show(youChip, sv && n);
    if (sv && n) place(youChip, bx - 1, by - 30);
    const tv = !n && !hero.still && t >= sSel - 0.1 && t < sPost + 0.2;
    show(etb, tv);
    if (tv) {
      const tp = out(prog(t, sSel - 0.1, sSel + 0.1));
      place(etb, clamp(bx, 12, (fw ? hero.W - FEED_W - 32 : hero.W) - 420), by + bh + 10 + (1 - tp) * 4);
      etb.style.opacity = tp * (1 - prog(t, sPost, sPost + 0.2));
      cbtn.classList.toggle("on", t >= sCmt);
    }
    const cx = 0, cy = 0;
    const cv = !hero.still && t >= sCmt && t < sPost + 0.05;
    show(comp, cv);
    feed.classList.toggle("composing", fw && cv);
    if (cv) {
      const cp = out(prog(t, sCmt, sCmt + 0.2));
      comp.classList.toggle("sheet", n || !fw);
      comp.classList.toggle("inpanel", fw && !n);
      if (n || !fw) comp.style.transform = `translateY(${(1 - cp) * 8}px)`;
      else {
        comp.style.transform = "";
        comp.style.width = FEED_W + "px";
        comp.style.left = hero.W - 12 - FEED_W + "px";
        comp.style.top = "auto";
        comp.style.bottom = "12px";
      }
      comp.style.opacity = cp;
      const chars = Math.round(P.note.length * prog(t, sType0, sType1));
      if (typed._n !== chars) {
        typed._n = chars;
        typed.textContent = P.note.slice(0, chars);
      }
      cpost.classList.toggle("on", t >= sPost - 0.15);
    }
    // pointer (wide): in from the lower right → the bar → Comment → the composer's Comment → out
    const pv = !hero.still && !n && t >= sClick - 1.0 && t < sPost + 0.7;
    show(ptr, pv);
    show(rip, false);
    show(touch, false);
    if (pv) {
      const sr = stage.getBoundingClientRect();
      const start = { x: (fw ? hero.W - FEED_W - 32 : hero.W) - 140, y: hero.H - 50 };
      const onBar = { x: bx + bw * 0.62, y: by + bh * 0.55 };
      const cr = tv ? cbtn.getBoundingClientRect() : null;
      const onC = cr ? { x: cr.left - sr.left + cr.width / 2, y: cr.top - sr.top + cr.height / 2 } : (hero._c ?? { x: bx + 330, y: by + bh + 30 });
      if (cr) hero._c = onC;
      const pr = cv && fw && !n ? cpost.getBoundingClientRect() : null;
      const onPost = pr ? { x: pr.left - sr.left + pr.width / 2, y: pr.top - sr.top + pr.height / 2 } : (hero._post ?? { x: hero.W - 60, y: hero.H - 40 });
      if (pr) hero._post = onPost;
      const onBox = { x: hero.W - 16 - FEED_W / 2, y: hero.H - 110 };
      const end = { x: onPost.x - 40, y: hero.H - 6 };
      const seg = [[sClick - 1.0, sClick - 0.1, start, onBar], [sSel + 0.1, sCmt - 0.05, onBar, onC], [sCmt + 0.1, sType0 - 0.05, onC, fw ? onBox : onC], [sType1, sPost - 0.05, fw ? onBox : onC, onPost], [sPost + 0.1, sPost + 0.7, onPost, end]];
      let p = start;
      for (const [a, b2, f, g] of seg) if (t >= a) p = t <= b2 ? { x: lerp(f.x, g.x, ease(prog(t, a, b2))), y: lerp(f.y, g.y, ease(prog(t, a, b2))) } : g;
      place(ptr, p.x - 3, p.y - 2);
      ptr.style.opacity = Math.min(prog(t, sClick - 1.0, sClick - 0.7), 1 - prog(t, sPost + 0.4, sPost + 0.7));
      for (const c of [sClick, sCmt, sPost]) {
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
      for (const c of [sClick, sPost]) {
        if (t >= c - 0.15 && t < c + 0.4) {
          show(touch, true);
          const q = prog(t, c - 0.15, c + 0.4);
          if (c === sClick) place(touch, bx + bw * 0.6, by + bh / 2);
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

// The splice (an SVG filter that cuts the boards' display type at the waist) drew the same in Chromium, WebKit and Firefox when
// checked with Playwright on 29 Nov 2026. An engine that cannot filter HTML with SVG gets the plain, uncut type instead.
function splice(doc) {
  const e = doc.querySelector(".splice");
  if (!e || CSS.supports("filter", "url(#splice)")) return;
  doc.head.append(Object.assign(doc.createElement("style"), { textContent: ".splice{filter:none}" }));
}

function resetState() {
  for (const k of ORDER) {
    B[k].state = {};
    for (const f of B[k].frames) f._k = null;
  }
  for (const c of C) c.li._on = null;
  feed._k = null;
  sheet._k = null;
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
  resetState();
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
  resetState();
  setPlaying(!hero.still);
  render(true);
});
// a frame later, so drawing never resizes anything inside the observer's own callback (WebKit reports that as a loop)
new ResizeObserver(() => requestAnimationFrame(() => {
  measure();
  render(true);
})).observe(stage);
NARROW.addEventListener("change", () => {
  resetState();
  render(true);
});
new IntersectionObserver(([e]) => {
  hero.visible = e.isIntersecting;
  schedule();
}).observe(stage);
document.addEventListener("visibilitychange", schedule);

function schedule() {
  const run = hero.playing && hero.visible && !document.hidden && hero.ready >= hero.need;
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
    resetState();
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
  get T() { return T; },
  real: R,
  get ready() { return hero.ready >= hero.need && document.fonts.status === "loaded"; },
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
new ResizeObserver(() => requestAnimationFrame(() => {
  recLayout();
  recLast = -1;
  recRender();
})).observe(recBoards);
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
   4. THE FILE: the run's own diff of home.html is in the page (site/build.mjs); the thumbnail and the added lines take turns
   ========================================================================================================================== */
const diffBody = $("diff-body");
const fthumb = $("fthumb");
const filePlay = $("file-play");
let fileTimer = 0, fileState = 0;
function fileTick(flip = true) {
  if (flip) fileState ^= 1;
  const ink = fileState === 1 || RM.matches;
  diffBody.querySelectorAll(".add").forEach((x) => x.classList.toggle("hide", !ink));
  const e = fthumb.contentDocument?.querySelector(".ticket-bar");
  if (e) {
    // the change the run made, as the rule in home.2.html has it: Ink behind, Field for the text
    e.style.transition = RM.matches ? "" : "background 420ms cubic-bezier(.2,0,0,1), color 420ms cubic-bezier(.2,0,0,1)";
    e.style.background = ink ? "var(--ink)" : "";
    e.style.color = ink ? "var(--field)" : "";
  }
}
fthumb.addEventListener("load", () => {
  splice(fthumb.contentDocument);
  fileState = 0;
  fileTick(false);
});
diffBody.querySelectorAll(".add").forEach((x) => x.classList.add("hide"));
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
