// Series: a hand-checked list of series (in reading order) for the authors on these
// shelves, plus any series you type into a book yourself ("Series" under the book's details).
// A series shows up once at least one of its books is on your shelves.

const S = (name, author, titles, note = '') => ({ name, author, titles, note });

export const CATALOGUE = [
  S('Bernard Samson', 'Len Deighton', ['Berlin Game', 'Mexico Set', 'London Match', 'Winter', 'Spy Hook', 'Spy Line', 'Spy Sinker', 'Faith', 'Hope', 'Charity'],
    'In publication order. Winter is a prequel set in Berlin from 1900 to 1945; it can also be read last.'),
  S('Harry Palmer', 'Len Deighton', ['The IPCRESS File', 'Horse Under Water', 'Funeral in Berlin', 'Billion-Dollar Brain', 'An Expensive Place to Die', 'Spy Story', "Yesterday's Spy", 'Twinkle, Twinkle, Little Spy']),
  S('George Smiley', 'John le Carré', ['Call for the Dead', 'A Murder of Quality', 'The Spy Who Came In from the Cold', 'The Looking Glass War', 'Tinker, Tailor, Soldier, Spy', 'The Honourable Schoolboy', "Smiley's People", 'The Secret Pilgrim', 'A Legacy of Spies']),
  S('Slough House', 'Mick Herron', ['Slow Horses', 'Dead Lions', 'Real Tigers', 'Spook Street', 'London Rules', 'Joe Country', 'Slough House', 'Bad Actors', 'Clown Town']),
  S('Red Sparrow', 'Jason Matthews', ['Red Sparrow', 'Palace of Treason', "The Kremlin's Candidate"]),
  S('Thomas Kell', 'Charles Cumming', ['A Foreign Country', 'A Colder War', 'A Divided Spy']),
  S('Paul Christopher', 'Charles McCarry', ['The Miernik Dossier', 'The Tears of Autumn', 'The Secret Lovers', 'The Better Angels', 'The Last Supper', 'Second Sight', "Shelley's Heart", 'Old Boys', "Christopher's Ghosts"]),
  S('Night Soldiers', 'Alan Furst', ['Night Soldiers', 'Dark Star', 'The Polish Officer', 'The World at Night', 'Red Gold', 'Kingdom of Shadows', 'Blood of Victory', 'Dark Voyage', 'The Foreign Correspondent', 'The Spies of Warsaw', 'Spies of the Balkans', 'Mission to Paris', 'Midnight in Europe', 'A Hero of France', 'Under Occupation'],
    'Loosely linked: each stands alone, in the same shadowy Europe of 1933 to 1944.'),
  S('James Bond', 'Ian Fleming', ['Casino Royale', 'Live and Let Die', 'Moonraker', 'Diamonds Are Forever', 'From Russia, with Love', 'Dr. No', 'Goldfinger', 'For Your Eyes Only', 'Thunderball', 'The Spy Who Loved Me', "On Her Majesty's Secret Service", 'You Only Live Twice', 'The Man with the Golden Gun', 'Octopussy and The Living Daylights']),
  S('Jack Ryan', 'Tom Clancy', ['The Hunt for Red October', 'Patriot Games', 'The Cardinal of the Kremlin', 'Clear and Present Danger', 'The Sum of All Fears', 'Without Remorse', 'Debt of Honor', 'Executive Orders', 'Rainbow Six', 'The Bear and the Dragon', 'Red Rabbit', 'The Teeth of the Tiger'],
    "Clancy's own Ryan novels, in publication order."),
  S('Millennium', 'Stieg Larsson', ['The Girl with the Dragon Tattoo', 'The Girl Who Played with Fire', "The Girl Who Kicked the Hornet's Nest"],
    "Larsson's three. The later books are by David Lagercrantz."),
  S('Kingsbridge', 'Ken Follett', ['The Evening and the Morning', 'The Pillars of the Earth', 'World Without End', 'A Column of Fire', 'The Armour of Light'],
    'In story order. The Evening and the Morning is a prequel written later.'),
  S('Stalingrad', 'Vasily Grossman', ['Stalingrad', 'Life and Fate'], 'Stalingrad (first published as For a Just Cause) comes first.'),
  S('Faust', 'Johann Wolfgang von Goethe', [['Faust, Part One', 'Faust I', 'Faust Part 1'], ['Faust, Part Two', 'Faust II', 'Faust Part 2']]),
  S("Homer's epics", 'Homer', ['The Iliad', 'The Odyssey']),
  S('Geography', 'Tim Marshall', ['Prisoners of Geography', 'The Power of Geography', 'The Future of Geography']),
  S('Silk Roads', 'Peter Frankopan', ['The Silk Roads', 'The New Silk Roads']),
  S('Sapiens trilogy', 'Yuval Noah Harari', ['Sapiens', 'Homo Deus', '21 Lessons for the 21st Century']),
];

const simple = t => String(t || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .split(/[:(\[]/)[0].replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const surname = a => { const p = simple(String(a || '').split(/,|&| and /)[0]).split(' '); return p[p.length - 1] || ''; };
const shelfRank = { finished: 0, reading: 1, want: 2, dnf: 3 };

let keyMap;
function catalogueKeys() {
  if (keyMap) return keyMap;
  keyMap = new Map();
  CATALOGUE.forEach((s, si) => s.titles.forEach((t, ti) => {
    for (const alias of [].concat(t)) keyMap.set(`${simple(alias)}|${surname(s.author)}`, [si, ti]);
  }));
  return keyMap;
}

// Every series with at least one book on your shelves, each item in order:
// { title, author, n, book (or null when you don't have it) }.
export function seriesList(books) {
  const keys = catalogueKeys();
  const found = new Map();
  const get = (id, make) => { if (!found.has(id)) found.set(id, make()); return found.get(id); };
  for (const b of books) {
    const hit = keys.get(`${simple(b.title)}|${surname(b.author)}`);
    if (hit) {
      const [si, ti] = hit, s = CATALOGUE[si];
      const ser = get('c' + si, () => ({ id: 'c' + si, name: s.name, author: s.author, note: s.note, items: s.titles.map((t, i) => ({ title: [].concat(t)[0], author: s.author, n: i + 1, book: null })) }));
      const it = ser.items[ti];
      // Two copies of one title (say a re-added edition): keep the one furthest along.
      if (!it.book || shelfRank[b.shelf] < shelfRank[it.book.shelf]) it.book = b;
    } else if (b.series?.name) {
      const id = 'u' + simple(b.series.name) + '|' + surname(b.author);
      const ser = get(id, () => ({ id, name: b.series.name, author: b.author, note: '', own: true, items: [] }));
      ser.items.push({ title: b.title, author: b.author, n: +b.series.n || 0, book: b });
    }
  }
  const out = [...found.values()].filter(s => s.items.length > 1 || s.own);
  for (const s of out) {
    if (s.own) { s.items.sort((a, b) => (a.n || 99) - (b.n || 99) || a.title.localeCompare(b.title)); s.items.forEach((it, i) => { it.n = it.n || i + 1; }); }
    s.read = s.items.filter(it => it.book?.shelf === 'finished').length;
    s.next = s.items.find(it => !it.book || !['finished', 'dnf'].includes(it.book.shelf)) || null;
    s.done = !s.next;
    s.last = Math.max(0, ...s.items.map(it => Date.parse(it.book?.finished || it.book?.added || '') || 0));
  }
  // Series you're partway through first, then ones you've only started, then finished ones.
  return out.sort((a, b) => (a.done - b.done) || ((b.read > 0) - (a.read > 0)) || (b.last - a.last) || a.name.localeCompare(b.name));
}

// The series a single book belongs to, with its position: { series, item } or null.
export function seriesOf(book, books) {
  for (const s of seriesList(books)) {
    const item = s.items.find(it => it.book?.id === book.id);
    if (item) return { series: s, item };
  }
  return null;
}
