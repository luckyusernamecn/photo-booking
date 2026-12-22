// 真人切片（Visible Human 男性）。座標 mm：X 往病人左側、Y 往後、Z = 切片編號（往腳，每號 1 mm）。
export const Z0 = 1161;
// 各方向拼接圖：px = mm/像素，w×h = 單張像素，first/step/count = 位置，per = 每檔張數，down = 直排
export const VIEWS = {
  axial:    { key: 'ax', n: 2, u: 0, v: 1, px: .33, w: 1840, h: 1216, first: 1161, step: 5, count: 344, per: 8, down: true, v0: 0 },
  coronal:  { key: 'co', n: 1, u: 0, v: 2, px: .66, w: 920, h: 2603, first: 45, step: 5, count: 71, per: 6, v0: Z0 },
  sagittal: { key: 'sa', n: 0, u: 1, v: 2, px: .66, w: 608, h: 2603, first: 10, step: 5, count: 119, per: 8, v0: Z0 },
};
// 部位：p = 預設位置，w = 視野 mm，z = 上下範圍，box = 該肢段在預設切片的 [x0, x1, y0, y1]
export const PHOTO_REGIONS = {
  頸: { p: [297, 190, 1221], w: 300, z: [1161, 1281], box: [218, 378, 100, 298] }, 腰: { p: [302, 205, 1701], w: 400, z: [1586, 1801], box: [129, 482, 70, 356] },
  肩: { p: [106, 219, 1311], w: 260, z: [1261, 1421], box: [49, 541, 154, 350] }, 肘: { p: [66, 272, 1611], w: 170, z: [1531, 1691], box: [15, 116, 184, 312] },
  腕手: { p: [188, 102, 1801], w: 210, z: [1741, 1911], box: [135, 277, 51, 143] }, 髖: { p: [213, 223, 1881], w: 320, z: [1786, 2016], box: [95, 502, 123, 362] },
  膝: { p: [182, 249, 2321], w: 200, z: [2221, 2421], box: [118, 245, 175, 316] }, 小腿: { p: [150, 290, 2471], w: 210, z: [2341, 2701], box: [89, 218, 218, 351] },
  足踝: { p: [128, 271, 2751], w: 260, z: [2681, 2876], box: [95, 161, 212, 333] },
};
export const snap = (view, x) => { const { first, step, count } = VIEWS[view]; return first + step * Math.max(0, Math.min(count - 1, Math.round((x - first) / step))); };
export const missing = z => z >= 2424 && z <= 2435; // 官方原始檔全黑
// 切片編號 ↔ 3D 模型高度，以骨骼標記內插。兩個不同的人，只是概略對應。
const BODY = [[1171, 1471], [1311, 1318], [1725, 958], [1881, 812], [2285, 381], [2741, -8], [2878, -78]];
const ARM = [[1311, 1318], [1611, 1035], [1805, 806], [1905, 660]];
export function toModelZ(n, region) {
  const t = region === '肘' || region === '腕手' ? ARM : BODY;
  let i = t.findIndex(x => x[0] >= n); i = i < 0 ? t.length - 1 : Math.max(1, i);
  const [a, p] = t[i - 1], [b, q] = t[i]; return p + (n - a) / (b - a) * (q - p);
}
export const isTissue = ([r, g, b]) => r > b * 1.08 && r > 40;
// at(t) 取得沿探頭方向 t mm 處的 [r,g,b]。回傳體表的 t：起點在體內就往回找，在體外就往前找。
export function findSkin(at, max = 150, d = 0.25) {
  const run = (t, dir, mm, want) => { for (let k = 0; k < mm; k += d) if (isTissue(at(t + dir * k)) !== want) return false; return true; };
  if (run(0, 1, 1.5, true)) { for (let t = 0; t > -max; t -= d) if (run(t, -1, 2, false)) return t + d; return null; }
  for (let t = 0; t < max; t += d) if (run(t, 1, 2, true)) return t;
  return null;
}
