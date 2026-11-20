// What the Applications list draws instead of sentences: each row's clock (how long it has waited, on
// a scale with the user's own thresholds marked), its next step, and a hint per status group for the
// filter tiles. Pure; the rules underneath are today.mjs's (interviewSoon, followUpDue, likelyNoReply,
// OUTCOME_MISSING_DAYS) and derive.mjs's day counts, so the list and Home cannot disagree.

import { daysBetween, toDateOnly } from './dates.mjs';
import { statusGroupOf } from './derive.mjs';
import { INTERVIEW_TYPES, interviewRounds, stageReached } from './interviews.mjs';
import { OUTCOME_MISSING_DAYS, followUpDue, interviewSoon, likelyNoReply } from './today.mjs';

/** The result clock's scale, in days since the last interview. */
export const RESULT_CLOCK_DAYS = 28;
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
 *   reply   days since sending (or since they last wrote), against follow-up and no-reply
 *   result  days since the last interview, against the day Home asks how it went
 *   closes  days left before a draft's posting closes (counts down)
 *   draft   days since the CV was made, against "send or drop"
 * @property {number} days
 * @property {number} max         the end of the scale
 * @property {Array<{ at: number, title: string }>} ticks
 * @property {'wait' | 'follow_up' | 'likely_closed' | null} bucket   reply clocks only
 * @property {boolean} late       past the point where something should happen
 */

/**
 * @param {import('./derive.mjs').Derived} d
 * @param {{ follow_up_after_days: number, no_reply_after_days: number, draft_stale_after_days: number }} settings
 * @param {string} today
 * @returns {Clock | null}
 */
export function clockOf(d, settings, today) {
  if (d.awaitingResult && d.lastInterviewOn) {
    const days = daysBetween(d.lastInterviewOn, today) ?? 0;
    return {
      kind: 'result', days, max: RESULT_CLOCK_DAYS, bucket: null, late: days >= OUTCOME_MISSING_DAYS,
      ticks: [{ at: OUTCOME_MISSING_DAYS, title: `Day ${OUTCOME_MISSING_DAYS}: time to ask how it went` }],
    };
  }
  if ((d.phase === 'applied' || d.phase === 'screening') && d.silenceDays !== null) {
    const days = d.silenceDays;
    return {
      kind: 'reply', days, max: settings.no_reply_after_days + 15, bucket: waitBucket(days, settings), late: days >= settings.no_reply_after_days,
      ticks: [
        { at: settings.follow_up_after_days, title: `Day ${settings.follow_up_after_days}: a follow-up can help` },
        { at: settings.no_reply_after_days, title: `Day ${settings.no_reply_after_days}: probably closed` },
      ],
    };
  }
  if (d.phase === 'draft') {
    const closes = toDateOnly(d.app.closes_on);
    const left = closes ? daysBetween(today, closes) : null;
    if (left !== null && left >= 0 && left <= CLOSES_SOON_DAYS) {
      return { kind: 'closes', days: left, max: CLOSES_SOON_DAYS, bucket: null, late: left <= 2, ticks: [] };
    }
    if (d.draftAgeDays !== null) {
      const stale = settings.draft_stale_after_days;
      return {
        kind: 'draft', days: d.draftAgeDays, max: Math.max(stale * 3, d.draftAgeDays), bucket: null, late: d.draftAgeDays >= stale,
        ticks: [{ at: stale, title: `Day ${stale}: send it or drop it` }],
      };
    }
  }
  return null;
}

/**
 * The one thing to do next on a row, if any: get ready for an interview this week, close a long
 * silence as no reply, or follow up. (A row waiting for a result asks "How did it go?" with its own
 * button.) The follow-up does not need a contact on file here: you choose how to send it.
 * @param {import('./derive.mjs').Derived} d
 * @param {{ follow_up_after_days: number, no_reply_after_days: number, mature_after_days: number }} settings
 * @param {string} today
 * @returns {'prepare' | 'mark_no_reply' | 'follow_up' | null}
 */
export function nextStepOf(d, settings, today) {
  if (interviewSoon(d, today) && d.phase !== 'offer') return 'prepare';
  // Records from before the campaign started surface only through dates someone set, never through
  // inferred rules (as on Home: buildToday's rules 5 and 6 look at the campaign window only).
  if (!d.inWindow) return null;
  if (likelyNoReply(d, settings)) return 'mark_no_reply';
  if (followUpDue(d, settings, today)) return 'follow_up';
  return null;
}

/**
 * One headline per status group, for its filter tile.
 * @param {import('./derive.mjs').Derived[]} ds  the rows shown (after search)
 * @param {{ follow_up_after_days: number, no_reply_after_days: number, mature_after_days: number }} settings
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
    waiting: {
      nudge: waiting.filter((d) => followUpDue(d, /** @type {any} */ (settings), today)).length,
      likelyClosed: waiting.filter((d) => likelyNoReply(d, /** @type {any} */ (settings))).length,
    },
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
