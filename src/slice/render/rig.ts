import { Pen } from './pen';
import { PARTS } from './parts';
import { loadRecipe, type Recipe, type RecipeNode } from './recipe';
import { applyTheme, type Theme } from './theme';
import type { PencilMode } from './pencil';
import { BOIL_INTERVAL_S } from './frameBudget';
const ns='http://www.w3.org/2000/svg';
export class Rig {
 readonly svg: SVGSVGElement; private recipe: Recipe; private pencil: PencilMode; private seed: string; private nodes = new Map<string,{node:RecipeNode; group:SVGGElement; art:SVGGElement}>(); private lastFrame=0; private time=0; private overrides=new Map<string,number>(); private boil=BOIL_INTERVAL_S;
 /** theme 'inherit' (VS-12): write no --r-* values on the svg, so it follows the page's theme live. */
 constructor(recipe: unknown, options: {theme?:Theme|'inherit'; pencil?:PencilMode; seed?:string|number}={}) {this.recipe=loadRecipe(recipe); this.pencil=options.pencil??'on'; this.seed=String(options.seed??0); this.svg=document.createElementNS(ns,'svg'); this.svg.setAttribute('viewBox',this.recipe.viewBox?this.recipe.viewBox.join(' '):this.recipe.id.startsWith('card')?'-10 -10 160 215':'-65 -125 130 145'); this.svg.setAttribute('xmlns',ns); this.build(this.recipe.root,this.svg); if(options.theme!=='inherit') this.setTheme(options.theme??'light'); this.redraw(); this.pose();}
 private build(node:RecipeNode,parent:SVGElement):void {if(node.visible===false) return;const group=document.createElementNS(ns,'g'); group.dataset.node=node.id; const art=document.createElementNS(ns,'g'); group.append(art); parent.append(group); this.nodes.set(node.id,{node,group,art}); const entries=(node.children??[]).map((n,i)=>({n,i})); entries.sort((a,b)=>(a.n.z??0)-(b.n.z??0)||a.i-b.i); // Art has z=0, like the demo.
 for(const {n} of entries.filter(e=>(e.n.z??0)<0)) this.build(n,group); group.append(art); for(const {n} of entries.filter(e=>(e.n.z??0)>=0)) this.build(n,group); }
 private redraw():void {for(const {node,art} of this.nodes.values()){art.replaceChildren(); const out=PARTS[node.part](new Pen(art,`${this.seed}/${this.recipe.id}/${node.id}`,node.pencil===false?'off':this.pencil,this.pencil==='on'?this.lastFrame:0),node.params??{}); if(out instanceof SVGElement && out!==art) art.append(out);}}
 private pose():void {for(const {node,group} of this.nodes.values()){let x=node.at?.[0]??0,y=node.at?.[1]??0,angle=node.angle??0,sx=node.scale??1,sy=sx; for(const a of this.recipe.idle??[]) if(a.node===node.id){const v=a.amp*Math.sin(2*Math.PI*a.hz*this.time+(a.phase??0)); if(a.prop==='angle')angle+=v; else if(a.prop==='y')y+=v; else if(a.prop==='scaleX')sx+=v; else sy+=v;} angle+=this.overrides.get(node.id)??0; group.setAttribute('transform',`translate(${x} ${y}) rotate(${angle}) scale(${sx} ${sy})`);}}
 setTheme(theme:Theme):void {applyTheme(this.svg,theme);}
 setPencil(mode:PencilMode):void {this.pencil=mode; this.lastFrame=0; this.redraw();}
 /** VS-12 fallback: seconds between pencil re-draws (the boil rate). */
 setBoilInterval(seconds:number):void {if(!(seconds>0)) throw new Error('Invalid boil interval'); this.boil=seconds;}
 setJoint(id:string,angle:number):void {if(!this.nodes.has(id)||!Number.isFinite(angle)) throw new Error('Invalid joint'); this.overrides.set(id,angle); this.pose();}
 tick(seconds:number):void {if(this.pencil==='reduced-motion') return; if(!Number.isFinite(seconds)) throw new Error('Invalid tick'); this.time=seconds; const frame=Math.floor(seconds/this.boil); if(this.pencil==='on'&&frame!==this.lastFrame){this.lastFrame=frame;this.redraw();} this.pose();}
 toJSON():Recipe {return structuredClone(this.recipe);}
 destroy():void {this.svg.remove();this.nodes.clear();}
}
