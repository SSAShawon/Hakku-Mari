import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Save, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { countWords } from '../services/metrics';
import { getOffsetDateKey } from '../services/calculations';
import type { MoodType } from '../types/universe';
import {
  ConfirmDialog,
  CornerSprig,
  PageHeader,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

const MOODS: { value: MoodType; label: string }[] = [
  { value: 'rough', label: 'Rough' },
  { value: 'low', label: 'Low' },
  { value: 'okay', label: 'Okay' },
  { value: 'good', label: 'Good' },
  { value: 'great', label: 'Great' },
];

function formatDayLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Simple daily note — one note per day.
 * Pick a mood, write freely below, save. The note becomes a page in My Diary.
 * (No title / energy — old entries keep their stored fields, they just aren't asked for here.)
 */
export function JournalPage() {
  const {
    state,
    todayKey,
    saveJournalEntry,
    deleteJournalEntry,
    saveJournalDraft,
    setRoute,
  } = useUniverse();

  const [date, setDate] = useState(todayKey);

  const todayEntry = state.journalEntries.find((e) => e.date === todayKey);
  const todayDraft =
    state.journalDraft?.date === todayKey ? state.journalDraft : null;

  const [mood, setMood] = useState<MoodType>(
    () => todayEntry?.mood ?? todayDraft?.mood ?? 'good'
  );
  const [body, setBody] = useState(
    () => todayEntry?.body ?? todayDraft?.body ?? ''
  );
  const [error, setError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  // The one note for the selected day (if it already exists, saving updates it)
  const existingEntry = useMemo(
    () => state.journalEntries.find((e) => e.date === date),
    [state.journalEntries, date]
  );

  // Load a day's note when the date changes (never clobbers typing on unrelated updates)
  const loadedDateRef = useRef(todayKey);
  useEffect(() => {
    if (loadedDateRef.current === date) return;
    loadedDateRef.current = date;
    const entry = state.journalEntries.find((e) => e.date === date);
    if (entry) {
      setMood(entry.mood);
      setBody(entry.body);
    } else if (state.journalDraft?.date === date) {
      setMood(state.journalDraft.mood);
      setBody(state.journalDraft.body);
    } else {
      setMood('good');
      setBody('');
    }
    setError('');
  }, [date, state.journalEntries, state.journalDraft]);

  const formattedDate = formatDayLabel(date);
  const wordCount = countWords(body);
  const hasUnsavedChanges = existingEntry
    ? mood !== existingEntry.mood || body !== existingEntry.body
    : body.trim() !== '';

  const statusText = existingEntry
    ? hasUnsavedChanges
      ? 'Unsaved changes'
      : 'Saved — this note is in My Diary'
    : body.trim()
      ? 'Not saved yet'
      : 'No note yet for this day';

  const shiftDate = (deltaDays: number) => {
    const [y, m, d] = date.split('-').map(Number);
    const base = new Date(y, (m || 1) - 1, d || 1);
    const next = getOffsetDateKey(deltaDays, base);
    if (next > todayKey) return; // notes are for today or earlier, never the future
    setDate(next);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) {
      setError('Write your note first — just a few words about today is enough.');
      return;
    }
    setError('');

    if (existingEntry) {
      // One note per day: saving again updates this day's existing note.
      saveJournalEntry({
        ...existingEntry,
        date,
        mood,
        body: body.trim(),
        title: existingEntry.title.trim()
          ? existingEntry.title
          : formatDayLabel(date),
      });
    } else {
      saveJournalEntry({
        date,
        title: formatDayLabel(date),
        mood,
        energy: 3,
        goodThings: ['', '', ''],
        body: body.trim(),
        tags: [],
      });
    }
    saveJournalDraft(null);
  };

  const handleDelete = () => {
    if (!existingEntry) return;
    deleteJournalEntry(existingEntry.id);
    setBody('');
    setMood('good');
    setError('');
    setDeleteOpen(false);
  };

  return (
    <div className="space-y-8 md:space-y-10">
      <PageHeader
        eyebrow="Daily note"
        title="My Journal"
        subtitle="One note a day — pick your mood, write what's on your mind below, and save. It becomes a page in My Diary."
        action={
          <button
            type="button"
            onClick={() => setRoute('diary')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-midnight/18 text-xs font-medium text-midnight hover:bg-lavender/12 dark:border-[#9DBCD0]/38 dark:text-[#F0EDF6] cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            My Diary
          </button>
        }
      />

      <div className="max-w-3xl mx-auto w-full space-y-4">
        <SurfaceCard framed className="relative p-6 sm:p-10 overflow-hidden">
          <CornerSprig className="absolute top-3 right-3 w-12 h-12 opacity-75" />
          <form onSubmit={handleSave} className="space-y-7">
            {/* Day heading + day navigation */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-midnight/10 dark:border-[#F0EDF6]/12 pr-10">
              <div className="min-w-0">
                <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                  {date === todayKey ? "Today's note" : 'Daily note'}
                </span>
                <h2 className="font-serif-display text-2xl sm:text-[32px] text-midnight dark:text-[#F0EDF6] mt-1 leading-tight">
                  {formattedDate}
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => shiftDate(-1)}
                  aria-label="Previous day"
                  className="p-1.5 rounded-lg border border-midnight/14 text-midnight hover:bg-cloud dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  aria-label="Note date"
                  value={date}
                  max={todayKey}
                  onChange={(e) => {
                    if (e.target.value && e.target.value <= todayKey) {
                      setDate(e.target.value);
                    }
                  }}
                  className="font-mono text-xs px-2.5 py-1.5 rounded-lg border border-midnight/15 bg-cloud text-midnight dark:bg-[#17162A] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => shiftDate(1)}
                  disabled={date >= todayKey}
                  aria-label="Next day"
                  className="p-1.5 rounded-lg border border-midnight/14 text-midnight hover:bg-cloud disabled:opacity-35 dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-misty-rose-deep border border-misty-rose/45 bg-misty-rose/12 px-3.5 py-2 rounded-lg">
                {error}
              </p>
            )}

            {/* Mood */}
            <div>
              <p className="specimen-label text-mist-muted dark:text-[#C3BFD4] mb-2.5">
                How was today?
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {MOODS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setMood(m.value)}
                    aria-pressed={mood === m.value}
                    className={`px-3.5 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer ${
                      mood === m.value
                        ? 'bg-midnight border-midnight text-cloud-surface dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                        : 'border-midnight/18 text-mist-muted hover:border-dream-lavender-deep/50 hover:text-midnight dark:border-[#F0EDF6]/18 dark:text-[#9893B0] dark:hover:text-[#F0EDF6]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Note */}
            <div>
              <label
                htmlFor="daily-note"
                className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-2"
              >
                Your note
              </label>
              <textarea
                id="daily-note"
                aria-label="Daily note"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={10}
                placeholder="Write a few words about today…"
                className="w-full paper-ruled bg-transparent border-y border-midnight/12 dark:border-[#F0EDF6]/12 py-1 text-[15.5px] leading-relaxed text-midnight placeholder:text-mist-muted/55 dark:text-[#F0EDF6] dark:placeholder:text-[#9893B0]/60 outline-none resize-y focus:border-dream-lavender-deep"
              />
            </div>

            {/* Footer: status + actions */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p
                data-testid="journal-note-status"
                className="font-mono text-[11px] text-ink-muted dark:text-[#C3BFD4] tabular-nums"
              >
                {wordCount} {wordCount === 1 ? 'word' : 'words'} · {statusText}
              </p>
              <div className="flex items-center gap-3">
                {existingEntry && (
                  <button
                    type="button"
                    onClick={() => setDeleteOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-midnight/16 text-xs font-medium text-mist-muted hover:text-misty-rose-deep dark:border-[#F0EDF6]/18 dark:text-[#9893B0] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete note
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-midnight text-cloud-surface text-xs font-medium tracking-wide hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {existingEntry ? 'Update note' : 'Save note'}
                </button>
              </div>
            </div>

            <p className="text-xs text-mist-muted dark:text-[#9893B0]">
              {existingEntry
                ? 'You already have a note for this day — saving updates it, so there is only ever one note per day.'
                : 'One note per day. Once saved, it opens as a page in your My Diary book.'}
            </p>
          </form>
        </SurfaceCard>

        <p className="text-center text-xs text-mist-muted dark:text-[#9893B0]">
          Finished writing?{' '}
          <button
            type="button"
            onClick={() => setRoute('diary')}
            className="font-medium text-dream-lavender-deep dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
          >
            Open My Diary to read it →
          </button>
        </p>
      </div>

      <ConfirmDialog
        open={deleteOpen && Boolean(existingEntry)}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Delete this day's note?"
        message={`Remove the note from ${formattedDate}? It will disappear from My Diary. This cannot be undone.`}
        confirmLabel="Delete note"
      />
    </div>
  );
}
