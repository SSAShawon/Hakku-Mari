import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import type { MemoryItem } from '../types/universe';
import {
  BotanicalRule,
  ConfirmDialog,
  EmptyState,
  ModalDialog,
  PageHeader,
  SafeImage,
  SegmentedTabs,
} from '../components/ui/BotanicalUI';

const CATEGORIES: ('All' | MemoryItem['category'])[] = [
  'All',
  'Milestone',
  'Everyday Joy',
  'Travel',
  'People',
  'Nature',
];

export function MemoriesPage() {
  const { state, todayKey, saveMemory, deleteMemory } = useUniverse();

  const [view, setView] = useState<'grid' | 'timeline'>('grid');
  const [cat, setCat] = useState<'All' | MemoryItem['category']>('All');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MemoryItem | null>(null);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayKey);
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('Everyday Joy');
  const [description, setDescription] = useState('');
  const [accent, setAccent] = useState<MemoryItem['accent']>('lavender');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.memories]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter((m) => {
        if (cat !== 'All' && m.category !== cat) return false;
        if (q && !`${m.title} ${m.description} ${m.location}`.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [state.memories, cat, search]);

  return (
    <div className="space-y-8 md:space-y-10">
      <PageHeader
        eyebrow="Memory archive"
        title="My Memories"
        subtitle="A serene visual gallery preserving quiet mornings, distant travels, people, and small joys worth keeping."
        action={
          <>
            <SegmentedTabs
              options={[
                { value: 'grid', label: 'Gallery' },
                { value: 'timeline', label: 'Timeline' },
              ]}
              value={view}
              onChange={setView}
              ariaLabel="Memory view"
            />
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Save memory
            </button>
          </>
        }
      />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <SegmentedTabs
          options={CATEGORIES.map((c) => ({ value: c, label: c }))}
          value={cat}
          onChange={setCat}
          ariaLabel="Memory category filter"
        />
        <div className="flex items-center gap-2 border-b border-midnight/16 dark:border-[#F0EDF6]/18 pb-1.5 md:w-64">
          <Search className="w-3.5 h-3.5 text-mist-muted dark:text-[#9893B0]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memories..."
            className="w-full bg-transparent text-xs outline-none text-midnight placeholder:text-mist-muted/70 dark:text-[#F0EDF6]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No memories found"
          description="Try another filter or preserve a quiet moment from today."
          actionLabel="Save memory"
          onAction={() => setModalOpen(true)}
        />
      ) : view === 'grid' ? (
        <div className="grid sm:grid-cols-2 gap-7">
          {filtered.map((m) => (
            <figure key={m.id} className="group flex flex-col">
              <div className="rounded-2xl overflow-hidden border border-midnight/12 dark:border-[#F0EDF6]/14 bg-cloud-surface dark:bg-[#1F1E37] aspect-[4/3]">
                <SafeImage
                  src={m.imageUrl}
                  alt={m.title}
                  accent={m.accent}
                  fallbackTitle={m.title}
                  className="w-full h-full object-cover dark:brightness-[0.9] dark:contrast-[1.03] transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <figcaption className="pt-4 pb-2 border-b border-midnight/10 dark:border-[#F0EDF6]/10 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-dream-lavender-deep dark:text-[#9DBCD0] tabular-nums">
                    {m.date} · {m.location} · {m.category}
                  </p>
                  <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] mt-1 leading-tight">
                    {m.title}
                  </h3>
                  <p className="quote-italic text-sm text-plum/85 dark:text-[#C3BFD4] mt-1.5 leading-relaxed">
                    {m.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(m)}
                  aria-label={`Delete ${m.title}`}
                  className="p-1.5 text-mist-muted hover:text-misty-rose-deep dark:text-[#9893B0] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <div className="relative pl-6 sm:pl-8 border-l border-dream-lavender/45 dark:border-[#9DBCD0]/30 space-y-10">
          {filtered.map((m) => (
            <div key={m.id} className="relative flex flex-col sm:flex-row gap-5 items-start">
              <span
                aria-hidden="true"
                className="absolute -left-[29px] sm:-left-[37px] top-2 w-2.5 h-2.5 rounded-full bg-dream-lavender dark:bg-[#9DBCD0]"
              />
              <div className="w-full sm:w-52 aspect-[4/3] rounded-xl overflow-hidden border border-midnight/12 dark:border-[#F0EDF6]/14 shrink-0">
                <SafeImage src={m.imageUrl} alt={m.title} accent={m.accent} fallbackTitle={m.category} className="w-full h-full object-cover dark:brightness-[0.9] dark:contrast-[1.03]" />
              </div>
              <div className="flex-1 min-w-0 pt-0.5">
                <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-dream-lavender-deep dark:text-[#9DBCD0] tabular-nums">
                  {m.date} · {m.location} · {m.category}
                </p>
                <h3 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] mt-1 leading-tight">
                  {m.title}
                </h3>
                <p className="quote-italic text-[15px] text-plum/85 dark:text-[#C3BFD4] mt-2 leading-relaxed">
                  {m.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      <BotanicalRule />

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title="Save a memory">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            saveMemory({
              title: title.trim(),
              date,
              location: location.trim() || 'Sanctuary',
              category,
              description: description.trim(),
              accent,
            });
            setTitle('');
            setLocation('');
            setDescription('');
            setModalOpen(false);
          }}
          className="space-y-4"
        >
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Memory title" className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]" />
          <div className="grid grid-cols-2 gap-3">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="font-mono rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] tabular-nums" />
            <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Place" className="rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select value={category} onChange={(e) => setCategory(e.target.value as MemoryItem['category'])} className="rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]">
              {CATEGORIES.filter((c) => c !== 'All').map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={accent} onChange={(e) => setAccent(e.target.value as MemoryItem['accent'])} className="rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]">
              {['sage', 'blush', 'lavender', 'honey'].map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Write what made this moment worth keeping..." className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-midnight/16 text-xs text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-lg text-xs bg-midnight text-cloud-surface dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer">Save</button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMemory(deleteTarget.id)}
        title="Remove memory?"
        message={`Remove "${deleteTarget?.title ?? ''}" from your gallery?`}
        confirmLabel="Remove"
      />
    </div>
  );
}
