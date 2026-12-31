import React, { useState } from 'react';
import { Check, Edit3, Plus, Trash2 } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { DREAMSCAPE_VISION_ISLAND } from '../mockData/initialState';
import type { VisionItem } from '../types/universe';
import {
  BotanicalRule,
  ConfirmDialog,
  CornerSprig,
  ModalDialog,
  PageHeader,
  SafeImage,
  SectionTitle,
  SurfaceCard,
} from '../components/ui/BotanicalUI';

export function VisionPage() {
  const { state, saveVisionItem, toggleVisionCompleted, deleteVisionItem } = useUniverse();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VisionItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VisionItem | null>(null);

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState<VisionItem['category']>('Sanctuary');
  const [kind, setKind] = useState<VisionItem['kind']>('dream');
  const [accent, setAccent] = useState<VisionItem['accent']>('sage');
  const [error, setError] = useState('');

  const dreams = state.visionItems.filter((v) => v.kind === 'dream');
  const bucket = state.visionItems.filter((v) => v.kind === 'bucket');
  const letters = state.visionItems.filter((v) => v.kind === 'letter');

  const openCreate = (defaultKind: VisionItem['kind'] = 'dream') => {
    setEditing(null);
    setTitle('');
    setCaption('');
    setCategory('Sanctuary');
    setKind(defaultKind);
    setAccent('lavender');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (item: VisionItem) => {
    setEditing(item);
    setTitle(item.title);
    setCaption(item.caption);
    setCategory(item.category);
    setKind(item.kind);
    setAccent(item.accent);
    setError('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a title.');
      return;
    }
    saveVisionItem({
      id: editing?.id,
      title: title.trim(),
      caption: caption.trim(),
      category,
      kind,
      accent,
      imageUrl: editing?.imageUrl,
      completed: editing?.completed ?? false,
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-10 md:space-y-12">
      <PageHeader
        eyebrow="Surreal vision horizon"
        title="My Vision"
        subtitle="Gather the distant floating worlds, experiences, and letters to your future self you are slowly drifting toward."
        action={
          <button
            type="button"
            onClick={() => openCreate('dream')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-midnight text-cloud-surface text-xs font-medium hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add vision
          </button>
        }
      />

      {/* Signature Panoramic Floating Islands Banner */}
      <figure className="relative rounded-2xl overflow-hidden border border-midnight/12 dark:border-[#F0EDF6]/15 min-h-[240px] sm:min-h-[290px] flex items-end bg-[#C7CBE0] dark:bg-[#19182F]">
        <SafeImage
          src={DREAMSCAPE_VISION_ISLAND}
          alt="Layered floating garden islands linked by soft mist and slender waterfalls above dawn clouds"
          className="absolute inset-0 w-full h-full object-cover object-center"
          accent="lavender"
          fallbackTitle="Floating Horizon"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#141326]/75 via-[#141326]/18 to-transparent" />
        <figcaption className="relative z-10 p-6 sm:p-8 max-w-xl text-[#F7F5FC]">
          <span className="specimen-label text-[#C6DAE8]">North star</span>
          <p className="font-serif-display italic text-2xl sm:text-3xl leading-snug mt-1">
            “Imagine gently, build patiently, and let the mist clear as you walk.”
          </p>
        </figcaption>
      </figure>

      {/* Dream Vision Grid */}
      <section>
        <SectionTitle index="Board" title="Dream scenes" meta="Places and ways of living you are shaping" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {dreams.map((item) => (
            <figure key={item.id} className="group flex flex-col">
              <div className="rounded-2xl overflow-hidden border border-midnight/12 dark:border-[#F0EDF6]/14 bg-cloud-surface dark:bg-[#1F1E37] aspect-[4/3]">
                <SafeImage
                  src={item.imageUrl}
                  alt={item.title}
                  accent={item.accent}
                  fallbackTitle={item.title}
                  className="w-full h-full object-cover dark:brightness-[0.9] dark:contrast-[1.03] transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <figcaption className="pt-4 pb-3 border-b border-midnight/10 dark:border-[#F0EDF6]/10 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                    {item.category}
                  </span>
                  <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6] mt-1 leading-tight">
                    {item.title}
                  </h3>
                  <p className="quote-italic text-sm text-plum/85 dark:text-[#C3BFD4] mt-1.5 leading-relaxed">
                    {item.caption}
                  </p>
                </div>
                <div className="flex items-center justify-end gap-0.5 pt-1">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    aria-label={`Edit ${item.title}`}
                    className="p-1.5 text-mist-muted hover:text-midnight dark:text-[#9893B0] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    aria-label={`Delete ${item.title}`}
                    className="p-1.5 text-mist-muted hover:text-misty-rose-deep dark:text-[#9893B0] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <BotanicalRule />

      <div className="grid lg:grid-cols-12 gap-9 lg:gap-10 items-start">
        <div className="lg:col-span-6">
          <SectionTitle
            index="Someday"
            title="Bucket list"
            meta="Experiences reserved for future seasons"
            action={
              <button
                type="button"
                onClick={() => openCreate('bucket')}
                className="specimen-label text-dream-lavender-deep hover:text-midnight dark:text-[#9DBCD0] underline underline-offset-4 cursor-pointer"
              >
                + Add item
              </button>
            }
          />
          <ul className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
            {bucket.map((item) => (
              <li key={item.id} className="py-3.5 flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => toggleVisionCompleted(item.id)}
                  aria-label={`Toggle ${item.title}`}
                  className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                    item.completed
                      ? 'bg-midnight border-midnight text-cloud-surface dark:bg-[#A8C7B7] dark:border-[#A8C7B7] dark:text-[#141326]'
                      : 'border-midnight/25 dark:border-[#F0EDF6]/28'
                  }`}
                >
                  {item.completed && <Check className="w-3 h-3" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-medium ${item.completed ? 'line-through text-mist-muted dark:text-[#9893B0]' : 'text-midnight dark:text-[#F0EDF6]'}`}>
                    {item.title}
                  </p>
                  {item.caption && (
                    <p className="text-xs text-mist-muted dark:text-[#9893B0] mt-0.5">{item.caption}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(item)}
                  aria-label={`Delete ${item.title}`}
                  className="p-1 text-mist-muted hover:text-misty-rose-deep cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-6 space-y-5">
          {letters.map((letter) => (
            <SurfaceCard framed key={letter.id} className="relative p-7 sm:p-9 overflow-hidden">
              <CornerSprig className="absolute top-3 right-3 w-12 h-12 opacity-75" />
              <div className="flex items-start justify-between gap-2 mb-3 pr-10">
                <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">Future-self letter</span>
                <button
                  type="button"
                  onClick={() => openEdit(letter)}
                  aria-label={`Edit ${letter.title}`}
                  className="p-1 text-mist-muted hover:text-midnight dark:text-[#C3BFD4] cursor-pointer relative z-10"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
              <h3 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] leading-tight">
                {letter.title}
              </h3>
              <p className="quote-italic text-lg leading-relaxed text-plum/90 dark:text-[#DDD9EC] mt-4">
                “{letter.caption}”
              </p>
              <p className="font-mono text-[10px] tracking-[0.12em] uppercase text-mist-muted dark:text-[#9893B0] mt-6 tabular-nums">
                Written {letter.createdAt}
              </p>
            </SurfaceCard>
          ))}
          <button
            type="button"
            onClick={() => openCreate('letter')}
            className="w-full py-3.5 rounded-xl border border-dashed border-midnight/22 text-xs font-medium text-plum/85 hover:bg-cloud dark:border-[#F0EDF6]/20 dark:text-[#C3BFD4] dark:hover:bg-[#1F1E37] cursor-pointer"
          >
            + Write another letter to your future self
          </button>
        </div>
      </div>

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit vision item' : 'Add to your vision'}>
        <form onSubmit={handleSave} className="space-y-4">
          {error && <p className="text-xs text-misty-rose-deep border border-misty-rose/45 bg-misty-rose/12 px-3 py-2 rounded-lg">{error}</p>}
          <div>
            <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1">Format</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as VisionItem['kind'])}
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]"
            >
              <option value="dream">Dream scene</option>
              <option value="bucket">Bucket list item</option>
              <option value="letter">Future-self letter</option>
            </select>
          </div>
          <div>
            <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]"
            />
          </div>
          <div>
            <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1">Note</label>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as VisionItem['category'])}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]"
              >
                {['Sanctuary', 'Growth', 'Travel', 'Craft', 'Wellbeing'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block specimen-label text-mist-muted dark:text-[#C3BFD4] mb-1">Tone</label>
              <select
                value={accent}
                onChange={(e) => setAccent(e.target.value as VisionItem['accent'])}
                className="w-full rounded-lg px-3 py-2 text-sm bg-cloud border border-midnight/14 dark:bg-[#17162A] dark:border-[#F0EDF6]/16 dark:text-[#F0EDF6]"
              >
                {['sage', 'blush', 'lavender', 'honey'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-midnight/16 text-xs font-medium text-midnight dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] cursor-pointer">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-lg text-xs font-medium bg-midnight text-cloud-surface dark:bg-[#9DBCD0] dark:text-[#141326] cursor-pointer">
              Save
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteVisionItem(deleteTarget.id)}
        title="Remove vision item?"
        message={`Remove "${deleteTarget?.title ?? ''}" from your vision board?`}
        confirmLabel="Remove"
      />
    </div>
  );
}
