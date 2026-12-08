/* Copy of the built dash.js (cloud/src/static.mjs DASH_JS, main 5243c04): the Copy button and the link keys Easel puts in the fragment. */
(function(){
  var KEY="easel-cloud:links";var links=null;
  var m=/^#k=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if(m){try{links=JSON.parse(atob(m[1].replace(/-/g,"+").replace(/_/g,"/")));sessionStorage.setItem(KEY,JSON.stringify(links))}catch(e){}history.replaceState(null,"",location.pathname+location.search)}
  if(!links){try{links=JSON.parse(sessionStorage.getItem(KEY)||"null")}catch(e){}}
  var unlocked=false;
  var done=function(b){var s=b.lastChild;var was=s.textContent;s.textContent=b.getAttribute("data-done");setTimeout(function(){s.textContent=was},1600)};
  document.querySelectorAll("[data-copy]").forEach(function(b){
    var l=links&&links[b.getAttribute("data-copy")];
    if(!l||typeof l!=="string"||!/^https?:\/\/[^#]+#c\.[A-Za-z0-9_.-]+$/.test(l))return;
    unlocked=true;b.hidden=false;
    b.addEventListener("click",function(){navigator.clipboard.writeText(l).then(function(){done(b)},function(){})});
  });
  if(navigator.clipboard)document.querySelectorAll("[data-copy-text]").forEach(function(b){b.hidden=false;b.addEventListener("click",function(){navigator.clipboard.writeText(b.getAttribute("data-copy-text")).then(function(){done(b)},function(){})})});
  var n=document.getElementById("lock-note");if(n&&unlocked){n.textContent=n.getAttribute("data-unlocked");n.previousElementSibling&&n.previousElementSibling.classList.add("on")}
  document.querySelectorAll("form[data-confirm]").forEach(function(f){f.addEventListener("submit",function(e){if(!confirm(f.getAttribute("data-confirm")))e.preventDefault()})});
  document.querySelectorAll("[data-match]").forEach(function(i){var b=document.getElementById(i.getAttribute("data-for"));var want=i.getAttribute("data-match");var t=function(){b.disabled=i.value.trim().toLowerCase()!==want};i.addEventListener("input",t);t()});
  document.querySelectorAll("button.switch[data-form]").forEach(function(s){s.addEventListener("click",function(){document.getElementById(s.getAttribute("data-form")).submit()})});
})();
