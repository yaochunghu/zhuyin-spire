import { PARTS } from './parts';
import { roles } from './theme';
export interface RecipeNode { id:string; part:string; at?:[number,number]; angle?:number; scale?:number; z?:number; pencil?:boolean; params?:Record<string, unknown>; children?:RecipeNode[] }
export interface Recipe { id:string; viewBox?:[number,number,number,number]; title?:string; facing?:string; root:RecipeNode; idle?:{node:string; prop:'angle'|'y'|'scaleX'|'scaleY'; amp:number; hz:number; phase?:number}[]; control?:{node:string; prop:'angle'; min:number; max:number; label:string} }
export function loadRecipe(input: unknown): Recipe {
 const fail=():never=>{throw new Error('Invalid slice recipe');};
 if(!input || typeof input!=='object') return fail(); const r=input as Recipe; if(typeof r.id!=='string'||!r.id) return fail(); const ids=new Set<string>();
 const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
 function node(n:RecipeNode):void { if(!n||typeof n!=='object'||typeof n.id!=='string'||!n.id||ids.has(n.id)||typeof n.part!=='string'||!Object.hasOwn(PARTS,n.part)) return fail(); ids.add(n.id); if(n.at!==undefined&&(!Array.isArray(n.at)||n.at.length!==2||!n.at.every(finite))) return fail(); for(const v of [n.angle,n.scale,n.z]) if(v!==undefined&&!finite(v)) return fail(); if(n.pencil!==undefined&&typeof n.pencil!=='boolean') return fail(); if(n.params!==undefined&&(!n.params||typeof n.params!=='object'||Array.isArray(n.params))) return fail(); if(n.params) for(const [key,value] of Object.entries(n.params)) {
  if (['color','colour','fill','stroke','tint','type'].includes(key)) {
   if(typeof value !== 'string' || !roles.has(value) || (value === 'hero.accent' && r.id !== 'hero')) return fail();
   if(key === 'type' && n.part === 'cardFrame' && !/^card\.(attack|block|skill|power)\.accent$/.test(value)) return fail();
  }
 } if(n.children!==undefined) {if(!Array.isArray(n.children)) return fail(); n.children.forEach(node);} }
 node(r.root); if(r.idle!==undefined) {if(!Array.isArray(r.idle)) return fail(); for(const a of r.idle) if(!a||!ids.has(a.node)||!['angle','y','scaleX','scaleY'].includes(a.prop)||!finite(a.amp)||!finite(a.hz)||(a.phase!==undefined&&!finite(a.phase))) return fail();} if(r.control&&(!ids.has(r.control.node)||r.control.prop!=='angle'||!finite(r.control.min)||!finite(r.control.max)||typeof r.control.label!=='string')) return fail(); return structuredClone(r);
}
