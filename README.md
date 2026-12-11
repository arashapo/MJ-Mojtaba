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
- Drawing tools: crosshair, trend line, horizontal line, ray, rectangle, Fibonacci levels, measure and erase
- Drawing persistence per pair in the current browser profile
- Custom colors for app, panels, chart, tools, watchlist, accent and text
- Optional chart background image, opacity control and local persistence
- Collapsible tool and watchlist panels
- Full-screen chart and responsive layout

## Selecting a data provider and currency pair

Use the **Data source** selector above the chart. The watchlist on the right is rebuilt to show only the major forex pairs listed for that provider.

- **Dukascopy:** seven major USD pairs in the current app. Selecting a pair requests M15 historical data from the local Node.js service.
- **Candl Replay:** EUR/USD, GBP/USD, USD/JPY, GBP/JPY and AUD/USD. Candl's public page lists downloadable OHLC CSV files in UTC, including M15. Choose a pair, download its CSV from the provider's website, then use **Import CSV** in the chart. The app parses the time, open, high, low and close columns and plots the imported candles. This is a manual file import, not a direct API connection.

The Candl CSV importer accepts the published `time,open,high,low,close` column layout. Candl file data is held in the current app session; re-import it after restarting the page.

## Data source

The current automatic source is the historical Dukascopy feed through `dukascopy-node`. The app requests seven days of M15 data and supports Bid and Ask. The API reports the source and UTC range; the interface does not silently substitute demo prices or another provider.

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

This runs JavaScript syntax checks. The live data request still depends on network access to the public data source.

## Windows EXE direction

The browser interface and local data service are kept separate so the same app can later be packaged as a lightweight Windows desktop executable. An EXE has not been built in this version.
