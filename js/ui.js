// Shared UI used by both the main site and the 3D gallery:
// painting detail modal, cart drawer, WhatsApp checkout, toast.
import { esc, img, rupees } from './content.js';

let C = null;              // loaded content
const CART_KEY = 'tac_cart_v1';

// ───────────────────────── storage-safe cart ─────────────────────────
function readCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch (e) { return memCart; }
}
let memCart = [];
function writeCart(items) {
  memCart = items;
  try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch (e) { /* private mode */ }
  updateCartCount();
}

export function initUI(content) {
  C = content;
  // drop cart items whose painting was removed/sold/hidden since
  const valid = new Set(C.paintings.filter(p => !p.sold && !p.hidden).map(p => p.id));
  writeCart(readCart().filter(i => valid.has(i.id)));
  injectShell();
  updateCartCount();
}

function firstName() {
  const n = (C.site.artistName || '').trim();
  return n ? n.split(/\s+/)[0] : 'there';
}

export function waLink(text) {
  const num = String(C.contact.whatsapp || '').replace(/\D/g, '');
  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}

export function addToCart(p) {
  if (p.sold) return toast('This painting is sold');
  const items = readCart();
  if (items.some(i => i.id === p.id)) { toast('Already in your cart'); openCart(); return; }
  items.push({ id: p.id, title: p.title, size: p.size, price: p.price, image: p.images[0] || '' });
  writeCart(items);
  toast(`“${p.title}” added to cart`);
}

function updateCartCount() {
  const n = readCart().length;
  document.querySelectorAll('[data-cart-count]').forEach(el => { el.textContent = n; el.classList.toggle('has', n > 0); });
}

// ───────────────────────── DOM shell (modal + cart + toast) ─────────────────────────
function injectShell() {
  if (document.getElementById('pModal')) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = `
  <div class="modal" id="pModal" aria-hidden="true">
    <div class="modal-backdrop" data-close></div>
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="pmTitle">
      <button class="modal-x" data-close aria-label="Close">×</button>
      <div class="pm-media">
        <img id="pmMain" alt="">
        <div class="pm-thumbs" id="pmThumbs"></div>
      </div>
      <div class="pm-info">
        <p class="eyebrow" id="pmStyle"></p>
        <h2 id="pmTitle"></h2>
        <p class="pm-meta" id="pmMeta"></p>
        <p class="pm-price" id="pmPrice"></p>
        <p class="pm-desc" id="pmDesc"></p>
        <div class="pm-actions">
          <button class="btn btn-gold" id="pmAdd">Add to cart</button>
          <a class="btn btn-ghost" id="pmEnquire" target="_blank" rel="noopener">Enquire on WhatsApp</a>
        </div>
        <div class="pm-commission" id="pmCommission">
          <p class="pm-small">Want something like this in another size? Commission it:</p>
          <div class="pm-row">
            <select id="pmSize"></select>
            <a class="btn btn-ghost btn-sm" id="pmCommissionBtn" target="_blank" rel="noopener">Request</a>
          </div>
        </div>
        <ul class="pm-perks">
          <li>Original, hand-signed</li><li>Certificate of authenticity</li><li>Pan-India shipping</li>
        </ul>
      </div>
    </div>
  </div>

  <div class="drawer" id="cartDrawer" aria-hidden="true">
    <div class="modal-backdrop" data-close-cart></div>
    <aside class="drawer-panel" role="dialog" aria-modal="true" aria-label="Cart">
      <div class="drawer-head"><h3>Your Cart</h3><button class="modal-x" data-close-cart aria-label="Close">×</button></div>
      <div class="drawer-items" id="cartItems"></div>
      <div class="drawer-foot" id="cartFoot">
        <div class="cart-total"><span>Total</span><strong id="cartTotal"></strong></div>
        <input id="coName" placeholder="Your name" autocomplete="name">
        <input id="coCity" placeholder="City / PIN code" autocomplete="postal-code">
        <button class="btn btn-gold btn-block" id="coBtn">Order on WhatsApp</button>
        <p class="pm-small center">You'll confirm payment & delivery directly with the artist.</p>
      </div>
    </aside>
  </div>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>`;
  document.body.appendChild(wrap);

  document.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeModal));
  document.querySelectorAll('[data-close-cart]').forEach(el => el.addEventListener('click', closeCart));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); closeCart(); } });
  document.querySelectorAll('[data-open-cart]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); openCart(); }));
  document.getElementById('coBtn').addEventListener('click', checkout);
}

// ───────────────────────── painting modal ─────────────────────────
let modalCloseCb = null;
export function openPainting(p, onClose) {
  modalCloseCb = onClose || null;
  const $ = id => document.getElementById(id);
  const main = $('pmMain');
  main.src = img(p.images[0], 1400);
  main.alt = p.title;
  $('pmThumbs').innerHTML = p.images.length > 1 ? p.images.map((u, i) =>
    `<button class="${i === 0 ? 'on' : ''}" data-i="${i}" aria-label="Photo ${i + 1}"><img src="${esc(img(u, 200))}" alt=""></button>`).join('') : '';
  $('pmThumbs').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    main.src = img(p.images[+b.dataset.i], 1400);
    $('pmThumbs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  }));
  $('pmStyle').textContent = [p.style, p.isNew ? 'New' : ''].filter(Boolean).join(' · ');
  $('pmTitle').textContent = p.title;
  $('pmMeta').textContent = [p.size, 'Original painting'].filter(Boolean).join(' · ');
  $('pmPrice').innerHTML = p.sold ? '<span class="sold-tag">Sold</span>' : esc(rupees(p.price));
  $('pmDesc').textContent = p.description || '';
  $('pmDesc').style.display = p.description ? '' : 'none';
  const add = $('pmAdd');
  add.style.display = p.sold ? 'none' : '';
  add.onclick = () => addToCart(p);
  $('pmEnquire').href = waLink(`Hi ${firstName()}! I'm interested in your painting “${p.title}” (${p.size}${p.sold ? '' : ', ' + rupees(p.price)}). Is it available?`);

  const sizes = C.commissionSizes || [];
  $('pmCommission').style.display = sizes.length ? '' : 'none';
  if (sizes.length) {
    const sel = $('pmSize');
    sel.innerHTML = sizes.map((s, i) => `<option value="${i}">${esc(s.size)} — from ${esc(rupees(s.price))}</option>`).join('');
    const upd = () => {
      const s = sizes[+sel.value];
      $('pmCommissionBtn').href = waLink(`Hi ${firstName()}! I'd like to commission a painting similar to “${p.title}” in ${s.size} (from ${rupees(s.price)}).`);
    };
    sel.onchange = upd; upd();
  }
  document.getElementById('pModal').classList.add('open');
  document.getElementById('pModal').setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
}

export function closeModal() {
  const m = document.getElementById('pModal');
  if (!m || !m.classList.contains('open')) return;
  m.classList.remove('open');
  m.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
  if (modalCloseCb) { const cb = modalCloseCb; modalCloseCb = null; cb(); }
}
export const isModalOpen = () => !!document.querySelector('#pModal.open, #cartDrawer.open');

// ───────────────────────── cart drawer ─────────────────────────
export function openCart() {
  renderCart();
  const d = document.getElementById('cartDrawer');
  d.classList.add('open'); d.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
}
function closeCart() {
  const d = document.getElementById('cartDrawer');
  if (!d || !d.classList.contains('open')) return;
  d.classList.remove('open'); d.setAttribute('aria-hidden', 'true');
  if (!document.querySelector('#pModal.open')) document.body.classList.remove('no-scroll');
}
function renderCart() {
  const items = readCart();
  const box = document.getElementById('cartItems');
  document.getElementById('cartFoot').style.display = items.length ? '' : 'none';
  if (!items.length) { box.innerHTML = '<p class="empty">Your cart is empty.</p>'; return; }
  box.innerHTML = items.map(i => `
    <div class="cart-item">
      <img src="${esc(img(i.image, 160))}" alt="">
      <div><strong>${esc(i.title)}</strong><span>${esc(i.size)}</span><span>${esc(rupees(i.price))}</span></div>
      <button class="link" data-remove="${esc(i.id)}">Remove</button>
    </div>`).join('');
  box.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', () => {
    writeCart(readCart().filter(i => i.id !== b.dataset.remove)); renderCart();
  }));
  document.getElementById('cartTotal').textContent = rupees(items.reduce((s, i) => s + Number(i.price || 0), 0));
}
function checkout() {
  const items = readCart();
  if (!items.length) return;
  const name = document.getElementById('coName').value.trim();
  const city = document.getElementById('coCity').value.trim();
  const lines = items.map((i, n) => `${n + 1}. ${i.title} — ${i.size} — ${rupees(i.price)}`);
  const total = rupees(items.reduce((s, i) => s + Number(i.price || 0), 0));
  const msg = `Hi ${firstName()}! I'd like to order:\n${lines.join('\n')}\n\nTotal: ${total}` +
    (name ? `\nName: ${name}` : '') + (city ? `\nCity/PIN: ${city}` : '');
  window.open(waLink(msg), '_blank', 'noopener');
}

// ───────────────────────── toast ─────────────────────────
let toastT;
export function toast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400);
}
