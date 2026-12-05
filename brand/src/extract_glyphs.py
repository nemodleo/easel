# AI-generated with Claude Code, 2026-12-05, for Hyun Park's review
# Writes brand/src/glyphs.json: outlines (SVG path, y down, baseline 0, units per em 1000), advances and kern pairs of
# Instrument Sans at wght 600 / wdth 100, for the wordmark and the few lines of text on the social images.
# Instrument Sans: © 2022 The Instrument Sans Project Authors, SIL Open Font License 1.1 (OFL-InstrumentSans.txt here).
# Needs fontTools:  python3 brand/src/extract_glyphs.py /path/to/InstrumentSans[wdth,wght].ttf
import json, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;-–—·/()'’@+&"
font = instantiateVariableFont(TTFont(sys.argv[1]), {"wght": 600, "wdth": 100})
gs = font.getGlyphSet(); cmap = font.getBestCmap(); hmtx = font["hmtx"]
assert font["head"].unitsPerEm == 1000
glyphs = {}
for ch in CHARS:
    gn = cmap.get(ord(ch))
    if gn is None: continue
    p = SVGPathPen(gs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip(".")); tp = TransformPen(p, (1, 0, 0, -1, 0, 0)); gs[gn].draw(tp)
    glyphs[ch] = {"d": p.getCommands(), "adv": hmtx[gn][0], "lsb": hmtx[gn][1]}

def kern_lookup():
    gpos = font["GPOS"].table; pairs = {}
    names = {cmap[ord(c)]: c for c in glyphs if ord(c) in cmap}
    for fr in gpos.FeatureList.FeatureRecord:
        if fr.FeatureTag != "kern": continue
        for li in fr.Feature.LookupListIndex:
            lk = gpos.LookupList.Lookup[li]
            for st in lk.SubTable:
                if lk.LookupType == 9: st = st.ExtSubTable
                if getattr(st, "LookupType", lk.LookupType) != 2: continue
                cov = st.Coverage.glyphs
                for ga in cov:
                    if ga not in names: continue
                    a = names[ga]
                    if st.Format == 1:
                        for pv in st.PairSet[cov.index(ga)].PairValueRecord:
                            if pv.SecondGlyph in names and pv.Value1 and getattr(pv.Value1, "XAdvance", 0):
                                pairs.setdefault(a + names[pv.SecondGlyph], pv.Value1.XAdvance)
                    else:
                        c1 = st.ClassDef1.classDefs.get(ga, 0)
                        for gb, b in names.items():
                            v = st.Class1Record[c1].Class2Record[st.ClassDef2.classDefs.get(gb, 0)].Value1
                            if v and getattr(v, "XAdvance", 0): pairs.setdefault(a + b, v.XAdvance)
        break
    return pairs

out = {"font": "Instrument Sans", "instance": {"wght": 600, "wdth": 100}, "licence": "SIL Open Font License 1.1, see OFL-InstrumentSans.txt",
       "copyright": font["name"].getDebugName(0), "unitsPerEm": 1000, "capHeight": font["OS/2"].sCapHeight, "xHeight": font["OS/2"].sxHeight,
       "glyphs": glyphs, "kern": kern_lookup()}
Path(__file__).with_name("glyphs.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
print(len(glyphs), "glyphs,", len(out["kern"]), "kern pairs")
