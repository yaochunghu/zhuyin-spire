import { readFileSync, readdirSync } from 'node:fs';
import roles from '../../../src/slice/render/roles.json';
import { beforeAll, describe, expect, it } from 'vitest';
import { createRig, loadRecipe } from '../../../src/slice/render';
import { Pen } from '../../../src/slice/render/pen';
import hero from '../../../src/slice/render/recipes/hero.json';
import slime from '../../../src/slice/render/recipes/slime.json';
import cardB from '../../../src/slice/render/recipes/cardB.json';
import cardM from '../../../src/slice/render/recipes/cardM.json';
import cardMath from '../../../src/slice/render/recipes/cardMath.json';
class ElementMock {
 attributes: Record<string,string>={}; children:ElementMock[]=[]; dataset:Record<string,string>={}; textContent=''; style={setProperty:(k:string,v:string)=>{this.attributes[k]=v;}};
 constructor(public tagName:string) {} setAttribute(k:string,v:string){this.attributes[k]=v;} append(...nodes:ElementMock[]){for(const n of nodes){this.children=this.children.filter(x=>x!==n);this.children.push(n);}} replaceChildren(){this.children=[];} remove(){} 
}
beforeAll(()=>{Object.assign(globalThis,{SVGElement:ElementMock,document:{createElementNS:(_:string,name:string)=>new ElementMock(name)}});});
const dump=(v:unknown)=>JSON.stringify(v);
const walk=(el:ElementMock):ElementMock[]=>[el,...el.children.flatMap(walk)];
const root=(rig:ReturnType<typeof createRig>)=>rig.svg as unknown as ElementMock;
describe('slice renderer',()=>{
 it('makes deterministic pen paths for the seed and tick',()=>{const make=(seed:number,tick:number)=>{const g=new ElementMock('g');new Pen(g as unknown as SVGGElement,seed,'on',tick).line([0,0],[25,20]);return dump(g);};expect(make(3,0)).toBe(make(3,0));expect(make(3,0)).not.toBe(make(4,0));expect(make(3,0)).not.toBe(make(3,1));});
 for(const recipe of [hero,slime,cardB,cardM,cardMath]) it(`round trips ${recipe.id}`,()=>{const rig=createRig(recipe);expect(rig.toJSON()).toEqual(recipe);expect(root(rig).children.length).toBeGreaterThan(0);});
 it('rejects malformed recipes',()=>{expect(()=>loadRecipe({id:'bad',root:{id:'x',part:'unknown'}})).toThrow();expect(()=>loadRecipe({id:'bad',root:{id:'x',part:'leg',at:[0]}})).toThrow();});
 it('rejects literal, unknown, and non-hero accent colours',()=>{
  const recipe=(color:string)=>({id:'slime',root:{id:'x',part:'ribbon',params:{color}}});
  for(const color of ['#fff','rgb(0,0,0)','missing.role','hero.accent']) expect(()=>loadRecipe(recipe(color))).toThrow();
  expect(()=>loadRecipe({...recipe('hero.accent'),id:'hero'})).not.toThrow();
 });
 it('uses existing roles with both theme values in every recipe',()=>{
  const byId=new Map(roles.roles.map(role=>[role.id,role]));
  const visit=(node:{params?:Record<string,unknown>;children?:unknown[]})=>{
   for(const [key,value] of Object.entries(node.params ?? {})) if(['color','colour','fill','stroke','tint','type'].includes(key)) {
    const role=byId.get(value as string); expect(role).toBeDefined(); expect(role?.light).toBeTruthy(); expect(role?.dark).toBeTruthy();
   }
   for(const child of node.children ?? []) visit(child as typeof node);
  };
  for(const recipe of [hero,slime,cardB,cardM,cardMath]) visit(recipe.root);
 });
 it('contains no hex literals in renderer code or recipes',()=>{
  for(const dir of ['src/slice/render','src/slice/render/recipes']) for(const file of readdirSync(dir)) {
   if ((dir.endsWith('recipes') && file.endsWith('.json')) || (!dir.endsWith('recipes') && file.endsWith('.ts'))) {
    expect(readFileSync(`${dir}/${file}`,'utf8'), `${dir}/${file}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
   }
  }
 });
 it('keeps glyphs crisp and fixed across pencil modes',()=>{const snapshots=['on','off','reduced-motion'].map(mode=>{const rig=createRig(cardMath,{pencil:mode as 'on'|'off'|'reduced-motion'});return {viewBox:root(rig).attributes.viewBox,glyphs:walk(root(rig)).filter(e=>'data-glyph' in e.attributes).map(e=>{expect(e.attributes.filter).toBeUndefined();expect(e.attributes.transform).toBeUndefined();return e.attributes;})};});expect(snapshots[0].glyphs.length).toBeGreaterThan(0);expect(snapshots[0]).toEqual(snapshots[1]);expect(snapshots[1]).toEqual(snapshots[2]);});
 it('changes only theme variables',()=>{const rig=createRig(cardB,{pencil:'off'}), before=root(rig); const structure=()=>walk(before).map(e=>({tag:e.tagName,attrs:Object.fromEntries(Object.entries(e.attributes).filter(([k])=>!k.startsWith('--r-')))}));const initial=structure();rig.setTheme('dark');expect(structure()).toEqual(initial);});
 it('freezes reduced motion ticks',()=>{const rig=createRig(hero,{pencil:'reduced-motion'});const before=dump(root(rig));rig.tick(4);expect(dump(root(rig))).toBe(before);});
});
