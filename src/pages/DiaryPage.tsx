import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Edit3, Plus, Save, Search, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { countWords, estimateReadingMinutes } from '../services/metrics';
import type { MoodType } from '../types/universe';
import {
  ConfirmDialog,
  CornerSprig,
  EmptyState,
  PageHeader,
  SectionTitle,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

const MOODS: { value: MoodType; label: string }[] = [
  { value: 'rough', label: 'Rough' },
  { value: 'low', label: 'Low' },
  { value: 'okay', label: 'Okay' },
  { value: 'good', label: 'Good' },
  { value: 'great', label: 'Great' },
];

interface BookPage {
  key: string;
  kind: 'journal' | 'diary';
  date: string;
  title: string;
  body: string;
  mood?: MoodType;
  energy?: number;
  goodThings?: string[];
  areasToImprove?: string;
  tomorrowPriorities?: string;
  tags?: string[];
  sortAt: string;
  journalId?: string;
}

function formatDateLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function monthLabel(dateKey: string): string {
  const d = new Date(`${dateKey.slice(0, 7)}-01T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateKey.slice(0, 7);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function monthShort(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short' });
}

const FIELD_CLASS =
  'w-full rounded-lg px-3 py-2.5 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] outline-none';

export function MyDiaryPage() {
  const { state, todayKey, setRoute, saveJournalEntry, deleteJournalEntry, saveDiaryPage, pushToast } =
    useUniverse();

  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Inline editing of the open page
  const [editing, setEditing] = useState(false);
  const [editDate, setEditDate] = useState(todayKey);
  const [editMood, setEditMood] = useState<MoodType>('good');
  const [editBody, setEditBody] = useState('');

  const [deleteOpen, setDeleteOpen] = useState(false);

  const pages = useMemo<BookPage[]>(() => {
    const journalPages: BookPage[] = state.journalEntries.map((e) => ({
      key: `journal:${e.id}`,
      kind: 'journal',
      date: e.date,
      title: e.title.trim() || formatDateLabel(e.date),
      body: e.body,
      mood: e.mood,
      energy: e.energy,
      goodThings: e.goodThings,
      areasToImprove: e.areasToImprove,
      tomorrowPriorities: e.tomorrowPriorities,
      tags: e.tags,
      sortAt: e.createdAt,
      journalId: e.id,
    }));
    const diaryPages: BookPage[] = Object.values(state.diaryPages ?? {})
      .filter((dp) => dp.content.trim())
      .map((dp) => ({
        key: `diary:${dp.date}`,
        kind: 'diary',
        date: dp.date,
        title: formatDateLabel(dp.date),
        body: dp.content,
        sortAt: dp.updatedAt,
      }));
    return [...journalPages, ...diaryPages].sort(
      (a, b) => b.date.localeCompare(a.date) || b.sortAt.localeCompare(a.sortAt)
    );
  }, [state.journalEntries, state.diaryPages]);

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.body.toLowerCase().includes(q) ||
        p.date.includes(q)
    );
  }, [pages, search]);

  const groupedPages = useMemo(() => {
    const groups: { month: string; items: BookPage[] }[] = [];
    for (const page of filteredPages) {
      const month = monthLabel(page.date);
      const last = groups[groups.length - 1];
      if (last && last.month === month) last.items.push(page);
      else groups.push({ month, items: [page] });
    }
    return groups;
  }, [filteredPages]);

  const selectedIndex = Math.max(
    0,
    filteredPages.findIndex((p) => p.key === selectedKey)
  );
  const selected: BookPage | undefined = filteredPages[selectedIndex];
  const totalWords = useMemo(
    () => pages.reduce((sum, p) => sum + countWords(p.body), 0),
    [pages]
  );

  const selectPage = (key: string) => {
    setSelectedKey(key);
    setEditing(false);
  };

  const startEdit = (page: BookPage) => {
    setEditDate(page.date);
    setEditMood(page.mood ?? 'good');
    setEditBody(page.body);
    setEditing(true);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (selected.kind === 'journal' && selected.journalId) {
      const original = state.journalEntries.find((entry) => entry.id === selected.journalId);
      if (!original) return;
      saveJournalEntry({
        ...original,
        date: editDate,
        title: original.title.trim() ? original.title : formatDateLabel(editDate),
        mood: editMood,
        body: editBody,
      });
      pushToast('Journal page updated in your diary book.', 'sage');
    } else {
      if (editDate !== selected.date) {
        saveDiaryPage(editDate, editBody);
        saveDiaryPage(selected.date, '');
        setSelectedKey(`diary:${editDate}`);
      } else {
        saveDiaryPage(selected.date, editBody);
      }
      pushToast(`Diary page saved for ${editDate}.`, 'sage');
    }
    setEditing(false);
  };

  const handleDelete = () => {
    if (!selected) return;
    if (selected.kind === 'journal' && selected.journalId) {
      deleteJournalEntry(selected.journalId);
    } else {
      saveDiaryPage(selected.date, '');
    }
    setDeleteOpen(false);
    setEditing(false);
    setSelectedKey(null);
  };

  const words = selected ? countWords(selected.body) : 0;

  return (
    <div className="space-y-8 md:space-y-10">
      <PageHeader
        eyebrow="Stillness · Personal book"
        title="My Diary"
        subtitle="Your days, written and kept — open the book, turn a page, and read your life back."
        action={
          <>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-mist-muted pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search pages..."
                aria-label="Search diary pages"
                className="w-40 sm:w-48 rounded-lg pl-8 pr-3 py-2 text-xs bg-cloud-surface border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setRoute('journal')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Write in Journal
            </button>
          </>
        }
      />

      {pages.length === 0 ? (
        <EmptyState
          title="A blank book, waiting"
          description="Write today's page and your diary begins. One quiet page a day becomes a book worth rereading."
          actionLabel="Write in Journal"
          onAction={() => setRoute('journal')}
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-9 items-start">
          {/* Book shelf — month-grouped page list */}
          <aside className="lg:col-span-4 order-2 lg:order-1 lg:sticky lg:top-24">
            <SectionTitle
              index="Book"
              title="All pages"
              meta={`${filteredPages.length} of ${pages.length} pages · ${totalWords.toLocaleString()} words`}
            />
            <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
              {groupedPages.length === 0 ? (
                <p className="text-xs text-mist-muted dark:text-[#9893B0]">
                  No pages match “{search}”.
                </p>
              ) : (
                groupedPages.map((group) => (
                  <div key={group.month}>
                    <p className="specimen-label text-[9.5px] text-dream-lavender-deep dark:text-[#9DBCD0] mb-2">
                      {group.month}
                    </p>
                    <ul className="space-y-1.5">
                      {group.items.map((page) => {
                        const active = selected?.key === page.key;
                        return (
                          <li key={page.key}>
                            <button
                              type="button"
                              onClick={() => selectPage(page.key)}
                              aria-current={active ? 'page' : undefined}
                              className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer flex items-center gap-3 ${
                                active
                                  ? 'bg-dream-lavender/22 border-dream-lavender-deep/45 dark:bg-[#2A2847] dark:border-[#9DBCD0]/45'
                                  : 'bg-cloud-surface/70 border-midnight/12 hover:border-dream-lavender-deep/35 dark:bg-[#17162A] dark:border-[#F0EDF6]/12'
                              }`}
                            >
                              <span className="w-11 shrink-0 text-center">
                                <span className="block font-serif-display text-xl leading-none text-midnight dark:text-[#F0EDF6]">
                                  {page.date.slice(8)}
                                </span>
                                <span className="block font-mono text-[9px] uppercase tracking-[0.14em] text-mist-muted dark:text-[#9893B0] mt-1">
                                  {monthShort(page.date)}
                                </span>
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium text-midnight dark:text-[#F0EDF6] truncate">
                                  {page.title}
                                </span>
                                <span className="block font-mono text-[10px] text-mist-muted dark:text-[#9893B0] tabular-nums mt-0.5">
                                  {page.date} · {page.kind === 'journal' ? 'Journal' : 'Diary'}
                                  {page.mood ? ` · ${page.mood}` : ''}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </aside>

          {/* Open book — reading view */}
          <section className="lg:col-span-8 order-1 lg:order-2" aria-label="Open diary page">
            {selected ? (
              <SurfaceCard framed className="relative p-6 sm:p-10 overflow-hidden">
                <CornerSprig className="absolute top-3 right-3 w-12 h-12 opacity-75" />
                {!editing && (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-5 border-b border-midnight/10 dark:border-[#F0EDF6]/12">
                      <div className="min-w-0">
                        <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                          {selected.kind === 'journal' ? 'Journal page' : 'Diary page'}
                        </span>
                        <h2 className="font-serif-display text-2xl sm:text-[32px] text-midnight dark:text-[#F0EDF6] mt-1 leading-tight">
                          {formatDateLabel(selected.date)}
                        </h2>
                        {selected.kind === 'journal' &&
                          selected.title.trim() &&
                          selected.title !== formatDateLabel(selected.date) && (
                          <p className="font-serif-display italic text-lg text-plum/85 dark:text-[#C3BFD4] mt-0.5">
                            {selected.title}
                          </p>
                        )}
                        <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] mt-2 tabular-nums">
                          {words} words · {estimateReadingMinutes(words)} min read
                          {selected.mood
                            ? ` · mood ${MOODS.find((m) => m.value === selected.mood)?.label ?? selected.mood}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(selected)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-midnight/18 text-[11px] font-medium text-midnight hover:bg-lavender/12 dark:border-[#F0EDF6]/20 dark:text-[#F0EDF6] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteOpen(true)}
                          aria-label={`Remove page from ${selected.date}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-midnight/18 text-[11px] font-medium text-mist-muted hover:text-rose-deep dark:border-[#F0EDF6]/20 dark:text-[#9893B0] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>

                    <div className="pt-6 whitespace-pre-wrap text-[15px] leading-relaxed text-midnight/90 dark:text-[#E6E1F2]">
                      {selected.body}
                    </div>

                    {selected.kind === 'journal' && selected.goodThings?.some((t) => t.trim()) && (
                      <div className="mt-8 space-y-2">
                        <p className="specimen-label text-[9.5px] text-dream-lavender-deep dark:text-[#9DBCD0]">
                          Three good things
                        </p>
                        <ol className="list-decimal ml-5 space-y-1 text-sm text-plum/90 dark:text-[#C3BFD4]">
                          {selected.goodThings
                            .filter((t) => t.trim())
                            .map((t, i) => (
                              <li key={i}>{t}</li>
                            ))}
                        </ol>
                      </div>
                    )}

                    {selected.kind === 'journal' && selected.areasToImprove?.trim() && (
                      <div className="mt-6 space-y-1.5">
                        <p className="specimen-label text-[9.5px] text-dream-lavender-deep dark:text-[#9DBCD0]">
                          To improve gently
                        </p>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-plum/90 dark:text-[#C3BFD4]">
                          {selected.areasToImprove}
                        </p>
                      </div>
                    )}

                    {selected.kind === 'journal' && selected.tomorrowPriorities?.trim() && (
                      <div className="mt-6 space-y-1.5">
                        <p className="specimen-label text-[9.5px] text-dream-lavender-deep dark:text-[#9DBCD0]">
                          Tomorrow I will
                        </p>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-plum/90 dark:text-[#C3BFD4]">
                          {selected.tomorrowPriorities}
                        </p>
                      </div>
                    )}

                    {selected.kind === 'journal' && selected.tags && selected.tags.length > 0 && (
                      <div className="mt-7 flex flex-wrap gap-1.5">
                        {selected.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-midnight/15 dark:border-[#F0EDF6]/18 px-2.5 py-0.5 font-mono text-[10px] text-mist-muted dark:text-[#9893B0]"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-10 pt-5 border-t border-midnight/10 dark:border-[#F0EDF6]/12 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={selectedIndex >= filteredPages.length - 1}
                        onClick={() => {
                          const older = filteredPages[selectedIndex + 1];
                          if (older) selectPage(older.key);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-midnight/18 text-xs font-medium text-midnight disabled:opacity-35 dark:border-[#9DBCD0]/38 dark:text-[#F0EDF6] cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Older page
                      </button>
                      <span className="font-mono text-[10.5px] text-mist-muted dark:text-[#9893B0] tabular-nums">
                        Page {selectedIndex + 1} of {filteredPages.length}
                      </span>
                      <button
                        type="button"
                        disabled={selectedIndex <= 0}
                        onClick={() => {
                          const newer = filteredPages[selectedIndex - 1];
                          if (newer) selectPage(newer.key);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-midnight/18 text-xs font-medium text-midnight disabled:opacity-35 dark:border-[#9DBCD0]/38 dark:text-[#F0EDF6] cursor-pointer disabled:cursor-not-allowed"
                      >
                        Newer page
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}

                {editing && (
                  <form onSubmit={handleSaveEdit} className="space-y-5">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                        Editing {selected.kind === 'journal' ? 'journal page' : 'diary page'}
                      </span>
                      <input
                        type="date"
                        aria-label="Page date"
                        value={editDate}
                        max={todayKey}
                        onChange={(e) => setEditDate(e.target.value)}
                        className="font-mono text-xs px-3 py-2 rounded-lg bg-cloud-canvas border border-midnight/16 text-midnight dark:bg-[#17162A] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] tabular-nums outline-none"
                      />
                    </div>

                    {selected.kind === 'journal' && (
                      <div>
                        <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1.5">
                          Mood
                        </label>
                        <select
                          value={editMood}
                          onChange={(e) => setEditMood(e.target.value as MoodType)}
                          className={FIELD_CLASS}
                        >
                          {MOODS.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1.5">
                        Page text
                      </label>
                      <textarea
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        rows={12}
                        className={`${FIELD_CLASS} min-h-[220px] leading-relaxed resize-y`}
                        placeholder="Write freely — this is your page…"
                      />
                      <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] mt-1.5 tabular-nums">
                        {countWords(editBody)} words
                      </p>
                    </div>

                    <div className="flex justify-end gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="px-4 py-2 rounded-lg border border-midnight/18 text-xs text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save page
                      </button>
                    </div>
                  </form>
                )}
              </SurfaceCard>
            ) : (
              <SurfaceCard framed className="p-10 text-center">
                <p className="quote-italic text-base text-mist-muted dark:text-[#9893B0]">
                  No pages match your search. Clear it to browse the whole book again.
                </p>
              </SurfaceCard>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={deleteOpen && Boolean(selected)}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Remove this page?"
        message={`Remove the page from ${selected ? formatDateLabel(selected.date) : ''}? This cannot be undone.`}
        confirmLabel="Remove page"
      />
    </div>
  );
}
