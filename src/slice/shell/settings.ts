export const SLICE_KEY_PREFIX = 'zhuyin-spire-slice-';
export const SETTINGS_KEY = `${SLICE_KEY_PREFIX}settings-v1`;
export type Settings = { theme: 'follow' | 'light' | 'dark'; pencil: 'on' | 'off' };
const defaults: Settings = { theme: 'follow', pencil: 'on' };
const MAX_SIZE = 1024;

export function createSettingsStore(storage?: Storage) {
  let value: Settings = { ...defaults };
  try {
    const raw = (storage ?? localStorage).getItem(SETTINGS_KEY);
    if (raw && raw.length <= MAX_SIZE) {
      const data: unknown = JSON.parse(raw);
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const candidate = data as Record<string, unknown>;
        if (['follow', 'light', 'dark'].includes(candidate.theme as string) &&
            ['on', 'off'].includes(candidate.pencil as string)) value = candidate as Settings;
      }
    }
  } catch { /* Defaults also cover unavailable storage. */ }
  const listeners = new Set<(settings: Settings) => void>();
  return {
    get: (): Settings => ({ ...value }),
    set(next: Settings): void {
      value = { theme: next.theme, pencil: next.pencil };
      try { (storage ?? localStorage).setItem(SETTINGS_KEY, JSON.stringify(value)); } catch { /* In-memory settings still work. */ }
      for (const listener of listeners) listener({ ...value });
    },
    subscribe(listener: (settings: Settings) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
