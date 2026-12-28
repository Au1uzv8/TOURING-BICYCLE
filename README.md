# Touring Bicycle — Ride Dashboard

Interactive public web dashboard for the Touring Bicycle Google Sheet.

## Live site

Production URL: **https://au1uzv8.github.io/TOURING-BICYCLE/**

Source repository: **https://github.com/Au1uzv8/TOURING-BICYCLE**

- Source: [TOURING BICYCLE SHEET](https://docs.google.com/spreadsheets/d/18pBEYhG3DxLOx5iX8oXKdhT_NeGJsFrmuKXAGWNm5Cc/edit?gid=868748224#gid=868748224)
- Sheet: `Ride`
- GID: `868748224`
- Range: `A1:R` (18 columns only)
- Hosting: GitHub Pages (static, public)

## Features

- Photo header, with the owner's profile photo used as the brand icon, favicon and PWA icon
- The separate avatar beside the language toggle is intentionally omitted; EN / TH remains the last control in the top bar
- Single TH / EN toggle, remembered in `localStorage`
- Live data from Google Sheets through two parallel transports: public GViz JSONP and the CORS-enabled XLSX export parsed locally with SheetJS
- If an in-app WebView blocks third-party JSONP, the XLSX transport still delivers true live data with identical precision
- Same-origin snapshot fallback in `assets/data/snapshot.js` when both live transports cannot reach Google; the app stays usable and clearly labels the snapshot date
- Snapshot mode shows a non-blocking banner and Retry; a successful retry automatically returns the dashboard to live mode
- Auto refresh every 5 minutes and a manual refresh button
- Year, trip, status and free-text search filters
- Cross-filtering by clicking year bars, status legend, regions and provinces
- KPI cards: distance, elevation gain, trips, next-trip countdown
- Distance × altitude scatter, status/region pulse, yearly distance, province ranking
- Embedded interactive Leaflet route map in the main card: drag to pan, pinch/double-click to zoom, click a route point for a popup
- Selecting a trip from the Trip filter immediately draws its route in the card map; when other filters narrow the data to one trip, that filtered route is shown automatically
- With no trip-focused filter, the card follows the next planned expedition
- "Open full route map" opens the large route dialog for the trip currently shown, with every stop and detailed coordinates
- Pivot Table builder: rows, columns, measures and five detailed filters
- Pivot drill-down dialog with every daily record for the selected group
- CSV export of the current pivot table
- Responsive layout for desktop, tablet and mobile
- Loading, retry, stale-data and empty-filter states
- Mobile refresh icon remains available in the top bar; the snapshot banner also has its own Retry button
- Data-adjustment log dialog

## Data policy

The dashboard **never writes to Google Sheets**. All corrections happen in memory.

Any daily `Distance` above `200 km` is replaced by the mean of all other rows in the same trip (including 0 km rest days). At the snapshot used for this release:

| Ride ID | Date | Original km | Replacement km |
|---|---|---:|---:|
| 104 | 2023-01-15 | 205.00 | 51.65 |
| 114 | 2023-02-27 | 741.45 | 53.65 |
| 153 | 2023-04-07 | 690.55 | 53.65 |

- Raw distance total: 32,223.05 km
- Dashboard distance total: 30,745.00 km
- Elevation is unchanged: 128,741 m
- The replacements use the unrounded trip mean; formatting happens only for display.
- Threshold and default Pivot configuration are in `assets/js/config.js`.

All other fields, coordinates and statuses are read directly from `A:R`.

### A:R field map

| Column | Field | Use |
|---|---|---|
| A | Ride_ID | Stable row key |
| B | Year | Grouping / filter |
| C | Date | Parsed as calendar date (no timezone shift) |
| D | Day | Daily table drill-down |
| E | Trip Name | Trip grouping and filter |
| F | Trip Status | done / plan |
| G | Lodge Type | Pivot dimension and filter |
| H | Lodge | Search and drill-down |
| I | Amphoe | Search and drill-down |
| J | Province | Pivot, ranking and cross-filter |
| K | Region | Pivot, region pulse and cross-filter |
| L | Country | Pivot and filter |
| M | Continents | Search |
| N | Distance | KPIs, charts and outlier policy |
| O | Altitude | KPIs and charts |
| P | Lat/Long | Parsed into latitude / longitude for maps |
| Q | Cycling Type | Pivot and filter |
| R | Remark | Search and drill-down |

## Local preview

No build step is required. Use any static server:

```powershell
python -m http.server 8765 --bind 127.0.0.1 --directory D:\#DEV_BOT\BIKE\dashboard
```

Open `http://127.0.0.1:8765/`.

Opening `index.html` directly also works for preview; a local HTTP server is recommended for consistent browser behaviour.

## Maintenance

- **Data edits:** edit the same Google Sheet `Ride` tab, columns `A:R`. The next load refreshes automatically.
- **New rows:** supported automatically; the dashboard reads all rows returned for `A1:R`.
- **New columns after R:** intentionally ignored. Update the field map, parser and `config.js` first if the data contract changes.
- **Threshold:** change `OUTLIER_DISTANCE_KM` in `assets/js/config.js`.
- **Default pivot view:** change `defaults` in `assets/js/config.js`.
- **Text / labels:** `assets/js/i18n.js`.
- **Colours and spacing:** tokens at the top of `assets/css/app.css`.
- **Refresh fallback snapshot:** run `python D:\#DEV_BOT\BIKE\tools\build_bike_snapshot.py` from the project root, then commit and push `dashboard/assets/data/snapshot.js`. Current fallback snapshot date: 2026-12-28.

## Privacy

The dashboard is public. It exposes planned-trip coordinates in detail, as approved by the owner. The source Sheet must remain viewable by anyone with the link for the public page to refresh. Do not add sensitive personal data to `A:R` without reviewing that exposure.

## Dependencies

- Leaflet 1.9.4 (vendored locally in `assets/vendor/leaflet`)
- SheetJS 0.20.3 mini build (vendored in `assets/vendor/sheetjs`, Apache-2.0 licence included) for reading the Google Sheets XLSX export
- Esri World Dark Gray Base + Reference tiles for the interactive route map
- Google Visualization JSONP endpoint for Sheet reads
- No frontend framework, no build step, no API key stored in the repository

## Testing

QA covers 102 assertions across:

- Baseline KPIs and corrected totals
- TH/EN switching and persisted language
- All filters, search, reset and cross-filter clicks
- Pivot rows, columns, measures, detailed filters, empty state and CSV export
- Drill-down totals and adjustment markers
- Route dialog, nine itinerary stops and Leaflet markers
- Trip-selected map redraw: embedded Leaflet initialize, markers, drag panning, point popup, single-trip filter routing, long-trip compact markers, mobile embedded map
- Data note dialog
- Mobile overflow, mobile pivot, mobile route dialog
- Deep link state, manual refresh, failed-refresh stale state, retry, initial failure screen
- Direct `file://` preview
- Mobile fallback: LINE-style Android UA with GViz blocked loads true live data through XLSX; with both live transports blocked it loads the bundled snapshot, shows the snapshot banner/timestamp, keeps 558 rows and KPIs usable, retries to live, and only shows the fatal loader when both live sources and snapshot are unavailable
