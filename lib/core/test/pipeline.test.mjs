// node --test: what the Applications list draws (pipeline.mjs) and the Today rules it shares.
// Made-up applications only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildContext, clockOf, followUpDue, groupHints, interviewSoon, likelyNoReply, nextStepOf, roundMarks, statusGroupOf, waitBucket } from '../index.mjs';

const TODAY = '2026-11-20';
const SETTINGS = { follow_up_after_days: 14, no_reply_after_days: 45, mature_after_days: 21, draft_stale_after_days: 7, campaign_start: '2026-08-01' };
let id = 0;
let ev = 0;
/** One application through buildContext: phase, its fields, and its events as [kind, on, title?]. */
function make(phase, fields = {}, events = []) {
  id += 1;
  const app = { id, slug: `app-${id}`, company_name: `Company ${id}`, role: 'Engineer', phase, ...fields };
  const evs = events.map(([kind, on, title]) => ({ id: (ev += 1), job_id: id, kind, occurred_on: on, title: title ?? null, direction: kind === 'applied' || kind === 'follow_up_sent' ? 'out' : 'in' }));
  return buildContext({ apps: [app], events: evs, settings: SETTINGS, today: TODAY }).all[0];
}
const ago = (n) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
const ahead = (n) => ago(-n);

test('wait buckets against the thresholds', () => {
  assert.equal(waitBucket(13, SETTINGS), 'wait');
  assert.equal(waitBucket(14, SETTINGS), 'follow_up');
  assert.equal(waitBucket(45, SETTINGS), 'likely_closed');
  assert.equal(waitBucket(null, SETTINGS), null);
});

test('a reply clock counts from the last message up to the no-reply line, late from the line on', () => {
  const d = make('applied', { applied_on: ago(17) }, [['applied', ago(17)]]);
  assert.deepEqual(clockOf(d, SETTINGS, TODAY), { kind: 'reply', days: 17, limit: 45, late: false });
  const atLine = make('applied', { applied_on: ago(45) }, [['applied', ago(45)]]);
  assert.deepEqual(clockOf(atLine, SETTINGS, TODAY), { kind: 'reply', days: 45, limit: 45, late: true });
  // a reply restarts the count: screening counts from their last message
  const replied = make('screening', { applied_on: ago(40) }, [['applied', ago(40)], ['reply', ago(6)]]);
  assert.deepEqual(clockOf(replied, SETTINGS, TODAY), { kind: 'reply', days: 6, limit: 45, late: false });
  // the line is the user's own
  assert.equal(clockOf(d, { ...SETTINGS, no_reply_after_days: 15 }, TODAY).late, true);
});

test('a result clock counts from the interview up to day 14, late from day 14', () => {
  const nine = make('interviewing', { applied_on: ago(40) }, [['applied', ago(40)], ['interview_scheduled', ago(9), 'HR interview']]);
  assert.equal(statusGroupOf(nine), 'result');
  assert.deepEqual(clockOf(nine, SETTINGS, TODAY), { kind: 'result', days: 9, limit: 14, late: false });
  const fourteen = make('interviewing', { applied_on: ago(40) }, [['applied', ago(40)], ['interview_scheduled', ago(14)]]);
  assert.equal(clockOf(fourteen, SETTINGS, TODAY).late, true);
});

test('drafts count down to a closing date, else count up from the CV; closed rows have no clock', () => {
  const closing = make('draft', { cv_built_on: ago(2), closes_on: ahead(3) }, [['cv_built', ago(2)]]);
  assert.deepEqual(clockOf(closing, SETTINGS, TODAY), { kind: 'closes', days: 3, limit: 14, late: false });
  const fresh = make('draft', { cv_built_on: ago(3) }, [['cv_built', ago(3)]]);
  assert.deepEqual(clockOf(fresh, SETTINGS, TODAY), { kind: 'draft', days: 3, limit: 7, late: false });
  const stale = make('draft', { cv_built_on: ago(9) }, [['cv_built', ago(9)]]);
  assert.deepEqual(clockOf(stale, SETTINGS, TODAY), { kind: 'draft', days: 9, limit: 7, late: true });
  assert.equal(clockOf(make('offer', { applied_on: ago(30) }, [['applied', ago(30)], ['offer', ago(2)]]), SETTINGS, TODAY), null);
  assert.equal(clockOf(make('rejected', { applied_on: ago(30) }, [['applied', ago(30)], ['rejection', ago(5)]]), SETTINGS, TODAY), null);
});

test('the next step: prepare for an interview this week, or close a long silence; never a follow-up', () => {
  const soon = make('interviewing', { applied_on: ago(20) }, [['applied', ago(20)], ['interview_scheduled', ahead(2)]]);
  assert.equal(interviewSoon(soon, TODAY), true);
  assert.equal(nextStepOf(soon, SETTINGS, TODAY), 'prepare');
  const later = make('interviewing', { applied_on: ago(20) }, [['applied', ago(20)], ['interview_scheduled', ahead(9)]]);
  assert.equal(nextStepOf(later, SETTINGS, TODAY), null);
  const quiet = make('applied', { applied_on: ago(20) }, [['applied', ago(20)]]);
  assert.equal(followUpDue(quiet, SETTINGS, TODAY), true, 'Home still has its own follow-up rule');
  assert.equal(nextStepOf(quiet, SETTINGS, TODAY), null, 'the list offers no follow-up');
  const followedUp = make('applied', { applied_on: ago(20) }, [['applied', ago(20)], ['follow_up_sent', ago(5)]]);
  assert.equal(nextStepOf(followedUp, SETTINGS, TODAY), null);
  const justUnder = make('applied', { applied_on: ago(44) }, [['applied', ago(44)]]);
  assert.equal(nextStepOf(justUnder, SETTINGS, TODAY), null, 'one day before the line');
  const silent = make('applied', { applied_on: ago(50) }, [['applied', ago(50)]]);
  assert.equal(likelyNoReply(silent, SETTINGS), true);
  assert.equal(nextStepOf(silent, SETTINGS, TODAY), 'mark_no_reply');
  const gone = make('applied', { applied_on: ago(25), posting_live: false }, [['applied', ago(25)]]);
  assert.equal(nextStepOf(gone, SETTINGS, TODAY), 'mark_no_reply', 'the post is gone and it is old enough to judge');
  // a record from before the campaign started gets no inferred step, as on Home
  const older = make('applied', { applied_on: '2026-06-01' }, [['applied', '2026-06-01']]);
  assert.equal(older.inWindow, false);
  assert.equal(nextStepOf(older, SETTINGS, TODAY), null);
});

test('round marks: done, today, booked, with their kind', () => {
  const d = make('interviewing', { applied_on: ago(30) }, [
    ['applied', ago(30)],
    ['interview_scheduled', ago(10), 'HR interview'],
    ['interview_scheduled', ago(3), 'Technical interview'],
    ['interview_scheduled', ahead(4), 'Final round'],
  ]);
  assert.deepEqual(roundMarks(d, TODAY).map((r) => [r.state, r.label]), [['done', 'HR interview'], ['done', 'Technical interview'], ['booked', 'Final round']]);
});

test('group hints for the filter tiles', () => {
  const rows = [
    make('interviewing', { company_name: 'Acme', applied_on: ago(20) }, [['applied', ago(20)], ['interview_scheduled', ahead(4)]]),
    make('offer', { applied_on: ago(40) }, [['applied', ago(40)], ['offer', ago(1)]]),
    make('interviewing', { applied_on: ago(40) }, [['applied', ago(40)], ['interview_scheduled', ago(15)]]),
    make('applied', { applied_on: ago(20) }, [['applied', ago(20)]]),
    make('applied', { applied_on: ago(50) }, [['applied', ago(50)]]),
    make('draft', { cv_built_on: ago(1), closes_on: ahead(5) }, [['cv_built', ago(1)]]),
    make('rejected', { applied_on: ago(30) }, [['applied', ago(30)], ['interview_scheduled', ago(20)], ['rejection', ago(10)]]),
    make('rejected', { applied_on: ago(30) }, [['applied', ago(30)], ['rejection', ago(20)]]),
  ];
  const h = groupHints(rows, SETTINGS, TODAY);
  assert.deepEqual(h.interviews, { next: { on: ahead(4), inDays: 4, company: 'Acme' }, offers: 1 });
  assert.deepEqual(h.result, { longestDays: 15 });
  assert.deepEqual(h.waiting, { likelyClosed: 1 });
  assert.deepEqual(h.not_sent, { closingSoon: 1 });
  assert.deepEqual(h.closed, { reachedInterview: 1 });
  assert.equal(groupHints([], SETTINGS, TODAY).result.longestDays, null);
});
