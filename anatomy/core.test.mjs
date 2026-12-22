import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sliceMesh, probe, nearby, makeMesh, bodyLoop } from './core.js';
import { volume } from './labels.js';
import { reslice, simulate } from './compare.js';
import { nerveOf } from './nerves.js';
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
    assert.ok(Number.isInteger(i) && i >= 0 && i < a.count); assert.ok(existsSync(new URL(`data/vh/${a.key}_${Math.floor(i / a.per)}.bin`, import.meta.url)));
  }
});

test('皮膚兩層連成細帶時仍能還原身體外輪廓', () => {
  const arc = (r, a, b, n) => Array.from({ length: n }, (_, i) => { const t = a + (b - a) * i / (n - 1); return [r * Math.cos(t), r * Math.sin(t)]; });
  const band = { closed: true, pts: [...arc(100, .05, 6.23, 200), ...arc(98, 6.23, .05, 200)] };
  const q = bodyLoop(band).pts, area = Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + (a[0] * b[1] - a[1] * b[0]) / 2; }, 0));
  assert.ok(area > 0.97 * Math.PI * 1e4, String(area));
});
test('標籤體積：體表距離、最近切片、缺片不當成空氣', () => {
  const n = [40, 40, 12], a = new Uint16Array(40 * 40 * 12);
  for (let z = 0; z < 12; z++) if (z !== 6) for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) { const r = Math.hypot(x - 19.5, y - 19.5); a[(z * 40 + y) * 40 + x] = r < 6 && z > 2 ? 5 : r < 15 ? 2000 : 0; }
  const v = volume({ n, o: [0, 0, 100] }, a.buffer), c = new Set([5]);
  const s = v.shallow(2, 0, 1, 110, c, null), d = Math.hypot(...s.skin.map((q, i) => q - s.hit[i])); assert.ok(d > 16 && d < 21, String(d));
  assert.equal(v.nearest(2, c, 100, 100, 122, 2), 106);
  assert.equal(v.at([40, 40, 112]), null);
  const w = v.shallow(1, 0, 2, 40, c, null); assert.equal(w.skin[2], w.hit[2]); // 冠狀面：往兩側找到體表，不是往缺片
  const e = v.skinNear([40, 40, 110]); assert.ok(e.dist > 27 && e.dist < 33, String(e.dist));
});
test('神經支配：易混淆的肌肉不互相誤配', () => {
  const R = { 'Right coracobrachialis': 'C5–C7', 'Right brachialis': 'C5–C6（C7）', 'Right extensor digitorum longus': 'L5–S1', 'Right extensor digitorum': 'C7–C8', 'Right flexor digitorum brevis of foot': 'S1–S3', 'Long head of right biceps femoris': 'L5–S2', 'Long head of right biceps brachii': 'C5–C6', 'Right semispinalis capitis': 'C1–C6', 'Right infraspinatus muscle': 'C5–C6', 'Abductor digiti minimi of right foot': 'S2–S3', 'Abductor digiti minimi of right hand': 'C8–T1' };
  for (const [k, r] of Object.entries(R)) assert.equal(nerveOf(k)?.root, r, k);
});
test('MRI 重切：三個方向取到同一點', () => {
  const N = [5, 4, 3], V = new Uint8Array(60); for (let y = 0; y < 4; y++) for (let z = 0; z < 3; z++) for (let x = 0; x < 5; x++) V[y * 15 + z * 5 + x] = x + 10 * y + 50 * z;
  const m = { n: N, o: [100, 200, 300], s: [1, 2, 1] }, want = 3 + 20 + 50;
  const a = reslice(m, V, 2, 301), c = reslice(m, V, 1, 204), s = reslice(m, V, 0, 103);
  assert.equal(a.d[(2 * 5 + 3) * 4], want); assert.equal(c.d[(1 * 5 + 3) * 4], want); assert.equal(s.d[(1 * 4 + 2) * 4], want); assert.equal(reslice(m, V, 2, 290), null);
});
test('超音波模擬：骨表面最亮、後方是陰影', () => {
  const r = simulate({ rgb: (x, t) => t < 2 ? [0, 0, 80] : t < 8 ? [220, 190, 120] : [120, 40, 30], code: (x, t) => t > 25 ? 7 : t > 8 ? 5 : t > 2 ? 2000 : 0, isBone: k => k === 7, width: 20, depth: 50 });
  const row = t => { let s = 0; for (let x = 0; x < r.w; x++) s += r.px[(Math.round(t / r.step) * r.w + x) * 4]; return s / r.w; };
  assert.ok(row(25.6) > 1.5 * row(18), `${row(25.6)} ${row(18)}`); assert.ok(row(40) < .5 * row(18), `${row(40)} ${row(18)}`);
});
test('每個構造都有由淺到深的排序值，皮膚最淺', () => {
  const s = JSON.parse(readFileSync(new URL('data/manifest.json', import.meta.url))).structures, d = n => s.find(x => x.en === n).d;
  assert.ok(s.every(x => Number.isFinite(x.d))); assert.equal(d(s.find(x => x.system === 'skin').en), 0);
  assert.ok(d('Right gluteus maximus') < d('Right piriformis')); assert.ok(d('Lateral head of right gastrocnemius') < d('Right soleus'));
});
test('神經資料：左右成對、座標在人體範圍內、有走向說明', () => {
  const N = JSON.parse(readFileSync(new URL('data/nerves.json', import.meta.url))), side = k => N.filter(n => n.en.startsWith(k + ' ')).map(n => n.en.slice(k.length + 1)).sort();
  assert.deepEqual(side('Right'), side('Left')); assert.equal(side('Right').length, 29);
  for (const n of N) { assert.ok(n.course && n.r > 0 && Number.isFinite(n.d), n.en); for (const l of n.lines) { assert.ok(l.length >= 12 && l.length % 3 === 0, n.en); l.forEach((x, i) => assert.ok(Number.isFinite(x) && x > [-335, -250, -80][i % 3] && x < [370, 46, 1642][i % 3], `${n.en} ${x}`)); if (n.en.startsWith('Right ')) assert.ok(l.every((x, i) => i % 3 || x < 5), n.en); } }
});
import { gunzipSync } from 'node:zlib';
import { unpack } from './core.js';
import { mentioned, DIRECT } from './nerves.js';
test('壓縮模型：檔案、大小與範圍吻合', () => {
  const man = JSON.parse(readFileSync(new URL('data/manifest.json', import.meta.url))), z = readFileSync(new URL('data/' + man.bin, import.meta.url)); assert.equal(z.length, man.size);
  unpack(gunzipSync(z), man).forEach(({ pos, idx }, i) => { const s = man.structures[i], m = makeMesh({}, pos, idx); for (let k = 0; k < 3; k++) { near(m.min[k], s.min[k], .06); near(m.max[k], s.max[k], .06); } assert.ok(idx.every(j => j < s.vCount), s.en); });
});
test('神經從神經根連到起點；支配肌肉對應正確', () => {
  const N = JSON.parse(readFileSync(new URL('data/nerves.json', import.meta.url))), R = N.filter(n => n.en.startsWith('Right ')), key = n => n.en.slice(6);
  for (const n of N) if (n.up) { assert.ok(n.prox.length, n.en); const s = n.lines[0].slice(0, 3); assert.ok(Math.min(...n.prox.map(l => Math.hypot(...l.slice(-3).map((x, i) => x - s[i])))) < 1, n.en); assert.ok(N.some(m => m.en.endsWith(' ' + n.up))); }
  const names = R.flatMap(n => n.zh.slice(2).split('／').map(z => [z, key(n)])), of = en => [...mentioned(nerveOf(en).nerve, names)].sort().join();
  assert.equal(of('Right supinator'), 'deep branch of radial nerve'); assert.equal(of('Lateral head of right triceps brachii'), 'radial nerve'); assert.equal(of('Right pronator teres'), 'median nerve');
  assert.equal(of('Right adductor magnus'), 'obturator nerve,sciatic nerve'); assert.equal(of('Right deltoid'), 'axillary nerve'); assert.equal(of('Right gluteus maximus'), 'inferior gluteal nerve'); assert.equal(of('Right serratus anterior'), 'long thoracic nerve');
  assert.ok(DIRECT['brachial plexus'].test(nerveOf('Right subscapularis').nerve) && !DIRECT['brachial plexus'].test(nerveOf('Right internal oblique').nerve));
});
import { outsideDist, labSlice, labNear } from './compare.js';
test('清晰 MRI：檔案齊全、對應單調、體表距離正確', () => {
  const { scans: H, names: N } = JSON.parse(readFileSync(new URL('data/hd/hd.json', import.meta.url))), M = JSON.parse(readFileSync(new URL('data/manifest.json', import.meta.url))).structures; assert.equal(H.length, 26);
  assert.deepEqual([...new Set(H.map(m => m.name))].sort(), Object.keys(PHOTO_REGIONS).sort()); // 每個部位都有
  for (const m of H) {
    const b = readFileSync(new URL('data/hd/' + m.file, import.meta.url)), c = m.n[m.ax]; assert.equal(b.readUInt32LE(0), c); let t = 4 + 4 * c; for (let i = 0; i < c; i++) t += b.readUInt32LE(4 + 4 * i); assert.equal(t, b.length); assert.ok(['T1', 'T2'].includes(m.seq));
    assert.ok(m.z.length > 1 && m.z.every((q, i) => !i || (q[0] > m.z[i - 1][0] && q[1] > m.z[i - 1][1])), m.file); assert.ok(m.p.every((x, i) => x > -5 && x < m.n[i] * m.s[i] + 5), m.file);
    const l = gunzipSync(readFileSync(new URL('data/hd/' + m.lab, import.meta.url))), ids = new Set(l); assert.equal(l.length, m.ln[0] * m.ln[1] * m.ln[2]); ids.delete(0); assert.ok(ids.size >= 3, m.file); for (const i of ids) { assert.ok(m.ids.includes(i), `${m.file} ${i}`); assert.ok(N[i > 180 ? i - 180 : i]?.[0], `${m.file} ${i}`); }
  }
  for (const [i, [zh, , r, l]] of Object.entries(N)) { for (const k of r) assert.doesNotMatch(M[k].en, /\bleft\b/i, `${i} ${zh}`); for (const k of l) assert.doesNotMatch(M[k].en, /\bright\b/i, `${i} ${zh}`); }
  const lab = new Uint8Array(4 * 3 * 2); lab.fill(7, 12); const q = { n: [8, 6, 4], ln: [4, 3, 2] }; assert.equal(labSlice(lab, q, 2, 3).id[0], 7); assert.equal(labSlice(lab, q, 2, 1).id[0], 0); near(labNear(lab, q, 2, new Set([7]), 0), 2.5); assert.equal(labNear(lab, q, 2, new Set([9]), 0), null);
  const w = 60, h = 40, d = new Uint8ClampedArray(w * h * 4); for (let y = 10; y < 40; y++) for (let x = 5; x < 55; x++) d[(y * w + x) * 4] = x > 28 && x < 33 && y > 22 && y < 27 ? 0 : 90; // 內部黑洞不算體表
  const s = { w, h, d, px: .5, py: 1 }; near(outsideDist(s, 30, 19).d, 10); near(outsideDist(s, 10, 30).d, 3); assert.equal(outsideDist(s, 1, 1), null);
  const e = new Uint8ClampedArray(w * h * 4); for (let y = 3; y < 40; y++) for (let x = 20; x < 60; x++) e[(y * w + x) * 4] = 90; near(outsideDist({ w, h, d: e, px: 1, py: 1 }, 40, 8).d, 6); near(outsideDist({ w, h, d: e, px: 1, py: 1, cut: [1, 1] }, 40, 8).d, 21.1, .2); // 裁斷側的黑條不算體表
});
