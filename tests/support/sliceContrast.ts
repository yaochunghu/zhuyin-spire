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
  source: 'pairs' | 'measuredAgainst' | 'pencil';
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
export function resolvePhrase(role: Role, phrase: string): { other: string; themes?: Theme[]; alt?: string }[] | null {
  const p = phrase.trim();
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
  if (p === 'card.*.tint and card.paper (3:1)') {
    return ['card.attack.tint', 'card.block.tint', 'card.skill.tint', 'card.power.tint', 'card.paper'].map((other) => ({ other }));
  }
  return null;
}

/** "a, b / c (x)" → phrases; commas and slashes separate partners. */
export const phrases = (text: string) => text.split(/,|\s\/\s/).map((s) => s.trim()).filter(Boolean);

export function measuredAgainstRows(): { rows: Row[]; unresolved: string[] } {
  const rows: Row[] = [];
  const unresolved: string[] = [];
  for (const role of roles.values()) {
    if (role.decorative || !role.measuredAgainst) continue;
    for (const phrase of phrases(role.measuredAgainst)) {
      const partners = resolvePhrase(role, phrase);
      if (!partners) { unresolved.push(`${role.id}: ${phrase}`); continue; }
      for (const { other, themes, alt } of partners) {
        for (const theme of themes ?? THEMES) {
          rows.push(measure({ source: 'measuredAgainst', fg: role.id, bg: other, theme, kind: kindOf(role.id, other), alt }));
        }
      }
    }
  }
  return { rows, unresolved };
}

export const rowKey = (r: Pick<Row, 'source' | 'fg' | 'bg' | 'theme'>) => `${r.source} ${r.fg} on ${r.bg} (${r.theme})`;

/**
 * Pairs that fail §2 today. Reported to Lead/Art VS-12; per the spec Art changes the line, not the rule,
 * so neither the table nor the threshold is touched here. Each stays an expected failure until fixed.
 */
export const KNOWN_FAILS: Record<string, string> = {
  'pencil line.onFigure on ground (dark)':
    'reported to Lead/Art VS-12: the hero\'s pencil outline (#3b2644 in both themes) on the dark ground. The table pairs it with ground in light only ("silhouette carried by the fill in dark"), but spec §2 says dark-mode pencil lines must not drop under the non-text 3:1.',
  'measuredAgainst node.current.edge on node.current.fill (dark)':
    'reported to Lead/Art VS-12: the current map node\'s edge against its own gold fill in dark. measuredAgainst lists "own fill"; the table has no pair for it.',
  'measuredAgainst emoji.plate on emoji.plateEdge (dark)':
    'reported to Lead/Art VS-12: the cast picture plate against its own edge in dark. measuredAgainst lists "emoji.plateEdge"; the table pairs the edge with ground and panel only.',
};

/** Screenshot (written by slice-vs12.spec.ts) showing each known fail. */
export const KNOWN_FAIL_SHOTS: Record<string, string> = {
  'pencil line.onFigure on ground (dark)': 'contrast-fail-hero-outline-dark.png',
  'measuredAgainst node.current.edge on node.current.fill (dark)': 'contrast-fail-current-node-dark.png',
  'measuredAgainst emoji.plate on emoji.plateEdge (dark)': 'contrast-fail-emoji-plate-dark.png',
};
