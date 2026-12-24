import { winterVerification } from "./winter-verification.js";
const banner = document.getElementById("winter-verification");
let busy = false;
async function refresh() {
  if (!banner || busy) return;
  busy = true;
  try {
    const reports = await Promise.allSettled(["KMLI","KDVN"].map(async station => {
      const response = await fetch("https://api.weather.gov/stations/" + station + "/observations/latest", {cache:"no-store",signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw new Error("Station unavailable");
      const p = (await response.json()).properties;
      return {station, observedAt:p.timestamp, weather:(p.rawMessage || "").split(/\sRMK\s/)[0]};
    }));
    const stationReports = reports.filter(r=>r.status==="fulfilled").map(r=>r.value);
    const result = winterVerification({stationReports});
    const fresh = stationReports.filter(s=>Date.now()-Date.parse(s.observedAt)>=0 && Date.now()-Date.parse(s.observedAt)<=3600000);
    banner.textContent = result.status==="reported-nearby" ? result.message + " (" + result.station + ", " + new Date(result.observedAt).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",timeZone:"America/Chicago"}) + " CT). Local conditions may differ." : fresh.length ? "No snow reported by available recent airport observations; local flurries remain possible." : "Recent airport observations unavailable.";
  } catch {
    banner.textContent = "Airport observations unavailable.";
  } finally { busy = false; }
}
refresh();
setInterval(refresh, 300000);
