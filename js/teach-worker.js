// The guide's routing demo, off the page's own thread
import { planToy } from "./teach.js?v=20270102055014";
onmessage = async (e) => { try { postMessage({ id: e.data.id, r: await planToy(e.data.o) }); } catch (x) { postMessage({ id: e.data.id, r: { ok: false, reason: String(x?.message || x) } }); } };
