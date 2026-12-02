// AI-generated with Claude Code, 2026-11-30, reviewed by Hyun Park
// One set of line icons, drawn on an 18 grid with a 1 px stroke (tools/icons/set.mjs -> iconPaths.ts).
// A glyph is never scaled: it is drawn for 18 px and shown 1:1. Three boxes only:
//   18  the usual box: an icon alone in a button, or beside a word;
//   14  the same pixels cropped to the 14 px live area, for marks inside dense rows (chevrons, checks, chips);
//   36  exactly twice, for empty states.
import type { SVGProps } from "react";
import { ICON_PATHS } from "./iconPaths";

export type IconName = keyof typeof ICON_PATHS;

/** The box a requested size gets: anything from 28 up is the 2x empty-state size, from 15 up the usual 18, below that the 14 crop */
export const iconBox = (size: number) => (size >= 28 ? 36 : size >= 15 ? 18 : 14);

export function Icon({ name, size = 18, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  const s = iconBox(size);
  const g: { d: string; cells?: string; fill?: string } = ICON_PATHS[name];
  return (
    <svg width={s} height={s} viewBox={s === 14 ? "2 2 14 14" : "0 0 18 18"} fill="none" stroke="currentColor" strokeWidth={1} strokeLinecap="butt" strokeLinejoin="miter" strokeMiterlimit={4} aria-hidden="true" {...rest}>
      {g.d && <path d={g.d} />}
      {g.cells && <path d={g.cells} fill="currentColor" stroke="none" />}
      {g.fill && <path d={g.fill} fill="currentColor" stroke="none" />}
    </svg>
  );
}
