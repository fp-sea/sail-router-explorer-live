// Fetches and decodes forecast hours off the page's thread (a whole-country message is ~2 million values; only the region comes back).
import { lead, quarters } from "./decode.js?v=20270102055014";
import { field } from "./tiles.js?v=20270102055014";
self.onmessage = async ({ data: { id, job } }) => {
  try { const r = await (job.tiled ? field(job.tiled) : job.quarter ? quarters(job) : lead(job)); self.postMessage({ id, r }, r.data ? [r.data.buffer] : []); } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
};
