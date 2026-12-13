import * as store from './store.js';
import { esc, coverHTML, designedCover, olCover, searchBooks, enrich, altCovers } from './covers.js';
import { parseCSV } from './importer.js';
import { autoRecs, claudePrompt, parseReply, resolve, bookKey } from './recs.js';
import { SAMPLE } from './sample.js';
import { seriesList, seriesOf } from './series.js';
import { parsePlaces, countriesFrom, show as placeName, COUNTRIES } from './places.js';
import { drawMap, mapReady } from './map.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const SHELVES = [
  { id: 'reading', name: 'Reading now', empty: 'Drag a book here when you start it' },
  { id: 'want', name: 'Want to read', empty: 'Search for a book, or drag one back here' },
  { id: 'finished', name: 'Finished', empty: 'Drag a book here when you finish it' },
  { id: 'dnf', name: 'Did not finish', empty: 'Books you set aside land here' },
];
const SHELF_NAME = Object.fromEntries(SHELVES.map(s => [s.id, s.name]));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 7 4.5c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.6 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>';

const ui = { owned: false, view: 'shelves', q: '', finSort: 'recent', expanded: new Set(), dragging: false, pending: false, sortables: [], year: new Date().getFullYear() };

// ---------- helpers ----------
const fmtDate = s => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : ''; };
const fmtMonth = s => { const m = String(s || '').match(/^(\d{4})-(\d\d)/); return m ? `${MONTHS[+m[2] - 1]} ${m[1]}` : ''; };
// A finish date can be exact, month only or year only (from Fill in dates).
const fmtWhen = (s, approx) => approx === 'year' ? String(s || '').slice(0, 4) : fmtMonth(s);
// Every completed read of a book: earlier reads, plus the current one if it's on Finished.
function readsOf(b) {
  // i counts reads from 0: anything above 0 is a reread.
  const out = (b.reads || []).map((r, i) => ({ b, i, finished: r.finished || '', approx: r.approx || '' }));
  if (b.shelf === 'finished') out.push({ b, i: out.length, finished: b.finished || '', approx: b.finishedApprox || '' });
  return out;
}
const timesRead = b => readsOf(b).length;
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const half = v => (v % 1 ? `${Math.floor(v)}½` : String(v));
const starsHTML = v => `<span class="stars" style="--v:${v}" aria-label="${v} out of 5 stars">★★★★★</span>`;
const matches = (b, q) => !q || `${b.title} ${b.author} ${(b.tags || []).join(' ')}`.toLowerCase().includes(q);

function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Undo</button>' : ''}`;
  t.hidden = false;
  clearTimeout(toast.t);
  if (undo) $('button', t).onclick = () => { undo(); t.hidden = true; };
  toast.t = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 3500);
}
window.addEventListener('rr-save-failed', () => toast('Could not save. Your browser storage may be full.'));

function bookCard(b) {
  let meta = '';
  if (b.shelf === 'reading') {
    // Page progress when the page count is known; otherwise the percentage Apple Books reports.
    const pct = b.pages ? Math.min(100, Math.round((b.progress || 0) / b.pages * 100)) : Math.round((b.pct || 0) * 100);
    const text = b.pages ? `${pct}% · p. ${b.progress || 0} of ${b.pages}` : b.pct ? `${pct}% read` : (b.started ? `Since ${fmtDate(b.started)}` : '');
    meta = `<div class="prog" aria-hidden="true"><i style="width:${pct}%"></i></div><div class="meta">${text}${b.reads?.length ? `<span class="reads-n">Rereading</span>` : ''}</div>`;
  } else if (b.shelf === 'finished') {
    const n = timesRead(b);
    meta = `<div class="meta">${b.rating ? starsHTML(b.rating) : ''} ${b.finished ? `<span>${fmtWhen(b.finished, b.finishedApprox)}</span>` : ''}${n > 1 ? `<span class="reads-n" title="Read ${n} times">Read ${n}×</span>` : ''}</div>`;
  } else if (b.shelf === 'dnf') {
    meta = `<div class="meta">${b.pages && b.progress ? `Stopped at p. ${b.progress}` : (b.finished ? `Set aside ${fmtMonth(b.finished)}` : '')}</div>`;
  }
  return `<article class="book" data-id="${esc(b.id)}" tabindex="0" role="button" aria-label="${esc(b.title)} by ${esc(b.author)}">
    <div class="cover">${coverHTML(b)}</div>
    <h3 class="t">${esc(b.title)}</h3><p class="a">${esc(b.author)}</p>${meta}</article>`;
}

function sorted(shelf) {
  const list = store.all().filter(b => b.shelf === shelf);
  // Every sort ends in the same tie-breakers, so books never swap places between
  // visits (the server returns books in no particular order).
  const ties = (a, b) => String(a.title).localeCompare(String(b.title)) || String(a.id).localeCompare(String(b.id));
  // Newest finish date first; books without a date go after, newest added first.
  const recent = (a, b) => String(b.finished || '').localeCompare(String(a.finished || '')) || String(b.added || '').localeCompare(String(a.added || '')) || ties(a, b);
  const surname = s => String(s || '').trim().split(/\s+/).pop();
  if (shelf === 'finished') {
    const by = {
      recent,
      rating: (a, b) => (b.rating || 0) - (a.rating || 0) || recent(a, b),
      title: (a, b) => ties(a, b),
      author: (a, b) => surname(a.author).localeCompare(surname(b.author)) || String(a.author).localeCompare(String(b.author)) || ties(a, b),
    };
    return list.sort(by[ui.finSort] || recent);
  }
  if (shelf === 'dnf') return list.sort(recent);
  return list.sort((a, b) => (a.order || 0) - (b.order || 0) || ties(a, b));
}

// ---------- shelves view ----------
// The columns fill the window below the masthead, so each one scrolls on its own
// while the page itself only scrolls past the header.
function fitBoard() {
  const b = $('#board');
  if (!b || b.offsetParent === null) return;
  const top = b.getBoundingClientRect().top + window.scrollY;
  const h = Math.max(380, window.innerHeight - Math.min(top, 260) - 20);
  b.style.setProperty('--board-h', h + 'px');
}
window.addEventListener('resize', () => requestAnimationFrame(fitBoard));
// Redraws a section but keeps the covers that haven't changed, so their
// images don't blank out and reload every time something is saved.
function paint(el, html) {
  const old = new Map();
  for (const c of $$('.cover[data-k]', el)) {
    if (!old.has(c.dataset.k)) old.set(c.dataset.k, []);
    old.get(c.dataset.k).push(c);
  }
  el.innerHTML = html;
  for (const c of $$('.cover', el)) {
    const k = c.innerHTML;
    const keep = old.get(k)?.shift();
    if (!keep) { c.dataset.k = k; continue; }
    const fit = keep.classList.contains('fit');
    keep.className = c.className;
    keep.classList.toggle('fit', fit);
    for (const a of ['data-id', 'title']) if (c.hasAttribute(a)) keep.setAttribute(a, c.getAttribute(a));
    c.replaceWith(keep);
  }
}

function renderShelves() {
  const el = $('#view-shelves');
  ui.sortables.forEach(s => s.destroy());
  ui.sortables = [];
  const total = store.all().length;
  const hasSample = store.all().some(b => b.sample);
  let html = '';
  if (!total) {
    html += `<div class="empty"><h2>Your shelves are empty</h2><p>Bring in your history from StoryGraph or Goodreads, or search for the first book you want to log.</p>
      <div class="acts"><button class="btn primary" data-act="import">Import my books</button><button class="btn" data-act="add">Add a book</button><button class="btn quiet" data-act="sample">Try a sample shelf</button></div></div>`;
  }
  if (hasSample) html += `<p class="note" style="padding-top:18px">Some of these are sample books. <button class="link" data-act="clearSample">Remove sample books</button></p>`;
  const ownedN = store.all().filter(b => b.owned).length;
  if (ownedN) html += `<div class="board-tools"><button type="button" class="link" data-act="owned" aria-pressed="${ui.owned}">${ui.owned ? `Showing the ${ownedN} books you own · Show all` : `Only books I own (${ownedN})`}</button></div>`;
  html += '<div class="board" id="board">';
  for (const s of SHELVES) {
    const list = sorted(s.id);
    const vis = b => matches(b, ui.q) && (!ui.owned || b.owned);
    const shown = list.filter(vis);
    const count = ui.q || ui.owned ? `${shown.length} of ${list.length}` : `${list.length} ${list.length === 1 ? 'book' : 'books'}`;
    html += `<section class="shelf ${s.id}" aria-labelledby="h-${s.id}">
      <div class="shelf-head"><h2 id="h-${s.id}">${s.name}</h2><span class="count">${count}</span>
        <div class="tools">
          ${s.id === 'finished' && list.some(b => !b.rating) ? `<button type="button" class="link" data-act="quickrate">Rate ${list.filter(b => !b.rating).length} unrated</button>` : ''}
          ${s.id === 'finished' && list.some(needsDate) ? `<button type="button" class="link" data-act="quickdates">Add ${list.filter(needsDate).length} missing ${list.filter(needsDate).length === 1 ? 'date' : 'dates'}</button>` : ''}
          ${s.id === 'finished' && list.length > 1 ? `<label><span class="sr">Sort finished books</span><select id="finSort">${[['recent', 'Most recent'], ['rating', 'Highest rated'], ['title', 'Title'], ['author', 'Author']].map(([v, l]) => `<option value="${v}" ${ui.finSort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
        </div></div>
       <div class="row ${list.length ? '' : 'is-empty'}" data-shelf="${s.id}" data-empty="${esc(s.empty)}">${list.map(b => bookCard(b).replace('<article', vis(b) ? '<article' : '<article hidden')).join('')}</div>
    </section>`;
  }
  html += '</div>';
  // Keep each column (and the board, on phones) scrolled where it was, so saving a book doesn't jump back.
  const scrolls = Object.fromEntries($$('.row[data-shelf]', el).map(r => [r.dataset.shelf, [r.scrollLeft, r.scrollTop]]));
  const boardX = $('#board', el)?.scrollLeft || 0;
  const y = window.scrollY;
  paint(el, html);
  for (const r of $$('.row[data-shelf]', el)) { const v = scrolls[r.dataset.shelf]; if (v) { r.scrollLeft = v[0]; r.scrollTop = v[1]; } }
  if (boardX) $('#board', el).scrollLeft = boardX;
  if (window.scrollY !== y) window.scrollTo(0, y);
  fitBoard();
  if (!window.Sortable) return;
  for (const row of $$('.row', el)) {
    ui.sortables.push(window.Sortable.create(row, {
      group: 'shelves', animation: 160, delay: 220, delayOnTouchOnly: true, touchStartThreshold: 6, forceFallback: true, fallbackTolerance: 4, fallbackClass: 'drag-float', scroll: true, bubbleScroll: true,
      sort: ['want', 'reading'].includes(row.dataset.shelf), draggable: '.book', ghostClass: 'sortable-ghost',
      onStart: () => { ui.dragging = true; },
      onEnd: evt => { ui.dragging = false; onDrop(evt); },
    }));
  }
}

function applyMove(b, to) {
  const from = b.shelf;
  if (from === to) return b;
  // Dates fill in automatically (started today, finished today) unless this
  // particular book is marked "Don't record dates".
  const skip = !!b.noDates;
  const t = skip ? '' : store.today();
  if (to === 'reading') {
    // Rereading: the finished read moves into the book's history. Rating and review stay on the book.
    if (from === 'finished') { b.reads = [...(b.reads || []), { started: b.started || '', finished: b.finished || '', ...(b.finishedApprox ? { approx: b.finishedApprox } : {}) }]; delete b.finishedApprox; delete b.dateUnknown; b.finished = ''; b.started = t; b.progress = 0; delete b.pct; }
    else if (!b.started || from === 'want') b.started = b.started || t;
    if (from === 'dnf') b.finished = '';
  }
  if (to === 'finished') { b.finished = b.finished && from === 'finished' ? b.finished : t; if (b.pages) b.progress = b.pages; }
  if (to === 'dnf') b.finished = t;
  if (to === 'want') { b.finished = from === 'finished' ? b.finished : ''; }
  b.shelf = to;
  return b;
}

function onDrop(evt) {
  const id = evt.item.dataset.id, to = evt.to.dataset.shelf, from = evt.from.dataset.shelf;
  const snap = store.snapshot();
  const changed = [];
  if (from !== to) {
    const b = structuredClone(store.get(id));
    const wasFinished = b.shelf === 'finished';
    applyMove(b, to);
    changed.push(b);
    store.put(b);
    const msg = to === 'reading' && wasFinished ? `Started a re-read of ${b.title}` : `Moved to ${SHELF_NAME[to]}`;
    const undo = () => store.restore(snap);
    if (to === 'finished' || to === 'dnf') setTimeout(() => openBook(id, true, () => toast(msg, undo)), 120);
    else toast(msg, undo);
  }
  if (['want', 'reading'].includes(to)) {
    const list = $$('.book', evt.to).map((el, i) => { const b = structuredClone(store.get(el.dataset.id)); b.order = i; return b; });
    store.putMany(list);
  }
}

// ---------- book dialog ----------
function rateHTML(v) {
  return `<div class="rate"><span class="rwrap">${starsHTML(v)}<span class="rate-hit">${Array.from({ length: 10 }, (_, i) => `<button type="button" data-v="${(i + 1) / 2}" aria-label="${(i + 1) / 2} stars"></button>`).join('')}</span></span><output>${v ? `${half(v)} stars` : 'Not rated'}</output></div>`;
}

function openBook(id, logging = false, onDone) {
  const orig = store.get(id);
  if (!orig) return;
  const d = structuredClone(orig);
  const dlg = $('#bookDlg');
  const heading = logging && d.shelf === 'finished' ? 'Finished. How was it?' : logging && d.shelf === 'dnf' ? 'Set aside. A note for later?' : SHELF_NAME[d.shelf];
  dlg.innerHTML = `<form method="dialog" id="bookForm" novalidate>
    <div class="dlg-head"><h2>${esc(heading)}</h2><button class="x" value="cancel" aria-label="Close">×</button></div>
    <div class="dlg-body"><div class="detail">
      <div class="side"><div class="book"><div class="cover" id="dCover">${coverHTML(d, 1.25)}</div></div>
        <div><button type="button" class="link" id="altBtn">Choose a different cover</button><div class="alts" id="alts" hidden></div></div></div>
      <div class="main">
        <h3>${esc(d.title)}</h3>
        <div class="by"><span>${esc(d.author)}</span><button type="button" class="heart" id="heart" aria-pressed="${store.isHearted(d.author)}">${HEART}<span>${store.isHearted(d.author) ? 'Favourite author' : 'Love this author'}</span></button></div>
        ${seriesLine(d)}
        <div class="fields">
          <label class="f"><span>Shelf</span><select id="fShelf">${SHELVES.map(s => `<option value="${s.id}" ${s.id === d.shelf ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label>
          <label class="f"><span>Format</span><select id="fFormat">${[['', 'Not set'], ['paper', 'Paper'], ['ebook', 'Ebook'], ['audio', 'Audiobook']].map(([v, l]) => `<option value="${v}" ${d.format === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="f wide check"><input type="checkbox" id="fOwned" ${d.owned ? 'checked' : ''}><span>I own a copy</span></label>
          <label class="f wide check" data-on="reading finished dnf"><input type="checkbox" id="fNoDates" ${d.noDates ? 'checked' : ''}><span>Don't record dates for this book</span></label>
          <label class="f dates" data-on="reading finished dnf"><span>Started</span><input type="date" id="fStarted" value="${esc(d.started)}"></label>
          <label class="f dates" data-on="finished dnf"><span id="finLabel">${d.shelf === 'dnf' ? 'Stopped on' : 'Finished'}</span><input type="date" id="fFinished" value="${esc(d.finished)}">${d.finishedApprox ? `<span class="hint">${d.finishedApprox === 'year' ? 'Year only' : 'Month only'}: ${esc(fmtWhen(d.finished, d.finishedApprox))}</span>` : ''}</label>
          <div class="f wide" data-on="reading dnf"><span>Where you are</span><div class="pg">Page <input type="number" inputmode="numeric" min="0" id="fProgress" value="${d.progress || ''}"> of <input type="number" inputmode="numeric" min="0" id="fPages" value="${d.pages || ''}"></div></div>
          <div class="f wide" data-on="finished dnf"><span>Rating</span><div id="rateBox">${rateHTML(d.rating)}</div></div>
          <label class="f wide" data-on="finished dnf"><span>Review</span><textarea id="fReview" maxlength="1200" placeholder="A few sentences: what stayed with you?">${esc(d.review)}</textarea></label>
          <label class="f wide"><span>Places</span><input id="fPlaces" list="countryList" value="${esc((d.places || []).map(placeName).join(', '))}" placeholder="Countries it's set in or about, e.g. Germany, Russia"><span class="hint" id="placesHint">Shown on the map in Stats. Separate with commas; cities work too.</span></label>
          <datalist id="countryList">${COUNTRIES.map(c => `<option value="${esc(placeName(c))}">`).join('')}</datalist>
          <label class="f wide"><span>Tags</span><input id="fTags" value="${esc((d.tags || []).join(', '))}" placeholder="e.g. slow burn, Berlin, classics"><span class="hint">Separate with commas</span></label>
        </div>
        <h4 class="section-label">Quotes</h4>
        <ul class="quotes" id="quotes"></ul>
        <div class="qadd"><input id="qText" placeholder="A line worth keeping" aria-label="Quote"><input id="qPage" type="number" inputmode="numeric" placeholder="Page" aria-label="Page"><button type="button" class="btn small quiet" id="qAdd">Add quote</button></div>
        <div id="readsBox" data-on="reading finished dnf want"></div>
        <details style="margin-top:20px"><summary class="link" style="display:inline">Edit title, author and details</summary>
          <div class="fields" style="margin-top:12px">
            <label class="f"><span>Title</span><input id="fTitle" value="${esc(d.title)}"></label>
            <label class="f"><span>Author</span><input id="fAuthor" value="${esc(d.author)}"></label>
            <label class="f"><span>Published</span><input id="fYear" type="number" value="${d.year || ''}"></label>
            <label class="f"><span>Added</span><input id="fAdded" type="date" value="${esc(d.added)}"></label>
            <label class="f"><span>Series</span><input id="fSeries" value="${esc(d.series?.name || '')}" placeholder="e.g. Cormoran Strike"></label>
            <label class="f"><span>Number in series</span><input id="fSeriesN" type="number" min="0" step="0.5" value="${d.series?.n || ''}"></label>
          </div></details>
      </div></div></div>
    <div class="dlg-foot"><div class="left"><button type="button" class="link danger" id="delBtn">Remove book</button></div>
      <button class="btn quiet" value="cancel">Cancel</button><button class="btn primary" value="save" id="saveBtn">Save</button></div>
  </form>`;

  const sync = () => {
    $$('[data-on]', dlg).forEach(el => { el.hidden = !el.dataset.on.split(' ').includes(d.shelf); });
    $('#finLabel', dlg).textContent = d.shelf === 'dnf' ? 'Stopped on' : 'Finished';
    if (d.noDates) $$('.dates', dlg).forEach(el => { el.hidden = true; });
  };
  d.noDates = !!d.noDates;
  let stash = null;
  $('#fNoDates', dlg).onchange = e => {
    d.noDates = e.target.checked;
    if (d.noDates) { stash = { s: $('#fStarted', dlg).value, f: $('#fFinished', dlg).value }; $('#fStarted', dlg).value = ''; $('#fFinished', dlg).value = ''; }
    else if (stash) { $('#fStarted', dlg).value = stash.s; $('#fFinished', dlg).value = stash.f; }
    sync();
  };
  let allQuotes = false;
  const drawQuotes = () => {
    const qs = d.quotes || [];
    const shown = allQuotes ? qs : qs.slice(0, 5);
    $('#quotes', dlg).innerHTML = (shown.map((q, i) => `<li><span>“${esc(q.text)}”${q.note ? `<em class="qnote">${esc(q.note)}</em>` : ''}</span>${q.page ? `<small>p. ${esc(q.page)}</small>` : q.from === 'apple' ? '<small class="qsrc">Apple Books</small>' : ''}<button type="button" class="link" data-rmq="${i}" aria-label="Remove quote">Remove</button></li>`).join('') || '<li style="border:0;padding:0;color:var(--mute)">None yet.</li>')
      + (qs.length > 5 && !allQuotes ? `<li class="qmore"><button type="button" class="link" id="qMore">Show all ${qs.length} quotes</button></li>` : '');
  };
  // Earlier reads: each has its own dates, or none ("date unknown").
  d.reads = d.reads || [];
  const drawReads = () => {
    const box = $('#readsBox', dlg);
    const n = d.reads.length + (d.shelf === 'finished' ? 1 : 0);
    if (!d.reads.length && d.shelf !== 'finished') { box.innerHTML = ''; return; }
    box.innerHTML = `<h4 class="section-label">${n > 1 ? `Read ${n} times` : 'Times read'}</h4>
      ${d.reads.length ? `<ul class="reads">${d.reads.map((r, i) => `<li>
        <span class="rn">${ordinal(i + 1)} read</span>
        <label><span class="sr">Started</span><input type="date" data-ri="${i}" data-k="started" value="${esc(r.started || '')}" aria-label="${ordinal(i + 1)} read started"></label>
        <span class="to">to</span>
        <label><span class="sr">Finished</span><input type="date" data-ri="${i}" data-k="finished" value="${esc(r.finished || '')}" aria-label="${ordinal(i + 1)} read finished"></label>
        ${!r.started && !r.finished ? '<span class="note">Date unknown</span>' : r.approx ? `<span class="note">${esc(fmtWhen(r.finished, r.approx))}</span>` : ''}
        <button type="button" class="link" data-rmr="${i}">Remove</button></li>`).join('')}</ul>` : ''}
      ${d.shelf === 'finished' ? `<p class="note reads-now">${d.reads.length ? `Your latest read uses the dates above. ` : ''}Read it before? Add each earlier read; leave the dates empty if you don't remember them.</p>` : ''}
      <div class="reads-acts">${d.shelf === 'finished' ? '<button type="button" class="btn small" id="rereadBtn">Read it again</button>' : ''}<button type="button" class="btn small quiet" id="addRead">Add an earlier read</button></div>`;
  };
  $('#readsBox', dlg).addEventListener('click', e => {
    if (e.target.id === 'addRead') { d.reads.push({ started: '', finished: '' }); drawReads(); return; }
    if (e.target.id === 'rereadBtn') {
      const snap = store.snapshot(); collect(); applyMove(d, 'reading'); store.put(d); dlg.returnValue = ''; dlg.close();
      toast(`Started rereading ${d.title}. It's on Reading now.`, () => store.restore(snap));
      return;
    }
    const i = e.target.dataset.rmr; if (i !== undefined) { d.reads.splice(+i, 1); drawReads(); }
  });
  $('#readsBox', dlg).addEventListener('change', e => {
    const i = e.target.dataset.ri; if (i === undefined) return;
    const r = d.reads[+i]; r[e.target.dataset.k] = e.target.value; delete r.approx; drawReads();
  });
  sync(); drawQuotes(); drawReads();
  // A date picker opens on the date already in the box, or on today when it's empty. So when
  // you tap an empty Finished box after entering a start date, put the start date in first:
  // the calendar then opens on the month you started. Left untouched, it's taken out again.
  const fS = $('#fStarted', dlg), fF = $('#fFinished', dlg);
  let primed = '';
  const prime = () => { if (!fF.value && fS.value) { fF.value = fS.value; primed = fS.value; } };
  fF.addEventListener('pointerdown', prime);
  fF.addEventListener('focus', prime);
  fF.addEventListener('change', () => { primed = ''; });
  fF.addEventListener('blur', () => { if (primed && fF.value === primed) fF.value = ''; primed = ''; });
  // A book can't be finished before it was started.
  const limits = () => { fF.min = fS.value || ''; fS.max = fF.value || ''; };
  fS.addEventListener('change', limits); fF.addEventListener('change', limits); limits();
  $('#fPlaces', dlg).onchange = e => {
    const { countries, unknown } = parsePlaces(e.target.value);
    $('#placesHint', dlg).textContent = unknown.length ? `Not recognised, so left off the map: ${unknown.join(', ')}` : countries.length ? `On the map as: ${countries.map(placeName).join(', ')}` : 'Shown on the map in Stats. Separate with commas; cities work too.';
  };

  $('#fShelf', dlg).onchange = e => {
    applyMove(d, e.target.value);
    if (d.noDates) { d.started = ''; d.finished = ''; }
    $('#fStarted', dlg).value = d.started; $('#fFinished', dlg).value = d.finished; $('#fProgress', dlg).value = d.progress || '';
    $('#rateBox', dlg).innerHTML = rateHTML(d.rating); $('#fReview', dlg).value = d.review;
    sync(); drawReads();
  };
  const rb = $('#rateBox', dlg);
  rb.addEventListener('click', e => { const v = +e.target.dataset?.v; if (!v) return; d.rating = d.rating === v ? 0 : v; rb.innerHTML = rateHTML(d.rating); });
  rb.addEventListener('mouseover', e => { const v = e.target.dataset?.v; if (v) $('.stars', rb).style.setProperty('--v', v); });
  rb.addEventListener('mouseleave', () => { const s = $('.stars', rb); if (s) s.style.setProperty('--v', d.rating); });
  $('#heart', dlg).onclick = e => {
    store.toggleHeart(d.author);
    const on = store.isHearted(d.author);
    e.currentTarget.setAttribute('aria-pressed', on);
    $('span', e.currentTarget).textContent = on ? 'Favourite author' : 'Love this author';
  };
  $('#qAdd', dlg).onclick = () => {
    const text = $('#qText', dlg).value.trim(); if (!text) return;
    d.quotes = [...(d.quotes || []), { text, page: $('#qPage', dlg).value.trim() }];
    $('#qText', dlg).value = ''; $('#qPage', dlg).value = ''; drawQuotes();
  };
  $('#quotes', dlg).onclick = e => {
    if (e.target.id === 'qMore') { allQuotes = true; drawQuotes(); return; }
    const i = e.target.dataset.rmq; if (i !== undefined) { d.quotes.splice(+i, 1); drawQuotes(); }
  };
  $('#altBtn', dlg).onclick = async e => {
    const box = $('#alts', dlg); box.hidden = false; e.target.disabled = true;
    box.innerHTML = '<span class="note">Looking for other editions…</span>';
    const urls = await altCovers(d);
    const opts = [{ url: '', html: designedCover(d.title, d.author, .55) }, ...urls.map(u => ({ url: u.replace('-L.jpg', '-M.jpg').replace('/600x900bb.jpg', '/200x300bb.jpg'), full: u }))];
    box.innerHTML = opts.map((o, i) => `<button type="button" data-i="${i}" aria-label="${o.url ? 'Edition cover' : 'Designed cover'}" aria-pressed="${(o.full || '') === d.cover}">${o.url ? `<img src="${esc(o.url)}" alt="" loading="lazy" onerror="this.parentNode.remove()" onload="if(this.naturalWidth<40)this.parentNode.remove()">` : o.html}</button>`).join('');
    if (!urls.length) box.insertAdjacentHTML('beforeend', '<span class="note">No other covers found.</span>');
    box.onclick = ev => {
      const btn = ev.target.closest('button[data-i]'); if (!btn) return;
      const o = opts[+btn.dataset.i];
      d.cover = o.full || ''; d.coverChecked = true; d.coverLocked = true;
      $$('button', box).forEach(x => x.setAttribute('aria-pressed', x === btn));
      $('#dCover', dlg).innerHTML = coverHTML(d, 1.25);
    };
  };
  $('#delBtn', dlg).onclick = () => {
    const snap = store.snapshot(); dlg.close(); store.remove(id);
    toast(`Removed ${orig.title}`, () => store.restore(snap));
  };
  function collect() {
    d.format = $('#fFormat', dlg).value;
    if ($('#fOwned', dlg).checked) d.owned = true; else delete d.owned;
    if (d.noDates) { d.started = ''; d.finished = ''; }
    else {
      d.started = $('#fStarted', dlg).value;
      if (d.shelf === 'finished' || d.shelf === 'dnf') d.finished = $('#fFinished', dlg).value;
    }
    if (d.finished !== orig.finished || !d.finished) delete d.finishedApprox;
    if (d.finished) delete d.dateUnknown;
    // Oldest read first; undated reads first of all (they're usually the old ones).
    d.reads = (d.reads || []).sort((a, b) => String(a.finished || a.started || '').localeCompare(String(b.finished || b.started || '')));
    d.progress = Math.max(0, parseInt($('#fProgress', dlg).value, 10) || 0);
    d.pages = Math.max(0, parseInt($('#fPages', dlg).value, 10) || 0);
    d.review = $('#fReview', dlg).value.trim();
    d.tags = $('#fTags', dlg).value.split(',').map(t => t.trim()).filter(Boolean);
    d.places = parsePlaces($('#fPlaces', dlg).value).countries;
    const nt = $('#fTitle', dlg).value.trim(), na = $('#fAuthor', dlg).value.trim();
    if (nt && na && (nt !== d.title || na !== d.author)) { d.title = nt; d.author = na; if (!d.coverLocked) { d.cover = ''; d.coverChecked = false; d.olKey = ''; d.subjects = []; } }
    d.year = parseInt($('#fYear', dlg).value, 10) || 0;
    d.added = $('#fAdded', dlg).value || d.added;
    const sn = $('#fSeries', dlg).value.trim();
    if (sn) d.series = { name: sn, n: parseFloat($('#fSeriesN', dlg).value) || 0 }; else delete d.series;
  }
  // Close directly on Save rather than relying on the browser's form submission,
  // which some browsers block silently when a hidden field fails their checks.
  $('#saveBtn', dlg).addEventListener('click', e => { e.preventDefault(); dlg.close('save'); });
  dlg.onclose = () => {
    if (dlg.returnValue === 'save') {
      try {
        collect(); store.put(d); queueEnrich(); if (!onDone) toast('Saved');
      } catch (err) {
        console.error('Save failed', err);
        toast(`Couldn't save: ${err.message || err}`);
      }
    }
    onDone?.();
  };
  dlg.returnValue = '';
  dlg.showModal();
  if (logging) setTimeout(() => $('.rate-hit button', dlg)?.focus(), 50);
}

// ---------- quick-rate ----------
// One unrated finished book at a time: tap the stars (or press 1 to 5) and the next one appears.
function openQuickRate() {
  const dlg = $('#rateDlg');
  const queue = sorted('finished').filter(b => !b.rating).map(b => b.id);
  if (!queue.length) { toast('Every finished book has a rating.'); return; }
  let i = 0, rated = 0, timer;
  const head = n => `<div class="dlg-head"><h2>Rate your books</h2>${n ? `<span class="note">${n}</span>` : ''}<button class="x" type="button" aria-label="Close">×</button></div>`;
  const draw = () => {
    clearTimeout(timer);
    if (i >= queue.length) {
      dlg.innerHTML = `${head('')}<div class="dlg-body qr"><p class="qr-done">${rated ? `${rated} ${rated === 1 ? 'book' : 'books'} rated.` : 'Nothing rated this time.'}</p>
        <p class="note">${queue.filter(id => !store.get(id)?.rating).length ? 'Skipped books stay unrated. Open quick-rate again any time.' : 'Every finished book now has a rating.'}</p></div>
        <div class="dlg-foot"><button class="btn primary" type="button" data-close>Done</button></div>`;
      return;
    }
    const b = store.get(queue[i]);
    if (!b) { i++; draw(); return; }
    dlg.innerHTML = `${head(`${i + 1} of ${queue.length}`)}
      <div class="dlg-body qr"><div class="book"><div class="cover">${coverHTML(b, 1.25)}</div></div>
        <h3>${esc(b.title)}</h3><p class="by">${esc(b.author)}${b.finished ? ` · finished ${fmtMonth(b.finished)}` : ''}</p>
        <div id="qrRate">${rateHTML(b.rating || 0)}</div>
        <p class="note qr-hint">Tap a star, or press 1 to 5. Tap the left half of a star for a half.</p></div>
      <div class="dlg-foot"><div class="left"><button class="link" type="button" id="qrBack" ${i ? '' : 'disabled'}>Back</button></div>
        <button class="btn quiet" type="button" id="qrSkip">Skip</button><button class="btn" type="button" data-close>Finish for now</button></div>`;
    const rb = $('#qrRate', dlg);
    const set = v => {
      const cur = store.get(b.id); if (!cur) return;
      const had = !!cur.rating;
      store.put({ ...cur, rating: v });
      if (!had) rated++;
      rb.innerHTML = rateHTML(v);
      timer = setTimeout(() => { i++; draw(); }, 380);
    };
    rb.onclick = e => { const v = +e.target.dataset?.v; if (v) set(v); };
    rb.onmouseover = e => { const v = e.target.dataset?.v; if (v) $('.stars', rb).style.setProperty('--v', v); };
    rb.onmouseleave = () => { const s = $('.stars', rb); if (s) s.style.setProperty('--v', store.get(b.id)?.rating || 0); };
    $('#qrSkip', dlg).onclick = () => { i++; draw(); };
    $('#qrBack', dlg).onclick = () => { if (i) { i--; draw(); } };
    dlg.set = set;
  };
  dlg.onclick = e => { if (e.target.closest('[data-close], .x')) dlg.close(); };
  dlg.onkeydown = e => {
    if (i >= queue.length) return;
    if (/^[1-5]$/.test(e.key)) { e.preventDefault(); dlg.set?.(+e.key); }
    if (e.key === 'ArrowRight') { e.preventDefault(); i++; draw(); }
    if (e.key === 'ArrowLeft' && i) { e.preventDefault(); i--; draw(); }
  };
  dlg.onclose = () => { clearTimeout(timer); if (rated) toast(`${rated} ${rated === 1 ? 'book' : 'books'} rated`); };
  draw();
  dlg.showModal();
}

// ---------- fill in dates ----------
// Finished books with no finish date, one at a time: pick the year, then tap the month
// (or "Year only"), and the next one appears. "Don't remember" stops it asking about that book.
const needsDate = b => b.shelf === 'finished' && !b.finished && !b.noDates && !b.dateUnknown;
let lastYear = 0;
function openQuickDates() {
  const dlg = $('#dateDlg');
  const queue = sorted('finished').filter(needsDate).map(b => b.id);
  if (!queue.length) { toast('Every finished book has a date.'); return; }
  const thisYear = new Date().getFullYear();
  const yearOpts = Array.from({ length: thisYear - 1949 }, (_, k) => thisYear - k);
  let i = 0, done = 0, timer;
  const head = n => `<div class="dlg-head"><h2>Fill in dates</h2>${n ? `<span class="note">${n}</span>` : ''}<button class="x" type="button" aria-label="Close">×</button></div>`;
  const left = () => queue.filter(id => { const b = store.get(id); return b && needsDate(b); }).length;
  const draw = () => {
    clearTimeout(timer);
    if (i >= queue.length) {
      dlg.innerHTML = `${head('')}<div class="dlg-body qr"><p class="qr-done">${done ? `${done} ${done === 1 ? 'book' : 'books'} done.` : 'Nothing changed this time.'}</p>
        <p class="note">${left() ? `${left()} still without a date. Open Fill in dates again any time.` : 'Every finished book now has a date, or is marked as not remembered.'}</p></div>
        <div class="dlg-foot"><button class="btn primary" type="button" data-close>Done</button></div>`;
      return;
    }
    const b = store.get(queue[i]);
    if (!b) { i++; draw(); return; }
    const y = b.finished ? +b.finished.slice(0, 4) : lastYear;
    const mo = b.finished && b.finishedApprox !== 'year' ? +b.finished.slice(5, 7) : 0;
    const extra = (b.reads || []).length;
    dlg.innerHTML = `${head(`${i + 1} of ${queue.length}`)}
      <div class="dlg-body qr qd"><div class="book"><div class="cover">${coverHTML(b, 1.1)}</div></div>
        <h3>${esc(b.title)}</h3><p class="by">${esc(b.author)}</p>
        <label class="qd-year"><span>Finished in</span><select id="qdYear"><option value="">Year…</option>${yearOpts.map(v => `<option value="${v}" ${v === y ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <div class="qd-months" id="qdMonths" role="group" aria-label="Month">${MONTHS.map((m, k) => `<button type="button" data-m="${k + 1}" aria-pressed="${mo === k + 1}" ${y ? '' : 'disabled'}>${m.slice(0, 3)}</button>`).join('')}</div>
        <div class="qd-row"><button type="button" class="link" id="qdYearOnly" ${y ? '' : 'disabled'}>Year only, I don't know the month</button></div>
        <div class="qd-times"><span>Times read</span><button type="button" class="btn small quiet" id="qdLess" aria-label="Fewer times" ${extra ? '' : 'disabled'}>−</button><b id="qdN">${extra + 1}</b><button type="button" class="btn small quiet" id="qdMore" aria-label="More times">+</button></div>
        <p class="note qr-hint">Pick the year, then tap the month. Keys: arrows to move.</p></div>
      <div class="dlg-foot"><div class="left"><button class="link" type="button" id="qdBack" ${i ? '' : 'disabled'}>Back</button></div>
        <button class="btn quiet" type="button" id="qdUnknown">Don't remember</button><button class="btn quiet" type="button" id="qdSkip">Skip</button><button class="btn" type="button" data-close>Finish for now</button></div>`;
    const yearSel = $('#qdYear', dlg);
    const next = () => { timer = setTimeout(() => { i++; draw(); }, 380); };
    const save = patch => {
      const cur = store.get(b.id); if (!cur) return;
      const was = needsDate(cur);
      const nb = { ...cur, ...patch };
      if (!patch.dateUnknown) delete nb.dateUnknown;
      store.put(nb);
      if (was && patch.finished) done++;
    };
    yearSel.onchange = () => {
      lastYear = +yearSel.value || 0;
      $$('#qdMonths button, #qdYearOnly', dlg).forEach(x => { x.disabled = !lastYear; });
    };
    $('#qdMonths', dlg).onclick = e => {
      const m = +e.target.dataset?.m; const yy = +yearSel.value; if (!m || !yy) return;
      $$('#qdMonths button', dlg).forEach(x => x.setAttribute('aria-pressed', x === e.target));
      save({ finished: `${yy}-${String(m).padStart(2, '0')}-01`, finishedApprox: 'month' }); next();
    };
    $('#qdYearOnly', dlg).onclick = () => { const yy = +yearSel.value; if (!yy) return; save({ finished: `${yy}-01-01`, finishedApprox: 'year' }); next(); };
    $('#qdUnknown', dlg).onclick = () => { save({ dateUnknown: true }); i++; draw(); };
    const setTimes = k => {
      const cur = store.get(b.id); if (!cur) return;
      let rs = [...(cur.reads || [])];
      if (k > 0) rs.unshift({ started: '', finished: '' });
      else { const u = rs.findIndex(r => !r.started && !r.finished); if (u < 0) return; rs.splice(u, 1); }
      store.put({ ...cur, reads: rs });
      $('#qdN', dlg).textContent = rs.length + 1;
      $('#qdLess', dlg).disabled = !rs.some(r => !r.started && !r.finished);
    };
    $('#qdMore', dlg).onclick = () => setTimes(1);
    $('#qdLess', dlg).onclick = () => setTimes(-1);
    $('#qdSkip', dlg).onclick = () => { i++; draw(); };
    $('#qdBack', dlg).onclick = () => { if (i) { i--; draw(); } };
  };
  dlg.onclick = e => { if (e.target.closest('[data-close], .x')) dlg.close(); };
  dlg.onkeydown = e => {
    if (i >= queue.length || e.target.tagName === 'SELECT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); i++; draw(); }
    if (e.key === 'ArrowLeft' && i) { e.preventDefault(); i--; draw(); }
  };
  dlg.onclose = () => { clearTimeout(timer); if (done) toast(`${done} ${done === 1 ? 'date' : 'dates'} added`); };
  draw();
  dlg.showModal();
}

// ---------- add a book ----------
function openAdd() {
  const dlg = $('#addDlg');
  dlg.innerHTML = `<div class="dlg-head"><h2>Add a book</h2><button class="x" type="button" aria-label="Close">×</button></div>
    <div class="dlg-body">
      <form class="bigsearch" id="addForm"><label class="sr" for="addQ">Title, author or ISBN</label><input id="addQ" type="search" placeholder="Title, author or ISBN" autocomplete="off"><button class="btn primary">Search</button></form>
      <div class="scan-row"><button type="button" class="btn quiet" id="scanBtn"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 5v14M6 5v14M9 5v14M13 5v14M15 5v14M18 5v14M21 5v14" stroke="currentColor" stroke-width="1.6"/></svg>Scan a barcode</button><span class="note">On a phone, point the camera at the barcode on the back of a book.</span></div>
      <div class="scan" id="scan" hidden><div class="scan-view"><video id="scanVideo" playsinline muted></video><div class="scan-aim" aria-hidden="true"></div></div><p class="note" id="scanMsg">Starting the camera…</p><button type="button" class="btn small" id="scanStop">Stop</button></div>
      <p class="status" id="addStatus">Covers come from Apple Books and Open Library. If a book has none, it gets a designed cover.</p>
      <ul class="results" id="addResults"></ul>
      <details style="margin-top:18px"><summary class="link" style="display:inline">Can't find it? Add it by hand</summary>
        <form id="manual" class="fields" style="margin-top:12px"><label class="f"><span>Title</span><input id="mTitle" required></label><label class="f"><span>Author</span><input id="mAuthor" required></label>
        <div class="f wide"><button class="btn">Add to Want to read</button></div></form></details>
    </div>`;
  $('.x', dlg).onclick = () => dlg.close();
  let ctrl, results = [], scanned = false, scanner = null;
  const stopScan = () => { scanner?.stop(); scanner = null; $('#scan', dlg).hidden = true; };
  dlg.addEventListener('close', stopScan, { once: true });
  $('#scanStop', dlg).onclick = stopScan;
  $('#scanBtn', dlg).onclick = async () => {
    $('#scan', dlg).hidden = false;
    try {
      scanner = await startScanner($('#scanVideo', dlg), isbn => {
        stopScan();
        scanned = true;
        $('#addQ', dlg).value = isbn;
        $('#addStatus', dlg).textContent = `Found ISBN ${isbn}. Looking it up…`;
        run();
      }, msg => { $('#scanMsg', dlg).textContent = msg; });
    } catch (err) {
      $('#scanMsg', dlg).textContent = err.name === 'NotAllowedError' ? 'Camera access was blocked. Allow the camera for this site in your browser settings, or type the ISBN printed under the barcode.' : 'No camera available here. Type the ISBN printed under the barcode instead.';
    }
  };
  const have = () => new Set(store.all().map(b => bookKey(b.title, b.author)));
  const run = async () => {
    const q = $('#addQ', dlg).value.trim(); if (q.length < 2) return;
    ctrl?.abort(); ctrl = new AbortController();
    $('#addStatus', dlg).textContent = 'Searching…';
    try {
      results = await searchBooks(q, 15, ctrl.signal);
      const h = have();
      $('#addStatus', dlg).textContent = results.length ? '' : 'Nothing found. Try fewer words, or add it by hand below.';
      $('#addResults', dlg).innerHTML = results.map((r, i) => `<li>
        <div class="cover">${r.coverId ? `${designedCover(r.title, r.author, .4)}<img src="${olCover(r.coverId, 'M')}" alt="" loading="lazy" onerror="this.remove()" onload="rrFit(this)">` : designedCover(r.title, r.author, .4)}</div>
        <div><b>${esc(r.title)}</b><i>${esc(r.author)}</i>${r.year ? ` <span class="yr">${r.year}</span>` : ''}</div>
        <div class="acts">${h.has(bookKey(r.title, r.author)) ? '<span class="note">On your shelves</span>' : `<button class="btn small primary" data-i="${i}" data-to="want">Want to read</button><button class="btn small quiet" data-i="${i}" data-to="reading">Reading</button><button class="btn small quiet" data-i="${i}" data-to="finished">Finished</button>`}</div></li>`).join('');
    } catch (e) { if (e.name !== 'AbortError') $('#addStatus', dlg).textContent = 'Could not reach Open Library. Check your connection and try again.'; }
  };
  let t;
  $('#addQ', dlg).oninput = () => { scanned = false; clearTimeout(t); t = setTimeout(run, 400); };
  $('#addForm', dlg).onsubmit = e => { e.preventDefault(); clearTimeout(t); run(); };
  $('#addResults', dlg).onclick = e => {
    const btn = e.target.closest('button[data-i]'); if (!btn) return;
    const r = results[+btn.dataset.i], to = btn.dataset.to;
    const b = addFromResult(r, to);
    // A book you just scanned is in your hands: mark it as one you own.
    if (scanned) { store.put({ ...store.get(b.id), owned: true, format: store.get(b.id).format || 'paper' }); }
    btn.closest('.acts').innerHTML = `<span class="note">Added to ${SHELF_NAME[to]}</span>`;
    if (to === 'finished') { dlg.close(); setTimeout(() => openBook(b.id, true), 80); }
  };
  $('#manual', dlg).onsubmit = e => {
    e.preventDefault();
    addFromResult({ title: $('#mTitle', dlg).value.trim(), author: $('#mAuthor', dlg).value.trim() }, 'want');
    dlg.close();
  };
  dlg.showModal();
  $('#addQ', dlg).focus();
}

function addFromResult(r, to = 'want') {
  const b = store.newBook({ title: r.title, author: r.author, olKey: r.olKey || '', isbn: r.isbn || '', pages: r.pages || 0, year: r.year || 0, subjects: r.subjects || [], places: r.places ? countriesFrom(r.places, r.subjects) : undefined, cover: r.coverId ? olCover(r.coverId) : '', coverChecked: !!r.coverId, order: -Date.now() });
  applyMove(b, to);
  store.put(b);
  toast(`Added ${b.title} to ${SHELF_NAME[to]}`);
  queueEnrich();
  return b;
}

// ---------- barcode scanner ----------
// Uses the browser's own barcode reader where there is one (Chrome, Android) and the
// open-source ZXing reader elsewhere (Safari on iPhone). Calls onIsbn once with a valid ISBN-13.
const isIsbn = s => /^97[89]\d{10}$/.test(s) && [...s].reduce((t, d, i) => t + +d * (i % 2 ? 3 : 1), 0) % 10 === 0;
let zxingLoad;
const loadZXing = () => zxingLoad ||= new Promise((res, rej) => {
  const s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
  s.onload = () => res(window.ZXing); s.onerror = () => { zxingLoad = null; rej(new Error('reader')); };
  document.head.append(s);
});
async function startScanner(video, onIsbn, onMsg) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  video.srcObject = stream;
  await video.play();
  let decode;
  const native = 'BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats?.().catch(() => []) || []).includes('ean_13');
  if (native) {
    const det = new window.BarcodeDetector({ formats: ['ean_13'] });
    decode = async () => (await det.detect(video)).map(r => r.rawValue);
  } else {
    const Z = await loadZXing();
    const reader = new Z.MultiFormatReader();
    reader.setHints(new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13]], [Z.DecodeHintType.TRY_HARDER, true]]));
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
    decode = async () => {
      const w = video.videoWidth, h = video.videoHeight; if (!w) return [];
      // Read the middle band of the picture, where the aiming guide is.
      const bh = Math.round(h * .5);
      canvas.width = w; canvas.height = bh;
      ctx.drawImage(video, 0, (h - bh) / 2, w, bh, 0, 0, w, bh);
      try { return [reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)))).getText()]; }
      catch { return []; }
    };
  }
  onMsg('Hold the barcode inside the frame.');
  let on = true, seen = '', count = 0;
  const loop = async () => {
    if (!on) return;
    for (const code of await decode().catch(() => [])) {
      if (!isIsbn(code)) { if (/^\d{12,13}$/.test(code)) onMsg("That barcode isn't a book's ISBN. Look for the one starting 978 or 979."); continue; }
      // Two matching reads in a row, so a half-seen barcode can't give the wrong book.
      count = code === seen ? count + 1 : 1; seen = code;
      if (count >= 2) { on = false; onIsbn(code); return; }
    }
    setTimeout(loop, 120);
  };
  loop();
  return { stop() { on = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; } };
}

// ---------- background cover / details lookup ----------
let enriching = false;
const progressFns = new Set();
async function queueEnrich() {
  if (enriching) return;
  enriching = true;
  const todo = () => store.all().filter(b => !b.coverChecked);
  const total = todo().length;
  let done = 0;
  const worker = async () => {
    for (let b = todo()[0]; b; b = todo()[0]) {
      b.coverChecked = true; // claim it
      const patch = await enrich(b).catch(() => ({ coverChecked: true }));
      const cur = store.get(b.id);
      if (cur) {
        const next = { ...cur, ...patch, coverChecked: true };
        // Apple Books gives a percentage; turn it into a page once the page count is known.
        if (next.pct && next.pages && !cur.pages) next.progress = Math.round(next.pct * next.pages);
        store.put(next);
      }
      done++; progressFns.forEach(fn => fn(done, total));
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  enriching = false;
  progressFns.forEach(fn => fn(total, total, true));
}

// ---------- import / export ----------
function openImport() {
  const dlg = $('#importDlg');
  dlg.innerHTML = `<div class="dlg-head"><h2>Import your books</h2><button class="x" type="button" aria-label="Close">×</button></div>
    <div class="dlg-body">
      <div class="import-grid">
        <div><h3>From StoryGraph</h3><ol><li>On thestorygraph.com, open your profile icon, then Manage Account.</li><li>Scroll to Manage Your Data and choose Export StoryGraph Library.</li><li>Generate the export, wait a minute, then download the CSV file.</li></ol></div>
        <div><h3>From Goodreads</h3><ol><li>On goodreads.com go to My Books.</li><li>Under Tools in the left column, choose Import and export.</li><li>Choose Export Library, then download the CSV file.</li></ol></div>
      </div>
      <div class="drop" id="drop"><p style="margin:0 0 12px">Drop the CSV file here, or</p><button class="btn primary" type="button" id="pick">Choose the file</button></div>
      <div id="impOut"></div>
    </div>`;
  $('.x', dlg).onclick = () => dlg.close();
  const drop = $('#drop', dlg);
  $('#pick', dlg).onclick = () => pickFile('csv');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) handleFile(f, 'csv'); };
  dlg.showModal();
}

let fileMode = 'csv';
function pickFile(mode) { fileMode = mode; const fi = $('#fileIn'); fi.value = ''; fi.accept = mode === 'json' ? '.json,application/json' : '.csv,text/csv'; fi.click(); }
$('#fileIn').onchange = e => { const f = e.target.files[0]; if (f) handleFile(f, fileMode); };

async function handleFile(file, mode) {
  const text = await file.text();
  if (mode === 'json') {
    try {
      const data = JSON.parse(text);
      if (!data.books) throw new Error('not a backup');
      const snap = store.snapshot(); store.replaceAll(data);
      toast(`Restored ${Object.keys(data.books).length} books`, () => store.restore(snap));
    } catch { toast('That file is not a Reading Room backup.'); }
    return;
  }
  const out = $('#impOut');
  const { kind, books } = parseCSV(text);
  if (kind === 'unknown' || !books.length) { out.innerHTML = '<p class="status">That file does not look like a StoryGraph or Goodreads export.</p>'; return; }
  const have = new Set(store.all().map(b => bookKey(b.title, b.author)));
  const fresh = books.filter(b => !have.has(bookKey(b.title, b.author)));
  const n = s => fresh.filter(b => b.shelf === s).length;
  out.innerHTML = `<p style="margin-top:18px">Found <b>${books.length}</b> books in your ${kind} export: ${n('finished')} finished, ${n('reading')} reading, ${n('want')} want to read, ${n('dnf')} did not finish.${books.length - fresh.length ? ` ${books.length - fresh.length} already on your shelves will be skipped.` : ''}</p>
    <button class="btn primary" id="doImport" ${fresh.length ? '' : 'disabled'}>Import ${fresh.length} books</button><div id="impProg"></div>`;
  $('#doImport').onclick = e => {
    e.target.disabled = true;
    fresh.forEach((b, i) => { b.order = i; });
    store.putMany(fresh);
    toast(`Imported ${fresh.length} books`);
    $('#impProg').innerHTML = '<p class="status" id="impMsg">Finding covers…</p><div class="pbar"><i id="impBar"></i></div><p class="note">You can close this window. Covers keep loading in the background.</p>';
    const fn = (d, t, end) => { const m = $('#impMsg'), bar = $('#impBar'); if (!m) return; m.textContent = end ? 'All covers checked.' : `Finding covers: ${d} of ${t}`; bar.style.width = `${t ? d / t * 100 : 100}%`; };
    progressFns.add(fn);
    queueEnrich();
  };
}

function exportBackup() {
  const blob = new Blob([store.snapshot()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `reading-room-backup-${store.today()}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function confirmBox(title, body, okLabel, onOk) {
  const dlg = $('#confirmDlg');
  dlg.innerHTML = `<form method="dialog"><div class="dlg-head"><h2>${esc(title)}</h2></div><div class="dlg-body"><p style="margin:0">${esc(body)}</p></div>
    <div class="dlg-foot"><button class="btn quiet" value="no">Cancel</button><button class="btn ox" value="yes">${esc(okLabel)}</button></div></form>`;
  dlg.onclose = () => { if (dlg.returnValue === 'yes') onOk(); };
  dlg.returnValue = ''; dlg.showModal();
}

// ---------- quote of the day ----------
// One of your own quotes and highlights, the same all day, a different one tomorrow.
function quoteOfDay() {
  const pool = store.all().flatMap(b => (b.quotes || []).filter(q => q.text && q.text.length <= 420).map(q => ({ q, b })));
  if (!pool.length) return '';
  const day = Math.floor(Date.now() / 864e5);
  const { q, b } = pool[(day * 2654435761 % 4294967296) % pool.length];
  return `<figure class="qotd"><blockquote>“${esc(q.text)}”</blockquote>
    <figcaption>From <button type="button" class="link" data-sbook="${esc(b.id)}"><i>${esc(b.title)}</i></button>, ${esc(b.author)}<span class="note"> · one of ${pool.length} passages you've kept</span></figcaption></figure>`;
}

// ---------- series ----------
const SHELF_MARK = { finished: 'Read', reading: 'Reading', want: 'Want to read', dnf: 'Set aside' };
function seriesRow(s) {
  const nx = s.next;
  const nextText = !nx ? 'All read' : nx.book?.shelf === 'reading' ? `Reading: <i>${esc(nx.title)}</i>` : `Next: <i>${esc(nx.title)}</i>${nx.book ? ' (on your Want to read)' : ''}`;
  return `<div class="series">
    <div class="series-head"><h3>${esc(s.name)}</h3><span class="note">${esc(s.author)} · ${s.read} of ${s.items.length} read</span><span class="series-next">${nextText}</span></div>
    ${s.note ? `<p class="note series-note">${esc(s.note)}</p>` : ''}
    <ol class="series-strip">${s.items.map((it, i) => `<li class="sb ${it.book ? 'has ' + it.book.shelf : 'missing'} ${it === nx ? 'is-next' : ''}">
      <span class="sn">${it.n % 1 ? it.n : it.n}</span>
      ${it.book ? `<button type="button" class="book" data-sbook="${esc(it.book.id)}" aria-label="${esc(it.title)}"><div class="cover">${coverHTML(it.book, .55)}</div></button>`
                : `<div class="book"><div class="cover">${designedCover(it.title, it.author, .55)}</div></div>`}
      <span class="st-t">${esc(it.title)}</span>
      ${it.book ? `<span class="st">${SHELF_MARK[it.book.shelf] || ''}</span>` : `<button type="button" class="link" data-sadd="${esc(s.id)}:${i}">+ Want to read</button>`}
    </li>`).join('')}</ol></div>`;
}
function seriesLine(b) {
  const hit = seriesOf(b, store.all());
  if (!hit) return '';
  const { series: s, item } = hit;
  const nx = s.next && s.next !== item ? s.next : null;
  return `<p class="series-line">Book ${item.n} of ${s.items.length} in <a href="#discover">${esc(s.name)}</a>${nx ? ` · next: <i>${esc(nx.title)}</i>` : ''}</p>`;
}

// ---------- discover ----------
const recState = (() => { try { return JSON.parse(localStorage.getItem('readingroom.recs')) || {}; } catch { return {}; } })();
const saveRecs = () => { try { localStorage.setItem('readingroom.recs', JSON.stringify({ claude: recState.claude, auto: recState.auto, mood: recState.mood })); } catch { /* ignore */ } };

function recCard(r, src, i) {
  const fake = { title: r.title, author: r.author, cover: r.coverId ? olCover(r.coverId) : '' };
  const added = r.added || r.owned;
  return `<div class="rec ${added ? 'added' : ''}"><div class="book" style="cursor:default"><div class="cover">${coverHTML(fake)}</div><h3 class="t">${esc(r.title)}</h3><p class="a">${esc(r.author)}</p></div>
    ${r.why ? `<p class="why">${esc(r.why)}</p>` : ''}
    <div class="acts">${added ? `<span class="note">${r.owned && !r.added ? 'Already on your shelves' : 'Added'}</span>` : `<button class="btn small primary" data-add="${src}:${i}">Want to read</button><button class="link" data-skip="${src}:${i}">Not for me</button>`}</div></div>`;
}

function renderDiscover() {
  const el = $('#view-discover');
  const n = store.all().length;
  const live = store.syncEnabled() && !!store.currentUser();
  const series = seriesList(store.all());
  const active = series.filter(s => !s.done), done = series.filter(s => s.done);
  el.innerHTML = `${quoteOfDay()}${series.length ? `<section class="series-wrap"><h2 class="series-title">Your series</h2>
      <p class="note">${active.length ? `What comes next in the series on your shelves, and the books you don't have yet.` : 'Every series on your shelves is finished.'}</p>
      ${active.map(seriesRow).join('')}
      ${done.length ? `<details class="series-done"><summary class="link">${done.length} finished ${done.length === 1 ? 'series' : 'series'}: ${esc(done.map(s => s.name).join(', '))}</summary>${done.map(seriesRow).join('')}</details>` : ''}
    </section>` : ''}
    <div class="disc-head">
      <div><h2>Ask Claude</h2><p>Claude reads your ratings, reviews and favourite authors, then suggests books with a reason for each.</p>
        <label class="mood-label" for="mood">Optional: what are you in the mood for?</label>
        <input class="mood" id="mood" value="${esc(recState.mood || '')}" placeholder="e.g. something short, set in a city, a bit unsettling">
        ${live ? `<div class="row-acts" style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn primary" id="askNow" ${n ? '' : 'disabled'}>Ask Claude</button><span class="note" id="askMsg"></span></div>` : ''}
      </div>
      <details class="manual" ${live ? '' : 'open'}><summary class="link">${live ? 'Or ask on claude.ai instead (free, copy and paste)' : 'Ask on claude.ai (free, copy and paste)'}</summary>
        <ol class="steps">
          <li>Copy your request, then paste it into a new chat on claude.ai.<div class="row-acts"><button class="btn ${live ? 'quiet' : 'primary'}" id="copyReq" ${n ? '' : 'disabled'}>Copy my request</button><a class="btn quiet" href="https://claude.ai/new" target="_blank" rel="noopener">Open claude.ai</a></div>
            <details style="margin-top:8px"><summary class="link" style="display:inline">See the request</summary><textarea class="paste" id="reqText" readonly style="margin-top:8px"></textarea></details></li>
          <li>Paste Claude's reply here.<label for="reply" class="sr">Claude's reply</label><textarea class="paste" id="reply" placeholder="Each line looks like: Title | Author | Why"></textarea>
            <div class="row-acts" style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn ox" id="findBtn">Find these books</button><span class="note" id="findMsg"></span></div></li>
        </ol>
      </details>
    </div>
    ${recState.claude?.length ? `<h3 class="sub">From Claude<button class="link" id="clearClaude">Clear</button></h3><div class="recs" id="claudeRecs">${recState.claude.map((r, i) => r.skipped ? '' : recCard(r, 'claude', i)).join('')}</div>` : ''}
    <h3 class="sub">From your shelves<button class="link" id="refreshAuto">${recState.auto ? 'Refresh' : 'Find suggestions'}</button></h3>
    <p class="note">Rough, automatic matches from Open Library, based on authors you love and subjects of books you rated 4 stars or more. Claude gives far better picks.</p>
    <div class="recs" id="autoRecs">${(recState.auto || []).map((r, i) => r.skipped ? '' : recCard(r, 'auto', i)).join('')}</div>`;

  $('#mood').oninput = e => { recState.mood = e.target.value; saveRecs(); };
  $('#askNow')?.addEventListener('click', async e => {
    const btn = e.target, msg = $('#askMsg');
    btn.disabled = true; btn.textContent = 'Asking Claude…';
    msg.textContent = 'This usually takes 20 to 60 seconds.';
    try {
      const list = parseReply(await store.askClaude(claudePrompt(recState.mood)));
      if (!list.length) throw new Error("Claude's answer wasn't in the expected format. Please try again.");
      msg.textContent = `Looking up ${list.length} books…`;
      recState.claude = (await resolve(list)).filter(r => !r.owned); saveRecs(); renderDiscover();
      $('#claudeRecs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) { btn.disabled = false; btn.textContent = 'Ask Claude'; msg.textContent = err.message; }
  });
  $('#copyReq').onclick = async e => {
    const text = claudePrompt(recState.mood);
    $('#reqText').value = text;
    try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied. Now paste it into claude.ai'; }
    catch { const ta = $('#reqText'); ta.closest('details').open = true; ta.select(); e.target.textContent = 'Select all and copy the request below'; }
  };
  $('#reqText').closest('details').ontoggle = () => { $('#reqText').value = claudePrompt(recState.mood); };
  $('#findBtn').onclick = async () => {
    const list = parseReply($('#reply').value);
    if (!list.length) { $('#findMsg').textContent = 'No books found. Each line should look like: Title | Author | Why'; return; }
    $('#findMsg').textContent = `Looking up ${list.length} books…`;
    recState.claude = await resolve(list); saveRecs(); renderDiscover();
  };
  $('#clearClaude')?.addEventListener('click', () => { recState.claude = []; saveRecs(); renderDiscover(); });
  $('#refreshAuto').onclick = async e => {
    if (!n) { $('#autoRecs').innerHTML = '<p class="note">Add and rate a few books first.</p>'; return; }
    e.target.textContent = 'Looking…'; e.target.disabled = true;
    try { recState.auto = await autoRecs(); saveRecs(); } catch { toast('Could not reach Open Library.'); }
    renderDiscover();
    if (!recState.auto?.length) $('#autoRecs').innerHTML = '<p class="note">Nothing yet. Rate a few finished books 4 stars or more, or heart an author.</p>';
  };
  el.onclick = e => {
    const sa = e.target.closest('[data-sadd]');
    if (sa) {
      const [sid, n] = sa.dataset.sadd.split(':');
      const it = seriesList(store.all()).find(s => s.id === sid)?.items[+n];
      if (it && !it.book) {
        addFromResult({ title: it.title, author: it.author }, 'want');
        // Redraw only this series row, so other covers don't flash.
        const row = sa.closest('.series'), fresh = seriesList(store.all()).find(s => s.id === sid);
        if (row && fresh) row.outerHTML = seriesRow(fresh); else renderDiscover();
      }
      return;
    }
    const sb = e.target.closest('[data-sbook]');
    if (sb) { openBook(sb.dataset.sbook, false, () => renderDiscover()); return; }
    const add = e.target.dataset.add, skip = e.target.dataset.skip;
    if (!add && !skip) return;
    const [src, i] = (add || skip).split(':');
    const r = recState[src][+i];
    // Update just this card, so the other covers don't redraw and flash.
    const card = e.target.closest('.rec');
    if (add) {
      addFromResult(r, 'want'); r.added = true;
      card.classList.add('added');
      card.querySelector('.acts').innerHTML = '<span class="note">Added</span>';
    } else {
      store.setSettings({ dismissed: [...store.settings().dismissed, bookKey(r.title, r.author)] });
      r.skipped = true; card.remove();
    }
    saveRecs();
  };
}

// ---------- stats ----------
function renderStats() {
  const el = $('#view-stats');
  const books = store.all();
  const finAll = books.filter(b => b.shelf === 'finished');
  const fin = finAll.filter(b => b.finished);
  // Every completed read counts once, in the year it was finished, so a reread adds to that year.
  const allReads = books.flatMap(readsOf);
  const dated = allReads.filter(r => r.finished);
  const yearOf = r => +r.finished.slice(0, 4);
  const years = [...new Set([new Date().getFullYear(), ...dated.map(yearOf)])].sort((a, b) => b - a);
  const y = ui.year;
  const inYear = b => y === 'all' || +String(b.finished).slice(0, 4) === y;
  // All time also counts reads with no finish date (common in imports).
  const reads = y === 'all' ? allReads : dated.filter(r => yearOf(r) === y);
  const n = reads.length;
  const rereads = reads.filter(r => r.i > 0).length;
  // The books themselves (each once) for ratings, authors, the map and the cover wall.
  const seen = new Set();
  const list = reads.slice().sort((a, b) => String(a.finished).localeCompare(String(b.finished))).filter(r => !seen.has(r.b.id) && seen.add(r.b.id)).map(r => r.b);
  const dnf = books.filter(b => b.shelf === 'dnf' && inYear(b)).length;
  const pages = reads.reduce((s, r) => s + (r.b.pages || 0), 0);
  const rated = list.filter(b => b.rating);
  const avg = rated.length ? (rated.reduce((s, b) => s + b.rating, 0) / rated.length) : 0;
  const goal = store.settings().goal || 0;
  const thisYear = y === new Date().getFullYear();

  const perMonth = Array(12).fill(0);
  const yearOnly = reads.filter(r => r.approx === 'year').length;
  if (y !== 'all') reads.forEach(r => { if (r.approx !== 'year') perMonth[+r.finished.slice(5, 7) - 1]++; });
  const maxM = Math.max(1, ...perMonth);
  const buckets = [['5 stars', v => v === 5], ['4 to 4½', v => v >= 4 && v < 5], ['3 to 3½', v => v >= 3 && v < 4], ['2 to 2½', v => v >= 2 && v < 3], ['Under 2', v => v > 0 && v < 2]].map(([l, f]) => [l, rated.filter(b => f(b.rating)).length]);
  const maxB = Math.max(1, ...buckets.map(b => b[1]));
  const authors = {};
  list.forEach(b => { authors[b.author] = (authors[b.author] || 0) + 1; });
  const topA = Object.entries(authors).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const names = new Map(books.map(b => [b.author.toLowerCase(), b.author]));
  const hearts = store.settings().hearts.map(h => names.get(h) || h);
  const label = y === 'all' ? 'all time' : `in ${y}`;
  const undatedN = finAll.filter(b => !b.finished && !b.noDates && !b.dateUnknown).length;
  const curMonth = new Date().getMonth();

  paint(el, `<div class="stats">
    <div class="stats-top"><h2>${n ? `${n} ${n === 1 ? 'book' : 'books'} finished ${label}` : `No finished books ${label} yet`}</h2>
      <label><span class="sr">Year</span><select id="yearSel">${years.map(v => `<option value="${v}" ${v === y ? 'selected' : ''}>${v}</option>`).join('')}<option value="all" ${y === 'all' ? 'selected' : ''}>All time</option></select></label></div>
    <div class="figs">
      <div class="fig-n"><b>${n}</b><span>Books finished${rereads ? `, ${rereads} ${rereads === 1 ? 'reread' : 'rereads'}` : ''}</span></div>
      <div class="fig-n"><b>${pages.toLocaleString()}</b><span>Pages read${list.some(b => !b.pages) ? ' (where known)' : ''}</span></div>
      <div class="fig-n"><b>${avg ? avg.toFixed(1) : '–'}</b><span>Average rating</span></div>
      <div class="fig-n"><b>${dnf}</b><span>Did not finish</span></div>
    </div>
    ${y !== 'all' && undatedN ? `<p class="note">${undatedN} finished ${undatedN === 1 ? 'book has' : 'books have'} no finish date, so ${undatedN === 1 ? 'it is' : 'they are'} counted under All time only. <button type="button" class="link" data-act="quickdates">Fill in dates</button></p>` : ''}
    ${y !== 'all' && yearOnly ? `<p class="note">${yearOnly} ${yearOnly === 1 ? 'book has' : 'books have'} a year but no month, so ${yearOnly === 1 ? 'it is' : 'they are'} left off the monthly chart.</p>` : ''}
    ${thisYear ? `<div class="goal"><div class="goal-line"><span>${goal ? `${n} of ${goal} towards this year's goal${n >= goal ? '. Goal met.' : curMonth === 11 ? `. ${goal - n} to go this month.` : `. About ${Math.ceil((goal - n) / (12 - curMonth))} a month to stay on pace.`}` : 'Set a goal for the year'}</span>
      <label style="margin-left:auto">Yearly goal <input type="number" min="0" id="goalIn" value="${goal || ''}"></label></div><div class="goal-bar"><i style="width:${goal ? Math.min(100, n / goal * 100) : 0}%"></i></div></div>` : ''}
    <div class="charts">
      ${y !== 'all' ? `<div class="chart"><h3>Books finished each month</h3><div class="months">${perMonth.map((c, i) => `<div class="m" title="${MONTHS[i]}: ${c} ${c === 1 ? 'book' : 'books'}">${c ? `<span class="v">${c}</span>` : ''}<div class="bar" style="height:${c / maxM * 82}%"></div></div>`).join('')}</div><div class="mlabels">${MONTHS.map(m => `<span>${m[0]}<span class="sr">${m.slice(1)}</span></span>`).join('')}</div></div>` : '<div class="chart"><h3>Books finished each year</h3><div class="dist">' + years.slice().reverse().map(yr => { const c = dated.filter(r => yearOf(r) === yr).length; return `<div class="r"><span>${yr}</span><div class="track"><i style="width:${c / Math.max(1, ...years.map(z => dated.filter(r => yearOf(r) === z).length)) * 100}%"></i></div><span class="n">${c}</span></div>`; }).join('') + '</div></div>'}
      <div class="chart dist"><h3>How you rated them</h3>${buckets.map(([l, c]) => `<div class="r"><span>${l}</span><div class="track"><i style="width:${c / maxB * 100}%"></i></div><span class="n">${c}</span></div>`).join('')}${list.length - rated.length ? `<p class="note">${list.length - rated.length} unrated. <button type="button" class="link" data-act="quickrate">Rate them now</button></p>` : ''}</div>
    </div>
    ${mapSection(list, label)}
    <div class="lower">
      <div class="wall"><h3>The year on your shelf</h3>${list.length ? `<div class="wallg">${list.map(b => `<div class="cover" data-id="${esc(b.id)}" title="${esc(b.title)} by ${esc(b.author)}">${coverHTML(b, .5)}</div>`).join('')}</div>` : '<p class="note">Finished books will gather here.</p>'}</div>
      <div class="authors"><h3>Most read authors</h3>${topA.length ? `<ol>${topA.map(([a, c]) => `<li>${esc(a)} <small>${c} ${c === 1 ? 'book' : 'books'}</small></li>`).join('')}</ol>` : '<p class="note">None yet.</p>'}
        <h3 style="margin-top:22px">Authors you love</h3>${hearts.length ? `<ol>${hearts.map(a => `<li>${esc(a)}</li>`).join('')}</ol>` : '<p class="note">Heart an author from any book to add them here.</p>'}</div>
    </div></div>`);
  $('#yearSel').onchange = e => { ui.year = e.target.value === 'all' ? 'all' : +e.target.value; renderStats(); };
  $('#goalIn')?.addEventListener('change', e => store.setSettings({ goal: Math.max(0, parseInt(e.target.value, 10) || 0) }));
  $$('.wallg .cover', el).forEach(c => { c.onclick = () => openBook(c.dataset.id); });
  wireMap(el, list);
}

// ---------- reading map ----------
function mapSection(list, label) {
  const counts = {};
  list.forEach(b => (b.places || []).forEach(c => { counts[c] = (counts[c] || 0) + 1; }));
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const placed = list.filter(b => b.places?.length).length;
  const sel = ui.mapSel && counts[ui.mapSel] ? ui.mapSel : '';
  const books = sel ? list.filter(b => b.places?.includes(sel)) : [];
  return `<section class="mapsec">
    <div class="map-head"><h3>Where your reading has taken you</h3>
      <span class="note">${ranked.length ? `${ranked.length} ${ranked.length === 1 ? 'country' : 'countries'} across ${placed} ${placed === 1 ? 'book' : 'books'} finished ${label}` : `No places yet for books finished ${label}`}</span></div>
    <div class="map-grid">
      <div class="map-box" id="mapBox">${mapReady() ? drawMap(counts, sel) : '<p class="note map-wait">Drawing the map…</p>'}<div class="map-tip" id="mapTip" hidden></div></div>
      <div class="map-side">
        <div class="map-key" aria-label="Key"><span><i class="k0"></i>None</span><span><i class="k1"></i>1</span><span><i class="k2"></i>2–3</span><span><i class="k3"></i>4–7</span><span><i class="k4"></i>8+</span></div>
        ${ranked.length ? `<ol class="map-rank">${ranked.slice(0, 12).map(([c, n]) => `<li><button type="button" class="link ${c === sel ? 'on' : ''}" data-country="${esc(c)}">${esc(placeName(c))}</button><small>${n}</small></li>`).join('')}</ol>${ranked.length > 12 ? `<p class="note">and ${ranked.length - 12} more</p>` : ''}` : ''}
        ${list.length - placed ? `<p class="note">${list.length - placed} of these books have no places. Add them under Places in any book.</p>` : ''}
      </div>
    </div>
    ${sel ? `<div class="map-books"><h4>${esc(placeName(sel))} <button type="button" class="link" data-country="">Clear</button></h4><div class="wallg">${books.map(b => `<div class="cover" data-id="${esc(b.id)}" title="${esc(b.title)} by ${esc(b.author)}">${coverHTML(b, .5)}</div>`).join('')}</div></div>` : ''}
  </section>`;
}
function wireMap(el, list) {
  const box = $('#mapBox', el); if (!box) return;
  if (!mapReady()) { drawMap({}, '').then?.(() => { if (ui.view === 'stats') renderStats(); }); }
  const tip = $('#mapTip', el);
  const counts = {};
  list.forEach(b => (b.places || []).forEach(c => { counts[c] = (counts[c] || 0) + 1; }));
  box.onpointermove = e => {
    const c = e.target.closest?.('[data-c]')?.dataset.c;
    if (!c) { tip.hidden = true; return; }
    const r = box.getBoundingClientRect();
    tip.hidden = false;
    tip.textContent = `${placeName(c)}: ${counts[c] ? `${counts[c]} ${counts[c] === 1 ? 'book' : 'books'}` : 'none yet'}`;
    tip.style.left = Math.min(r.width - 150, Math.max(0, e.clientX - r.left + 12)) + 'px';
    tip.style.top = (e.clientY - r.top + 14) + 'px';
  };
  box.onpointerleave = () => { tip.hidden = true; };
  el.querySelector('.mapsec').onclick = e => {
    const t = e.target.closest('[data-c], [data-country]'); if (!t) return;
    const c = t.dataset.c ?? t.dataset.country;
    if (t.dataset.c && !counts[c]) return;
    ui.mapSel = ui.mapSel === c ? '' : c;
    renderStats();
  };
  $$('.map-books .cover', el).forEach(c => { c.onclick = () => openBook(c.dataset.id); });
}

// ---------- routing & wiring ----------
function render() {
  if (ui.dragging) { ui.pending = true; return; }
  if (ui.view === 'shelves') renderShelves();
  if (ui.view === 'stats') renderStats();
}
let raf;
store.subscribe(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); clearTimeout(logTimer); logTimer = setTimeout(afterSync, 600); });

// Books finished in Apple Books arrive marked needsLog: ask for a rating, one at a time,
// and look up covers for anything new.
let logTimer;
function afterSync() {
  if (store.all().some(b => !b.coverChecked)) queueEnrich();
  if (ui.view !== 'shelves' || ui.dragging || document.querySelector('dialog[open]') || document.body.classList.contains('locked')) return;
  const b = store.all().find(x => x.needsLog);
  if (!b) return;
  openBook(b.id, true, () => {
    const cur = store.get(b.id);
    if (cur?.needsLog) { const { needsLog, ...rest } = cur; store.put(rest); }
    toast(`${b.title} was marked finished in Apple Books`);
  });
}

function route() {
  const v = location.hash.slice(1);
  ui.view = ['shelves', 'discover', 'stats'].includes(v) ? v : 'shelves';
  for (const s of ['shelves', 'discover', 'stats']) $(`#view-${s}`).hidden = s !== ui.view;
  $$('.tabs a').forEach(a => { if (a.dataset.view === ui.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (ui.view === 'discover') renderDiscover(); else render();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
document.addEventListener('pointerup', () => { if (ui.pending && !ui.dragging) { ui.pending = false; setTimeout(render, 50); } });

function act(a) {
  if (a === 'import') openImport();
  if (a === 'add') openAdd();
  if (a === 'quickrate') openQuickRate();
  if (a === 'quickdates') openQuickDates();
  if (a === 'owned') { ui.owned = !ui.owned; renderShelves(); }
  if (a === 'export') exportBackup();
  if (a === 'restore') pickFile('json');
  if (a === 'sample') {
    const have = new Set(store.all().map(b => bookKey(b.title, b.author)));
    const list = SAMPLE.map((s, i) => store.newBook({ ...s, sample: true, order: i })).filter(b => !have.has(bookKey(b.title, b.author)));
    store.putMany(list);
    const st = store.settings();
    store.setSettings({ hearts: [...new Set([...st.hearts, 'kazuo ishiguro', 'patrick modiano'])] });
    toast(`Added ${list.length} sample books. Remove them any time.`);
    queueEnrich();
  }
  if (a === 'clearSample') { const snap = store.snapshot(); store.all().filter(b => b.sample).forEach(b => store.remove(b.id)); toast('Sample books removed', () => store.restore(snap)); }
  if (a === 'signout') { store.signOut().then(() => toast('Signed out')); }
  if (a === 'wipe') confirmBox('Clear everything?', store.currentUser() ? 'This removes every book, review and setting from your account, on all your devices. Download a backup first if you might want them back.' : 'This removes every book, review and setting saved in this browser. Download a backup first if you might want them back.', 'Clear everything', () => { store.wipe(); toast('Everything cleared'); });
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (a) { $('#menu').hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false'); act(a.dataset.act); return; }
  const ex = e.target.closest('[data-expand]');
  if (ex) { const id = ex.dataset.expand; ui.expanded.has(id) ? ui.expanded.delete(id) : ui.expanded.add(id); renderShelves(); return; }
  const card = e.target.closest('#view-shelves .book');
  if (card) openBook(card.dataset.id);
  if (!e.target.closest('#menu, #menuBtn')) { $('#menu').hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false'); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches?.('#view-shelves .book')) openBook(e.target.dataset.id);
  if (e.key === 'Escape' && !$('#menu').hidden) { $('#menu').hidden = true; $('#menuBtn').focus(); }
});
document.addEventListener('change', e => { if (e.target.id === 'finSort') { ui.finSort = e.target.value; renderShelves(); } });
$('#menuBtn').onclick = () => { const m = $('#menu'); m.hidden = !m.hidden; $('#menuBtn').setAttribute('aria-expanded', String(!m.hidden)); };
$('#addBtn').onclick = openAdd;
$('#q').oninput = e => { ui.q = e.target.value.trim().toLowerCase(); if (ui.view !== 'shelves') location.hash = 'shelves'; renderShelves(); };

// ---------- sign-in (only when syncing is set up) ----------
const STATUS_TEXT = { saved: 'All changes saved to your account.', syncing: 'Saving…', pending: 'Saving…', offline: 'Offline. Changes will save when you reconnect.', 'signed-out': '', local: 'Saved in this browser only.' };
let syncState = 'local';
function drawAccount() {
  const u = store.currentUser();
  $('#acct').innerHTML = store.syncEnabled() && u ? `Signed in as <b>${esc(u.email)}</b><br><span>${esc(STATUS_TEXT[syncState] || '')}</span>` : `<span>${esc(STATUS_TEXT.local)}</span>`;
  $('[data-act=signout]').hidden = !(store.syncEnabled() && u);
}
store.onStatus(s => { syncState = s; drawAccount(); });

function showAuth(show) {
  document.body.classList.toggle('locked', show);
  let el = $('#view-auth');
  if (!show) { el?.remove(); return; }
  if (!el) { el = document.createElement('section'); el.id = 'view-auth'; el.className = 'auth'; $('main').prepend(el); }
  let mode = 'in';
  const draw = msg => {
    el.innerHTML = `<h2>${mode === 'up' ? 'Create your account' : mode === 'reset' ? 'Reset your password' : 'Sign in to your library'}</h2>
      <p class="note">${mode === 'up' ? 'Your books will sync between your computer and phone.' : mode === 'reset' ? 'We will email you a link to choose a new password.' : 'Your shelves, reviews and stats, on every device.'}</p>
      <form id="authForm" class="fields" style="grid-template-columns:1fr">
        <label class="f"><span>Email</span><input id="aEmail" type="email" autocomplete="email" required></label>
        ${mode !== 'reset' ? `<label class="f"><span>Password</span><input id="aPass" type="password" minlength="8" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" required>${mode === 'up' ? '<span class="hint">At least 8 characters</span>' : ''}</label>` : ''}
        <div class="f"><button class="btn primary">${mode === 'up' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}</button></div>
        <p class="status" id="aMsg" role="alert">${esc(msg || '')}</p>
      </form>
      <p>${mode === 'in' ? '<button class="link" data-m="up">First time here? Create your account</button> &nbsp; <button class="link" data-m="reset">Forgot your password?</button>' : '<button class="link" data-m="in">Back to sign in</button>'}</p>`;
    $$('[data-m]', el).forEach(b => { b.onclick = () => { mode = b.dataset.m; draw(); }; });
    $('#authForm', el).onsubmit = async e => {
      e.preventDefault();
      const email = $('#aEmail', el).value.trim(), pass = $('#aPass', el)?.value || '';
      const btn = $('button.primary', el); btn.disabled = true; $('#aMsg', el).textContent = 'One moment…';
      try {
        if (mode === 'in') await store.signIn(email, pass);
        else if (mode === 'up') { const confirm = await store.signUp(email, pass); if (confirm) { mode = 'in'; draw('Check your email and click the confirmation link, then sign in here.'); return; } }
        else { await store.resetPassword(email); mode = 'in'; draw('If that email has an account, a reset link is on its way.'); return; }
      } catch (err) { $('#aMsg', el).textContent = err.message || 'Something went wrong. Try again.'; btn.disabled = false; }
    };
  };
  draw();
}

window.addEventListener('rr-recovery', () => {
  const dlg = $('#confirmDlg');
  dlg.innerHTML = `<form method="dialog" id="pwForm"><div class="dlg-head"><h2>Choose a new password</h2></div><div class="dlg-body"><label class="f"><span>New password</span><input id="newPw" type="password" minlength="8" autocomplete="new-password" required></label><p class="status" id="pwMsg"></p></div>
    <div class="dlg-foot"><button class="btn primary" id="pwSave">Save password</button></div></form>`;
  $('#pwForm').onsubmit = async e => {
    e.preventDefault();
    try { await store.updatePassword($('#newPw').value); dlg.close(); toast('Password updated'); }
    catch (err) { $('#pwMsg').textContent = err.message; }
  };
  dlg.showModal();
});

store.load();
route();
drawAccount();
store.initSync(u => {
  showAuth(store.syncEnabled() && !u);
  drawAccount();
  if (!store.syncEnabled() || u) { route(); queueEnrich(); }
});
