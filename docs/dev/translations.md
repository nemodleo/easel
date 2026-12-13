# Translations

Easel's interface is English by default and Korean for anyone who picks it (or whose browser asks for it). Japanese and Chinese are planned. This note describes where the strings live today, the layout we want before adding a third language, and the steps to get there.

## Where the strings are today

| Surface | File | Shape | How the language is chosen |
| --- | --- | --- | --- |
| The app (canvas, panels, menus) | `app/src/strings.ts` | `const en = {…}` and `const ko: Strings = {…}` in one file, about 1,350 keys each; `languages = { en, ko }` | A saved choice (View menu, `localStorage` key `design-canvas:lang`), else `ko-*` in `navigator.language` → Korean, everything else English (`pickLang`) |
| Easel Cloud pages | `cloud/src/i18n.mjs` | `const ko = {…}`, `const en = {…}`, `LANGS = { en, ko }`, about 270 keys each | The `__Host-easel_lang` cookie (the language control at the bottom right of every page), else `Accept-Language` (`ko*` → Korean) |
| Cloud legal pages | `cloud/src/legal.mjs` | Four documents (privacy and terms, Korean and English); Korean governs | Same as the Cloud pages |
| Cloud mail | `cloud/src/mail.mjs` | Korean only | — |
| Link page (live share and Cloud links) | `app/live/shell/shell.js` (`T`), `app/live/shell/cloud.js` (`CT`) | `const T = ko ? {…} : {…}`, 11 and 14 keys | `navigator.language` only, no saved choice |

Functions are allowed as values (`(n) => \`${n} boards\``), so a translation can handle plurals and word order itself. Korean helpers such as particle choice (`j(word, "을/를")`) live next to the Korean table.

### What checks them

- `npm run typecheck`: in the app, `ko` is typed as `Strings` (the widened type of `en`), so a missing or extra key is a type error.
- `test/strings.test.mjs`: the app's tables have the same keys, the same value kinds and the same function arities, every function returns text, and some Korean style rules.
- `npm run i18n:check` (`tools/i18n-check.mjs`), also run by `test/i18n-keys.test.mjs` in `npm test`: every surface above that has tables, every locale against English: keys missing, keys only in the locale, functions whose argument count differs. On 2026-12-08 all four surfaces were complete (app 1,357 keys, Cloud 266, link page 11 + 14).

### Known gaps

- Cloud mail is Korean only, also for English-speaking accounts (no mail is sent yet: `MAIL_PROVIDER = "console"`).
- The link page follows the browser language only; it has no saved choice like the app and the Cloud pages.
- Some text is outside the tables: server error messages returned by the Cloud API and the local server, and the CLI output, are English only.

## Target layout

How Excalidraw does it, for reference: one JSON file per locale (`packages/excalidraw/locales/en.json`, `ko-KR.json`, … 57 files including English), English as the source and the fallback for any missing key (`i18n.ts` imports `en.json` as `fallbackLangData`), a generated `percentages.json` with each locale's completion, and a language appears in the picker only above a threshold (85%). Translations come in through Crowdin (`crowdin.yml` maps `en.json` to `%locale%.json`).

Easel is smaller and uses functions as values, so plain JSON does not fit everywhere. The plan:

```
app/src/locales/en.ts        export default { … } as const         (the source; Strings is derived from it)
app/src/locales/ko.ts        export default { … } satisfies Partial<Strings>
app/src/locales/ja.ts        (later)
app/src/locales/index.ts     LANGUAGES, pickLang, lazy import of the picked locale, fallback
cloud/src/locales/en.mjs, ko.mjs, …
app/live/shell/locales/en.js, ko.js, …   (or one small table per locale in the existing files)
```

Rules:

1. **English is the source.** A key is added in `en` first. Other locales may lag.
2. **Fallback to English per key.** A key a locale lacks shows the English text, never `undefined` or the key name. (Today a missing key is a type error; with three or more locales a partial locale must still ship.)
3. **A completeness report, not a wall.** `tools/i18n-check.mjs` already lists missing and extra keys and wrong arities per surface. When partial locales are allowed, it should print a percentage per locale and fail only on extra keys and arity mismatches (those are always bugs), and a locale should be offered in the picker only above a threshold, as Excalidraw does.
4. **Locale codes.** `en`, `ko`, `ja`, `zh-CN`, `zh-TW`. Matching the browser: exact code, then the language part (`ja-JP` → `ja`), then English.
5. **Fonts.** The Cloud pages load Pretendard only for Korean; Japanese and Chinese need their own font decision (system fonts are the likely answer) before they are offered.

## Adding a language (after the migration)

1. Copy `en` on each surface to the new code (`ja.ts`, `ja.mjs`, …) and translate the values. Keep the functions' parameters.
2. Add the code and its name in its own script to `LANGUAGES` (app) and `LANGS` (Cloud). The language controls list every entry.
3. Add the browser matching rule (for example `ja*` → `ja`) to `pickLang`, the Cloud `pick()` and the link page.
4. Run `npm run i18n:check`, `npm run typecheck` and `npm test`.
5. Check the screens with long strings (menus, the share popover, the dashboard) in the language, and add before/after captures to the pull request.

Until the migration lands, a new language means one more table in each file listed above, and `ko` keeps being required to be complete.

## Migration steps

Each step is its own pull request and keeps `npm test` green.

1. **Split the app tables.** Move `en` and `ko` out of `app/src/strings.ts` into `app/src/locales/en.ts` and `ko.ts` unchanged, keep `strings.ts` as the module everything imports (`strings`, `languages`, `LANGUAGES`, `setLang`). No call sites change. Risk: the Korean helpers (`particle`, `j`, `ELEMENTS_KO`) move with `ko.ts`; the tests in `test/strings.test.mjs` load `strings.ts` by transpiling one file and must learn to follow its imports (bundle with Vite or esbuild in the test, or transpile the folder).
2. **Split the Cloud tables** the same way under `cloud/src/locales/`. Risk: the Worker bundle (wrangler) must still include them; check with `npm run cloud:dev`.
3. **Give the link page a table per locale** and read the same saved choice the app uses where possible. Risk: the link page runs under a strict CSP (`script-src 'self'`), so locales must be static files, not inline; `tools/live-build.mjs` must copy them.
4. **Add per-key English fallback** (`{ ...en, ...ko }` at load time, or a proxy) and relax the type of non-English locales to `Partial`. Risk: losing the compile-time completeness check; `i18n:check` then carries it, so its output should be posted on pull requests that touch locales.
5. **Lazy-load locales in the app.** Only the picked locale should be in the first bundle once there are three or more. Risk: a flash of English before the locale arrives; load it before the first render.
6. **Translate Cloud mail** (kind × locale, picked from the account's last page language).
7. **Add `ja`**, then `zh-CN` / `zh-TW`, following the steps above.

Not planned: a translation platform (Crowdin and the like) or translation bots. With one maintainer and a few languages, pull requests against the locale files are enough.
