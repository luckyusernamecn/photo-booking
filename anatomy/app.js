import * as THREE from './vendor/three.min.js';
import { PLANES, makeMesh, sliceMesh, probe, nearby, bodyLoop, unpack } from './core.js';
import { VIEWS, PHOTO_REGIONS as PR, snap, missing, toModelZ, findSkin, isTissue } from './photo.js';
import { gunzip, volume, outline } from './labels.js';
import { nerveOf, mentioned, DIRECT } from './nerves.js';
import { mriVolume, reslice, hdVolume, outsideDist, labSlice, labNear, simulate, smooth, EXAMPLES } from './compare.js';
import { phantom } from './phantom.js';
const { OrbitControls } = THREE;

const SYS = { // 由大到小的繪製順序；warn = 需要避開的結構
  skin: ['皮膚', '#d9b59a'], muscle: ['肌肉', '#a63e34'], organ: ['臟器', '#a8748a', 1], 
  bone: ['骨骼', '#eadfc3'], cartilage: ['軟骨、椎間盤', '#9cc9c0'], ligament: ['韌帶、肌腱', '#b7c98a'],
  vein: ['靜脈', '#4f7fe0', 1], artery: ['動脈', '#e0352f', 1], nerve: ['神經', '#ffd24a', 1],
};
const ORDER = Object.keys(SYS), $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

const text = (id, t) => { $(id).textContent = t; };

// 神經：路徑點 → 管狀模型
function tubes(lines, r) {
  const pos = [], idx = [];
  for (const l of lines) {
    const P = Array.from({ length: l.length / 3 }, (_, i) => new THREE.Vector3(l[i * 3], l[i * 3 + 1], l[i * 3 + 2])), g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), P.length * 2, r, 8), k = pos.length / 3;
    for (const x of g.attributes.position.array) pos.push(x); for (const i of g.index.array) idx.push((i % 9 === 8 ? i - 8 : i) + k); // 接縫合併，切面才會是封閉的輪廓
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
function nerveMeta(s) {
  const l = s.lines[0], m = Math.floor(l.length / 6) * 3, r = s.r + .1, all = s.lines.flat(), end = f => [0, 1, 2].map(k => f(...all.filter((_, i) => i % 3 === k)));
  return { ...s, name: s.zh, system: 'nerve', mid: l.slice(m, m + 3), min: end(Math.min).map(x => x - r), max: end(Math.max).map(x => x + r) };
}
// 先只讀清單（名稱與範圍），照片馬上能用；3D 幾何在背景載入，好了再顯示
const E = window.early, man = await E.man.catch(() => null), credit = man?.credit;
const meshes = man ? man.structures.map(s => ({ ...s, name: s.zh ?? s.en })).concat((await E.nv.catch(() => [])).map(nerveMeta)) : phantom();
let ready = !man;
async function fetchModel(tick) { // 下載過一次就留在瀏覽器裡（可用時），下次不必重抓
  const url = 'data/' + man.bin; let store = null;
  try { store = await caches.open('anatomy-model'); const hit = await store.match(url); if (hit) return await hit.arrayBuffer(); } catch {}
  const r = await fetch(url, { priority: 'low' }); if (!r.ok) throw r.status;
  const R = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await R.read(); if (done) break; parts.push(value); n += value.length; tick(Math.min(1, n / man.size)); }
  const b = new Blob(parts); try { for (const k of await store.keys()) await store.delete(k); await store.put(url, new Response(b)); } catch {} return b.arrayBuffer();
}
text('credit', credit ? `3D 模型：${credit}。真人切片：U.S. National Library of Medicine, Visible Human Project（經裁切、翻轉、對位、重組、壓縮）。同體 MRI：同一具大體，同上來源。清晰 MRI：髖到足為 zenodo.org/records/17591604（CC BY 4.0），腰椎為 SPIDER 資料集 zenodo.org/records/10159290（CC BY 4.0），其餘為 TotalSegmentator MRI 資料集 zenodo.org/records/14710732（CC BY-NC-SA 2.0，非商業）；經裁切、翻轉、調整亮度、去背景、壓縮。清晰 MRI 上的名稱：MuscleMap 模型（zenodo.org/records/21929873，MIT）自動辨識，加上資料集附的骨骼標註與手動標記，可能有誤。真人超音波範例：DeepACSA training images（Paul Ritsche，CC BY 4.0，裁切並加上範圍線）。` : '');
const LAB = credit ? await E.lab.catch(() => null) : null;
const MRI = credit ? await E.mri.catch(() => []) : [], { scans: HD = [], names: HN = {} } = credit ? await E.hd.catch(() => ({})) : {};
const skin = meshes.find(m => m.system === 'skin');
// 範圍由骨骼位置決定；lack = 模型在該區沒有、但施打時要注意的結構。
const byEn = n => meshes.filter(m => new RegExp(n, 'i').test(m.en ?? ''));
const REGIONS = [
  ['頸', '^(Atlas|Axis|Third cervical vertebra|Seventh cervical vertebra)$', [75, 85, 15], .45, '迷走神經、膈神經、肺尖、多裂肌'],
  ['腰', '^(First lumbar vertebra|Fifth lumbar vertebra|Sacrum)$', [130, 130, 15], .6, '神經後支、多裂肌、腰方肌、腹直肌、腹橫肌、小面關節囊、肺底'],
  ['肩', '^(Right scapula|Right clavicle)$', [75, 40, 45], .82, '肺、旋轉肌腱與滑囊、盂唇'],
  ['肘', '^(Right ulna|Right radius)$', [45, 45, 60], .97, '神經的肌支與皮支、副韌帶'],
  ['腕手', '^(Right capitate|Right distal phalanx of right middle finger|Distal phalanx of right middle finger|Distal phalanx of right thumb)$', [50, 50, 50], .9, '指神經、腕部韌帶'],
  ['髖', '^(Right hip bone)$', [90, 90, 90], .3, '陰部神經、股後皮神經、滑囊、盂唇、髖關節韌帶'],
  ['膝', '^(Right patella)$', [75, 140, 110], .5, '膝部皮神經、半月板、十字韌帶、副韌帶、髕腱'],
  ['小腿', '^(Right tibia)$', [70, 70, 10], .72, '神經的肌支'],
  ['足踝', '^(Right calcaneus|Right talus|Right first metatarsal bone)$', [45, 60, 40], .5, '跟骨神經分支、足底筋膜、踝部韌帶'],
].map(([name, re, pad, f, lack]) => {
  const b = byEn(re); if (!b.length) return null;
  const min = [0, 1, 2].map(i => Math.max(skin.min[i], Math.min(...b.map(m => m.min[i])) - pad[i]));
  const max = [0, 1, 2].map(i => Math.min(skin.max[i], Math.max(...b.map(m => m.max[i])) + pad[i]));
  return { name, min, max, f, lack };
}).filter(Boolean);
if (!REGIONS.length) REGIONS.push({ name: '假體', min: skin.min, max: skin.max, f: .5, lack: '' });

// ---- 狀態 ----
// p：目前位置（真人與模型各自的 mm 座標）；切換方向時三個切面都通過這一點。
const S = { photo: !!credit, plane: 'axial', p: [0, 0, 0], focus: 30, deep: 100, peel: 0, off: new Set(), o: null, d: null, sel: null, mod: 'photo', open: false, study: null, fade: .45 };
const pv = { x: 0, y: 0, k: 1, side: 1 }; // 畫面中心（mm）與縮放（螢幕 px/mm）
let L = null; // 目前部位的真人組織標籤
let V = REGIONS[0], c, size, res = null, cuts = [], img = null, px = null;
const ax = () => S.photo ? VIEWS[S.plane] : PLANES[S.plane];
const flip = () => !S.photo && PLANES[S.plane].vUp ? -1 : 1;

// ---- 3D ----
const box = $('v3'), renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.localClippingEnabled = true; box.append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, 1, 10000); cam.up.set(0, 0, 1);
scene.background = new THREE.Color('#1c2227');
const ctl = new OrbitControls(cam, renderer.domElement);
const lamp = new THREE.DirectionalLight(0xfff1e0, 2.6), rim = new THREE.DirectionalLight(0xbcd4ff, .7); lamp.position.set(-1.1, 1.3, .9); rim.position.set(1.5, -.6, .4); // 主光從左上方斜照，才看得出起伏
cam.add(lamp, lamp.target, rim, rim.target); lamp.target.position.set(0, 0, -1); rim.target.position.set(0, 0, -1);
scene.add(cam, new THREE.HemisphereLight(0xffffff, 0x4a3c38, 1.1));
const GLOSS = { muscle: [.5, 28], organ: [.8, 45], artery: [.7, 50], vein: [.7, 50], nerve: [.4, 30], skin: [.12, 12] };
const clip = new THREE.Plane(), clip2 = new THREE.Plane(); // clip2：只保留切面後方到部位邊界，遠處的身體不顯示
const objs = [];
function addObj(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); g.computeVertexNormals();
  const o = new THREE.Mesh(g, new THREE.MeshPhongMaterial({ color: SYS[m.system][1], specular: new THREE.Color().setScalar((GLOSS[m.system] ?? [.25])[0] * .35), shininess: (GLOSS[m.system] ?? [0, 20])[1], side: THREE.DoubleSide, transparent: m === skin, opacity: m === skin ? .18 : 1, depthWrite: m !== skin, polygonOffset: m === skin, polygonOffsetFactor: -2, polygonOffsetUnits: -400, forceSinglePass: true }));
  o.userData = m; o.visible = false; scene.add(o); objs.push(o); return o;
}
if (ready) meshes.forEach(addObj);
// 選取神經時，從神經根到這條神經起點的那一段（屬於神經叢或上游神經），用到才建立
function proxOf(m) { if (m.system === 'nerve' && m.prox?.length && !m.up3 && ready) { m.up3 = makeMesh({ of: m, en: m.en, name: m.name, system: 'nerve', d: m.d }, ...Object.values(tubes(m.prox, m.r + .25))); addObj(m.up3); } return m.up3; }
const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false }));
const beam = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false }));
const dotM = new THREE.Mesh(new THREE.SphereGeometry(3), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
beam.renderOrder = dotM.renderOrder = 9; beam.frustumCulled = false; beam.visible = dotM.visible = false; scene.add(quad, beam, dotM);
// 實心切面：把模型在切面上的輪廓填滿，畫成一張貼圖放在切面上
const capC = document.createElement('canvas'), capT = new THREE.CanvasTexture(capC); capT.colorSpace = THREE.SRGBColorSpace; capT.anisotropy = 4;
const bumpC = document.createElement('canvas'), bumpT = new THREE.CanvasTexture(bumpC); // 高低起伏：讓切面在燈光下有立體感
const cap = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshPhongMaterial({ map: capT, bumpMap: bumpT, bumpScale: 4, specular: 0x3a3030, shininess: 34, alphaTest: .5, side: THREE.DoubleSide })); cap.visible = false; scene.add(cap);
Object.assign(cap.material, { stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp }); const offCap = { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc }; // 淡影與透視不疊到剖面上
let caps = [], capAt = 0;
// 選取的構造：被實心構造擋住的部分也透出來（xray），並在切面切到的位置畫一圈（ring）
const xrays = new THREE.Group(), rings = new THREE.Group(); scene.add(xrays, rings);
const xrayM = new THREE.MeshPhongMaterial({ color: 0xa63e34, emissive: 0x8a6a00, transparent: true, opacity: .45, depthFunc: THREE.GreaterDepth, depthWrite: false, ...offCap }), ringM = new THREE.MeshBasicMaterial({ color: 0xfff3c4, depthTest: false, transparent: true });
const fronts = new THREE.Group(), back = new THREE.Plane(); scene.add(fronts);
const frontM = new THREE.MeshPhongMaterial({ color: 0xa63e34, emissive: 0x8a6a00, transparent: true, opacity: .3, clippingPlanes: [back], ...offCap }), frontB = new THREE.MeshPhongMaterial({ color: 0xeadfc3, transparent: true, opacity: .16, clippingPlanes: [back], ...offCap });
// ---- 由淺到深變透明：0 = 全部不透明；先皮膚，再依離皮膚的遠近逐一變透明 ----
let order = []; const FADE = .08, picked = m => !!S.sel?.meshes.includes(m.of ?? m);
function rankLayers() { order = meshes.filter(m => m !== skin && [0, 1, 2].every(i => m.max[i] > V.min[i] && m.min[i] < V.max[i])).map(m => m.d ?? 0).sort((a, b) => a - b); }
const startOf = m => m === skin ? 0 : .1 + (1 - .1 - FADE) * order.filter(d => d < (m.d ?? 0)).length / (order.length || 1);
const gone = m => Math.max(0, Math.min(1, (S.peel - startOf(m)) / FADE)); // 0 = 原樣，1 = 已變透明
const nerveSel = () => S.sel?.meshes[0]?.system === 'nerve';
const FLOOR = { nerve: 1, bone: .4, cartilage: .3, skin: .07 };
const beside = m => m.system === 'bone' && !picked(m) && !!S.sel?.meshes.some(s => [0, 1, 2].every(i => m.max[i] > s.min[i] - 12 && m.min[i] < s.max[i] + 12)); // 選取構造附近的骨骼：不剖開、半透明，看得出附著在哪裡
const alphaOf = m => { if (picked(m)) return 1; if (beside(m)) return FLOOR.bone; if (m.system === 'nerve') return nerveSel() ? .35 : 1; const a = m === skin && !$('clip').checked ? .18 : 1, f = Math.min(a, FLOOR[m.system] ?? .06); return a + (f - a) * gone(m); };
function look() { // 依滑桿與選取更新每個構造的顯示
  if (S.study) return studyLook();
  const on = $('clip').checked, shell = on && !S.off.has('skin') && S.peel === 0; // 皮膚不透明時內部看不到，只畫皮膚與選取的構造
  for (const o of objs) {
    const m = o.userData, k = o.material, sel = picked(m), by = beside(m), a = alphaOf(m), see = a < 1 || sel;
    k.emissive.setHex(sel ? 0x8a6a00 : 0); o.visible = m.of ? sel : (sel || !S.off.has(m.system)) && (!shell || m === skin || sel || by); o.renderOrder = sel ? 3 : 0;
    k.clippingPlanes = !on ? null : sel || by ? [clip] : shell || m === skin ? [clip] : [clip, clip2]; k.opacity = a; k.depthWrite = a > .3 && (a === 1 || m.system !== 'nerve'); if (k.transparent !== see) { k.transparent = see; k.needsUpdate = true; }
  }
  cap.renderOrder = 1;
}
function setPeel(p) { if (S.study) { S.fade = p; $('peel').value = p * 100; text('peelv', `${Math.round(p * 100)}%`); look(); return draw3(); } if (p < .02) p = 0; S.peel = p; $('peel').value = p * 100; text('peelv', `${Math.round(p * 100)}%`); look(); if (cap.visible) paintCap(); draw3(); }
function drawPicked() {
  xrays.clear(); fronts.clear(); for (const r of rings.children) r.geometry.dispose(); rings.clear(); if (!S.sel) return;
  for (const o of objs) if (picked(o.userData)) { const x = new THREE.Mesh(o.geometry, xrayM); x.renderOrder = 2; xrays.add(x); }
  const sys = S.sel.meshes[0]?.system ?? 'muscle'; for (const k of [xrayM, frontM]) k.color.set(SYS[sys][1]); xrayM.opacity = .45; xrayM.stencilFunc = sys === 'nerve' ? THREE.AlwaysStencilFunc : THREE.NotEqualStencilFunc; frontM.opacity = sys === 'nerve' ? .8 : .34; if (cap.visible) for (const o of objs) { const sel = picked(o.userData); if (!sel && !beside(o.userData)) continue; const x = new THREE.Mesh(o.geometry, sel ? frontM : frontB); x.renderOrder = sel ? 3 : 2; fronts.add(x); }
  const { n, u, v } = PLANES[S.plane]; if (cap.visible) for (const c of caps) if (picked(c.m)) for (const l of c.loops) if (l.closed && l.pts.length > 8) {
    const s = Math.ceil(l.pts.length / 90), P = l.pts.filter((_, i) => i % s === 0).map(q => new THREE.Vector3().setComponent(n, capAt).setComponent(u, q[0]).setComponent(v, q[1]));
    const r = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P, true), P.length * 2, size / 380, 5, true), ringM); r.renderOrder = 4; rings.add(r);
  }
}
const TEX = textures();
let frame = 0; const draw3 = () => { frame ||= requestAnimationFrame(() => { frame = 0; renderer.render(scene, cam); placeTag(); }); }; // 同一格內多次要求只畫一次
 ctl.addEventListener('change', draw3);
const path = (loops, f) => { const p = new Path2D(); for (const l of loops) { l.pts.forEach((q, i) => p[i ? 'lineTo' : 'moveTo'](...f(q))); if (l.closed) p.closePath(); } return p; };
// 組織質感（128×128 重複圖樣）：肌束、脂肪小葉、骨小樑。回傳 { 顏色, 高低 }
function textures() {
  const N = 128, T = {}; let q = 11; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
  const cells = (count, f) => { const P = Array.from({ length: count }, () => [rnd() * N, rnd() * N, rnd()]), out = new Float32Array(N * N * 2);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let a = 1e9, b = 1e9, t = 0; for (const p of P) { let dx = Math.abs(x - p[0]), dy = Math.abs(y - p[1]); dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy); const d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; t = p[2]; } else if (d < b) b = d; } [out[(y * N + x) * 2], out[(y * N + x) * 2 + 1]] = f(b - a, t); } return out; };
  const make = (a, c) => { const e = document.createElement('canvas'); e.width = e.height = N; const g = e.getContext('2d'), d = g.createImageData(N, N); for (let i = 0; i < N * N; i++) d.data.set(c(a[i * 2], a[i * 2 + 1]), i * 4); g.putImageData(d, 0, 0); return e; };
  const add = (k, count, f) => { const a = cells(count, f); T[k] = [make(a, v => v > 0 ? [255, 236, 214, v * 255] : [70, 22, 6, -v * 255]), make(a, (_, h) => [h * 255, h * 255, h * 255, 255])]; };
  add('muscle', 90, (e, t) => e < 1.5 ? [.26 * (1 - e / 1.7), .5] : [-.16 * t, .68 + .14 * Math.min(1, e / 7)]);
  add('fat', 70, (e, t) => e < 1.2 ? [-.07, .62] : [.12 * t, .68 + .06 * Math.min(1, e / 7)]);
  add('bone', 210, (e, t) => e < 1.7 ? [.25, .72] : [-.1 * (.4 + t * .6), .6]);
  return T;
}
// 模型切面的畫法，2D 與 3D 共用
function paint(g, cuts, f, lw, k, bump = false, alpha = () => 1) { // k = px/mm；bump = 畫高低圖
  const fill = (p, t, s) => { const q = g.createPattern(TEX[t][+bump], 'repeat'); q.setTransform(new DOMMatrix().scale(s * k / 8)); g.fillStyle = q; g.fill(p, 'evenodd'); };
  const kind = { muscle: ['muscle', .9], bone: ['bone', .5] };
  for (const { m, loops, body } of cuts) {
    g.globalAlpha = alpha(m);
    if (m === skin) { for (const l of body ?? loops) { const b = path([l], f); g.fillStyle = bump ? '#a8a8a8' : '#e6c98a'; g.fill(b); fill(b, 'fat', .8); } const b = path(body ?? loops, f); g.lineWidth = 2 * k; g.strokeStyle = bump ? '#d8d8d8' : '#c99a78'; g.stroke(b); continue; } // 底色代表脂肪等未建模組織
    const p = path(loops.filter(l => l.closed), f), t = kind[m.system], col = SYS[m.system][1];
    g.fillStyle = bump ? '#c8c8c8' : col; g.fill(p, 'evenodd'); if (t) fill(p, ...t);
    g.save(); g.clip(p, 'evenodd'); g.lineJoin = 'round'; // 邊緣往內漸變：切面微微鼓起、筋膜凹下
    for (const [w, a] of [[3.4, .16], [2, .24], [.9, .4]]) { g.lineWidth = w * k; g.strokeStyle = m.system === 'bone' && !bump ? `rgba(255,248,226,${a * 2})` : `rgba(${bump ? '0,0,0' : '40,8,4'},${a})`; g.stroke(p); }
    if ((m.system === 'artery' || m.system === 'vein')) { g.lineWidth = 1.2 * k; g.strokeStyle = bump ? '#fff' : col; g.fillStyle = bump ? '#222' : '#2a0808b0'; g.fill(p, 'evenodd'); g.stroke(p); } // 血管：管壁 + 管腔
    g.restore(); g.lineWidth = lw; g.strokeStyle = bump ? '#5a5a5a' : m.system === 'muscle' ? '#e9d3b4b0' : '#3a201890'; g.stroke(p);
  }
  g.globalAlpha = 1; if (!bump) for (const { m, loops } of cuts) if (m.system === 'nerve') for (const l of loops) if (l.closed) { // 神經很細：畫成亮黃色，至少 4 mm 寬才看得到
    const a = f([0, 1].map(i => l.pts.reduce((t, q) => t + q[i], 0) / l.pts.length)); g.fillStyle = '#ffe14a'; g.strokeStyle = '#2a1c00'; g.lineWidth = .7 * k; g.fill(path([l], f)); g.beginPath(); g.arc(...a, 2 * k, 0, 7); g.fill(); g.stroke(); }
  if (!bump) for (const { m, loops } of cuts) if (S.sel?.meshes.includes(m)) { const p = path(loops.filter(l => l.closed), f); g.fillStyle = '#ffd24a55'; g.fill(p, 'evenodd'); g.strokeStyle = '#000'; g.lineWidth = lw * 5; g.stroke(p); g.strokeStyle = '#ffd24a'; g.lineWidth = lw * 3; g.stroke(p); }
}
const cutAll = at => !ready ? [] : meshes.filter(m => m === skin || !S.off.has(m.system)).map(m => ({ m, loops: sliceMesh(m, S.plane, at).concat(m.up3 && picked(m) ? sliceMesh(m.up3, S.plane, at) : []) })).filter(x => x.loops.length).map(x => x.m === skin ? { ...x, body: x.loops.map(bodyLoop) } : x)
  .sort((a, b) => ORDER.indexOf(a.m.system) - ORDER.indexOf(b.m.system));
function paintCap() {
  const { u, v } = PLANES[S.plane], far = v === 2 ? 200 : 1e3, lo = [skin.min[u], Math.max(skin.min[v], V.min[v] - far)], hi = [skin.max[u], Math.min(skin.max[v], V.max[v] + far)];
  const w = hi[0] - lo[0], h = hi[1] - lo[1], k = Math.min(3.2, 2048 / Math.max(w, h));
  capC.width = Math.round(w * k); capC.height = Math.round(h * k); capT.dispose();
  paint(capC.getContext('2d'), caps, q => [(q[0] - lo[0]) * k, (hi[1] - q[1]) * k], 1.2, k); capT.needsUpdate = true;
  const j = k / 2; bumpC.width = Math.round(w * j); bumpC.height = Math.round(h * j); bumpT.dispose(); paint(bumpC.getContext('2d'), caps, q => [(q[0] - lo[0]) * j, (hi[1] - q[1]) * j], .8, j, true); bumpT.needsUpdate = true;
  cap.position.copy(quad.position).setComponent(u, (lo[0] + hi[0]) / 2).setComponent(v, (lo[1] + hi[1]) / 2); cap.quaternion.copy(quad.quaternion); cap.scale.set(w, h, 1);
}
// 選取後讓整條構造都在畫面裡；已經看得完整、又不是順著長軸看時就不動鏡頭
let glide = 0, moved = false; ctl.addEventListener('start', () => { cancelAnimationFrame(glide); });
const dots = m => !m.pos ? [] : m.dots ??= Array.from({ length: 80 }, (_, i) => { const k = Math.floor(i * m.pos.length / 240) * 3; return new THREE.Vector3(m.pos[k], m.pos[k + 1], m.pos[k + 2]); }); // 取樣點，算畫面範圍用
function moveTo(target, pos) {
  cancelAnimationFrame(glide); const a = ctl.target.clone(), b = cam.position.clone(), t0 = performance.now(), T = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 420;
  const step = () => { const t = Math.min(1, (performance.now() - t0) / T), e = t * t * (3 - 2 * t); ctl.target.lerpVectors(a, target, e); cam.position.lerpVectors(b, pos, e); ctl.update(); draw3(); if (t < 1) glide = requestAnimationFrame(step); }; step();
}
function frameSel() {
  const P = S.sel.meshes.flatMap(m => m.up3 ? [...dots(m), ...dots(m.up3)] : dots(m)); if (!P.length) return; const bb = new THREE.Box3().setFromPoints(P), o = bb.getCenter(new THREE.Vector3()), e = bb.getSize(new THREE.Vector3()), w = e.toArray(), i = w.indexOf(Math.max(...w)), view = cam.position.clone().sub(ctl.target).normalize();
  const end = Math.abs(view.getComponent(i)) > .72 && w[i] > 1.6 * [...w].sort((a, b) => a - b)[1]; cam.updateMatrixWorld(); const seen = P.every(p => { const q = p.clone().project(cam); return Math.abs(q.x) < .97 && Math.abs(q.y) < .97; });
  if (seen && !end) return;
  if (end) { const out = [0, 1, 2].map(k => k === i ? 0 : o.getComponent(k) - c[k]), l = Math.hypot(...out); view.set(...(l > 8 ? out.map(x => x / l) : [-.3, -.95, 0])).setComponent(i, i === 2 ? -1 : .3).normalize(); } // 改從離它最近的那一側看，略帶角度仍看得到切面
  const t = Math.tan(cam.fov * Math.PI / 360) * Math.min(1, cam.aspect); moved = true; moveTo(o, o.clone().addScaledVector(view, Math.max(e.length() / 2, 70) * 1.15 / t));
}
// 剖開時把鏡頭轉到正對切面，方向與真人切片一致
function face() {
  cancelAnimationFrame(glide); moved = false;
  if (!$('clip').checked) return;
  const { u, v } = PLANES[S.plane], d = new THREE.Vector3(...{ axial: [-.12, -.55, -1], coronal: [-.22, -1, .16], sagittal: [1, -.22, .16] }[S.plane]).normalize(), t = Math.tan(cam.fov * Math.PI / 360);
  const far = Math.max((V.max[v] - V.min[v]) / 2 / t, (V.max[u] - V.min[u]) / 2 / t / cam.aspect) * 1.1, o = new THREE.Vector3(...c).setComponent(PLANES[S.plane].n, capAt);
  ctl.target.copy(o); cam.position.copy(o).addScaledVector(d, far); ctl.update();
}
// 真人位置 → 模型位置：上下用骨骼標記，前後左右用該肢段外輪廓的比例。只是概略。
function modelPos() {
  if (!S.photo) return S.p;
  if (L?.toModel) { const q = [...PR[V.name].p]; q[ax().n] = S.p[ax().n]; return L.toModel(q); } // 同一具大體的 CT 骨骼對位
  if (!ready) return [c[0], c[1], toModelZ(S.p[2], V.name)];
  const { box: b, p } = PR[V.name], z = toModelZ(S.p[2], V.name);
  const off = l => Math.max(l[0] - c[0], c[0] - l[1], 0) + Math.max(l[2] - c[1], c[1] - l[3], 0);
  const m = sliceMesh(skin, 'axial', toModelZ(p[2], V.name)).filter(l => l.pts.length > 20)
    .map(l => { const x = l.pts.map(q => q[0]), y = l.pts.map(q => q[1]); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; })
    .sort((a, b) => off(a) - off(b) || (b[1] - b[0]) - (a[1] - a[0]))[0];
  const lin = (v, a, b, p, q) => p + (v - a) / (b - a) * (q - p);
  return [lin(S.p[0], b[0], b[1], m[0], m[1]), lin(S.p[1], b[2], b[3], m[2], m[3]), z];
}
function sync3() {
  if (S.study) return;
  const { n, u, v } = PLANES[S.plane], p = [...c]; p[n] = modelPos()[n]; quad.position.set(...p);
  const x = new THREE.Vector3().setComponent(u, 1), y = new THREE.Vector3().setComponent(v, 1);
  quad.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  quad.scale.set(V.max[u] - V.min[u], V.max[v] - V.min[v], 1);
  const s = n === 0 ? -1 : 1, on = $('clip').checked; // 水平面移除下方、冠狀面移除前方、矢狀面移除左側
  clip.normal.set(0, 0, 0).setComponent(n, s); clip.constant = -s * p[n]; capAt = p[n];
  back.copy(clip).negate(); clip2.normal.copy(clip.normal).negate(); clip2.constant = s * (s > 0 ? V.max[n] : V.min[n]) + 160; // 多留 16 cm，看得到身體的延伸
  look(); quad.visible = !on && ready; cap.visible = on && ready; if (on) { caps = S.photo ? cutAll(p[n]) : cuts.length ? cuts : cutAll(p[n]); paintCap(); }
  drawPicked(); pin();
  draw3();
}

// ---- 切面影像 ----
const packs = new Map(); // 切片包（壓縮狀態）留最近 10 包；解壓後的影像永遠只有目前這一張，避免手機記憶體不足而重新載入
function pack(view, k) {
  const id = `${VIEWS[view].key}_${k}`; let s = packs.get(id); packs.delete(id);
  s ??= fetch(`data/vh/${id}.bin`).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); });
  packs.set(id, s); s.catch(() => packs.delete(id)); while (packs.size > 10) packs.delete(packs.keys().next().value); return s;
}
async function decode(view, i) {
  const { per } = VIEWS[view], b = await pack(view, Math.floor(i / per)), h = new DataView(b), n = h.getUint32(0, true); let at = 4 + 4 * n;
  for (let j = 0; j < i % per; j++) at += h.getUint32(4 + 4 * j, true);
  return createImageBitmap(new Blob([new Uint8Array(b, at, h.getUint32(4 + 4 * (i % per), true))], { type: 'image/webp' }));
}
let busy = false, again = false; // 拖曳滑桿時一次只解一張，解完再處理最新位置
async function loadSlice() {
  px = null;
  if (!S.photo) {
    img?.close(); img = null; cuts = cutAll(S.p[PLANES[S.plane].n]); return draw2();
  }
  if (busy) { again = true; return; } busy = true;
  const view = S.plane, a = VIEWS[view], at = S.p[a.n], i = Math.round((at - a.first) / a.step), slow = setTimeout(() => text('tip', '載入切片中…'), 150);
  const mine = () => S.photo && S.plane === view && S.p[a.n] === at; // 等待期間可能已換到別張
  try {
    const t = await decode(view, i); if (!mine()) t.close(); else { img?.close(); img = t; px = null; await loadMri(); await loadHd(); if (!mine()) return; text('tip', view === 'axial' && missing(at) ? '官方原始資料缺這一段（12 mm）' : ''); showSel(); if (S.mod === 'us' && !S.o) place(); hint(); draw2(); draw3(); }
  } catch { if (mine()) text('tip', '切片載入失敗，請再移動一次。'); } finally { clearTimeout(slow); busy = false; if (again) { again = false; loadSlice(); } }
}
const pixel = (x, y) => { // 輸入 mm
  const a = VIEWS[S.plane]; x = Math.round(x / a.px); y = Math.round((y - a.v0) / a.px);
  if (!px || x < 0 || y < 0 || x >= a.w || y >= a.h) return [0, 0, 0]; const i = (y * a.w + x) * 4; return px.data.slice(i, i + 3);
};
function readPixels() {
  if (px || !img) return; const t = new OffscreenCanvas(img.width, img.height).getContext('2d');
  t.drawImage(img, 0, 0); px = t.getImageData(0, 0, img.width, img.height);
}

// ---- MRI ----
const vols = new Map(); let mri = null; // mri：目前切面的 MRI 畫布與 mm 範圍
const hasMri = () => MRI.find(m => m.name === V.name);
async function loadMri() {
  mri = null; const m = hasMri(), t = S.mod; if (!S.photo || !m || (t !== 't1' && t !== 't2')) return; const id = `${m.id}_${t}`, { n } = ax(), at = S.p[n];
  if (!vols.has(id)) { text('tip', '載入 MRI 中…'); if (vols.size > 1) vols.delete(vols.keys().next().value); vols.set(id, fetch(`data/mri/${id}.webp`).then(r => { if (!r.ok) throw r.status; return r.blob(); }).then(b => mriVolume(m, b))); }
  try { const v = await vols.get(id), s = v.slice(n, at); if (S.p[ax().n] !== at || S.mod !== t || hasMri() !== m) return; if (!s) return; const c = document.createElement('canvas'); c.width = s.w; c.height = s.h; c.getContext('2d').putImageData(new ImageData(s.d, s.w, s.h), 0, 0); mri = { ...s, c }; }
  catch { vols.delete(id); }
}
// ---- 清晰 MRI：另一位真人的高解析掃描；用骨骼標記概略對到目前的切面位置 ----
let hd = null, hdPt = null, refit = true; const hdVols = new Map(), hdAll = () => HD.filter(m => m.name === V.name && (!m.planes || m.planes.includes(S.plane))), hdDef = () => { const a = hdAll(); return a.find(m => m.seq === S.seq) ?? a[0]; };
const lerp = (T, x) => { let i = T.findIndex(q => q[0] >= x); i = i < 0 ? T.length - 1 : Math.max(1, i); const [a, p] = T[i - 1], [b, q] = T[i]; return p + (x - a) / (b - a) * (q - p); };
const hdOff = (m, i) => { const R = PR[V.name]; if (i < 2) return R.p[i] - m.p[i]; const z = (R.z[0] + R.z[1]) / 2; return z - lerp(m.z, z); }; // 掃描座標 + 位移 = 畫面座標
const unlerp = (T, y) => lerp(T.map(([a, b]) => [b, a]), y);
const getHd = (m, now) => { // 影像＋名稱標籤；手機記憶體有限，只留最近兩份
  if (!hdVols.has(m.file)) {
    if (hdVols.size > 1) hdVols.delete(hdVols.keys().next().value); const get = f => fetch('data/hd/' + f).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); }); text('tip', '載入清晰 MRI 中…');
    hdVols.set(m.file, Promise.all([get(m.file).then(b => hdVolume(m, b, f => now() && text('tip', `載入清晰 MRI ${Math.round(f * 100)}%`))), m.lab ? get(m.lab).then(gunzip).then(b => new Uint8Array(b)).catch(() => null) : null]));
  }
  return hdVols.get(m.file);
};
const hdIds = m => S.sel?.hid ? new Set([S.sel.hid]) : new Set((m?.ids ?? []).filter(i => S.sel?.meshes.some(x => hdMesh(i).includes(meshes.indexOf(x))))), hdMesh = i => HN[i > 180 ? i - 180 : i]?.[i > 180 ? 3 : 2] ?? [];
function hdInfo(i) { // 名稱標籤 → 說明；左右都拍到的部位（頸、腰）才標左右
  if (!i) return { zh: '皮下脂肪、筋膜或未標示組織', meshes: [], codes: new Set() };
  const e = HN[i > 180 ? i - 180 : i], q = hdMesh(i).map(k => infoOfMesh(meshes[k])), one = q.length === 1, both = hdDef()?.ids.some(k => k > 180) && i !== 24 && (i < 130 || i > 180);
  return { zh: (both ? (i > 180 ? '左 ' : '右 ') : '') + e[0], en: one ? q[0].en : e[1], sys: q[0]?.sys ?? '', codes: new Set(q.flatMap(x => [...x.codes])), meshes: q.flatMap(x => x.meshes), hid: i };
}
async function loadHd() {
  hd = null; seqUi(); const m = hdDef(); if (S.mod !== 'hd' || !m) return; const { n, u, v } = ax(), at = S.p[n], plane = S.plane, now = () => S.mod === 'hd' && hdDef() === m;
  try {
    const [vol, lab] = await getHd(m, now); if (!now() || S.plane !== plane || S.p[n] !== at) return; const pos = n === 2 ? lerp(m.z, at) : at - hdOff(m, n); let f = pos / m.s[n];
    if (S.seek && lab) { // 選了構造、但這張沒有切到：跳到最近一張有的
      S.seek = false; const ids = hdIds(m); if (ids.size) { const q = labNear(lab, m, n, ids, f), r = $('pos'); if (q !== null && Math.abs(q - f) > .5) { const x = snap(S.plane, n === 2 ? unlerp(m.z, q * m.s[2]) : q * m.s[n] + hdOff(m, n)), y = Math.max(+r.min, Math.min(+r.max, x)); if (y !== at) { r.value = y; go(y); return; } } }
    }
    if (m.s[n] > 1.5) { f = Math.round(f); if (f === -1) f = 0; if (f === m.n[n]) f--; } // 厚切片不混合相鄰兩張，保持清楚
    const s = reslice({ ...m, o: [0, 0, 0] }, vol, n, f * m.s[n]); if (!s) return;
    const c = document.createElement('canvas'); c.width = s.w; c.height = s.h; c.getContext('2d').putImageData(new ImageData(s.d, s.w, s.h), 0, 0); hd = { ...s, c, a: s.a + hdOff(m, u), b: s.b + hdOff(m, v), px: m.s[u], py: m.s[v], cut: v === 2 ? [m.name !== '肩', m.name !== '足踝'] : [0, 0], lab: lab && labSlice(lab, m, n, f) }; if (refit) { refit = false; fitHd(); }
  } catch { hdVols.delete(m.file); if (now()) text('tip', '清晰 MRI 載入失敗，請再點一次。'); }
}
function seqUi() { // T1／T2 切換與名稱開關；只有一種時也標明是哪一種
  const on = S.photo && S.mod === 'hd', a = on ? hdAll() : [], q = $('seq'); q.hidden = !a.length; if (!a.length) return; const m = hdDef();
  q.replaceChildren(...['T1', 'T2'].filter(t => a.some(x => x.seq === t)).map(t => { const b = el('button', { textContent: t, onclick: async () => { if (hdDef().seq === t) return; S.seq = t; hdPt = null; refit = true; await loadHd(); hint(); draw2(); } }); b.setAttribute('aria-pressed', t === m.seq); return b; }), (() => { const b = el('button', { textContent: '名稱', onclick: () => { S.names = !S.names; seqUi(); hint(); draw2(); } }); b.setAttribute('aria-pressed', !!S.names); return b; })());
}
function fitHd() { // 取景貼齊這張切面上的身體，不留大片黑邊
  const W = cv.clientWidth, H = cv.clientHeight; if (!hd) { refit = true; return; } if (!W) return; let a = hd.w, b = -1, c = hd.h, d = -1; for (let y = 0; y < hd.h; y += 2) for (let x = 0; x < hd.w; x += 2) if (hd.d[(y * hd.w + x) * 4] > 20) { if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; } if (b < 0) return;
  Object.assign(pv, { x: hd.a + (a + b) / 2 * hd.px, y: hd.b + (c + d) / 2 * hd.py, k: Math.min(W / ((b - a) * hd.px), H / ((d - c) * hd.py)) * .97 });
}
const labAt = (x, y) => { const l = hd?.lab; if (!l) return 0; const a = Math.floor((x - hd.a) / hd.W * l.w), b = Math.floor((y - hd.b) / hd.H * l.h); return a < 0 || b < 0 || a >= l.w || b >= l.h ? 0 : l.id[b * l.w + a]; };
function tapHd(w, done = true) { // 點：名稱＋深度；拖：只更新數字，放開才同步 3D
  if (!hd || !w) return; const { u, v } = ax(), x = w[u], y = w[v], m = hdDef(), r = m.skin === false ? (labAt(x, y) ? { d: 0 } : null) : outsideDist(hd, (x - hd.a) / hd.px, (y - hd.b) / hd.py); if (!r) { hdPt = null; if (done && S.sel) select(null); return draw2(); }
  let id = labAt(x, y); if (!id && done) for (const d of NEAR) if (id = labAt(x + d[0] / pv.k, y + d[1] / pv.k)) break;
  if (m.skin === false) { hdPt = { p: [x, y], id }; text('tip', '這份沒有拍到皮膚，不能量深度'); if (done) select(hdInfo(id), { hd: true }); return draw2(); }
  const s = [hd.a + r.x * hd.px, hd.b + r.y * hd.py]; hdPt = { p: [x, y], s, d: r.d, id }; let a = r.d, b = r.d;
  if (id && r.d > 0) { const at = t => labAt(s[0] + (x - s[0]) * t / r.d, s[1] + (y - s[1]) * t / r.d) === id, run = (dir, end) => { let e = r.d, gap = 0; for (let t = r.d; dir > 0 ? t < end : t > end; t += dir * .5) if (at(t)) { e = t; gap = 0; } else if ((gap += .5) > 3) break; return e; }; a = run(-1, 0); b = run(1, 200); hdPt.r = b - a > 1.5 ? [a, b] : null; } // 沿同一條線，這個構造從幾 mm 到幾 mm
  text('tip', ''); if (done) { select(hdInfo(id), { hd: true }); if (S.sel) { S.sel.depth = hdPt.r ? `${a.toFixed(0)}–${b.toFixed(0)} mm` : `約 ${r.d.toFixed(0)} mm`; tag(); } } draw2();
}
const TINT = i => `hsl(${(i * 67) % 360} 75% 60%)`;
function hdMask(ids, rgb) { // 標籤 → 平滑外框＋底色
  const { id, w, h } = hd.lab, f = 2, W = w * f, H = h * f, big = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) big[y * W + x] = +ids.has(id[(y >> 1) * w + (x >> 1)]); if (!big.includes(1)) return null;
  const m = smooth(big, W, H, 2), c = document.createElement('canvas'), q = c.getContext('2d'); c.width = W; c.height = H; const d = q.createImageData(W, H); m.forEach((x, i) => { if (x) d.data.set([...rgb, 255], i * 4); }); q.putImageData(d, 0, 0); return { segs: outline(m, W, H), c, W, H };
}
function drawMask(m, k, line, fill) {
  const f = q => toS([hd.a + (q[0] + .5) / m.W * hd.W, hd.b + (q[1] + .5) / m.H * hd.H]), p = new Path2D(); for (const [a, b] of m.segs) { p.moveTo(...f(a)); p.lineTo(...f(b)); }
  if (fill) { g.globalAlpha = fill; g.drawImage(m.c, ...toS([hd.a, hd.b]), hd.W * k, hd.H * k); g.globalAlpha = 1; } g.lineWidth = 1.8; g.strokeStyle = line; g.stroke(p);
}
function drawNames(k) { // 名稱總覽：每個構造一個顏色外框，名稱寫在最大那塊的中間，擠不下就不寫
  const { id, w, h } = hd.lab; if (!hd.all) { const t = new Map(); for (let i = 0; i < id.length; i++) if (id[i]) { const e = t.get(id[i]) ?? { n: 0, x: 0, y: 0 }; e.n++; e.x += i % w; e.y += Math.floor(i / w); t.set(id[i], e); }
    hd.all = [...t].filter(([, e]) => e.n > 12).map(([i, e]) => { const X = e.x / e.n, Y = e.y / e.n; let best = 1e9, at = 0; for (let j = 0; j < id.length; j++) if (id[j] === i) { const d = (j % w - X) ** 2 + (Math.floor(j / w) - Y) ** 2; if (d < best) { best = d; at = j; } } return { i, n: e.n, at: [(at % w + .5) / w, (Math.floor(at / w) + .5) / h], m: hdMask(new Set([i]), [0, 0, 0]) }; }).sort((a, b) => b.n - a.n); }
  for (const e of hd.all) if (e.m) drawMask(e.m, k, TINT(e.i)); const used = []; g.font = '600 12px system-ui'; g.textAlign = 'center';
  for (const e of hd.all) { const t = HN[e.i > 180 ? e.i - 180 : e.i][0].replace(/（.*?）/g, ''), [x, y] = toS([hd.a + e.at[0] * hd.W, hd.b + e.at[1] * hd.H]), l = g.measureText(t).width / 2 + 2, b = [x - l, y - 8, x + l, y + 8]; if (used.some(q => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1])) continue; used.push(b); g.lineWidth = 3.5; g.strokeStyle = '#000'; g.strokeText(t, x, y + 4); g.fillStyle = '#fff'; g.fillText(t, x, y + 4); }
}
function drawHd(W, H) {
  const k = pv.k, m = hdDef(); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.font = '14px system-ui';
  if (!hd) { g.fillStyle = '#a3b0ba'; return void g.fillText(!m ? (HD.some(q => q.name === V.name) ? '這個方向沒有清晰 MRI，請換方向' : '這個部位還沒有清晰 MRI') : /載入/.test($('tip').textContent) ? '載入中…' : '超出這份掃描的範圍', W / 2, H / 2); }
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(hd.c, ...toS([hd.a, hd.b]), hd.W * k, hd.H * k);
  if (hd.lab) { if (S.names) drawNames(k); const ids = S.sel ? hdIds(m) : new Set(), key = [...ids].join(); if (hd.key !== key) { hd.key = key; hd.m = ids.size ? hdMask(ids, [255, 210, 74]) : null; } if (hd.m) drawMask(hd.m, k, '#ffd24a', .22); }
  if (hdPt) { const a = toS(hdPt.p), b = toS(hdPt.s ?? hdPt.p); for (const [c, l] of [['#000', 4], ['#ffd24a', 2]]) { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.beginPath(); g.arc(...a, 6, 0, 7); g.stroke(); }
    const T = hdPt.s ? [`離體表 ${hdPt.d.toFixed(0)} mm`] : []; if (hdPt.id) T.unshift(HN[hdPt.id > 180 ? hdPt.id - 180 : hdPt.id][0].replace(/（.*?）/g, '')); g.font = '600 16px system-ui'; const l = Math.max(...T.map(t => g.measureText(t).width)) / 2 + 6, x = Math.max(l, Math.min(W - l, a[0])), low = a[1] > b[1] ? a[1] + 30 + 20 * (T.length - 1) < H - 4 : a[1] < 24 + 20 * T.length; g.lineWidth = 5; g.strokeStyle = '#000'; g.fillStyle = '#ffd24a';
    T.forEach((t, i) => { const y = low ? a[1] + 30 + 20 * i : a[1] - 18 - 20 * (T.length - 1 - i); g.strokeText(t, x, y); g.fillText(t, x, y); }); }
}
const MODS = [['photo', '照片'], ['hd', '清晰 MRI'], ['t1', '同體 T1'], ['t2', '同體 T2'], ['us', '超音波']];
async function setMod(m) {
  S.mod = m; document.body.classList.toggle('hd', m === 'hd'); for (const b of $('mods').children) b.setAttribute('aria-pressed', b.dataset.m === m); if (!S.photo) return;
  const was = view0; view0 = m === 'hd'; if (view0 !== was) { if (view0) { $('dock').hidden = true; refit = true; } else fitView(); } text('tip', ''); if (m === 'us' && !S.o) place(); await loadMri(); await loadHd(); if (S.sel) { S.sel.depth = S.sel.near = ''; showSel(); } hint(); draw2();
}
let view0 = false; // 目前是否為清晰 MRI 的取景
function hint() { if (S.mod[0] === 't') text('tip', ''); if (S.mod === 'hd' && hd) { const m = hdDef(); text('tip', hdPt || S.names ? '' : `${m.seq === 'T1' ? 'T1：脂肪亮、水暗' : m.fs ? 'T2 類（壓脂）：水亮、脂肪暗' : 'T2 類：水最亮'}・點一下看名稱${m.note ? `。${m.note}` : ''}`); } }
// ---- 超音波：左邊照片、右邊模擬，同一探頭位置、同一比例 ----
const PW = 46; let us = null; // us：畫面配置，供點選換算
function place() { // 還沒放探頭時，放在離目前位置最近的體表
  if (!L || !img) return; const { n, u, v } = ax(), at = [...PR[V.name].p]; at[n] = S.p[n]; const e = L.skinNear(at), hit = L.at(at) ? at : null, r = hit && L.shallow(n, u, v, S.p[n], new Set([L.at(at)]), at) || (e && { skin: e.p.map((x, i) => i === n ? S.p[n] : x), hit: at }); if (!r) return;
  const d = r.hit.map((x, i) => x - r.skin[i]), l = Math.hypot(...d) || 1; S.o = r.hit; S.d = d.map(x => x / l); measure();
}
const isBone = k => k === 1212 || k === 1216 || k === 2002 || (k > 0 && k < 1200 && meshes[k - 1].system === 'bone');
function drawUs(W, H) {
  us = null; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); if (!res) { g.fillStyle = '#a3b0ba'; g.font = '14px system-ui'; g.textAlign = 'center'; return g.fillText(img ? '點一個組織，或在「照片」上拖曳放探頭' : '載入中…', W / 2, H / 2); }
  readPixels(); const { u, v, px: mm, v0 } = ax(), D = Math.min(90, Math.max(50, S.focus + 25)), lead = 3, s = res.surface, d = res.dir, side = d[v] > 0 || (d[v] === 0 && d[u] < 0) ? [d[v], -d[u]] : [-d[v], d[u]]; // 橫向軸固定朝畫面右方
  const at = (x, t) => { const p = [...s]; p[u] += side[0] * x + d[u] * (t - lead); p[v] += side[1] * x + d[v] * (t - lead); return p; };
  const top = 24, gap = 34, k = Math.min((W - gap - 12) / 2 / PW, (H - top - 22) / (D + lead)), w = PW * k, h = (D + lead) * k, x1 = (W - gap) / 2 - w, x2 = (W + gap) / 2;
  const key = [S.plane, ...s, ...d, D, !!L].join(), sim = drawUs.key === key ? drawUs.sim : simulate({ rgb: (x, t) => { const p = at(x, t); return pixel(p[u], p[v]); }, code: (x, t) => L?.at(at(x, t)) ?? null, isBone, width: PW, depth: D + lead }); drawUs.key = key; drawUs.sim = sim;
  const c = document.createElement('canvas'); c.width = sim.w; c.height = sim.h; const q = c.getContext('2d'); q.putImageData(new ImageData(sim.px, sim.w, sim.h), 0, 0); g.drawImage(c, x2, top, w, h);
  g.save(); g.beginPath(); g.rect(x1, top, w, h); g.clip(); g.translate(x1 + w / 2, top + lead * k); g.transform(side[0] * k, d[u] * k, side[1] * k, d[v] * k, 0, 0); g.translate(-s[u], -s[v]); g.drawImage(img, 0, v0, img.width * mm, img.height * mm); g.restore();
  if (S.sel?.codes.size) { // 選到的組織：兩邊都畫外框
    const m = smooth(Uint8Array.from(sim.id, k => +S.sel.codes.has(k)), sim.w, sim.h, 5), p = new Path2D(), z = sim.step * k; for (const [a, b] of outline(m, sim.w, sim.h)) { p.moveTo((a[0] + .5) * z, (a[1] + .5) * z); p.lineTo((b[0] + .5) * z, (b[1] + .5) * z); }
    for (const x of [x1, x2]) { g.save(); g.translate(x, top); g.lineWidth = 1.6; g.strokeStyle = '#ffd24a'; g.stroke(p); g.restore(); }
  }
  g.font = '12px system-ui'; g.textAlign = 'center'; g.fillStyle = '#e8ecef'; g.fillText('照片', x1 + w / 2, 16); g.fillText('超音波（電腦模擬）', x2 + w / 2, 16);
  for (let t = 0; t <= D; t += 10) { const y = top + (t + lead) * k; g.fillStyle = '#a3b0ba'; if (y < top + h) { g.fillRect(x1 + w + 2, y, 5, 1); g.fillRect(x2 - 7, y, 5, 1); if (t % 20 === 0) g.fillText(t, W / 2, y + 4); } }
  const y = top + (S.focus + lead) * k; g.fillStyle = '#ffd24a'; for (const x of [x1, x2]) { g.fillRect(x, y, 8, 2); g.fillRect(x + w - 8, y, 8, 2); }
  us = { at: (X, Y) => { const x0 = X >= x2 ? x2 : x1, x = (X - x0) / k - PW / 2, t = (Y - top) / k; return Math.abs(x) <= PW / 2 && t >= 0 && t <= D + lead ? at(x, t) : null; }, side, k };
}

const cv = $('cv'), g = cv.getContext('2d');
const toS = q => [(q[0] - pv.x) * pv.k + cv.clientWidth / 2, flip() * (q[1] - pv.y) * pv.k + cv.clientHeight / 2];
const toW = (x, y) => [(x - cv.clientWidth / 2) / pv.k + pv.x, flip() * (y - cv.clientHeight / 2) / pv.k + pv.y];
function draw2() {
  const r = devicePixelRatio, W = cv.clientWidth, H = cv.clientHeight, k = pv.k, { u, v } = ax();
  cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0);
  if (S.photo && S.mod === 'us') return drawUs(W, H);
  const isHd = S.photo && S.mod === 'hd'; if (isHd) { drawHd(W, H); if (!hd) return; }
  if (isHd) {} else if (S.photo) {
    const a = VIEWS[S.plane]; if (S.mod !== 'photo') { if (!mri) { g.fillStyle = '#a3b0ba'; g.font = '14px system-ui'; g.textAlign = 'center'; return g.fillText(!hasMri() ? 'MRI 沒有完整掃到這個部位' : img ? '此切面沒有 MRI' : '載入中…', W / 2, H / 2); } if (mri) { g.imageSmoothingQuality = 'high'; g.drawImage(mri.c, ...toS([mri.a, mri.b]), mri.W * k, mri.H * k); } } else if (img) g.drawImage(img, ...toS([0, a.v0]), a.w * a.px * k, a.h * a.px * k);
    if (v === 2 && S.mod === 'photo') { const y = toS([0, 2430])[1]; if (12 * k > 14) { g.fillStyle = '#a3b0ba'; g.font = '12px system-ui'; g.textAlign = 'center'; g.fillText('官方原始資料缺 12 mm', W / 2, y + 4); } }
    if (mark) { // 選到的組織：半透明底 + 外框
      const f = q => toS([mark.o[0] + q[0] * mark.step, mark.o[1] + q[1] * mark.step]), p = new Path2D(); for (const [q, w] of mark.segs) { p.moveTo(...f(q)); p.lineTo(...f(w)); }
      const z = mark.step * k; g.globalAlpha = .28; g.drawImage(mark.fill, ...f([-.5, -.5]), mark.fill.width * z, mark.fill.height * z); g.globalAlpha = 1;
      g.lineCap = 'round'; g.lineWidth = 4; g.strokeStyle = '#000'; g.stroke(p); g.lineWidth = 2; g.strokeStyle = '#ffd24a'; g.stroke(p); g.lineCap = 'butt';
    }
  } else paint(g, cuts, toS, .7, k);
  g.fillStyle = '#fff'; g.strokeStyle = '#000a'; g.lineWidth = 3; g.font = '14px system-ui'; g.textAlign = 'center';
  const label = (t, x, y) => { g.strokeText(t, x, y); g.fillText(t, x, y); };
  const L = { axial: ['右', '左', '前', '後'], coronal: ['右', '左', '頭', '腳'], sagittal: ['前', '後', '頭', '腳'] }[S.plane];
  label(L[0], 14, H / 2); label(L[1], W - 14, H / 2); label(L[2], W / 2, 20); label(L[3], W / 2, H - 10);
  const bar = 50 * k > W / 3 ? 10 : 50; g.fillRect(W - 14 - bar * k, H - 14, bar * k, 2); label(`${bar} mm`, W - 14 - bar * k / 2, H - 20);
  if (res && !isHd) {
    const at = t => toS([res.surface[u] + res.dir[u] * t, res.surface[v] + res.dir[v] * t]);
    g.lineWidth = 2; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(...at(-15)); g.lineTo(...at(S.deep)); g.stroke();
    const flat = Math.abs(res.dir[u]) > Math.abs(res.dir[v]); // 橫向時數字放在線下方
    g.textAlign = flat ? 'center' : 'left'; g.font = '12px system-ui'; g.strokeStyle = '#000a'; g.lineWidth = 3;
    for (let t = 0; t <= S.deep; t += 10) { const [x, y] = at(t); g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); if (t % 20 === 0 && 20 * k > 22) flat ? label(t, x, y + 18) : label(t, x + 7, y + 4); }
    g.lineWidth = 4; g.strokeStyle = '#000'; g.beginPath(); g.arc(...at(S.focus), 8, 0, 7); g.stroke(); g.lineWidth = 2; g.strokeStyle = '#ffd24a'; g.stroke();
  }
}

// ---- 探頭 ----
const sw = s => { const e = el('span', { className: 'sw' }); e.style.background = SYS[s][1]; return e; };
const note = t => el('p', { textContent: t });
const along = (o, d, t) => o.map((x, i) => x + d[i] * t);
const inBody = p => { const { u, v } = ax(), k = L?.at(p) ?? null; return k === null ? isTissue(pixel(p[u], p[v])) : k > 0; };
// 體表位置：先用身體範圍粗找（不會被肺或腸道的空腔騙到），再用影像像素修正到約 0.25 mm
function skinAt(o, d) {
  const { u, v } = ax(), px = t => { const q = along(o, d, t); return pixel(q[u], q[v]); }, code = t => L?.at(along(o, d, t)) ?? null;
  const k = code(0); if (k === null) return findSkin(px, 400);
  let t = 0; const s = k > 0 ? -1 : 1; for (; Math.abs(t) < 400; t += s) { const a = code(t); if (a === null) return findSkin(px, 400); if (a > 0 !== k > 0) break; }
  if (Math.abs(t) >= 400) return null;
  for (let x = t - 6; x < t + 6; x += .25) if ([0, .5, 1].every(e => isTissue(px(x + e)))) return x;
  return t;
}
// 探頭路徑上依序經過的組織
function layersAt(r) {
  const out = []; if (!L) return out;
  for (let t = .5; t <= S.deep; t++) { const k = L.at(along(r.surface, r.dir, t)); if (!k) { if (t > 6) break; continue; } const e = out.findLast(x => x.k === k); if (e?.k === k && t - e.to < 4) e.to = t + .5; else out.push({ k, from: t - .5, to: t + .5 }); }
  return out.filter(e => e.to - e.from > 2);
}
function measure() {
  const { u, v } = ax(), out = $('layers'); res = null; $('near').replaceChildren();
  if (S.o && S.photo) {
    readPixels(); const t0 = skinAt(S.o, S.d);
    if (t0 !== null) res = { surface: S.o.map((x, i) => x + S.d[i] * t0), dir: S.d };
  } else if (S.o) res = probe(meshes, skin, S.o, S.d);
  beam.visible = dotM.visible = !!res && !S.photo;
  if (!res) { out.replaceChildren(note(S.o ? '沒有碰到體表，請從身體邊緣重新拖曳。' : '')); return; }
  const F = res.surface.map((x, i) => x + res.dir[i] * S.focus); S.p[u] = F[u]; S.p[v] = F[v]; // 切換方向時通過焦點
  if (S.photo) {
    const w = layersAt(res).filter(l => l.k !== 2000); $('near').replaceChildren(el('div', { className: 'chips' }, ...w.map(l => { const i = infoOf(l.k); return el('button', { className: l.from <= S.focus && S.focus < l.to ? 'hit' : '', onclick: () => { select(i, { at: along(res.surface, res.dir, (l.from + l.to) / 2), keep: true }); setFocus(Math.round((l.from + l.to) / 2)); } }, `${i.zh} ${l.from.toFixed(0)}–${l.to.toFixed(0)}`); })));
    return strip(out);
  }
  beam.geometry.setFromPoints([new THREE.Vector3(...res.surface.map((x, i) => x - res.dir[i] * 20)), new THREE.Vector3(...F)]); dotM.position.set(...F);
  const layers = res.layers.filter(l => l.from < 100);
  out.replaceChildren(el('div', { className: 'chips' }, ...layers.map(l => el('button', { className: l.from <= S.focus && S.focus <= l.to ? 'hit' : '', onclick: () => setFocus(Math.round((l.from + Math.min(100, l.to)) / 2)) },
    sw(l.mesh.system), `${l.mesh.name} ${l.from.toFixed(0)}–${l.to.toFixed(0)}`))));
  const w = nearby(meshes.filter(m => SYS[m.system][2]), F, 10);
  $('near').replaceChildren(note((w.length ? '焦點 10 mm 內：' + w.map(x => `${x.mesh.name} ${x.dist.toFixed(0)} mm`).join('、') : '焦點 10 mm 內沒有模型收錄的血管或臟器') + `。模型缺少：${V.lack}。模型的皮膚位置不準，深度請用真人切片量。`));
}
function strip(out) { // 沿探頭方向的放大圖：左緣 = 體表，與下方滑桿對齊
  const { u, v, px: mm, v0 } = VIEWS[S.plane], D = S.deep, W = $('dock').clientWidth - 24 || 400, H = matchMedia('(max-width:760px)').matches ? 48 : 84, k = W / D, r = Math.min(devicePixelRatio, 2);
  const s = el('canvas', { width: W * r, height: H * r }), q = s.getContext('2d'); s.style.cssText = `width:${W}px;height:${H}px`; q.scale(r, r); q.save();
  q.translate(0, H / 2); q.scale(k * mm, k * mm); q.rotate(-Math.atan2(res.dir[v], res.dir[u])); q.translate(-res.surface[u] / mm, -(res.surface[v] - v0) / mm); q.drawImage(img, 0, 0); q.restore();
  q.fillStyle = '#000'; q.fillRect(S.focus * k - 2, 0, 4, H); q.fillStyle = '#ffd24a'; q.fillRect(S.focus * k - 1, 0, 2, H);
  const pick = e => { const b = s.getBoundingClientRect(); setFocus(Math.max(0, Math.min(D, Math.round((e.clientX - b.left) / b.width * D)))); };
  s.onclick = pick; out.replaceChildren(s);
}
function setFocus(v) { S.focus = v; $('focus').value = v; text('fv', `${v} mm`); measure(); draw2(); draw3(); }
function clear() { S.o = null; if (S.deep !== 100) { S.deep = 100; $('focus').max = 100; } res = null; $('dock').hidden = true; beam.visible = dotM.visible = false; }

// ---- 點選組織：3D 或切片都能點，標籤一律顯示在 3D 上 ----
let mark = null, pinAt = null;
const extraOf = i => Object.entries(LAB?.extra ?? {}).filter(([, e]) => e.mesh.includes(i)).map(([k]) => +k);
function infoOf(k) { // 標籤代碼 → 說明
  if (k === 2000) return { zh: '皮下脂肪、筋膜或未標示組織', meshes: [], codes: new Set() };
  if (k === 2002) return { zh: '骨骼（未細分）', meshes: [], codes: new Set() };
  const e = LAB.extra[k]; if (e) return { zh: e.zh, en: e.en, codes: new Set([k]), meshes: e.mesh.map(i => meshes[i]), one: k === 1211 };
  return infoOfMesh(meshes[k - 1]);
}
function infoOfMesh(m) {
  if (m.system === 'nerve') return { zh: m.name, en: m.en, sys: 'nerve', codes: new Set(), meshes: [m], note0: '從神經根畫起，依教科書走向畫在模型上的示意，不是實際掃描；照片上沒有標出神經。' };
  const i = meshes.indexOf(m), codes = new Set([i + 1, ...extraOf(i)]); if (/ rib\b/i.test(m.en ?? '')) codes.add(1216);
  return { zh: m.name, en: m.en, sys: m.system, codes, meshes: [m] };
}
const inside = (l, q) => l.pts.reduce((s, a, i) => { const b = l.pts[(i + 1) % l.pts.length]; return (a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0] ? !s : s; }, false);
const hitCut = (cuts, q) => cuts.filter(x => x.m !== skin && x.loops.filter(l => l.closed && inside(l, q)).length % 2).map(x => x.m).reverse(); // 最上層在前
const inSkin = (cuts, q) => !!cuts.find(x => x.m === skin)?.body.some(l => inside(l, q));
// at = 在真人切片上點到的位置；at3 = 在模型上點到的位置；keep = 保留目前的探頭線
let base = 0;
function select(info, { at = null, at3 = null, keep = false, hd: byHd = false } = {}) {
  if (S.study) return pick(info); const inHd = S.photo && S.mod === 'hd'; info?.meshes.forEach(proxOf);
  const was = S.sel, same = was?.meshes.length && info && was.meshes.join() === info.meshes.join() && was.meshes[0] === info.meshes[0];
  S.sel = info && { ...info, at, at3, keep, note: '' }; S.open = false; if (S.park) S.fresh = true;
  if (cap.visible && [was, info].some(x => x?.meshes.some(m => m.up3))) caps = cutAll(capAt); // 神經根那一段也要在剖面上標出來
  if (!same) { if (info?.meshes.length) { if (!was?.meshes.length) base = S.peel; setPeel(Math.min(1, Math.max(...info.meshes.map(startOf)) + FADE)); frameSel(); } else if (was?.meshes.length) { setPeel(base); if (moved) face(); } } // 比它淺的自動變透明；取消選取就還原
  if (inHd) { if (!byHd) { hdPt = null; if (info?.meshes.length) { S.seek = true; loadHd().then(() => { hint(); draw2(); }); } } }
  else if (S.photo && info?.codes.size && !at && L) { // 從模型點選：目前切片沒有就跳到最近一張有的
    const { n, u, v } = ax(), r = $('pos'), q = L.mask(n, u, v, S.p[n], info.codes).any ? S.p[n] : L.nearest(n, info.codes, S.p[n], +r.min, +r.max, +r.step);
    if (q === null) S.sel.note = '這一區的真人切片沒有標示這個構造。';
    else if (q !== S.p[n]) { S.sel.at3 = null; r.value = q; go(q); return; }
  }
  if (!info) { mark = null; clear(); } else showSel();
  look(); if (cap.visible) paintCap(); drawPicked(); pin(); draw2(); draw3();
}
// 目前切片上：標出範圍，並畫出離體表最短的路徑
function showSel() {
  mark = null; const s = S.sel; if (!s) return; if (S.photo && S.mod === 'hd') { const m = hdDef(); s.note = m && s.meshes.length && !hdIds(m).size ? '這份清晰 MRI 沒有標示這個構造。' : ''; return tag(); } s.depth = s.near = ''; if (!S.photo || !img) return tag();
  const { n, u, v } = ax(), r = L && (s.codes.size || s.at) ? L.shallow(n, u, v, S.p[n], s.codes, s.at && Math.abs(s.at[n] - S.p[n]) < 3 ? s.at : null) : null;
  if (r) {
    const m = s.one || !s.codes.size ? r.mask : L.mask(n, u, v, S.p[n], s.codes).m;
    if (s.codes.size) { const f = document.createElement('canvas'), q = f.getContext('2d'); f.width = r.w; f.height = r.h; const d = q.createImageData(r.w, r.h); m.forEach((x, i) => { if (x) d.data.set([255, 210, 74, 255], i * 4); }); q.putImageData(d, 0, 0); mark = { segs: outline(m, r.w, r.h), fill: f, o: r.o, step: r.step }; }
    if (!s.keep) {
      const d = r.hit.map((x, i) => x - r.skin[i]), l = Math.hypot(...d) || 1; S.o = r.hit; S.d = d.map(x => x / l); readPixels();
      const t0 = skinAt(S.o, S.d); let a = Math.max(0, -(t0 ?? -l)), b = a;
      if (s.codes.size) for (let t = 0, gap = 0; t < 200 && gap < 10; t++) if (s.codes.has(L.at(along(r.hit, S.d, t)))) { b = a + t + 1; gap = 0; } else gap++; // 容許中間夾 1 cm 內的筋膜或擦邊
      S.deep = b > 95 ? 200 : 100; $('focus').max = S.deep; setFocus(Math.round((a + b) / 2));
      s.depth = s.codes.size ? `${a.toFixed(0)}–${b.toFixed(0)} mm` : `約 ${a.toFixed(0)} mm`;
      if (s.at && s.codes.size) { const e = L.skinNear(s.at), q = e.p.map((x, i) => x - s.at[i]), i = q.reduce((m, x, i) => Math.abs(x) > Math.abs(q[m]) ? i : m, 0); s.near = `${e.dist.toFixed(0)} mm，朝${[['右', '左'], ['前', '後'], ['頭', '腳']][i][+(q[i] > 0)]}側`; }
    }
  } else if (s.codes.size && L && !s.note) s.note = '目前切片沒有切到。';
  tag();
}
// 肌肉說明裡的神經名稱 → 同側的神經模型（名稱最長的優先）
function nerveMesh(t, en) {
  const side = /\bleft\b/i.test(en) ? 'Left' : 'Right'; let best = null;
  for (const m of meshes) if (m.system === 'nerve' && m.en.startsWith(side)) for (const z of m.name.slice(2).split('／')) if (t.includes(z) && z.length > (best?.[0] ?? 0)) best = [z.length, m];
  return best?.[1];
}
// 目前剖面上，神經緊鄰的構造（12 mm 內最近三個）
function neighbours(m) {
  const own = caps.find(c => c.m === m)?.loops[0]; if (!cap.visible || !own) return ''; const o = [0, 1].map(i => own.pts.reduce((t, p) => t + p[i], 0) / own.pts.length);
  return caps.filter(c => ['muscle', 'bone', 'ligament'].includes(c.m.system)).map(c => [Math.min(...c.loops.flatMap(l => l.pts.map(p => Math.hypot(p[0] - o[0], p[1] - o[1])))), c.m.name]).filter(x => x[0] < 12).sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1].replace(/^[左右] /, '')).join('、');
}
function tag() {
  const s = S.sel, t = $('tag'); t.hidden = $('dot').hidden = !s; if (!s) return;
  const n = s.en && (!s.sys || s.sys === 'muscle') ? nerveOf(s.en) : null, row = (k, x) => el('div', {}, el('span', { textContent: k }), x);
  const nv = n && nerveMesh(n.nerve, s.en), ner = s.sys === 'nerve' ? s.meshes[0] : null, by = ner && neighbours(ner);
  const more = [ner?.root && row('神經根', ner.root), ner && row('走向', ner.course), by && row('此切面旁邊', by), n && row('神經', nv ? el('button', { className: 'go', textContent: n.nerve + '\u00a0▸', onclick: e => { e.stopPropagation(); S.study ? study(nv) : select(infoOfMesh(nv)); } }) : n.nerve), n && row('神經根', n.root), s.sys && s.sys !== 'muscle' && s.sys !== 'nerve' && row('類別', SYS[s.sys][0]), s.depth && row('此切面深度', s.depth), s.near && row('點選處離最近體表', s.near)].filter(Boolean);
  if (ner && !S.study) more.push(el('button', { textContent: '看它支配的肌肉', onclick: e => { e.stopPropagation(); study(ner); } }));
  const x = EXAMPLES.find(e => e[0].test(s.en ?? '')); if (x) more.push(el('button', { textContent: '看真人超音波', onclick: e => { e.stopPropagation(); $('ximg').src = `data/us/${x[1]}.webp`; $('ximg').alt = x[2] + '超音波'; text('xcap', x[2] + '。黃虛線是專家圈出的範圍。不同人、拼接全景影像。'); $('ex').showModal(); } }));
  $('tag').classList.toggle('open', S.open); $('tag').setAttribute('aria-expanded', S.open);
  $('info').replaceChildren(el('b', { textContent: s.zh + (more.length && !S.open ? '\u00a0▸' : '') }), ...[s.en && el('i', { textContent: s.en })].filter(Boolean)); $('more').replaceChildren(...[...(S.open ? more : []), S.open && s.note0 && el('p', { textContent: s.note0 }), s.note && el('p', { textContent: s.note })].filter(Boolean)); placeTag();
}
// 標籤錨點：優先放在切面上該構造的中央
function pin() {
  const s = S.sel; if (!s) return tag();
  const { n, u, v } = PLANES[S.plane], ls = cap.visible ? caps.filter(x => s.meshes.includes(x.m)).flatMap(x => x.loops) : [];
  if (s.at3) pinAt = new THREE.Vector3(...s.at3);
  else if (ls.length) { const l = ls.reduce((a, b) => b.pts.length > a.pts.length ? b : a), q = [0, 1].map(i => l.pts.reduce((t, p) => t + p[i], 0) / l.pts.length);
    if (!inside(l, q)) { const X = l.pts.flatMap((a, i) => { const e = l.pts[(i + 1) % l.pts.length]; return (a[1] > q[1]) !== (e[1] > q[1]) ? [a[0] + (e[0] - a[0]) * (q[1] - a[1]) / (e[1] - a[1])] : []; }).sort((a, b) => a - b); let w = 0; for (let i = 0; i + 1 < X.length; i += 2) if (X[i + 1] - X[i] > w) { w = X[i + 1] - X[i]; q[0] = (X[i] + X[i + 1]) / 2; } } // 彎月形肌肉：重心在外面時改取同高度最寬處的中點
    pinAt = new THREE.Vector3().setComponent(n, capAt).setComponent(u, q[0]).setComponent(v, q[1]); }
  else if (s.meshes.length) { const m = s.meshes[0]; const o = new THREE.Vector3(...(m.mid ?? m.min.map((x, i) => (x + m.max[i]) / 2))); pinAt = m.mid ? o : dots(m).reduce((a, b) => !a || b.distanceTo(o) < a.distanceTo(o) ? b : a, null) ?? o; }
  else { const q = s.at && L?.toModel ? L.toModel(s.at) : [...c]; if (cap.visible) q[n] = capAt; pinAt = new THREE.Vector3(...q); }
  tag();
}
function placeTag() { // 標籤放在目標外面，用線指回去
  const t = $('tag'), d = $('dot'), ln = $('lead'), show = S.sel && pinAt; ln.toggleAttribute('hidden', !show); if (!show) return;
  const W = box.clientWidth, H = box.clientHeight, scr = p => { const q = p.clone().project(cam); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H]; }, [x, y] = scr(pinAt), w = t.offsetWidth, h = t.offsetHeight, { n, u, v } = PLANES[S.plane];
  let b = [x - 14, y - 14, x + 14, y + 14]; // 目標在畫面上的範圍
  if (cap.visible) for (const c of caps) if (S.sel.meshes.includes(c.m)) for (const l of c.loops) { const P = l.pts.filter((_, i) => i % 6 === 0).map(q => scr(new THREE.Vector3().setComponent(n, capAt).setComponent(u, q[0]).setComponent(v, q[1]))), X = P.map(q => q[0]), Y = P.map(q => q[1]); if (Math.min(...X) <= x + 20 && Math.max(...X) >= x - 20 && Math.min(...Y) <= y + 20 && Math.max(...Y) >= y - 20) b = [Math.min(b[0], ...X), Math.min(b[1], ...Y), Math.max(b[2], ...X), Math.max(b[3], ...Y)]; }
  const m = $('menu').getBoundingClientRect(), o = box.getBoundingClientRect(), mr = [0, 0, m.right - o.left + 4, m.top - o.top + 48], over = (p, q, r) => Math.max(0, Math.min(p + w, r[2]) - Math.max(p, r[0])) * Math.max(0, Math.min(q + h, r[3]) - Math.max(q, r[1]));
  const pts = S.sel.meshes.flatMap(dots).map(scr), hide = (p, q) => pts.filter(z => z[0] > p - 4 && z[0] < p + w + 4 && z[1] > q - 4 && z[1] < q + h + 4).length / (pts.length || 1); // 也避開整條構造
  let best = null; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const p = 6 + (W - w - 12) * i / 8, q = 6 + (H - h - 12) * j / 8, dx = Math.max(p - x, 0, x - p - w), dy = Math.max(q - y, 0, y - q - h), far = Math.hypot(dx, dy), cost = over(p, q, b) * 3 + over(p, q, mr) * 20 + hide(p, q) * 900 + Math.abs(far - 34) + (far < 20 ? 400 : 0);
    if (!best || cost < best[0]) best = [cost, p, q];
  }
  let p = best[1] + o.left, q = best[2] + o.top; const X = x + o.left, Y = y + o.top, inBox = !(x < 0 || y < 0 || x > W || y > H);
  if (S.park) { const a = Math.max(4, Math.min(innerWidth - w - 4, S.park[0])), b = Math.max(4, Math.min(innerHeight - Math.min(h, 60) - 4, S.park[1])); if (S.fresh && X > a - 8 && X < a + w + 8 && Y > b - 8 && Y < b + h + 8) S.park = null; else { p = a; q = b; } S.fresh = false; } // 使用者放好的位置；只有剛好蓋住新目標時才自動讓開
  $('more').style.maxHeight = `${Math.max(90, (S.park ? innerHeight - q : H) - $('info').offsetHeight - 28)}px`;
  t.style.transform = `translate(${p}px,${q}px)`; d.style.transform = `translate(${X}px,${Y}px)`; d.hidden = !inBox; ln.toggleAttribute('hidden', !inBox);
  const ex = Math.max(p, Math.min(p + w, X)), ey = Math.max(q, Math.min(q + h, Y)); for (const e of ln.children) for (const [k, z] of [['x1', ex], ['y1', ey], ['x2', X], ['y2', Y]]) e.setAttribute(k, z);
}
const NEAR = [[0, 0], ...[5, 10].flatMap(r => Array.from({ length: 8 }, (_, i) => [r * Math.cos(i * Math.PI / 4), r * Math.sin(i * Math.PI / 4)]))]; // 沒點中時往外找 10 px
const ray = new THREE.Raycaster(); let down3 = null;
renderer.domElement.addEventListener('pointerdown', e => { $('panel').close(); down3 = e.isPrimary ? [e.clientX, e.clientY] : null; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down3 || Math.hypot(e.clientX - down3[0], e.clientY - down3[1]) > 8) return; down3 = null;
  const b = box.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam);
  if (S.study) { const hit = ray.intersectObjects(objs.filter(o => o.visible && (S.study.nerves.has(o.userData.of ?? o.userData) || S.study.muscles.has(o.userData))))[0]; return pick(hit ? infoOfMesh(hit.object.userData) : null, hit?.point.toArray()); }
  const { u, v } = PLANES[S.plane], on = cap.visible, h = on ? ray.intersectObject(cap)[0] : null, q = h && h.point.toArray(), q2 = q && [q[u], q[v]];
  const solid = !on || S.peel > 0 || S.off.has('skin') ? ray.intersectObjects(objs.filter(o => o.visible && o.userData !== skin && (picked(o.userData) || alphaOf(o.userData) > .3))).find(x => !on || picked(x.object.userData) || (clip.distanceToPoint(x.point) > 0 && clip2.distanceToPoint(x.point) > 0)) : null;
  if (q && inSkin(caps, q2)) { const z = cam.position.distanceTo(h.point) * 2 * Math.tan(cam.fov * Math.PI / 360) / b.height, m = NEAR.map(d => hitCut(caps, [q2[0] + d[0] * z, q2[1] + d[1] * z])[0]).find(Boolean); if (m || !solid) return select(m ? infoOfMesh(m) : { zh: '脂肪或模型沒有的組織', meshes: [], codes: new Set() }, { at3: q }); }
  select(solid ? infoOfMesh(solid.object.userData.of ?? solid.object.userData) : null, { at3: solid?.point.toArray() });
});
function tap2(w) {
  if (!w) return; if (S.photo && S.mod === 'hd') return tapHd(w);
  const { u, v } = ax(); if (!S.photo) { const m = NEAR.map(d => hitCut(cuts, [w[u] + d[0] / pv.k, w[v] + d[1] / pv.k])[0]).find(Boolean); return select(m ? infoOfMesh(m) : null, { at3: m && w }); }
  if (!L) return text('tip', '組織標籤載入中，請稍後再點。');
  let k = L.at(w); if (k === 2000) for (const d of NEAR) { const q = [...w]; q[u] += d[0] / pv.k; q[v] += d[1] / pv.k; const j = L.at(q); if (j && j < 2000 && j !== 1211) { k = j; w = q; break; } }
  select(k ? infoOf(k) : null, { at: w, keep: S.mod === 'us' });
}

// ---- 影像上的操作：拖曳 = 放探頭；滾輪 = 換切片；雙指／Ctrl+滾輪 = 縮放；右鍵拖曳 = 平移 ----
const touch = new Map(); let start = null, grab = false, tapAt = null;
const rel = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
const world = e => { const { n, u, v } = ax(), q = toW(...rel(e)), p = [0, 0, 0]; p[n] = S.p[n]; p[u] = q[0]; p[v] = q[1]; return p; };
function zoom(f, x, y) { const a = toW(x, y); pv.k = Math.min(30, Math.max(.3, pv.k * f)); const b = toW(x, y); pv.x += a[0] - b[0]; pv.y += a[1] - b[1]; draw2(); }
function pan(dx, dy) { pv.x -= dx / pv.k; pv.y -= flip() * dy / pv.k; draw2(); }
function under(e) {
  if (S.photo) return;
  const { u, v } = ax(), w = world(e); text('tip', hitCut(cuts, [w[u], w[v]]).map(m => m.name).slice(0, 3).join('、'));
}
cv.onpointerdown = e => { $('panel').close(); cv.setPointerCapture(e.pointerId); touch.set(e.pointerId, rel(e)); grab = e.button === 2 || e.shiftKey; start = touch.size > 1 || grab ? null : world(e); tapAt = start && rel(e); };
cv.onpointermove = e => {
  under(e); const old = touch.get(e.pointerId); if (!old) return; const now = rel(e); touch.set(e.pointerId, now);
  if (tapAt && Math.hypot(now[0] - tapAt[0], now[1] - tapAt[1]) > 8) tapAt = null;
  if (grab) return pan(now[0] - old[0], now[1] - old[1]);
  if (touch.size > 1) {
    const o = [...touch].find(([id]) => id !== e.pointerId)[1], dist = q => Math.hypot(q[0] - o[0], q[1] - o[1]);
    pan((now[0] - old[0]) / 2, (now[1] - old[1]) / 2); return zoom(dist(now) / Math.max(1, dist(old)), (now[0] + o[0]) / 2, (now[1] + o[1]) / 2);
  }
  if (S.photo && S.mod === 'us') { // 左右拖曳 = 沿皮膚滑動探頭
    if (tapAt || !us || !res) return; const { u, v } = ax(), m = -(now[0] - old[0]) / us.k, o = along(res.surface, res.dir, 8); o[u] += us.side[0] * m; o[v] += us.side[1] * m; const was = [S.o, S.d]; S.o = o; if (S.sel) S.sel.keep = true; measure(); if (!res) { [S.o, S.d] = was; measure(); } return draw2();
  }
  if (S.photo && S.mod === 'hd') { if (start && !tapAt) tapHd(world(e), false); return; }
  if (!start || (S.photo && !img)) return; const w = world(e), d = w.map((x, i) => x - start[i]), l = Math.hypot(...d); if (l < 3 || l * pv.k < 12) return;
  const back = S.photo && (readPixels(), inBody(start) && !inBody(w)); // 從體內往外拖：反過來當成由體表往內
  if (S.sel) S.sel.keep = true; S.o = back ? w : start; S.d = d.map(x => x / l * (back ? -1 : 1)); measure(); draw2(); draw3();
};
cv.onpointerup = cv.onpointercancel = e => {
  const tapped = tapAt && start && e.type === 'pointerup' ? start : null; if (start && !tapAt && S.photo && S.mod === 'hd' && hdPt) { const p = [0, 0, 0], { u, v } = ax(); [p[u], p[v]] = hdPt.p; tapHd(p); } touch.delete(e.pointerId); grab = false; start = tapAt = null; if (tapped) return tap2(S.photo && S.mod === 'us' ? us?.at(...rel(e)) : tapped);
  if (S.o && $('dock').hidden && S.mod !== 'us' && S.mod !== 'hd') { $('dock').hidden = false; measure(); draw2(); } };
cv.oncontextmenu = e => e.preventDefault();
let roll = 0;
cv.addEventListener('wheel', e => {
  e.preventDefault(); if (e.ctrlKey || e.metaKey) return zoom(Math.exp(-e.deltaY / 200), ...rel(e));
  roll += e.deltaMode ? e.deltaY * 30 : e.deltaY; const s = Math.trunc(roll / 40); if (!s) return; roll -= s * 40;
  const r = $('pos'), up = r.classList.contains('up') ? -1 : 1; r.value = +r.value + Math.max(-3, Math.min(3, s)) * up * r.step; go(+r.value);
}, { passive: false });

// ---- 控制 ----
let wait3 = 0; const later3 = () => { cancelAnimationFrame(wait3); wait3 = requestAnimationFrame(sync3); };
function go(x) { clear(); mark = hdPt = null; if (S.sel) Object.assign(S.sel, { at: null, at3: null, keep: false, depth: '', near: '', note: '' }); S.p[ax().n] = x; showPos(); loadSlice(); draw2(); later3(); }
function showPos() { const { n } = ax(), r = $('pos'); text('posv', `${Math.round((S.p[n] - +r.min) / (r.max - r.min) * 100)}%`); r.setAttribute('aria-valuetext', $('posv').textContent); }
function fitView() { const R = PR[V.name], { u, v } = ax(), W = cv.clientWidth, H = cv.clientHeight; Object.assign(pv, { x: R.p[u], y: v === 2 ? (R.z[0] + R.z[1]) / 2 : R.p[v], k: v === 2 ? Math.min(W / R.w, H / (R.z[1] - R.z[0])) : Math.min(W, H) / R.w }); }
function setPlane(p) {
  S.plane = p; clear(); mark = hd = hdPt = null; if (S.sel) Object.assign(S.sel, { at: null, at3: null, keep: false, depth: '', near: '', note: '' }); const { n, u, v } = ax(), r = $('pos'), W = cv.clientWidth, H = cv.clientHeight;
  let lo, hi, step = 1;
  if (S.photo) {
    const R = PR[V.name], h = R.w / 2; step = VIEWS[p].step;
    [lo, hi] = n === 2 ? R.z : [R.p[n] - h, R.p[n] + h]; lo = snap(p, lo); hi = snap(p, hi); S.p[n] = Math.max(lo, Math.min(hi, snap(p, S.p[n])));
    if (S.mod === 'hd') S.seek = !!S.sel?.meshes.length; else if (S.sel?.codes.size && L && !L.mask(n, u, v, S.p[n], S.sel.codes).any) S.p[n] = L.nearest(n, S.sel.codes, S.p[n], lo, hi, step) ?? S.p[n];
    fitView(); if (S.mod === 'hd') refit = true;
  } else {
    lo = Math.floor(V.min[n]); hi = Math.ceil(V.max[n]); S.p[n] = Math.round(Math.max(lo, Math.min(hi, S.p[n])));
    Object.assign(pv, { x: c[u], y: c[v], k: Math.min(W / (V.max[u] - V.min[u]), H / (V.max[v] - V.min[v])) * .92 });
  }
  pv.side = Math.min(W, H); Object.assign(r, { min: lo, max: hi, step }); r.value = S.p[n];
  r.classList.toggle('up', !S.photo && p === 'axial'); // 模型的 z 往上遞增，滑桿上端固定為頭側
  const E = { axial: ['頭', '腳'], coronal: ['前', '後'], sagittal: ['右', '左'] }[p]; text('e0', E[0]); text('e1', E[1]);
  for (const b of $('planes').children) b.setAttribute('aria-pressed', b.dataset.p === p);
  img?.close(); img = null; mri = null; text('tip', ''); seqUi(); showPos(); draw2(); loadSlice(); sync3(); face(); draw3();
}
function setMode(photo) {
  S.photo = photo && !!PR[V.name]; $('mods').hidden = !S.photo;
  S.p = S.photo ? [...PR[V.name].p] : [c[0], c[1], V.min[2] + V.f * (V.max[2] - V.min[2])]; setPlane(S.plane);
}
function setRegion(r) {
  V = r; c = r.min.map((x, i) => (x + r.max[i]) / 2); size = Math.max(...r.max.map((x, i) => x - r.min[i]));
  for (const b of $('regions').children) b.setAttribute('aria-pressed', b.textContent === r.name); text('now', r.name);
  ctl.target.set(...c); cam.position.set(c[0] - size * .5, c[1] - size * 1.9, c[2] + size * .7); cam.near = size / 50; cam.updateProjectionMatrix(); ctl.update();
  L = null; select(null); base = 0; rankLayers(); setPeel(0); setMode(S.photo); loadLab(r.name);
}
const labs = new Map();
async function loadLab(name) {
  const m = LAB?.regions.find(r => r.name === name); if (!m) return;
  if (!labs.has(name)) labs.set(name, fetch('data/lab/' + m.file).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); }).then(gunzip).then(b => volume(m, b)));
  try { const v = await labs.get(name); if (V.name === name) { L = v; if (S.photo) { sync3(); face(); if (S.mod === 'us' && !S.o) place(); draw2(); draw3(); } } } catch { labs.delete(name); text('tip', '組織標籤載入失敗，請重選部位。'); }
}
for (const [p, t] of [['axial', '水平'], ['coronal', '冠狀'], ['sagittal', '矢狀']]) { const b = el('button', { textContent: t, onclick: () => setPlane(p) }); b.dataset.p = p; $('planes').append(b); }
for (const r of REGIONS) $('regions').append(el('button', { textContent: r.name, onclick: () => { $('panel').close(); if (S.study) leave(); setRegion(r); } }));
for (const s of ORDER.filter(s => meshes.some(m => m.system === s))) {
  const i = el('input', { type: 'checkbox', checked: true, onchange: () => { S.off[i.checked ? 'delete' : 'add'](s); if (!i.checked && S.sel?.meshes[0]?.system === s) select(null); if (!S.photo) loadSlice(); sync3(); } });
  $('sys').append(el('label', {}, i, sw(s), SYS[s][0]));
}
$('pos').oninput = e => go(+e.target.value);
for (const m of MODS) { const b = el('button', { textContent: m[1], onclick: () => setMod(m[0]) }); b.dataset.m = m[0]; b.setAttribute('aria-pressed', m[0] === S.mod); $('mods').append(b); }
// 觸控拖曳自己換算位置，並擋掉瀏覽器的下拉重新整理
function slide(r, vertical, set) {
  const at = e => { const b = r.getBoundingClientRect(), f = Math.max(0, Math.min(1, vertical ? (e.clientY - b.top - 10) / (b.height - 20) : (e.clientX - b.left - 10) / (b.width - 20))), q = r.classList.contains('up') ? 1 - f : f, st = +r.step || 1, v = Math.round((r.max - r.min) * q / st) * st + +r.min; if (v !== +r.value) { r.value = v; set(+r.value); } };
  r.addEventListener('pointerdown', e => { e.preventDefault(); r.focus({ preventScroll: true }); r.setPointerCapture(e.pointerId); at(e); }); r.addEventListener('pointermove', e => { if (r.hasPointerCapture(e.pointerId)) at(e); });
}
slide($('pos'), true, go); slide($('peel'), true, v => setPeel(v / 100)); $('peel').oninput = e => setPeel(+e.target.value / 100); slide($('focus'), false, setFocus);
const scrolls = e => e.target.closest?.('#panel,.chips,#tag.open #more,#study,dialog'); document.addEventListener('touchmove', e => { if (!scrolls(e) && e.cancelable) e.preventDefault(); }, { passive: false });
$('clip').onchange = () => { sync3(); face(); draw3(); }; $('untag').onclick = e => { e.stopPropagation(); select(null); }; $('tag').onclick = () => { if (dragged) { dragged = false; return; } S.open = !S.open; tag(); }; $('tag').onkeydown = e => { if (e.target === $('tag') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('tag').click(); } }; $('xclose').onclick = () => $('ex').close(); $('focus').oninput = e => setFocus(+e.target.value); $('close').onclick = () => { if (S.sel) S.sel.keep = true; clear(); draw2(); draw3(); };
new ResizeObserver(() => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw3(); }).observe(box);
new ResizeObserver(() => { const s = Math.min(cv.clientWidth, cv.clientHeight); if (!s) return; if (pv.side) pv.k *= s / pv.side; pv.side = s; if (res && S.photo) strip($('layers')); draw2(); }).observe(cv);
// 字卡可以拖到任何地方；展開時抓標題那一塊拖，內文維持捲動
let dragged = false, hold = null; const T = $('tag');
T.addEventListener('pointerdown', e => { dragged = false; if (e.target.closest('button,#more')) return; const b = T.getBoundingClientRect(); hold = [e.clientX, e.clientY, b.left, b.top]; T.setPointerCapture(e.pointerId); });
T.addEventListener('pointermove', e => { if (!hold) return; const x = e.clientX - hold[0], y = e.clientY - hold[1]; if (!dragged && Math.hypot(x, y) < 7) return; dragged = true; S.fresh = false; S.park = [hold[2] + x, hold[3] + y]; placeTag(); });
for (const k of ['pointerup', 'pointercancel']) T.addEventListener(k, () => { hold = null; });

// ---- 神經學習：只留這條神經（從神經根到末端）與它支配的肌肉 ----
const keyOf = m => m.en.replace(/^(Right|Left) /, ''), leftOf = m => /\bleft\b/i.test(m.en ?? ''), bare = m => m.name.replace(/^[左右] /, '');
const LISTS = [['頸、肩', 'brachial plexus,suprascapular nerve,axillary nerve,accessory nerve,dorsal scapular nerve,long thoracic nerve,greater occipital nerve'], ['上臂到手', 'musculocutaneous nerve,median nerve,anterior interosseous nerve,ulnar nerve,radial nerve,superficial branch of radial nerve,deep branch of radial nerve'],
  ['腰、臀、大腿', 'lumbosacral plexus,superior gluteal nerve,inferior gluteal nerve,femoral nerve,saphenous nerve,obturator nerve,lateral cutaneous nerve of thigh'], ['坐骨神經到足', 'sciatic nerve,tibial nerve,common fibular nerve,deep fibular nerve,superficial fibular nerve,sural nerve,medial plantar nerve,lateral plantar nerve']];
const FROM = { back: [.25, 1, .12], side: [-1, .35, .1], sole: [-.3, .75, -.75], front: [-.3, -1, .12] }, LOOK = { sciatic: 'back', tibial: 'back', gluteal: 'back', radial: 'back', axillary: 'back', suprascapular: 'back', scapular: 'back', occipital: 'back', accessory: 'back', sural: 'back', 'long thoracic': 'side', plantar: 'sole', 'common fibular': 'side', 'superficial fibular': 'side', 'cutaneous nerve of thigh': 'side' };
let supplied = null; // 神經 → 肌肉
function supply(m) {
  if (!supplied) { supplied = new Map(); const names = [false, true].map(l => meshes.filter(x => x.system === 'nerve' && /^(Right|Left)/.test(x.en) && leftOf(x) === l).flatMap(x => bare(x).split('／').map(z => [z, x])));
    for (const x of meshes) if (x.system === 'muscle') { const n = nerveOf(x.en); if (n) for (const k of mentioned(n.nerve, names[+leftOf(x)])) supplied.set(k, [...(supplied.get(k) ?? []), x]); } }
  return supplied.get(m) ?? [];
}
function groupsOf(m) {
  const sub = meshes.filter(x => x.system === 'nerve' && x.up === keyOf(m) && leftOf(x) === leftOf(m)).flatMap(groupsOf), taken = new Set(sub.flatMap(g => g.muscles)), re = DIRECT[keyOf(m)];
  const direct = re ? meshes.filter(x => x.system === 'muscle' && leftOf(x) === leftOf(m) && re.test(nerveOf(x.en)?.nerve ?? '')) : [];
  return [{ nerve: m, muscles: supply(m).filter(x => !taken.has(x)) }, ...(direct.length ? [{ title: '由神經叢直接分出（沒有畫路徑）', muscles: direct }] : []), ...sub];
}
function study(m) {
  $('panel').close(); $('ex').close(); if (!S.study) { select(null); S.back = S.peel; }
  const groups = groupsOf(m); S.sel = null; S.study = { m, groups, nerves: new Set([m, ...groups.map(g => g.nerve).filter(Boolean)]), muscles: new Set(groups.flatMap(g => g.muscles)) };
  document.body.classList.add('study'); text('now', '神經學習'); text('r0', '肌肉'); text('r1', '透明'); $('peel').setAttribute('aria-label', '肌肉透明度');
  proxOf(m); cap.visible = quad.visible = beam.visible = dotM.visible = false; for (const x of [xrays, fronts, rings]) x.clear(); setPeel(S.fade);
  const chips = g => { const by = new Map(); for (const x of g.muscles) by.set(bare(x), [...(by.get(bare(x)) ?? []), x]);
    return [...by].map(([zh, ms]) => { const n = nerveOf(ms[0].en), b = el('button', { textContent: zh, onclick: () => S.sel?.meshes[0] === ms[0] ? pick(null) : pick({ ...infoOfMesh(ms[0]), meshes: ms }) }); b.ms = ms; const share = /；|小部分|可能|、(?![^（]*）)/.test(n.nerve); if (share) b.append(el('small', { textContent: '共同支配' })); return b; }); };
  const row = (k, x) => x && el('p', {}, el('span', { textContent: k }), x), any = S.study.muscles.size;
  $('study').replaceChildren(el('div', { className: 'top' }, el('h2', { textContent: m.name }, el('i', { textContent: m.en })), el('button', { textContent: '換一條', onclick: () => openPanel('nerve') }), el('button', { textContent: '結束', onclick: () => { leave(); setRegion(V); } })),
    ...[row('神經根', m.root), row('走向', m.course), row('感覺', m.sense)].filter(Boolean),
    el('h3', { textContent: any ? '支配的肌肉（點一下單獨看）' : m.sense ? '這條是感覺神經，不支配肌肉。' : '這條沒有列出支配的肌肉。' }),
    ...groups.filter(g => g.muscles.length || (g.nerve && g.nerve !== m)).flatMap(g => [g.nerve === m ? '' : g.nerve ? el('button', { className: 'br', textContent: `分支：${bare(g.nerve)} ▸`, onclick: () => study(g.nerve) }) : el('p', { textContent: g.title }), el('div', { className: 'wrap' }, ...(g.muscles.length ? chips(g) : [el('p', { textContent: meshes.some(x => x.up === keyOf(g.nerve)) ? '肌肉由下面的分支支配' : '感覺為主，沒有列出肌肉' })]))]),
    el('div', { className: 'wrap' }, el('button', { textContent: '看整條', onclick: () => { pick(null); frameStudy(); } }), el('button', { textContent: '到切面上看', onclick: () => toCut(m) })),
    note('神經是依教科書走向畫的示意，不能用來判斷施打時能否避開。模型沒有收錄的肌肉不會列出。'));
  $('study').scrollTop = 0; tag(); $('lead').toggleAttribute('hidden', true); frameStudy();
}
function studyLook() {
  const { m: main, nerves, muscles } = S.study, sel = S.sel?.meshes.length ? S.sel.meshes : null, lo = [0, 1, 2].map(i => Math.min(...[...nerves, ...muscles, main.up3 ?? main].map(x => x.min[i])) - 25), hi = [0, 1, 2].map(i => Math.max(...[...nerves, ...muscles, main.up3 ?? main].map(x => x.max[i])) + 25);
  for (const o of objs) {
    const m = o.userData, k = o.material, own = m.of ?? m, hit = !!sel?.includes(own); let a = 0;
    if (m.of ? own === main : nerves.has(m)) a = 1; else if (m.en === 'Spinal cord' || m.en === 'Cauda equina') a = .5; else if (muscles.has(m)) a = hit ? .85 : (1 - .92 * S.fade) * (sel ? .3 : 1);
    else if (m === skin) a = .06; else if ((m.system === 'bone' || /intervertebral disk/i.test(m.en)) && [0, 1, 2].every(i => m.max[i] > lo[i] && m.min[i] < hi[i]) && (m.min[0] * m.max[0] < 0 || (m.min[0] > 0) === leftOf(main))) a = .3;
    o.visible = a > 0; o.renderOrder = m === skin ? 0 : m.system === 'nerve' ? 3 : m.system === 'muscle' ? 2 : 1; k.clippingPlanes = null; k.opacity = a; k.depthWrite = a > .8;
    k.emissive.setHex(own === main ? 0x8a6a00 : hit ? 0x7a5200 : 0); if (!k.transparent) { k.transparent = true; k.needsUpdate = true; }
  }
  for (const b of $('study').querySelectorAll('.wrap button')) if (b.ms) b.setAttribute('aria-pressed', !!sel?.includes(b.ms[0]));
}
function pick(info, at3 = null) { // 學習模式裡點肌肉或神經
  if (info?.meshes.length === 1 && info.meshes[0].of) info = infoOfMesh(info.meshes[0].of);
  if (info?.sys === 'muscle') { const g = S.study.groups.find(g => g.muscles.includes(info.meshes[0])); if (g) info = { ...info, meshes: g.muscles.filter(x => x.name === info.meshes[0].name) }; }
  S.sel = info && { ...info, at3, note: '' }; S.open = false; if (S.park) S.fresh = true; look(); if (info && !at3) frameStudy(info.meshes); pin(); if (!info) placeTag(); draw3();
  if (at3) $('study').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
}
function frameStudy(ms) {
  const { m, nerves, muscles } = S.study, P = (ms ?? [...nerves, ...muscles, ...(m.up3 ? [m.up3] : [])]).flatMap(dots); if (!P.length) return draw3();
  const bb = new THREE.Box3().setFromPoints(P), o = bb.getCenter(new THREE.Vector3()), e = bb.getSize(new THREE.Vector3()), t = Math.tan(cam.fov * Math.PI / 360), view = ms ? cam.position.clone().sub(ctl.target) : new THREE.Vector3(...FROM[LOOK[Object.keys(LOOK).find(k => m.en.includes(k))] ?? 'front']);
  if (!ms && leftOf(m)) view.x *= -1; const wide = Math.hypot(e.x, e.y), far = Math.max(e.z / 2 / t, wide / 2 / t / cam.aspect, ms ? 90 / t : 0) * 1.22 + wide / 2; if (!ms) o.z += e.z * .03;
  cam.near = 5; cam.updateProjectionMatrix(); moveTo(o, o.clone().addScaledVector(view.normalize(), far));
}
function leave() { S.study = null; S.sel = null; S.park = null; document.body.classList.remove('study'); text('r0', '淺層'); text('r1', '深層'); $('peel').setAttribute('aria-label', '由淺到深變透明'); $('tag').hidden = $('dot').hidden = true; $('lead').toggleAttribute('hidden', true); }
function toCut(m) { // 回到切面查詢，選好這條神經；目前部位看不到它就換到看得最多的部位
  const n = r => m.lines.reduce((s, l) => { for (let i = 0; i < l.length; i += 3) if ([0, 1, 2].every(k => l[i + k] > r.min[k] && l[i + k] < r.max[k])) s++; return s; }, 0); leave(); setRegion(n(V) > 5 ? V : REGIONS.reduce((a, b) => n(b) > n(a) ? b : a)); select(infoOfMesh(m));
}
function openPanel(t) { for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.t === t); $('t-cut').hidden = t !== 'cut'; $('t-nerve').hidden = t !== 'nerve'; if (!$('panel').open) $('panel').showModal(); $('panel').scrollTop = 0; }
for (const b of $('tabs').children) b.onclick = () => openPanel(b.dataset.t);
$('menu').onclick = () => openPanel(S.study ? 'nerve' : 'cut'); $('shut').onclick = () => $('panel').close(); $('panel').onclick = e => { if (e.target === $('panel')) $('panel').close(); };
for (const [t, ks] of LISTS) $('t-nerve').append(el('h3', { textContent: t }), el('div', { className: 'wrap' }, ...ks.split(',').map(k => meshes.find(m => m.en === 'Right ' + k)).filter(Boolean).map(m => el('button', { textContent: bare(m), onclick: () => study(m) }))));
setRegion(REGIONS.find(r => r.name === '腰') ?? V);
// 背景載入 3D：分批建立，不卡住畫面
if (man) (async () => {
  const say = t => text('busy', t); try {
    const G = unpack(await gunzip(await fetchModel(f => say(`3D 模型載入中 ${Math.round(f * 100)}%`))), man); say('3D 模型建立中…'); let t = performance.now();
    for (let i = 0; i < meshes.length; i++) { const m = meshes[i]; Object.assign(m, G[i] ?? tubes(m.lines, m.r)); addObj(m); if (performance.now() - t > 24) { await new Promise(r => setTimeout(r)); t = performance.now(); } }
    ready = true; $('busy').hidden = true; if (S.study) { proxOf(S.study.m); look(); frameStudy(); } else { S.sel?.meshes.forEach(proxOf); sync3(); face(); if (S.sel?.meshes.length) frameSel(); if (S.sel && !S.photo) showSel(); }
  } catch (e) { console.error(e); say('3D 模型載入失敗，請重新整理。下方照片仍可使用。'); }
})();
