import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { DREAMSCAPE_LAKE_PEACE } from '../mockData/initialState';
import type { PeaceSession } from '../types/universe';
import { NamajTrackerPanel } from '../components/peace/NamajTrackerPanel';
import {
  BotanicalRule,
  PageHeader,
  SafeImage,
  SectionTitle,
  SegmentedTabs,
} from '../components/ui/BotanicalUI';

type PresetMode = '1m' | '5m' | 'custom';

export function PeacePage() {
  const { state, logPeaceSession } = useUniverse();

  const [preset, setPreset] = useState<PresetMode>('1m');
  const [customMins, setCustomMins] = useState(3);
  const [running, setRunning] = useState(false);

  const totalSeconds = preset === '1m' ? 60 : preset === '5m' ? 300 : Math.max(1, customMins) * 60;
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const [elapsedCycle, setElapsedCycle] = useState(0);

  useEffect(() => {
    setRunning(false);
    setSecondsLeft(totalSeconds);
    setElapsedCycle(0);
  }, [totalSeconds]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsedCycle((c) => (c + 1) % 12); // 4s inhale, 2s hold, 6s exhale
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          const kind: PeaceSession['kind'] =
            preset === '1m' ? 'Breathing' : preset === '5m' ? 'Meditation' : 'Custom Quiet';
          logPeaceSession(kind, Math.round(totalSeconds / 60), 'Completed calmly beside the moonlit lake.');
          return totalSeconds;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, preset, totalSeconds, logPeaceSession]);

  const phase = !running
    ? 'Ready when you are'
    : elapsedCycle < 4
    ? 'Inhale gently'
    : elapsedCycle < 6
    ? 'Hold softly'
    : 'Exhale slowly';

  const ringScale = !running ? 1 : elapsedCycle < 4 ? 1.18 : elapsedCycle < 6 ? 1.18 : 0.92;
  const formatted = `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`;
  const animDuration = elapsedCycle < 4 ? 3.8 : elapsedCycle < 6 ? 1.5 : 5.5;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-10 md:space-y-12">
      <PageHeader
        eyebrow="Devotion & stillness"
        title="My Peace"
        subtitle="Two quiet sanctuaries: your five daily prayers in the Namaj Tracker, and restorative breathing beside the moonlit lake."
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => scrollToSection('namaj-tracker-section')}
              className="px-3.5 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
            >
              Namaj Tracker
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('meditation-section')}
              className="px-3.5 py-2 rounded-lg border border-midnight/16 text-midnight text-xs font-medium hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] dark:hover:bg-[#2A2847] transition-colors cursor-pointer"
            >
              Meditation
            </button>
          </div>
        }
      />

      {/* 1. Namaj Tracker — dedicated five-daily-prayer section */}
      <div id="namaj-tracker-section" className="scroll-mt-20">
        <NamajTrackerPanel />
      </div>

      <BotanicalRule />

      {/* 2. Meditation — existing moonlit lake breathing sanctuary (preserved intact) */}
      <section id="meditation-section" className="scroll-mt-20 space-y-6">
        <SectionTitle
          index="Stillness"
          title="Meditation"
          meta="Breathe over still twilight water. Let each slow exhale drift softly toward the distant peaks."
          action={
            <SegmentedTabs
              options={[
                { value: '1m', label: '1-min breathing' },
                { value: '5m', label: '5-min meditation' },
                { value: 'custom', label: 'Custom timer' },
              ]}
              value={preset}
              onChange={setPreset}
              ariaLabel="Peace session length"
            />
          }
        />

        {/* Full-bleed Atmospheric Moonlit Lake Breathing Chamber */}
        <div className="relative rounded-2xl overflow-hidden border border-midnight/15 dark:border-[#F0EDF6]/16 min-h-[500px] sm:min-h-[540px] flex flex-col items-center justify-center px-6 py-12 text-center bg-[#18172E]">
        <SafeImage
          src={DREAMSCAPE_LAKE_PEACE}
          alt="A mirror-still moonlit lake wrapped in cool mist beneath a crescent moon and distant indigo mountains"
          className="absolute inset-0 w-full h-full object-cover object-center"
          accent="honey"
          fallbackTitle="Moonlit Lake"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#141326]/52"
        />

        <div className="relative z-10 flex flex-col items-center">
          {preset === 'custom' && !running && (
            <div className="mb-6 flex items-center gap-3 border-b border-[#F0EDF6]/30 pb-1.5">
              <label htmlFor="custom-peace-mins" className="specimen-label text-[#C6DAE8]">
                Duration (minutes)
              </label>
              <input
                id="custom-peace-mins"
                type="number"
                min={1}
                max={60}
                value={customMins}
                onChange={(e) => setCustomMins(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                className="w-16 bg-transparent font-mono text-sm text-center text-[#F0EDF6] outline-none tabular-nums"
              />
            </div>
          )}

          {/* Luminous Moonlit Ripple Breathing Rings */}
          <div className="relative w-64 h-64 sm:w-76 sm:h-76 flex items-center justify-center">
            <motion.svg
              viewBox="0 0 320 320"
              aria-hidden="true"
              animate={{ scale: ringScale }}
              transition={{ duration: animDuration, ease: 'easeInOut' }}
              className="absolute inset-0 w-full h-full"
            >
              <circle cx="160" cy="160" r="144" fill="none" stroke="#9DBCD0" strokeOpacity="0.22" strokeWidth="1" strokeDasharray="3 6" />
              <circle cx="160" cy="160" r="122" fill="none" stroke="#A99ACD" strokeOpacity="0.38" strokeWidth="1" />
              <circle cx="160" cy="160" r="102" fill="none" stroke="#F0EDF6" strokeOpacity="0.52" strokeWidth="0.9" />
              <circle cx="160" cy="160" r="88" fill="#A99ACD" fillOpacity="0.08" />
            </motion.svg>

            <motion.div
              animate={{ scale: running ? (elapsedCycle < 6 ? 1.05 : 0.96) : 1 }}
              transition={{ duration: animDuration, ease: 'easeInOut' }}
              className="relative w-36 h-36 sm:w-40 sm:h-40 rounded-full border border-[#F0EDF6]/32 bg-[#141326]/62 flex flex-col items-center justify-center"
            >
              <span className="font-mono text-[9.5px] tracking-[0.18em] uppercase text-[#C6DAE8] mb-1">
                Breath
              </span>
              <span className="font-serif-display text-4xl sm:text-[42px] text-[#F7F5FC] tabular-nums leading-none">
                {formatted}
              </span>
            </motion.div>
          </div>

          <p className="mt-6 font-serif-display italic text-3xl text-[#F7F5FC]">
            {phase}
          </p>
          <p className="mt-2 font-mono text-[10.5px] tracking-[0.14em] uppercase text-[#C6DAE8]">
            4s inhale · 2s hold · 6s exhale
          </p>

          <div className="mt-8 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setRunning((v) => !v)}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#F0EDF6] text-[#141326] text-xs font-semibold tracking-wide hover:bg-white transition-colors cursor-pointer"
            >
              {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {running ? 'Pause stillness' : 'Begin session'}
            </button>
            <button
              type="button"
              onClick={() => {
                setRunning(false);
                setSecondsLeft(totalSeconds);
                setElapsedCycle(0);
              }}
              aria-label="Reset breathing timer"
              className="p-2.5 rounded-lg border border-[#F0EDF6]/35 text-[#F0EDF6] bg-[#141326]/40 hover:bg-[#141326]/65 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        </div>
      </section>

      <BotanicalRule />

      <section className="max-w-3xl mx-auto">
        <SectionTitle
          index="Logbook"
          title="Quiet history"
          meta={`${state.peaceSessions.length} moments of stillness recorded`}
        />
        <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
          {state.peaceSessions.map((s) => (
            <li key={s.id} className="py-3.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5">
              <div>
                <span className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6]">
                  {s.kind}
                </span>
                {s.notes && (
                  <p className="quote-italic text-sm text-plum/85 dark:text-[#C3BFD4] mt-0.5">
                    {s.notes}
                  </p>
                )}
              </div>
              <span className="font-mono text-[10.5px] tracking-[0.08em] text-mist-muted dark:text-[#9DBCD0] tabular-nums shrink-0">
                {s.durationMinutes} MIN · {s.date}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-7 text-center quote-italic text-base text-plum/80 dark:text-[#C3BFD4]">
          “Stillness is not empty; it is filled with quiet clarity.”
        </p>
      </section>
    </div>
  );
}
