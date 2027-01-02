// A route worked out anew from where the boat is, against the line she has, on the same forecast: what it gains by the goal, and whether it's the same way.
// No page code here, so the tests can run it.
import { cost } from "./compare.js?v=20270102055014";

// How far apart two lines run at the widest, in nautical miles: every quarter mile along each, to the other
export function widest(A, B) {
  const k = 60 * Math.cos((A[0].lat * Math.PI) / 180), xy = (L) => L.map((p) => [p.lon * k, p.lat * 60]), P = xy(A), Q = xy(B); let far = 0;
  const to = ([x, y], L) => { let m = L.length === 1 ? Math.hypot(x - L[0][0], y - L[0][1]) : Infinity; for (let i = 1; i < L.length; i++) { const [a, b] = L[i - 1], dx = L[i][0] - a, dy = L[i][1] - b, u = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1e-12))); m = Math.min(m, Math.hypot(x - a - u * dx, y - b - u * dy)); } return m; };
  for (const [L, M] of [[P, Q], [Q, P]]) for (let i = 0; i < L.length; i++) { const a = L[i], b = L[i + 1] || a, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25)); for (let j = 0; j < n; j++) far = Math.max(far, to([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n], M)); }
  return far;
}
// r: the new route, way: its line; q: the line she has, sailed from here (null: not compared); shut: what closes that line, in words. → { must, gain, left, apart }
// must: the line she has won't do. gain: minutes better by the goal, in which an engine hour counts as it does when a route is chosen (null: not known). left: hours to go.
// apart: nautical miles between the two at the widest (null: no line)
export function against(r, way, q, line, { goal, shut = "" }) {
  return { must: !!shut || !!q && !q.ok, gain: q?.ok && !shut ? Math.round((cost(q, goal) - cost(r, goal)) * 60) : null, left: +(q?.ok ? q : r).stats.hours.toFixed(2), apart: way?.length && line?.length > 1 ? +widest(line, way).toFixed(2) : null };
}
// The same way, near enough: within half a mile, or a fiftieth of the distance left
export const sameWay = (apart, nm) => apart <= Math.max(0.5, nm / 50);
export const wayText = (apart, nm) => (apart == null ? "" : sameWay(apart, nm) ? " A small change to the same route." : ` Another way: up to ${apart < 9.95 ? apart.toFixed(1) : Math.round(apart)} nm from your route.`);
