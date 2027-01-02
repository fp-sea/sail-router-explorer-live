// A pool of routing workers (worker.js), all set up with the same data, sharing a queue of route tasks.
// One worker routes a single passage; departure sweeps and sensitivity runs use them all.

export class Pool {
  constructor(n = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1))) {
    this.n = n; this.workers = []; this.queue = []; this.busy = new Map(); this.seq = 0; this.cfgKey = null; this.idle = 60e3;
  }
  // Start (or restart, when the data changed) one worker; more join when many routes are asked for
  // (grow), so a single plan isn't slowed by six workers loading the same data at once. onProgress(msg)
  async init(cfg, onProgress) {
    const key = JSON.stringify(cfg);
    if (key === this.cfgKey && this.initP) return this.initP;         // ready, or starting with this data
    this.terminate();
    Object.assign(this, { cfgKey: key, cfg, last: cfg, onProgress });
    this.initP = this._spawn().then((info) => (this.info = info), (e) => { if (this.cfgKey === key) this.terminate(); throw e; });
    return this.initP;
  }
  _spawn() {
    const w = new Worker(new URL("./worker.js?v=20270102055014", import.meta.url), { type: "module" });
    w.onmessage = (e) => this._msg(w, e.data, this.onProgress);
    w.onerror = (e) => {                                            // (it couldn't start, or fell over: nothing may wait for it for ever)
      console.error("worker error", e.message); const why = new Error(`the solver stopped: ${e.message || "it couldn't be loaded"}`), job = this.busy.get(w);
      this.busy.delete(w); this.workers = this.workers.filter((q) => q !== w); w.terminate?.(); w._fail?.(why); job?.reject(why); if (!this.workers.length) { this.cancel(); this.cfgKey = null; this.initP = null; }
    };
    this.workers.push(w);
    const p = new Promise((res, rej) => { w._ready = res; w._fail = rej; });
    w.postMessage({ type: "init", cfg: this.cfg });
    return p;
  }
  grow() { while (this.cfg && this.workers.length < this.n) this._spawn().catch((e) => console.error(e)); }
  _msg(w, d, onProgress) {
    if (d.type === "ready") { w.ready = true; w._ready?.(d.info); this._next(); this._later(); return; }
    if (d.type === "progress") { onProgress?.(d.msg); return; }
    if (d.type === "error" && d.id == null) { w._fail?.(new Error(d.error)); return; }
    const job = this.busy.get(w);
    this.busy.delete(w);
    if (job) d.type === "error" ? job.reject(new Error(d.error)) : job.resolve(d.result);
    this._next(); this._later();
  }
  // Each worker holds its own copy of the forecast, some 100 MB: with nothing to do for a minute, all but one close. That one still answers at once, signal or none
  _later() { clearTimeout(this._t); if (this.workers.length > 1) { this._t = setTimeout(() => this.trim(), this.idle); this._t?.unref?.(); } }
  trim() {
    if (this.busy.size || this.queue.length || this.workers.length < 2) return;
    const keep = this.workers.find((w) => w.ready); if (!keep) return;
    for (const w of this.workers) if (w !== keep) { w.terminate(); w._fail?.(new Error("stopped")); }
    this.workers = [keep];
  }
  // (with three workers or more, one is kept free of routes, so the map never waits for a sweep or the turn-back points)
  _next() {
    const ready = this.workers.filter((w) => w.ready).length, most = this.workers.length > 2 ? Math.max(1, ready - 1) : ready;
    for (const w of this.workers) {
      if (!w.ready || this.busy.has(w) || !this.queue.length) continue;
      if (!this.queue[0].task.field && [...this.busy.values()].filter((j) => !j.task.field).length >= most) return;
      const job = this.queue.shift();
      this.busy.set(w, job);
      w.postMessage({ type: "route", id: job.id, task: job.task });
    }
  }
  // (what the map shows goes ahead of the routes still waiting: a sensitivity run or a Monte Carlo can queue hundreds)
  run(task) {
    if (!this.workers.length) {                                       // (after Stop: started again with the same data)
      if (!this.last) return Promise.reject(new Error("stopped"));
      return this.init(this.last, this.onProgress).then(() => this.run(task));
    }
    return new Promise((resolve, reject) => { const job = { id: ++this.seq, task, resolve, reject }; task.field || task.first ? this.queue.unshift(job) : this.queue.push(job); this._next(); });
  }
  // Many tasks; onEach(i, result) as each finishes. → results in order
  async runAll(tasks, onEach) {
    if (tasks.length > 1) this.grow();
    let done = 0;
    return Promise.all(tasks.map((t, i) => this.run(t).then((r) => { onEach?.(i, r, ++done); return r; }, (e) => { onEach?.(i, { ok: false, reason: e.message }, ++done); return { ok: false, reason: e.message }; })));
  }
  cancel() { for (const j of this.queue) j.reject(new Error("stopped")); this.queue = []; }
  terminate() {
    this.cancel(); clearTimeout(this._t);
    for (const job of this.busy.values()) job.reject(new Error("stopped"));
    for (const w of this.workers) { w.terminate(); w._fail?.(new Error("stopped")); }
    this.workers = []; this.busy.clear(); this.cfgKey = null; this.initP = null; this.cfg = null;
  }
}
