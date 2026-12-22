import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { PLANES, makeMesh, sliceMesh, probe, nearby } from './core.js';
import { phantom } from './phantom.js';

const SYS = { // 由大到小的繪製順序；warn = 需要避開的結構
  skin: ['皮膚', '#d9b59a'], muscle: ['肌肉', '#b5483f'], organ: ['臟器', '#a37bb8'], lung: ['肺', '#7fb7c9', 1],
  bone: ['骨骼', '#ece3c8'], cartilage: ['軟骨、椎間盤', '#6fc3b0'], ligament: ['韌帶、肌腱', '#8ad05f'],
  vein: ['靜脈', '#4f7fe0', 1], artery: ['動脈', '#ff4a4a', 1], nerve: ['神經', '#ffd24a', 1],
};
const ORDER = Object.keys(SYS), $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

async function load() {
  const r = await fetch('data/manifest.json').catch(() => null);
  if (!r?.ok) return { meshes: phantom(), note: '目前顯示的是幾何測試假體（同心圓柱），不是人體，不能用來參考治療深度。' };
  const man = await r.json(), buf = await (await fetch('data/' + man.bin)).arrayBuffer();
  return {
    note: man.note,
    meshes: man.structures.map(s => makeMesh(s, new Float32Array(buf, s.vOffset, s.vCount * 3), new Uint32Array(buf, s.iOffset, s.iCount))),
  };
}
const { meshes, note } = await load();
$('warn').textContent = note + ' 僅供學習；實際治療深度須以超音波在病人身上量測。';
const skin = meshes.find(m => m.system === 'skin');
const S = { plane: 'axial', at: 0, focus: 30, off: new Set(), o: null, d: null };
const shown = () => meshes.filter(m => !S.off.has(m.system));

// ---- 3D ----
const box = $('v3'), renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); box.append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, 1, 10000); cam.up.set(0, 0, 1);
const c = skin.min.map((x, i) => (x + skin.max[i]) / 2), size = Math.max(...skin.max.map((x, i) => x - skin.min[i]));
cam.position.set(c[0] + size * .7, c[1] - size * 1.7, c[2] + size * .4);
const ctl = new OrbitControls(cam, renderer.domElement); ctl.target.set(...c);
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
const dotM = new THREE.Mesh(new THREE.SphereGeometry(size / 90), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
beam.renderOrder = dotM.renderOrder = 9; beam.frustumCulled = false; beam.visible = dotM.visible = false; scene.add(quad, beam, dotM);
const draw3 = () => renderer.render(scene, cam); ctl.addEventListener('change', draw3);
function sync3() {
  const { n, u, v } = PLANES[S.plane], p = [...c]; p[n] = S.at; quad.position.set(...p);
  const x = new THREE.Vector3().setComponent(u, 1), y = new THREE.Vector3().setComponent(v, 1);
  quad.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  quad.scale.set((skin.max[u] - skin.min[u]) * 1.1, (skin.max[v] - skin.min[v]) * 1.1, 1);
  const s = n === 1 ? 1 : -1; // 冠狀面移除前側，其餘移除上側／左側
  clip.normal.set(0, 0, 0).setComponent(n, s); clip.constant = -s * S.at;
  renderer.clippingPlanes = []; renderer.localClippingEnabled = true;
  for (const o of objs) { o.visible = !S.off.has(o.userData.system); o.material.clippingPlanes = $('clip').checked ? [clip] : null; }
  draw3();
}

// ---- 2D ----
const cv = $('cv'), g = cv.getContext('2d'); let T, cuts = [];
function recut() {
  cuts = shown().map(m => ({ m, loops: sliceMesh(m, S.plane, S.at) })).filter(x => x.loops.length)
    .sort((a, b) => ORDER.indexOf(a.m.system) - ORDER.indexOf(b.m.system));
}
function draw2() {
  const r = devicePixelRatio, W = cv.clientWidth, H = cv.clientHeight; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0);
  const { u, v, vUp } = PLANES[S.plane], k = Math.min(W / (skin.max[u] - skin.min[u]), H / (skin.max[v] - skin.min[v])) * .84;
  const cu = c[u], cvv = c[v], f = vUp ? -1 : 1;
  T = { to: q => [W / 2 + (q[0] - cu) * k, H / 2 + f * (q[1] - cvv) * k], from: (x, y) => [(x - W / 2) / k + cu, f * (y - H / 2) / k + cvv] };
  for (const { m, loops } of cuts) {
    const p = new Path2D(), open = new Path2D();
    for (const l of loops) { const t = l.closed ? p : open; l.pts.forEach((q, i) => t[i ? 'lineTo' : 'moveTo'](...T.to(q))); if (l.closed) t.closePath(); }
    g.fillStyle = SYS[m.system][1]; g.strokeStyle = '#0009'; g.lineWidth = .7; g.fill(p, 'evenodd'); g.stroke(p); g.strokeStyle = SYS[m.system][1]; g.stroke(open);
  }
  g.fillStyle = '#e8ecef'; g.font = '14px system-ui'; g.textAlign = 'center';
  const L = { axial: ['右', '左', '前', '後'], coronal: ['右', '左', '上', '下'], sagittal: ['前', '後', '上', '下'] }[S.plane];
  g.fillText(L[0], 14, H / 2); g.fillText(L[1], W - 14, H / 2); g.fillText(L[2], W / 2, 42); g.fillText(L[3], W / 2, H - 10);
  g.fillRect(W - 24 - 50 * k, H - 24, 50 * k, 2); g.fillText('50 mm', W - 24 - 25 * k, H - 30);
  if (res) {
    const at = t => T.to([u, v].map(a => res.surface[a] + res.dir[a] * t));
    g.lineWidth = 2; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(...at(-15)); g.lineTo(...at(130)); g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = '11px system-ui';
    for (let t = 0; t <= 120; t += 10) { const [x, y] = at(t); g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); if (t % 20 === 0) g.fillText(t, x + 7, y + 4); }
    g.lineWidth = 3; g.strokeStyle = '#000'; g.beginPath(); g.arc(...at(S.focus), 8, 0, 7); g.stroke(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
  }
}

// ---- 探頭 ----
let res = null;
const sw = s => { const e = el('span', { className: 'sw' }); e.style.background = SYS[s][1]; return e; };
function measure() {
  res = S.o && probe(meshes, skin, S.o, S.d); beam.visible = dotM.visible = !!res;
  if (!res) { for (const id of ['layers', 'near']) $(id).replaceChildren(el('p', { textContent: S.o ? '這條路徑沒有碰到體表，請重新拖曳。' : '尚未放置探頭。' })); return; }
  const at = t => res.surface.map((x, i) => x + res.dir[i] * t), F = at(S.focus);
  beam.geometry.setFromPoints([new THREE.Vector3(...at(-20)), new THREE.Vector3(...F)]); dotM.position.set(...F);
  const tb = el('table', {}, el('tr', {}, el('th', { textContent: '組織' }), el('th', { className: 'n', textContent: '深度 mm' }), el('th', { className: 'n', textContent: '厚 mm' })));
  for (const l of res.layers) tb.append(el('tr', { className: l.from <= S.focus && S.focus <= l.to ? 'hit' : '' }, el('td', {}, sw(l.mesh.system), l.mesh.name),
    el('td', { className: 'n', textContent: `${l.from.toFixed(0)}–${l.to.toFixed(0)}` }), el('td', { className: 'n', textContent: (l.to - l.from).toFixed(0) })));
  $('layers').replaceChildren(tb, el('p', { textContent: '底色標示的是焦點所在組織。表中未列的深度是皮下脂肪、筋膜或模型沒有的結構。' }));
  if (res.unreliable.length) $('layers').append(el('p', { textContent: '模型不封閉、無法判定深度：' + res.unreliable.map(m => m.name).join('、') }));
  const w = nearby(meshes.filter(m => SYS[m.system][2]), F, 10);
  $('near').replaceChildren(w.length ? el('table', {}, ...w.map(x => el('tr', {}, el('td', {}, sw(x.mesh.system), x.mesh.name), el('td', { className: 'n', textContent: x.dist.toFixed(0) + ' mm' }))))
    : el('p', { textContent: '模型中沒有找到。模型未收錄的分支不會出現在這裡，不代表該處安全。' }));
}
const pt = e => { const b = cv.getBoundingClientRect(), q = T.from(e.clientX - b.left, e.clientY - b.top), { n, u, v } = PLANES[S.plane], p = [0, 0, 0]; p[n] = S.at; p[u] = q[0]; p[v] = q[1]; return p; };
let start = null;
cv.onpointerdown = e => { start = pt(e); cv.setPointerCapture(e.pointerId); };
cv.onpointermove = e => { if (!start) return; const d = pt(e).map((x, i) => x - start[i]); if (Math.hypot(...d) < 3) return; S.o = start; S.d = d; measure(); draw2(); draw3(); };
cv.onpointerup = cv.onpointercancel = () => { start = null; };

// ---- 控制 ----
function setPlane(p) {
  S.plane = p; const { n } = PLANES[p]; S.at = c[n]; S.o = null;
  Object.assign($('pos'), { min: Math.floor(skin.min[n]), max: Math.ceil(skin.max[n]) }); $('pos').value = S.at; S.at = +$('pos').value;
  for (const b of $('planes').children) b.setAttribute('aria-pressed', b.dataset.p === p);
  $('h2d').textContent = { axial: '水平面（由腳往頭看）', coronal: '冠狀面', sagittal: '矢狀面' }[p]; moved();
}
function moved() { $('posv').textContent = `${S.at} mm`; if (S.o) S.o = null; measure(); recut(); draw2(); sync3(); }
for (const [p, t] of [['axial', '水平'], ['coronal', '冠狀'], ['sagittal', '矢狀']]) { const b = el('button', { textContent: t, onclick: () => setPlane(p) }); b.dataset.p = p; $('planes').append(b); }
$('pos').oninput = e => { S.at = +e.target.value; moved(); };
$('clip').onchange = sync3;
$('focus').oninput = e => { S.focus = +e.target.value; $('fv').textContent = `${S.focus} mm`; measure(); draw2(); draw3(); };
$('fv').textContent = '30 mm';
for (const s of ORDER.filter(s => meshes.some(m => m.system === s))) {
  const i = el('input', { type: 'checkbox', checked: true, onchange: () => { S.off[i.checked ? 'delete' : 'add'](s); recut(); draw2(); sync3(); } });
  $('sys').append(el('label', {}, i, ' ', sw(s), SYS[s][0]), el('br'));
}
new ResizeObserver(() => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw2(); draw3(); }).observe(box);
setPlane('axial');
