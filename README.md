# fitz-family-weather
Personal family weather dashboard for the Quad Cities with activity recommendations, storm tracking, outdoor planning, and Storm Center.
 
## v1.5.0 — Winter Weather
- Complete winter weather code coverage, snowfall estimates and snow depth in inches, separate rainfall / total precipitation labels.
- Conditional Winter Weather card, winter alert icons and county/zone matching, snowfall and ice-aware family activity guidance.
- Local Davenport reflectivity radar still tracks coherent precipitation echoes. Winter forecast context permits cautious use of weaker returns; reflectivity does not establish precipitation type at the surface. ETA is withheld when frame times or movement cannot be verified; actual arrival and road/river ice are not measured by this app.
- Garden mode recognizes potential freezing/snow cover, and liquid rainfall is separate from snowfall. Boating guidance does not verify water temperature or ice conditions.
- Data source: Open-Meteo forecast (not a measured snow depth or road condition); NWS alerts are official. Missing values are unavailable rather than assumed zero. Follow official NWS guidance.

### Test
Run `node --test tests/winter.test.cjs` from the repository root. Fixtures cover unit conversions, mixed precipitation, activity scores, alert geography/flood regression, verified radar timestamps, winter/summer/offline status. Browser rendering and live API/radar checks are required before merging.

## v1.5.1 — Winter precipitation verification and mobile layout
- Checks KMLI (Moline) and KDVN (Davenport) observations every five minutes while Home is open. Airport snow or ice is a nearby report, never a confirmation at the dashboard location. Reports expire after 75 minutes.
- Reuses the current Open-Meteo data and next-hour snow indicators. The weak-echo check requests four timestamped NOAA KDVN scans in cold conditions and requires coherent, consistent movement within 12 miles. Radar reflectivity does not distinguish snow from clutter or prove precipitation at ground level. Temperature/humidity and forecast thresholds are experimental.
- Winter road risk is an estimate from current/recent modeled moisture, temperature and nearby precipitation, not a measurement of pavement or bridge conditions. Use official road reports.
- No new push alerts. Home exposes source status and timestamps under the evidence disclosure. Existing Storm Center ETA logic is unchanged.
- Storm Center long status labels and metric cards now fit narrow mobile screens; the Home temperature styling is unchanged.
- Verification: 14 automated weather tests passed; 44 responsive status/width layout checks passed; live feeds and the iPhone test were reviewed before release.
- Run `node --test tests/winter.test.cjs tests/precipitation.test.mjs` from the repository root.
