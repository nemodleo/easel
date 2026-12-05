# AI-generated with Claude Code, 2026-12-05, for Hyun Park's review
# Builds the second logo sheet, "C 다듬기" (docs/design/screens/logo-c-refine*.html), and its pixel rasters (px/c-*.png).
# Same outlines as build.py: Instrument Sans wght 600 / wdth 100, © 2022 The Instrument Sans Project Authors, SIL OFL 1.1
# (OFL-InstrumentSans.txt next to this file). The font file is not in the repo; pass its path:
#   python3 build_c.py /path/to/InstrumentSans[wdth,wght].ttf
import base64, json, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
SCREENS = ROOT / "docs/design/screens"
PX = HERE / "px"; PX.mkdir(exist_ok=True)

font = instantiateVariableFont(TTFont(sys.argv[1]), {"wght": 600, "wdth": 100})
GS = font.getGlyphSet(); CMAP = font.getBestCmap(); HMTX = font["hmtx"]
CAP = 720

# ---------------------------------------------------------------- the E's arms, measured (see build.py; units 1/1000, y up)
rec = RecordingPen(); GS[CMAP[ord("E")]].draw(rec)
contours, cur = [], []
for op, a in rec.value:
    if op == "moveTo": cur = [a[0]]
    elif op == "lineTo": cur.append(a[0])
    elif op == "closePath": contours.append(cur)
boxes = [(min(p[0] for p in c), min(p[1] for p in c), max(p[0] for p in c), max(p[1] for p in c)) for c in contours]
stem = min(boxes, key=lambda b: b[0]); SW = stem[2] - stem[0]
arms = sorted([b for b in boxes if b != stem], key=lambda b: -b[1])
BARS = [(0, b[1], b[2] - stem[0], b[3]) for b in arms]  # top, middle, bottom, left edges flush at the stem's left edge
E_LSB = HMTX[CMAP[ord("E")]][1]
T_BAR = BARS[0][3] - BARS[0][1]

# ---------------------------------------------------------------- traces. ("stub", bar, dir, h, w) square block; ("fillet", bar, dir, r) concave quarter circle
UP_C = (BARS[1][3] + BARS[0][1]) / 2; LO_C = (BARS[2][3] + BARS[1][1]) / 2
C0_H = [BARS[0][1] - (UP_C + 55), (UP_C - 55) - BARS[1][3], BARS[1][1] - (LO_C + 55), (LO_C - 55) - BARS[2][3]]  # sheet 1's C, break 110
def four(kind, h, w=SW, hs=None):
    hs = hs or [h] * 4
    return [(kind, 0, "down", hs[0], w), (kind, 1, "up", hs[1], w), (kind, 1, "down", hs[2], w), (kind, 2, "up", hs[3], w)]
H_MIN = 18      # C1 display stub height: the smallest that still reads as a deliberate step at 240 and keeps 1 px at 64
R_FIL = 45      # C2 fillet radius
H_SMALL = 50    # small drawing stub height: 1 px at 16, 18 and 24 (54 would give 2 px at 24 and close the break)
V = {
    "c0": dict(display=four("stub", 0, SW, C0_H), small=four("stub", 0, SW, C0_H)),
    "c1": dict(display=four("stub", H_MIN), small=four("stub", H_SMALL)),
    "c2": dict(display=[("fillet", 0, "down", R_FIL, 0), ("fillet", 1, "up", R_FIL, 0), ("fillet", 1, "down", R_FIL, 0), ("fillet", 2, "up", R_FIL, 0)],
               small=four("stub", H_SMALL, 52)),
    "c3": dict(display=[("stub", 0, "down", H_MIN, SW), ("stub", 2, "up", H_MIN, SW)], small=[("stub", 0, "down", H_SMALL, SW), ("stub", 2, "up", H_SMALL, SW)]),
    # tried and dropped
    "c1_12": dict(display=four("stub", 12), small=four("stub", H_SMALL)),
    "c2_60": dict(display=[("fillet", 0, "down", 60, 0), ("fillet", 1, "up", 60, 0), ("fillet", 1, "down", 60, 0), ("fillet", 2, "up", 60, 0)], small=four("stub", H_SMALL, 52)),
    "c3_mid": dict(display=[("stub", 1, "up", H_MIN, SW), ("stub", 1, "down", H_MIN, SW)], small=[("stub", 1, "up", H_SMALL, SW), ("stub", 1, "down", H_SMALL, SW)]),
}

# ---------------------------------------------------------------- vector drawing (font units -> svg y down)
def shapes_svg(traces, ox=0.0, oy=0.0):
    """svg elements for bars + traces, font units, y down with the cap top at oy"""
    out = []
    for x0, y0, x1, y1 in BARS:
        out.append(f'<rect x="{ox + x0:.1f}" y="{oy + CAP - y1:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}"/>')
    for kind, bi, d, h, w in traces:
        x0, y0, x1, y1 = BARS[bi]
        if kind == "stub":
            ov = 20  # runs into its bar so no seam shows
            yt, yb = (y0 + ov, y0 - h) if d == "down" else (y1 + h, y1 - ov)
            out.append(f'<rect x="{ox:.1f}" y="{oy + CAP - yt:.1f}" width="{w:.1f}" height="{yt - yb:.1f}"/>')
        else:
            r = h; e = y0 if d == "down" else y1; s = 1 if d == "down" else -1  # s: +1 grows downward on screen
            ey = oy + CAP - e
            # material in the corner between the left edge and the bar edge, outside the circle centred (r, edge +- r)
            out.append(f'<path d="M{ox:.1f} {ey - s * 10:.1f}V{ey + s * r:.1f}A{r} {r} 0 0 {1 if s > 0 else 0} {ox + r:.1f} {ey:.1f}V{ey - s * 10:.1f}Z"/>')
    return "".join(out)

def big_svg(traces, h_px, ink, blur=0, pad=70, box_w=620):
    vb_w = box_w + 2 * pad; vb_h = CAP + 2 * pad; ox = (vb_w - 518) / 2
    f = f' style="filter:blur({blur}px)"' if blur else ""
    return f'<svg width="{h_px * vb_w / vb_h:.0f}" height="{h_px:.0f}" viewBox="0 0 {vb_w} {vb_h}" fill="{ink}"{f}>{shapes_svg(traces, ox, pad)}</svg>'

# ---------------------------------------------------------------- pixel drawing: bars snapped by thickness, traces attached to the snapped bar edge
def px_mark(traces, cap_px, max_h=None):
    """pixel elements (x, y from the mark box's top-left) and box width"""
    s = cap_px / CAP; els = []; rows = []
    for x0, y0, x1, y1 in BARS:
        top = round((CAP - y1) * s); t = max(1, round((y1 - y0) * s)); ln = round((x1 - x0) * s)
        rows.append((top, t, ln)); els.append(("r", 0, top, ln, t))
    for kind, bi, d, h, w in traces:
        top, t, ln = rows[bi]
        if kind == "stub":
            ph = max(1, round(h * s)); ph = min(ph, max_h) if max_h else ph; pw = max(1, int(w * s + 0.45))
            els.append(("r", 0, top + t if d == "down" else top - ph, pw, ph))
        else:
            els.append(("f", top + t if d == "down" else top, d, h * s))
    return els, max(r[2] for r in rows)

def px_svg_body(els, ox, oy):
    o = []
    for e in els:
        if e[0] == "r":
            o.append(f'<rect x="{ox + e[1]}" y="{oy + e[2]}" width="{e[3]}" height="{e[4]}" shape-rendering="crispEdges"/>')
        else:
            _, ey, d, r = e; ey += oy; s = 1 if d == "down" else -1
            o.append(f'<path d="M{ox} {ey - s * 0.5}V{ey + s * r:.3f}A{r:.3f} {r:.3f} 0 0 {1 if s > 0 else 0} {ox + r:.3f} {ey}V{ey - s * 0.5}Z"/>')
    return "".join(o)

PLACE = {16: (14, 1), 18: (14, 2), 24: (20, 2), 32: (28, 2), 64: (56, 4)}
def px_svg(traces, S, ink, cap_top=None, max_h=None):
    cp, top = cap_top or PLACE[S]
    els, w = px_mark(traces, cp, max_h); ox = (S - w) // 2
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{S}" height="{S}" viewBox="0 0 {S} {S}" fill="{ink}">{px_svg_body(els, ox, top)}</svg>'

TILE = {16: (12, 2), 18: (12, 3), 32: (20, 6)}  # tile size: mark cap px, top
def tile_svg(traces, S, tile, ink, max_h=None):
    cp, top = TILE[S]; els, w = px_mark(traces, cp, max_h); ox = (S - w) // 2
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{S}" height="{S}" viewBox="0 0 {S} {S}"><rect width="{S}" height="{S}" rx="{S * 7 / 32}" fill="{tile}"/>'
            f'<g fill="{ink}">{px_svg_body(els, ox, top)}</g></svg>')

def small_h(vid, S): return 1 if (S <= 32 and vid != "c0") else None  # small drawing: every trace is one whole pixel tall
def drawing(vid, S): return V[vid]["small"] if S <= 32 else V[vid]["display"]

# ---------------------------------------------------------------- neighbours (18 px)
MD_MENU = "M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"            # Material Icons "menu", Apache 2.0
MD_LIST = "M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"  # Material Icons "list"
EZ_TEXTLEFT = "M3 5.5H15M3 9.5H11M3 13.5H13"                          # Easel app icon textLeft
EZ_PANEL = "M3 3.5H15A0.5 0.5 0 0 1 15.5 4V14A0.5 0.5 0 0 1 15 14.5H3A0.5 0.5 0 0 1 2.5 14V4A0.5 0.5 0 0 1 3 3.5ZM6.5 3.5V14.5"
EZ_CHEV = "M5.5 7L9 10.5L12.5 7"
def md(d, ink): return f'<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="{ink}"><path d="{d}"/></svg>'
def ez(d, ink): return f'<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="{ink}" stroke-width="1" stroke-linecap="butt"><path d="{d}"/></svg>'

THEMES = {"light": dict(ink="#111111", bg="#ebeae6", panel="#ffffff", text="#111111", muted="#45453f", line="#d4d3cc", tab="#dfded9", tabon="#ffffff", tile="#ebeae6", tile_ink="#111111"),
          "dark": dict(ink="#f3f3f0", bg="#161615", panel="#232322", text="#f3f3f0", muted="#c4c4bd", line="#3f3f3b", tab="#1d1d1c", tabon="#2c2c2a", tile="#232322", tile_ink="#f3f3f0")}
COLS = ["c0", "c1", "c2", "c3"]

# ---------------------------------------------------------------- rasters
jobs = {}
for th, t in THEMES.items():
    ink = t["ink"]
    for vid in COLS + ["c1_12", "c2_60", "c3_mid"]:
        for S in PLACE:
            jobs[f"c-{vid}-{S}-{th}"] = (px_svg(drawing(vid, S), S, ink, max_h=small_h(vid, S)), S)
        jobs[f"c-{vid}-64small-{th}"] = (px_svg(V[vid]["small"], 64, ink), 64)
        for S in TILE:
            jobs[f"c-{vid}-tile{S}-{th}"] = (tile_svg(drawing(vid, S if S != 32 else 24), S, t["tile"], t["tile_ink"], max_h=small_h(vid, 24)), S)
    jobs[f"c-md-menu-{th}"] = (md(MD_MENU, ink), 18); jobs[f"c-md-list-{th}"] = (md(MD_LIST, ink), 18)
    jobs[f"c-ez-textleft-{th}"] = (ez(EZ_TEXTLEFT, ink), 18)
    jobs[f"c-ez-panel-{th}"] = (ez(EZ_PANEL, ink), 18); jobs[f"c-ez-chev-{th}"] = (ez(EZ_CHEV, t["muted"]), 18)
page_html = "<html><body style='margin:0;background:transparent'>" + "".join(
    f"<div id='j{i}' style='width:{S}px;height:{S}px;line-height:0'>{svg}</div>" for i, (n, (svg, S)) in enumerate(jobs.items())) + "</body></html>"
(PX / "_raster.html").write_text(page_html)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(device_scale_factor=1)
    pg.goto((PX / "_raster.html").as_uri()); pg.wait_for_timeout(200)
    for i, n in enumerate(jobs):
        pg.locator(f"#j{i}").screenshot(path=str(PX / f"{n}.png"), omit_background=True)
    b.close()
(PX / "_raster.html").unlink()

# ---------------------------------------------------------------- wordmark (outlines)
def glyph(ch):
    g = GS[CMAP[ord(ch)]]; r = RecordingPen(); g.draw(r)
    p = SVGPathPen(None); tp = TransformPen(p, (1, 0, 0, -1, 0, 0))
    for op, a in r.value: getattr(tp, op)(*a)
    return p.getCommands(), HMTX[CMAP[ord(ch)]]
WM = {ch: glyph(ch) for ch in "Easel"}
KERN = {"Ea": -26, "as": -10, "se": 18, "el": 0}
RSB = 40; GAP_BESIDE = 300; MW = BARS[2][2]
def asel(x):
    out = []
    for prev, ch in zip("asel", "asel"[1:] + " "):
        d, (adv, lsb) = WM[prev]; out.append(f'<path transform="translate({x:.1f} 0)" d="{d}"/>'); x += adv + KERN.get(prev + ch, 0)
    return "".join(out), x
def word_svg(traces, fs, ink):
    mark = shapes_svg(traces, E_LSB, -CAP)
    body, adv = asel(E_LSB + MW + RSB - WM["a"][1][1])
    return f'<svg width="{adv * fs / 1000:.1f}" height="{800 * fs / 1000:.1f}" viewBox="0 -760 {adv} 800" fill="{ink}">{mark}{body}</svg>'
def beside_svg(traces, fs, ink):
    mark = shapes_svg(traces, 0, -CAP); shift = MW + GAP_BESIDE
    d, (adv, lsb) = WM["E"]; body, end = asel(shift - E_LSB + adv + KERN["Ea"])
    return f'<svg width="{end * fs / 1000:.1f}" height="{800 * fs / 1000:.1f}" viewBox="0 -760 {end} 800" fill="{ink}">{mark}<path transform="translate({shift - E_LSB} 0)" d="{d}"/>{body}</svg>'

# ---------------------------------------------------------------- text
def r1(v): return f"{v:.1f}".rstrip("0").rstrip(".")
Q = ("이 판이 묻는 것: 세 획이 먼저, E는 그다음 — 기둥의 흔적을 얼마나 줄일 수 있는가. 첫 판의 C(여기서 C0)는 토막이 커서 스텐실 E가 먼저 읽혔다. "
     "네 열은 같은 막대(Instrument Sans 600의 E 팔: 길이 507 · 483 · 518, 굵기 103, 단위 1/1000)에 흔적만 달리 붙였고, 줄 순서도 같다: "
     "① 크게 ② 실제 크기와 픽셀 ③ 놓일 자리 ④ 혼동 시험 ⑤ 흐리게 보기 ⑥ 워드마크. "
     "각 열은 두 판으로 그렸다: 큰 판(48px 이상, 여기서는 64·120·240px)과 작은 판(16·18·24·32px, 흔적을 픽셀에 맞춰 키움).")
PXNOTE = {
    "c0": "16·18px: 막대 10·9·10 × 2, 틈 4·4, 토막 2×1 넷(위 1 · 가운데 1+1 · 아래 1), 끊김 2·2. 64px: 토막 10×3·3·4·4",
    "c1": "16·18px(작은 판): 막대 10·9·10 × 2, 토막 2×1 넷, 끊김 2·2 — C0과 같은 픽셀. 64px(큰 판): 토막 10×1 넷",
    "c2": "16·18px(작은 판): 막대 10·9·10 × 2, 혹 1×1 넷, 끊김 2·2. 64px(큰 판): 반지름 3.5px 곡선 넷",
    "c3": "16·18px(작은 판): 막대 10·9·10 × 2, 뒤꿈치 2×1 둘(위 막대 아래, 아래 막대 위), 가운데는 막대만. 64px(큰 판): 뒤꿈치 10×1",
}
NOTES = {
    "c0": dict(name="C0 · 지금의 C", sub="첫 판의 C 그대로, 기준 열",
        moves=[f"기둥은 E의 폭({r1(SW)})으로 남기고, 두 속공간 한가운데를 110씩 끊는다.",
               f"토막 높이 {' · '.join(r1(h) for h in C0_H)}: 속공간(196 · 217)의 약 1/4.",
               "큰 판과 작은 판이 같다."],
        check=[f"토막 넓이/막대 굵기 = {C0_H[0] / T_BAR:.2f}~{C0_H[3] / T_BAR:.2f}, 토막 폭/높이 = {SW / C0_H[3]:.1f}~{SW / C0_H[0]:.1f}.",
               "16px 픽셀: 토막 2×1 넷, 끊김 2·2. 64px: 토막 10px 폭 × 3~4px."],
        risk="크게 보면 토막이 뭉툭해 스텐실 E가 먼저 읽힌다(⑤에서 왼쪽이 덩어리로 남는다)."),
    "c1": dict(name="C1 · 작은 발", sub="토막을 남기되 가장 낮게",
        moves=[f"토막은 네모 그대로, E의 기둥 폭({r1(SW)})은 두고 높이만 {H_MIN}로 낮춘다(C0의 {C0_H[0] / H_MIN:.1f}~{C0_H[3] / H_MIN:.1f}분의 1).",
               f"{H_MIN}는 렌더해서 고른 최소값: 12는 240px에서 4px 계단이라 자르다 남은 흠으로 보였고, 18부터 일부러 낸 발로 읽혔다. 64px에서는 1px로 남는다.",
               f"작은 판(16·18·24)은 토막을 {H_SMALL}로 키워 16·18px에서 1px을 지킨다. 그 결과 16·18px 픽셀은 C0과 같다.",
               "큰 판은 48px부터 쓴다. 32px은 작은 판이다(큰 판의 1px 발은 32px에서 0.7px라 반올림에 기대게 된다)."],
        check=[f"큰 판: 토막 {H_MIN}/속공간 196 = {H_MIN / 196:.2f}, 240px에서 {H_MIN * 240 / CAP:.0f}px, 64px에서 {H_MIN * 56 / CAP:.1f} → 1px. 32px은 작은 판.",
               f"작은 판: 토막 {H_SMALL} → 16·18px에서 {H_SMALL * 14 / CAP:.2f} → 1px, 24px에서 {H_SMALL * 20 / CAP:.1f} → 1px, 32px에서 {H_SMALL * 28 / CAP:.1f}이지만 1px로 고정(2px이면 끊김이 좁아져 스텐실로 돌아간다). 토막 폭 2px(16·18) · 4px(24) · 5px(32)."],
        risk="16·18px에서는 C0과 같은 그림이라, 작게 쓰이는 자리에서는 더 줄어든 것이 없다."),
    "c2": dict(name="C2 · 이어 붙인 모서리", sub="막대 왼끝에서 이웃 쪽으로 자라는 4분원 브래킷",
        moves=[f"토막 대신 막대 왼끝 모서리에 오목한 4분원(반지름 {R_FIL})을 붙인다: 위 막대는 아래로, 아래 막대는 위로, 가운데는 양쪽으로.",
               "곡선의 끝은 왼쪽 선 위에서 뾰족하게 끝난다: 굵은 산세리프에서 팔이 기둥에 붙는 자리의 브래킷을 기둥 없이 남긴 것.",
               "반지름 60은 붓 자국·장식 세리프처럼 보여 45로 되돌렸다(아래 작은 그림).",
               "곡선은 32px 이하에서 회색 얼룩이 되므로(32px에서 반지름 1.75px) 작은 판은 1×1px 혹(52×50 단위)으로 바꿨다."],
        check=[f"반지름 {R_FIL}/막대 굵기 {r1(T_BAR)} = {R_FIL / T_BAR:.2f}, 240px에서 {R_FIL * 240 / CAP:.0f}px, 64px에서 {R_FIL * 56 / CAP:.1f}px.",
               "작은 판 16·18px: 혹 1×1 넷, 끊김 2·2. 24px: 혹 1×1."],
        risk="64px에서도 곡선은 회색 픽셀 몇 개로만 남아(②의 64 큰 판), 큰 판과 작은 판이 서로 다른 마크처럼 보일 수 있다."),
    "c3": dict(name="C3 · 한쪽만", sub="위·아래 막대에만 안쪽 뒤꿈치(⌐ · L), 가운데는 막대만",
        moves=["E의 윤곽을 정하는 왼쪽 위·아래 모서리에만 흔적을 둔다. 둘 사이 기둥은 눈이 잇는다.",
               f"뒤꿈치는 C1과 같은 크기: 큰 판 높이 {H_MIN}, 작은 판 {H_SMALL}, 폭 {r1(SW)}.",
               "가운데 막대에만 토막을 두는 안(├)도 그렸다. 16·18px에서 ≡ 가운데에 점이 붙은 것처럼 보이고 E의 윤곽이 생기지 않아 버렸다(아래 작은 그림).",
               "흔적이 넷에서 둘로 줄었다."],
        check=[f"뒤꿈치 {H_MIN}/속공간 196 = {H_MIN / 196:.2f}(큰 판), {H_SMALL}/196 = {H_SMALL / 196:.2f}(작은 판).",
               "16·18px 픽셀: 뒤꿈치 2×1 둘, 가운데 막대 9×2만. 64px: 뒤꿈치 10×1."],
        risk="흔적이 둘뿐이라 16·18px에서 [자 괄호나 목록 아이콘으로 읽힐 여지가 C1보다 크다."),
}
DROPPED = {"c1": [("c1_12", "토막 12: 흠처럼 보임")], "c2": [("c2_60", "반지름 60: 장식처럼 보임")], "c3": [("c3_mid", "가운데만(├)")]}

def img(name, S, k=1, cls="px"):
    return f'<img class="{cls}" src="../assets/logo/three-strokes/px/{name}.png" width="{S * k}" height="{S * k}" alt="">'
def grid(name, S, k, label):
    return f'<figure class="g"><div class="mag" style="width:{S * k}px;height:{S * k}px;--k:{k}px">{img(name, S, k)}</div><figcaption>{label}</figcaption></figure>'

def column(vid, th):
    t = THEMES[th]; n = NOTES[vid]; o = []
    o.append(f'<section class="col"><h2>{n["name"]}</h2><p class="sub">{n["sub"]}</p>')
    o.append('<div class="row r1"><span class="rl">① 크게 · 대문자 높이 240px (큰 판)</span><div class="pair">')
    for bg, ink, nm in [("#ebeae6", "#111111", "종이"), ("#161615", "#f3f3f0", "잉크")]:
        o.append(f'<div class="bigbox" style="background:{bg}">{big_svg(V[vid]["display"], 240 * (CAP + 140) / CAP, ink)}<span class="tag" style="color:{"#45453f" if nm == "종이" else "#c4c4bd"}">{nm}</span></div>')
    o.append('</div></div>')
    o.append('<div class="row r2"><span class="rl">② 실제 크기 1× · 16 18 24 32(작은 판) · 64(큰 판)</span>')
    for th2, bg in [("light", "#ebeae6"), ("dark", "#161615")]:
        o.append(f'<div class="strip" style="background:{bg}">' + "".join(f'<div class="s1">{img(f"c-{vid}-{S}-{th2}", S)}<i style="color:{"#45453f" if th2 == "light" else "#c4c4bd"}">{S}</i></div>' for S in PLACE) + '</div>')
    o.append(f'<div class="grids" style="background:{t["panel"]}">' + grid(f"c-{vid}-16-{th}", 16, 12, "16 · 작은 판") + grid(f"c-{vid}-18-{th}", 18, 10, "18 · 작은 판")
             + grid(f"c-{vid}-24-{th}", 24, 8, "24 · 작은 판") + grid(f"c-{vid}-32-{th}", 32, 6, "32 · 작은 판")
             + grid(f"c-{vid}-64-{th}", 64, 3, "64 · 큰 판") + grid(f"c-{vid}-64small-{th}", 64, 3, "64 · 작은 판을 키우면") + '</div>')
    o.append(f'<p class="pxnote">{PXNOTE[vid]}</p></div>')
    # in place
    def tab(icon): return f'<div class="tabs" style="background:{t["tab"]}"><div class="tab" style="background:{t["tabon"]};color:{t["text"]}">{icon}<span>Intercut No.14 — Easel</span><b>×</b></div></div>'
    def head(icon): return f'<div class="ochead" style="background:{t["panel"]};color:{t["text"]}"><span class="ic">{icon}</span><span class="proj">Intercut No.14{img(f"c-ez-chev-{th}", 18)}</span><span class="ic">{img(f"c-ez-panel-{th}", 18)}</span></div>'
    o.append('<div class="row r3"><span class="rl">③ 놓일 자리 · 탭 16px, 앱 머리 18px — 왼쪽은 마크만, 오른쪽은 지금의 둥근 타일 안</span>')
    o.append(f'<div class="place" style="background:{t["bg"]}"><div class="pc">{tab(img(f"c-{vid}-16-{th}", 16))}{head(img(f"c-{vid}-18-{th}", 18))}</div>'
             f'<div class="pc">{tab(img(f"c-{vid}-tile16-{th}", 16))}{head(img(f"c-{vid}-tile18-{th}", 18))}</div></div>')
    o.append(f'<div class="tiles" style="background:{t["panel"]}"><div class="t1">{img(f"c-{vid}-tile32-{th}", 32)}{img(f"c-{vid}-tile18-{th}", 18)}{img(f"c-{vid}-tile16-{th}", 16)}<i>타일 32 · 18 · 16, 1×</i></div>'
             + grid(f"c-{vid}-tile16-{th}", 16, 8, "타일 16 ×8") + grid(f"c-{vid}-tile18-{th}", 18, 8, "타일 18 ×8") + '</div>')
    o.append('<p class="pxnote">타일: 32 격자 반지름 7, 지금 파비콘의 색. 마크 대문자 높이 12px(16·18), 20px(32). 막대 8·8·9 × 2, 틈 3·3</p></div>')
    # confusion
    nb = [(f"c-md-menu-{th}", "메뉴"), (f"c-md-list-{th}", "목록"), (f"c-ez-textleft-{th}", "왼쪽 정렬")]
    def bar(first, k=1):
        items = [(first, "마크")] + nb
        lab = (lambda l: f'<i>{l}</i>') if k > 1 else (lambda l: "")
        return f'<div class="bar" style="background:{t["panel"]}">' + "".join(f'<span class="ib{" z" if k > 1 else ""}">{img(nm, 18, k)}{lab(l)}</span>' for nm, l in items) + '</div>'
    o.append('<div class="row r4"><span class="rl">④ 혼동 시험 · 18px, 메뉴·목록(Material Icons)과 Easel의 왼쪽 정렬 옆</span>')
    o.append(f'<div class="tool" style="background:{t["bg"]}"><div class="pair2"><div><em>마크만</em>{bar(f"c-{vid}-18-{th}")}</div><div><em>타일 안</em>{bar(f"c-{vid}-tile18-{th}")}</div></div>'
             f'<em>같은 줄 ×4</em>{bar(f"c-{vid}-18-{th}", 4)}{bar(f"c-{vid}-tile18-{th}", 4)}</div></div>')
    # squint
    o.append('<div class="row r5"><span class="rl">⑤ 흐리게 보기 · 240px 큰 판에 가우스 흐림 14px(높이의 6%)</span><div class="pair">')
    for bg, ink in [("#ebeae6", "#111111"), ("#161615", "#f3f3f0")]:
        o.append(f'<div class="bigbox sq" style="background:{bg}">{big_svg(V[vid]["display"], 240 * (CAP + 140) / CAP, ink, blur=14)}</div>')
    o.append('</div></div>')
    # wordmark
    o.append('<div class="row r6"><span class="rl">⑥ 워드마크 · 글자 크기 28px(작은 판), 120px(큰 판)</span>')
    o.append(f'<div class="wm" style="background:{t["bg"]}">{word_svg(V[vid]["small"], 28, t["ink"])}{word_svg(V[vid]["display"], 120, t["ink"])}'
             f'{beside_svg(V[vid]["small"], 28, t["ink"])}{beside_svg(V[vid]["display"], 72, t["ink"])}'
             f'<p class="wmnote">마크 왼쪽 여백 {E_LSB}(E 그대로), 마크 오른끝–a 윤곽 {RSB}, 옆에 둘 때 마크–E {GAP_BESIDE}. 아래 줄은 72px. 단위 1/1000.</p></div></div>')
    # notes
    o.append('<div class="notes"><h3>설계 결정</h3><ol class="mv">' + "".join(f"<li>{m}</li>" for m in n["moves"]) + '</ol>')
    o.append('<h3>검산</h3><ul class="ck">' + "".join(f"<li>{m}</li>" for m in n["check"]) + '</ul>')
    if vid in DROPPED:
        o.append('<div class="dropped">' + "".join(
            f'<figure><div class="dr" style="background:{t["bg"]}">{big_svg(V[d]["display"], 120, t["ink"])}{img(f"c-{d}-18-{th}", 18)}{img(f"c-{d}-18-{th}", 18, 4)}</div><figcaption>버림 · {lab}</figcaption></figure>'
            for d, lab in DROPPED[vid]) + '</div>')
    o.append(f'<p class="risk"><b>위험</b> {n["risk"]}</p></div></section>')
    return "".join(o)

CW = 640; W = 64 * 2 + 4 * CW + 3 * 40
def board(th):
    t = THEMES[th]; dark = th == "dark"; gl = "rgba(255,255,255,.14)" if dark else "rgba(0,0,0,.13)"
    css = f"""
html,body{{width:{W}px;height:auto;overflow:visible;margin:0;background:{t["bg"]};color:{t["text"]}}}
.lb{{box-sizing:border-box;padding:56px 64px 64px;font-family:-apple-system,"Apple SD Gothic Neo",Pretendard,sans-serif;font-size:16px;line-height:1.55}}
.lb *{{box-sizing:border-box}}
.lb h1{{margin:0;font-size:40px;line-height:1.2;font-weight:700;letter-spacing:-0.02em}}
.q{{margin:14px 0 0;font-size:19px;max-width:2200px}}
.lic{{margin:10px 0 0;font-size:15px;color:{t["muted"]}}}
.cols{{display:grid;grid-template-columns:repeat(4,{CW}px);gap:40px;margin-top:44px;align-items:start}}
.col h2{{margin:0;font-size:28px;line-height:1.25}}
.sub{{margin:6px 0 0;font-size:17px;color:{t["muted"]}}}
.row{{margin-top:28px}}
.rl{{display:block;font-size:17px;font-weight:600;color:{t["text"]};margin-bottom:10px}}
.pair{{display:grid;grid-template-columns:1fr 1fr;gap:8px}}
.bigbox{{position:relative;height:330px;border-radius:12px;display:grid;place-items:center;overflow:hidden;box-shadow:inset 0 0 0 1px {t["line"]}}}
.bigbox .tag{{position:absolute;left:12px;bottom:8px;font-size:15px}}
.strip{{display:flex;align-items:flex-end;gap:24px;padding:16px;border-radius:10px;margin-bottom:6px;box-shadow:inset 0 0 0 1px {t["line"]}}}
.s1{{display:flex;flex-direction:column;align-items:center;gap:6px}}.s1 i{{font-style:normal;font-size:15px}}
img.px{{image-rendering:pixelated;display:block}}
.grids{{display:grid;grid-template-columns:repeat(3,192px);gap:16px 20px;padding:14px 12px;border-radius:10px}}
.g{{margin:0}}.g figcaption{{font-size:15px;color:{t["text"]};margin-top:4px}}
.mag{{position:relative;background:{t["bg"]}}}.tiles .mag{{background:{t["panel"]}}}
.mag::after{{content:"";position:absolute;inset:0;background-image:linear-gradient(to right,{gl} 1px,transparent 1px),linear-gradient(to bottom,{gl} 1px,transparent 1px);background-size:var(--k) var(--k);pointer-events:none}}
.pxnote{{margin:10px 0 0;font:15px/1.5 ui-monospace,"SF Mono",Menlo,monospace;color:{t["text"]}}}
.place{{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:12px;border-radius:10px}}.pc{{display:flex;flex-direction:column;gap:12px}}
.tabs{{display:flex;padding:8px 8px 0;border-radius:8px 8px 0 0}}
.tab{{display:flex;align-items:center;gap:8px;height:36px;padding:0 10px;border-radius:8px 8px 0 0;font-size:14px;width:100%}}
.tab span{{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}.tab b{{font-weight:400;opacity:.7}}
.ochead{{display:flex;align-items:center;gap:4px;height:36px;padding:0 8px;border-radius:12px;box-shadow:0 1px 2px rgba(0,0,0,.06),0 0 0 1px {t["line"]}}}
.ochead .ic{{width:28px;height:28px;display:grid;place-items:center}}
.ochead .proj{{flex:1;display:flex;align-items:center;gap:2px;font-size:14px;font-weight:600}}
.tiles{{display:grid;grid-template-columns:1fr 128px 144px;gap:20px;align-items:end;padding:14px 12px;border-radius:10px;margin-top:8px}}
.t1{{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap}}.t1 i{{font-style:normal;font-size:15px;width:100%}}
.tool{{padding:14px 16px;border-radius:10px}}.tool em{{display:block;font-style:normal;font-size:15px;color:{t["muted"]};margin:0 0 6px}}
.pair2{{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:14px}}
.bar{{display:inline-flex;gap:4px;padding:4px;border-radius:10px;box-shadow:0 0 0 1px {t["line"]};margin-bottom:8px}}
.ib{{width:28px;height:28px;display:grid;place-items:center}}
.ib.z{{width:auto;height:auto;padding:8px 12px 4px;display:flex;flex-direction:column;align-items:center;gap:4px}}.ib.z i{{font-style:normal;font-size:15px;color:{t["muted"]}}}
.wm{{padding:18px 20px;border-radius:10px;display:flex;flex-direction:column;gap:14px;align-items:flex-start}}.wm svg{{display:block}}
.wmnote{{margin:0;font-size:15px;color:{t["muted"]}}}
.notes{{margin-top:30px;padding:22px 24px;border-radius:12px;background:{t["panel"]}}}
.notes h3{{margin:0 0 8px;font-size:18px}}.notes h3+ol,.notes h3+ul{{margin:0 0 18px}}
.mv{{padding:0;list-style:none;counter-reset:m;display:grid;gap:8px}}
.mv li{{counter-increment:m;display:grid;grid-template-columns:26px 1fr;gap:10px;font-size:16px}}
.mv li::before{{content:counter(m);width:24px;height:24px;border-radius:50%;background:{t["text"]};color:{t["panel"]};font:700 14px/24px -apple-system,sans-serif;text-align:center}}
.ck{{padding:0 0 0 18px;margin:0;font-size:16px;display:grid;gap:6px}}
.dropped{{display:flex;flex-wrap:wrap;gap:12px;margin:0 0 16px}}.dropped figure{{margin:0}}
.dr{{display:flex;align-items:center;gap:14px;padding:8px 14px;border-radius:8px}}.dropped figcaption{{font-size:15px;color:{t["muted"]};margin-top:4px}}
.risk{{margin:0;font-size:16px;padding-top:14px;border-top:1px solid {t["line"]}}}.risk b{{margin-right:6px}}
"""
    h = [f'<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="board-size" content="{W}x{{H}}">\n'
         f'<title>Logo · C refine{" · dark" if dark else ""}</title>\n'
         f'<!-- Generated by docs/design/assets/logo/three-strokes/build_c.py. Outlines from Instrument Sans (SIL OFL 1.1, see OFL-InstrumentSans.txt there). -->\n'
         f'<style>{css}</style>\n</head>\n<body{" class=\"dark\"" if dark else ""}>\n<div class="lb">']
    h.append(f'<h1>로고 · C 다듬기 — 세 획이 먼저{" · 어두운 바탕" if dark else ""}</h1><p class="q">{Q}</p>')
    h.append('<p class="lic">글꼴: Instrument Sans (© 2022 The Instrument Sans Project Authors), SIL Open Font License 1.1. 혼동 시험의 메뉴·목록은 Material Icons(Apache 2.0)를 24에서 18px로 줄인 그대로, 왼쪽 정렬은 Easel 앱 아이콘 textLeft. 제안이며 적용 전(2026-12-05).</p>')
    h.append('<div class="cols">' + "".join(column(v, th) for v in COLS) + '</div></div>\n</body>\n</html>\n')
    return "".join(h)

for th in THEMES:
    (SCREENS / ("logo-c-refine.html" if th == "light" else "logo-c-refine-dark.html")).write_text(board(th))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": W, "height": 1000}); heights = {}
    for name in ["logo-c-refine.html", "logo-c-refine-dark.html"]:
        f = SCREENS / name; pg.goto(f.as_uri()); pg.wait_for_timeout(300)
        heights[name] = pg.evaluate("Math.ceil(document.querySelector('.lb').getBoundingClientRect().height)")
        f.write_text(f.read_text().replace("{H}", str(heights[name])))
    b.close()
print(W, heights)
