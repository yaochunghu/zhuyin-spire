import { createRig } from '../render';
import hero from '../render/recipes/hero.json';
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
app.innerHTML = `<main class="slice-shell"><header><h1>注音之塔</h1><p>垂直切片 (試作)</p></header>
  <div class="slice-content"><div class="slice-settings">
    <fieldset><legend>外觀</legend>
      <label><input type="radio" name="theme" value="follow"> 跟隨裝置 (自動)</label>
      <label><input type="radio" name="theme" value="light"> ☀️ 淺色</label>
      <label><input type="radio" name="theme" value="dark"> 🌙 深色</label>
    </fieldset>
    <fieldset><legend>鉛筆線</legend>
      <label><input type="radio" name="pencil" value="on"> 開</label>
      <label><input type="radio" name="pencil" value="off"> 關</label>
    </fieldset>
  </div><figure aria-label="角色示意"></figure></div></main>`;
const store = createSettingsStore();
const rig = createRig(hero);
app.querySelector('figure')!.append(rig.svg);
const syncControls = (settings: Settings) => {
  for (const input of app.querySelectorAll<HTMLInputElement>('input')) {
    input.checked = settings[input.name as keyof Settings] === input.value;
  }
};
syncControls(store.get());
app.addEventListener('change', (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.checked) return;
  const settings = store.get();
  if (input.name === 'theme' && (input.value === 'follow' || input.value === 'light' || input.value === 'dark')) settings.theme = input.value;
  if (input.name === 'pencil' && (input.value === 'on' || input.value === 'off')) settings.pencil = input.value;
  store.set(settings);
});
let frame = 0;
watchAppearance(document.documentElement, store, matchMedia('(prefers-color-scheme: dark)'), matchMedia('(prefers-reduced-motion: reduce)'), (theme, pencil) => {
  rig.setTheme(theme);
  rig.setPencil(pencil);
  cancelAnimationFrame(frame);
  if (pencil !== 'reduced-motion') {
    const animate = (time: number) => { rig.tick(time / 1000); frame = requestAnimationFrame(animate); };
    frame = requestAnimationFrame(animate);
  }
});
