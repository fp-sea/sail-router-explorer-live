// The guide's interactive demos. Each <figure data-demo="name"> gets its controls, a drawing and a sentence saying what it shows; the sums are in
// teach.js. Also the buttons that open a practice passage in the planner.
import * as T from "./teach.js?v=20270102055014";
import { instruments } from "./sail.js?v=20270102055014";
import { windows } from "./gates.js?v=20270102055014";

const R = Math.PI / 180, H = 3600e3, f0 = (v) => Math.round(v), f1 = (v) => v.toFixed(1), n2 = (v) => +v.toFixed(2), deg = (v) => `${Math.round(v)}°`;
const dur = (h) => { const m = Math.round(h * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`; };
const C = { sail: "var(--c1)", eng: "var(--c2)", cur: "var(--c3)", ink: "var(--ink)", dim: "var(--muted)", line: "var(--line)", bad: "var(--bad)", ok: "var(--ok)" };
const line = (x1, y1, x2, y2, c = C.line, w = 1, more = "") => `<line x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}" stroke="${c}" stroke-width="${w}" ${more}/>`;
const text = (x, y, s, a = "start", more = "") => `<text x="${n2(x)}" y="${n2(y)}" text-anchor="${a}" ${more}>${s}</text>`;
const path = (P, c, w = 2, more = "") => `<path d="${P.map(([x, y], i) => `${i ? "L" : "M"}${n2(x)} ${n2(y)}`).join("")}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" ${more}/>`;
const dot = (x, y, r, c, more = "") => `<circle cx="${n2(x)}" cy="${n2(y)}" r="${r}" fill="${c}" ${more}/>`;
const rect = (x, y, w, h, c, more = "") => `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(Math.max(0, w))}" height="${n2(h)}" fill="${c}" ${more}/>`;
const arrow = (x1, y1, x2, y2, c, w = 3) => { const a = Math.atan2(y2 - y1, x2 - x1), L = Math.hypot(x2 - x1, y2 - y1); if (L < 2) return ""; const s = Math.min(10, L * 0.6), p = (d) => `${n2(x2 - s * Math.cos(a + d))},${n2(y2 - s * Math.sin(a + d))}`; return line(x1, y1, x2 - 0.6 * s * Math.cos(a), y2 - 0.6 * s * Math.sin(a), c, w) + `<polygon points="${n2(x2)},${n2(y2)} ${p(0.42)} ${p(-0.42)}" fill="${c}"/>`; };
const boatShape = (x, y, a, s = 1) => `<path transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(a)}) scale(${s})" d="M0 -26 C9 -12 10 6 7 22 L-7 22 C-10 6 -9 -12 0 -26Z" fill="var(--panel)" stroke="var(--ink)" stroke-width="1.6"/>`;
const key = (...k) => `<div class="key">${k.map(([c, s, d]) => `<span><i style="border-top:3px ${d || "solid"} ${c}"></i>${s}</span>`).join("")}</div>`;
const svg = (w, h, label, body) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}</svg>`;
// Values as stacks of dots, packed closer when a stack would be too tall. A: [[x, color, more]]
const stacks = (A, base, tall) => { const n = new Map(); for (const [x] of A) { const k = Math.round(x / 6); n.set(k, (n.get(k) || 0) + 1); } const gap = Math.min(5, tall / Math.max(...n.values())); n.clear(); return A.map(([x, c, more]) => { const k = Math.round(x / 6), i = n.get(k) || 0; n.set(k, i + 1); return dot(k * 6, base - i * gap, 2.6, c, more); }).join(""); };

// name: [controls, draw(values) → {pic, say, key}]. A control: [id, label, min, max, step, start, how to show it] or [id, label, {value: name}, start]
const DEMOS = {
  deck: [[["tws", "True wind", 2, 30, 1, 12, (v) => `${v} kt`], ["twa", "Wind angle off the bow", 0, 180, 5, 60, (v) => `${v}°`], ["stw", "Boat speed", 0, 9, 0.5, 6, (v) => `${f1(v)} kn`]], ({ tws, twa, stw }) => {
    const u = (-Math.sin(twa * R) * tws) / 1.943844, v = (-Math.cos(twa * R) * tws) / 1.943844, q = instruments({ h: 0, stw }, u, v), k = 5.4, mx = 170, my = 232;
    const ax = -Math.sin(q.awa * R) * q.aws * k, ay = Math.cos(q.awa * R) * q.aws * k, sx = mx - ax, sy = my - ay, tx = sx - Math.sin(twa * R) * tws * k, ty = sy + Math.cos(twa * R) * tws * k;
    const more = q.aws - tws, feel = Math.abs(more) < 0.5 ? "about as strong as it is" : more > 0 ? `${f0(more)} kt stronger than it is` : `${f0(-more)} kt weaker than it is`;
    return { pic: svg(340, 292, "The true wind and the wind of the boat's own movement add up to the apparent wind", `<g opacity=".45">${boatShape(mx, my + 12, 0, 1.7)}</g>` + arrow(sx, sy, tx, ty, C.cur) + arrow(tx, ty, mx, my, C.dim) + arrow(sx, sy, mx, my, C.sail, 4)),
      key: key([C.cur, "true wind"], [C.dim, "wind made by moving"], [C.sail, "apparent wind"]),
      say: `On deck you feel <b>${f0(q.aws)} kt at ${deg(Math.abs(q.awa))}</b> off the bow: ${feel}${twa - Math.abs(q.awa) > 3 ? `, and ${deg(twa - Math.abs(q.awa))} further ahead` : ""}.${q.aws < 4 ? " <b>Under 4 kt, the sails won't fill</b>: the planner won't sail this heading." : ""}` };
  }],
  steer: [[["stw", "Boat speed through the water", 2, 8, 0.5, 5, (v) => `${f1(v)} kn`], ["kn", "Current", 0, 6, 0.5, 2, (v) => `${f1(v)} kn`], ["set", "Where it's going", 0, 180, 15, 90, (v) => (v === 0 ? "with you" : v === 180 ? "against you" : v === 90 ? "straight across" : v < 90 ? `with you, ${v}° across` : `against you, ${v}° round`)]], ({ stw, kn, set }) => {
    const q = T.steer(stw, kn, set), x = 90, y = 262, k = 27, dx = kn * Math.sin(set * R) * k, dy = -kn * Math.cos(set * R) * k; let b = line(x, 278, x, 12, C.dim, 1.5, 'stroke-dasharray="5 4"') + text(x + 8, 20, "the line to the mark");
    if (q) { const hx = stw * Math.sin(q.crab * R) * k, hy = -stw * Math.cos(q.crab * R) * k; b += boatShape(x, y, q.crab, 0.7) + arrow(x, y, x + hx, y + hy, C.sail) + arrow(x + hx, y + hy, x + hx + dx, y + hy + dy, C.cur) + arrow(x + 5, y, x + 5, y - q.sog * k, C.ink, 2); }
    else b += boatShape(x, y, 0, 0.7) + arrow(x, y, x + dx, y + dy, C.cur);
    return { pic: svg(300, 290, "The heading and the current add up to the course over the ground", b), key: key([C.sail, "heading, speed through the water"], [C.cur, "current"], [C.ink, "over the ground"]),
      say: !q ? "<b>The line can't be held</b>: the current is stronger than the boat can answer. Wait for it to ease." : `Point <b>${Math.abs(q.crab) < 0.5 ? "straight at the mark" : `${deg(Math.abs(q.crab))} into the current`}</b> and you make <b>${f1(q.sog)} kn</b> over the ground.${q.drift1h > 0.05 ? ` Point at the mark and never correct, and in an hour you're ${f1(q.drift1h)} nm off the line.` : ""}` };
  }],
  when: [[["nm", "Distance along the channel", 3, 40, 1, 15, (v) => `${v} nm`], ["stw", "Boat speed", 3, 8, 0.5, 5, (v) => `${f1(v)} kn`], ["max", "Strongest current", 0, 4.5, 0.5, 2.5, (v) => `${f1(v)} kn`], ["leave", "Leave", 0, 12.25, 0.25, 0, (v) => `${dur(v)} after slack`]], ({ nm, stw, max, leave }) => {
    const P = Array.from({ length: 50 }, (_, i) => [i / 4, T.tideRun(nm, stw, max, i / 4)]), ok = P.filter((p) => p[1] != null), top = Math.max(...ok.map((p) => p[1])) * 1.1, X = (h) => 40 + (h / 12.42) * 440, Y = (h) => 190 - (h / top) * 160, me = T.tideRun(nm, stw, max, leave), best = ok.reduce((a, p) => (p[1] < a[1] ? p : a)), worst = ok.reduce((a, p) => (p[1] > a[1] ? p : a));
    const st = top > 12 ? 4 : top > 6 ? 2 : 1; let b = ""; for (let h = 0; h <= top; h += st) b += line(40, Y(h), 480, Y(h)) + text(34, Y(h) + 4, `${h} h`, "end");
    for (let h = 0; h <= 12; h += 2) b += text(X(h), 208, h, "middle"); b += text(260, 226, "hours after slack that you leave (the fair current starts at 0)", "middle") + rect(X(0), 30, X(6.21) - X(0), 160, C.cur, 'opacity=".10"') + text(X(3.1), 24, "fair at the start", "middle") + text(X(9.3), 24, "foul at the start", "middle") + path(ok.map(([a, h]) => [X(a), Y(h)]), C.sail, 2.5);
    if (me != null) b += line(X(leave), 30, X(leave), 190, C.ink, 1.5) + dot(X(leave), Y(me), 6, C.sail, 'stroke="var(--panel)" stroke-width="2"');
    return { pic: svg(490, 234, "Passage time against the time you leave", b), say: `${me == null ? "Leaving then, you aren't there in a day." : `Leaving then takes <b>${dur(me)}</b>, an average of ${f1(nm / me)} kn.`} The best time is ${dur(best[0])} after slack (${dur(best[1])}); the worst takes ${dur(worst[1])}.${max >= stw ? " At its strongest the current is as fast as the boat." : ""}` };
  }],
  nudge: [[["y", "Move the waypoint", -12, 12, 0.5, 5, (v) => (v ? `${f1(Math.abs(v) / 1.852)} nm ${v > 0 ? "north" : "south"}` : "on the island")], ["stream", "Stream to the north", -3, 3, 0.5, 2, (v) => (v ? `${f1(Math.abs(v))} kn ${v > 0 ? "with you" : "against you"}` : "none")]], ({ y, stream }) => {
    const q = T.viaTime(y, stream), w = { x: 18, y }, all = Array.from({ length: 49 }, (_, i) => ({ y: i / 2 - 12, ...T.viaTime(i / 2 - 12, stream) })).filter((p) => !p.land), best = all.reduce((a, p) => (p.h < a.h ? p : a)), d = Math.round((q.h - best.h) * 60), P = [[X(0), Y(0)], [X(w.x), Y(w.y)], [X(36), Y(0)]];
    return { pic: svg(500, 298, "Two legs by way of a waypoint you can move", seaBack(stream) + path(P, q.land ? C.bad : C.sail, 3, q.land ? 'stroke-dasharray="7 5"' : "") + ends() + dot(...P[1], 9, "var(--panel)", `stroke="${q.land ? C.bad : C.sail}" stroke-width="2"`) + text(P[1][0], P[1][1] + 4, "A", "middle")),
      say: q.land ? "<b>This line crosses the island.</b> In the planner the leg turns red, and the panel says so." : `<b>${dur(q.h)}</b> for ${f1(q.nm)} nm under engine at 6 kn. ${d < 1 ? "That's as quick as this gets." : `The quickest place for it is ${f1(Math.abs(best.y) / 1.852)} nm ${best.y > 0 ? "north" : "south"}, ${d} min sooner.`}` };
  }],
  runs: [[["reg", "Region", { salish: "Salish Sea", hawaii: "Hawaiʻi" }, "salish"], ["leave", "Leave", 0, 168, 2, 10, (v) => (v ? `${v < 48 ? `${v} h` : `${n2(v / 24).toFixed(1)} days`} from now` : "now")], ["hours", "Passage", 2, 48, 1, 9, (v) => `${v} h`]], ({ reg, leave, hours }) => {
    const q = T.runsFor(reg, leave, hours), X = (h) => 92 + ((h - leave) / hours) * 388, col = { HRRR: "var(--c1)", RRFS: "var(--c3)", ECMWF: "var(--c5)" }; let b = '<defs><pattern id="ext" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.5" height="7" fill="#fff" opacity=".45"/></pattern></defs>' + text(84, 37, "Wind", "end");
    for (const s of q.wind) { const w = X(s.b) - X(s.a); b += rect(X(s.a), 20, w - 2, 26, col[s.name.split(" ")[0]]) + (/ext/.test(s.name) ? rect(X(s.a), 20, w - 2, 26, "url(#ext)") : ""); }
    for (const [i, s] of q.wind.entries()) b += text(X(s.a) + 2, 60 + 14 * (i % 2), s.name);
    const bar = (y, name, f, rest) => text(84, y + 15, name, "end") + rect(92, y, 388, 20, C.line, 'opacity=".5"') + rect(92, y, 388 * f, 20, C.dim) + (f < 0.999 && rest ? text(92 + 388 * f + (f < 0.45 ? 5 : -5), y + 15, rest, f < 0.45 ? "start" : "end", f < 0.45 ? "" : 'style="fill:var(--panel)"') : "");
    b += bar(88, "Wind spread", q.refs, "REFS ends") + (reg === "salish" ? bar(116, "Current model", q.cur, "then NOAA's tide only") : "") + text(92, 154, "leave") + text(480, 154, "arrive", "end");
    const last = q.wind.at(-1).name, wide = /ECMWF/.test(last);
    return { pic: svg(490, 160, "Which forecast each part of the passage would use", b), say: `${wide ? (q.wind.length > 1 ? "The end of this passage is" : "This passage is") + " on a <b>25 km model</b>: use it to choose a day, then plan again within 3½ days." : `All on <b>${reg === "hawaii" ? "2.5" : "3"} km models</b>.`} ${q.refs <= 0 ? "The ensemble doesn't reach: Monte Carlo has to guess the wind error from the forecast's age." : q.refs < 1 ? "The ensemble covers part of it." : "The ensemble covers all of it."}` };
  }],
  gate: [[["max", "Strongest current", 1, 9, 0.5, 5, (v) => `${f1(v)} kn`], ["lim", "Tide gate open under", 0.5, 4, 0.5, 1.5, (v) => `${f1(v)} kn`], ["at", "You arrive", 0, 12.5, 0.25, 5.25, (v) => `${dur(v)} after slack`]], ({ max, lim, at }) => {
    const s = T.gateStation(max), W = windows(s, 0, 12.6 * H, lim), X = (h) => 40 + (h / 12.6) * 440, Y = (v) => 105 - (v / max) * 72, sp = (h) => max * Math.sin((2 * Math.PI * h) / 12.42), v = sp(at), w = W.find((q) => at * H >= q.t0 - 1 && at * H <= q.t1 + 1), nx = W.find((q) => q.t0 > at * H);
    let b = W.map((q) => rect(X(q.t0 / H), 18, X(q.t1 / H) - X(q.t0 / H), 174, C.ok, 'opacity=".20"')).join("") + line(40, 105, 480, 105, C.dim) + path(Array.from({ length: 127 }, (_, i) => [X(i / 10), Y(sp(i / 10))]), C.cur, 2.5) + text(X(3.1), Y(max) - 6, `flood ${f1(max)}`, "middle") + text(X(9.3), Y(-max) + 15, `ebb ${f1(max)}`, "middle") + line(X(at), 18, X(at), 192, C.bad, 2) + dot(X(at), Y(v), 5, C.bad);
    for (let h = 0; h <= 12; h += 2) b += text(X(h), 208, h, "middle"); b += text(260, 224, "hours after slack", "middle");
    const left = w && nx ? (w.t1 / H - at) * 60 : w ? (w.t1 / H - at) * 60 : 0, mins = W[1] ? (W[1].t1 - W[1].t0) / 60e3 : 0;
    return { pic: svg(490, 230, "The current through a tide gate, with the hours it is open shaded", b), key: key([C.cur, "current"], [C.ok, "open"], [C.bad, "you"]),
      say: `You meet <b>${f1(Math.abs(v))} kn ${Math.abs(v) < 0.2 ? "(slack)" : v > 0 ? "flood" : "ebb"}</b>. The gate is <b>${w ? "open" : "shut"}</b>${w ? (left < 30 ? `, but it shuts in ${f0(Math.max(0, left))} min: a late start or an early turn would miss it` : ` for another ${dur(left / 60)}`) : nx ? `; it opens in ${dur(nx.t0 / H - at)}` : ""}.${mins && mins < 720 ? ` Round slack it's open for about ${f0(mins)} min.` : ""}` };
  }],
  boat: [[["key", "Boat", { psc37: "Pacific Seacraft 37 (estimate)", cg31: "Cape George 31 (estimate)" }, "psc37"], ["tws", "True wind", 2, 30, 1, 12, (v) => `${v} kt`], ["twa", "Wind angle", 0, 180, 5, 50, (v) => `${v}°`], ["hs", "Waves", 0, 6, 0.5, 0, (v) => `${f1(v)} ft`]], ({ key: k, tws, twa, hs }) => {
    const B = T.boatAt(T.boatOf(k), tws, hs * 0.3048), cx = 60, cy = 150, s = 27, at = (a, v) => [cx + Math.sin(a * R) * v * s, cy - Math.cos(a * R) * v * s * 0.62], me = B.at(twa); let b = "";
    for (const v of [2, 4, 6, 8]) b += path(Array.from({ length: 61 }, (_, i) => at(i * 3, v)), C.line, 1) + text(...at(90, v), v, "middle", 'dy="4"'); for (const a of [0, 45, 90, 135, 180]) { const p = at(a, 8.7); b += line(cx, cy, ...at(a, 8.2)) + text(p[0], p[1] + 4, `${a}°`, a ? "start" : "middle"); }
    b += path(B.rows.map((r) => at(r.a, r.motor)), C.eng, 2, 'stroke-dasharray="6 4"') + path(B.rows.filter((r) => r.sail > 0).map((r) => at(r.a, r.sail)), C.sail, 3);
    b += line(cx, cy, ...at(twa, Math.max(me.sail, me.motor)), C.ink, 1.5) + dot(...at(twa, me.motor), 5, C.eng) + (me.sail > 0 ? dot(...at(twa, me.sail), 6, C.sail) : "");
    return { pic: svg(340, 306, "Boat speed at every wind angle, under sail and under engine", b), key: key([C.sail, "sailing, kn"], [C.eng, "engine with the main up, kn", "dashed"]),
      say: `At ${deg(twa)}: <b>${me.sail > 0 ? `${f1(me.sail)} kn under sail` : "can't sail"}</b>, ${f1(me.motor)} kn under engine. ${B.up.vmg > 0.3 ? `To get upwind fastest, sail at about ${deg(B.up.a)}: ${f1(B.up.vmg)} kn made good.` : "Too little wind to work upwind."} ${B.down.vmg > 0.3 ? `Downwind, about ${deg(B.down.a)}: ${f1(B.down.vmg)} kn.` : "Downwind, the sails won't fill."}` };
  }],
  sea: [[["kt", "Wind", 5, 35, 1, 20, (v) => `${v} kt`], ["nm", "Open water upwind", 1, 60, 1, 12, (v) => `${v} nm`], ["kn", "Current", -5, 5, 0.5, -2, (v) => (v ? `${f1(Math.abs(v))} kn ${v < 0 ? "against" : "with"} the waves` : "none")]], ({ kt, nm, kn }) => {
    const q = T.seaOn(kt, nm, kn), k = 480 / 110, wave = (h, L, y, c) => path(Array.from({ length: 241 }, (_, i) => { const x = (i / 240) * 110, p = (2 * Math.PI * x) / L, a = (h / 2) * (Math.cos(p) + (Math.PI * h / L) * Math.cos(2 * p)); return [x * k, y - a * k * 3]; }), c, 2.5);
    const col = q.rating === 2 ? C.bad : q.rating ? C.eng : C.cur, ft = (m) => f1(m / 0.3048), word = ["not steep enough to worry about", "steep", "dangerous"][q.rating];
    return { pic: svg(480, 210, "The waves without the current and with it", text(0, 14, `No current: ${ft(q.hs0)} ft high, ${f0(q.L0 / 0.3048)} ft long`) + wave(q.hs0, q.L0, 58, C.dim) + text(0, 116, `With it: ${q.blocked ? "the waves can't get through and break" : `${ft(q.hs)} ft high, ${f0(q.L / 0.3048)} ft long`}`) + wave(q.hs, q.L, 164, col)) + '<p class="small">Heights are drawn three times too tall, both the same.</p>',
      say: `The planner calls this <b>${word}</b>. ${kn < 0 ? `The waves are ${f1(q.steep / q.steep0)} times as steep as without the current.` : kn > 0 ? "A current with the waves stretches them and lays them down." : "With no current, this is the wind's own sea."}` };
  }],
  search: [[["from", "Wind from", { 0: "north, across", 45: "north-east", 90: "east, dead ahead", 270: "west, behind" }, "90"], ["kt", "Wind", 6, 24, 2, 12, (v) => `${v} kt`], ["stream", "Stream north of the island", -3, 3, 0.5, 1.5, (v) => (v ? `${f1(Math.abs(v))} kn ${v > 0 ? "fair" : "foul"}` : "none")]], null],
  legs: [[["gain", "An extra waypoint must save", 0, 30, 1, 5, (v) => (v ? `${v} min` : "anything")]], null],
  patches: [[["L", "Size of each patch of error", 2, 150, 2, 60, (v) => `${v} km`], ["sd", "Wind error", 0, 8, 1, 4, (v) => `±${v} kt`], ["by", "In by", 240, 420, 5, 315, (v) => dur(v / 60)]], ({ L, sd, by }) => {
    const D = T.patchDays(L, sd), s = T.summary(D), X = (m) => 20 + ((Math.max(230, Math.min(430, m)) - 230) / 200) * 460; let b = stacks([...D].sort((p, q) => p - q).map((m) => [X(m), m <= by ? C.sail : C.line, m <= by ? "" : 'stroke="var(--muted)" stroke-width=".8"']), 152, 125);
    b += line(20, 158, 480, 158, C.dim) + rect(X(s.p10), 162, Math.max(2, X(s.p90) - X(s.p10)), 7, C.ink, 'rx="2"') + line(X(by), 20, X(by), 158, C.bad, 1.5); for (let m = 240; m <= 420; m += 30) b += text(X(m), 186, dur(m / 60).replace(" min", "").replace(" h ", ":").replace(/ h$/, ":00"), "middle"); b += text(250, 204, "passage time (hours:minutes)", "middle");
    const p = D.filter((m) => m <= by).length / D.length;
    return { pic: svg(490, 210, "Passage times on 200 simulated days", b), key: key([C.sail, "in by then"], [C.ink, "8 days in 10"]), say: `8 days in 10 take <b>${dur(s.p10 / 60)} to ${dur(s.p90 / 60)}</b>, a spread of ${f0(s.p90 - s.p10)} min. You're in by then on <b>${f0(p * 100)}%</b> of days.${L <= 10 && sd ? " With patches this small the errors cancel along the way, and the forecast looks far surer than it is." : ""}` };
  }],
  pairs: [[["gain", "Plan B really is quicker by", 0, 20, 1, 8, (v) => `${v} min`], ["n", "Days", 20, 400, 20, 60, (v) => v], ["day", "How much days differ", 5, 60, 5, 25, (v) => `±${v} min`], ["seed", "Another set of days", 1, 20, 1, 1, (v) => `set ${v}`]], ({ gain, n, day, seed }) => {
    const q = T.twoPlans(gain, n, day, seed), X = (m) => 250 + (m / 30) * 220, row = (r, y, name) => text(0, y - 13, name) + line(X(Math.max(-32, r.mean - 2.5 * r.se)), y, X(Math.min(32, r.mean + 2.5 * r.se)), y, r.pick ? C.ok : C.dim, 6, 'stroke-linecap="round"') + dot(X(r.mean), y, 6, r.pick ? C.ok : C.ink, 'stroke="var(--panel)" stroke-width="2"');
    let b = line(X(0), 8, X(0), 118, C.dim) + line(X(-5), 8, X(-5), 118, C.dim, 1, 'stroke-dasharray="3 3"') + row(q.same, 40, "Both plans on the same days") + row(q.apart, 92, "Each plan on its own days"); for (const m of [-30, -20, -10, -5, 0, 10, 20, 30]) b += text(Math.min(478, X(m)), 134, m, "middle"); b += text(250, 152, "minutes B takes compared with A (left: B is quicker)", "middle");
    return { pic: svg(500, 158, "How sure the difference between two plans is, measured two ways", b), say: `Same days: B is ${f1(-q.same.mean)} min quicker, give or take ${f1(q.same.se)}: <b>${q.same.pick ? "recommend B" : "keep plan A"}</b>. Different days: ${f1(-q.apart.mean)}, give or take ${f1(q.apart.se)}: <b>${q.apart.pick ? "recommend B" : "can't tell"}</b>.` };
  }],
  share: [[["p", "The true chance", 2, 50, 1, 10, (v) => `${v}%`], ["n", "Simulated days", { 25: "25", 100: "100", 200: "200", 400: "400", 1600: "1600" }, "200"]], ({ p, n }) => {
    const S = T.shares(p / 100, +n), X = (q) => 20 + (Math.min(80, q * 100) / 80) * 460, se = Math.sqrt((p / 100) * (1 - p / 100) / +n) * 100; let b = line(20, 128, 480, 128, C.dim) + line(X(p / 100), 12, X(p / 100), 128, C.bad, 1.5);
    b += stacks(S.map((q) => [X(q), C.sail, 'opacity=".85"']), 121, 105); for (let q = 0; q <= 80; q += 10) b += text(X(q / 100), 146, `${q}%`, "middle");
    return { pic: svg(490, 152, "Eighty repeats of the same simulation", b), key: key([C.sail, "one whole simulation's answer (80 of them)"], [C.bad, "the truth"]), say: `With ${n} days, an answer is usually between <b>${f0(Math.max(0, p - 2 * se))}% and ${f0(p + 2 * se)}%</b> when the truth is ${p}%.` };
  }],
};

// The routing demo and the straight-legs one share a plan
const toy = { r: null, shown: 1, busy: false, subs: [] };
const X = (x) => 8 + ((x - T.SEA.box.x0) / 44) * 484, Y = (y) => 6 + ((T.SEA.box.y1 - y) / 26) * 286;
const seaBack = (stream) => { const I = T.SEA.island, S = T.SEA.stream; let b = rect(0, 0, 500, 298, C.cur, 'opacity=".07"'); if (+stream) { b += rect(0, Y(S.y1), 500, Y(S.y0) - Y(S.y1), C.cur, 'opacity=".14"'); for (let x = 0; x <= 36; x += 6) { const w = Math.abs(stream) * 9; b += arrow(X(x) - (Math.sign(stream) * w) / 2, Y(7.2), X(x) + (Math.sign(stream) * w) / 2, Y(7.2), C.cur, 2); } } return b + `<circle cx="${X(I.x)}" cy="${Y(I.y)}" r="${n2((I.r / 44) * 484)}" fill="var(--land)" stroke="var(--muted)"/>` + text(X(I.x), Y(I.y) + 4, "island", "middle"); };
const ends = () => dot(X(0), Y(0), 6, C.ok) + dot(X(36), Y(0), 6, C.bad) + text(X(0), Y(0) + 20, "start", "middle") + text(X(36), Y(0) + 20, "mark", "middle");
const windArrow = (from) => { const a = from * R, x = 462, y = 40; return arrow(x + Math.sin(a) * 20, y - Math.cos(a) * 20, x - Math.sin(a) * 20, y + Math.cos(a) * 20, C.ink, 2.5) + text(x, 78, "wind", "middle"); };
let W = null, asked = 0;
function plan(o) {
  toy.busy = true; toy.o = o; for (const f of toy.subs) f(); const id = ++asked;
  if (!W) { W = new Worker(new URL("./teach-worker.js?v=20270102055014", import.meta.url), { type: "module" }); W.onmessage = (e) => { if (e.data.id !== asked) return; toy.r = e.data.r; toy.ro = toy.o; toy.busy = false; toy.shown = 1; for (const f of toy.subs) f(); }; W.onerror = () => { toy.r = { ok: false, reason: "this browser can't run it" }; toy.ro = toy.o; toy.busy = false; for (const f of toy.subs) f(); }; }
  W.postMessage({ id, o: { from: +o.from, kt: +o.kt, stream: +o.stream } });
}
function search(o) {
  const r = toy.r; if (!r || !r.ok) return { pic: svg(500, 298, "The made-up sea", seaBack(o.stream) + ends() + windArrow(+o.from)), say: toy.busy || !r ? "Working it out…" : `No route: ${r.reason}.` };
  const upto = Math.max(1, Math.round(toy.shown * r.fronts.length)), s = toy.ro; let b = seaBack(s.stream);
  r.fronts.slice(0, upto).forEach((F, i) => { const last = i === upto - 1; if (!last && i % 3 !== 2) return; b += F.map((p) => dot(X(p.x), Y(p.y), last ? 2.2 : 1.3, last ? C.eng : C.dim, last ? "" : 'opacity=".55"')).join(""); });
  if (toy.shown >= 1) b += path(r.pts.map((p) => [X(p.x), Y(p.y)]), C.sail, 3);
  return { pic: svg(500, 298, "The search spreading from the start to the mark", b + ends() + windArrow(+s.from)), key: key([C.eng, "as far as you could be by now", "dotted"], [C.dim, "every half hour before", "dotted"], [C.sail, "the quickest way through"]), say: toy.busy ? "Working it out again…" : toy.shown >= 1 ? `The mark is reached after <b>${dur(r.hours)}</b>. Drag <i>Time since leaving</i> back to watch the search spread.` : `After ${dur(upto / 6)}: every orange dot is somewhere you could be.` };
}
function legs({ gain }) {
  const r = toy.r; if (!r?.ok) return { pic: "", say: toy.busy || !r ? "Working it out…" : "No route to divide into legs." };
  const P = r.plans, pick = P.reduce((q, p) => (p.cost + (p.n * gain) / 60 < q.cost + (q.n * gain) / 60 - 1e-9 ? p : q)), hs = P.map((p) => p.hours), lo = Math.min(...hs) * 60 - 4, hi = Math.max(...hs) * 60 + 4, x = (n) => 60 + ((n - P[0].n) / Math.max(1, P.at(-1).n - P[0].n)) * 390, y = (h) => 100 - ((h * 60 - lo) / (hi - lo)) * 82;
  const b = seaBack(toy.ro.stream) + path(r.pts.map((p) => [X(p.x), Y(p.y)]), C.dim, 1.5, 'stroke-dasharray="2 4"') + path(pick.line.map((p) => [X(p.x), Y(p.y)]), C.sail, 3) + pick.line.slice(1, -1).map((p, i) => dot(X(p.x), Y(p.y), 9, "var(--panel)", `stroke="${C.sail}" stroke-width="2"`) + text(X(p.x), Y(p.y) + 4, String.fromCharCode(65 + i), "middle")).join("") + ends() + windArrow(+toy.ro.from);
  const c = P.length > 1 ? svg(500, 132, "Passage time for each number of legs", path(P.map((p) => [x(p.n), y(p.hours)]), C.dim, 1.5) + P.map((p) => dot(x(p.n), y(p.hours), p === pick ? 7 : 4.5, p === pick ? C.sail : C.dim) + text(x(p.n), y(p.hours) - 11, dur(p.hours), "middle") + text(x(p.n), 118, p.n, "middle")).join("") + text(250, 131, "number of straight legs", "middle")) : "";
  return { pic: svg(500, 298, "The plan to steer in straight legs", b) + c, key: key([C.sail, "to steer"], [C.dim, "the search's curving track", "dotted"]), say: `The plan to steer is <b>${pick.n === 1 ? "one straight leg" : `${pick.n} straight legs`}, ${dur(pick.hours)}</b>.${P.length > 1 ? ` The most listed, ${P.at(-1).n}, would take ${dur(P.at(-1).hours)}.` : " No waypoint saves anything here."}${toy.busy ? " (Working out the new sea…)" : ""}` };
}

function build(fig) {
  const name = fig.dataset.demo, [spec, draw0] = DEMOS[name], v = {}, box = document.createElement("div"); box.className = "ctl"; const shows = [];
  const out = document.createElement("div"); out.className = "pic"; const say = document.createElement("p"); say.className = "say"; say.setAttribute("aria-live", "polite");
  const draw = name === "search" ? search : name === "legs" ? legs : draw0, go = () => { const q = draw(v); out.innerHTML = q.pic + (q.key || ""); say.innerHTML = q.say; }; let wait = null;
  const changed = () => { for (const f of shows) f(); if (name === "search") { clearTimeout(wait); wait = setTimeout(() => plan({ ...v }), 250); } else go(); };
  for (const c of spec) {
    const [id, label, a] = c, l = document.createElement("label");
    if (typeof a === "object") { v[id] = c[3]; l.innerHTML = `<span>${label}</span><select>${Object.entries(a).sort((p, q) => (typeof c[3] === "string" && !isNaN(p[0]) ? p[0] - q[0] : 0)).map(([k, t]) => `<option value="${k}"${k === c[3] ? " selected" : ""}>${t}</option>`).join("")}</select>`; l.querySelector("select").onchange = (e) => { v[id] = e.target.value; changed(); }; }
    else { const [, , min, max, step, start, show] = c; v[id] = start; l.innerHTML = `<span>${label} <b></b></span><input type="range" min="${min}" max="${max}" step="${step}" value="${start}">`; const i = l.querySelector("input"), b = l.querySelector("b"), f = () => { b.textContent = show(v[id]); i.setAttribute("aria-valuetext", b.textContent); }; shows.push(f); f(); i.oninput = () => { v[id] = +i.value; changed(); }; }
    box.append(l);
  }
  if (name === "search") { const l = document.createElement("label"); l.innerHTML = '<span>Time since leaving <b></b></span><input type="range" min="0" max="1" step="0.01" value="1">'; const i = l.querySelector("input"); i.oninput = () => { toy.shown = +i.value; go(); }; box.append(l); toy.subs.push(() => { i.value = toy.shown; l.querySelector("b").textContent = toy.r?.ok ? "" : "…"; go(); }); }
  if (name === "legs") toy.subs.push(go);
  const back = document.createElement("button"); back.className = "again"; back.textContent = "Reset"; back.onclick = () => { fig.querySelectorAll(".ctl,.pic,.say,.again").forEach((e) => e.remove()); if (name === "search" || name === "legs") toy.subs = toy.subs.filter((f) => f.fig !== fig); build(fig); if (name === "search") plan({ from: "90", kt: 12, stream: 1.5 }); };
  if (toy.subs.length && (name === "search" || name === "legs")) toy.subs.at(-1).fig = fig;
  fig.append(box, out, say, back); go();
}
for (const fig of document.querySelectorAll("[data-demo]")) build(fig);
// the made-up sea is worked out when it's about to be looked at
{ const S = document.querySelectorAll('[data-demo="search"],[data-demo="legs"]'); if (S.length) { const o = new IntersectionObserver((E) => { if (E.some((e) => e.isIntersecting)) { o.disconnect(); if (!toy.r && !toy.busy) plan({ from: "90", kt: 12, stream: 1.5 }); } }, { rootMargin: "600px" }); for (const f of S) o.observe(f); } }

// "Open in the planner": hands the places to the planner, which asks before it changes anything
for (const b of document.querySelectorAll("[data-passage]")) b.onclick = async () => {
  try {
    const p = JSON.parse(b.dataset.passage), { staticUrl } = await import("./region.js?v=20270102055014"), all = Object.values(await fetch(staticUrl(p.region, "passages.json")).then((r) => r.json())).flat(), at = (n) => { const q = all.find((x) => x.name === n); return { name: n, lat: q.lat, lon: q.lon }; };
    sessionStorage.setItem("sre.toOpen", JSON.stringify({ format: "sail-router-passage", version: 1, region: p.region, from: at(p.from), via: (p.via || []).map(at), to: at(p.to) })); location.href = "./";
  } catch { b.insertAdjacentHTML("afterend", " <span>Couldn't open it here: choose the places in the planner yourself.</span>"); b.disabled = true; }
};
