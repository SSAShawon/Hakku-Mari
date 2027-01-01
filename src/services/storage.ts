import type { UniverseState } from '../types/universe';
import { CURRENT_STATE_VERSION } from './schema';
import { defaultLocalRepository, WORKSPACE_STORAGE_KEY } from './repository';

export { CURRENT_STATE_VERSION, WORKSPACE_STORAGE_KEY };

export function loadUniverseState(fallback?: () => UniverseState): UniverseState {
  return defaultLocalRepository.load(fallback);
}

export function saveUniverseState(state: UniverseState): boolean {
  void defaultLocalRepository.save(state);
  return true;
}

export function clearUniverseState(): void {
  void defaultLocalRepository.clear();
}

export function exportUniverseJson(state: UniverseState): void {
  const payload = {
    ...state,
    version: CURRENT_STATE_VERSION,
    exportedAt: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `day-of-hakku-mari-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
