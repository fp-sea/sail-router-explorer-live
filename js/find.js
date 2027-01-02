// The search over the planner: harbors, passes, landmarks, saved waypoints, routes and passages, and the well-known passages of each region.
//
//   A word matches the start of any word in a name, whatever its accents, ʻokina, capitals or points: "lahaina", "pt town", "makena".
//   Nothing is sent anywhere: the lists are the ones on this device.

// Passages often sailed, by the names in the lists: [from, to, …places to pass]. Two ends to plan between, not a route to follow.
export const KNOWN = {
  "salish-sea": [["Shilshole Bay Marina", "Port Townsend (Point Hudson)"], ["Port Townsend (Point Hudson)", "Friday Harbor"], ["Shilshole Bay Marina", "Friday Harbor"], ["Seattle (Elliott Bay Marina)", "Blake Island"], ["Shilshole Bay Marina", "Poulsbo"],
    ["Shilshole Bay Marina", "Sequim Bay State Park"], ["Anacortes (Cap Sante Marina)", "Friday Harbor"], ["Bellingham (Squalicum Harbor)", "Sucia Island (Echo Bay)"], ["Friday Harbor", "Sucia Island (Echo Bay)"], ["Port Townsend (Point Hudson)", "Victoria BC (Inner Harbour)"], ["Friday Harbor", "Sidney BC (Port Sidney)"], ["Anacortes (Cap Sante Marina)", "Oak Harbor", "Deception Pass"], ["Olympia", "Gig Harbor"]],
  "vancouver-island": [["Victoria (Inner Harbour)", "Sidney"], ["Sidney", "Ganges"], ["Sidney", "Nanaimo"], ["Nanaimo", "Vancouver (Coal Harbour)"], ["Nanaimo", "Pender Harbour"], ["Powell River (Westview)", "Prideaux Haven"], ["Comox", "Campbell River"], ["Campbell River", "Port Neville", "Seymour Narrows"],
    ["Port Neville", "Port McNeill"], ["Port Hardy", "Bull Harbour"], ["Victoria (Inner Harbour)", "Port Renfrew"], ["Bamfield", "Ucluelet"], ["Tofino", "Hot Springs Cove"]],
  hawaii: [["Honokōhau Small Boat Harbor", "Hāna Bay"], ["Honokōhau Small Boat Harbor", "Kawaihae Harbor"], ["Honokōhau Small Boat Harbor", "La Pérouse Bay"], ["Kawaihae Harbor", "Kahului Harbor"], ["Lahaina", "Mānele Bay (Lānaʻi)"], ["Lahaina", "Kaunakakai (Molokaʻi)"], ["Māʻalaea Harbor", "Mānele Bay (Lānaʻi)"]],
};

export const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036fʻʼ‘’'`.]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const SAME = { pt: "point", port: "pt", mt: "mount", st: "saint", is: "island", hbr: "harbor", harbour: "harbor" };      // (as charts and people shorten them: "pt" is Point or Port)

// How well a name fits what was typed: 0 (not at all) to 4 (exactly). Every word typed must begin some word of the name
export function fit(name, typed) {
  const n = fold(name), q = fold(typed); if (!q) return 1; if (n === q) return 4;
  const W = n.split(" "), all = q.split(" ").every((w) => W.some((x) => x.startsWith(w) || SAME[x] === w || SAME[w] === x || SAME[x]?.startsWith(w) && w.length > 2)); if (!all) return 0;
  return n.startsWith(q) ? 3 : W[0].startsWith(q.split(" ")[0]) ? 2 : 1;
}
// items: [{kind, name, …}], in the order the kinds should come where they fit as well. → the best `most`, each once by kind and name
export function search(items, typed, most = 12) {
  const seen = new Set();
  return items.map((it, i) => ({ it, i, f: Math.max(fit(it.name, typed), it.also ? Math.min(1, fit(it.also, typed)) : 0) })).filter((q) => q.f > 0).sort((a, b) => b.f - a.f || a.i - b.i)
    .map((q) => q.it).filter((q) => { const k = `${q.kind}|${fold(q.name)}`; return !seen.has(k) && seen.add(k); }).slice(0, most);
}
