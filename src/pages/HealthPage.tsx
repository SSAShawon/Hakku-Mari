import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Droplets, Minus, Plus, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useUniverse } from '../hooks/useUniverse';
import { calculateSleepDurationHours, formatHoursMinutes } from '../services/calculations';
import type { WorkoutEntry } from '../types/universe';
import {
  PageHeader,
  ProgressBar,
  SectionTitle,
  SegmentedTabs,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

type HealthTab = 'water' | 'sleep' | 'fitness' | 'body';

export function HealthPage() {
  const {
    state,
    todayKey,
    pourWaterGlass,
    removeLastWaterGlass,
    setWaterSettings,
    logSleep,
    addWorkout,
    deleteWorkout,
    addBodyMetric,
  } = useUniverse();

  const [tab, setTab] = useState<HealthTab>('water');
  const [pouring, setPouring] = useState(false);

  const water = state.waterLogs[todayKey] ?? {
    date: todayKey,
    glasses: 0,
    mlPerGlass: 250,
    goalGlasses: 8,
    entries: [],
  };
  const waterPct = Math.min(100, Math.round((water.glasses / Math.max(1, water.goalGlasses)) * 100));

  const [glassSize, setGlassSize] = useState(String(water.mlPerGlass));
  const [goalGlasses, setGoalGlasses] = useState(String(water.goalGlasses));

  const latestSleep = state.sleepLogs[0];
  const [bedtime, setBedtime] = useState(latestSleep?.bedtime ?? '23:00');
  const [wakeTime, setWakeTime] = useState(latestSleep?.wakeTime ?? '07:00');
  const [sleepQuality, setSleepQuality] = useState<1 | 2 | 3 | 4 | 5>(latestSleep?.quality ?? 4);
  const [sleepNote, setSleepNote] = useState('');
  const previewDuration = useMemo(() => calculateSleepDurationHours(bedtime, wakeTime), [bedtime, wakeTime]);

  const moonProgress = Math.min(1, Math.max(0, (previewDuration - 4) / 6));
  const moonAngle = Math.PI - moonProgress * Math.PI;
  const moonX = 160 + Math.cos(moonAngle) * 116;
  const moonY = 148 - Math.sin(moonAngle) * 102;

  const [woType, setWoType] = useState<WorkoutEntry['type']>('Running');
  const [woMins, setWoMins] = useState('30');
  const [woDist, setWoDist] = useState('');
  const [woReps, setWoReps] = useState('');

  const [weightKg, setWeightKg] = useState(String(state.bodyMetrics.at(-1)?.weightKg ?? 68.9));
  const [waistCm, setWaistCm] = useState(String(state.bodyMetrics.at(-1)?.waistCm ?? 79.5));
  const [restingHr, setRestingHr] = useState(String(state.bodyMetrics.at(-1)?.restingHr ?? 58));

  const handlePour = () => {
    setPouring(true);
    pourWaterGlass();
    window.setTimeout(() => setPouring(false), 600);
  };

  const waterHistory = useMemo(
    () =>
      Object.values(state.waterLogs)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-7)
        .map((w) => ({
          day: new Date(`${w.date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' }),
          glasses: w.glasses,
        })),
    [state.waterLogs]
  );

  const workoutChartData = useMemo(() => {
    const map: Record<string, number> = {};
    for (const w of state.workouts) {
      map[w.type] = (map[w.type] ?? 0) + w.durationMinutes;
    }
    return Object.entries(map).map(([type, minutes]) => ({ type, minutes }));
  }, [state.workouts]);

  return (
    <div className="space-y-8 md:space-y-10">
      <PageHeader
        eyebrow="Vitality & night rhythm"
        title="My Health"
        subtitle="Gentle measures for daily hydration, moonlit rest, movement rhythm, and steady vitality."
        action={
          <SegmentedTabs
            options={[
              { value: 'water', label: 'Hydration' },
              { value: 'sleep', label: 'Sleep' },
              { value: 'fitness', label: 'Movement' },
              { value: 'body', label: 'Biometrics' },
            ]}
            value={tab}
            onChange={setTab}
            ariaLabel="Health tracker sections"
          />
        }
      />

      {/* WATER SECTION */}
      {tab === 'water' && (
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <SurfaceCard framed className="lg:col-span-5 p-8 flex flex-col items-center text-center relative overflow-hidden">
            <span className="specimen-label text-lavender-deep dark:text-[#9DBCD0] mb-2">
              Lunar dew orb
            </span>
            <div className="relative w-56 h-56 flex items-center justify-center my-1">
              {pouring && (
                <motion.div
                  initial={{ scaleY: 0, opacity: 0.9 }}
                  animate={{ scaleY: 1, opacity: 0 }}
                  transition={{ duration: 0.55 }}
                  style={{ transformOrigin: 'top center' }}
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-1 h-16 rounded-full bg-gradient-to-b from-[#F0EDF6] to-[#9DBCD0] z-10"
                />
              )}
              <svg viewBox="0 0 220 220" className="w-56 h-56" aria-label={`Hydration orb ${waterPct}% full`}>
                <defs>
                  <clipPath id="lunarOrbClip">
                    <circle cx="110" cy="110" r="68" />
                  </clipPath>
                  <linearGradient id="moonOrbFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#A8C7B7" stopOpacity="0.88" />
                    <stop offset="48%" stopColor="#9DBCD0" stopOpacity="0.88" />
                    <stop offset="100%" stopColor="#6D5D9B" stopOpacity="0.85" />
                  </linearGradient>
                  <radialGradient id="orbAura" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#9DBCD0" stopOpacity="0.28" />
                    <stop offset="70%" stopColor="#A99ACD" stopOpacity="0.08" />
                    <stop offset="100%" stopColor="#A99ACD" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Ambient halo */}
                <circle cx="110" cy="110" r="98" fill="url(#orbAura)" />

                {/* Fine astrolabe orbital arcs */}
                <ellipse
                  cx="110"
                  cy="110"
                  rx="94"
                  ry="32"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.22"
                  strokeWidth="0.9"
                  transform="rotate(-18 110 110)"
                  className="text-lavender-deep dark:text-[#9DBCD0]"
                />
                <circle
                  cx="110"
                  cy="110"
                  r="82"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.16"
                  strokeDasharray="2 5"
                  strokeWidth="1"
                  className="text-midnight dark:text-[#F0EDF6]"
                />
                <circle cx="29" cy="96" r="2.2" fill="#9DBCD0" fillOpacity="0.8" />
                <circle cx="192" cy="126" r="1.8" fill="#D8A9BD" fillOpacity="0.75" />

                {/* Glass sphere water fill */}
                <g clipPath="url(#lunarOrbClip)">
                  <rect x="30" y="30" width="160" height="160" fill="rgba(157,188,208,0.11)" />
                  <motion.rect
                    x="30"
                    width="160"
                    height="160"
                    initial={false}
                    animate={{ y: 178 - (waterPct / 100) * 136 }}
                    transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                    fill="url(#moonOrbFill)"
                  />
                  <motion.ellipse
                    cx="110"
                    rx="72"
                    ry="7.5"
                    initial={false}
                    animate={{ cy: 178 - (waterPct / 100) * 136 }}
                    transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                    fill="#EBF3F8"
                    fillOpacity="0.62"
                  />
                  {/* Curved inner glass highlight */}
                  <path
                    d="M66 78 C74 58, 92 48, 112 48"
                    fill="none"
                    stroke="#F7F5FC"
                    strokeOpacity="0.55"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </g>

                {/* Delicate glass rim */}
                <circle
                  cx="110"
                  cy="110"
                  r="68"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  className="text-midnight/32 dark:text-[#F0EDF6]/38"
                />

                {/* Percentage readout centered inside orb with strong contrast against water */}
                <text
                  x="110"
                  y="118"
                  textAnchor="middle"
                  fontSize="24"
                  fontFamily="Fraunces, Georgia, serif"
                  className={waterPct > 52 ? 'fill-[#141326]' : 'fill-midnight dark:fill-[#F0EDF6]'}
                >
                  {waterPct}%
                </text>
              </svg>
            </div>

            <p className="mt-1 font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] tabular-nums">
              {water.glasses} / {water.goalGlasses} glasses
            </p>
            <p className="font-mono text-[11px] text-ink-muted dark:text-[#C3BFD4] mt-1 tabular-nums">
              {water.glasses * water.mlPerGlass} ML · {water.mlPerGlass} ML EACH
            </p>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={handlePour}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Pour a glass
              </button>
              <button
                type="button"
                onClick={removeLastWaterGlass}
                disabled={water.glasses <= 0}
                aria-label="Remove last glass"
                className="p-2.5 rounded-lg border border-midnight/18 text-midnight hover:bg-lavender/12 disabled:opacity-40 dark:border-[#F0EDF6]/20 dark:text-[#F0EDF6] cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
            </div>
          </SurfaceCard>

          <div className="lg:col-span-7 space-y-8">
            <section>
              <SectionTitle index="Cadence" title="Weekly hydration" meta="Glasses poured over the past seven days" />
              <SurfaceCard className="p-5">
                <div className="h-[200px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={waterHistory} margin={{ top: 10, right: 8, left: -24, bottom: 0 }}>
                      <CartesianGrid stroke="rgba(169,154,205,0.16)" vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#7B7793' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#7B7793' }} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Bar dataKey="glasses" fill="#9DBCD0" radius={[4, 4, 0, 0]} maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </SurfaceCard>
            </section>

            <section>
              <SectionTitle index="Calibration" title="Vessel & daily goal" />
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">
                    Glass volume (ml)
                  </label>
                  <input
                    type="number"
                    min={100}
                    max={1000}
                    value={glassSize}
                    onChange={(e) => setGlassSize(e.target.value)}
                    className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">
                    Daily target (glasses)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={goalGlasses}
                    onChange={(e) => setGoalGlasses(e.target.value)}
                    className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] font-mono tabular-nums"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaterSettings(Number(glassSize) || 250, Number(goalGlasses) || 8)}
                className="px-4 py-2 rounded-lg border border-midnight/20 text-midnight text-xs font-medium hover:bg-lavender/12 dark:border-[#9DBCD0]/40 dark:text-[#F0EDF6] cursor-pointer"
              >
                Save hydration target
              </button>

              {water.entries.length > 0 && (
                <div className="mt-6 pt-4 border-t border-midnight/12 dark:border-[#F0EDF6]/12">
                  <p className="specimen-label text-ink-muted dark:text-[#C3BFD4] mb-2">Today's pours</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                    {water.entries.map((e) => (
                      <span
                        key={e.id}
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-soft dark:text-[#C3BFD4] tabular-nums"
                      >
                        <Droplets className="w-3 h-3 text-moon-deep dark:text-[#9DBCD0]" />
                        {e.time} ({e.ml} ml)
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* SLEEP SECTION */}
      {tab === 'sleep' && (
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6 p-7 sm:p-9 rounded-2xl border border-[#A99ACD]/30 bg-gradient-to-b from-[#17162A] via-[#25243F] to-[#342B4F] text-[#F0EDF6]">
            <span className="block specimen-label text-[#9DBCD0]">Lunar rest arc</span>
            <svg viewBox="0 0 320 185" className="w-full max-w-[350px] mx-auto my-3" aria-label={`Sleep duration ${formatHoursMinutes(previewDuration)}`}>
              {[[42, 34], [90, 22], [156, 18], [228, 30], [274, 52], [66, 78], [250, 88]].map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r={i % 2 === 0 ? 1.4 : 0.9} fill="#F0EDF6" fillOpacity="0.65" />
              ))}
              <path
                d="M44 148 A116 102 0 0 1 276 148"
                fill="none"
                stroke="#9DBCD0"
                strokeOpacity="0.4"
                strokeDasharray="3 6"
                strokeWidth="1"
              />
              <line x1="20" y1="148" x2="300" y2="148" stroke="#F0EDF6" strokeOpacity="0.22" strokeWidth="0.9" />
              <motion.g
                initial={false}
                animate={{ x: moonX, y: moonY }}
                transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
              >
                <circle r="22" fill="#9DBCD0" fillOpacity="0.18" />
                <circle r="12" fill="#F0EDF6" />
                <circle cx="5" cy="-4" r="10" fill="#25243F" />
              </motion.g>
              <text x="44" y="168" fill="#C3BFD4" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">4H</text>
              <text x="160" y="168" fill="#C3BFD4" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">7H</text>
              <text x="276" y="168" fill="#C3BFD4" fontSize="9.5" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">10H</text>
            </svg>
            <div className="text-center">
              <p className="font-serif-display text-5xl tabular-nums text-[#F0EDF6]">
                {formatHoursMinutes(previewDuration)}
              </p>
              <p className="font-mono text-[11px] text-[#C3BFD4] mt-2 tabular-nums">
                {bedtime} → {wakeTime} · QUALITY {sleepQuality}/5
              </p>
            </div>
          </div>

          <section className="lg:col-span-6 space-y-5">
            <SectionTitle index="Rest Log" title="Record sleep" meta="Adjust bedtime and waking hours to glide the crescent moon" />
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Bedtime</label>
                <input
                  type="time"
                  value={bedtime}
                  onChange={(e) => setBedtime(e.target.value)}
                  className="w-full font-mono rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
                />
              </div>
              <div>
                <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Wake time</label>
                <input
                  type="time"
                  value={wakeTime}
                  onChange={(e) => setWakeTime(e.target.value)}
                  className="w-full font-mono rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1.5">Rest quality</label>
              <div className="flex gap-2">
                {([1, 2, 3, 4, 5] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setSleepQuality(q)}
                    className={`flex-1 py-2 rounded-lg border font-mono text-xs tabular-nums cursor-pointer transition-colors ${
                      sleepQuality === q
                        ? 'bg-midnight border-midnight text-cloud dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                        : 'border-midnight/16 text-ink-muted dark:border-[#F0EDF6]/18 dark:text-[#C3BFD4]'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              value={sleepNote}
              onChange={(e) => setSleepNote(e.target.value)}
              placeholder="Optional morning note..."
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            />
            <button
              type="button"
              onClick={() => {
                logSleep({ date: todayKey, bedtime, wakeTime, quality: sleepQuality, notes: sleepNote.trim() || undefined });
                setSleepNote('');
              }}
              className="px-5 py-2.5 rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
            >
              Save tonight's log
            </button>

            <div className="pt-4 border-t border-midnight/12 dark:border-[#F0EDF6]/12 divide-y divide-midnight/8 dark:divide-[#F0EDF6]/8">
              {state.sleepLogs.slice(0, 5).map((s) => (
                <div key={s.id} className="py-2 flex items-center justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-midnight dark:text-[#F0EDF6]">{s.date}</span>
                  <span className="text-ink-muted dark:text-[#C3BFD4]">
                    {s.bedtime} → {s.wakeTime} · {formatHoursMinutes(s.durationHours)} · Q{s.quality}/5
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* FITNESS SECTION */}
      {tab === 'fitness' && (
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-8">
            <section>
              <SectionTitle index="Movement" title="Record movement" meta="Every walk, run, and quiet stretch belongs here" />
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addWorkout({
                    date: todayKey,
                    type: woType,
                    durationMinutes: Math.max(1, Number(woMins) || 20),
                    distanceKm: woDist ? Number(woDist) : undefined,
                    reps: woReps ? Number(woReps) : undefined,
                  });
                  setWoDist('');
                  setWoReps('');
                }}
                className="grid sm:grid-cols-4 gap-3"
              >
                <select
                  value={woType}
                  onChange={(e) => setWoType(e.target.value as WorkoutEntry['type'])}
                  className="rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
                >
                  {['Walking', 'Running', 'Push-ups', 'Strength', 'Yoga', 'Cycling', 'Mobility'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={woMins}
                  onChange={(e) => setWoMins(e.target.value)}
                  placeholder="Minutes"
                  className="font-mono rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
                />
                <input
                  type="number"
                  step="0.1"
                  value={woDist}
                  onChange={(e) => setWoDist(e.target.value)}
                  placeholder="Distance (km)"
                  className="font-mono rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] py-2 cursor-pointer"
                >
                  Add session
                </button>
              </form>
            </section>

            <section>
              <SectionTitle index="History" title="Workout log" meta={`${state.workouts.length} recent entries`} />
              <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
                {state.workouts.map((w) => (
                  <li key={w.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6]">{w.type}</p>
                      <p className="font-mono text-[10.5px] text-ink-muted dark:text-[#C3BFD4] tabular-nums">
                        {w.date} · {w.durationMinutes} min
                        {w.distanceKm ? ` · ${w.distanceKm} km` : ''}
                        {w.reps ? ` · ${w.reps} reps` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteWorkout(w.id)}
                      aria-label={`Remove ${w.type} workout`}
                      className="p-1.5 text-ink-muted hover:text-rose-deep dark:hover:text-[#D8A9BD] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="lg:col-span-5 space-y-8">
            <section>
              <SectionTitle title="Minutes by discipline" />
              <SurfaceCard className="p-5">
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={workoutChartData} margin={{ top: 10, right: 8, left: -24, bottom: 0 }}>
                      <CartesianGrid stroke="rgba(169,154,205,0.16)" vertical={false} strokeDasharray="3 3" />
                      <XAxis dataKey="type" tick={{ fontSize: 11, fill: '#7B7793' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#7B7793' }} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Bar dataKey="minutes" fill="#A99ACD" radius={[4, 4, 0, 0]} maxBarSize={38} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </SurfaceCard>
            </section>

            <section>
              <SectionTitle title="Personal records" />
              <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
                {state.personalRecords.map((pr) => (
                  <li key={pr.id} className="py-2.5 flex items-baseline justify-between">
                    <span className="text-sm text-ink-soft dark:text-[#C3BFD4]">{pr.label}</span>
                    <span className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums">
                      {pr.value}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      {/* BODY SECTION */}
      {tab === 'body' && (
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <section className="lg:col-span-7">
            <SectionTitle index="Trend" title="Body weight record" meta="Long-horizon direction (kg)" />
            <SurfaceCard className="p-5">
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={state.bodyMetrics} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(169,154,205,0.16)" vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="date" tickFormatter={(d) => String(d).slice(5)} tick={{ fontSize: 11, fill: '#7B7793' }} axisLine={false} tickLine={false} />
                    <YAxis domain={['dataMin - 1', 'dataMax + 1']} tick={{ fontSize: 11, fill: '#7B7793' }} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="weightKg" stroke="#6D5D9B" strokeWidth={2} dot={{ r: 3.5, fill: '#9DBCD0', stroke: '#25243F' }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </SurfaceCard>
          </section>

          <section className="lg:col-span-5 space-y-5">
            <SectionTitle index="Measurement" title="Log biometrics" />
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Weight</label>
                <input
                  type="number"
                  step="0.1"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full font-mono rounded-lg px-2.5 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
                />
              </div>
              <div>
                <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Waist</label>
                <input
                  type="number"
                  step="0.1"
                  value={waistCm}
                  onChange={(e) => setWaistCm(e.target.value)}
                  className="w-full font-mono rounded-lg px-2.5 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
                />
              </div>
              <div>
                <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Rest HR</label>
                <input
                  type="number"
                  value={restingHr}
                  onChange={(e) => setRestingHr(e.target.value)}
                  className="w-full font-mono rounded-lg px-2.5 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => addBodyMetric(Number(weightKg) || 68.9, Number(waistCm) || undefined, Number(restingHr) || undefined)}
              className="px-4 py-2 rounded-lg bg-midnight text-cloud text-xs font-medium dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              Save measurement
            </button>

            <div className="pt-4 border-t border-midnight/12 dark:border-[#F0EDF6]/12 space-y-3">
              <p className="specimen-label text-ink-muted dark:text-[#C3BFD4]">Milestones</p>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs tabular-nums">
                  <span className="text-midnight dark:text-[#F0EDF6]">Resting heart rate under 60 bpm</span>
                  <span className="font-mono text-[10px] text-mint-deep dark:text-[#A8C7B7]">REACHED</span>
                </div>
                <ProgressBar value={100} tone="sage" />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs tabular-nums">
                  <span className="text-midnight dark:text-[#F0EDF6]">6 weeks consistent check-ins</span>
                  <span className="font-mono text-[10px] text-ink-muted dark:text-[#C3BFD4]">{Math.min(6, state.bodyMetrics.length)} / 6</span>
                </div>
                <ProgressBar value={(state.bodyMetrics.length / 6) * 100} tone="lavender" />
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
