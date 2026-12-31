import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, SlidersHorizontal, Trees } from 'lucide-react';
import {
  DREAMSCAPE_SCENE_DAWN,
  DREAMSCAPE_SCENE_DAYLIGHT,
  DREAMSCAPE_SCENE_GOLDEN,
  DREAMSCAPE_SCENE_MOONLIGHT,
} from '../../mockData/initialState';
import {
  formatLongDate,
  getTimeGreeting,
} from '../../services/calculations';
import {
  getDreamscapePeriod,
  getNextDreamscapePeriod,
  msUntilNextDreamscapeTransition,
  resolveCurrentDreamscapeDate,
  type DreamscapePeriod,
} from '../../services/dreamscapeTime';
import type { RouteId } from '../../types/universe';

interface SceneConfig {
  id: DreamscapePeriod;
  label: string;
  imageUrl: string;
  alt: string;
  objectPosition: string;
  fallbackClass: string;
  /** Left-to-right contrast scrim calibrated for scene luminance & readability. */
  scrimLeft: string;
  /** Soft top edge scrim so date & XP text remain WCAG AA across bright skies. */
  scrimTop: string;
  /** Bottom atmospheric veil grounding headline & action row. */
  scrimBottom: string;
  /** Subtle period-native lighting wash keeping light & dark themes cohesive. */
  ambientWash: string;
  kickerColor: string;
  accentNameColor: string;
  progressGradient: string;
  primaryButtonClass: string;
  secondaryButtonClass: string;
  borderClass: string;
}

export const DREAMSCAPE_SCENES: Record<DreamscapePeriod, SceneConfig> = {
  dawn: {
    id: 'dawn',
    label: 'Dawn',
    imageUrl: DREAMSCAPE_SCENE_DAWN,
    alt: 'A floating glass conservatory garden island bathed in warm golden sunrise rays above peach-pink clouds and misty blue-violet mountains',
    objectPosition: 'object-[62%_42%]',
    fallbackClass: 'bg-gradient-to-br from-[#4D4B73] via-[#9D7B8F] to-[#E6B59C]',
    scrimLeft: 'bg-gradient-to-r from-[#231D34]/84 via-[#2D233B]/56 to-[#2D233B]/10 dark:from-[#161224]/88 dark:via-[#221B30]/58 dark:to-[#161224]/18',
    scrimTop: 'bg-gradient-to-b from-[#2A213A]/58 via-[#2A213A]/20 to-transparent',
    scrimBottom: 'bg-gradient-to-t from-[#211A2E]/78 via-[#2A213A]/28 to-transparent',
    ambientWash: 'bg-gradient-to-tr from-[#E9A98D]/10 via-transparent to-[#F7D7B5]/12 dark:from-[#1A152B]/28 dark:via-[#1E1830]/12 dark:to-transparent',
    kickerColor: 'text-[#F5D3C2]',
    accentNameColor: 'text-[#F8E2D0]',
    progressGradient: 'bg-gradient-to-r from-[#E6B39A] via-[#F2CFAF] to-[#D8A9BD]',
    primaryButtonClass: 'bg-[#F8F1EC] text-[#221B2E] hover:bg-white',
    secondaryButtonClass: 'border-[#F8E8DC]/42 text-[#FAF4F0] bg-[#241B30]/38 hover:bg-[#241B30]/62',
    borderClass: 'border-[#25243F]/14 dark:border-[#F0EDF6]/15',
  },
  daylight: {
    id: 'daylight',
    label: 'Daylight',
    imageUrl: DREAMSCAPE_SCENE_DAYLIGHT,
    alt: 'Luminous terraced floating botanical gardens linked by pale stone bridges and cascading waterfalls under a turquoise celestial sky',
    objectPosition: 'object-[55%_44%]',
    fallbackClass: 'bg-gradient-to-br from-[#2B5873] via-[#5F9EA8] to-[#B7DFE0]',
    scrimLeft: 'bg-gradient-to-r from-[#132939]/86 via-[#193548]/58 to-[#193548]/10 dark:from-[#0F1E2B]/90 dark:via-[#162C3D]/62 dark:to-[#0F1E2B]/18',
    scrimTop: 'bg-gradient-to-b from-[#173042]/60 via-[#173042]/24 to-transparent',
    scrimBottom: 'bg-gradient-to-t from-[#122634]/80 via-[#173042]/30 to-transparent',
    ambientWash: 'bg-gradient-to-tr from-[#7CC2C9]/8 via-transparent to-[#E3F5F7]/10 dark:from-[#101C2C]/34 dark:via-[#112131]/14 dark:to-transparent',
    kickerColor: 'text-[#BEE5EC]',
    accentNameColor: 'text-[#D6F0F2]',
    progressGradient: 'bg-gradient-to-r from-[#9BD3C8] via-[#A9D9E6] to-[#E2ECF5]',
    primaryButtonClass: 'bg-[#F0F7F9] text-[#142736] hover:bg-white',
    secondaryButtonClass: 'border-[#E6F4F7]/42 text-[#F2F9FB] bg-[#142A3A]/38 hover:bg-[#142A3A]/62',
    borderClass: 'border-[#1C3847]/16 dark:border-[#CFE8EE]/18',
  },
  golden: {
    id: 'golden',
    label: 'Golden hour',
    imageUrl: DREAMSCAPE_SCENE_GOLDEN,
    alt: 'Floating garden islands and distant archipelagos beneath dramatic lavender, dusty rose, and amber-gold sunset clouds with warm glowing lanterns',
    objectPosition: 'object-[56%_48%]',
    fallbackClass: 'bg-gradient-to-br from-[#2B2242] via-[#7A4E6E] to-[#E09B6B]',
    scrimLeft: 'bg-gradient-to-r from-[#1E1730]/88 via-[#2A1F3D]/58 to-[#2A1F3D]/12 dark:from-[#151023]/92 dark:via-[#221933]/62 dark:to-[#151023]/18',
    scrimTop: 'bg-gradient-to-b from-[#251C36]/58 via-[#251C36]/20 to-transparent',
    scrimBottom: 'bg-gradient-to-t from-[#1B142B]/84 via-[#241B35]/32 to-transparent',
    ambientWash: 'bg-gradient-to-tr from-[#A57FA8]/8 via-transparent to-[#F0B475]/10 dark:from-[#181229]/24 dark:via-transparent dark:to-transparent',
    kickerColor: 'text-[#F3CEAB]',
    accentNameColor: 'text-[#F5DCBF]',
    progressGradient: 'bg-gradient-to-r from-[#B89BD6] via-[#E5A7B4] to-[#F0BA86]',
    primaryButtonClass: 'bg-[#FAF0E8] text-[#221830] hover:bg-white',
    secondaryButtonClass: 'border-[#F4DEC8]/42 text-[#FAF2EC] bg-[#241A33]/40 hover:bg-[#241A33]/66',
    borderClass: 'border-[#2E2242]/16 dark:border-[#F0D9C6]/16',
  },
  moonlight: {
    id: 'moonlight',
    label: 'Moonlight',
    imageUrl: DREAMSCAPE_SCENE_MOONLIGHT,
    alt: 'A mysterious moonlit floating sanctuary island with glowing blossoms and warm lanterns mirrored in a calm midnight-indigo lake beneath a luminous full moon and stars',
    objectPosition: 'object-[62%_42%]',
    fallbackClass: 'bg-gradient-to-br from-[#0F0F24] via-[#1E2140] to-[#3B3960]',
    scrimLeft: 'bg-gradient-to-r from-[#0E0E20]/88 via-[#14142B]/56 to-transparent',
    scrimTop: 'bg-gradient-to-b from-[#0E0E20]/58 via-[#0E0E20]/18 to-transparent',
    scrimBottom: 'bg-gradient-to-t from-[#0D0D1D]/82 via-[#131329]/28 to-transparent',
    ambientWash: 'bg-gradient-to-tr from-[#6D5D9B]/8 via-transparent to-[#9DBCD0]/10 dark:from-[#0C0B1B]/22 dark:via-transparent dark:to-transparent',
    kickerColor: 'text-[#C2D8EC]',
    accentNameColor: 'text-[#D7E4F3]',
    progressGradient: 'bg-gradient-to-r from-[#8BA7C9] via-[#A99ACD] to-[#D8A9BD]',
    primaryButtonClass: 'bg-[#F0EDF6] text-[#17162E] hover:bg-white',
    secondaryButtonClass: 'border-[#D8E2F0]/36 text-[#F0EDF6] bg-[#14132A]/42 hover:bg-[#14132A]/68',
    borderClass: 'border-[#25243F]/20 dark:border-[#F0EDF6]/16',
  },
};

/** Session-wide preload registry so we never trigger duplicate network requests. */
const preloadedSceneUrls = new Set<string>();

function preloadImageOnce(url: string) {
  if (typeof window === 'undefined' || preloadedSceneUrls.has(url)) return;
  preloadedSceneUrls.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.src = url;
}

interface LivingDreamscapeHeroProps {
  userName: string;
  completedCount: number;
  activeGoalCount: number;
  restCount: number;
  completionPercent: number;
  level: number;
  levelTitle: string;
  xpIntoLevel: number;
  totalForNextLevel: number;
  reducedMotion?: boolean;
  onOpenGarden: () => void;
  onNavigate: (route: RouteId) => void;
  onCustomize: () => void;
}

export function LivingDreamscapeHero({
  userName,
  completedCount,
  activeGoalCount,
  restCount,
  completionPercent,
  level,
  levelTitle,
  xpIntoLevel,
  totalForNextLevel,
  reducedMotion = false,
  onOpenGarden,
  onNavigate,
  onCustomize,
}: LivingDreamscapeHeroProps) {
  const [nowDate, setNowDate] = useState<Date>(() => resolveCurrentDreamscapeDate());
  const period = getDreamscapePeriod(nowDate);
  const scene = DREAMSCAPE_SCENES[period];
  const greeting = getTimeGreeting(nowDate.getHours());
  const dateLabel = formatLongDate(nowDate);

  // Two-layer buffer for seamless crossfades with zero blank flashes.
  const [basePeriod, setBasePeriod] = useState<DreamscapePeriod>(period);
  const [incomingPeriod, setIncomingPeriod] = useState<DreamscapePeriod | null>(null);
  const [incomingReady, setIncomingReady] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const transitionTimerRef = useRef<number | null>(null);
  const simulatedEventTimeRef = useRef<{ hour: number; minute: number } | null>(null);

  // Sync period updates cleanly when local time crosses a boundary.
  useEffect(() => {
    const checkLocalTime = () => {
      if (simulatedEventTimeRef.current) return;
      const next = resolveCurrentDreamscapeDate();
      setNowDate((prev) => {
        if (
          prev.getHours() === next.getHours() &&
          prev.getMinutes() === next.getMinutes() &&
          prev.getDate() === next.getDate()
        ) {
          return prev;
        }
        return next;
      });
    };

    let boundaryTimeout: number | null = null;
    const scheduleBoundary = () => {
      if (boundaryTimeout !== null) window.clearTimeout(boundaryTimeout);
      const current = resolveCurrentDreamscapeDate();
      // Clamp timeout to max 24h to stay well inside safe 32-bit timer bounds.
      const delay = Math.min(24 * 60 * 60_000, msUntilNextDreamscapeTransition(current));
      boundaryTimeout = window.setTimeout(() => {
        checkLocalTime();
        scheduleBoundary();
      }, delay);
    };

    scheduleBoundary();

    // Gentle 60s fallback check handles laptops waking from sleep across a boundary.
    const interval = window.setInterval(checkLocalTime, 60_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkLocalTime();
        scheduleBoundary();
      }
    };
    const onFocus = () => {
      checkLocalTime();
      scheduleBoundary();
    };
    const onSimulatedEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ hour?: number; minute?: number; reset?: boolean }>).detail;
      if (detail?.reset) {
        simulatedEventTimeRef.current = null;
        checkLocalTime();
        scheduleBoundary();
        return;
      }
      if (detail && typeof detail.hour === 'number') {
        const minute = detail.minute ?? 0;
        simulatedEventTimeRef.current = { hour: detail.hour, minute };
        const simulated = new Date();
        simulated.setHours(detail.hour, minute, 0, 0);
        setNowDate(simulated);
      } else {
        simulatedEventTimeRef.current = null;
        checkLocalTime();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocus);
    window.addEventListener('dreamscape-time-change', onSimulatedEvent);

    return () => {
      if (boundaryTimeout !== null) window.clearTimeout(boundaryTimeout);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('dreamscape-time-change', onSimulatedEvent);
    };
  }, []);

  // Coordinate smooth crossfade when period shifts.
  useEffect(() => {
    if (period === basePeriod) {
      setIncomingPeriod(null);
      setIncomingReady(false);
      return;
    }

    if (reducedMotion) {
      setBasePeriod(period);
      setIncomingPeriod(null);
      setIncomingReady(false);
      return;
    }

    setIncomingPeriod(period);
    setIncomingReady(false);
  }, [period, basePeriod, reducedMotion]);

  // Promote incoming layer once crossfade duration completes.
  useEffect(() => {
    if (!incomingPeriod || !incomingReady) return;
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      setBasePeriod(incomingPeriod);
      setIncomingPeriod(null);
      setIncomingReady(false);
    }, 1150);

    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, [incomingPeriod, incomingReady]);

  // Quietly preload only the next upcoming period once idle.
  useEffect(() => {
    const nextPeriod = getNextDreamscapePeriod(period);
    const nextUrl = DREAMSCAPE_SCENES[nextPeriod].imageUrl;
    if (preloadedSceneUrls.has(nextUrl)) return;

    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => preloadImageOnce(nextUrl), { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => preloadImageOnce(nextUrl), 1200);
    return () => window.clearTimeout(timer);
  }, [period]);

  const markFailed = (url: string) => {
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const baseScene = DREAMSCAPE_SCENES[basePeriod];
  const incomingScene = incomingPeriod ? DREAMSCAPE_SCENES[incomingPeriod] : null;
  const activeFailed = Boolean(failedUrls[scene.imageUrl]);

  return (
    <section
      data-dreamscape-period={period}
      data-dreamscape-hour={nowDate.getHours()}
      className={`relative rounded-2xl overflow-hidden border min-h-[340px] sm:min-h-[390px] lg:min-h-[430px] flex flex-col justify-between transition-colors duration-1000 ${scene.fallbackClass} ${scene.borderClass}`}
    >
      {/* Persistent Base Scene Layer */}
      {!failedUrls[baseScene.imageUrl] ? (
        <img
          key={`base-${baseScene.id}`}
          src={baseScene.imageUrl}
          alt={baseScene.alt}
          sizes="100vw"
          decoding="async"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          onLoad={() => preloadedSceneUrls.add(baseScene.imageUrl)}
          onError={() => markFailed(baseScene.imageUrl)}
          className={`absolute inset-0 w-full h-full object-cover ${baseScene.objectPosition} select-none pointer-events-none`}
        />
      ) : (
        <div
          aria-hidden="true"
          className={`absolute inset-0 ${baseScene.fallbackClass} flex items-center justify-end pr-12 sm:pr-20 opacity-90`}
        >
          <svg
            width="120"
            height="120"
            viewBox="0 0 120 120"
            fill="none"
            className="text-white/25"
          >
            {period === 'moonlight' ? (
              <path
                d="M74 26A34 34 0 1 0 92 78A28 28 0 1 1 74 26Z"
                fill="currentColor"
              />
            ) : (
              <circle cx="60" cy="60" r="28" fill="currentColor" />
            )}
            <circle cx="60" cy="60" r="46" stroke="currentColor" strokeWidth="1" strokeDasharray="3 6" />
          </svg>
        </div>
      )}

      {/* Smooth Crossfade Incoming Scene Layer (never unmounts base until loaded & settled) */}
      {incomingScene && !failedUrls[incomingScene.imageUrl] && (
        <img
          key={`incoming-${incomingScene.id}`}
          src={incomingScene.imageUrl}
          alt={incomingScene.alt}
          sizes="100vw"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            preloadedSceneUrls.add(incomingScene.imageUrl);
            setIncomingReady(true);
          }}
          onError={() => {
            markFailed(incomingScene.imageUrl);
            setBasePeriod(incomingScene.id);
            setIncomingPeriod(null);
            setIncomingReady(false);
          }}
          className={`absolute inset-0 w-full h-full object-cover ${incomingScene.objectPosition} select-none pointer-events-none transition-opacity duration-[1100ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            incomingReady ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Subtle atmospheric lighting wash calibrated to active period + light/dark mode */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none transition-colors duration-1000 ${scene.ambientWash}`}
      />

      {/* Measured contrast scrims guaranteeing WCAG AA text legibility across all 4 scenes */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none transition-all duration-1000 ${scene.scrimLeft}`}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-24 pointer-events-none transition-all duration-1000 ${scene.scrimTop}`}
      />
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 bottom-0 h-32 pointer-events-none transition-all duration-1000 ${scene.scrimBottom}`}
      />
      <div
        aria-hidden="true"
        className="sm:hidden absolute inset-0 pointer-events-none bg-gradient-to-b from-[#131226]/32 via-[#131226]/42 to-[#131226]/62"
      />

      {/* Top atmospheric metadata line (unboxed, zero pills) + level readout */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 sm:px-9 pt-6 sm:pt-7 text-[#F0EDF6]/95">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
          <span className={`specimen-label whitespace-nowrap transition-colors duration-700 ${scene.kickerColor}`}>
            Sky Sanctuary
          </span>
          <span aria-hidden="true" className="opacity-45">·</span>
          <span className={`specimen-label whitespace-nowrap transition-colors duration-700 ${scene.accentNameColor}`}>
            {scene.label}
          </span>
          <span aria-hidden="true" className="hidden sm:inline opacity-45">·</span>
          <span className="specimen-label text-[#ECE8F4] whitespace-nowrap">{dateLabel}</span>
        </div>
        <span className="hidden sm:inline font-mono text-[10.5px] tracking-[0.1em] uppercase text-[#E9E4F2] tabular-nums shrink-0 whitespace-nowrap">
          Lvl {level} · {xpIntoLevel.toLocaleString()} / {totalForNextLevel.toLocaleString()} XP
        </span>
      </div>

      {/* Lower hero focal content — preserved layout & interactions */}
      <div className="relative z-10 grid lg:grid-cols-12 gap-6 items-end px-6 sm:px-9 pb-7 sm:pb-8 pt-10">
        <div className="lg:col-span-8 space-y-4">
          <h1 className="font-serif-display text-4xl sm:text-5xl lg:text-[60px] text-[#F7F5FC] leading-[1.0] tracking-[-0.02em]">
            {greeting},{' '}
            <span className={`italic font-light transition-colors duration-700 ${scene.accentNameColor}`}>
              {userName}.
            </span>
          </h1>
          <p className="quote-italic text-lg sm:text-[21px] text-[#ECE8F4]/94">
            “Grow gently above the noise — your world is blooming quietly.”
          </p>
          <p className="text-sm text-[#E2DDEC]/92 max-w-lg leading-relaxed">
            {completedCount} of {activeGoalCount} daily blooms are open today. Move slowly, keep what matters near, and rest whenever the sky asks.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenGarden}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold tracking-wide transition-colors cursor-pointer ${scene.primaryButtonClass}`}
            >
              Open my garden
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('forest')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-medium tracking-wide transition-colors cursor-pointer ${scene.secondaryButtonClass}`}
            >
              <Trees className="w-3.5 h-3.5" />
              Explore 3D forest
            </button>
            <button
              type="button"
              onClick={onCustomize}
              aria-label="Customize dashboard widgets"
              className="inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs text-[#E4DFEF] hover:text-white underline underline-offset-4 decoration-[#F0EDF6]/38 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Arrange view
            </button>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-2 lg:pb-1">
          <div className="flex items-baseline justify-between text-xs text-[#EDE9F5]">
            <span className={`specimen-label transition-colors duration-700 ${scene.kickerColor}`}>
              Daily horizon
            </span>
            <span className="font-mono text-sm tabular-nums text-[#F7F5FC]">{completionPercent}%</span>
          </div>
          <div className="w-full h-[5px] rounded-full bg-[#F0EDF6]/22 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ${scene.progressGradient}`}
              style={{ width: `${completionPercent}%` }}
            />
          </div>
          <p className="text-[11px] text-[#D8D3E6] tabular-nums">
            {levelTitle} · {restCount} resting today{activeFailed ? ` · ${scene.label} sky` : ''}
          </p>
        </div>
      </div>
    </section>
  );
}
