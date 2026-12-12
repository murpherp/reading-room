// Places: which countries a book is set in or about, using the country names of the world map.
// New books get theirs from Open Library's place subjects; you can edit any book's under "Places".

export const COUNTRIES = ['Afghanistan', 'Albania', 'Algeria', 'Angola', 'Argentina', 'Armenia', 'Australia', 'Austria', 'Azerbaijan', 'Bahamas', 'Bangladesh', 'Belarus', 'Belgium', 'Belize', 'Benin', 'Bhutan', 'Bolivia', 'Bosnia and Herz.', 'Botswana', 'Brazil', 'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cambodia', 'Cameroon', 'Canada', 'Central African Rep.', 'Chad', 'Chile', 'China', 'Colombia', 'Congo', 'Costa Rica', 'Croatia', 'Cuba', 'Cyprus', 'Czechia', "Côte d'Ivoire", 'Dem. Rep. Congo', 'Denmark', 'Djibouti', 'Dominican Rep.', 'Ecuador', 'Egypt', 'El Salvador', 'Eq. Guinea', 'Eritrea', 'Estonia', 'Ethiopia', 'Falkland Is.', 'Fiji', 'Finland', 'France', 'Gabon', 'Gambia', 'Georgia', 'Germany', 'Ghana', 'Greece', 'Greenland', 'Guatemala', 'Guinea', 'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Hungary', 'Iceland', 'India', 'Indonesia', 'Iran', 'Iraq', 'Ireland', 'Israel', 'Italy', 'Jamaica', 'Japan', 'Jordan', 'Kazakhstan', 'Kenya', 'Kosovo', 'Kuwait', 'Kyrgyzstan', 'Laos', 'Latvia', 'Lebanon', 'Lesotho', 'Liberia', 'Libya', 'Lithuania', 'Luxembourg', 'Macedonia', 'Madagascar', 'Malawi', 'Malaysia', 'Mali', 'Mauritania', 'Mexico', 'Moldova', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique', 'Myanmar', 'Namibia', 'Nepal', 'Netherlands', 'New Caledonia', 'New Zealand', 'Nicaragua', 'Niger', 'Nigeria', 'North Korea', 'Norway', 'Oman', 'Pakistan', 'Palestine', 'Panama', 'Papua New Guinea', 'Paraguay', 'Peru', 'Philippines', 'Poland', 'Portugal', 'Puerto Rico', 'Qatar', 'Romania', 'Russia', 'Rwanda', 'S. Sudan', 'Saudi Arabia', 'Senegal', 'Serbia', 'Sierra Leone', 'Slovakia', 'Slovenia', 'Solomon Is.', 'Somalia', 'South Africa', 'South Korea', 'Spain', 'Sri Lanka', 'Sudan', 'Suriname', 'Sweden', 'Switzerland', 'Syria', 'Taiwan', 'Tajikistan', 'Tanzania', 'Thailand', 'Timor-Leste', 'Togo', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Turkmenistan', 'Uganda', 'Ukraine', 'United Arab Emirates', 'United Kingdom', 'United States of America', 'Uruguay', 'Uzbekistan', 'Vanuatu', 'Venezuela', 'Vietnam', 'W. Sahara', 'Yemen', 'Zambia', 'Zimbabwe', 'eSwatini'];

// Short names shown in the app for the map's abbreviated ones.
export const DISPLAY = { 'United States of America': 'United States', 'Bosnia and Herz.': 'Bosnia and Herzegovina', 'Central African Rep.': 'Central African Republic', 'Dem. Rep. Congo': 'DR Congo', 'Dominican Rep.': 'Dominican Republic', 'Eq. Guinea': 'Equatorial Guinea', 'Falkland Is.': 'Falkland Islands', 'S. Sudan': 'South Sudan', 'Solomon Is.': 'Solomon Islands', 'W. Sahara': 'Western Sahara', Macedonia: 'North Macedonia' };
export const show = c => DISPLAY[c] || c;

// Other names, older names, and cities or regions that stand for a country.
const ALIASES = {
  'usa': 'United States of America', 'us': 'United States of America', 'u.s.': 'United States of America', 'united states': 'United States of America', 'america': 'United States of America',
  'new york': 'United States of America', 'new york (n.y.)': 'United States of America', 'washington (d.c.)': 'United States of America', 'california': 'United States of America', 'texas': 'United States of America', 'chicago': 'United States of America', 'alabama': 'United States of America', 'mississippi': 'United States of America', 'southern states': 'United States of America', 'west (u.s.)': 'United States of America',
  'uk': 'United Kingdom', 'great britain': 'United Kingdom', 'britain': 'United Kingdom', 'england': 'United Kingdom', 'scotland': 'United Kingdom', 'wales': 'United Kingdom', 'northern ireland': 'United Kingdom', 'london': 'United Kingdom', 'london (england)': 'United Kingdom', 'oxford': 'United Kingdom', 'cambridge (england)': 'United Kingdom',
  'soviet union': 'Russia', 'ussr': 'Russia', 'russia (federation)': 'Russia', 'russian federation': 'Russia', 'moscow': 'Russia', 'moscow (russia)': 'Russia', 'saint petersburg': 'Russia', 'st. petersburg': 'Russia', 'saint petersburg (russia)': 'Russia', 'leningrad': 'Russia', 'siberia': 'Russia', 'siberia (russia)': 'Russia', 'stalingrad': 'Russia', 'volgograd': 'Russia',
  'berlin': 'Germany', 'berlin (germany)': 'Germany', 'east germany': 'Germany', 'west germany': 'Germany', 'germany (east)': 'Germany', 'germany (west)': 'Germany', 'prussia': 'Germany', 'munich': 'Germany', 'hamburg': 'Germany', 'hamburg (germany)': 'Germany',
  'paris': 'France', 'paris (france)': 'France', 'french riviera': 'France', 'riviera (france)': 'France', 'provence': 'France',
  'rome': 'Italy', 'rome (italy)': 'Italy', 'venice': 'Italy', 'venice (italy)': 'Italy', 'florence': 'Italy', 'florence (italy)': 'Italy', 'sicily': 'Italy', 'naples': 'Italy',
  'vienna': 'Austria', 'vienna (austria)': 'Austria', 'austria-hungary': 'Austria', 'budapest': 'Hungary', 'prague': 'Czechia', 'prague (czech republic)': 'Czechia', 'czech republic': 'Czechia', 'czechoslovakia': 'Czechia', 'bohemia': 'Czechia',
  'istanbul': 'Turkey', 'istanbul (turkey)': 'Turkey', 'constantinople': 'Turkey', 'ottoman empire': 'Turkey', 'turkiye': 'Turkey', 'türkiye': 'Turkey', 'anatolia': 'Turkey',
  'beijing': 'China', 'beijing (china)': 'China', 'peking': 'China', 'shanghai': 'China', 'shanghai (china)': 'China', 'hong kong': 'China', 'hong kong (china)': 'China', 'tibet': 'China', 'tibet (china)': 'China', 'tibet autonomous region (china)': 'China', 'xinjiang': 'China', 'xinjiang uygur zizhiqu (china)': 'China', 'macau': 'China', 'canton': 'China', 'guangzhou': 'China',
  'burma': 'Myanmar', 'siam': 'Thailand', 'persia': 'Iran', 'ceylon': 'Sri Lanka', 'kampuchea': 'Cambodia', 'formosa': 'Taiwan', 'korea (south)': 'South Korea', 'korea (north)': 'North Korea', 'korea': 'South Korea', 'saigon': 'Vietnam', 'vietnam (republic)': 'Vietnam', 'tokyo': 'Japan', 'tokyo (japan)': 'Japan', 'delhi': 'India', 'calcutta': 'India', 'bombay': 'India', 'mumbai': 'India', 'kolkata': 'India', 'lahore': 'Pakistan',
  'holland': 'Netherlands', 'amsterdam': 'Netherlands', 'the netherlands': 'Netherlands', 'yugoslavia': 'Serbia', 'belgrade': 'Serbia', 'sarajevo': 'Bosnia and Herz.', 'bosnia and herzegovina': 'Bosnia and Herz.', 'bosnia': 'Bosnia and Herz.', 'north macedonia': 'Macedonia',
  'athens': 'Greece', 'athens (greece)': 'Greece', 'greece (ancient)': 'Greece', 'ancient greece': 'Greece', 'troy (extinct city)': 'Turkey', 'jerusalem': 'Israel', 'palestine (territory)': 'Palestine', 'gaza strip': 'Palestine', 'west bank': 'Palestine',
  'madrid': 'Spain', 'barcelona': 'Spain', 'lisbon': 'Portugal', 'lisbon (portugal)': 'Portugal', 'dublin': 'Ireland', 'dublin (ireland)': 'Ireland', 'irish republic': 'Ireland', 'stockholm': 'Sweden', 'helsinki': 'Finland', 'copenhagen': 'Denmark', 'oslo': 'Norway', 'warsaw': 'Poland', 'warsaw (poland)': 'Poland', 'kyiv': 'Ukraine', 'kiev': 'Ukraine', 'crimea': 'Ukraine', 'geneva': 'Switzerland', 'basel': 'Switzerland', 'lausanne': 'Switzerland', 'frankfurt': 'Germany', 'cologne': 'Germany', 'dresden': 'Germany', 'leipzig': 'Germany', 'bavaria': 'Germany', 'krakow': 'Poland', 'kraków': 'Poland', 'danzig': 'Poland', 'gdansk': 'Poland', 'odessa': 'Ukraine', 'lviv': 'Ukraine', 'tbilisi': 'Georgia', 'baku': 'Azerbaijan', 'yerevan': 'Armenia', 'almaty': 'Kazakhstan', 'hanoi': 'Vietnam', 'bangkok': 'Thailand', 'phnom penh': 'Cambodia', 'kyoto': 'Japan', 'seoul': 'South Korea', 'pyongyang': 'North Korea', 'tangier': 'Morocco', 'marrakesh': 'Morocco', 'algiers': 'Algeria', 'tunis': 'Tunisia', 'beirut': 'Lebanon', 'damascus': 'Syria', 'tel aviv': 'Israel', 'riyadh': 'Saudi Arabia', 'karachi': 'Pakistan', 'dhaka': 'Bangladesh', 'kathmandu': 'Nepal', 'lagos': 'Nigeria', 'johannesburg': 'South Africa', 'cape town': 'South Africa', 'addis ababa': 'Ethiopia', 'montreal': 'Canada', 'toronto': 'Canada', 'quebec': 'Canada', 'los angeles': 'United States of America', 'boston': 'United States of America', 'sydney': 'Australia', 'melbourne': 'Australia', 'bruges': 'Belgium', 'brussels': 'Belgium', 'edinburgh': 'United Kingdom', 'glasgow': 'United Kingdom', 'belfast': 'United Kingdom', 'salzburg': 'Austria', 'trieste': 'Italy', 'milan': 'Italy', 'seville': 'Spain', 'porto': 'Portugal', 'reykjavik': 'Iceland', 'tallinn': 'Estonia', 'riga': 'Latvia', 'vilnius': 'Lithuania', 'bucharest': 'Romania', 'sofia': 'Bulgaria', 'zagreb': 'Croatia', 'ljubljana': 'Slovenia', 'bratislava': 'Slovakia', 'minsk': 'Belarus', 'kandahar': 'Afghanistan', 'herat': 'Afghanistan', 'lhasa': 'China', 'zurich': 'Switzerland', 'bern': 'Switzerland',
  'mexico city': 'Mexico', 'havana': 'Cuba', 'buenos aires': 'Argentina', 'patagonia': 'Argentina', 'rio de janeiro': 'Brazil', 'cairo': 'Egypt', 'egypt (ancient)': 'Egypt', 'nairobi': 'Kenya', 'congo (democratic republic)': 'Dem. Rep. Congo', 'zaire': 'Dem. Rep. Congo', 'democratic republic of the congo': 'Dem. Rep. Congo', 'ivory coast': "Côte d'Ivoire", 'rhodesia': 'Zimbabwe', 'south sudan': 'S. Sudan', 'swaziland': 'eSwatini', 'western sahara': 'W. Sahara',
  'mesopotamia': 'Iraq', 'baghdad': 'Iraq', 'tehran': 'Iran', 'kabul': 'Afghanistan', 'samarkand': 'Uzbekistan', 'bukhara': 'Uzbekistan', 'tashkent': 'Uzbekistan', 'dominican republic': 'Dominican Rep.', 'central african republic': 'Central African Rep.', 'equatorial guinea': 'Eq. Guinea', 'east timor': 'Timor-Leste', 'uae': 'United Arab Emirates', 'dr congo': 'Dem. Rep. Congo', 'falkland islands': 'Falkland Is.', 'solomon islands': 'Solomon Is.', 'dubai': 'United Arab Emirates',
};

const lower = new Map(COUNTRIES.map(c => [c.toLowerCase(), c]));
const clean = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

// One place name to a country, or '' when it isn't a recognisable country, city or region.
export function toCountry(s) {
  const t = clean(s);
  if (!t) return '';
  if (lower.has(t)) return lower.get(t);
  if (ALIASES[t]) return ALIASES[t];
  // "Berlin (Germany)", "Germany, East", "Moscow (Russia) -- History"
  const head = t.split(' -- ')[0].trim();
  if (head !== t) return toCountry(head);
  const inner = t.match(/\(([^)]+)\)$/);
  if (inner) return toCountry(inner[1]);
  const comma = t.split(',')[0].trim();
  if (comma !== t) return toCountry(comma);
  return '';
}

// Countries for a new book from Open Library: its place subjects, plus any subject that is
// itself a place ("Germany -- History"). Capped at 8 so survey books don't paint the globe.
export function countriesFrom(places = [], subjects = []) {
  const out = [];
  for (const s of [...places, ...subjects.filter(x => / -- |\(/.test(x) || lower.has(clean(x)))]) {
    const c = toCountry(s);
    if (c && !out.includes(c)) out.push(c);
  }
  return out.length > 8 ? [] : out;
}

// What you type in a book's "Places" box: "Germany, UK, Moscow" -> known countries, in order.
export function parsePlaces(text) {
  const out = [], unknown = [];
  for (const part of String(text || '').split(/[,;]/)) {
    const p = part.trim(); if (!p) continue;
    const c = toCountry(p);
    if (c) { if (!out.includes(c)) out.push(c); } else unknown.push(p);
  }
  return { countries: out, unknown };
}
