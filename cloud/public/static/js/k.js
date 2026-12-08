// AI-generated with Claude Code, 2026-12-08, reviewed by Hyun Park
// Loaded in the dashboard's <head>, before anything is drawn: when this tab holds link keys (Easel opened it with #k=, or dash.js kept
// them earlier), the canvas list waits hidden until frames.js has turned it into frames, so no row is seen and replaced under the
// cursor. cloud.css shows the list anyway after 3 s, in case frames.js never runs.
(function () {
  try {
    var k = /^#k=./.test(location.hash) || /"[A-Za-z0-9_-]{16}"\s*:/.test(sessionStorage.getItem("easel-cloud:links") || "");
    if (k) document.documentElement.classList.add("k");
  } catch (e) {}
})();
