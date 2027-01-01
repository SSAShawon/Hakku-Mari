import type { ActivityTarget, UniverseState } from '../types/universe';
import { createInitialGardenState } from './gardenCatalog';

/**
 * Current persisted universe schema version.
 * Kept here (rather than in schema.ts) so clean defaults can be constructed
 * without introducing a circular dependency.
 */
export const CURRENT_STATE_VERSION = 6;

export function createDefaultActivityTargets(
  createdAt: string = new Date().toISOString()
): ActivityTarget[] {
  return [
    {
      id: 'act-english',
      name: 'English',
      dailyTargetMinutes: 60,
      enabled: true,
      order: 0,
      tone: 'lavender',
      focusCategory: 'Study',
      supportsManualLog: false,
      createdAt,
      archived: false,
    },
    {
      id: 'act-academic',
      name: 'Academic Study',
      dailyTargetMinutes: 120,
      enabled: true,
      order: 1,
      tone: 'honey',
      focusCategory: 'Study',
      supportsManualLog: false,
      createdAt,
      archived: false,
    },
    {
      id: 'act-programming',
      name: 'Programming',
      dailyTargetMinutes: 120,
      enabled: true,
      order: 2,
      tone: 'forest',
      focusCategory: 'Deep Work',
      supportsManualLog: false,
      createdAt,
      archived: false,
    },
    {
      id: 'act-walking',
      name: 'Walking',
      dailyTargetMinutes: 60,
      enabled: true,
      order: 3,
      tone: 'sage',
      focusCategory: 'Health',
      supportsManualLog: true,
      createdAt,
      archived: false,
    },
    {
      id: 'act-workout',
      name: 'Workout',
      dailyTargetMinutes: 30,
      enabled: true,
      order: 4,
      tone: 'blush',
      focusCategory: 'Health',
      supportsManualLog: true,
      createdAt,
      archived: false,
    },
  ];
}

function getDefaultTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Clean workspace defaults used for schema migration and safe recovery.
 * Contains no seeded history, XP, unlocked achievements, or fabricated records.
 * Legitimate configuration only: default Activity Targets and the approved
 * starter Garden layout (75 Coins, 0 XP, baseline-marked starter crops).
 */
export function createCleanUniverseState(
  nowIso: string = new Date().toISOString()
): UniverseState {
  return {
    version: CURRENT_STATE_VERSION,
    settings: {
      name: '',
      tagline: 'Grow gently. Live fully.',
      location: '',
      theme: 'light',
      currency: 'BDT',
      timezone: getDefaultTimezone(),
      season: 'spring',
      favoriteBlossom: 'peony',
      reducedMotion: false,
      notifications: {
        morningReminder: false,
        hydrationNudge: false,
        eveningJournal: false,
        weeklyReflection: false,
      },
      customWidgetOrder: [],
      hiddenWidgets: [],
      dailyFocusTargetMinutes: 90,
    },
    habits: [],
    tasks: [],
    events: [],
    waterLogs: {},
    sleepLogs: [],
    workouts: [],
    personalRecords: [],
    bodyMetrics: [],
    journalEntries: [],
    diaryPages: {},
    journalDraft: null,
    goals: [],
    visionItems: [],
    forest: {
      xp: 0,
      rewardHistory: [],
      achievements: [],
      claimedXpKeys: {},
      decorations: [],
      collectedFlowers: [],
    },
    finance: {
      transactions: [],
      budgets: [],
      savingsGoals: [],
    },
    learning: {
      books: [],
      courses: [],
      studySessions: [],
      skills: [],
    },
    career: {
      goals: [],
      projects: [],
      applications: [],
      interviewNotes: '',
    },
    peaceSessions: [],
    memories: [],
    focusSessions: [],
    activeTimer: null,
    focusSessionsCompleted: 0,
    namajLogs: {},
    activityTargets: createDefaultActivityTargets(nowIso),
    manualActivityLogs: [],
    garden: createInitialGardenState(nowIso),
    lastUpdated: nowIso,
  };
}
