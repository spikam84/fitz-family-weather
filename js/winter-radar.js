// KDVN super-resolution base reflectivity, same NOAA feed as Storm Center.
// Four real, timestamped frames are required for a moving-echo signal.
const SERVICE = "https://opengeo.ncep.noaa.gov/geoserver/kdvn/ows";
const LAYER = "kdvn_sr_bref";
const N = 256, RADIUS = 20, MIN = 60000;
const LAT=41.5245, LON=-90.5157;
const milesPerPixel = RADIUS*2/N;
const latDelta=RADIUS/69, lonDelta=RADIUS/(69*Math.cos(LAT*Math.PI/180));
export function parseFrameTimes(raw, now=Date.now()) {
  const set=new Set();
  for (const value of raw.trim().split(",")) {
    const [start,end,step]=value.trim().split("/");
    const first=Date.parse(start);
    if (!Number.isFinite(first)) continue;
    if (!end) {set.add(first);continue;}
    const last=Date.parse(end);
    const m=step?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
    const interval=m?(+ (m[1]||0)*3600 + +(m[2]||0)*60 + +(m[3]||0))*1000:0;
    if (!Number.isFinite(last)||interval<1000||last<first) continue;
    const latest=first+Math.floor((Math.min(last,now)-first)/interval)*interval;
    for(let t=latest;t>=Math.max(first,now-45*MIN)&&set.size<1000;t-=interval)set.add(t);
  }
  return [...set].filter(t=>t<=now+MIN&&t>=now-45*MIN).sort((a,b)=>a-b);
}
export function chooseFrames(times, now=Date.now()) {
  const latest=times.at(-1);
  if (!Number.isFinite(latest)||now-latest>20*MIN) return [];
  const chosen=[latest];
  // Avoid near-identical scans: use approximately five minutes of separation.
  for(let i=times.length-2;i>=0&&chosen.length<4;i--) {
    const gap=chosen.at(-1)-times[i];
    if(gap>=3*MIN&&gap<=12*MIN) chosen.push(times[i]);
    else if(gap>12*MIN) break;
  }
  return chosen.length===4 && latest-chosen.at(-1)<=35*MIN?chosen.reverse():[];
}
function colorIsEcho(r,g,b,a) {
  if(a<128) return false;
  // Palette heuristic (saturated green, warm reflectivity colors, and blue
  // winter candidate echoes). Gray and isolated specks are excluded.
  return (g>=80&&g>=r+25&&g>=b+15) ||
    (r>=100&&g>=65&&b<=60) ||
    (g>=65&&b>=100&&b>=r+35&&b>=g+10);
}
export function analyzePixels(data, size=N, radius=RADIUS) {
  if(data.length!==size*size*4) throw Error("Unexpected radar dimensions");
  const count=size*size, candidates=new Uint8Array(count), mask=new Uint8Array(count),seen=new Uint8Array(count), regions=[];
  for(let i=0;i<count;i++)candidates[i]=+colorIsEcho(...data.subarray(i*4,i*4+4));
  for(let y=1;y<size-1;y++)for(let x=1;x<size-1;x++){
    const i=y*size+x;
    if(!candidates[i])continue;
    let nearby=0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)nearby+=candidates[i+dy*size+dx];
    if(nearby>=5)mask[i]=1;
  }
  const scale=radius*2/size;
  for(let i=0;i<count;i++){
    if(!mask[i]||seen[i])continue;
    const q=[i];seen[i]=1;
    let sx=0,sy=0,nearest=Infinity;
    for(let k=0;k<q.length;k++){
      const j=q[k],x=j%size,y=Math.floor(j/size);
      const east=(x+.5-size/2)*scale,north=(size/2-y-.5)*scale;
      sx+=east;sy+=north;nearest=Math.min(nearest,Math.hypot(east,north));
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if(x+dx<0||x+dx>=size||y+dy<0||y+dy>=size)continue;
        const next=j+dy*size+dx;
        if(mask[next]&&!seen[next]){seen[next]=1;q.push(next);}
      }
    }
    // About 0.5 square mile at the default resolution, enough to reject specks.
    if(q.length*scale*scale>=.5)regions.push({x:sx/q.length,y:sy/q.length,area:q.length*scale*scale,nearest});
  }
  return regions;
}
export function trackEcho(frames, now=Date.now()) {
  const latestTime=frames.at(-1)?.time;
  const base={frames:frames.length,latestTime,persistent:false,moving:false,nearby:false};
  if(frames.length!==4 || now-latestTime>20*MIN || latestTime>now+MIN ||
    frames.some((f,i)=>i>0&&(f.time-frames[i-1].time<3*MIN||f.time-frames[i-1].time>12*MIN)))return base;
  for(const current of frames.at(-1).regions.filter(r=>r.nearest<=12).sort((a,b)=>a.nearest-b.nearest)){
    let prev=current;const vectors=[];
    for(let i=2;i>=0;i--){
      const minutes=(frames[i+1].time-frames[i].time)/MIN;
      const match=frames[i].regions.map(r=>({r,shift:Math.hypot(prev.x-r.x,prev.y-r.y),ratio:prev.area/r.area}))
        .filter(m=>m.shift<=80*minutes/60&&m.ratio>=.4&&m.ratio<=2.5)
        .sort((a,b)=>(a.shift+Math.abs(Math.log(a.ratio))*2)-(b.shift+Math.abs(Math.log(b.ratio))*2))[0];
      if(!match)break;
      const r=match.r;
      vectors.push({x:prev.x-r.x,y:prev.y-r.y,speed:match.shift*60/minutes});
      prev=r;
    }
    if(vectors.length!==3)continue;
    base.persistent=true;base.nearby=true;
    const span=Math.hypot(current.x-prev.x,current.y-prev.y);
    const journey=vectors.reduce((s,v)=>s+Math.hypot(v.x,v.y),0);
    // Reject stationary, jittering, inconsistent, or implausibly fast echoes.
    const moving=span>=1.5 && journey>0 && span/journey>=.8 &&
      vectors.every(v=>v.speed>=4&&v.speed<=80);
    if(moving)return {...base,moving:true,nearestMiles:current.nearest};
  }
  return base;
}
async function request(url, timeout=12000){
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),timeout);
  try{const response=await fetch(url,{signal:controller.signal,cache:"no-store"});
    if(!response.ok)throw Error("Radar HTTP "+response.status);
    return await (url.includes("GetCapabilities")?response.text():response.blob());
  }finally{clearTimeout(timer);}
}
function radarUrl(time){
  return SERVICE+"?"+new URLSearchParams({service:"WMS",version:"1.1.1",request:"GetMap",layers:LAYER,styles:"radar_reflectivity",srs:"EPSG:4326",bbox:[LON-lonDelta,LAT-latDelta,LON+lonDelta,LAT+latDelta].join(","),width:String(N),height:String(N),format:"image/png",transparent:"true",time:new Date(time).toISOString()});
}
async function getPixels(blob){
  if(!blob.type.startsWith("image/"))throw Error("Non-image radar response");
  const canvas=document.createElement("canvas");canvas.width=canvas.height=N;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx)throw Error("Canvas unavailable");
  // Safari-compatible decode, with fallback if createImageBitmap rejects.
  let bitmap;
  try{if(typeof createImageBitmap==="function")bitmap=await createImageBitmap(blob);}catch{}
  if(bitmap){ctx.drawImage(bitmap,0,0,N,N);bitmap.close();}
  else{
    const url=URL.createObjectURL(blob);
    try{
      const img=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=url;});
      ctx.drawImage(img,0,0,N,N);
    }finally{URL.revokeObjectURL(url);}
  }
  return ctx.getImageData(0,0,N,N).data;
}
export async function checkWinterRadar(now=Date.now()){
  try{
    const xml=await request(SERVICE+"?service=WMS&version=1.1.1&request=GetCapabilities");
    const doc=new DOMParser().parseFromString(xml,"application/xml");
    const layer=[...doc.getElementsByTagName("Layer")].find(l=>[...l.children].some(c=>c.localName==="Name"&&c.textContent.trim()===LAYER));
    const extent=layer&&[...layer.children].find(c=>["Dimension","Extent"].includes(c.localName)&&c.getAttribute("name")==="time"&&c.textContent.trim());
    const times=chooseFrames(parseFrameTimes(extent?.textContent||"",now),now);
    if(times.length!==4)return {frames:0,reason:"Four recent timestamped frames unavailable"};
    const results=await Promise.allSettled(times.map(async time=>{
      const pixels=await getPixels(await request(radarUrl(time)));
      return {time,regions:analyzePixels(pixels)};
    }));
    const frames=results.filter(r=>r.status==="fulfilled").map(r=>r.value);
    return {...trackEcho(frames,Date.now()),reason:frames.length===4?null:"Some radar images unavailable"};
  }catch{return {frames:0,reason:"Radar service unavailable"};}
}
