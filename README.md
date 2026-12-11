# The Reading Room

A personal reading tracker: shelves of covers (Reading now, Want to read, Finished, Did not finish), drag-and-drop between them, a log card for rating (half stars), dates, review, tags, quotes and favourite authors, stats, and recommendations.

## Run it on this Mac

From the `claude practice` folder:

```bash
python3 -m http.server 5180 --bind 127.0.0.1 --directory reading-room
```

Then open http://localhost:5180 in your browser.

## Where things live

- `index.html`, `styles.css`: the page and its look
- `js/app.js`: shelves, drag and drop, book card, add, import, discover, stats
- `js/store.js`: all saving and loading (currently this browser's local storage)
- `js/covers.js`: Open Library search, cover lookup, the designed fallback cover
- `js/importer.js`: StoryGraph and Goodreads CSV import
- `js/recs.js`: automatic suggestions and the "Ask Claude" request and reply parsing

## Data

Books are saved in the browser you use. Use the menu (•••) to download a backup.
Putting it online with sync between laptop and phone (Vercel + Supabase, both free) replaces `js/store.js`; nothing else needs to change.

## Later: one-click Claude

Add an Anthropic API key behind a small server function, and the Ask Claude copy/paste becomes a single button.
