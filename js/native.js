// The iPhone app (ios/): the same page, packed in an app. What it asks of the phone goes through here; on the web nothing here runs.
import { APP } from "./region.js?v=20270102055014";

const ask = (m) => window.webkit.messageHandlers.app.postMessage(m);
// A file made by the page: the phone's Share sheet (Files, Print, another app)
export const shareFile = (name, text) => ask({ save: { name, text } });

// navigator.geolocation doesn't work on an app's own pages: the phone is asked instead
let waiting = [];
export function getPosition(ok, fail) {
  if (!APP) return navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  waiting.push([ok, fail]); ask({ locate: true });
}

// The Track button beside Plan, Map and Results, and the track being recorded on the chart
export function startApp(map, packUnderway) {
  if (!APP) return;
  document.body.classList.add("app");
  window.sreLocated = (code, latitude, longitude, accuracy) => { for (const [ok, fail] of waiting.splice(0)) code ? fail({ code }) : ok({ coords: { latitude, longitude, accuracy } }); };
  const b = Object.assign(document.createElement("button"), { id: "trackBtn", textContent: "Track" }); b.onclick = () => ask({ track: true });
  // Underway: the plan on screen goes with it (null: none; the app then opens the one it's already steering by)
  const u = Object.assign(document.createElement("button"), { id: "underBtn", textContent: "Underway" });
  u.onclick = async () => { if (u.disabled) return; u.disabled = true; u.textContent = "Packing…"; let plan = null, error = null; try { plan = await packUnderway(); } catch (e) { error = e.message; } u.disabled = false; u.textContent = "Underway"; if (plan === undefined) return;      // (thought better of)
    ask({ underway: { plan: plan || "", error: error || "" } }); };
  window.sreRest = (on) => { window.sreResting = on; dispatchEvent(new Event(on ? "sre-rest" : "sre-wake")); };
  window.sreUnder = (on) => u.classList.toggle("rec", on);
  document.getElementById("backup").innerHTML = "<b>Back up everything</b><span>Trips with their results, routes, waypoints and tracks in one file. Choose Save to Files, then iCloud Drive</span>";
  document.getElementById("gpx").innerHTML = "<b>Send to Orca</b><span>Or another navigation app: the route as named waypoints (GPX). Pick the app in the Share sheet</span>";
  // beside Plan, Map and Results on a phone; on an iPad's wide screen, which has none of those, at the top
  const narrow = matchMedia("(max-width: 800px), (max-height: 480px) and (pointer: coarse)"), put = () => { if (narrow.matches) document.querySelector(".views").append(u, b); else document.querySelector(".links").prepend(u, b); }; put(); narrow.addEventListener("change", put);
  let runs = [[]]; const line = L.polyline([], { color: "#b3261e", weight: 3, interactive: false }).addTo(map), boat = L.circleMarker([0, 0], { radius: 7, color: "#fff", weight: 2, fillColor: "#b3261e", fillOpacity: 1, interactive: false });
  window.sreTrack = (on, reset, pts) => {
    // (in pieces: no line across a stretch with no positions)
    if (reset) runs = [[]];
    for (const [lat, lon, cut] of pts) { if (cut) runs.push([]); runs.at(-1).push([lat, lon]); }
    line.setLatLngs(runs); const T = runs.at(-1); b.classList.toggle("rec", on);
    if (on && T.length) boat.setLatLng(T.at(-1)).addTo(map); else boat.remove();
  };
  ask({ ready: true });
}
