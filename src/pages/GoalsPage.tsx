import React, { useMemo, useState } from 'react';
import { Archive, Check, CheckCircle2, Edit3, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { calculateDerivedGoalProgress, getLinkedTasksForGoal, isGoalOverdue } from '../services/metrics';
import type { Goal, GoalCategory, PriorityType } from '../types/universe';

type GoalStatus = NonNullable<Goal['status']>;
import {
  BotanicalRule,
  ConfirmDialog,
  EmptyState,
  ModalDialog,
  PageHeader,
  ProgressBar,
  SegmentedTabs,
} from '../components/ui/BotanicalUI';

const CATEGORIES: ('All' | GoalCategory)[] = [
  'All',
  'Health',
  'Learning',
  'Career',
  'Finance',
  'Personal',
  'Lifestyle',
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function GoalsPage() {
  const {
    state,
    todayKey,
    saveGoal,
    toggleGoalMilestone,
    toggleGoalChecklistItem,
    toggleGoalCompleted,
    archiveGoal,
    deleteGoal,
  } = useUniverse();

  const [statusTab, setStatusTab] = useState<GoalStatus>('active');
  const [filter, setFilter] = useState<'All' | GoalCategory>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<GoalCategory>('Personal');
  const [priority, setPriority] = useState<PriorityType>('medium');
  const [targetDate, setTargetDate] = useState(todayKey);
  const [milestonesText, setMilestonesText] = useState('');
  const [checklistText, setChecklistText] = useState('');
  const [linkedHabitIds, setLinkedHabitIds] = useState<string[]>([]);
  const [linkedTaskIds, setLinkedTaskIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const statusCounts = useMemo(() => {
    const counts = { active: 0, completed: 0, archived: 0 };
    for (const g of state.goals) {
      const s = g.status ?? 'active';
      counts[s] += 1;
    }
    return counts;
  }, [state.goals]);

  const filtered = useMemo(
    () =>
      state.goals.filter((g) => {
        const s = g.status ?? 'active';
        if (s !== statusTab) return false;
        if (filter !== 'All' && g.category !== filter) return false;
        return true;
      }),
    [state.goals, filter, statusTab]
  );

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setCategory('Personal');
    setPriority('medium');
    setTargetDate(todayKey);
    setMilestonesText('');
    setChecklistText('');
    setLinkedHabitIds([]);
    setLinkedTaskIds([]);
    setNotes('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (g: Goal) => {
    setEditing(g);
    setTitle(g.title);
    setDescription(g.description);
    setCategory(g.category);
    setPriority(g.priority ?? 'medium');
    setTargetDate(g.targetDate);
    setMilestonesText(g.milestones.map((m) => m.title).join('\n'));
    setChecklistText((g.checklist ?? []).map((c) => c.label).join('\n'));
    setLinkedHabitIds(g.linkedHabitIds ?? []);
    setLinkedTaskIds(g.linkedTaskIds ?? []);
    setNotes(g.notes);
    setError('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please name your goal.');
      return;
    }
    const milestones = milestonesText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const prev = editing?.milestones.find((m) => m.title === line);
        return prev ?? { id: `ms-${Date.now()}-${i}`, title: line, completed: false };
      });

    const checklist = checklistText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const prev = editing?.checklist?.find((c) => c.label === line);
        return prev ?? { id: `ck-${Date.now()}-${i}`, label: line, done: false };
      });

    saveGoal({
      id: editing?.id,
      title: title.trim(),
      description: description.trim(),
      category,
      priority,
      status: editing?.status ?? 'active',
      targetDate,
      milestones,
      checklist,
      linkedHabitIds,
      linkedTaskIds,
      notes: notes.trim(),
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-8 md:space-y-10">
      <PageHeader
        eyebrow="Chapters & horizon"
        title="My Goals"
        subtitle="Long-horizon intentions arranged into quiet chapters, stepping stones, checklists, and linked daily rituals."
        action={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New chapter
          </button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <SegmentedTabs
          options={[
            { value: 'active', label: `Active (${statusCounts.active})` },
            { value: 'completed', label: `Completed (${statusCounts.completed})` },
            { value: 'archived', label: `Archived (${statusCounts.archived})` },
          ]}
          value={statusTab}
          onChange={setStatusTab}
          ariaLabel="Filter goals by status"
        />
        <SegmentedTabs
          options={CATEGORIES.map((c) => ({ value: c, label: c }))}
          value={filter}
          onChange={setFilter}
          ariaLabel="Filter goals by category"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={`No ${statusTab} chapters here yet`}
          description={
            statusTab === 'active'
              ? 'Set one quiet direction you would love to grow toward this season.'
              : statusTab === 'completed'
              ? 'Chapters you complete will rest here as gentle milestones.'
              : 'Archived goals stay safely stored without crowding your horizon.'
          }
          actionLabel={statusTab === 'active' ? 'New chapter' : undefined}
          onAction={statusTab === 'active' ? openCreate : undefined}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-x-12 gap-y-10">
          {filtered.map((goal, idx) => {
            const linkedHabits = state.habits.filter((h) => goal.linkedHabitIds.includes(h.id));
            const linkedTasks = getLinkedTasksForGoal(goal, state.tasks);
            const pct = calculateDerivedGoalProgress(goal, linkedTasks);
            const overdue = isGoalOverdue(goal, todayKey, linkedTasks);
            const tones: ('sage' | 'honey' | 'lavender' | 'blush')[] = ['lavender', 'honey', 'sage', 'blush'];

            return (
              <article key={goal.id} className="pb-8 border-b border-midnight/14 dark:border-[#F0EDF6]/14 flex flex-col gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] tracking-[0.14em] uppercase text-lavender-deep dark:text-[#9DBCD0] tabular-nums">
                      Chapter {ROMAN[idx] ?? idx + 1} · {goal.category} · {goal.priority ?? 'medium'} priority · Due {goal.targetDate}
                    </p>
                    {overdue && (
                      <p className="mt-1 font-mono text-[10px] tracking-[0.1em] uppercase text-rose-deep dark:text-[#D8A9BD]">
                        Overdue target date
                      </p>
                    )}
                    <h2 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] mt-1 leading-tight">
                      {goal.title}
                    </h2>
                    {goal.description && (
                      <p className="text-sm text-ink-soft dark:text-[#C3BFD4] mt-2 leading-relaxed">
                        {goal.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleGoalCompleted(goal.id)}
                      title={goal.status === 'completed' ? 'Reopen goal' : 'Mark goal completed'}
                      aria-label={goal.status === 'completed' ? `Reopen ${goal.title}` : `Complete ${goal.title}`}
                      className="p-1.5 text-ink-muted hover:text-celestial-mint-deep dark:text-[#C3BFD4] dark:hover:text-[#A8C7B7] cursor-pointer"
                    >
                      {goal.status === 'completed' ? <RotateCcw className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(goal)}
                      aria-label={`Edit ${goal.title}`}
                      className="p-1.5 text-ink-muted hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => archiveGoal(goal.id)}
                      title={goal.status === 'archived' ? 'Restore goal' : 'Archive goal'}
                      aria-label={goal.status === 'archived' ? `Restore ${goal.title}` : `Archive ${goal.title}`}
                      className="p-1.5 text-ink-muted hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(goal)}
                      aria-label={`Delete ${goal.title}`}
                      className="p-1.5 text-ink-muted hover:text-rose-deep dark:text-[#C3BFD4] dark:hover:text-[#D8A9BD] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between font-mono text-[10.5px] tabular-nums text-ink-muted dark:text-[#C3BFD4]">
                    <span>DERIVED PROGRESS</span>
                    <span>{pct}%</span>
                  </div>
                  <ProgressBar value={pct} tone={overdue ? 'blush' : tones[idx % tones.length]} height="h-1" />
                </div>

                {goal.milestones.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="specimen-label text-ink-muted dark:text-[#9893B0]">Milestones</p>
                    <ul className="space-y-2">
                      {goal.milestones.map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => toggleGoalMilestone(goal.id, m.id)}
                            className="w-full flex items-start gap-3 text-left text-sm cursor-pointer group"
                          >
                            <span
                              className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                m.completed
                                  ? 'bg-midnight border-midnight text-cloud dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                                  : 'border-midnight/25 group-hover:border-lavender-deep dark:border-[#F0EDF6]/28'
                              }`}
                            >
                              {m.completed && <Check className="w-3 h-3" />}
                            </span>
                            <span className={m.completed ? 'line-through text-ink-muted dark:text-[#9893B0]' : 'text-midnight dark:text-[#F0EDF6]'}>
                              {m.title}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {goal.checklist && goal.checklist.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="specimen-label text-ink-muted dark:text-[#9893B0]">Checklist</p>
                    <ul className="space-y-1.5">
                      {goal.checklist.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => toggleGoalChecklistItem(goal.id, item.id)}
                            className="w-full flex items-start gap-3 text-left text-xs cursor-pointer group"
                          >
                            <span
                              className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                item.done
                                  ? 'bg-celestial-mint-deep border-celestial-mint-deep text-cloud-surface dark:bg-[#A8C7B7] dark:border-[#A8C7B7] dark:text-[#141326]'
                                  : 'border-midnight/25 dark:border-[#F0EDF6]/28'
                              }`}
                            >
                              {item.done && <Check className="w-2.5 h-2.5" />}
                            </span>
                            <span className={item.done ? 'line-through text-ink-muted dark:text-[#9893B0]' : 'text-ink-soft dark:text-[#C3BFD4]'}>
                              {item.label}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(linkedHabits.length > 0 || linkedTasks.length > 0 || goal.notes) && (
                  <div className="pt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10 space-y-1.5">
                    {linkedHabits.length > 0 && (
                      <p className="font-mono text-[10px] tracking-[0.06em] uppercase text-ink-muted dark:text-[#C3BFD4]">
                        Habits: {linkedHabits.map((h) => h.name).join(' · ')}
                      </p>
                    )}
                    {linkedTasks.length > 0 && (
                      <p className="font-mono text-[10px] tracking-[0.06em] uppercase text-lavender-deep dark:text-[#9DBCD0]">
                        Tasks: {linkedTasks.map((t) => `${t.title} (${t.completed ? 'done' : 'open'})`).join(' · ')}
                      </p>
                    )}
                    {goal.notes && (
                      <p className="quote-italic text-sm text-ink-soft dark:text-[#C3BFD4]">
                        “{goal.notes}”
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <BotanicalRule />

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit chapter' : 'New goal chapter'}>
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <p className="text-xs text-rose-deep dark:text-[#D8A9BD] border border-rose-deep/35 bg-misty-rose/15 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Learn watercolor sky studies"
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            />
          </div>
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GoalCategory)}
                className="w-full rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
              >
                {CATEGORIES.filter((c) => c !== 'All').map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityType)}
                className="w-full rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Target date</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full font-mono rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Milestones (one per line)</label>
              <textarea
                rows={4}
                value={milestonesText}
                onChange={(e) => setMilestonesText(e.target.value)}
                placeholder={'First small step\nHalfway checkpoint\nFinish line'}
                className="w-full rounded-lg px-3 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
              />
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Checklist (one per line)</label>
              <textarea
                rows={4}
                value={checklistText}
                onChange={(e) => setChecklistText(e.target.value)}
                placeholder={'Gather materials\nBlock first session'}
                className="w-full rounded-lg px-3 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
              />
            </div>
          </div>
          {state.habits.filter((h) => !h.archived).length > 0 && (
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1.5">Link habits</label>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {state.habits
                  .filter((h) => !h.archived)
                  .map((h) => {
                    const active = linkedHabitIds.includes(h.id);
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() =>
                          setLinkedHabitIds((prev) =>
                            prev.includes(h.id) ? prev.filter((id) => id !== h.id) : [...prev, h.id]
                          )
                        }
                        className={`px-2 py-1 rounded-md text-[11px] border cursor-pointer ${
                          active
                            ? 'bg-midnight text-cloud border-midnight dark:bg-[#9DBCD0] dark:text-[#141326] dark:border-[#9DBCD0]'
                            : 'border-midnight/15 text-ink-muted dark:border-[#F0EDF6]/16 dark:text-[#C3BFD4]'
                        }`}
                      >
                        {h.name}
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-midnight/18 text-xs text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-xs bg-midnight text-cloud dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              Save chapter
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteGoal(deleteTarget.id)}
        title="Remove chapter?"
        message={`Remove "${deleteTarget?.title ?? ''}" and its milestones?`}
        confirmLabel="Remove"
      />
    </div>
  );
}
