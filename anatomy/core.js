// 幾何核心（不依賴瀏覽器）。座標一律為 mm、LPS：+x 病人左、+y 後、+z 上。
export const PLANES = {
  axial:    { n: 2, u: 0, v: 1, vUp: false },
  coronal:  { n: 1, u: 0, v: 2, vUp: true },
  sagittal: { n: 0, u: 1, v: 2, vUp: true },
};

export function makeMesh(meta, pos, idx) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) {
    const a = i % 3;
    if (pos[i] < min[a]) min[a] = pos[i];
    if (pos[i] > max[a]) max[a] = pos[i];
  }
  return { ...meta, pos, idx, min, max };
}

// 以垂直於座標軸的平面切網格，回傳 {closed, pts:[[u,v],...]} 陣列。
export function sliceMesh(m, plane, at) {
  const { n, u, v } = PLANES[plane];
  if (at < m.min[n] || at > m.max[n]) return [];
  const { pos, idx } = m, pts = new Map(), adj = new Map();
  const above = i => pos[i * 3 + n] >= at;      // 頂點剛好在平面上時歸上側，避免重複交點
  const cross = (a, b) => {
    if (a > b) [a, b] = [b, a];
    const key = a * 67108864 + b;
    if (!pts.has(key)) {
      const da = pos[a * 3 + n], t = (at - da) / (pos[b * 3 + n] - da);
      pts.set(key, [u, v].map(k => pos[a * 3 + k] + t * (pos[b * 3 + k] - pos[a * 3 + k])));
      adj.set(key, []);
    }
    return key;
  };
  for (let i = 0; i < idx.length; i += 3) {
    const t = [idx[i], idx[i + 1], idx[i + 2]], k = [];
    for (let e = 0; e < 3; e++) {
      const a = t[e], b = t[(e + 1) % 3];
      if (above(a) !== above(b)) k.push(cross(a, b));
    }
    if (k.length === 2) { adj.get(k[0]).push(k[1]); adj.get(k[1]).push(k[0]); }
  }
  const seen = new Set(), out = [];
  const walk = start => {
    const chain = [start]; seen.add(start);
    for (let cur = start, nx; (nx = adj.get(cur).find(x => !seen.has(x))) !== undefined; cur = nx) {
      seen.add(nx); chain.push(nx);
    }
    const last = chain[chain.length - 1];
    out.push({ closed: chain.length > 2 && adj.get(last).includes(start), pts: chain.map(x => pts.get(x)) });
  };
  for (const [k, a] of adj) if (a.length === 1 && !seen.has(k)) walk(k); // 先走開放鏈的端點
  for (const k of adj.keys()) if (!seen.has(k)) walk(k);
  return out;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossp = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
const vert = (m, i) => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];

function rayHitsBox(m, o, d) {
  let t0 = -Infinity, t1 = Infinity;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-12) { if (o[a] < m.min[a] || o[a] > m.max[a]) return false; continue; }
    const p = (m.min[a] - o[a]) / d[a], q = (m.max[a] - o[a]) / d[a];
    t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
  }
  return t1 >= t0;
}

// 直線與網格的所有交點參數 t（mm，可為負），已去除共用邊造成的重複。
export function lineHits(m, o, d) {
  if (!rayHitsBox(m, o, d)) return [];
  const ts = [];
  for (let i = 0; i < m.idx.length; i += 3) {
    const a = vert(m, m.idx[i]), e1 = sub(vert(m, m.idx[i + 1]), a), e2 = sub(vert(m, m.idx[i + 2]), a);
    const p = crossp(d, e2), det = dot(e1, p);
    if (Math.abs(det) < 1e-12) continue;
    const s = sub(o, a), u = dot(s, p) / det;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    const q = crossp(s, e1), v = dot(d, q) / det;
    if (v < -1e-9 || u + v > 1 + 1e-9) continue;
    ts.push([dot(e2, q) / det, Math.sign(det)]);
  }
  ts.sort((x, y) => x[0] - y[0]);
  return ts.filter((t, i) => !i || t[0] - ts[i - 1][0] > 1e-5 || t[1] !== ts[i - 1][1]).map(t => t[0]);
}

// 從體表入針點 o 沿 d 的組織層次。深度 0 = 最靠近 o 的皮膚外表面。
// odd=true 表示該網格不封閉，深度不可靠，不列入 layers。
export function probe(meshes, skin, o, dir, maxDepth = 150) {
  const d = unit(dir), sk = lineHits(skin, o, d);
  // 皮膚若是有厚度的殼（shell），每穿過一次身體有 4 個交點：外、內、內、外。
  const per = skin.shell ? 4 : 2, k = sk.filter(t => t <= 0).length;
  const t0 = sk[sk.length % per ? sk.findLastIndex((t, i) => i % 2 === 0 && t <= 6) : k - k % per];
  if (t0 === undefined) return null;
  const surface = o.map((x, i) => x + d[i] * t0), layers = [], unreliable = [];
  for (const m of meshes) {
    if (m === skin) continue;
    const h = lineHits(m, surface, d);
    if (h.length % 2) { unreliable.push(m); continue; }
    for (let i = 0; i < h.length; i += 2)
      if (h[i + 1] > 0 && h[i] < maxDepth) layers.push({ mesh: m, from: Math.max(0, h[i]), to: h[i + 1] });
  }
  layers.sort((a, b) => a.from - b.from);
  return { surface, dir: d, layers, unreliable };
}

function pointTri(p, a, b, c) { // Ericson, Real-Time Collision Detection
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  const D = (v, w) => Math.hypot(...p.map((x, i) => x - (a[i] + ab[i] * v + ac[i] * w)));
  if (d1 <= 0 && d2 <= 0) return D(0, 0);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return D(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return D(d1 / (d1 - d3), 0);
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return D(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return D(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return D(1 - w, w); }
  const s = va + vb + vc;
  return D(vb / s, vc / s);
}

// 距離 p 在 r mm 內的結構（以表面最短距離計；位於內部時為 0）。
export function nearby(meshes, p, r) {
  const out = [];
  for (const m of meshes) {
    if (p.some((x, i) => x < m.min[i] - r || x > m.max[i] + r)) continue;
    let best = Infinity;
    for (let i = 0; i < m.idx.length; i += 3)
      best = Math.min(best, pointTri(p, vert(m, m.idx[i]), vert(m, m.idx[i + 1]), vert(m, m.idx[i + 2])));
    const h = lineHits(m, p, unit([0.3123, 0.5417, 0.7803]));
    if (h.length % 2 === 0 && h.filter(t => t > 0).length % 2) best = 0;
    if (best <= r) out.push({ mesh: m, dist: best });
  }
  return out.sort((a, b) => a.dist - b.dist);
}

// 模型皮膚是內外兩層；有些切面兩層會連成一條封閉的細帶。取其中圍出最大面積的那一段當作身體外輪廓。
export function bodyLoop(l) {
  const p = l.pts, n = p.length, X = (a, b) => (a[0] * b[1] - a[1] * b[0]) / 2; if (n < 60) return l;
  const s = new Float64Array(n * 2 + 1); let len = 0; for (let i = 0; i < n * 2; i++) s[i + 1] = s[i] + X(p[i % n], p[(i + 1) % n]);
  for (let i = 0; i < n; i++) len += Math.hypot(p[i][0] - p[(i + 1) % n][0], p[i][1] - p[(i + 1) % n][1]);
  if (2 * Math.abs(s[n]) / len > 6) return l;
  let best = 0, at = [0, n - 1]; const step = Math.max(1, Math.floor(n / 500));
  for (let i = 0; i < n; i += step) for (let j = i + 2; j < i + n; j += step) { const a = Math.abs(s[j] - s[i] + X(p[j % n], p[i])); if (a > best) { best = a; at = [i, j]; } }
  return { closed: true, pts: Array.from({ length: at[1] - at[0] + 1 }, (_, k) => p[(at[0] + k) % n]) };
}

// 還原 tools/pack.py 壓縮的模型：座標差分 + zigzag、索引高水位編碼，各拆成高低位元組
export function unpack(buf, man) {
  const b = new Uint8Array(buf), S = man.structures; let N = 0, I = 0; for (const s of S) { N += s.vCount * 3; I += s.iCount; }
  if (b.length !== (N + I) * 2) throw new Error('模型大小不符'); let p = 0, q = 0; const iAt = N * 2;
  return S.map(s => {
    const n = s.vCount, pos = new Float32Array(n * 3), idx = new Uint32Array(s.iCount);
    for (let k = 0; k < 3; k++) for (let i = 0, a = 0; i < n; i++, p++) { const z = b[p] << 8 | b[N + p]; a += (z >> 1) ^ -(z & 1); pos[i * 3 + k] = s.o[k] + a * man.q; }
    for (let i = 0, top = 0; i < s.iCount; i++, q++) { const j = top - (b[iAt + q] << 8 | b[iAt + I + q]); idx[i] = j; if (j === top) top++; }
    return { pos, idx };
  });
}
