import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { DREAMSCAPE_LIBRARY_DREAM } from '../mockData/initialState';
import type { BookItem } from '../types/universe';
import {
  ModalDialog,
  PageHeader,
  ProgressBar,
  SafeImage,
  SectionTitle,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

const DREAM_COVERS: Record<BookItem['accent'], string> = {
  sage: 'bg-gradient-to-br from-[#2C4646] to-[#1E2E3A] text-[#F0EDF6]',
  blush: 'bg-gradient-to-br from-[#5B3B54] to-[#2F2342] text-[#F0EDF6]',
  lavender: 'bg-gradient-to-br from-[#453A68] to-[#23203E] text-[#F0EDF6]',
  honey: 'bg-gradient-to-br from-[#354E6B] to-[#1D2842] text-[#F0EDF6]',
  forest: 'bg-gradient-to-br from-[#25243F] to-[#141326] text-[#F0EDF6]',
};

export function LearningPage() {
  const { state, updateBookPages, addBook, deleteBook, advanceCourseLesson, addStudySession } = useUniverse();

  const [bookModal, setBookModal] = useState(false);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [totalPages, setTotalPages] = useState('250');
  const [category, setCategory] = useState('Essays');

  const [studyTopic, setStudyTopic] = useState('');
  const [studyMins, setStudyMins] = useState('30');

  const totalPagesRead = state.learning.books.reduce((acc, b) => acc + b.pagesRead, 0);

  return (
    <div className="space-y-10 md:space-y-12">
      <PageHeader
        eyebrow={`Cloud library · ${totalPagesRead.toLocaleString()} pages read`}
        title="My Learning"
        subtitle="A serene open-air library above the clouds for your reading shelf, coursework, quiet study hours, and growing skills."
        action={
          <button
            type="button"
            onClick={() => setBookModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add book
          </button>
        }
      />

      {/* Atmospheric Cloud Library Feature Banner */}
      <section className="grid lg:grid-cols-12 rounded-2xl overflow-hidden border border-midnight/12 dark:border-[#F0EDF6]/15 bg-cloud-surface dark:bg-[#1F1E37]">
        <div className="lg:col-span-5 relative min-h-[220px]">
          <SafeImage
            src={DREAMSCAPE_LIBRARY_DREAM}
            alt="An open-air cloud library pavilion framed by lavender stone arches and glowing vines"
            className="w-full h-full object-cover object-center"
            accent="lavender"
            fallbackTitle="Cloud Library"
          />
        </div>
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-4">
          <div>
            <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">Current sanctuary shelf</span>
            <h2 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] mt-1 leading-tight">
              Quiet hours build lasting wonder
            </h2>
            <p className="text-sm text-plum/85 dark:text-[#C3BFD4] mt-2 max-w-lg leading-relaxed">
              Read twenty gentle pages, finish a single lesson, or log an unhurried study session. Every curious step expands your world.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
            <div>
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Books</span>
              <span className="block font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums mt-0.5">
                {state.learning.books.length}
              </span>
            </div>
            <div>
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Courses</span>
              <span className="block font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums mt-0.5">
                {state.learning.courses.length}
              </span>
            </div>
            <div>
              <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">Pages</span>
              <span className="block font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] tabular-nums mt-0.5">
                {totalPagesRead}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Luminous Bookshelf */}
      <section>
        <SectionTitle index="Reading" title="Current library" meta="Record +20 pages after an evening read" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {state.learning.books.map((book) => {
            const pct = Math.round((book.pagesRead / Math.max(1, book.totalPages)) * 100);
            return (
              <div key={book.id} className="flex flex-col rounded-2xl border border-midnight/12 dark:border-[#F0EDF6]/14 bg-cloud-surface dark:bg-[#1F1E37] overflow-hidden">
                <div className={`p-5 min-h-[164px] flex flex-col justify-between relative ${DREAM_COVERS[book.accent]}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[9.5px] tracking-[0.14em] uppercase opacity-80">
                      {book.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteBook(book.id)}
                      aria-label={`Remove ${book.title}`}
                      className="opacity-65 hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div>
                    <h3 className="font-serif-display text-2xl leading-[1.08]">{book.title}</h3>
                    <p className="quote-italic text-sm opacity-85 mt-1">{book.author}</p>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex justify-between font-mono text-[10px] tabular-nums text-mist-muted dark:text-[#C3BFD4]">
                      <span>{book.pagesRead} / {book.totalPages} pp.</span>
                      <span>{pct}%</span>
                    </div>
                    <ProgressBar value={pct} tone="lavender" />
                  </div>
                  <button
                    type="button"
                    disabled={book.pagesRead >= book.totalPages}
                    onClick={() => updateBookPages(book.id, book.pagesRead + 20)}
                    className="w-full py-2 rounded-lg border border-midnight/16 text-midnight text-xs font-medium hover:bg-cloud disabled:opacity-40 dark:border-[#9DBCD0]/30 dark:text-[#F0EDF6] dark:hover:bg-[#2A2847] cursor-pointer"
                  >
                    {book.pagesRead >= book.totalPages ? 'Completed' : '+ 20 pages'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid lg:grid-cols-12 gap-9 lg:gap-10 items-start">
        <section className="lg:col-span-7">
          <SectionTitle index="Studies" title="Courses in progress" />
          <div className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
            {state.learning.courses.map((course) => {
              const pct = Math.round((course.completedLessons / Math.max(1, course.totalLessons)) * 100);
              return (
                <div key={course.id} className="py-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] leading-tight">
                        {course.title}
                      </h3>
                      <p className="text-xs text-mist-muted dark:text-[#9893B0] mt-0.5">
                        {course.provider} · Next: {course.nextLesson}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={course.completedLessons >= course.totalLessons}
                      onClick={() => advanceCourseLesson(course.id)}
                      className="px-3 py-1.5 rounded-lg border border-midnight/16 text-midnight text-xs font-medium hover:bg-cloud disabled:opacity-40 whitespace-nowrap dark:border-[#9DBCD0]/35 dark:text-[#F0EDF6] cursor-pointer"
                    >
                      +1 lesson
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1"><ProgressBar value={pct} tone="sage" /></div>
                    <span className="font-mono text-[11px] tabular-nums text-mist-muted dark:text-[#C3BFD4]">
                      {course.completedLessons}/{course.totalLessons}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <aside className="lg:col-span-5 space-y-8">
          <SurfaceCard className="p-6 space-y-4">
            <SectionTitle index="Study Log" title="Log session" />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!studyTopic.trim()) return;
                addStudySession(studyTopic.trim(), Math.max(5, Number(studyMins) || 30));
                setStudyTopic('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={studyTopic}
                onChange={(e) => setStudyTopic(e.target.value)}
                placeholder="Topic studied..."
                className="flex-1 min-w-0 rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]"
              />
              <input
                type="number"
                min={5}
                value={studyMins}
                onChange={(e) => setStudyMins(e.target.value)}
                className="w-16 font-mono rounded-lg px-2 py-2 text-sm text-center bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] tabular-nums"
              />
              <button type="submit" className="px-3.5 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer">
                Log
              </button>
            </form>
            <ul className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/8 text-xs pt-1">
              {state.learning.studySessions.slice(0, 5).map((s) => (
                <li key={s.id} className="py-2 flex justify-between gap-2">
                  <span className="text-midnight dark:text-[#F0EDF6] truncate">{s.topic}</span>
                  <span className="font-mono text-[10.5px] text-mist-muted dark:text-[#9893B0] tabular-nums shrink-0">{s.durationMinutes}m · {s.date.slice(5)}</span>
                </li>
              ))}
            </ul>
          </SurfaceCard>

          <section>
            <SectionTitle title="Skills in progress" />
            <div className="space-y-3">
              {state.learning.skills.map((sk) => (
                <div key={sk.id} className="space-y-1">
                  <div className="flex justify-between text-xs tabular-nums">
                    <span className="text-midnight dark:text-[#F0EDF6]">{sk.name}</span>
                    <span className="font-mono text-[10.5px] text-mist-muted dark:text-[#C3BFD4]">{sk.level}%</span>
                  </div>
                  <ProgressBar value={sk.level} tone="honey" />
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>

      <ModalDialog open={bookModal} onClose={() => setBookModal(false)} title="Add a new book" size="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            addBook({
              title: title.trim(),
              author: author.trim() || 'Unknown author',
              pagesRead: 0,
              totalPages: Math.max(10, Number(totalPages) || 200),
              status: 'Queue',
              category,
              accent: 'lavender',
            });
            setTitle('');
            setAuthor('');
            setBookModal(false);
          }}
          className="space-y-4"
        >
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Book title" className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]" />
          <input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Author" className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]" />
          <div className="grid grid-cols-2 gap-3">
            <input type="number" min={10} value={totalPages} onChange={(e) => setTotalPages(e.target.value)} placeholder="Pages" className="font-mono rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6] tabular-nums" />
            <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Subject" className="rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBookModal(false)} className="px-4 py-2 rounded-lg border border-midnight/16 text-xs text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg text-xs bg-midnight text-cloud-surface dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer">Add book</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
