// ----------------------------
// Timeline Functions
// ----------------------------
function formatStormTime(date) {
  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });
}

function clearStormTimeline() {
  const timeline = document.getElementById("storm-timeline");

  if (!timeline) return;

  timeline.innerHTML = "";
}

function addStormTimelineItem(title, message, time = new Date()) {
  const timeline = document.getElementById("storm-timeline");

  if (!timeline) return;

  const item = document.createElement("div");
  item.className = "storm-timeline-item";
  item.classList.add(`timeline-${title.toLowerCase()}`);

  item.innerHTML = `
    <div class="timeline-time">${formatStormTime(time)}</div>
    <div class="timeline-title">${title}</div>
    <div class="timeline-message">${message}</div>
`;

timeline.prepend(item);

const maxItems = 4;

while (timeline.children.length > maxItems) {
    timeline.removeChild(timeline.lastElementChild);
}}
// ----------------------------
// Main Storm Status
// ----------------------------
function updateStormStatusFromCache() {
    clearStormTimeline();
  const cached = localStorage.getItem("cachedWeather");
  const cachedTime = localStorage.getItem("cachedWeatherTime");
  const updatedAt = cachedTime ? new Date(cachedTime) : null;
  document.getElementById("storm-last-updated").textContent =
    cached && updatedAt && Number.isFinite(updatedAt.getTime())
      ? formatStormTime(updatedAt)
      : "--";

if (!cached) {
    document.getElementById("storm-status-icon").style.background = "#808080";
    document.getElementById("storm-status-word").textContent = "OFFLINE";
    document.getElementById("storm-status-message").textContent =
        "No saved weather data available yet.";

    document.getElementById("winter-card").hidden = true;
    updateStormWatching({ word: "OFFLINE" });
    addStormTimelineItem("STATUS", "No saved weather data available yet.");
    return;
}

  const data = JSON.parse(cached);
  const hourly = data.hourly;
  const now = new Date();
  const current = data.current;

  const nextHours = upcomingHours(data,now,6);
  const nextDay = upcomingHours(data,now,24);
  const winter = winterContext(data,nextHours);
  const dayWinter = winterContext(data,nextDay);
  const chances = nextHours.map(h=>hourly.precipitation_probability?.[h.index]).filter(Number.isFinite);
  const chance = chances.length ? Math.max(...chances) : null;
  const codes = winter.forecastCodes;
  let color = "#24d324", word = "QUIET", message = "No significant weather expected in the next several hours.";
  if (codes.some(c=>FITZ_STORM_CODES.includes(c))) {
    color="#e53935"; word="STORM RISK"; message="Thunderstorms possible in the next few hours.";
  } else if (winter.ice) {
    color="#a855f7"; word="ICE RISK"; message="Freezing precipitation possible. Check official alerts.";
  } else if (winter.snow && (winter.snowfall >= 2 || codes.some(c=>[75,86].includes(c)))) {
    color="#2563eb"; word="WINTER WEATHER RISK"; message="Significant snowfall potential; check official alerts.";
  } else if (winter.snow) {
    color="#60a5fa"; word="SNOW EXPECTED"; message="Snow possible in the next several hours.";
  } else if (chance >= 60) {
    color="#ffd000"; word="WATCHING"; message=precipitationType(codes)+" chances are elevated. Keep an eye on radar.";
  }
  document.getElementById("storm-probability").textContent = chance === null ? "--" : Math.round(chance)+"%";
  const nextWeather = nextHours.find(h=>[...FITZ_SNOW_CODES,...FITZ_ICE_CODES,...FITZ_RAIN_CODES,...FITZ_STORM_CODES].includes(hourly.weather_code[h.index]));
  document.getElementById("storm-next-weather").textContent = nextWeather ? WEATHER_CODES[hourly.weather_code[nextWeather.index]]+" · "+formatStormTime(nextWeather.time) : "None indicated";
  const winterCard = document.getElementById("winter-card");
  winterCard.hidden = !(dayWinter.snow || dayWinter.ice || dayWinter.snowDepth > 0 || dayWinter.coldestFeels !== null && dayWinter.coldestFeels <= 15);
  const nearestHour = (hourly.time || []).map((t,index)=>({index,distance:Math.abs(new Date(t)-now)})).sort((a,b)=>a.distance-b.distance)[0];
  const depth = nearestHour ? amountInches(data,"hourly","snow_depth",nearestHour.index) : null;
  const set = (id,value)=>document.getElementById(id).textContent=value;
  set("winter-snow6",formatInches(winter.snowfall)); set("winter-snow24",formatInches(dayWinter.snowfall));
  set("winter-depth",formatInches(depth));
  set("winter-feels",Number.isFinite(current.apparent_temperature)?Math.round(current.apparent_temperature)+"°F":"Unavailable");
  set("winter-gusts",Number.isFinite(current.wind_gusts_10m)?Math.round(current.wind_gusts_10m)+" mph":"Unavailable");
  set("winter-visibility",Number.isFinite(current.visibility)?(current.visibility/1609.344).toFixed(1)+" mi":"Unavailable");
  set("winter-note",dayWinter.ice || dayWinter.possibleRefreeze || dayWinter.snow ? "Possible slick surfaces. Forecast estimates, not road observations." : "Cold conditions; check official local guidance.");
  if (!updatedAt || now-updatedAt > 30*60000) { message = "Cached forecast may be outdated. "+message; }
const previousStatus = localStorage.getItem("lastStormStatus");

const statusLight = document.getElementById("storm-status-icon");

statusLight.style.background = color;
document.getElementById("storm-status-word").textContent = word;
document.getElementById("storm-status-message").textContent = message;

const nextHour = hourly.time
  .map((time, index) => ({ time: new Date(time), index }))
  .find(item => item.time >= now);

const rainChance = nextHour
  ? hourly.precipitation_probability?.[nextHour.index] ?? 0
  : 0;

updateStormWatching({
  word: word,
  ...winter,
  code: current.weather_code,
  rainChance,
  wind: current.wind_speed_10m
});



if (word === "WATCHING") {

    addStormTimelineItem(
        "WEATHER",
        "Precipitation expected around the next few hours."
    );

    addStormTimelineItem(
        "STATUS",
        "Storm probability increased."
    );

}

if (["ICE RISK","SNOW EXPECTED","WINTER WEATHER RISK"].includes(word)) addStormTimelineItem("WEATHER",message);

if (word === "STORM RISK") {

    addStormTimelineItem(
        "ALERT",
        "Thunderstorm risk detected."
    );

}

if (word === "QUIET") {

    addStormTimelineItem(
        "STATUS",
        previousStatus && previousStatus !== "QUIET"
            ? "Conditions returned to Quiet."
            : "Conditions remain Quiet."
    );

}

localStorage.setItem("lastStormStatus", word);
}
// ----------------------------
// Storm Watching
// ----------------------------
function updateStormWatching(weather) {
  const rating = document.getElementById("storm-watching-rating");
  const comfort = document.getElementById("storm-watching-comfort");
  const rain = document.getElementById("storm-watching-rain");
  const lightning = document.getElementById("storm-watching-lightning");
  const safety = document.getElementById("storm-watching-safety");

  if (!rating) return;

  if (!weather || weather.word === "OFFLINE") {
    rating.textContent = "Checking...";
    comfort.textContent = "Comfort: --";
    rain.textContent = "Precipitation: --";
    lightning.textContent = "Lightning: --";
    safety.textContent = "Safety: --";
    return;
  }

  const details = getStormWatchingDetails(weather);

  rating.textContent = `${details.stars} ${details.rating}`;
  comfort.textContent = `Comfort: ${details.comfort}`;
  rain.textContent = `Precipitation: ${details.rain}`;
  lightning.textContent = `Lightning: ${details.lightning}`;
  safety.textContent = `Safety: ${details.safety}`;
}
// Explicit WMS timestamps or bounded ISO8601 minute intervals.
function parseRadarTimes(raw, now) {
  const times=[];
  for (const entry of raw.trim().split(",")) {
    const [start,end,step] = entry.trim().split("/");
    const first=Date.parse(start);
    if (!Number.isFinite(first)) continue;
    if (!end) { times.push(first); continue; }
    const last=Date.parse(end);
    const match=step?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
    const interval=match ? (Number(match[1]||0)*3600+Number(match[2]||0)*60+Number(match[3]||0))*1000:0;
    if (!Number.isFinite(last)||interval<=0||last<first) continue;
    const max=Math.min(last,now);
    const latest=first+Math.floor((max-first)/interval)*interval;
    for(let t=latest;t>=Math.max(first,now-3600000)&&times.length<500;t-=interval) times.push(t);
  }
  return [...new Set(times)].filter(t=>t<=now+60000).sort((a,b)=>a-b);
}
// ----------------------------
// Radar Awareness
// ----------------------------
async function updateRadarAwareness() {
    const status = document.getElementById("radar-status");
    const distance = document.getElementById("radar-distance");
    const movement = document.getElementById("radar-movement");
    const eta = document.getElementById("radar-eta");

    if (!status || !distance || !movement || !eta) return;

    status.textContent = "Checking...";
    distance.textContent = "Searching...";
    movement.textContent = "Not calculated yet";
    eta.textContent = "Not calculated yet";

    const centerLat = 41.5245;
    const centerLon = -90.5157;
    const detectionRadiusMiles = 50;
    const imageRadiusMiles = 60;
    // Only call rain "already here" when a coherent echo covers the immediate
    // center point. A wider radius incorrectly combines separate nearby echoes
    // from different parts of the Quad Cities into one local-rain result.
    const quadCitiesCoreRadiusMiles = 1.5;
    const minimumCoreEchoPixels = 18;

    // Radar imagery can contain weak echoes or timing differences at a single
    // location. Only say rain is already here when the local weather observation
    // also reports precipitation at Bettendorf.
    let localPrecipitationObserved = false;
    let winterRadar = false;
    let likelyType = "Precipitation";
    try {
        const cachedWeather = JSON.parse(
            localStorage.getItem("cachedWeather") || "null"
        );
        const localCurrent = cachedWeather?.current || {};
        const localWeatherCode = localCurrent.weather_code;
        const cacheAge = Date.now() - new Date(localStorage.getItem("cachedWeatherTime") || 0).getTime();
        const forecast = cacheAge < 30*60000 && cachedWeather ? winterContext(cachedWeather,upcomingHours(cachedWeather,new Date(),3)) : null;
        winterRadar = !!(forecast?.snow || forecast?.ice);
        const type = precipitationType(forecast?.forecastCodes || []);
        likelyType = winterRadar && type !== "Precipitation" && type !== "Thunderstorms" ? "Likely " + type.toLowerCase() : "Precipitation";
        const localPrecipitation = Math.max(
            Number(localCurrent.precipitation) || 0,
            Number(localCurrent.rain) || 0,
            Number(localCurrent.showers) || 0,
            Number(localCurrent.snowfall) || 0
        );
        const precipitationWeatherCodes = [
            51, 53, 55, 56, 57,
            61, 63, 65, 66, 67,
            71, 73, 75, 77,
            80, 81, 82, 85, 86,
            95, 96, 97, 99
        ];

        localPrecipitationObserved =
            cacheAge < 30*60000 && (localPrecipitation > 0 ||
            precipitationWeatherCodes.includes(localWeatherCode));
    } catch (error) {
        console.warn("Unable to read local precipitation observation:", error);
    }

    const imageSize = 256;
    let radarIntervalMinutes = 15;
    const milesPerLatitudeDegree = 69;
    const milesPerLongitudeDegree =
        69 * Math.cos(centerLat * Math.PI / 180);
    const latitudeRadius = imageRadiusMiles / milesPerLatitudeDegree;
    const longitudeRadius = imageRadiusMiles / milesPerLongitudeDegree;
    // Use the local Davenport/KDVN radar feed. The national MRMS ImageServer
    // can occasionally lag well behind radar.weather.gov, which previously let
    // an old clear frame appear as a current "No precipitation detected" result.
    const radarService =
        "https://opengeo.ncep.noaa.gov/geoserver/kdvn/ows";

    function buildRadarImageUrl(radarTime = null) {
        const params = new URLSearchParams({
            service: "WMS",
            version: "1.1.1",
            request: "GetMap",
            layers: "kdvn_sr_bref",
            styles: "radar_reflectivity",
            srs: "EPSG:4326",
            bbox: [
                centerLon - longitudeRadius,
                centerLat - latitudeRadius,
                centerLon + longitudeRadius,
                centerLat + latitudeRadius
            ].join(","),
            width: imageSize.toString(),
            height: imageSize.toString(),
            format: "image/png",
            transparent: "true"
        });

        if (radarTime !== null) {
            params.set("time", new Date(radarTime).toISOString());
        }

        // Keep browsers and intermediary caches from holding an old radar frame.
        params.set("_", Math.floor(Date.now() / (2 * 60 * 1000)).toString());

        return `${radarService}?${params.toString()}`;
    }

    async function drawBlobToPixelData(imageBlob) {
        const canvas = document.createElement("canvas");
        canvas.width = imageSize;
        canvas.height = imageSize;

        const context = canvas.getContext("2d", {
            alpha: true,
            willReadFrequently: true
        });

        if (!context) {
            throw new Error("Unable to create radar image canvas.");
        }

        if (typeof createImageBitmap === "function") {
            const radarImage = await createImageBitmap(imageBlob);
            context.drawImage(radarImage, 0, 0, imageSize, imageSize);
            radarImage.close();
        } else {
            const imageUrl = URL.createObjectURL(imageBlob);

            try {
                const radarImage = await new Promise((resolve, reject) => {
                    const image = new Image();
                    image.onload = () => resolve(image);
                    image.onerror = () => reject(
                        new Error("Unable to decode radar image.")
                    );
                    image.src = imageUrl;
                });
                context.drawImage(radarImage, 0, 0, imageSize, imageSize);
            } finally {
                URL.revokeObjectURL(imageUrl);
            }
        }

        return context.getImageData(0, 0, imageSize, imageSize).data;
    }

    async function loadRadarPixels(radarTime = null) {
        const response = await fetch(buildRadarImageUrl(radarTime), {
            mode: "cors",
            credentials: "omit"
        });

        if (!response.ok) {
            throw new Error(`Radar image request failed: ${response.status}`);
        }

        const imageBlob = await response.blob();
        if (!imageBlob.type.startsWith("image/")) {
            throw new Error("Radar service did not return an image.");
        }

        return drawBlobToPixelData(imageBlob);
    }

    function pixelPosition(index) {
        const x = index % imageSize;
        const y = Math.floor(index / imageSize);
        const eastMiles =
            ((x + 0.5) / imageSize - 0.5) * imageRadiusMiles * 2;
        // PNG rows run from north at the top to south at the bottom.
        const northMiles =
            (0.5 - (y + 0.5) / imageSize) * imageRadiusMiles * 2;

        return {
            eastMiles,
            northMiles,
            distance: Math.hypot(eastMiles, northMiles)
        };
    }

    function createPrecipitationMask(pixelData) {
        const pixelCount = imageSize * imageSize;
        const candidates = new Uint8Array(pixelCount);
        const strongCandidates = new Uint8Array(pixelCount);
        const mask = new Uint8Array(pixelCount);
        const strongMask = new Uint8Array(pixelCount);

        for (let index = 0; index < pixelCount; index += 1) {
            const red = pixelData[index * 4];
            const green = pixelData[index * 4 + 1];
            const blue = pixelData[index * 4 + 2];
            const alpha = pixelData[index * 4 + 3];
            const insideRadarArea =
                pixelPosition(index).distance <= imageRadiusMiles;

            // Ignore the blue/gray clear-air portion of NOAA's reflectivity
            // palette. Count only saturated green or warmer returns that are
            // consistent with meaningful precipitation.
            const isRainGreenEcho =
                green >= 80 &&
                green >= red + 25 &&
                green >= blue + 15;
            const isWarmEcho =
                red >= 100 &&
                green >= 65 &&
                blue <= 60;
            const isEchoColor =
                alpha > 0 &&
                (isRainGreenEcho || isWarmEcho || (winterRadar && green >= 65 && blue >= 100 && blue >= red + 35 && blue >= green + 10));
            const isStrongEchoColor =
                isEchoColor && red >= 230 && green <= 177 && blue <= 10;

            if (insideRadarArea && isEchoColor) {
                candidates[index] = 1;
                if (isStrongEchoColor) strongCandidates[index] = 1;
            }
        }

        // Require a dense local patch. This removes isolated green specks that
        // can appear in clear-air mode without discarding a compact shower.
        for (let y = 0; y < imageSize; y += 1) {
            for (let x = 0; x < imageSize; x += 1) {
                const index = y * imageSize + x;
                if (!candidates[index]) continue;

                let neighbors = 0;
                for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
                    const neighborY = y + offsetY;
                    if (neighborY < 0 || neighborY >= imageSize) continue;

                    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
                        const neighborX = x + offsetX;
                        if (neighborX < 0 || neighborX >= imageSize) continue;
                        neighbors += candidates[
                            neighborY * imageSize + neighborX
                        ];
                    }
                }

                if (neighbors >= 5) {
                    mask[index] = 1;
                    strongMask[index] = strongCandidates[index];
                }
            }
        }

        return { mask, strongMask };
    }

    function findPrecipitationRegions(mask, strongMask) {
        const visited = new Uint8Array(mask.length);
        const regions = [];
        const neighborOffsets = [
            [-1, -1], [0, -1], [1, -1],
            [-1, 0],           [1, 0],
            [-1, 1],  [0, 1],  [1, 1]
        ];

        for (let start = 0; start < mask.length; start += 1) {
            if (!mask[start] || visited[start]) continue;

            const queue = [start];
            const pixels = [];
            visited[start] = 1;
            let queueIndex = 0;
            let eastTotal = 0;
            let northTotal = 0;
            let nearestDistance = Infinity;
            let strongPixelCount = 0;

            while (queueIndex < queue.length) {
                const index = queue[queueIndex++];
                pixels.push(index);
                strongPixelCount += strongMask[index];

                const position = pixelPosition(index);
                eastTotal += position.eastMiles;
                northTotal += position.northMiles;
                nearestDistance = Math.min(nearestDistance, position.distance);

                const x = index % imageSize;
                const y = Math.floor(index / imageSize);

                for (const [offsetX, offsetY] of neighborOffsets) {
                    const neighborX = x + offsetX;
                    const neighborY = y + offsetY;
                    if (
                        neighborX < 0 || neighborX >= imageSize ||
                        neighborY < 0 || neighborY >= imageSize
                    ) {
                        continue;
                    }

                    const neighborIndex = neighborY * imageSize + neighborX;
                    if (!mask[neighborIndex] || visited[neighborIndex]) continue;

                    visited[neighborIndex] = 1;
                    queue.push(neighborIndex);
                }
            }

            // A valid echo must cover a meaningful area. Strong cells can be
            // smaller; green-only returns need a larger footprint so scattered
            // clutter is not reported as nearby rain.
            const minimumArea = strongPixelCount > 0 ? 24 : winterRadar ? 64 : 48;
            if (pixels.length >= minimumArea) {
                regions.push({
                    pixels,
                    area: pixels.length,
                    strongPixelCount,
                    motionWeight: pixels.length + strongPixelCount * 4,
                    centroidEast: eastTotal / pixels.length,
                    centroidNorth: northTotal / pixels.length,
                    nearestDistance
                });
            }
        }

        return regions;
    }

    function getCompassDirection(eastMiles, northMiles) {
        const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
        const bearing =
            (Math.atan2(eastMiles, northMiles) * 180 / Math.PI + 360) % 360;
        return directions[Math.round(bearing / 45) % directions.length];
    }

    function analyzeRadarFrame(pixelData) {
        const { mask, strongMask } = createPrecipitationMask(pixelData);
        const regions = findPrecipitationRegions(mask, strongMask);
        const nearbyRegions = regions.filter(
            region => region.nearestDistance <= detectionRadiusMiles
        );
        let nearestDistance = Infinity;
        let nearestPosition = null;
        let coreEchoPixels = 0;

        // Distance and direction both come from the closest valid echo. This keeps
        // a larger, more distant rain band from overriding precipitation nearer to
        // the Quad Cities.
        for (const region of nearbyRegions) {
            for (const index of region.pixels) {
                const position = pixelPosition(index);
                if (position.distance <= quadCitiesCoreRadiusMiles) {
                    coreEchoPixels += 1;
                }
                if (
                    position.distance <= detectionRadiusMiles &&
                    position.distance < nearestDistance
                ) {
                    nearestDistance = position.distance;
                    nearestPosition = position;
                }
            }
        }

        // A single weak pixel or the edge of a nearby rain band should not be
        // described as rain over the Quad Cities. Require a small, coherent
        // footprint across the local core before using the "over the area" label.
        const precipitationOverArea =
            coreEchoPixels >= minimumCoreEchoPixels &&
            localPrecipitationObserved;

        const dominantDirection =
            !nearestPosition || precipitationOverArea
                ? "HERE"
                : getCompassDirection(
                    nearestPosition.eastMiles,
                    nearestPosition.northMiles
                );

        return {
            regions,
            nearbyRegions,
            nearestDistance,
            nearestPosition,
            precipitationOverArea,
            dominantDirection
        };
    }

    function findMatchingPastRegion(currentRegion, pastRegions) {
        let bestMatch = null;
        let bestScore = Infinity;

        for (const pastRegion of pastRegions) {
            const centroidShift = Math.hypot(
                currentRegion.centroidEast - pastRegion.centroidEast,
                currentRegion.centroidNorth - pastRegion.centroidNorth
            );
            const areaRatio = currentRegion.area / pastRegion.area;

            if (centroidShift > 25 || areaRatio < 0.35 || areaRatio > 2.85) {
                continue;
            }

            const currentStrongFraction =
                currentRegion.strongPixelCount / currentRegion.area;
            const pastStrongFraction =
                pastRegion.strongPixelCount / pastRegion.area;
            const strengthDifference =
                Math.abs(currentStrongFraction - pastStrongFraction);
            const score =
                centroidShift +
                Math.abs(Math.log(areaRatio)) * 5 +
                strengthDifference * 12 -
                Math.min(currentRegion.motionWeight, pastRegion.motionWeight) /
                    10000;
            if (score < bestScore) {
                bestScore = score;
                bestMatch = { region: pastRegion, centroidShift, areaRatio };
            }
        }

        return bestMatch;
    }

    function calculateRadarMotion(currentAnalysis, pastAnalysis) {
        const currentRegion = [...currentAnalysis.nearbyRegions]
            .sort((a, b) => a.nearestDistance - b.nearestDistance)[0];

        if (!currentRegion || !pastAnalysis) {
            return {
                movementText: "No clear movement detected",
                etaText: "Unable to estimate"
            };
        }

        const match = findMatchingPastRegion(currentRegion, pastAnalysis.regions);
        if (!match) {
            return {
                movementText: "New precipitation detected",
                etaText: "Unable to estimate"
            };
        }

        const distanceChange =
            match.region.nearestDistance - currentRegion.nearestDistance;
        const movementThresholdMiles = 1.5;

        if (distanceChange < -movementThresholdMiles) {
            return {
                movementText: "Moving away",
                etaText: "Unable to estimate"
            };
        }

        if (distanceChange <= movementThresholdMiles) {
            return {
                movementText: "No clear movement detected",
                etaText: "Unable to estimate"
            };
        }

        const movementText =
            `Approaching from ${currentAnalysis.dominantDirection}`;
        const radialSpeed = distanceChange * (60 / radarIntervalMinutes);
        const currentCentroidDistance = Math.hypot(
            currentRegion.centroidEast,
            currentRegion.centroidNorth
        );
        const pastCentroidDistance = Math.hypot(
            match.region.centroidEast,
            match.region.centroidNorth
        );
        const centroidDistanceChange =
            pastCentroidDistance - currentCentroidDistance;
        const highConfidence =
            currentRegion.area >= 8 &&
            match.region.area >= 8 &&
            match.centroidShift >= movementThresholdMiles &&
            match.centroidShift <= 20 &&
            match.areaRatio >= 0.6 &&
            match.areaRatio <= 1.67 &&
            centroidDistanceChange > 0.75 &&
            Math.abs(distanceChange - centroidDistanceChange) <= 5 &&
            radialSpeed >= 5 &&
            radialSpeed <= 80 &&
            currentRegion.nearestDistance >= 3;

        if (!highConfidence) {
            return { movementText, etaText: "Unable to estimate" };
        }

        const etaMinutes =
            (currentRegion.nearestDistance / radialSpeed) * 60;
        if (etaMinutes <= 0 || etaMinutes > 120) {
            return { movementText, etaText: "Unable to estimate" };
        }

        const roundedEta = Math.ceil(etaMinutes / 15) * 15;
        let etaText;

        if (roundedEta >= 75) {
            etaText = "More than 1 hour";
        } else if (roundedEta === 60) {
            etaText = "About 1 hour";
        } else {
            etaText = `About ${roundedEta} minutes`;
        }

        return { movementText, etaText };
    }

    try {
        let currentRadarTime = null, pastRadarTime = null;
        try {
          const response = await fetch(radarService + "?service=WMS&version=1.1.1&request=GetCapabilities");
          if (response.ok) {
            const doc = new DOMParser().parseFromString(await response.text(),"application/xml");
            const layer = [...doc.getElementsByTagName("Layer")].find(l => [...l.children].some(c=>c.localName==="Name" && c.textContent.trim()==="kdvn_sr_bref"));
            const time = layer && [...layer.children].find(c=>["Dimension","Extent"].includes(c.localName) && c.getAttribute("name")==="time" && c.textContent.trim());
            const times = parseRadarTimes(time?.textContent || "",Date.now());
            if (times.length) {
              currentRadarTime = times[times.length-1];
              pastRadarTime = times.filter(t=>currentRadarTime-t>=8*60000 && currentRadarTime-t<=25*60000).sort((a,b)=>Math.abs(currentRadarTime-a-900000)-Math.abs(currentRadarTime-b-900000))[0] ?? null;
              if (pastRadarTime !== null) radarIntervalMinutes = (currentRadarTime-pastRadarTime)/60000;
            }
          }
        } catch (error) { console.warn("Radar timestamps unavailable",error); }
        if (currentRadarTime !== null && Date.now()-currentRadarTime > 30*60000) {
          status.textContent="Radar data stale"; distance.textContent="Unavailable"; movement.textContent="Unavailable"; eta.textContent="Unavailable"; return;
        }
        const [currentResult, pastResult] = await Promise.allSettled([
            loadRadarPixels(currentRadarTime),
            pastRadarTime !== null ? loadRadarPixels(pastRadarTime) : Promise.reject(new Error("Radar frame time unavailable"))
        ]);

        if (currentResult.status !== "fulfilled") {
            throw currentResult.reason;
        }

        const currentAnalysis = analyzeRadarFrame(currentResult.value);
        const pastAnalysis = pastResult.status === "fulfilled"
            ? analyzeRadarFrame(pastResult.value)
            : null;

        if (currentAnalysis.nearbyRegions.length === 0) {
            status.textContent = winterRadar ? "No coherent radar echo (light snow may be missed)" : "No precipitation detected";
            distance.textContent = "None within 50 miles";
            movement.textContent = "No movement to track";
            eta.textContent = "--";
            addStormTimelineItem(
                "RADAR",
                "No coherent precipitation echo detected within 50 miles."
            );
            return;
        }

        const nearestMiles = currentAnalysis.nearestDistance;
        const displayMiles = Math.max(5, Math.round(nearestMiles / 5) * 5);
        const direction = currentAnalysis.dominantDirection;
        const motion = calculateRadarMotion(currentAnalysis, pastAnalysis);

        status.textContent = likelyType === "Precipitation" ? "Nearby precipitation detected" : "Nearby echo · " + likelyType;

        if (currentAnalysis.precipitationOverArea) {
            distance.textContent = "Over the Quad Cities";
            movement.textContent = "Over the area now";
            eta.textContent = "Already here";
            addStormTimelineItem(
                "RADAR",
                "Precipitation detected over the Quad Cities."
            );
        } else {
            distance.textContent = `About ${displayMiles} mi ${direction}`;
            movement.textContent = motion.movementText;
            eta.textContent = pastRadarTime === null ? "Unable to verify frame times" : motion.etaText;
            addStormTimelineItem(
                "RADAR",
                `Precipitation detected about ${displayMiles} mi ${direction}.`
            );
        }
    } catch (error) {
        console.error("Unable to analyze MRMS radar image:", error);
        status.textContent = "Radar unavailable";
        distance.textContent = "--";
        movement.textContent = "Not calculated yet";
        eta.textContent = "--";
    }
}

// ----------------------------
// Watches & Warnings
// ----------------------------

async function updateWarnings() {
    const title = document.getElementById("storm-alert-title");
    const message = document.getElementById("storm-alert-message");
    const box = document.getElementById("storm-alert-box");
    const activeWatches = document.getElementById("storm-active-watches");

    if (!title || !message || !box) return;

    title.textContent = "Checking alerts...";
    message.textContent = "Contacting the National Weather Service.";
    box.style.borderLeft = "6px solid #808080";

    try {
        if (typeof fetchLocalFitzAlerts !== "function") {
            throw new Error("Shared NWS alert engine is unavailable.");
        }

        const alertResult = await fetchLocalFitzAlerts();
        if (alertResult.source === "unavailable") {
            throw new Error("NWS alert request failed.");
        }

        const localAlerts = alertResult.alerts;


        if (activeWatches) {
            activeWatches.textContent = localAlerts.length;
        }

        if (localAlerts.length === 0) {
            title.textContent = alertResult.source === "cache" ? "No Cached Active Alerts · verify NWS" : "No Active Warnings";
            message.textContent =
                "No NWS watches or warnings for the Quad Cities region.";
            box.style.borderLeft = "6px solid #24d324";
            return;
        }

title.textContent = `${alertResult.source === "cache" ? "Cached" : "Active"} Alerts (${localAlerts.length})`;

message.innerHTML = localAlerts
    .map(alert => {
        const details = alert.properties;

        return `
            <div class="storm-alert-item">
                <strong>${winterAlertIcon(details.event) || ""} ${details.event || "Weather Alert"}</strong>
                <span>${details.areaDesc || "Quad Cities region"}</span>
            </div>
        `;
    })
    .join("");

box.style.borderLeft = "6px solid #e53935";

        box.style.borderLeft = "6px solid #e53935";

addStormTimelineItem(
    "ALERT",
    localAlerts[0].properties?.event || "Active NWS weather alert."
);

    } catch (error) {
        console.error("Unable to load NWS alerts:", error);

        title.textContent = "Alerts Unavailable";
        message.textContent =
            "Unable to contact the National Weather Service.";
        box.style.borderLeft = "6px solid #808080";
    }
}
// ----------------------------
// Page Startup and Refresh
// ----------------------------
const refreshButton = document.querySelector(".refresh-button");
const STORM_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
let stormRefreshInProgress = false;

async function refreshStormCenter(showSpinner = false) {
  if (stormRefreshInProgress) return;

  stormRefreshInProgress = true;
  if (showSpinner) refreshButton?.classList.add("spinning");

  try {
    try {
      await fetchWeatherData();
    } catch (error) {
      console.error("Unable to refresh the storm forecast:", error);
    }

    updateStormStatusFromCache();
    await Promise.all([updateRadarAwareness(), updateWarnings()]);
  } catch (error) {
    console.error("Unable to refresh the Storm Center:", error);
  } finally {
    stormRefreshInProgress = false;
    if (showSpinner) refreshButton?.classList.remove("spinning");
  }
}

updateStormStatusFromCache();
refreshStormCenter();
refreshButton?.addEventListener("click", () => refreshStormCenter(true));
setInterval(refreshStormCenter, STORM_REFRESH_INTERVAL_MS);
