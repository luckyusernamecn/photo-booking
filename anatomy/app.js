import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { PLANES, makeMesh, sliceMesh, probe, nearby } from './core.js';
import { VIEWS, PHOTO_REGIONS as PR, snap, missing, toModelZ, findSkin } from './photo.js';
import { phantom } from './phantom.js';

const SYS = { // 由大到小的繪製順序；warn = 需要避開的結構
  skin: ['皮膚', '#d9b59a'], muscle: ['肌肉', '#b5483f'], organ: ['臟器', '#a37bb8', 1], 
  bone: ['骨骼', '#ece3c8'], cartilage: ['軟骨、椎間盤', '#6fc3b0'], ligament: ['韌帶、肌腱', '#8ad05f'],
  vein: ['靜脈', '#4f7fe0', 1], artery: ['動脈', '#ff4a4a', 1], nerve: ['神經', '#ffd24a', 1],
};
const ORDER = Object.keys(SYS), $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

const text = (id, t) => { $(id).textContent = t; };

async function load() {
  const r = await fetch('data/manifest.json').catch(() => null);
  if (!r?.ok) return { meshes: phantom() };
  text('tip', '載入人體模型中（約 22 MB）…');
  const man = await r.json(), buf = await (await fetch('data/' + man.bin)).arrayBuffer();
  return { credit: man.credit, meshes: man.structures.map(s => makeMesh({ ...s, name: s.zh ?? s.en },
    new Float32Array(buf, s.vOffset, s.vCount * 3), new Uint32Array(buf, s.iOffset, s.iCount))) };
}
const { meshes, credit } = await load();
text('credit', credit ? `3D 模型：${credit}。真人切片：U.S. National Library of Medicine, Visible Human Project（經裁切、翻轉、對位、重組、壓縮）。` : '');
const skin = meshes.find(m => m.system === 'skin');
// 範圍由骨骼位置決定；lack = 模型在該區沒有、但施打時要注意的結構。
const byEn = n => meshes.filter(m => new RegExp(n, 'i').test(m.en ?? ''));
const REGIONS = [
  ['頸', '^(Atlas|Axis|Third cervical vertebra|Seventh cervical vertebra)$', [75, 85, 15], .45, '頸神經根、臂神經叢、脊髓、迷走神經、肺尖、多裂肌'],
  ['腰', '^(First lumbar vertebra|Fifth lumbar vertebra|Sacrum)$', [130, 130, 15], .6, '脊髓與馬尾、腰神經根、多裂肌、腰方肌、腹直肌、腹橫肌、小面關節囊、肺底'],
  ['肩', '^(Right scapula|Right clavicle)$', [75, 40, 45], .82, '臂神經叢、腋神經、肩胛上神經、肺、旋轉肌腱與滑囊、盂唇'],
  ['肘', '^(Right ulna|Right radius)$', [45, 45, 60], .97, '正中神經、尺神經、橈神經、副韌帶'],
  ['腕手', '^(Right capitate|Right distal phalanx of right middle finger|Distal phalanx of right middle finger|Distal phalanx of right thumb)$', [50, 50, 50], .9, '正中神經、尺神經、橈神經淺支、腕部韌帶'],
  ['髖', '^(Right hip bone)$', [90, 90, 90], .3, '坐骨神經、股神經、股外側皮神經、滑囊、盂唇、髖關節韌帶'],
  ['膝', '^(Right patella)$', [75, 140, 110], .5, '脛神經、腓總神經、半月板、十字韌帶、副韌帶、髕腱'],
  ['小腿', '^(Right tibia)$', [70, 70, 10], .72, '脛神經、腓總神經、腓深神經、腓淺神經、腓腸神經'],
  ['足踝', '^(Right calcaneus|Right talus|Right first metatarsal bone)$', [45, 60, 40], .5, '脛神經、足底內外側神經、足底筋膜、踝部韌帶'],
].map(([name, re, pad, f, lack]) => {
  const b = byEn(re); if (!b.length) return null;
  const min = [0, 1, 2].map(i => Math.max(skin.min[i], Math.min(...b.map(m => m.min[i])) - pad[i]));
  const max = [0, 1, 2].map(i => Math.min(skin.max[i], Math.max(...b.map(m => m.max[i])) + pad[i]));
  return { name, min, max, f, lack };
}).filter(Boolean);
if (!REGIONS.length) REGIONS.push({ name: '假體', min: skin.min, max: skin.max, f: .5, lack: '' });

// ---- 狀態 ----
// p：目前位置（真人與模型各自的 mm 座標）；切換方向時三個切面都通過這一點。
const S = { photo: !!credit, plane: 'axial', p: [0, 0, 0], focus: 30, off: new Set(), o: null, d: null };
const pv = { x: 0, y: 0, k: 1, side: 1 }; // 畫面中心（mm）與縮放（螢幕 px/mm）
let V = REGIONS[0], c, size, res = null, cuts = [], img = null, px = null;
const ax = () => S.photo ? VIEWS[S.plane] : PLANES[S.plane];
const flip = () => !S.photo && PLANES[S.plane].vUp ? -1 : 1;

// ---- 3D ----
const box = $('v3'), renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.localClippingEnabled = true; box.append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, 1, 10000); cam.up.set(0, 0, 1);
scene.background = new THREE.Color('#1c2227');
const ctl = new OrbitControls(cam, renderer.domElement);
const lamp = new THREE.DirectionalLight(0xffffff, 2); cam.add(lamp);
scene.add(cam, new THREE.HemisphereLight(0xffffff, 0x555566, 1.6));
const clip = new THREE.Plane();
const objs = meshes.map(m => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3)); g.setIndex(new THREE.BufferAttribute(m.idx, 1)); g.computeVertexNormals();
  const o = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: SYS[m.system][1], side: THREE.DoubleSide, transparent: m === skin, opacity: m === skin ? .18 : 1, depthWrite: m !== skin }));
  o.userData = m; scene.add(o); return o;
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false }));
const beam = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false }));
const dotM = new THREE.Mesh(new THREE.SphereGeometry(3), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
beam.renderOrder = dotM.renderOrder = 9; beam.frustumCulled = false; beam.visible = dotM.visible = false; scene.add(quad, beam, dotM);
const draw3 = () => renderer.render(scene, cam); ctl.addEventListener('change', draw3);
// 真人位置 → 模型位置：上下用骨骼標記，前後左右用該肢段外輪廓的比例。只是概略。
function modelPos() {
  if (!S.photo) return S.p;
  const { box: b, p } = PR[V.name], z = toModelZ(S.p[2], V.name);
  const off = l => Math.max(l[0] - c[0], c[0] - l[1], 0) + Math.max(l[2] - c[1], c[1] - l[3], 0);
  const m = sliceMesh(skin, 'axial', toModelZ(p[2], V.name)).filter(l => l.pts.length > 20)
    .map(l => { const x = l.pts.map(q => q[0]), y = l.pts.map(q => q[1]); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; })
    .sort((a, b) => off(a) - off(b) || (b[1] - b[0]) - (a[1] - a[0]))[0];
  const lin = (v, a, b, p, q) => p + (v - a) / (b - a) * (q - p);
  return [lin(S.p[0], b[0], b[1], m[0], m[1]), lin(S.p[1], b[2], b[3], m[2], m[3]), z];
}
function sync3() {
  const { n, u, v } = PLANES[S.plane], p = [...c]; p[n] = modelPos()[n]; quad.position.set(...p);
  const x = new THREE.Vector3().setComponent(u, 1), y = new THREE.Vector3().setComponent(v, 1);
  quad.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  quad.scale.set(V.max[u] - V.min[u], V.max[v] - V.min[v], 1);
  const s = n === 1 ? 1 : -1; // 冠狀面移除前側，其餘移除上側／左側
  clip.normal.set(0, 0, 0).setComponent(n, s); clip.constant = -s * p[n];
  for (const o of objs) { o.visible = !S.off.has(o.userData.system); o.material.clippingPlanes = $('clip').checked ? [clip] : null; }
  draw3();
}

// ---- 切面影像 ----
const sheets = new Map(); // 只保留最近 3 張拼接圖的解碼結果，避免手機記憶體不足
function sheet(view, k) {
  const { key, per, count, w, h, down } = VIEWS[view], id = `${key}_${k}`; let s = sheets.get(id);
  sheets.delete(id);
  s ??= fetch(`data/vh/${id}.webp`).then(r => { if (!r.ok) throw r.status; return r.blob(); }).then(async b => {
    const all = await createImageBitmap(b), n = Math.min(per, count - k * per);
    const t = await Promise.all(Array.from({ length: n }, (_, i) => createImageBitmap(all, down ? 0 : i * w, down ? i * h : 0, w, h))); all.close(); return t;
  });
  sheets.set(id, s); s.catch(() => sheets.delete(id));
  while (sheets.size > 3) { const [old, v] = sheets.entries().next().value; sheets.delete(old); v.then(t => t.forEach(b => b !== img && b.close()), () => {}); }
  return s;
}
async function loadSlice() {
  px = null;
  if (!S.photo) {
    img = null; cuts = meshes.filter(m => !S.off.has(m.system)).map(m => ({ m, loops: sliceMesh(m, S.plane, S.p[PLANES[S.plane].n]) })).filter(x => x.loops.length)
      .sort((a, b) => ORDER.indexOf(a.m.system) - ORDER.indexOf(b.m.system));
    return draw2();
  }
  const view = S.plane, a = VIEWS[view], at = S.p[a.n], i = Math.round((at - a.first) / a.step), slow = setTimeout(() => text('tip', '載入切片中…'), 150);
  const mine = () => S.photo && S.plane === view && S.p[a.n] === at; // 等待期間可能已換到別張
  try {
    const t = await sheet(view, Math.floor(i / a.per));
    if (mine()) { img = t[i % a.per]; text('tip', view === 'axial' && missing(at) ? '官方原始資料缺這一段（12 mm）' : ''); draw2(); }
  } catch { if (mine()) text('tip', '切片載入失敗，請再移動一次。'); } finally { clearTimeout(slow); }
}
const pixel = (x, y) => { // 輸入 mm
  const a = VIEWS[S.plane]; x = Math.round(x / a.px); y = Math.round((y - a.v0) / a.px);
  if (!px || x < 0 || y < 0 || x >= a.w || y >= a.h) return [0, 0, 0]; const i = (y * a.w + x) * 4; return px.data.slice(i, i + 3);
};
function readPixels() {
  if (px || !img) return; const t = new OffscreenCanvas(img.width, img.height).getContext('2d');
  t.drawImage(img, 0, 0); px = t.getImageData(0, 0, img.width, img.height);
}

const cv = $('cv'), g = cv.getContext('2d');
const toS = q => [(q[0] - pv.x) * pv.k + cv.clientWidth / 2, flip() * (q[1] - pv.y) * pv.k + cv.clientHeight / 2];
const toW = (x, y) => [(x - cv.clientWidth / 2) / pv.k + pv.x, flip() * (y - cv.clientHeight / 2) / pv.k + pv.y];
function draw2() {
  const r = devicePixelRatio, W = cv.clientWidth, H = cv.clientHeight, k = pv.k, { u, v } = ax();
  cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0);
  if (S.photo) {
    const a = VIEWS[S.plane]; if (img) g.drawImage(img, ...toS([0, a.v0]), a.w * a.px * k, a.h * a.px * k);
    if (v === 2) { const y = toS([0, 2430])[1]; if (12 * k > 14) { g.fillStyle = '#a3b0ba'; g.font = '12px system-ui'; g.textAlign = 'center'; g.fillText('官方原始資料缺 12 mm', W / 2, y + 4); } }
  } else for (const { m, loops } of cuts) {
    const path = ls => { const p = new Path2D(); for (const l of ls) { l.pts.forEach((q, i) => p[i ? 'lineTo' : 'moveTo'](...toS(q))); if (l.closed) p.closePath(); } return p; };
    if (m === skin) { g.fillStyle = '#e9d58f'; for (const l of loops) g.fill(path([l])); } // 底色代表脂肪等未建模組織
    const p = path(loops.filter(l => l.closed)); g.fillStyle = SYS[m.system][1]; g.strokeStyle = '#0009'; g.lineWidth = .7; g.fill(p, 'evenodd'); g.stroke(p);
  }
  g.fillStyle = '#fff'; g.strokeStyle = '#000a'; g.lineWidth = 3; g.font = '14px system-ui'; g.textAlign = 'center';
  const label = (t, x, y) => { g.strokeText(t, x, y); g.fillText(t, x, y); };
  const L = { axial: ['右', '左', '前', '後'], coronal: ['右', '左', '頭', '腳'], sagittal: ['前', '後', '頭', '腳'] }[S.plane];
  label(L[0], 14, H / 2); label(L[1], W - 14, H / 2); label(L[2], W / 2, 20); label(L[3], W / 2, H - 10);
  const bar = 50 * k > W / 3 ? 10 : 50; g.fillRect(W - 14 - bar * k, H - 14, bar * k, 2); label(`${bar} mm`, W - 14 - bar * k / 2, H - 20);
  if (res) {
    const at = t => toS([res.surface[u] + res.dir[u] * t, res.surface[v] + res.dir[v] * t]);
    g.lineWidth = 2; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(...at(-15)); g.lineTo(...at(100)); g.stroke();
    const flat = Math.abs(res.dir[u]) > Math.abs(res.dir[v]); // 橫向時數字放在線下方
    g.textAlign = flat ? 'center' : 'left'; g.font = '12px system-ui'; g.strokeStyle = '#000a'; g.lineWidth = 3;
    for (let t = 0; t <= 100; t += 10) { const [x, y] = at(t); g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); if (t % 20 === 0 && 20 * k > 22) flat ? label(t, x, y + 18) : label(t, x + 7, y + 4); }
    g.lineWidth = 4; g.strokeStyle = '#000'; g.beginPath(); g.arc(...at(S.focus), 8, 0, 7); g.stroke(); g.lineWidth = 2; g.strokeStyle = '#ffd24a'; g.stroke();
  }
}

// ---- 探頭 ----
const sw = s => { const e = el('span', { className: 'sw' }); e.style.background = SYS[s][1]; return e; };
const note = t => el('p', { textContent: t });
function measure() {
  const { u, v } = ax(), out = $('layers'); res = null; $('near').replaceChildren();
  if (S.o && S.photo) {
    readPixels(); const at = t => pixel(S.o[u] + S.d[u] * t, S.o[v] + S.d[v] * t), t0 = findSkin(at);
    if (t0 !== null) res = { surface: S.o.map((x, i) => x + S.d[i] * t0), dir: S.d };
  } else if (S.o) res = probe(meshes, skin, S.o, S.d);
  beam.visible = dotM.visible = !!res && !S.photo;
  if (!res) { out.replaceChildren(note(S.o ? '沒有碰到體表，請從身體邊緣重新拖曳。' : '')); return; }
  const F = res.surface.map((x, i) => x + res.dir[i] * S.focus); S.p[u] = F[u]; S.p[v] = F[v]; // 切換方向時通過焦點
  if (S.photo) return strip(out);
  beam.geometry.setFromPoints([new THREE.Vector3(...res.surface.map((x, i) => x - res.dir[i] * 20)), new THREE.Vector3(...F)]); dotM.position.set(...F);
  const layers = res.layers.filter(l => l.from < 100);
  out.replaceChildren(el('div', { className: 'chips' }, ...layers.map(l => el('button', { className: l.from <= S.focus && S.focus <= l.to ? 'hit' : '', onclick: () => setFocus(Math.round((l.from + Math.min(100, l.to)) / 2)) },
    sw(l.mesh.system), `${l.mesh.name} ${l.from.toFixed(0)}–${l.to.toFixed(0)}`))));
  const w = nearby(meshes.filter(m => SYS[m.system][2]), F, 10);
  $('near').replaceChildren(note((w.length ? '焦點 10 mm 內：' + w.map(x => `${x.mesh.name} ${x.dist.toFixed(0)} mm`).join('、') : '焦點 10 mm 內沒有模型收錄的血管或臟器') + `。模型缺少：${V.lack}。模型的皮膚位置不準，深度請用真人切片量。`));
}
function strip(out) { // 沿探頭方向的放大圖：左緣 = 體表，與下方滑桿對齊
  const { u, v, px: mm, v0 } = VIEWS[S.plane], D = 100, W = $('dock').clientWidth - 24 || 400, H = 84, k = W / D, r = Math.min(devicePixelRatio, 2);
  const s = el('canvas', { width: W * r, height: H * r }), q = s.getContext('2d'); s.style.cssText = `width:${W}px;height:${H}px`; q.scale(r, r); q.save();
  q.translate(0, H / 2); q.scale(k * mm, k * mm); q.rotate(-Math.atan2(res.dir[v], res.dir[u])); q.translate(-res.surface[u] / mm, -(res.surface[v] - v0) / mm); q.drawImage(img, 0, 0); q.restore();
  q.fillStyle = '#000'; q.fillRect(S.focus * k - 2, 0, 4, H); q.fillStyle = '#ffd24a'; q.fillRect(S.focus * k - 1, 0, 2, H);
  const pick = e => { const b = s.getBoundingClientRect(); setFocus(Math.max(0, Math.min(D, Math.round((e.clientX - b.left) / b.width * D)))); };
  s.onclick = pick; out.replaceChildren(s);
}
function setFocus(v) { S.focus = v; $('focus').value = v; text('fv', `${v} mm`); measure(); draw2(); draw3(); }
function clear() { S.o = null; res = null; $('dock').hidden = true; beam.visible = dotM.visible = false; }

// ---- 影像上的操作：拖曳 = 放探頭；滾輪 = 換切片；雙指／Ctrl+滾輪 = 縮放；右鍵拖曳 = 平移 ----
const touch = new Map(); let start = null, grab = false;
const rel = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
const world = e => { const { n, u, v } = ax(), q = toW(...rel(e)), p = [0, 0, 0]; p[n] = S.p[n]; p[u] = q[0]; p[v] = q[1]; return p; };
function zoom(f, x, y) { const a = toW(x, y); pv.k = Math.min(30, Math.max(.3, pv.k * f)); const b = toW(x, y); pv.x += a[0] - b[0]; pv.y += a[1] - b[1]; draw2(); }
function pan(dx, dy) { pv.x -= dx / pv.k; pv.y -= flip() * dy / pv.k; draw2(); }
function under(e) {
  if (S.photo) return;
  const { u, v } = ax(), w = world(e), q = [w[u], w[v]], inside = l => l.pts.reduce((s, a, i) => {
    const b = l.pts[(i + 1) % l.pts.length]; return (a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0] ? !s : s; }, false);
  text('tip', cuts.filter(x => x.loops.filter(l => l.closed && inside(l)).length % 2).map(x => x.m.name).reverse().slice(0, 3).join('、'));
}
cv.onpointerdown = e => { $('menu').open = false; cv.setPointerCapture(e.pointerId); touch.set(e.pointerId, rel(e)); grab = e.button === 2 || e.shiftKey; start = touch.size > 1 || grab ? null : world(e); };
cv.onpointermove = e => {
  under(e); const old = touch.get(e.pointerId); if (!old) return; const now = rel(e); touch.set(e.pointerId, now);
  if (grab) return pan(now[0] - old[0], now[1] - old[1]);
  if (touch.size > 1) {
    const o = [...touch].find(([id]) => id !== e.pointerId)[1], dist = q => Math.hypot(q[0] - o[0], q[1] - o[1]);
    pan((now[0] - old[0]) / 2, (now[1] - old[1]) / 2); return zoom(dist(now) / Math.max(1, dist(old)), (now[0] + o[0]) / 2, (now[1] + o[1]) / 2);
  }
  if (!start || (S.photo && !img)) return; const w = world(e), d = w.map((x, i) => x - start[i]), l = Math.hypot(...d); if (l < 3 || l * pv.k < 12) return;
  S.o = start; S.d = d.map(x => x / l); measure(); draw2(); draw3();
};
cv.onpointerup = cv.onpointercancel = e => { touch.delete(e.pointerId); grab = false; start = null; if (S.o && $('dock').hidden) { $('dock').hidden = false; measure(); draw2(); } };
cv.oncontextmenu = e => e.preventDefault();
let roll = 0;
cv.addEventListener('wheel', e => {
  e.preventDefault(); if (e.ctrlKey || e.metaKey) return zoom(Math.exp(-e.deltaY / 200), ...rel(e));
  roll += e.deltaMode ? e.deltaY * 30 : e.deltaY; const s = Math.trunc(roll / 40); if (!s) return; roll -= s * 40;
  const r = $('pos'), up = r.classList.contains('up') ? -1 : 1; r.value = +r.value + Math.max(-3, Math.min(3, s)) * up * r.step; go(+r.value);
}, { passive: false });

// ---- 控制 ----
function go(x) { clear(); S.p[ax().n] = x; showPos(); loadSlice(); draw2(); sync3(); }
function showPos() { const { n } = ax(), r = $('pos'); text('posv', `${Math.round((S.p[n] - +r.min) / (r.max - r.min) * 100)}%`); r.setAttribute('aria-valuetext', $('posv').textContent); }
function setPlane(p) {
  S.plane = p; clear(); const { n, u, v } = ax(), r = $('pos'), W = cv.clientWidth, H = cv.clientHeight;
  let lo, hi, step = 1;
  if (S.photo) {
    const R = PR[V.name], h = R.w / 2; step = VIEWS[p].step;
    [lo, hi] = n === 2 ? R.z : [R.p[n] - h, R.p[n] + h]; lo = snap(p, lo); hi = snap(p, hi); S.p[n] = Math.max(lo, Math.min(hi, snap(p, S.p[n])));
    Object.assign(pv, { x: R.p[u], y: v === 2 ? (R.z[0] + R.z[1]) / 2 : R.p[v], k: v === 2 ? Math.min(W / R.w, H / (R.z[1] - R.z[0])) : Math.min(W, H) / R.w });
  } else {
    lo = Math.floor(V.min[n]); hi = Math.ceil(V.max[n]); S.p[n] = Math.round(Math.max(lo, Math.min(hi, S.p[n])));
    Object.assign(pv, { x: c[u], y: c[v], k: Math.min(W / (V.max[u] - V.min[u]), H / (V.max[v] - V.min[v])) * .92 });
  }
  pv.side = Math.min(W, H); Object.assign(r, { min: lo, max: hi, step }); r.value = S.p[n];
  r.classList.toggle('up', !S.photo && p === 'axial'); // 模型的 z 往上遞增，滑桿上端固定為頭側
  const E = { axial: ['頭', '腳'], coronal: ['前', '後'], sagittal: ['右', '左'] }[p]; text('e0', E[0]); text('e1', E[1]);
  for (const b of $('planes').children) b.setAttribute('aria-pressed', b.dataset.p === p);
  img = null; text('tip', ''); showPos(); draw2(); loadSlice(); sync3();
}
function setMode(photo) {
  S.photo = photo && !!PR[V.name]; $('mp').setAttribute('aria-pressed', S.photo); $('mm').setAttribute('aria-pressed', !S.photo);
  S.p = S.photo ? [...PR[V.name].p] : [c[0], c[1], V.min[2] + V.f * (V.max[2] - V.min[2])]; setPlane(S.plane);
}
function setRegion(r) {
  V = r; c = r.min.map((x, i) => (x + r.max[i]) / 2); size = Math.max(...r.max.map((x, i) => x - r.min[i]));
  for (const b of $('regions').children) b.setAttribute('aria-pressed', b.textContent === r.name); text('now', r.name);
  ctl.target.set(...c); cam.position.set(c[0] - size * .5, c[1] - size * 1.9, c[2] + size * .7); cam.near = size / 50; cam.updateProjectionMatrix(); ctl.update();
  setMode(S.photo);
}
for (const [p, t] of [['axial', '水平'], ['coronal', '冠狀'], ['sagittal', '矢狀']]) { const b = el('button', { textContent: t, onclick: () => setPlane(p) }); b.dataset.p = p; $('planes').append(b); }
for (const r of REGIONS) $('regions').append(el('button', { textContent: r.name, onclick: () => { setRegion(r); $('menu').open = false; } }));
for (const s of ORDER.filter(s => meshes.some(m => m.system === s))) {
  const i = el('input', { type: 'checkbox', checked: true, onchange: () => { S.off[i.checked ? 'delete' : 'add'](s); if (!S.photo) loadSlice(); sync3(); } });
  $('sys').append(el('label', {}, i, sw(s), SYS[s][0]));
}
$('pos').oninput = e => go(+e.target.value);
$('mp').onclick = () => { setMode(true); $('menu').open = false; }; $('mm').onclick = () => { setMode(false); $('menu').open = false; }; $('mp').disabled = !credit;
$('clip').onchange = sync3; $('focus').oninput = e => setFocus(+e.target.value); $('close').onclick = () => { clear(); draw2(); draw3(); };
new ResizeObserver(() => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw3(); }).observe(box);
new ResizeObserver(() => { const s = Math.min(cv.clientWidth, cv.clientHeight); if (s && pv.side) pv.k *= s / pv.side; pv.side = s; if (res && S.photo) strip($('layers')); draw2(); }).observe(cv);
setRegion(REGIONS.find(r => r.name === '腰') ?? V);
