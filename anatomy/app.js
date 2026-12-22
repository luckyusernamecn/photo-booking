import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { PLANES, makeMesh, sliceMesh, probe, nearby } from './core.js';
import { MM, STEP, PHOTO_REGIONS as PR, toModelZ, findSkin } from './photo.js';
import { phantom } from './phantom.js';

const SYS = { // 由大到小的繪製順序；warn = 需要避開的結構
  skin: ['皮膚', '#d9b59a'], muscle: ['肌肉', '#b5483f'], organ: ['臟器', '#a37bb8', 1], 
  bone: ['骨骼', '#ece3c8'], cartilage: ['軟骨、椎間盤', '#6fc3b0'], ligament: ['韌帶、肌腱', '#8ad05f'],
  vein: ['靜脈', '#4f7fe0', 1], artery: ['動脈', '#ff4a4a', 1], nerve: ['神經', '#ffd24a', 1],
};
const ORDER = Object.keys(SYS), $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

async function load() {
  const r = await fetch('data/manifest.json').catch(() => null);
  if (!r?.ok) return { meshes: phantom(), note: '目前顯示的是幾何測試假體（同心圓柱），不是人體，不能用來參考治療深度。' };
  $('warn').textContent = '載入人體模型中（約 22 MB）…';
  const man = await r.json(), buf = await (await fetch('data/' + man.bin)).arrayBuffer();
  return {
    note: '資料來自兩位成年男性，深度不等於你的病人。', credit: man.credit,
    meshes: man.structures.map(s => makeMesh({ ...s, name: s.zh ?? s.en }, new Float32Array(buf, s.vOffset, s.vCount * 3), new Uint32Array(buf, s.iOffset, s.iCount))),
  };
}
const { meshes, note, credit } = await load();
$('warn').textContent = note + ' 僅供學習；實際治療深度須以超音波在病人身上量測。';
$('credit').textContent = credit ? `3D 模型：${credit}。真人切片：U.S. National Library of Medicine, Visible Human Project（經裁切、翻轉、壓縮）。` : '';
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
let V = REGIONS[0], c, size;
const S = { photo: !!credit, n: 0, pan: false, plane: 'axial', at: 0, focus: 30, off: new Set(), o: null, d: null };
const shown = () => meshes.filter(m => !S.off.has(m.system));

// ---- 3D ----
const box = $('v3'), renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); box.append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, 1, 10000); cam.up.set(0, 0, 1);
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
function sync3() {
  const { n, u, v } = PLANES[S.photo ? 'axial' : S.plane], p = [...c]; p[n] = S.photo ? toModelZ(S.n, V.name) : S.at; quad.position.set(...p);
  const x = new THREE.Vector3().setComponent(u, 1), y = new THREE.Vector3().setComponent(v, 1);
  quad.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
  quad.scale.set(V.max[u] - V.min[u], V.max[v] - V.min[v], 1);
  const s = n === 1 ? 1 : -1; // 冠狀面移除前側，其餘移除上側／左側
  clip.normal.set(0, 0, 0).setComponent(n, s); clip.constant = -s * quad.position.getComponent(n);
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
// ---- 真人切片 ----
const img = new Image(), pv = {}; let px = null;
img.onload = () => {
  const t = new OffscreenCanvas(img.width, img.height).getContext('2d', { willReadFrequently: true });
  $('tip').textContent = ''; t.drawImage(img, 0, 0); px = t.getImageData(0, 0, img.width, img.height); measure(); draw2();
};
img.onerror = () => { px = null; failed(); };
const packs = {}, index = credit && fetch('data/vh/index.json').then(r => r.json());
const failed = () => { $('tip').textContent = '這張切片載入失敗，請再移動一次滑桿。'; };
async function loadPhoto() {
  px = null; S.o = null; const n = S.n; $('tip').textContent = '載入切片中…';
  try {
    const [p, off, len] = (await index)[n];
    packs[p] ??= fetch(`data/vh/${p}.bin`).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); });
    const buf = await packs[p].catch(e => { delete packs[p]; throw e; });
    if (n !== S.n || !S.photo) return; // 等待期間已換到別張
    URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(new Blob([buf.slice(off, off + len)], { type: 'image/webp' }));
  } catch { failed(); }
}
const pixel = (x, y) => { x = Math.round(x); y = Math.round(y); if (!px || x < 0 || y < 0 || x >= px.width || y >= px.height) return [0, 0, 0]; const i = (y * px.width + x) * 4; return px.data.slice(i, i + 3); };
const along = t => pixel(S.o[0] + S.d[0] * t / MM, S.o[1] + S.d[1] * t / MM);
function measurePhoto() {
  const L = $('layers'); res = null; $('near').replaceChildren(el('p', { textContent: '真人切片沒有逐一標註，請自己辨認神經與血管。' }));
  if (!S.o || !px) return L.replaceChildren(el('p', { textContent: '尚未放置探頭。' }));
  const t0 = findSkin(along); if (t0 === null) return L.replaceChildren(el('p', { textContent: '找不到體表，請從身體邊緣重新拖曳。' }));
  res = { surface: [S.o[0] + S.d[0] * t0 / MM, S.o[1] + S.d[1] * t0 / MM], dir: S.d.map(x => x / MM) };
  const D = 100, W = 312, H = 120, k = W / D, s = el('canvas', { width: W * 2, height: H * 2 }), q = s.getContext('2d');
  s.style.cssText = 'width:100%;cursor:pointer'; q.scale(2, 2); q.save(); q.beginPath(); q.rect(0, 0, W, H - 20); q.clip();
  q.translate(0, (H - 20) / 2); q.scale(k * MM, k * MM); q.rotate(-Math.atan2(S.d[1], S.d[0])); q.translate(-res.surface[0], -res.surface[1]); q.drawImage(img, 0, 0); q.restore();
  q.fillStyle = '#e8ecef'; q.font = '11px system-ui'; q.textAlign = 'center';
  for (let t = 0; t <= D; t += 10) { q.fillRect(t * k, H - 20, 1, t % 20 ? 4 : 7); if (t % 20 === 0) q.fillText(t, Math.min(W - 10, Math.max(4, t * k)), H - 3); }
  q.fillStyle = '#000'; q.fillRect(S.focus * k - 1.5, 0, 3, H - 20); q.fillStyle = '#fff'; q.fillRect(S.focus * k - .5, 0, 1, H - 20);
  s.onclick = e => { const b = s.getBoundingClientRect(); setFocus(Math.round((e.clientX - b.left) / b.width * D)); };
  L.replaceChildren(el('p', { textContent: '路徑放大圖：左緣是體表，往右越深（mm）。點一下組織就能讀出深度。' }), s);
}
function drawPhoto(W, H) {
  T = { to: q => [(q[0] - pv.x) * pv.k + W / 2, (q[1] - pv.y) * pv.k + H / 2], from: (x, y) => [(x - W / 2) / pv.k + pv.x, (y - H / 2) / pv.k + pv.y] };
  if (px) g.drawImage(img, ...T.to([0, 0]), img.width * pv.k, img.height * pv.k);
  return pv.k / MM; // 螢幕 px / mm
}
function draw2() {
  const r = devicePixelRatio, W = cv.clientWidth, H = cv.clientHeight; cv.width = W * r; cv.height = H * r; g.setTransform(r, 0, 0, r, 0, 0);
  const { u, v, vUp } = PLANES[S.plane], k = Math.min(W / (V.max[u] - V.min[u]), H / (V.max[v] - V.min[v])) * .92;
  let mm = k; const cu = c[u], cvv = c[v], f = vUp ? -1 : 1;
  T = { to: q => [W / 2 + (q[0] - cu) * k, H / 2 + f * (q[1] - cvv) * k], from: (x, y) => [(x - W / 2) / k + cu, f * (y - H / 2) / k + cvv] };
  if (S.photo) mm = drawPhoto(W, H);
  else for (const { m, loops } of cuts) {
    if (m === skin) for (const l of loops) { // 皮膚輪廓內先塗底色，代表脂肪等未建模組織
      g.fillStyle = '#e9d58f'; g.beginPath(); l.pts.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](...T.to(q))); g.fill();
    }
    const p = new Path2D(), open = new Path2D();
    for (const l of loops) { const t = l.closed ? p : open; l.pts.forEach((q, i) => t[i ? 'lineTo' : 'moveTo'](...T.to(q))); if (l.closed) t.closePath(); }
    g.fillStyle = SYS[m.system][1]; g.strokeStyle = '#0009'; g.lineWidth = .7; g.fill(p, 'evenodd'); g.stroke(p); g.strokeStyle = SYS[m.system][1]; g.stroke(open);
  }
  g.fillStyle = '#e8ecef'; g.font = '14px system-ui'; g.textAlign = 'center';
  const L = { axial: ['右', '左', '前', '後'], coronal: ['右', '左', '上', '下'], sagittal: ['前', '後', '上', '下'] }[S.photo ? 'axial' : S.plane];
  g.fillText(L[0], 14, H / 2); g.fillText(L[1], W - 14, H / 2); g.fillText(L[2], W / 2, 42); g.fillText(L[3], W / 2, H - 10);
  const bar = 50 * mm > W / 2 ? 10 : 50; g.fillRect(W - 24 - bar * mm, H - 24, bar * mm, 2); g.fillText(`${bar} mm`, W - 24 - bar * mm / 2, H - 30);
  if (res) {
    const at = t => T.to((S.photo ? [0, 1] : [u, v]).map(a => res.surface[a] + res.dir[a] * t));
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
  if (S.photo) { beam.visible = dotM.visible = false; return measurePhoto(); }
  res = S.o && probe(meshes, skin, S.o, S.d); beam.visible = dotM.visible = !!res;
  if (!res) { for (const id of ['layers', 'near']) $(id).replaceChildren(el('p', { textContent: S.o ? '這條路徑沒有碰到體表，請重新拖曳。' : '尚未放置探頭。' })); return; }
  const at = t => res.surface.map((x, i) => x + res.dir[i] * t), F = at(S.focus);
  beam.geometry.setFromPoints([new THREE.Vector3(...at(-20)), new THREE.Vector3(...F)]); dotM.position.set(...F);
  const tb = el('table', {}, el('tr', {}, el('th', { textContent: '組織' }), el('th', { className: 'n', textContent: '深度 mm' }), el('th', { className: 'n', textContent: '厚 mm' })));
  for (const l of res.layers) tb.append(el('tr', { className: l.from <= S.focus && S.focus <= l.to ? 'hit' : '' }, el('td', {}, sw(l.mesh.system), l.mesh.name),
    el('td', { className: 'n', textContent: `${l.from.toFixed(0)}–${l.to.toFixed(0)}` }), el('td', { className: 'n', textContent: (l.to - l.from).toFixed(0) })));
  $('layers').replaceChildren(tb, el('p', { textContent: '底色標示的是焦點所在組織。表中未列的深度，是皮下脂肪、筋膜或模型沒有的結構。' }));
  if (res.unreliable.length) $('layers').append(el('p', { textContent: '模型不封閉、無法判定深度：' + res.unreliable.map(m => m.name).join('、') }));
  const w = nearby(meshes.filter(m => SYS[m.system][2]), F, 10);
  $('near').replaceChildren(w.length ? el('table', {}, ...w.map(x => el('tr', {}, el('td', {}, sw(x.mesh.system), x.mesh.name), el('td', { className: 'n', textContent: x.dist.toFixed(0) + ' mm' }))))
    : el('p', { textContent: '模型中沒有找到。這不代表該處安全，見上方缺漏清單。' }));
}
const pt = e => { const b = cv.getBoundingClientRect(), q = T.from(e.clientX - b.left, e.clientY - b.top); if (S.photo) return q; const { n, u, v } = PLANES[S.plane], p = [0, 0, 0]; p[n] = S.at; p[u] = q[0]; p[v] = q[1]; return p; };
let start = null, grab = null;
function under(e) {
  if (S.photo) { $('tip').textContent = ''; return; }
  const p = pt(e), { u, v } = PLANES[S.plane], q = [p[u], p[v]], inside = l => l.pts.reduce((s, a, i) => {
    const b = l.pts[(i + 1) % l.pts.length]; return (a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0] ? !s : s; }, false);
  $('tip').textContent = cuts.filter(x => x.loops.filter(l => l.closed && inside(l)).length % 2).map(x => x.m.name).reverse().join('、');
}
cv.onpointerdown = e => { if (S.photo && (S.pan || e.button || e.shiftKey)) { grab = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); return; } start = pt(e); cv.setPointerCapture(e.pointerId); };
cv.onpointermove = e => { 
  if (grab) { pv.x -= (e.clientX - grab[0]) / pv.k; pv.y -= (e.clientY - grab[1]) / pv.k; grab = [e.clientX, e.clientY]; return draw2(); }
  under(e); if (!start) return; const d = pt(e).map((x, i) => x - start[i]); const l = Math.hypot(...d); if (l < (S.photo ? 3 / MM : 3)) return; S.o = start; S.d = d.map(x => x / l); measure(); draw2(); draw3(); };
cv.onpointerup = cv.onpointercancel = () => { start = grab = null; };
cv.oncontextmenu = e => e.preventDefault();
const zoom = (f, x = cv.clientWidth / 2, y = cv.clientHeight / 2) => { // 以 (x, y) 為中心縮放
  const a = T.from(x, y); pv.k = Math.min(8, Math.max(.15, pv.k * f)); pv.x = a[0] - (x - cv.clientWidth / 2) / pv.k; pv.y = a[1] - (y - cv.clientHeight / 2) / pv.k; draw2(); };
cv.addEventListener('wheel', e => { if (!S.photo) return; e.preventDefault(); const b = cv.getBoundingClientRect(); zoom(Math.exp(-e.deltaY / 500), e.clientX - b.left, e.clientY - b.top); }, { passive: false });
$('zin').onclick = () => zoom(1.4); $('zout').onclick = () => zoom(1 / 1.4);
$('pan').onclick = () => { S.pan = !S.pan; $('pan').setAttribute('aria-pressed', S.pan); };

// ---- 控制 ----
function setRegion(r) {
  V = r; c = r.min.map((x, i) => (x + r.max[i]) / 2); size = Math.max(...r.max.map((x, i) => x - r.min[i]));
  for (const b of $('regions').children) b.setAttribute('aria-pressed', b.textContent === r.name);
  $('lack').textContent = r.lack ? `此區模型沒有收錄：${r.lack}。` : '';
  ctl.target.set(...c); cam.position.set(c[0] - size * .5, c[1] - size * 1.9, c[2] + size * .7); cam.near = size / 50; cam.updateProjectionMatrix(); ctl.update();
  setMode(S.photo);
}
function setMode(photo) {
  S.photo = photo && !!PR[V.name]; S.o = null; res = null;
  $('mp').setAttribute('aria-pressed', S.photo); $('mm').setAttribute('aria-pressed', !S.photo);
  for (const id of ['planes', 'lack', 'sysbox']) $(id).hidden = S.photo && id !== 'sysbox'; $('ptools').hidden = !S.photo;
  $('modehint').textContent = S.photo
    ? '真人冷凍切片，每 10 mm 一張，只有水平面。仰躺姿勢，背部與臀部受壓變扁。3D 上的黃色平面只是概略位置。'
    : '模型的皮膚位置不準（例如髕骨偏深），深度只能看相對順序，不能拿來選探頭。';
  if (!S.photo) { $('tip').textContent = ''; return setPlane(S.plane); }
  const [a, b, n, x, y, w] = PR[V.name];
  Object.assign(pv, { x, y, k: Math.min(cv.clientWidth, cv.clientHeight) / w });
  Object.assign($('pos'), { min: a, max: b, step: STEP }); $('pos').value = S.n = n;
  $('h2d').textContent = '真人水平切片（由腳往頭看）'; movedPhoto();
}
function movedPhoto() { $('posv').textContent = `切片 ${S.n}（數字越大越靠近腳）`; loadPhoto(); measure(); draw2(); sync3(); }
function setPlane(p) {
  S.plane = p; const { n } = PLANES[p]; S.o = null;
  Object.assign($('pos'), { step: .5, min: Math.floor(V.min[n]), max: Math.ceil(V.max[n]) }); $('pos').value = n === 2 ? V.min[2] + V.f * (V.max[2] - V.min[2]) : c[n]; S.at = +$('pos').value;
  for (const b of $('planes').children) b.setAttribute('aria-pressed', b.dataset.p === p);
  $('h2d').textContent = { axial: '水平面（由腳往頭看）', coronal: '冠狀面', sagittal: '矢狀面' }[p]; moved();
}
function moved() { $('posv').textContent = `${S.at} mm`; S.o = null; measure(); recut(); draw2(); sync3(); }
for (const [p, t] of [['axial', '水平'], ['coronal', '冠狀'], ['sagittal', '矢狀']]) { const b = el('button', { textContent: t, onclick: () => setPlane(p) }); b.dataset.p = p; $('planes').append(b); }
for (const r of REGIONS) $('regions').append(el('button', { textContent: r.name, onclick: () => setRegion(r) }));
$('pos').oninput = e => { if (S.photo) { S.n = +e.target.value; return movedPhoto(); } S.at = +e.target.value; moved(); };
$('mp').onclick = () => setMode(true); $('mm').onclick = () => setMode(false); $('mp').disabled = !credit;
$('clip').onchange = sync3;
function setFocus(v) { $('focus').value = v; S.focus = v; $('fv').textContent = `${S.focus} mm`; measure(); draw2(); draw3(); }
$('focus').oninput = e => setFocus(+e.target.value);
$('fv').textContent = '30 mm';
for (const s of ORDER.filter(s => meshes.some(m => m.system === s))) {
  const i = el('input', { type: 'checkbox', checked: true, onchange: () => { S.off[i.checked ? 'delete' : 'add'](s); recut(); draw2(); sync3(); } });
  $('sys').append(el('label', {}, i, ' ', sw(s), SYS[s][0]), el('br'));
}
new ResizeObserver(() => { if (!c) return; const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw2(); draw3(); }).observe(box);
setRegion(V);
