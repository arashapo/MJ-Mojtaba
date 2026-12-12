# MJ-Mojtaba

A lightweight, Persian-first historical market chart workspace. The current build is intentionally a **chart and data viewer**: it does not place orders or provide trade signals.

## Current features

The repair status and remaining external dependencies are tracked in [the Persian repair tracker](docs/REPAIR_TRACKER_FA.md).

- Dark glass-style responsive interface
- Historical candlestick charts with 1m, 5m, 15m, 30m, 1H, 2H, 4H, 1D, 1W and 1M intervals
- Candlestick, OHLC bar, line and area chart styles
- Zoom controls, independent mouse-wheel X/Y zoom, horizontal and vertical panning, and quick history presets and a custom start/end date range up to one year
- Eight major currency pairs: EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD, USD/CAD, NZD/USD and GBP/JPY
- Bid / Ask selection
- Data-source label, connection status and UTC timestamp
- Volume display when the source provides volume
- RSI (14), SMA (20), EMA (20), Bollinger Bands and MACD (12, 26, 9), calculated from loaded candles
- Drawing tools: crosshair, trend line, horizontal/vertical lines, rays, arrow, rectangle, ellipse, parallel channel, Fibonacci retracement/fan/extension, text, measure and erase
- Per-object drawing controls: line color, width, style, fill color/opacity, text, visibility, lock and delete
- Drawing persistence per pair with timestamp/price anchors, plus JSON import/export
- Per-object style controls, visibility and lock state
- Custom colors for app, panels, chart, tools, watchlist, accent and text
- Optional chart background image, opacity control and local persistence
- Collapsible tool and watchlist panels
- Full-screen chart and responsive layout

## Selecting a data provider and currency pair

Use the **Data source** selector above the chart. The watchlist on the right is rebuilt to show only the major forex pairs listed for that provider. Use its refresh control to fetch independent daily quotes for every listed pair.

- **Dukascopy:** eight major pairs, Bid/Ask prices, and 1m, 5m, 15m, 30m, 1H, 2H, 4H, 1D, 1W and 1M historical intervals (2H, weekly and monthly bars are aggregated from source candles).
- **Candl Replay:** EUR/USD, GBP/USD, USD/JPY, GBP/JPY and AUD/USD. Download an OHLC CSV in UTC and use **Import CSV**. This remains a manual import, not a direct API connection.
- **Twelve Data:** eight major pairs with 1m, 5m, 15m, 30m, 1H, 2H, 4H, 1D, 1W and 1M intervals. The local Node.js server proxies requests. The Windows app stores the API key using Windows-backed Electron safeStorage encryption; the key is never written into the browser's localStorage or GitHub.

The Candl CSV importer accepts `time,open,high,low,close` columns, optional `volume`, ISO timestamps or Unix timestamps (seconds/milliseconds), UTF-8 BOM and quoted CSV cells. Higher intervals are aggregated from the imported candles when the source resolution permits it. Imported CSV remains in the current app session; re-import it after restarting the page.

### Configure Twelve Data (optional)

Create an API key using Twelve Data's own account dashboard. In PowerShell, set it only in the local server process (do not commit it to GitHub):

```powershell
$env:TWELVE_DATA_API_KEY = "YOUR_TWELVE_DATA_API_KEY"
npm start
```

Restart the server after changing the key. In the Windows EXE, open Settings → Data Sources to save the key encrypted with the Windows account. If the variable is absent, the app returns a clear configuration message instead of exposing a key or falling back to sample data. Twelve Data usage is subject to the provider's current rate limits and plan quotas.

## Data source

The automatic Dukascopy source uses `dukascopy-node`; its supported intervals include 2H and 1M aggregated from H1 and D1 data. Quick history presets and a custom start/end date range are supported up to 366 days. Custom ranges are capped at 5,000 candles per request. Twelve Data is accessed through `/api/twelvedata/candles` on the local server; it requests the selected interval and history range; custom ranges use start_date/end_date and are limited to 5,000 candles and keeps the key server-side. No provider is silently substituted.

Candl Replay currently publishes historical candle downloads as CSV. Its published documentation describes the CSV fields, supported markets and timeframes, but this repository does not yet include a verified automated Candl Replay downloader. Therefore the app must not label Candl Replay as connected.

## Run on Windows 11

1. Install Node.js 22.12 or newer (required by the desktop build tools).
2. Download or clone this repository.
3. Open PowerShell in the project folder.
4. Run:

```powershell
npm install
npm start
```

5. Open **http://127.0.0.1:8787**.

The local Node.js service must remain open while using the app. GitHub Pages can preview the static interface, but it cannot run the local data service.

## Checks

```powershell
npm test
npm run test:ui
```

This runs syntax checks and Node.js API regression tests. Browser interaction tests run separately with `npm run test:ui` and Playwright; they cover chart controls, settings, drawing persistence, CSV import and interval changes. Live Twelve Data requests still require a valid key and network access.

## Windows desktop EXE

The Electron desktop shell starts the local data service automatically. It includes a Windows installer and a portable EXE build. GitHub Actions builds both on Windows; download the latest `MJ-Mojtaba-Windows-EXE` artifact from the successful [Windows EXE workflow](https://github.com/arashapo/MJ-Mojtaba/actions/workflows/windows-exe.yml). The build artifact is retained for 14 days. The desktop build is a chart/data viewer only: it does not connect to a broker, place orders or generate trade signals.
