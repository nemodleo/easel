// AI-generated with Claude Code, 2026-12-07, reviewed by Hyun Park
// The cloud pages' one stylesheet and two small scripts (served from this origin; the CSP allows nothing else). No board content ever
// reaches these pages: names and numbers only, escaped by the server.
export const CSS = `
:root{--bg:#f4f3f0;--card:#fff;--line:#e6e5e1;--text:#111;--sub:#5c5c58;--muted:#86857f;--accent:#c4320a;--accent-bg:#fdead7;--blue:#155eef;--blue-bg:#e8efff;--danger:#c01616;--ok:#099250;--focus:#155eef}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Apple SD Gothic Neo","Noto Sans KR",sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.top{display:flex;align-items:center;gap:24px;height:60px;padding:0 32px;background:var(--card);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:12px;text-decoration:none;font-weight:600;font-size:15px}
.brand svg{display:block;height:20px;width:auto}
.brand .sep{width:1px;height:20px;background:var(--line)}
.brand .prod{color:var(--sub)}
.tabs{display:flex;gap:4px}
.tabs a{padding:6px 12px;border-radius:8px;text-decoration:none;color:var(--sub);font-size:14px}
.tabs a[aria-current=page]{background:#ebeae6;color:var(--text);font-weight:600}
.who{margin-left:auto;display:flex;align-items:center;gap:12px;font-size:14px}
.av{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--blue);color:#fff;font-weight:700;font-size:13px}
.av.admin{background:#111}
.badge{padding:2px 8px;border:1px solid var(--line);border-radius:6px;background:#f7f6f3;font-size:12px;font-weight:600;color:var(--sub)}
main{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:24px;padding:28px 32px 40px;align-items:start}
main.one{grid-template-columns:minmax(0,1fr)}
h1{margin:0;font-size:24px;line-height:32px;font-weight:700;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
h1 small{font-size:13px;font-weight:400;color:var(--sub)}
h2{margin:0 0 12px;font-size:16px;line-height:24px}
.note{margin:8px 0 16px;color:var(--sub);font-size:13px;display:flex;align-items:center;gap:8px}
.dot{width:7px;height:7px;border-radius:50%;background:var(--muted);flex:none}
.dot.on{background:var(--ok)}
.foot-note{margin:10px 0 0;color:var(--sub);font-size:13px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px}
.pad{padding:20px}
.stack>*+*{margin-top:16px}
table{width:100%;border-collapse:collapse;font-size:14px}
th{text-align:left;font-weight:500;color:var(--sub);font-size:13px;padding:12px 14px;border-bottom:1px solid var(--line);white-space:nowrap}
td{padding:12px 14px;border-bottom:1px solid var(--line);vertical-align:middle}
tr:last-child td{border-bottom:0}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
tr.sel td{background:#eef3ff}
tr.click td a.rowlink{text-decoration:none;display:block}
.name{font-weight:600;word-break:break-word}
.meta{color:var(--sub);font-size:13px}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}
.tag{display:inline-block;padding:1px 8px;border-radius:6px;font-size:12px;font-weight:600;white-space:nowrap;line-height:20px}
.tag.cloud,.tag.open{background:var(--accent-bg);color:var(--accent)}
.tag.free{border:1px solid var(--line);color:var(--sub);background:#f7f6f3}
.tag.req{background:var(--blue-bg);color:var(--blue)}
.tag.down{border:1px solid #111;color:#111;background:#fff}
.tag.new{background:#fee4e2;color:#b42318}
.tag.closed{border:1px solid var(--line);color:var(--sub)}
.acts{display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap}
form.inline{display:inline}
button,.btn{font:inherit;font-size:13px;line-height:20px;padding:5px 12px;border-radius:8px;border:1px solid var(--line);background:#f7f6f3;color:var(--text);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
button:hover,.btn:hover{background:#efeee9}
button.primary,.btn.primary{background:#111;border-color:#111;color:#fff;font-weight:600}
button.primary:hover{background:#2a2a28}
button.wide{width:100%;justify-content:center;padding:9px 12px}
button.link{border:0;background:none;padding:0 4px;color:var(--danger)}
button.link:hover{text-decoration:underline;background:none}
button[disabled]{opacity:.45;cursor:not-allowed}
.danger{color:var(--danger)}
.copy[hidden]{display:none}
.kv{display:flex;justify-content:space-between;gap:12px;font-size:14px;padding:4px 0}
.kv span:first-child{color:var(--sub)}
/* Spacing helpers (the pages' CSP allows no inline style attributes) */
.mt8{margin-top:8px}.mt12{margin-top:12px}.mt16{margin-top:16px}.m2{margin:2px 0 0}.m6{margin:6px 0 0}.m8{margin:8px 0 0}
.start{justify-content:flex-start}.g16{gap:16px}.span-all{grid-column:1/-1}.w480{max-width:480px}.w520{max-width:520px}
button.danger-fill,.danger-fill{background:#c01616;border-color:#c01616;color:#fff}
.bar{display:block;width:100%;height:6px;margin:6px 0 12px;border:0;border-radius:3px;background:#ebeae6;overflow:hidden;-webkit-appearance:none;appearance:none}
.bar::-webkit-progress-bar{background:#ebeae6;border-radius:3px}
.bar::-webkit-progress-value{background:#111;border-radius:3px}
.bar::-moz-progress-bar{background:#111;border-radius:3px}
.sw{display:flex;align-items:center;gap:10px;font-size:14px;margin:8px 0}
.switch{width:34px;height:20px;border-radius:10px;border:0;padding:0;background:#c9c8c2;position:relative;flex:none}
.switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s}
.switch[aria-checked=true]{background:var(--blue)}
.switch[aria-checked=true]::after{left:16px}
.switch:hover{background:#b9b8b2}.switch[aria-checked=true]:hover{background:#0f4fd6}
.row{display:flex;gap:12px;align-items:center;justify-content:space-between}
.lock{display:flex;gap:10px;padding:12px;border-radius:8px;background:#f4f3f0;color:var(--sub);font-size:13px}
.panel h3{margin:0;font-size:17px;display:flex;align-items:center;gap:8px;word-break:break-all}
.panel section{padding:20px;border-top:1px solid var(--line)}
.panel section:first-child{border-top:0}
label.field{display:block;font-size:13px;color:var(--sub);margin:12px 0 6px}
input[type=text],input[type=date],input[type=email],input[type=search],input[type=url],textarea{width:100%;font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:#f7f6f3;color:var(--text)}
textarea{min-height:72px;resize:vertical}
.seg{display:flex;gap:6px;flex-wrap:wrap}
.seg label{display:inline-flex}
.seg input{position:absolute;opacity:0;width:1px;height:1px}
.seg span{padding:5px 12px;border:1px solid var(--line);border-radius:8px;background:#fff;font-size:14px;cursor:pointer}
.seg input:checked+span{background:#111;color:#fff;border-color:#111;font-weight:600}
.seg input:focus-visible+span{outline:2px solid var(--focus);outline-offset:2px}
.grid2{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:end}
.small{font-size:12px;color:var(--muted)}
.hint{font-size:13px;color:var(--sub)}
.filters{display:flex;gap:4px;margin:16px 0 12px}
.filters a{padding:6px 12px;border-radius:8px;text-decoration:none;color:var(--sub)}
.filters a[aria-current=true]{background:#ebeae6;color:var(--text);font-weight:600}
.filters b{color:var(--accent);margin-left:4px}
.search{display:flex;gap:8px;align-items:center}
.search input{width:300px;background:#fff}
.log{list-style:none;margin:0;padding:0}
.log li{display:grid;grid-template-columns:110px 1fr;gap:12px;padding:8px 0;border-top:1px solid var(--line);font-size:13px}
.log li:first-child{border-top:0}
.report{padding:12px;border:1px solid var(--line);border-radius:8px;margin-top:8px;font-size:13px}
.report p{margin:6px 0 0;white-space:pre-wrap;word-break:break-word}
.stats{display:grid;grid-template-columns:1fr 1fr;gap:8px 16px}
.stats div{display:flex;flex-direction:column}
.stats b{font-size:15px}
.site-foot{display:flex;justify-content:space-between;gap:16px;padding:20px 32px 28px;color:var(--sub);font-size:13px}
.site-foot nav{display:flex;gap:16px;flex-wrap:wrap}
.center{min-height:100vh;display:grid;place-items:center;padding:24px}
.msg{max-width:440px}
.msg svg{display:block;margin-bottom:32px}
.msg h1{font-size:20px;line-height:28px;margin-bottom:8px}
.msg p{margin:0 0 12px;color:var(--sub);font-size:15px;line-height:24px;word-break:keep-all}
.msg form{margin-top:16px}
.err{color:var(--danger);font-size:13px;margin:8px 0}
.consent,.msg p.consent{margin:16px 0 0;font-size:13px;line-height:20px;color:var(--sub);word-break:keep-all}
.consent a{color:var(--text)}
.legal{max-width:760px;width:100%;margin:0 auto;word-break:keep-all;overflow-wrap:anywhere}
.legal h1{margin-bottom:6px}
.legal .meta{margin:0 0 4px}
.legal .lead{margin:16px 0 8px;font-size:16px;line-height:26px}
.legal section{margin-top:28px}
.legal h2{margin:0 0 8px;font-size:17px}
.legal p,.legal li{font-size:15px;line-height:25px;margin:0 0 8px}
.legal ul{margin:0 0 8px;padding-left:20px}
.legal .tbl{overflow-x:auto;margin:8px 0 12px;border:1px solid var(--line);border-radius:12px;background:var(--card)}
.legal table{font-size:13px;min-width:640px}
.legal th,.legal td{vertical-align:top;line-height:20px;white-space:normal;padding:10px 12px}
.flash{margin:0 0 12px;padding:10px 12px;border-radius:8px;background:#ecfdf3;color:#05603a;font-size:13px}
.empty{padding:32px;text-align:center;color:var(--sub)}
@media (max-width:1000px){main{grid-template-columns:minmax(0,1fr)}.top{padding:0 16px;gap:12px}main{padding:20px 16px}.who span.mail{display:none}}
`;

/** Dashboard: fills "Copy link" from the fragment Easel opened this tab with (links never reach the server), and confirms deletions */
export const DASH_JS = `
(function(){
  var KEY="easel-cloud:links";var links=null;
  var m=/^#k=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if(m){try{links=JSON.parse(atob(m[1].replace(/-/g,"+").replace(/_/g,"/")));sessionStorage.setItem(KEY,JSON.stringify(links))}catch(e){}history.replaceState(null,"",location.pathname+location.search)}
  if(!links){try{links=JSON.parse(sessionStorage.getItem(KEY)||"null")}catch(e){}}
  var unlocked=false;
  document.querySelectorAll("[data-copy]").forEach(function(b){
    var l=links&&links[b.getAttribute("data-copy")];
    if(!l||typeof l!=="string"||!/^https?:\\/\\/[^#]+#c\\.[A-Za-z0-9_.-]+$/.test(l))return;
    unlocked=true;b.hidden=false;
    b.addEventListener("click",function(){navigator.clipboard.writeText(l).then(function(){b.lastChild.textContent=b.getAttribute("data-done")},function(){})});
  });
  var n=document.getElementById("lock-note");if(n&&unlocked){n.textContent=n.getAttribute("data-unlocked");n.previousElementSibling&&n.previousElementSibling.classList.add("on")}
  document.querySelectorAll("form[data-confirm]").forEach(function(f){f.addEventListener("submit",function(e){if(!confirm(f.getAttribute("data-confirm")))e.preventDefault()})});
  document.querySelectorAll("[data-match]").forEach(function(i){var b=document.getElementById(i.getAttribute("data-for"));var want=i.getAttribute("data-match");var t=function(){b.disabled=i.value.trim().toLowerCase()!==want};i.addEventListener("input",t);t()});
  document.querySelectorAll("button.switch[data-form]").forEach(function(s){s.addEventListener("click",function(){document.getElementById(s.getAttribute("data-form")).submit()})});
})();
`;

/** Admin: quick end dates, the plan button's words, reason required before a button can be pressed */
export const ADMIN_JS = `
(function(){
  document.querySelectorAll("[data-days]").forEach(function(b){b.addEventListener("click",function(){var i=document.getElementById(b.getAttribute("data-for"));var d=b.getAttribute("data-days");if(d==="none"){i.value=""}else{var t=new Date(Date.now()+Number(d)*864e5);i.value=t.toISOString().slice(0,10)}})});
  document.querySelectorAll("form[data-plan]").forEach(function(f){var b=f.querySelector("button[type=submit]");var set=function(){var p=f.querySelector("input[name=plan]:checked");if(p)b.textContent=b.getAttribute(p.value==="cloud"?"data-cloud":"data-free")};f.addEventListener("change",set);set()});
  document.querySelectorAll("form textarea[name=reason],form input[name=reason]").forEach(function(r){var bs=r.form.querySelectorAll("button[type=submit]");var t=function(){bs.forEach(function(b){b.disabled=!r.value.trim()})};r.addEventListener("input",t);t()});
})();
`;
