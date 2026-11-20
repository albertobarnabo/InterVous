// The numbers Home draws beside its sentences: this week against the weekly goal, the applications
// sent each week, the interviews coming up, the results being waited on, and who is in each status
// group. Pure; every rule underneath is derive.mjs's (sent, appliedOn, statusGroupOf) or
// interviews.mjs's (interviewRounds).

import { addDays, daysBetween, isoWeekStart } from './dates.mjs';
import { STATUS_GROUPS } from './phases.mjs';
import { buildContext, statusGroupOf } from './derive.mjs';
import { INTERVIEW_TYPES, interviewRounds } from './interviews.mjs';

/** Most weeks the activity chart draws. */
export const BOARD_MAX_WEEKS = 16;
/** How far ahead "Coming up" looks, in days. */
export const BOARD_AHEAD_DAYS = 21;
/** Most interviews "Coming up" lists. */
export const BOARD_MAX_UPCOMING = 5;

const PHASES_WITH_INTERVIEWS = new Set(['applied', 'screening', 'interviewing']);

/**
 * @typedef {object} BoardOptions
 * @property {'campaign' | 'all'} [window]  the weeks drawn: since settings.campaign_start (default), or since the first send
 */

/**
 * @param {import('./derive.mjs').CoreInput} input
 * @param {BoardOptions} [opts]
 */
export function buildBoard(input, opts = {}) {
  const ctx = buildContext(input);
  const today = ctx.today;
  const target = Number.isInteger(ctx.settings.weekly_target) && ctx.settings.weekly_target > 0 ? ctx.settings.weekly_target : null;
  const sentOn = ctx.all.filter((d) => d.sent && d.appliedOn).map((d) => /** @type {string} */ (d.appliedOn));
  const countIn = (/** @type {string} */ from, /** @type {string} */ to) => sentOn.filter((on) => on >= from && on <= to).length;

  // This week, Monday to Sunday.
  const weekStart = isoWeekStart(today);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    return { date, sent: countIn(date, date), ahead: date > today, today: date === today };
  });
  const sentThisWeek = days.reduce((n, d) => n + d.sent, 0);

  // Each week since the campaign started (or the first send), up to this one; at most BOARD_MAX_WEEKS.
  const campaignStart = ctx.settings.campaign_start ?? null;
  const firstSent = sentOn.length ? sentOn.reduce((a, b) => (a < b ? a : b)) : null;
  const from = opts.window === 'all' ? firstSent : campaignStart ?? firstSent;
  /** @type {Array<{ start: string, sent: number, current: boolean }>} */
  const weeks = [];
  if (from && from <= today) {
    for (let w = isoWeekStart(from); w <= weekStart; w = addDays(w, 7)) weeks.push({ start: w, sent: countIn(w, addDays(w, 6)), current: w === weekStart });
  }
  const shownWeeks = weeks.slice(-BOARD_MAX_WEEKS);
  const campaignWeek = campaignStart && campaignStart <= today ? Math.floor((daysBetween(isoWeekStart(campaignStart), today) ?? 0) / 7) + 1 : null;

  // Interviews ahead, on applications still open.
  const typeLabel = new Map(INTERVIEW_TYPES.map((t) => [t.id, t.label]));
  const upcoming = ctx.all
    .filter((d) => PHASES_WITH_INTERVIEWS.has(d.phase))
    .flatMap((d) =>
      interviewRounds(d, today)
        .filter((r) => r.on >= today && r.on <= addDays(today, BOARD_AHEAD_DAYS))
        .map((r) => ({
          id: d.id,
          slug: d.slug,
          company: d.company,
          role: d.role,
          on: r.on,
          inDays: daysBetween(today, r.on) ?? 0,
          type: r.type,
          label: (r.type && typeLabel.get(r.type)) || 'Interview',
        })),
    )
    .sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : a.company.localeCompare(b.company)));

  // Interviews done, the answer not in yet.
  const awaiting = ctx.all
    .filter((d) => d.awaitingResult && d.lastInterviewOn)
    .map((d) => ({ id: d.id, slug: d.slug, company: d.company, role: d.role, since: /** @type {string} */ (d.lastInterviewOn), days: daysBetween(d.lastInterviewOn, today) ?? 0 }))
    .sort((a, b) => (a.since < b.since ? -1 : 1));

  // The applications in each status group, most recently active first (for the logos on its tile).
  const groups = STATUS_GROUPS.map((g) => {
    const rows = ctx.all
      .filter((d) => statusGroupOf(d) === g.id)
      .sort((a, b) => String(b.lastEventOn ?? b.windowDate ?? '').localeCompare(String(a.lastEventOn ?? a.windowDate ?? '')));
    return { id: g.id, label: g.label, short: g.short, count: rows.length, ids: rows.map((d) => d.id) };
  });

  return {
    today,
    week: { start: weekStart, days, sent: sentThisWeek, target, toGo: target === null ? null : Math.max(0, target - sentThisWeek) },
    weeks: shownWeeks,
    /** Weeks left out at the start of a long search. */
    olderWeeks: weeks.length - shownWeeks.length,
    campaignWeek,
    upcoming: upcoming.slice(0, BOARD_MAX_UPCOMING),
    moreUpcoming: Math.max(0, upcoming.length - BOARD_MAX_UPCOMING),
    awaiting,
    groups,
  };
}
