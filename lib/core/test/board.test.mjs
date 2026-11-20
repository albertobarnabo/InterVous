// node --test: buildBoard (board.mjs), the numbers Home draws. Made-up applications only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBoard, BOARD_MAX_WEEKS } from '../index.mjs';

const TODAY = '2026-11-20'; // a Friday; its week starts Monday 16 Nov
let id = 0;
let ev = 0;
const apps = [];
const events = [];
function add(phase, appliedOn, interviews = [], extra = {}) {
  id += 1;
  apps.push({ id, slug: `app-${id}`, company_name: `Company ${id}`, role: 'Engineer', phase, applied_on: appliedOn, ...extra });
  if (appliedOn) events.push({ id: (ev += 1), job_id: id, kind: 'applied', occurred_on: appliedOn, direction: 'out' });
  for (const [on, title] of interviews) events.push({ id: (ev += 1), job_id: id, kind: 'interview_scheduled', occurred_on: on, title, direction: 'in' });
  return id;
}
const settings = { campaign_start: '2026-10-01', weekly_target: 4 };

add('applied', '2026-11-16');
add('applied', '2026-11-18');
add('applied', '2026-11-20');
add('applied', '2026-11-10');
add('draft', null);
const upcomingId = add('interviewing', '2026-10-20', [['2026-11-05', 'HR interview'], ['2026-11-23', 'Technical interview']]);
const awaitingId = add('interviewing', '2026-10-15', [['2026-11-17', 'Final round']]);
add('rejected', '2026-10-02', [['2026-11-25', 'HR interview']]);
const board = buildBoard({ apps, events, settings, today: TODAY });

test('this week: each day Monday to Sunday, against the weekly goal', () => {
  assert.equal(board.week.start, '2026-11-16');
  assert.deepEqual(board.week.days.map((d) => d.sent), [1, 0, 1, 0, 1, 0, 0]);
  assert.deepEqual(board.week.days.map((d) => d.ahead), [false, false, false, false, false, true, true]);
  assert.equal(board.week.days[4].today, true);
  assert.equal(board.week.sent, 3);
  assert.equal(board.week.target, 4);
  assert.equal(board.week.toGo, 1);
  const none = buildBoard({ apps, events, settings: { campaign_start: '2026-10-01', weekly_target: 0 }, today: TODAY });
  assert.equal(none.week.target, null, 'no goal set');
  assert.equal(none.week.toGo, null);
});

test('weeks since the campaign started, this week last; all time reaches back to the first send', () => {
  assert.equal(board.weeks[0].start, '2026-09-28', 'the week 1 October falls in');
  assert.equal(board.weeks.at(-1).start, '2026-11-16');
  assert.equal(board.weeks.at(-1).current, true);
  assert.equal(board.weeks.at(-1).sent, 3);
  assert.equal(board.weeks.reduce((n, w) => n + w.sent, 0), 7);
  assert.equal(board.campaignWeek, 8);
  const long = buildBoard({ apps, events, settings: { campaign_start: '2025-01-06', weekly_target: 4 }, today: TODAY });
  assert.equal(long.weeks.length, BOARD_MAX_WEEKS);
  assert.ok(long.olderWeeks > 0);
});

test('coming up: interviews ahead on open applications, with their kind; a closed one has none', () => {
  assert.deepEqual(board.upcoming.map((u) => [u.id, u.on, u.label, u.inDays]), [[upcomingId, '2026-11-23', 'Technical interview', 3]]);
  assert.deepEqual(board.awaiting.map((a) => [a.id, a.since, a.days]), [[awaitingId, '2026-11-17', 3]]);
});

test('status groups carry their applications, most recently active first', () => {
  // an interview whose result is awaited has its own group, apart from those waiting for a reply
  const result = board.groups.find((g) => g.id === 'result');
  assert.deepEqual(result.ids, [awaitingId]);
  assert.deepEqual(board.groups.map((g) => [g.id, g.count]), [['waiting', 4], ['interviews', 1], ['result', 1], ['not_sent', 1], ['closed', 1]]);
});
