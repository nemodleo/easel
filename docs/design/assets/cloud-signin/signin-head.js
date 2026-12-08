/* Runs before the body is drawn (the cloud's k.js does the same for the dashboard). demo-js: the demo's button can work. demo-play: the
   demo will play, so the stage is drawn at its first state from the first paint. It does not play for a visitor who asked for less
   motion, or for an owner Easel sent here with link keys (they came to sign in; the still frame already says the promise). */
(function () {
  var H = document.documentElement;
  H.classList.add("demo-js");
  var own = /^#k=/.test(location.hash);
  try { own = own || !!sessionStorage.getItem("easel-cloud:links"); } catch (e) {}
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!own && !calm) H.classList.add("demo-play");
})();
