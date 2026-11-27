// Renders the main website (index.html) from the content.
import { loadContent, visiblePaintings, img, esc, rupees } from './content.js';
import { initUI, openPainting, addToCart, waLink } from './ui.js';

const $ = (id) => document.getElementById(id);
const PER_PAGE = 12;

function brandHTML(c) {
  if (c.site.signatureImg) {
    return `<img class="brand-logo" src="${esc(img(c.site.signatureImg, 600))}" alt="${esc(c.site.brandName)}">`;
  }
  return `<span class="brand-name">${esc(c.site.brandName)}</span>`;
}

function card(p) {
  const badge = p.sold ? '<span class="badge sold">Sold</span>' : (p.isNew ? '<span class="badge">New</span>' : '');
  return `
  <article class="card" data-id="${esc(p.id)}">
    <button class="card-img" data-open="${esc(p.id)}" aria-label="View ${esc(p.title)}">
      <img loading="lazy" src="${esc(img(p.images[0], 700))}" alt="${esc(p.title)}">${badge}
    </button>
    <div class="card-body">
      <h3><button class="link" data-open="${esc(p.id)}">${esc(p.title)}</button></h3>
      <p class="card-price">${p.sold ? 'Sold' : esc(rupees(p.price))}</p>
      <p class="card-meta">${esc([p.size, p.style].filter(Boolean).join(' · '))}</p>
      ${p.sold ? '' : `<button class="btn btn-ghost btn-sm" data-add="${esc(p.id)}">Add to cart</button>`}
    </div>
  </article>`;
}

function bindCards(root, list) {
  const byId = Object.fromEntries(list.map(p => [p.id, p]));
  root.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => openPainting(byId[b.dataset.open])));
  root.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => addToCart(byId[b.dataset.add])));
}

function render(c) {
  const paintings = visiblePaintings(c);
  document.title = `${c.site.brandName} — Original Abstract Art`;
  const md = document.querySelector('meta[name="description"]');
  if (md && c.site.metaDescription) md.setAttribute('content', c.site.metaDescription);

  // header / footer
  $('brand').innerHTML = brandHTML(c);
  $('footBrand').innerHTML = brandHTML(c);
  $('footTag').textContent = c.site.footerTagline;
  $('copy').textContent = `© ${c.site.copyrightYear} ${c.site.brandName}. All rights reserved.`;

  // hero
  $('heroTagline').textContent = c.hero.tagline;
  $('heroT1').textContent = c.hero.title1;
  $('heroT2').textContent = c.hero.title2;
  $('heroHi').textContent = c.hero.highlight;
  $('heroSub').textContent = c.hero.subtext;
  $('heroStats').textContent = c.hero.stats;
  $('heroGalleryBtn').textContent = c.galleryIntro.button || 'Enter the 3D Gallery';
  const bgs = c.hero.backgrounds.length ? c.hero.backgrounds : paintings.slice(0, 3).map(p => p.images[0]);
  $('heroBg').innerHTML = bgs.map((u, i) => `<div class="hero-slide${i === 0 ? ' on' : ''}" style="background-image:url('${esc(img(u, 1800))}')"></div>`).join('');
  if (bgs.length > 1) {
    let k = 0;
    setInterval(() => {
      const s = $('heroBg').children; if (!s.length) return;
      s[k].classList.remove('on'); k = (k + 1) % s.length; s[k].classList.add('on');
    }, 6000);
  }

  // marquee (duplicated for seamless loop)
  const mq = c.marquee.map(t => `<span>${esc(t)}</span>`).join('');
  $('marquee').innerHTML = mq + mq;
  if (!c.marquee.length) document.querySelector('.marquee').style.display = 'none';

  // 3D gallery teaser
  $('g3dEyebrow').textContent = c.galleryIntro.eyebrow;
  $('g3dTitle').textContent = c.galleryIntro.title;
  $('g3dText').textContent = c.galleryIntro.text;
  $('g3dBtn').textContent = c.galleryIntro.button;
  $('g3dVisual').innerHTML = paintings.slice(0, 5).map((p, i) =>
    `<img loading="lazy" style="--i:${i}" src="${esc(img(p.images[0], 500))}" alt="">`).join('') + '<div class="g3d-floor"></div>';

  // featured
  let featured = paintings.filter(p => p.featured);
  if (!featured.length) featured = paintings.slice(0, 8);
  $('featuredGrid').innerHTML = featured.map(card).join('');
  bindCards($('featuredGrid'), featured);
  if (!featured.length) $('featured').style.display = 'none';

  // quote
  $('quote').textContent = c.artist.quote ? `“${c.artist.quote}”` : '';
  $('quoteBy').textContent = c.site.artistName ? `— ${c.site.artistName}` : '';
  if (!c.artist.quote) $('quoteSec').style.display = 'none';

  // shop with filters + load more
  const styles = [...new Set([...c.styles, ...paintings.map(p => p.style)].filter(Boolean))]
    .filter(s => paintings.some(p => p.style === s));
  let active = 'All', shown = PER_PAGE;
  $('filters').innerHTML = ['All', ...styles].map(s => `<button class="chip${s === 'All' ? ' on' : ''}" data-style="${esc(s)}">${esc(s)}</button>`).join('');
  const drawShop = () => {
    const list = active === 'All' ? paintings : paintings.filter(p => p.style === active);
    $('shopGrid').innerHTML = list.slice(0, shown).map(card).join('') || '<p class="empty">No paintings in this style yet.</p>';
    bindCards($('shopGrid'), list);
    $('loadMore').style.display = list.length > shown ? '' : 'none';
  };
  $('filters').querySelectorAll('.chip').forEach(b => b.addEventListener('click', () => {
    active = b.dataset.style; shown = PER_PAGE;
    $('filters').querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b));
    drawShop();
  }));
  $('loadMore').addEventListener('click', () => { shown += PER_PAGE; drawShop(); });
  drawShop();

  // process
  $('steps').innerHTML = c.process.map((s, i) => `
    <div class="step"><span class="step-n">${String(i + 1).padStart(2, '0')}</span><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join('');
  if (!c.process.length) $('process').style.display = 'none';

  // about
  if (c.artist.photo) { $('artistPhoto').src = img(c.artist.photo, 900); $('artistPhoto').alt = c.site.artistName; }
  else document.querySelector('.about-photo').style.display = 'none';
  $('bio1').textContent = c.artist.bio1;
  $('bio2').textContent = c.artist.bio2;
  $('artistName').textContent = c.site.artistName;
  $('artistStats').innerHTML = c.artist.stats.map(s => `<div><strong>${esc(s.num)}</strong><span>${esc(s.label)}</span></div>`).join('');

  // instagram
  const ig = (c.contact.instagram || '').replace(/^@/, '');
  const igUrl = ig ? `https://www.instagram.com/${encodeURIComponent(ig)}/` : '#';
  $('instaLink').href = igUrl; $('instaLink').textContent = ig ? `@${ig} ↗` : '';
  $('instaGrid').innerHTML = c.instagramPhotos.map(u => `<a href="${esc(igUrl)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(img(u, 500))}" alt="Instagram post"></a>`).join('');
  if (!ig && !c.instagramPhotos.length) $('insta').style.display = 'none';

  // contact
  const first = (c.site.artistName || '').split(/\s+/)[0] || 'there';
  const cards = [];
  if (c.contact.whatsapp) cards.push(`<a class="contact-card" target="_blank" rel="noopener" href="${esc(waLink(`Hi ${first}! I found your art and would love to know more.`))}"><span>WhatsApp</span><strong>Chat with the artist</strong><em>Fastest reply →</em></a>`);
  if (c.contact.whatsapp) cards.push(`<a class="contact-card" target="_blank" rel="noopener" href="${esc(waLink(`Hi ${first}! I'd like to commission a custom painting. Size: \nColours/mood: \nRoom/space: `))}"><span>Commission</span><strong>Custom painting for your space</strong><em>Share size & mood →</em></a>`);
  if (c.contact.email) cards.push(`<a class="contact-card" href="mailto:${esc(c.contact.email)}"><span>Email</span><strong>${esc(c.contact.email)}</strong><em>Write to us →</em></a>`);
  if (ig) cards.push(`<a class="contact-card" target="_blank" rel="noopener" href="${esc(igUrl)}"><span>Instagram</span><strong>@${esc(ig)}</strong><em>See new work →</em></a>`);
  $('contactCards').innerHTML = cards.join('');
  $('fWa').href = c.contact.whatsapp ? waLink(`Hi ${first}!`) : '#';
  $('fIg').href = igUrl;
  $('fMail').href = c.contact.email ? `mailto:${c.contact.email}` : '#';
}

function chrome() {
  const bar = $('topbar');
  const onScroll = () => bar.classList.toggle('scrolled', window.scrollY > 40);
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  $('burger').addEventListener('click', () => document.body.classList.toggle('nav-open'));
  $('nav').querySelectorAll('a').forEach(a => a.addEventListener('click', () => document.body.classList.remove('nav-open')));
}

(async function start() {
  chrome();
  try {
    const c = await loadContent();
    initUI(c);
    render(c);
    document.body.classList.add('ready');
  } catch (e) {
    console.error(e);
    $('app').innerHTML = `<p class="load-error">Sorry — the gallery could not load. Please refresh the page.<br><small>${esc(e.message)}</small></p>`;
  }
})();
