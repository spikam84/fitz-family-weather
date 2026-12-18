// ----------------------------
// Shared Star Display
// Converts every five-star rating to yellow filled stars and gray remaining stars.
// It also watches for live score updates made by the page scripts.
// ----------------------------
function styleStarRating(element) {
  if (
    !element ||
    element.nodeType !== Node.ELEMENT_NODE ||
    element.children.length > 0 ||
    element.querySelector?.(".filled-stars, .empty-stars")
  ) return;

  const match = element.textContent.trim().match(/^([★☆]{5})(.*)$/s);
  if (!match) return;

  const stars = match[1];
  const suffix = match[2];
  const filledCount = [...stars].filter(star => star === "★").length;

  element.textContent = "";
  element.classList.add("star-rating");
  element.setAttribute(
    "aria-label",
    `${filledCount} out of 5 stars${suffix.trim() ? ` ${suffix.trim()}` : ""}`
  );

  const filled = document.createElement("span");
  filled.className = "filled-stars";
  filled.textContent = "★".repeat(filledCount);

  const empty = document.createElement("span");
  empty.className = "empty-stars";
  empty.textContent = "★".repeat(5 - filledCount);

  element.append(filled, empty);

  if (suffix) {
    element.append(document.createTextNode(suffix));
  }
}

function styleAllStarRatings(root = document) {
  const elements = root.querySelectorAll?.("*") || [];
  elements.forEach(styleStarRating);
}

function startStarRatingObserver() {
  styleAllStarRatings();

  const observerOptions = {
    childList: true,
    subtree: true,
    characterData: true
  };

  const observer = new MutationObserver(mutations => {
    // Pause observation while star markup is changed so the formatter
    // cannot react to its own DOM updates and create an endless loop.
    observer.disconnect();

    const elementsToCheck = new Set();

    mutations.forEach(mutation => {
      const target =
        mutation.target.nodeType === Node.ELEMENT_NODE
          ? mutation.target
          : mutation.target.parentElement;

      if (target) elementsToCheck.add(target);

      mutation.addedNodes.forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          elementsToCheck.add(node);
        }
      });
    });

    elementsToCheck.forEach(element => {
      styleStarRating(element);

      if (!element.classList.contains("star-rating")) {
        styleAllStarRatings(element);
      }
    });

    observer.takeRecords();
    observer.observe(document.body, observerOptions);
  });

  observer.observe(document.body, observerOptions);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startStarRatingObserver);
} else {
  startStarRatingObserver();
}

function getRating(score) {
  if (score >= 90) {
    return { stars: "★★★★★", word: "Perfect", message: "Excellent outdoor day!" };
  }

  if (score >= 80) {
    return { stars: "★★★★☆", word: "Great", message: "Great day to be outside." };
  }

  if (score >= 65) {
    return { stars: "★★★☆☆", word: "Good", message: "Good, but check details." };
  }

  if (score >= 50) {
    return { stars: "★★☆☆☆", word: "Fair", message: "Okay with some caution." };
  }

  if (score >= 30) {
    return { stars: "★☆☆☆☆", word: "Poor", message: "Not ideal outside." };
  }

  return { stars: "☆☆☆☆☆", word: "Skip", message: "Better indoor plans today." };
}function getOutdoorReasons(weather) {
  const reasons = [];
  const rainChance = weather.rainChance ?? 0;
  const forecastCodes = weather.forecastCodes ?? [weather.code];
  const stormCodes = FITZ_STORM_CODES;
  const wetCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];

  if (weather.wind < 12) {
    reasons.push("✅ Comfortable wind");
  } else if (weather.wind < 20) {
    reasons.push("⚠️ Breezy during the next 6 hours");
  } else {
    reasons.push("⚠️ Wind may limit outdoor plans");
  }

  const winter = winterHazards(weather);
  if (winter.ice) reasons.push("⚠️ Freezing precipitation possible");
  else if (winter.snow) reasons.push("⚠️ Snow possible within 6 hours");
  else if (winter.ground || winter.refreeze) reasons.push("⚠️ Potential slick surfaces");
  else if (forecastCodes.some(code => stormCodes.includes(code))) {
    reasons.push("⚠️ Thunderstorms possible within 6 hours");
  } else if (
    forecastCodes.some(code => wetCodes.includes(code)) ||
    rainChance >= 50
  ) {
    reasons.push("⚠️ Precipitation possible within 6 hours");
  } else if (rainChance >= 30) {
    reasons.push(`⚠️ ${Math.round(rainChance)}% precipitation chance within 6 hours`);
  } else {
    reasons.push("✅ Dry for the next 6 hours");
  }

  if (weather.feelsLike >= 90) {
    reasons.push("⚠️ Feels-like temperature above 90°");
  } else if (weather.feelsLike <= 45) {
    reasons.push("⚠️ Chilly during the next 6 hours");
  } else {
    reasons.push("✅ Comfortable temperature");
  }

  return reasons;
}

// ----------------------------
// Outdoor Score
// Uses current conditions plus the least comfortable forecast values
// from the next 6 hours.
// ----------------------------
function calculateOutdoorScore(weather) {
  let score = 100;

  const rainChance = weather.rainChance ?? 0;
  const forecastCodes = weather.forecastCodes ?? [weather.code];
  const stormCodes = FITZ_STORM_CODES;
  const rainCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];
  const snowCodes = FITZ_SNOW_CODES;

  // Temperature comfort
  if (weather.feelsLike >= 100) score -= 35;
  else if (weather.feelsLike >= 95) score -= 28;
  else if (weather.feelsLike >= 90) score -= 18;
  else if (weather.feelsLike >= 85) score -= 10;
  else if (weather.feelsLike <= 20) score -= 35;
  else if (weather.feelsLike <= 32) score -= 20;
  else if (weather.feelsLike <= 45) score -= 10;

  // Humidity comfort
  if (weather.humidity >= 80) score -= 10;
  else if (weather.humidity >= 65) score -= 5;

  // Wind comfort
  if (weather.wind >= 30) score -= 28;
  else if (weather.wind >= 25) score -= 18;
  else if (weather.wind >= 18) score -= 10;
  else if (weather.wind >= 12) score -= 5;

  // Forecast hazards
  if (forecastCodes.some(code => stormCodes.includes(code))) {
    score -= 45;
  } else if (forecastCodes.some(code => rainCodes.includes(code))) {
    score -= 25;
  } else if (rainChance >= 70) {
    score -= 25;
  } else if (rainChance >= 50) {
    score -= 18;
  } else if (rainChance >= 30) {
    score -= 8;
  }

  if (forecastCodes.some(code => snowCodes.includes(code))) score -= 30;

  const winter = winterHazards(weather);
  if (winter.ice) score = Math.min(score, 20); if (winter.ground || winter.refreeze) score = Math.min(score, 55);
  return Math.max(0, Math.min(100, Math.round(score)));
}

// ----------------------------
// Garden Conditions Score
// Shared by the Garden Center and Nathan's dashboard card
// ----------------------------
function calculateGardenScore(weather) {
  let score = 100;

  const feelsLike = weather.feelsLike ?? 70;
  const wind = weather.wind ?? 0;
  const rainChance = weather.rainChance ?? 0;
  const code = weather.code;
  const stormCodes = FITZ_STORM_CODES;

  if (stormCodes.includes(code)) score -= 55;
  else if (rainChance >= 55) score -= 25;

  if (feelsLike >= 100) score -= 45;
  else if (feelsLike >= 92) score -= 28;
  else if (feelsLike >= 85) score -= 12;

  if (wind >= 25) score -= 30;
  else if (wind >= 18) score -= 15;

  const winter = winterHazards(weather);
  if (winter.ice || winter.snow || winter.ground || weather.coldest <= 32 && weather.coldest != null || feelsLike <= 32) return 0;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function getGardenDetails(weather) {
  const score = calculateGardenScore(weather);
  const rating = getRating(score);

  return {
    score,
    stars: rating.stars,
    rating: rating.word
  };
}

// ----------------------------
// Storm Watching Score
// ----------------------------
function calculateStormWatchingScore(weather) {
  let score = 1;

  const code = weather.code;
  const rainChance = weather.rainChance ?? 0;
  const wind = weather.wind ?? 0;

  const thunderstormCodes = FITZ_STORM_CODES;
  const rainCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];

  // Active thunderstorms = best storm watching
  if (thunderstormCodes.includes(code)) {
    score = 5;
  }

  // High rain chance suggests storms/weather approaching
  else if (rainChance >= 60) {
    score = 4;
  }

  // Rain or moderate precipitation chance
  else if (rainCodes.includes(code) || rainChance >= 30) {
    score = 3;
  }

  // Windy/changeable weather can still be interesting
  else if (wind >= 15) {
    score = 2;
  }

  // Quiet weather
  else {
    score = 1;
  }

  return score;
}
function getStormWatchingDetails(weather) {
  const winter = winterHazards(weather);
  if (winter.ice || winter.snow) return {
    stars: winter.ice ? "★★☆☆☆" : "★★★★☆",
    rating: winter.ice ? "Ice Risk" : "Snow Watching",
    comfort: "Observe from indoors",
    rain: winter.ice ? "Freezing precipitation" : "Snow",
    lightning: (weather.forecastCodes || [weather.code]).some(c => FITZ_STORM_CODES.includes(c)) ? "Possible" : "Not indicated",
    safety: "Avoid slick surfaces and follow NWS guidance"
  };
  const score = calculateStormWatchingScore(weather);

  if (score === 5) {
    return {
      stars: "★★★★★",
      rating: "Excellent",
      comfort: "Active storm viewing",
      rain: "Storms in the area",
      lightning: "Lightning likely",
      safety: "Watch only from a safe sheltered location"
    };
  }

  if (score === 4) {
    return {
      stars: "★★★★☆",
      rating: "Good",
      comfort: "Good conditions for watching",
      rain: "Elevated precipitation chance",
      lightning: "Not confirmed",
      safety: "Keep radar open and stay near shelter"
    };
  }

  if (score === 3) {
    return {
      stars: "★★★☆☆",
      rating: "Fair",
      comfort: "Conditions may become interesting",
      rain: "Precipitation nearby or possible",
      lightning: "Not confirmed",
      safety: "Continue monitoring radar"
    };
  }

  if (score === 2) {
    return {
      stars: "★★☆☆☆",
      rating: "Quiet",
      comfort: "Some changing weather",
      rain: "Not significant",
      lightning: "Not expected",
      safety: "Normal weather awareness"
    };
  }

  return {
    stars: "★☆☆☆☆",
    rating: "Boring",
    comfort: "Little storm activity",
    rain: "Not expected nearby",
    lightning: "Not expected",
    safety: "No special precautions"
  };
}
// ----------------------------
// Dog Walking Score
// Designed for Dad and the corgi
// ----------------------------
function calculateDogWalkingScore(weather) {
  let score = 100;

  const feelsLike = weather.feelsLike ?? weather.temp ?? 70;
  const humidity = weather.humidity ?? 50;
  const wind = weather.wind ?? 0;
  const rainChance = weather.rainChance ?? 0;
  const code = weather.code;

  const thunderstormCodes = FITZ_STORM_CODES;
  const rainCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];
  const snowCodes = FITZ_SNOW_CODES;

  // Lightning or storms: not safe for walking
  if (thunderstormCodes.includes(code)) {
    return 0;
  }

  // Heat and pavement concerns
  if (feelsLike >= 100) score -= 70;
  else if (feelsLike >= 95) score -= 55;
  else if (feelsLike >= 90) score -= 35;
  else if (feelsLike >= 85) score -= 20;
  else if (feelsLike >= 80) score -= 8;

  // Cold comfort
  if (feelsLike <= 10) score -= 65;
  else if (feelsLike <= 20) score -= 45;
  else if (feelsLike <= 32) score -= 25;
  else if (feelsLike <= 42) score -= 10;

  // Humidity makes heat harder on both walker and dog
  if (humidity >= 85) score -= 15;
  else if (humidity >= 75) score -= 10;
  else if (humidity >= 65) score -= 5;

  // Wind comfort
  if (wind >= 30) score -= 40;
  else if (wind >= 22) score -= 25;
  else if (wind >= 15) score -= 10;

  // Rain and snow
  if (rainCodes.includes(code)) score -= 25;
  if (snowCodes.includes(code)) score -= 30;

  if (rainChance >= 70) score -= 30;
  else if (rainChance >= 50) score -= 20;
  else if (rainChance >= 30) score -= 10;

  const winter = winterHazards(weather);
  if (winter.ice || winter.refreeze || feelsLike <= 15) return 0; if (winter.ground) score = Math.min(score, 45);
  return Math.max(0, Math.min(100, Math.round(score)));
}

function getDogWalkingDetails(weather) {
  const score = calculateDogWalkingScore(weather);
  const rating = getRating(score);

  return {
    score,
    stars: rating.stars,
    rating: rating.word
  };
}

// ----------------------------
// Kelsey 6 AM Walk Score
// Scores the forecast for the next upcoming 6:00 AM
// ----------------------------
function calculate6AMWalkScore(weather) {
  let score = 100;

  const feelsLike = weather.feelsLike ?? weather.temp ?? 65;
  const humidity = weather.humidity ?? 50;
  const wind = weather.wind ?? 0;
  const rainChance = weather.rainChance ?? 0;
  const code = weather.code;

  const thunderstormCodes = FITZ_STORM_CODES;
  const rainCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];
  const snowCodes = FITZ_SNOW_CODES;
  const fogCodes = [45, 48];

  // Lightning makes the walk unsafe.
  if (thunderstormCodes.includes(code)) return 0;

  // Temperature comfort at 6 AM.
  if (feelsLike >= 95) score -= 55;
  else if (feelsLike >= 90) score -= 35;
  else if (feelsLike >= 85) score -= 18;
  else if (feelsLike >= 80) score -= 8;

  if (feelsLike <= 5) score -= 65;
  else if (feelsLike <= 15) score -= 45;
  else if (feelsLike <= 25) score -= 28;
  else if (feelsLike <= 35) score -= 15;
  else if (feelsLike <= 45) score -= 7;

  // Humidity, wind, precipitation, and visibility concerns.
  if (humidity >= 90) score -= 12;
  else if (humidity >= 80) score -= 7;

  if (wind >= 30) score -= 45;
  else if (wind >= 22) score -= 28;
  else if (wind >= 15) score -= 12;

  if (rainCodes.includes(code)) score -= 25;
  if (snowCodes.includes(code)) score -= 35;
  if (fogCodes.includes(code)) score -= 15;

  if (rainChance >= 70) score -= 30;
  else if (rainChance >= 50) score -= 20;
  else if (rainChance >= 30) score -= 10;

  const winter = winterHazards(weather);
  if (winter.ice || winter.refreeze) return 0; if (winter.ground) score = Math.min(score, 45);
  return Math.max(0, Math.min(100, Math.round(score)));
}

function get6AMWalkDetails(weather) {
  const score = calculate6AMWalkScore(weather);
  const rating = getRating(score);

  let status = "Good to Go";
  if (score < 30) status = "Skip Walk";
  else if (score < 65) status = "Use Caution";

  return {
    score,
    stars: rating.stars,
    rating: status
  };
}

// ----------------------------
// Grilling Score
// Looks ahead 6 hours for a practical grilling window.
// ----------------------------
function calculateGrillingScore(weather) {
  let score = 100;

  const feelsLike = weather.feelsLike ?? 70;
  const wind = weather.wind ?? 0;
  const rainChance = weather.rainChance ?? 0;
  const forecastCodes = weather.forecastCodes ?? [weather.code];

  const stormCodes = FITZ_STORM_CODES;
  const rainCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];
  const snowCodes = FITZ_SNOW_CODES;

  // Lightning makes outdoor grilling unsafe.
  if (forecastCodes.some(code => stormCodes.includes(code))) return 0;

  // Precipitation can interrupt cooking and make the grill unsafe to use.
  if (forecastCodes.some(code => rainCodes.includes(code))) score -= 35;
  else if (rainChance >= 70) score -= 40;
  else if (rainChance >= 50) score -= 28;
  else if (rainChance >= 30) score -= 12;

  if (forecastCodes.some(code => snowCodes.includes(code))) score -= 40;

  // Strong wind affects flame control and can spread sparks.
  if (wind >= 30) score -= 55;
  else if (wind >= 25) score -= 40;
  else if (wind >= 18) score -= 22;
  else if (wind >= 12) score -= 8;

  // Temperature mainly affects the cook's comfort.
  if (feelsLike >= 105) score -= 35;
  else if (feelsLike >= 95) score -= 22;
  else if (feelsLike >= 88) score -= 10;
  else if (feelsLike <= 15) score -= 35;
  else if (feelsLike <= 32) score -= 20;
  else if (feelsLike <= 45) score -= 8;

  const winter = winterHazards(weather);
  if (winter.ice || winter.refreeze) return 0; if (winter.ground) score = Math.min(score, 55);
  return Math.max(0, Math.min(100, Math.round(score)));
}

function getGrillingDetails(weather) {
  const score = calculateGrillingScore(weather);
  const rating = getRating(score);

  return {
    score,
    stars: rating.stars,
    rating: rating.word
  };
}

// ----------------------------
// Shared Boating Forecast Window
// Used by both the dashboard cards and the Boating Center.
// Scores the next usable daylight period (up to 6 hours) and rolls
// to tomorrow at sunrise after today's sunset.
// ----------------------------
function getBoatingForecast(data, now = new Date()) {
  if (!data?.current || !data?.hourly?.time) return null;

  const periods = (data.daily?.sunrise || []).map((sunrise, index) => ({
    sunrise: new Date(sunrise),
    sunset: new Date(data.daily?.sunset?.[index])
  })).filter(period =>
    !Number.isNaN(period.sunrise.getTime()) &&
    !Number.isNaN(period.sunset.getTime()) &&
    period.sunset > now
  );

  const period = periods[0];
  if (!period) return null;

  const start = now < period.sunrise ? period.sunrise : now;
  const end = new Date(Math.min(
    start.getTime() + 6 * 60 * 60 * 1000,
    period.sunset.getTime()
  ));
  const items = data.hourly.time
    .map((time, index) => ({ time: new Date(time), index }))
    .filter(item => item.time >= start && item.time <= end);

  if (!items.length) return null;

  const includeCurrent = start.getTime() === now.getTime();
  const current = data.current;
  const hourly = data.hourly;
  const values = (field, fallback) =>
    items.map(item => hourly[field]?.[item.index] ?? fallback);
  const currentValue = value => includeCurrent ? [value] : [];
  const feels = [
    ...currentValue(current.apparent_temperature),
    ...values("apparent_temperature", current.apparent_temperature)
  ];

  return {
    start,
    end,
    sunrise: period.sunrise,
    sunset: period.sunset,
    rolledToNextDay: period.sunrise.toDateString() !== now.toDateString(),
    dayLabel: period.sunrise.toDateString() !== now.toDateString() ? "Tomorrow" : "Today",
    items,
    weather: {
      ...winterContext(data, items, includeCurrent),
      feelsLike: Math.max(...feels),
      wind: Math.max(...currentValue(current.wind_speed_10m), ...values("wind_speed_10m", 0)),
      gusts: Math.max(...currentValue(current.wind_gusts_10m ?? current.wind_speed_10m), ...values("wind_gusts_10m", 0)),
      visibility: Math.min(...currentValue(current.visibility ?? 16093), ...values("visibility", 16093)),
      rainChance: Math.max(0, ...values("precipitation_probability", 0)),
      code: includeCurrent ? current.weather_code : hourly.weather_code[items[0].index],
      forecastCodes: [
        ...currentValue(current.weather_code),
        ...values("weather_code", current.weather_code)
      ]
    }
  };
}

// ----------------------------
// Boating Score
// Shared by Dad and Mom for the same boat.
// Looks ahead 6 hours and prioritizes water safety.
// ----------------------------
function calculateBoatingScore(weather) {
  let score = 100;

  const wind = weather.wind ?? 0;
  const gusts = weather.gusts ?? wind;
  const visibility = weather.visibility ?? 16093;
  const feelsLike = weather.feelsLike ?? 70;
  const rainChance = weather.rainChance ?? 0;
  const forecastCodes = weather.forecastCodes ?? [weather.code];

  const stormCodes = FITZ_STORM_CODES;
  const rainCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];
  const snowCodes = FITZ_SNOW_CODES;
  const fogCodes = [45, 48];

  // Lightning is an automatic stay-ashore condition.
  if (forecastCodes.some(code => stormCodes.includes(code))) return 0;

  // Sustained wind and gusts have the greatest effect on boat handling.
  if (wind >= 25) score -= 70;
  else if (wind >= 20) score -= 50;
  else if (wind >= 15) score -= 30;
  else if (wind >= 10) score -= 12;

  if (gusts >= 35) score -= 65;
  else if (gusts >= 30) score -= 45;
  else if (gusts >= 25) score -= 28;
  else if (gusts >= 20) score -= 12;

  // Visibility is stored in meters: 1 mile is about 1609 meters.
  if (visibility < 805) score -= 65;
  else if (visibility < 1609) score -= 45;
  else if (visibility < 4828) score -= 22;

  if (forecastCodes.some(code => fogCodes.includes(code))) score -= 20;

  // Precipitation can reduce visibility and make conditions change quickly.
  if (forecastCodes.some(code => rainCodes.includes(code))) score -= 30;
  else if (rainChance >= 70) score -= 35;
  else if (rainChance >= 50) score -= 25;
  else if (rainChance >= 30) score -= 12;

  if (forecastCodes.some(code => snowCodes.includes(code))) score -= 45;

  // Temperature affects exposure risk and comfort.
  if (feelsLike >= 105) score -= 30;
  else if (feelsLike >= 95) score -= 18;
  else if (feelsLike <= 25) score -= 35;
  else if (feelsLike <= 40) score -= 20;
  else if (feelsLike <= 50) score -= 8;

  const winter = winterHazards(weather);
  if (winter.ice || winter.snow || winter.cold <= 25 && winter.cold != null) return 0; if (winter.cold <= 40 && winter.cold != null) score = Math.min(score, 49);
  return Math.max(0, Math.min(100, Math.round(score)));
}

function getBoatingDetails(weather) {
  const score = calculateBoatingScore(weather);
  const rating = getRating(score);

  let status = "Good to Go";
  if (score < 50) status = "Stay Ashore";
  else if (score < 80) status = "Use Caution";

  return {
    score,
    stars: rating.stars,
    rating: status
  };
}


// ----------------------------
// Motorcycle Riding Score
// Evaluates the next usable daylight riding window.
// ----------------------------
function calculateMotorcycleScore(weather) {
  let score = 100;
  const wind = weather.wind ?? 0;
  const gusts = weather.gusts ?? wind;
  const visibility = weather.visibility ?? 16093;
  const feelsLike = weather.feelsLike ?? 70;
  const rainChance = weather.rainChance ?? 0;
  const forecastCodes = weather.forecastCodes ?? [weather.code];
  const stormCodes = FITZ_STORM_CODES;
  const rainCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];
  const snowCodes = FITZ_SNOW_CODES;
  const fogCodes = [45, 48];

  if (forecastCodes.some(code => stormCodes.includes(code))) return 0;
  if (forecastCodes.some(code => snowCodes.includes(code))) return 0;

  if (forecastCodes.some(code => rainCodes.includes(code))) score -= 55;
  else if (rainChance >= 70) score -= 55;
  else if (rainChance >= 50) score -= 38;
  else if (rainChance >= 30) score -= 20;
  else if (rainChance >= 15) score -= 8;

  if (wind >= 30) score -= 60;
  else if (wind >= 25) score -= 42;
  else if (wind >= 20) score -= 28;
  else if (wind >= 15) score -= 14;

  if (gusts >= 40) score -= 65;
  else if (gusts >= 35) score -= 48;
  else if (gusts >= 30) score -= 32;
  else if (gusts >= 25) score -= 16;

  if (visibility < 805) score -= 65;
  else if (visibility < 1609) score -= 45;
  else if (visibility < 4828) score -= 22;
  if (forecastCodes.some(code => fogCodes.includes(code))) score -= 25;

  if (feelsLike >= 105) score -= 45;
  else if (feelsLike >= 95) score -= 25;
  else if (feelsLike >= 88) score -= 12;
  else if ((weather.coldestFeels ?? feelsLike) <= 32) score -= 55;
  else if ((weather.coldestFeels ?? feelsLike) <= 40) score -= 35;
  else if ((weather.coldestFeels ?? feelsLike) <= 50) score -= 18;
  else if ((weather.coldestFeels ?? feelsLike) <= 58) score -= 8;

  const winter = winterHazards(weather);
  if (winter.ice || winter.snow || winter.ground || winter.refreeze || weather.coldest <= 32 && weather.coldest != null) return 0;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function getMotorcycleDetails(weather) {
  const score = calculateMotorcycleScore(weather);
  const rating = getRating(score);
  let status = rating.word;
  if (score < 30) status = "Don't Ride";
  else if (score < 65) status = "Use Caution";
  else if (score >= 90) status = "Perfect Ride";
  else if (score >= 80) status = "Great Ride";
  else status = "Good Ride";
  return { score, stars: rating.stars, rating: status };
}

// ----------------------------
// Heat Comfort
// More stars mean more comfortable conditions in the heat.
// ----------------------------
function getHeatComfortDetails(feelsLike) {
  const temperature = feelsLike == null ? NaN : Number(feelsLike);

  if (!Number.isFinite(temperature)) {
    return { feelsLike: null, stars: "☆☆☆☆☆", rating: "Unavailable" };
  }

  if (temperature <= 15) return { feelsLike: temperature, stars: "☆☆☆☆☆", rating: "Very Cold" };
  if (temperature <= 32) return { feelsLike: temperature, stars: "★★☆☆☆", rating: "Freezing" };
  if (temperature <= 45) return { feelsLike: temperature, stars: "★★★☆☆", rating: "Cold" };

  if (temperature >= 105) {
    return { feelsLike: temperature, stars: "☆☆☆☆☆", rating: "Dangerous" };
  }

  if (temperature >= 95) {
    return { feelsLike: temperature, stars: "★☆☆☆☆", rating: "Very Hot" };
  }

  if (temperature >= 90) {
    return { feelsLike: temperature, stars: "★★☆☆☆", rating: "Hot" };
  }

  if (temperature >= 85) {
    return { feelsLike: temperature, stars: "★★★☆☆", rating: "Warm" };
  }

  if (temperature >= 80) {
    return { feelsLike: temperature, stars: "★★★★☆", rating: "Mild" };
  }

  return { feelsLike: temperature, stars: "★★★★★", rating: "Comfortable" };
}

// ----------------------------
// UV Index
// More stars mean safer conditions for unprotected sun exposure.
// ----------------------------
function getUVIndexDetails(uvIndex) {
  const uv = Math.max(0, Number(uvIndex) || 0);

  if (uv >= 11) {
    return { uv, stars: "☆☆☆☆☆", rating: "Extreme" };
  }

  if (uv >= 8) {
    return { uv, stars: "★☆☆☆☆", rating: "Very High" };
  }

  if (uv >= 6) {
    return { uv, stars: "★★☆☆☆", rating: "High" };
  }

  if (uv >= 3) {
    return { uv, stars: "★★★☆☆", rating: "Moderate" };
  }

  return { uv, stars: "★★★★★", rating: "Low" };
}


// ----------------------------
// Shooting Conditions Score
// Evaluates the next usable six-hour daylight window.
// ----------------------------
function calculateShootingScore(weather) {
  let score = 100;
  const wind = weather.wind ?? 0;
  const gusts = weather.gusts ?? wind;
  const visibility = weather.visibility ?? 16093;
  const feelsLike = weather.feelsLike ?? 70;
  const rainChance = weather.rainChance ?? 0;
  const forecastCodes = weather.forecastCodes ?? [weather.code];
  const stormCodes = FITZ_STORM_CODES;
  const rainCodes = [51, 53, 55, 61, 63, 65, 80, 81, 82];
  const snowCodes = FITZ_SNOW_CODES;
  const fogCodes = [45, 48];

  // Lightning and thunderstorms make an outdoor range unsafe.
  if (forecastCodes.some(code => stormCodes.includes(code))) return 0;

  // Wind is weighted heavily because it affects safe handling and accuracy.
  if (wind >= 30) score -= 65;
  else if (wind >= 25) score -= 48;
  else if (wind >= 20) score -= 32;
  else if (wind >= 15) score -= 18;
  else if (wind >= 10) score -= 7;

  if (gusts >= 40) score -= 60;
  else if (gusts >= 35) score -= 45;
  else if (gusts >= 30) score -= 30;
  else if (gusts >= 25) score -= 15;

  if (forecastCodes.some(code => rainCodes.includes(code))) score -= 38;
  else if (rainChance >= 70) score -= 40;
  else if (rainChance >= 50) score -= 28;
  else if (rainChance >= 30) score -= 14;

  if (forecastCodes.some(code => snowCodes.includes(code))) score -= 50;
  if (forecastCodes.some(code => fogCodes.includes(code))) score -= 25;

  if (visibility < 805) score -= 65;
  else if (visibility < 1609) score -= 45;
  else if (visibility < 4828) score -= 22;

  if (feelsLike >= 105) score -= 40;
  else if (feelsLike >= 95) score -= 24;
  else if (feelsLike >= 88) score -= 10;
  else if (feelsLike <= 20) score -= 40;
  else if (feelsLike <= 32) score -= 25;
  else if (feelsLike <= 45) score -= 10;

  const winter = winterHazards(weather);
  if (winter.ice || winter.refreeze) return 0; if (winter.ground) score = Math.min(score, 55);
  return Math.max(0, Math.min(100, Math.round(score)));
}

function getShootingDetails(weather) {
  const score = calculateShootingScore(weather);
  const rating = getRating(score);
  let status = rating.word;

  if (score < 30) status = "Do Not Shoot";
  else if (score < 65) status = "Use Caution";
  else if (score >= 90) status = "Excellent";
  else if (score >= 80) status = "Great";
  else status = "Good";

  return { score, stars: rating.stars, rating: status };
}
