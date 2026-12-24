// Pure classifier; station/radar adapters and UI integration are separate.
export function winterVerification({stationReports = [], radar = {}, temperatureF, humidity, snowForecast = false, now = Date.now()} = {}) {
  const fresh = stationReports.filter(s => Number.isFinite(Date.parse(s.observedAt)) && now - Date.parse(s.observedAt) >= 0 && now - Date.parse(s.observedAt) <= 60 * 60000);
  const snow = fresh.find(s => /(?:^|\s)[+-]?(?:SH|BL|DR)?SN(?:\s|$)/i.test(s.weather || ""));
  if (snow) return {status: "reported-nearby", message: "Snow reported nearby", station: snow.station, observedAt: snow.observedAt};
  // Radar flags must be derived from multiple actual frames, not forecast data.
  if (Number.isFinite(temperatureF) && temperatureF <= 36 && Number.isFinite(humidity) && humidity >= 70 && radar.persistent === true && radar.moving === true && snowForecast === true) {
    return {status: "possible", message: "Possible light snow nearby"};
  }
  return {status: "unverified", message: null};
}
