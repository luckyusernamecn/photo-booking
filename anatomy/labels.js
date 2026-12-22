// 真人切片的組織標籤（2 mm 體積，每部位一檔）。0 = 體外；1–1199 = 模型構造序號 + 1；1200 起 = 模型沒有或合併的構造；2000 起 = 未命名。
export async function gunzip(buf) {
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export function volume(meta, raw) {
  const [nx, ny, nz] = meta.n, len = nx * ny * nz, lab = new Uint16Array(raw, 0, len), h = 2, o = meta.o;
  const NA = 65535, A2 = nx * ny; for (let z = 0; z < nz; z++) { const s = lab.subarray(z * A2, (z + 1) * A2); if (!s.some(x => x)) s.fill(NA); } // 整張空白 = 官方缺片，不是空氣
  const cell = p => [0, 1, 2].map(i => Math.floor((p[i] - o[i]) / h + (i === 2 ? .5 : 0)));
  const at = p => { const [x, y, z] = cell(p); return x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz || lab[(z * ny + y) * nx + x] === NA ? null : lab[(z * ny + y) * nx + x]; };
  const N = [nx, ny, nz], S = [1, nx, nx * ny], pos = (i, k) => o[i] + h * k + (i === 2 ? 0 : h / 2);
  // 切面 n = at 上某些標籤的格點；edge = 旁邊不是同組標籤
  function mask(n, u, v, p, codes) {
    const k = cell([0, 1, 2].map(i => i === n ? p : o[i]))[n], w = N[u], hgt = N[v], m = new Uint8Array(w * hgt);
    if (k < 0 || k >= N[n]) return { w, h: hgt, m, any: 0 };
    let any = 0; for (let b = 0; b < hgt; b++) for (let a = 0; a < w; a++) if (codes.has(lab[k * S[n] + a * S[u] + b * S[v]])) { m[b * w + a] = 1; any++; }
    return { w, h: hgt, m, any };
  }
  // 含有這些標籤的位置中，離 p 最近的；lo/hi/step = 可選切片。太小的殘塊不算。
  function nearest(n, codes, p, lo, hi, step) {
    const c = new Uint32Array(N[n]), per = [0, 1, 2].filter(i => i !== n);
    for (let k = 0; k < N[n]; k++) for (let b = 0; b < N[per[1]]; b++) for (let a = 0; a < N[per[0]]; a++) if (codes.has(lab[k * S[n] + a * S[per[0]] + b * S[per[1]]])) c[k]++;
    const top = Math.max(...c); let best = null; if (!top) return null;
    for (let q = lo; q <= hi; q += step) { const k = cell([0, 1, 2].map(i => i === n ? q : o[i]))[n]; if (c[k] >= Math.min(12, top) && (best === null || Math.abs(q - p) < Math.abs(best - p))) best = q; }
    return best;
  }
  // 切面內從體表到組織的最短路徑。near = 只取含點選位置的那一塊。
  function shallow(n, u, v, p, codes, near) {
    const T = mask(n, u, v, p, codes); if (!T.any) return null;
    const { w, h: H } = T; let m = T.m;
    if (near) {
      const a = Math.floor((near[u] - o[u]) / h), b = cell(near)[v], s = b * w + a;
      if (a >= 0 && b >= 0 && a < w && b < H && m[s]) { const f = new Uint8Array(w * H), q = [s]; f[s] = 1; while (q.length) { const i = q.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * H && m[j] && !f[j]) { f[j] = 1; q.push(j); } } m = f; }
    }
    const air = mask(n, u, v, p, new Set([0])).m, none = mask(n, u, v, p, new Set([NA])).m, body = air.map((x, i) => x || none[i] ? 0 : 1), A = [], B = [];
    for (let b = 1; b < H - 1; b++) for (let a = 1; a < w - 1; a++) { const i = b * w + a, e = f => f[i - 1] + f[i + 1] + f[i - w] + f[i + w]; if (air[i]) { if (body[i - 1] + body[i + 1] + body[i - w] + body[i + w]) A.push([a, b]); } else if (m[i] && e(m) < 4) B.push([a, b]); }
    let best = null; for (const x of B) for (const y of A) { const d = (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2; if (!best || d < best.d) best = { d, x, y }; }
    if (!best) return null; const P = q => { const r = [0, 0, 0]; r[n] = p; r[u] = pos(u, q[0]); r[v] = pos(v, q[1]); return r; };
    return { skin: P(best.y), hit: P(best.x), mask: m, w, h: H, o: [pos(u, 0), pos(v, 0)], step: h };
  }
  // 任何方向離 p 最近的體表
  let rim = null;
  function skinNear(p) {
    if (!rim) { const r = []; for (let z = 0; z < nz; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const i = (z * ny + y) * nx + x, t = k => lab[k] && lab[k] !== NA; if (lab[i] === 0 && (t(i - 1) || t(i + 1) || t(i - nx) || t(i + nx) || (z && t(i - A2)) || (z < nz - 1 && t(i + A2)))) r.push(x, y, z); } rim = Uint16Array.from(r); }
    let d = 1e9, b = 0; for (let i = 0; i < rim.length; i += 3) { const e = (pos(0, rim[i]) - p[0]) ** 2 + (pos(1, rim[i + 1]) - p[1]) ** 2 + (pos(2, rim[i + 2]) - p[2]) ** 2; if (e < d) { d = e; b = i; } }
    return rim.length ? { dist: Math.sqrt(d), p: [0, 1, 2].map(k => pos(k, rim[b + k])) } : null;
  }
  const M = meta.map && new Int16Array(raw, len * 2);
  const toModel = M && (p => { // 三線性內插；邊界外取邊界值
    const f = [0, 1, 2].map(i => Math.max(0, Math.min(meta.map.n[i] - 1.001, (p[i] - meta.map.o[i]) / meta.map.step))), a = f.map(Math.floor), r = [0, 0, 0], [X, Y] = meta.map.n;
    for (let c = 0; c < 8; c++) { const q = a.map((x, i) => Math.min(meta.map.n[i] - 1, x + (c >> i & 1))), w = a.reduce((s, x, i) => s * (c >> i & 1 ? f[i] - x : 1 - f[i] + x), 1); for (let i = 0; i < 3; i++) r[i] += w * M[((q[2] * Y + q[1]) * X + q[0]) * 3 + i]; }
    return [p[0] + r[0], p[1] + r[1], -(p[2] + r[2])];
  });
  return { at, mask, nearest, shallow, skinNear, toModel, codes: new Set(lab) };
}
// 0/1 格點 → 平滑輪廓線段（marching squares），座標為格
export function outline(m, w, h) {
  const g = new Float32Array(w * h), at = (a, b) => a < 0 || b < 0 || a >= w || b >= h ? 0 : m[b * w + a];
  for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) g[b * w + a] = (at(a, b) * 4 + 2 * (at(a - 1, b) + at(a + 1, b) + at(a, b - 1) + at(a, b + 1)) + at(a - 1, b - 1) + at(a + 1, b - 1) + at(a - 1, b + 1) + at(a + 1, b + 1)) / 16;
  const out = [], G = (a, b) => a < 0 || b < 0 || a >= w || b >= h ? 0 : g[b * w + a], L = .5;
  for (let b = -1; b < h; b++) for (let a = -1; a < w; a++) {
    const c = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]], z = c.map(q => G(...q)), x = [];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (z[i] >= L !== z[j] >= L) { const t = (L - z[i]) / (z[j] - z[i]); x.push([c[i][0] + t * (c[j][0] - c[i][0]), c[i][1] + t * (c[j][1] - c[i][1])]); } }
    for (let i = 0; i + 1 < x.length; i += 2) out.push([x[i], x[i + 1]]);
  }
  return out;
}
