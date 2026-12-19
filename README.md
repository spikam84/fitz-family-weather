# fitz-family-weather
Personal family weather dashboard for the Quad Cities with activity recommendations, storm tracking, outdoor planning, and Storm Center.
 
## v1.5.0 — Winter Weather (development)
- Complete winter weather code coverage, snowfall estimates and snow depth in inches, separate rainfall / total precipitation labels.
- Conditional Winter Weather card, winter alert icons and county/zone matching, snowfall and ice-aware family activity guidance.
- Local Davenport reflectivity radar still tracks coherent precipitation echoes. Winter forecast context permits cautious use of weaker returns; reflectivity does not establish precipitation type at the surface. ETA is withheld when frame times or movement cannot be verified; actual arrival and road/river ice are not measured by this app.
- Garden mode recognizes potential freezing/snow cover, and liquid rainfall is separate from snowfall. Boating guidance does not verify water temperature or ice conditions.
- Data source: Open-Meteo forecast (not a measured snow depth or road condition); NWS alerts are official. Missing values are unavailable rather than assumed zero. Follow official NWS guidance.

### Test
Run `node --test tests/winter.test.cjs` from the repository root. Fixtures cover unit conversions, mixed precipitation, activity scores, alert geography/flood regression, verified radar timestamps, winter/summer/offline status. Browser rendering and live API/radar checks are required before merging.
