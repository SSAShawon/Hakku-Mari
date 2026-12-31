import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import type { JobApplication } from '../types/universe';
import {
  ModalDialog,
  PageHeader,
  ProgressBar,
  SectionTitle,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

const STAGES: JobApplication['stage'][] = ['Saved', 'Applied', 'Interview', 'Offer', 'Closed'];

export function CareerPage() {
  const {
    state,
    todayKey,
    toggleCareerGoal,
    toggleProjectMilestone,
    saveJobApplication,
    deleteJobApplication,
    updateInterviewNotes,
  } = useUniverse();

  const [appModal, setAppModal] = useState(false);
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [location, setLocation] = useState('Remote');
  const [stage, setStage] = useState<JobApplication['stage']>('Saved');

  return (
    <div className="space-y-10 md:space-y-12">
      <PageHeader
        eyebrow="Craft & vocation"
        title="My Career"
        subtitle="Selected craftwork, correspondence tracker, vocational horizons, and quiet interview preparation."
        action={
          <button
            type="button"
            onClick={() => setAppModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Track correspondence
          </button>
        }
      />

      {/* Numbered Portfolio Project Cards */}
      <section>
        <SectionTitle index="Portfolio" title="Selected works" meta="Active milestones across your creative craft" />
        <div className="grid md:grid-cols-3 gap-6">
          {state.career.projects.map((p, idx) => {
            const done = p.milestones.filter((m) => m.done).length;
            const pct = p.milestones.length ? Math.round((done / p.milestones.length) * 100) : 0;
            return (
              <SurfaceCard key={p.id} className="p-6 flex flex-col gap-4">
                <div>
                  <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-lavender-deep dark:text-[#9DBCD0]">
                    No. {String(idx + 1).padStart(2, '0')} · {p.status}
                  </span>
                  <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] mt-1 leading-tight">
                    {p.title}
                  </h3>
                  <p className="quote-italic text-xs text-ink-muted dark:text-[#C3BFD4] mt-0.5">{p.role}</p>
                  <p className="text-xs text-ink-soft dark:text-[#C3BFD4] mt-2 leading-relaxed">
                    {p.summary}
                  </p>
                </div>
                <ProgressBar value={pct} tone={p.status === 'Completed' ? 'sage' : 'lavender'} />
                <ul className="space-y-2 text-xs pt-1">
                  {p.milestones.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => toggleProjectMilestone(p.id, m.id)}
                        className="flex items-start gap-2.5 text-left cursor-pointer"
                      >
                        <span
                          className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            m.done
                              ? 'bg-midnight border-midnight text-cloud dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                              : 'border-midnight/25 dark:border-[#F0EDF6]/28'
                          }`}
                        >
                          {m.done && <Check className="w-2.5 h-2.5" />}
                        </span>
                        <span className={m.done ? 'line-through text-ink-muted dark:text-[#9893B0]' : 'text-midnight dark:text-[#F0EDF6]'}>
                          {m.title}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </SurfaceCard>
            );
          })}
        </div>
      </section>

      <div className="grid lg:grid-cols-12 gap-9 lg:gap-10 items-start">
        {/* Application Registry Table */}
        <section className="lg:col-span-7 overflow-x-auto">
          <SectionTitle index="Registry" title="Application ledger" />
          <table className="w-full min-w-[480px] text-left border-collapse border-t border-midnight/14 dark:border-[#F0EDF6]/14">
            <thead>
              <tr className="border-b border-midnight/14 dark:border-[#F0EDF6]/14">
                <th className="py-2.5 pr-3 specimen-label text-ink-muted dark:text-[#C3BFD4] font-normal">Role &amp; Studio</th>
                <th className="py-2.5 pr-3 specimen-label text-ink-muted dark:text-[#C3BFD4] font-normal">Location</th>
                <th className="py-2.5 pr-3 specimen-label text-ink-muted dark:text-[#C3BFD4] font-normal">Stage</th>
                <th className="py-2.5 specimen-label text-ink-muted font-normal" />
              </tr>
            </thead>
            <tbody className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/14 dark:border-[#F0EDF6]/14">
              {state.career.applications.map((app) => (
                <tr key={app.id} className="hover:bg-lavender/6 dark:hover:bg-[#1F1E37]/50 transition-colors">
                  <td className="py-3 pr-3">
                    <p className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] leading-tight">{app.role}</p>
                    <p className="font-mono text-[10px] text-ink-muted dark:text-[#C3BFD4] mt-0.5 tabular-nums">{app.company} · {app.appliedDate}</p>
                  </td>
                  <td className="py-3 pr-3 text-xs text-ink-soft dark:text-[#C3BFD4]">{app.location}</td>
                  <td className="py-3 pr-3">
                    <select
                      aria-label={`Stage for ${app.company}`}
                      value={app.stage}
                      onChange={(e) => saveJobApplication({ ...app, stage: e.target.value as JobApplication['stage'] })}
                      className="rounded-lg border border-midnight/15 px-2.5 py-1 text-xs bg-cloud-surface text-midnight dark:bg-[#17162A] dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6]"
                    >
                      {STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                    </select>
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => deleteJobApplication(app.id)}
                      aria-label={`Remove ${app.company}`}
                      className="p-1.5 text-ink-muted hover:text-rose-deep dark:hover:text-[#D8A9BD] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Career Goals & Interview Notes */}
        <aside className="lg:col-span-5 space-y-8">
          <section>
            <SectionTitle index="Horizon" title="Vocational goals" />
            <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
              {state.career.goals.map((g) => (
                <li key={g.id} className="py-3">
                  <button
                    type="button"
                    onClick={() => toggleCareerGoal(g.id)}
                    className="w-full flex items-start gap-3 text-left cursor-pointer"
                  >
                    <span
                      className={`mt-1 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        g.done
                          ? 'bg-midnight border-midnight text-cloud dark:bg-[#9DBCD0] dark:border-[#9DBCD0] dark:text-[#141326]'
                          : 'border-midnight/25 dark:border-[#F0EDF6]/28'
                      }`}
                    >
                      {g.done && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <div>
                      <p className={g.done ? 'line-through text-ink-muted dark:text-[#9893B0] text-sm' : 'text-midnight dark:text-[#F0EDF6] text-sm font-medium'}>
                        {g.title}
                      </p>
                      <p className="font-mono text-[10px] tracking-[0.08em] uppercase text-ink-muted dark:text-[#C3BFD4] mt-0.5">{g.horizon}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <SurfaceCard framed className="p-6">
            <SectionTitle title="Interview notes" meta="Auto-saved locally" />
            <textarea
              rows={5}
              value={state.career.interviewNotes}
              onChange={(e) => updateInterviewNotes(e.target.value)}
              className="w-full paper-ruled bg-transparent text-sm text-midnight dark:text-[#F0EDF6] outline-none resize-y"
            />
          </SurfaceCard>
        </aside>
      </div>

      <ModalDialog open={appModal} onClose={() => setAppModal(false)} title="Track application" size="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!company.trim() || !role.trim()) return;
            saveJobApplication({ company: company.trim(), role: role.trim(), location, stage, appliedDate: todayKey });
            setCompany('');
            setRole('');
            setAppModal(false);
          }}
          className="space-y-4"
        >
          <input
            type="text"
            required
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Studio or organization"
            className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
          />
          <input
            type="text"
            required
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Role title"
            className="w-full rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Location"
              className="rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            />
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as JobApplication['stage'])}
              className="rounded-lg px-3 py-2 text-sm bg-cloud-canvas border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            >
              {STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAppModal(false)}
              className="px-4 py-2 rounded-lg border border-midnight/18 text-xs text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs bg-midnight text-cloud dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
