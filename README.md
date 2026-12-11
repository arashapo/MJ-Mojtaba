# MJ-Mojtaba

A dark, glassmorphism-style forex charting workspace inspired by professional trading terminals.

## Project direction

- Dark, professional interface with translucent glass panels
- Central chart workspace
- Collapsible drawing toolbar
- Watchlist panel for currency pairs
- Top toolbar for symbol and timeframe selection
- Lightweight web-first implementation

## Development plan

1. Build the responsive interface using sample data.
2. Add chart interactions and drawing tools.
3. Add currency-pair watchlists and timeframe controls.
4. Integrate reliable market data sources after the UI is established.

## Status

Initial repository setup.


## M15 historical data mode

The app runs as a lightweight local Node.js service and requests historical 15-minute candles from the public Dukascopy feed through `dukascopy-node`.

### Run on Windows

1. Install Node.js 20 or newer.
2. Open PowerShell in the project folder.
3. Run:

```powershell
npm install
npm start
```

4. Open `http://127.0.0.1:8787`.

The chart is fixed to M15 for this version. Choose a currency pair and Bid or Ask. The source and UTC timestamp of the latest returned candle are shown on the chart. The service requests a seven-day historical window, keeps a short in-memory cache, and uses the library's local disk cache. It does not silently switch data sources.

**Important:** GitHub Pages is a static host and cannot run the Node.js data service. For actual data, use the local address above. If you open the GitHub Pages preview without the local service, the app will clearly show that the data service is offline rather than displaying sample prices.

This version is a historical data viewer; it does not provide trading signals or place orders.
