// ═══════════════════════════════════════════════════════════════
//  3D walk-through gallery (Three.js)
//  A ring-shaped white exhibition hall. Paintings hang on the walls,
//  in the same order as in the admin panel.
// ═══════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { loadContent, visiblePaintings, img, rupees, esc } from './content.js';
import { initUI, openPainting, isModalOpen } from './ui.js';

const $ = (id) => document.getElementById(id);
const isTouch = window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
if (isTouch) document.body.classList.add('is-touch');

// ── hall dimensions (metres) ──
const EYE = 1.62;        // eye height
const WALL_H = 4.4;      // wall height
const CORRIDOR = 6.5;    // corridor width
const SLOT = 3.8;        // wall space reserved per painting
const MIN_R = 10;        // minimum outer radius
const WALK = 2.6, RUN = 5.2;

let renderer, scene, camera, raycaster, C, P = [];
let Ri, Ro, Rm;
const items = [];        // one per painting
const pickables = [];    // meshes that can be clicked
const occluders = [];    // walls (block clicks through them)
let yaw = 0, pitch = 0;
const keys = {};
const joy = { x: 0, y: 0 };
let glide = null;
let tourIndex = -1;
let started = false;
let maxAniso = 4;

// ───────────────────────── boot ─────────────────────────
(async function boot() {
  try {
    C = await loadContent();
  } catch (e) {
    $('introStatus').textContent = 'Could not load the gallery. Please refresh.';
    console.error(e); return;
  }
  initUI(C);
  P = visiblePaintings(C);
  document.title = `3D Gallery — ${C.site.brandName}`;
  $('introTitle').textContent = C.gallery3d.hallTitle || C.site.brandName;
  $('introSub').textContent = C.gallery3d.hallSubtitle || '';
  $('hudTitle').textContent = C.gallery3d.hallTitle || C.site.brandName;

  if (!P.length) { $('introStatus').textContent = 'No paintings to show yet.'; return; }

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    $('introStatus').innerHTML = 'Your browser can\'t show 3D graphics. <a href="index.html#shop" style="color:var(--gold)">View the paintings here →</a>';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  $('stage').appendChild(renderer.domElement);

  // wait (max 2.5s) for fonts so wall labels use the right typeface
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]); } catch (e) { /* ignore */ }

  buildScene();
  bindInput();
  tourIndex = 0;
  setPose(viewPose(items[0], 0.9));
  updateTourLabel();
  renderer.setAnimationLoop(tick);
  window.addEventListener('resize', onResize);
})();

// ───────────────────────── scene ─────────────────────────
function buildScene() {
  const g3 = C.gallery3d;
  const wallColor = new THREE.Color(g3.wallColor || '#f4f2ee');
  scene = new THREE.Scene();
  scene.background = wallColor.clone();
  camera = new THREE.PerspectiveCamera(isTouch ? 72 : 62, window.innerWidth / window.innerHeight, 0.05, 300);
  camera.rotation.order = 'YXZ';
  raycaster = new THREE.Raycaster();

  // layout: paintings on the outer wall; if there are too many, alternate outer/inner walls
  const n = P.length;
  const outerOnly = n * SLOT <= 2 * Math.PI * MIN_R;
  if (outerOnly) { Ro = MIN_R; Ri = Ro - CORRIDOR; }
  else {
    const no = Math.ceil(n / 2), ni = Math.floor(n / 2);
    const riMin = Math.max(MIN_R - CORRIDOR, (ni * SLOT) / (2 * Math.PI));
    Ro = Math.max(riMin + CORRIDOR, (no * SLOT) / (2 * Math.PI));
    Ri = Ro - CORRIDOR;
  }
  Rm = (Ri + Ro) / 2;
  scene.fog = new THREE.Fog(wallColor, 9, Math.max(34, Ro * 2.2));

  // lights
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d3c9, 2.1));
  scene.add(new THREE.AmbientLight(0xffffff, 1.0));

  // walls, floor, ceiling
  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.95, side: THREE.BackSide });
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(Ro, Ro, WALL_H, 160, 1, true), wallMat);
  outer.position.y = WALL_H / 2; scene.add(outer); occluders.push(outer);
  const innerMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.95 });
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(Ri, Ri, WALL_H, 128, 1, true), innerMat);
  inner.position.y = WALL_H / 2; scene.add(inner); occluders.push(inner);

  const floorMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(g3.floorColor || '#cfcac2'), roughness: 0.45, map: floorTexture(Ro) });
  const floor = new THREE.Mesh(new THREE.RingGeometry(Ri, Ro, 200, 1), floorMat);
  floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.RingGeometry(Ri, Ro, 200, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = WALL_H; scene.add(ceil);

  // glowing light strips in the ceiling (like the reel)
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  [[Rm - 0.14, Rm + 0.14], [Ro - 0.75, Ro - 0.62], [Ri + 0.62, Ri + 0.75]].forEach(([a, b]) => {
    const s = new THREE.Mesh(new THREE.RingGeometry(a, b, 200, 1), glow);
    s.rotation.x = Math.PI / 2; s.position.y = WALL_H - 0.01; scene.add(s);
  });
  // skirting boards
  const skirt = new THREE.MeshStandardMaterial({ color: 0x9a948b, roughness: 0.8 });
  const so = new THREE.Mesh(new THREE.CylinderGeometry(Ro - 0.01, Ro - 0.01, 0.1, 160, 1, true), skirt.clone());
  so.material.side = THREE.BackSide; so.position.y = 0.05; scene.add(so);
  const si = new THREE.Mesh(new THREE.CylinderGeometry(Ri + 0.01, Ri + 0.01, 0.1, 128, 1, true), skirt);
  si.position.y = 0.05; scene.add(si);

  // hall title on the central pillar (only when the pillar has no paintings)
  if (outerOnly) {
    const tex = titleTexture(g3.hallTitle || C.site.brandName, g3.hallSubtitle || '');
    for (let j = 0; j < 3; j++) {
      const arc = Math.min(5, Ri * 1.4);
      const len = arc / (Ri + 0.03);
      const phiC = (j * 2 * Math.PI) / 3 + Math.PI / 3;
      const geo = new THREE.CylinderGeometry(Ri + 0.03, Ri + 0.03, arc / 4, 48, 1, true, phiC - len / 2, len);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      m.position.y = 2.9; scene.add(m);
    }
  }

  // paintings
  const manager = new THREE.LoadingManager();
  let loaded = 0;
  manager.onProgress = () => {};
  const loader = new THREE.TextureLoader(manager);
  loader.setCrossOrigin('anonymous');
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1b1916, roughness: 0.6 });
  const scale = Number(g3.paintingScale) || 1.25;

  P.forEach((p, k) => {
    const onOuter = outerOnly || k % 2 === 0;
    const theta = -(k * 2 * Math.PI) / n;
    const R = onOuter ? Ro - 0.14 : Ri + 0.03;
    const normal = new THREE.Vector3(onOuter ? -Math.cos(theta) : Math.cos(theta), 0, onOuter ? -Math.sin(theta) : Math.sin(theta));
    const group = new THREE.Group();
    group.position.set(R * Math.cos(theta), 0, R * Math.sin(theta));
    group.rotation.y = Math.atan2(normal.x, normal.z);
    scene.add(group);

    const long = Math.max(0.75, inchesLong(p.size) * 0.0254 * scale);
    const artMat = new THREE.MeshBasicMaterial({ color: 0xdedad3, toneMapped: false });
    const art = new THREE.Mesh(unitPlane, artMat);
    const frame = new THREE.Mesh(unitBox, frameMat);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.78 * 300 / 1024), new THREE.MeshBasicMaterial({ map: labelTexture(p) }));
    group.add(frame, art, label);
    [art, frame, label].forEach(m => { m.userData.idx = k; pickables.push(m); });

    const item = { p, group, art, frame, label, normal, long, w: 1, h: 1, cy: 1.7, onOuter, theta };
    items.push(item);
    setDims(item, 0.78); // portrait placeholder until the photo loads

    const done = () => {
      loaded++;
      const pct = Math.round((loaded / n) * 100);
      $('progressBar').style.width = pct + '%';
      $('introStatus').textContent = loaded < n ? `Hanging the paintings… ${loaded}/${n}` : 'Ready';
      if (loaded >= Math.min(n, 4)) enableEnter();
    };
    const apply = (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      artMat.map = tex; artMat.color.set(0xffffff); artMat.needsUpdate = true;
      const im = tex.image;
      if (im && im.width && im.height) setDims(item, im.width / im.height);
      done();
    };
    const src = p.images[0];
    loader.load(img(src, isTouch ? 1024 : 1600), apply, undefined, () => {
      // retry with the original URL, then fall back to a placeholder
      loader.load(src, apply, undefined, () => { artMat.map = placeholderTexture(p.title); artMat.color.set(0xffffff); artMat.needsUpdate = true; done(); });
    });
  });
  setTimeout(enableEnter, 7000); // never keep visitors waiting on a slow image
}

function setDims(item, aspect) {
  let w, h;
  if (aspect >= 1) { w = item.long; h = item.long / aspect; } else { h = item.long; w = item.long * aspect; }
  const s = Math.min(1, (WALL_H - 1.5) / h, (SLOT - 0.7) / w);
  w *= s; h *= s;
  const cy = Math.max(1.72, h / 2 + 0.8);
  item.w = w; item.h = h; item.cy = cy;
  item.art.scale.set(w, h, 1); item.art.position.set(0, cy, 0.05);
  item.frame.scale.set(w + 0.09, h + 0.09, 0.06); item.frame.position.set(0, cy, 0.015);
  item.label.position.set(Math.max(0, w / 2 - 0.39), cy - h / 2 - 0.3, 0.01);
}

function inchesLong(size) {
  const m = String(size || '').match(/(\d+(?:\.\d+)?)\s*["”″']*\s*[x×X*]\s*(\d+(?:\.\d+)?)/);
  return m ? Math.max(parseFloat(m[1]), parseFloat(m[2])) : 40;
}

// ───────────────────────── canvas textures ─────────────────────────
function fitText(g, text, maxW, size, weight, family) {
  let s = size;
  do { g.font = `${weight} ${s}px ${family}`; s -= 2; } while (g.measureText(text).width > maxW && s > 20);
  let t = text;
  while (g.measureText(t).width > maxW && t.length > 3) t = t.slice(0, -2) + '…';
  return t;
}
function labelTexture(p) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 300;
  const g = c.getContext('2d');
  g.fillStyle = '#fbfaf7'; g.fillRect(0, 0, 1024, 300);
  g.textBaseline = 'top';
  g.fillStyle = '#1d1a17';
  const title = fitText(g, p.title, 904, 80, 500, '"Cormorant Garamond", Georgia, serif');
  g.fillText(title, 60, 38);
  g.fillStyle = '#6d665e';
  g.font = '400 34px "DM Sans", system-ui, sans-serif';
  g.fillText([p.style, p.size].filter(Boolean).join('   ·   '), 62, 150);
  g.fillStyle = p.sold ? '#9a3b2f' : '#9a7440';
  g.font = '500 40px "DM Sans", system-ui, sans-serif';
  g.fillText(p.sold ? 'SOLD' : rupees(p.price), 62, 208);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  return t;
}
function titleTexture(title, sub) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512;
  const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#26221e';
  const spaced = String(title).toUpperCase().split('').join('  ');
  const t = fitText(g, spaced, 1900, 150, 500, '"Cormorant Garamond", Georgia, serif');
  g.fillText(t, 1024, 210);
  if (sub) {
    g.fillStyle = '#7b7369';
    g.fillText(fitText(g, sub, 1700, 56, 300, '"DM Sans", system-ui, sans-serif'), 1024, 380);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso;
  return tex;
}
function placeholderTexture(title) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 680;
  const g = c.getContext('2d');
  g.fillStyle = '#2a2622'; g.fillRect(0, 0, 512, 680);
  g.fillStyle = '#c9a46c'; g.textAlign = 'center';
  g.font = 'italic 40px "Cormorant Garamond", Georgia, serif';
  g.fillText(fitText(g, title, 440, 40, 'italic 400', '"Cormorant Garamond", Georgia, serif'), 256, 340);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function floorTexture(R) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
  const d = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < d.data.length; i += 4) { const v = 236 + Math.random() * 19; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(R / 1.5, R / 1.5);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ───────────────────────── camera poses & guided tour ─────────────────────────
function viewPose(item, extra = 0) {
  item.group.updateMatrixWorld(true);
  const center = item.group.localToWorld(new THREE.Vector3(0, item.cy, 0.05));
  const d = Math.min(CORRIDOR - 1.2, Math.max(2.4, item.h * 1.25 + 0.9) + extra);
  const pos = center.clone().addScaledVector(item.normal, d);
  pos.y = EYE;
  clampRadius(pos);
  const dx = center.x - pos.x, dz = center.z - pos.z;
  return { pos, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(center.y - EYE, Math.hypot(dx, dz)) * 0.8 };
}
function setPose(v) { camera.position.copy(v.pos); yaw = v.yaw; pitch = v.pitch; applyLook(); }

function goTo(k, open = false) {
  if (!items.length) return;
  tourIndex = ((k % items.length) + items.length) % items.length;
  const to = viewPose(items[tourIndex]);
  const from = camera.position.clone();
  const a0 = Math.atan2(from.z, from.x), a1 = Math.atan2(to.pos.z, to.pos.x);
  const da = wrapAngle(a1 - a0);
  const arcLen = Math.abs(da) * Rm + Math.abs(Math.hypot(to.pos.x, to.pos.z) - Math.hypot(from.x, from.z));
  glide = {
    r0: Math.hypot(from.x, from.z), r1: Math.hypot(to.pos.x, to.pos.z), a0, da,
    yaw0: yaw, dyaw: wrapAngle(to.yaw - yaw), pitch0: pitch, pitch1: to.pitch,
    t: 0, dur: Math.min(2.6, Math.max(0.9, arcLen / 6)), onEnd: open ? () => openArt(tourIndex) : null
  };
  updateTourLabel();
}
function openArt(k) {
  openPainting(items[k].p);
}
function updateTourLabel() {
  $('tourLabel').textContent = tourIndex < 0 ? 'Guided tour' : `${tourIndex + 1} / ${items.length} · ${items[tourIndex].p.title}`;
}
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function clampRadius(v) {
  const r = Math.hypot(v.x, v.z) || 0.0001;
  const rc = Math.min(Ro - 1.0, Math.max(Ri + 0.9, r));
  v.x *= rc / r; v.z *= rc / r;
}
function applyLook() { camera.rotation.set(pitch, yaw, 0); }

// ───────────────────────── input ─────────────────────────
function enableEnter() {
  const b = $('enterBtn');
  if (!b.disabled) return;
  b.disabled = false;
  b.addEventListener('click', () => { $('intro').classList.add('gone'); started = true; });
}

function bindInput() {
  const el = renderer.domElement;
  let down = null; // {x,y,t,id,moved}
  const lookSpeed = isTouch ? 0.0065 : 0.0042;

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (down) return; // one look-pointer at a time
    down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), id: e.pointerId, moved: false };
    $('hoverTip').classList.remove('show');
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  el.addEventListener('pointermove', (e) => {
    if (down && e.pointerId === down.id) {
      const dx = e.clientX - down.lx, dy = e.clientY - down.ly;
      down.lx = e.clientX; down.ly = e.clientY;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down.moved = true; el.classList.add('dragging'); }
      if (down.moved) {
        glide = null;
        yaw += dx * lookSpeed; pitch += dy * lookSpeed;
        pitch = Math.max(-1.1, Math.min(1.1, pitch));
        applyLook();
      }
    } else if (e.pointerType === 'mouse') {
      hover(e.clientX, e.clientY);
    }
  });
  const end = (e) => {
    if (!down || e.pointerId !== down.id) return;
    const wasClick = !down.moved && performance.now() - down.t < 500;
    down = null; el.classList.remove('dragging');
    if (e.pointerType === 'mouse') hover(e.clientX, e.clientY);
    if (wasClick && started) {
      const k = pick(e.clientX, e.clientY);
      if (k >= 0) { $('hoverTip').classList.remove('show'); goTo(k); openArt(k); }
    }
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', (e) => { if (down && e.pointerId === down.id) { down = null; el.classList.remove('dragging'); } });
  el.addEventListener('pointerleave', () => { $('hoverTip').classList.remove('show'); el.classList.remove('over-art'); });

  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!started || isModalOpen()) return;
    glide = null;
    const step = Math.max(-1.2, Math.min(1.2, -e.deltaY * 0.004));
    camera.position.x += -Math.sin(yaw) * step; camera.position.z += -Math.cos(yaw) * step;
    clampRadius(camera.position);
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (isModalOpen() || /INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) return;
    keys[e.code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'Enter' && !started && !$('enterBtn').disabled) $('enterBtn').click();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  $('prevBtn').addEventListener('click', () => { start(); goTo(tourIndex < 0 ? 0 : tourIndex - 1); });
  $('nextBtn').addEventListener('click', () => { start(); goTo(tourIndex + 1); });
  $('tourLabel').addEventListener('click', () => { start(); if (tourIndex < 0) goTo(0); else openArt(tourIndex); });

  bindJoystick();
}
function start() { if (!started && !$('enterBtn').disabled) $('enterBtn').click(); }

function bindJoystick() {
  const base = $('joystick'), knob = $('knob');
  let id = null;
  const R = 44;
  const move = (e) => {
    const r = base.getBoundingClientRect();
    let x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    const m = Math.hypot(x, y);
    if (m > R) { x *= R / m; y *= R / m; }
    knob.style.transform = `translate(${x}px, ${y}px)`;
    joy.x = x / R; joy.y = y / R;
  };
  base.addEventListener('pointerdown', (e) => { id = e.pointerId; try { base.setPointerCapture(id); } catch (err) { /* ignore */ } move(e); glide = null; });
  base.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
  const stop = (e) => { if (e.pointerId !== id) return; id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  base.addEventListener('pointerup', stop);
  base.addEventListener('pointercancel', stop);
}

const ndc = new THREE.Vector2();
function pick(x, y) {
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  raycaster.far = 30;
  const hits = raycaster.intersectObjects([...pickables, ...occluders], false);
  if (!hits.length) return -1;
  const u = hits[0].object.userData;
  return typeof u.idx === 'number' ? u.idx : -1;
}
function hover(x, y) {
  if (!started || isModalOpen()) return;
  const k = pick(x, y);
  const tip = $('hoverTip');
  renderer.domElement.classList.toggle('over-art', k >= 0);
  if (k >= 0) {
    const p = items[k].p;
    tip.innerHTML = `${esc(p.title)}<small>${p.sold ? 'SOLD' : esc(rupees(p.price))} · click to view</small>`;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    tip.classList.add('show');
  } else tip.classList.remove('show');
}

// ───────────────────────── loop ─────────────────────────
const clock = new THREE.Clock();
function tick() {
  const dt = Math.min(0.05, clock.getDelta());
  if (started && !isModalOpen()) {
    const k = keys;
    let fwd = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - joy.y;
    let str = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0) + joy.x;
    const turn = (k.ArrowLeft || k.KeyQ ? 1 : 0) - (k.ArrowRight || k.KeyE ? 1 : 0);
    if (turn) { yaw += turn * 1.9 * dt; glide = null; }
    const mag = Math.hypot(fwd, str);
    if (mag > 0.08) {
      glide = null;
      if (mag > 1) { fwd /= mag; str /= mag; }
      const sp = (k.ShiftLeft || k.ShiftRight ? RUN : WALK) * dt;
      const s = Math.sin(yaw), c = Math.cos(yaw);
      camera.position.x += (-s * fwd + c * str) * sp;
      camera.position.z += (-c * fwd - s * str) * sp;
      clampRadius(camera.position);
    }
  }
  if (glide) {
    glide.t += dt / glide.dur;
    const t = ease(Math.min(1, glide.t));
    const a = glide.a0 + glide.da * t, r = glide.r0 + (glide.r1 - glide.r0) * t;
    camera.position.set(r * Math.cos(a), EYE, r * Math.sin(a));
    yaw = glide.yaw0 + glide.dyaw * t;
    pitch = glide.pitch0 + (glide.pitch1 - glide.pitch0) * t;
    if (glide.t >= 1) { const cb = glide.onEnd; glide = null; if (cb) cb(); }
  }
  camera.position.y = EYE;
  applyLook();
  renderer.render(scene, camera);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
