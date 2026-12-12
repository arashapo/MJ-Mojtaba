# MJ-Mojtaba

A lightweight, Persian-first historical market chart workspace. The current build is intentionally a **chart and data viewer**: it does not place orders or provide trade signals.

## Current features

- Dark glass-style responsive interface
- Historical 15-minute (M15) candlestick chart
- Seven major currency pairs: EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD, USD/CAD and NZD/USD
- Bid / Ask selection
- Data-source label, connection status and UTC timestamp
- Volume display when the source provides volume
- RSI (14), calculated from the candles currently loaded
- Drawing tools: crosshair, trend line, horizontal/vertical lines, rays, arrow, rectangle, ellipse, parallel channel, Fibonacci retracement/fan, text, measure and erase
- Per-object drawing controls: line color, width, style, fill color/opacity, text, visibility, lock and delete
- Drawing persistence per pair in the current browser profile
- Custom colors for app, panels, chart, tools, watchlist, accent and text
- Optional chart background image, opacity control and local persistence
- Collapsible tool and watchlist panels
- Full-screen chart and responsive layout

## Selecting a data provider and currency pair

Use the **Data source** selector above the chart. The watchlist on the right is rebuilt to show only the major forex pairs listed for that provider.

- **Dukascopy:** seven major USD pairs in the current app. Selecting a pair requests M15 historical data from the local Node.js service.
- **Candl Replay:** EUR/USD, GBP/USD, USD/JPY, GBP/JPY and AUD/USD. Download an OHLC CSV in UTC and use **Import CSV**. This remains a manual import, not a direct API connection.
- **Twelve Data:** seven major USD pairs with 1m, 5m, 15m, 30m, 1H, 4H, 1D and 1W intervals. The local Node.js server proxies requests so the API key is not exposed in browser code. A Twelve Data API key is required; free-tier quotas and available symbols are controlled by Twelve Data.

The Candl CSV importer accepts `time,open,high,low,close` columns. Candl file data is held in the current app session; re-import it after restarting the page.

### Configure Twelve Data (optional)

Create an API key using Twelve Data's own account dashboard. In PowerShell, set it only in the local server process (do not commit it to GitHub):

```powershell
$env:TWELVE_DATA_API_KEY = "YOUR_TWELVE_DATA_API_KEY"
npm start
```

Restart the server after changing the key. If the variable is absent, the app returns a clear configuration message instead of exposing a key or falling back to sample data. Twelve Data usage is subject to the provider's current rate limits and plan quotas.

## Data source

The current automatic source is the historical Dukascopy feed through `dukascopy-node`. The app requests seven days of M15 data and supports Bid and Ask. Dukascopy currently supplies M15 only in this app. Twelve Data is accessed through `/api/twelvedata/candles` on the local server; it requests the selected interval and keeps the key server-side. No provider is silently substituted.

Candl Replay currently publishes historical candle downloads as CSV. Its published documentation describes the CSV fields, supported markets and timeframes, but this repository does not yet include a verified automated Candl Replay downloader. Therefore the app must not label Candl Replay as connected.

## Run on Windows 11

1. Install Node.js 20 or newer.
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
```

This runs JavaScript syntax checks and Node.js API tests, including provider validation and the missing-key Twelve Data response. A live Twelve Data request requires a valid key and network access; a live browser interaction test is not yet included.

## Windows EXE direction

The browser interface and local data service are kept separate so the same app can later be packaged as a lightweight Windows desktop executable. An EXE has not been built in this version.
