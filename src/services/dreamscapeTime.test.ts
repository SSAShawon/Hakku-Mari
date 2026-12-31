import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDreamscapePeriod,
  getNextDreamscapePeriod,
  getSimulatedDateFromSearch,
  msUntilNextDreamscapeTransition,
} from './dreamscapeTime';

test('getDreamscapePeriod maps every local hour boundary accurately', () => {
  // Moonlight: 19:00–04:59
  assert.equal(getDreamscapePeriod(0), 'moonlight');
  assert.equal(getDreamscapePeriod(4), 'moonlight');
  assert.equal(getDreamscapePeriod(19), 'moonlight');
  assert.equal(getDreamscapePeriod(23), 'moonlight');

  // Dawn: 05:00–10:59
  assert.equal(getDreamscapePeriod(5), 'dawn');
  assert.equal(getDreamscapePeriod(8), 'dawn');
  assert.equal(getDreamscapePeriod(10), 'dawn');

  // Daylight: 11:00–15:59
  assert.equal(getDreamscapePeriod(11), 'daylight');
  assert.equal(getDreamscapePeriod(13), 'daylight');
  assert.equal(getDreamscapePeriod(15), 'daylight');

  // Golden hour: 16:00–18:59
  assert.equal(getDreamscapePeriod(16), 'golden');
  assert.equal(getDreamscapePeriod(17), 'golden');
  assert.equal(getDreamscapePeriod(18), 'golden');
});

test('getDreamscapePeriod accepts local Date instances including minute boundaries', () => {
  assert.equal(getDreamscapePeriod(new Date(2026, 11, 31, 4, 59)), 'moonlight');
  assert.equal(getDreamscapePeriod(new Date(2026, 11, 31, 5, 0)), 'dawn');
  assert.equal(getDreamscapePeriod(new Date(2026, 11, 31, 10, 59)), 'dawn');
  assert.equal(getDreamscapePeriod(new Date(2026, 11, 31, 11, 0)), 'daylight');
  assert.equal(getDreamscapePeriod(new Date(2026, 11, 31, 15, 59)), 'daylight');
  assert.equal(getDreamscapePeriod(new Date(2026, 11, 31, 16, 0)), 'golden');
  assert.equal(getDreamscapePeriod(new Date(2026, 11, 31, 18, 59)), 'golden');
  assert.equal(getDreamscapePeriod(new Date(2026, 11, 31, 19, 0)), 'moonlight');
});

test('getNextDreamscapePeriod cycles cleanly across all four periods', () => {
  assert.equal(getNextDreamscapePeriod('dawn'), 'daylight');
  assert.equal(getNextDreamscapePeriod('daylight'), 'golden');
  assert.equal(getNextDreamscapePeriod('golden'), 'moonlight');
  assert.equal(getNextDreamscapePeriod('moonlight'), 'dawn');
});

test('msUntilNextDreamscapeTransition computes exact delay to next local boundary', () => {
  const at1059 = new Date(2026, 11, 31, 10, 59, 0, 0);
  const deltaMorning = msUntilNextDreamscapeTransition(at1059);
  assert.equal(deltaMorning, 60_000 + 250);

  const at2300 = new Date(2026, 11, 31, 23, 0, 0, 0);
  const deltaNight = msUntilNextDreamscapeTransition(at2300);
  assert.equal(deltaNight, 6 * 60 * 60_000 + 250);
});

test('getSimulatedDateFromSearch supports named periods and HH:MM without changing clock', () => {
  const base = new Date(2026, 11, 31, 12, 0, 0, 0);
  assert.equal(getSimulatedDateFromSearch('', base), null);
  assert.equal(getSimulatedDateFromSearch('?dreamTime=invalid', base), null);

  assert.equal(getDreamscapePeriod(getSimulatedDateFromSearch('?dreamTime=dawn', base)!), 'dawn');
  assert.equal(getDreamscapePeriod(getSimulatedDateFromSearch('?dreamTime=daylight', base)!), 'daylight');
  assert.equal(getDreamscapePeriod(getSimulatedDateFromSearch('?dreamTime=golden', base)!), 'golden');
  assert.equal(getDreamscapePeriod(getSimulatedDateFromSearch('?dreamTime=moonlight', base)!), 'moonlight');

  const at1745 = getSimulatedDateFromSearch('?dreamTime=17:45', base)!;
  assert.equal(at1745.getHours(), 17);
  assert.equal(at1745.getMinutes(), 45);
  assert.equal(getDreamscapePeriod(at1745), 'golden');
});
