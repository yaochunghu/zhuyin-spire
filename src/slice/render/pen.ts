import { C, col } from './theme';
import type { PencilMode } from './pencil';
type Point = [number, number];
type Options = { fill?: string | null; fillAlpha?: number; w?: number; color?: string; closed?: boolean; alpha?: number };
export function hash(str: string): number { let h=2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h=Math.imul(h,16777619); } return h>>>0; }
export function rng(seed: number): () => number { let s=(seed>>>0)||1; return () => ((s=Math.imul(s^(s>>>15),2246822507)^Math.imul(s^(s>>>13),3266489909)),(s>>>0)/4294967296); }
export class Pen {
 private r: () => number;
 constructor(private g: SVGGElement, seed: string | number, private mode: PencilMode = 'on', tick = 0) { this.r=rng((typeof seed === 'string' ? hash(seed) : seed)+tick*7919); }
 private j(a: number): number { return (this.r()*2-1)*a; }
 private pathElement(d: string, attrs: Record<string,string | number>): void { const e=document.createElementNS('http://www.w3.org/2000/svg','path'); e.setAttribute('d',d); for(const [k,v] of Object.entries(attrs)) e.setAttribute(k,String(v)); this.g.append(e); }
 shape(pts: Point[], {fill=null,fillAlpha=1,w=1.6,color=C.ink,closed=true,alpha=1}: Options = {}): this {
  if (!pts.length) return this;
  if(fill) { const o=this.mode==='off'?[0,0]:[this.j(.9),this.j(.9)]; this.pathElement(pts.map((p,i)=>`${i?'L':'M'}${p[0]+o[0]} ${p[1]+o[1]}`).join(' ')+' Z',{fill:col(fill),'fill-opacity':fillAlpha,stroke:'none'}); }
  if(!w) return this;
  const stroke=(d:string,width:number,opacity:number) => this.pathElement(d,{fill:'none',stroke:col(color),'stroke-width':width,'stroke-opacity':opacity,'stroke-linecap':'round','stroke-linejoin':'round'});
  if(this.mode==='off') { stroke(pts.map((p,i)=>`${i?'L':'M'}${p[0]} ${p[1]}`).join(' ')+(closed?' Z':''),w,alpha); return this; }
  for(let pass=0;pass<2;pass++) { let d=''; for(let i=0;i<pts.length-(closed?0:1);i++) { const a=pts[i],b=pts[(i+1)%pts.length],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1,k=Math.min(1.6,.5+L*.02),over=Math.min(2.2,L*.06),ux=dx/L,uy=dy/L; const A=[a[0]-ux*over*this.r()+this.j(k*.6),a[1]-uy*over*this.r()+this.j(k*.6)],B=[b[0]+ux*over*this.r()+this.j(k*.6),b[1]+uy*over*this.r()+this.j(k*.6)],bow=this.j(Math.min(2.4,L*.035)); d+=`M${A[0]} ${A[1]} Q${(A[0]+B[0])/2-uy*bow} ${(A[1]+B[1])/2+ux*bow} ${B[0]} ${B[1]} `; } stroke(d,pass?w*.7:w*.95,alpha*(pass?.5:.95)); } return this;
 }
 line(a:Point,b:Point,o:Options={}):this{return this.shape([a,b],{...o,closed:false,fill:null});}
 path(pts:Point[],o:Options={}):this{return this.shape(pts,{...o,closed:false,fill:null});}
 ellipse(cx:number,cy:number,rx:number,ry:number,o:Options={},n=0):this { n=n||Math.max(10,Math.round((rx+ry)*.7)); return this.shape(Array.from({length:n},(_,i)=>[cx+Math.cos(i/n*Math.PI*2)*rx,cy+Math.sin(i/n*Math.PI*2)*ry] as Point),o); }
 circle(cx:number,cy:number,r:number,o:Options={}):this{return this.ellipse(cx,cy,r,r,o);}
 arc(cx:number,cy:number,r:number,a0:number,a1:number,o:Options={}):this {const n=Math.max(6,Math.round(Math.abs(a1-a0)*r*.5));return this.path(Array.from({length:n+1},(_,i)=>[cx+Math.cos(a0+(a1-a0)*i/n)*r,cy+Math.sin(a0+(a1-a0)*i/n)*r] as Point),o);}
 quad(a:Point,c:Point,b:Point,o:Options={},n=10):this{return this.path(Array.from({length:n+1},(_,i)=>{const t=i/n,u=1-t;return [u*u*a[0]+2*u*t*c[0]+t*t*b[0],u*u*a[1]+2*u*t*c[1]+t*t*b[1]] as Point;}),o);}
 roundRect(x:number,y:number,w:number,h:number,r:number,o:Options={}):this {const pts:Point[]=[]; for(const [cx,cy,a] of [[x+w-r,y+r,-Math.PI/2],[x+w-r,y+h-r,0],[x+r,y+h-r,Math.PI/2],[x+r,y+r,Math.PI]]) for(let i=0;i<=4;i++) pts.push([cx+Math.cos(a+i/4*Math.PI/2)*r,cy+Math.sin(a+i/4*Math.PI/2)*r]);return this.shape(pts,o);}
 star(cx:number,cy:number,r:number,points=5,inner=.45,o:Options={},rot=0):this{return this.shape(Array.from({length:points*2},(_,i)=>{const a=rot+i*Math.PI/points-Math.PI/2,rr=i%2?r*inner:r;return [cx+Math.cos(a)*rr,cy+Math.sin(a)*rr] as Point;}),o);}
}
