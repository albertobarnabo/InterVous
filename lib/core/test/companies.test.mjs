// node --test: companies.mjs, what the Companies page draws and filters by. Made-up companies only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COMPANY_STANDINGS,
  buildContext,
  companyRecord,
  facetCounts,
  industryKey,
  industrySuggestions,
  matchesCompany,
  nextAfter,
  prevBefore,
  sortCompanies,
  standingOf,
  suggestTags,
} from '../index.mjs';

const TODAY = '2026-11-20';
let id = 0;
let ev = 0;

/** Derived applications from made-up rows: [phase, appliedOn, extra, events]. */
function derive(specs) {
  const apps = [];
  const events = [];
  for (const [phase, appliedOn, extra = {}, evs = []] of specs) {
    id += 1;
    apps.push({ id, slug: `app-${id}`, company_name: 'Acme', role: 'Engineer', phase, applied_on: appliedOn, ...extra });
    if (appliedOn) events.push({ id: (ev += 1), job_id: id, kind: 'applied', occurred_on: appliedOn, direction: 'out' });
    for (const e of evs) events.push({ id: (ev += 1), job_id: id, direction: 'in', ...e });
  }
  return buildContext({ apps, events, settings: { campaign_start: '2026-01-01' }, today: TODAY }).all;
}

// ── companyRecord ────────────────────────────────────────────────────────────

test('companyRecord: no applications is standing none, with nothing counted', () => {
  assert.deepEqual(companyRecord([]), {
    total: 0, sent: 0, replied: 0, interviewed: 0, offers: 0, standing: 'none', lastOn: null, nextInterviewOn: null, lead: null,
  });
  assert.equal(companyRecord(null).standing, 'none');
});

test('companyRecord: an offer beats interviews, and leads the row', () => {
  const ds = derive([
    ['interviewing', '2026-10-01', {}, [{ kind: 'interview_scheduled', occurred_on: '2026-11-25', title: 'HR interview' }]],
    ['offer', '2026-09-01', {}, [{ kind: 'offer', occurred_on: '2026-11-02' }]],
    ['applied', '2026-11-10'],
  ]);
  const r = companyRecord(ds);
  assert.equal(r.standing, 'offer');
  assert.deepEqual(r.lead, { id: ds[1].id, phase: 'offer' });
  assert.equal(r.total, 3);
  assert.equal(r.sent, 3);
  assert.equal(r.interviewed, 2, 'the interviewing one and the offer');
  assert.equal(r.offers, 1);
  assert.equal(r.nextInterviewOn, '2026-11-25');
});

test('companyRecord: an interview done with nothing booked after it is awaiting a result, ahead of waiting', () => {
  const ds = derive([
    ['interviewing', '2026-10-01', {}, [{ kind: 'interview_scheduled', occurred_on: '2026-11-12', title: 'Technical interview' }]],
    ['applied', '2026-11-15'],
  ]);
  assert.equal(ds[0].awaitingResult, true);
  const r = companyRecord(ds);
  assert.equal(r.standing, 'result');
  assert.equal(r.lead?.id, ds[0].id);
  assert.equal(r.nextInterviewOn, null);
});

test('companyRecord: a company whose applications all closed is closed; a rejection counts as a reply', () => {
  const ds = derive([
    ['rejected', '2026-09-01', {}, [{ kind: 'rejection', occurred_on: '2026-09-20' }]],
    ['no_reply', '2026-08-15'],
    ['withdrawn', '2026-10-01'],
  ]);
  const r = companyRecord(ds);
  assert.equal(r.standing, 'closed');
  assert.equal(r.replied, 1);
  assert.equal(r.sent, 3);
  assert.equal(r.offers, 0);
});

test('companyRecord: a draft is not sent; not_sent ranks below waiting', () => {
  const r = companyRecord(derive([['draft', null, { cv_built_on: '2026-11-18' }], ['applied', '2026-11-01']]));
  assert.equal(r.standing, 'waiting');
  assert.equal(r.sent, 1);
  assert.equal(companyRecord(derive([['draft', null, { cv_built_on: '2026-11-18' }]])).standing, 'not_sent');
});

test('companyRecord: lastOn is the latest of events, sends and CVs, ignoring empty ones', () => {
  const plain = (o) => ({ id: (id += 1), phase: 'applied', awaitingResult: false, sent: true, responded: false, interviewed: false, offered: false, lastEventOn: null, appliedOn: null, cvBuiltOn: null, nextInterviewOn: null, ...o });
  const r = companyRecord([
    plain({ appliedOn: '2026-10-01', lastEventOn: null, cvBuiltOn: '2026-09-28' }),
    plain({ appliedOn: null, lastEventOn: '2026-11-03', cvBuiltOn: null }),
    plain({ appliedOn: '2026-11-01', lastEventOn: null, cvBuiltOn: null }),
    plain({}),
  ]);
  assert.equal(r.lastOn, '2026-11-03');
  assert.equal(companyRecord([plain({})]).lastOn, null);
});

test('standingOf and COMPANY_STANDINGS: an offer stands apart from interviews; the rail lists best first', () => {
  assert.equal(standingOf({ phase: 'offer', awaitingResult: false }), 'offer');
  assert.equal(standingOf({ phase: 'interviewing', awaitingResult: true }), 'result');
  assert.equal(standingOf({ phase: 'skipped', awaitingResult: false }), 'closed');
  assert.deepEqual(COMPANY_STANDINGS.map((s) => s.id), ['offer', 'interviews', 'result', 'waiting', 'not_sent', 'closed']);
});

// ── filters and counts ───────────────────────────────────────────────────────

const FINTECH = { id: 't-fin', name: 'Fintech' };
const REMOTE = { id: 't-rem', name: 'Remote-first' };
const AI = { id: 't-ai', name: 'AI' };
const rec = (standing, lastOn = null) => ({ ...companyRecord([]), standing, lastOn });
const row = (name, tags, standing, extra = {}) => ({
  id: name.toLowerCase(), name, tags, hasLogo: true, hasCareers: true, industry: null, record: rec(standing), ...extra,
});
const ROWS = [
  row('Stripe', [FINTECH, REMOTE], 'offer'),
  row('Monzo', [FINTECH], 'waiting', { hasLogo: false }),
  row('Mistral AI', [AI], 'interviews', { hasCareers: false }),
  row('Acme', [], 'waiting', { hasLogo: false, hasCareers: false }),
  row('Globex', [REMOTE], 'closed'),
  row('Initech', [], 'closed', { hasCareers: false }),
];
const names = (f) => ROWS.filter((r) => matchesCompany(r, f)).map((r) => r.name);

test('matchesCompany: two tags match either one', () => {
  assert.deepEqual(names({ tagIds: [FINTECH.id, AI.id] }), ['Stripe', 'Monzo', 'Mistral AI']);
});

test('matchesCompany: a tag and a standing need both', () => {
  assert.deepEqual(names({ tagIds: [FINTECH.id], standing: ['waiting'] }), ['Monzo']);
  assert.deepEqual(names({ tagIds: [FINTECH.id], standing: ['waiting', 'offer'] }), ['Stripe', 'Monzo'], 'either standing');
});

test('matchesCompany: Untagged is one more option of the tags facet', () => {
  assert.deepEqual(names({ untagged: true }), ['Acme', 'Initech']);
  assert.deepEqual(names({ untagged: true, tagIds: [REMOTE.id] }), ['Stripe', 'Acme', 'Globex', 'Initech']);
  assert.deepEqual(names({ untagged: true, standing: ['closed'] }), ['Initech']);
});

test('matchesCompany: the search ignores case; no filters lets everything through', () => {
  assert.deepEqual(names({ q: '  mistral ' }), ['Mistral AI']);
  assert.deepEqual(names({ q: 'IN' }), ['Initech']);
  assert.equal(names({}).length, ROWS.length);
  assert.equal(names(null).length, ROWS.length);
});

test('matchesCompany: each gap is its own filter, so both on means both missing', () => {
  assert.deepEqual(names({ missing: ['logo'] }), ['Monzo', 'Acme']);
  assert.deepEqual(names({ missing: ['careers'] }), ['Mistral AI', 'Acme', 'Initech']);
  assert.deepEqual(names({ missing: ['logo', 'careers'] }), ['Acme']);
});

test('facetCounts: with nothing picked, every option counts its companies', () => {
  const c = facetCounts(ROWS, {});
  assert.deepEqual(c.tags, { [FINTECH.id]: 2, [REMOTE.id]: 2, [AI.id]: 1 });
  assert.equal(c.untagged, 2);
  assert.deepEqual(c.standing, { offer: 1, interviews: 1, result: 0, waiting: 2, not_sent: 0, closed: 2, none: 0 });
  assert.equal(c.noLogo, 2);
  assert.equal(c.noCareers, 3);
  assert.equal(c.total, 6);
});

test('facetCounts: picking Fintech leaves the other tag counts alone and narrows Standing and Gaps', () => {
  const all = facetCounts(ROWS, {});
  const c = facetCounts(ROWS, { tagIds: [FINTECH.id] });
  assert.deepEqual(c.tags, all.tags);
  assert.equal(c.untagged, all.untagged);
  assert.deepEqual(c.standing, { offer: 1, interviews: 0, result: 0, waiting: 1, not_sent: 0, closed: 0, none: 0 });
  assert.equal(c.noLogo, 1, 'Monzo');
  assert.equal(c.noCareers, 0);
  assert.equal(c.total, 2);
});

test('facetCounts: picking a standing leaves the standing counts alone and narrows the tags', () => {
  const c = facetCounts(ROWS, { standing: ['closed'] });
  assert.deepEqual(c.standing, facetCounts(ROWS, {}).standing);
  assert.deepEqual(c.tags, { [REMOTE.id]: 1 });
  assert.equal(c.untagged, 1);
  assert.equal(c.total, 2);
});

test('facetCounts: a gap narrows the other gap but not its own count', () => {
  const c = facetCounts(ROWS, { missing: ['logo'] });
  assert.equal(c.noLogo, 2, 'its own count as if it were off');
  assert.equal(c.noCareers, 1, 'Acme: no logo and no careers link');
  assert.equal(c.total, 2);
});

test('facetCounts: the search narrows every facet', () => {
  const c = facetCounts(ROWS, { q: 'in', tagIds: [FINTECH.id] });
  // "in" matches Initech only (untagged, closed, no careers link).
  assert.deepEqual(c.tags, {});
  assert.equal(c.untagged, 1);
  assert.deepEqual(c.standing, { offer: 0, interviews: 0, result: 0, waiting: 0, not_sent: 0, closed: 0, none: 0 }, 'Initech has no Fintech tag');
  assert.equal(c.noLogo, 0);
  assert.equal(c.noCareers, 0);
  assert.equal(c.total, 0);
  const plain = facetCounts(ROWS, { q: 'in' });
  assert.equal(plain.standing.closed, 1);
  assert.equal(plain.noCareers, 1);
  assert.equal(plain.total, 1);
});

// ── sorting ──────────────────────────────────────────────────────────────────

test('sortCompanies: live puts the best standing first, then the most recently active, then the name', () => {
  const rows = [
    row('Zeta', [], 'waiting', { record: rec('waiting', '2026-11-01') }),
    row('alpha', [], 'waiting', { record: rec('waiting', '2026-11-10') }),
    row('Beta', [], 'waiting', { record: rec('waiting', '2026-11-10') }),
    row('Nobody', [], 'none', { record: rec('none') }),
    row('Closed Co', [], 'closed', { record: rec('closed', '2026-11-19') }),
    row('Offer Co', [], 'offer', { record: rec('offer', '2026-01-01') }),
    row('Quiet', [], 'waiting', { record: rec('waiting', null) }),
  ];
  assert.deepEqual(sortCompanies(rows, 'live').map((r) => r.name), ['Offer Co', 'alpha', 'Beta', 'Zeta', 'Quiet', 'Closed Co', 'Nobody']);
  assert.deepEqual(sortCompanies(rows, 'az').map((r) => r.name), ['alpha', 'Beta', 'Closed Co', 'Nobody', 'Offer Co', 'Quiet', 'Zeta']);
  assert.equal(rows[0].name, 'Zeta', 'the input is not reordered');
});

// ── industries and tag suggestions ───────────────────────────────────────────

test('industryKey: the first part, trimmed and title-cased; null when empty', () => {
  assert.equal(industryKey('Financial Services; Fintech'), 'Financial Services');
  assert.equal(industryKey('  '), null);
  assert.equal(industryKey(null), null);
  assert.equal(industryKey('fintech'), 'Fintech');
  assert.equal(industryKey('banking & insurance'), 'Banking');
  assert.equal(industryKey('software / SaaS'), 'Software');
  assert.equal(industryKey('  AI   research | robotics'), 'AI Research');
  assert.equal(industryKey(', ; Retail'), 'Retail', 'empty parts are skipped');
});

const TAGS = [FINTECH, REMOTE, AI, { id: 't-bank', name: 'banking' }];

test('suggestTags: at most two, matching existing tags ignoring case', () => {
  assert.deepEqual(suggestTags('Banking; fintech; Insurance', TAGS, []), [
    { name: 'banking', tagId: 't-bank' },
    { name: 'Fintech', tagId: 't-fin' },
  ]);
  assert.deepEqual(suggestTags('Retail, e-commerce', TAGS, []), [{ name: 'Retail' }, { name: 'E-commerce' }]);
  assert.deepEqual(suggestTags('Fintech; FINTECH', TAGS, []), [{ name: 'Fintech', tagId: 't-fin' }], 'no repeats');
  assert.deepEqual(suggestTags(null, TAGS, []), []);
});

test('suggestTags: nothing once any suggested tag is on the company', () => {
  assert.deepEqual(suggestTags('Banking; Fintech', TAGS, ['t-fin']), []);
  assert.deepEqual(suggestTags('Banking; Fintech', TAGS, new Set(['t-rem'])).length, 2, 'an unrelated tag changes nothing');
});

test('industrySuggestions: industries with two or more companies not carrying their tag, most first', () => {
  const rows = [
    { id: 'a', tags: [], industry: 'Banking; Finance' },
    { id: 'b', tags: [], industry: 'banking' },
    { id: 'c', tags: [{ id: 't-bank', name: 'banking' }], industry: 'Banking' },
    { id: 'd', tags: [], industry: 'Retail' },
    { id: 'e', tags: [], industry: 'retail' },
    { id: 'f', tags: [], industry: 'Retail & Fashion' },
    { id: 'g', tags: [], industry: 'Mining' },
    { id: 'h', tags: [], industry: null },
  ];
  assert.deepEqual(industrySuggestions(rows, null, TAGS), [
    { name: 'Retail', ids: ['d', 'e', 'f'] },
    { name: 'banking', tagId: 't-bank', ids: ['a', 'b'] },
  ]);
  // Industries loaded apart from the rows win over the rows' own.
  const loaded = new Map([['g', 'Mining'], ['h', 'mining']]);
  assert.deepEqual(industrySuggestions(rows.slice(6), loaded, TAGS), [{ name: 'Mining', ids: ['g', 'h'] }]);
  assert.deepEqual(industrySuggestions(rows.slice(6), { g: 'Mining', h: 'Mining' }, TAGS), [{ name: 'Mining', ids: ['g', 'h'] }]);
  assert.deepEqual(industrySuggestions(rows.slice(0, 3).map((r) => ({ ...r, tags: [{ id: 't-bank', name: 'banking' }] })), null, TAGS), []);
});

// ── Next / Previous ──────────────────────────────────────────────────────────

test('nextAfter: the next id; null at the end', () => {
  assert.equal(nextAfter(['a', 'b', 'c'], 'a'), 'b');
  assert.equal(nextAfter(['a', 'b', 'c'], 'c'), null);
  assert.equal(nextAfter([], 'a'), null);
});

test('nextAfter: when the open company dropped out, the one now at its old place', () => {
  // Triage: Untagged on, "b" gets a tag and leaves the list.
  assert.equal(nextAfter(['a', 'c', 'd'], 'b', ['a', 'b', 'c', 'd']), 'c');
  assert.equal(nextAfter(['a', 'c'], 'c', ['a', 'c']), null);
  assert.equal(nextAfter(['a'], 'b', ['a', 'b']), null, 'it was the last');
  assert.equal(nextAfter(['c', 'd'], 'a', ['a', 'b', 'c', 'd']), 'c', 'skips ones that left too');
  assert.equal(nextAfter(['x', 'y'], 'b', null), 'x', 'old place unknown: start over');
  assert.equal(nextAfter([1, 3], 2, [1, 2, 3]), 3, 'numbers work too');
});

test('prevBefore: the previous id, or the nearest still here before its old place', () => {
  assert.equal(prevBefore(['a', 'b', 'c'], 'b'), 'a');
  assert.equal(prevBefore(['a', 'b', 'c'], 'a'), null);
  assert.equal(prevBefore(['a', 'c'], 'b', ['a', 'b', 'c']), 'a');
  assert.equal(prevBefore(['c'], 'b', ['a', 'b', 'c']), null);
  assert.equal(prevBefore(['a'], 'b', null), null);
});
