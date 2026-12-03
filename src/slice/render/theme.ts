import table from './roles.json';
export type Theme = 'light' | 'dark';
export const roles = new Map(table.roles.map(role => [role.id, role]));
export function col(id: string): string {
 const role = roles.get(id);
 if (!role) throw new Error(`Unknown slice colour role: ${id}`);
 return `var(${role.css})`;
}
export function applyTheme(element: SVGSVGElement | HTMLElement, theme: Theme): void {
 for (const role of table.roles) {
  const value = role[theme];
  const alpha = role.alpha?.[theme];
  const css = alpha === undefined ? value : `rgba(${[1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)).join(",")},${alpha})`;
  element.style.setProperty(role.css, css);
 }
}
