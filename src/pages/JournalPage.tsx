import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Edit3, Plus, Save, Search, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { DREAMSCAPE_LAKE_PEACE } from '../mockData/initialState';
import { countWords, estimateReadingMinutes } from '../services/metrics';
import { getOffsetDateKey } from '../services/calculations';
import type { JournalEntry, MoodType } from '../types/universe';
import {
  BotanicalRule,
  ConfirmDialog,
  CornerSprig,
  EmptyState,
  PageHeader,
  SafeImage,
  SegmentedTabs,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

const MOODS: { value: MoodType; label: string }[] = [
  { value: 'rough', label: 'Rough' },
  { value: 'low', label: 'Low' },
  { value: 'okay', label: 'Okay' },
  { value: 'good', label: 'Good' },
  { value: 'great', label: 'Great' },
];

export function JournalPage() {
  const {
    state,
    todayKey,
    saveJournalEntry,
    deleteJournalEntry,
    saveJournalDraft,
    saveDiaryPage,
    pushToast,
  } = useUniverse();

  const [mode, setMode] = useState<'write' | 'diary' | 'archive'>('write');
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [date, setDate] = useState(() => state.journalDraft?.date || todayKey);
  const [title, setTitle] = useState(() => state.journalDraft?.title || '');
  const [mood, setMood] = useState<MoodType>(() => state.journalDraft?.mood || 'good');
  const [energy, setEnergy] = useState<1 | 2 | 3 | 4 | 5>(() => state.journalDraft?.energy || 4);
  const [good1, setGood1] = useState(() => state.journalDraft?.goodThings?.[0] || '');
  const [good2, setGood2] = useState(() => state.journalDraft?.goodThings?.[1] || '');
  const [good3, setGood3] = useState(() => state.journalDraft?.goodThings?.[2] || '');
  const [areasToImprove, setAreasToImprove] = useState(() => state.journalDraft?.areasToImprove || '');
  const [tomorrowPriorities, setTomorrowPriorities] = useState(() => state.journalDraft?.tomorrowPriorities || '');
  const [body, setBody] = useState(() => state.journalDraft?.body || '');
  const [tagsInput, setTagsInput] = useState(() => state.journalDraft?.tagsInput || '');
  const [error, setError] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(() => state.journalDraft?.savedAt ?? null);
  const hydratedRef = useRef(false);

  // Diary state (one editable page per local calendar date)
  const [diaryDate, setDiaryDate] = useState(todayKey);
  const [diaryContent, setDiaryContent] = useState(() => state.diaryPages?.[todayKey]?.content ?? '');
  const [diarySavedAt, setDiarySavedAt] = useState<string | null>(() => state.diaryPages?.[todayKey]?.updatedAt ?? null);

  const [search, setSearch] = useState('');
  const [moodFilter, setMoodFilter] = useState<'all' | MoodType>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<JournalEntry | null>(null);

  const loadedDiaryDateRef = useRef<string>(diaryDate);
  // Sync Diary textarea strictly when switching date (never clobber active typing on unrelated state updates)
  useEffect(() => {
    if (loadedDiaryDateRef.current !== diaryDate) {
      const existing = state.diaryPages?.[diaryDate];
      setDiaryContent(existing?.content ?? '');
      setDiarySavedAt(existing?.updatedAt ?? null);
      loadedDiaryDateRef.current = diaryDate;
    }
  }, [diaryDate, state.diaryPages]);

  // Autosave Journal draft (debounced 500ms, only when creating a new entry)
  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      return;
    }
    if (editingId) return;
    const hasContent = Boolean(
      title.trim() ||
        body.trim() ||
        good1.trim() ||
        good2.trim() ||
        good3.trim() ||
        areasToImprove.trim() ||
        tomorrowPriorities.trim() ||
        tagsInput.trim()
    );
    const id = window.setTimeout(() => {
      if (!hasContent) {
        if (state.journalDraft) saveJournalDraft(null);
        setDraftSavedAt(null);
        return;
      }
      const savedAt = new Date().toISOString();
      saveJournalDraft({
        date,
        title,
        mood,
        energy,
        goodThings: [good1, good2, good3],
        areasToImprove,
        tomorrowPriorities,
        body,
        tagsInput,
        savedAt,
      });
      setDraftSavedAt(savedAt);
    }, 500);
    return () => window.clearTimeout(id);
  }, [
    areasToImprove,
    body,
    date,
    editingId,
    energy,
    good1,
    good2,
    good3,
    mood,
    saveJournalDraft,
    state.journalDraft,
    tagsInput,
    title,
    tomorrowPriorities,
  ]);

  const formattedEntryDate = useMemo(() => {
    try {
      return new Date(`${date}T00:00:00`).toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return date;
    }
  }, [date]);

  const formattedDiaryDate = useMemo(() => {
    try {
      return new Date(`${diaryDate}T00:00:00`).toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return diaryDate;
    }
  }, [diaryDate]);

  const diaryWordCount = useMemo(() => countWords(diaryContent), [diaryContent]);
  const diaryReadMins = useMemo(() => estimateReadingMinutes(diaryWordCount), [diaryWordCount]);

  const savedDiaryDates = useMemo(
    () =>
      Object.values(state.diaryPages ?? {})
        .filter((p) => p.content.trim().length > 0)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.diaryPages]
  );

  const resetForm = (clearDraft = true) => {
    setEditingId(undefined);
    setDate(todayKey);
    setTitle('');
    setMood('good');
    setEnergy(4);
    setGood1('');
    setGood2('');
    setGood3('');
    setAreasToImprove('');
    setTomorrowPriorities('');
    setBody('');
    setTagsInput('');
    setError('');
    if (clearDraft) {
      saveJournalDraft(null);
      setDraftSavedAt(null);
    }
  };

  const handleEdit = (entry: JournalEntry) => {
    setEditingId(entry.id);
    setDate(entry.date);
    setTitle(entry.title);
    setMood(entry.mood);
    setEnergy(entry.energy);
    setGood1(entry.goodThings[0]);
    setGood2(entry.goodThings[1]);
    setGood3(entry.goodThings[2]);
    setAreasToImprove(entry.areasToImprove ?? '');
    setTomorrowPriorities(entry.tomorrowPriorities ?? '');
    setBody(entry.body);
    setTagsInput(entry.tags.join(', '));
    setError('');
    setMode('write');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !body.trim()) {
      setError('Write a title or a short reflection before saving.');
      return;
    }
    const tags = tagsInput.split(',').map((t) => t.trim()).filter(Boolean);
    saveJournalEntry({
      id: editingId,
      date,
      title: title.trim() || `Reflection · ${date}`,
      mood,
      energy,
      goodThings: [good1.trim(), good2.trim(), good3.trim()],
      areasToImprove: areasToImprove.trim() || undefined,
      tomorrowPriorities: tomorrowPriorities.trim() || undefined,
      body: body.trim(),
      tags,
    });
    resetForm(true);
    setMode('archive');
  };

  const handleSaveDiary = () => {
    saveDiaryPage(diaryDate, diaryContent);
    if (!diaryContent.trim()) {
      setDiarySavedAt(null);
      pushToast('Empty diary page removed — nothing blank saved.', 'honey');
    } else {
      setDiarySavedAt(new Date().toISOString());
      pushToast(`Diary page saved for ${diaryDate}.`, 'sage');
    }
  };

  const shiftDiaryDate = (deltaDays: number) => {
    const [y, m, d] = diaryDate.split('-').map(Number);
    const base = new Date(y, (m || 1) - 1, d || 1);
    setDiaryDate(getOffsetDateKey(deltaDays, base));
  };

  const filteredArchive = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.journalEntries.filter((entry) => {
      if (moodFilter !== 'all' && entry.mood !== moodFilter) return false;
      if (dateFilter && entry.date !== dateFilter) return false;
      if (q) {
        const hay = `${entry.title} ${entry.body} ${entry.areasToImprove ?? ''} ${entry.tomorrowPriorities ?? ''} ${entry.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.journalEntries, search, moodFilter, dateFilter]);

  const draftTimeLabel = draftSavedAt
    ? new Date(draftSavedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="space-y-8 md:space-y-10">
      <PageHeader
        eyebrow="Personal dream diary"
        title="My Journal"
        subtitle="Structured evening reflections with autosaving drafts, plus a quiet free-form diary with one page per day."
        action={
          <SegmentedTabs
            options={[
              { value: 'write', label: editingId ? 'Editing entry' : 'Journal' },
              { value: 'diary', label: `Diary (${savedDiaryDates.length})` },
              { value: 'archive', label: `Archive (${state.journalEntries.length})` },
            ]}
            value={mode}
            onChange={setMode}
            ariaLabel="Journal view"
          />
        }
      />

      {mode === 'write' && (
        <div className="max-w-3xl mx-auto space-y-6">
          <figure className="relative h-36 sm:h-44 rounded-2xl overflow-hidden border border-midnight/12 dark:border-[#F0EDF6]/15">
            <SafeImage
              src={DREAMSCAPE_LAKE_PEACE}
              alt="Still moonlit lake and drifting mist reflecting a crescent moon"
              className="w-full h-full object-cover object-[50%_78%] brightness-[0.88] saturate-[0.85]"
              accent="lavender"
              fallbackTitle="Quiet reflection"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#1A1836]/82 via-[#25243F]/45 to-transparent flex items-end px-6 pb-5">
              <p className="quote-italic text-lg text-[#F0EDF6] max-w-md">
                “Everything written here stays privately inside your browser.”
              </p>
            </div>
          </figure>

          <SurfaceCard framed className="relative p-6 sm:p-10 lg:p-12 overflow-hidden">
            <CornerSprig className="absolute top-3 right-3 w-12 h-12 opacity-75" />
            <form onSubmit={handleSave} className="space-y-7">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-midnight/10 dark:border-[#F0EDF6]/12 pr-10">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">Dream page</span>
                    {!editingId && draftTimeLabel && (
                      <span
                        data-testid="journal-draft-status"
                        className="font-mono text-[10px] text-celestial-mint-deep dark:text-[#A8C7B7] tabular-nums"
                      >
                        Draft saved {draftTimeLabel}
                      </span>
                    )}
                  </div>
                  <h2 className="font-serif-display text-2xl sm:text-[32px] text-midnight dark:text-[#F0EDF6] mt-1 leading-tight sm:whitespace-nowrap">
                    {formattedEntryDate}
                  </h2>
                </div>
                <input
                  type="date"
                  aria-label="Journal date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="font-mono text-xs px-3 py-1.5 rounded-lg border border-midnight/16 bg-cloud text-midnight dark:bg-[#17162A] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] tabular-nums shrink-0"
                />
              </div>

              {error && (
                <p className="text-xs font-medium text-misty-rose-deep border border-misty-rose/45 bg-misty-rose/12 px-3.5 py-2 rounded-lg">
                  {error}
                </p>
              )}

              <div className="grid sm:grid-cols-2 gap-6 items-end">
                <div>
                  <p className="specimen-label text-mist-muted dark:text-[#C3BFD4] mb-2.5">Mood</p>
                  <div className="flex items-center gap-4 border-b border-midnight/12 dark:border-[#F0EDF6]/12 pb-2 flex-wrap">
                    {MOODS.map((m) => (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => setMood(m.value)}
                        className={`text-xs pb-1 -mb-[9px] border-b-2 transition-colors cursor-pointer ${
                          mood === m.value
                            ? 'border-misty-rose-deep text-midnight font-semibold dark:border-[#D8A9BD] dark:text-[#F0EDF6]'
                            : 'border-transparent text-mist-muted hover:text-midnight dark:text-[#9893B0]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="specimen-label text-mist-muted dark:text-[#C3BFD4] mb-2">
                    Energy ({energy} / 5)
                  </p>
                  <div className="flex items-center gap-2.5">
                    {([1, 2, 3, 4, 5] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setEnergy(lvl)}
                        aria-label={`Energy level ${lvl}`}
                        className={`w-8 h-8 rounded-full border font-mono text-xs tabular-nums transition-all cursor-pointer ${
                          energy === lvl
                            ? 'bg-midnight border-midnight text-cloud-surface shadow-sm dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                            : lvl < energy
                            ? 'bg-dream-lavender/20 border-dream-lavender/45 text-midnight dark:bg-[#9DBCD0]/20 dark:border-[#9DBCD0]/40 dark:text-[#F0EDF6]'
                            : 'border-midnight/16 text-mist-muted hover:border-dream-lavender-deep dark:border-[#F0EDF6]/18 dark:text-[#9893B0]'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="sr-only" htmlFor="journal-title">Entry title</label>
                <input
                  id="journal-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Title this dream page..."
                  className="w-full bg-transparent border-b border-midnight/18 dark:border-[#F0EDF6]/18 pb-2.5 font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] placeholder:text-mist-muted/45 dark:placeholder:text-[#9893B0]/55 outline-none focus:border-dream-lavender-deep"
                />
              </div>

              <div className="space-y-3">
                <p className="specimen-label text-mist-muted dark:text-[#C3BFD4]">What went well</p>
                {[
                  { val: good1, set: setGood1, num: '01', placeholder: 'A soft light or quiet pause today...' },
                  { val: good2, set: setGood2, num: '02', placeholder: 'Someone or something you felt grateful for...' },
                  { val: good3, set: setGood3, num: '03', placeholder: 'One small kindness you offered yourself...' },
                ].map((item) => (
                  <div key={item.num} className="flex items-baseline gap-3 border-b border-midnight/10 dark:border-[#F0EDF6]/10 pb-1.5">
                    <span className="font-mono text-[10.5px] text-dream-lavender-deep dark:text-[#9DBCD0] w-6 shrink-0">
                      {item.num}
                    </span>
                    <input
                      type="text"
                      value={item.val}
                      onChange={(e) => item.set(e.target.value)}
                      placeholder={item.placeholder}
                      className="w-full bg-transparent text-sm text-midnight placeholder:text-mist-muted/60 dark:text-[#F0EDF6] dark:placeholder:text-[#9893B0]/60 outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="grid sm:grid-cols-2 gap-5">
                <div>
                  <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">
                    Areas to improve
                  </label>
                  <textarea
                    rows={3}
                    value={areasToImprove}
                    onChange={(e) => setAreasToImprove(e.target.value)}
                    placeholder="One gentle adjustment for next time..."
                    className="w-full rounded-lg border border-midnight/12 bg-cloud/55 px-3 py-2 text-sm text-midnight placeholder:text-mist-muted/55 dark:bg-[#17162A] dark:border-[#F0EDF6]/12 dark:text-[#F0EDF6] outline-none resize-none"
                  />
                </div>
                <div>
                  <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1.5">
                    Tomorrow&apos;s priorities
                  </label>
                  <textarea
                    rows={3}
                    value={tomorrowPriorities}
                    onChange={(e) => setTomorrowPriorities(e.target.value)}
                    placeholder="One to three calm priorities for tomorrow..."
                    className="w-full rounded-lg border border-midnight/12 bg-cloud/55 px-3 py-2 text-sm text-midnight placeholder:text-mist-muted/55 dark:bg-[#17162A] dark:border-[#F0EDF6]/12 dark:text-[#F0EDF6] outline-none resize-none"
                  />
                </div>
              </div>

              <div>
                <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-2">
                  Daily reflection
                </label>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={7}
                  placeholder="Let your thoughts drift freely across the page..."
                  className="w-full paper-ruled bg-transparent border-y border-midnight/12 dark:border-[#F0EDF6]/12 py-1 text-[15.5px] text-midnight placeholder:text-mist-muted/55 dark:text-[#F0EDF6] dark:placeholder:text-[#9893B0]/60 outline-none resize-y focus:border-dream-lavender-deep"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Tags (comma separated: morning, rest, moonlight)"
                  className="flex-1 bg-transparent border-b border-midnight/14 dark:border-[#F0EDF6]/14 pb-1.5 text-xs text-midnight placeholder:text-mist-muted/65 dark:text-[#F0EDF6] outline-none"
                />
                <div className="flex items-center gap-3 shrink-0">
                  {(editingId || draftTimeLabel) && (
                    <button
                      type="button"
                      onClick={() => resetForm(true)}
                      className="px-4 py-2 rounded-lg border border-midnight/16 text-xs font-medium text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
                    >
                      {editingId ? 'Cancel edit' : 'Discard draft'}
                    </button>
                  )}
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-midnight text-cloud-surface text-xs font-medium tracking-wide hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {editingId ? 'Update entry' : 'Save entry'}
                  </button>
                </div>
              </div>
            </form>
          </SurfaceCard>
        </div>
      )}

      {mode === 'diary' && (
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8">
            <SurfaceCard framed className="p-6 sm:p-10 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-midnight/10 dark:border-[#F0EDF6]/12">
                <div>
                  <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                    One page per day
                  </span>
                  <h2 className="font-serif-display text-2xl sm:text-3xl text-midnight dark:text-[#F0EDF6] mt-0.5">
                    {formattedDiaryDate}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => shiftDiaryDate(-1)}
                    aria-label="Previous diary day"
                    className="p-1.5 rounded-lg border border-midnight/14 text-midnight hover:bg-cloud dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="date"
                    aria-label="Choose diary date"
                    value={diaryDate}
                    onChange={(e) => {
                      if (e.target.value) setDiaryDate(e.target.value);
                    }}
                    className="font-mono text-xs px-2.5 py-1.5 rounded-lg border border-midnight/15 bg-cloud text-midnight dark:bg-[#17162A] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => shiftDiaryDate(1)}
                    aria-label="Next diary day"
                    className="p-1.5 rounded-lg border border-midnight/14 text-midnight hover:bg-cloud dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <textarea
                aria-label="Daily diary page"
                value={diaryContent}
                onChange={(e) => setDiaryContent(e.target.value)}
                rows={12}
                placeholder="Write freely about this day. Empty pages are never saved..."
                className="w-full paper-ruled bg-transparent border-y border-midnight/12 dark:border-[#F0EDF6]/12 px-1 py-0 text-[15.5px] text-midnight placeholder:text-mist-muted/55 dark:text-[#F0EDF6] dark:placeholder:text-[#9893B0]/60 outline-none resize-y focus:border-dream-lavender-deep"
              />

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div
                  data-testid="diary-metrics"
                  className="font-mono text-[11px] text-ink-muted dark:text-[#C3BFD4] tabular-nums"
                >
                  {diaryWordCount} {diaryWordCount === 1 ? 'word' : 'words'}
                  {' · '}
                  {diaryReadMins > 0 ? `${diaryReadMins} min read` : '0 min read'}
                  {diarySavedAt
                    ? ` · Saved ${new Date(diarySavedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`
                    : ' · Not saved'}
                </div>

                <button
                  type="button"
                  onClick={handleSaveDiary}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save page
                </button>
              </div>
            </SurfaceCard>
          </div>

          <aside className="lg:col-span-4 space-y-4">
            <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6]">
              Saved pages
            </h3>
            {savedDiaryDates.length === 0 ? (
              <p className="text-xs text-ink-muted dark:text-[#9893B0]">
                No saved diary pages yet. Blank dates remain unrecorded.
              </p>
            ) : (
              <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-y border-midnight/10 dark:border-[#F0EDF6]/10">
                {savedDiaryDates.map((p) => {
                  const wc = countWords(p.content);
                  const active = p.date === diaryDate;
                  return (
                    <li key={p.date}>
                      <button
                        type="button"
                        onClick={() => setDiaryDate(p.date)}
                        className={`w-full py-3 px-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-lavender/15 dark:bg-[#2A2847]'
                            : 'hover:bg-cloud dark:hover:bg-[#1F1E37]'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-xs text-midnight dark:text-[#F0EDF6] tabular-nums">
                            {p.date}
                          </span>
                          <span className="font-mono text-[10px] text-ink-muted dark:text-[#9893B0] tabular-nums">
                            {wc}w
                          </span>
                        </div>
                        <p className="text-xs text-ink-soft dark:text-[#C3BFD4] mt-1 line-clamp-2">
                          {p.content}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        </div>
      )}

      {mode === 'archive' && (
        <div className="space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
            <div className="flex items-center gap-2.5 flex-1">
              <Search className="w-4 h-4 text-mist-muted dark:text-[#9DBCD0]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search pages, words, or tags..."
                className="w-full bg-transparent text-sm outline-none text-midnight placeholder:text-mist-muted/70 dark:text-[#F0EDF6]"
              />
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <select
                aria-label="Filter by mood"
                value={moodFilter}
                onChange={(e) => setMoodFilter(e.target.value as 'all' | MoodType)}
                className="rounded-lg border border-midnight/16 px-3 py-1.5 text-xs bg-cloud-surface text-midnight dark:bg-[#1F1E37] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6]"
              >
                <option value="all">All moods</option>
                {MOODS.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Filter by date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="font-mono rounded-lg border border-midnight/16 px-3 py-1.5 text-xs bg-cloud-surface text-midnight dark:bg-[#1F1E37] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] tabular-nums"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  className="specimen-label text-mist-muted hover:text-midnight underline underline-offset-4 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {filteredArchive.length === 0 ? (
            <EmptyState
              title="No matching entries"
              description="Try another phrase or begin a quiet reflection for today."
              actionLabel="Write entry"
              onAction={() => setMode('write')}
            />
          ) : (
            <div className="grid md:grid-cols-2 gap-x-10 gap-y-10">
              {filteredArchive.map((entry, idx) => (
                <article
                  key={entry.id}
                  className="flex flex-col justify-between gap-4 pb-7 border-b border-midnight/12 dark:border-[#F0EDF6]/12"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[10.5px] tracking-[0.12em] uppercase text-dream-lavender-deep dark:text-[#9DBCD0] tabular-nums">
                          {entry.date} · {entry.mood} · Energy {entry.energy}/5
                        </p>
                        <h3 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] mt-1 leading-tight">
                          {entry.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEdit(entry)}
                          aria-label={`Edit ${entry.title}`}
                          className="p-1.5 text-mist-muted hover:text-midnight dark:text-[#9893B0] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(entry)}
                          aria-label={`Delete ${entry.title}`}
                          className="p-1.5 text-mist-muted hover:text-misty-rose-deep dark:text-[#9893B0] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className={`text-[14.5px] text-plum/85 dark:text-[#C3BFD4] leading-relaxed ${idx < 2 ? 'atelier-dropcap' : ''}`}>
                      {entry.body}
                    </p>

                    {entry.goodThings.some(Boolean) && (
                      <div className="pt-3 border-t border-midnight/8 dark:border-[#F0EDF6]/10">
                        <p className="specimen-label text-mist-muted dark:text-[#9893B0] mb-1.5">
                          What went well
                        </p>
                        <ul className="space-y-1 text-xs text-plum/85 dark:text-[#C3BFD4]">
                          {entry.goodThings.filter(Boolean).map((g, i) => (
                            <li key={i} className="quote-italic text-[14px]">— {g}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {(entry.areasToImprove || entry.tomorrowPriorities) && (
                      <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-midnight/8 dark:border-[#F0EDF6]/10 text-xs text-plum/85 dark:text-[#C3BFD4]">
                        {entry.areasToImprove && (
                          <div>
                            <p className="specimen-label text-mist-muted dark:text-[#9893B0] mb-0.5">To improve</p>
                            <p>{entry.areasToImprove}</p>
                          </div>
                        )}
                        {entry.tomorrowPriorities && (
                          <div>
                            <p className="specimen-label text-mist-muted dark:text-[#9893B0] mb-0.5">Tomorrow</p>
                            <p>{entry.tomorrowPriorities}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {entry.tags.length > 0 && (
                    <p className="font-mono text-[10px] tracking-[0.1em] uppercase text-mist-muted dark:text-[#9893B0]">
                      {entry.tags.join(' · ')}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
          <BotanicalRule />
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteJournalEntry(deleteTarget.id)}
        title="Delete entry?"
        message={`Permanently remove "${deleteTarget?.title ?? ''}" from your dream diary?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
