import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { getOffsetDateKey } from '../services/calculations';
import type { CalendarEvent } from '../types/universe';
import {
  ModalDialog,
  PageHeader,
  SectionTitle,
  SegmentedTabs,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

type CalView = 'month' | 'week' | 'day';

const COLOR_MARK: Record<CalendarEvent['color'], string> = {
  sage: 'bg-mint-deep dark:bg-[#A8C7B7]',
  blush: 'bg-rose-deep dark:bg-[#D8A9BD]',
  lavender: 'bg-lavender-deep dark:bg-[#A99ACD]',
  honey: 'bg-moon-deep dark:bg-[#9DBCD0]',
  forest: 'bg-midnight dark:bg-[#F0EDF6]',
};

export function CalendarPage() {
  const { state, todayKey, saveEvent, deleteEvent } = useUniverse();

  const [view, setView] = useState<CalView>('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayKey);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [type, setType] = useState<CalendarEvent['type']>('event');
  const [color, setColor] = useState<CalendarEvent['color']>('sage');
  const [description, setDescription] = useState('');

  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const monthCells = useMemo(() => {
    const first = new Date(year, month, 1);
    const days = new Date(year, month + 1, 0).getDate();
    const cells: (string | null)[] = Array.from({ length: first.getDay() }, () => null);
    for (let d = 1; d <= days; d++) {
      cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    return cells;
  }, [year, month]);

  const weekKeys = useMemo(() => Array.from({ length: 7 }, (_, i) => getOffsetDateKey(i - 2)), []);

  const eventsOn = (dk: string) => state.events.filter((e) => e.date === dk);
  const goalsDueOn = (dk: string) => state.goals.filter((g) => g.targetDate === dk);

  const openAdd = (targetDate: string = selectedDate) => {
    setTitle('');
    setDate(targetDate);
    setStartTime('10:00');
    setEndTime('11:00');
    setType('event');
    setColor('sage');
    setDescription('');
    setModalOpen(true);
  };

  return (
    <div className="space-y-8 md:space-y-10">
      <PageHeader
        eyebrow="Lunar calendar"
        title="My Calendar"
        subtitle="Seasonal engagements, reminders, target dates, and gatherings arranged under calm skies."
        action={
          <>
            <SegmentedTabs
              options={[
                { value: 'month', label: 'Month' },
                { value: 'week', label: 'Week' },
                { value: 'day', label: 'Day' },
              ]}
              value={view}
              onChange={setView}
              ariaLabel="Calendar view mode"
            />
            <button
              type="button"
              onClick={() => openAdd(selectedDate)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud text-xs font-medium dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add date
            </button>
          </>
        }
      />

      <div className="grid lg:grid-cols-12 gap-9 lg:gap-10 items-start">
        <div className="lg:col-span-8">
          {view === 'month' && (
            <section>
              <div className="flex items-end justify-between pb-4 mb-2">
                <h2 className="font-serif-display text-4xl text-midnight dark:text-[#F0EDF6] leading-none">
                  {cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => setCursor(new Date(year, month - 1, 1))}
                    className="p-2 rounded-lg border border-midnight/15 text-midnight hover:bg-lavender/12 dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCursor(new Date());
                      setSelectedDate(todayKey);
                    }}
                    className="px-3 py-2 rounded-lg border border-midnight/15 font-mono text-[10px] tracking-[0.12em] uppercase text-midnight hover:bg-lavender/12 dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => setCursor(new Date(year, month + 1, 1))}
                    className="p-2 rounded-lg border border-midnight/15 text-midnight hover:bg-lavender/12 dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 rounded-xl overflow-hidden border border-midnight/12 dark:border-[#F0EDF6]/12">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div
                    key={d}
                    className="py-2 text-center specimen-label text-ink-muted dark:text-[#C3BFD4] border-r last:border-r-0 border-b border-midnight/10 dark:border-[#F0EDF6]/10 bg-lavender/10 dark:bg-[#17162A]"
                  >
                    {d}
                  </div>
                ))}
                {monthCells.map((dk, i) => {
                  if (!dk) {
                    return <div key={`b-${i}`} className="h-16 sm:h-20 border-r border-b border-midnight/8 dark:border-[#F0EDF6]/8 bg-lavender/4 dark:bg-[#141326]" />;
                  }
                  const evs = eventsOn(dk);
                  const active = dk === selectedDate;
                  return (
                    <button
                      key={dk}
                      type="button"
                      onClick={() => setSelectedDate(dk)}
                      className={`h-16 sm:h-20 p-2 flex flex-col justify-between text-left border-r border-b border-midnight/10 dark:border-[#F0EDF6]/10 transition-colors cursor-pointer ${
                        active
                          ? 'bg-gradient-to-br from-midnight to-plum text-cloud ring-1 ring-inset ring-lavender/50 dark:from-[#2F2A52] dark:to-[#493B5D] dark:text-[#F0EDF6] dark:ring-[#9DBCD0]/65'
                          : dk === todayKey
                          ? 'bg-lavender/18 text-midnight ring-1 ring-inset ring-dream-lavender/40 dark:bg-[#242342] dark:text-[#F0EDF6] dark:ring-[#A99ACD]/40'
                          : 'bg-cloud-surface text-midnight hover:bg-lavender/10 dark:bg-[#1F1E37] dark:text-[#F0EDF6] dark:hover:bg-[#2A2847]/70'
                      }`}
                    >
                      <span className={`font-mono text-[11px] tabular-nums ${active ? 'font-medium' : ''}`}>
                        {Number(dk.slice(-2))}
                      </span>
                      {evs.length > 0 && (
                        <div className="flex gap-1 flex-wrap">
                          {evs.slice(0, 4).map((ev) => (
                            <span
                              key={ev.id}
                              className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-cloud dark:bg-[#C6DAE8]' : COLOR_MARK[ev.color]}`}
                            />
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {view === 'week' && (
            <div className="grid sm:grid-cols-2 gap-4">
              {weekKeys.map((dk) => (
                <SurfaceCard key={dk} className="p-5">
                  <div className="flex items-center justify-between pb-2 mb-3 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
                    <span className="font-serif-display text-xl text-midnight dark:text-[#F0EDF6]">
                      {new Date(`${dk}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                    </span>
                    <button
                      type="button"
                      onClick={() => openAdd(dk)}
                      className="specimen-label text-ink-muted hover:text-midnight dark:text-[#9DBCD0] cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                  {eventsOn(dk).length === 0 ? (
                    <p className="quote-italic text-sm text-ink-muted dark:text-[#9893B0]">Open day</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {eventsOn(dk).map((ev) => (
                        <li key={ev.id} className="flex items-center gap-2">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${COLOR_MARK[ev.color]}`} />
                          <span className="font-medium text-midnight dark:text-[#F0EDF6] truncate">{ev.title}</span>
                          <span className="font-mono text-[10px] text-ink-muted dark:text-[#C3BFD4] tabular-nums ml-auto">{ev.startTime}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </SurfaceCard>
              ))}
            </div>
          )}

          {view === 'day' && (
            <section>
              <SectionTitle
                index="Day Sheet"
                title={selectedDate}
                meta={`${eventsOn(selectedDate).length} recorded engagements`}
                action={
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="font-mono rounded-lg border border-midnight/15 px-3 py-1.5 text-xs bg-cloud-surface text-midnight dark:bg-[#17162A] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] tabular-nums"
                  />
                }
              />
              {eventsOn(selectedDate).length === 0 ? (
                <p className="quote-italic text-lg text-ink-muted dark:text-[#C3BFD4] py-6">No engagements pinned on this day.</p>
              ) : (
                <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
                  {eventsOn(selectedDate).map((ev) => (
                    <li key={ev.id} className="py-4 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6]">{ev.title}</p>
                        <p className="font-mono text-[10.5px] text-ink-muted dark:text-[#C3BFD4] tabular-nums mt-0.5">
                          {ev.startTime} – {ev.endTime} · {ev.type} · {ev.category}
                        </p>
                        {ev.description && (
                          <p className="text-xs text-ink-soft dark:text-[#C3BFD4] mt-1.5">{ev.description}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteEvent(ev.id)}
                        aria-label={`Delete ${ev.title}`}
                        className="p-1.5 text-ink-muted hover:text-rose-deep dark:hover:text-[#D8A9BD] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        {/* Agenda Sidebar */}
        <aside className="lg:col-span-4 space-y-5">
          <SectionTitle index="Agenda" title={selectedDate} meta="Pinned margin notes" />
          {eventsOn(selectedDate).length === 0 && goalsDueOn(selectedDate).length === 0 ? (
            <p className="quote-italic text-base text-ink-muted dark:text-[#C3BFD4]">
              Nothing recorded for this day. Enjoy the quiet sky or pin an engagement below.
            </p>
          ) : (
            <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
              {eventsOn(selectedDate).map((ev) => (
                <li key={ev.id} className="py-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-midnight dark:text-[#F0EDF6]">{ev.title}</p>
                    <p className="font-mono text-[10px] text-ink-muted dark:text-[#C3BFD4] tabular-nums mt-0.5">
                      {ev.startTime} – {ev.endTime} · {ev.type}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteEvent(ev.id)}
                    aria-label={`Delete ${ev.title}`}
                    className="p-1 text-ink-muted hover:text-rose-deep dark:hover:text-[#D8A9BD] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
              {goalsDueOn(selectedDate).map((g) => (
                <li key={g.id} className="py-3 text-xs text-lavender-deep dark:text-[#9DBCD0]">
                  Chapter due: <strong className="text-midnight dark:text-[#F0EDF6] font-medium">{g.title}</strong>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => openAdd(selectedDate)}
            className="w-full py-2.5 rounded-lg border border-midnight/18 text-midnight text-xs font-medium hover:bg-lavender/12 dark:border-[#9DBCD0]/38 dark:text-[#F0EDF6] cursor-pointer"
          >
            + Pin engagement on {selectedDate}
          </button>
        </aside>
      </div>

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title="Pin calendar engagement">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            saveEvent({
              title: title.trim(),
              date,
              startTime,
              endTime,
              type,
              category: 'Personal',
              color,
              description: description.trim() || undefined,
            });
            setSelectedDate(date);
            setModalOpen(false);
          }}
          className="space-y-4"
        >
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Engagement title"
            className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
          />
          <div className="grid grid-cols-3 gap-3">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="font-mono rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
            />
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="font-mono rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
            />
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="font-mono rounded-lg px-2 py-2 text-xs bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as CalendarEvent['type'])}
              className="rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            >
              <option value="event">Event</option>
              <option value="deadline">Deadline</option>
              <option value="reminder">Reminder</option>
              <option value="milestone">Milestone</option>
            </select>
            <select
              value={color}
              onChange={(e) => setColor(e.target.value as CalendarEvent['color'])}
              className="rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            >
              <option value="sage">Celestial Mint</option>
              <option value="blush">Misty Rose</option>
              <option value="lavender">Dream Lavender</option>
              <option value="honey">Moonlit Blue</option>
              <option value="forest">Midnight Indigo</option>
            </select>
          </div>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional note..."
            className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
          />
          <div className="flex justify-end gap-2 pt-2">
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
              Save date
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
