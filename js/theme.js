// Light or dark for the pages: Auto (as the device is set), Light or Dark, in every <select data-look>. A plain script in the page's head, so a dark page never flashes white first.
// On the web it's kept in the browser, and the pages' own dark rules are switched on or off; in the iPhone app the app keeps it and turns all its screens (ios/SailRouter/App.swift).
(() => {
  const KEY = "sre.look", ALL = ["Auto", "Light", "Dark"], app = location.protocol === "sre:" && window.webkit?.messageHandlers?.app, QUERY = "(prefers-color-scheme: dark)";
  const known = (v) => (ALL.includes(v) ? v : "Auto"), read = () => { try { return known(localStorage.getItem(KEY)); } catch { return "Auto"; } };
  let look = app ? "Auto" : read(); const mine = new Set();
  const rules = () => { for (const s of document.styleSheets) { let R; try { R = s.cssRules; } catch { continue; } for (const r of R) if (r.media && (mine.has(r) || r.media.mediaText.includes("prefers-color-scheme: dark"))) { mine.add(r); r.media.mediaText = look === "Auto" ? QUERY : look === "Dark" ? "all" : "not all"; } } };
  const show = () => { if (!app) rules(); for (const e of document.querySelectorAll("[data-look]")) e.value = look; };
  window.sreLook = (v) => { look = known(v); show(); };                       // (the app says which is chosen)
  const start = () => { for (const e of document.querySelectorAll("[data-look]")) { e.innerHTML = ALL.map((v) => `<option value="${v}">◐ ${v}</option>`).join(""); e.onchange = () => { look = known(e.value); if (app) app.postMessage({ look }); else try { localStorage.setItem(KEY, look); } catch { /* private window: until it closes */ } show(); }; } show(); if (app) app.postMessage({ look: "" }); };
  if (!app) { rules(); addEventListener("storage", (e) => { if (e.key === KEY) { look = read(); show(); } }); }
  document.readyState === "loading" ? addEventListener("DOMContentLoaded", start) : start();
})();
