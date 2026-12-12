// Finding books and cover art (Open Library first, Google Books as fallback),
// plus the designed cover used whenever no real art exists.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

import { countriesFrom } from './places.js';

const OL = 'https://openlibrary.org';
const FIELDS = 'key,title,author_name,author_alternative_name,cover_i,first_publish_year,number_of_pages_median,isbn,subject,place,editions,editions.title,editions.cover_i,editions.language';

export const olCover = (id, size = 'L') => `https://covers.openlibrary.org/b/id/${id}-${size}.jpg`;

const isLatin = t => /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{S}]*$/u.test(t || '');

// Open Library sometimes files a book under its original-language author name.
// Pick a readable Latin-script spelling from the alternatives when that happens.
export function latinAuthor(name, alts = []) {
  if (!name || isLatin(name)) return name || '';
  const c = alts.filter(a => /^[A-Za-z][A-Za-z .'-]+$/.test(a) && !a.includes(',') && a.trim().split(/\s+/).length >= 2);
  if (!c.length) return name;
  const last = {}; c.forEach(a => { const l = a.trim().split(/\s+/).pop().toLowerCase(); last[l] = (last[l] || 0) + 1; });
  const full = a => { const f = a.trim().split(/\s+/)[0]; return f.length > 2 && !f.includes('.') ? 0 : 1; };
  const caps = a => (a === a.toUpperCase() ? 1 : 0);
  return c.sort((a, b) => caps(a) - caps(b) || last[b.trim().split(/\s+/).pop().toLowerCase()] - last[a.trim().split(/\s+/).pop().toLowerCase()] || full(a) - full(b) || a.length - b.length)[0].trim();
}

function mapDoc(d) {
  const ed = d.editions?.docs?.[0];
  const enEd = ed && (ed.language || []).includes('eng') ? ed : null;
  return {
    title: (enEd?.title && !isLatin(d.title) ? enEd.title : d.title) || '',
    author: latinAuthor((d.author_name || [])[0], d.author_alternative_name),
    olKey: d.key || '',
    coverId: (enEd?.cover_i && !isLatin(d.title) ? enEd.cover_i : d.cover_i) || d.cover_i || 0,
    year: d.first_publish_year || 0,
    pages: d.number_of_pages_median || 0,
    isbn: (d.isbn || []).find(i => i.length === 13) || (d.isbn || [])[0] || '',
    subjects: (d.subject || []).slice(0, 12),
    places: (d.place || []).slice(0, 24),
  };
}

export async function searchBooks(q, limit = 12, signal) {
  const url = `${OL}/search.json?q=${encodeURIComponent(q)}&fields=${FIELDS}&limit=${limit}&lang=en`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error('search failed');
  const j = await r.json();
  return (j.docs || []).map(mapDoc).filter(b => b.title);
}

export async function findOne(title, author) {
  const params = new URLSearchParams({ title, fields: FIELDS, limit: "5", lang: "en" });
  if (author) params.set('author', author);
  try {
    const r = await fetch(`${OL}/search.json?${params}`);
    const j = await r.json();
    const docs = (j.docs || []).map(mapDoc);
    return docs.find(d => d.coverId) || docs[0] || null;
  } catch { return null; }
}

async function googleCover(title, author, isbn) {
  const q = isbn ? `isbn:${isbn}` : `intitle:${title}${author ? ` inauthor:${author}` : ''}`;
  try {
    const r = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=3&fields=items(volumeInfo/imageLinks)`);
    const j = await r.json();
    for (const it of j.items || []) {
      const l = it.volumeInfo?.imageLinks;
      const src = l?.thumbnail || l?.smallThumbnail;
      if (src) return src.replace('http://', 'https://').replace('&edge=curl', '') + '&fife=w600';
    }
  } catch { /* offline or rate limited */ }
  return '';
}

// Loads an image to make sure it is a real cover and not a 1px placeholder.
// Loads an image and returns its width/height ratio, or 0 if it is missing or tiny.
function measure(url) {
  return new Promise(res => {
    if (!url) return res(0);
    const img = new Image();
    const t = setTimeout(() => res(0), 9000);
    img.onload = () => { clearTimeout(t); res(img.naturalWidth > 40 && img.naturalHeight > 60 ? img.naturalWidth / img.naturalHeight : 0); };
    img.onerror = () => { clearTimeout(t); res(0); };
    img.src = url;
  });
}
export async function checkImage(url) { return (await measure(url)) > 0; }

// A printed book cover is about 2:3. Audiobook and CD covers are close to square.
export const bookShaped = r => r >= 0.56 && r <= 0.78;

// Covers that aren't book-shaped are shown whole, over a soft blurred copy of
// themselves, instead of being cropped to fit the frame.
window.rrFit = img => {
  if (img.naturalWidth < 40) { img.remove(); return; }
  const c = img.parentElement;
  if (!c) return;
  const fit = !bookShaped(img.naturalWidth / img.naturalHeight);
  c.classList.toggle('fit', fit);
  if (fit) c.style.setProperty('--img', `url("${img.currentSrc || img.src}")`);
};

// Fills in cover, work key, pages, subjects for a book. Returns a patch.
// ---------- Apple Books covers ----------
// Apple's free store search returns the publisher's own cover art, usually the
// current, cleanest edition, at high resolution. US store, matching title and author only.
const simple = t => String(t || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .split(/[:(\[]/)[0].replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const lastName = a => { const p = simple(String(a || '').split(/,|&| and /)[0]).split(' '); return p[p.length - 1] || ''; };
export async function appleCovers(title, author) {
  try {
    const q = encodeURIComponent(`${title} ${author || ''}`.trim());
    const r = await fetch(`https://itunes.apple.com/search?term=${q}&media=ebook&entity=ebook&country=us&limit=15`);
    if (!r.ok) return [];
    const j = await r.json();
    const want = simple(title), sn = lastName(author);
    const hits = (j.results || []).filter(x => x.artworkUrl100 && simple(x.trackName) === want && (!sn || simple(x.artistName).includes(sn)));
    // Plain author credit first (others are often translations or abridged editions).
    hits.sort((a, b) => (simple(a.artistName) === simple(author) ? 0 : 1) - (simple(b.artistName) === simple(author) ? 0 : 1));
    return [...new Set(hits.map(x => x.artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/, '/600x900bb.jpg')))];
  } catch { return []; }
}

export async function enrich(book) {
  const patch = { coverChecked: true };
  let hit = null;
  if (!book.olKey || !book.subjects?.length || !book.cover || book.places === undefined) hit = await findOne(book.title, book.author);
  if (hit && book.places === undefined) patch.places = countriesFrom(hit.places, hit.subjects);
  if (hit) {
    if (!book.olKey) patch.olKey = hit.olKey;
    if (!book.pages && hit.pages) patch.pages = hit.pages;
    if (!book.year && hit.year) patch.year = hit.year;
    if (!book.subjects?.length) patch.subjects = hit.subjects;
    if (!book.isbn && hit.isbn) patch.isbn = hit.isbn;
  }
  if (!book.cover) {
    const tries = (await appleCovers(book.title, book.author)).slice(0, 2);
    if (hit?.coverId) tries.push(olCover(hit.coverId));
    if (book.isbn) tries.push(`https://covers.openlibrary.org/b/isbn/${book.isbn}-L.jpg?default=false`);
    // Take the first book-shaped cover; keep an odd-shaped one only as a last resort.
    let odd = '';
    const consider = async u => {
      const r = await measure(u);
      if (!r) return false;
      if (bookShaped(r)) { patch.cover = u; return true; }
      odd = odd || u;
      return false;
    };
    for (const u of tries) if (await consider(u)) break;
    if (!patch.cover && odd) {
      // e.g. the audiobook edition was found first: look through other editions.
      const alts = await altCovers({ ...book, ...patch });
      for (const u of alts.slice(0, 8)) if (u !== odd && await consider(u)) break;
    }
    if (!patch.cover) {
      const g = await googleCover(book.title, book.author, book.isbn);
      if (g && !odd) await consider(g);
    }
    if (!patch.cover && odd) patch.cover = odd;
  }
  return patch;
}

// Other editions' covers, for the "choose a different cover" strip.
export async function altCovers(book) {
  const apple = await appleCovers(book.title, book.author);
  const ids = new Set();
  try {
    let key = book.olKey;
    if (!key) key = (await findOne(book.title, book.author))?.olKey;
    if (key) {
      const r = await fetch(`${OL}${key}/editions.json?limit=60`);
      const j = await r.json();
      for (const e of j.entries || []) for (const c of e.covers || []) if (c > 0) ids.add(c);
    }
  } catch { /* ignore */ }
  return [...apple, ...[...ids].slice(0, 24).map(id => olCover(id))];
}

// ---------- designed cover ----------
const CLOTH = ['#5c1a1b', '#1f3b2d', '#22262e', '#3d2a1e', '#4a4a46', '#6b4e1f', '#3b2233', '#1e3340', '#2b2a27', '#5a2e24'];
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// Measures a word in the cover typeface, so the title can be sized to fit the
// longest word on one line at any cover size (sizes are in container units).
let ctx;
const widths = new Map();
function wordWidth(word, font) {
  const k = font + word;
  if (widths.has(k)) return widths.get(k);
  ctx = ctx || document.createElement('canvas').getContext('2d');
  ctx.font = `${font} 100px "Times New Roman", Times, serif`;
  const w = ctx.measureText(word).width;
  widths.set(k, w);
  return w;
}
// Largest size (in % of cover width) at which the widest word still fits the inner panel.
function fit(text, font, base, room = 64) {
  const widest = Math.max(1, ...String(text).split(/\s+/).filter(Boolean).map(w => wordWidth(w, font)));
  return Math.min(base, (room * 100) / widest);
}

export function designedCover(title, author) {
  const t = title || 'Untitled';
  const c = CLOTH[hash(t + author) % CLOTH.length];
  const len = t.length;
  const base = len < 12 ? 16 : len < 24 ? 13.5 : len < 40 ? 11.5 : len < 64 ? 9.8 : 8.5;
  const fs = fit(t, '700', base);
  const fa = fit(author || '', 'italic 400', Math.min(fs * .7, 10.5));
  return `<div class="gen" style="--c:${c};--fs:${fs.toFixed(2)}cqi;--fa:${fa.toFixed(2)}cqi" aria-hidden="true"><div class="gen-in"><span class="gen-t">${esc(t)}</span><span class="gen-r"></span><span class="gen-a">${esc(author || '')}</span></div></div>`;
}

export function coverHTML(book, scale = 1) {
  const gen = designedCover(book.title, book.author, scale);
  if (!book.cover) return gen;
  // If the image fails later, swap to the designed cover in place.
  return `${gen}<img src="${esc(book.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" onload="rrFit(this)">`;
}
