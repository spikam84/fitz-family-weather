import test from "node:test";
import assert from "node:assert/strict";
import {winterVerification,classifyStation,getModelEvidence,roadRisk} from "../js/winter-verification.js";
import {parseFrameTimes,chooseFrames,analyzePixels,trackEcho} from "../js/winter-radar.js";
const now=Date.parse("2026-12-24T03:30:00Z"), M=60000;
const report=(weather,age=10)=>({station:"KMLI",weather,observedAt:new Date(now-age*M).toISOString()});
const possible={modelFresh:true,temperatureF:25,humidity:90,snowForecast:false,radar:{frames:4,latestTime:now-2*M,persistent:true,moving:true,nearby:true},now};
test("fresh direct station snow, mixed snow and ice; stale reports never confirm",()=>{
  assert.equal(winterVerification({stationReports:[report("KMLI 240320Z 00000KT 2SM -SN OVC012")],now}).status,"reported-nearby");
  assert.equal(classifyStation(report("-RASN")).snow,true);
  assert.equal(classifyStation(report("-FZRA")).ice,true);
  assert.equal(classifyStation(report("BLSN")).snow,false);
  assert.equal(classifyStation(report("VCSH RMK SN")).snow,false);
  assert.equal(classifyStation({...report(""),description:"Light Snow"}).snow,true);
  assert.equal(winterVerification({stationReports:[report("-SN",90)],now}).status,"unavailable");
});
test("possible only with fresh model and actual motion; local model remains estimate",()=>{
  assert.equal(winterVerification(possible).status,"possible");
  for(const radar of [{...possible.radar,moving:false},{...possible.radar,latestTime:now-30*M},{...possible.radar,frames:3},{...possible.radar,nearby:false}])
    assert.notEqual(winterVerification({...possible,radar}).status,"possible");
  assert.notEqual(winterVerification({...possible,modelFresh:false}).status,"possible");
  assert.notEqual(winterVerification({...possible,temperatureF:40}).status,"possible");
  assert.notEqual(winterVerification({...possible,humidity:50}).status,"possible");
  assert.equal(winterVerification({...possible,modelSnow:true}).status,"model-snow");
});
test("Chicago local timestamp and one-hour forecast window independent of device zone",()=>{
  const data={current:{time:"2026-12-23T21:30",weather_code:3,temperature_2m:25,relative_humidity_2m:92},hourly:{time:["2026-12-23T19:00","2026-12-23T22:00","2026-12-23T23:00"],weather_code:[61,71,0],precipitation:[.1,0,0]}};
  const model=getModelEvidence(data,new Date(now).toISOString(),now);
  assert.equal(model.modelFresh,true);
  assert.equal(model.modelSnow,false);
  assert.equal(model.snowForecast,true);
  assert.equal(model.modelWet,true);
  assert.equal(getModelEvidence(data,new Date(now-60*M).toISOString(),now).modelFresh,false);
});
test("four distinct recent advertised scans; stale, gapped or undersampled timestamps rejected",()=>{
  const t=parseFrameTimes("2026-12-24T02:55:00Z/2026-12-24T03:30:00Z/PT5M",now);
  assert.equal(chooseFrames(t,now).length,4);
  assert.equal(chooseFrames(t.slice(0,3),now).length,0);
  assert.deepEqual(chooseFrames([now-15*M,now-5*M,now],now),[]);
  assert.deepEqual(parseFrameTimes("bad timestamp",now),[]);
});
function scan(x,noise=false){
  const n=256,p=new Uint8ClampedArray(n*n*4);
  const mark=(x,y)=>p.set([0,125,205,255],(y*n+x)*4);
  for(let y=121;y<135;y++)for(let j=x;j<x+15;j++)mark(j,y);
  if(noise)for(let i=0;i<30;i++)mark(i*7,30+(i%3)*30);
  return analyzePixels(p);
}
test("moving image patches tracked across 4 frames; stationary, noisy and stale echoes rejected",()=>{
  const build=positions=>positions.map((x,i)=>({time:now-(3-i)*5*M,regions:scan(x,true)}));
  const moving=trackEcho(build([96,104,112,120]),now);
  assert.equal(moving.moving,true);assert.equal(moving.frames,4);assert.equal(moving.nearby,true);
  assert.equal(trackEcho(build([120,120,120,120]),now).moving,false);
  assert.equal(trackEcho(build([120,122,118,120]),now).moving,false);
  assert.equal(trackEcho(build([96,104,112,120]).slice(1),now).moving,false);
  assert.equal(trackEcho(build([96,104,112,120]),now+21*M).moving,false);
  const p=new Uint8ClampedArray(256*256*4);
  for(let i=0;i<100;i+=5)p.set([0,125,205,255],(i*256+i)*4);
  assert.equal(analyzePixels(p).length,0);
});
test("road risk is conditional on moisture and temperature, including reports of freezing rain",()=>{
  assert.equal(roadRisk({model:{modelFresh:true,temperatureF:31,modelWet:true},now}).status,"risk");
  assert.equal(roadRisk({model:{modelFresh:true,temperatureF:31,modelWet:false},now}).status,"unverified");
  assert.equal(roadRisk({model:{modelFresh:false},now}).status,"unavailable");
  assert.equal(roadRisk({stationReports:[report("-FZRA")],now}).status,"risk");
  assert.equal(roadRisk({model:{modelFresh:true,temperatureF:48,modelWet:true},now}).status,"unverified");
});
