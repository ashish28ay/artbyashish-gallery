// Loads all site content.
// Order: 1) Firestore (what the admin panel saves)  2) data/content.json (starter/backup copy)
import { CONFIG } from './config.js';

export async function loadContent() {
  const fb = CONFIG.firebase || {};
  if (fb.projectId) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fb.projectId)}` +
        `/databases/(default)/documents/site/content` + (fb.apiKey ? `?key=${encodeURIComponent(fb.apiKey)}` : '');
      const r = await fetch(url, { cache: 'no-store' });
      if (r.ok) {
        const doc = await r.json();
        const json = doc && doc.fields && doc.fields.json && doc.fields.json.stringValue;
        if (json) return normalize(JSON.parse(json));
      } else if (r.status !== 404) {
        console.warn('Firestore read failed with status', r.status, '- using data/content.json');
      }
    } catch (e) {
      console.warn('Firestore read failed - using data/content.json', e);
    }
  }
  return loadStarterContent();
}

export async function loadStarterContent() {
  const r = await fetch('data/content.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('Could not load data/content.json (status ' + r.status + ')');
  return normalize(await r.json());
}

// Fills in anything missing so old/partial content never breaks the pages.
export function normalize(c) {
  c = c || {};
  c.site = Object.assign({ brandName: 'My Gallery', signatureImg: '', artistName: '', metaDescription: '', copyrightYear: String(new Date().getFullYear()), footerTagline: '' }, c.site);
  c.hero = Object.assign({ tagline: '', title1: '', title2: '', highlight: '', subtext: '', stats: '', backgrounds: [] }, c.hero);
  c.galleryIntro = Object.assign({ eyebrow: '', title: 'Walk through the gallery', text: '', button: 'Enter the 3D Gallery' }, c.galleryIntro);
  c.gallery3d = Object.assign({ hallTitle: c.site.brandName, hallSubtitle: '', wallColor: '#f4f2ee', floorColor: '#cfcac2', accentColor: '#c9a46c', paintingScale: 1.25 }, c.gallery3d);
  c.artist = Object.assign({ quote: '', bio1: '', bio2: '', photo: '', stats: [] }, c.artist);
  c.contact = Object.assign({ whatsapp: '', instagram: '', email: '' }, c.contact);
  c.marquee = Array.isArray(c.marquee) ? c.marquee : [];
  c.process = Array.isArray(c.process) ? c.process : [];
  c.instagramPhotos = Array.isArray(c.instagramPhotos) ? c.instagramPhotos : [];
  c.styles = Array.isArray(c.styles) ? c.styles : [];
  c.commissionSizes = Array.isArray(c.commissionSizes) ? c.commissionSizes : [];
  c.paintings = (Array.isArray(c.paintings) ? c.paintings : []).map((p, i) => ({
    id: p.id || ('p' + i + '-' + Date.now()),
    title: p.title || 'Untitled',
    style: p.style || '',
    size: p.size || '',
    price: Number(p.price) || 0,
    images: (Array.isArray(p.images) ? p.images : (p.img ? [p.img] : [])).filter(Boolean),
    description: p.description || '',
    isNew: !!p.isNew,
    featured: !!p.featured,
    sold: !!p.sold,
    hidden: !!p.hidden
  }));
  return c;
}

export const visiblePaintings = (c) => c.paintings.filter(p => !p.hidden && p.images.length);

// Cloudinary: request a resized, auto-format version (much faster loading).
// Non-Cloudinary URLs are returned unchanged.
export function img(url, width) {
  if (!url || typeof url !== 'string') return '';
  const marker = '/image/upload/';
  const i = url.indexOf(marker);
  if (url.indexOf('res.cloudinary.com') === -1 || i === -1) return url;
  const rest = url.slice(i + marker.length);
  const firstSeg = rest.split('/')[0];
  if (/^[a-z]{1,3}_/.test(firstSeg)) return url; // already has a transformation
  return url.slice(0, i + marker.length) + `f_auto,q_auto,c_limit,w_${width || 1200}/` + rest;
}

export const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const rupees = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
