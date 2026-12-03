export type Theme = 'light' | 'dark';
const light = { ink:'#3b2644', ground:'#eef0ea', paperA:'#f1f2ec', paperB:'#e4ebe5', top:'#faf8f1', left:'#eee9dc', right:'#e3ddcf', tile2:'#f4f1e7', garden:'#73be92', brass:'#e4b84c', sky:'#82b9ee', lilac:'#d5aee8', crimson:'#c0392b', cream:'#fbf3e2', face:'#fffaf0', card:'#fffaf0', skill:'#55a679', block:'#5796c2', attack:'#d86465', white:'#ffffff', panel:'#fffdf7' };
// PROVISIONAL: replace with Spire Art's VS-A01 role table.
const dark: typeof light = { ink:'#f8eff9', ground:'#25202d', paperA:'#302936', paperB:'#272633', top:'#45404a', left:'#3b3541', right:'#332e39', tile2:'#403a44', garden:'#6aab83', brass:'#d4ad51', sky:'#79addc', lilac:'#bd9bd0', crimson:'#ed776c', cream:'#504252', face:'#584956', card:'#403646', skill:'#558e6c', block:'#4e82a4', attack:'#b75d63', white:'#514758', panel:'#342d3b' };
type Role = keyof typeof light;
export const C = Object.fromEntries(Object.keys(light).map(k => [k, `var(--slice-${k.replace(/[A-Z]/g, m => '-'+m.toLowerCase())})`])) as Record<Role,string>;
export function col(v: string): string { return C[v as Role] ?? (v === '#ffffff' ? C.white : v === '#fffdf7' ? C.panel : v); }
// CSS color-mix resolves role colors at paint time in both themes.
export function pale(c: string, t: number): string { return `color-mix(in srgb, ${col(c)} ${(1-t)*100}%, ${C.white})`; }
export function applyTheme(svg: SVGSVGElement, theme: Theme): void { for (const [k,v] of Object.entries(theme === 'light' ? light : dark)) svg.style.setProperty(`--slice-${k.replace(/[A-Z]/g, m => '-'+m.toLowerCase())}`,v); }
