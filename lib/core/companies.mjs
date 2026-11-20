// What the Companies page draws and filters by: each company's record (how its applications went,
// as numbers and one standing), the filter rail's rules and counts, the two sort orders, tag
// suggestions read from the About industry, and where "Next" goes when the list changes under it.
// Pure; the status rules underneath are derive.mjs's (sent, responded, interviewed, offered,
// statusGroupOf), so a company's standing and the Applications list cannot disagree.

import { maxDate, minDate } from './dates.mjs';
import { statusGroupOf } from './derive.mjs';

/** @typedef {import('./derive.mjs').Derived} Derived */
/** @typedef {'offer'|'interviews'|'result'|'waiting'|'not_sent'|'closed'|'none'} CompanyStanding */
/** @typedef {'logo'|'careers'} CompanyGap */

/**
 * The standings in the rail's order, best first. An offer gets its own line ahead of Interviews
 * because it is the one outcome worth finding at a glance. `phase` is the phase whose colour marks
 * the standing (the same pairs as Home's status tiles). 'none' (a company with no applications) is
 * not listed: it only exists in the All companies scope, where the Standing filter is off.
 * @type {ReadonlyArray<{ id: Exclude<CompanyStanding, 'none'>, label: string, phase: string }>}
 */
export const COMPANY_STANDINGS = Object.freeze([
  { id: 'offer', label: 'Offer', phase: 'offer' },
  { id: 'interviews', label: 'Interviews', phase: 'interviewing' },
  { id: 'result', label: 'Awaiting result', phase: 'interviewing' },
  { id: 'waiting', label: 'Awaiting reply', phase: 'applied' },
  { id: 'not_sent', label: 'Not sent', phase: 'draft' },
  { id: 'closed', label: 'Closed', phase: 'no_reply' },
]);

/** @type {readonly CompanyStanding[]} */
const STANDING_ORDER = Object.freeze(['offer', 'interviews', 'result', 'waiting', 'not_sent', 'closed', 'none']);

/**
 * Where a standing sorts: 0 for an offer, up to 6 for a company with no applications. Unknown
 * values sort last, so a stale URL param cannot jump the queue.
 * @param {string} standing
 * @returns {number}
 */
export function standingRank(standing) {
  const i = STANDING_ORDER.indexOf(/** @type {CompanyStanding} */ (standing));
  return i === -1 ? STANDING_ORDER.length : i;
}

/**
 * One application's standing: 'offer' for an offer, otherwise its status group (an interview done
 * with nothing booked after it is 'result'). Orders a company's application dots.
 * @param {Pick<Derived, 'phase' | 'awaitingResult'>} d
 * @returns {Exclude<CompanyStanding, 'none'>}
 */
export function standingOf(d) {
  if (d.phase === 'offer') return 'offer';
  const g = statusGroupOf(d);
  // statusGroupOf never says 'older' (that is listGroupOf, with the campaign window); be safe anyway.
  return g === 'older' ? 'closed' : g;
}

/**
 * The latest day anything happened on an application: an event, the send, or the CV.
 * @param {Pick<Derived, 'lastEventOn' | 'appliedOn' | 'cvBuiltOn'>} d
 * @returns {string | null}
 */
function lastOnOf(d) {
  return maxDate(d.lastEventOn, d.appliedOn, d.cvBuiltOn);
}

/**
 * @typedef {object} CompanyRecord
 * @property {number} total        applications at this company
 * @property {number} sent         sent (not a draft, not skipped)
 * @property {number} replied      they answered: a reply, an interview, an offer or a rejection
 * @property {number} interviewed  reached an interview
 * @property {number} offers       ended in an offer (the phase, or an offer event)
 * @property {CompanyStanding} standing the best standing of its applications; 'none' without any
 * @property {string | null} lastOn the latest event, send or CV day across its applications
 * @property {string | null} nextInterviewOn the soonest interview ahead, for the row's date leaf
 * @property {{ id: number, phase: string } | null} lead the application that sets the standing
 *           (ties: the most recently active, then the newest), for the row's status pill
 */

/**
 * How a company's applications went, as the panel's four tiles and the row's one standing.
 * @param {ReadonlyArray<Pick<Derived, 'id' | 'phase' | 'awaitingResult' | 'sent' | 'responded' | 'interviewed' | 'offered' | 'lastEventOn' | 'appliedOn' | 'cvBuiltOn' | 'nextInterviewOn'>> | null | undefined} derived
 * @returns {CompanyRecord}
 */
export function companyRecord(derived) {
  const list = derived ?? [];
  let sent = 0, replied = 0, interviewed = 0, offers = 0;
  /** @type {string | null} */
  let lastOn = null;
  /** @type {string | null} */
  let nextInterviewOn = null;
  /** @type {{ d: (typeof list)[number], rank: number, on: string } | null} */
  let best = null;
  for (const d of list) {
    if (d.sent) sent += 1;
    if (d.responded) replied += 1;
    if (d.interviewed) interviewed += 1;
    if (d.offered) offers += 1;
    const on = lastOnOf(d);
    lastOn = maxDate(lastOn, on);
    nextInterviewOn = minDate(nextInterviewOn, d.nextInterviewOn);
    const rank = standingRank(standingOf(d));
    const key = on ?? '';
    if (!best || rank < best.rank || (rank === best.rank && (key > best.on || (key === best.on && Number(d.id) > Number(best.d.id))))) {
      best = { d, rank, on: key };
    }
  }
  return {
    total: list.length,
    sent,
    replied,
    interviewed,
    offers,
    standing: best ? standingOf(best.d) : 'none',
    lastOn,
    nextInterviewOn,
    lead: best ? { id: Number(best.d.id), phase: best.d.phase } : null,
  };
}

/**
 * A company as the page filters and sorts it. The page builds one per company from its row, its
 * tags, its About industry and the record of its applications.
 * @typedef {object} CompanyRowModel
 * @property {string} id
 * @property {string} name
 * @property {ReadonlyArray<{ id: string, name: string }>} tags
 * @property {boolean} hasLogo
 * @property {boolean} hasCareers   a careers or website link is set
 * @property {string | null} industry company_info.industry as written (industryKey reads it)
 * @property {CompanyRecord} record
 */

/**
 * The filters of the rail and the search box. Every field may be left out (no filter).
 * - Tags: any of `tagIds`, or no tag at all when `untagged` is on (Untagged is one more option of
 *   the same facet, so "Fintech or untagged" is a valid pick).
 * - Standing: any of `standing`.
 * - Gaps: each gap is a filter of its own, so No logo and No careers link together mean both are
 *   missing. That is what the server does in the All companies scope (one `.is(…, null)` per gap),
 *   and the two scopes must agree.
 * @typedef {object} CompanyFilters
 * @property {string} [q]
 * @property {readonly string[]} [tagIds]
 * @property {boolean} [untagged]
 * @property {readonly string[]} [standing]
 * @property {readonly CompanyGap[]} [missing]
 */

/**
 * The filters as one test per facet, so facetCounts can leave one facet out.
 * @param {CompanyFilters | null | undefined} f
 */
function compile(f) {
  const q = String(f?.q ?? '').trim().toLowerCase();
  const tagIds = new Set(f?.tagIds ?? []);
  const untagged = !!f?.untagged;
  const standing = new Set(f?.standing ?? []);
  const missing = new Set(f?.missing ?? []);
  const anyTag = tagIds.size > 0 || untagged;
  return {
    /** @param {CompanyRowModel} r */
    search: (r) => !q || String(r.name ?? '').toLowerCase().includes(q),
    /** @param {CompanyRowModel} r */
    tags: (r) => !anyTag || (untagged && (r.tags?.length ?? 0) === 0) || (r.tags ?? []).some((t) => tagIds.has(t.id)),
    /** @param {CompanyRowModel} r */
    standing: (r) => standing.size === 0 || standing.has(r.record?.standing ?? 'none'),
    /** @param {CompanyRowModel} r */
    logo: (r) => !missing.has('logo') || !r.hasLogo,
    /** @param {CompanyRowModel} r */
    careers: (r) => !missing.has('careers') || !r.hasCareers,
  };
}

/**
 * Whether a company passes the filters: any of the picks inside a facet, every facet at once. The
 * search looks at the name, ignoring case, as the server's search does.
 * @param {CompanyRowModel} row
 * @param {CompanyFilters | null | undefined} f
 * @returns {boolean}
 */
export function matchesCompany(row, f) {
  const c = compile(f);
  return c.search(row) && c.tags(row) && c.standing(row) && c.logo(row) && c.careers(row);
}

/**
 * @typedef {object} FacetCounts
 * @property {Record<string, number>} tags  by tag id; a tag no company here carries is absent (read `?? 0`)
 * @property {number} untagged
 * @property {Record<CompanyStanding, number>} standing every standing, 0 included
 * @property {number} noLogo
 * @property {number} noCareers
 * @property {number} total  the companies that pass every filter (the phone sheet's "Show 12 companies")
 */

/**
 * The number beside each option of the rail. Each facet is counted with every other filter applied
 * but not its own, so a number says what you get by adding that option: picking Fintech leaves the
 * other tags' numbers alone (they would widen the list, not narrow it) and narrows Standing and Gaps.
 * The search applies to every facet.
 * @param {ReadonlyArray<CompanyRowModel>} rows
 * @param {CompanyFilters | null | undefined} f
 * @returns {FacetCounts}
 */
export function facetCounts(rows, f) {
  const c = compile(f);
  /** @type {Record<string, number>} */
  const tags = {};
  /** @type {Record<CompanyStanding, number>} */
  const standing = { offer: 0, interviews: 0, result: 0, waiting: 0, not_sent: 0, closed: 0, none: 0 };
  let untagged = 0, noLogo = 0, noCareers = 0, total = 0;
  for (const r of rows ?? []) {
    if (!c.search(r)) continue;
    const t = c.tags(r), s = c.standing(r), l = c.logo(r), k = c.careers(r);
    if (t && s && l && k) total += 1;
    if (s && l && k) {
      const ids = new Set((r.tags ?? []).map((x) => x.id));
      if (ids.size === 0) untagged += 1;
      for (const id of ids) tags[id] = (tags[id] ?? 0) + 1;
    }
    if (t && l && k) {
      const st = /** @type {CompanyStanding} */ (r.record?.standing ?? 'none');
      if (st in standing) standing[st] += 1;
    }
    if (t && s && k && !r.hasLogo) noLogo += 1;
    if (t && s && l && !r.hasCareers) noCareers += 1;
  }
  return { tags, untagged, standing, noLogo, noCareers, total };
}

/**
 * @param {string} a
 * @param {string} b
 */
const byName = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), undefined, { sensitivity: 'base' });

/**
 * The list's two orders, as a new array. 'live': the best standing first (offers, then interviews,
 * …, closed, then companies with no applications), then the most recently active, then by name.
 * 'az': by name, ignoring case.
 * @template {Pick<CompanyRowModel, 'id' | 'name' | 'record'>} T
 * @param {ReadonlyArray<T>} rows
 * @param {'live' | 'az'} sort
 * @returns {T[]}
 */
export function sortCompanies(rows, sort) {
  const out = [...(rows ?? [])];
  out.sort((a, b) => {
    if (sort === 'live') {
      const ra = standingRank(a.record?.standing ?? 'none'), rb = standingRank(b.record?.standing ?? 'none');
      if (ra !== rb) return ra - rb;
      const la = a.record?.lastOn ?? '', lb = b.record?.lastOn ?? '';
      if (la !== lb) return la < lb ? 1 : -1;
    }
    return byName(a.name, b.name) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);
  });
  return out;
}

// Industries are written by hand or by the About auto-fill: "Financial Services; Fintech",
// "Banking & Insurance", "software / SaaS". Only the separators below split them.
const INDUSTRY_SPLIT = /[,;/&|]/;

/**
 * Capitalises each word's first letter and leaves the rest as written, so "fintech" reads
 * "Fintech" while "SaaS" and "AI" keep their capitals.
 * @param {string} s
 */
function titleCase(s) {
  return s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Each part of an industry text, cleaned and title-cased, without repeats (ignoring case).
 * @param {string | null | undefined} text
 * @returns {string[]}
 */
function industryParts(text) {
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const part of String(text ?? '').split(INDUSTRY_SPLIT)) {
    const name = titleCase(part.trim());
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

/**
 * The industry a company is grouped under: the first part before , ; / & or |, trimmed and
 * title-cased. null when there is nothing to read. It only tidies the text; it does not merge
 * near-synonyms ("Fintech" and "Financial Services" stay apart).
 * @param {string | null | undefined} text
 * @returns {string | null}
 */
export function industryKey(text) {
  for (const part of String(text ?? '').split(INDUSTRY_SPLIT)) {
    const name = titleCase(part.trim());
    if (name) return name;
  }
  return null;
}

/**
 * @typedef {object} TagSuggestion
 * @property {string} name    the existing tag's own spelling when one matches, else the industry part
 * @property {string} [tagId] set when a tag of that name already exists
 */

/**
 * At most two tags the company's About industry suggests, as dashed chips in the panel. A part
 * matching an existing tag (ignoring case) suggests that tag, so one click assigns it rather than
 * creating a twin. Once any suggested tag is on the company there is nothing to suggest: the
 * industry has been acted on.
 * @param {string | null | undefined} industry
 * @param {ReadonlyArray<{ id: string, name: string }> | null | undefined} tags every tag that exists
 * @param {Iterable<string> | null | undefined} assignedIds the company's own tag ids
 * @returns {TagSuggestion[]}
 */
export function suggestTags(industry, tags, assignedIds) {
  const byLower = new Map((tags ?? []).map((t) => [String(t.name ?? '').trim().toLowerCase(), t]));
  const assigned = new Set(assignedIds ?? []);
  /** @type {TagSuggestion[]} */
  const out = [];
  for (const part of industryParts(industry).slice(0, 2)) {
    const tag = byLower.get(part.toLowerCase());
    if (tag && assigned.has(tag.id)) return [];
    out.push(tag ? { name: tag.name, tagId: tag.id } : { name: part });
  }
  return out;
}

/**
 * @typedef {object} IndustrySuggestion
 * @property {string} name     the most common spelling of the industry
 * @property {string} [tagId]  a tag of that name, when one exists
 * @property {string[]} ids    the companies of that industry that do not carry its tag yet
 */

/**
 * The rail's Suggested list: each industry (industryKey, ignoring case) with two or more companies
 * not yet carrying its tag, most companies first. "Make tag" then creates the tag if needed and puts
 * it on exactly `ids`. A single company is left to the panel's own suggestion.
 * @param {ReadonlyArray<Pick<CompanyRowModel, 'id' | 'tags' | 'industry'>>} rows
 * @param {ReadonlyMap<string, string | null | undefined> | Readonly<Record<string, string | null | undefined>> | null | undefined} industries
 *        company id → industry text, when the page loads them apart from the rows; otherwise each row's own `industry`
 * @param {ReadonlyArray<{ id: string, name: string }> | null | undefined} tags every tag that exists
 * @returns {IndustrySuggestion[]}
 */
export function industrySuggestions(rows, industries, tags) {
  /** @param {string} id */
  const industryOf = (id) => {
    if (industries instanceof Map) return industries.get(id);
    if (industries && typeof industries === 'object') return /** @type {Record<string, string | null | undefined>} */ (industries)[id];
    return undefined;
  };
  const byLower = new Map((tags ?? []).map((t) => [String(t.name ?? '').trim().toLowerCase(), t]));
  /** @type {Map<string, { spellings: Map<string, number>, ids: string[] }>} */
  const groups = new Map();
  for (const r of rows ?? []) {
    const own = industryOf(r.id);
    const name = industryKey(own === undefined ? r.industry : own);
    if (!name) continue;
    const key = name.toLowerCase();
    const tag = byLower.get(key);
    if (tag && (r.tags ?? []).some((t) => t.id === tag.id)) continue;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { spellings: new Map(), ids: [] }));
    g.spellings.set(name, (g.spellings.get(name) ?? 0) + 1);
    g.ids.push(r.id);
  }
  /** @type {IndustrySuggestion[]} */
  const out = [];
  for (const [key, g] of groups) {
    if (g.ids.length < 2) continue;
    const tag = byLower.get(key);
    // The first spelling seen wins a tie (Map keeps insertion order).
    let name = '', most = 0;
    for (const [s, n] of g.spellings) if (n > most) { name = s; most = n; }
    out.push(tag ? { name: tag.name, tagId: tag.id, ids: g.ids } : { name, ids: g.ids });
  }
  return out.sort((a, b) => b.ids.length - a.ids.length || byName(a.name, b.name));
}

/**
 * Where "Next" goes from the open company. Usually the one after it. When the open company has
 * dropped out of the list (tagged while Untagged is on, say), the one now at its old place is next,
 * which is the one that came after it: pass the list as it stood when the company was opened
 * (`before`) so its old place is known. Without it, the first of the list. null at the end.
 * @template T
 * @param {ReadonlyArray<T>} ids
 * @param {T} currentId
 * @param {ReadonlyArray<T> | null} [before]
 * @returns {T | null}
 */
export function nextAfter(ids, currentId, before) {
  const list = ids ?? [];
  const i = list.indexOf(currentId);
  if (i !== -1) return i + 1 < list.length ? list[i + 1] : null;
  const old = before ? before.indexOf(currentId) : -1;
  if (old === -1) return list.length ? list[0] : null;
  // The first of the ones that came after it and are still here; failing that, whatever now
  // stands at its old place (the list may have been re-sorted, not only shortened).
  for (const id of /** @type {ReadonlyArray<T>} */ (before).slice(old + 1)) if (list.includes(id)) return id;
  return old < list.length ? list[old] : null;
}

/**
 * "Previous" from the open company, the mirror of nextAfter: the one before it, or, when it has
 * dropped out, the nearest one before its old place that is still here. null at the start, or
 * when the old place is not known.
 * @template T
 * @param {ReadonlyArray<T>} ids
 * @param {T} currentId
 * @param {ReadonlyArray<T> | null} [before]
 * @returns {T | null}
 */
export function prevBefore(ids, currentId, before) {
  const list = ids ?? [];
  const i = list.indexOf(currentId);
  if (i !== -1) return i > 0 ? list[i - 1] : null;
  const old = before ? before.indexOf(currentId) : -1;
  if (old === -1) return null;
  for (const id of /** @type {ReadonlyArray<T>} */ (before).slice(0, old).reverse()) if (list.includes(id)) return id;
  return null;
}
