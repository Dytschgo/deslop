// Data for the L3 and L5 experiments: 8 recent videos from each of ~120 listed and ~120 ordinary channels.
import fs from 'fs';
const src=fs.readFileSync('../../deslop/content.js','utf8');
const M=src.match(/const LIGHT = ([\s\S]*?);\n/)[1].split('+').map(x=>x.trim().slice(1,-1)).join('');
const ids=fs.readFileSync('../raw/aislist-ids-snapshot.txt','utf8').split(/\r?\n/).filter(l=>l.startsWith('UC'));const set=new Set(ids);
const ctx={client:{clientName:'WEB',clientVersion:'2.20261222.00.00',hl:'en'}};
const post=async(p,b,h={})=>{for(let i=0;i<3;i++){try{const r=await fetch('https://www.youtube.com/youtubei/v1/'+p+'?prettyPrint=false',{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify({...b,context:ctx})});if(r.ok)return await r.json()}catch{}await new Promise(r=>setTimeout(r,2000))}return{}};
const all=(o,k,r=[])=>{if(o&&typeof o=='object')for(const x in o)x==k?r.push(o[x]):all(o[x],k,r);return r};
const pool=async(l,f,n=6)=>{const o=[];let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<l.length){const k=i++;o[k]=await f(l[k])}}));return o};
const Q=['news','cooking','python','minecraft','history documentary','space','guitar','football','piano sleep music','car repair','travel vlog','bible stories','kids cartoon','finance tips','woodworking','makeup','fitness workout','chess','movie review','true crime','gardening','language learning','physics lecture','podcast interview','diy electronics','drone footage','cat videos','stand up comedy','horror stories','motivation'];
const ordinary=new Map();for(const q of Q){const j=await post('search',{query:q});for(const v of all(j,'videoRenderer')){const c=all(v.ownerText,'browseId')[0];if(c&&!set.has(c)&&![...ordinary.values()].filter(x=>x===q)[5])ordinary.set(c,q)}}
const step=Math.floor(ids.length/140);const listed=Array.from({length:140},(_,i)=>ids[i*step+3]);
const channel=kind=>async c=>{const j=await post('browse',{browseId:c,params:'EgZ2aWRlb3PyBgQKAjoA'});const v=all(j,'lockupViewModel').slice(0,8).map(x=>({id:x.contentId,title:all(x.metadata,'title')[0]?.content}));return{kind,c,videos:v}};
const ch=[...await pool(listed,channel('listed')),...await pool([...ordinary.keys()].slice(0,140),channel('ordinary'))].filter(x=>x.videos.length>=4);
const flat=ch.flatMap(c=>c.videos);const ai=/made with ai|altered or synthetic/i;
await pool(flat,async v=>{const j=await post('next',{videoId:v.id},{'X-Goog-FieldMask':M});v.level=!j.contents?null:ai.test(JSON.stringify(all(j,'badges')))?2:ai.test(JSON.stringify(all(j,'bodyHeader')))?1:0},8);
fs.writeFileSync('../raw/channels.json',JSON.stringify(ch));console.log('channels',ch.filter(x=>x.kind=='listed').length,'listed',ch.filter(x=>x.kind=='ordinary').length,'ordinary; videos',flat.length,'failed',flat.filter(v=>v.level==null).length);
