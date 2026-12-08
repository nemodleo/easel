/* The sign-in demo (signin.css has the states and their timings). Plays once when the stage is in view: open 0 ms, Easel closes at
   1600, a guest's comment at 3400 (its dot reaches the cloud at 3800 + 480), Easel opens at 6000 (the dot reaches Easel at 6400 + 480,
   the comment line at 6960). Then it rests. The button does the next step by hand: Close Easel, Open Easel, Watch again.
   Also: when Easel sent this tab its link keys (dash.js keeps them in sessionStorage), the card's first line says how many canvases. */
(function () {
  var d = document.getElementById("demo");
  if (!d) return;
  var H = document.documentElement;

  var n = 0;
  try { var l = JSON.parse(sessionStorage.getItem("easel-cloud:links") || "null"); if (l && typeof l === "object") n = Object.keys(l).length; } catch (e) {}
  var body = document.querySelector(".card .body");
  if (n && body) body.textContent = n === 1 ? body.getAttribute("data-own1") : body.getAttribute("data-own").replace("{n}", String(n));

  var calm = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var stage = d.querySelector(".stage"), fly = d.querySelector(".fly"), go = d.querySelector(".go");
  var gpin = d.querySelector(".guest .pin"), mpin = d.querySelector(".mine .pin"), node = d.querySelector(".node");
  var T = [];
  var clear = function () { T.forEach(clearTimeout); T = []; };
  var at = function (ms, f) { T.push(setTimeout(f, ms)); };
  var state = function () { return d.classList.contains("run") || !H.classList.contains("demo-play") ? d.getAttribute("data-s") : "0"; };
  var set = function (v) { d.classList.add("run"); d.classList.remove("still"); d.setAttribute("data-s", v); };
  var pt = function (el) { var a = el.getBoundingClientRect(), b = stage.getBoundingClientRect(); return (a.left + a.width / 2 - b.left) + "px," + (a.top + a.height / 2 - b.top) + "px"; };
  /* The comment's dot: leaves at 400 ms, travels 480 ms, gone on arrival (the pin or the words take over there) */
  var travel = function (from, to) {
    if (calm.matches || !fly.animate) return;
    var a = pt(from), b = pt(to);
    fly.animate([
      { opacity: 0, transform: "translate(" + a + ") scale(0.6)" },
      { opacity: 1, transform: "translate(" + a + ")", offset: 0.12 },
      { opacity: 1, transform: "translate(" + b + ")", offset: 0.92 },
      { opacity: 0, transform: "translate(" + b + ") scale(0.6)" },
    ], { duration: 480, delay: 400, easing: "cubic-bezier(0.65, 0, 0.35, 1)" });
  };
  var comment = function () { set("2"); travel(gpin, node); };
  var close = function () { set("1"); at(1800, comment); };
  var open = function () { if (state() === "2") { set("3"); travel(node, mpin); } else set("0"); };
  var reset = function () { d.classList.add("snap"); set("0"); void d.offsetWidth; d.classList.remove("snap"); };
  var play = function () { clear(); reset(); at(1600, close); at(6000, open); };

  go.addEventListener("click", function () {
    var s = state();
    clear();
    if (s === "0") close();
    else if (s === "3") { if (calm.matches) reset(); else play(); }
    else open();
  });

  if (!H.classList.contains("demo-play")) return;
  set("0");
  var start = function () { if (!d.classList.contains("played")) { d.classList.add("played"); play(); } };
  if (!("IntersectionObserver" in window)) return start();
  var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); start(); } }, { threshold: 0.75 });
  io.observe(stage);
})();
