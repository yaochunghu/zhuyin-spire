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
 it('keeps glyphs crisp and fixed across pencil modes',()=>{const snapshots=['on','off','reduced-motion'].map(mode=>{const rig=createRig(cardMath,{pencil:mode as 'on'|'off'|'reduced-motion'});return {viewBox:root(rig).attributes.viewBox,glyphs:walk(root(rig)).filter(e=>'data-glyph' in e.attributes).map(e=>{expect(e.attributes.filter).toBeUndefined();expect(e.attributes.transform).toBeUndefined();return e.attributes;})};});expect(snapshots[0].glyphs.length).toBeGreaterThan(0);expect(snapshots[0]).toEqual(snapshots[1]);expect(snapshots[1]).toEqual(snapshots[2]);});
 it('changes only theme variables',()=>{const rig=createRig(cardB,{pencil:'off'}), before=root(rig); const structure=()=>walk(before).map(e=>({tag:e.tagName,attrs:Object.fromEntries(Object.entries(e.attributes).filter(([k])=>!k.startsWith('--slice-')))}));const initial=structure();rig.setTheme('dark');expect(structure()).toEqual(initial);});
 it('freezes reduced motion ticks',()=>{const rig=createRig(hero,{pencil:'reduced-motion'});const before=dump(root(rig));rig.tick(4);expect(dump(root(rig))).toBe(before);});
});
