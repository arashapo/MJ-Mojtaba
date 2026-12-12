import http from "node:http";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { getHistoricalRates } from "dukascopy-node";
import { parseProviderTimestamp, aggregateCandles } from "./market-data.js";

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 8787);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = "Dukascopy public feed via dukascopy-node";
const instruments = {
  eurusd: { pair: "EUR/USD", digits: 5 },
  gbpusd: { pair: "GBP/USD", digits: 5 },
  usdjpy: { pair: "USD/JPY", digits: 3 },
  usdchf: { pair: "USD/CHF", digits: 5 },
  audusd: { pair: "AUD/USD", digits: 5 },
  usdcad: { pair: "USD/CAD", digits: 5 },
  nzdusd: { pair: "NZD/USD", digits: 5 },
  gbpjpy: { pair: "GBP/JPY", digits: 3 }
};
const cache = new Map();
const MAX_HISTORY_DAYS = 366;
const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8" };

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type":"application/json; charset=utf-8",
    "Cache-Control":"no-store",
    "X-Content-Type-Options":"nosniff"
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
  const requestedFrame = (url.searchParams.get("timeframe") || "15m").toLowerCase();
  const dukascopyFrames = { "1m":"m1", "5m":"m5", "15m":"m15", "30m":"m30", "1h":"h1", "2h":"h1", "4h":"h4", "1d":"d1", "1w":"d1", "1mth":"d1" };
  const daysParam = url.searchParams.get("days");
  const requestedDays = daysParam === null ? 7 : Number(daysParam);
  if (!instruments[instrument]) return send(res,400,{error:"جفت‌ارز پشتیبانی نمی‌شود.",source:SOURCE});
  if (!["bid","ask"].includes(side)) return send(res,400,{error:"نوع قیمت باید Bid یا Ask باشد.",source:SOURCE});
  if (!dukascopyFrames[requestedFrame]) return send(res,400,{error:"تایم‌فریم برای Dukascopy پشتیبانی نمی‌شود.",source:SOURCE});
  const fromParam=url.searchParams.get("from"),toParam=url.searchParams.get("to");
  let from,to,days;
  if(fromParam||toParam){
    if(!fromParam||!toParam||!/^\d{4}-\d{2}-\d{2}$/.test(fromParam)||!/^\d{4}-\d{2}-\d{2}$/.test(toParam)) return send(res,400,{error:"تاریخ شروع و پایان باید هر دو با قالب YYYY-MM-DD وارد شوند.",source:SOURCE});
    from=new Date(fromParam+"T00:00:00.000Z");to=new Date(toParam+"T23:59:59.999Z");
    if(!Number.isFinite(from.getTime())||!Number.isFinite(to.getTime())||from.toISOString().slice(0,10)!==fromParam||to.toISOString().slice(0,10)!==toParam||to<from) return send(res,400,{error:"بازه تاریخ نامعتبر است.",source:SOURCE});
    days=Math.ceil((to.getTime()-from.getTime()+1)/86400000);
    if(days>MAX_HISTORY_DAYS) return send(res,400,{error:"بازه تاریخ نمی‌تواند بیشتر از ۳۶۶ روز باشد.",source:SOURCE});
  }else{
    if(!Number.isInteger(requestedDays)||requestedDays<1||requestedDays>MAX_HISTORY_DAYS) return send(res,400,{error:"تعداد روز باید عدد صحیح بین ۱ تا ۳۶۶ باشد.",source:SOURCE});
    days=requestedDays;to=new Date();from=new Date(to.getTime()-days*86400000);
  }
  const intervalMs={"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"1d":86400000,"1w":604800000,"1mth":2629800000}[requestedFrame];
  const requestedPoints=Math.ceil(days*86400000/intervalMs);
  if(fromParam&&toParam&&requestedPoints>5000) return send(res,400,{error:"بازه انتخابی برای این تایم‌فریم بیش از ۵۰۰۰ کندل دارد؛ بازه کوتاه‌تری انتخاب کن.",source:SOURCE});
  const timeframe = dukascopyFrames[requestedFrame];
  const key = instrument+":"+side+":"+timeframe+":"+from.toISOString()+":"+to.toISOString();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.savedAt < 60_000) {
    return send(res,200,{...cached.payload, cache:"memory", fetchedAt:new Date(cached.savedAt).toISOString()});
  }
  try {
    const raw = await getHistoricalRates({
      instrument,
      dates: { from, to },
      timeframe,
      priceType: side,
      format: "json",
      volumes: true,
      volumeUnits: "millions",
      utcOffset: 0,
      ignoreFlats: false,
      batchSize: 1,
      pauseBetweenBatchesMs: 1200,
      requestIntervalMs: 300,
      rateLimitRetryCount: 2,
      retryCount: 3,
      pauseBetweenRetriesMs: 1500,
      wafMode: "auto",
      retryOnEmpty: true,
      failAfterRetryCount: true,
      useCache: true,
      cacheFolderPath: process.env.MJ_CACHE_DIR || path.join(ROOT,".dukascopy-cache")
    });
    const rows = aggregateCandles((Array.isArray(raw) ? raw : []).map(normalizeCandle)
      .filter(c => Number.isFinite(c.timestamp) && [c.open,c.high,c.low,c.close].every(Number.isFinite)
        && c.high >= Math.max(c.open,c.close,c.low) && c.low <= Math.min(c.open,c.close,c.high))
      .sort((a,b) => a.timestamp - b.timestamp), requestedFrame);
    if (!rows.length) return send(res,502,{error:"برای این بازه داده‌ای از منبع دریافت نشد.",source:SOURCE});
    const payload = {
      source: SOURCE,
      pair: instruments[instrument].pair,
      instrument,
      timeframe: requestedFrame.toUpperCase(),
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
    const validationErrors = Array.isArray(error?.validationErrors) ? error.validationErrors : undefined;
    const message = String(error?.message || (validationErrors
      ? validationErrors.map(item => item.message).join("; ")
      : error) || "Unknown Dukascopy error").slice(0, 500);
    const details = {
      name: error?.name || "Error",
      code: error?.code || null,
      status: error?.status || null,
      url: error?.url || null,
      cause: error?.cause?.message || null,
      ...(validationErrors ? { validationErrors } : {})
    };
    console.error("[Dukascopy historical request failed]", { instrument, side, timeframe, days, message, ...details });
    let hint = "جزئیات بیشتر در پنجره PowerShell سرور ثبت شده است.";
    if (details.status === 403 || details.code === "DUKASCOPY_ACCESS_DENIED") {
      hint = "Dukascopy دسترسی این درخواست را رد کرده است؛ اتصال شبکه برقرار است اما فید تاریخی اجازه پاسخ نداده است.";
    } else if (details.status === 429 || details.name === "RateLimitError") {
      hint = "درخواست‌ها به محدودیت تعداد درخواست رسیده‌اند؛ کمی بعد دوباره امتحان کن.";
    } else if (/timeout|socket|network|fetch failed|ECONNRESET/i.test(message)) {
      hint = "ارتباط Node.js با سرور داده ناپایدار یا قطع شده است؛ مسیر شبکه یا پراکسی را بررسی کن.";
    }
    send(res,502,{error:message,details,hint,source:SOURCE,timeframe:requestedFrame.toUpperCase()});
  }
}

const twelveIntervals = new Set(["1min","5min","15min","30min","1h","2h","4h","1day","1week","1month"]);
const twelveCache = new Map();
async function twelveDataCandles(url,res) {
  const pair=(url.searchParams.get("pair")||"EUR/USD").toUpperCase();
  const interval=(url.searchParams.get("interval")||"15min").toLowerCase();
  const allowedPairs=new Set(Object.values(instruments).map(item=>item.pair));
  if(!allowedPairs.has(pair)) return send(res,400,{error:"جفت‌ارز پشتیبانی نمی‌شود."});
  if(!twelveIntervals.has(interval)) return send(res,400,{error:"تایم‌فریم پشتیبانی نمی‌شود."});
  const daysParam=url.searchParams.get("days");
  const requestedDays=daysParam===null?7:Number(daysParam);
  const fromParam=url.searchParams.get("from"),toParam=url.searchParams.get("to");
  let days=requestedDays;
  if(fromParam||toParam){
    if(!fromParam||!toParam||!/^\d{4}-\d{2}-\d{2}$/.test(fromParam)||!/^\d{4}-\d{2}-\d{2}$/.test(toParam)) return send(res,400,{error:"تاریخ شروع و پایان باید هر دو با قالب YYYY-MM-DD وارد شوند."});
    const fromDate=new Date(fromParam+"T00:00:00.000Z"),toDate=new Date(toParam+"T23:59:59.999Z");
    if(!Number.isFinite(fromDate.getTime())||!Number.isFinite(toDate.getTime())||fromDate.toISOString().slice(0,10)!==fromParam||toDate.toISOString().slice(0,10)!==toParam||toDate<fromDate) return send(res,400,{error:"بازه تاریخ نامعتبر است."});
    days=Math.ceil((toDate.getTime()-fromDate.getTime()+1)/86400000);
  }
  if(!Number.isInteger(days)||days<1||days>MAX_HISTORY_DAYS) return send(res,400,{error:"بازه تاریخچه باید حداکثر ۳۶۶ روز باشد."});
  const intervalMs={"1min":60000,"5min":300000,"15min":900000,"30min":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"1day":86400000,"1week":604800000,"1month":2629800000}[interval];
  const requestedPoints=Math.ceil(days*86400000/intervalMs);
  const outputsize=Math.max(1,Math.min(5000,requestedPoints));
  if(fromParam&&toParam&&Math.ceil(days*86400000/intervalMs)>5000)return send(res,400,{error:"بازه انتخابی برای این تایم‌فریم بیش از ۵۰۰۰ کندل دارد؛ بازه کوتاه‌تری انتخاب کن."});
  const apiKey=process.env.TWELVE_DATA_API_KEY;
  if(!apiKey) return send(res,503,{error:"کلید Twelve Data تنظیم نشده است.",hint:"کلید API خود را در تنظیمات برنامه یا متغیر محیطی TWELVE_DATA_API_KEY قرار بده."});
  const cacheKey=pair+":"+interval+":"+outputsize+":"+(fromParam||"")+":"+(toParam||"");
  const cached=twelveCache.get(cacheKey);
  if(cached&&Date.now()-cached.savedAt<60_000) return send(res,200,{...cached.payload,cache:"memory"});
  try {
    const endpoint=new URL("https://api.twelvedata.com/time_series");
    endpoint.searchParams.set("symbol",pair);
    endpoint.searchParams.set("interval",interval);
    if(fromParam&&toParam){
      endpoint.searchParams.set("start_date",fromParam);endpoint.searchParams.set("end_date",toParam);
    }else endpoint.searchParams.set("outputsize",String(outputsize));
    endpoint.searchParams.set("timezone","UTC");
    endpoint.searchParams.set("format","JSON");
    endpoint.searchParams.set("apikey",apiKey);
    const response=await fetch(endpoint,{headers:{"Accept":"application/json"},signal:AbortSignal.timeout(15000)});
    const body=await response.json();
    if(!response.ok||body.status==="error"||body.code) {
      const status=response.status===429?429:502;
      const message=String(body.message||body.msg||"پاسخ نامعتبر از Twelve Data").slice(0,300);
      return send(res,status,{error:message,source:"Twelve Data",providerCode:body.code||null});
    }
    if(!Array.isArray(body.values)) return send(res,502,{error:"پاسخ Twelve Data فاقد کندل معتبر است.",source:"Twelve Data"});
    const candles=body.values.map(row=>{
      const raw=String(row.datetime||"");
      const timestamp=parseProviderTimestamp(raw);
      return {timestamp,open:Number(row.open),high:Number(row.high),low:Number(row.low),close:Number(row.close),volume:row.volume==null?null:Number(row.volume)};
    }).filter(c=>Number.isFinite(c.timestamp)&&[c.open,c.high,c.low,c.close].every(Number.isFinite)).sort((a,b)=>a.timestamp-b.timestamp);
    if(!candles.length) return send(res,502,{error:"برای این نماد و تایم‌فریم کندلی دریافت نشد.",source:"Twelve Data"});
    const payload={source:"Twelve Data",pair,timeframe:interval,timezone:"UTC",fetchedAt:new Date().toISOString(),candles};
    twelveCache.set(cacheKey,{savedAt:Date.now(),payload});
    return send(res,200,payload);
  } catch(error) {
    const timeout=error?.name==="TimeoutError"||error?.name==="AbortError";
    return send(res,502,{error:timeout?"مهلت اتصال به Twelve Data تمام شد.":String(error?.message||error).slice(0,300),source:"Twelve Data"});
  }
}

async function serveStatic(url,res) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname); }
  catch { res.writeHead(400); return res.end("Bad request"); }
  const allowed = new Set(["/index.html","/app.js","/styles.css","/fibonacci.js","/indicators.js","/market-data.js"]);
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
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  if (req.method !== "GET") { res.writeHead(405); return res.end("Method not allowed"); }
  const url = new URL(req.url,"http://127.0.0.1");
  if (url.pathname === "/api/health") return send(res,200,{ok:true,source:SOURCE,timeframes:["1m","5m","15m","30m","1h","2h","4h","1d","1w","1month"],mode:"historical"});
  if (url.pathname === "/api/candles") return candles(url,res);
  if (url.pathname === "/api/twelvedata/candles") return twelveDataCandles(url,res);
  return serveStatic(url,res);
});
server.listen(PORT,HOST,() => {
  console.log("\nMJ Mojtaba — Historical M15 data viewer");
  console.log("Local app: http://" + HOST + ":" + PORT);
  console.log("Data source: " + SOURCE);
  console.log("Mode: historical candles only; no automatic source fallback.\n");
});
