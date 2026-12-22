import { existsSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sliceMesh, probe, nearby, makeMesh } from './core.js';
import { phantom, cylinder } from './phantom.js';
const M = phantom(), near = (a, b, e = 0.1) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
const area = p => Math.abs(p.reduce((s, [x, y], i) => { const [X, Y] = p[(i + 1) % p.length]; return s + x * Y - X * y; }, 0) / 2);
test('水平切面為封閉圓且面積正確', () => {
  const [c, ...rest] = sliceMesh(M[0], 'axial', 10.3);
  assert.equal(rest.length, 0); assert.ok(c.closed); near(area(c.pts), Math.PI * 4900, 15);
});
test('矢狀、冠狀切面面積正確', () => {
  for (const pl of ['coronal', 'sagittal']) {
    const c = sliceMesh(M[0], pl, 0); assert.equal(c.length, 1); assert.ok(c[0].closed); near(area(c[0].pts), 140 * 300, 60);
  }
});
test('由後方垂直入射的各層深度', () => {
  const r = probe(M, M[0], [0, 90, 5], [0, -1, 0]);
  const g = Object.fromEntries(r.layers.map(l => [l.mesh.id, l]));
  near(g.m.from, 10); near(g.n.from, 36); near(g.n.to, 44); near(g.b.from, 56);
  assert.ok(!g.a); assert.equal(r.unreliable.length, 0);
});
test('起點在皮膚內側也回到最近體表', () => near(probe(M, M[0], [0, 65, 5], [0, -1, 0]).surface[1], 70));
test('斜向入射', () => {
  const r = probe(M, M[0], [0, 70, 0], [0, -1, -1]);
  near(r.layers.find(l => l.mesh.id === 'b').from, 56 * Math.SQRT2, 0.15);
});
test('焦點附近結構距離', () => {
  const g = Object.fromEntries(nearby(M, [0, 40, 0], 10).map(x => [x.mesh.id, x.dist]));
  near(g.n, 6); assert.equal(g.m, 0); assert.ok(!('b' in g));
});
test('皮膚為殼層時，仍以外表面為深度 0', () => {
  const o = cylinder({ id: 's', shell: true }, 0, 0, 70, -150, 150), i = cylinder({}, 0, 0, 68, -148, 148);
  const skin = makeMesh({ id: 's', shell: true }, new Float32Array([...o.pos, ...i.pos]), new Uint32Array([...o.idx, ...[...i.idx].map(x => x + o.pos.length / 3)]));
  for (const y of [90, 69, 60]) near(probe([skin, M[1]], skin, [0, y, 5], [0, -1, 0]).surface[1], 70);
});
import { findSkin, toModelZ, VIEWS, PHOTO_REGIONS, snap } from './photo.js';
const BLUE = [10, 40, 90], FAT = [230, 210, 160], MEAT = [100, 40, 35];
const ray = t => t < 12 ? BLUE : t < 30 ? FAT : t < 60 ? MEAT : FAT; // 體表 12、脂肪厚 18
test('切片：體外或體內起點都找到同一體表', () => {
  near(findSkin(ray), 12, 0.3); near(findSkin(t => ray(t + 20)), -8, 0.3); assert.equal(findSkin(() => BLUE), null);
});
test('切片編號對應高度在標記點吻合', () => { near(toModelZ(1881, '髖'), 812); near(toModelZ(1611, '肘'), 1035); assert.ok(toModelZ(2800, '足踝') < -8); });
test('每個部位的三個方向都有對應的切片檔', () => {
  for (const r of Object.values(PHOTO_REGIONS)) for (const [name, a] of Object.entries(VIEWS)) {
    const i = (snap(name, r.p[a.n]) - a.first) / a.step;
    assert.ok(Number.isInteger(i) && i >= 0 && i < a.count); assert.ok(existsSync(new URL(`data/vh/${a.key}_${Math.floor(i / a.per)}.webp`, import.meta.url)));
  }
});
