// ============================================
// Fitz Family Weather HQ
// Shared Weather Engine
// ============================================

// ----------------------------
// Location
// ----------------------------
const WEATHER_LAT = 41.5245;
const WEATHER_LON = -90.5157;

// ----------------------------
// Weather Lookup Tables
// ----------------------------
const WEATHER_CODES = {
  0: "Clear",
  1: "Mostly Clear",
  2: "Partly Cloudy",
  3: "Cloudy",
  45: "Fog",
  48: "Freezing Fog",
  51: "Light Drizzle",
  53: "Drizzle",
  55: "Heavy Drizzle",
  56: "Light Freezing Drizzle",
  57: "Heavy Freezing Drizzle",
  61: "Light Rain",
  63: "Rain",
  65: "Heavy Rain",
  66: "Light Freezing Rain",
  67: "Heavy Freezing Rain",
  71: "Light Snow",
  73: "Snow",
  75: "Heavy Snow",
  77: "Snow Grains",
  80: "Rain Showers",
  81: "Rain Showers",
  82: "Heavy Showers",
  85: "Light Snow Showers",
  86: "Heavy Snow Showers",
  95: "Thunderstorms",
  97: "Heavy Thunderstorms",
  96: "Thunderstorms",
  99: "Severe Storms"
};

const WEATHER_ICONS = {
  0: "☀️",
  1: "🌤️",
  2: "⛅",
  3: "☁️",
  45: "🌫️",
  48: "🌫️",
  51: "🌦️",
  53: "🌦️",
  55: "🌧️",
  56: "🧊",
  57: "🧊",
  61: "🌧️",
  63: "🌧️",
  65: "🌧️",
  66: "🧊",
  67: "🧊",
  71: "🌨️",
  73: "🌨️",
  75: "❄️",
  77: "❄️",
  80: "🌦️",
  81: "🌧️",
  82: "⛈️",
  85: "🌨️",
  86: "❄️",
  95: "⛈️",
  97: "⛈️",
  96: "⛈️",
  99: "⛈️"
};
// ----------------------------
// Fetch Weather Data
// ----------------------------
async function fetchWeatherData() {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER_LAT}&longitude=${WEATHER_LON}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,visibility,precipitation,rain,showers,snowfall` +
    `&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,visibility,precipitation_probability,cloud_cover,uv_index,precipitation,rain,showers,snowfall,snow_depth` +
`&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,snowfall_sum,rain_sum,showers_sum,precipitation_sum` +    `&precipitation_unit=inch&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FChicago`;

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Weather request failed: ${response.status}`);
    }

    const data = await response.json();

    // Save successful weather data for offline fallback
    localStorage.setItem("cachedWeather", JSON.stringify(data));
    localStorage.setItem("cachedWeatherTime", new Date().toISOString());
    if (typeof window !== "undefined") window.dispatchEvent(new Event("fitz-weather-updated"));

    return {
      data: data,
      source: "live",
      updatedAt: new Date()
    };

  } catch (error) {
    console.error("Weather failed to load:", error);

    const cached = localStorage.getItem("cachedWeather");
    const cachedTime = localStorage.getItem("cachedWeatherTime");

    if (cached) {
      return {
        data: JSON.parse(cached),
        source: "cache",
        updatedAt: cachedTime ? new Date(cachedTime) : null
      };
    }

    return {
      data: null,
      source: "unavailable",
      updatedAt: null
    };
  }
}
// ----------------------------
// Normalize Weather Data
// ----------------------------
function normalizeWeatherData(data) {
  if (!data || !data.current) {
    return null;
  }

  const current = data.current;
  const code = current.weather_code;

  return {
    current: {
      temperature: current.temperature_2m,
      feelsLike: current.apparent_temperature,
      humidity: current.relative_humidity_2m,
      windSpeed: current.wind_speed_10m,
      windGusts: current.wind_gusts_10m,
      windDirection: current.wind_direction_10m,
      visibility: current.visibility,
      weatherCode: code,
      condition: WEATHER_CODES[code] || "Unknown",
      icon: WEATHER_ICONS[code] || "🌤️"
    },

    hourly: data.hourly || null,
    daily: data.daily || null
  };
}
// ----------------------------
// Shared Weather Getter
// ----------------------------
async function getWeather() {
  const result = await fetchWeatherData();

  if (!result.data) {
    return {
      weather: null,
      source: result.source,
      updatedAt: result.updatedAt
    };
  }

  return {
    weather: normalizeWeatherData(result.data),
    raw: result.data,
    source: result.source,
    updatedAt: result.updatedAt
  };
}
// Shared precipitation classification. Probability is for all precipitation.
const FITZ_SNOW_CODES = [71, 73, 75, 77, 85, 86];
const FITZ_ICE_CODES = [56, 57, 66, 67];
const FITZ_RAIN_CODES = [51, 53, 55, 61, 63, 65, 80, 81, 82];
const FITZ_STORM_CODES = [95, 96, 97, 99];
function precipitationType(codes = [], snow = null, liquid = null) {
  const list = codes.filter(Number.isFinite);
  const hasSnow = list.some(c => FITZ_SNOW_CODES.includes(c)) || snow > 0;
  const hasRain = list.some(c => FITZ_RAIN_CODES.includes(c)) || liquid > 0;
  const ice = list.some(c => FITZ_ICE_CODES.includes(c));
  if (list.some(c => FITZ_STORM_CODES.includes(c))) return "Thunderstorms";
  if (ice && (hasSnow || hasRain)) return "Mixed winter precipitation";
  if (ice) return "Freezing precipitation";
  if (hasSnow && hasRain) return "Rain and snow";
  if (hasSnow) return "Snow";
  if (hasRain) return "Rain";
  return "Precipitation";
}
function inches(value, unit) {
  if (!Number.isFinite(value) || value < 0) return null;
  switch (unit) {
    case "inch": case "in": return value;
    case "cm": return value / 2.54;
    case "mm": return value / 25.4;
    case "m": return value / 0.0254;
    default: return null;
  }
}
function amountInches(data, period, field, index) {
  return inches(data[period]?.[field]?.[index], data[period + "_units"]?.[field]);
}
function sumInches(data, field, items) {
  if (!items.length) return null;
  const values = items.map(item => amountInches(data, "hourly", field, item.index));
  return values.every(Number.isFinite) ? values.reduce((a,b) => a+b,0) : null;
}
function formatInches(value) {
  return !Number.isFinite(value) ? "Unavailable" : value > 0 && value < .1 ? "Trace (<0.1 in)" : value.toFixed(1) + " in";
}
function upcomingHours(data, now = new Date(), hours = 24) {
  return (data.hourly?.time || []).map((time,index) => ({time:new Date(time),index}))
    .filter(item => item.time > now && item.time <= new Date(now.getTime()+hours*3600000));
}
function winterContext(data, items = [], includeCurrent = true) {
  const h = data.hourly || {};
  const c = data.current || {};
  const codes = [...(includeCurrent ? [c.weather_code] : []), ...items.map(i => h.weather_code?.[i.index])];
  const temperatures = [...(includeCurrent ? [c.temperature_2m] : []), ...items.map(i => h.temperature_2m?.[i.index])].filter(Number.isFinite);
  const feels = [...(includeCurrent ? [c.apparent_temperature] : []), ...items.map(i => h.apparent_temperature?.[i.index])].filter(Number.isFinite);
  const snowfall = sumInches(data,"snowfall",items);
  const depthValues = items.map(i => amountInches(data,"hourly","snow_depth",i.index)).filter(Number.isFinite);
  const snowDepth = depthValues.length ? Math.max(...depthValues) : null;
  const coldest = temperatures.length ? Math.min(...temperatures) : null;
  const coldestFeels = feels.length ? Math.min(...feels) : null;
  const snow = codes.some(c => FITZ_SNOW_CODES.includes(c)) || snowfall > 0;
  const ice = codes.some(c => FITZ_ICE_CODES.includes(c));
  const wet = codes.some(c => FITZ_RAIN_CODES.includes(c));
  const possibleRefreeze = (wet || snow || snowDepth > 0) && coldest !== null && coldest <= 32;
  return {snow,ice,snowfall,snowDepth,coldest,coldestFeels,possibleRefreeze,forecastCodes:codes};
}
function winterHazards(weather) {
  const codes = weather.forecastCodes || [weather.code];
  return {
    ice: weather.ice || codes.some(c => FITZ_ICE_CODES.includes(c)),
    snow: weather.snow || codes.some(c => FITZ_SNOW_CODES.includes(c)),
    ground: weather.snowDepth > 0,
    refreeze: !!weather.possibleRefreeze,
    cold: weather.coldestFeels ?? weather.feelsLike ?? null
  };
}
function precipitationLabel(codes, chance, snow = null, liquid = null) {
  const type = precipitationType(codes,snow,liquid);
  return (type === "Precipitation" ? "" : type + " · ") + "Precip: " + (Number.isFinite(chance) ? Math.round(chance)+"%" : "Unavailable");
}
