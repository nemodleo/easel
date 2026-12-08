// AI-generated with Claude Code, 2026-12-08, reviewed by Hyun Park
// The cloud pages' one stylesheet and two small scripts (served from this origin; the CSP allows nothing else). No board content ever
// reaches these pages: names and numbers only, escaped by the server. The system is the redesign boards' (docs/design/screens/
// cloud-redesign-b2-system.html): the app's light tokens unchanged (app/src/style.css) minus its blue; type Instrument Sans + Pretendard
// in five steps 13/20 16/24 20/28 28/36 40/48; a 12-column grid of 72 + 24 gutters (1128 wide); radius 8 / 12; 1 px rules. Fonts are
// self-hosted static assets (cloud/public/fonts, long-cached): Instrument Sans for Latin, Pretendard only on Korean pages and only the
// unicode-range files a page needs. Instrument Sans and Pretendard both have tabular figures, so numbers use tabular-nums.
export const CSS = `
@font-face{font-family:"Instrument Sans";src:url(/fonts/instrument-sans/instrument-sans-latin-wdth.woff2) format("woff2");font-weight:400 700;font-stretch:75% 100%;font-display:swap;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
:root{--paper:#ebeae6;--sheet:#fff;--sheet-2:#f6f5f2;--hover:#efeee9;--pressed:#e4e3dd;--line:#dddcd6;--line-strong:#8a8982;--line-firm:#82817a;--ink:#111;--muted:#5c5c58;--accent:#b84608;--ok:#1e7a4c;--warn:#b42318;
--frame:0 0 0 1px rgba(17,17,17,.05),0 8px 24px -12px rgba(17,17,17,.16);--float:0 0 0 1px rgba(17,17,17,.06),0 2px 4px rgba(17,17,17,.04),0 12px 32px -12px rgba(17,17,17,.2);
--sans:"Instrument Sans","Pretendard Variable",Pretendard,"Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif;--mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,monospace}
*,*::before,*::after{box-sizing:border-box}
html{background:var(--paper)}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:var(--paper);color:var(--ink);font:16px/24px var(--sans);-webkit-font-smoothing:antialiased;overflow-wrap:break-word;font-variant-numeric:tabular-nums;word-spacing:.06em}
:lang(ko){word-break:keep-all}
p,h1,h2,h3,ul,ol,dl,dd,figure{margin:0}
ul,ol{padding:0;list-style:none}
a{color:inherit}
button,input,textarea,select{font:inherit;color:inherit}
svg{display:block}
fieldset{margin:0;padding:0;border:0;min-width:0}
legend{padding:0}
[hidden]{display:none!important}
:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Type: five steps, line heights on the 4 px grid */
.t40{word-spacing:0;font-size:40px;line-height:48px;font-weight:600;letter-spacing:-.02em;text-wrap:balance}
.t28{word-spacing:0;font-size:28px;line-height:36px;font-weight:600;letter-spacing:-.01em;text-wrap:balance}
.t20{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.005em}
.t20r{font-size:20px;line-height:28px;font-weight:400;text-wrap:pretty}
.t16{font-size:16px;line-height:24px;text-wrap:pretty}
.t16s{font-size:16px;line-height:24px;font-weight:600}
.t13{font-size:13px;line-height:20px;word-spacing:.1em;text-wrap:pretty}
.t13s{font-size:13px;line-height:20px;font-weight:600}
:lang(ko) .t40,:lang(ko) .t28{letter-spacing:-.01em}
.mut{color:var(--muted)}
.mono{font-family:var(--mono);font-size:13px;line-height:20px}
.nowrap{white-space:nowrap}

/* Frame: one column of 1128 (12 x 72 + 11 x 24), 156 margins at 1440 */
.w{width:min(1128px,calc(100% - 48px));margin-inline:auto}
.main{flex:1 0 auto;padding-bottom:56px}
.g12{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:24px}
.c1-3{grid-column:1/4}.c1-7{grid-column:1/8}.c1-8{grid-column:1/9}.c5-11{grid-column:5/12}.c8-12{grid-column:8/13}.c9-12{grid-column:9/13}.c4{grid-column:span 4}
.top{height:72px;display:flex;align-items:center;gap:16px}
.top .lock{display:flex;text-decoration:none;border-radius:4px}
.top .lock svg{height:22px;width:auto}
.top .prod{padding-left:12px;box-shadow:inset 1px 0 0 var(--line-strong);font-size:16px;line-height:20px;color:var(--muted);white-space:nowrap}
.tabs{display:flex;gap:24px;margin-left:32px;align-self:stretch}
.tabs a{display:flex;align-items:center;gap:6px;text-decoration:none;font-size:16px;color:var(--muted)}
.tabs a:hover{color:var(--ink)}
.tabs a[aria-current=page]{color:var(--ink);font-weight:600;box-shadow:inset 0 -2px 0 var(--ink)}
.tabs b{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:var(--ink);color:var(--paper);font-size:13px;line-height:20px;font-weight:600}
.me{margin-left:auto;display:flex;align-items:center;gap:12px;font-size:13px;line-height:20px;color:var(--muted);min-width:0}
.me .mail{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.me .other{color:var(--ink);text-underline-offset:3px}
.av{display:inline-grid;place-items:center;flex:none;width:32px;height:32px;border-radius:16px;background:var(--ink);color:var(--paper);font-size:13px;font-weight:600}
.chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:14px;box-shadow:inset 0 0 0 1px var(--line-strong);font-size:13px;color:var(--ink);white-space:nowrap}
.foot{flex:none;min-height:64px;display:flex;align-items:center;gap:24px;font-size:13px;line-height:20px;color:var(--muted);box-shadow:inset 0 1px 0 var(--line)}
.foot .links{display:flex;flex-wrap:wrap;gap:8px 24px}
.foot .links a{text-decoration:none}
.foot .links a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:3px}

/* Language control: the current language in its own script and a chevron, never a flag; the list opens upwards */
.lang{position:relative;margin-left:auto}
.lang summary{list-style:none;display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 10px 0 12px;border-radius:8px;box-shadow:inset 0 0 0 1px var(--line-strong);font-size:13px;color:var(--ink);cursor:pointer;white-space:nowrap}
.lang summary::-webkit-details-marker{display:none}
.lang summary:hover{background:var(--hover)}
.lang[open] .chev{transform:rotate(180deg)}
.lang .menu{position:absolute;z-index:20;right:0;bottom:calc(100% + 8px);width:240px;padding:6px;border-radius:12px;background:var(--sheet);box-shadow:var(--float)}
.lang .menu a{display:flex;align-items:center;gap:12px;height:40px;padding:0 12px 0 24px;border-radius:8px;font-size:16px;color:var(--ink);text-decoration:none}
.lang .menu a:hover{background:var(--hover)}
.lang .menu a[aria-current]{background:var(--pressed);font-weight:600;padding-left:12px}
.lang .menu a[aria-current]::before{content:"";width:6px;height:6px;border-radius:3px;background:var(--ink)}
.lang .menu .sub{margin-left:auto;font-size:13px;color:var(--muted);font-weight:400}
.lang .note{margin:6px 4px 0;padding:8px 8px 4px;border-top:1px solid var(--line);font-size:13px;line-height:20px;color:var(--muted)}

/* Parts */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 16px;border:0;border-radius:8px;background:var(--sheet);color:var(--ink);font-size:16px;line-height:24px;font-weight:500;white-space:nowrap;box-shadow:inset 0 0 0 1px var(--line-strong);text-decoration:none;cursor:pointer}
.btn:hover{background:var(--hover)}
.btn.sm{height:32px;padding:0 12px;font-size:13px;line-height:20px}
.btn.lg{height:48px;padding:0 20px}
.btn.ink{background:var(--ink);color:var(--paper);box-shadow:none;font-weight:600}
.btn.ink:hover{background:#2a2a28}
.btn.acc{background:var(--accent);color:#fff;box-shadow:none;font-weight:600}
.btn.acc:hover{background:#a23e07}
.btn.red{background:var(--warn);color:#fff;box-shadow:none;font-weight:600}
.btn.red:hover{background:#9b1e14}
.btn.q{background:transparent;box-shadow:none;color:var(--muted);padding:0 8px}
.btn.q:hover{color:var(--ink);background:var(--hover)}
.btn.full{width:100%}
.btn[disabled]{opacity:.4;cursor:not-allowed}
.btn .g{flex:none}
form.inline{display:inline-flex}
.sheet{background:var(--sheet);border-radius:12px;box-shadow:var(--frame)}
.bleed{margin-inline:-24px}
.hr{height:1px;background:var(--line)}
.dot{display:inline-block;width:8px;height:8px;border-radius:4px;background:var(--ok);flex:none}
.dot.off{background:transparent;box-shadow:inset 0 0 0 1.5px var(--line-strong)}
.dot.off.on{background:var(--ok);box-shadow:none}
.dot.wait{background:var(--line-strong)}
.dot.ink{background:var(--ink)}
.tag{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 8px;border-radius:6px;font-size:13px;line-height:20px;font-weight:500;white-space:nowrap;box-shadow:inset 0 0 0 1px var(--line);color:var(--ink);background:var(--sheet)}
.tag.ink{background:var(--ink);color:var(--paper);box-shadow:none;font-weight:600}
.tag.soft{background:var(--sheet-2)}
.new{display:inline-flex;align-items:center;height:24px;padding:0 8px;border-radius:12px;background:var(--ink);color:var(--paper);font-size:13px;line-height:20px;font-weight:600;white-space:nowrap}
.lbl{display:block;margin-bottom:8px;font-size:13px;line-height:20px;font-weight:600;color:var(--ink)}
.field{display:block;width:100%;height:40px;padding:0 12px;border:0;border-radius:8px;background:var(--sheet);box-shadow:inset 0 0 0 1px var(--line-strong);font-size:16px;color:var(--ink)}
.field::placeholder{color:var(--muted)}
.field.sm{height:32px;font-size:13px}
.field.area{height:auto;min-height:72px;padding:8px 12px;line-height:24px;resize:vertical}
.seg{display:inline-flex;padding:3px;border-radius:10px;background:var(--pressed)}
.seg a,.seg label span{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 16px;border-radius:7px;font-size:16px;color:var(--muted);text-decoration:none;cursor:pointer;white-space:nowrap}
.seg a b{font-weight:600;color:var(--ink)}
.seg a[aria-current],.seg input:checked+span{background:var(--sheet);color:var(--ink);font-weight:600;box-shadow:0 1px 2px rgba(17,17,17,.12),0 0 0 1px rgba(17,17,17,.06)}
.seg.sm a{height:30px;padding:0 12px;font-size:13px}
.seg input,.pick input{position:absolute;opacity:0;width:1px;height:1px}
.seg input:focus-visible+span,.pick input:focus-visible+span{outline:2px solid var(--ink);outline-offset:2px}
.pick{display:flex;gap:8px;flex-wrap:wrap}
.pick label{display:inline-flex}
.pick span,.chipb{display:inline-flex;align-items:center;height:32px;padding:0 12px;border:0;border-radius:16px;background:transparent;box-shadow:inset 0 0 0 1px var(--line-strong);font-size:13px;line-height:20px;cursor:pointer;white-space:nowrap}
.pick span:hover,.chipb:hover{background:var(--hover)}
.pick input:checked+span,.chipb[aria-pressed=true]{background:var(--ink);color:var(--paper);box-shadow:none;font-weight:600}
.cmd{display:flex;align-items:center;height:48px;padding:0 4px 0 16px;border-radius:10px;background:var(--ink);color:#fff;font:13px/20px var(--mono)}
.cmd .p{color:#a9a9a3;margin-right:8px}
.cmd code{font:inherit}
.cmd .btn{margin-left:auto;height:40px;font-family:var(--sans)}
.err{color:var(--warn);font-weight:600}

/* Meters: words first, the bar repeats them */
.meters{display:grid;gap:16px}
.meter{display:grid;gap:8px}
.meter .h{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.meter .h span:first-child{font-size:13px;line-height:20px;color:var(--muted)}
.meter progress{display:block;width:100%;height:4px;border:0;border-radius:2px;background:var(--line);overflow:hidden;-webkit-appearance:none;appearance:none}
.meter progress::-webkit-progress-bar{background:var(--line);border-radius:2px}
.meter progress::-webkit-progress-value{background:var(--ink);border-radius:2px}
.meter progress::-moz-progress-bar{background:var(--ink);border-radius:2px}

/* Dashboard: the answer band, then the canvases as rows you read (5 + 4 + 3 columns, 96 high) */
.band{padding-top:56px;align-items:end}
.band .head{margin-top:8px}
.lh{display:flex;align-items:center;gap:16px;margin:48px 0 16px}
.lh .lk{margin-left:auto;display:flex;align-items:center;gap:8px;text-align:right}
.list{overflow:hidden}
.row{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:24px;align-items:center;min-height:96px;padding:16px 24px;box-shadow:inset 0 -1px 0 var(--line)}
.row:last-child{box-shadow:none}
.row .c-nm{grid-column:span 5}.row .c-st{grid-column:span 4}.row .c-ac{grid-column:span 3}
.row .nm{font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.005em}
.row.down .nm{color:var(--muted)}
.row .l1{display:flex;align-items:center;gap:8px;font-size:16px;line-height:24px}
.row .l2{display:flex;align-items:center;gap:8px;margin-top:2px}
.acts{display:flex;justify-content:flex-end;align-items:center;gap:8px;flex-wrap:wrap}
.fn{margin-top:20px}
.ask{display:grid;gap:12px;justify-items:start;align-self:end}
.steps{display:grid;align-self:end}
.steps li{display:grid;grid-template-columns:24px 1fr;column-gap:12px}
.steps li>span:last-child{display:grid;padding-bottom:16px}
.steps .rail{display:flex;flex-direction:column;align-items:center}
.steps .rail .dot{margin-top:8px;width:10px;height:10px;border-radius:5px}
.steps .rail i{flex:1;width:1px;background:var(--line-strong);margin:6px 0;min-height:24px}
.gives{margin-top:56px;padding:32px 24px}
.gives li{display:grid;gap:4px;align-content:start}
.gives .big{font-weight:500}
.gives .t16s{margin-top:8px}
.now{margin-top:32px}
.how{margin-top:56px}
.how h2{margin-bottom:16px}
.how li{display:grid;gap:8px;align-content:start;padding-top:20px;box-shadow:inset 0 1px 0 var(--line-strong)}
.how .no,.facts .no{font:13px/20px var(--mono);color:var(--muted)}
.list-sec+.how{margin-top:48px}

/* Canvases as frames (docs/design/screens/cloud-board-feel-*.html), when this tab holds link keys (static/js/frames.js turns the rows
   into these; k.js keeps the list hidden until then, 3 s at most). Four a row at 1128 (4 x 264 + 3 x 24); each cell is three subgrid
   rows (name, frame, status) so frame tops line up while names grow upward, at most 3 lines. The frame is square-cornered, 16:10 like a
   1440 x 900 board, with the app's resting frame shadow; inside, the canvas's boards (frames.js, layout.js). A canvas that is down keeps a
   1 px line (--line-firm, 3.25:1 on the paper) and hollow boards; nothing to draw leaves one sentence in the frame's place. */
.k .list{visibility:hidden;animation:k-show 0s linear 3s forwards}
@keyframes k-show{to{visibility:visible}}
.lh:has(+.cvs){margin-bottom:20px}
.cvs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));column-gap:24px;row-gap:40px}
.cv{display:grid;grid-row:span 3;grid-template-rows:subgrid;row-gap:0;min-width:0}
.cv-nm{align-self:end;padding-bottom:8px;font-size:16px;line-height:24px;font-weight:600;letter-spacing:-.005em;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;line-clamp:3;overflow:hidden}
.cv.down .cv-nm{color:var(--muted)}
.cv-fr{position:relative;display:block;aspect-ratio:16/10;background:var(--sheet);box-shadow:var(--frame);text-decoration:none;overflow:hidden}
a.cv-fr:hover,a.cv-fr:focus-visible{box-shadow:0 0 0 2px var(--line-strong),var(--frame)}
.cv-fr svg{position:absolute;inset:0;width:100%;height:100%}
.cv-fr .b{fill:var(--sheet-2);stroke:var(--line-strong);stroke-width:1;vector-effect:non-scaling-stroke}
.cv-fr .b.cm{fill:var(--ink);stroke:var(--ink)}
.cv-fr .tn{fill:var(--muted)}
.cv.down .cv-fr{background:transparent;box-shadow:inset 0 0 0 1px var(--line-firm)}
.cv.down .cv-fr .b{fill:none}
.cv.down .cv-fr .tn{fill:var(--line-strong)}
.cv-fr.none,.cv.down .cv-fr.none{background:none;box-shadow:none}
.cv-fr.none p{max-width:232px}
.cv-st{padding-top:12px;display:grid;align-content:start}
.cv .l1{display:flex;align-items:center;gap:8px;font-size:16px;line-height:24px}
.cv .l2{display:flex;align-items:center;gap:8px;min-height:24px;margin-top:4px;min-width:0}
.cv .l2 .t13{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cv .acts{justify-content:flex-start;margin-top:12px}

/* Account tab */
.kvs dl{display:block}
.kv{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));column-gap:24px;padding:20px 24px;box-shadow:inset 0 -1px 0 var(--line)}
.kv:last-child{box-shadow:none}
.kv dt{grid-column:span 3;color:var(--muted)}
.kv dd{grid-column:span 9}
.langs{display:flex;flex-wrap:wrap;gap:8px}
.btn.on,.btn.on:hover{background:var(--ink);color:var(--paper);box-shadow:none;font-weight:600;cursor:default}
.stack{display:grid;gap:4px;justify-items:start}
.kvs{margin-top:48px}
.sw{display:inline-flex;align-items:center;gap:12px}
.switch{width:36px;height:20px;border-radius:10px;border:0;padding:0;background:var(--line-strong);position:relative;flex:none;cursor:pointer}
.switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s}
.switch[aria-checked=true]{background:var(--ink)}
.switch[aria-checked=true]::after{left:18px}
.acct-acts{display:flex;align-items:center;gap:24px;flex-wrap:wrap;margin-top:24px}
.acct-acts .del{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.confirm{max-width:744px}
.confirm .lead{margin-top:16px}
.confirm>.t13{margin-top:12px}
.delform{display:grid;gap:0;max-width:456px;margin-top:32px}
.delform .acts{justify-content:flex-start;margin-top:16px}

/* Sign-in and message pages: the wordmark leads */
.signin .hero{padding-top:96px;align-items:start}
.wm96 svg{height:96px;width:auto}
.signin .say{margin-top:56px}
.signin .lead{margin-top:20px;max-width:648px}
.signin .card{padding:32px;display:grid;gap:16px;margin-top:8px;align-content:start}
.signin .card .btn .g{width:18px;height:18px}
.consent{font-size:13px;line-height:20px;color:var(--muted)}
.consent a{color:var(--ink);text-underline-offset:2px}
.newto{display:grid;gap:8px}
.facts{margin-top:56px;padding-top:28px;box-shadow:inset 0 1px 0 var(--line-strong)}
.facts>div{display:grid;gap:8px;align-content:start}
.msg{padding-top:56px;max-width:648px}
.wm36 svg{height:36px;width:auto}
.msg h1{margin-top:40px}
.msg .say{margin-top:8px}
.msg .acts{justify-content:flex-start;margin-top:24px}
.msg .consent{margin-top:16px}
.rform{display:grid;gap:20px;margin-top:28px}
.rform .hint{margin-top:8px}
.rpt .err{margin-top:16px}

/* Admin: the answer, then the list (7 columns) and the panel (5) */
.band.adm{padding-top:32px}
.md{margin-top:32px;align-items:start}
.tools{display:flex;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap}
.search{margin-left:auto;width:240px}
.search .field{height:36px;font-size:13px}
.alist{overflow:hidden}
.ar{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:16px;min-height:72px;padding:12px 20px;box-shadow:inset 0 -1px 0 var(--line);text-decoration:none}
.alist li:last-child .ar{box-shadow:none}
.ar:hover{background:var(--sheet-2)}
.ar:focus-visible{outline-offset:-2px}
.ar.sel,.ar.sel:hover{background:var(--pressed);box-shadow:inset 3px 0 0 var(--ink),inset 0 -1px 0 var(--line)}
.ar .txt{display:grid;min-width:0}
.ar .e{font-size:16px;line-height:24px;font-weight:600}
.idm{font:600 13px/20px var(--mono)}
.idm.lg{font-size:16px;line-height:24px}
.ar .r{display:flex;align-items:center;gap:16px}
.ar .r .n{font-size:13px;color:var(--muted);text-align:right;min-width:80px;white-space:nowrap}
.empty{padding:24px 20px}
.pn{padding:28px;display:grid;gap:20px;align-content:start}
.pn.quiet{padding-top:20px}
.pn .hd{display:grid;gap:4px}
.pn section{display:grid;gap:12px}
.planf,.actf{display:grid;gap:20px}
.cons{padding:14px 16px;border-radius:8px;background:var(--sheet-2);box-shadow:inset 0 0 0 1px var(--line);font-size:13px;line-height:20px;color:var(--muted)}
.until{display:grid;gap:8px}
.until .lbl{margin-bottom:0}
.until .field{width:200px}
.planf:has(input[name=plan][value=free]:checked) .until,.planf:has(input[name=plan][value=free]:checked) .c-cloud,.planf:has(input[name=plan][value=cloud]:checked) .c-free{display:none}
.planf:has(input[name=plan][value=free]:checked) .go{background:var(--ink)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px 24px}
.two dt{font-size:13px;line-height:20px;color:var(--muted)}
.two dd{font-size:20px;line-height:28px;font-weight:600}
.reps{display:grid;gap:8px}
.rep{padding:12px 14px;border-radius:8px;box-shadow:inset 0 0 0 1px var(--line);display:grid;gap:6px}
.rep .h{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.rep.c{padding:8px 14px}
.openf{display:flex;gap:8px;align-items:center;margin-top:4px}
.dec{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.log{display:grid}
.log li{display:grid;grid-template-columns:132px minmax(0,1fr);gap:12px;padding:8px 0;box-shadow:inset 0 1px 0 var(--line)}
.log li:first-child{box-shadow:none}
.adminfoot{margin-top:32px}
.logw{margin-top:32px;overflow-x:auto}
.logt{width:100%;border-collapse:collapse;font-size:13px;line-height:20px}
.logt th{text-align:left;font-weight:600;color:var(--muted);padding:12px 16px;box-shadow:inset 0 -1px 0 var(--line);white-space:nowrap}
.logt td{padding:12px 16px;box-shadow:inset 0 -1px 0 var(--line);vertical-align:top}
.logt tr:last-child td{box-shadow:none}
.logt th:first-child,.logt td:first-child{padding-left:24px}
.more{margin-top:16px}

/* Legal: contents, then the document at a reading measure */
.doc{padding-top:48px;align-items:start}
.toc{position:sticky;top:24px;display:grid;gap:12px;padding-top:8px}
.toc ol{display:grid;gap:2px}
.toc a{display:block;padding:4px 0 4px 12px;text-decoration:none;font-size:13px;line-height:20px;color:var(--muted);box-shadow:inset 1px 0 0 var(--line)}
.toc a:hover{color:var(--ink);box-shadow:inset 2px 0 0 var(--ink)}
.legal h1{margin-bottom:12px}
.legal .meta{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:13px;line-height:20px}
.legal .lead{margin-top:32px;font-size:20px;line-height:32px;text-wrap:pretty}
.legal section{scroll-margin-top:24px}
.legal h2{margin:40px 0 12px;font-size:20px;line-height:28px;font-weight:600}
.legal h2 .no{font:400 13px/28px var(--mono);color:var(--muted);margin-right:8px}
.legal p,.legal li{font-size:17px;line-height:28px;text-wrap:pretty}
.legal p+p{margin-top:12px}
.legal ul{margin:8px 0;display:grid;gap:4px}
.legal li{padding-left:20px;position:relative}
.legal li::before{content:"";position:absolute;left:4px;top:13px;width:6px;height:2px;background:var(--ink)}
.legal .tbl{margin:16px 0;border-radius:12px;background:var(--sheet);box-shadow:var(--frame);overflow-x:auto}
.legal table{width:100%;border-collapse:collapse;font-size:13px;line-height:20px;min-width:560px}
.legal th{text-align:left;font-weight:600;color:var(--muted);padding:12px 16px;box-shadow:inset 0 -1px 0 var(--line)}
.legal td{padding:12px 16px;vertical-align:top;box-shadow:inset 0 -1px 0 var(--line)}
.legal tr:last-child td{box-shadow:none}

/* Below 1176: the margins shrink to 24 and the sheets stop bleeding; below 1000 the admin panel goes under the list */
@media (max-width:1175px){.bleed{margin-inline:0}}
@media (max-width:1000px){.md>.c1-7,.md>.c8-12{grid-column:1/-1}.md>.c8-12{margin-top:24px}.band>.c1-8,.band>.c9-12{grid-column:1/-1}.band>.c9-12{margin-top:24px}.c1-3.toc{display:none}.c5-11.legal{grid-column:1/-1}}
/* Narrow (720 and below): one column; the same sentences, one line at a time */
@media (max-width:720px){
.w{width:calc(100% - 40px)}
.g12>*{grid-column:1/-1}
.t40{font-size:28px;line-height:36px}
.top{height:auto;flex-wrap:wrap;padding-top:12px;row-gap:0}
.top .prod{padding-left:10px}
.tabs{order:3;width:100%;margin-left:0;height:44px;box-shadow:inset 0 -1px 0 var(--line);gap:20px}
.me .mail,.chip{display:none}
.band{padding-top:24px}
.band>.c9-12{margin-top:20px}
.meters{grid-template-columns:1fr 1fr}
.meter .h{font-size:13px}
.lh{margin:28px 0 12px;flex-wrap:wrap}
.lh .lk{margin-left:0;text-align:left}
.list{margin-inline:-8px}
.row{display:grid;grid-template-columns:1fr;gap:4px;padding:16px}
.row .c-nm,.row .c-st,.row .c-ac{grid-column:1/-1}
.row .nm{font-size:16px;line-height:24px}
.row .l1{font-size:13px;line-height:20px;margin-top:4px}
.row .c-ac{justify-content:flex-start;margin-top:8px}
.cvs{grid-template-columns:minmax(0,1fr);row-gap:32px}
.cv-fr.none:not(.fail){aspect-ratio:auto}
.gives{padding:24px 20px}
.gives li+li,.how li+li,.facts>div+div{margin-top:24px}
.signin .hero{padding-top:32px}
.wm96 svg{height:56px}
.signin .say{margin-top:32px}
.signin .card{margin-top:32px;padding:24px}
.kv dt,.kv dd{grid-column:1/-1}
.kv{padding:16px 20px;row-gap:4px}
.search{width:100%;margin-left:0}
.dec{grid-template-columns:1fr}
.foot{flex-wrap:wrap;padding:16px 0 20px;gap:12px 16px}
.foot .links{gap:8px 16px}
.lang{margin-left:0}
.lang .menu{left:0;right:auto;width:min(366px,calc(100vw - 40px))}
.msg{padding-top:32px}
}
`;

/** Dashboard and sign-in: fills "Copy link" from the fragment Easel opened this tab with (links never reach the server), copies the
 * install command, confirms deletions, and holds a confirm button until the typed email matches */
export const DASH_JS = `
(function(){
  var KEY="easel-cloud:links";var links=null;
  var m=/^#k=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if(m){try{links=JSON.parse(atob(m[1].replace(/-/g,"+").replace(/_/g,"/")));sessionStorage.setItem(KEY,JSON.stringify(links))}catch(e){}history.replaceState(null,"",location.pathname+location.search)}
  if(!links){try{links=JSON.parse(sessionStorage.getItem(KEY)||"null")}catch(e){}}
  var unlocked=false;
  var done=function(b){var s=b.lastChild;var was=s.textContent;s.textContent=b.getAttribute("data-done");setTimeout(function(){s.textContent=was},1600)};
  document.querySelectorAll("[data-copy]").forEach(function(b){
    var l=links&&links[b.getAttribute("data-copy")];
    if(!l||typeof l!=="string"||!/^https?:\\/\\/[^#]+#c\\.[A-Za-z0-9_.-]+$/.test(l))return;
    unlocked=true;b.hidden=false;
    b.addEventListener("click",function(){navigator.clipboard.writeText(l).then(function(){done(b)},function(){})});
  });
  if(navigator.clipboard)document.querySelectorAll("[data-copy-text]").forEach(function(b){b.hidden=false;b.addEventListener("click",function(){navigator.clipboard.writeText(b.getAttribute("data-copy-text")).then(function(){done(b)},function(){})})});
  var n=document.getElementById("lock-note");if(n&&unlocked){n.textContent=n.getAttribute("data-unlocked");n.previousElementSibling&&n.previousElementSibling.classList.add("on")}
  document.querySelectorAll("form[data-confirm]").forEach(function(f){f.addEventListener("submit",function(e){if(!confirm(f.getAttribute("data-confirm")))e.preventDefault()})});
  document.querySelectorAll("[data-match]").forEach(function(i){var b=document.getElementById(i.getAttribute("data-for"));var want=i.getAttribute("data-match");var t=function(){b.disabled=i.value.trim().toLowerCase()!==want};i.addEventListener("input",t);t()});
  document.querySelectorAll("button.switch[data-form]").forEach(function(s){s.addEventListener("click",function(){document.getElementById(s.getAttribute("data-form")).submit()})});
})();
`;

/** Admin: quick end dates (the picked one shows pressed), the plan button's words, reason required before a button can be pressed */
export const ADMIN_JS = `
(function(){
  document.querySelectorAll("[data-days]").forEach(function(b){b.addEventListener("click",function(){var i=document.getElementById(b.getAttribute("data-for"));var d=b.getAttribute("data-days");if(d==="none"){i.value=""}else{var t=new Date(Date.now()+Number(d)*864e5);i.value=t.toISOString().slice(0,10)}b.parentNode.querySelectorAll("[data-days]").forEach(function(o){o.setAttribute("aria-pressed",o===b?"true":"false")})})});
  document.querySelectorAll("input[type=date]").forEach(function(i){i.addEventListener("input",function(){document.querySelectorAll("[data-for='"+i.id+"']").forEach(function(o){o.setAttribute("aria-pressed","false")})})});
  document.querySelectorAll("form[data-plan]").forEach(function(f){var b=f.querySelector("button[type=submit]");var set=function(){var p=f.querySelector("input[name=plan]:checked");if(p)b.textContent=b.getAttribute(p.value==="cloud"?"data-cloud":"data-free")};f.addEventListener("change",set);set()});
  document.querySelectorAll("form textarea[name=reason],form input[name=reason]").forEach(function(r){var bs=r.form.querySelectorAll("button[type=submit]");var t=function(){bs.forEach(function(b){b.disabled=!r.value.trim()})};r.addEventListener("input",t);t()});
})();
`;
