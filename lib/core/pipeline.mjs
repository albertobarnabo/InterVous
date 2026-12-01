// What the Applications list draws instead of sentences: each row's clock (how long it has waited, on
// a bar that ends at the user's own line), its next step, and a hint per status group for the filter
// tiles. Pure; the rules underneath are today.mjs's (interviewSoon, likelyNoReply, OUTCOME_MISSING_DAYS)
// and derive.mjs's day counts, so the list and Home cannot disagree.

import { daysBetween, toDateOnly } from './dates.mjs';
import { statusGroupOf } from './derive.mjs';
import { INTERVIEW_TYPES, interviewRounds, stageReached } from './interviews.mjs';
import { OUTCOME_MISSING_DAYS, interviewSoon, likelyNoReply } from './today.mjs';

/** A draft closing within this many days shows a countdown. */
export const CLOSES_SOON_DAYS = 14;

/**
 * Where a wait stands against the user's thresholds: still normal, time to follow up, or probably
 * closed. null when the day count is not known.
 * @param {number | null | undefined} days
 * @param {{ follow_up_after_days: number, no_reply_after_days: number }} settings
 * @returns {'wait' | 'follow_up' | 'likely_closed' | null}
 */
export function waitBucket(days, settings) {
  if (days == null) return null;
  return days < settings.follow_up_after_days ? 'wait' : days < settings.no_reply_after_days ? 'follow_up' : 'likely_closed';
}

/**
 * @typedef {object} Clock
 * @property {'reply' | 'result' | 'closes' | 'draft'} kind
 *   reply   days since the last message (sending, their last word, your last follow-up), up to the
 *           no-reply line: past it, the application is probably a no
 *   result  days since the last interview, up to the day Home asks how it went
 *   closes  days left before a draft's posting closes (counts down)
 *   draft   days since the CV was made, up to "send it or drop it"
 * @property {number} days
 * @property {number} limit  the line: where the bar ends and something should happen (for closes, the
 *                           countdown's start)
 * @property {boolean} late  at or past the line (for closes, two days or less left)
 */

/**
 * @param {import('./derive.mjs').Derived} d
 * @param {{ no_reply_after_days: number, draft_stale_after_days: number }} settings
 * @param {string} today
 * @returns {Clock | null}
 */
export function clockOf(d, settings, today) {
  if (d.awaitingResult && d.lastInterviewOn) {
    const days = daysBetween(d.lastInterviewOn, today) ?? 0;
    return { kind: 'result', days, limit: OUTCOME_MISSING_DAYS, late: days >= OUTCOME_MISSING_DAYS };
  }
  if ((d.phase === 'applied' || d.phase === 'screening') && d.silenceDays !== null) {
    const days = d.silenceDays;
    return { kind: 'reply', days, limit: settings.no_reply_after_days, late: days >= settings.no_reply_after_days };
  }
  if (d.phase === 'draft') {
    const closes = toDateOnly(d.app.closes_on);
    const left = closes ? daysBetween(today, closes) : null;
    if (left !== null && left >= 0 && left <= CLOSES_SOON_DAYS) {
      return { kind: 'closes', days: left, limit: CLOSES_SOON_DAYS, late: left <= 2 };
    }
    if (d.draftAgeDays !== null) {
      const stale = settings.draft_stale_after_days;
      return { kind: 'draft', days: d.draftAgeDays, limit: stale, late: d.draftAgeDays >= stale };
    }
  }
  return null;
}

/**
 * The one thing to do next on a row, if any: get ready for an interview this week, or close a long
 * silence as no reply. (A row waiting for a result asks "How did it go?" with its own button.)
 * @param {import('./derive.mjs').Derived} d
 * @param {{ no_reply_after_days: number, mature_after_days: number }} settings
 * @param {string} today
 * @returns {'prepare' | 'mark_no_reply' | null}
 */
export function nextStepOf(d, settings, today) {
  if (interviewSoon(d, today) && d.phase !== 'offer') return 'prepare';
  // Records from before the campaign started surface only through dates someone set, never through
  // inferred rules (as on Home: buildToday's rules 5 and 6 look at the campaign window only).
  if (!d.inWindow) return null;
  if (likelyNoReply(d, settings)) return 'mark_no_reply';
  return null;
}

/**
 * One headline per status group, for its filter tile.
 * @param {import('./derive.mjs').Derived[]} ds  the rows shown (after search)
 * @param {{ no_reply_after_days: number, mature_after_days: number }} settings
 * @param {string} today
 */
export function groupHints(ds, settings, today) {
  const of = (/** @type {string} */ id) => ds.filter((d) => statusGroupOf(d) === id);
  const interviews = of('interviews');
  const next = interviews
    .filter((d) => d.nextInterviewOn && d.nextInterviewOn >= today)
    .sort((a, b) => String(a.nextInterviewOn).localeCompare(String(b.nextInterviewOn)))[0];
  const result = of('result');
  const longest = result.reduce((m, d) => Math.max(m, d.lastInterviewOn ? daysBetween(d.lastInterviewOn, today) ?? 0 : 0), 0);
  const waiting = of('waiting').filter((d) => d.inWindow);
  const drafts = of('not_sent');
  const closingSoon = drafts.filter((d) => {
    const c = toDateOnly(d.app.closes_on);
    const left = c ? daysBetween(today, c) : null;
    return left !== null && left >= 0 && left <= CLOSES_SOON_DAYS;
  }).length;
  return {
    interviews: {
      next: next ? { on: /** @type {string} */ (next.nextInterviewOn), inDays: daysBetween(today, /** @type {string} */ (next.nextInterviewOn)) ?? 0, company: next.company } : null,
      offers: interviews.filter((d) => d.phase === 'offer').length,
    },
    result: { longestDays: result.length ? longest : null },
    waiting: { likelyClosed: waiting.filter((d) => likelyNoReply(d, settings)).length },
    not_sent: { closingSoon },
    closed: { reachedInterview: of('closed').filter((d) => stageReached(d, today).rounds > 0).length },
  };
}

/**
 * Each interview round as a mark: done, today, or booked, with its kind.
 * @param {import('./derive.mjs').Derived} d
 * @param {string} today
 * @returns {Array<{ on: string, type: string | null, label: string, state: 'done' | 'today' | 'booked' }>}
 */
export function roundMarks(d, today) {
  const label = new Map(INTERVIEW_TYPES.map((t) => [t.id, t.label]));
  return interviewRounds(d, today).map((r, i) => ({
    on: r.on,
    type: r.type,
    label: (r.type && label.get(r.type)) || `Interview ${i + 1}`,
    state: r.on < today ? 'done' : r.on === today ? 'today' : 'booked',
  }));
}
