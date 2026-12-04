import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { isSliceEnabled } from '../../../src/slice/flag';
import { createSettingsStore, SETTINGS_KEY, SLICE_KEY_PREFIX } from '../../../src/slice/shell/settings';
import { effectiveTheme, pencilMode, watchAppearance } from '../../../src/slice/shell/theme';
import { clearAllAppData } from '../../../src/game/privacy';

function storage(): Storage {
  const map = new Map<string, string>();
  return { get length() { return map.size; }, clear: () => map.clear(), key: i => [...map.keys()][i] ?? null, getItem: k => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); }, removeItem: k => { map.delete(k); } };
}
function media(matches = false) {
  const listeners = new Set<() => void>();
  return { matches, addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f), change(value: boolean) { this.matches = value; listeners.forEach(f => f()); } };
}
describe('slice shell', () => {
  it('enables only for the URL or accepted storage values', () => {
    const s = storage();
    expect(isSliceEnabled('', s)).toBe(false);
    expect(isSliceEnabled('?slice=1', s)).toBe(true);
    for (const value of ['1', 'true']) { s.setItem('zhuyin-spire-slice', value); expect(isSliceEnabled('', s)).toBe(true); }
    for (const value of ['0', 'false', 'yes']) { s.setItem('zhuyin-spire-slice', value); expect(isSliceEnabled('?slice=0', s)).toBe(false); }
    expect(isSliceEnabled('', { getItem: () => { throw Error(); } } as unknown as Storage)).toBe(false);
  });
  it('persists validated settings and privacy reset clears slice keys', () => {
    const s = storage(); const store = createSettingsStore(s);
    expect(store.get()).toEqual({ theme: 'follow', pencil: 'on' });
    store.set({ theme: 'dark', pencil: 'off' });
    expect(createSettingsStore(s).get()).toEqual({ theme: 'dark', pencil: 'off' });
    expect([...Array(s.length)].map((_, i) => s.key(i)!.startsWith(SLICE_KEY_PREFIX))).toEqual([true]);
    clearAllAppData(s); expect(s.length).toBe(0);
    for (const raw of ['{', '{}', JSON.stringify({theme:'bad', pencil:'on'}), 'x'.repeat(1025)]) {
      s.setItem(SETTINGS_KEY, raw); expect(createSettingsStore(s).get()).toEqual({ theme: 'follow', pencil: 'on' });
    }
    const bad = { getItem: () => { throw Error(); }, setItem: () => { throw Error(); } } as unknown as Storage;
    expect(() => createSettingsStore(bad).set({theme:'light', pencil:'on'})).not.toThrow();
  });
  it('resolves and updates theme and motion live', () => {
    expect(effectiveTheme('follow', true)).toBe('dark'); expect(effectiveTheme('light', true)).toBe('light');
    expect(pencilMode('on', true)).toBe('reduced-motion'); expect(pencilMode('off', true)).toBe('off');
    const dark = media(); const reduced = media(); const store = createSettingsStore(storage());
    const root = { dataset: {}, style: { setProperty: vi.fn(), colorScheme: '' } } as unknown as HTMLElement;
    const update = vi.fn(); const stop = watchAppearance(root, store, dark as unknown as MediaQueryList, reduced as unknown as MediaQueryList, update);
    dark.change(true); expect(root.dataset.theme).toBe('dark');
    store.set({ theme:'light', pencil:'on' }); expect(root.dataset.theme).toBe('light');
    reduced.change(true); expect(update).toHaveBeenLastCalledWith('light', 'reduced-motion');
    stop(); dark.change(false); expect(update).toHaveBeenCalledTimes(4);
  });
  it('boot statically imports only the flag', () => {
    const source = readFileSync('src/boot.ts', 'utf8');
    expect([...source.matchAll(/^\s*import\s+.*?from\s+['"]([^'"]+)['"]/gm)].map(m => m[1])).toEqual(['./slice/flag']);
  });
});
