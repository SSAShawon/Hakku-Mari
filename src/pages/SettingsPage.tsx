import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { useUniverse } from '../hooks/useUniverse';
import { CURRENCY_RATES_FROM_BDT } from '../services/calculations';
import { CURRENT_STATE_VERSION, exportUniverseJson } from '../services/storage';
import { readPreV4BackupRaw } from '../services/repository';
import type { ImportValidationResult } from '../services/schema';
import type { BlossomType, CurrencyCode, SeasonType, ThemeMode } from '../types/universe';
import { BotanicalRule, ConfirmDialog, PageHeader, SectionTitle } from '../components/ui/BotanicalUI';

const THEME_LABELS: Record<ThemeMode, { name: string; desc: string }> = {
  light: { name: 'Daylight Clouds', desc: 'Luminous mist & sky' },
  dark: { name: 'Moonlit Indigo', desc: 'Floating twilight sanctuary' },
  system: { name: 'System', desc: 'Follow device clock' },
};

export function SettingsPage() {
  const {
    state,
    persistenceStatus,
    lastSavedAt,
    persistenceError,
    storageMode,
    updateSettings,
    resetWorkspaceData,
    importUniverseState,
    pushToast,
  } = useUniverse();
  const isCloud = storageMode === 'cloud';
  const [confirmReset, setConfirmReset] = useState(false);
  const [importReport, setImportReport] = useState<ImportValidationResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const s = state.settings;

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = importUniverseState(text);
      setImportReport(result);
    } catch {
      setImportReport({
        ok: false,
        errors: ['Could not read the selected file.'],
        warnings: [],
        stats: { habits: 0, tasks: 0, focusSessions: 0, journalEntries: 0, diaryPages: 0, goals: 0, transactions: 0, dedupedRecords: 0 },
      });
    } finally {
      e.target.value = '';
    }
  };

  const savedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    : null;

  const persistenceText = isCloud
    ? persistenceStatus === 'error'
      ? `Sync error: ${persistenceError ?? 'Unable to sync with the workspace server.'}`
      : persistenceStatus === 'saving'
      ? 'Saving changes to your workspace...'
      : savedTime
      ? `Cloud workspace · Saved ${savedTime}`
      : 'Cloud workspace · Connected'
    : persistenceStatus === 'error'
    ? `Storage error: ${persistenceError ?? 'Unable to save locally.'}`
    : persistenceStatus === 'saving'
    ? 'Saving changes to local browser archive...'
    : savedTime
    ? `Local browser archive · Saved ${savedTime}`
    : 'Local browser archive · Ready';

  return (
    <div className="space-y-10 md:space-y-12 max-w-3xl">
      <PageHeader
        folio="Preferences"
        eyebrow="Dreamscape settings"
        title="Settings"
        subtitle={
          isCloud
            ? 'Configure your greeting, daylight or moonlit lighting, seasonal sky islands, and cloud workspace export or reset.'
            : 'Configure your greeting, daylight or moonlit lighting, seasonal sky islands, and local browser archive.'
        }
      />

      {/* Profile Definition Rows */}
      <section>
        <SectionTitle index="I. Identity" title="Keeper details" meta="Displayed gently across your sanctuary and header" />
        <div className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
          <div className="py-4 grid sm:grid-cols-3 gap-3 items-center">
            <label htmlFor="setting-name" className="specimen-label text-ink-muted dark:text-[#C3BFD4]">
              Display name
            </label>
            <input
              id="setting-name"
              type="text"
              value={s.name}
              onChange={(e) => updateSettings({ name: e.target.value })}
              className="sm:col-span-2 rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            />
          </div>
          <div className="py-4 grid sm:grid-cols-3 gap-3 items-center">
            <label htmlFor="setting-location" className="specimen-label text-ink-muted dark:text-[#C3BFD4]">
              City / Place
            </label>
            <input
              id="setting-location"
              type="text"
              value={s.location}
              onChange={(e) => updateSettings({ location: e.target.value })}
              className="sm:col-span-2 rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            />
          </div>
          <div className="py-4 grid sm:grid-cols-3 gap-3 items-center">
            <label htmlFor="setting-tagline" className="specimen-label text-ink-muted dark:text-[#C3BFD4]">
              Sanctuary motto
            </label>
            <input
              id="setting-tagline"
              type="text"
              value={s.tagline}
              onChange={(e) => updateSettings({ tagline: e.target.value })}
              className="sm:col-span-2 quote-italic text-base rounded-lg px-3 py-2 bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            />
          </div>
        </div>
      </section>

      {/* Theme & Motion */}
      <section className="space-y-5">
        <SectionTitle index="II. Lighting" title="Atmosphere & motion" meta="Two luminous realms tuned for dawn clouds and moonlit nights" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => updateSettings({ theme: mode })}
              className={`p-4 rounded-xl text-left border transition-colors cursor-pointer ${
                s.theme === mode
                  ? 'bg-midnight text-cloud border-midnight dark:bg-[#9DBCD0] dark:text-[#141326] dark:border-[#9DBCD0]'
                  : 'bg-cloud-surface text-midnight border-midnight/14 hover:border-lavender-deep dark:bg-[#1F1E37] dark:text-[#F0EDF6] dark:border-[#F0EDF6]/14'
              }`}
            >
              <span className="block font-serif-display text-xl leading-tight">{THEME_LABELS[mode].name}</span>
              <span className={`block text-[11px] mt-1 ${s.theme === mode ? 'opacity-85' : 'text-ink-muted dark:text-[#C3BFD4]'}`}>
                {THEME_LABELS[mode].desc}
              </span>
            </button>
          ))}
        </div>

        <label className="flex items-center justify-between gap-4 py-3.5 border-y border-midnight/10 dark:border-[#F0EDF6]/10 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-midnight dark:text-[#F0EDF6]">Reduced motion</p>
            <p className="text-xs text-ink-muted dark:text-[#C3BFD4]">Minimize blooming, breathing, and page transitions.</p>
          </div>
          <input
            type="checkbox"
            checked={s.reducedMotion}
            onChange={(e) => updateSettings({ reducedMotion: e.target.checked })}
            className="w-4 h-4 accent-[#6D5D9B]"
          />
        </label>
      </section>

      {/* Regional & Grounds */}
      <section>
        <SectionTitle index="III. Sky & Formats" title="Grounds & regional formats" />
        <div className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
          <div className="py-4 grid sm:grid-cols-3 gap-3 items-center">
            <label htmlFor="setting-season" className="specimen-label text-ink-muted dark:text-[#C3BFD4]">Sky island season</label>
            <select
              id="setting-season"
              value={s.season}
              onChange={(e) => updateSettings({ season: e.target.value as SeasonType })}
              className="sm:col-span-2 rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] capitalize"
            >
              {['spring', 'summer', 'autumn', 'winter'].map((sea) => <option key={sea} value={sea}>{sea}</option>)}
            </select>
          </div>
          <div className="py-4 grid sm:grid-cols-3 gap-3 items-center">
            <label htmlFor="setting-blossom" className="specimen-label text-ink-muted dark:text-[#C3BFD4]">Favorite blossom</label>
            <select
              id="setting-blossom"
              value={s.favoriteBlossom}
              onChange={(e) => updateSettings({ favoriteBlossom: e.target.value as BlossomType })}
              className="sm:col-span-2 rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] capitalize"
            >
              {['peony', 'lavender', 'daisy', 'camellia', 'lotus', 'poppy'].map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div className="py-4 grid sm:grid-cols-3 gap-3 items-center">
            <label htmlFor="setting-currency" className="specimen-label text-ink-muted dark:text-[#C3BFD4]">Ledger currency</label>
            <select
              id="setting-currency"
              value={s.currency}
              onChange={(e) => {
                updateSettings({ currency: e.target.value as CurrencyCode });
                pushToast(`Display currency switched to ${e.target.value}`, 'sage');
              }}
              className="sm:col-span-2 rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            >
              {(Object.keys(CURRENCY_RATES_FROM_BDT) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>{CURRENCY_RATES_FROM_BDT[code].label}</option>
              ))}
            </select>
          </div>
          <div className="py-4 grid sm:grid-cols-3 gap-3 items-center">
            <label htmlFor="setting-focus-target" className="specimen-label text-ink-muted dark:text-[#C3BFD4]">
              Daily focus target (min)
            </label>
            <input
              id="setting-focus-target"
              type="number"
              min={15}
              max={480}
              value={s.dailyFocusTargetMinutes ?? 90}
              onChange={(e) =>
                updateSettings({
                  dailyFocusTargetMinutes: Math.max(15, Math.min(480, Number(e.target.value) || 90)),
                })
              }
              className="sm:col-span-2 font-mono rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6] tabular-nums"
            />
          </div>
          <div className="py-4 grid sm:grid-cols-3 gap-3 items-center">
            <label htmlFor="setting-tz" className="specimen-label text-ink-muted dark:text-[#C3BFD4]">Timezone</label>
            <select
              id="setting-tz"
              value={s.timezone}
              onChange={(e) => updateSettings({ timezone: e.target.value })}
              className="sm:col-span-2 rounded-lg px-3 py-2 text-sm bg-cloud-surface border border-midnight/15 dark:bg-[#17162A] dark:border-[#F0EDF6]/15 dark:text-[#F0EDF6]"
            >
              <option value="Asia/Dhaka">Asia/Dhaka (UTC+6)</option>
              <option value="UTC">UTC</option>
              <option value="Asia/Tokyo">Asia/Tokyo (UTC+9)</option>
              <option value="Europe/London">Europe/London</option>
              <option value="America/New_York">America/New_York</option>
            </select>
          </div>
        </div>
      </section>

      {/* Notification Preferences (stored preferences only) */}
      <section>
        <SectionTitle index="IV. Notices" title="Gentle reminders" meta="Stored preferences only — no external emails or push services are connected" />
        <div className="divide-y divide-midnight/10 dark:divide-[#F0EDF6]/10 border-b border-midnight/12 dark:border-[#F0EDF6]/12">
          {(
            [
              { key: 'morningReminder', label: 'Morning garden greeting' },
              { key: 'hydrationNudge', label: 'Soft hydration check-ins' },
              { key: 'eveningJournal', label: 'Evening reflection prompt' },
              { key: 'weeklyReflection', label: 'Sunday growth summary' },
            ] as const
          ).map((item) => (
            <label key={item.key} className="flex items-center justify-between gap-4 py-3.5 cursor-pointer">
              <span className="text-sm text-midnight dark:text-[#F0EDF6]">{item.label}</span>
              <input
                type="checkbox"
                checked={s.notifications[item.key]}
                onChange={(e) =>
                  updateSettings({
                    notifications: { ...s.notifications, [item.key]: e.target.checked },
                  })
                }
                className="w-4 h-4 accent-[#6D5D9B]"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Workspace Archive */}
      <section className="space-y-4">
        <SectionTitle
          index="V. Archive"
          title={isCloud ? 'Cloud workspace archive' : 'Local browser storage'}
          meta={
            isCloud
              ? `Schema v${CURRENT_STATE_VERSION} · Changes are saved to your private MongoDB workspace.`
              : `Schema v${CURRENT_STATE_VERSION} · Changes are saved only in this browser.`
          }
        />
        <p
          data-testid="persistence-status-readout"
          className={`font-mono text-xs tabular-nums ${
            persistenceStatus === 'error'
              ? 'text-rose-deep dark:text-[#D8A9BD]'
              : 'text-ink-muted dark:text-[#C3BFD4]'
          }`}
        >
          {persistenceText}
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportFile}
          className="hidden"
          aria-label="Import JSON backup file"
        />

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => exportUniverseJson(state)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-midnight/20 text-midnight text-xs font-medium hover:bg-lavender/12 dark:border-[#9DBCD0]/40 dark:text-[#F0EDF6] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON archive
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-celestial-mint-deep/45 text-midnight text-xs font-medium hover:bg-celestial-mint/15 dark:border-[#A8C7B7]/45 dark:text-[#F0EDF6] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON backup
          </button>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-rose-deep/40 text-rose-deep text-xs font-medium hover:bg-misty-rose/15 dark:border-[#D8A9BD]/40 dark:text-[#D8A9BD] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {isCloud ? 'Reset workspace' : 'Reset local archive'}
          </button>
        </div>

        {importReport && (
          <div
            data-testid="import-report"
            className={`rounded-xl border p-4 text-xs space-y-1.5 ${
              importReport.ok
                ? 'border-celestial-mint-deep/40 bg-celestial-mint/10 text-midnight dark:border-[#A8C7B7]/40 dark:text-[#F0EDF6]'
                : 'border-rose-deep/40 bg-misty-rose/15 text-rose-deep dark:border-[#D8A9BD]/45 dark:text-[#D8A9BD]'
            }`}
          >
            {importReport.ok ? (
              <>
                <p className="font-medium">
                  {isCloud
                    ? `Backup validated & queued for workspace restore (Schema v${CURRENT_STATE_VERSION})`
                    : `Backup validated & restored (Schema v${CURRENT_STATE_VERSION})`}
                </p>
                <p className="font-mono text-[11px] opacity-85 tabular-nums">
                  {importReport.stats.habits} habits · {importReport.stats.tasks} tasks · {importReport.stats.focusSessions} focus sessions · {importReport.stats.goals} goals · {importReport.stats.journalEntries} journal · {importReport.stats.diaryPages} diary
                </p>
                {importReport.warnings.map((w, i) => (
                  <p key={i} className="text-[11px] opacity-80">{w}</p>
                ))}
              </>
            ) : (
              <>
                <p className="font-medium">Import rejected — existing data was kept safely.</p>
                {importReport.errors.map((err, i) => (
                  <p key={i}>{err}</p>
                ))}
              </>
            )}
          </div>
        )}
      </section>

      {!isCloud && readPreV4BackupRaw() && (
        <section className="rounded-xl border border-dream-lavender-deep/35 bg-dream-lavender/10 dark:border-[#9DBCD0]/35 dark:bg-[#2A2847]/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="font-medium text-xs text-midnight dark:text-[#F0EDF6]">
              Pre-v4 migration backup preserved
            </p>
            <p className="text-[11px] text-plum/85 dark:text-[#C3BFD4]">
              Your exact byte-for-byte pre-Garden snapshot is safely stored locally for manual recovery if ever needed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const env = readPreV4BackupRaw();
              if (!env) return;
              const blob = new Blob([env.rawPayload], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `hakku-mari-pre-v4-backup-${env.createdAt.slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
              pushToast('Pre-v4 backup downloaded.', 'sage');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-midnight/18 text-xs font-medium text-midnight bg-cloud-surface hover:bg-cloud dark:border-[#F0EDF6]/20 dark:bg-[#1F1E37] dark:text-[#F0EDF6] shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download Pre-v4 Backup
          </button>
        </section>
      )}

      <BotanicalRule />
      <p className="quote-italic text-center text-xs text-ink-muted dark:text-[#9893B0]">
        Day of Hakku Mari · Set in Fraunces, Plus Jakarta Sans, and IBM Plex Mono · Ethereal Dreamscape Edition
      </p>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={resetWorkspaceData}
        title={isCloud ? 'Reset cloud workspace?' : 'Reset local archive?'}
        message={
          isCloud
            ? 'This will replace your cloud workspace with a clean, empty workspace: default settings, 5 Activity Targets, and the starter Garden (75 Coins, 0 XP). This cannot be undone.'
            : 'This will replace this browser archive with a clean, empty workspace: default settings, 5 Activity Targets, and the starter Garden (75 Coins, 0 XP). This cannot be undone.'
        }
        confirmLabel={isCloud ? 'Reset workspace' : 'Reset local archive'}
      />
    </div>
  );
}
