import http from "node:http";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { getHistoricalRates } from "dukascopy-node";

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const ROOT = process.cwd();
const SOURCE = "Dukascopy public feed via dukascopy-node";
const instruments = {
  eurusd: { pair: "EUR/USD", digits: 5 },
  gbpusd: { pair: "GBP/USD", digits: 5 },
  usdjpy: { pair: "USD/JPY", digits: 3 },
  usdchf: { pair: "USD/CHF", digits: 5 },
  audusd: { pair: "AUD/USD", digits: 5 },
  usdcad: { pair: "USD/CAD", digits: 5 },
  nzdusd: { pair: "NZD/USD", digits: 5 }
};
const cache = new Map();
const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8" };

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type":"application/json; charset=utf-8",
    "Cache-Control":"no-store",
    "Access-Control-Allow-Origin":"*",
    "Access-Control-Allow-Methods":"GET, OPTIONS",
    "Access-Control-Allow-Headers":"Content-Type"
  });
  res.end(JSON.stringify(body));
}
function normalizeCandle(row) {
  if (Array.isArray(row)) {
    return { timestamp:Number(row[0]), open:Number(row[1]), high:Number(row[2]), low:Number(row[3]), close:Number(row[4]), volume:row[5] == null ? null : Number(row[5]) };
  }
  return { timestamp:Number(row.timestamp), open:Number(row.open), high:Number(row.high), low:Number(row.low), close:Number(row.close), volume:row.volume == null ? null : Number(row.volume) };
}
async function candles(url, res) {
  const instrument = (url.searchParams.get("pair") || "eurusd").toLowerCase();
  const side = (url.searchParams.get("side") || "bid").toLowerCase();
  const requestedDays = Number(url.searchParams.get("days") || 7);
  const days = Number.isFinite(requestedDays) ? Math.min(14, Math.max(1, Math.floor(requestedDays))) : 7;
  if (!instruments[instrument]) return send(res,400,{error:"جفت‌ارز پشتیبانی نمی‌شود.",source:SOURCE});
  if (!["bid","ask"].includes(side)) return send(res,400,{error:"نوع قیمت باید Bid یا Ask باشد.",source:SOURCE});

  const key = instrument + ":" + side + ":" + days;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.savedAt < 60_000) {
    return send(res,200,{...cached.payload, cache:"memory", fetchedAt:new Date(cached.savedAt).toISOString()});
  }

  const to = new Date();
  const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
  try {
    const raw = await getHistoricalRates({
      instrument,
      dates: { from, to },
      timeframe: "m15",
      priceType: side,
      format: "json",
      volumes: true,
      volumeUnits: "millions",
      utcOffset: 0,
      ignoreFlats: false,
      batchSize: 2,
      pauseBetweenBatchesMs: 900,
      requestIntervalMs: 150,
      rateLimitRetryCount: 2,
      retryCount: 1,
      pauseBetweenRetriesMs: 900,
      retryOnEmpty: true,
      failAfterRetryCount: true,
      useCache: true,
      cacheFolderPath: path.join(ROOT,".dukascopy-cache")
    });
    const rows = (Array.isArray(raw) ? raw : []).map(normalizeCandle)
      .filter(c => Number.isFinite(c.timestamp) && [c.open,c.high,c.low,c.close].every(Number.isFinite))
      .sort((a,b) => a.timestamp - b.timestamp);
    if (!rows.length) return send(res,502,{error:"برای این بازه داده‌ای از منبع دریافت نشد.",source:SOURCE});
    const payload = {
      source: SOURCE,
      pair: instruments[instrument].pair,
      instrument,
      timeframe: "M15",
      side: side.toUpperCase(),
      timezone: "UTC",
      fetchedAt: new Date().toISOString(),
      from: from.toISOString(),
      to: to.toISOString(),
      candles: rows
    };
    cache.set(key,{savedAt:Date.now(),payload});
    send(res,200,payload);
  } catch (error) {
    send(res,502,{error:String(error?.message || error).slice(0,500),source:SOURCE});
  }
}
async function serveStatic(url,res) {
  let pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const allowed = new Set(["/index.html","/app.js","/styles.css"]);
  if (!allowed.has(pathname)) { res.writeHead(404); return res.end("Not found"); }
  try {
    const file = await readFile(path.join(ROOT,pathname.slice(1)));
    res.writeHead(200,{"Content-Type":mime[path.extname(pathname)] || "application/octet-stream","Cache-Control":"no-cache"});
    res.end(file);
  } catch {
    res.writeHead(404); res.end("File not found");
  }
}
const server = http.createServer(async (req,res) => {
  if (req.method === "OPTIONS") { res.writeHead(204,{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type"}); return res.end(); }
  if (req.method !== "GET") { res.writeHead(405); return res.end("Method not allowed"); }
  const url = new URL(req.url,"http://127.0.0.1");
  if (url.pathname === "/api/health") return send(res,200,{ok:true,source:SOURCE,timeframe:"M15",mode:"historical"});
  if (url.pathname === "/api/candles") return candles(url,res);
  return serveStatic(url,res);
});
server.listen(PORT,HOST,() => {
  console.log("\nMJ Mojtaba — Historical M15 data viewer");
  console.log("Local app: http://" + HOST + ":" + PORT);
  console.log("Data source: " + SOURCE);
  console.log("Mode: historical candles only; no automatic source fallback.\n");
});
