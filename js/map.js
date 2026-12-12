// The world map on the Stats page. The outlines (Natural Earth, via world-atlas) and the
// drawing libraries load the first time the map is shown; after that it draws instantly.

const CDN = 'https://cdn.jsdelivr.net/npm/';
const W = 960, H = 470;
const MERGE = { 'N. Cyprus': 'Cyprus', Somaliland: 'Somalia' }; // shaded with the country they sit in
const SKIP = new Set(['Antarctica', 'Fr. S. Antarctic Lands']);

let shapes = null, loading = null;

const script = src => new Promise((res, rej) => {
  const s = document.createElement('script');
  s.src = CDN + src; s.onload = res; s.onerror = () => rej(new Error('map script'));
  document.head.append(s);
});

function load() {
  return loading ||= (async () => {
    await script('d3-array@3/dist/d3-array.min.js');
    await script('d3-geo@3/dist/d3-geo.min.js');
    await script('topojson-client@3/dist/topojson-client.min.js');
    const topo = await (await fetch(CDN + 'world-atlas@2/countries-110m.json')).json();
    const all = window.topojson.feature(topo, topo.objects.countries).features.filter(f => !SKIP.has(f.properties.name));
    const fc = { type: 'FeatureCollection', features: all };
    const path = window.d3.geoPath(window.d3.geoEqualEarth().fitExtent([[4, 4], [W - 4, H - 4]], fc));
    shapes = all.map(f => ({ c: MERGE[f.properties.name] || f.properties.name, d: path(f) })).filter(s => s.d);
  })().catch(e => { loading = null; throw e; });
}

export const mapReady = () => !!shapes;

const level = n => (!n ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 7 ? 3 : 4);

// counts: {country: books}. Returns the SVG, or (before the outlines have loaded) a promise
// that resolves once they have.
export function drawMap(counts, sel) {
  if (!shapes) return load();
  const n = Object.keys(counts).length;
  return `<svg viewBox="0 0 ${W} ${H}" class="worldmap" role="img" aria-label="World map shading ${n} ${n === 1 ? 'country' : 'countries'} by how many of your books are set there">
    ${shapes.map(s => `<path d="${s.d}" data-c="${s.c.replace(/"/g, '&quot;')}" class="k${level(counts[s.c] || 0)}${s.c === sel ? ' sel' : ''}${counts[s.c] ? ' has' : ''}"/>`).join('')}
  </svg>`;
}
