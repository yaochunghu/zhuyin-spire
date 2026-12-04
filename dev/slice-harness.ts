import {createRig, type Theme, type PencilMode} from '../src/slice/render';
import { applyTheme } from '../src/slice/render/theme';
import hero from '../src/slice/render/recipes/hero.json';
import slime from '../src/slice/render/recipes/slime.json';
import cardB from '../src/slice/render/recipes/cardB.json';
import cardM from '../src/slice/render/recipes/cardM.json';
import cardMath from '../src/slice/render/recipes/cardMath.json';
const params=new URLSearchParams(location.search), theme=document.querySelector<HTMLSelectElement>('#theme')!, pencil=document.querySelector<HTMLSelectElement>('#pencil')!, host=document.querySelector<HTMLElement>('#figures')!, media=matchMedia('(prefers-color-scheme: dark)');
if(['light','dark','follow'].includes(params.get('theme')??'')) theme.value=params.get('theme')!;
const p=params.get('pencil'); if(p==='reduced') pencil.value='reduced-motion'; else if(p==='on'||p==='off') pencil.value=p;
const effective=():Theme=>theme.value==='follow'?(media.matches?'dark':'light'):theme.value as Theme;
const rigs=[hero,slime,cardB,cardM,cardMath].map(recipe=>{const rig=createRig(recipe,{theme:effective(),pencil:pencil.value as PencilMode,seed:1}); const figure=document.createElement('figure'); figure.dataset.figure=recipe.id; if(params.get('select')===recipe.id) figure.classList.add('selected'); const caption=document.createElement('figcaption'); caption.textContent=recipe.id; figure.append(rig.svg,caption); host.append(figure); return rig;});
const updateTheme=()=>{document.body.dataset.theme=effective();applyTheme(document.body,effective());rigs.forEach(r=>r.setTheme(effective()));}; updateTheme(); theme.onchange=updateTheme; media.addEventListener('change',updateTheme); pencil.onchange=()=>rigs.forEach(r=>r.setPencil(pencil.value as PencilMode));
if(!params.has('still')) {const start=performance.now(); const frame=(now:number)=>{rigs.forEach(r=>r.tick((now-start)/1000));requestAnimationFrame(frame);};requestAnimationFrame(frame);}
