// B-ACC: what Deslop's rules would hide in ordinary searches, and how often known slop carries YouTube's label.
import fs from 'fs';
const ids=new Set(fs.readFileSync('../raw/aislist-ids-snapshot.txt','utf8').split(/\r?\n/).filter(l=>l.startsWith('UC')));
const M='contents.twoColumnWatchNextResults.results.results.contents(videoPrimaryInfoRenderer.badges,videoSecondaryInfoRenderer.owner.videoOwnerRenderer(title,navigationEndpoint)),engagementPanels.engagementPanelSectionListRenderer.content.structuredDescriptionContentRenderer.items.howThisWasMadeSectionViewModel.bodyHeader';
const ctx={client:{clientName:'WEB',clientVersion:'2.20261222.00.00',hl:'en'}};
const post=async(p,b,h={})=>{for(let i=0;i<3;i++){try{const r=await fetch('https://www.youtube.com/youtubei/v1/'+p+'?prettyPrint=false',{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify({...b,context:ctx})});if(r.ok)return await r.json()}catch{}await new Promise(r=>setTimeout(r,1500))}return{}};
const all=(o,k,r=[])=>{if(o&&typeof o=='object')for(const x in o)x==k?r.push(o[x]):all(o[x],k,r);return r};
const look=async id=>{const j=await post('next',{videoId:id},{'X-Goog-FieldMask':M});const ai=/made with ai|altered or synthetic/i;const badge=ai.test(JSON.stringify(all(j,'badges')));const desc=ai.test(JSON.stringify(all(j,'bodyHeader')));return{level:badge?2:desc?1:0,cid:all(j,'browseId')[0],ok:!!j.contents}};
const pool=async(l,f,n=6)=>{const o=[];let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<l.length){const k=i++;o[k]=await f(l[k])}}));return o};
const Q=['world news today','easy pasta recipe','python tutorial for beginners','minecraft survival','ancient rome documentary','how black holes work','guitar lesson','football highlights','history of world war 2','relaxing music sleep','claude ai review','car repair brake pads'];
const rows=[];for(const q of Q){const j=await post('search',{query:q});const v=all(j,'videoRenderer').slice(0,18).map(x=>({q,id:x.videoId,title:x.title?.runs?.map(r=>r.text).join(''),ch:x.ownerText?.runs?.[0]?.text}));const r=await pool(v,async x=>({...x,...await look(x.id)}));rows.push(...r)}
for(const r of rows)r.why=ids.has(r.cid)?'list':r.level==2?'badge':r.level==1?'description':'';
const h=rows.filter(r=>r.why);console.log('ordinary searches: videos',rows.length,'failed lookups',rows.filter(r=>!r.ok).length,'hidden',h.length,JSON.stringify(h.reduce((a,r)=>(a[r.why]=(a[r.why]||0)+1,a),{})));
for(const r of h)console.log(' ',r.why.padEnd(11),r.q.slice(0,18).padEnd(18),'|',r.ch,'|',r.title);
const list=[...ids];const step=Math.floor(list.length/60);const sample=Array.from({length:60},(_,i)=>list[i*step+11]);
const k=(await pool(sample,async c=>{const j=await post('browse',{browseId:c,params:'EgZ2aWRlb3PyBgQKAjoA'});const v=all(j,'lockupViewModel')[0]?.contentId||all(j,'videoRenderer')[0]?.videoId;return v?{c,v,...await look(v)}:{c}},4));
const u=k.filter(x=>x.v&&x.ok);console.log('known slop channels with a video:',u.length,'badge',u.filter(x=>x.level==2).length,'description only',u.filter(x=>x.level==1).length,'no label',u.filter(x=>x.level==0).length);
fs.writeFileSync('../raw/accuracy.json',JSON.stringify({rows,known:k},null,1));
