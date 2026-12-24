// Conservative, independently testable evidence classifier. A radar return is
// not a surface observation; a report at an airport is not a report at home.
export const SNOW_CODES = [71,73,75,77,85,86];
const ICE_CODES = [56,57,66,67];
const WET_CODES = [51,53,55,56,57,61,63,65,66,67,...SNOW_CODES,80,81,82,95,96,97,99];
const MIN = 60000;
export const STATION_MAX_AGE = 75 * MIN;
export const RADAR_MAX_AGE = 20 * MIN;
export const MODEL_MAX_AGE = 30 * MIN;

export function classifyStation(report) {
  // Only weather-group tokens before RMK; never parse runway or remarks as snow.
  const tokens = String(report.weather || "").split(/\sRMK(?:\s|$)/)[0].trim().split(/\s+/);
  const groups = tokens.filter(t => /^(?:[+-])?(?:VC)?(?:MI|PR|BC|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS){1,3}$/.test(t));
  const falling = groups.filter(t => !/^(?:[+-])?(?:VC|BL|DR)/.test(t));
  const description = String(report.description || "");
  const snow = falling.some(t => /SN|SG/.test(t)) || (!report.weather && /\b(snow|snow grains|flurries)\b/i.test(description) && !/blowing|drifting|in vicinity/i.test(description));
  const ice = falling.some(t => /FZ(?:RA|DZ)|PL/.test(t)) || (!report.weather && /freezing (rain|drizzle)|ice pellets|sleet/i.test(description));
  const wet = snow || ice || falling.some(t => /RA|DZ/.test(t)) || (!report.weather && /rain|drizzle/i.test(description));
  return {...report, snow, ice, wet, hasWeatherData: Boolean(report.weather || report.description)};
}
export function recentStations(reports, now) {
  return reports.map(classifyStation).filter(s => {
    const age = now - Date.parse(s.observedAt);
    return Number.isFinite(age) && age >= -2*MIN && age <= STATION_MAX_AGE && s.hasWeatherData;
  }).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt));
}
export function winterVerification({stationReports=[], radar={}, temperatureF, humidity, snowForecast=false, modelSnow=false, modelFresh=false, now=Date.now()}={}) {
  const fresh = recentStations(stationReports, now);
  const ice = fresh.find(s=>s.ice);
  const snow = fresh.find(s=>s.snow);
  if (ice) return {status:"reported-nearby", message:snow ? "Wintry precipitation reported nearby" : "Freezing precipitation or ice pellets reported nearby", station:ice.station, observedAt:ice.observedAt};
  if (snow) return {status:"reported-nearby",message:"Snow reported nearby",station:snow.station,observedAt:snow.observedAt};
  if (modelFresh && modelSnow) return {status:"model-snow",message:"Snow indicated by weather model"};
  const radarAge = now - radar.latestTime;
  const validRadar = radarAge >= -MIN && radarAge <= RADAR_MAX_AGE && radar.frames >= 4 && radar.persistent && radar.moving && radar.nearby;
  const plausibleSnow = modelFresh && Number.isFinite(temperatureF) && Number.isFinite(humidity) &&
    temperatureF <= 36 && humidity >= 70 && (snowForecast || (temperatureF <= 32 && humidity >= 85));
  if (validRadar && plausibleSnow) return {status:"possible",message:"Possible light snow nearby"};
  if (fresh.length) return {status:"unverified",message:"No snow reported by recent airport observations"};
  return {status:"unavailable",message:"Recent airport observations unavailable"};
}

// Open-Meteo local ISO strings are in Chicago time, even on a phone traveling
// elsewhere. Compare wall-clock values in that zone rather than device time.
function chicagoClock(now) {
  const parts = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(now));
  const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
}
function modelClock(time, now) {
  if (typeof time !== "string") return NaN;
  if (/Z$|[+-]\d\d:\d\d$/.test(time)) return Date.parse(time);
  return Date.parse(time+"Z") - (chicagoClock(now)-now);
}
export function getModelEvidence(data, updatedAt, now=Date.now()) {
  const age = now - Date.parse(updatedAt);
  const c = data?.current || {}, h = data?.hourly || {};
  const currentAge = now - modelClock(c.time, now);
  const modelFresh = Number.isFinite(age) && age >= -MIN && age <= MODEL_MAX_AGE &&
    Number.isFinite(currentAge) && currentAge >= -15*MIN && currentAge <= 45*MIN;
  if (!modelFresh) return {modelFresh:false};
  const hourly = (h.time || []).map((t,i)=>({t:modelClock(t,now),i}));
  const next = hourly.filter(x=>x.t>now && x.t<=now+60*MIN);
  const recent = hourly.filter(x=>x.t<=now && x.t>=now-6*60*MIN);
  const modelSnow = SNOW_CODES.includes(c.weather_code) || c.snowfall>0;
  const snowForecast = next.some(({i})=>SNOW_CODES.includes(h.weather_code?.[i]) || h.snowfall?.[i]>0);
  const freezingPrecip = ICE_CODES.includes(c.weather_code) || next.some(({i})=>ICE_CODES.includes(h.weather_code?.[i]));
  const modelWet = WET_CODES.includes(c.weather_code) || c.precipitation>0 || c.snowfall>0 ||
    recent.some(({i})=>h.precipitation?.[i]>0 || h.snowfall?.[i]>0 || WET_CODES.includes(h.weather_code?.[i]) || h.snow_depth?.[i]>0);
  const nearFreezingSoon = next.some(({i})=>Number.isFinite(h.temperature_2m?.[i]) && h.temperature_2m[i]<=32);
  return {modelFresh,temperatureF:c.temperature_2m,humidity:c.relative_humidity_2m,
    modelSnow,snowForecast,freezingPrecip,modelWet,nearFreezingSoon};
}
export function roadRisk({stationReports=[], model={}, verification={}, now=Date.now()}={}) {
  const fresh = recentStations(stationReports,now);
  if (fresh.some(s=>s.ice) || (model.modelFresh && model.freezingPrecip))
    return {status:"risk",message:"Possible icing from freezing precipitation",detail:"Nearby report or model forecast; road conditions are not measured."};
  if (!model.modelFresh || !Number.isFinite(model.temperatureF))
    return {status:"unavailable",message:"Road icing estimate unavailable",detail:"Current temperature data is missing or stale."};
  const moisture = model.modelWet || fresh.some(s=>s.wet) || verification.status==="possible";
  if ((model.temperatureF<=35 || model.nearFreezingSoon) && moisture)
    return {status:"risk",message:"Possible slick spots or bridge icing",detail:"Near-freezing air and current/recent moisture or snow. Pavement temperature is not measured."};
  return {status:"unverified",message:"No elevated icing signal in available data",detail:"Not a road-condition report; isolated ice can still occur."};
}
