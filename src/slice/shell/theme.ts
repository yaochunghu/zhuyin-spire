import { applyTheme, type Theme } from '../render/theme';
import type { Settings } from './settings';
import type { PencilMode } from '../render/pencil';

export function effectiveTheme(setting: Settings['theme'], dark: boolean): Theme {
  return setting === 'follow' ? (dark ? 'dark' : 'light') : setting;
}
export function pencilMode(setting: Settings['pencil'], reduced: boolean): PencilMode {
  return setting === 'off' ? 'off' : reduced ? 'reduced-motion' : 'on';
}
export function watchAppearance(
  root: HTMLElement,
  store: { get(): Settings; subscribe(listener: (settings: Settings) => void): () => void },
  dark: MediaQueryList,
  reduced: MediaQueryList,
  onChange: (theme: Theme, pencil: PencilMode) => void,
): () => void {
  const update = () => {
    const settings = store.get();
    const theme = effectiveTheme(settings.theme, dark.matches);
    applyTheme(root, theme);
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    onChange(theme, pencilMode(settings.pencil, reduced.matches));
  };
  dark.addEventListener('change', update);
  reduced.addEventListener('change', update);
  const unsubscribe = store.subscribe(update);
  update();
  return () => { dark.removeEventListener('change', update); reduced.removeEventListener('change', update); unsubscribe(); };
}
