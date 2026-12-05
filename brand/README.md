# Easel brand files

The Easel mark is the capital E of Instrument Sans with its stem taken away: three strokes, and a small heel left
at the top and bottom left corners where the stem was. Three strokes first, the E on a second look.

Everything here is generated. Edit `src/mark.json`, then run `node brand/build.mjs` (needs Playwright for the PNGs).
The guideline boards are on the design canvas (`docs/design/screens/brand-*.html`, made by
`node docs/design/assets/brand/boards.mjs`).

## Files

| File | What it is | Use it |
|---|---|---|
| `mark.svg`, `mark-dark.svg` | The mark, display drawing (ink / paper) | Cap height 24 px and up |
| `mark-small-{16,18,20,24,32}.svg` (+ `-dark`) | The mark in its tile, fitted to whole pixels | At exactly that size |
| `tile.svg`, `tile-dark.svg` | The tile, display drawing | 48 px and up |
| `wordmark.svg`, `wordmark-dark.svg` | "Easel" with the mark as the E | Font size 50 px and up (cap 36 px) |
| `lockup.svg`, `lockup-dark.svg` | Tile + the regular wordmark | Below 50 px, and wherever the tile is needed |
| `lockup-20.svg` (+ `-dark`) | The lockup fitted for a 20 px header | The site header |
| `favicon.svg` | 16 px fit, ink tile on light, paper tile on dark (`prefers-color-scheme`) | Browser tab |
| `png/favicon-{16,32,48}.png` | PNG favicons | Old browsers, `.ico` sources |
| `png/apple-touch-icon.png` | 180, full-bleed square (iOS rounds it) | `apple-touch-icon` |
| `png/icon-192.png`, `png/icon-512.png` | Rounded tile, transparent corners | Web app manifest, `purpose: any` |
| `png/icon-maskable-512.png` | Full-bleed square, mark inside the 80 % safe circle | Manifest, `purpose: maskable` |
| `png/social-card.png` | 1200 × 630 | `og:image` / `twitter:image` |
| `png/github-social-preview.png` | 1280 × 640 | GitHub repository settings › Social preview (upload by hand) |
| `png/avatar-400.png` | Square, full-bleed | npm / GitHub avatar (cropped to a circle there) |

`-dark` means "for dark backgrounds".

## Rules

- **Bare mark or tile.** The bare mark only at a cap height of 24 px or more (the heel, 33/720 of the cap height, is then at least 1 px).
  Below that, always the tile. At 16–32 px use the fitted `mark-small-*` files, never a scaled `tile.svg`.
- **Wordmark or lockup.** The wordmark only at a font size of 50 px or more. Below that, the lockup.
- **Clear space.** Around the mark: 1/4 of its height. Around the wordmark: 1/2 of its cap height.
- **Minimum sizes.** Tile 16 px. Bare mark 24 px cap. Wordmark 50 px font size. Lockup 16 px font size.
- **Tile.** Corner radius 21.875 % of the side (7 on a 32 grid). The mark is centred on its area centroid, not on its box.

## Colours

Two colours, the app's light-theme tokens in `app/src/style.css`:

| Name | Hex | Token |
|---|---|---|
| Ink | `#111111` | `--text` |
| Paper | `#ebeae6` | `--bg` |

Contrast 15.7 : 1. The app's orange (`--accent`, `#b84608`) is the colour of its main actions; it is never used in the
mark, the wordmark or the tile. No gradients, tints or other colours.

## Don'ts

Do not stretch the mark, recolour it, use it bare below 24 px cap height, even out the three strokes, draw it as an
outline, or set it on a busy photo or pattern.

## Typeface

The mark and the wordmark are drawn from Instrument Sans (wght 600, wdth 100), © 2022 The Instrument Sans Project
Authors, licensed under the SIL Open Font License 1.1: see `src/OFL-InstrumentSans.txt`. `src/glyphs.json` holds the
outlines used here; regenerate it with `python3 brand/src/extract_glyphs.py <InstrumentSans[wdth,wght].ttf>` (needs
fontTools).
