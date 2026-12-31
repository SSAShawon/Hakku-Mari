import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Sparkles } from 'lucide-react';
import type { BlossomType } from '../../types/universe';

/** Subtle atmospheric horizon divider with a delicate four-point starlight mark. */
export function BotanicalRule({
  className = '',
  ornament = true,
}: {
  className?: string;
  ornament?: boolean;
}) {
  if (!ornament) {
    return <hr className={`border-0 border-t border-midnight/10 dark:border-[#F0EDF6]/10 ${className}`} />;
  }
  return (
    <div className={`flex items-center gap-4 ${className}`} aria-hidden="true">
      <div className="flex-1 h-px bg-gradient-to-r from-transparent via-midnight/14 to-midnight/18 dark:via-[#9DBCD0]/20 dark:to-[#A99ACD]/28" />
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-dream-lavender-deep dark:text-[#9DBCD0] shrink-0">
        <path
          d="M8 1C8.5 5 11 7.5 15 8C11 8.5 8.5 11 8 15C7.5 11 5 8.5 1 8C5 7.5 7.5 5 8 1Z"
          stroke="currentColor"
          strokeWidth="0.9"
          fill="currentColor"
          fillOpacity="0.16"
        />
      </svg>
      <div className="flex-1 h-px bg-gradient-to-l from-transparent via-midnight/14 to-midnight/18 dark:via-[#9DBCD0]/20 dark:to-[#A99ACD]/28" />
    </div>
  );
}

/** Delicate crescent & mist arc flourish for poetic note/letter cards. */
export function CornerSprig({ className = '' }: { className?: string }) {
  return (
    <svg
      width="48"
      height="48"
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none text-dream-lavender-deep/35 dark:text-[#9DBCD0]/35 ${className}`}
    >
      <path
        d="M32 10A11 11 0 1 0 38 28A9 9 0 1 1 32 10Z"
        stroke="currentColor"
        strokeWidth="1"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <circle cx="14" cy="14" r="1.2" fill="currentColor" />
      <circle cx="22" cy="8" r="0.85" fill="currentColor" opacity="0.7" />
      <circle cx="40" cy="36" r="1" fill="currentColor" opacity="0.6" />
    </svg>
  );
}

/** Atmospheric dreamscape surface — serene translucent tonal layer with soft hairline and specular rim. */
export function SurfaceCard({
  children,
  className = '',
  muted = false,
  framed = false,
}: {
  children: React.ReactNode;
  className?: string;
  muted?: boolean;
  framed?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border transition-all duration-200 ${
        muted
          ? 'bg-cloud/68 border-midnight/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] dark:bg-[#1A1930]/82 dark:border-[#F0EDF6]/10 dark:shadow-[inset_0_1px_0_rgba(240,237,246,0.05)]'
          : 'bg-cloud-surface/92 border-midnight/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_10px_28px_-18px_rgba(37,36,63,0.16)] dark:bg-[#1F1E37]/88 dark:border-[#F0EDF6]/13 dark:shadow-[inset_0_1px_0_rgba(240,237,246,0.08),0_14px_34px_-18px_rgba(8,7,20,0.65)]'
      } ${framed ? 'ring-1 ring-inset ring-dream-lavender/32 dark:ring-[#9DBCD0]/24' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

/** Ethereal page masthead with soft kicker, sculptural Fraunces display title, and signature celestial horizon rule. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  action,
  folio,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  folio?: string;
}) {
  return (
    <header className="mb-8 md:mb-10">
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between pb-6">
        <div className="space-y-2.5 min-w-0">
          {(eyebrow || folio) && (
            <div className="flex items-center gap-2 text-dream-lavender-deep dark:text-[#9DBCD0]">
              {folio && <span className="specimen-label">{folio}</span>}
              {folio && eyebrow && <span aria-hidden="true" className="opacity-50">·</span>}
              {eyebrow && <span className="specimen-label">{eyebrow}</span>}
            </div>
          )}
          <h1 className="font-serif-display text-4xl sm:text-5xl text-midnight dark:text-[#F0EDF6] leading-[1.03] tracking-[-0.02em]">
            {title}
          </h1>
          {subtitle && (
            <p className="text-[14.5px] sm:text-[15px] text-plum/85 dark:text-[#C3BFD4] max-w-2xl leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
        {action && <div className="flex items-center gap-2.5 shrink-0 flex-wrap">{action}</div>}

        {/* Signature Celestial Horizon Rule */}
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 flex items-center gap-3 pointer-events-none">
          <div className="flex-1 h-px bg-gradient-to-r from-[#6D5D9B]/35 via-[#9DBCD0]/40 to-[#D8A9BD]/25 dark:from-[#A99ACD]/38 dark:via-[#9DBCD0]/32 dark:to-transparent" />
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" className="text-dream-lavender-deep/70 dark:text-[#9DBCD0]/70 shrink-0">
            <path
              d="M8 1C8.6 5.2 10.8 7.4 15 8C10.8 8.6 8.6 10.8 8 15C7.4 10.8 5.2 8.6 1 8C5.2 7.4 7.4 5.2 8 1Z"
              fill="currentColor"
            />
          </svg>
        </div>
      </div>
    </header>
  );
}

/** Clean dreamscape section header with quiet kicker and single-line action. */
export function SectionTitle({
  title,
  meta,
  action,
  index,
}: {
  title: string;
  meta?: string;
  action?: React.ReactNode;
  index?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-4 pb-3 mb-5 border-b border-midnight/10 dark:border-[#F0EDF6]/10">
      <div className="min-w-0">
        {index && (
          <span className="block specimen-label text-dream-lavender-deep dark:text-[#9DBCD0] mb-1">
            {index}
          </span>
        )}
        <h2 className="font-serif-display text-[26px] text-midnight dark:text-[#F0EDF6] leading-tight">
          {title}
        </h2>
        {meta && (
          <p className="text-xs text-mist-muted dark:text-[#9893B0] mt-0.5 tabular-nums">
            {meta}
          </p>
        )}
      </div>
      {action && <div className="shrink-0 pb-0.5">{action}</div>}
    </div>
  );
}

/** Airy unboxed metric anchored by a soft luminous hairline. */
export function StatMetric({
  label,
  value,
  hint,
  onClick,
}: {
  label: string;
  value: string;
  hint?: string;
  onClick?: () => void;
}) {
  const inner = (
    <div className="border-t border-midnight/14 dark:border-[#F0EDF6]/16 pt-3.5 pb-1">
      <span className="block specimen-label text-mist-muted dark:text-[#9893B0]">{label}</span>
      <span className="block mt-1.5 font-serif-display text-3xl sm:text-[34px] text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
        {value}
      </span>
      {hint && (
        <span className="block mt-2 text-xs text-plum/80 dark:text-[#C3BFD4]/85 truncate">
          {hint}
        </span>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left group cursor-pointer"
      >
        <div className="border-t border-midnight/14 group-hover:border-dream-lavender-deep dark:border-[#F0EDF6]/16 dark:group-hover:border-[#9DBCD0] pt-3.5 pb-1 transition-colors duration-200">
          <span className="block specimen-label text-mist-muted dark:text-[#9893B0] group-hover:text-midnight dark:group-hover:text-[#F0EDF6] transition-colors">
            {label}
          </span>
          <span className="block mt-1.5 font-serif-display text-3xl sm:text-[34px] text-midnight dark:text-[#F0EDF6] tabular-nums leading-none">
            {value}
          </span>
          {hint && (
            <span className="block mt-2 text-xs text-plum/80 dark:text-[#C3BFD4]/85 truncate">
              {hint}
            </span>
          )}
        </div>
      </button>
    );
  }

  return inner;
}

/** Graceful underline navigation rail with gliding moonlit indicator. */
export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = 'Filter options',
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex flex-wrap items-center gap-x-4 gap-y-1.5 sm:gap-x-5 border-b border-midnight/12 dark:border-[#F0EDF6]/14 max-w-full"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`relative pb-2.5 text-xs font-medium tracking-wide whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
              active
                ? 'text-midnight dark:text-[#F0EDF6]'
                : 'text-mist-muted hover:text-midnight dark:text-[#9893B0] dark:hover:text-[#F0EDF6]'
            }`}
          >
            {opt.label}
            {active && (
              <motion.span
                layoutId={`tab-rule-${ariaLabel}`}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-x-0 -bottom-px h-[2px] bg-dream-lavender-deep dark:bg-[#9DBCD0]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Slender luminous progress horizon bar in mint, rose, lavender, or moonlit blue. */
export function ProgressBar({
  value,
  tone = 'sage',
  height = 'h-[4px]',
  label,
}: {
  value: number;
  tone?: 'sage' | 'blush' | 'lavender' | 'honey' | 'forest';
  height?: string;
  label?: string;
}) {
  const pct = Math.min(100, Math.max(0, value));
  const toneClass: Record<string, string> = {
    sage: 'bg-gradient-to-r from-[#5B8574] to-[#9DBCD0] dark:from-[#A8C7B7] dark:to-[#9DBCD0]',
    blush: 'bg-gradient-to-r from-[#9D637C] to-[#D8A9BD] dark:from-[#C98DA6] dark:to-[#D8A9BD]',
    lavender: 'bg-gradient-to-r from-[#6D5D9B] to-[#A99ACD] dark:from-[#A99ACD] dark:to-[#C6BBE2]',
    honey: 'bg-gradient-to-r from-[#4E728A] to-[#9DBCD0] dark:from-[#9DBCD0] dark:to-[#C6DAE8]',
    forest: 'bg-midnight dark:bg-[#F0EDF6]',
  };

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress'}
      className={`w-full ${height} rounded-full bg-midnight/9 dark:bg-[#F0EDF6]/10 overflow-hidden`}
    >
      <motion.div
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className={`h-full rounded-full ${toneClass[tone]}`}
      />
    </div>
  );
}

export function ModalDialog({
  open,
  onClose,
  title,
  description,
  children,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const widthClass = size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-2xl' : 'max-w-lg';

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#141326]/65 backdrop-blur-[2px]"
          />
          <motion.div
            ref={dialogRef}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`relative w-full ${widthClass} max-h-[88vh] overflow-y-auto rounded-2xl bg-cloud-surface border border-midnight/15 p-6 sm:p-8 dark:bg-[#1F1E37] dark:border-[#F0EDF6]/18 shadow-2xl shadow-[#141326]/20`}
          >
            <div className="flex items-start justify-between gap-4 pb-4 mb-5 border-b border-midnight/10 dark:border-[#F0EDF6]/12">
              <div>
                <h2 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] leading-tight">
                  {title}
                </h2>
                {description && (
                  <p className="text-sm text-plum/85 dark:text-[#C3BFD4] mt-1">
                    {description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="p-2 text-mist-muted hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = true,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}) {
  return (
    <ModalDialog open={open} onClose={onClose} title={title} size="sm">
      <p className="text-sm text-plum/85 dark:text-[#C3BFD4] leading-relaxed mb-6">
        {message}
      </p>
      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg border border-midnight/15 text-xs font-medium text-midnight hover:bg-cloud dark:border-[#F0EDF6]/18 dark:text-[#F0EDF6] dark:hover:bg-[#2A2847] transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            danger
              ? 'bg-misty-rose-deep text-[#FBFAFE] hover:bg-misty-rose-deep/90'
              : 'bg-midnight text-cloud-surface hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </ModalDialog>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-midnight/18 dark:border-[#F0EDF6]/18 p-10 text-center bg-cloud/55 dark:bg-[#1A1930]/65">
      <div className="w-10 h-10 mx-auto rounded-full border border-dream-lavender/45 dark:border-[#9DBCD0]/40 flex items-center justify-center text-dream-lavender-deep dark:text-[#9DBCD0] mb-3.5">
        <Sparkles className="w-4 h-4" />
      </div>
      <h3 className="font-serif-display text-2xl text-midnight dark:text-[#F0EDF6]">{title}</h3>
      <p className="text-sm text-plum/85 dark:text-[#C3BFD4] max-w-md mx-auto mt-1.5 leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-5 py-2.5 rounded-lg bg-midnight text-cloud-surface text-xs font-medium tracking-wide hover:bg-plum dark:bg-[#9DBCD0] dark:text-[#141326] transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
  accent = 'sage',
  fallbackTitle,
}: {
  src?: string;
  alt: string;
  className?: string;
  accent?: 'sage' | 'blush' | 'lavender' | 'honey';
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);

  const gradients: Record<string, string> = {
    sage: 'from-[#DCEAE4] via-[#E9EFF3] to-[#C8D9E2] dark:from-[#223438] dark:to-[#18172B]',
    blush: 'from-[#ECE0E8] via-[#E8E2F0] to-[#D8C5D4] dark:from-[#392944] dark:to-[#18172B]',
    lavender: 'from-[#E2DDEF] via-[#ECE9F5] to-[#C9C2DF] dark:from-[#2C284B] dark:to-[#18172B]',
    honey: 'from-[#DAE4EE] via-[#EEF0F7] to-[#C3D3E2] dark:from-[#233044] dark:to-[#18172B]',
  };

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br ${gradients[accent]} text-midnight/80 dark:text-[#F0EDF6]/80 p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Sparkles className="w-5 h-5 opacity-55 mb-2" />
        {fallbackTitle && (
          <span className="font-serif-display italic text-xl leading-snug">{fallbackTitle}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

const DREAM_BLOOM_PALETTES: Record<BlossomType, { outer: string; inner: string; core: string; halo: string }> = {
  peony: { outer: '#D8A9BD', inner: '#F0DDE7', core: '#966078', halo: '#D8A9BD' },
  lavender: { outer: '#A99ACD', inner: '#E5DFEF', core: '#6D5D9B', halo: '#A99ACD' },
  daisy: { outer: '#F0EDF6', inner: '#DCE8F0', core: '#9DBCD0', halo: '#9DBCD0' },
  camellia: { outer: '#C995AC', inner: '#EFE1E8', core: '#7C4B62', halo: '#D8A9BD' },
  lotus: { outer: '#9DBCD0', inner: '#DCECF0', core: '#4E728A', halo: '#9DBCD0' },
  poppy: { outer: '#A8C7B7', inner: '#E0EFE8', core: '#4F7866', halo: '#A8C7B7' },
};

/** Luminous surreal dream-blossom SVG emblem that unfurls gently with habit progress. */
export function FlowerIllustration({
  type,
  progress,
  size = 56,
}: {
  type: BlossomType;
  progress: number;
  size?: number;
}) {
  const palette = DREAM_BLOOM_PALETTES[type];
  const bloom = Math.min(1, Math.max(0.16, progress));
  const petalScale = 0.45 + bloom * 0.55;
  const glowOpacity = bloom >= 1 ? 0.34 : 0.1 + bloom * 0.16;

  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      initial={false}
      animate={{ scale: progress >= 1 ? [1, 1.07, 1] : 1 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="shrink-0 overflow-visible"
    >
      {/* Soft moonlit halo behind mature blooms */}
      <circle cx="32" cy="25" r={16 + bloom * 5} fill={palette.halo} fillOpacity={glowOpacity} />

      {/* Slender crystalline stem & celestial mint leaves */}
      <path
        d="M32 58 C31 48, 33 38, 32 27"
        stroke={palette.core}
        strokeOpacity="0.65"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <path
        d="M31.5 47 C23.5 46, 18.5 41 20 37 C25 37.5 29.5 41.5 31.5 45.5 Z"
        fill="#A8C7B7"
        fillOpacity={0.38 + bloom * 0.36}
        stroke="#4F7866"
        strokeOpacity="0.45"
        strokeWidth="0.7"
      />
      <path
        d="M32.5 43 C40 42, 44.5 37 43.5 33.5 C38 34 34 38 32.5 41 Z"
        fill="#9DBCD0"
        fillOpacity={0.32 + bloom * 0.38}
        stroke="#4E728A"
        strokeOpacity="0.45"
        strokeWidth="0.7"
      />

      {/* Layered translucent dream petals */}
      <g
        style={{
          transformOrigin: '32px 25px',
          transform: `scale(${petalScale}) rotate(${(1 - bloom) * -12}deg)`,
          transition: 'transform 0.55s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <g key={angle} transform={`rotate(${angle} 32 25)`}>
            <path
              d="M32 25 C25.5 20.5, 25.5 10.5, 32 7 C38.5 10.5, 38.5 20.5, 32 25 Z"
              fill={palette.outer}
              fillOpacity={0.38 + bloom * 0.42}
              stroke={palette.core}
              strokeOpacity="0.45"
              strokeWidth="0.65"
            />
          </g>
        ))}
        {[30, 90, 150, 210, 270, 330].map((angle) => (
          <g key={angle} transform={`rotate(${angle} 32 25)`}>
            <path
              d="M32 25 C28 21, 28 14, 32 11.5 C36 14, 36 21, 32 25 Z"
              fill={palette.inner}
              fillOpacity={0.48 + bloom * 0.42}
            />
          </g>
        ))}
        <circle cx="32" cy="25" r="3.8" fill={palette.core} fillOpacity={0.78} />
        <circle cx="32" cy="25" r="1.6" fill="#F0EDF6" fillOpacity="0.92" />
      </g>
    </motion.svg>
  );
}
