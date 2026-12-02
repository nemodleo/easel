// AI-generated with Claude Code, 2026-12-01
// The right column's Code tab (Claude Design parity, batch 5b): the picked element's inline style as text, one declaration a line,
// edited in place and written back through the source-preserving edit (op setStyleText: only the style attribute's range changes).
// A declaration the browser does not understand is named under the text and nothing is written. Below, the text properties the
// element shows without setting them itself (read only), as the browser computes them.
import { useEffect, useRef, useState } from "react";

import { strings } from "./strings";

const INHERITED = ["font-family", "font-size", "font-weight", "line-height", "letter-spacing", "color", "text-align"];

/** "margin:0;font-size:34px" → one declaration a line, each ending in ; */
export function styleToText(style: string) {
  return style
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => {
      const i = d.indexOf(":");
      return i < 0 ? `${d};` : `${d.slice(0, i).trim()}: ${d.slice(i + 1).trim()};`;
    })
    .join("\n");
}

/** Declarations the browser cannot read (a custom property is always fine) */
export function badDeclarations(text: string) {
  const probe = document.createElement("div").style;
  return text
    .split(/;|\n/)
    .map((d) => d.trim())
    .filter(Boolean)
    .filter((d) => {
      const i = d.indexOf(":");
      if (i <= 0) return true;
      const prop = d.slice(0, i).trim();
      const value = d.slice(i + 1).trim();
      if (prop.startsWith("--")) return !value;
      probe.cssText = "";
      probe.setProperty(prop, value);
      return !probe.getPropertyValue(prop);
    });
}

export function CodePanel(p: { el: Element; tag: string; label?: string; path: string; onSave: (text: string) => Promise<boolean> }) {
  const own = p.el.getAttribute("style") ?? "";
  const [text, setText] = useState(() => styleToText(own));
  const [bad, setBad] = useState<string[]>([]);
  const saved = useRef(styleToText(own));
  // Another pick, or the source changed under it (an undo, an agent): the text follows when it is not being edited
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const next = styleToText(own);
    if (document.activeElement !== ref.current || next !== saved.current) {
      setText(next);
      setBad([]);
    }
    saved.current = next;
  }, [p.path, own]);
  const save = async () => {
    if (text.trim() === saved.current.trim()) return;
    const b = badDeclarations(text);
    setBad(b);
    if (b.length) return;
    if (await p.onSave(text)) saved.current = text;
  };
  const cs = p.el.ownerDocument.defaultView?.getComputedStyle(p.el);
  const declared = new Set(own.split(";").map((d) => d.split(":")[0].trim().toLowerCase()));
  const rows = cs ? INHERITED.filter((k) => !declared.has(k)).map((k) => [k, cs.getPropertyValue(k)] as const) : [];
  const lines = Math.max(3, text.split("\n").length + 1);
  return (
    <div className="pp inspector oc-code">
      <div className="pp-scroll">
        <p className="code-target">
          <code>&lt;{p.tag}&gt;</code>
          {p.label && <span> “{p.label.slice(0, 40)}”</span>}
        </p>
        <textarea
          ref={ref}
          className="code-css"
          aria-label={strings.code.inline}
          spellCheck={false}
          rows={lines}
          value={text}
          placeholder={strings.code.placeholder}
          onChange={(e) => {
            setText(e.target.value);
            if (bad.length) setBad([]);
          }}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void save();
            }
            if (e.key === "Escape") {
              e.stopPropagation();
              setText(saved.current);
              setBad([]);
            }
          }}
        />
        {bad.length > 0 && (
          <p className="pp-note warn code-bad" role="alert">
            {strings.code.bad(bad.join("; "))}
          </p>
        )}
        {rows.length > 0 && (
          <section className="pp-group code-inh" aria-label={strings.code.computed}>
            <h3 className="pp-group-h">{strings.code.computed}</h3>
            {rows.map(([k, v]) => (
              <div key={k} className="code-row">
                <span className="code-k">{k}</span>
                <span className="code-v" title={v}>
                  {k === "color" && <i className="sw" style={{ background: v }} />}
                  {v}
                </span>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
