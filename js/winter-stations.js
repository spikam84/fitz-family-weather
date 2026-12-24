import {winterVerification,recentStations,getModelEvidence,roadRisk,STATION_MAX_AGE} from "./winter-verification.js";
import {checkWinterRadar} from "./winter-radar.js";
const card=document.getElementById("winter-precipitation-card");
const banner=document.getElementById("winter-verification");
const details=document.getElementById("winter-evidence");
const road=document.getElementById("winter-road-status");
const roadDetails=document.getElementById("winter-road-detail");
const names={KMLI:"Moline",KDVN:"Davenport"};
const clock=t=>new Date(t).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",timeZone:"America/Chicago"})+" CT";
let busy=false, pending=false, radarCache=null, radarCheckedAt=0;
let latestStations=[], model={}, radar={};
async function stationReport(station){
  const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),10000);
  try{
    const r=await fetch("https://api.weather.gov/stations/"+station+"/observations/latest",{signal:controller.signal,headers:{Accept:"application/geo+json"}});
    if(!r.ok)throw Error("Station HTTP "+r.status);
    const p=(await r.json()).properties;
    if(!p)throw Error("Station response missing");
    return {station,observedAt:p.timestamp,weather:(p.rawMessage||"").split(/\sRMK(?:\s|$)/)[0],description:p.textDescription||""};
  }finally{clearTimeout(timeout);}
}
function cachedModel(){
  try{return getModelEvidence(JSON.parse(localStorage.getItem("cachedWeather")||"null"),localStorage.getItem("cachedWeatherTime"));}
  catch{return {modelFresh:false};}
}
function writeLines(lines){
  details.replaceChildren(...lines.map(line=>{const p=document.createElement("p");p.textContent=line;return p;}));
}
function render(){
  if(!card)return;
  const now=Date.now();
  const verification=winterVerification({stationReports:latestStations,radar,...model,now});
  card.dataset.status=verification.status;
  const currentNote=document.getElementById("winter-current-note");
  if(currentNote){
    const show=verification.status==="reported-nearby"||verification.status==="possible";
    currentNote.hidden=!show;
    currentNote.textContent=show?(verification.status==="reported-nearby"?"❄️ "+verification.message:"❄️ Possible light snow nearby"):"";
  }
  banner.textContent=verification.message+(verification.station?" — "+names[verification.station]+", "+clock(verification.observedAt):"");
  const note=document.getElementById("winter-verification-note");
  note.textContent=verification.status==="reported-nearby"?"Airport observation; conditions at home may differ.":
    verification.status==="possible"?"Moving radar echoes and cold, humid conditions suggest snow. Not confirmed at ground level.":
    verification.status==="model-snow"?"Open-Meteo currently estimates snowfall; this is not an on-site observation.":
    "Local flurries can still occur even when stations or radar miss them.";
  const fresh=recentStations(latestStations,now);
  const lines=Object.entries(names).map(([station,name])=>{
    const s=fresh.find(x=>x.station===station);
    const old=latestStations.find(x=>x.station===station);
    return name+": "+(s?(s.description||s.weather)+" · "+clock(s.observedAt):
      old && now-Date.parse(old.observedAt)>STATION_MAX_AGE?"Observation stale · "+clock(old.observedAt):"Unavailable");
  });
  lines.push(model.modelFresh?"Model: "+(Number.isFinite(model.temperatureF)?Math.round(model.temperatureF)+"°F":"temperature unavailable")+" · "+(Number.isFinite(model.humidity)?Math.round(model.humidity)+"% humidity":"humidity unavailable")+" · "+(model.snowForecast?"snow indicated next hour":"no snow indicated next hour"):"Model: current data unavailable or stale");
  lines.push(radar.reason?"Radar: "+radar.reason:radar.frames===4?"Radar: 4 scans through "+clock(radar.latestTime)+" · "+(radar.moving?"moving coherent echo nearby":radar.persistent?"persistent echo; movement unverified":"no coherent moving echo nearby"):"Radar: checking");
  lines.push("Checked "+clock(now));
  writeLines(lines);
  const risk=roadRisk({stationReports:latestStations,model,verification,now});
  const roadCard=document.getElementById("winter-road-card");
  roadCard.dataset.status=risk.status;
  road.textContent=risk.message;roadDetails.textContent=risk.detail;
}
async function refresh(){
  if(!card)return;
  if(busy){pending=true;return;}
  busy=true;
  const now=Date.now();
  // Keep existing weather visible while a new verification request runs.
  const stationPromise=Promise.allSettled(Object.keys(names).map(stationReport));
  try{
    model=cachedModel();
    const needsRadar=model.modelFresh&&Number.isFinite(model.temperatureF)&&model.temperatureF<=38;
    const radarPromise=needsRadar?(radarCache&&now-radarCheckedAt<4*60000?Promise.resolve(radarCache):checkWinterRadar(now).then(value=>{radarCache=value;radarCheckedAt=Date.now();return value;})):
      Promise.resolve({frames:0,reason:model.modelFresh?"Winter echo check not needed at current temperature":"Waiting for current weather model"});
    // Show current airport evidence as soon as possible rather than waiting
    // for all radar images to decode.
    const settled=await stationPromise;
    latestStations=settled.filter(r=>r.status==="fulfilled").map(r=>r.value);
    model=cachedModel();
    radar={frames:0,reason:needsRadar?"Checking four recent scans":"Waiting for fresh cold-weather context"};
    render();
    radar=await radarPromise;
    model=cachedModel();
    render();
  }catch(error){
    console.warn("Winter verification failed",error);
    radar={frames:0,reason:"Verification unavailable"};
    model=cachedModel();render();
  }finally{
    busy=false;
    if(pending){pending=false;refresh();}
  }
}
if(card){
  // Weather engine publishes completion on load, manual refresh and retry.
  window.addEventListener("fitz-weather-updated",()=>{
    model=cachedModel();
    if(!busy)refresh();
    else pending=true;
  });
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
  setInterval(()=>{if(!document.hidden)refresh();},5*60000);
  document.getElementById("winter-check-now")?.addEventListener("click",refresh);
  refresh();
}
