// Turns a StoryGraph or Goodreads CSV export into books.
import { newBook } from './store.js';

const d = s => {
  const m = String(s || '').match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
};
const fmt = s => {
  s = String(s || '').toLowerCase();
  if (/audio/.test(s)) return 'audio';
  if (/digital|kindle|ebook|e-book/.test(s)) return 'ebook';
  if (/paper|hard|mass|print/.test(s)) return 'paper';
  return '';
};
const shelfOf = s => ({ 'read': 'finished', 'to-read': 'want', 'currently-reading': 'reading', 'did-not-finish': 'dnf' }[String(s || '').trim().toLowerCase()] || 'want');
const isbnClean = s => String(s || '').replace(/[^0-9Xx]/g, '');

// Repairs text that was saved as UTF-8 but re-read as Windows-1252
// (e.g. "le CarrÃ©" -> "le Carré"), which happens when a CSV passes through Safari or Excel.
const CP1252 = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
export function fixMojibake(text) {
  return text.replace(/[Â-ô][\u0080-˿ -™]{1,3}/g, run => {
    const bytes = [];
    for (const ch of run) {
      const c = ch.codePointAt(0);
      const b = c < 0x100 ? c : CP1252[c];
      if (b === undefined) return run;
      bytes.push(b);
    }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)); } catch { return run; }
  });
}

export function parseCSV(text) {
  const res = window.Papa.parse(fixMojibake(text.trim()), { header: true, skipEmptyLines: true });
  const rows = res.data || [];
  if (!rows.length) return { kind: 'unknown', books: [] };
  const cols = Object.keys(rows[0]);
  if (cols.includes('Read Status')) return { kind: 'StoryGraph', books: rows.map(fromStoryGraph).filter(Boolean) };
  if (cols.includes('Exclusive Shelf')) return { kind: 'Goodreads', books: rows.map(fromGoodreads).filter(Boolean) };
  return { kind: 'unknown', books: [] };
}

function fromStoryGraph(r) {
  if (!r.Title) return null;
  const shelf = shelfOf(r['Read Status']);
  const range = String(r['Dates Read'] || '').split(',').pop() || '';
  const [s, f] = range.split('-').map(d);
  const tags = [r.Moods, r.Tags].filter(Boolean).join(',').split(',').map(t => t.trim()).filter(Boolean);
  return newBook({
    title: r.Title.trim(),
    author: String(r.Authors || '').split(',')[0].trim(),
    isbn: isbnClean(r['ISBN/UID']).length >= 10 ? isbnClean(r['ISBN/UID']) : '',
    format: fmt(r.Format), shelf,
    added: d(r['Date Added']) || undefined,
    started: s || '',
    finished: shelf === 'finished' ? (d(r['Last Date Read']) || f || '') : (shelf === 'dnf' ? (f || d(r['Last Date Read'])) : ''),
    rating: Math.round((parseFloat(r['Star Rating']) || 0) * 2) / 2,
    review: (r.Review || '').trim(),
    tags: [...new Set(tags)].slice(0, 8),
  });
}

function fromGoodreads(r) {
  if (!r.Title) return null;
  const shelf = shelfOf(r['Exclusive Shelf']);
  return newBook({
    title: r.Title.trim(),
    author: String(r.Author || '').trim(),
    isbn: isbnClean(r.ISBN13) || isbnClean(r.ISBN),
    pages: parseInt(r['Number of Pages'], 10) || 0,
    year: parseInt(r['Original Publication Year'] || r['Year Published'], 10) || 0,
    format: fmt(r.Binding), shelf,
    added: d(r['Date Added']) || undefined,
    finished: shelf === 'finished' ? d(r['Date Read']) : '',
    rating: parseInt(r['My Rating'], 10) || 0,
    review: (r['My Review'] || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim(),
    tags: String(r.Bookshelves || '').split(',').map(t => t.trim()).filter(t => t && !['to-read', 'read', 'currently-reading'].includes(t)).slice(0, 8),
  });
}
