// Run with: node --test tests/logic.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/logic.js');
const L = globalThis.TrackerLogic;
const on = (date, reps) => ({ date, reps });

test('January 1 with nothing logged', () => {
  const s = L.computeStats(15000, [], '2027-01-01');
  assert.equal(s.yearToDate, 0);
  assert.equal(s.remaining, 15000);
  assert.equal(s.daysLeft, 365);
  assert.equal(s.paceToday, 15000 / 365);
  assert.equal(s.aheadBy, 0);
});

test("today's pace holds while sets are added; tomorrow's adjusts", () => {
  const s = L.computeStats(15000, [on('2027-01-01', 30), on('2027-01-01', 70)], '2027-01-01');
  assert.equal(s.todayReps, 100);
  assert.equal(s.remaining, 14900);
  assert.equal(s.paceToday, 15000 / 365);
  assert.equal(s.paceFromTomorrow, 14900 / 364);
});

test('mid-year catch-up', () => {
  const s = L.computeStats(15000, [on('2027-03-01', 5000)], '2027-07-01');
  assert.equal(s.daysLeft, 184);
  assert.equal(s.paceToday, 10000 / 184);
  assert.ok(s.aheadBy < 0);
});

test('last day of the year', () => {
  const s = L.computeStats(15000, [on('2027-06-01', 14900), on('2027-12-31', 40)], '2027-12-31');
  assert.equal(s.daysLeft, 1);
  assert.equal(s.paceToday, 100);
  assert.equal(s.remaining, 60);
  assert.equal(s.paceFromTomorrow, null);
});

test('passing the goal never gives negative numbers', () => {
  const s = L.computeStats(100, [on('2027-01-01', 150)], '2027-01-02');
  assert.equal(s.remaining, 0);
  assert.equal(s.paceToday, 0);
  assert.equal(s.paceFromTomorrow, 0);
});

test('other years and future dates are ignored', () => {
  const s = L.computeStats(1000, [on('2026-12-31', 50), on('2027-01-02', 10), on('2027-01-03', 99)], '2027-01-02');
  assert.equal(s.yearToDate, 10);
});

test('leap years and daylight saving', () => {
  assert.equal(L.daysInYear(2028), 366);
  assert.equal(L.daysInYear(2027), 365);
  assert.equal(L.dayOfYear('2027-03-15'), 74);
  assert.equal(L.daysInMonth(2028, 2), 29);
});

test('number entry', () => {
  assert.equal(L.parseAmount('15,000', 1e6), 15000);
  for (const bad of ['', '0', '-5', '2.5', 'abc', '1e3', '1000001']) assert.equal(L.parseAmount(bad, 1e6), null);
  assert.equal(L.parseAmount('3.25', 1e6, 2), 3.25);
  assert.equal(L.parseAmount('.5', 1e6, 2), 0.5);
  for (const bad of ['0.00', '.', '3.255', '1.2.3']) assert.equal(L.parseAmount(bad, 1e6, 2), null);
});

test('decimal amounts add up exactly', () => {
  const s = L.computeStats(0.3, [on('2027-01-01', 0.1), on('2027-01-01', 0.2)], '2027-01-01');
  assert.equal(s.yearToDate, 0.3);
  assert.equal(s.remaining, 0);
});

test('chart periods cover the year once each', () => {
  const totals = { '2027-01-01': 10, '2027-01-02': 5, '2027-01-03': 7, '2027-12-31': 3 };
  const weeks = L.periods('week', totals, '2027-12-31');
  assert.deepEqual(weeks[0], { start: '2027-01-01', end: '2027-01-02', total: 15 });
  assert.deepEqual(weeks[1], { start: '2027-01-03', end: '2027-01-09', total: 7 });
  assert.equal(weeks.at(-1).end, '2027-12-31');
  const months = L.periods('month', totals, '2027-12-31');
  assert.equal(months.length, 12);
  for (const list of [weeks, months]) assert.equal(list.reduce((n, p) => n + p.total, 0), 25);
  assert.equal(L.periods('month', {}, '2028-06-01')[1].end, '2028-02-29');
});

test('the daily chart is always 30 days within the year', () => {
  const january = L.periods('day', {}, '2027-01-05');
  assert.equal(january[0].start, '2027-01-01');
  assert.equal(january.length, 30);
  const march = L.periods('day', {}, '2027-03-20');
  assert.equal(march.at(-1).start, '2027-03-20');
  assert.equal(march.length, 30);
});

test('axis tops are round and never below the data', () => {
  for (const [n, top] of [[42, 50], [50, 50], [51, 60], [1250, 2000], [7.3, 8], [0.27, 0.3], [99, 100]]) {
    assert.ok(Math.abs(L.niceMax(n) - top) < 1e-9, `${n}`);
  }
});
