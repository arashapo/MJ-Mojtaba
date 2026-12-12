import { DEFAULT_FIBONACCI_LEVELS } from "./fibonacci.js";
import { sma, ema, bollinger, macd } from "./indicators.js";

(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const canvas = $("#chartCanvas");
  const ctx = canvas.getContext("2d");
  const toast = $("#toast");
  let activeTool = "cursor";
  let activeFrame = "15m";
  let activePair = "EUR/USD";
  let toastTimer;
  let chartData = [];
  let visibleCount = 180;
  let chartOffset = 0;
  let spaceHeld = false;
  let isPanning = false;
  let panStartX = 0;
  let panStartOffset = 0;
  let priceScale = null;
  let isPricePanning = false;
  let panStartY = 0;
  let panStartPriceScale = null;
  let rsiPeriod = Math.max(2,Math.min(50,Number(localStorage.getItem("mj-rsi-period")||14)));
  let currentSide = "bid";
  let historyDays = Math.max(1,Math.min(366,Number(localStorage.getItem("mj-history-days")||7)));
  let historyFrom=localStorage.getItem("mj-history-from")||"",historyTo=localStorage.getItem("mj-history-to")||"";
  let activeSource = ["candl","twelveData"].includes(localStorage.getItem("mj-data-source")) ? localStorage.getItem("mj-data-source") : "dukascopy";
  const candlCsvByPair = new Map();
  const watchlistQuoteCache = new Map();
  let drawings = [];
  let draftPoint = null;
  let pointerPosition = null;
  let fetchController = null;
  const API_BASE = "";

  const pairs = {
    "EUR/USD": {label:"یورو / دلار",symbol:"€",instrument:"eurusd",digits:5},
    "GBP/USD": {label:"پوند / دلار",symbol:"£",instrument:"gbpusd",digits:5},
    "USD/JPY": {label:"دلار / ین",symbol:"¥",instrument:"usdjpy",digits:3},
    "USD/CHF": {label:"دلار / فرانک",symbol:"₣",instrument:"usdchf",digits:5},
    "AUD/USD": {label:"دلار استرالیا",symbol:"A",instrument:"audusd",digits:5},
    "USD/CAD": {label:"دلار کانادا",symbol:"C",instrument:"usdcad",digits:5},
    "NZD/USD": {label:"دلار نیوزیلند",symbol:"N",instrument:"nzdusd",digits:5},
    "GBP/JPY": {label:"پوند / ین",symbol:"£¥",instrument:"gbpjpy",digits:3}
  };
  const sourcePairs = {
    dukascopy: ["EUR/USD","GBP/USD","USD/JPY","USD/CHF","AUD/USD","USD/CAD","NZD/USD","GBP/JPY"],
    candl: ["EUR/USD","GBP/USD","USD/JPY","GBP/JPY","AUD/USD"],
    twelveData: ["EUR/USD","GBP/USD","USD/JPY","USD/CHF","AUD/USD","USD/CAD","NZD/USD","GBP/JPY"]
  };
  const frameNames = {"1m":"۱ دقیقه","5m":"۵ دقیقه","15m":"۱۵ دقیقه","30m":"۳۰ دقیقه","1H":"۱ ساعت","2H":"۲ ساعت","4H":"۴ ساعت","1D":"روزانه","1W":"هفتگی","1M":"ماهانه"};
  function notify(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
  }
  function setConnection(state, message) {
    const label=$("#connectionLabel"), dot=$("#connectionDot");
    if(label) label.textContent=message;
    if(dot){dot.style.background=state==="ok"?"#43e0b0":state==="loading"?"#e6b85c":"#ff8298";dot.style.boxShadow=state==="ok"?"0 0 10px #43e0b088":"none";}
  }
  function priceText(value){return Number(value).toFixed(pairs[activePair].digits);}
  function updatePairNumbers(){
    const row=$$('.pair-row').find(item=>item.dataset.pair===activePair);
    if(!chartData.length){
      $("#price").textContent="—";$("#change").textContent="بدون داده";
      $("#openVal").textContent=$("#highVal").textContent=$("#lowVal").textContent=$("#closeVal").textContent="—";
      if(row){row.querySelector("strong").textContent="—";row.querySelector("em").textContent="—";}
      return;
    }
    const last=chartData[chartData.length-1],prev=chartData.length>1?chartData[chartData.length-2]:last;
    const pct=prev.close?((last.close-prev.close)/prev.close)*100:0;
    $("#price").textContent=priceText(last.close);
    $("#change").textContent=(pct>=0?"+":"")+pct.toFixed(4)+"% · کندل قبلی";
    $("#change").className=pct>=0?"positive":"down";
    $("#openVal").textContent=priceText(last.open);$("#highVal").textContent=priceText(last.high);
    $("#lowVal").textContent=priceText(last.low);$("#closeVal").textContent=priceText(last.close);
    if(row){row.querySelector("strong").textContent=priceText(last.close);row.querySelector("em").textContent=(pct>=0?"+":"")+pct.toFixed(3)+"%";row.querySelector("em").className=pct>=0?"up":"down";}
  }
  function showCandlData(pair){
    const rawCandles=candlCsvByPair.get(pair)||[];
    let candles=rawCandles.length?resampleCandles(rawCandles,activeFrame):[];
    if(historyFrom&&historyTo){const from=Date.parse(historyFrom+"T00:00:00Z"),to=Date.parse(historyTo+"T23:59:59.999Z");candles=candles.filter(row=>row.timestamp>=from&&row.timestamp<=to);}
    chartData=candles;
    updatePairNumbers();drawChart();drawVolume();drawRsi();
    $("#dataSource").textContent="Candl Replay · CSV";
    if(!candles.length){
      $("#dataStatus").textContent="فایل CSV این جفت‌ارز را بارگذاری کن";
      $("#lastCandleTime").textContent="آخرین کندل: —";
      $("#chartTooltip").textContent="ابتدا CSV مربوط به "+pair+" را از Candl وارد کن";
      setConnection("loading","در انتظار فایل CSV");
      return;
    }
    const latest=candles[candles.length-1];
    const stamp=new Date(latest.timestamp).toISOString().replace("T"," ").slice(0,16);
    $("#dataStatus").textContent=candles.length+" کندل · آخرین کندل "+stamp+" UTC";
    $("#lastCandleTime").textContent="آخرین کندل: "+stamp+" UTC";
    $("#chartTooltip").textContent="Candl Replay · CSV · "+frameNames[activeFrame]+" · UTC";
    setConnection("ok","فایل تاریخی بارگذاری شد");
  }
  function historyRangeQuery(){return historyFrom&&historyTo?"&from="+encodeURIComponent(historyFrom)+"&to="+encodeURIComponent(historyTo):"";}
  async function loadPairData(){
    if(activeSource==="candl"){showCandlData(activePair);return;}
    const pair=activePair,side=currentSide,source=activeSource,frame=activeFrame;
    if(fetchController)fetchController.abort();
    const requestController=new AbortController();fetchController=requestController;
    chartData=[];updatePairNumbers();drawChart();drawVolume();drawRsi();
    const providerName=source==="twelveData"?"Twelve Data":"Dukascopy";
    setConnection("loading","در حال دریافت کندل‌های "+frameNames[frame]+"...");
    $("#dataSource").textContent=providerName;
    $("#dataStatus").textContent="در حال اتصال به منبع تاریخی";
    try{
      const url=source==="twelveData"
        ? API_BASE+"/api/twelvedata/candles?pair="+encodeURIComponent(pair)+"&interval="+encodeURIComponent(({ "1m":"1min","5m":"5min","15m":"15min","30m":"30min","1H":"1h","2H":"2h","4H":"4h","1D":"1day","1W":"1week","1M":"1month" })[frame])+"&days="+(frame==="1M"?366:historyDays)+historyRangeQuery()
        : API_BASE+"/api/candles?pair="+encodeURIComponent(pairs[pair].instrument)+"&side="+encodeURIComponent(side)+"&timeframe="+encodeURIComponent(frame==="1M"?"1mth":frame.toLowerCase())+"&days="+(frame==="1M"?366:historyDays)+historyRangeQuery();
      const response=await fetch(url,{signal:requestController.signal,cache:"no-store"});
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.hint||payload.error||"دریافت داده ناموفق بود.");
      if(fetchController!==requestController||pair!==activePair||side!==currentSide||source!==activeSource||frame!==activeFrame)return;
      chartData=Array.isArray(payload.candles)?payload.candles:[];
      if(!chartData.length)throw new Error("منبع داده کندلی برنگرداند.");
      updatePairNumbers();
      const latest=chartData[chartData.length-1],stamp=new Date(latest.timestamp).toISOString().replace("T"," ").slice(0,16);
      $("#dataSource").textContent=providerName+(source==="dukascopy"?" · "+side.toUpperCase():"");
      $("#dataStatus").textContent=chartData.length+" کندل · آخرین کندل "+stamp+" UTC";
      $("#lastCandleTime").textContent="آخرین کندل: "+stamp+" UTC";
      $("#chartTooltip").textContent="تاریخی · "+frameNames[frame]+" · UTC";
      setConnection("ok","اتصال برقرار · داده تاریخی");
      drawChart();drawVolume();drawRsi();
    }catch(error){
      if(error.name==="AbortError"||fetchController!==requestController||pair!==activePair||source!==activeSource||frame!==activeFrame)return;
      chartData=[];updatePairNumbers();drawChart();drawVolume();drawRsi();
      $("#dataSource").textContent=providerName;$("#dataStatus").textContent="داده دریافت نشد";
      $("#lastCandleTime").textContent="آخرین کندل: —";$("#chartTooltip").textContent="داده‌ای در دسترس نیست";
      setConnection("error",location.hostname.endsWith("github.io")?"سرور محلی خاموش است":"خطا در دریافت داده");
      notify(String(error.message||error).slice(0,130));
    }
  }
  function renderSourcePairs(){
    const list=$("#pairList");
    list.innerHTML="";
    sourcePairs[activeSource].forEach(pair=>{
      const meta=pairs[pair],button=document.createElement("button");
      button.type="button";button.className="pair-row"+(pair===activePair?" selected":"");button.dataset.pair=pair;
      const name=document.createElement("span");name.className="pair-name";
      const icon=document.createElement("i");icon.className="coin";icon.textContent=meta.symbol;
      const labels=document.createElement("span"),bold=document.createElement("b"),small=document.createElement("small");
      bold.textContent=pair;small.textContent=meta.label;labels.append(bold,small);name.append(icon,labels);
      const price=document.createElement("strong");price.textContent="—";
      const change=document.createElement("em");change.className="muted";change.textContent="—";
      const cached=watchlistQuoteCache.get(activeSource+":"+currentSide+":"+pair);
      if(cached){price.textContent=cached.price;change.textContent=cached.change;change.className=cached.change.startsWith("-")?"down":"up";}
      button.append(name,price,change);button.addEventListener("click",()=>selectPair(pair));list.append(button);
    });
    $("#searchPairs").value="";
    $("#searchPairs").placeholder="جستجو در "+sourcePairs[activeSource].length+" جفت‌ارز...";
    $("#watchlistSource").textContent=activeSource==="candl"?"Candl Replay":activeSource==="twelveData"?"Twelve Data":"Dukascopy";
    $("#pairCountNote").textContent=sourcePairs[activeSource].length+" جفت‌ارز اصلی در این منبع";
    $("#candlImportButton").hidden=activeSource!=="candl";
    $("#candlSiteLink").hidden=activeSource!=="candl";
    $("#priceSide").disabled=activeSource!=="dukascopy";
    $("#timeframes").querySelectorAll("button[data-frame]").forEach(button=>{const f=button.dataset.frame;const rows=candlCsvByPair.get(activePair)||[];const base=rows.length>1?minimumCandleInterval(rows):Infinity;button.disabled=activeSource==="twelveData"?false:activeSource==="dukascopy"?!["1m","5m","15m","30m","1H","2H","4H","1D","1W","1M"].includes(f):!rows.length||frameMs[f]<base;});
  }
  function updateWatchlistRow(pair,quote){
    const row=$(".pair-row").find(item=>item.dataset.pair===pair);if(!row)return;
    row.querySelector("strong").textContent=quote.price;
    const change=row.querySelector("em");change.textContent=quote.change;change.className=quote.change.startsWith("-")?"down":"up";
  }
  async function refreshWatchlistQuotes(){
    const button=$("#refreshWatchlist"),status=$("#watchlistQuoteStatus"),source=activeSource,side=currentSide;
    button.disabled=true;status.textContent="در حال دریافت قیمت نمادها...";
    let success=0,failed=0;
    for(const pair of sourcePairs[source]){
      if(source!==activeSource||side!==currentSide)break;
      try{
        let rows=[];
        if(source==="candl")rows=candlCsvByPair.get(pair)||[];
        else{
          const url=source==="twelveData"
            ? "/api/twelvedata/candles?pair="+encodeURIComponent(pair)+"&interval=1day&days=2"
            : "/api/candles?pair="+encodeURIComponent(pairs[pair].instrument)+"&side="+encodeURIComponent(side)+"&timeframe=1d&days=2";
          const response=await fetch(url,{cache:"no-store"}),payload=await response.json();
          if(!response.ok)throw new Error(payload.hint||payload.error||"دریافت ناموفق");
          rows=Array.isArray(payload.candles)?payload.candles:[];
        }
        if(rows.length){
          const last=rows[rows.length-1],previous=rows.length>1?rows[rows.length-2]:last;
          const pct=previous.close?((last.close-previous.close)/previous.close)*100:0;
          const quote={price:Number(last.close).toFixed(pairs[pair].digits),change:(pct>=0?"+":"")+pct.toFixed(2)+"%"};
          watchlistQuoteCache.set(source+":"+side+":"+pair,quote);updateWatchlistRow(pair,quote);success++;
        }else failed++;
      }catch(_){failed++;}
    }
    status.textContent=success+" از "+sourcePairs[source].length+" نماد به‌روزرسانی شد"+(failed?" · "+failed+" نماد بدون داده":"");
    button.disabled=false;
  }
  function parseCsvLine(line){
    const cells=[];let value="",quoted=false;
    for(let i=0;i<line.length;i++){
      const ch=line[i];
      if(ch==='"'&&quoted&&line[i+1]==='"'){value+='"';i++;}
      else if(ch==='"')quoted=!quoted;
      else if(ch===","&&!quoted){cells.push(value.trim());value="";}
      else value+=ch;
    }
    cells.push(value.trim());return cells;
  }
  function parseCandlCsv(text){
    const lines=text.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
    if(lines.length<2)throw new Error("فایل CSV خالی یا ناقص است.");
    const headers=parseCsvLine(lines.shift()).map(v=>v.trim().toLowerCase());
    const idx={time:headers.findIndex(v=>["time","timestamp","date","datetime"].includes(v)),open:headers.indexOf("open"),high:headers.indexOf("high"),low:headers.indexOf("low"),close:headers.indexOf("close"),volume:headers.indexOf("volume")};
    if([idx.time,idx.open,idx.high,idx.low,idx.close].some(v=>v<0))throw new Error("ستون‌های time, open, high, low, close در CSV پیدا نشد.");
    const rows=[];
    for(const line of lines){
      if(!line.trim())continue;
      const cells=parseCsvLine(line);let rawTime=cells[idx.time]||"",timestamp=Number(rawTime);
      if(Number.isFinite(timestamp)&&timestamp>0){if(timestamp<100000000000)timestamp*=1000;}
      else timestamp=Date.parse(rawTime.includes("T")?rawTime:rawTime.replace(" ","T")+"Z");
      const open=Number(cells[idx.open]),high=Number(cells[idx.high]),low=Number(cells[idx.low]),close=Number(cells[idx.close]);
      const volume=idx.volume>=0&&cells[idx.volume]!==""?Number(cells[idx.volume]):null;
      if(Number.isFinite(timestamp)&&[open,high,low,close].every(Number.isFinite)&&high>=Math.max(open,close,low)&&low<=Math.min(open,close,high))
        rows.push({timestamp,open,high,low,close,volume:Number.isFinite(volume)?volume:null});
    }
    rows.sort((a,b)=>a.timestamp-b.timestamp);
    const unique=rows.filter((row,i)=>i===0||row.timestamp!==rows[i-1].timestamp);
    if(!unique.length)throw new Error("هیچ کندل معتبر در CSV پیدا نشد.");
    return unique;
  }
  const frameMs={"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1H":3600000,"2H":7200000,"4H":14400000,"1D":86400000,"1W":604800000,"1M":2629800000};
  function minimumCandleInterval(rows){
    let min=Infinity;
    for(let i=1;i<rows.length;i++){const delta=rows[i].timestamp-rows[i-1].timestamp;if(delta>0&&delta<min)min=delta;}
    return min;
  }
  function resampleCandles(rows,frame){
    const interval=frameMs[frame];if(!interval||rows.length<2)return rows;
    const base=minimumCandleInterval(rows);
    if(!Number.isFinite(base)||interval<base)return rows;
    const groups=new Map();
    for(const row of rows){
      const d=new Date(row.timestamp);
      let bucket=Math.floor(row.timestamp/interval)*interval;
      if(frame==="1W"){const day=(d.getUTCDay()+6)%7;bucket=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()-day);}
      if(frame==="1M")bucket=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);
      const current=groups.get(bucket);
      if(!current)groups.set(bucket,{timestamp:bucket,open:row.open,high:row.high,low:row.low,close:row.close,volume:row.volume});
      else{current.high=Math.max(current.high,row.high);current.low=Math.min(current.low,row.low);current.close=row.close;if(current.volume!==null&&row.volume!==null)current.volume+=row.volume;else current.volume=null;}
    }
    return [...groups.values()].sort((a,b)=>a.timestamp-b.timestamp);
  }
  $("#dataProvider").value=activeSource;
  renderSourcePairs();
  $("#refreshWatchlist").addEventListener("click",refreshWatchlistQuotes);
  $("#dataProvider").addEventListener("change",event=>{
    activeSource=["candl","twelveData"].includes(event.target.value)?event.target.value:"dukascopy";
    if(activeSource!=="twelveData")activeFrame="15m";
    $$("#timeframes button").forEach(button=>button.classList.toggle("active",button.dataset.frame===activeFrame));
    renderSourcePairs();
    $("#chartFrame").textContent=frameNames[activeFrame];$("#currentTimeframeLabel").textContent=frameNames[activeFrame]+" · UTC";
    try{localStorage.setItem("mj-data-source",activeSource);}catch(_){}
    const nextPair=sourcePairs[activeSource].includes(activePair)?activePair:sourcePairs[activeSource][0];
    renderSourcePairs();selectPair(nextPair);
    notify(activeSource==="candl"?"برای نمودار Candl فایل CSV را وارد کن.":activeSource==="twelveData"?"اتصال Twelve Data؛ کلید API باید روی سرور تنظیم شده باشد.":"منبع Dukascopy انتخاب شد؛ تایم‌فریم M15.");
  });
  $("#candlImportButton").addEventListener("click",()=>$("#candlCsvFile").click());
  $("#candlCsvFile").addEventListener("change",async event=>{
    const file=event.target.files?.[0];if(!file)return;
    try{
      if(file.size>25*1024*1024)throw new Error("حجم فایل باید کمتر از ۲۵ مگابایت باشد.");
      const rows=parseCandlCsv(await file.text());
      candlCsvByPair.set(activePair,rows);
      renderSourcePairs();showCandlData(activePair);
      notify(rows.length+" کندل برای "+activePair+" بارگذاری شد.");
    }catch(error){notify("خطا در CSV: "+error.message);}
    event.target.value="";
  });
  function selectPair(pair){
    if(!pairs[pair]||!sourcePairs[activeSource].includes(pair))return;
    try { localStorage.setItem("mj-drawings-" + activePair, JSON.stringify(drawings)); } catch (_) {}
    activePair=pair;chartOffset=0;priceScale=null;renderSourcePairs();
    try { drawings = JSON.parse(localStorage.getItem("mj-drawings-" + activePair) || "[]"); } catch (_) { drawings = []; }
    draftPoint=null;selectedDrawing=null;refreshDrawingStylebar();
    $("#activePair").textContent=pair;$("#chartPair").textContent=pair;
    $("#priceSide").value=currentSide;
    $$(".pair-row").forEach(row=>row.classList.toggle("selected",row.dataset.pair===pair));
    loadPairData();
  }
  $$(".pair-row").forEach(row => row.addEventListener("click", () => selectPair(row.dataset.pair)));
  $("#searchPairs").addEventListener("input", e => {
    const q = e.target.value.trim().toLowerCase();
    $$(".pair-row").forEach(row => row.hidden = !row.textContent.toLowerCase().includes(q));
  });
  $("#timeframes").addEventListener("click",e=>{
    const btn=e.target.closest("button[data-frame]");
    if(!btn||btn.disabled)return;
    activeFrame=btn.dataset.frame;chartOffset=0;priceScale=null;$$("#timeframes button").forEach(b=>b.classList.toggle("active",b===btn));
    $("#chartFrame").textContent=frameNames[activeFrame];$("#currentTimeframeLabel").textContent=frameNames[activeFrame]+" · UTC";loadPairData();
  });
  $("#priceSide").addEventListener("change",e=>{currentSide=e.target.value==="ask"?"ask":"bid";loadPairData();});
  $$(".tool").forEach(btn => btn.addEventListener("click", () => {
    activeTool = btn.dataset.tool;
    draftPoint = null;
    $$(".tool").forEach(b => b.classList.toggle("active", b === btn));
    const names = {cursor:"ابزار انتخاب فعال شد",crosshair:"نشانگر صلیبی انتخاب شد",trend:"ابزار خط روند انتخاب شد",horizontal:"ابزار خط افقی انتخاب شد",ray:"ابزار نیم‌خط انتخاب شد",rectangle:"ابزار مستطیل انتخاب شد",fibonacci:"ابزار فیبوناچی انتخاب شد",measure:"ابزار اندازه‌گیری انتخاب شد",eraser:"پاک‌کن انتخاب شد"};
    notify(names[activeTool] || "ابزار انتخاب شد");
  }));
  $("#collapseTools").addEventListener("click", () => {
    $(".workspace").classList.toggle("collapsed-tools");
    $("#collapseTools").textContent = $(".workspace").classList.contains("collapsed-tools") ? "›" : "‹";
    setTimeout(drawChart, 260);
  });
  $("#collapseWatchlist").addEventListener("click", () => {
    $(".workspace").classList.toggle("collapsed-watch");
    $("#collapseWatchlist").textContent = $(".workspace").classList.contains("collapsed-watch") ? "‹" : "›";
    setTimeout(drawChart, 260);
  });
  $("#indicatorsButton").addEventListener("click", () => {
    const panels = $(".lower-panels");
    panels.hidden = !panels.hidden;
    $("#indicatorsButton").textContent = panels.hidden ? "نمایش اندیکاتورها" : "ƒx اندیکاتورها";
    setTimeout(() => { drawChart(); drawRsi(); }, 80);
  });
  $("#fullscreenButton").addEventListener("click", async () => {
    const target = $(".chart-card");
    try { if (!document.fullscreenElement) await target.requestFullscreen(); else await document.exitFullscreen(); }
    catch (_) { notify("حالت تمام‌صفحه در این مرورگر در دسترس نیست."); }
  });
  $("#symbolButton").addEventListener("click", () => {
    $("#searchPairs").focus();
    notify("برای تغییر نماد، یکی از جفت‌ارزهای فهرست سمت راست را انتخاب کن.");
  });


  let chartType=["candles","line","area","bars"].includes(localStorage.getItem("mj-chart-type"))?localStorage.getItem("mj-chart-type"):"candles";
  let indicatorSettings={sma:false,ema:false,bollinger:false,macd:false};
  try{indicatorSettings={...indicatorSettings,...JSON.parse(localStorage.getItem("mj-indicators")||"{}")};}catch(_){}
  const chartDefaults={ohlc:true,symbolName:true,provenance:true,legend:true,lastTime:true,priceScale:true,timeScale:true,lastPrice:true,scaleFont:10,horizontalGrid:true,verticalGrid:true,upColor:"#43e0b0",downColor:"#ff8298"};
  let chartSettings={...chartDefaults};
  try{chartSettings={...chartDefaults,...JSON.parse(localStorage.getItem("mj-chart-settings")||"{}")};}catch(_){}
  function saveChartSettings(){try{localStorage.setItem("mj-chart-settings",JSON.stringify(chartSettings));}catch(_){}}
  function syncChartSettings(){
    const ids={settingOhlc:"ohlc",settingSymbolName:"symbolName",settingProvenance:"provenance",settingLegend:"legend",settingLastTime:"lastTime",settingPriceScale:"priceScale",settingTimeScale:"timeScale",settingLastPrice:"lastPrice",settingHorizontalGrid:"horizontalGrid",settingVerticalGrid:"verticalGrid"};
    Object.entries(ids).forEach(([id,key])=>{const el=$("#"+id);if(el)el.checked=!!chartSettings[key];});
    $("#settingScaleFont").value=String(chartSettings.scaleFont);
    $("#settingUpColor").value=chartSettings.upColor;$("#settingDownColor").value=chartSettings.downColor;
    $("#settingPriceSide").value=currentSide;
    const bind=(id,key,read)=>{const el=$("#"+id);if(!el)return;el.addEventListener("change",()=>{chartSettings[key]=read(el);saveChartSettings();applyChartSettings();});};
    Object.entries(ids).forEach(([id,key])=>bind(id,key,el=>el.checked));
    bind("settingScaleFont","scaleFont",el=>Number(el.value));
    bind("settingUpColor","upColor",el=>el.value);bind("settingDownColor","downColor",el=>el.value);
    $("#settingPriceSide").addEventListener("change",e=>{$("#priceSide").value=e.target.value;$("#priceSide").dispatchEvent(new Event("change",{bubbles:true}));});
  }
  function applyChartSettings(){
    $("#dataProvenance")?.toggleAttribute("hidden",!chartSettings.provenance);
    $(".chart-legend")?.toggleAttribute("hidden",!chartSettings.legend);
    $("#lastCandleTime")?.toggleAttribute("hidden",!chartSettings.lastTime);
    $("#chartPair")?.toggleAttribute("hidden",!chartSettings.symbolName);
    if(!chartSettings.ohlc){["openVal","highVal","lowVal","closeVal"].forEach(id=>$("#"+id)?.closest(".chart-legend")?.toggleAttribute("hidden",true));}
    else if(chartSettings.legend){$(".chart-legend")?.toggleAttribute("hidden",false);}
    drawChart();
  }
  document.querySelectorAll("[data-settings-tab]").forEach(tab=>tab.addEventListener("click",()=>{
    document.querySelectorAll("[data-settings-tab]").forEach(x=>x.classList.toggle("active",x===tab));
    document.querySelectorAll("[data-settings-page]").forEach(page=>{const active=page.dataset.settingsPage===tab.dataset.settingsTab;page.hidden=!active;page.classList.toggle("active",active);});
  }));
  const desktopKeySettings=$("#desktopKeySettings"),browserKeySettings=$("#browserKeySettings");
  if(window.mjDesktop){
    desktopKeySettings.hidden=false;
    window.mjDesktop.hasTwelveDataKey().then(hasKey=>{$("#twelveKeyStatus").textContent=hasKey?"کلید به‌صورت رمزگذاری‌شده ذخیره شده است.":"هنوز کلیدی ذخیره نشده است.";}).catch(()=>{$("#twelveKeyStatus").textContent="خواندن وضعیت کلید ممکن نشد.";});
    $("#saveTwelveKey").addEventListener("click",async()=>{
      const field=$("#twelveDataKey"),key=field.value.trim();if(!key){notify("ابتدا کلید را وارد کن.");return;}
      try{await window.mjDesktop.saveTwelveDataKey(key);field.value="";$("#twelveKeyStatus").textContent="کلید با رمزگذاری سیستم ذخیره شد.";notify("کلید Twelve Data به‌صورت امن ذخیره شد.");if(activeSource==="twelveData")loadPairData();}
      catch(error){notify("ذخیره کلید انجام نشد: "+String(error.message||error));}
    });
    $("#clearTwelveKey").addEventListener("click",async()=>{
      try{await window.mjDesktop.clearTwelveDataKey();$("#twelveKeyStatus").textContent="کلید ذخیره‌شده حذف شد.";notify("کلید حذف شد.");if(activeSource==="twelveData")loadPairData();}
      catch(error){notify("حذف کلید انجام نشد: "+String(error.message||error));}
    });
  }else{
    browserKeySettings.hidden=false;
  }
  syncChartSettings();
  applyChartSettings();
  const chartTypeSelect=$("#chartType");chartTypeSelect.value=chartType;
  chartTypeSelect.addEventListener("change",()=>{chartType=chartTypeSelect.value;try{localStorage.setItem("mj-chart-type",chartType);}catch(_){}drawChart();});
  const historySelect=$("#historyDays"),historyFromInput=$("#historyFrom"),historyToInput=$("#historyTo");
  historySelect.value=String(historyDays);historyFromInput.value=historyFrom;historyToInput.value=historyTo;
  historySelect.addEventListener("change",()=>{historyDays=Math.max(1,Math.min(366,Number(historySelect.value)||7));historyFrom="";historyTo="";historyFromInput.value="";historyToInput.value="";try{localStorage.setItem("mj-history-days",String(historyDays));localStorage.removeItem("mj-history-from");localStorage.removeItem("mj-history-to");}catch(_){}loadPairData();});
  $("#applyHistoryRange").addEventListener("click",()=>{
    const from=historyFromInput.value,to=historyToInput.value;
    if(!from||!to||from>to){notify("تاریخ شروع و پایان را به‌ترتیب انتخاب کن.");return;}
    const days=Math.floor((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000)+1;
    if(!Number.isFinite(days)||days<1||days>366){notify("بازه انتخابی باید بین ۱ تا ۳۶۶ روز باشد.");return;}
    historyFrom=from;historyTo=to;try{localStorage.setItem("mj-history-from",from);localStorage.setItem("mj-history-to",to);}catch(_){}
    loadPairData();
  });
  $("#clearHistoryRange").addEventListener("click",()=>{historyFrom="";historyTo="";historyFromInput.value="";historyToInput.value="";try{localStorage.removeItem("mj-history-from");localStorage.removeItem("mj-history-to");}catch(_){}loadPairData();});
  const indicatorControls={showSma:"sma",showEma:"ema",showBollinger:"bollinger",showMacd:"macd"};
  Object.entries(indicatorControls).forEach(([id,key])=>{const control=$("#"+id);control.checked=!!indicatorSettings[key];control.addEventListener("change",()=>{indicatorSettings[key]=control.checked;try{localStorage.setItem("mj-indicators",JSON.stringify(indicatorSettings));}catch(_){}$("#macdPanel").hidden=!indicatorSettings.macd;drawChart();drawMacd();});});
  $("#macdPanel").hidden=!indicatorSettings.macd;
  $("#zoomIn").addEventListener("click",()=>{visibleCount=Math.max(24,Math.round(visibleCount*.8));chartOffset=0;drawChart();drawRsi();});
  $("#zoomOut").addEventListener("click",()=>{visibleCount=Math.min(1500,Math.round(visibleCount*1.25));chartOffset=0;drawChart();drawRsi();});
  $("#resetZoom").addEventListener("click",()=>{visibleCount=180;chartOffset=0;priceScale=null;drawChart();drawRsi();});
  $("#rsiPeriod").value=String(rsiPeriod);$("#rsiPeriodLabel").textContent=String(rsiPeriod);
  $("#rsiPeriod").addEventListener("change",e=>{rsiPeriod=Math.max(2,Math.min(50,Number(e.target.value)||14));$("#rsiPeriodLabel").textContent=String(rsiPeriod);try{localStorage.setItem("mj-rsi-period",String(rsiPeriod));}catch(_){}drawRsi();});

  // Appearance settings: saved locally in this browser/device.
  const defaultTheme = {
    appBg:"#070b14", panelBg:"#17243b", toolsBg:"#18253c",
    watchBg:"#18253c", chartBg:"#0b1424", accent:"#829aff", text:"#e8edf8"
  };
  const themeKeys = Object.keys(defaultTheme);
  let themeValues = {...defaultTheme};
  try {
    const savedTheme = JSON.parse(localStorage.getItem("mj-appearance") || "{}");
    themeKeys.forEach(key => { if (/^#[0-9a-f]{6}$/i.test(savedTheme[key] || "")) themeValues[key] = savedTheme[key]; });
  } catch (_) {}
  function applyTheme() {
    const root = document.documentElement;
    root.style.setProperty("--app-bg", themeValues.appBg);
    root.style.setProperty("--panel-bg", themeValues.panelBg);
    root.style.setProperty("--tools-bg", themeValues.toolsBg);
    root.style.setProperty("--watch-bg", themeValues.watchBg);
    root.style.setProperty("--chart-bg", themeValues.chartBg);
    root.style.setProperty("--accent", themeValues.accent);
    root.style.setProperty("--user-text", themeValues.text);
    themeKeys.forEach(key => {
      const input = document.querySelector('[data-theme-color="' + key + '"]');
      if (input) input.value = themeValues[key];
    });
    try { localStorage.setItem("mj-appearance", JSON.stringify(themeValues)); } catch (_) {}
  }
  const settingsBackdrop = $("#settingsBackdrop");
  const closeSettings = () => { settingsBackdrop.classList.remove("open"); settingsBackdrop.setAttribute("aria-hidden","true"); };
  $("#openSettings").addEventListener("click", () => { settingsBackdrop.classList.add("open"); settingsBackdrop.setAttribute("aria-hidden","false"); });
  $("#closeSettings").addEventListener("click", closeSettings);
  $("#doneSettings").addEventListener("click", closeSettings);
  settingsBackdrop.addEventListener("click", e => { if (e.target === settingsBackdrop) closeSettings(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeSettings(); });
  $$("[data-theme-color]").forEach(input => input.addEventListener("input", () => {
    themeValues[input.dataset.themeColor] = input.value;
    applyTheme();
  }));
  $("#resetAppearance").addEventListener("click", async () => {
    themeValues = {...defaultTheme};
    applyTheme();
    await deleteSavedChartImage();
    applyChartImage(null);
    $("#imageStatus").textContent = "تصویری انتخاب نشده است.";
    $("#imageOpacity").value = 28;
    $("#imageOpacityValue").textContent = "۲۸٪";
    try { localStorage.setItem("mj-image-opacity", "28"); } catch (_) {}
    notify("تنظیمات ظاهری به حالت پیش‌فرض برگشت.");
  });
  const imageDbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("IndexedDB unavailable"));
    const request = indexedDB.open("MJAppearanceDB", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("assets");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function saveChartImage(blob) {
    const db = await imageDbPromise;
    return new Promise((resolve,reject) => {
      const tx = db.transaction("assets","readwrite");
      tx.objectStore("assets").put(blob,"chart-background");
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
  }
  async function getSavedChartImage() {
    const db = await imageDbPromise;
    return new Promise((resolve,reject) => {
      const request = db.transaction("assets","readonly").objectStore("assets").get("chart-background");
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }
  async function deleteSavedChartImage() {
    try {
      const db = await imageDbPromise;
      await new Promise((resolve,reject) => {
        const tx = db.transaction("assets","readwrite");
        tx.objectStore("assets").delete("chart-background");
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      });
    } catch (_) {}
  }
  let chartImageUrl = null;
  function applyChartImage(blob) {
    if (chartImageUrl) URL.revokeObjectURL(chartImageUrl);
    chartImageUrl = blob ? URL.createObjectURL(blob) : null;
    document.documentElement.style.setProperty("--chart-image", chartImageUrl ? 'url("' + chartImageUrl + '")' : "none");
    $("#imageStatus").textContent = blob ? "تصویر پس‌زمینه ذخیره شد." : "هنوز تصویری انتخاب نشده است.";
  }
  $("#chartBackgroundImage").addEventListener("change", async e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { notify("لطفاً یک فایل تصویری انتخاب کن."); return; }
    if (file.size > 8 * 1024 * 1024) { notify("حجم تصویر باید کمتر از ۸ مگابایت باشد."); e.target.value=""; return; }
    try {
      await saveChartImage(file);
      applyChartImage(file);
      notify("تصویر پس‌زمینه نمودار ذخیره شد.");
    } catch (_) { notify("ذخیره تصویر ممکن نشد؛ مرورگر اجازه ذخیره‌سازی نداد."); }
    e.target.value = "";
  });
  $("#removeChartImage").addEventListener("click", async () => {
    await deleteSavedChartImage();
    applyChartImage(null);
    notify("تصویر پس‌زمینه حذف شد.");
  });
  $("#imageOpacity").addEventListener("input", e => {
    document.documentElement.style.setProperty("--chart-image-opacity", Number(e.target.value)/100);
    $("#imageOpacityValue").textContent = e.target.value + "٪";
    try { localStorage.setItem("mj-image-opacity", e.target.value); } catch (_) {}
  });
  const savedOpacity = Number(localStorage.getItem("mj-image-opacity") || 28);
  $("#imageOpacity").value = Number.isFinite(savedOpacity) ? Math.min(100, Math.max(5, savedOpacity)) : 28;
  $("#imageOpacityValue").textContent = $("#imageOpacity").value + "٪";
  applyTheme();
  document.documentElement.style.setProperty("--chart-image-opacity", Number($("#imageOpacity").value)/100);
  getSavedChartImage().then(applyChartImage).catch(() => {});

  function visibleCandles(){
    const end=Math.max(0,chartData.length-chartOffset),start=Math.max(0,end-visibleCount);
    return chartData.slice(start,end);
  }
  function automaticPriceRange(values){
    const min=Math.min(...values.map(v=>v.low)),max=Math.max(...values.map(v=>v.high));
    const pad=(max-min||Math.abs(max)*.0001)*.08;
    return {lo:min-pad,hi:max+pad};
  }
  function currentPriceRange(values){
    return priceScale ? {lo:priceScale.lo,hi:priceScale.hi} : automaticPriceRange(values);
  }
  function currentDrawingPlot(){
    const rect=canvas.getBoundingClientRect(),values=visibleCandles();
    if(!values.length)return null;
    const range=currentPriceRange(values);
    const left=12,right=70,top=18,bottom=28,cw=Math.max(1,rect.width-left-right),ch=Math.max(1,rect.height-top-bottom);
    return {left,top,cw,ch,rightEdge:left+cw,bottom:top+ch,lo:range.lo,hi:range.hi,digits:pairs[activePair].digits,values};
  }
  function timeToChartX(timestamp,plot){
    const values=plot.values;if(!values?.length)return plot.left;
    if(values.length===1)return plot.left+plot.cw/2;
    let low=0,high=values.length-1;
    while(low<high){const mid=(low+high)>>1;if(values[mid].timestamp<timestamp)low=mid+1;else high=mid;}
    const right=low,left=Math.max(0,right-1),a=values[left].timestamp,b=values[right].timestamp;
    const fraction=b===a?0:Math.max(0,Math.min(1,(timestamp-a)/(b-a)));
    const index=left+(right-left)*fraction;
    return plot.left+(index/(values.length-1))*plot.cw;
  }
  function priceToChartY(price,plot){return plot.top+(plot.hi-price)/(plot.hi-plot.lo)*plot.ch;}
  function drawingPoint(d,plot,which){
    const suffix=which===1?"1":which===2?"2":"3",time=d["time"+suffix],price=d["price"+suffix];
    if(Number.isFinite(time)&&Number.isFinite(price))return {x:timeToChartX(time,plot),y:priceToChartY(price,plot)};
    return {x:plot.left+(d["x"+suffix]??d.x1)*plot.cw,y:plot.top+(d["y"+suffix]??d.y1)*plot.ch};
  }
  function attachDrawingAnchors(d,p1,p2,p3){
    const plot=currentDrawingPlot();if(!plot?.values.length)return;
    const capture=p=>{
      const index=Math.max(0,Math.min(plot.values.length-1,Math.round(p.x*(plot.values.length-1))));
      return {time:plot.values[index].timestamp,price:plot.hi-p.y*(plot.hi-plot.lo)};
    };
    const a=capture(p1),b=capture(p2||p1);
    d.time1=a.time;d.price1=a.price;d.time2=b.time;d.price2=b.price;
    if(p3){
      const c=capture(p3);
      if(d.type==="fibonacciExtension"){d.time3=c.time;d.price3=c.price;}
      else{const ratio=Math.abs(p2.x-p1.x)<.0001?0:(p3.x-p1.x)/(p2.x-p1.x);const basePrice=a.price+(b.price-a.price)*ratio;d.offsetPrice=c.price-basePrice;}
    }
  }
  function drawIndicatorOverlay(values,left,top,cw,ch,lo,hi){
    if(!values.length)return;
    const end=Math.max(0,chartData.length-chartOffset),start=Math.max(0,end-values.length),history=chartData.slice(0,end);
    const xStep=cw/values.length,y=value=>top+(hi-value)/(hi-lo)*ch;
    const stroke=(series,color,width=1.5,dash=[])=>{
      const visible=series.slice(start,end);let started=false;
      ctx.beginPath();ctx.setLineDash(dash);ctx.strokeStyle=color;ctx.lineWidth=width;
      visible.forEach((value,index)=>{if(!Number.isFinite(value))return;const x=left+index*xStep+xStep/2;if(!started){ctx.moveTo(x,y(value));started=true;}else ctx.lineTo(x,y(value));});
      if(started)ctx.stroke();ctx.setLineDash([]);
    };
    if(indicatorSettings.sma)stroke(sma(history,20),"#f5c66b",1.7);
    if(indicatorSettings.ema)stroke(ema(history,20),"#70b7ff",1.7);
    if(indicatorSettings.bollinger){const bands=bollinger(history,20,2);stroke(bands.map(item=>item?.upper??null),"rgba(183,151,255,.9)",1.1,[4,3]);stroke(bands.map(item=>item?.middle??null),"rgba(183,151,255,.75)",1,[2,3]);stroke(bands.map(item=>item?.lower??null),"rgba(183,151,255,.9)",1.1,[4,3]);}
  }
  function drawChart(){
    const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(rect.width*dpr);canvas.height=Math.round(rect.height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
    const w=rect.width,h=rect.height;ctx.clearRect(0,0,w,h);
    const left=12,right=70,top=18,bottom=28,cw=w-left-right,ch=h-top-bottom;
    if(!chartData.length){ctx.fillStyle="rgba(190,203,226,.72)";ctx.font='13px Vazirmatn, sans-serif';ctx.textAlign="center";ctx.fillText("برای نمایش نمودار M15، اتصال داده را برقرار کن",w/2,h/2);return;}
    const values=visibleCandles();
    if(!values.length){ctx.fillStyle="rgba(190,203,226,.72)";ctx.font="13px Vazirmatn, sans-serif";ctx.textAlign="center";ctx.fillText("برای نمایش داده، نمای نمودار را بازنشانی کن",w/2,h/2);return;}
    const range=currentPriceRange(values);let lo=range.lo,hi=range.hi;
    if(indicatorSettings.bollinger&&!priceScale){
      const end=Math.max(0,chartData.length-chartOffset),start=Math.max(0,end-values.length);
      const bands=bollinger(chartData.slice(0,end),20,2).slice(start,end).filter(Boolean);
      if(bands.length){lo=Math.min(lo,...bands.map(item=>item.lower));hi=Math.max(hi,...bands.map(item=>item.upper));const pad=(hi-lo)*.025;lo-=pad;hi+=pad;}
    }
    const y=v=>top+(hi-v)/(hi-lo)*ch;
    const xStep=cw/values.length,bodyW=Math.max(2,Math.min(9,xStep*.62));
    ctx.font='10px Vazirmatn, sans-serif';ctx.textAlign="left";
    ctx.font=(chartSettings.scaleFont||10)+"px Vazirmatn, sans-serif";
    for(let i=0;i<=5;i++){const gy=top+ch*i/5;if(chartSettings.horizontalGrid){ctx.strokeStyle="rgba(151,174,211,.12)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,gy);ctx.lineTo(w-right+4,gy);ctx.stroke();}if(chartSettings.priceScale){ctx.fillStyle="#8998b1";ctx.fillText((hi-(hi-lo)*i/5).toFixed(pairs[activePair].digits),w-right+8,gy+3);}}
    for(let i=0;i<=6;i++){const gx=left+cw*i/6;if(chartSettings.verticalGrid){ctx.strokeStyle="rgba(151,174,211,.07)";ctx.beginPath();ctx.moveTo(gx,top);ctx.lineTo(gx,top+ch);ctx.stroke();}if(chartSettings.timeScale){const index=Math.min(values.length-1,Math.round((values.length-1)*i/6));ctx.fillStyle="#8998b1";ctx.fillText(new Date(values[index].timestamp).toISOString().slice(11,16),gx-14,h-8);}}
    if(chartType==="candles"){
      values.forEach((v,i)=>{const cx=left+i*xStep+xStep/2,up=v.close>=v.open,color=up?chartSettings.upColor:chartSettings.downColor;ctx.strokeStyle=color;ctx.lineWidth=1.15;ctx.beginPath();ctx.moveTo(cx,y(v.high));ctx.lineTo(cx,y(v.low));ctx.stroke();const yo=y(Math.max(v.open,v.close)),bh=Math.max(1.3,Math.abs(y(v.open)-y(v.close)));ctx.fillStyle=color;ctx.fillRect(cx-bodyW/2,yo,bodyW,bh);});
    }else if(chartType==="bars"){
      values.forEach((v,i)=>{const cx=left+i*xStep+xStep/2,up=v.close>=v.open,color=up?chartSettings.upColor:chartSettings.downColor;ctx.strokeStyle=color;ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(cx,y(v.high));ctx.lineTo(cx,y(v.low));ctx.moveTo(cx-bodyW*.65,y(v.open));ctx.lineTo(cx,y(v.open));ctx.moveTo(cx,y(v.close));ctx.lineTo(cx+bodyW*.65,y(v.close));ctx.stroke();});
    }else{
      ctx.beginPath();values.forEach((v,i)=>{const cx=left+i*xStep+xStep/2;if(i===0)ctx.moveTo(cx,y(v.close));else ctx.lineTo(cx,y(v.close));});
      if(chartType==="area"){ctx.lineTo(left+cw,top+ch);ctx.lineTo(left,top+ch);ctx.closePath();const gradient=ctx.createLinearGradient(0,top,0,top+ch);gradient.addColorStop(0,"rgba(107,139,255,.30)");gradient.addColorStop(1,"rgba(107,139,255,.015)");ctx.fillStyle=gradient;ctx.fill();}
      ctx.beginPath();values.forEach((v,i)=>{const cx=left+i*xStep+xStep/2;if(i===0)ctx.moveTo(cx,y(v.close));else ctx.lineTo(cx,y(v.close));});ctx.strokeStyle="#91a8ff";ctx.lineWidth=1.8;ctx.stroke();
    }
    drawIndicatorOverlay(values,left,top,cw,ch,lo,hi);
    const plot={left,top,cw,ch,rightEdge:left+cw,bottom:top+ch,lo,hi,digits:pairs[activePair].digits,values};
    drawings.forEach(d=>renderDrawing(d,plot,ctx));
    if(draftPoint){const px=pointerPosition?.x??(left+draftPoint.x1*cw),py=pointerPosition?.y??(top+draftPoint.y1*ch);renderDrawing({...draftPoint,x2:Math.min(1,Math.max(0,(px-left)/cw)),y2:Math.min(1,Math.max(0,(py-top)/ch))},plot,ctx);}
    if(activeTool==="crosshair"&&pointerPosition){ctx.setLineDash([3,4]);ctx.strokeStyle="rgba(188,201,255,.75)";ctx.beginPath();ctx.moveTo(pointerPosition.x,top);ctx.lineTo(pointerPosition.x,top+ch);ctx.moveTo(left,pointerPosition.y);ctx.lineTo(left+cw,pointerPosition.y);ctx.stroke();ctx.setLineDash([]);}
    const last=values[values.length-1].close,lastY=y(last);if(chartSettings.lastPrice&&chartSettings.priceScale){ctx.fillStyle="#1b9d7b";ctx.fillRect(w-right+5,lastY-9,60,18);ctx.fillStyle="#f1fff9";ctx.font=(chartSettings.scaleFont||10)+"px Vazirmatn";ctx.fillText(last.toFixed(pairs[activePair].digits),w-right+8,lastY+4);}
    drawVolume();
    drawRsi();
  }
  function renderDrawing(d, plot, target) {
    if (d.visible === false) return;
    const px = x => plot.left + x * plot.cw;
    const py = y => plot.top + y * plot.ch;
    const p1=drawingPoint(d,plot,1),p2=drawingPoint(d,plot,2);
    const x1=p1.x,y1=p1.y,x2=p2.x,y2=p2.y;
    const selected = drawings.includes(d) && drawings[drawings.indexOf(d)] === selectedDrawing;
    const p3=d.type==="fibonacciExtension"?drawingPoint(d,plot,3):null;
    target.save(); target.globalAlpha=Math.max(0.1,Math.min(1,Number(d.opacity??1))); target.strokeStyle=d.color||"#f2c879"; target.fillStyle=d.fillColor||d.color||"#f2c879";
    target.lineWidth=Number(d.width)||1.5; target.setLineDash(d.lineStyle==="dashed"?[7,5]:d.lineStyle==="dotted"?[2,4]:d.type==="measure"?[4,3]:[]);
    target.beginPath();
    if(d.type==="horizontal"){target.moveTo(plot.left,y1);target.lineTo(plot.rightEdge,y1);}
    else if(d.type==="vertical"){target.moveTo(x1,plot.top);target.lineTo(x1,plot.top+plot.ch);}
    else if(d.type==="text"){target.font=(Number(d.fontSize)||12)+"px Vazirmatn";target.fillStyle=d.color||"#f2c879";target.fillText(d.text||"متن",x1,y1);}
    else if(d.type==="channel"){const off=Number.isFinite(d.offsetPrice)?priceToChartY(d.price1+d.offsetPrice,plot)-y1:(Number(d.offsetY)||0)*plot.ch;target.moveTo(x1,y1);target.lineTo(x2,y2);target.moveTo(x1,y1+off);target.lineTo(x2,y2+off);target.moveTo(x1,y1);target.lineTo(x1,y1+off);target.moveTo(x2,y2);target.lineTo(x2,y2+off);target.stroke();target.save();target.globalAlpha=Number(d.fillOpacity??.10);target.fillStyle=d.fillColor||d.color||"#f2c879";target.beginPath();target.moveTo(x1,y1);target.lineTo(x2,y2);target.lineTo(x2,y2+off);target.lineTo(x1,y1+off);target.closePath();target.fill();target.restore();}
    else if(d.type==="fibonacciFan"){[0,.236,.382,.5,.618,.786,1].forEach(level=>{const ey=y1+(y2-y1)*level;target.moveTo(x1,y1);target.lineTo(x2,ey);});}
    else if(d.type==="horizontalRay"){target.moveTo(x1,y1);target.lineTo(plot.rightEdge,y1);}
    else if(d.type==="trend"||d.type==="ray"||d.type==="arrow"||d.type==="measure"){
      let lineStartX=x1,lineStartY=y1,lineEndX=d.type==="ray"?plot.rightEdge:x2,lineEndY=d.type==="ray"?(y1+(y2-y1)*(plot.rightEdge-x1)/Math.max(1,x2-x1)):y2;
      if(d.type==="trend"&&Math.abs(x2-x1)>0.0001){const slope=(y2-y1)/(x2-x1);if(d.extendLeft){lineStartX=plot.left;lineStartY=y1+(lineStartX-x1)*slope;}if(d.extendRight){lineEndX=plot.rightEdge;lineEndY=y1+(lineEndX-x1)*slope;}}
      target.moveTo(lineStartX,lineStartY);target.lineTo(lineEndX,lineEndY);
      if(d.type==="arrow"){const angle=Math.atan2(y2-y1,x2-x1),head=9;target.moveTo(x2,y2);target.lineTo(x2-head*Math.cos(angle-.45),y2-head*Math.sin(angle-.45));target.moveTo(x2,y2);target.lineTo(x2-head*Math.cos(angle+.45),y2-head*Math.sin(angle+.45));}
      if(d.type==="measure"){const p1=plot.hi-d.y1*(plot.hi-plot.lo),p2=plot.hi-d.y2*(plot.hi-plot.lo),delta=p2-p1,pct=p1?delta/p1*100:0;target.fillText("Δ "+delta.toFixed(plot.digits)+" ("+(pct>=0?"+":"")+pct.toFixed(2)+"%)",(x1+x2)/2,(y1+y2)/2-7);}
    } else if(d.type==="rectangle"){target.rect(x1,y1,x2-x1,y2-y1);target.save();target.globalAlpha=Number(d.fillOpacity??.10);target.fill();target.restore();target.stroke();}
    else if(d.type==="ellipse"){target.ellipse((x1+x2)/2,(y1+y2)/2,Math.max(1,Math.abs(x2-x1)/2),Math.max(1,Math.abs(y2-y1)/2),0,0,Math.PI*2);target.save();target.globalAlpha=Number(d.fillOpacity??.10);target.fill();target.restore();target.stroke();}
    else if(d.type==="fibonacciExtension"){
      const levels=Array.isArray(d.levels)&&d.levels.length?d.levels:[0,.618,1,1.272,1.618,2,2.618];
      levels.forEach(level=>{const price=d.price3+(d.price2-d.price1)*level,yy=priceToChartY(price,plot);target.moveTo(p3.x,yy);target.lineTo(plot.rightEdge,yy);target.fillText((level*100).toFixed(1)+"% · "+price.toFixed(plot.digits),p3.x+4,yy-3);});
    }
    else if(d.type==="fibonacci"){
      const levels=Array.isArray(d.levels)&&d.levels.length?d.levels:DEFAULT_FIBONACCI_LEVELS;
      const labels=levels.map(level=>String(Number((level*100).toFixed(1))));
      levels.forEach((level,i)=>{
        const yy=y1+(y2-y1)*level;
        const price=plot.hi-((yy-plot.top)/plot.ch)*(plot.hi-plot.lo);
        target.moveTo(Math.min(x1,x2),yy);
        target.lineTo(Math.max(x1,x2),yy);
        target.fillText(labels[i]+"% · "+price.toFixed(plot.digits),Math.max(x1,x2)+4,yy-3);
      });
    }
    target.stroke();
    if(selected&&!d.locked){
      target.setLineDash([]);target.fillStyle="#dce4ff";target.strokeStyle="#657bd5";target.lineWidth=1;
      [[x1,y1],[x2,y2],...(p3?[[p3.x,p3.y]]:[])].forEach(([hx,hy])=>{target.beginPath();target.arc(hx,hy,4,0,Math.PI*2);target.fill();target.stroke();});
    }
    target.restore();
  }
  function chartPoint(event){
    const r=canvas.getBoundingClientRect(),left=12,right=70,top=18,bottom=28;
    const cw=Math.max(1,r.width-left-right),ch=Math.max(1,r.height-top-bottom);
    return {x:Math.min(1,Math.max(0,(event.clientX-r.left-left)/cw)),y:Math.min(1,Math.max(0,(event.clientY-r.top-top)/ch))};
  }
  let selectedDrawing = null;
  let dragHandle = null;
  let dragLastPoint = null;
  function persistDrawings(){
    try{localStorage.setItem("mj-drawings-"+activePair,JSON.stringify(drawings));}
    catch(_){notify("ذخیره ترسیم‌ها در این مرورگر ممکن نشد.");}
  }
  function refreshDrawingObjectList(){
    const holder=$("#drawingObjectList");if(!holder)return;
    if(!drawings.length){holder.innerHTML='<div class="drawing-object-empty">هنوز ترسیمی وجود ندارد.</div>';return;}
    holder.innerHTML=drawings.map((d,i)=>'<button type="button" class="drawing-object-row'+(d===selectedDrawing?' active':'')+'" data-drawing-index="'+i+'"><i class="drawing-object-dot" style="background:'+(/^#[0-9a-f]{6}$/i.test(d.color||"")?d.color:"#f2c879")+'"></i><span>'+({trend:"خط روند",horizontal:"خط افقی",vertical:"خط عمودی",horizontalRay:"نیم‌خط افقی",ray:"نیم‌خط",arrow:"پیکان",rectangle:"مستطیل",ellipse:"بیضی",channel:"کانال",fibonacciFan:"فیبوناچی فن",text:"متن",fibonacci:"فیبوناچی بازگشتی",fibonacciExtension:"فیبوناچی امتدادی",measure:"اندازه‌گیری"}[d.type]||"ترسیم")+(d.visible===false?" · مخفی":"")+(d.locked?" · قفل":"")+"</span></button>").join("");
  }
  $("#drawingObjectList").addEventListener("click",event=>{const button=event.target.closest("[data-drawing-index]");if(!button)return;selectedDrawing=drawings[Number(button.dataset.drawingIndex)]||null;refreshDrawingStylebar();drawChart();});
  $("#closeDrawingObjects").addEventListener("click",()=>$("#drawingObjectPanel").hidden=true);
    function refreshDrawingStylebar(){
    refreshDrawingObjectList();
    const bar=$("#drawingStylebar");if(!bar)return;
    bar.hidden=!selectedDrawing;
    if(!selectedDrawing)return;
    $("#drawingColor").value=selectedDrawing.color||"#f2c879";
    $("#drawingWidth").value=String(selectedDrawing.width||1.5);
    $("#drawingFillColor").value=selectedDrawing.fillColor||selectedDrawing.color||"#f2c879";$("#drawingFillOpacity").value=String(selectedDrawing.fillOpacity??.10);
    $("#drawingLineStyle").value=selectedDrawing.lineStyle||"solid";
    $("#drawingOpacity").value=String(selectedDrawing.opacity??1);
    $("#drawingFontSize").value=String(selectedDrawing.fontSize||12);$("#drawingFontSize").disabled=selectedDrawing.type!=="text";
    $("#drawingFibLevels").value=(selectedDrawing.levels||(selectedDrawing.type==="fibonacciExtension"?[0,.618,1,1.272,1.618,2,2.618]:DEFAULT_FIBONACCI_LEVELS)).join(",");$("#drawingFibLevels").disabled=!(selectedDrawing.type==="fibonacci"||selectedDrawing.type==="fibonacciExtension");
    $("#drawingExtendLeft").checked=!!selectedDrawing.extendLeft;$("#drawingExtendRight").checked=!!selectedDrawing.extendRight;
    $("#drawingExtendLeft").disabled=selectedDrawing.type!=="trend";$("#drawingExtendRight").disabled=selectedDrawing.type!=="trend";
    $("#drawingText").value=selectedDrawing.text||"";$("#drawingText").disabled=selectedDrawing.type!=="text";
    $("#drawingVisibility").textContent=selectedDrawing.visible===false?"◎":"◉";
    $("#drawingLock").textContent=selectedDrawing.locked?"🔒":"♙";
    $("#drawingLock").title=selectedDrawing.locked?"بازکردن قفل":"قفل ترسیم";
  }
  function updateSelectedDrawing(key,value){
    if(!selectedDrawing)return;
    selectedDrawing[key]=value;persistDrawings();drawChart();refreshDrawingStylebar();
  }
  $("#drawingColor").addEventListener("input",e=>updateSelectedDrawing("color",e.target.value));
  $("#drawingWidth").addEventListener("change",e=>updateSelectedDrawing("width",Number(e.target.value)));
  $("#drawingFillColor").addEventListener("input",e=>updateSelectedDrawing("fillColor",e.target.value));
  $("#drawingFillOpacity").addEventListener("input",e=>updateSelectedDrawing("fillOpacity",Number(e.target.value)));
  $("#drawingLineStyle").addEventListener("change",e=>updateSelectedDrawing("lineStyle",e.target.value));
  $("#drawingOpacity").addEventListener("input",e=>updateSelectedDrawing("opacity",Number(e.target.value)));
  $("#drawingFontSize").addEventListener("change",e=>updateSelectedDrawing("fontSize",Math.max(8,Math.min(48,Number(e.target.value)||12))));
  $("#drawingFibLevels").addEventListener("change",e=>{if(!selectedDrawing||!(selectedDrawing.type==="fibonacci"||selectedDrawing.type==="fibonacciExtension"))return;const levels=e.target.value.split(",").map(Number).filter(v=>Number.isFinite(v)&&v>=0&&v<=3);if(!levels.length){notify("حداقل یک نسبت معتبر بین ۰ و ۳ وارد کن.");refreshDrawingStylebar();return;}updateSelectedDrawing("levels",[...new Set(levels)].sort((a,b)=>a-b));});
  $("#drawingExtendLeft").addEventListener("change",e=>updateSelectedDrawing("extendLeft",e.target.checked));
  $("#drawingExtendRight").addEventListener("change",e=>updateSelectedDrawing("extendRight",e.target.checked));
  $("#drawingText").addEventListener("input",e=>{if(!selectedDrawing||selectedDrawing.type!=="text")return;selectedDrawing.text=e.target.value;persistDrawings();drawChart();});
  document.querySelectorAll("[data-drawing-color]").forEach(button=>button.addEventListener("click",()=>updateSelectedDrawing("color",button.dataset.drawingColor)));
  $("#drawingVisibility").addEventListener("click",()=>{if(selectedDrawing)updateSelectedDrawing("visible",selectedDrawing.visible===false);});
  $("#drawingLock").addEventListener("click",()=>{if(selectedDrawing)updateSelectedDrawing("locked",!selectedDrawing.locked);});
  $("#drawingDelete").addEventListener("click",()=>{if(!selectedDrawing)return;drawings=drawings.filter(d=>d!==selectedDrawing);selectedDrawing=null;persistDrawings();refreshDrawingStylebar();drawChart();});
  const objectListButton=document.createElement("button");objectListButton.type="button";objectListButton.id="openDrawingObjects";objectListButton.textContent="فهرست ترسیم‌ها";objectListButton.className="drawing-object-open";objectListButton.style.cssText="position:fixed;left:18px;bottom:18px;z-index:20;padding:9px 12px;border:1px solid rgba(153,177,220,.2);border-radius:9px;background:rgba(17,29,48,.9);color:#dce6ff;font:10px Vazirmatn;cursor:pointer";document.body.appendChild(objectListButton);objectListButton.addEventListener("click",()=>{$("#drawingObjectPanel").hidden=!$("#drawingObjectPanel").hidden;refreshDrawingObjectList();});
  const allowedDrawingTypes=new Set(["trend","horizontal","vertical","horizontalRay","ray","arrow","rectangle","ellipse","channel","fibonacciFan","fibonacci","fibonacciExtension","text","measure"]);
  $("#exportDrawings").addEventListener("click",()=>{
    const payload={schemaVersion:1,pair:activePair,exportedAt:new Date().toISOString(),drawings};
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url;link.download="MJ-drawings-"+activePair.replace("/","-")+".json";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    notify("فایل ترسیم‌ها آماده شد.");
  });
  $("#importDrawings").addEventListener("click",()=>$("#importDrawingFile").click());
  $("#importDrawingFile").addEventListener("change",async event=>{
    const file=event.target.files?.[0];if(!file)return;
    try{
      if(file.size>2*1024*1024)throw new Error("حجم فایل ترسیم‌ها باید کمتر از ۲ مگابایت باشد.");
      const payload=JSON.parse(await file.text()),items=Array.isArray(payload)?payload:payload.drawings;
      if(!Array.isArray(items)||items.length>500)throw new Error("ساختار فایل ترسیم‌ها معتبر نیست یا تعداد اشیا بیش از حد است.");
      const imported=[];
      for(const raw of items){
        if(!raw||typeof raw!=="object"||!allowedDrawingTypes.has(raw.type))continue;
        const num=key=>Number(raw[key]);
        if(!["x1","y1","x2","y2"].every(key=>Number.isFinite(num(key))))continue;
        const item={type:raw.type,x1:Math.max(0,Math.min(1,num("x1"))),y1:Math.max(0,Math.min(1,num("y1"))),x2:Math.max(0,Math.min(1,num("x2"))),y2:Math.max(0,Math.min(1,num("y2"))),color:/^#[0-9a-f]{6}$/i.test(raw.color||"")?raw.color:"#f2c879",width:Math.max(.5,Math.min(8,num("width")||1.5)),lineStyle:["solid","dashed","dotted"].includes(raw.lineStyle)?raw.lineStyle:"solid",visible:raw.visible!==false,locked:Boolean(raw.locked)};
        for(const key of ["time1","time2","time3","price1","price2","price3","offsetPrice","offsetY","opacity","fillOpacity","fontSize","x3","y3"])
          if(Number.isFinite(num(key)))item[key]=num(key);
        if(/^#[0-9a-f]{6}$/i.test(raw.fillColor||""))item.fillColor=raw.fillColor;
        if(typeof raw.text==="string")item.text=raw.text.slice(0,80);
        if(Array.isArray(raw.levels)){const levels=raw.levels.map(Number).filter(v=>Number.isFinite(v)&&v>=0&&v<=3).slice(0,25);if(levels.length)item.levels=[...new Set(levels)].sort((a,b)=>a-b);}
        item.extendLeft=Boolean(raw.extendLeft);item.extendRight=Boolean(raw.extendRight);
        if(item.type==="fibonacciExtension"&&(!Number.isFinite(item.time3)||!Number.isFinite(item.price3)))continue;
        imported.push(item);
      }
      if(!imported.length)throw new Error("هیچ ترسیم معتبر در فایل پیدا نشد.");
      drawings=[...drawings,...imported];persistDrawings();selectedDrawing=imported[imported.length-1];refreshDrawingStylebar();drawChart();
      notify(imported.length+" ترسیم وارد شد.");
    }catch(error){notify("ورود فایل ناموفق بود: "+String(error.message||error).slice(0,100));}
    event.target.value="";
  });
  function findDrawingAt(p){
    const plot=currentDrawingPlot();if(!plot)return null;
    const rect=canvas.getBoundingClientRect(),px=p.x*(rect.width-82)+12,py=p.y*(rect.height-46)+18;
    let best=null,bestDistance=18;
    const distanceToSegment=(ax,ay,bx,by)=>{
      const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy;
      const t=len?Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/len)):0;
      return Math.hypot(px-(ax+t*dx),py-(ay+t*dy));
    };
    drawings.forEach(d=>{
      if(d.visible===false)return;
      const a=drawingPoint(d,plot,1),b=drawingPoint(d,plot,2),x1=a.x,y1=a.y,x2=b.x,y2=b.y;
      for(const [handle,x,y] of [["start",x1,y1],["end",x2,y2],...(d.type==="fibonacciExtension"?[["third",drawingPoint(d,plot,3).x,drawingPoint(d,plot,3).y]]:[])]){
        const distance=Math.hypot(px-x,py-y);
        if(distance<bestDistance){best={drawing:d,handle};bestDistance=distance;}
      }
      const segments=[];
      if(d.type==="horizontal")segments.push([plot.left,y1,plot.rightEdge,y1]);
      else if(d.type==="vertical")segments.push([x1,plot.top,x1,plot.bottom]);
      else if(d.type==="ray"||d.type==="trend"){
        const dx=x2-x1,dy=y2-y1;
        if(Math.abs(dx)>.001){segments.push([d.type==="ray"&&dx>0?x1:plot.left,d.type==="ray"&&dx>0?y1: y1+(plot.left-x1)*dy/dx,d.type==="ray"&&dx<0?x1:plot.rightEdge,d.type==="ray"&&dx<0?y1:y1+(plot.rightEdge-x1)*dy/dx]);}
        else segments.push([x1,plot.top,x1,plot.bottom]);
      }else if(d.type==="horizontalRay")segments.push([x1,y1,plot.rightEdge,y1]);
      else if(d.type==="channel"){
        const off=Number.isFinite(d.offsetPrice)?priceToChartY(d.price1+d.offsetPrice,plot)-y1:(Number(d.offsetY)||0)*plot.ch;
        segments.push([x1,y1,x2,y2],[x1,y1+off,x2,y2+off],[x1,y1,x1,y1+off],[x2,y2,x2,y2+off]);
      }else if(d.type==="fibonacciFan"){
        [0,.236,.382,.5,.618,.786,1].forEach(level=>segments.push([x1,y1,x2,y1+(y2-y1)*level]));
      }else if(d.type==="text")segments.push([x1-5,y1-12,x1+55,y1-12]);
      else if(d.type==="trend"||d.type==="arrow"||d.type==="measure")segments.push([x1,y1,x2,y2]);
      else if(d.type==="rectangle"||d.type==="ellipse")segments.push([x1,y1,x2,y1],[x2,y1,x2,y2],[x2,y2,x1,y2],[x1,y2,x1,y1]);
      else if(d.type==="fibonacciExtension"){const p3=drawingPoint(d,plot,3),levels=Array.isArray(d.levels)&&d.levels.length?d.levels:[0,.618,1,1.272,1.618,2,2.618];levels.forEach(level=>{const yy=priceToChartY(d.price3+(d.price2-d.price1)*level,plot);segments.push([p3.x,yy,plot.rightEdge,yy]);});}
      else if(d.type==="fibonacci"){
        const levels=Array.isArray(d.levels)&&d.levels.length?d.levels:DEFAULT_FIBONACCI_LEVELS;
        levels.forEach(level=>{const yy=y1+(y2-y1)*level;segments.push([Math.min(x1,x2),yy,Math.max(x1,x2),yy]);});
      }
      segments.forEach(seg=>{const distance=distanceToSegment(...seg);if(distance<bestDistance){best={drawing:d,handle:null};bestDistance=distance;}});
    });
    return best;
  }
  canvas.addEventListener("pointermove",event=>{
    const rect=canvas.getBoundingClientRect();
    pointerPosition={x:event.clientX-rect.left,y:event.clientY-rect.top};
    canvas.style.cursor=pointerPosition.x>=rect.width-70?"ns-resize":(spaceHeld?"grab":"crosshair");
    if(isPricePanning){
      const values=visibleCandles(),height=Math.max(1,rect.height-46),range=panStartPriceScale.hi-panStartPriceScale.lo;
      const shift=(event.clientY-panStartY)/height*range;
      priceScale={lo:panStartPriceScale.lo+shift,hi:panStartPriceScale.hi+shift};
      drawChart();return;
    }
    if(isPanning){const barWidth=Math.max(1,(rect.width-82)/visibleCount);chartOffset=Math.max(0,Math.min(chartData.length-visibleCount,panStartOffset+Math.round((panStartX-event.clientX)/barWidth)));drawChart();return;}
    if(dragHandle&&selectedDrawing){
      const p=chartPoint(event);
      if(dragHandle==="move"&&dragLastPoint){const dx=p.x-dragLastPoint.x,dy=p.y-dragLastPoint.y,oldX2=selectedDrawing.x2??selectedDrawing.x1,oldY2=selectedDrawing.y2??selectedDrawing.y1;selectedDrawing.x1+=dx;selectedDrawing.y1+=dy;selectedDrawing.x2=oldX2+dx;selectedDrawing.y2=oldY2+dy;if(selectedDrawing.type==="fibonacciExtension"){selectedDrawing.x3+=dx;selectedDrawing.y3+=dy;}}
      else{const prefix=dragHandle==="start"?"1":dragHandle==="third"?"3":"2";selectedDrawing["x"+prefix]=p.x;selectedDrawing["y"+prefix]=p.y;}
      attachDrawingAnchors(selectedDrawing,{x:selectedDrawing.x1,y:selectedDrawing.y1},{x:selectedDrawing.x2??selectedDrawing.x1,y:selectedDrawing.y2??selectedDrawing.y1},selectedDrawing.type==="fibonacciExtension"?{x:selectedDrawing.x3,y:selectedDrawing.y3}:null);
      dragLastPoint=p;drawChart();return;
    }
    if(draftPoint){drawChart();return;}
    if(activeTool==="crosshair"||activeTool==="cursor")drawChart();
  });
  canvas.addEventListener("pointerup",()=>{if(isPanning){isPanning=false;canvas.style.cursor="crosshair";return;}if(isPricePanning){isPricePanning=false;canvas.style.cursor="crosshair";return;}if(dragHandle){dragHandle=null;dragLastPoint=null;persistDrawings();notify("ترسیم ذخیره شد.");}});
  canvas.addEventListener("pointercancel",()=>{if(isPanning){isPanning=false;drawChart();}if(isPricePanning){isPricePanning=false;drawChart();}if(dragHandle){dragHandle=null;dragLastPoint=null;persistDrawings();drawChart();}});
  canvas.addEventListener("pointerleave",()=>{pointerPosition=null;if(activeTool==="crosshair"&&!dragHandle)drawChart();});
  canvas.addEventListener("pointerdown",event=>{
    if(!chartData.length)return;
    const rect=canvas.getBoundingClientRect(),localX=event.clientX-rect.left,localY=event.clientY-rect.top;
    if(localX>=rect.width-70&&localY>=18&&localY<=rect.height-28){
      const values=visibleCandles();
      if(values.length){
        priceScale=currentPriceRange(values);
        panStartPriceScale={...priceScale};panStartY=event.clientY;isPricePanning=true;
        canvas.setPointerCapture?.(event.pointerId);event.preventDefault();return;
      }
    }
    if(spaceHeld){isPanning=true;panStartX=event.clientX;panStartOffset=chartOffset;canvas.setPointerCapture?.(event.pointerId);event.preventDefault();return;}
    const p=chartPoint(event);
    if(activeTool==="cursor"){
      const hit=findDrawingAt(p);
      selectedDrawing=hit?.drawing||null;
      if(selectedDrawing){const plot=currentDrawingPlot(),p1=drawingPoint(selectedDrawing,plot,1),p2=drawingPoint(selectedDrawing,plot,2);selectedDrawing.x1=(p1.x-plot.left)/plot.cw;selectedDrawing.y1=(p1.y-plot.top)/plot.ch;selectedDrawing.x2=(p2.x-plot.left)/plot.cw;selectedDrawing.y2=(p2.y-plot.top)/plot.ch;if(selectedDrawing.type==="fibonacciExtension"){const p3=drawingPoint(selectedDrawing,plot,3);selectedDrawing.x3=(p3.x-plot.left)/plot.cw;selectedDrawing.y3=(p3.y-plot.top)/plot.ch;}}
      dragHandle=hit?.drawing?.locked?null:(hit?(hit.handle||"move"):null);dragLastPoint=hit?p:null;refreshDrawingStylebar();
      if(dragHandle)canvas.setPointerCapture?.(event.pointerId);
      else{isPanning=true;panStartX=event.clientX;panStartOffset=chartOffset;canvas.setPointerCapture?.(event.pointerId);canvas.style.cursor="grabbing";}
      drawChart();return;
    }
    if(activeTool==="crosshair")return;
    if(activeTool==="eraser"){
      if(selectedDrawing){drawings=drawings.filter(d=>d!==selectedDrawing);selectedDrawing=null;persistDrawings();refreshDrawingStylebar();drawChart();notify("ترسیم انتخاب‌شده حذف شد.");}
      else notify("ابتدا یک ترسیم را با ابزار انتخاب انتخاب کن.");
      return;
    }
    if(activeTool==="horizontal"||activeTool==="vertical"||activeTool==="horizontalRay"||activeTool==="text"){
      const item={type:activeTool,x1:p.x,y1:p.y,x2:p.x,y2:p.y,text:activeTool==="text"?"متن":undefined,color:"#22c55e",width:1.5,lineStyle:"solid",visible:true,locked:false};
      attachDrawingAnchors(item,p,p);drawings.push(item);selectedDrawing=item;refreshDrawingStylebar();persistDrawings();drawChart();return;
    }
    if(!draftPoint){draftPoint={type:activeTool,x1:p.x,y1:p.y,x2:p.x,y2:p.y,color:"#22c55e",width:1.5,lineStyle:"solid"};notify("نقطه دوم را روی نمودار انتخاب کن.");}
    else if((activeTool==="channel"||activeTool==="fibonacciExtension")&&draftPoint.type===activeTool&&!draftPoint.secondPoint){draftPoint.x2=p.x;draftPoint.y2=p.y;draftPoint.secondPoint=true;notify(activeTool==="channel"?"نقطه سوم را برای تعیین عرض کانال انتخاب کن.":"نقطه سوم را برای مبدا امتداد فیبوناچی انتخاب کن.");drawChart();}
    else{
      const item={...draftPoint,x2:draftPoint.type==="channel"||draftPoint.type==="fibonacciExtension"?draftPoint.x2:p.x,y2:draftPoint.type==="channel"||draftPoint.type==="fibonacciExtension"?draftPoint.y2:p.y,x3:draftPoint.type==="fibonacciExtension"?p.x:undefined,y3:draftPoint.type==="fibonacciExtension"?p.y:undefined,offsetY:draftPoint.type==="channel"?p.y-(draftPoint.y1+(draftPoint.y2-draftPoint.y1)*((p.x-draftPoint.x1)/(Math.abs(draftPoint.x2-draftPoint.x1)<.0001?.0001:draftPoint.x2-draftPoint.x1))):0,visible:true,locked:false};delete item.secondPoint;attachDrawingAnchors(item,{x:item.x1,y:item.y1},{x:item.x2,y:item.y2},item.type==="channel"||item.type==="fibonacciExtension"?p:null);drawings.push(item);selectedDrawing=item;draftPoint=null;refreshDrawingStylebar();
      persistDrawings();drawChart();notify("ترسیم روی نمودار ذخیره شد.");
    }
  });
  document.addEventListener("keydown",event=>{
    if(event.code==="Space"&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||"")){spaceHeld=true;event.preventDefault();}
    if(!selectedDrawing||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||""))return;
    if(event.key==="Delete"||event.key==="Backspace"){
      drawings=drawings.filter(d=>d!==selectedDrawing);selectedDrawing=null;refreshDrawingStylebar();persistDrawings();drawChart();event.preventDefault();
    }else if(event.key.toLowerCase()==="h"){
      selectedDrawing.visible=selectedDrawing.visible===false;persistDrawings();drawChart();
      notify(selectedDrawing.visible?"ترسیم نمایش داده شد.":"ترسیم مخفی شد.");
    }else if(event.key.toLowerCase()==="l"){
      selectedDrawing.locked=!selectedDrawing.locked;persistDrawings();refreshDrawingStylebar();drawChart();
      notify(selectedDrawing.locked?"ترسیم قفل شد.":"قفل ترسیم باز شد.");
    }
  });
  document.addEventListener("keyup",event=>{if(event.code==="Space")spaceHeld=false;});
  canvas.addEventListener("wheel",event=>{
    if(!chartData.length)return;
    event.preventDefault();
    const rect=canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
    const factor=event.deltaY<0?0.88:1.14;
    if(x>=rect.width-70&&y>=18&&y<=rect.height-28){
      const values=visibleCandles();if(!values.length)return;
      const range=currentPriceRange(values),anchor=range.hi-(y-18)/Math.max(1,rect.height-46)*(range.hi-range.lo);
      const nextSpan=Math.max((range.hi-range.lo)*0.05,Math.min((range.hi-range.lo)*20,(range.hi-range.lo)*factor));
      const ratio=(anchor-range.lo)/(range.hi-range.lo);
      priceScale={lo:anchor-nextSpan*ratio,hi:anchor+nextSpan*(1-ratio)};
    }else{
      const oldCount=visibleCount,nextCount=Math.max(24,Math.min(1500,Math.round(oldCount*factor)));
      const plotLeft=12,plotWidth=Math.max(1,rect.width-82);
      const fraction=Math.max(0,Math.min(1,(x-plotLeft)/plotWidth));
      const oldEnd=Math.max(0,chartData.length-chartOffset),oldStart=Math.max(0,oldEnd-oldCount);
      const anchorIndex=oldStart+fraction*oldCount;
      const nextEnd=anchorIndex+nextCount*(1-fraction);
      visibleCount=nextCount;
      chartOffset=Math.max(0,Math.min(Math.max(0,chartData.length-visibleCount),Math.round(chartData.length-nextEnd)));
    }
    drawChart();drawRsi();
  },{passive:false});
  function drawVolume(){
    const holder=$("#volumeBars");if(!holder)return;holder.innerHTML="";
    const data=visibleCandles().slice(-34),vols=data.map(v=>v.volume).filter(v=>typeof v==="number"&&Number.isFinite(v)),max=vols.length?Math.max(...vols):0;
    data.forEach(v=>{const bar=document.createElement("i"),volume=v.volume;bar.style.height=max>0&&typeof volume==="number"&&Number.isFinite(volume)?Math.max(3,(volume/max)*42)+"px":"3px";bar.title=typeof volume==="number"&&Number.isFinite(volume)?volume.toFixed(3)+" million":"حجم در دسترس نیست";holder.appendChild(bar);});
    $("#volumeCaption").textContent=vols.length?(activeSource==="candl"?"Candl Replay · حجم CSV":activeSource==="twelveData"?"Twelve Data · حجم منبع":"Dukascopy · میلیون"):"حجم در دسترس نیست";
  }
  function calculateRsi(values,period=rsiPeriod){
    if(values.length<=period)return[];let gains=0,losses=0;
    for(let i=1;i<=period;i++){const d=values[i].close-values[i-1].close;if(d>0)gains+=d;else losses-=d;}
    let avgGain=gains/period,avgLoss=losses/period;const out=Array(period).fill(null);
    out.push(avgLoss===0?100:100-(100/(1+avgGain/avgLoss)));
    for(let i=period+1;i<values.length;i++){const d=values[i].close-values[i-1].close;avgGain=(avgGain*(period-1)+Math.max(d,0))/period;avgLoss=(avgLoss*(period-1)+Math.max(-d,0))/period;out.push(avgLoss===0?100:100-(100/(1+avgGain/avgLoss)));}
    return out;
  }
  function drawMacd(){
    const el=$("#macdCanvas"),label=$("#macdValue");if(!el)return;
    const rect=el.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
    el.width=Math.max(1,Math.round(rect.width*dpr));el.height=Math.max(1,Math.round(rect.height*dpr));
    const g=el.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,rect.width,rect.height);
    if(!chartData.length){label.textContent="—";return;}
    const end=Math.max(0,chartData.length-chartOffset),start=Math.max(0,end-visibleCount);
    const result=macd(chartData.slice(0,end)),line=result.line.slice(start,end),signal=result.signal.slice(start,end),hist=result.histogram.slice(start,end);
    const valid=[...line,...signal,...hist].filter(Number.isFinite);
    if(!valid.length){label.textContent="—";return;}
    const last=line.filter(Number.isFinite).at(-1);label.textContent=Number.isFinite(last)?last.toFixed(6):"—";
    const max=Math.max(...valid.map(Math.abs),1e-9),mid=rect.height/2,scale=(rect.height*.42)/max,step=rect.width/Math.max(1,hist.length);
    g.strokeStyle="rgba(145,165,211,.3)";g.beginPath();g.moveTo(0,mid);g.lineTo(rect.width,mid);g.stroke();
    hist.forEach((value,index)=>{if(!Number.isFinite(value))return;g.fillStyle=value>=0?"rgba(67,224,176,.65)":"rgba(255,130,152,.65)";const height=Math.max(1,Math.abs(value)*scale);g.fillRect(index*step+step*.18,value>=0?mid-height:mid,Math.max(1,step*.64),height);});
    const drawLine=(series,color)=>{g.beginPath();g.strokeStyle=color;g.lineWidth=1.4;let started=false;series.forEach((value,index)=>{if(!Number.isFinite(value))return;const x=index*step+step/2,y=mid-value*scale;if(!started){g.moveTo(x,y);started=true;}else g.lineTo(x,y);});if(started)g.stroke();};
    drawLine(line,"#91a5ff");drawLine(signal,"#f5c66b");
  }
  function drawRsi(){
    drawMacd();
    const el=$("#rsiCanvas"),label=$("#rsiValue");if(!el)return;const rect=el.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
    el.width=Math.max(1,Math.round(rect.width*dpr));el.height=Math.max(1,Math.round(rect.height*dpr));
    const c=el.getContext("2d");c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,rect.width,rect.height);
    const end=Math.max(0,chartData.length-chartOffset),start=Math.max(0,end-visibleCount);
    const lookbackStart=Math.max(0,start-rsiPeriod*5);
    const values=calculateRsi(chartData.slice(lookbackStart,end),rsiPeriod);
    const visibleStart=start-lookbackStart,visibleValues=values.slice(visibleStart),valid=visibleValues.filter(Number.isFinite);
    if(!valid.length){label.textContent="—";return;}label.textContent=valid[valid.length-1].toFixed(2);
    c.strokeStyle="rgba(145,165,255,.85)";c.lineWidth=1.5;c.beginPath();let started=false;
    visibleValues.forEach((v,i)=>{if(!Number.isFinite(v))return;const x=(i/Math.max(1,visibleValues.length-1))*rect.width,y=4+((100-v)/100)*(rect.height-8);if(!started){c.moveTo(x,y);started=true;}else c.lineTo(x,y);});c.stroke();
    [30,70].forEach(level=>{const y=4+((100-level)/100)*(rect.height-8);c.strokeStyle="rgba(151,174,211,.18)";c.setLineDash([3,3]);c.beginPath();c.moveTo(0,y);c.lineTo(rect.width,y);c.stroke();c.setLineDash([]);});
  }
  drawVolume();
  drawRsi();
  if ("ResizeObserver" in window) new ResizeObserver(() => { drawChart(); drawRsi(); }).observe(canvas.parentElement);
  else window.addEventListener("resize",drawChart);
  window.addEventListener("load",drawChart);
  setTimeout(() => { drawChart(); drawRsi(); selectPair(activePair); },100);
})();