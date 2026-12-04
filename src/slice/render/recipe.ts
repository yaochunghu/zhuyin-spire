import { PARTS } from './parts';
import { roles } from './theme';
export interface RecipeNode { id:string; part:string; at?:[number,number]; angle?:number; scale?:number; z?:number; pencil?:boolean; visible?:boolean; params?:Record<string, unknown>; children?:RecipeNode[] }
export type RecipePose = Record<string, { params?: Record<string, unknown>; visible?: boolean; scale?: number }>;
export interface Recipe { id:string; viewBox?:[number,number,number,number]; title?:string; facing?:string; root:RecipeNode; poses?:Record<string, RecipePose>; idle?:{node:string; prop:'angle'|'y'|'scaleX'|'scaleY'; amp:number; hz:number; phase?:number}[]; control?:{node:string; prop:'angle'; min:number; max:number; label:string} }
export function loadRecipe(input: unknown): Recipe {
 const fail=():never=>{throw new Error('Invalid slice recipe');};
 if(!input || typeof input!=='object') return fail(); const r=input as Recipe; if(typeof r.id!=='string'||!r.id) return fail(); const ids=new Set<string>();
 const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
 function validParams(params: Record<string, unknown>, part: string): void {
  for(const [key,value] of Object.entries(params)) {
   if (['color','colour','fill','stroke','tint','type'].includes(key)) {
    if(typeof value !== 'string') return fail();
    if((key==='fill'||key==='stroke') && value==='none') continue;
    if(!roles.has(value) || (value === 'hero.accent' && r.id !== 'hero')) return fail();
    if(key === 'type' && part === 'cardFrame' && !/^card\.(attack|block|skill|power)\.accent$/.test(value)) return fail();
   }
  }
 }
 function node(n:RecipeNode):void { if(!n||typeof n!=='object'||typeof n.id!=='string'||!n.id||ids.has(n.id)||typeof n.part!=='string'||!Object.hasOwn(PARTS,n.part)) return fail(); ids.add(n.id); if(n.at!==undefined&&(!Array.isArray(n.at)||n.at.length!==2||!n.at.every(finite))) return fail(); for(const v of [n.angle,n.scale,n.z]) if(v!==undefined&&!finite(v)) return fail(); if(n.pencil!==undefined&&typeof n.pencil!=='boolean') return fail(); if(n.visible!==undefined&&typeof n.visible!=='boolean') return fail(); if(n.params!==undefined&&(!n.params||typeof n.params!=='object'||Array.isArray(n.params))) return fail(); if(n.params) validParams(n.params, n.part); if(n.children!==undefined) {if(!Array.isArray(n.children)) return fail(); n.children.forEach(node);} }
 node(r.root); if(r.poses!==undefined){if(!r.poses||typeof r.poses!=='object'||Array.isArray(r.poses)) return fail(); for(const pose of Object.values(r.poses)){ if(!pose||typeof pose!=='object'||Array.isArray(pose)) return fail(); for(const [id,patch] of Object.entries(pose)){ if(!ids.has(id)||!patch||typeof patch!=='object'||Array.isArray(patch)) return fail(); if(patch.visible!==undefined&&typeof patch.visible!=='boolean') return fail(); if(patch.scale!==undefined&&!finite(patch.scale)) return fail(); if(patch.params!==undefined){ if(!patch.params||typeof patch.params!=='object'||Array.isArray(patch.params)) return fail(); validParams(patch.params as Record<string, unknown>, 'pose'); } } }} if(r.idle!==undefined) {if(!Array.isArray(r.idle)) return fail(); for(const a of r.idle) if(!a||!ids.has(a.node)||!['angle','y','scaleX','scaleY'].includes(a.prop)||!finite(a.amp)||!finite(a.hz)||(a.phase!==undefined&&!finite(a.phase))) return fail();} if(r.control&&(!ids.has(r.control.node)||r.control.prop!=='angle'||!finite(r.control.min)||!finite(r.control.max)||typeof r.control.label!=='string')) return fail(); return structuredClone(r);
}

/** Pose params replace the base object (Art's VS-A03/VS-A05 rule). */
export function applyPose(input: unknown, pose: string): Recipe {
  const recipe = loadRecipe(input);
  const poses = (input as Recipe).poses;
  if (poses) recipe.poses = structuredClone(poses);
  const patch = poses?.[pose] ?? {};
  if (poses && !(pose in poses)) throw new Error(`Unknown slice recipe pose: ${pose}`);
  const walk = (node: RecipeNode): void => {
    const over = patch[node.id];
    if (over) {
      if (over.params) node.params = structuredClone(over.params);
      if (over.visible !== undefined) node.visible = over.visible;
      if (over.scale !== undefined) node.scale = over.scale;
    }
    node.children?.forEach(walk);
  };
  walk(recipe.root);
  return recipe;
}
