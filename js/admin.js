// ═══════════════════════════════════════════════════════════════
//  Admin panel — edit every painting and every piece of website text.
//  With Firebase configured: sign in → edit → "Save & publish" (goes live instantly).
//  Without Firebase: edits can be downloaded as data/content.json.
// ═══════════════════════════════════════════════════════════════
import { CONFIG } from './config.js';
import { loadStarterContent, normalize, img, esc, rupees } from './content.js';

const FB_URL = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = (id) => document.getElementById(id);
const firebaseOn = !!(CONFIG.firebase && CONFIG.firebase.projectId && CONFIG.firebase.apiKey);

let fb = null;          // { auth, db, A (auth fns), F (firestore fns) }
let C = null;           // content being edited
let dirty = false;
let selectedId = null;

// ───────────────────────── form schema ─────────────────────────
const TEXT_SECTIONS = [
  { title: 'Brand', fields: [
    { path: 'site.brandName', label: 'Website / brand name' },
    { path: 'site.artistName', label: 'Artist name' },
    { path: 'site.metaDescription', label: 'Google description', type: 'textarea', hint: 'Shown under your site name in Google results. Keep it around 150 characters.' }
  ] },
  { title: 'Top of home page (hero)', fields: [
    { path: 'hero.tagline', label: 'Small line above the heading' },
    { path: 'hero.title1', label: 'Heading — line 1' },
    { path: 'hero.title2', label: 'Heading — line 2 (before the gold word)' },
    { path: 'hero.highlight', label: 'Heading — gold italic word' },
    { path: 'hero.subtext', label: 'Paragraph under the heading', type: 'textarea' },
    { path: 'hero.stats', label: 'Small line under the buttons' }
  ] },
  { title: 'Scrolling strip', fields: [
    { path: 'marquee', type: 'strings', label: 'Words in the scrolling strip', add: '+ Add item' }
  ] },
  { title: '3D gallery teaser (home page)', fields: [
    { path: 'galleryIntro.eyebrow', label: 'Small label' },
    { path: 'galleryIntro.title', label: 'Title' },
    { path: 'galleryIntro.text', label: 'Text', type: 'textarea' },
    { path: 'galleryIntro.button', label: 'Button text' }
  ] },
  { title: 'Artist', fields: [
    { path: 'artist.quote', label: 'Quote', type: 'textarea' },
    { path: 'artist.bio1', label: 'Bio — paragraph 1', type: 'textarea' },
    { path: 'artist.bio2', label: 'Bio — paragraph 2', type: 'textarea' },
    { path: 'artist.stats', type: 'objects', label: 'Numbers', add: '+ Add number',
      sub: [{ key: 'num', label: 'Number (e.g. 150+)' }, { key: 'label', label: 'Label' }] }
  ] },
  { title: 'Process steps', fields: [
    { path: 'process', type: 'objects', label: 'Steps (shown in this order)', add: '+ Add step',
      sub: [{ key: 'title', label: 'Step title' }, { key: 'text', label: 'Text', type: 'textarea' }] }
  ] },
  { title: 'Shop', fields: [
    { path: 'styles', type: 'strings', label: 'Painting styles (categories / filter buttons)', add: '+ Add style' },
    { path: 'commissionSizes', type: 'objects', label: 'Commission sizes & starting prices', add: '+ Add size',
      hint: 'Shown under every painting as "commission it in another size". Delete all rows to hide that box.',
      sub: [{ key: 'size', label: 'Size (e.g. 24"×36")' }, { key: 'price', label: 'From price (₹)', type: 'number' }] }
  ] },
  { title: 'Footer', fields: [
    { path: 'site.footerTagline', label: 'Footer text', type: 'textarea' },
    { path: 'site.copyrightYear', label: 'Copyright year' }
  ] }
];
const MEDIA_SECTIONS = [
  { title: 'Contact', fields: [
    { path: 'contact.whatsapp', label: 'WhatsApp number', hint: 'Country code + number, digits only. Example: 919717588424' },
    { path: 'contact.email', label: 'Email' },
    { path: 'contact.instagram', label: 'Instagram username', hint: 'Without the @. Example: the.abstract.canvas' }
  ] },
  { title: 'Logo & artist photo', fields: [
    { path: 'site.signatureImg', type: 'image', label: 'Signature image (under the brand name)', hint: 'Transparent PNG with white ink looks best on the dark website. Leave empty to show only the name.' },
    { path: 'artist.photo', type: 'image', label: 'Artist photo (About section)' }
  ] },
  { title: 'Home page background slideshow', fields: [
    { path: 'hero.backgrounds', type: 'images', hint: 'Fades between these photos. If empty, the first paintings are used.' }
  ] },
  { title: 'Instagram section photos', fields: [
    { path: 'instagramPhotos', type: 'images', hint: '6 photos fit best.' }
  ] }
];
const G3D_SECTIONS = [
  { title: '3D gallery', fields: [
    { path: 'gallery3d.hallTitle', label: 'Hall title (on the centre pillar & loading screen)' },
    { path: 'gallery3d.hallSubtitle', label: 'Hall subtitle' },
    { path: 'gallery3d.wallColor', label: 'Wall colour', type: 'color' },
    { path: 'gallery3d.floorColor', label: 'Floor colour', type: 'color' },
    { path: 'gallery3d.paintingScale', label: 'Painting size on the walls', type: 'range', min: 0.8, max: 2, step: 0.05,
      hint: '1 = true size. 1.25 is the default (slightly bigger so they read well on screens).' }
  ] },
  { title: 'Painting order', fields: [], note: 'Paintings hang in the same order as the list on the Paintings tab. Use the ▲ ▼ arrows there to re-order. Hidden paintings and paintings without a photo are not hung.' }
];

// ───────────────────────── boot ─────────────────────────
(async function boot() {
  wireStatic();
  if (!firebaseOn) {
    showNotice('<b>Offline mode:</b> Firebase is not set up yet (see README, step 3), so changes can\'t go live from here. ' +
      'You can still edit, then press <b>Download content.json</b> and replace <code>data/content.json</code> in your website files.');
    $('saveBtn').textContent = 'Download content.json';
    $('signOutBtn').hidden = true;
    C = await loadStarterContent();
    showApp();
    return;
  }
  try {
    const [appM, authM, fsM] = await Promise.all([
      import(FB_URL + 'firebase-app.js'), import(FB_URL + 'firebase-auth.js'), import(FB_URL + 'firebase-firestore.js')
    ]);
    const app = appM.initializeApp(CONFIG.firebase);
    fb = { auth: authM.getAuth(app), db: fsM.getFirestore(app), A: authM, F: fsM };
  } catch (e) {
    showNotice('Could not load Firebase. Check your internet connection and the values in js/config.js.', true);
    console.error(e); return;
  }
  fb.A.onAuthStateChanged(fb.auth, async (user) => {
    if (!user) { $('appView').hidden = true; $('loginView').hidden = false; return; }
    $('loginView').hidden = true;
    try {
      const snap = await fb.F.getDoc(fb.F.doc(fb.db, 'site', 'content'));
      if (snap.exists() && snap.data().json) {
        C = normalize(JSON.parse(snap.data().json));
      } else {
        C = await loadStarterContent();
        showNotice('Nothing is published yet, so the starter content (your current paintings) is loaded. Check it, then press <b>Save & publish</b>.');
        setDirty(true);
      }
      showApp();
    } catch (e) {
      console.error(e);
      showNotice('Could not load content: ' + esc(e.message) + '. If this says "permission", check the Firestore rules (README step 3).', true);
    }
  });
})();

function wireStatic() {
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('loginMsg'); msg.className = 'msg'; msg.textContent = '';
    $('loginBtn').disabled = true;
    try {
      await fb.A.signInWithEmailAndPassword(fb.auth, $('loginEmail').value.trim(), $('loginPass').value);
    } catch (err) {
      msg.textContent = /invalid-credential|wrong-password|user-not-found|invalid-email/.test(err.code) ? 'Wrong email or password.'
        : err.code === 'auth/too-many-requests' ? 'Too many attempts. Wait a few minutes and try again.' : ('Sign-in failed: ' + err.message);
    } finally { $('loginBtn').disabled = false; }
  });
  $('forgotBtn').addEventListener('click', async () => {
    const email = $('loginEmail').value.trim(); const msg = $('loginMsg');
    if (!email) { msg.className = 'msg'; msg.textContent = 'Type your email above first.'; return; }
    try { await fb.A.sendPasswordResetEmail(fb.auth, email); msg.className = 'msg ok'; msg.textContent = 'Password reset email sent (check spam too).'; }
    catch (err) { msg.className = 'msg'; msg.textContent = 'Could not send reset email: ' + err.message; }
  });
  $('signOutBtn').addEventListener('click', () => {
    if (dirty && !window.confirm('You have unsaved changes. Sign out anyway?')) return;
    fb.A.signOut(fb.auth);
  });
  $('saveBtn').addEventListener('click', save);
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]'); if (!b) return;
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.tab').forEach(t => { t.hidden = t.id !== 'tab-' + b.dataset.tab; });
    window.scrollTo(0, 0);
  });
  $('addPainting').addEventListener('click', addPainting);
  $('pSearch').addEventListener('input', renderList);
  $('dlBtn').addEventListener('click', download);
  $('importFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { C = normalize(JSON.parse(await f.text())); selectedId = null; renderAll(); setDirty(true); toast('Backup loaded — press Save & publish to make it live'); }
    catch (err) { toast('That file is not a valid backup', true); }
  });
  $('starterBtn').addEventListener('click', async () => {
    if (!window.confirm('Replace everything in the editor with the starter content from data/content.json?')) return;
    C = await loadStarterContent(); selectedId = null; renderAll(); setDirty(true); toast('Starter content loaded');
  });
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
}

function showApp() { $('appView').hidden = false; renderAll(); }
function renderAll() {
  if (!selectedId || !C.paintings.some(p => p.id === selectedId)) selectedId = C.paintings[0] ? C.paintings[0].id : null;
  renderList(); renderEditor();
  renderSections($('tab-text'), TEXT_SECTIONS);
  renderSections($('tab-media'), MEDIA_SECTIONS);
  renderSections($('tab-g3d'), G3D_SECTIONS);
}
function setDirty(v) { dirty = v; $('dirty').hidden = !v; }
function showNotice(html, err) { const n = $('notice'); n.innerHTML = html; n.hidden = false; n.classList.toggle('err', !!err); }

// ───────────────────────── paintings list ─────────────────────────
function renderList() {
  const q = $('pSearch').value.trim().toLowerCase();
  const list = $('pList');
  const rows = C.paintings.map((p, i) => ({ p, i })).filter(({ p }) => !q || p.title.toLowerCase().includes(q) || p.style.toLowerCase().includes(q));
  list.innerHTML = rows.map(({ p, i }) => `
    <li data-id="${esc(p.id)}" class="${p.id === selectedId ? 'on' : ''}">
      <span class="n">${i + 1}</span>
      ${p.images[0] ? `<img src="${esc(img(p.images[0], 120))}" alt="">` : '<span class="noimg"></span>'}
      <div><div class="t">${esc(p.title)}</div>
        <div class="s">${p.isNew ? '<span class="tag new">New</span>' : ''}${p.sold ? '<span class="tag sold">Sold</span>' : ''}${p.hidden ? '<span class="tag hid">Hidden</span>' : ''}${esc(rupees(p.price))}</div></div>
      <div class="mv">${q ? '' : `<button data-up="${i}" title="Move up" aria-label="Move up">▲</button><button data-down="${i}" title="Move down" aria-label="Move down">▼</button>`}</div>
    </li>`).join('') || '<li class="muted">No paintings found.</li>';
  list.querySelectorAll('li[data-id]').forEach(li => li.addEventListener('click', (e) => {
    if (e.target.closest('[data-up],[data-down]')) return;
    selectedId = li.dataset.id; renderList(); renderEditor();
    if (window.innerWidth < 860) $('pEditor').scrollIntoView({ behavior: 'smooth' });
  }));
  list.querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => move(+b.dataset.up, -1)));
  list.querySelectorAll('[data-down]').forEach(b => b.addEventListener('click', () => move(+b.dataset.down, 1)));
}
function move(i, d) {
  const j = i + d; if (j < 0 || j >= C.paintings.length) return;
  [C.paintings[i], C.paintings[j]] = [C.paintings[j], C.paintings[i]];
  setDirty(true); renderList();
}
function addPainting() {
  const p = { id: 'p-' + Date.now().toString(36), title: 'New painting', style: C.styles[0] || '', size: '36"×48"', price: 0,
    images: [], description: '', isNew: true, featured: false, sold: false, hidden: false };
  C.paintings.unshift(p);
  selectedId = p.id; $('pSearch').value = '';
  setDirty(true); renderList(); renderEditor();
  const t = $('pEditor').querySelector('[data-k="title"]'); if (t) { t.focus(); t.select(); }
}

// ───────────────────────── painting editor ─────────────────────────
function renderEditor() {
  const box = $('pEditor');
  const p = C.paintings.find(x => x.id === selectedId);
  if (!p) { box.innerHTML = '<div class="card empty-state">No painting selected. Click <b>+ Add painting</b> to start.</div>'; return; }
  const styles = [...new Set([...C.styles, p.style].filter(Boolean))];
  const sizes = [...new Set([...C.commissionSizes.map(s => s.size), ...C.paintings.map(x => x.size)].filter(Boolean))];
  box.innerHTML = `
    <div class="card">
      <h2>${esc(p.title) || 'Untitled'}</h2>
      ${p.images.length ? '' : '<div class="notice" style="margin:0 0 14px">Add at least one photo — paintings without a photo are not shown on the website.</div>'}
      <label>Painting name<input data-k="title" value="${esc(p.title)}"></label>
      <div class="grid3">
        <label>Style<select data-k="style">${styles.map(s => `<option ${s === p.style ? 'selected' : ''}>${esc(s)}</option>`).join('')}<option value="">(none)</option></select>
          <span class="hint">Add new styles in Website text → Shop.</span></label>
        <label>Size<input data-k="size" value="${esc(p.size)}" list="sizeList"><datalist id="sizeList">${sizes.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
          <span class="hint">Write it like 36"×48" — the 3D gallery uses it for scale.</span></label>
        <label>Price (₹)<input data-k="price" type="number" min="0" step="1" value="${esc(p.price)}"></label>
      </div>
      <label>Description<textarea data-k="description" rows="5" placeholder="What the painting shows, feels like, materials…">${esc(p.description)}</textarea></label>
      <div class="checks">
        <label><input type="checkbox" data-k="isNew" ${p.isNew ? 'checked' : ''}> “New” badge</label>
        <label><input type="checkbox" data-k="featured" ${p.featured ? 'checked' : ''}> Featured on home page</label>
        <label><input type="checkbox" data-k="sold" ${p.sold ? 'checked' : ''}> Sold</label>
        <label><input type="checkbox" data-k="hidden" ${p.hidden ? 'checked' : ''}> Hidden (draft)</label>
      </div>
      <h3>Photos</h3>
      <p class="muted small">The first photo hangs in the 3D gallery and is the main shop photo. Others appear as extra views.</p>
      <div id="pImgs"></div>
    </div>
    <div class="card row" style="justify-content:space-between">
      <span class="muted small">Painting ${C.paintings.indexOf(p) + 1} of ${C.paintings.length}</span>
      <button class="btn danger" id="delBtn">Delete painting</button>
    </div>`;
  box.querySelectorAll('[data-k]').forEach(el => {
    const k = el.dataset.k;
    const ev = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      p[k] = el.type === 'checkbox' ? el.checked : k === 'price' ? Math.max(0, Math.round(Number(el.value) || 0)) : el.value;
      setDirty(true);
      if (k === 'title') box.querySelector('h2').textContent = el.value || 'Untitled';
      if (['title', 'price', 'isNew', 'sold', 'hidden'].includes(k)) renderList();
    });
  });
  imagesWidget($('pImgs'), p.images, () => { renderList(); renderEditor(); });
  const del = $('delBtn');
  del.addEventListener('click', () => {
    if (!del.classList.contains('armed')) { del.classList.add('armed'); del.textContent = 'Click again to delete'; setTimeout(() => { del.classList.remove('armed'); del.textContent = 'Delete painting'; }, 3500); return; }
    const i = C.paintings.indexOf(p);
    C.paintings.splice(i, 1);
    selectedId = C.paintings[Math.min(i, C.paintings.length - 1)] ? C.paintings[Math.min(i, C.paintings.length - 1)].id : null;
    setDirty(true); renderList(); renderEditor(); toast('Painting deleted (press Save to make it final)');
  });
}

// ───────────────────────── image widgets ─────────────────────────
function imagesWidget(box, arr, onChange) {
  const draw = () => {
    box.innerHTML = `<div class="imgs">${arr.map((u, i) => `
      <div class="imgbox">${i === 0 ? '<span class="main">Main</span>' : ''}
        <a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(img(u, 300))}" alt=""></a>
        <div class="ctl">
          <button data-l="${i}" title="Move left">◀</button>
          ${i ? `<button data-main="${i}" title="Make main photo">★</button>` : ''}
          <button data-x="${i}" title="Remove">✕</button>
          <button data-r="${i}" title="Move right">▶</button>
        </div></div>`).join('')}</div>
      <div class="row">
        <label class="btn">⬆ Upload photos<input type="file" accept="image/*" multiple hidden></label>
        <button class="btn ghost" data-url>+ Add by link (URL)</button>
      </div>`;
    const sw = (i, j) => { if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; changed(); };
    box.querySelectorAll('[data-l]').forEach(b => b.onclick = () => sw(+b.dataset.l, +b.dataset.l - 1));
    box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => sw(+b.dataset.r, +b.dataset.r + 1));
    box.querySelectorAll('[data-main]').forEach(b => b.onclick = () => { const [u] = arr.splice(+b.dataset.main, 1); arr.unshift(u); changed(); });
    box.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { arr.splice(+b.dataset.x, 1); changed(); });
    box.querySelector('[data-url]').onclick = () => {
      const u = (window.prompt('Paste the image link (must start with https://):') || '').trim();
      if (!u) return;
      if (!/^https:\/\//i.test(u)) return toast('The link must start with https://', true);
      arr.push(u); changed();
    };
    box.querySelector('input[type=file]').onchange = async (e) => {
      const files = [...e.target.files]; e.target.value = '';
      for (const f of files) {
        const ph = document.createElement('div'); ph.className = 'imgbox uploading'; ph.textContent = 'Uploading…';
        box.querySelector('.imgs').appendChild(ph);
        try { arr.push(await uploadImage(f)); setDirty(true); }
        catch (err) { toast(err.message, true); }
        ph.remove();
      }
      changed();
    };
  };
  const changed = () => { setDirty(true); if (onChange) onChange(); else draw(); };
  draw();
}

async function uploadImage(file) {
  const { cloudName, uploadPreset } = CONFIG.cloudinary || {};
  if (!cloudName || !uploadPreset) throw new Error('Photo upload is not set up: add your Cloudinary upload preset in js/config.js (README step 4).');
  if (!/^image\//.test(file.type)) throw new Error(`“${file.name}” is not an image.`);
  // Cloudinary's free plan rejects images over 10 MB, so big phone photos are shrunk first
  const blob = file.size > 8 * 1024 * 1024 ? await shrink(file) : file;
  const fd = new FormData();
  fd.append('file', blob, blob === file ? file.name : file.name.replace(/\.\w+$/, '') + '.jpg');
  fd.append('upload_preset', uploadPreset);
  const r = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, { method: 'POST', body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.secure_url) throw new Error('Upload failed: ' + ((j.error && j.error.message) || r.status));
  return j.secure_url;
}
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 3200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || file), 'image/jpeg', 0.9));
  } catch (e) { return file; }
}

// ───────────────────────── generic section forms ─────────────────────────
const getP = (path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), C);
function setP(path, v) {
  const ks = path.split('.'); let o = C;
  ks.slice(0, -1).forEach(k => { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
  o[ks[ks.length - 1]] = v;
}
function renderSections(container, sections) {
  container.innerHTML = '';
  sections.forEach(sec => {
    const card = document.createElement('div'); card.className = 'card';
    card.innerHTML = `<h2>${esc(sec.title)}</h2>` + (sec.note ? `<p class="muted">${esc(sec.note)}</p>` : '');
    sec.fields.forEach(f => card.appendChild(fieldEl(f)));
    container.appendChild(card);
  });
}
function fieldEl(f) {
  const wrap = document.createElement('div');
  const type = f.type || 'text';
  const hint = f.hint ? `<span class="hint">${esc(f.hint)}</span>` : '';
  if (['text', 'textarea', 'color', 'number', 'range'].includes(type)) {
    const v = getP(f.path) ?? '';
    const input = type === 'textarea' ? `<textarea rows="3">${esc(v)}</textarea>`
      : type === 'range' ? `<div class="row"><input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${esc(v)}" style="flex:1"><b class="rv">${esc(v)}</b></div>`
      : `<input type="${type}" value="${esc(v)}">`;
    wrap.innerHTML = `<label>${esc(f.label || '')}${input}${hint}</label>`;
    const el = wrap.querySelector('input,textarea');
    el.addEventListener('input', () => {
      setP(f.path, type === 'range' || type === 'number' ? Number(el.value) : el.value);
      if (type === 'range') wrap.querySelector('.rv').textContent = el.value;
      setDirty(true);
    });
  } else if (type === 'image') {
    const v = getP(f.path) || '';
    wrap.innerHTML = `<label>${esc(f.label || '')}</label>${hint}<div class="single-img"><img alt=""><div>
      <input placeholder="https://… image link" value="${esc(v)}">
      <div class="row" style="margin-top:8px"><label class="btn small" style="margin:0">⬆ Upload<input type="file" accept="image/*" hidden></label>
      <button class="btn small ghost" type="button" data-clear>Remove</button></div></div></div><br>`;
    const im = wrap.querySelector('img'), inp = wrap.querySelector('input:not([type=file])');
    const show = () => { im.src = inp.value ? img(inp.value, 240) : ''; im.style.visibility = inp.value ? 'visible' : 'hidden'; };
    inp.addEventListener('input', () => { setP(f.path, inp.value.trim()); setDirty(true); show(); });
    wrap.querySelector('[data-clear]').onclick = () => { inp.value = ''; setP(f.path, ''); setDirty(true); show(); };
    wrap.querySelector('input[type=file]').onchange = async (e) => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      toast('Uploading…');
      try { inp.value = await uploadImage(file); setP(f.path, inp.value); setDirty(true); show(); toast('Uploaded'); }
      catch (err) { toast(err.message, true); }
    };
    show();
  } else if (type === 'images') {
    if (!Array.isArray(getP(f.path))) setP(f.path, []);
    wrap.innerHTML = hint;
    const box = document.createElement('div'); wrap.appendChild(box);
    imagesWidget(box, getP(f.path));
  } else if (type === 'strings' || type === 'objects') {
    if (!Array.isArray(getP(f.path))) setP(f.path, []);
    const arr = getP(f.path);
    const draw = () => {
      wrap.innerHTML = `<label>${esc(f.label || '')}</label>${hint}<div class="rows"></div><button class="btn small" type="button" data-add>${esc(f.add || '+ Add')}</button><br><br>`;
      const rows = wrap.querySelector('.rows');
      arr.forEach((item, i) => {
        const row = document.createElement('div'); row.className = 'list-row';
        if (type === 'strings') row.innerHTML = `<div class="fields"><input value="${esc(item)}"></div>`;
        else row.innerHTML = `<div class="fields">${f.sub.map(s => s.type === 'textarea'
          ? `<textarea rows="2" data-s="${s.key}" placeholder="${esc(s.label)}">${esc(item[s.key] ?? '')}</textarea>`
          : `<input data-s="${s.key}" ${s.type === 'number' ? 'type="number"' : ''} placeholder="${esc(s.label)}" value="${esc(item[s.key] ?? '')}" title="${esc(s.label)}">`).join('')}</div>`;
        row.insertAdjacentHTML('beforeend', `<div class="row"><button class="btn small ghost" type="button" data-up title="Move up">▲</button><button class="btn small danger" type="button" data-del title="Remove">✕</button></div>`);
        row.querySelectorAll('input,textarea').forEach(el => el.addEventListener('input', () => {
          if (type === 'strings') arr[i] = el.value;
          else { const s = f.sub.find(x => x.key === el.dataset.s); item[el.dataset.s] = s.type === 'number' ? Number(el.value) || 0 : el.value; }
          setDirty(true);
        }));
        row.querySelector('[data-del]').onclick = () => { arr.splice(i, 1); setDirty(true); draw(); };
        row.querySelector('[data-up]').onclick = () => { if (!i) return; [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; setDirty(true); draw(); };
        rows.appendChild(row);
      });
      wrap.querySelector('[data-add]').onclick = () => {
        arr.push(type === 'strings' ? '' : Object.fromEntries(f.sub.map(s => [s.key, s.type === 'number' ? 0 : ''])));
        setDirty(true); draw();
        const last = wrap.querySelectorAll('.list-row'); const el = last[last.length - 1]?.querySelector('input,textarea'); if (el) el.focus();
      };
    };
    draw();
  }
  return wrap;
}

// ───────────────────────── save / download ─────────────────────────
function cleaned() {
  const c = JSON.parse(JSON.stringify(C));
  c.marquee = c.marquee.map(s => String(s).trim()).filter(Boolean);
  c.styles = c.styles.map(s => String(s).trim()).filter(Boolean);
  c.contact.whatsapp = String(c.contact.whatsapp || '').replace(/\D/g, '');
  c.contact.instagram = String(c.contact.instagram || '').trim().replace(/^@/, '');
  c.paintings.forEach(p => { p.title = String(p.title).trim() || 'Untitled'; p.images = p.images.filter(Boolean); });
  return c;
}
async function save() {
  const c = cleaned();
  if (!firebaseOn) { download(); return; }
  const json = JSON.stringify(c);
  if (json.length > 900000) return toast('Content is too large to save (over 900 KB). Shorten some descriptions.', true);
  const btn = $('saveBtn'); btn.disabled = true; btn.textContent = 'Saving…';
  try {
    await fb.F.setDoc(fb.F.doc(fb.db, 'site', 'content'), {
      json, updatedAt: fb.F.serverTimestamp(), updatedBy: (fb.auth.currentUser && fb.auth.currentUser.email) || ''
    });
    C = normalize(c); setDirty(false); renderAll();
    $('notice').hidden = true;
    toast('Saved — your website is updated ✔');
  } catch (e) {
    console.error(e);
    toast(e.code === 'permission-denied' ? 'Not allowed to save: this account\'s UID is not in the Firestore rules (README step 3).' : 'Save failed: ' + e.message, true);
  } finally { btn.disabled = false; btn.textContent = 'Save & publish'; }
}
function download() {
  const blob = new Blob([JSON.stringify(cleaned(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'content.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  if (!firebaseOn) setDirty(false);
  toast('content.json downloaded');
}

let tT;
function toast(msg, err) {
  const t = $('toast'); t.textContent = msg; t.classList.toggle('err', !!err); t.classList.add('show');
  clearTimeout(tT); tT = setTimeout(() => t.classList.remove('show'), err ? 5000 : 2600);
}
