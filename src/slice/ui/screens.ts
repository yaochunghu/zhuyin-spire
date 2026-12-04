import { FAINT_TEXT, availableChoices, chooseNode, createSliceRun, pickReward, rest, startRun, type SliceRun } from '../run/run';
import { loadSliceRun, saveSliceRun } from '../run/save';
import { canContinue, deriveMapNodes, KIND_WORD, nodeLabel, STATE_WORD, type MapNodeView } from './nodeState';
import { createBattleScreen } from './battle';
import { renderNodeIcon, titleStartBox } from './slots';
import { REUSED_CHEER, REUSED_TITLE_LABELS, STRINGS } from './strings';
import './ui.css';

const ns = 'http://www.w3.org/2000/svg';

const SETTINGS_HTML = `<div class="slice-settings">
    <fieldset><legend>外觀</legend>
      <label><input type="radio" name="theme" value="follow"> 跟隨裝置 (自動)</label>
      <label><input type="radio" name="theme" value="light"> ☀️ 淺色</label>
      <label><input type="radio" name="theme" value="dark"> 🌙 深色</label>
    </fieldset>
    <fieldset><legend>鉛筆線</legend>
      <label><input type="radio" name="pencil" value="on"> 開</label>
      <label><input type="radio" name="pencil" value="off"> 關</label>
    </fieldset>
  </div>`;

function button(label: string, action: string, primary = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = primary ? 'slice-btn slice-btn-primary' : 'slice-btn';
  b.dataset.action = action;
  b.textContent = label;
  return b;
}

/**
 * Title and map screens for the slice. The run is the VS-03 SliceRun and is the
 * only thing the map reads; every persisted change goes through saveSliceRun.
 */
export function createSliceScreens(app: HTMLElement, opts: {
  heroFigure: SVGSVGElement;
  titleMark: SVGSVGElement;
  syncSettings: () => void;
  newSeed: () => number;
  /** True under reduced motion (setting or device): idle loops freeze. */
  reducedMotion?: () => boolean;
}) {
  let run: SliceRun | null = null;
  let screen: 'title' | 'run' = 'title';
  let links: ResizeObserver | null = null;
  let battle: ReturnType<typeof createBattleScreen> | null = null;

  function show(next: 'title' | 'run', focus = true): void {
    screen = next;
    links?.disconnect();
    links = null;
    battle?.destroy();
    battle = null;
    if (screen === 'title') renderTitle();
    else if (run?.phase === 'fight') renderBattle();
    else renderRun();
    if (focus) app.querySelector<HTMLElement>('[data-screen-heading]')?.focus();
  }

  /** VS-05: the board reads and writes only the VS-03 run, through run.ts. */
  function renderBattle(): void {
    battle = createBattleScreen(app, {
      run: () => run!,
      persist,
      leftFight: () => show('run'),
      reducedMotion: () => opts.reducedMotion?.() ?? false,
    });
    battle.render(null);
  }

  function persist(): void {
    if (run) saveSliceRun(run);
  }

  function renderTitle(): void {
    const saved = loadSliceRun();
    app.innerHTML = `<main class="slice-shell" data-screen="title"><header><div class="slice-title-block"><h1 tabindex="-1" data-screen-heading></h1></div><p>垂直切片 (試作)</p></header>
  <div class="slice-actions"></div>
  <div class="slice-content">${SETTINGS_HTML}<figure aria-label="角色示意"></figure></div></main>`;
    const block = app.querySelector<HTMLElement>('.slice-title-block')!;
    app.querySelector('h1')!.append(opts.titleMark);
    // The VS-A08 art draws the gold start button; a real <button> sits over its hit
    // area and the live label sits in the art's label slot.
    const resume = canContinue(saved);
    const box = titleStartBox();
    const start = document.createElement('button');
    start.type = 'button';
    start.className = 'slice-start-hit';
    start.dataset.action = resume ? 'continue' : 'start';
    Object.assign(start.style, box.hit);
    start.style.setProperty('--slice-start-font', box.fontCqw);
    const label = document.createElement('span');
    label.className = 'slice-start-label';
    Object.assign(label.style, box.label);
    label.textContent = resume ? REUSED_TITLE_LABELS.continue : REUSED_TITLE_LABELS.start;
    start.append(label);
    block.append(start);
    const actions = app.querySelector('.slice-actions')!;
    if (resume) {
      const fresh = button(REUSED_TITLE_LABELS.restart, 'restart');
      actions.append(fresh);
    }
    app.querySelector('figure')!.append(opts.heroFigure);
    opts.syncSettings();
  }

  function renderRun(): void {
    const s = run!;
    const main = document.createElement('main');
    main.className = 'slice-shell slice-map-screen';
    main.dataset.screen = s.phase;
    const bar = document.createElement('header');
    bar.className = 'slice-bar';
    const heading = document.createElement('h2');
    heading.tabIndex = -1;
    heading.dataset.screenHeading = '';
    const hp = document.createElement('p');
    hp.className = 'slice-hp';
    const hpWord = document.createElement('span');
    hpWord.textContent = STRINGS.hp;
    const hpValue = document.createElement('span');
    hpValue.className = 'slice-hp-value';
    hpValue.textContent = `${s.hp} / ${s.maxHp}`;
    hp.append(hpWord, ' ', hpValue);
    const actions = document.createElement('div');
    actions.className = 'slice-bar-actions';

    // Fights are the VS-05 board (renderBattle). Rewards and rest are VS-09; until
    // they land, each shows a stub heading and one action above a read-only map.
    switch (s.phase) {
      case 'map':
        heading.textContent = STRINGS.pickPrompt;
        break;
      case 'reward':
        heading.textContent = STRINGS.stubReward;
        actions.append(button(STRINGS.toMap, 'skip-reward', true));
        break;
      case 'rest':
        heading.textContent = STRINGS.stubRest;
        actions.append(button(STRINGS.kindRest, 'rest', true));
        break;
      default:
        heading.textContent = s.ending === 'win' ? REUSED_CHEER : FAINT_TEXT;
    }
    actions.append(button(STRINGS.toTitle, 'title'));
    bar.append(heading, hp, actions);

    const map = document.createElement('div');
    map.className = 'slice-map';
    const svg = document.createElementNS(ns, 'svg');
    svg.classList.add('slice-links');
    svg.setAttribute('aria-hidden', 'true');
    const list = document.createElement('ol');
    list.className = 'slice-cols';
    const nodes = deriveMapNodes(s);
    const columns: MapNodeView[][] = [];
    for (const node of nodes) (columns[node.column] ??= []).push(node);
    for (const column of columns) {
      const item = document.createElement('li');
      item.className = 'slice-col';
      for (const node of column) item.append(nodeButton(node, s.phase === 'map'));
      list.append(item);
    }
    map.append(svg, list);
    main.append(bar, map);
    app.replaceChildren(main);
    drawLinks(map, svg, columns);
    links = new ResizeObserver(() => drawLinks(map, svg, columns));
    links.observe(map);
    links.observe(list);
  }

  function nodeButton(node: MapNodeView, interactive: boolean): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'slice-node';
    b.dataset.node = node.id;
    b.dataset.kind = node.kind;
    b.dataset.state = node.state;
    b.setAttribute('aria-label', nodeLabel(node));
    const pickable = interactive && node.state === 'next';
    // Only pickable nodes are in the Tab order; the rest stay visible and readable.
    if (!pickable) {
      b.setAttribute('aria-disabled', 'true');
      b.tabIndex = -1;
    }
    const text = document.createElement('span');
    text.className = 'slice-node-text';
    const kind = document.createElement('span');
    kind.className = 'slice-node-kind';
    kind.textContent = KIND_WORD[node.kind];
    text.append(kind);
    if (node.name) {
      const name = document.createElement('span');
      name.className = 'slice-node-name';
      name.textContent = node.name;
      text.append(name);
    }
    const state = document.createElement('span');
    state.className = 'slice-node-state';
    state.textContent = STATE_WORD[node.state];
    text.append(state);
    b.append(renderNodeIcon(node.kind, node.state), text);
    return b;
  }

  function begin(fresh: boolean): void {
    const saved = fresh ? null : loadSliceRun();
    if (saved && canContinue(saved)) {
      run = saved;
      if (run.phase === 'title') startRun(run);
    } else {
      run = createSliceRun(opts.newSeed());
      startRun(run);
    }
    persist();
    show('run');
  }

  app.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!target || !app.contains(target)) return;
    const node = target.dataset.node;
    if (node) {
      if (!run || target.getAttribute('aria-disabled') === 'true' || !availableChoices(run).includes(node)) return;
      chooseNode(run, node);
      persist();
      show('run');
      return;
    }
    switch (target.dataset.action) {
      case 'start':
      case 'continue':
        begin(false);
        break;
      case 'restart':
        begin(true);
        break;
      case 'title':
        show('title');
        break;
      case 'skip-reward':
        // STUB (VS-05): the real reward screen offers run.rewards; skipping is a VS-03 move.
        if (run?.phase === 'reward') {
          pickReward(run, 'skip');
          persist();
        }
        show('run');
        break;
      case 'rest':
        // STUB (VS-09): the real rest screen will call the same VS-03 rest().
        if (run?.phase === 'rest') {
          rest(run);
          persist();
        }
        show('run');
        break;
    }
  });

  // Arrow keys move between pickable nodes; Tab, Enter and Space work natively.
  app.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const current = (event.target as Element).closest?.('.slice-node');
    if (!current) return;
    const pickable = [...app.querySelectorAll<HTMLButtonElement>('.slice-node:not([aria-disabled="true"])')];
    const index = pickable.indexOf(current as HTMLButtonElement);
    if (index < 0 || pickable.length < 2) return;
    event.preventDefault();
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    pickable[(index + step + pickable.length) % pickable.length]!.focus();
  });

  return {
    showTitle: (focus = false) => show('title', focus),
    get run() { return run; },
    /** Reduced motion changed: freeze or restart the battle idle loops. */
    refreshMotion: () => battle?.refreshMotion(),
  };
}

/** Connectors between neighbouring columns, trimmed to the icon bodies. */
function drawLinks(map: HTMLElement, svg: SVGSVGElement, columns: MapNodeView[][]): void {
  const box = map.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  svg.replaceChildren();
  const centre = (id: string) => {
    const icon = map.querySelector(`[data-node="${id}"] .slice-node-icon`);
    if (!icon) return null;
    const r = icon.getBoundingClientRect();
    // Body centre (34,42) and radius 20 in the 68x80 node viewBox.
    return { x: r.left - box.left + (r.width * 34) / 68, y: r.top - box.top + (r.height * 42) / 80, r: (r.width * 20) / 68 };
  };
  for (let i = 0; i + 1 < columns.length; i++) {
    for (const a of columns[i]!) {
      for (const b of columns[i + 1]!) {
        const p = centre(a.id);
        const q = centre(b.id);
        if (!p || !q) continue;
        const len = Math.hypot(q.x - p.x, q.y - p.y);
        const gapA = p.r + 10;
        const gapB = q.r + 10;
        if (len <= gapA + gapB) continue;
        const ux = (q.x - p.x) / len;
        const uy = (q.y - p.y) / len;
        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', String(p.x + ux * gapA));
        line.setAttribute('y1', String(p.y + uy * gapA));
        line.setAttribute('x2', String(q.x - ux * gapB));
        line.setAttribute('y2', String(q.y - uy * gapB));
        line.dataset.passed = String(b.state === 'done');
        svg.append(line);
      }
    }
  }
}
