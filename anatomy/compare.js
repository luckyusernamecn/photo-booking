// MRI 與超音波對照。座標都與真人切片相同（mm）。
// MRI 拼接圖（冠狀小圖）→ { slice(n, at) → { c: canvas, a, b, w, h } }，a/b/w/h 為該方向的 mm 範圍
export async function mriVolume(m, blob) {
  const bmp = await createImageBitmap(blob), [X, Y, Z] = m.n, V = new Uint8Array(X * Y * Z), t = document.createElement('canvas'); t.width = X; t.height = Z;
  const g = t.getContext('2d', { willReadFrequently: true });
  for (let y = 0; y < Y; y++) { g.drawImage(bmp, -(y % m.cols) * X, -Math.floor(y / m.cols) * Z); const d = g.getImageData(0, 0, X, Z).data; for (let i = 0, k = y * X * Z; i < X * Z; i++) V[k + i] = d[i * 4]; }
  bmp.close();
  return { slice: (n, at) => reslice(m, V, n, at) };
}
export function reslice({ n: N, o, s }, V, n, at) {
  const [u, v] = [[1, 2], [0, 2], [0, 1]][n], f = (at - o[n]) / s[n]; if (f < 0 || f > N[n] - 1) return null;
  const st = [1, N[0] * N[2], N[0]], i0 = Math.floor(f), i1 = Math.min(N[n] - 1, i0 + 1), w1 = f - i0, w = N[u], h = N[v], d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, j = 0; y < h; y++) for (let x = 0; x < w; x++, j += 4) { const k = x * st[u] + y * st[v]; d[j] = d[j + 1] = d[j + 2] = V[k + i0 * st[n]] * (1 - w1) + V[k + i1 * st[n]] * w1; d[j + 3] = 255; }
  return { d, w, h, a: o[u] - s[u] / 2, b: o[v] - s[v] / 2, W: w * s[u], H: h * s[v] };
}

// 2 mm 標籤放大後的階梯邊緣磨平：方框平均後取一半
export function smooth(m, w, h, r) {
  const run = (a, dx, dy, L, N) => { const o = new Float32Array(a.length); for (let q = 0; q < N; q++) for (let i = 0; i < L; i++) { let s = 0, c = 0; for (let d = -r; d <= r; d++) if (i + d >= 0 && i + d < L) { s += a[q * dy + (i + d) * dx]; c++; } o[q * dy + i * dx] = s / c; } return o; };
  let a = m; for (let k = 0; k < 2; k++) a = run(run(a, 1, w, w, h), w, 1, h, w); return Uint8Array.from(a, v => +(v > .5));
}
// 超音波模擬：線陣探頭，影像上緣 = 體表。rgb(x,t)、code(x,t)：探頭座標（橫向 mm、深度 mm）→ 照片顏色、組織標籤。
// 灰階由照片亮暗與組織種類推算，加上骨骼後方陰影、深部衰減與斑點；不是實際掃描。
export function simulate({ rgb, code, isBone, width, depth, step = .25 }) {
  const w = Math.round(width / step), h = Math.round(depth / step), n = w * h, lum = new Float32Array(n), kind = new Uint8Array(n), id = new Int32Array(n), e = new Float32Array(n);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const X = (x + .5) * step - width / 2, T = (y + .5) * step, [r, g, b] = rgb(X, T), k = code(X, T), body = r > b * 1.08 && r > 40; id[i] = k ?? (body ? 2000 : 0); lum[i] = (r * .5 + g * .4 + b * .1) / 255;
    kind[i] = !body ? (k ? 4 : 0) : isBone(id[i]) ? 3 : g > 105 && r < g * 1.55 ? 1 : 2; // 0 體外 1 脂肪／結締組織 2 肌肉 3 骨 4 氣體或空腔
  }
  const blur = (a, rx, ry) => { const p = new Float32Array(n), q = new Float32Array(n); // 兩次方框平均
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let d = -rx; d <= rx; d++) if (x + d >= 0 && x + d < w) { s += a[y * w + x + d]; c++; } p[y * w + x] = s / c; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let d = -ry; d <= ry; d++) if (y + d >= 0 && y + d < h) { s += p[(y + d) * w + x]; c++; } q[y * w + x] = s / c; } return q; };
  const soft = blur(lum, 5, 5);
  for (let y = 1, i = w; y < h - 1; y++) for (let x = 0; x < w; x++, i++) {
    const hi = lum[i] - soft[i], gy = Math.abs(lum[i + w] - lum[i - w]), gx = x && x < w - 1 ? Math.abs(lum[i + 1] - lum[i - 1]) : 0; // 垂直於音束的界面回音最強
    const edge = id[i] !== id[i + w] && id[i] && id[i + w] ? .3 : 0;
    if (kind[i] === 1) e[i] = .16 + 1.6 * gy + .3 * gx + Math.max(0, -hi) * 1.1 + edge; else if (kind[i] === 2) e[i] = .1 + Math.max(0, hi) * 2.2 + 1.8 * gy + .35 * gx + edge;
  }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, sp = new Float32Array(n); for (let i = 0; i < n; i++) sp[i] = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * .8;
  const speck = blur(sp, 1, 0), out = new Float32Array(n);
  for (let x = 0; x < w; x++) {
    let skin = -1, sh = 1, stop = -1;
    for (let y = 0; y < h; y++) {
      const i = y * w + x, k = kind[i]; if (skin < 0) { if (k > 0 && k < 4) skin = y; else { out[i] = .02; continue; } }
      const d = (y - skin) * step; let v = e[i]; if (d < 1.4) v = d < .3 || d > 1.1 ? .6 : .3; // 皮膚
      if (stop < 0 && (k === 3 || (k === 4 && d > 4)) && d > 2) { let m = 0; for (let q = 0; q < 6 && y + q < h; q++) m += kind[i + q * w] === k; if (m >= 5) stop = y; }
      if (stop >= 0) { const s = (y - stop) * step; v = s < 1.1 ? 1.25 : .05 * Math.exp(-s / 9); sh = 1; } // 骨表面亮線 + 後方陰影
      out[i] = v * sh * Math.exp(-Math.max(0, d - 15) / 75);
    }
  }
  const o = blur(out, 1, 0), px = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { const v = Math.min(1, Math.log1p(9 * o[i] * (.45 + .6 * speck[i])) / Math.log(9)) * 235; px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v; px[i * 4 + 3] = 255; }
  return { px, w, h, id, step };
}
// 真人超音波範例（不同人；DeepACSA 資料集，CC BY 4.0）
export const EXAMPLES = [[/rectus femoris/i, 'rf', '股直肌，大腿橫切'], [/medial head of .*gastrocnemius/i, 'gm', '腓腸肌內側頭，小腿橫切'], [/lateral head of .*gastrocnemius/i, 'gl', '腓腸肌外側頭，小腿橫切']];

// 清晰 MRI：沿原始切面方向（ax：0 矢狀、1 冠狀、2 水平）一張一個 WebP 打成一包 → 體積（與 reslice 相同的排列）
export async function hdVolume({ n: [X, Y, Z], ax = 1 }, buf, tick) {
  const h = new DataView(buf), V = new Uint8Array(X * Y * Z), N = [X, Y, Z][ax], w = ax ? X : Y, H = ax === 2 ? Y : Z, g = new OffscreenCanvas(w, H).getContext('2d', { willReadFrequently: true });
  const [p, q, r] = ax === 1 ? [1, X, X * Z] : ax === 2 ? [1, X * Z, X] : [X * Z, X, 1]; let at = 4 + 4 * N; // 橫、直、切面方向在體積裡的間隔
  for (let i = 0; i < N; i++) {
    const l = h.getUint32(4 + 4 * i, true), b = await createImageBitmap(new Blob([new Uint8Array(buf, at, l)], { type: 'image/webp' })); at += l; g.drawImage(b, 0, 0); b.close();
    const d = g.getImageData(0, 0, w, H).data; for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < w; x++, j += 4) V[i * r + y * q + x * p] = d[j]; if (i % 16 === 0) tick?.(i / N);
  }
  return V;
}
// 名稱標籤的一張切面。n = 方向、f = 影像體積裡的格數；標籤格點較粗，依比例換算
export function labSlice(lab, { n: N, ln: M }, n, f) {
  const [u, v] = [[1, 2], [0, 2], [0, 1]][n], st = [1, M[0], M[0] * M[1]], k = Math.max(0, Math.min(M[n] - 1, Math.floor((f + .5) * M[n] / N[n]))), w = M[u], h = M[v], id = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) id[y * w + x] = lab[k * st[n] + y * st[v] + x * st[u]]; return { id, w, h };
}
// 含有這些標籤、離 f 最近的切面（格數）；太小的擦邊不算
export function labNear(lab, { n: N, ln: M }, n, ids, f) {
  const c = new Uint32Array(M[n]), A = M[0] * M[1]; for (let i = 0; i < lab.length; i++) if (ids.has(lab[i])) c[n === 0 ? i % M[0] : n === 1 ? Math.floor(i % A / M[0]) : Math.floor(i / A)]++;
  const top = Math.max(...c); if (!top) return null; let best = null; for (let k = 0; k < M[n]; k++) if (c[k] >= Math.min(20, top)) { const q = (k + .5) * N[n] / M[n] - .5; if (best === null || Math.abs(q - f) < Math.abs(best - f)) best = q; } return best;
}
// 切面上一點到最近體表的距離。體外 = 從畫面邊緣連進來的黑色背景（建檔時已去背景，身體內不低於 24）
export function outsideDist(s, x, y) { // cut = [上, 下]：身體在這一側是被影像裁斷的，緊貼邊緣的黑條不是皮膚
  const { w, h, d, px, py, cut = [0, 0] } = s, i0 = Math.round(y) * w + Math.round(x); if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return null;
  if (!s.out) {
    const o = s.out = new Uint8Array(w * h), q = [], add = i => { if (!o[i] && d[i * 4] < 13) { o[i] = 1; q.push(i); } }; for (let a = 0; a < w; a++) { if (!cut[0]) add(a); if (!cut[1]) add((h - 1) * w + a); } for (let b = 0; b < h; b++) { add(b * w); add(b * w + w - 1); }
    while (q.length) { const i = q.pop(), a = i % w; if (a) add(i - 1); if (a < w - 1) add(i + 1); if (i >= w) add(i - w); if (i < w * (h - 1)) add(i + w); }
    for (const [on, b0, t] of [[cut[0], 0, 1], [cut[1], h - 1, -1]]) if (on) for (let a = 0, m = Math.min(h - 1, Math.ceil(8 / py)); a < w; a++) { let n = 0; while (n <= m && o[(b0 + n * t) * w + a]) n++; if (n <= m) while (n--) o[(b0 + n * t) * w + a] = 2; } // 2 = 影像外，不當體表
  }
  if (s.out[i0]) return null; let best = null; for (let i = 0; i < w * h; i++) if (s.out[i] === 1) { const a = i % w, b = (i - a) / w, t = Math.hypot((a - x) * px, (b - y) * py); if (!best || t < best.d) best = { d: t, x: a, y: b }; } return best;
}
