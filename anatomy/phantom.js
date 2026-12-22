// 測試假體：同心圓柱，只用來驗證計算，不是人體。
import { makeMesh } from './core.js';
export function cylinder(meta, cx, cy, r, z0, z1, seg = 96) {
  const p = [], t = [];
  for (const z of [z0, z1]) for (let i = 0; i < seg; i++) {
    const a = i / seg * 2 * Math.PI; p.push(cx + r * Math.cos(a), cy + r * Math.sin(a), z);
  }
  p.push(cx, cy, z0, cx, cy, z1);
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    t.push(i, j, seg + j, i, seg + j, seg + i, 2 * seg, j, i, 2 * seg + 1, seg + i, seg + j);
  }
  return makeMesh(meta, new Float32Array(p), new Uint32Array(t));
}
export const phantom = () => [
  cylinder({ id: 'skin', name: '皮膚（假體）', system: 'skin' }, 0, 0, 70, -150, 150),
  cylinder({ id: 'm', name: '肌肉（假體）', system: 'muscle' }, 0, 0, 60, -149, 149),
  cylinder({ id: 'b', name: '骨（假體）', system: 'bone' }, 0, 0, 14, -148, 148),
  cylinder({ id: 'n', name: '神經（假體）', system: 'nerve' }, 0, 30, 4, -148, 148),
  cylinder({ id: 'a', name: '動脈（假體）', system: 'artery' }, 22, 0, 4, -148, 148),
];
