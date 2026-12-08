import table from '../../src/slice/render/roles.json';

/*
 * VS-12 / AC8 contrast over the VS-A01 role table (src/slice/render/roles.json).
 * Thresholds are spec §2 ("What must stay", rule 2): text ≥ 4.5, large text ≥ 3, prompt boxes about
 * 14 (the table's own prompt pair says 13.5: ink on pure white tops out at 13.58), non-text edges that
 * carry meaning ≥ 3. Art's stricter per-pair `min` (text 7) is asserted for the explicit pairs as well.
 * No slice role is large-text-only, so the large-text floor never applies on its own.
 */
export type Theme = 'light' | 'dark';
export type Kind = 'text' | 'prompt' | 'nonText';
export interface Role { id: string; group: string; css: string; light: string; dark: string; measuredAgainst?: string; decorative?: boolean }
export interface Row {
  source: 'pairs' | 'measuredAgainst' | 'pencil' | 'rule';
  fg: string;
  bg: string;
  theme: Theme;
  kind: Kind;
  /** Stroke/fill opacity composited over bg before measuring. */
  alpha?: number;
  /** "Best of" partner (focus inner stroke, the outline of a fill): the better of fg and alt counts. */
  alt?: string;
  ratio: number;
  need: number;
  colours: [string, string];
}

export const THEMES: Theme[] = ['light', 'dark'];
export const SPEC = { text: 4.5, largeText: 3, prompt: 13.5, nonText: 3 } as const;
export const roles = new Map<string, Role>((table.roles as Role[]).map((r) => [r.id, r]));

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const channel = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]: number[]) => 0.2126 * channel(r!) + 0.7152 * channel(g!) + 0.0722 * channel(b!);
const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** WCAG 2 contrast ratio of two opaque sRGB colours. */
export function ratio(a: string, b: string): number {
  const [x, y] = [luminance(rgb(a)), luminance(rgb(b))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** fg at `alpha` over an opaque bg. */
export function over(fg: string, bg: string, alpha = 1): string {
  const [f, b] = [rgb(fg), rgb(bg)];
  return toHex(f.map((v, i) => v * alpha + b[i]! * (1 - alpha)));
}

export function value(id: string, theme: Theme): string {
  const role = roles.get(id);
  if (!role) throw new Error(`unknown role ${id}`);
  return role[theme];
}

export function kindOf(fg: string, bg: string): Kind {
  if (fg === 'prompt.box' || bg === 'prompt.box') return 'prompt';
  return roles.get(fg)!.group === 'ink' || roles.get(bg)!.group === 'ink' ? 'text' : 'nonText';
}

export function measure(r: Omit<Row, 'ratio' | 'need' | 'colours'> & { min?: number }): Row {
  const bg = value(r.bg, r.theme);
  const fg = over(value(r.fg, r.theme), bg, r.alpha ?? 1);
  let best = ratio(fg, bg);
  let shown = fg;
  if (r.alt) {
    const alt = ratio(value(r.alt, r.theme), bg);
    if (alt > best) { best = alt; shown = value(r.alt, r.theme); }
  }
  const floor = r.kind === 'text' ? SPEC.text : r.kind === 'prompt' ? SPEC.prompt : SPEC.nonText;
  const { min: _min, ...rest } = r;
  return { ...rest, ratio: best, need: Math.max(floor, r.min ?? 0), colours: [shown, bg] };
}

/** Every non-`info` entry of the table's machine-readable `pairs`, in the themes it names. */
export function pairRows(): Row[] {
  return table.pairs.flatMap((p: { fg: string; bg: string; kind: string; min: number; alpha?: number; alt?: string; themes?: string[] }) =>
    p.kind === 'info' ? [] : THEMES.filter((t) => !p.themes || p.themes.includes(t)).map((theme) => measure({
      source: 'pairs', fg: p.fg, bg: p.bg, theme, kind: p.kind === 'prompt' ? 'prompt' : p.kind === 'text' ? 'text' : 'nonText',
      alpha: p.alpha, alt: p.alt, min: p.min,
    })));
}

const figureFills = () => table.pairs.filter((p) => p.fg === 'line.onFigure' && p.min === 7).map((p) => p.bg);
const nodeFills = ['node.done.fill', 'node.current.fill', 'node.next.fill', 'node.locked.fill'];

/**
 * Art's `measuredAgainst` is prose. Each phrase it uses is resolved here to concrete partners, so a new
 * phrase fails the coverage test instead of being skipped. `alt` keeps the table's "best of" rules: the
 * focus ring's inner stroke, and a fill's own outline (the table: "silhouette carried by the outline in
 * light, by the fill in dark").
 */
export function resolvePhrase(role: Role, phrase: string): { other: string; themes?: Theme[]; alt?: string; alpha?: number }[] | null {
  const p = phrase.trim();
  // Lead's ruling (VS-12, 2026-12-07): the cast picture plate's edge is decorative, exempt from 3:1.
  if (role.id === 'emoji.plate' && p === 'emoji.plateEdge') return [];
  // Lead's ruling (VS-12, 2026-12-07): the current node is judged against the ground and the other
  // nodes (currentNodeRows), not its edge against its own fill.
  if (role.id === 'node.current.edge' && p === 'own fill') return [];
  if (roles.has(p)) {
    if (role.id.startsWith('figure.') && p === 'ground') return [{ other: p, alt: 'line.onFigure' }];
    if (role.id === 'emoji.plate' && p === 'ground') return [{ other: p, alt: 'emoji.plateEdge' }];
    return [{ other: p }];
  }
  if (p === 'inkSoft') return [{ other: 'ink.soft' }];
  if (p === 'ink (spec: about 14:1)') return [{ other: 'ink' }];
  if (p === 'every surface') return table.pairs.filter((x) => x.fg === 'ink' && x.kind !== 'info').map((x) => ({ other: x.bg }));
  if (p === 'figure.* fills (7:1)') return figureFills().map((other) => ({ other }));
  if (p === 'ground in light (3:1)') return [{ other: 'ground', themes: ['light'] }];
  if (p === 'own fill') return [{ other: role.id.replace(/\.edge$/, '.fill') }];
  if (p === 'ink.onPrimary (current)') return role.id === 'node.current.fill' ? [{ other: 'ink.onPrimary' }] : [];
  if (p === 'ink (others)') return role.id === 'node.current.fill' ? [] : [{ other: 'ink' }];
  if (role.id === 'focus.inner') {
    const fills: Record<string, string[]> = {
      'primary button': ['button.primary.face'], 'current node': ['node.current.fill'],
      'card tints': ['card.attack.tint', 'card.block.tint', 'card.skill.tint', 'card.power.tint'],
      'intent fills': ['intent.attack.fill', 'intent.block.fill', 'intent.multiHit.fill', 'intent.heavy.fill', 'intent.summon.fill'],
    };
    return fills[p]?.map((other) => ({ other, alt: 'focus.ring' })) ?? null;
  }
  if (p === 'line.onFigure (7:1)') return [{ other: 'line.onFigure' }];
  // Art VS-A01-rev3: the figure outline is a pencil stroke, measured on the ground at its 0.95 opacity.
  if (p === 'ground (3:1, both themes, at 0.95 alpha)') return [{ other: 'ground', alpha: 0.95 }];
  if (p === 'figure.garden (3:1, edge boundary)') return [{ other: 'figure.garden' }];
  if (p === 'card.*.tint and card.paper (3:1)') {
    return ['card.attack.tint', 'card.block.tint', 'card.skill.tint', 'card.power.tint', 'card.paper'].map((other) => ({ other }));
  }
  return null;
}

/** "a, b / c (x, y); d" → phrases; commas, semicolons and slashes separate partners, except inside parentheses. */
export const phrases = (text: string) => text.split(/[,;](?![^()]*\))|\s\/\s/).map((s) => s.trim()).filter(Boolean);

export function measuredAgainstRows(): { rows: Row[]; unresolved: string[] } {
  const rows: Row[] = [];
  const unresolved: string[] = [];
  for (const role of roles.values()) {
    if (role.decorative || !role.measuredAgainst) continue;
    for (const phrase of phrases(role.measuredAgainst)) {
      const partners = resolvePhrase(role, phrase);
      if (!partners) { unresolved.push(`${role.id}: ${phrase}`); continue; }
      for (const { other, themes, alt, alpha } of partners) {
        for (const theme of themes ?? THEMES) {
          rows.push(measure({ source: 'measuredAgainst', fg: role.id, bg: other, theme, kind: kindOf(role.id, other), alt, alpha }));
        }
      }
    }
  }
  return { rows, unresolved };
}

export const rowKey = (r: Pick<Row, 'source' | 'fg' | 'bg' | 'theme'>) => `${r.source} ${r.fg} on ${r.bg} (${r.theme})`;

/**
 * Pairs that fail §2 today and are reported to Lead/Art (Art changes the line, not the rule).
 * Empty after Lead's rulings of 2026-12-07 (hero outline gets a dark value, map node icons follow the
 * theme, current node judged against ground and the other nodes, plate edge exempt). A new failure
 * goes here with its reason, never into roles.json or a threshold.
 */
export const KNOWN_FAILS: Record<string, string> = {};

/** Screenshot (written by slice-vs12.spec.ts) showing each known fail. */
export const KNOWN_FAIL_SHOTS: Record<string, string> = {};

const OTHER_NODES = ['node.done.fill', 'node.next.fill', 'node.locked.fill'];
/**
 * Lead's rule (VS-12, 2026-12-07): the current map node stands out at ≥ 3:1 against the ground AND
 * against the other (non-current) nodes. "Stands out" is the better of its fill and its edge (the
 * silhouette is carried by whichever reads: the fill in dark, the edge in light), measured against the
 * ground and against each other state's fill. Its edge against its own fill no longer matters.
 */
export function currentNodeRows(): Row[] {
  return THEMES.flatMap((theme) => ['ground', ...OTHER_NODES].map((bg) => measure({
    source: 'rule', fg: 'node.current.fill', alt: 'node.current.edge', bg, theme, kind: 'nonText',
  })));
}

/** For the record (Lead asked for the numbers): the hero's fills against the dark ground. */
export function heroFillRows(): Row[] {
  return THEMES.flatMap((theme) => ['figure.face', 'figure.cloth', 'figure.hair'].map((fg) => measure({
    source: 'rule', fg, bg: 'ground', theme, kind: 'nonText',
  })));
}
