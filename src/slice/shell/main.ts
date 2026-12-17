import { isRyuuSliceEnabled } from '../flag';
import { createRig, type PencilMode } from '../render';
import { createFrameMonitor, SLOW_BOIL_INTERVAL_S, type PencilRuntime } from '../render/frameBudget';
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
  ryuu: isRyuuSliceEnabled(), heroFigure: rig.svg, titleMark: titleRig.svg, syncSettings: () => syncControls(store.get()), newSeed,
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
// VS-12 frame-rate fallback: watched only while the boil runs. Step 1 halves the boil rate, step 2
// turns pencil off for this session (in memory; the saved setting stays). No message to the child;
// data-pencil-runtime is for tests and adults' dev tools only.
const budget = createFrameMonitor();
let mode: PencilMode = 'on';
const runtime = (state: PencilRuntime) => {
  app.dataset.pencilRuntime = state;
  if (state === 'slow') for (const r of [rig, titleRig]) r.setBoilInterval(SLOW_BOIL_INTERVAL_S);
  if (state === 'off' && mode !== 'off') { mode = 'off'; rig.setPencil(mode); titleRig.setPencil(mode); }
};
app.dataset.pencilRuntime = budget.state;
// rAF stops in a hidden tab; coming back must not read as one long slow frame.
document.addEventListener('visibilitychange', () => budget.pause());
watchAppearance(document.documentElement, store, matchMedia('(prefers-color-scheme: dark)'), reducedQuery, (theme, pencil) => {
  reduced = pencil === 'reduced-motion';
  mode = budget.state === 'off' ? 'off' : pencil;
  screens.refreshMotion();
  rig.setTheme(theme);
  rig.setPencil(mode);
  titleRig.setTheme(theme);
  titleRig.setPencil(mode);
  cancelAnimationFrame(frame);
  budget.pause();
  if (mode !== 'reduced-motion') {
    // The hero is only on the title; skip redraws while the map is showing.
    const animate = (time: number) => {
      const boiling = mode === 'on' && rig.svg.isConnected;
      if (rig.svg.isConnected) rig.tick(time / 1000);
      if (titleRig.svg.isConnected) titleRig.tick(time / 1000);
      if (!boiling) budget.pause();
      else {
        const before = budget.state;
        if (budget.frame(time) !== before) runtime(budget.state);
      }
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
  }
});
