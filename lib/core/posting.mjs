// Reading a job post without an AI model. A posting states most of what the Add-a-job form asks in
// its structure (the schema.org JobPosting most job boards embed for search engines, the page title)
// or in set phrases ("Hybrid", "5+ years of experience", "$139,200 - $235,200 USD"). Pure: the server
// parses the HTML (lib/backend/scrapers/jobPage.ts) and the browser runs the same rules on a pasted
// job description. Every reader returns null rather than guess.
import { addDays, isDateString } from './dates.mjs';
import { formatSalary } from './insights.mjs';
import { companyCore, employerFromJobBoard } from './slug.mjs';

/** @typedef {'onsite' | 'hybrid' | 'remote'} WorkMode */
/** @typedef {{ text: string, min: number | null, max: number | null, currency: string | null, period: 'year' | 'month' | 'day' | 'hour' | null }} Salary */
/** @typedef {{ level: string, from: 'title' | 'years' | 'type' }} Seniority */

const ENTITIES = /** @type {Record<string, string>} */ ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', hellip: '…' });

/**
 * HTML entities in a JSON-LD string ("R&amp;D") as characters.
 * @param {string} s
 * @returns {string}
 */
export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** @param {unknown} v */
const str = (v) => (typeof v === 'string' ? decodeEntities(v).replace(/\s+/g, ' ').trim() : typeof v === 'number' ? String(v) : '');

/**
 * A name out of a JSON-LD value: a string, `{ name }`, or the first of a list.
 * @param {unknown} v
 * @returns {string}
 */
function nameOf(v) {
  if (Array.isArray(v)) return nameOf(v[0]);
  if (v && typeof v === 'object') return str(/** @type {{ name?: unknown }} */ (v).name);
  return str(v);
}

/** @param {unknown} v @returns {unknown[]} */
const list = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

// ---------------------------------------------------------------------------
// Countries
// ---------------------------------------------------------------------------

/** @type {Map<string, string> | null} */
let countryNames = null;
/** @type {Set<string>} */
const regionCodes = new Set();
/** Codes Intl names that are not countries (the EU, the eurozone, the UN, "unknown region"), or that alias one (UK for GB). */
const NOT_COUNTRIES = new Set(['EU', 'EZ', 'UN', 'QO', 'ZZ', 'XA', 'XB', 'UK']);

const COUNTRY_ALIASES = /** @type {Record<string, string>} */ ({
  uk: 'GB', 'u.k.': 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'northern ireland': 'GB', britain: 'GB', 'great britain': 'GB',
  usa: 'US', 'u.s.': 'US', 'u.s.a.': 'US', 'united states of america': 'US', america: 'US',
  holland: 'NL', 'the netherlands': 'NL', 'republic of ireland': 'IE', deutschland: 'DE', italia: 'IT', schweiz: 'CH', suisse: 'CH', svizzera: 'CH',
  österreich: 'AT', españa: 'ES', 'czech republic': 'CZ', uae: 'AE', 'south korea': 'KR', korea: 'KR',
});

/** Big job-market cities, for a location that names no country ("London", "Berlin or Munich"). */
const CITIES = /** @type {Record<string, string>} */ ({
  london: 'GB', manchester: 'GB', edinburgh: 'GB', cambridge: 'GB', oxford: 'GB', bristol: 'GB',
  berlin: 'DE', munich: 'DE', münchen: 'DE', hamburg: 'DE', frankfurt: 'DE', 'frankfurt am main': 'DE', cologne: 'DE', köln: 'DE', stuttgart: 'DE', düsseldorf: 'DE',
  amsterdam: 'NL', rotterdam: 'NL', 'the hague': 'NL', utrecht: 'NL', eindhoven: 'NL',
  paris: 'FR', lyon: 'FR', dublin: 'IE', zurich: 'CH', zürich: 'CH', geneva: 'CH', basel: 'CH',
  milan: 'IT', milano: 'IT', rome: 'IT', roma: 'IT', turin: 'IT', torino: 'IT', bologna: 'IT',
  madrid: 'ES', barcelona: 'ES', lisbon: 'PT', stockholm: 'SE', copenhagen: 'DK', oslo: 'NO', helsinki: 'FI',
  vienna: 'AT', wien: 'AT', warsaw: 'PL', prague: 'CZ', brussels: 'BE', luxembourg: 'LU', tallinn: 'EE',
  'new york': 'US', 'new york city': 'US', nyc: 'US', 'san francisco': 'US', seattle: 'US', boston: 'US', austin: 'US', chicago: 'US',
  'los angeles': 'US', 'mountain view': 'US', 'palo alto': 'US', 'santa clara': 'US', 'san jose': 'US', 'menlo park': 'US', denver: 'US',
  toronto: 'CA', vancouver: 'CA', montreal: 'CA', singapore: 'SG', tokyo: 'JP', sydney: 'AU', melbourne: 'AU', 'tel aviv': 'IL', bangalore: 'IN', bengaluru: 'IN',
  // US cities in states whose code is also a country's (IN, DE, MT), so "Indianapolis, IN" is not India.
  indianapolis: 'US', carmel: 'US', 'fort wayne': 'US', 'west lafayette': 'US', wilmington: 'US', newark: 'US', dover: 'US', bozeman: 'US', missoula: 'US', billings: 'US',
  atlanta: 'US', 'washington d.c.': 'US', 'washington d.c': 'US', miami: 'US', dallas: 'US', houston: 'US', phoenix: 'US', pittsburgh: 'US', philadelphia: 'US', 'washington dc': 'US', 'salt lake city': 'US', raleigh: 'US', portland: 'US',
  ottawa: 'CA', calgary: 'CA', edmonton: 'CA', waterloo: 'CA', halifax: 'CA', regina: 'CA', winnipeg: 'CA', 'quebec city': 'CA', "st. john's": 'CA',
  haifa: 'IL', herzliya: 'IL', jerusalem: 'IL', 'petah tikva': 'IL', "ra'anana": 'IL', raanana: 'IL', 'tel aviv-yafo': 'IL', 'tel aviv-jaffa': 'IL', 'tel aviv yafo': 'IL',
  bogota: 'CO', bogotá: 'CO', medellín: 'CO', medellin: 'CO', 'buenos aires': 'AR', jakarta: 'ID', tbilisi: 'GE', batumi: 'GE',
  perth: 'AU', adelaide: 'AU', brisbane: 'AU', canberra: 'AU',
  'são paulo': 'BR', 'sao paulo': 'BR', 'rio de janeiro': 'BR', 'porto alegre': 'BR', 'belo horizonte': 'BR', curitiba: 'BR', recife: 'BR', florianópolis: 'BR', florianopolis: 'BR',
  monterrey: 'MX', guadalajara: 'MX', 'mexico city': 'MX', 'ciudad de méxico': 'MX', cdmx: 'MX',
  gurugram: 'IN', gurgaon: 'IN', hyderabad: 'IN', mumbai: 'IN', pune: 'IN', chennai: 'IN', noida: 'IN', delhi: 'IN', 'new delhi': 'IN', kolkata: 'IN',
  firenze: 'IT', florence: 'IT', napoli: 'IT', naples: 'IT', genova: 'IT', genoa: 'IT', venezia: 'IT', venice: 'IT', bergamo: 'IT', brescia: 'IT',
  padova: 'IT', padua: 'IT', verona: 'IT', trieste: 'IT', bari: 'IT', palermo: 'IT', catania: 'IT', cagliari: 'IT', parma: 'IT', modena: 'IT',
  pisa: 'IT', como: 'IT', varese: 'IT', monza: 'IT', trento: 'IT', bolzano: 'IT', perugia: 'IT', ancona: 'IT', pescara: 'IT', lecce: 'IT',
  salerno: 'IT', ivrea: 'IT', udine: 'IT', 'reggio emilia': 'IT', vicenza: 'IT', treviso: 'IT', novara: 'IT', cuneo: 'IT', aosta: 'IT', livorno: 'IT',
  siena: 'IT', lucca: 'IT', 'sesto san giovanni': 'IT', segrate: 'IT', assago: 'IT', vimercate: 'IT', 'cernusco sul naviglio': 'IT',
});
/** Cities with a namesake in the US: before a US state's code they are that town ("Venice, CA", "Milan, MI"). */
const US_NAMESAKES = new Set(['venice', 'florence', 'naples', 'rome', 'genoa', 'milan', 'paris', 'cambridge', 'dublin', 'vienna', 'berlin', 'oxford', 'london', 'manchester', 'toronto']);

/** State and province codes of countries that write "City, XX": a code after one of their cities is a place in them. */
const SUBDIVISIONS = /** @type {Record<string, Set<string>>} */ (
  Object.fromEntries(
    Object.entries({
      AU: 'NSW VIC QLD WA SA TAS ACT NT',
      BR: 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO',
      CA: 'AB BC MB NB NL NS NT NU ON PE QC SK YT',
      IN: 'AP AR AS BR CG CT GA GJ HR HP JH KA KL MP MH MN ML MZ NL OD OR PB RJ SK TN TG TS TR UP UK WB DL',
      MX: 'AG BC BS CM CS CH CO CL DF DG GT GR HG JA EM MI MO NA NL OA PU QT QR SL SI SO TB TM TL VE YU ZA CMX',
      IT: 'AG AL AN AO AR AP AT AV BA BT BL BN BG BI BO BZ BS BR CA CL CB CE CT CZ CH CO CS CR KR CN EN FM FE FI FG FC FR GE GO GR IM IS SP LT LE LC LI LO LU MC MN MS MT ME MI MO MB NA NO NU OR PD PA PR PV PG PU PE PC PI PT PN PZ PO RG RA RC RE RI RN RM RO SA SS SV SI SR SO SU TA TE TR TO TP TN TV TS UD VA VE VB VC VR VV VI VT',
    }).map(([k, v]) => [k, new Set(v.split(' '))]),
  )
);

const US_STATES = new Set(
  'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '),
);
/** Three-letter country codes boards write (Lever's "Remote DEU"). */
const ISO3 = /** @type {Record<string, string>} */ ({
  DEU: 'DE', ITA: 'IT', GBR: 'GB', NLD: 'NL', USA: 'US', FRA: 'FR', ESP: 'ES', IRL: 'IE', CHE: 'CH', AUT: 'AT', BEL: 'BE', PRT: 'PT', POL: 'PL',
  SWE: 'SE', DNK: 'DK', NOR: 'NO', FIN: 'FI', CAN: 'CA', AUS: 'AU', IND: 'IN', ISR: 'IL', SGP: 'SG', JPN: 'JP', BRA: 'BR', MEX: 'MX', CZE: 'CZ', ROU: 'RO',
});
/** State codes that, with no city to tell, mean the country in a job post: Germany, India, Malta. */
const COUNTRY_FIRST = new Set(['DE', 'IN', 'MT']);
const US_STATE_NAMES = new Set(
  ('alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine ' +
    'maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada ohio oklahoma oregon pennsylvania tennessee texas utah vermont virginia ' +
    'washington wisconsin wyoming')
    .split(' ')
    .concat(['new hampshire', 'new jersey', 'new mexico', 'north carolina', 'north dakota', 'rhode island', 'south carolina', 'south dakota', 'west virginia', 'washington dc', 'washington d.c', 'd.c', 'washington, d.c.']),
);

/** A region code as Intl canonicalizes it: old aliases become today's code (DD → DE, UK → GB). */
function canonical(/** @type {string} */ code) {
  try {
    return Intl.getCanonicalLocales(`und-${code}`)[0]?.slice(4) ?? code;
  } catch {
    return code;
  }
}

/** The two-letter region codes Intl knows, with their names in the languages postings are written in. */
function names() {
  if (countryNames) return countryNames;
  countryNames = new Map();
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  /** @type {Intl.DisplayNames[]} */
  let shown = [];
  try {
    shown = ['en', 'de', 'it', 'fr', 'nl', 'es'].map((l) => new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }));
  } catch {
    shown = [];
  }
  for (const a of A)
    for (const b of A) {
      const code = a + b;
      if (NOT_COUNTRIES.has(code) || canonical(code) !== code) continue;
      for (const dn of shown) {
        let name;
        try {
          name = dn.of(code);
        } catch {
          name = undefined;
        }
        if (name && name !== code) {
          countryNames.set(name.toLowerCase(), code);
          regionCodes.add(code);
        }
      }
    }
  for (const [k, v] of Object.entries(COUNTRY_ALIASES)) countryNames.set(k, v);
  return countryNames;
}

/** @param {string} code */
function isRegionCode(code) {
  names();
  return regionCodes.has(code);
}

/**
 * The ISO country code a location names: "London, United Kingdom" → "GB", "Santa Clara, CA" → "US",
 * "Remote, Germany" → "DE", "Berlin" → "DE". null when it names none ("Remote", "EMEA").
 * @param {string | null | undefined} location
 * @returns {string | null}
 */
export function countryCodeOf(location) {
  const raw = String(location ?? '').trim();
  if (!raw) return null;
  const whole = names().get(raw.toLowerCase()) ?? COUNTRY_ALIASES[raw.toLowerCase()];
  if (whole) return whole;
  // The first place that names a country: it is the one the visa question is about ("Berlin, Germany or London, UK" → DE).
  for (const place of placesIn(raw)) {
    const code = countryOfPlace(place);
    if (code) return code;
  }
  return null;
}

/** /Bosnien und Herzegowina|Trinidad and Tobago|…/: country names with "and" in them, kept whole. */
let compoundNames = /** @type {RegExp | null} */ (null);
function compounds() {
  if (compoundNames) return compoundNames;
  const list = [...names().keys()].filter((n) => /\s(?:and|und|e|y|et|en|&)\s/.test(n)).sort((a, b) => b.length - a.length);
  compoundNames = list.length ? new RegExp(list.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi') : /$^/;
  return compoundNames;
}

/**
 * The places in a location line: "Berlin, Germany; London, UK", "Remote (UK or Germany)", "A; B; C and 4
 * more". A way of working is made a part of its own ("Remote Ireland", "US-Remote" → "Remote, Ireland").
 * @param {string} raw
 */
function placesIn(raw) {
  const KEEP = '\u0001';
  // "or"/"and" in lower case only, so Oregon's "OR" stays a part.
  return raw
    .replace(compounds(), (m) => m.replace(/\s/g, KEEP))
    .replace(/\s+and\s+\d+\s+more\s*$/i, '')
    .split(/\s*[;|/]\s*|\s+(?:or|oder|and|und)\s+/)
    .map((p) =>
      p
        .replaceAll(KEEP, ' ')
        .replace(/\b(remote|hybrid)-(?=\w)/gi, '$1, ')
        .replace(/(?<=\w)-(remote|hybrid)\b/gi, ', $1')
        .replace(/\b([A-Z]{2,3})-(?=\p{Lu}\p{Ll})/gu, '$1, ')
        .replace(/\b(remote|hybrid|on-?site)\s+(?:(?:in|within)\s+(?:the\s+)?)?(?=\p{Lu})/giu, '$1, ')
        .replace(/(?<=\p{L})\s+(remote|hybrid|on-?site)\b/giu, ', $1')
        .trim(),
    )
    .filter(Boolean);
}

/**
 * The country of one place, read from its last part back: "Toronto, ON, CA", "Atlanta, Georgia",
 * "Milano (MI)", else its city.
 * @param {string} place
 */
function countryOfPlace(place) {
  const parts = place
    .split(/\s*(?:[,|·/()]|\s[-–—]\s)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  // "US, Canada", "New York, US, Canada, Remote": two countries named outright, the first is the one.
  const named = parts.map(countryNamed).filter(Boolean);
  if (named.length >= 2) return named[0];
  const cityOf = (/** @type {string | undefined} */ p) => (p ? CITIES[areaCity(p)] ?? null : null);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    const low = p.toLowerCase().replace(/\.$/, '');
    // The city right before this part ("Perth, WA"), or before a province ("Toronto, ON, CA").
    const prev = parts[i - 1];
    const prevCity = cityOf(prev) ?? (prev && /^[A-Z]{2,3}$/.test(prev) ? cityOf(parts[i - 2]) : null);
    // "Atlanta, Georgia" is the state; "Tbilisi, Georgia" and "Georgia" alone are the country.
    if (i > 0 && US_STATE_NAMES.has(low) && (!prevCity || prevCity === 'US')) return 'US';
    const known = names().get(low) ?? COUNTRY_ALIASES[low];
    if (known) return known;
    if (/^[A-Z]{2,3}$/.test(p)) {
      if (p === 'UK') return 'GB';
      if (ISO3[p]) return ISO3[p];
      // "Mumbai, MH", "Milano (MI)", "Perth, WA": a state or province of the city's own country; not for a
      // US namesake before a US state ("Venice, CA" is in California).
      const namesake = US_NAMESAKES.has(String(prev).toLowerCase()) && US_STATES.has(p);
      if (prevCity && !namesake && SUBDIVISIONS[prevCity]?.has(p)) return prevCity;
      // "Berlin, DE", "Tel Aviv, IL": the city says the code is its country.
      if (prevCity === p) return p;
      if (US_STATES.has(p) && i > 0) {
        if (prevCity === 'US' || namesake) return 'US';
        // "Toronto, ON, CA": a province before it makes it a country.
        if (isRegionCode(p) && /^[A-Z]{2}$/.test(prev) && !US_STATES.has(prev)) return p;
        // With no city to tell, DE, IN and MT mean the country far more often in a job post.
        return COUNTRY_FIRST.has(p) && !prevCity ? p : 'US';
      }
      if (/^[A-Z]{2}$/.test(p) && isRegionCode(p)) return p;
      // A province code of one country only ("London, ON" → Canada).
      const owners = Object.keys(SUBDIVISIONS).filter((c) => SUBDIVISIONS[c].has(p));
      if (owners.length === 1 && i > 0) return owners[0];
    }
    if (US_STATE_NAMES.has(low)) return 'US';
  }
  // "Berlin Germany", "London UK", "Remote DEU": the country in a part's last words, with no comma before it.
  for (const p of parts) {
    const words = p.split(/\s+/);
    for (let n = Math.min(3, words.length - 1); n >= 1; n--) {
      const tail = words.slice(-n).join(' ');
      const low = tail.toLowerCase().replace(/\.$/, '');
      if (US_STATE_NAMES.has(low)) return 'US';
      const code = names().get(low) ?? COUNTRY_ALIASES[low] ?? ISO3[tail] ?? (tail === 'UK' ? 'GB' : null);
      if (code) return code;
    }
  }
  return parts.map((p) => cityOf(p)).find(Boolean) ?? null;
}

/** LinkedIn's "Greater Munich Metropolitan Area", "Amsterdam Area": the city in it, lower case. */
function areaCity(/** @type {string} */ p) {
  return p
    .toLowerCase()
    .replace(/^greater\s+/, '')
    .replace(/\s+(?:metropolitan\s+)?(?:area|region)$/, '');
}

/**
 * The country one part of a place names by itself ("Germany", "DE", "UK"), not by a city or a state.
 * @param {string} part
 */
function countryNamed(part) {
  const p = part.trim();
  const known = names().get(p.toLowerCase().replace(/\.$/, '')) ?? COUNTRY_ALIASES[p.toLowerCase()];
  if (known) return known;
  if (p === 'UK') return 'GB';
  if (ISO3[p]) return ISO3[p];
  return /^[A-Z]{2}$/.test(p) && !US_STATES.has(p) && isRegionCode(p) ? p : null;
}

/** @param {string} code */
function countryName(code) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(code) ?? code;
  } catch {
    return code;
  }
}

// ---------------------------------------------------------------------------
// schema.org JobPosting
// ---------------------------------------------------------------------------

/**
 * Every JobPosting in parsed JSON-LD blocks: top level, in a list, in an @graph, or as a mainEntity.
 * @param {unknown[]} blocks
 * @returns {Record<string, unknown>[]}
 */
export function jobPostingsIn(blocks) {
  /** @type {Record<string, unknown>[]} */
  const out = [];
  const seen = new Set();
  /** @param {unknown} node @param {number} depth */
  const visit = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 6 || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const n of node) visit(n, depth + 1);
      return;
    }
    const o = /** @type {Record<string, unknown>} */ (node);
    if (list(o['@type']).some((t) => typeof t === 'string' && /(^|[/:])JobPosting$/i.test(t))) out.push(o);
    visit(o['@graph'], depth + 1);
    visit(o.mainEntity, depth + 1);
    visit(o.mainEntityOfPage, depth + 1);
  };
  for (const b of blocks ?? []) visit(b, 0);
  return out;
}

/**
 * One place of a JobPosting as "City, Region, Country", without saying anything twice.
 * @param {unknown} place
 * @returns {{ text: string, country: string | null } | null}
 */
function placeOf(place) {
  const p = /** @type {{ address?: unknown }} */ (place ?? {});
  const a = p && typeof p === 'object' && 'address' in p ? p.address : place;
  if (typeof a === 'string') {
    const text = str(a);
    return text ? { text, country: countryCodeOf(text) } : null;
  }
  if (!a || typeof a !== 'object') return null;
  const addr = /** @type {Record<string, unknown>} */ (a);
  let locality = str(addr.addressLocality);
  // Workday writes "US, CA, Santa Clara": the place reads the other way round.
  if (/^[A-Z]{2}(, [^,]+)+$/.test(locality)) locality = locality.split(', ').reverse().join(', ');
  const region = str(addr.addressRegion);
  const countryRaw = nameOf(addr.addressCountry);
  const code = countryCodeOf(countryRaw) ?? countryCodeOf([locality, region].filter(Boolean).join(', '));
  // A country as a code stays a code ("NL"), unless it is also a US state's ("IL" → "Israel"); a long
  // official name is shortened ("United States of America").
  const asCode = /^[A-Z]{2,3}$/.test(countryRaw);
  const country = countryRaw && code && (!asCode || (US_STATES.has(countryRaw) && code === countryRaw)) ? countryName(code) : countryRaw;
  /** @type {string[]} */
  const parts = [];
  const has = (/** @type {string} */ s) => parts.some((x) => x.toLowerCase().split(/,\s*/).includes(s.toLowerCase()));
  if (locality) parts.push(locality);
  if (region && !has(region) && region !== locality) parts.push(region);
  // Workday's "Santa Clara, CA, US" already ends with the country.
  const localityCountry = locality ? countryNamed(locality.split(',').pop() ?? '') : null;
  if (country && !has(country) && !(code && localityCountry === code)) parts.push(country);
  const text = parts.join(', ');
  return text ? { text, country: code } : null;
}

/**
 * "London, Berlin or Amsterdam": the places of a posting in one line.
 * @param {string[]} places
 */
function joinPlaces(places) {
  const uniq = [...new Set(places)];
  if (uniq.length <= 1) return uniq[0] ?? '';
  const shown = uniq.slice(0, 3);
  const more = uniq.length - shown.length;
  const head = shown.slice(0, -1).join('; ');
  return more > 0 ? `${shown.join('; ')} and ${more} more` : `${head} or ${shown[shown.length - 1]}`;
}

const UNIT = /** @type {Record<string, Salary['period']>} */ ({
  YEAR: 'year', YEARLY: 'year', ANNUAL: 'year', ANNUALLY: 'year', PER_YEAR: 'year', P1Y: 'year',
  MONTH: 'month', MONTHLY: 'month', PER_MONTH: 'month', P1M: 'month',
  DAY: 'day', DAILY: 'day', PER_DAY: 'day', P1D: 'day',
  HOUR: 'hour', HOURLY: 'hour', PER_HOUR: 'hour', PT1H: 'hour',
});

/**
 * baseSalary (a MonetaryAmount) as a Salary.
 * @param {unknown} v
 * @returns {Salary | null}
 */
function salaryOfLd(v) {
  const m = /** @type {Record<string, unknown>} */ (Array.isArray(v) ? v[0] : v);
  if (!m || typeof m !== 'object') return null;
  const currency = str(m.currency).toUpperCase() || null;
  const val = m.value;
  /** @type {number | null} */
  let min = null;
  /** @type {number | null} */
  let max = null;
  let unit = '';
  const num = (/** @type {unknown} */ x) => {
    const n = typeof x === 'number' ? x : typeof x === 'string' ? Number(x.replace(/[^\d.]/g, '')) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  if (val && typeof val === 'object') {
    const q = /** @type {Record<string, unknown>} */ (val);
    min = num(q.minValue) ?? num(q.value);
    max = num(q.maxValue) ?? num(q.value);
    unit = str(q.unitText);
  } else {
    min = max = num(val);
  }
  unit = (unit || str(m.unitText)).toUpperCase();
  if (min === null && max === null) return null;
  // No unit: an amount this size is a year's pay, as salaryOf reads it.
  const period = UNIT[unit] ?? (!unit && (min ?? max ?? 0) >= 15000 ? 'year' : null);
  const shown = formatSalary({ salary_min: min, salary_max: max, salary_currency: currency, salary_period: period });
  return { text: shown ?? '', min, max, currency, period };
}

/** @param {unknown} v @param {string} today */
function closingOfLd(v, today) {
  const d = str(v).slice(0, 10);
  return isDateString(d) && inWindow(d, today) ? d : null;
}

/** A closing date is believed only from today to a year ahead (boards fill in stale or far-off ones). */
function inWindow(/** @type {string} */ d, /** @type {string} */ today) {
  return d >= today && d <= addDays(today, 365);
}

// ---------------------------------------------------------------------------
// Title and company
// ---------------------------------------------------------------------------

const GENERIC_PART = /^(?:careers?|jobs?|job board|job openings?|open positions?|vacancies|hiring|apply|job details?|karriere|stellenangebote?|lavora con noi|offres d['’]emploi)$/i;
const CAREERS_WORDS = /\s+(?:careers?|jobs?|job board|hiring|karriere|recruiting|talent)$/i;

/** Part of a title that is a place or a way of working ("EMEA Remote", "Berlin, Germany"). */
/**
 * A sentence, not a place: a full stop before a lower-case word, or many words. The dots of "D.C.",
 * "St. Gallen" and "U.S." are not full stops.
 * @param {string} s
 */
function readsAsSentence(s) {
  return /[.!?]\s+\p{Ll}/u.test(s) || /[!?]/.test(s) || s.split(/\s+/).length > 12 || /\b(?:we|you|our|is|are|join|looking|build)\b/i.test(s);
}

/** @param {string} url */
function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function looksLikePlace(/** @type {string} */ s) {
  return /\b(remote|hybrid|on-?site|emea|apac|americas|europe|worldwide|anywhere|multiple locations)\b/i.test(s) || !!countryCodeOf(s);
}

/** @param {string} a @param {string} b */
const sameName = (a, b) => !!a && !!b && companyCore(a).toLowerCase() === companyCore(b).toLowerCase();

/**
 * A title that names the employer outright: "Job Application for Data Engineer at Acme", "Data Engineer @ Acme".
 * @param {string} t
 * @returns {{ role: string, company: string } | null}
 */
function statedSplit(t) {
  const application = /^(?:job application for|apply for|application for|job:)\s+(.+?)\s+at\s+(.+)$/i.exec(t);
  if (application) return { role: application[1].trim(), company: application[2].trim() };
  const handle = /^(.+?)\s+@\s+(.+)$/.exec(t);
  return handle ? { role: handle[1].trim(), company: handle[2].trim() } : null;
}

/**
 * The role, company and place in a page title: "Job Application for Data Engineer at Acme",
 * "Data Engineer @ Acme", "Data Engineer - Berlin - Acme", "Acme - Data Engineer", "Data Engineer | Acme Careers".
 * `company`, when known, is taken off either end.
 * @param {string | null | undefined} raw
 * @param {string | null} [company]
 * @returns {{ role: string, company: string, place: string }}
 */
export function splitTitle(raw, company = null) {
  let t = str(raw);
  const out = { role: '', company: '', place: '' };
  if (!t) return out;
  const stated = statedSplit(t);
  if (stated) return { ...stated, place: '' };
  t = t.replace(/^(?:job application for|apply for|application for|job:)\s+/i, '');

  let parts = t.split(/\s+[|–—]\s+|\s+-\s+|\s*\|\s*/).map((p) => p.trim()).filter(Boolean);
  while (parts.length > 1 && GENERIC_PART.test(parts[parts.length - 1])) parts.pop();
  while (parts.length > 1 && GENERIC_PART.test(parts[0])) parts.shift();
  const clean = (/** @type {string} */ p) => p.replace(/^(?:careers?|jobs?)\s+at\s+/i, '').replace(CAREERS_WORDS, '').trim();
  if (company) {
    if (parts.length > 1 && sameName(clean(parts[0]), company)) parts = parts.slice(1);
    else if (parts.length > 1 && sameName(clean(parts[parts.length - 1]), company)) parts = parts.slice(0, -1);
    out.company = company;
  } else if (parts.length > 1 && !(parts.length === 2 && looksLikePlace(parts[1]))) {
    out.company = clean(parts[parts.length - 1]);
    parts = parts.slice(0, -1);
  }
  if (parts.length > 1 && looksLikePlace(parts[parts.length - 1])) out.place = /** @type {string} */ (parts.pop());
  let role = parts.join(' - ');
  if (company) role = role.replace(new RegExp(`\\s+at\\s+${escapeRe(company)}$`, 'i'), '');
  out.role = role.trim();
  return out;
}

/** @param {string} s */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The employer's name from the structured data, matched against the job board's link: Workday's
 * "2100 NVIDIA USA" on nvidia.wd5.myworkdayjobs.com becomes "NVIDIA".
 * @param {string} org
 * @param {string | null} board
 */
function reconcileCompany(org, board) {
  const name = org.replace(/^\d+\s+/, '').trim();
  if (!board) return name;
  if (!name) return board;
  const slug = board.toLowerCase().replace(/\s+/g, '');
  const words = name.split(/\s+/);
  for (let i = 0; i < words.length; i++)
    for (let j = words.length; j > i; j--) {
      const part = words.slice(i, j).join(' ');
      if (part.toLowerCase().replace(/[^a-z0-9]/g, '') === slug.replace(/[^a-z0-9]/g, '')) return part;
    }
  return name;
}

// ---------------------------------------------------------------------------
// What the words say
// ---------------------------------------------------------------------------

const HYBRID_WORD = /\bhybrid\b(?!\s*[-‐]?\s*(?:cloud|infrastructure|architecture|environments?|systems?|solutions?|deployments?|models?|search|apps?|approach|vehicles?|cars?|engines?|energy|integration|networks?|storage|platforms?|data|ai|ml|quantum|retrieval|workloads?|it|teams?)\b)/i;
const REMOTE_WORD = /\b(?:remote|work from home|wfh|home[- ]?office|telecommute)\b/i;
const ONSITE_WORD = /\b(?:on-?site|in[- ]office|office[- ]based|in person)\b/i;

// In the body, "hybrid" counts only about how the job is worked: a hybrid cloud, hybrid events, hybrid
// apps or "Hybrid- und Elektrofahrzeuge" say nothing about it.
const HYBRID_TEXT = [
  /\bhybrid(?:\s+|-)(?:work(?:ing)?|role|position|job|set-?up|schedule|arrangement|policy|office|working model|work model)\b/i,
  /\bwe(?:['’]re| are)?\s+(?:work(?:ing)?\s+)?hybrid\b|\b(?:this|the) (?:role|position|job) is (?:a )?hybrid\b|\bhybrid\s*[(,:–-]\s*\d\s*(?:days?|x)\b/i,
  /\b(?:\d|one|two|three|four)(?:\s*(?:-|–|to|or)\s*(?:\d|two|three|four))?\s+days?\s+(?:a|per|each|every)\s+week\s+(?:in|at|from)\s+(?:the|our)\s+office/i,
  /\bhybrid(?:es|e)?\s+arbeiten\b|\blavoro ibrido\b/i,
];
const REMOTE_TEXT = [
  /\b(?:fully|100%|completely|entirely|100 %)\s+remote\b/i,
  /\bremote[- ](?:first|only)\b|\ball[- ]remote\b|\b(?:our|all) roles are remote\b/i,
  /\b(?:this|the) (?:is an? |role is |position is )?(?:fully )?remote (?:role|position|job)\b/i,
  /\bwork from anywhere\b|\bremote within\b|\bremote in\s+(?:the\s+)?(?:US|UK|EU|Europe|EMEA)\b/i,
];
const ONSITE_TEXT = [
  /\b(?:this|the) (?:role|position) is (?:fully |100% )?(?:on-?site|in[- ]office|office[- ]based)\b/i,
  /\b(?:fully|100%)\s+(?:on-?site|in[- ]office)\b|\bon-?site (?:role|position)\b/i,
  /\b(?:5|five) days (?:a|per) week (?:in|at) (?:the|our) office\b/i,
  /\bremote (?:work )?is not (?:possible|available|an option)\b|\bno remote\b/i,
  /\b(?:100\s?%|vollständig|komplett)\s+vor Ort\b|\b100\s?%\s+in sede\b/i,
];

/**
 * How the job is worked: onsite, hybrid or remote. A short label (the title, the location, a
 * "#LI-Hybrid" tag, a "Remote" line) wins over the body; the body counts only when it names one way.
 * @param {{ title?: string, place?: string, text?: string, remote?: boolean }} p
 * @returns {WorkMode | null}
 */
export function workModeOf({ title = '', place = '', text = '', remote = false }) {
  const head = `${title}\n${place}`;
  const tag = /#LI-(Hybrid|Remote|On-?site)\b/i.exec(text)?.[1] ?? /(?:^|\n|\/)\s*(Remote|Hybrid|On-?site)\s*(?=$|\n)/im.exec(text)?.[1];
  const label = (/** @type {string} */ s) => (/hybrid/i.test(s) ? 'hybrid' : /remote/i.test(s) ? 'remote' : 'onsite');
  if (HYBRID_WORD.test(head)) return 'hybrid';
  if (tag) return /** @type {WorkMode} */ (label(tag));
  if (REMOTE_WORD.test(head)) return 'remote';
  if (ONSITE_WORD.test(head)) return 'onsite';
  if (remote) return 'remote';
  const hybrid = HYBRID_TEXT.some((re) => re.test(text));
  const remoteText = REMOTE_TEXT.some((re) => re.test(text));
  const onsite = ONSITE_TEXT.some((re) => re.test(text));
  // Only one way named: that one. Two ways named in the body: not sure.
  const named = [hybrid && 'hybrid', remoteText && 'remote', onsite && 'onsite'].filter(Boolean);
  return named.length === 1 ? /** @type {WorkMode} */ (named[0]) : null;
}

/** Seniority words, most specific first; each match is blanked out so "Senior Staff" is not also "Staff". */
const LEVELS = /** @type {Array<[string, number, RegExp]>} */ ([
  ['Intern', 0, /\b(?:intern(?:ship)?|working student|werkstudent(?:in)?|\w*praktikant(?:in)?|\w*praktikum|stagiaire|stagista|tirocini[oa])\b/gi],
  ['Junior', 1, /\b(?:junior|jr\.?|graduate|new grad|entry[- ]level|trainee|apprentice)\b/gi],
  ['Senior Staff', 5, /\bsenior staff\b/gi],
  ['Mid-level', 2, /\b(?:mid[- ]level|mid|intermediate|medior)\b/gi],
  ['Senior', 3, /\b(?:senior|sr\.?)(?=\s|$|[-/,])/gi],
  ['Staff', 4, /\bstaff\b(?!\s+(?:accountant|nurse|writer|member))/gi],
  ['Principal', 6, /\b(?:principal|distinguished)\b/gi],
  ['Lead', 4, /\b(?:lead|team lead|tech lead)\b(?!\s+generation)/gi],
  ['Head', 7, /\bhead of\b/gi],
  ['Director', 8, /\b(?:director|vice president|vp)\b/gi],
]);

/**
 * The level a job is at: from the title ("Senior / Staff Fullstack Engineer" → "Senior / Staff"),
 * else from the years asked (5+ → Senior), else from an internship's employment type.
 * @param {{ title?: string, years?: number | null, internship?: boolean }} p
 * @returns {Seniority | null}
 */
export function seniorityOf({ title = '', years = null, internship = false }) {
  const padded = ` ${str(title)} `;
  let t = padded;
  // "Engineer II" style ladders.
  const roman = /\s(I{1,3}|IV)\s*$/.exec(t.replace(/\s*\(.*\)\s*$/, ' '));
  /** @type {Array<{ label: string, rank: number, at: number }>} */
  const found = [];
  for (const [label, rank, re] of LEVELS) {
    t = t.replace(re, (m, ...rest) => {
      const at = /** @type {number} */ (rest[rest.length - 2]);
      found.push({ label, rank, at });
      return ' '.repeat(m.length);
    });
  }
  if (roman && !found.length) {
    const r = roman[1];
    found.push({ label: r === 'I' ? 'Junior' : r === 'II' ? 'Mid-level' : 'Senior', rank: 0, at: 0 });
  }
  if (found.length) {
    found.sort((a, b) => a.at - b.at);
    const labels = [...new Set(found.map((f) => f.label))];
    if (labels.length === 1) return { level: labels[0], from: 'title' };
    // "Senior / Staff", "Junior or Mid": a range, lowest first. Otherwise the highest one named.
    const between = padded.slice(found[0].at, found[found.length - 1].at + 1);
    const byRank = [...found].sort((a, b) => a.rank - b.rank);
    if (/\/|\bor\b|\bto\b|[-–]/i.test(between)) return { level: `${byRank[0].label} / ${byRank[byRank.length - 1].label}`, from: 'title' };
    return { level: byRank[byRank.length - 1].label, from: 'title' };
  }
  if (internship) return { level: 'Intern', from: 'type' };
  if (years != null && years > 0) return { level: years <= 1 ? 'Junior' : years <= 4 ? 'Mid-level' : 'Senior', from: 'years' };
  return null;
}

/** A range's top, so "3–5 Jahre" reads 3, as "3-5 years" does. */
const RANGE_TOP = String.raw`(?:\s*(?:-|–|to|bis|tot|a)\s*\d{1,2})?`;
const YEARS_PATTERNS = [
  /(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*\d{1,2}\s*\+?\s*)?(?:years?|yrs?)(?:['’]s?)?\s+(?:of\s+)?(?:[\w'’()-]+\s+){0,5}?(?:experience|exp\b)/gi,
  new RegExp(String.raw`(\d{1,2})\s*\+?${RANGE_TOP}\s*\+?\s*jahre?n?\s+(?:[\wäöüß-]+\s+){0,3}?(?:berufserfahrung|erfahrung)`, 'gi'),
  new RegExp(String.raw`(?:da\s+)?(\d{1,2})\s*\+?${RANGE_TOP}\s*anni\s+(?:di\s+)?(?:[\wàèéìòù-]+\s+){0,3}?esperienza`, 'gi'),
  new RegExp(String.raw`(\d{1,2})\s*\+?${RANGE_TOP}\s*ans\s+d['’]exp[ée]rience`, 'gi'),
  new RegExp(String.raw`(\d{1,2})\s*\+?${RANGE_TOP}\s*jaar\s+(?:[\w-]+\s+){0,3}?(?:werk)?ervaring`, 'gi'),
]

/**
 * The years of experience a posting asks for: the first "5+ years of experience" (also in German,
 * Italian, French and Dutch). A company bragging ("our 25 years of experience") does not count.
 * @param {string | null | undefined} text
 * @returns {number | null}
 */
export function yearsRequiredOf(text) {
  const s = String(text ?? '');
  /** @type {{ n: number, at: number } | null} */
  let best = null;
  for (const re of YEARS_PATTERNS) {
    for (const m of s.matchAll(re)) {
      const n = Number(m[1]);
      const at = m.index ?? 0;
      if (!(n >= 1 && n <= 15)) continue;
      // "Our team has 10 years of experience": the company, not the job. Only when the sentence is about
      // the company, not about you ("We're looking for someone with 5+ years…" counts).
      const sentence = s.slice(Math.max(0, at - 80), at).split(/[.:!?\n]/).pop() ?? '';
      const aboutUs = /\b(?:we|we['’]ve|our|company|firm)\b/i.test(sentence);
      const aboutYou = /\b(?:you|your|you['’]ll|you['’]ve|candidates?|someone|somebody|applicants?|looking for|seeking|need|require[sd]?|expect|ideally|must|should|bring)\b/i.test(sentence);
      if (aboutUs && !(aboutYou && !/\b(?:we|our team|our company)\s+(?:has|have|bring|brings)\b/i.test(sentence))) continue;
      if (!best || at < best.at) best = { n, at };
      break;
    }
  }
  return best ? best.n : null;
}

const CURRENCY_CODES = 'USD|EUR|GBP|CHF|CAD|AUD|NZD|SEK|NOK|DKK|PLN|CZK|HUF|JPY|INR|SGD|HKD|ILS|AED|BRL|MXN|ZAR';
const SYMBOLS = /** @type {Record<string, string>} */ ({ $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₹': 'INR' });
const NUM = String.raw`\d{1,3}(?:[.,'’\u00a0\u202f ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
// A number not glued to a word or another number, unless a currency comes before it ("Range$139,200").
// Spaces only, never a line break: the next line ("- 25 days holiday") is not the top of a range.
const AMOUNT = String.raw`(?:(?<c1>${CURRENCY_CODES}|[$€£¥₹])[^\S\n]?|(?<![\w.,]))(?<n1>${NUM})[^\S\n]?(?<k1>[kK]\b|thousand\b|[Tt]sd\.?)?[^\S\n]?(?<c2>${CURRENCY_CODES}\b|[€£$])?`;
const AMOUNT2 = AMOUNT.replace(/<(c|n|k)1>/g, (_, g) => `<${g}3>`).replace('<c2>', '<c4>');
/** LinkedIn's "$120,000.00/yr - $150,000.00/yr": a period right on the first amount. */
const PERIOD_SUFFIX = String.raw`(?<p1>[^\S\n]*\/[^\S\n]*(?:yr|year|hr|hour|mo|month|annum|day))?`;
/** Dashes, or a word between spaces ("to", "and", "bis zu", "e"). */
const RANGE_SEP = String.raw`(?:[^\S\n]*[-–—]\s*|[^\S\n]*(?<=\s)(?:to|and|und|bis(?:[^\S\n]+zu)?|fino a|a|e|y)\s+)`;
// A line may break after the separator ("$120,000 to\n$150,000"), never before it ("£45,000\n- 25 days").
const SALARY_RE = new RegExp(String.raw`${AMOUNT}${PERIOD_SUFFIX}(?:${RANGE_SEP}${AMOUNT2})?`, 'gd');
/** Retirement plans, not amounts: "401k", "401(k)", "403b". */
const PLANS = /\b40[13]\s?\(?[kKbB]\)?(?![\w])/g;
const QUALIFIER = String.raw`(?:(?:gross|net|brutto|netto|lord[oi]|before tax|OTE|base)\s*)?`;
/** "/year", "per annum", "a month", "brutto/Jahr", "al mese": a period after a word that says so. */
const PERIOD_PREFIXED = new RegExp(
  String.raw`^\s*${QUALIFIER}(?:\/\s*|per\s+|a\s+|an\s+|each\s+|pro\s+|im\s+|all['’]\s*|al\s+|par\s+)(year|yr|annum|month|mo|hour|hr|day|jahr|monat|stunde|anno|mese|ora|an|mois|heure)\b`,
  'i',
);
/** "annually", "monthly", "p.a.": a period word on its own. */
const PERIOD_BARE = new RegExp(String.raw`^\s*${QUALIFIER}(annually|annual|yearly|monthly|hourly|daily|p\.?\s?a\.?)(?=\W|$)`, 'i');
const PERIOD_WORDS = /** @type {Record<string, Salary['period']>} */ ({
  year: 'year', yr: 'year', annum: 'year', annually: 'year', annual: 'year', yearly: 'year', jahr: 'year', anno: 'year', an: 'year',
  month: 'month', mo: 'month', monthly: 'month', monat: 'month', mese: 'month', mois: 'month',
  hour: 'hour', hr: 'hour', hourly: 'hour', stunde: 'hour', ora: 'hour', heure: 'hour',
  day: 'day', daily: 'day',
});
const PAY_WORDS = /\b(?:salary|salaries|compensation|pay|paid|base|OTE|wage|gehalt|vergütung|jahresgehalt|stipendio|retribuzione|RAL|salaire|rémunération|salario|range|package|earn)\b/i;
const NOT_PAY = /\b(?:budget|stipend|allowance|bonus|equipment|learning|wellness|gym|raised|funding|valuation|revenue|series [a-f]|investors?|grant|reimburse\w*|per diem|tuition|membership)\b/i;
/** Words right after an amount that make it a perk: "$1,500 annual learning stipend", "€1,000 yearly budget". */
const PERK_AFTER = /^[^\n.;]{0,40}?\b(?:budget|stipend|allowance|learning|wellness|gym|tuition|reimburse\w*|membership|development|education|conference|training|commut\w*|home[- ]office|towards|per diem|equipment|vouchers?|credits?)\b/i;
/** "up to £65,000", "bis zu 70.000 €": only a top. "from £45,000", "ab 55.000 €": only a bottom. */
const ONLY_TOP = /\b(?:up to|bis zu|fino a|max(?:imum)?|maximal|höchstens)[^\S\n]*$/i;
const ONLY_BOTTOM = /\b(?:from|starting (?:at|from)|ab|a partire da|minimum|min\.?|at least|mindestens)[^\S\n]*$/i;

/** "139,200" → 139200, "60.000" → 60000, "4,982.50" → 4982.5, "120'000" → 120000. */
function parseAmount(/** @type {string} */ raw, /** @type {string | undefined} */ k) {
  const s = raw.replace(/[\u00a0\u202f ’']/g, ',');
  const dec = /[.,](\d{1,2})$/.exec(s);
  let n;
  if (dec && !/[.,]\d{3}$/.test(s)) n = Number(s.slice(0, -dec[0].length).replace(/[.,]/g, '') + '.' + dec[1]);
  else n = Number(s.replace(/[.,]/g, ''));
  if (!Number.isFinite(n)) return null;
  return k ? n * 1000 : n;
}

/**
 * The pay a posting states: "$139,200 - $235,200 USD", "€60.000–80.000 brutto/Jahr", "£45k per annum",
 * "195,000 USD – 377,000 USD". The words are kept as written; amounts, currency and period are filled
 * in only when they are plain. Funding rounds, budgets and bonuses are not pay.
 * `field`: the text is a pay field on its own ("€55,000"), so no word around it has to say it is pay,
 * and the whole text is kept as written.
 * @param {string | null | undefined} text
 * @param {{ field?: boolean }} [opts]
 * @returns {Salary | null}
 */
export function salaryOf(text, { field = false } = {}) {
  const s = String(text ?? '');
  // Matched on a copy with the retirement plans blanked out (same length, so positions hold).
  const scan = s.replace(PLANS, (m) => ' '.repeat(m.length));
  const re = new RegExp(SALARY_RE.source, SALARY_RE.flags);
  /** A single amount with nothing but a period word ("€3,000 per month"): used only if nothing says "salary". */
  /** @type {Salary | null} */
  let weak = null;
  /** @type {RegExpExecArray | null} */
  let m;
  while ((m = re.exec(scan))) {
    const g = /** @type {Record<string, string | undefined>} */ (m.groups);
    const ix = /** @type {Record<string, [number, number] | undefined>} */ (m.indices?.groups ?? {});
    let at = m.index;
    let end = at + m[0].length;
    let range = g.n3 !== undefined;
    let lo = parseAmount(/** @type {string} */ (g.n1), g.k1);
    let hi = range ? parseAmount(/** @type {string} */ (g.n3), g.k3) : lo;
    if (lo === null || hi === null || lo <= 0) continue;
    // "45-60k", "30-35.000 €": a bare bottom takes the top's thousands, when that makes a range like
    // most ("Grade 7 - £55,000" is a grade, then pay).
    if (range && lo < 1000 && hi >= 1000 && lo * 1000 <= hi && lo * 1000 * 3 >= hi) lo *= 1000;
    let curRaw = g.c1 ?? g.c2 ?? g.c3 ?? g.c4;
    // Not a range when the second number is smaller ("£45k a 12 month contract", "$150k – 20% bonus")
    // or far bigger ("Grade 7 - £55,000"): the first amount stands alone, or the second starts afresh.
    if (range && (hi < lo || lo * 20 < hi)) {
      const firstHasCurrency = !!(g.c1 ?? g.c2);
      if (!firstHasCurrency || lo < 1000) {
        re.lastIndex = (ix.c3 ?? ix.n3 ?? [end])[0];
        continue;
      }
      range = false;
      hi = lo;
      end = Math.max(...['n1', 'k1', 'c2', 'p1'].map((k) => ix[k]?.[1] ?? 0));
      curRaw = g.c1 ?? g.c2;
    }
    if (!curRaw) continue;
    const after = s.slice(end, end + 60);
    if (/^\s*(?:m|mm|mn|million|bn|billion|b|millionen|milioni)\b/i.test(after)) continue;
    const before = s.slice(Math.max(0, at - 90), at);
    const suffix = g.p1?.replace(/[\s/]/g, '').toLowerCase();
    const periodMatch = PERIOD_PREFIXED.exec(after) ?? PERIOD_BARE.exec(after);
    const word = suffix ?? periodMatch?.[1]?.toLowerCase().replace(/\s/g, '') ?? '';
    let period = suffix || periodMatch ? (/^p\.?a\.?$/.test(word) ? 'year' : PERIOD_WORDS[word] ?? null) : null;
    if (!period && /\b(?:annual|yearly|per year|jahres)\w*\s*(?:base\s*)?(?:salary|pay|gehalt|compensation)?\s*[:\w ]{0,20}$/i.test(before)) period = 'year';
    if (!period && /\bmonthly\b|\bmonatlich\b|\bmensile\b/i.test(before.slice(-40))) period = 'month';
    const small = Math.max(lo, hi) < 1000;
    if (small && period !== 'hour' && period !== 'day') continue;
    const context = before.slice(-80);
    const paid = PAY_WORDS.test(context);
    if (!field) {
      // A perk, by the words before ("learning budget of €1,000") or right after ("$1,500 annual stipend").
      if (!range && NOT_PAY.test(context.slice(-50))) continue;
      if (PERK_AFTER.test(s.slice(end, end + 80))) continue;
      if (!range && !paid && !periodMatch && !suffix) continue;
      if (range && !paid && !periodMatch && !suffix && hi < 10000) continue;
    }
    const currency = /^[A-Z]{3}$/.test(curRaw) ? curRaw : SYMBOLS[curRaw] ?? null;
    /** @type {number | null} */
    let min = Math.min(lo, hi);
    /** @type {number | null} */
    let max = Math.max(lo, hi);
    if (!period && min >= 15000) period = 'year';
    // "up to £65,000": a top with no bottom; "from £45,000": a bottom with no top. The words stay in the text.
    if (!range) {
      const top = ONLY_TOP.exec(before);
      const bottom = top ? null : ONLY_BOTTOM.exec(before);
      if (top) [min, at] = [null, at - top[0].length];
      else if (bottom) [max, at] = [null, at - bottom[0].length];
    }
    // As written, with the period words after it ("€4,982 net per month").
    const shown = field ? s : s.slice(at, end + (periodMatch ? periodMatch[0].length : 0));
    const found = { text: shown.replace(/\s+/g, ' ').trim().slice(0, 120), min, max, currency, period };
    if (field || range || paid) return found;
    // Only a period word says it is pay: a year's pay under 10,000 is a perk, not a salary.
    if (!weak && !(period === 'year' && (max ?? min ?? 0) < 10000)) weak = found;
  }
  return weak;
}

const MONTHS = /** @type {Record<string, number>} */ ({});
for (const [i, words] of [
  'january jan januar gennaio janvier', 'february feb februar febbraio février fevrier', 'march mar märz maerz marzo mars', 'april apr aprile avril',
  'may mai maggio', 'june jun juni giugno juin', 'july jul juli luglio juillet', 'august aug agosto août aout',
  'september sep sept settembre septembre', 'october oct oktober ottobre octobre', 'november nov novembre', 'december dec dezember dicembre décembre decembre',
].entries())
  for (const w of words.split(' ')) MONTHS[w] = i + 1;
const MONTH = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const DEADLINE =
  /\b(?:closing date|closes(?: on)?|application deadline|deadline(?: for applications)?|apply (?:by|before|until)|applications? (?:close|closes|closing|are open until|(?:will be )?accepted until)|bewerbungsfrist|bewerbungsschluss|bewerbungen bis|scadenza|entro il|date limite|valid until)\b/gi;

/** The dates a deadline can be written as, each giving [day, month, year?]. */
const DATE_FORMS = /** @type {Array<[RegExp, (x: RegExpExecArray) => [number, number, string | undefined] | null]>} */ ([
  [/\b(\d{4})-(\d{2})-(\d{2})\b/, (x) => [+x[3], +x[2], x[1]]],
  [new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\.?\s+(?:of\s+)?(${MONTH})\b\.?,?(?:\s+(\d{4}))?`, 'i'), (x) => [+x[1], MONTHS[x[2].toLowerCase()], x[3]]],
  [new RegExp(String.raw`\b(${MONTH})\b\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b,?(?:\s+(\d{4}))?`, 'i'), (x) => [+x[2], MONTHS[x[1].toLowerCase()], x[3]]],
  [/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/, (x) => [+x[1], +x[2], x[3]]],
  // 05/11/2026 is 5 November or May 11: read only when one side cannot be a month.
  [/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/, (x) => (+x[1] > 12 && +x[2] <= 12 ? [+x[1], +x[2], x[3]] : +x[2] > 12 && +x[1] <= 12 ? [+x[2], +x[1], x[3]] : null)],
]);

/** @param {number} y @param {number} m @param {number} d */
function ymd(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isDateString(s) ? s : null;
}

/**
 * The date applications close, when the posting names one just after a deadline word: "Closing date
 * for applications: 30 November 2026", "Apply by Nov 30", "Bewerbungsfrist: 30.11.2026". A date with no
 * year is the next one to come. Only from today to a year ahead.
 * @param {string | null | undefined} text
 * @param {string} today 'YYYY-MM-DD'
 * @returns {string | null}
 */
export function closingDateOf(text, today) {
  const s = String(text ?? '');
  const year = Number(today.slice(0, 4));
  for (const m of s.matchAll(DEADLINE)) {
    const from = (m.index ?? 0) + m[0].length;
    // The rest of the sentence, up to 60 characters.
    const tail = s.slice(from, from + 60).split(/\n|(?<!\b[A-Za-z]{1,4})\.\s/)[0];
    /** @type {{ at: number, date: string } | null} */
    let first = null;
    for (const [re, parts] of DATE_FORMS) {
      const x = re.exec(tail);
      const p = x ? parts(x) : null;
      if (!x || !p) continue;
      const [day, month, y] = p;
      const date = y ? ymd(+y, month, day) : nextOn(day, month);
      if (date && (!first || x.index < first.at)) first = { at: x.index, date };
    }
    if (first && inWindow(first.date, today)) return first.date;
  }
  return null;

  /** @param {number} day @param {number} month */
  function nextOn(day, month) {
    const thisYear = ymd(year, month, day);
    return thisYear && thisYear >= today ? thisYear : ymd(year + 1, month, day);
  }
}

const NO_SPONSOR = [
  /\b(?:unable|not able|cannot|can['’]?t|can not|do not|don['’]t|does not|doesn['’]t|won['’]t|will not|are not able|is not able|not in a position|aren['’]t able|isn['’]t able)\s+(?:(?:currently|presently|at this time|at the moment|be able|able)[\s,]+)*(?:to\s+)?(?:offer|provide|support|consider)?\s*(?:any\s+)?(?:visa|work permit|immigration)?\s*sponsor(?:ship|ing)?\b/i,
  /\bno (?:visa |work permit )?sponsorship\b|\bsponsorship (?:is )?not (?:available|provided|offered|possible)\b/i,
  /\bwithout (?:the need for |requiring )?(?:visa |current or future )?sponsorship\b|\bnot (?:eligible|able) (?:for|to receive) (?:visa )?sponsorship\b/i,
  // A form's or an FAQ's answer: "Visa sponsorship available: No".
  /\bsponsorship(?: is)? (?:available|offered|provided)\s*[:?–-]\s*(?:no|not|none|unfortunately)\b/i,
];
/** What can be sponsored for the job to count: a visa or a permit, not a train ticket or a course. */
const VISA_THING = String.raw`(?:[\w'’-]+\s+){0,3}?(?:visas?|work permits?|work authori[sz]ations?|immigration|blue cards?|green cards?|h-?1b)\b`;
const SPONSOR = [
  // "Visa sponsorship is available"; a bare "Sponsorship available" only opening a sentence, and not "for" a course.
  /\b(?:visa|immigration|work permit)\s+sponsorship (?:is |may be )?(?:available|provided|offered|possible)\b|^\s*(?:[-*]\s+)?sponsorship (?:is )?available\b(?!\s+for\s+(?!visas?|work|immigration))/i,
  // "We can sponsor an H-1B visa", "we will fully sponsor your work permit", "We sponsor green cards".
  new RegExp(String.raw`\bwe(?:['’]re|['’]ll| are| will| can| do| may)?\s+(?:(?:able|happy|willing|glad|also|fully|happily|usually|generally|still|potentially)\s+)*(?:to\s+)?(?:can\s+)?(?:also\s+)?sponsor\s+${VISA_THING}`, 'i'),
  /\b(?:offer|provide|including|with)\s+(?:full\s+)?(?:visa|relocation and visa|visa and relocation)\s+(?:sponsorship|support)\b/i,
];

const NEGATION = /\b(?:not|no|never|unable|cannot|unfortunately)\b|n['’]t\b/i;

/**
 * What the posting says about sponsoring a work visa: 'offered', 'not_offered', or null when it says
 * nothing (or both). Read sentence by sentence: "We do not offer visa sponsorship" is one "no", not a
 * "no" and a "yes"; a question ("Is visa sponsorship available?") says neither.
 * @param {string | null | undefined} text
 * @returns {'offered' | 'not_offered' | null}
 */
export function sponsorshipOf(text) {
  let no = false;
  let yes = false;
  for (const sentence of String(text ?? '').split(/(?<=[.!?])\s+|\n+/)) {
    if (NO_SPONSOR.some((re) => re.test(sentence))) {
      no = true;
      continue;
    }
    if (/\?\s*$/.test(sentence)) continue;
    const hit = SPONSOR.map((re) => re.exec(sentence)).find(Boolean);
    if (!hit) continue;
    // "We do not currently offer visa sponsorship": a negation before the offer turns it round.
    if (NEGATION.test(sentence.slice(0, hit.index))) no = true;
    else yes = true;
  }
  if (no && !yes) return 'not_offered';
  if (yes && !no) return 'offered';
  return null;
}

/**
 * Whether you need a visa for a job in that country, from your own applications there: the same
 * answer on every one that records it. null when there are none or they disagree.
 * @param {ReadonlyArray<{ country_code?: string | null, visa_needed?: boolean | null }>} apps
 * @param {string | null | undefined} countryCode
 * @returns {{ needed: boolean, count: number } | null}
 */
export function visaFromHistory(apps, countryCode) {
  if (!countryCode) return null;
  const known = (apps ?? []).filter((a) => a.country_code === countryCode && typeof a.visa_needed === 'boolean');
  if (!known.length) return null;
  const yes = known.filter((a) => a.visa_needed).length;
  if (yes && yes < known.length) return null;
  return { needed: yes > 0, count: known.length };
}

// ---------------------------------------------------------------------------
// The whole posting
// ---------------------------------------------------------------------------

/**
 * @typedef {object} PostingFields
 * @property {WorkMode | null} workMode
 * @property {Seniority | null} seniority
 * @property {number | null} yearsRequired
 * @property {Salary | null} salary
 * @property {string | null} closesOn
 * @property {'offered' | 'not_offered' | null} sponsorship
 */

/**
 * What the words of a job description say, for Paste (no page around it): the level, years, pay,
 * closing date, way of working and visa sponsorship.
 * @param {string | null | undefined} text
 * @param {{ role?: string, location?: string, today: string }} p
 * @returns {PostingFields}
 */
export function fieldsFromText(text, { role = '', location = '', today }) {
  const t = String(text ?? '');
  const yearsRequired = yearsRequiredOf(t);
  return {
    workMode: workModeOf({ title: role, place: location, text: t }),
    seniority: seniorityOf({ title: role, years: yearsRequired }),
    yearsRequired,
    salary: salaryOf(t),
    closesOn: closingDateOf(t, today),
    sponsorship: sponsorshipOf(t),
  };
}

/**
 * @typedef {object} PageParts
 * @property {string} url             the link as given
 * @property {unknown[]} [blocks]     parsed JSON-LD blocks
 * @property {{ title?: string, ogTitle?: string, ogSiteName?: string, ogDescription?: string }} [meta]
 * @property {string} [heading]       the page's first heading (Tavily's copy has no <title>)
 * @property {string} [text]          the posting's words, as plain text
 * @property {string} today
 */

/**
 * @typedef {PostingFields & { company: string, role: string, location: string, countryCode: string | null, description: string | null }} Posting
 */

/**
 * Everything a job page says, from its parts: the structured JobPosting first, then the title and
 * its meta tags, then the words. `description` is the JobPosting's own HTML, when it has one.
 * @param {PageParts} page
 * @returns {Posting}
 */
export function readPosting({ url, blocks = [], meta = {}, heading = '', text = '', today }) {
  const ld = jobPostingsIn(blocks)[0] ?? null;
  const board = employerFromJobBoard(url)?.name ?? null;

  const ldOrg = ld ? nameOf(ld.hiringOrganization) : '';
  let company = ldOrg ? reconcileCompany(ldOrg, board) : '';
  if (!company) {
    // A title that says who is hiring ("Job Application for X at Y", "X @ Y") beats the link's spelling
    // ("GitLab", not "Gitlab"), as long as it is the same employer; then the link, then the site's name.
    const said = [meta.title, meta.ogTitle].map((t) => statedSplit(str(t))?.company).find(Boolean) ?? '';
    const squash = (/** @type {string} */ s) => s.replace(/\s+/g, '');
    company = (said && (!board || sameName(squash(said), squash(board))) ? said : '') || board || said || str(meta.ogSiteName).replace(CAREERS_WORDS, '');
  }
  // With the employer known, a title is not split as "Role - Company" ("Team Lead - Regional UKI" stays whole).
  const titled = splitTitle(meta.ogTitle || meta.title, company || null);
  const fromPageTitle = meta.title && meta.title !== meta.ogTitle ? splitTitle(meta.title, company || null) : titled;
  if (!company) company = fromPageTitle.company || titled.company || '';
  const ldTitle = ld ? str(ld.title) : '';
  let role = ldTitle || titled.role || fromPageTitle.role || splitTitle(heading, company || null).role || '';
  // A title that is only the company's name ("Acme", "Acme Careers") is a jobs list, not a role.
  if (sameName(role.replace(CAREERS_WORDS, ''), company)) role = '';

  /** @type {Array<{ text: string, country: string | null }>} */
  const places = ld ? list(ld.jobLocation).map(placeOf).filter((p) => !!p) : [];
  const required = ld ? list(ld.applicantLocationRequirements).map(nameOf).filter(Boolean) : [];
  // Greenhouse puts the job's location field in og:description, as the company wrote it ("Leipzig",
  // "London, United Kingdom; Dublin, Ireland"): trusted there when it is not a sentence. Elsewhere a list
  // counts as places when one of them is a known place and none reads as a sentence.
  const ogParts = str(meta.ogDescription).split(/\s*;\s*/).filter(Boolean);
  const greenhouse = /(^|\.)greenhouse\.io$/i.test(hostOf(url));
  const placeLike = ogParts.length > 0 && ogParts.every((p) => p.length <= 120 && !readsAsSentence(p));
  const ogPlaces = placeLike && (greenhouse || ogParts.some(looksLikePlace)) ? ogParts : [];
  const ogPlace = ogPlaces.join('\n');
  const placeList = places.length ? places.map((p) => p.text) : required.length ? required : ogPlaces.length ? ogPlaces : [titled.place || fromPageTitle.place].filter(Boolean);
  const location = joinPlaces(placeList);
  // The first place named is the one the visa question is about.
  const countryCode = places.find((p) => p.country)?.country ?? countryCodeOf(placeList[0] ?? '');

  const remote = !!ld && list(ld.jobLocationType).some((t) => /telecommute/i.test(str(t)));
  const internship = !!ld && list(ld.employmentType).some((t) => /intern/i.test(str(t)));
  const words = `${text}`;
  const yearsLd = ld ? monthsToYears(ld.experienceRequirements) : null;
  const yearsRequired = yearsRequiredOf(words) ?? yearsLd;

  return {
    company: company.slice(0, 120),
    role: role.slice(0, 200),
    location: location.slice(0, 200),
    countryCode,
    workMode: workModeOf({ title: role, place: [location, ogPlace, titled.place].join('\n'), text: words, remote }),
    seniority: seniorityOf({ title: role, years: yearsRequired, internship }),
    yearsRequired,
    salary: (ld ? salaryOfLd(ld.baseSalary) ?? salaryOfLd(ld.estimatedSalary) : null) ?? salaryOf(words),
    closesOn: (ld ? closingOfLd(ld.validThrough, today) : null) ?? closingDateOf(words, today),
    sponsorship: sponsorshipOf(words),
    description: ld && typeof ld.description === 'string' ? ld.description : null,
  };
}

/** experienceRequirements: { monthsOfExperience: 60 } → 5. */
function monthsToYears(/** @type {unknown} */ v) {
  const o = /** @type {{ monthsOfExperience?: unknown }} */ (Array.isArray(v) ? v[0] : v);
  const months = o && typeof o === 'object' ? Number(o.monthsOfExperience) : NaN;
  return Number.isFinite(months) && months >= 12 && months <= 240 ? Math.round(months / 12) : null;
}
