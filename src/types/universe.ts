export type RouteId =
  | 'home'
  | 'garden'
  | 'planner'
  | 'health'
  | 'journal'
  | 'goals'
  | 'vision'
  | 'forest'
  | 'finance'
  | 'learning'
  | 'career'
  | 'peace'
  | 'memories'
  | 'growth'
  | 'calendar'
  | 'settings';

export type ThemeMode = 'light' | 'dark' | 'system';
export type CurrencyCode = 'BDT' | 'USD' | 'EUR' | 'GBP';
export type SeasonType = 'spring' | 'summer' | 'autumn' | 'winter';
export type BlossomType = 'peony' | 'lavender' | 'daisy' | 'camellia' | 'lotus' | 'poppy';
export type MoodType = 'rough' | 'low' | 'okay' | 'good' | 'great';
export type PriorityType = 'low' | 'medium' | 'high';

export type HabitCategory =
  | 'Wellness'
  | 'Mindfulness'
  | 'Growth'
  | 'Work'
  | 'Connection'
  | 'Finance';

export interface Habit {
  id: string;
  name: string;
  category: HabitCategory;
  blossom: BlossomType;
  kind: 'binary' | 'measurable';
  target: number;
  unit: string;
  xpReward: number;
  paused: boolean;
  archived: boolean;
  note?: string;
  /** Optional scheduled weekdays (0 = Sun ... 6 = Sat). Defaults to all 7 days when omitted. */
  scheduledDays?: number[];
  /** Map of YYYY-MM-DD -> progress value */
  history: Record<string, number>;
  /** Dates intentionally marked as rest or skipped (never punished) */
  restDates: string[];
  createdAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  timeBlock?: string; // HH:mm
  durationMinutes: number;
  /** Actual focused minutes recorded via timer or manual edit */
  actualMinutes?: number;
  /** Optional hard or soft deadline YYYY-MM-DD */
  deadline?: string;
  category: string;
  priority: PriorityType;
  completed: boolean;
  recurring: 'none' | 'daily' | 'weekly' | 'monthly';
  notes?: string;
  goalId?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  type: 'event' | 'deadline' | 'reminder' | 'milestone';
  category: string;
  description?: string;
  color: 'sage' | 'blush' | 'lavender' | 'honey' | 'forest';
}

export interface WaterDayLog {
  date: string;
  glasses: number;
  mlPerGlass: number;
  goalGlasses: number;
  entries: { id: string; time: string; ml: number }[];
}

export interface SleepEntry {
  id: string;
  date: string; // wake-up date YYYY-MM-DD
  bedtime: string; // HH:mm
  wakeTime: string; // HH:mm
  durationHours: number;
  quality: 1 | 2 | 3 | 4 | 5;
  notes?: string;
}

export interface WorkoutEntry {
  id: string;
  date: string;
  type: 'Walking' | 'Running' | 'Strength' | 'Push-ups' | 'Yoga' | 'Cycling' | 'Mobility';
  durationMinutes: number;
  distanceKm?: number;
  reps?: number;
  notes?: string;
}

export interface PersonalRecord {
  id: string;
  label: string;
  value: string;
  achievedDate: string;
}

export interface BodyMetricEntry {
  id: string;
  date: string;
  weightKg: number;
  waistCm?: number;
  chestCm?: number;
  restingHr?: number;
  notes?: string;
}

export interface JournalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  title: string;
  mood: MoodType;
  energy: 1 | 2 | 3 | 4 | 5;
  goodThings: [string, string, string];
  /** Structured NOCTURNE reflection prompts */
  areasToImprove?: string;
  tomorrowPriorities?: string;
  body: string;
  tags: string[];
}

export interface DiaryPage {
  date: string; // YYYY-MM-DD — strictly one editable page per local calendar date
  content: string;
  updatedAt: string;
}

export interface JournalDraft {
  date: string;
  title: string;
  mood: MoodType;
  energy: 1 | 2 | 3 | 4 | 5;
  goodThings: [string, string, string];
  areasToImprove: string;
  tomorrowPriorities: string;
  body: string;
  tagsInput: string;
  savedAt: string;
}

export type GoalCategory =
  | 'Health'
  | 'Learning'
  | 'Career'
  | 'Finance'
  | 'Personal'
  | 'Lifestyle';

export interface GoalMilestone {
  id: string;
  title: string;
  completed: boolean;
}

export interface GoalChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface Goal {
  id: string;
  title: string;
  description: string;
  category: GoalCategory;
  priority?: PriorityType;
  status?: 'active' | 'completed' | 'archived';
  targetDate: string;
  milestones: GoalMilestone[];
  checklist?: GoalChecklistItem[];
  linkedHabitIds: string[];
  linkedTaskIds: string[];
  notes: string;
  manualProgress?: number;
}

export interface VisionItem {
  id: string;
  title: string;
  caption: string;
  category: 'Sanctuary' | 'Growth' | 'Travel' | 'Craft' | 'Wellbeing';
  imageUrl?: string;
  accent: 'sage' | 'blush' | 'lavender' | 'honey';
  kind: 'dream' | 'bucket' | 'letter';
  completed?: boolean;
  createdAt: string;
}

export interface RewardEntry {
  id: string;
  date: string;
  sourceKey: string; // unique key to prevent duplicate XP awards
  label: string;
  xp: number;
}

export type AchievementCategory =
  | 'Focus'
  | 'Habits'
  | 'Learning'
  | 'Health'
  | 'Journal'
  | 'Goals'
  | 'Consistency';

export interface Achievement {
  id: string;
  title: string;
  description: string;
  category?: AchievementCategory;
  unlocked: boolean;
  unlockedDate?: string;
  xpBonus: number;
  icon: 'sprout' | 'sun' | 'droplet' | 'book' | 'moon' | 'heart' | 'compass' | 'sparkles';
}

export interface ForestDecoration {
  id: string;
  name: string;
  description: string;
  unlockLevel: number;
  zone: 'garden' | 'tree' | 'lake' | 'grove' | 'meadow';
  placed: boolean;
}

export interface Transaction {
  id: string;
  date: string;
  title: string;
  type: 'income' | 'expense';
  category: string;
  /** Stored as exact decimal amount in base BDT */
  amountBdt: number;
  notes?: string;
}

export interface BudgetCategory {
  id: string;
  category: string;
  monthlyLimitBdt: number;
}

export interface SavingsGoal {
  id: string;
  title: string;
  savedBdt: number;
  targetBdt: number;
  targetDate: string;
}

export interface BookItem {
  id: string;
  title: string;
  author: string;
  pagesRead: number;
  totalPages: number;
  status: 'Reading' | 'Finished' | 'Queue';
  category: string;
  rating?: number;
  accent: 'sage' | 'blush' | 'lavender' | 'honey' | 'forest';
  notes?: string;
}

export interface CourseItem {
  id: string;
  title: string;
  provider: string;
  completedLessons: number;
  totalLessons: number;
  category: string;
  nextLesson: string;
}

export interface StudySession {
  id: string;
  date: string;
  topic: string;
  durationMinutes: number;
  notes?: string;
}

export interface SkillItem {
  id: string;
  name: string;
  area: 'Design' | 'Engineering' | 'Communication' | 'Wellness' | 'Craft';
  level: number; // 1 to 100
  notes?: string;
}

export interface CareerProject {
  id: string;
  title: string;
  role: string;
  status: 'Active' | 'Planning' | 'Completed';
  summary: string;
  milestones: { id: string; title: string; done: boolean }[];
}

export interface JobApplication {
  id: string;
  company: string;
  role: string;
  location: string;
  stage: 'Saved' | 'Applied' | 'Interview' | 'Offer' | 'Closed';
  appliedDate: string;
  notes?: string;
}

export interface PeaceSession {
  id: string;
  date: string;
  kind: 'Breathing' | 'Meditation' | 'Custom Quiet';
  durationMinutes: number;
  notes?: string;
}

export interface MemoryItem {
  id: string;
  title: string;
  date: string;
  location: string;
  category: 'Milestone' | 'Everyday Joy' | 'Travel' | 'People' | 'Nature';
  description: string;
  imageUrl?: string;
  accent: 'sage' | 'blush' | 'lavender' | 'honey';
}

// --- Focus Timer (NOCTURNE-inspired) ---

export type FocusTimerMode = 'pomodoro' | 'stopwatch';
export type FocusTimerPhase = 'focus' | 'break';
export type FocusTimerStatus = 'idle' | 'running' | 'paused';

export interface FocusSession {
  id: string;
  /** Deterministic dedup key so saving the same timer run twice never creates duplicates */
  dedupKey?: string;
  date: string; // YYYY-MM-DD (local date when completed)
  startedAt: string; // ISO timestamp
  endedAt: string; // ISO timestamp
  mode: FocusTimerMode;
  category: string;
  label: string;
  /** Focused seconds ONLY (never includes break or paused duration) */
  focusedSeconds: number;
  linkedTaskId?: string;
  /** Optional linked ActivityTarget id for activity progress derivation */
  activityId?: string;
  notes?: string;
}

export interface ActiveTimerState {
  id: string;
  mode: FocusTimerMode;
  phase: FocusTimerPhase;
  status: FocusTimerStatus;
  focusDurationMinutes: number;
  breakDurationMinutes: number;
  category: string;
  label: string;
  linkedTaskId?: string;
  /** Optional linked ActivityTarget id preserved when saving a FocusSession */
  activityId?: string;
  /** Timestamp (ms) when the session was first started */
  sessionStartedAtMs: number | null;
  /** Timestamp (ms) when the current active running segment began */
  segmentStartedAtMs: number | null;
  /** Accumulated focused ms from completed/paused focus segments ONLY */
  accumulatedFocusMs: number;
  /** Accumulated break ms (tracked separately, never counted as focus time) */
  accumulatedBreakMs: number;
  /** Current running break segment start ms */
  breakSegmentStartedAtMs: number | null;
}

// --- Namaj Tracker ---

export type PrayerName = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface NamajDayLog {
  /** Local calendar date YYYY-MM-DD */
  date: string;
  /** Independent completion state for each of the five daily prayers */
  prayers: Record<PrayerName, boolean>;
  updatedAt?: string;
}

// --- Activity Target System ---

export type ActivityTone = 'sage' | 'blush' | 'lavender' | 'honey' | 'forest';

export interface ActivityTargetHistoryEntry {
  /** Local calendar date YYYY-MM-DD from which this daily target applies */
  effectiveFrom: string;
  dailyTargetMinutes: number;
}

export interface ActivityTarget {
  id: string;
  name: string;
  dailyTargetMinutes: number;
  enabled: boolean;
  order: number;
  tone?: ActivityTone;
  /** Optional default Focus Timer category label */
  focusCategory?: string;
  /** Optional flag for activities that commonly accept manual minute logs (e.g. Walking, Workout) */
  supportsManualLog?: boolean;
  createdAt: string;
  archived: boolean;
  /** Optional effective-date history so historical days keep their original target */
  targetHistory?: ActivityTargetHistoryEntry[];
}

export interface ManualActivityLog {
  id: string;
  activityId: string;
  /** Local calendar date YYYY-MM-DD */
  date: string;
  durationMinutes: number;
  createdAt: string;
  note?: string;
}

// --- My Garden (Cozy Fantasy Isometric Game) ---

export type GardenRegionId =
  | 'starter_meadow'
  | 'flower_valley'
  | 'apple_orchard'
  | 'crystal_pond'
  | 'whispering_forest'
  | 'moonlight_hills'
  | 'fantasy_kingdom';

export type GardenItemCategory =
  | 'seeds'
  | 'trees'
  | 'flowers_plants'
  | 'bushes_vines'
  | 'decorations'
  | 'furniture'
  | 'structures'
  | 'seasonal';

export type GardenRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'mythic';
export type GardenTerrainType = 'grass' | 'soil' | 'water' | 'water_edge' | 'any';

export interface TileFootprint {
  originX: number;
  originY: number;
  /** Exclusive end = originX + width */
  width: number;
  /** Exclusive end = originY + height */
  height: number;
}

export type GardenTransactionKind =
  | 'activity_reward'
  | 'quest_reward'
  | 'purchase'
  | 'refund'
  | 'expansion';

export interface GardenTransaction {
  id: string;
  dateKey: string; // local YYYY-MM-DD
  createdAt: string; // ISO timestamp
  kind: GardenTransactionKind;
  sourceKey?: string;
  labelSnapshot: string;
  /** Positive for credits, negative for spends */
  amount: number;
}

export interface PlantedCrop {
  id: string;
  itemId: string;
  originX: number;
  originY: number;
  width: number;
  height: number;
  plantedAtIso: string;
  growthDurationHours: number;
  customName?: string;
  /** Set once on user's one-time Collect action (grants 0 XP, 0 Coins) */
  collectedAtIso?: string;
}

export interface PlacedObject {
  id: string;
  itemId: string;
  originX: number;
  originY: number;
  width: number;
  height: number;
  placedAtIso: string;
  /** Protected starter landmarks (cottage, ancestor tree, pond) cannot be moved or picked up */
  protected?: boolean;
}

export interface GardenState {
  version: 1;
  /** Prevents re-granting starter layout/coins across refreshes, migrations, or imports */
  starterGrantVersion: 1;
  coins: number;
  xp: number;
  unlockedRegions: GardenRegionId[];
  /** Unplaced stackable items (itemId -> positive integer quantity) */
  inventory: Record<string, number>;
  /** Extra player-accessible tilled soil plots (in addition to plantedCrops tiles) */
  soilPlots: { x: number; y: number }[];
  plantedCrops: PlantedCrop[];
  placedObjects: PlacedObject[];
  /** Map of itemId -> ISO timestamp when species was first discovered */
  discoveredSpecies: Record<string, string>;
  /** Permanent unbounded Coin claim idempotency keys (e.g. coin-act-${activityId}-${dateKey}) */
  claimedRewardKeys: Record<string, string>;
  /** Durable per-date activity Coin totals (survives transaction history trimming past 500) */
  dailyCoinTotals?: Record<string, number>;
  /** Permanent unbounded Garden XP idempotency keys (g-discover-*, g-first-mature-*, g-col-*, g-region-*) */
  claimedXpKeys: Record<string, string>;
  /** Permanent quest claim keys (questId::periodKey) */
  claimedQuestKeys: Record<string, string>;
  /** Permanent Garden achievement unlock map (achievementId -> ISO date) */
  unlockedAchievements: Record<string, string>;
  /** Bounded display ledger preserving readable labelSnapshots */
  transactions: GardenTransaction[];
  seasonOverride: 'auto' | SeasonType;
  ambientEnabled: boolean;
}

export interface UserSettings {
  name: string;
  tagline: string;
  location: string;
  theme: ThemeMode;
  currency: CurrencyCode;
  timezone: string;
  season: SeasonType;
  favoriteBlossom: BlossomType;
  reducedMotion: boolean;
  dailyFocusTargetMinutes?: number;
  notifications: {
    morningReminder: boolean;
    hydrationNudge: boolean;
    eveningJournal: boolean;
    weeklyReflection: boolean;
  };
  customWidgetOrder: string[];
  hiddenWidgets: string[];
}

export type PersistenceStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface UniverseState {
  version: number;
  settings: UserSettings;
  habits: Habit[];
  tasks: TaskItem[];
  events: CalendarEvent[];
  waterLogs: Record<string, WaterDayLog>;
  sleepLogs: SleepEntry[];
  workouts: WorkoutEntry[];
  personalRecords: PersonalRecord[];
  bodyMetrics: BodyMetricEntry[];
  journalEntries: JournalEntry[];
  diaryPages: Record<string, DiaryPage>;
  journalDraft: JournalDraft | null;
  goals: Goal[];
  visionItems: VisionItem[];
  forest: {
    xp: number;
    rewardHistory: RewardEntry[];
    achievements: Achievement[];
    /** Durable Profile XP idempotency keys (survives reward-history trimming) */
    claimedXpKeys?: Record<string, string>;
    decorations: ForestDecoration[];
    collectedFlowers: BlossomType[];
  };
  finance: {
    transactions: Transaction[];
    budgets: BudgetCategory[];
    savingsGoals: SavingsGoal[];
  };
  learning: {
    books: BookItem[];
    courses: CourseItem[];
    studySessions: StudySession[];
    skills: SkillItem[];
  };
  career: {
    goals: { id: string; title: string; horizon: string; done: boolean }[];
    projects: CareerProject[];
    applications: JobApplication[];
    interviewNotes: string;
  };
  peaceSessions: PeaceSession[];
  memories: MemoryItem[];
  focusSessions: FocusSession[];
  activeTimer: ActiveTimerState | null;
  focusSessionsCompleted: number;
  namajLogs: Record<string, NamajDayLog>;
  activityTargets: ActivityTarget[];
  manualActivityLogs: ManualActivityLog[];
  garden: GardenState;
  lastUpdated: string;
}
