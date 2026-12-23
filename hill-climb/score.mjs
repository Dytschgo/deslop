import fs from 'fs'; const J=f=>JSON.parse(fs.readFileSync(new URL(f,import.meta.url))); const m=J('model.json'),c=J('candidates.json');
const D=m.dimensions; for(const[n,w]of Object.entries(m.profiles)){if(Object.values(w).reduce((a,b)=>a+b)!==100)throw n;
const s=f=>Object.keys(D).reduce((a,k)=>a+w[k]*f(D[k])/100,0);
const g=c.filter(x=>x.gain).map(x=>{const r=[0,1].map(i=>Object.entries(x.gain).reduce((a,[k,v])=>a+w[k]*v[i]/100,0));return[x.id,r[0],r[1]]}).sort((a,b)=>b[1]+b[2]-a[1]-a[2]);
console.log(n,'score',s(d=>d.score).toFixed(1),`(${s(d=>d.range[0]).toFixed(1)} to ${s(d=>d.range[1]).toFixed(1)})`,g.map(x=>`${x[0]} +${x[1].toFixed(1)}..${x[2].toFixed(1)}`).join('  '))}
