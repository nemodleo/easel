// AI-generated with Claude Code, 2026-10-09, reviewed by Hyun Park
// Properties in design words, in the inspector's groups: Fill (with contrast), Text (font, size, weight, colour), Layout (corner radius,
// padding, gap, align, wrap); the CSS name is each row's tooltip. Every other property stays under "More (CSS)", after the groups passed
// in (Checks). Changing a value sends setStyle/setAttr (one undo step each). Duplicate and Delete live in the inspector's footer.
import { useEffect, useState, type ReactNode } from "react";

import { contrast, offToken, type Tokens } from "./ds";
import { Icon, type IconName } from "./icons";
import { cssFont, cssSpacing, designFont, designNumber, designSpacing, designWeight, hexOf, matchToken, type TokenColor } from "./directSelect";
import { fillCss, FillPicker, tokenColors } from "./ElementBar";
import type { Selection } from "./types";
import { strings } from "./strings";
import { Collapsible } from "./ui";

const D = strings.design;

/** Everything the panel showed before that has no design word yet: kept under More (CSS) */
const FIELDS: { prop: string; label: string; options?: string[]; color?: boolean }[] = [
  { prop: "width", label: strings.properties.fields.width },
  { prop: "height", label: strings.properties.fields.height },
  { prop: "margin", label: "margin" },
  { prop: "color", label: strings.properties.fields.color, color: true },
  { prop: "background", label: strings.properties.fields.background, color: true },
  { prop: "display", label: "display", options: ["", "block", "flex", "grid", "inline-flex", "none"] },
  { prop: "flex-direction", label: strings.properties.fields.flexDirection, options: ["", "row", "column"] },
  { prop: "align-items", label: strings.properties.fields.alignItems, options: ["", "flex-start", "center", "flex-end", "stretch", "baseline"] },
  { prop: "justify-content", label: strings.properties.fields.justifyContent, options: ["", "flex-start", "center", "flex-end", "space-between"] },
  { prop: "flex-wrap", label: strings.properties.fields.flexWrap, options: ["", "nowrap", "wrap"] },
  { prop: "flex-grow", label: strings.properties.fields.flexGrow, options: ["", "0", "1"] },
  { prop: "align-self", label: strings.properties.fields.alignSelf, options: ["", "auto", "flex-start", "center", "flex-end", "stretch"] },
  { prop: "line-height", label: strings.properties.fields.lineHeight },
  { prop: "text-align", label: strings.properties.fields.textAlign, options: ["", "left", "center", "right"] },
  { prop: "border", label: strings.properties.fields.border },
  { prop: "box-shadow", label: strings.properties.fields.boxShadow },
  { prop: "opacity", label: strings.properties.fields.opacity },
];

/** grid-template-columns/rows → track count. N for repeat(N, …), otherwise the number of tracks */
export function gridCount(v: string | undefined): number | null {
  if (!v || v === "none") return null;
  const m = v.match(/^\s*repeat\(\s*(\d+)\s*,/);
  if (m) return Number(m[1]);
  let depth = 0;
  let n = 0;
  let inTok = false;
  for (const ch of v) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (/\s/.test(ch) && depth === 0) inTok = false;
    else if (!inTok) {
      inTok = true;
      n++;
    }
  }
  return n || null;
}
export const gridValue = (n: number) => `repeat(${n}, minmax(0, 1fr))`;

const ALIGN = [
  { dir: "left", label: strings.properties.alignButtons.left, icon: "alignLeft" },
  { dir: "hcenter", label: strings.properties.alignButtons.hcenter, icon: "alignHcenter" },
  { dir: "right", label: strings.properties.alignButtons.right, icon: "alignRight" },
  { dir: "top", label: strings.properties.alignButtons.top, icon: "alignTop" },
  { dir: "vcenter", label: strings.properties.alignButtons.vcenter, icon: "alignVcenter" },
  { dir: "bottom", label: strings.properties.alignButtons.bottom, icon: "alignBottom" },
] as const satisfies readonly { dir: string; label: string; icon: IconName }[];
export type AlignDir = (typeof ALIGN)[number]["dir"];

const ATTRS: Record<string, string[]> = { a: ["href"], img: ["src", "alt"], input: ["placeholder"], button: ["aria-label"] };

export function Properties(props: {
  selection: Selection;
  inline: Record<string, string>;
  attrs: Record<string, string>;
  onStyle: (prop: string, value: string) => void;
  onAttr: (name: string, value: string | null) => void;
  onWrap: (display: "flex" | "grid") => void;
  canWrap: boolean;
  onAlign: (dir: AlignDir) => void;
  onReplaceImage: (() => void) | null;
  tokens: Tokens | null;
  /** Actual background color behind the element, for text contrast */
  bg: string;
  /** Custom properties the board defines (a token is written as its variable) */
  vars: Record<string, string>;
  /** Groups shown between Layout and More (CSS): the Checks */
  children?: ReactNode;
  /** The element as a PNG (2×), downloaded */
  onExport?: () => Promise<void>;
  /** A live-share guest's panel: only what guests may change (no link attributes, no More (CSS)) */
  limited?: boolean;
}) {
  const s = props.selection;
  const attrNames = ATTRS[s.tag] ?? [];
  const colors = tokenColors(props.tokens);
  const fill = fillCss(s, props.inline);
  const hasText = !!s.text.trim();
  const [open, setOpen] = useState<"fill" | "color" | null>(null);
  useEffect(() => setOpen(null), [s.file, s.path]);
  const k = s.path + s.hash;
  const warn = (prop: string) => offToken(prop, props.inline[prop] ?? "", props.tokens);
  // Contrast under Fill: the text on this fill, or this text colour on what is behind it
  const word = (c: string) => {
    const h = hexOf(c);
    return h === "#FFFFFF" ? D.white : h === "#000000" ? D.black : (matchToken(c, colors)?.name ?? h ?? c);
  };
  const ownBg = hexOf(s.styles["background-color"]);
  const ratio = hasText ? (fill.prop === "background" ? contrast(s.styles.color ?? "", ownBg ?? props.bg) : contrast(s.styles.color ?? "", props.bg)) : null;
  const contrastLine =
    ratio == null ? null : fill.prop === "background" ? D.contrastWith(ratio.toFixed(1), word(s.styles.color ?? ""), D.grade(ratio)) : D.contrastOn(ratio.toFixed(1), word(props.bg), D.grade(ratio));
  const weights = [...new Set([...(props.tokens?.registered ? props.tokens.fontWeights : []), 100, 200, 300, 400, 500, 600, 700, 800, 900])].sort((a, b) => a - b);
  return (
    <>
      <section className="pp-group">
        <h3 className="pp-group-h">{D.fill}</h3>
        <Row word={D.color} css={fill.css}>
          <Swatch value={fill.value} computed={fill.prop === "color" ? s.styles.color : s.styles["background-color"]} colors={colors} css={fill.css} label={D.fill} open={open === "fill"} onToggle={() => setOpen((o) => (o === "fill" ? null : "fill"))} />
        </Row>
        {contrastLine && (
          <div className="pp-row">
            <span className={`pp-note contrast ${ratio! >= 4.5 ? "ok" : ratio! >= 3 ? "mid" : "bad"}`} title={strings.properties.contrastTitle}>
              {contrastLine}
            </span>
          </div>
        )}
        {open === "fill" && <FillPicker title={D.fill} value={fill.value} colors={colors} vars={props.vars} onPick={(css) => props.onStyle(fill.css, css)} />}
      </section>
      {hasText && (
        <section className="pp-group">
          <h3 className="pp-group-h">{D.text}</h3>
          <Row word={D.font} css="font-family">
            <DesignInput key={"ff" + k} label={D.font} value={designFont(props.inline["font-family"])} placeholder={designFont(s.styles["font-family"])} onCommit={(t) => props.onStyle("font-family", t ? cssFont(t) : "")} />
          </Row>
          <Row word={D.size} css="font-size" warn={warn("font-size")}>
            <DesignInput key={"fs" + k} label={D.size} value={designNumber(props.inline["font-size"])} placeholder={designNumber(s.styles["font-size"])} onCommit={(t) => props.onStyle("font-size", pxOf(t))} />
          </Row>
          <Row word={D.weight} css="font-weight" warn={warn("font-weight")}>
            <select key={"fw" + k} aria-label={D.weight} defaultValue={props.inline["font-weight"] ?? ""} onChange={(e) => props.onStyle("font-weight", e.target.value)}>
              <option value="">{D.inherited(designWeight(s.styles["font-weight"], D.weights))}</option>
              {weights.map((w) => (
                <option key={w} value={String(w)}>
                  {designWeight(w, D.weights)}
                </option>
              ))}
            </select>
          </Row>
          <Row word={X.letterSpacing} css="letter-spacing">
            <DesignInput key={"ls" + k} label={X.letterSpacing} value={designNumber(props.inline["letter-spacing"])} placeholder={s.styles["letter-spacing"] === "normal" ? "0" : designNumber(s.styles["letter-spacing"])} onCommit={(t) => props.onStyle("letter-spacing", emOf(t))} />
          </Row>
          {fill.prop === "background" && (
            <>
              <Row word={D.color} css="color">
                <Swatch value={props.inline.color ?? ""} computed={s.styles.color} colors={colors} css="color" label={D.color} open={open === "color"} onToggle={() => setOpen((o) => (o === "color" ? null : "color"))} />
              </Row>
              {open === "color" && <FillPicker title={D.color} value={props.inline.color || s.styles.color || ""} colors={colors} vars={props.vars} onPick={(css) => props.onStyle("color", css)} />}
            </>
          )}
        </section>
      )}
      <section className="pp-group">
        <h3 className="pp-group-h">{strings.properties.layout}</h3>
        <Row word={D.cornerRadius} css="border-radius" warn={warn("border-radius")}>
          <DesignInput key={"br" + k} label={D.cornerRadius} value={designNumber(props.inline["border-radius"])} placeholder={designNumber(s.styles["border-radius"])} onCommit={(t) => props.onStyle("border-radius", pxOf(t))} />
        </Row>
        <Row word={D.padding} css="padding" warn={warn("padding")}>
          <DesignInput key={"pd" + k} label={D.padding} value={designSpacing(props.inline.padding)} placeholder={designSpacing(s.styles.padding)} onCommit={(t) => props.onStyle("padding", cssSpacing(t))} />
        </Row>
        <Row word={D.gap} css="gap" warn={warn("gap")}>
          <DesignInput key={"gp" + k} label={D.gap} value={designNumber(props.inline.gap)} placeholder={designNumber(s.styles.gap === "normal" ? "" : s.styles.gap)} onCommit={(t) => props.onStyle("gap", pxOf(t))} />
        </Row>
        <div className="pp-row">
          <span className="pp-l">{strings.properties.align}</span>
          <span className="align-set" role="group" aria-label={strings.properties.align}>
            {ALIGN.map((a) => (
              <button key={a.dir} className="icon-btn" aria-label={a.label} title={a.label} onClick={() => props.onAlign(a.dir)}>
                <Icon name={a.icon} size={16} />
              </button>
            ))}
          </span>
        </div>
        <div className="pp-row">
          <span className="pp-l">{strings.properties.wrap}</span>
          <span className="pp-btns">
            <button className="btn" onClick={() => props.onWrap("flex")} disabled={!props.canWrap} title={strings.properties.wrapTitle}>
              {strings.properties.wrapFlex}
            </button>
            <button className="btn" onClick={() => props.onWrap("grid")} disabled={!props.canWrap} title={strings.properties.wrapTitle}>
              {strings.properties.wrapGrid}
            </button>
          </span>
        </div>
        {props.onReplaceImage && (
          <div className="pp-row">
            <span className="pp-l">{strings.properties.image}</span>
            <span className="pp-btns">
              <button className="btn" onClick={props.onReplaceImage}>
                {strings.properties.replaceImage}
              </button>
            </span>
          </div>
        )}
      </section>
      <section className="pp-group">
        <h3 className="pp-group-h">{X.size}</h3>
        {(["width", "height"] as const).map((axis) => (
          <SizeRow key={axis + k} axis={axis} inline={props.inline[axis] ?? ""} computed={s.styles[axis] ?? ""} onStyle={props.onStyle} />
        ))}
        <Row word={X.position} css="position">
          <select key={"ps" + k} aria-label={X.position} value={props.inline.position === "absolute" ? "absolute" : ""} onChange={(e) => props.onStyle("position", e.target.value)}>
            <option value="">{X.flow}</option>
            <option value="absolute">{X.absolute}</option>
          </select>
        </Row>
      </section>
      <section className="pp-group">
        <h3 className="pp-group-h">{X.look}</h3>
        <OpacityRow key={"op" + k} inline={props.inline.opacity ?? ""} computed={s.styles.opacity ?? "1"} onStyle={props.onStyle} />
        <div className="pp-row" title="border-style">
          <span className="pp-l">{X.border}</span>
          <span className="pp-seg" role="radiogroup" aria-label={X.border}>
            {(["none", "solid", "dashed", "dotted"] as const).map((b) => {
              const cur = props.inline["border-style"] || (props.inline.border ?? "").split(/\s+/).find((w) => ["solid", "dashed", "dotted", "none"].includes(w)) || (s.styles["border-style"] && s.styles["border-width"] !== "0px" ? s.styles["border-style"] : "none");
              return (
                <button
                  key={b}
                  role="radio"
                  aria-checked={cur === b}
                  className={cur === b ? "on" : ""}
                  onClick={() => {
                    if (b === "none") return props.onStyle("border-style", props.inline.border ? "none" : "");
                    // No width yet: a hairline in the current text colour, as one declaration
                    if (!props.inline.border && (s.styles["border-width"] ?? "0px").startsWith("0")) props.onStyle("border", `1px ${b} currentColor`);
                    else props.onStyle("border-style", b);
                  }}
                >
                  {X.borderStyles[b]}
                </button>
              );
            })}
          </span>
        </div>
        <Row word={X.shadow} css="box-shadow">
          <select key={"sh" + k} aria-label={X.shadow} value={shadowName(props.inline["box-shadow"] ?? "")} onChange={(e) => props.onStyle("box-shadow", SHADOWS[e.target.value] ?? "")}>
            {Object.keys(SHADOWS).map((n) => (
              <option key={n} value={n}>
                {X.shadows[n]}
              </option>
            ))}
            {shadowName(props.inline["box-shadow"] ?? "") === "custom" && <option value="custom" disabled>{X.shadows.custom}</option>}
          </select>
        </Row>
      </section>
      {s.tag === "a" && !props.limited && (
        <section className="pp-group">
          <h3 className="pp-group-h">{X.link}</h3>
          <Row word={X.href} css="href">
            <DesignInput key={"hr" + k} label={X.href} value={props.attrs.href ?? ""} placeholder="https://" onCommit={(t) => props.onAttr("href", t || null)} />
          </Row>
          <div className="pp-row" title="target">
            <span className="pp-l">{X.newTab}</span>
            <span className="pp-v">
              <button type="button" role="switch" aria-checked={props.attrs.target === "_blank"} aria-label={X.newTab} className={`switch ${props.attrs.target === "_blank" ? "on" : ""}`} onClick={() => props.onAttr("target", props.attrs.target === "_blank" ? null : "_blank")} />
            </span>
          </div>
        </section>
      )}
      {props.onExport && <ExportRow key={"ex" + k} onExport={props.onExport} />}
      {props.children}
      {!props.limited && (
      <Collapsible id="more-css" title={D.more}>
        <div className="more-css">
          {FIELDS.map((f) => (
            <Field
              key={f.prop + k}
              label={f.label}
              value={props.inline[f.prop] ?? (f.prop === "background" ? props.inline["background-color"] ?? "" : "")}
              placeholder={s.styles[f.prop === "background" ? "background-color" : f.prop] ?? ""}
              options={f.options}
              color={f.color}
              swatches={f.color ? colors : undefined}
              warn={offToken(f.prop, props.inline[f.prop] ?? (f.prop === "background" ? props.inline["background-color"] ?? "" : ""), props.tokens)}
              ratio={f.prop === "color" ? contrast(props.inline.color || s.styles.color || "", props.bg) : null}
              onCommit={(v) => props.onStyle(f.prop, v)}
            />
          ))}
          {(props.inline.display ?? s.styles.display ?? "").includes("grid") &&
            (["grid-template-columns", "grid-template-rows"] as const).map((prop) => (
              <Field
                key={prop + k}
                label={prop.endsWith("columns") ? strings.properties.columns : strings.properties.rows}
                value={String(gridCount(props.inline[prop]) ?? "")}
                placeholder={String(gridCount(s.styles[prop]) ?? "")}
                onCommit={(v) => props.onStyle(prop, /^\d+$/.test(v) && Number(v) > 0 ? gridValue(Math.min(24, Number(v))) : v)}
              />
            ))}
          {attrNames.map((n) => (
            <Field key={n + k} label={n} value={props.attrs[n] ?? ""} placeholder="" onCommit={(v) => props.onAttr(n, v === "" ? null : v)} />
          ))}
        </div>
      </Collapsible>
      )}
    </>
  );
}

const X = strings.extra;

/** Shadow presets (Appearance › Shadow); anything else typed under More (CSS) shows as Custom */
const SHADOWS: Record<string, string> = {
  none: "",
  small: "0 1px 2px rgba(0, 0, 0, 0.12)",
  medium: "0 4px 12px rgba(0, 0, 0, 0.16)",
  large: "0 12px 32px rgba(0, 0, 0, 0.2)",
};
const shadowName = (v: string) => (Object.entries(SHADOWS).find(([, css]) => css.replace(/\s+/g, "") === v.replace(/\s+/g, ""))?.[0] ?? (v ? "custom" : "none"));

/** A typed number is em (letter spacing); anything with its own unit, or empty, as is */
const emOf = (t: string) => (/^-?\d*(?:\.\d+)?$/.test(t.trim()) && t.trim() ? `${Number(t)}em` : t.trim());

/** Width or height: the number and how it is set: Fixed (px), Hug (fit-content) or Fill (100%) */
function SizeRow(p: { axis: "width" | "height"; inline: string; computed: string; onStyle: (prop: string, value: string) => void }) {
  const mode = p.inline === "fit-content" || p.inline === "auto" ? "hug" : p.inline === "100%" ? "fill" : p.inline ? "fixed" : "hug";
  const word = p.axis === "width" ? X.width : X.height;
  const px = Math.round(parseFloat(p.computed) || 0);
  return (
    <div className="pp-row" title={p.axis}>
      <span className="pp-l">{word}</span>
      <span className="pp-two">
        <DesignInput label={word} value={mode === "fixed" ? designNumber(p.inline) : ""} placeholder={String(px)} onCommit={(t) => p.onStyle(p.axis, pxOf(t))} />
        <select
          aria-label={X.mode(word)}
          value={mode}
          onChange={(e) => p.onStyle(p.axis, e.target.value === "hug" ? (p.inline ? "fit-content" : "") : e.target.value === "fill" ? "100%" : `${px}px`)}
        >
          <option value="fixed">{X.fixed}</option>
          <option value="hug">{X.hug}</option>
          <option value="fill">{X.fill}</option>
        </select>
      </span>
    </div>
  );
}

/** Opacity in percent: the field and a slider; 100 removes the declaration */
function OpacityRow(p: { inline: string; computed: string; onStyle: (prop: string, value: string) => void }) {
  const cur = Math.round(Number(p.inline || p.computed || 1) * 100);
  const [v, setV] = useState(cur);
  useEffect(() => setV(cur), [cur]);
  const commit = (n: number) => {
    const c = Math.max(0, Math.min(100, Math.round(n)));
    if (c !== cur) p.onStyle("opacity", c === 100 ? "" : String(c / 100));
  };
  return (
    <div className="pp-row" title="opacity">
      <span className="pp-l">{X.opacity}</span>
      <span className="pp-v op-row">
        <span className="num">
          <input type="number" min={0} max={100} value={v} aria-label={X.opacity} onChange={(e) => setV(Number(e.target.value))} onBlur={() => commit(v)} onKeyDown={(e) => e.key === "Enter" && commit(v)} />
          <span>%</span>
        </span>
        <input type="range" min={0} max={100} value={v} aria-label={`${X.opacity} (slider)`} onChange={(e) => setV(Number(e.target.value))} onPointerUp={() => commit(v)} onKeyUp={() => commit(v)} />
      </span>
    </div>
  );
}

/** The element as a PNG at 2×, downloaded */
function ExportRow(p: { onExport: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="pp-group" aria-label={X.export}>
      <div className="pp-row">
        <span className="pp-l">{X.export}</span>
        <span className="pp-btns">
          <button className="btn" disabled={busy} onClick={() => { setBusy(true); void p.onExport().finally(() => setBusy(false)); }}>
            {busy ? X.exporting : X.exportPng}
          </button>
        </span>
      </div>
    </section>
  );
}

/** A typed number is px; anything with its own unit (or empty, which removes the value) is written as is */
const pxOf = (t: string) => (/^-?\d+(?:\.\d+)?$/.test(t.trim()) ? `${Number(t)}px` : t.trim());

/** One row: the design word and its field; the CSS name is the row's tooltip, an off-token value a warning mark after the word */
function Row(p: { word: string; css: string; warn?: string | null; children: ReactNode }) {
  return (
    <label className="pp-row" title={p.css}>
      <span className="pp-l">
        {p.word}
        {p.warn && (
          <span className="tok-warn" title={p.warn} aria-label={strings.properties.offToken(p.warn)}>
            {" "}⚠
          </span>
        )}
      </span>
      {p.children}
    </label>
  );
}

/** A value in design form (15, 12 · 16, System UI); the computed value shows as the placeholder. Enter or blur writes it, Esc puts it back */
function DesignInput(p: { label: string; value: string; placeholder: string; onCommit: (text: string) => void }) {
  const [v, setV] = useState(p.value);
  useEffect(() => setV(p.value), [p.value]);
  const commit = () => v.trim() !== p.value.trim() && p.onCommit(v.trim());
  return (
    <input
      aria-label={p.label}
      value={v}
      placeholder={p.placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setV(p.value);
          e.stopPropagation();
        }
      }}
    />
  );
}

/** The colour as a swatch with its token name ("Blue  #2B59C3"); opens the Fill picker below */
function Swatch(p: { value: string; computed?: string; colors: TokenColor[]; css: string; label: string; open: boolean; onToggle: () => void }) {
  const shown = p.value || p.computed || "";
  const tok = matchToken(shown, p.colors);
  const hex = hexOf(shown) ?? hexOf(p.computed) ?? (tok ? hexOf(tok.value) : null);
  return (
    <button className={`fillv ${p.open ? "on" : ""}`} aria-expanded={p.open} aria-label={D.openFill(p.label)} title={p.css} onClick={(e) => { e.preventDefault(); p.onToggle(); }}>
      <span className="sw" style={{ background: hex ?? "transparent" }} />
      <span className="fillv-name">{tok?.name ?? hex ?? D.none}</span>
      {tok && hex && <span className="muted">{hex}</span>}
    </button>
  );
}

function Field(p: {
  label: string;
  value: string;
  placeholder: string;
  options?: string[];
  color?: boolean;
  swatches?: { name: string; value: string }[];
  chips?: string[];
  warn?: string | null;
  ratio?: number | null;
  onCommit: (v: string) => void;
}) {
  const [v, setV] = useState(p.value);
  useEffect(() => setV(p.value), [p.value]);
  const commit = (next = v) => {
    if (next.trim() !== p.value.trim()) p.onCommit(next.trim());
  };
  return (
    <label className="field">
      <span>
        {p.label}
        {p.warn && (
          <span className="tok-warn" title={p.warn} aria-label={strings.properties.offToken(p.warn)}>
            {" "}⚠
          </span>
        )}
      </span>
      {p.options ? (
        <select
          value={v}
          onChange={(e) => {
            setV(e.target.value);
            commit(e.target.value);
          }}
        >
          {p.options.map((o) => (
            <option key={o} value={o}>
              {o || `(${p.placeholder || strings.properties.none})`}
            </option>
          ))}
        </select>
      ) : (
        <input
          value={v}
          placeholder={p.placeholder}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => commit()}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setV(p.value);
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
        />
      )}
      {p.ratio != null && (
        <span className={`ratio ${p.ratio >= 4.5 ? "ok" : p.ratio >= 3 ? "mid" : "bad"}`} title={strings.properties.contrastTitle}>
          {strings.properties.contrast} {p.ratio.toFixed(2)}:1 · {p.ratio >= 7 ? "AAA" : p.ratio >= 4.5 ? "AA" : p.ratio >= 3 ? strings.properties.largeTextOnly : strings.properties.tooLow}
        </span>
      )}
      {p.chips && (
        <span className="chips-row">
          {p.chips.map((c) => (
            <button
              key={c}
              className={`tchip ${v === c ? "on" : ""}`}
              onClick={(e) => {
                e.preventDefault();
                setV(c);
                commit(c);
              }}
            >
              {c.replace("px", "")}
            </button>
          ))}
        </span>
      )}
      {p.color && (
        <span className="swatches">
          {(p.swatches ?? []).map((c) => (
            <button
              key={c.value}
              className={`swatch ${v.toUpperCase() === c.value ? "on" : ""}`}
              title={`${c.name} ${c.value}`}
              style={{ background: c.value }}
              onClick={(e) => {
                e.preventDefault();
                setV(c.value);
                commit(c.value);
              }}
            />
          ))}
        </span>
      )}
    </label>
  );
}
