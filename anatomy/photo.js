// 真人切片（Visible Human 男性）量深度。像素座標，MM = 每像素 mm。
export const MM = 0.33, FIRST = 1161, STEP = 10, W = 1840, H = 1216, PER = 8;
// 部位：[起, 迄, 預設切片, 中心 x, 中心 y, 視寬 px, 施打時要留意的深部構造]
export const PHOTO_REGIONS = {
  頸: [1161, 1281, 1221, 890, 615, 950], 腰: [1601, 1791, 1701, 929, 655, 1300], 肩: [1271, 1391, 1311, 440, 666, 850],
  肘: [1561, 1661, 1611, 200, 824, 520], 腕手: [1781, 1901, 1801, 570, 310, 640], 髖: [1801, 1971, 1891, 590, 721, 980],
  膝: [2251, 2371, 2321, 553, 754, 600], 小腿: [2371, 2681, 2471, 450, 870, 640], 足踝: [2681, 2861, 2751, 400, 740, 800],
};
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
