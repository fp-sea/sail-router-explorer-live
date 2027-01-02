// Blank cells next to wet ones take their mean, `passes` cells out (server/pacioos.py fill)
export function fill(a, ny, nx, passes = 2) {
  for (let s = 0; s < passes; s++) {
    const b = a.slice();
    for (let k = 0; k < a.length; k++) if (!Number.isFinite(a[k])) {
      const i = k % nx, j = (k - i) / nx; let t = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; const v = a[jj * nx + ii]; if (Number.isFinite(v)) { t += v; n++; } }
      if (n) b[k] = t / n;
    }
    a = b;
  }
  return a;
}
