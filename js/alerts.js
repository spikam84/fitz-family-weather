// Fitz Family Weather HQ - Local NWS alerts and navigation badge
const FITZ_ALERT_COUNTIES = {
  IA: ["Scott", "Muscatine", "Clinton", "Louisa"],
  IL: ["Rock Island", "Henry", "Mercer"]
};
const FITZ_ALERT_CACHE_KEY = "fitzLocalAlerts";
const FITZ_ALERT_CACHE_TIME_KEY = "fitzLocalAlertsTime";

function normalizeAlertArea(area) {
  return area
    .trim()
    .replace(/\s+(County|Parish)$/i, "")
    .split(",")[0]
    .trim();
}

// NWS Quad Cities county/FIPS and public forecast zones:
// https://www.weather.gov/dvn/aboutus
const FITZ_ALERT_IDS = {
  Scott: ["019163","IAC163","IAZ068"],
  Muscatine: ["019139","IAC139","IAZ067"],
  Clinton: ["019045","IAC045","IAZ066"],
  Louisa: ["019115","IAC115","IAZ078"],
  "Rock Island": ["017161","ILC161","ILZ015"],
  Henry: ["017073","ILC073","ILZ016"],
  Mercer: ["017131","ILC131","ILZ024"]
};
function alertIdAreas(alert) {
  const details = alert.properties || {};
  const ids = [...(details.geocode?.SAME || []), ...(details.geocode?.UGC || []),
    ...(details.affectedZones || []).map(url=>url.split("/").pop())];
  return (FITZ_ALERT_COUNTIES[alert.sourceState] || []).filter(area =>
    FITZ_ALERT_IDS[area]?.some(id=>ids.includes(id)));
}
function isLocalFitzAlert(alert) {
  return getLocalAlertAreas(alert).length > 0;
}
function winterAlertIcon(event = "") {
  if (/blizzard|snow squall|ice storm|winter storm warning|extreme cold warning/i.test(event)) return "🚨";
  if (/freezing|ice|freeze|frost/i.test(event)) return "🧊";
  if (/cold/i.test(event)) return "🥶";
  if (/winter|snow/i.test(event)) return "🌨️";
  return null;
}
function alertPriority(alert) {
  const p=alert.properties || {};
  return ({Extreme:4,Severe:3,Moderate:2,Minor:1}[p.severity] || 0)*100 +
    ( /warning/i.test(p.event || "") ? 20 : /watch/i.test(p.event || "") ? 10 : 0 );
}
function getNwsWatchNumber(alert) {
  const details = alert.properties || {};
  const searchableText = [
    details.event,
    details.headline,
    details.description,
    details.parameters?.VTEC?.join(" ")
  ].filter(Boolean).join(" ");

  const match = searchableText.match(/\bwatch\s+(\d+)\b/i);
  return match ? match[1] : null;
}

function getLocalAlertAreas(alert) {
  const allowed = FITZ_ALERT_COUNTIES[alert.sourceState] || [];

  const named = (alert.properties?.areaDesc || "")
    .split(";")
    .map(area => ({
      normalized: normalizeAlertArea(area),
      display: area.trim()
    }))
    .filter(area => allowed.includes(area.normalized));
  for (const area of alertIdAreas(alert)) if (!named.some(n=>n.normalized===area)) named.push({normalized:area,display:area+", "+alert.sourceState});
  return named;
}

function consolidateFitzAlerts(alerts) {
  const consolidated = new Map();

  alerts.forEach(alert => {
    const details = alert.properties || {};
    const watchNumber = /watch/i.test(details.event || "")
      ? getNwsWatchNumber(alert)
      : null;
    const key = watchNumber
      ? [
          (details.event || "Weather Watch").toLowerCase(),
          watchNumber,
          details.expires || details.ends || ""
        ].join("|")
      : alert.id || [
          details.event || "Weather Alert",
          details.areaDesc || "",
          details.expires || details.ends || ""
        ].join("|");

    if (!consolidated.has(key)) {
      const localAreas = getLocalAlertAreas(alert);
      consolidated.set(key, {
        ...alert,
        properties: {
          ...details,
          areaDesc: localAreas.map(area => area.display).join("; "),
          fitzWatchNumber: watchNumber
        },
        fitzLocalAreas: localAreas
      });
      return;
    }

    const existing = consolidated.get(key);
    const combinedAreas = [
      ...(existing.fitzLocalAreas || []),
      ...getLocalAlertAreas(alert)
    ];
    const uniqueAreas = [...new Map(
      combinedAreas.map(area => [
        `${area.normalized}|${area.display.split(",").pop()?.trim() || ""}`,
        area
      ])
    ).values()];

    existing.fitzLocalAreas = uniqueAreas;
    existing.properties.areaDesc = uniqueAreas
      .map(area => area.display)
      .join("; ");
  });

  return [...consolidated.values()].sort((a,b)=>alertPriority(b)-alertPriority(a));
}

async function fetchLocalFitzAlerts() {
  try {
    const responses = await Promise.all([
      fetch("https://api.weather.gov/alerts/active?area=IA"),
      fetch("https://api.weather.gov/alerts/active?area=IL")
    ]);

    if (responses.some(response => !response.ok)) {
      throw new Error("NWS alert request failed");
    }

    const [iowaData, illinoisData] = await Promise.all(
      responses.map(response => response.json())
    );

    const alerts = [
      ...(iowaData.features || []).map(alert => ({ ...alert, sourceState: "IA" })),
      ...(illinoisData.features || []).map(alert => ({ ...alert, sourceState: "IL" }))
    ].filter(isLocalFitzAlert);

    const exactAlerts = [...new Map(
      alerts.map(alert => [
        alert.id || `${alert.properties?.event}-${alert.properties?.areaDesc}`,
        alert
      ])
    ).values()];
    const consolidatedAlerts = consolidateFitzAlerts(exactAlerts);

    localStorage.setItem(FITZ_ALERT_CACHE_KEY, JSON.stringify(consolidatedAlerts));
    localStorage.setItem(FITZ_ALERT_CACHE_TIME_KEY, new Date().toISOString());

    return { alerts: consolidatedAlerts, source: "live", updatedAt: new Date() };
  } catch (error) {
    console.error("Unable to load NWS alerts:", error);
    const cached = localStorage.getItem(FITZ_ALERT_CACHE_KEY);
    const cachedTime = localStorage.getItem(FITZ_ALERT_CACHE_TIME_KEY);

    if (cached) {
      return {
        alerts: JSON.parse(cached).filter(a => { const expiry = Date.parse(a.properties?.expires || a.properties?.ends); return !Number.isFinite(expiry) || expiry > Date.now(); }),
        source: "cache",
        updatedAt: cachedTime ? new Date(cachedTime) : null
      };
    }

    return { alerts: [], source: "unavailable", updatedAt: null };
  }
}

function setAlertBadge(count, unavailable = false) {
  document.querySelectorAll(".alert-badge").forEach(badge => {
    if (unavailable) {
      badge.textContent = "!";
      badge.classList.add("show", "unavailable");
      return;
    }

    badge.classList.remove("unavailable");
    badge.textContent = count > 9 ? "9+" : String(count);
    badge.classList.toggle("show", count > 0);
  });

  document.querySelectorAll('a[href="alerts.html"]').forEach(link => {
    link.setAttribute(
      "aria-label",
      unavailable
        ? "Alerts unavailable"
        : count === 0
          ? "Alerts, none active"
          : `Alerts, ${count} active`
    );
  });
}

function addAlertDetail(parent, label, value) {
  if (!value) return;
  const row = document.createElement("div");
  const labelElement = document.createElement("span");
  const valueElement = document.createElement("strong");
  labelElement.textContent = label;
  valueElement.textContent = value;
  row.append(labelElement, valueElement);
  parent.appendChild(row);
}

function formatAlertTime(value) {
  if (!value) return "Not listed";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not listed";
  return date.toLocaleString([], {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit"
  });
}

function renderAlertsPage(result) {
  const status = document.getElementById("alerts-status");
  const summary = document.getElementById("alerts-summary");
  const updated = document.getElementById("alerts-updated");
  const list = document.getElementById("alerts-list");
  if (!status || !summary || !updated || !list) return;

  list.replaceChildren();

  if (result.source === "unavailable") {
    status.textContent = "UNAVAILABLE";
    status.className = "alerts-status unavailable";
    summary.textContent = "The National Weather Service could not be reached.";
    updated.textContent = "No cached alert information is available.";
    return;
  }

  const count = result.alerts.length;
  status.textContent = result.source === "cache" ? `${count} CACHED · VERIFY NWS` : count ? `${count} ACTIVE` : "ALL CLEAR";
  status.className = count ? "alerts-status active-alerts" : "alerts-status all-clear";
  summary.textContent = count
    ? "Active NWS alerts affecting the Quad Cities area."
    : "No active NWS watches, warnings, or advisories for the local area.";
  updated.textContent = result.updatedAt
    ? `${result.source === "cache" ? "Cached" : "Updated"} ${result.updatedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
    : "";

  if (!count) {
    const empty = document.createElement("div");
    empty.className = "alerts-empty";
    empty.innerHTML = "<span>✅</span><strong>No active local alerts</strong><p>We’ll keep watching Scott, Muscatine, Clinton, Louisa, Rock Island, Henry, and Mercer counties.</p>";
    list.appendChild(empty);
    return;
  }

  result.alerts.forEach(alert => {
    const details = alert.properties || {};
    const card = document.createElement("article");
    card.className = `alert-card severity-${(details.severity || "unknown").toLowerCase()}`;

    const header = document.createElement("header");
    const icon = document.createElement("span");
    const heading = document.createElement("div");
    const title = document.createElement("h2");
    const headline = document.createElement("p");
    icon.className = "alert-card-icon";
    icon.textContent = winterAlertIcon(details.event) || (details.severity === "Extreme" || details.severity === "Severe" ? "🚨" : "⚠️");
    title.textContent = details.event || "Weather Alert";
    headline.textContent = details.headline || "National Weather Service alert";
    heading.append(title, headline);
    header.append(icon, heading);

    const facts = document.createElement("div");
    facts.className = "alert-facts";
    addAlertDetail(facts, "Area", details.areaDesc || "Quad Cities region");
    addAlertDetail(facts, "Severity", details.severity || "Not listed");
    addAlertDetail(facts, "Urgency", details.urgency || "Not listed");
    addAlertDetail(facts, "Expires", formatAlertTime(details.expires || details.ends));

    const description = document.createElement("p");
    description.className = "alert-description";
    description.textContent = details.description || "See the National Weather Service for details.";

    card.append(header, facts, description);

    if (details.instruction) {
      const instruction = document.createElement("div");
      instruction.className = "alert-instruction";
      const instructionTitle = document.createElement("strong");
      const instructionText = document.createElement("p");
      instructionTitle.textContent = "What to do";
      instructionText.textContent = details.instruction;
      instruction.append(instructionTitle, instructionText);
      card.appendChild(instruction);
    }

    list.appendChild(card);
  });
}

async function updateFitzAlerts() {
  const result = await fetchLocalFitzAlerts();
  setAlertBadge(result.alerts.length, result.source === "unavailable");
  renderAlertsPage(result);
  return result;
}

updateFitzAlerts();

const alertsRefreshButton = document.querySelector(".alerts-refresh");
if (alertsRefreshButton) {
  alertsRefreshButton.addEventListener("click", async () => {
    alertsRefreshButton.classList.add("spinning");
    await updateFitzAlerts();
    alertsRefreshButton.classList.remove("spinning");
  });
}
