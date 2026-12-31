export type DreamscapePeriod = 'dawn' | 'daylight' | 'golden' | 'moonlight';

export const DREAMSCAPE_PERIOD_ORDER: readonly DreamscapePeriod[] = [
  'dawn',
  'daylight',
  'golden',
  'moonlight',
];

/**
 * Classifies a local Date (or 0–23 hour) into one of the four Dreamscape time periods:
 * - Dawn: 05:00–10:59
 * - Daylight: 11:00–15:59
 * - Golden Hour: 16:00–18:59
 * - Moonlight: 19:00–04:59
 */
export function getDreamscapePeriod(dateOrHour: Date | number = new Date()): DreamscapePeriod {
  const rawHour = typeof dateOrHour === 'number' ? dateOrHour : dateOrHour.getHours();
  const hour = ((Math.floor(rawHour) % 24) + 24) % 24;

  if (hour >= 5 && hour <= 10) return 'dawn';
  if (hour >= 11 && hour <= 15) return 'daylight';
  if (hour >= 16 && hour <= 18) return 'golden';
  return 'moonlight';
}

export function getNextDreamscapePeriod(period: DreamscapePeriod): DreamscapePeriod {
  const idx = DREAMSCAPE_PERIOD_ORDER.indexOf(period);
  return DREAMSCAPE_PERIOD_ORDER[(idx + 1) % DREAMSCAPE_PERIOD_ORDER.length];
}

/** Local boundary hours where the Dreamscape sky shifts to the next period. */
const TRANSITION_HOURS = [5, 11, 16, 19] as const;

/**
 * Returns the number of milliseconds until the next local-time scene transition
 * (05:00, 11:00, 16:00, or 19:00), plus a small buffer so the next check lands
 * cleanly inside the new period.
 */
export function msUntilNextDreamscapeTransition(now: Date = new Date()): number {
  const currentHour = now.getHours();
  const nextHour = TRANSITION_HOURS.find((h) => h > currentHour);

  const target = new Date(now);
  if (nextHour !== undefined) {
    target.setHours(nextHour, 0, 0, 250);
  } else {
    target.setDate(target.getDate() + 1);
    target.setHours(TRANSITION_HOURS[0], 0, 0, 250);
  }

  return Math.max(1000, target.getTime() - now.getTime());
}

const SIMULATED_PERIOD_HOURS: Record<DreamscapePeriod, number> = {
  dawn: 7,
  daylight: 13,
  golden: 17,
  moonlight: 22,
};

/**
 * Optional query-parameter override (`?dreamTime=dawn|daylight|golden|moonlight|HH:MM`)
 * for non-invasive previewing/verification without changing the device clock.
 * Returns null in normal usage so the browser's local timezone is always used.
 */
export function getSimulatedDateFromSearch(search: string, base: Date = new Date()): Date | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const raw = params.get('dreamTime')?.trim().toLowerCase();
  if (!raw) return null;

  const result = new Date(base);

  if (raw in SIMULATED_PERIOD_HOURS) {
    result.setHours(SIMULATED_PERIOD_HOURS[raw as DreamscapePeriod], 30, 0, 0);
    return result;
  }

  const timeMatch = /^(\d{1,2})(?::(\d{2}))?$/.exec(raw);
  if (timeMatch) {
    const hour = Number(timeMatch[1]);
    const minute = timeMatch[2] ? Number(timeMatch[2]) : 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      result.setHours(hour, minute, 0, 0);
      return result;
    }
  }

  return null;
}

/**
 * Checks whether a runtime override exists via URL query or a custom window event/global hook,
 * falling back to the browser's real local Date.
 */
export function resolveCurrentDreamscapeDate(base: Date = new Date()): Date {
  if (typeof window === 'undefined') return base;
  const simulated = getSimulatedDateFromSearch(window.location.search, base);
  return simulated ?? base;
}
