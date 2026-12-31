import React, { useMemo, useState } from 'react';
import { CalendarDays, Check, Edit3, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { getOffsetDateKey, isHabitCompletedOn } from '../services/calculations';
import { isHabitScheduledOn } from '../services/metrics';
import { formatDurationCompact } from '../services/timer';
import type { PriorityType, TaskItem } from '../types/universe';
import { FocusTimerCard } from '../components/planner/FocusTimerCard';
import { ActivityTargetsPanel } from '../components/planner/ActivityTargetsPanel';
import {
  ConfirmDialog,
  EmptyState,
  ModalDialog,
  PageHeader,
  SectionTitle,
  SegmentedTabs,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

type PlannerView = 'daily' | 'weekly' | 'monthly';

export function PlannerPage() {
  const {
    state,
    todayKey,
    saveTask,
    toggleTaskComplete,
    deleteTask,
    toggleHabitComplete,
  } = useUniverse();

  const [view, setView] = useState<PlannerView>('daily');
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayKey);
  const [timeBlock, setTimeBlock] = useState('09:00');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [actualMinutes, setActualMinutes] = useState('');
  const [deadline, setDeadline] = useState('');
  const [goalId, setGoalId] = useState('');
  const [category, setCategory] = useState('Personal');
  const [priority, setPriority] = useState<PriorityType>('medium');
  const [recurring, setRecurring] = useState<TaskItem['recurring']>('none');
  const [error, setError] = useState('');

  const weekKeys = useMemo(() => Array.from({ length: 7 }, (_, i) => getOffsetDateKey(i - 1)), []);

  const monthCells = useMemo(() => {
    const base = new Date();
    const year = base.getFullYear();
    const month = base.getMonth();
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startWeekday = first.getDay();
    const cells: (string | null)[] = Array.from({ length: startWeekday }, () => null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    }
    return cells;
  }, []);

  const tasksForSelected = useMemo(
    () =>
      state.tasks
        .filter((t) => t.date === selectedDate)
        .sort((a, b) => (a.timeBlock ?? '23:59').localeCompare(b.timeBlock ?? '23:59')),
    [state.tasks, selectedDate]
  );

  const eventsForSelected = useMemo(
    () =>
      state.events
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [state.events, selectedDate]
  );

  const habitsForSelected = useMemo(
    () => state.habits.filter((h) => !h.archived && !h.paused && isHabitScheduledOn(h, selectedDate)),
    [state.habits, selectedDate]
  );

  const daySummary = useMemo(() => {
    const done = tasksForSelected.filter((t) => t.completed).length;
    const plannedMin = tasksForSelected.reduce((s, t) => s + t.durationMinutes, 0);
    const actualTaskMin = tasksForSelected.reduce((s, t) => s + (t.actualMinutes ?? 0), 0);
    const focusSeconds = state.focusSessions
      .filter((s) => s.date === selectedDate)
      .reduce((s, item) => s + item.focusedSeconds, 0);
    return { done, total: tasksForSelected.length, plannedMin, actualTaskMin, focusSeconds };
  }, [tasksForSelected, state.focusSessions, selectedDate]);

  const goalsById = useMemo(() => new Map(state.goals.map((g) => [g.id, g])), [state.goals]);

  const openCreate = (targetDate: string = selectedDate) => {
    setEditing(null);
    setTitle('');
    setDate(targetDate);
    setTimeBlock('09:30');
    setDurationMinutes('30');
    setActualMinutes('');
    setDeadline('');
    setGoalId('');
    setCategory('Personal');
    setPriority('medium');
    setRecurring('none');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (t: TaskItem) => {
    setEditing(t);
    setTitle(t.title);
    setDate(t.date);
    setTimeBlock(t.timeBlock ?? '09:30');
    setDurationMinutes(String(t.durationMinutes));
    setActualMinutes(t.actualMinutes !== undefined ? String(t.actualMinutes) : '');
    setDeadline(t.deadline ?? '');
    setGoalId(t.goalId ?? '');
    setCategory(t.category);
    setPriority(t.priority);
    setRecurring(t.recurring);
    setError('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a task title.');
      return;
    }
    const parsedActual = actualMinutes.trim() === '' ? undefined : Math.max(0, Number(actualMinutes) || 0);
    saveTask({
      id: editing?.id,
      title: title.trim(),
      date,
      timeBlock,
      durationMinutes: Math.max(5, Number(durationMinutes) || 30),
      actualMinutes: parsedActual,
      deadline: deadline.trim() || undefined,
      goalId: goalId || undefined,
      category,
      priority,
      completed: editing?.completed ?? false,
      recurring,
    });
    setSelectedDate(date);
    setModalOpen(false);
  };

  return (
    <div className="space-y-8 md:space-y-10">
      <PageHeader
        eyebrow="Day rhythm & focus"
        title="My Planner"
        subtitle="Arrange unhurried time blocks, quiet priorities, and measured intervals of deep focus."
        action={
          <>
            <SegmentedTabs
              options={[
                { value: 'daily', label: 'Daily' },
                { value: 'weekly', label: 'Weekly' },
                { value: 'monthly', label: 'Monthly' },
              ]}
              value={view}
              onChange={setView}
              ariaLabel="Planner view mode"
            />
            <button
              type="button"
              onClick={() => openCreate(selectedDate)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add entry
            </button>
          </>
        }
      />

      {/* Daily Summary Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-midnight/10 dark:border-[#F0EDF6]/12 bg-cloud-surface dark:bg-[#1F1E37] px-4 py-3">
          <p className="specimen-label text-ink-muted dark:text-[#9893B0]">Tasks tended</p>
          <p className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums mt-0.5">
            {daySummary.done} / {daySummary.total}
          </p>
        </div>
        <div className="rounded-xl border border-midnight/10 dark:border-[#F0EDF6]/12 bg-cloud-surface dark:bg-[#1F1E37] px-4 py-3">
          <p className="specimen-label text-ink-muted dark:text-[#9893B0]">Planned time</p>
          <p className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums mt-0.5">
            {daySummary.plannedMin}m
          </p>
        </div>
        <div className="rounded-xl border border-midnight/10 dark:border-[#F0EDF6]/12 bg-cloud-surface dark:bg-[#1F1E37] px-4 py-3">
          <p className="specimen-label text-ink-muted dark:text-[#9893B0]">Task actual</p>
          <p className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums mt-0.5">
            {daySummary.actualTaskMin}m
          </p>
        </div>
        <div className="rounded-xl border border-midnight/10 dark:border-[#F0EDF6]/12 bg-cloud-surface dark:bg-[#1F1E37] px-4 py-3">
          <p className="specimen-label text-ink-muted dark:text-[#9893B0]">Focus logged</p>
          <p className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums mt-0.5">
            {formatDurationCompact(daySummary.focusSeconds)}
          </p>
        </div>
      </section>

      <div className="grid lg:grid-cols-12 gap-9 lg:gap-10 items-start">
        <div className="lg:col-span-8 space-y-8">
          {view === 'daily' && (
            <>
              <ActivityTargetsPanel selectedDate={selectedDate} />

              <section>
                <SectionTitle
                  index="Day Sheet"
                  title={selectedDate === todayKey ? 'Today' : selectedDate}
                  meta={`${tasksForSelected.length} entries scheduled`}
                  action={
                    <input
                      type="date"
                      aria-label="Choose planner date"
                      value={selectedDate}
                      onChange={(e) => {
                        if (e.target.value) setSelectedDate(e.target.value);
                      }}
                      className="font-mono rounded-lg border border-midnight/15 px-3 py-1.5 text-xs bg-cloud-surface text-midnight dark:bg-[#17162A] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] tabular-nums"
                    />
                  }
                />
                {tasksForSelected.length === 0 ? (
                  <EmptyState
                    title="An unhurried, open sky"
                    description="Nothing is scheduled for this date yet. Add one quiet intention or preserve the open space."
                    actionLabel="Add entry"
                    onAction={() => openCreate(selectedDate)}
                  />
                ) : (
                  <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
                    {tasksForSelected.map((task) => {
                      const linkedGoal = task.goalId ? goalsById.get(task.goalId) : undefined;
                      const overdue = Boolean(task.deadline && !task.completed && task.deadline < todayKey);
                      return (
                        <li key={task.id} className="py-4 flex items-start gap-4">
                          <span className="w-14 font-mono text-[11px] text-lavender-deep dark:text-[#9DBCD0] tabular-nums pt-0.5 shrink-0">
                            {task.timeBlock ?? 'OPEN'}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleTaskComplete(task.id)}
                            aria-label={`Toggle ${task.title}`}
                            className={`mt-0.5 w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                              task.completed
                                ? 'bg-midnight border-midnight text-cloud dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                                : 'border-midnight/25 hover:border-lavender-deep dark:border-[#F0EDF6]/28'
                            }`}
                          >
                            {task.completed && <Check className="w-3 h-3" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className={`font-serif-display text-xl leading-tight ${task.completed ? 'line-through text-ink-muted dark:text-[#9893B0]' : 'text-midnight dark:text-[#F0EDF6]'}`}>
                              {task.title}
                            </p>
                            <p className="font-mono text-[10px] tracking-[0.06em] uppercase text-ink-muted dark:text-[#C3BFD4] mt-1 tabular-nums">
                              {task.durationMinutes}m planned
                              {task.actualMinutes !== undefined ? ` / ${task.actualMinutes}m actual` : ''}
                              {' · '}{task.category} · {task.priority}
                              {task.recurring !== 'none' ? ` · ${task.recurring}` : ''}
                            </p>
                            {(linkedGoal || task.deadline) && (
                              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[10px] text-lavender-deep dark:text-[#9DBCD0] tabular-nums">
                                {linkedGoal && <span>Goal: {linkedGoal.title}</span>}
                                {task.deadline && (
                                  <span className={overdue ? 'text-rose-deep dark:text-[#D8A9BD]' : ''}>
                                    {overdue ? 'Overdue · ' : 'Due '}{task.deadline}
                                  </span>
                                )}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEdit(task)}
                              aria-label={`Edit ${task.title}`}
                              className="p-1.5 text-ink-muted hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(task)}
                              aria-label={`Delete ${task.title}`}
                              className="p-1.5 text-ink-muted hover:text-rose-deep dark:text-[#C3BFD4] dark:hover:text-[#D8A9BD] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Linked Habits & Events for Selected Date */}
              <div className="grid sm:grid-cols-2 gap-6">
                <section>
                  <SectionTitle
                    title="Scheduled habits"
                    meta={`${habitsForSelected.filter((h) => isHabitCompletedOn(h, selectedDate)).length}/${habitsForSelected.length} done`}
                  />
                  {habitsForSelected.length === 0 ? (
                    <p className="text-xs text-ink-muted dark:text-[#9893B0]">No habits scheduled for this day.</p>
                  ) : (
                    <ul className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                      {habitsForSelected.slice(0, 6).map((h) => {
                        const done = isHabitCompletedOn(h, selectedDate);
                        return (
                          <li key={h.id} className="py-2 flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => toggleHabitComplete(h.id, selectedDate)}
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                                done
                                  ? 'bg-celestial-mint-deep border-celestial-mint-deep text-cloud-surface dark:bg-[#A8C7B7] dark:border-[#A8C7B7] dark:text-[#141326]'
                                  : 'border-midnight/22 dark:border-[#F0EDF6]/24'
                              }`}
                            >
                              {done && <Check className="w-2.5 h-2.5" />}
                            </button>
                            <span className={`text-sm truncate ${done ? 'line-through text-ink-muted dark:text-[#9893B0]' : 'text-midnight dark:text-[#F0EDF6]'}`}>
                              {h.name}
                            </span>
                            <Sparkles className="w-3 h-3 text-lavender-deep/50 ml-auto shrink-0" />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                <section>
                  <SectionTitle title="Calendar events" meta={`${eventsForSelected.length} linked`} />
                  {eventsForSelected.length === 0 ? (
                    <p className="text-xs text-ink-muted dark:text-[#9893B0]">No calendar events on this date.</p>
                  ) : (
                    <ul className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                      {eventsForSelected.map((ev) => (
                        <li key={ev.id} className="py-2 flex items-start gap-2.5">
                          <CalendarDays className="w-3.5 h-3.5 text-lavender-deep dark:text-[#9DBCD0] mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm text-midnight dark:text-[#F0EDF6] truncate">{ev.title}</p>
                            <p className="font-mono text-[10px] text-ink-muted dark:text-[#9893B0] tabular-nums">
                              {ev.startTime}–{ev.endTime} · {ev.category}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}

          {view === 'weekly' && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {weekKeys.map((dk) => {
                const items = state.tasks.filter((t) => t.date === dk);
                const dayLabel = new Date(`${dk}T00:00:00`).toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                });
                return (
                  <SurfaceCard key={dk} className="p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between pb-2 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(dk);
                          setView('daily');
                        }}
                        className={`font-serif-display text-lg cursor-pointer ${
                          dk === todayKey ? 'text-lavender-deep dark:text-[#9DBCD0]' : 'text-midnight dark:text-[#F0EDF6]'
                        }`}
                      >
                        {dayLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => openCreate(dk)}
                        aria-label={`Add task on ${dayLabel}`}
                        className="p-1 text-ink-muted hover:text-midnight dark:hover:text-[#F0EDF6] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {items.length === 0 ? (
                      <p className="quote-italic text-sm text-ink-muted dark:text-[#9893B0]">Clear day</p>
                    ) : (
                      <ul className="space-y-2 text-xs">
                        {items.map((t) => (
                          <li key={t.id} className="flex items-start gap-2">
                            <button
                              type="button"
                              onClick={() => toggleTaskComplete(t.id)}
                              className={`mt-0.5 w-3.5 h-3.5 rounded border shrink-0 flex items-center justify-center cursor-pointer ${
                                t.completed
                                  ? 'bg-midnight border-midnight text-cloud dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                                  : 'border-midnight/25 dark:border-[#F0EDF6]/28'
                              }`}
                            >
                              {t.completed && <Check className="w-2.5 h-2.5" />}
                            </button>
                            <span className={t.completed ? 'line-through text-ink-muted dark:text-[#9893B0]' : 'text-midnight dark:text-[#F0EDF6]'}>
                              {t.title}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </SurfaceCard>
                );
              })}
            </div>
          )}

          {view === 'monthly' && (
            <section>
              <SectionTitle
                index="Month View"
                title={new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                meta="Select any date to inspect its sheet"
              />
              <div className="grid grid-cols-7 rounded-xl overflow-hidden border border-midnight/12 dark:border-[#F0EDF6]/12">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d} className="py-2 text-center specimen-label text-ink-muted dark:text-[#C3BFD4] border-r last:border-r-0 border-b border-midnight/10 dark:border-[#F0EDF6]/10 bg-lavender/10 dark:bg-[#17162A]">
                    {d}
                  </div>
                ))}
                {monthCells.map((dk, idx) => {
                  if (!dk) {
                    return <div key={`empty-${idx}`} className="h-16 sm:h-20 border-r border-b border-midnight/8 dark:border-[#F0EDF6]/8 bg-lavender/4 dark:bg-[#141326]" />;
                  }
                  const count = state.tasks.filter((t) => t.date === dk).length;
                  const evCount = state.events.filter((e) => e.date === dk).length;
                  const active = dk === selectedDate;
                  return (
                    <button
                      key={dk}
                      type="button"
                      onClick={() => {
                        setSelectedDate(dk);
                        setView('daily');
                      }}
                      className={`h-16 sm:h-20 p-2 flex flex-col justify-between text-left border-r border-b border-midnight/10 dark:border-[#F0EDF6]/10 transition-colors cursor-pointer ${
                        active
                          ? 'bg-midnight text-cloud dark:bg-[#9DBCD0] dark:text-[#141326]'
                          : dk === todayKey
                          ? 'bg-lavender/20 text-midnight dark:bg-[#2A2847] dark:text-[#F0EDF6]'
                          : 'bg-cloud-surface text-midnight hover:bg-lavender/10 dark:bg-[#1F1E37] dark:text-[#F0EDF6] dark:hover:bg-[#2A2847]/70'
                      }`}
                    >
                      <span className="font-mono text-[11px] tabular-nums">{Number(dk.slice(-2))}</span>
                      {(count > 0 || evCount > 0) && (
                        <span className="font-mono text-[9.5px] opacity-80 truncate tabular-nums">
                          {count > 0 ? `${count}T` : ''} {evCount > 0 ? `${evCount}E` : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Advanced Focus Timer & Upcoming */}
        <aside className="lg:col-span-4 space-y-8">
          <FocusTimerCard />

          <section>
            <SectionTitle title="Coming up" meta="Pending entries" />
            <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
              {state.tasks
                .filter((t) => !t.completed && t.date > todayKey)
                .slice(0, 5)
                .map((t) => (
                  <li key={t.id} className="py-2.5 flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm text-midnight dark:text-[#F0EDF6] truncate">{t.title}</p>
                      <p className="text-[11px] text-ink-muted dark:text-[#C3BFD4]">{t.category}</p>
                    </div>
                    <span className="font-mono text-[10px] text-lavender-deep dark:text-[#9DBCD0] tabular-nums shrink-0">
                      {t.date.slice(5)}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        </aside>
      </div>

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit entry' : 'New planner entry'}>
        <form onSubmit={handleSave} className="space-y-4">
          {error && (
            <p className="text-xs text-rose-deep dark:text-[#D8A9BD] border border-rose-deep/35 bg-misty-rose/15 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Task title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Write project reflection"
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] outline-none"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full font-mono rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Time</label>
              <input
                type="time"
                value={timeBlock}
                onChange={(e) => setTimeBlock(e.target.value)}
                className="w-full font-mono rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Planned min</label>
              <input
                type="number"
                min={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full font-mono rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Actual min (opt)</label>
              <input
                type="number"
                min={0}
                value={actualMinutes}
                onChange={(e) => setActualMinutes(e.target.value)}
                placeholder="Auto from timer"
                className="w-full font-mono rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
            </div>
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Deadline (opt)</label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full font-mono rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
              >
                {['Personal', 'Career', 'Health', 'Learning', 'Finance', 'Lifestyle'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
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
              <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Repeat</label>
              <select
                value={recurring}
                onChange={(e) => setRecurring(e.target.value as TaskItem['recurring'])}
                className="w-full rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
              >
                <option value="none">None</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block specimen-label text-ink-muted dark:text-[#C3BFD4] mb-1">Link to goal (optional)</label>
            <select
              value={goalId}
              onChange={(e) => setGoalId(e.target.value)}
              className="w-full rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            >
              <option value="">No linked goal</option>
              {state.goals
                .filter((g) => g.status !== 'archived')
                .map((g) => (
                  <option key={g.id} value={g.id}>{g.title}</option>
                ))}
            </select>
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
              Save entry
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteTask(deleteTarget.id)}
        title="Delete entry?"
        message={`Remove "${deleteTarget?.title ?? ''}" from your planner?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
