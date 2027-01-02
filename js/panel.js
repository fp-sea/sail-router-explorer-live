// The instrument panel under the time slider: what the boat's instruments should read at that point of the plan, if the forecast holds. Bow up, like a wind instrument.
// Pure: figures in, markup out. The look follows Sea State Explorer's dial (instruments.js) and Sail Physics Explorer's tiles (InstrumentBar.tsx).
import { north } from "./north.js?v=20270102055014";
const R = Math.PI / 180, f0 = (v) => String(Math.round(v)), f1 = (v) => (Math.round(v * 10) / 10).toFixed(1), ok = Number.isFinite;
const wrap = (d) => ((d % 360) + 360) % 360, esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const side = (a) => (Math.abs(a) < 2 ? "ahead" : Math.abs(a) > 178 ? "astern" : a > 0 ? "stbd" : "port");
const angle = (a) => (["ahead", "astern"].includes(side(a)) ? side(a) : `${f0(Math.abs(a))}° ${side(a)}`);
const at = (a, r) => `${(r * Math.sin(a * R)).toFixed(1)},${(-r * Math.cos(a * R)).toFixed(1)}`;

// d: { awa, twa, set (which way the current flows from the bow, °), cur (kn), cog (° from the bow) }, any of them null
export function dial(d) {
  let s = '<circle r="58" class="pd-face"/>';
  for (const [sg, c] of [[1, "pd-stbd"], [-1, "pd-port"]]) s += `<path class="${c}" d="M${at(sg * 20, 54)} A54 54 0 0 ${sg > 0 ? 1 : 0} ${at(sg * 60, 54)}"/>`;
  for (let a = 0; a < 360; a += 10) s += `<line class="pd-tick" x1="${at(a, 58).split(",")[0]}" y1="${at(a, 58).split(",")[1]}" x2="${at(a, a % 30 ? 55 : 51).split(",")[0]}" y2="${at(a, a % 30 ? 55 : 51).split(",")[1]}"/>`;
  s += '<path class="pd-boat" d="M0,-20 Q9,-3 6,17 L-6,17 Q-9,-3 0,-20Z"/>';
  if (ok(d.set) && d.cur >= 0.1) { const r = 10 + 5 * Math.min(3, d.cur); s += `<g class="pd-cur" transform="rotate(${f1(d.set)})"><line y1="${r}" y2="${-r + 4}"/><path d="M0,${-r - 4} l5,9 h-10z"/></g>`; }
  if (ok(d.cog)) s += `<path class="pd-cog" transform="rotate(${f1(d.cog)})" d="M0,-58 l4,-5 l-4,-5 l-4,5z"/>`;
  // (each wind on its own ring, so they never hide one another: the true wind outside, the apparent inside)
  const wind = (a, c, l, r) => `<g class="${c}" transform="rotate(${f1(a)})"><path d="M0,${-r} L8,${-r - 17} L-8,${-r - 17}Z"/><text transform="translate(0,${-r - 11.5}) rotate(${f1(-a)})" dy="3">${l}</text></g>`;
  if (ok(d.twa)) s += wind(d.twa, "pd-true", "T", 40); if (ok(d.awa)) s += wind(d.awa, "pd-app", "A", 21);
  const say = [ok(d.awa) && `apparent wind ${angle(d.awa)}`, ok(d.twa) && `true wind ${angle(d.twa)}`, ok(d.set) && d.cur >= 0.1 && `current flowing toward ${angle(d.set)}`].filter(Boolean).join(", ");
  return `<svg class="pd" viewBox="-69 -69 138 138" role="img" aria-label="Bow up: ${esc(say || "nothing to show")}">${s}</svg>`;
}

// The dial's angles from the bow, for a moment of the plan
const marks = (q) => { const go = ok(q.steer); return { awa: q.awa, twa: q.twa, cur: q.cur, set: go ? wrap(q.curTo - q.steer + 180) - 180 : null, cog: go && ok(q.cog) ? wrap(q.cog - q.steer + 180) - 180 : null }; };
// What each mark on the dial means, drawn as it is on the dial, with what it says at this moment
export function dialKey(q, vari = 0) {
  const d = marks(q), pic = (s, box = "-12 -12 24 24") => `<svg class="pd" viewBox="${box}" aria-hidden="true">${s}</svg>`, tri = (c, l) => pic(`<g class="${c}"><path d="M0,9 L8,-8 L-8,-8Z"/><text y="0.5">${l}</text></g>`);
  const rows = [
    [pic('<path class="pd-boat" d="M0,-20 Q9,-3 6,17 L-6,17 Q-9,-3 0,-20Z"/>', "-23 -23 46 46"), "Your boat", "Always bow up. Every mark is an angle from the bow; ticks are 10° apart, long ones 30°.", ""],
    [tri("pd-app", "A"), "Apparent wind", "The wind you feel aboard, and your wind instrument shows. It blows the way the arrow points: from the rim toward the boat.", ok(d.awa) ? `${ok(q.aws) ? `${f0(q.aws)} kt, ` : ""}${angle(d.awa)}` : "none here"],
    [tri("pd-true", "T"), "True wind", "The forecast wind over the water, without the boat's own motion.", ok(d.twa) ? `${ok(q.tws) ? `${f0(q.tws)} kt, ` : ""}${angle(d.twa)}` : "none here"],
    [pic('<g class="pd-cur"><line y1="11" y2="-3"/><path d="M0,-11 l5,9 h-10z"/></g>'), "Current", "Points the way the water flows and carries you: up is with you, down is against. Longer is stronger. Not drawn under 0.1 kn.", !ok(q.cur) ? "no data" : q.cur < 0.1 ? "slack" : `${f1(q.cur)} kn${ok(d.set) ? `, toward ${angle(d.set)}` : ""}`],
    [pic('<path class="pd-cog" d="M0,-9 l7,9 l-7,9 l-7,-9z"/>'), "Course over ground", "Where you're really going, on the rim. Away from the top, current and leeway are carrying you to that side.", ok(d.cog) ? `${north.text(q.cog, vari, "°")}, ${Math.abs(d.cog) < 1 ? "straight ahead" : `${f0(Math.abs(d.cog))}° to ${d.cog > 0 ? "starboard" : "port"}`}` : "none here"],
    [pic('<path class="pd-port" d="M-10,5 A16 16 0 0 1 -2,-7"/><path class="pd-stbd" d="M2,-7 A16 16 0 0 1 10,5"/>'), "Red and green arcs", "Port and starboard, 20° to 60° off the bow: the apparent wind sits about there when you sail upwind. Fixed marks, not your boat's own limits.", ""],
  ];
  return `<div class="dialkey">${rows.map(([p, k, t, v]) => `${p}<div><b>${k}</b>${v ? ` <span class="now">${esc(v)}</span>` : ""}<br><span class="hint">${t}</span></div>`).join("")}</div>`;
}

const tile = (k, v, u, sub = "", { tone = "", more = false, title = "" } = {}) => `<div class="pt${tone ? ` pt-${tone}` : ""}${more ? " more" : ""}"${title ? ` title="${esc(title)}"` : ""}><span class="k">${k}</span><b>${v}${u ? `<small>${u}</small>` : ""}</b><span class="s">${sub}</span></div>`;

// q: { when, how (markup: the time, and how she's going), sails, steer (°T, null when waiting), other (°T: the other tack's), cog (°T), sog, stw, awa, aws, awg (kt, the apparent wind in a gust), twa, tws, gust, from (°T), cur (kn), curTo (°T), along (kn, + with her),
//      chop (ft), rating (0-2), swell (words), heel (°), next: { name, nm, min }, alert (words) }, vari: ° east
export function panel(q, vari = 0) {
  const M = (d) => `${north.figures(d, vari)}°`, N = north.mark, go = ok(q.steer);
  const known = ok(q.cur), flow = !known ? "no data" : q.cur < 0.1 ? "slack" : !go || !ok(q.along) ? `toward ${M(q.curTo)}${N}` : Math.abs(q.along) < 0.25 ? "across her" : `${f1(Math.abs(q.along))} ${q.along > 0 ? "with" : "against"} her`;
  const T = [
    tile("CTS", go ? M(q.steer) : "–", go ? N : "", go ? (ok(q.other) ? `${Math.abs(q.twa) > 90 ? "gybe" : "tack"} to ${M(q.other)}${N}` : ok(q.cog) ? `COG ${M(q.cog)}${N}` : "") : "waiting", { title: north.true ? "Course to steer, true: the ship's compass reads less by the variation here" : "Course to steer: what the ship's compass should read, before deviation" }),
    tile("SOG", go ? f1(q.sog) : "–", go ? "kn" : "", go ? `STW ${f1(q.stw)}` : "", { title: "Speed over the ground; below it, through the water" }),
    tile("Apparent", ok(q.aws) ? f0(q.aws) : "–", ok(q.aws) ? "kt" : "", [ok(q.awg) ? `gust ${f0(q.awg)}` : "", ok(q.awa) ? `<span class="more">${ok(q.awg) ? " · " : ""}${angle(q.awa)}</span>` : ""].join(""), { title: "The wind felt aboard; in a gust, at the same heading and boat speed" }),
    tile("True wind", ok(q.tws) ? f0(q.tws) : "–", ok(q.tws) ? "kt" : "", !ok(q.tws) ? "no forecast" : [ok(q.gust) ? `gust ${f0(q.gust)}` : "", `<span class="more">${ok(q.gust) ? " · " : ""}${ok(q.twa) ? angle(q.twa) : `from ${M(q.from)}${N}`}</span>`].join("")),
    tile("Current", known ? f1(q.cur) : "–", known ? "kn" : "", flow, { tone: !known || (go && q.along <= -1) ? "warn" : "", title: known ? "" : "No current is known here. The plan took it as still water" }),
    tile("Chop", ok(q.tws) ? f1(q.chop || 0) : "–", ok(q.tws) ? "ft" : "", !ok(q.tws) ? "" : q.rating >= 2 ? "dangerous: wind against current" : q.rating >= 1 ? "steep" : q.swell ? `swell ${esc(q.swell)}` : "", { tone: q.rating >= 2 ? "bad" : q.rating >= 1 ? "warn" : "" }),
    tile("Next", q.next ? f1(q.next.nm) : "–", q.next ? "nm" : "", q.next ? `${q.next.min < 60 ? `${f0(q.next.min)} min` : `${Math.floor(Math.round(q.next.min) / 60)} h ${String(Math.round(q.next.min) % 60).padStart(2, "0")}`} · ${esc(q.next.name)}` : "", { more: true }),
    tile("Heel", ok(q.heel) ? `~${f0(q.heel)}` : "–", ok(q.heel) ? "°" : "", ok(q.heel) ? "steady, flat water" : go && ok(q.tws) ? "not worked out" : "", { more: true, title: "From Sail Physics Explorer's table for these sails and this wind" }),
  ];
  return `<div class="ph">${q.when}${q.how}${q.sails ? `<span class="psails">${esc(q.sails)}</span>` : ""}${q.alert ? `<b class="bad">${esc(q.alert)}</b>` : ""}</div>${dial(marks(q))}<div class="pts">${T.join("")}</div>`;
}
