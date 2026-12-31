import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFinanceTotals,
  calculateGoalProgress,
  calculateSleepDurationHours,
  convertFromBdt,
  formatMoney,
  getDailyHabitStats,
  getLevelInfo,
  getTimeGreeting,
  safeAddMoney,
  safeSubMoney,
} from './calculations';
import type { Goal, Habit } from '../types/universe';

test('getTimeGreeting respects time of day gently', () => {
  assert.equal(getTimeGreeting(3), 'Quiet night');
  assert.equal(getTimeGreeting(8), 'Good morning');
  assert.equal(getTimeGreeting(14), 'Good afternoon');
  assert.equal(getTimeGreeting(19), 'Good evening');
  assert.equal(getTimeGreeting(22), 'Peaceful night');
});

test('calculateSleepDurationHours handles crossing midnight accurately', () => {
  assert.equal(calculateSleepDurationHours('23:00', '07:00'), 8);
  assert.equal(calculateSleepDurationHours('23:30', '07:00'), 7.5);
  assert.equal(calculateSleepDurationHours('01:00', '08:15'), 7.25);
});

test('safe decimal finance math prevents floating point drift', () => {
  assert.equal(safeAddMoney(0.1, 0.2), 0.3);
  assert.equal(safeSubMoney(100.55, 40.25), 60.3);

  const totals = calculateFinanceTotals([
    { id: '1', date: '2026-12-01', title: 'Salary', type: 'income', category: 'Income', amountBdt: 50000.25 },
    { id: '2', date: '2026-12-02', title: 'Tea', type: 'expense', category: 'Food', amountBdt: 120.1 },
    { id: '3', date: '2026-12-03', title: 'Books', type: 'expense', category: 'Learning', amountBdt: 880.15 },
  ]);
  assert.equal(totals.incomeBdt, 50000.25);
  assert.equal(totals.expenseBdt, 1000.25);
  assert.equal(totals.balanceBdt, 49000);
});

test('currency conversion and formatting work for BDT and USD', () => {
  assert.equal(convertFromBdt(1200, 'USD'), 10);
  assert.equal(formatMoney(12000, 'BDT'), '৳12,000');
  assert.equal(formatMoney(1200, 'USD'), '$10.00');
});

test('getLevelInfo calibrates Level 10 and Wildwood milestone', () => {
  const info = getLevelInfo(2135);
  assert.equal(info.level, 10);
  assert.equal(info.xpForNextLevel, 3000);
  assert.equal(info.remainingXp, 865);
  assert.equal(info.nextTitle, 'Wildwood');
});

test('getDailyHabitStats never punishes rest days or paused habits', () => {
  const habits: Habit[] = [
    {
      id: 'h1',
      name: 'Water',
      category: 'Wellness',
      blossom: 'lotus',
      kind: 'measurable',
      target: 8,
      unit: 'glasses',
      xpReward: 20,
      paused: false,
      archived: false,
      history: { '2026-12-30': 8 },
      restDates: [],
      createdAt: '2026-12-01',
    },
    {
      id: 'h2',
      name: 'Workout',
      category: 'Wellness',
      blossom: 'peony',
      kind: 'binary',
      target: 1,
      unit: 'session',
      xpReward: 30,
      paused: false,
      archived: false,
      history: {},
      restDates: ['2026-12-30'],
      createdAt: '2026-12-01',
    },
    {
      id: 'h3',
      name: 'Archived habit',
      category: 'Growth',
      blossom: 'daisy',
      kind: 'binary',
      target: 1,
      unit: 'session',
      xpReward: 10,
      paused: false,
      archived: true,
      history: {},
      restDates: [],
      createdAt: '2026-12-01',
    },
  ];

  const stats = getDailyHabitStats(habits, '2026-12-30');
  assert.equal(stats.activeCount, 2);
  assert.equal(stats.completedCount, 1);
  assert.equal(stats.restCount, 1);
  assert.equal(stats.percentage, 100);
});

test('calculateGoalProgress derives percentage cleanly from milestones', () => {
  const goal: Goal = {
    id: 'g1',
    title: 'Read 24 books',
    description: 'Gentle daily reading',
    category: 'Learning',
    targetDate: '2027-12-31',
    milestones: [
      { id: 'm1', title: '6 books', completed: true },
      { id: 'm2', title: '12 books', completed: true },
      { id: 'm3', title: '18 books', completed: false },
      { id: 'm4', title: '24 books', completed: false },
    ],
    linkedHabitIds: [],
    linkedTaskIds: [],
    notes: '',
  };
  assert.equal(calculateGoalProgress(goal), 50);
});
