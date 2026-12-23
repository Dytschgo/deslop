// L3 channel memory and L5 title-based detector, judged on channels they have not seen.
import fs from 'fs';
const ch=JSON.parse(fs.readFileSync('../raw/channels.json')).map(c=>({...c,videos:c.videos.filter(v=>v.level!=null&&v.title)}));
const L=ch.filter(c=>c.kind=='listed'),O=ch.filter(c=>c.kind=='ordinary');const pct=(a,b)=>(100*a/b).toFixed(1)+'%';
const un=l=>l.flatMap(c=>c.videos.filter(v=>v.level==0).map(v=>({c,v})));
console.log('unlabelled: listed',pct(un(L).length,L.flatMap(c=>c.videos).length),'ordinary',pct(un(O).length,O.flatMap(c=>c.videos).length));
console.log('L3: hide an unlabelled video when at least N of the channel\'s other recent videos are labelled');
for(const share of[.25,.4,.5,.6,.75]){const hit=l=>un(l).filter(({c,v})=>{const o=c.videos.filter(x=>x!==v);return o.length>=3&&o.filter(x=>x.level>0).length/o.length>=share}).length;console.log(' share',share,'caught',hit(L)+'/'+un(L).length,pct(hit(L),un(L).length),'| wrong hides',hit(O)+'/'+un(O).length,pct(hit(O),un(O).length))}
const D=1<<14;const h=s=>{let x=2166136261;for(let i=0;i<s.length;i++)x=Math.imul(x^s.charCodeAt(i),16777619);return(x>>>0)%D};
const feats=t=>{const s=new Set(),w=t.toLowerCase().match(/[\p{L}\p{N}']+|[|#!?…:—-]/gu)||[];w.forEach((x,i)=>{s.add(h('w'+x));if(i)s.add(h('b'+w[i-1]+' '+x))});const p=' '+t.toLowerCase()+' ';for(let i=0;i<p.length-3;i++)s.add(h('c'+p.slice(i,i+4)));if(t===t.toUpperCase())s.add(h('UP'));s.add(h('len'+(t.length>>4)));return[...s]};
const fold=(c)=>h(c.c+'f')%5;const scores=[];for(let f=0;f<5;f++){const w=new Float64Array(D);let b=0;const tr=ch.filter(c=>fold(c)!==f).flatMap(c=>c.videos.map(v=>[feats(v.title),c.kind=='listed'?1:0]));for(let e=0;e<12;e++){tr.sort((a,z)=>h(a[0].join()+e)-h(z[0].join()+e));for(const[x,y]of tr){let s=b;for(const i of x)s+=w[i];const g=(1/(1+Math.exp(-s))-y)*.05;b-=g;for(const i of x)w[i]-=g+1e-5*w[i]}}
for(const c of ch.filter(c=>fold(c)===f))for(const v of c.videos)if(v.level==0){let s=b;for(const i of feats(v.title))s+=w[i];scores.push([s,c.kind])}}
const o=scores.filter(x=>x[1]=='ordinary').map(x=>x[0]).sort((a,b)=>b-a),l=scores.filter(x=>x[1]=='listed').map(x=>x[0]);
console.log('L5: title detector, held-out channels');for(const fp of[.01,.02,.05,.1]){const t=o[Math.floor(o.length*fp)];console.log(' wrong hides',pct(fp,1),'caught',pct(l.filter(x=>x>t).length,l.length))}
