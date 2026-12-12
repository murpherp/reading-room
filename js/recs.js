// Recommendations: free automatic suggestions from Open Library, and the
// "Ask Claude" request you paste into claude.ai (and its reply, pasted back).
import * as store from './store.js';
import { findOne } from './covers.js';

const OL = 'https://openlibrary.org';
const FIELDS = 'key,title,author_name,cover_i,first_publish_year,number_of_pages_median,subject,language';
export const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)|[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
export const bookKey = (t, a) => `${norm(t)}|${norm(a).split(' ').pop()}`;

const GENERIC = /^(fiction|general|literature|novel|novels|large type books|accessible book|protected daisy|in library|lending library|english literature|american literature|fiction, general|reading level|nyt:|new york times|open library|long now|textbooks|juvenile|translations|history|history and criticism|literary fiction|man booker|booker|award|prize|bestseller|english fiction|american fiction|german fiction|french fiction|classic literature|classics|literary|criticism|biography|social life and customs|open_syllabus|fiction in english|.*language books|.*study and teaching|translations into|reading materials|spanish language|german language|french language)/i;
const cleanTitle = t => String(t || '').replace(/\s*[\[(].*?[\])]/g, '').replace(/\s+NA$/, '').trim();
const KIDS = /juvenile|children|picture book|young adult|board book|readers \(|easy reading/i;

function owned() {
  const s = new Set();
  for (const b of store.all()) { s.add(bookKey(b.title, b.author)); if (b.olKey) s.add(b.olKey); }
  return s;
}

async function olSearch(params, limit = 30) {
  const p = new URLSearchParams({ ...params, fields: FIELDS, limit: String(limit), lang: 'en' });
  const r = await fetch(`${OL}/search.json?${p}`);
  if (!r.ok) return [];
  return (await r.json()).docs || [];
}

export async function autoRecs() {
  const books = store.all();
  const st = store.settings();
  const dismissed = new Set(st.dismissed);
  const have = owned();
  const liked = books.filter(b => b.shelf === 'finished' && b.rating >= 4).sort((a, b) => b.rating - a.rating);
  const seed = liked.length ? liked : books.filter(b => b.shelf !== 'dnf');
  const disliked = new Set(books.filter(b => b.shelf === 'dnf' || (b.rating && b.rating <= 2)).flatMap(b => (b.subjects || []).map(x => x.toLowerCase())));

  // Your taste profile: specific subjects weighted by how much you liked the books.
  const weight = new Map(), from = new Map();
  for (const b of seed) for (const s of (b.subjects || [])) {
    if (GENERIC.test(s) || s.length > 40) continue;
    const k = s.toLowerCase();
    weight.set(k, (weight.get(k) || 0) + (b.rating ? b.rating / 5 : 0.6));
    if (!from.has(k) || (b.rating > (from.get(k).b.rating || 0))) from.set(k, { s, b });
  }
  // One distinctive subject per liked book, so suggestions spread across your taste.
  const chosen = new Set(), topSubjects = [];
  for (const b of seed.slice(0, 8)) {
    const best = (b.subjects || []).map(x => x.toLowerCase()).filter(k => weight.has(k) && !chosen.has(k)).sort((x, y) => weight.get(y) - weight.get(x))[0];
    if (best) { chosen.add(best); topSubjects.push({ s: from.get(best).s.replace(/\s*--.*$/, ''), b }); }
  }
  const score = d => (d.subject || []).reduce((t, x) => { const k = x.toLowerCase(); return t + (weight.get(k) || 0) - (disliked.has(k) && !weight.has(k) ? 0.5 : 0); }, 0);

  const authorNames = new Map(books.map(b => [b.author.toLowerCase(), b.author]));
  const heartList = st.hearts.map(h => authorNames.get(h) || h).slice(0, 6);

  const jobs = [
    ...heartList.map(a => olSearch({ author: a, sort: 'readinglog' }, 12).then(docs => docs.map(d => ({ d, why: `More from ${a}, an author you love.`, s: 99 })))),
    ...topSubjects.map(({ s, b }) => olSearch({ q: `subject:"${s}"`, sort: 'readinglog' }).then(docs => docs.map(d => ({ d, s: score(d), why: b.rating ? `Like ${b.title} (${b.rating} stars), it deals with ${s.toLowerCase()}.` : `Like ${b.title}, it deals with ${s.toLowerCase()}.` })))),
  ];
  const results = (await Promise.allSettled(jobs)).flatMap(r => r.status === 'fulfilled' ? r.value : []);

  const likedTitles = new Set(books.map(b => norm(b.title)));
  const pick = [], seen = new Set();
  const consider = x => {
    const a = (x.d.author_name || [])[0] || '';
    const title = cleanTitle(x.d.title);
    const k = bookKey(title, a);
    if (x.s !== 99 && (x.d.subject || []).some(t => KIDS.test(t))) return;
    if (x.d.language && !x.d.language.includes('eng')) return;
    if (likedTitles.has(norm(x.d.title))) return;
    if (!title || !a || have.has(k) || have.has(x.d.key) || seen.has(k) || dismissed.has(k)) return;
    seen.add(k);
    pick.push({ title, author: a, olKey: x.d.key, coverId: x.d.cover_i || 0, year: x.d.first_publish_year || 0, pages: x.d.number_of_pages_median || 0, subjects: (x.d.subject || []).slice(0, 12), why: x.why, s: x.s });
  };
  // Up to 2 per loved author, then the subject matches that overlap most with your taste.
  const perAuthor = {};
  for (const x of results.filter(x => x.s === 99)) { const a = x.d.author_name?.[0]; if ((perAuthor[a] = (perAuthor[a] || 0) + 1) <= 3) consider(x); }
  const authorPicks = pick.splice(0).slice(0, 2 * heartList.length);
  // Best matches from each subject in turn.
  const bySubj = new Map();
  for (const x of results.filter(x => x.s !== 99 && x.s >= 1.3)) { if (!bySubj.has(x.why)) bySubj.set(x.why, []); bySubj.get(x.why).push(x); }
  const queues = [...bySubj.values()].map(q => q.sort((a, b) => b.s - a.s));
  for (let i = 0; i < 30; i++) for (const q of queues) if (q[i]) consider(q[i]);
  const subjectPicks = pick.splice(0);
  const out = [];
  while (out.length < 18 && (authorPicks.length || subjectPicks.length)) {
    if (subjectPicks.length) out.push(subjectPicks.shift());
    if (subjectPicks.length) out.push(subjectPicks.shift());
    if (authorPicks.length) out.push(authorPicks.shift());
  }
  return out.slice(0, 18);
}

export function claudePrompt(mood) {
  const books = store.all();
  const hearts = new Set(store.settings().hearts);
  const line = b => {
    let s = `- ${b.title} by ${b.author}`;
    if (b.rating) s += ` (${b.rating}/5)`;
    if (hearts.has(b.author.toLowerCase())) s += ' [favourite author]';
    if (b.review) s += ` My notes: "${b.review.replace(/\s+/g, ' ').slice(0, 220)}"`;
    return s;
  };
  const fin = books.filter(b => b.shelf === 'finished').sort((a, b) => (b.rating - a.rating) || String(b.finished).localeCompare(String(a.finished))).slice(0, 60);
  const dnf = books.filter(b => b.shelf === 'dnf');
  const cur = books.filter(b => b.shelf === 'reading');
  const want = books.filter(b => b.shelf === 'want');
  const parts = [
    'I keep a reading journal. Based on my taste below, recommend 10 books I have not read and that are not already on my lists.',
    mood ? `Right now I am in the mood for: ${mood}` : '',
    fin.length ? `Books I finished, with my rating out of 5:\n${fin.map(line).join('\n')}` : '',
    dnf.length ? `Books I gave up on (avoid things like these):\n${dnf.map(line).join('\n')}` : '',
    cur.length ? `Currently reading:\n${cur.map(b => `- ${b.title} by ${b.author}`).join('\n')}` : '',
    want.length ? `Already on my want-to-read list (do not suggest these):\n${want.map(b => `- ${b.title} by ${b.author}`).join('\n')}` : '',
    books.length > fin.length + dnf.length + cur.length + want.length ? `Other books I have already read (do not suggest these):\n${books.filter(b => b.shelf === 'finished' && !fin.includes(b)).map(b => `- ${b.title} by ${b.author}`).join('\n')}` : '',
    'Reply with exactly 10 lines and nothing else, one book per line, in this format:\nTitle | Author | One sentence on why I would like it, referring to books I loved',
  ];
  return parts.filter(Boolean).join('\n\n');
}

export function parseReply(text) {
  const out = [];
  for (let raw of String(text).split('\n')) {
    raw = raw.replace(/\*\*|__|`/g, '').trim();
    if (!raw.includes('|')) continue;
    const parts = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').split('|').map(s => s.trim().replace(/^["“]|["”]$/g, ''));
    if (parts.length < 2 || !parts[0] || /^title$/i.test(parts[0])) continue;
    out.push({ title: parts[0], author: parts[1].replace(/^by\s+/i, ''), why: parts.slice(2).join(' | ') });
  }
  return out.slice(0, 20);
}

export async function resolve(list) {
  const have = owned();
  return Promise.all(list.map(async x => {
    const hit = await findOne(x.title, x.author);
    const r = { ...x, olKey: hit?.olKey || '', coverId: hit?.coverId || 0, year: hit?.year || 0, pages: hit?.pages || 0, subjects: hit?.subjects || [] };
    r.owned = have.has(bookKey(x.title, x.author)) || (r.olKey && have.has(r.olKey));
    return r;
  }));
}
