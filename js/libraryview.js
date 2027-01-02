// The Library page: everything kept on this device, in four lists. Trips (trips.js) and tracks (tracks.js) of every region; routes and waypoints (library.js) of the region being planned.
import { nameOf, autoName, lastAt, mainRun, dayText, timeText, MOST as TRIPS, TRASH_DAYS } from "./trips.js?v=20270102055014";
import { libraryGpx, merge, readGpx, MOST } from "./library.js?v=20270102055014";
import { leg, readPosition, fmtLat, fmtLon } from "./coords.js?v=20270102055014";
import { plain } from "./names.js?v=20270102055014";
import { readTracks, readCsv } from "./tracks.js?v=20270102055014";
import { readPassage } from "./passage.js?v=20270102055014";
import { extract, figureRows, headline, differences, MOST_COMPARED, LETTERS, LINES } from "./tripcompare.js?v=20270102055014";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])), plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const hm = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; }, size = (b) => (b < 1e5 ? "under 0.1 MB" : `${(b / 1e6).toFixed(1)} MB`);
const fold = (s) => plain(String(s)).toLowerCase(), hit = (q, ...T) => { const t = fold(T.join(" ")); return fold(q).split(/\s+/).filter(Boolean).every((w) => t.includes(w)); };
const SORTS = { trips: [["new", "Newest plan first"], ["dep", "By departure"], ["name", "By name"]], routes: [["new", "Newest first"], ["name", "By name"], ["long", "Longest first"]], marks: [["new", "Newest first"], ["name", "By name"]], tracks: [["new", "Newest first"], ["name", "By name"], ["long", "Longest first"]] };
const WHAT = { plan: "", own: "your route", edited: "changed by hand", other: "another route", under: "worked out under way", sweep: "departures compared", setup: "a setup, not planned yet" };
export function pickTracks(L, name, q = "", by = "new") { return L.filter((k) => hit(q, name(k), k.notes)).sort((a, b) => b.star - a.star || (by === "name" ? name(a).localeCompare(name(b)) : by === "long" ? b.nm - a.nm : b.t0 - a.t0)); }
// A passage file the other way round, with nothing worked out
export function turned(text) { const d = JSON.parse(text); [d.from, d.to] = [d.to, d.from]; d.via = [...(d.via || [])].reverse(); delete d.result; return JSON.stringify(d); }
const comparable = (r) => !!r.arr && r.kind !== "setup" && r.kind !== "sweep", versionOf = (r) => [r.note, WHAT[r.kind] !== r.note && WHAT[r.kind]].filter(Boolean).join(", ") || "Plan";
const nmOf = (r) => { let n = 0; for (let i = 1; i < r.pts.length; i++) n += leg(r.pts[i - 1], r.pts[i]).nm; return n; };
// The lists as they're shown: searched, sorted, the starred first. Pure
export function pickTrips(L, q = "", by = "new") { return L.filter((t) => hit(q, nameOf(t), autoName(t), t.notes)).sort((a, b) => b.star - a.star || (by === "name" ? nameOf(a).localeCompare(nameOf(b)) : by === "dep" ? (mainRun(b).dep || 0) - (mainRun(a).dep || 0) : lastAt(b) - lastAt(a))); }
export function pickOwn(L, q = "", by = "new") { return L.map((o, i) => ({ o, i })).filter(({ o }) => hit(q, o.name, o.notes || "", ...(o.pts || []).map((p) => p.name))).sort((a, b) => !!b.o.star - !!a.o.star || (by === "name" ? a.o.name.localeCompare(b.o.name) : by === "long" ? nmOf(b.o) - nmOf(a.o) : (b.o.saved || 0) - (a.o.saved || 0) || a.i - b.i)).map(({ o }) => o); }

export class LibraryView {
  // what the page lends is listed where it's made (app.js, startShelf)
  constructor(o) { Object.assign(this, o); this.at = "trips"; this.by = { trips: "new", routes: "new", marks: "new", tracks: "new" }; this.more = new Set(); this.undo = null; this.picks = null; this.shell(); }
  q(s) { return this.dlg.querySelector(s); }
  shell() {
    this.dlg.innerHTML = `<div class="lib-head"><h3 id="libTitle">Library</h3><button type="button" class="ghost" data-l="close">Close</button></div>
      <div class="modes lib-tabs" role="group" aria-label="Show">${[["trips", "Trips"], ["routes", "Routes"], ["marks", "Waypoints"], ["tracks", "Tracks"]].map(([k, t]) => `<button type="button" data-tab="${k}">${t} <span class="hint"></span></button>`).join("")}</div>
      <div class="lib-find"><input type="search" aria-label="Search the Library" placeholder="Search names, places, notes" autocomplete="off" autocapitalize="off" spellcheck="false"><select aria-label="Order"></select><button type="button" data-l="compare">Compare…</button></div>
      <div class="lib-pick" role="status" hidden></div>
      <p class="lib-said" role="status" hidden></p><div class="lib-list"></div>
      <div class="lib-foot"><div class="rowbtns"><label class="file btn">Import<input type="file" accept=".json,.gpx,.csv,text/csv,application/json,application/gpx+xml,text/xml,application/xml"></label><button type="button" data-l="backup">Back up everything</button><button type="button" data-l="addMark" hidden>Add a waypoint</button><button type="button" data-l="gpx" hidden>Export all (GPX)</button></div>
      <label class="check"><input type="checkbox" data-l="keep"> Keep every finished plan by itself</label><p class="hint lib-where"></p></div>`;
    for (const b of this.dlg.querySelectorAll("[data-tab]")) b.onclick = () => { this.at = b.dataset.tab; this.picks = null; this.more.clear(); this.q("input[type=search]").value = ""; this.draw(); };
    this.q("input[type=search]").oninput = () => this.list(); this.q(".lib-find select").onchange = (e) => { this.by[this.at] = e.target.value; this.list(); };
    this.dlg.addEventListener("close", () => this.shut()); const D = { close: () => this.dlg.close(), compare: () => { this.picks = this.picks ? null : []; this.draw(); }, backup: () => this.backUp(), addMark: () => this.addMark(), gpx: () => this.save("Routes_and_waypoints.gpx", libraryGpx(this.lib), "application/gpx+xml") };
    for (const b of this.dlg.querySelectorAll("button[data-l]")) b.onclick = D[b.dataset.l];
    this.q("[data-l=keep]").onchange = (e) => { this.keep(e.target.checked); this.draw(); };
    this.q("input[type=file]").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) this.bring(f); };
  }
  get lib() { return this.manual()?.lib || { routes: [], marks: [] }; }
  open(at) { if (at) this.at = at; this.picks = null; this.shut(); this.said(""); this.draw(true); if (!this.dlg.open) this.dlg.showModal(); this.q(".lib-list").scrollTop = 0; this.shelf()?.scan().catch((e) => console.warn("tracks", e)); }
  // undo: what puts it back, for as long as the line is there
  said(t, undo = null) { const e = this.q(".lib-said"); e.hidden = !t; e.textContent = t; if (undo) { const b = Object.assign(document.createElement("button"), { type: "button", textContent: "Undo" }); b.onclick = async () => { this.said(""); await undo(); this.draw(); }; e.append(" ", b); } }
  draw(force = false) {
    if (!force && !this.dlg.open) return; const S = this.shelf(), L = this.lib, n = { trips: S?.trips.length || 0, routes: L.routes.length, marks: L.marks.length, tracks: S?.tracks.length || 0 }, on = this.at;
    for (const b of this.dlg.querySelectorAll("[data-tab]")) { b.classList.toggle("on", b.dataset.tab === on); b.setAttribute("aria-pressed", b.dataset.tab === on); b.querySelector(".hint").textContent = n[b.dataset.tab] || ""; }
    this.q(".lib-find select").innerHTML = SORTS[on].map(([k, t]) => `<option value="${k}"${k === this.by[on] ? " selected" : ""}>${t}</option>`).join(""); this.q("[data-l=keep]").checked = this.keeping(); this.q("[data-l=keep]").parentElement.hidden = on !== "trips";
    this.q("[data-l=addMark]").hidden = on !== "marks"; this.q("[data-l=gpx]").hidden = on === "trips" || on === "tracks" || !(n.routes || n.marks);
    this.q(".lib-where").textContent = on === "trips" ? `${S ? `Kept ${S.where}: ${size(S.bytes())}. ` : ""}The newest ${TRIPS} trips stay. Older ones go by themselves, except any you starred, named, wrote notes on, steered by or have a track of.${S?.where === "in this browser" ? " Clearing this website's data deletes them all, and some browsers do that by themselves after weeks without a visit: Back up everything now and then." : ""}`
      : on === "tracks" ? (this.app ? "Recorded with Track, or imported. They're in the Files app too, under Sail Router, Tracks. They stay until you delete them." : `Kept ${S?.where || ""}. They stay until you delete them. The iPhone app records them: bring them here with a backup, or as GPX from any app or plotter.`)
      : `For ${this.region.label}. Kept ${this.shelf()?.where || "in this browser"}. Back up everything makes one file of them all.`;
    const two = (S?.trips || []).flatMap((t) => t.runs).filter(comparable).length > 1; this.q("[data-l=compare]").hidden = on !== "trips" || !two || !!this.picks; this.pickBar(); this.list();
  }
  // ---- trips and versions side by side: picked in the list, then shown in its place
  pickBar() {
    const e = this.q(".lib-pick"), P = this.picks; e.hidden = !P; if (!P) return; e.innerHTML = `<span>${P.length ? `${P.length} of up to ${MOST_COMPARED} picked.` : `Pick two to ${MOST_COMPARED} trips to compare.`} More shows a trip's versions.</span><button type="button" data-p="go" class="primary"${P.length > 1 ? "" : " disabled"}>Compare</button><button type="button" data-p="no">Cancel</button>`;
    e.querySelector("[data-p=go]").onclick = () => this.compare(this.picks).catch((x) => { console.error(x); this.said(`That didn't work: ${x.message || x}.`); }); e.querySelector("[data-p=no]").onclick = () => { this.picks = null; this.draw(); };
  }
  pick(trip, run) { const P = this.picks, i = P.findIndex((q) => q.run === run); if (i >= 0) P.splice(i, 1); else if (P.length < MOST_COMPARED) P.push({ trip, run }); else this.said(`${MOST_COMPARED} at most: take one off first.`); this.pickBar(); this.list(); }
  pickBtn(t, r) { const on = this.picks.some((q) => q.run === r.id); return `<button type="button" data-do="pick" data-run="${r.id}" aria-pressed="${on}"${comparable(r) ? "" : ' disabled title="It has no route worked out"'}>${on ? "✓ Picked" : "Pick"}</button>`; }
  shut() { this.mini?.remove(); this.mini = null; this.dlg.classList.remove("comparing"); this.q(".lib-compare")?.remove(); }
  async compare(P) {
    const S = this.shelf(), C = []; this.said("Opening them…");
    for (const q of P) { const t = S.find(q.trip), r = t?.runs.find((x) => x.id === q.run); if (!r) continue; const d = await S.read(r.id); if (!d.data?.result?.pts?.length) throw new Error(`“${nameOf(t)}” has no route in it`); let F = null; try { F = readPassage(d.setup); } catch { /* without its settings */ } C.push({ t, r, F, e: extract(d.data.result) }); }
    this.said(""); if (C.length < 2) return this.said("There have to be two of them."); this.shut();
    const one = C.every((c) => c.t === C[0].t), V = C.map((c) => versionOf(c.r)), called = (c, i) => (!one ? nameOf(c.t) : V.filter((v) => v === V[i]).length > 1 ? `${V[i]}, planned ${timeText(c.r.at, c.t.tz)}` : V[i]), E = C.map((c) => c.e), rows = figureRows(E, (t, i) => `${dayText(t, C[i].t.tz)}, ${timeText(t, C[i].t.tz)}`), D = C.every((c) => c.F) ? differences(C.map((c) => c.F), this.setting) : [], ends = new Set(C.map((c) => `${c.t.from}|${c.t.to}`)).size > 1, runs = new Set(C.map((c) => `${c.r.wind}|${dayText(c.r.at, c.t.tz)}`)).size > 1;
    const tr = (n, cells) => `<tr><th scope="row">${esc(n)}</th>${cells.join("")}</tr>`, K = C.map((c) => S.tracksOf(c.t.id).find((k) => !k.run || k.run === c.r.id) || null), box = document.createElement("div"); box.className = "lib-compare";
    box.innerHTML = `<div class="rowbtns"><button type="button" data-c="back">‹ Library</button></div><h4>${one ? esc(nameOf(C[0].t)) : "Trips compared"}</h4><p class="lead"><b>${esc(headline(E))}</b></p><div class="lib-map" role="img" aria-label="The routes on one chart"></div>
      <div class="lib-table"><table class="fit"><thead><tr><th></th>${C.map((c, i) => `<th scope="col"><svg viewBox="0 0 34 8" width="34" height="8" aria-hidden="true"><path d="M1 4H33" stroke="${LINES[i][0]}" stroke-width="4"${LINES[i][1] ? ` stroke-dasharray="${LINES[i][1]}"` : ""}/></svg> ${LETTERS[i]}<span>${esc(called(c, i))}</span></th>`).join("")}</tr></thead><tbody>
      ${rows.map((q) => tr(q.name, q.cells.map((c) => `<td>${esc(c.text)}${c.diff ? `<span class="hint">${esc(c.diff)}</span>` : ""}</td>`))).join("")}${K.some(Boolean) ? tr("Sailed in", K.map((k) => `<td>${k ? esc(hm((k.t1 - k.t0) / 36e5)) : "–"}</td>`)) : ""}
      ${tr("Forecast", C.map((c) => `<td>${esc(c.r.wind || "–")}</td>`))}${tr("Planned", C.map((c) => `<td>${esc(`${dayText(c.r.at, c.t.tz)}, ${timeText(c.r.at, c.t.tz)}`)}</td>`))}${D.length ? `<tr class="sub"><th colspan="${C.length + 1}">Set differently</th></tr>${D.map((q) => tr(q.name, q.cells.map((v) => `<td>${esc(v)}</td>`))).join("")}` : ""}
      <tr><th></th>${C.map((c, i) => `<td><button type="button" data-c="open" data-i="${i}">Open ${LETTERS[i]}</button></td>`).join("")}</tr></tbody></table></div>
      <p class="hint">Under each figure: how it differs from A.${D.length || !C.every((c) => c.F) ? "" : " They were set the same."}${runs ? " They were planned with different forecasts or on different days, so part of the difference is the weather, not the plan." : ""}${ends ? " They don't go between the same places." : ""}</p>`;
    this.q(".lib-list").before(box); this.dlg.classList.add("comparing"); box.scrollTop = 0; this.mini = this.chart(box.querySelector(".lib-map"), C.map((c, i) => ({ line: c.e.line, color: LINES[i][0], dash: LINES[i][1], letter: LETTERS[i] })));
    box.querySelector("[data-c=back]").onclick = () => { this.shut(); this.draw(); }; for (const b of box.querySelectorAll("[data-c=open]")) b.onclick = () => this.openTrip(C[+b.dataset.i].t.id, C[+b.dataset.i].r.id);
  }
  list() { const box = this.q(".lib-list"), q = this.q("input[type=search]").value, by = this.by[this.at]; box.innerHTML = this.at === "trips" ? this.tripsHTML(q, by) : this.at === "tracks" ? this.tracksHTML(q, by) : this.ownHTML(this.at, q, by); this.wire(box); }
  row(id, o) {
    const more = this.more.has(id); return `<article class="lib-row" data-id="${esc(id)}"><div class="lib-top"><button type="button" class="icon lib-star" data-do="star" aria-pressed="${!!o.star}" aria-label="Star ${esc(o.name)}" title="${o.star ? "Starred" : "Star it: it comes first, and stays"}">${o.star ? "★" : "☆"}</button>
      <div class="lib-text"><b>${esc(o.name)}</b>${o.lines.filter(Boolean).map((l) => `<span class="hint">${l}</span>`).join("")}${o.notes ? `<span class="lib-notes">${esc(o.notes).replace(/\n/g, "<br>")}</span>` : ""}</div>${o.main || `<button type="button" class="primary" data-do="open">${o.open}</button>`}<button type="button" data-do="more" aria-expanded="${more}">${more ? "Less" : "More"}</button></div>${more ? `<div class="lib-more">${o.more}</div>` : ""}</article>`;
  }
  runLine(t, r) { return [`Planned ${dayText(r.at, t.tz)}, ${timeText(r.at, t.tz)}`, r.wind, r.hours != null && r.kind !== "sweep" && hm(r.hours), r.nm != null && r.kind !== "sweep" && `${r.nm.toFixed(1)} nm`].filter(Boolean).map(esc).join(" · "); }
  tripsHTML(q, by) {
    const S = this.shelf(); if (!S) return `<p class="hint">${this.why?.() ? `The Library couldn't be opened: ${esc(this.why())}. Plans still work, but aren't kept.` : "Opening…"}</p>`;
    const L = pickTrips(S.trips, q, by), gone = S.gone, run = (t, r) => `<div class="lib-run"><span><b>${esc([r.note, WHAT[r.kind] !== r.note && WHAT[r.kind]].filter(Boolean).join(", ") || "Plan")}</b>${r.used ? ' <span class="lib-tag">you steered by this</span>' : ""}<span class="hint">${r.dep ? `Leaves ${timeText(r.dep, t.tz)} · ` : ""}${this.runLine(t, r)}${r.has.length ? ` · with ${esc(r.has.join(", "))}` : ""}</span></span>${this.picks ? this.pickBtn(t, r) : `<button type="button" data-do="openRun" data-run="${r.id}">Open</button>`}${t.runs.length > 1 && !this.picks ? `<button type="button" class="icon" data-do="dropRun" data-run="${r.id}" aria-label="Delete this version">✕</button>` : ""}</div>`;
    return `${L.map((t) => { const r = mainRun(t), n = t.runs.length; return this.row(t.id, { star: t.star, name: nameOf(t), notes: t.notes, open: "Open", main: this.picks && this.pickBtn(t, r), lines: [r.kind === "setup" ? "Saved places, boat and settings: not planned yet" : this.runLine(t, r), [t.named && autoName(t), n > 1 && `${n} versions`, t.sailed ? "sailed, with its track" : t.steered && "you steered by it", t.region !== this.region.region && this.label(t.region)].filter(Boolean).map(esc).join(" · ")],
      more: `<div class="rowbtns"><button type="button" data-do="wayBack" title="From the finish to the start, on a new forecast">Plan the way back</button>${t.runs.filter(comparable).length > 1 ? `<button type="button" data-do="versions">Compare its versions</button>` : ""}<button type="button" data-do="edit">Name and notes</button><button type="button" data-do="delete">Delete</button></div>${r.kind === "setup" && n === 1 ? "" : `<h4>${n > 1 ? "Every version, the newest first" : "What's in it"}</h4>${[...t.runs].sort((a, b) => b.at - a.at).map((x) => run(t, x)).join("")}`}${S.tracksOf(t.id).map((k) => `<div class="lib-run"><span><b>${esc(this.trackName(k))}</b><span class="hint">${this.trackLine(k)}</span></span><button type="button" data-do="track" data-run="${k.id}">Show</button></div>`).join("")}` }); }).join("") || `<p class="hint">${q ? "No trip matches that." : this.keeping() ? "Nothing yet. Every plan that finishes is kept here by itself, with all its results." : "Nothing yet, and keeping is switched off below."}</p>`}
      ${gone.length ? `<details class="lib-gone"><summary>Recently deleted (${gone.length})</summary><p class="hint">Each goes for good ${TRASH_DAYS} days after you deleted it.</p>${gone.map((t) => `<div class="lib-run" data-id="${t.id}"><span>${esc(nameOf(t))}</span><button type="button" data-do="back">Put back</button></div>`).join("")}<div class="rowbtns"><button type="button" data-do="empty">Delete these for good</button></div></details>` : ""}`;
  }
  trackLine(k) { const h = (k.t1 - k.t0) / 36e5; return [`${k.nm.toFixed(1)} nm`, hm(h), k.engH != null && `engine ${hm(k.engH)}`].filter(Boolean).join(" · "); }
  tracksHTML(q, by) {
    const S = this.shelf(); if (!S) return '<p class="hint">Opening…</p>'; const L = pickTracks(S.tracks, this.trackName, q, by); if (!L.length) return `<p class="hint">${q ? "No track matches that." : this.app ? "Nothing yet. Press Track to record one, or import a GPX file." : "Nothing yet. Import a GPX file, or a backup from the iPhone app."}</p>`;
    return L.map((k) => { const t = k.trip && S.find(k.trip); return this.row(k.id, { star: k.star, name: this.trackName(k), notes: k.notes, open: "Open", lines: [this.trackLine(k), [k.named && `${dayText(k.t0, this.tz)}, ${timeText(k.t0, this.tz)}`, t && !t.gone ? `Trip: ${nameOf(t)}` : "Not joined to a trip"].filter(Boolean).map(esc).join(" · ")],
      more: `<div class="rowbtns"><button type="button" data-do="join">Join to a trip…</button><button type="button" data-do="gpx">Export (GPX)</button><button type="button" data-do="edit">Name and notes</button><button type="button" data-do="delete">Delete</button></div>` }); }).join("");
  }
  async trackDo(what, id) {
    const S = this.shelf(), k = S.tracks.find((q) => q.id === id); if (!k) return;
    if (what === "open") return this.openTrack(id);
    if (what === "star") return S.changeTrack(id, (x) => { x.star = !x.star; });
    if (what === "gpx") return this.trackOut(id);
    if (what === "edit") { const auto = this.trackName({ ...k, named: "" }), a = await this.words(this.trackName(k), k.notes, auto); if (a) await S.changeTrack(id, (x) => { x.named = a.name === auto ? "" : a.name; x.notes = a.notes; }); return; }
    if (what === "delete") { const n = this.trackName(k); if (!(await this.ask("Delete this track?", `<p>“${esc(n)}”, ${this.trackLine(k)}. ${k.trip ? "Its trip stays. " : ""}You can undo it only until you leave the Library.</p>`, "Delete it"))) return; const back = await S.dropTrack(id); return this.said(`“${n}” is deleted.`, back); }
    if (what === "join") {
      const T = S.trips.map((t) => ({ t, r: t.id === k.trip && t.runs.find((r) => r.id === k.run) || mainRun(t) })).filter((q) => q.r.arr).sort((a, b) => Math.abs(a.r.dep - k.t0) - Math.abs(b.r.dep - k.t0)).slice(0, 40); if (!T.length) return this.said("There are no planned trips to join it to.");
      const a = await this.ask("Join to a trip", `<p>A track is joined by itself when it follows a plan made for about that time. Here you can choose. The nearest in time come first.</p><label>Trip <select name="trip"><option value="">None</option>${T.map(({ t }) => `<option value="${t.id}"${t.id === k.trip ? " selected" : ""}>${esc(nameOf(t))}</option>`).join("")}</select></label>`, "Save"); if (!a) return; const id2 = String(a.get("trip")); if (id2 !== k.trip) await S.joinTo(id, id2, T.find((q) => q.t.id === id2)?.r.id || "");
    }
  }
  ownHTML(k, q, by) {
    const A = this.lib[k], L = pickOwn(A, q, by), route = k === "routes"; if (!L.length) return `<p class="hint">${q ? `No ${route ? "route" : "waypoint"} matches that.` : route ? "Nothing yet. A route you build by hand is kept here as you draw it, and Import reads GPX files." : "Nothing yet. Add one here, save one while you build a route, or import a GPX file."}</p>`;
    return L.map((o) => this.row(o.id, { star: o.star, name: o.name, notes: o.notes, open: route ? "Open" : "Show", lines: route ? [`${nmOf(o).toFixed(1)} nm · ${plural(o.pts.length, "waypoint")}${o.saved ? ` · ${dayText(o.saved, this.tz)}` : ""}`] : [`${fmtLat(o.lat)} ${fmtLon(o.lon)}`],
      more: `<div class="rowbtns">${route ? '<button type="button" data-do="copy">Make a copy</button><button type="button" data-do="back">Reversed copy</button><button type="button" data-do="one">Export (GPX)</button>' : '<button type="button" data-do="from">Start here</button><button type="button" data-do="to">Finish here</button>'}<button type="button" data-do="edit">Name and notes</button><button type="button" data-do="delete">Delete</button></div>` })).join("");
  }
  wire(box) {
    for (const b of box.querySelectorAll("[data-do]")) b.onclick = async () => {
      const id = b.closest("[data-id]")?.dataset.id, what = b.dataset.do;
      if (what === "more") { this.more.has(id) ? this.more.delete(id) : this.more.add(id); this.list(); return this.dlg.querySelector(`[data-id="${id}"] [data-do=more]`)?.focus({ preventScroll: true }); }
      try { await (this.at === "trips" ? this.tripDo(what, id, b.dataset.run) : this.at === "tracks" ? this.trackDo(what, id) : this.ownDo(what, id)); } catch (e) { console.error(e); this.said(`That didn't work: ${e.message || e}.`); }
    };
  }
  async tripDo(what, id, run) {
    const S = this.shelf(), t = id && S.find(id);
    if (what === "open" || what === "openRun") return this.openTrip(id, run || null);
    if (what === "track") return this.openTrack(run);
    if (what === "pick") return this.pick(id, run);
    if (what === "versions") return this.compare([...t.runs].filter(comparable).sort((a, b) => b.at - a.at).slice(0, MOST_COMPARED).reverse().map((r) => ({ trip: id, run: r.id })));      // (the oldest of them is A: what changed since)
    if (what === "wayBack") { const text = turned((await S.read(mainRun(t).id)).setup); this.dlg.close(); return this.openPassage(text, "Plan the way back"); }
    if (what === "star") return S.change(id, (x) => { x.star = !x.star; });
    if (what === "edit") { const a = await this.words(nameOf(t), t.notes, autoName(t)); if (a) await S.change(id, (x) => { x.named = a.name === autoName(x) ? "" : a.name; x.notes = a.notes; }); return; }
    if (what === "delete") { const n = nameOf(t); await S.remove(id); return this.said(`“${n}” is deleted.`, () => S.putBack(id)); }
    if (what === "back") return S.putBack(id);
    if (what === "empty") { const n = S.gone.length; if (await this.ask("Delete for good?", `<p>${n === 1 ? "This trip" : `These ${n} trips`} and ${n === 1 ? "its" : "their"} results can't be brought back.</p>`, "Delete for good")) await S.empty(); return; }
    if (what === "dropRun" && (await this.ask("Delete this version?", "<p>The trip and its other versions stay. This version can't be brought back.</p>", "Delete it"))) return S.dropRun(id, run);
  }
  async ownDo(what, id) {
    const M = this.manual(), k = this.at, A = M.lib[k], i = A.findIndex((o) => o.id === id), o = A[i]; if (!o) return; const kept = () => { const ok = M.storeLib(); M.draw(); this.draw(); return ok; };
    if (what === "open") { this.dlg.close(); if (k === "marks") return this.show(o); this.mode("manual"); M.load(o); return M.say(`“${o.name}” is open. What you change is kept as you go.`); }
    if (what === "from" || what === "to") { this.dlg.close(); this.use(what, o); return this.status(`${what === "from" ? "Starts from" : "Finishes at"} ${o.name}.`); }
    if (what === "star") { o.star = !o.star; if (!o.star) delete o.star; return kept(); }
    if (what === "edit") { const a = await this.words(o.name, o.notes || "", ""); if (!a) return; o.name = a.name || o.name; if (a.notes) o.notes = a.notes; else delete o.notes; if (M.r.from === o.id) M.rename(o.name); return kept(); }
    if (what === "copy" || what === "back") { if (A.length >= MOST.routes) return this.said(`The Library holds ${MOST.routes} routes: delete one first.`); const w = what === "back" ? "reversed" : "copy", b = o.name.slice(0, 45); let n = `${b} ${w}`, c = 2; while (A.some((r) => r.name === n)) n = `${b} ${w} ${c++}`; const q = structuredClone(o); if (what === "back") q.pts.reverse(); A.unshift({ ...q, id: M.id(), name: n, saved: Date.now() }); return kept(); }
    if (what === "one") return this.save(`${plain(o.name).replace(/[^\w-]+/g, "_") || "Route"}.gpx`, libraryGpx({ routes: [o], marks: [] }), "application/gpx+xml");
    if (what === "delete") { A.splice(i, 1); kept(); this.said(`“${o.name}” is deleted.`, () => { M.lib[k].splice(Math.min(i, M.lib[k].length), 0, o); kept(); }); }
  }
  async words(name, notes, auto) {
    const a = await this.ask("Name and notes", `<label>Name <input name="name" maxlength="60" value="${esc(name)}"></label>${auto ? `<p class="hint">Left empty, it names itself: ${esc(auto)}.</p>` : ""}<label>Notes <textarea name="notes" rows="4" maxlength="2000">${esc(notes)}</textarea></label>`, "Save");
    return a && { name: String(a.get("name")).replace(/\s+/g, " ").trim(), notes: String(a.get("notes")).trim() };
  }
  async addMark() {
    const M = this.manual(), c = this.centre(), a = await this.ask("Add a waypoint", `<label>Name <input name="name" maxlength="40"></label><label>Position <input name="at" value="${esc(`${fmtLat(c.lat)} ${fmtLon(c.lng)}`)}"></label><p class="hint">As it stands, the middle of the map. Write it any usual way, such as 48 06.25 N 122 45.10 W.</p>`, "Add"); if (!a) return;
    const p = readPosition(String(a.get("at")), c); if (!p) return this.said("That position couldn't be read, so nothing was added."); const n = this.lib.marks.length; M.star(p, String(a.get("name")).replace(/[<>&"]/g, " ").trim().slice(0, 40) || "Waypoint"); this.draw(); this.said(this.lib.marks.length > n ? "Added." : "That waypoint is here already, or there's no room for more.");
  }
  // ---- any file this app can read. What's in it is said before anything is added
  async bring(f) {
    if (f.size > this.most) return this.said("That file is too big."); const t = await f.text();
    if (/<(\w+:)?gpx[\s>]/i.test(t.slice(0, 5000))) return this.bringGpx(t, f.name);
    if (/^time,lat,lon,/.test(t)) return this.keepTracks([{ name: "", fixes: readCsv(t), engine: true }], f.name);
    if (this.isBackup(t)) return this.restore(t);
    this.dlg.close(); return this.openPassage(t);
  }
  async bringGpx(t, file) {
    let g, K = null; try { g = readGpx(t); K = readTracks(t); } catch (e) { return this.said(`That file couldn't be read: ${e.message}.`); }
    const M = this.manual(), far = g.routes.filter((r) => r.pts.every((p) => M.outside(p))).length, odd = [...g.skipped.slice(0, 5).map((q) => `“${q.name}” can't be taken: ${q.why}.`), g.badMarks && `${plural(g.badMarks, "waypoint")} with no position that can be read.`, K.untimed && `${plural(K.untimed, "track")} with no times: not taken, since a track here is when as well as where.`, far && `${plural(far, "route")} outside ${this.region.label}: kept with this region all the same.`].filter(Boolean), notes = odd.length ? `<ul class="notes">${odd.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
    if (!g.routes.length && !g.marks.length && !K.tracks.length) return void this.ask("Nothing to add", `<p>There are no routes, waypoints or tracks in “${esc(file)}”.</p>${notes}`, "Close");
    if (!(await this.ask("Add to the Library?", `<p>“${esc(file)}” has ${[g.routes.length && plural(g.routes.length, "route"), g.marks.length && plural(g.marks.length, "waypoint"), K.tracks.length && plural(K.tracks.length, "track")].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1")}.</p>${K.tracks.length ? `<ul class="notes">${K.tracks.slice(0, 12).map((k) => `<li>${esc(k.name || "Track")}: ${dayText(k.fixes[0].t, this.tz)}, ${timeText(k.fixes[0].t, this.tz)}</li>`).join("")}${K.tracks.length > 12 ? `<li>and ${K.tracks.length - 12} more</li>` : ""}</ul>` : ""}${g.routes.length ? `<ul class="notes">${g.routes.slice(0, 12).map((r) => `<li>${esc(r.name)}: ${nmOf(r).toFixed(1)} nm, ${plural(r.pts.length, "waypoint")}</li>`).join("")}${g.routes.length > 12 ? `<li>and ${g.routes.length - 12} more</li>` : ""}</ul>` : ""}${notes}<p class="hint">Any that are here already aren't added twice.</p>`, "Add"))) return;
    const now = Date.now(); for (const o of [...g.routes, ...g.marks]) o.saved = now; const n = merge(M.lib, g, () => M.id()); if (!M.storeLib()) return this.said("There's no room to keep them here."); M.draw(); if (K.tracks.length) return this.keepTracks(K.tracks, file, [n.routes && plural(n.routes, "route"), n.marks && plural(n.marks, "waypoint")]);
    this.at = n.routes || !n.marks ? "routes" : "marks"; this.draw(); this.said(n.routes || n.marks ? `Added ${[n.routes && plural(n.routes, "route"), n.marks && plural(n.marks, "waypoint")].filter(Boolean).join(" and ")}.` : "All of it is here already.");
  }
  async keepTracks(L, file, also = []) {
    const S = this.shelf(); if (!S) return this.said("The Library isn't open yet: try again in a moment."); let n = 0, joined = 0, why = "";
    for (const k of L) try { const q = await S.addTrack(k.fixes, { named: k.name, engine: k.engine }); if (q) { n++; if (q.trip) joined++; } } catch (e) { why = e.message; }
    this.at = "tracks"; this.draw(); const A = [...also, n && plural(n, "track")].filter(Boolean); this.said(`${A.length ? `Added ${A.join(", ").replace(/, ([^,]*)$/, " and $1")}.` : why ? "" : "All of it is here already."}${joined ? ` ${joined === 1 ? (n === 1 ? "It follows" : "One follows") : `${joined} follow`} a plan you made, and ${joined === 1 ? "is" : "are"} joined to that trip.` : ""}${why ? ` Not everything in “${file}” could be added: ${why}.` : ""}`.trim());
  }
}
