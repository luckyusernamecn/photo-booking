import test from 'node:test';
import assert from 'node:assert/strict';
import { sliceMesh, probe, nearby } from './core.js';
import { phantom } from './phantom.js';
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
