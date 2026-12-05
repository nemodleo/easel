# AI-generated with Claude Code, 2026-12-05, for Hyun Park's review
# Builds the "세 획" logo comparison boards (docs/design/screens/logo-three-strokes*.html) and their pixel rasters (px/*.png).
# Outlines: the E (and a, s, e, l) of Instrument Sans, instance wght 600 / wdth 100, read with fontTools.
# Instrument Sans is © 2022 The Instrument Sans Project Authors, SIL Open Font License 1.1 (OFL-InstrumentSans.txt next to this file).
# The font file itself is not in the repo; pass its path:
#   python3 build.py /path/to/InstrumentSans[wdth,wght].ttf
# Needs fontTools and Playwright (Chromium) in that Python. Pixel rasters are what Chromium draws at 1x.
import json, sys, os, base64
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
SCREENS = ROOT / "docs/design/screens"
PX = HERE / "px"
PX.mkdir(exist_ok=True)

font = instantiateVariableFont(TTFont(sys.argv[1]), {"wght": 600, "wdth": 100})
GS = font.getGlyphSet(); CMAP = font.getBestCmap(); HMTX = font["hmtx"]
CAP = 720

def glyph(ch):
    g = GS[CMAP[ord(ch)]]; r = RecordingPen(); g.draw(r)
    p = SVGPathPen(None); tp = TransformPen(p, (1, 0, 0, -1, 0, 0))  # y down, baseline at 0
    for op, a in r.value: getattr(tp, op)(*a)
    return p.getCommands(), HMTX[CMAP[ord(ch)]]

# ---------------------------------------------------------------- the E, measured from the glyph (font units, y up)
rec = RecordingPen(); GS[CMAP[ord("E")]].draw(rec)
contours, cur = [], []
for op, a in rec.value:
    if op == "moveTo": cur = [a[0]]
    elif op == "lineTo": cur.append(a[0])
    elif op == "closePath": contours.append(cur)
boxes = [(min(p[0] for p in c), min(p[1] for p in c), max(p[0] for p in c), max(p[1] for p in c)) for c in contours]
stem = min(boxes, key=lambda b: b[0])                      # (62, 0, 192, 720)
arms = sorted([b for b in boxes if b != stem], key=lambda b: -b[1])  # top, middle, bottom
L = stem[0]                                                # left edge of the stem: arms are pulled to it
TOP, MID, BOT = [(0, b[1], b[2] - L, b[3]) for b in arms]
E_ADV, E_LSB = HMTX[CMAP[ord("E")]]
M = dict(stem_w=stem[2] - stem[0], top=TOP, mid=MID, bot=BOT)

def r2(v): return round(v, 1)

# ---------------------------------------------------------------- variants: rects in font units (x0, y0, x1, y1), y up, cap 720
# hint16: hand-hinted pixels for the 14 px cap used at 16 (tab) and 18 (app): (col, row, w, h), row 0 = top of the cap
ONE_L = TOP[2]; T = TOP[3] - TOP[1]
ONE = [(0, CAP - T, ONE_L, CAP), (0, (CAP - T) / 2, ONE_L, (CAP + T) / 2), (0, 0, ONE_L, T)]
A = [TOP, MID, BOT]
LEDGE_T = round(T * 1.4); LEDGE_L = round(ONE_L * 1.22)
B = [TOP, MID, (0, 0, LEDGE_L, LEDGE_T)]
SW = M["stem_w"]; BRK = 110
up_c = (MID[3] + TOP[1]) / 2; lo_c = (BOT[3] + MID[1]) / 2
OV = 20  # stubs run 20 units into their bar so the large drawings show no anti-aliased seam where two rects meet
C = A + [(0, up_c + BRK / 2, SW, TOP[1] + OV), (0, MID[3] - OV, SW, up_c - BRK / 2), (0, lo_c + BRK / 2, SW, MID[1] + OV), (0, BOT[3] - OV, SW, lo_c - BRK / 2)]
# tried and dropped (drawn small on the board)
B_LEFT = [(52, TOP[1], TOP[2] + 52, TOP[3]), (52, MID[1], MID[2] + 52, MID[3]), (0, 0, LEDGE_L - 20, LEDGE_T)]
C_HAIR = A + [(0, 0, 30, CAP)]
C_STEN = A + [(0, up_c + 26, SW, TOP[1] + 20), (0, lo_c + 26, SW, up_c - 26), (0, BOT[3] - 20, SW, lo_c - 26)]

H16 = {
    "one": [(0, 0, 10, 2), (0, 6, 10, 2), (0, 12, 10, 2)],
    "a": [(0, 0, 10, 2), (0, 6, 9, 2), (0, 12, 10, 2)],
    "b": [(0, 0, 10, 2), (0, 6, 9, 2), (0, 11, 12, 3)],
    "c": [(0, 0, 10, 2), (0, 6, 9, 2), (0, 12, 10, 2), (0, 2, 2, 1), (0, 5, 2, 1), (0, 8, 2, 1), (0, 11, 2, 1)],
    "b_left": [(1, 0, 10, 2), (1, 6, 9, 2), (0, 11, 12, 3)],
    "c_hair": [(0, 0, 10, 2), (0, 6, 9, 2), (0, 12, 10, 2), (0, 0, 1, 14)],
    "c_sten": [(0, 0, 10, 2), (0, 6, 9, 2), (0, 12, 10, 2), (0, 2, 2, 2), (0, 5, 2, 4), (0, 10, 2, 2)],
}
RECTS = {"one": ONE, "a": A, "b": B, "c": C, "b_left": B_LEFT, "c_hair": C_HAIR, "c_sten": C_STEN}

def width(rs): return max(r[2] for r in rs) - min(r[0] for r in rs)

def snap(rs, cap_px):
    """auto-snap for 24/32/64: bars keep one rounded thickness, other edges round to the pixel; returns pixel rects (col,row,w,h)"""
    s = cap_px / CAP; ymap = {}
    for r in rs:
        h = r[3] - r[1]
        if r[2] - r[0] > h:  # a bar
            top = round((CAP - r[3]) * s); t = max(1, round(h * s))
            ymap.setdefault(r[3], top); ymap.setdefault(r[1], top + t)
    out = []
    x0min = min(r[0] for r in rs)
    for r in rs:
        y_top = ymap.get(r[3], round((CAP - r[3]) * s)); y_bot = ymap.get(r[1], round((CAP - r[1]) * s))
        x0 = round((r[0] - x0min) * s); x1 = round((r[2] - x0min) * s)
        out.append((x0, y_top, x1 - x0, y_bot - y_top))
    return out

SIZES = [(16, 14, 1), (18, 14, 2), (24, 20, 2), (32, 28, 2), (64, 56, 4)]  # size, cap px, top margin

def px_svg(cells, S, top, ink):
    w = max(c[0] + c[2] for c in cells); ox = (S - w) // 2
    body = "".join(f'<rect x="{c[0] + ox}" y="{c[1] + top}" width="{c[2]}" height="{c[3]}"/>' for c in cells)
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{S}" height="{S}" viewBox="0 0 {S} {S}" shape-rendering="crispEdges" fill="{ink}">{body}</svg>'

def plain_svg(rs, S, cap_px, top, ink):
    """the outline scaled straight, no hinting (what an exported SVG gives at this size)"""
    s = cap_px / CAP; w = width(rs) * s; ox = (S - w) / 2; x0min = min(r[0] for r in rs)
    body = "".join(f'<rect x="{ox + (r[0] - x0min) * s:.3f}" y="{top + (CAP - r[3]) * s:.3f}" width="{(r[2] - r[0]) * s:.3f}" height="{(r[3] - r[1]) * s:.3f}"/>' for r in rs)
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{S}" height="{S}" viewBox="0 0 {S} {S}" fill="{ink}">{body}</svg>'

def big_svg(rs, h_px, ink, pad=70, box_w=None):
    x0 = min(r[0] for r in rs); x1 = max(r[2] for r in rs)
    vb_w = (box_w if box_w else (x1 - x0)) + 2 * pad; vb_h = CAP + 2 * pad
    cx = (vb_w - (x1 - x0)) / 2 - x0
    body = "".join(f'<rect x="{r[0] + cx:.1f}" y="{pad + CAP - r[3]:.1f}" width="{r[2] - r[0]:.1f}" height="{r[3] - r[1]:.1f}"/>' for r in rs)
    return f'<svg width="{h_px * vb_w / vb_h:.0f}" height="{h_px}" viewBox="0 0 {vb_w:.1f} {vb_h}" fill="{ink}">{body}</svg>'

# ---------------------------------------------------------------- the current placeholder
FAV = (ROOT / "site/favicon.svg").read_text()
FAV_LIGHT = FAV.split("@media")[0].rstrip() + "</style>" + FAV.split("</style>")[1]
FAV_DARK = FAV_LIGHT.replace("#ebeae6", "#232322").replace("#111111", "#f3f3f0")

# ---------------------------------------------------------------- neighbours for the confusion row (all 18 px)
MD_MENU = "M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"            # Material Icons "menu", Apache 2.0
MD_LIST = "M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"  # Material Icons "list"
EASEL_TEXTLEFT = "M3 5.5H15M3 9.5H11M3 13.5H13"                      # app/src/iconPaths.ts textLeft
def md(d, ink): return f'<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="{ink}"><path d="{d}"/></svg>'
def ez(d, ink): return f'<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="{ink}" stroke-width="1" stroke-linecap="butt"><path d="{d}"/></svg>'
EZ_PANEL = "M3 3.5H15A0.5 0.5 0 0 1 15.5 4V14A0.5 0.5 0 0 1 15 14.5H3A0.5 0.5 0 0 1 2.5 14V4A0.5 0.5 0 0 1 3 3.5ZM6.5 3.5V14.5"
EZ_CHEV = "M5.5 7L9 10.5L12.5 7"

THEMES = {"light": dict(ink="#111111", bg="#ebeae6", panel="#ffffff", text="#111111", muted="#5c5c58", line="#dddcd6", tab="#dfded9", tabon="#ffffff"),
          "dark": dict(ink="#f3f3f0", bg="#161615", panel="#232322", text="#f3f3f0", muted="#a9a9a3", line="#383835", tab="#1d1d1c", tabon="#2c2c2a")}

# ---------------------------------------------------------------- rasters: Chromium at 1x, transparent background
jobs = {}  # name -> (svg markup, size)
for th, t in THEMES.items():
    ink = t["ink"]
    for vid in ["one", "a", "b", "c", "b_left", "c_hair", "c_sten"]:
        for S, cp, top in SIZES:
            cells = H16[vid] if S in (16, 18) else snap(RECTS[vid], cp)
            jobs[f"{vid}-{S}-{th}"] = (px_svg(cells, S, top, ink), S)
        jobs[f"{vid}-16plain-{th}"] = (plain_svg(RECTS[vid], 16, 14, 1, ink), 16)
    for S, _, _ in SIZES:
        # as an <img>, like a tab draws it: the file's own <style> must not reach the other rasters on the page
        fav64 = base64.b64encode((FAV_LIGHT if th == "light" else FAV_DARK).encode()).decode()
        jobs[f"now-{S}-{th}"] = (f'<img src="data:image/svg+xml;base64,{fav64}" width="{S}" height="{S}" style="display:block">', S)
    jobs[f"md-menu-{th}"] = (md(MD_MENU, ink), 18); jobs[f"md-list-{th}"] = (md(MD_LIST, ink), 18)
    jobs[f"ez-textleft-{th}"] = (ez(EASEL_TEXTLEFT, ink), 18)
    jobs[f"ez-panel-{th}"] = (ez(EZ_PANEL, ink), 18); jobs[f"ez-chev-{th}"] = (ez(EZ_CHEV, t["muted"]), 18)

from playwright.sync_api import sync_playwright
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

# ---------------------------------------------------------------- wordmarks (outlines)
WM = {ch: glyph(ch) for ch in "Easel"}
KERN = {"Ea": -26, "as": -10, "se": 18, "el": 0}  # from the font's GPOS kern feature
def word_paths(first_rects=None, first_rsb=None):
    """returns (svg body in font units y-down, total advance). first_rects replaces the E; lsb is the E's own (62)."""
    x = 0; out = []
    if first_rects is None:
        d, (adv, lsb) = WM["E"]; out.append(f'<path transform="translate({x} 0)" d="{d}"/>'); x += adv + KERN["Ea"]
    else:
        x0 = min(r[0] for r in first_rects); w = width(first_rects)
        out.append("".join(f'<rect x="{E_LSB + r[0] - x0:.1f}" y="{-r[3]:.1f}" width="{r[2] - r[0]:.1f}" height="{r[3] - r[1]:.1f}"/>' for r in first_rects))
        x += E_LSB + w + first_rsb - WM["a"][1][1]  # rsb measured to the a's outline: subtract the a's own lsb
    for prev, ch in zip("asel", "asel"[1:] + " "):
        d, (adv, lsb) = WM[prev]; out.append(f'<path transform="translate({x:.1f} 0)" d="{d}"/>'); x += adv + KERN.get(prev + ch, 0)
    return "".join(out), x

def word_svg(body, adv, fs, ink, left=0):
    top, bot = 760, 40
    return f'<svg width="{(adv + left) * fs / 1000:.1f}" height="{(top + bot) * fs / 1000:.1f}" viewBox="{-left} {-top} {adv + left} {top + bot}" fill="{ink}">{body}</svg>'

RSB = {"one": 40, "a": 40, "b": 30, "c": 40}  # mark-to-a, by eye at 120 px (outline to outline); the E itself gives 50 - 26 = 24 to the a's box
GAP_BESIDE = 300  # mark, then the normal wordmark: gap in font units (0.42 of the cap)

def beside_svg(rs, fs, ink):
    body, adv = word_paths()
    x0 = min(r[0] for r in rs); w = width(rs); shift = w + GAP_BESIDE
    mark = "".join(f'<rect x="{r[0] - x0:.1f}" y="{-r[3]:.1f}" width="{r[2] - r[0]:.1f}" height="{r[3] - r[1]:.1f}"/>' for r in rs)
    return f'<svg width="{(adv + shift) * fs / 1000:.1f}" height="{800 * fs / 1000:.1f}" viewBox="0 -760 {adv + shift} 800" fill="{ink}">{mark}<g transform="translate({shift - E_LSB} 0)">{body}</g></svg>'

# ---------------------------------------------------------------- text
def bars_line(vid):
    cells = H16[vid]; bars = [c for c in cells if c[2] > c[3]]
    return bars
Q = ("이 판이 묻는 것: Easel의 E에서 기둥을 빼 세 획(三)으로 만들면, 16px 브라우저 탭과 18px 앱 칸에서 여전히 Easel의 E로 읽히는가, "
     "아니면 메뉴 아이콘(≡)으로 읽히는가. 다섯 열은 같은 다섯 줄을 같은 순서로 그렸다: ① 크게 ② 실제 크기와 픽셀 ③ 놓일 자리 ④ 혼동 시험 ⑤ 워드마크. "
     "1·A·B·C의 획은 Instrument Sans SemiBold(600)의 E 윤곽에서 잰 값이다(1은 막대 그대로가 기준이라 길이만 E에서 땄다).")

COLS = [
    dict(id="now", name="0 · 지금", sub="site/favicon.svg — 둥근 사각에 시스템 글꼴 E",
         moves=["둥근 사각(32 격자에 반지름 7) 바탕 위에 글자 E 하나.",
                "글자는 SVG 안의 살아 있는 텍스트: -apple-system 계열 22/32, 굵기 600. 기기에 깔린 글꼴이 곧 모양이다.",
                "prefers-color-scheme로 바탕·글자 두 벌(#ebeae6/#111, #232322/#f3f3f0)."],
         check=["16px: 글자 높이 약 8px(22×0.5×0.72), 세로획 약 1.4px라 가장자리가 회색으로 번진다(셋째 줄 확대).",
                "바탕 사각이 탭 색과 거의 같아(#ebeae6 대 탭 #dfded9) 16px에서는 글자만 남는다."],
         risk="시스템 글꼴 글자라 이미 거절된 꼴이고, 맥·윈도·리눅스마다 다른 E가 그려진다."),
    dict(id="one", name="1 · 세 줄 그대로", sub="같은 막대 셋 — 말한 그대로의 기준선",
         moves=[f"막대 셋을 같은 길이·같은 굵기·같은 간격으로 둔다. 이 열만 사각형을 직접 그렸다.",
                f"길이는 E 윗팔({r2(ONE_L)}), 굵기는 E 가로획({r2(T)}) — 다른 열과 같은 상자에서 비교되게.",
                "16px: 상자 10×14를 위 1·아래 1 여백에 두고, 좌우 3px로 가운데."],
         check=[f"길이/높이 {ONE_L / CAP:.3f}, 굵기/높이 {T / CAP:.3f}, 위·아래 틈 {r2((CAP - 3 * T) / 2)} = {r2((CAP - 3 * T) / 2)}.",
                "16px 손질: 막대 길이 10·10·10, 굵기 2·2·2, 틈 4·4 (2+4+2+4+2 = 14)."],
         risk="18px 툴바에서 메뉴 아이콘과 막대 수·굵기·간격이 같다. Tesla의 E, Ξ, ☰과 같은 꼴."),
    dict(id="a", name="A · 짧은 가운데 획", sub="E의 비례 그대로, 기둥만 지움",
         moves=[f"Instrument Sans 600의 E에서 기둥 윤곽(x {r2(stem[0])}–{r2(stem[2])})만 지우고, 세 팔을 기둥 왼끝으로 당겨 왼끝을 맞춘다.",
                f"팔 길이는 글리프 그대로: 위 {r2(TOP[2])} · 가운데 {r2(MID[2])} · 아래 {r2(BOT[2])} (1 : {MID[2] / TOP[2]:.3f} : {BOT[2] / TOP[2]:.3f}). 가운데가 가장 짧고 아래가 가장 길다.",
                f"가운데 팔 높이도 글리프 그대로: 중심 {r2((MID[1] + MID[3]) / 2)}(한가운데 360보다 위), 그래서 아래 속공간 {r2(MID[1] - BOT[3])} > 위 {r2(TOP[1] - MID[3])}.",
                "16px 손질: 가운데만 1px 짧게 남기고, 아래 팔이 가장 긴 차이(0.2px)와 속공간 차이(0.4px)는 버렸다."],
         check=[f"굵기 위 {r2(TOP[3] - TOP[1])} · 가운데 {r2(MID[3] - MID[1])} · 아래 {r2(BOT[3] - BOT[1])} (높이의 0.14), 기둥 {r2(SW)}.",
                "16px: 길이 10·9·10, 굵기 2·2·2, 틈 4·4. 32px(대문자 28)에서 길이 20·19·20, 틈 8·8로 돌아온다."],
         risk="16·18px에서는 가운데가 1px 짧은 ≡. Easel 앱의 '왼쪽 정렬' 아이콘(12·8·10, 왼끝 맞춤)과 같은 문법이다."),
    dict(id="b", name="B · 받침", sub="아래 획 = 이젤의 턱(캔버스가 얹히는 받침)",
         moves=["윗팔·가운데 팔은 A와 같다(글리프 길이·높이 그대로).",
                f"아래 획을 받침으로: 굵기 ×1.40({LEDGE_T}), 길이 ×1.22({LEDGE_L}). 왼끝은 맞춘 채 오른쪽으로만 낸다.",
                f"가운데 팔은 글리프 높이에 두어, 받침 위 틈({r2(MID[1] - LEDGE_T)})이 위 틈({r2(TOP[1] - MID[3])})보다 좁다: 판이 턱에 얹힌 간격.",
                "글자에 이미 있는 성질(아래 팔이 가장 길다)을 키운 것이라 E의 순서는 그대로다."],
         check=[f"받침/윗팔 길이 {LEDGE_L / ONE_L:.2f}, 받침/가로획 굵기 {LEDGE_T / T:.2f}.",
                "16px: 길이 10·9·12, 굵기 2·2·3, 틈 4·3 (2+4+2+3+3 = 14). 상자 12×14, 좌우 2px.",
                "버린 것: 받침이 왼쪽으로도 1px 나오는 안 — 16px에서 줄 맞춤 실수로 보였다(아래 작은 그림)."],
         risk="막대그래프·정렬(sort) 아이콘으로 읽힐 수 있고, '받침'이라는 뜻은 이름을 알아야 보인다."),
    dict(id="c", name="C · 기둥의 흔적", sub="기둥을 지우지 않고 토막으로 남김 (Γ · ⊢ · L)",
         moves=[f"기둥은 E 자신의 폭({r2(SW)})으로 남기고, 두 속공간 한가운데를 {BRK}씩 끊는다. 세 획이 기둥 토막을 하나씩 가진다.",
                "오른끝은 글리프의 네모 끝 그대로, 팔 길이·높이는 A와 같다.",
                f"끊는 폭 {BRK} = 16px에서 꼭 2px. 1px로 끊으면 1×에서 이어져 보여 그냥 E가 된다.",
                "16px 손질: 토막 높이 1 · 1+1 · 1px, 끊김 2 · 2px."],
         check=[f"토막: 위 {r2(TOP[1] - (up_c + BRK / 2))}, 가운데 위 {r2(up_c - BRK / 2 - MID[3])} · 아래 {r2(MID[1] - (lo_c + BRK / 2))}, 아래 {r2(lo_c - BRK / 2 - BOT[3])} (단위 1/1000).",
                "16px: 길이 10·9·10, 굵기 2, 기둥 토막 2px 폭, 끊김 2·2.",
                "버린 것: 1px 머리카락 기둥, 1px로 끊은 스텐실 — 둘 다 16px에서 그냥 E로 읽혀 세 획이 사라졌다. '왼끝 기둥 자름 + 오른끝 활자 끝'은 Instrument Sans가 양끝 모두 네모라 차이가 생기지 않았고, 세리프(Newsreader)로 해 보면 오른끝 부리가 기둥처럼 보여 뒤집힌 E(Ǝ)로 읽혔다."],
         risk="스텐실(상자·군용 글자) 느낌이 나고, 세 획보다 E가 먼저 읽혀 '三'이라는 생각은 약해진다."),
]
PXNOTE = {
    "now": "16px: 글자 높이 약 8px, 세로획 1~2px 사이에서 번짐(손질 없음)",
    "one": "16px 손질: 막대 길이 10·10·10, 굵기 2·2·2, 틈 4·4, 상자 10×14",
    "a": "16px 손질: 막대 길이 10·9·10, 굵기 2·2·2, 틈 4·4, 상자 10×14",
    "b": "16px 손질: 막대 길이 10·9·12, 굵기 2·2·3, 틈 4·3, 상자 12×14",
    "c": "16px 손질: 막대 길이 10·9·10, 굵기 2·2·2, 기둥 토막 폭 2·높이 1·(1+1)·1, 끊김 2·2",
}
DROPPED = {"b": [("b_left", B_LEFT, "받침 왼쪽으로도 1px")], "c": [("c_hair", C_HAIR, "머리카락 기둥 1px"), ("c_sten", C_STEN, "1px 스텐실")]}

def img(name, S, k=1, cls=""):
    return f'<img class="{cls}" src="../assets/logo/three-strokes/px/{name}.png" width="{S * k}" height="{S * k}" alt="">'

def grid(name, S, k, label):
    return (f'<figure class="g"><div class="mag" style="width:{S * k}px;height:{S * k}px;--k:{k}px">{img(name, S, k)}</div>'
            f'<figcaption>{label}</figcaption></figure>')

def big_now(th, h):
    return f'<img src="data:image/svg+xml;base64,{base64.b64encode((FAV_LIGHT if th == "light" else FAV_DARK).encode()).decode()}" width="{h}" height="{h}" alt="">'

def column(c, th):
    t = THEMES[th]; vid = c["id"]; o = []
    o.append(f'<section class="col"><h2>{c["name"]}</h2><p class="sub">{c["sub"]}</p>')
    # row 1: large on paper and ink
    o.append(f'<div class="row r1"><span class="rl">{"① 크게 · 파일을 240px로" if vid == "now" else "① 크게 · 대문자 높이 240px"}</span><div class="pair">')
    for bg, ink, nm in [("#ebeae6", "#111111", "종이"), ("#161615", "#f3f3f0", "잉크")]:
        inner = big_now("light" if nm == "종이" else "dark", 240) if vid == "now" else big_svg(RECTS[vid], 240 * (CAP + 140) / CAP, ink, box_w=620)
        o.append(f'<div class="bigbox" style="background:{bg}">{inner}<span class="tag" style="color:{"#5c5c58" if nm == "종이" else "#a9a9a3"}">{nm}</span></div>')
    o.append('</div></div>')
    # row 2: real sizes
    o.append('<div class="row r2"><span class="rl">② 실제 크기 1× · 16 18 24 32 64</span>')
    for th2, bg in [("light", "#ebeae6"), ("dark", "#161615")]:
        o.append(f'<div class="strip" style="background:{bg}">' + "".join(f'<div class="s1">{img(f"{vid}-{S}-{th2}", S, cls="px")}<i style="color:{"#5c5c58" if th2 == "light" else "#a9a9a3"}">{S}</i></div>' for S, _, _ in SIZES) + '</div>')
    o.append(f'<div class="grids" style="background:{t["panel"]}">')
    if vid == "now":
        o.append(grid(f"now-16-{th}", 16, 12, "16 · 파일 그대로"))
        o.append('<figure class="g"><div class="mag empty" style="width:192px;height:192px">손질한 판 없음</div><figcaption>16 · 손질 없음</figcaption></figure>')
        o.append(grid(f"now-18-{th}", 18, 10, "18"))
    else:
        o.append(grid(f"{vid}-16plain-{th}", 16, 12, "16 · 손질 전(윤곽 그대로)"))
        o.append(grid(f"{vid}-16-{th}", 16, 12, "16 · 손으로 손질"))
        o.append(grid(f"{vid}-18-{th}", 18, 10, "18 · 같은 픽셀, 여백 2"))
    o.append(grid(f"{vid}-24-{th}", 24, 8, "24")); o.append(grid(f"{vid}-32-{th}", 32, 6, "32")); o.append(grid(f"{vid}-64-{th}", 64, 3, "64"))
    o.append('</div>')
    o.append(f'<p class="pxnote">{PXNOTE[vid]}</p>')
    o.append('</div>')
    # row 3: in place
    mk16 = img(f"{vid}-16-{th}", 16, cls="px"); mk18 = img(f"{vid}-18-{th}", 18, cls="px")
    o.append('<div class="row r3"><span class="rl">③ 놓일 자리 · 탭 16px, 앱 머리 18px</span>')
    o.append(f'<div class="tabs" style="background:{t["tab"]}"><div class="tab" style="background:{t["tabon"]};color:{t["text"]}">{mk16}<span>Intercut No.14 — Easel</span><b>×</b></div><div class="tab off" style="color:{t["muted"]}"><span class="dot"></span><span>New Tab</span></div></div>')
    o.append(f'<div class="appspot" style="background:{t["bg"]}"><div class="ochead" style="background:{t["panel"]};color:{t["text"]}">'
             f'<span class="ic">{mk18}</span><span class="proj">Intercut No.14{img(f"ez-chev-{th}", 18, cls="px")}</span><span class="ic">{img(f"ez-panel-{th}", 18, cls="px")}</span></div></div>')
    o.append('</div>')
    # row 4: confusion test
    o.append('<div class="row r4"><span class="rl">④ 혼동 시험 · 모두 18px 실제 크기, 아래는 같은 줄을 ×4</span>')
    icons = [(f"{vid}-18-{th}", "마크"), (f"md-menu-{th}", "메뉴"), (f"md-list-{th}", "목록"), (f"ez-textleft-{th}", "왼쪽 정렬")]
    o.append(f'<div class="tool" style="background:{t["bg"]}"><div class="bar" style="background:{t["panel"]}">' + "".join(f'<span class="ib">{img(n, 18, cls="px")}</span>' for n, _ in icons) + '</div></div>')
    o.append(f'<div class="tool z" style="background:{t["bg"]}"><div class="bar" style="background:{t["panel"]}">' + "".join(f'<span class="ib">{img(n, 18, 4, cls="px")}<i style="color:{t["muted"]}">{l}</i></span>' for n, l in icons) + '</div></div>')
    o.append('</div>')
    # row 5: wordmark
    o.append('<div class="row r5"><span class="rl">⑤ 워드마크 · 글자 크기 28px, 120px</span>')
    if vid == "now":
        o.append(f'<div class="wm" style="background:{t["bg"]};color:{t["text"]}"><span class="sysmark" style="font-size:28px">Easel</span><span class="sysmark" style="font-size:120px">Easel</span>'
                 f'<div class="beside">{big_now(th, 28)}<span class="sysmark" style="font-size:28px">Easel</span></div><p class="wmnote" style="color:{t["muted"]}">지금 사이트 머리(.mark): 시스템 글꼴 텍스트, 굵기 650, 자간 −0.01em. 따로 그린 워드마크는 없다.</p></div>')
    else:
        body, adv = word_paths(RECTS[vid], RSB[vid])
        o.append(f'<div class="wm" style="background:{t["bg"]}">{word_svg(body, adv, 28, t["ink"])}{word_svg(body, adv, 120, t["ink"])}'
                 f'<div class="beside">{beside_svg(RECTS[vid], 28, t["ink"])}{beside_svg(RECTS[vid], 120 * 0.6, t["ink"])}</div>'
                 f'<p class="wmnote" style="color:{t["muted"]}">윤곽: Instrument Sans 600의 a·s·e·l, 글꼴의 커닝(a–s −10, s–e +18). 마크 왼쪽 여백 {E_LSB}(E 그대로), 마크 오른끝–a 윤곽 {RSB[vid]}(E 글자는 50−26+40 = 64). '
                 f'옆에 둘 때 마크–E 사이 {GAP_BESIDE}(대문자 높이의 0.42). 단위 1/1000.</p></div>')
    o.append('</div>')
    # notes
    o.append('<div class="notes"><h3>설계 결정</h3><ol class="mv">' + "".join(f"<li>{m}</li>" for m in c["moves"]) + '</ol>')
    o.append('<h3>검산</h3><ul class="ck">' + "".join(f"<li>{m}</li>" for m in c["check"]) + '</ul>')
    if vid in DROPPED:
        o.append('<div class="dropped">' + "".join(f'<figure><div class="dr" style="background:{t["bg"]}">{big_svg(rs, 96, t["ink"], box_w=620)}{img(f"{n}-16-{th}", 16, cls="px")}{img(f"{n}-16-{th}", 16, 4, cls="px")}</div><figcaption>버림 · {lab}</figcaption></figure>' for n, rs, lab in DROPPED[vid]) + '</div>')
    o.append(f'<p class="risk"><b>위험</b> {c["risk"]}</p></div>')
    o.append('</section>')
    return "".join(o)

W = 64 * 2 + 5 * 640 + 4 * 40
def board(th):
    t = THEMES[th]; dark = th == "dark"
    css = f"""
html,body{{width:{W}px;height:auto;overflow:visible;margin:0;background:{t["bg"]};color:{t["text"]}}}
.lb{{box-sizing:border-box;padding:56px 64px 64px;font-family:-apple-system,"Apple SD Gothic Neo",Pretendard,sans-serif;font-size:15px;line-height:1.55}}
.lb *{{box-sizing:border-box}}
.lb h1{{margin:0;font-size:36px;line-height:1.2;font-weight:700;letter-spacing:-0.02em}}
.lb .q{{margin:12px 0 0;font-size:17px;max-width:1600px}}
.lb .lic{{margin:8px 0 0;font-size:13px;color:{t["muted"]}}}
.cols{{display:grid;grid-template-columns:repeat(5,640px);gap:40px;margin-top:40px;align-items:start}}
.col h2{{margin:0;font-size:24px;line-height:1.25}}
.col .sub{{margin:4px 0 0;font-size:14px;color:{t["muted"]};min-height:22px}}
.row{{margin-top:24px;position:relative}}
.rl{{display:block;font-size:13px;color:{t["muted"]};margin-bottom:8px;letter-spacing:.01em}}
.pair{{display:grid;grid-template-columns:1fr 1fr;gap:8px}}
.bigbox{{position:relative;height:330px;border-radius:12px;display:grid;place-items:center;overflow:hidden;box-shadow:inset 0 0 0 1px {t["line"]}}}
.bigbox .tag{{position:absolute;left:12px;bottom:8px;font-size:13px}}
.strip{{display:flex;align-items:flex-end;gap:22px;padding:16px;border-radius:10px;margin-bottom:6px;box-shadow:inset 0 0 0 1px {t["line"]}}}
.s1{{display:flex;flex-direction:column;align-items:center;gap:6px}}.s1 i{{font-style:normal;font-size:13px}}
img.px{{image-rendering:pixelated;display:block}}
.grids{{display:grid;grid-template-columns:repeat(3,192px);gap:14px 20px;padding:14px 12px;border-radius:10px}}
.g{{margin:0}}.g figcaption{{font-size:13px;color:{t["muted"]};margin-top:4px}}
.mag{{position:relative;background:{t["bg"]}}}.mag img{{image-rendering:pixelated;display:block}}
.mag::after{{content:"";position:absolute;inset:0;background-image:linear-gradient(to right,{"rgba(255,255,255,.14)" if dark else "rgba(0,0,0,.13)"} 1px,transparent 1px),linear-gradient(to bottom,{"rgba(255,255,255,.14)" if dark else "rgba(0,0,0,.13)"} 1px,transparent 1px);background-size:var(--k) var(--k);pointer-events:none}}
.mag.empty{{display:grid;place-items:center;font-size:13px;color:{t["muted"]}}}.mag.empty::after{{display:none}}
.pxnote{{margin:8px 0 0;font:13px/1.5 ui-monospace,"SF Mono",Menlo,monospace;color:{t["text"]}}}
.tabs{{display:flex;align-items:flex-end;gap:2px;padding:8px 10px 0;border-radius:10px 10px 0 0;height:44px}}
.tab{{display:flex;align-items:center;gap:8px;height:36px;padding:0 12px;border-radius:8px 8px 0 0;font-size:13px;width:240px}}
.tab span{{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}.tab b{{font-weight:400;opacity:.6}}
.tab.off{{width:160px}}.tab .dot{{flex:none;width:16px;height:16px;border-radius:50%;border:1px solid currentColor;opacity:.5}}
.appspot{{padding:16px;border-radius:0 0 10px 10px;margin-top:0}}
.ochead{{display:flex;align-items:center;gap:4px;height:36px;padding:0 8px;border-radius:12px;width:300px;box-shadow:0 1px 2px rgba(0,0,0,.06),0 0 0 1px {t["line"]}}}
.ochead .ic{{width:28px;height:28px;display:grid;place-items:center}}
.ochead .proj{{flex:1;display:flex;align-items:center;gap:2px;font-size:13px;font-weight:600}}
.tool{{padding:14px 16px;border-radius:10px;margin-bottom:6px;position:relative}}
.bar{{display:inline-flex;gap:4px;padding:4px;border-radius:10px;box-shadow:0 0 0 1px {t["line"]}}}
.ib{{width:28px;height:28px;display:grid;place-items:center}}
.tool.z .ib{{width:auto;height:auto;padding:8px 10px 4px;display:flex;flex-direction:column;align-items:center;gap:4px}}.tool.z .ib i{{font-style:normal;font-size:13px}}
.zl{{position:absolute;right:16px;bottom:10px;font-size:13px}}
.wm{{padding:18px 20px;border-radius:10px;display:flex;flex-direction:column;gap:14px;align-items:flex-start}}
.wm svg{{display:block}}.beside{{display:flex;flex-direction:column;gap:12px}}
.sysmark{{font-weight:650;letter-spacing:-0.01em;line-height:1;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}}
.beside:has(.sysmark){{flex-direction:row;align-items:center;gap:8px}}
.wmnote{{margin:0;font-size:13px;line-height:1.5}}
.notes{{margin-top:28px;padding:20px 22px;border-radius:12px;background:{t["panel"]}}}
.notes h3{{margin:0 0 6px;font-size:16px}}.notes h3+ol,.notes h3+ul{{margin:0 0 16px}}
.mv{{padding:0;list-style:none;counter-reset:m;display:grid;gap:6px}}
.mv li{{counter-increment:m;display:grid;grid-template-columns:24px 1fr;gap:8px;font-size:14px}}
.mv li::before{{content:counter(m);width:22px;height:22px;border-radius:50%;background:{t["text"]};color:{t["panel"]};font:700 13px/22px -apple-system,sans-serif;text-align:center}}
.ck{{padding:0 0 0 16px;margin:0;font-size:14px;display:grid;gap:4px}}
.dropped{{display:flex;gap:12px;margin:0 0 14px}}.dropped figure{{margin:0}}
.dr{{display:flex;align-items:center;gap:12px;padding:8px 12px;border-radius:8px}}.dropped figcaption{{font-size:13px;color:{t["muted"]};margin-top:4px}}
.risk{{margin:0;font-size:14px;padding-top:12px;border-top:1px solid {t["line"]}}}.risk b{{margin-right:6px}}
"""
    h = [f'<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="board-size" content="{W}x{{H}}">\n'
         f'<title>Logo · three strokes{" · dark" if dark else ""}</title>\n'
         f'<!-- Generated by docs/design/assets/logo/three-strokes/build.py. Mark and wordmark outlines come from Instrument Sans (SIL OFL 1.1, see OFL-InstrumentSans.txt there). -->\n'
         f'<style>{css}</style>\n</head>\n<body{" class=\"dark\"" if dark else ""}>\n<div class="lb">']
    h.append(f'<h1>로고 · 세 획 (三) 비교{" · 어두운 바탕" if dark else ""}</h1><p class="q">{Q}</p>')
    h.append('<p class="lic">글꼴: Instrument Sans (© 2022 The Instrument Sans Project Authors), SIL Open Font License 1.1 — 윤곽을 로고에 쓰는 것은 허용, 글꼴 파일을 따로 파는 것만 안 된다. '
             '혼동 시험의 메뉴·목록은 Material Icons(Apache 2.0)를 24에서 18px로 줄인 그대로, 왼쪽 정렬은 Easel 앱 아이콘 textLeft. 제안이며 아직 아무 데도 적용하지 않았다(2026-12-05).</p>')
    h.append('<div class="cols">' + "".join(column(c, th) for c in COLS) + '</div></div>\n</body>\n</html>\n')
    return "".join(h)

for th in THEMES:
    name = "logo-three-strokes.html" if th == "light" else "logo-three-strokes-dark.html"
    (SCREENS / name).write_text(board(th))

# measure the board heights with Chromium and write them into the meta tag
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": W, "height": 1000})
    heights = {}
    for name in ["logo-three-strokes.html", "logo-three-strokes-dark.html"]:
        f = SCREENS / name; pg.goto(f.as_uri()); pg.wait_for_timeout(300)
        hgt = pg.evaluate("Math.ceil(document.querySelector('.lb').getBoundingClientRect().height)")
        heights[name] = hgt
        f.write_text(f.read_text().replace("{H}", str(hgt)))
    b.close()
json.dump({"width": W, "heights": heights, "measure": {k: (list(v) if isinstance(v, tuple) else v) for k, v in M.items()}}, open(HERE / "measure.json", "w"), indent=1)
print(W, heights)
