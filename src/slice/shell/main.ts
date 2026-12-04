import { createRig } from '../render';
import hero from '../render/recipes/hero.json';
import { createTitleMark } from '../ui/slots';
import { createSliceScreens } from '../ui/screens';
import { createSettingsStore, type Settings } from './settings';
import { watchAppearance } from './theme';
import './shell.css';

// The shipped game boots statically so its test hooks exist at load. With the flag on,
// the slice mounts in its own root and hides the game root instead of sharing it.
const gameRoot = document.querySelector<HTMLElement>('#app');
if (gameRoot) gameRoot.hidden = true;
const app = document.createElement('div');
app.id = 'slice-root';
document.body.append(app);
const store = createSettingsStore();
const rig = createRig(hero);
const titleRig = createTitleMark();
const syncControls = (settings: Settings) => {
  for (const input of app.querySelectorAll<HTMLInputElement>('input')) {
    input.checked = settings[input.name as keyof Settings] === input.value;
  }
};
// `?seed=` only exists behind the slice flag; it makes e2e runs repeatable.
const seedParam = new URLSearchParams(location.search).get('seed');
const newSeed = () => seedParam && /^\d{1,9}$/.test(seedParam)
  ? Number(seedParam)
  : crypto.getRandomValues(new Uint32Array(1))[0]!;
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
let reduced = reducedQuery.matches;
const screens = createSliceScreens(app, {
  heroFigure: rig.svg, titleMark: titleRig.svg, syncSettings: () => syncControls(store.get()), newSeed,
  // Idle loops freeze under reduced motion from the device, whatever the pencil setting.
  reducedMotion: () => reduced || reducedQuery.matches,
});
screens.showTitle();
app.addEventListener('change', (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.checked) return;
  const settings = store.get();
  if (input.name === 'theme' && (input.value === 'follow' || input.value === 'light' || input.value === 'dark')) settings.theme = input.value;
  if (input.name === 'pencil' && (input.value === 'on' || input.value === 'off')) settings.pencil = input.value;
  store.set(settings);
});
let frame = 0;
watchAppearance(document.documentElement, store, matchMedia('(prefers-color-scheme: dark)'), reducedQuery, (theme, pencil) => {
  reduced = pencil === 'reduced-motion';
  screens.refreshMotion();
  rig.setTheme(theme);
  rig.setPencil(pencil);
  titleRig.setTheme(theme);
  titleRig.setPencil(pencil);
  cancelAnimationFrame(frame);
  if (pencil !== 'reduced-motion') {
    // The hero is only on the title; skip redraws while the map is showing.
    const animate = (time: number) => { if (rig.svg.isConnected) rig.tick(time / 1000);
      if (titleRig.svg.isConnected) titleRig.tick(time / 1000); frame = requestAnimationFrame(animate); };
    frame = requestAnimationFrame(animate);
  }
});
