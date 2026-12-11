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

  const pairs = {
    "EUR/USD": {price:"1.08426", change:"+0.18%  +0.00194", open:"1.08392", high:"1.08461", low:"1.08370", close:"1.08426", label:"یورو / دلار", symbol:"€"},
    "GBP/USD": {price:"1.27183", change:"+0.24%  +0.00304", open:"1.26870", high:"1.27210", low:"1.26840", close:"1.27183", label:"پوند / دلار", symbol:"£"},
    "USD/JPY": {price:"149.382", change:"−0.12%  −0.180", open:"149.570", high:"149.620", low:"149.310", close:"149.382", label:"دلار / ین", symbol:"¥"},
    "USD/CHF": {price:"0.88214", change:"−0.08%  −0.00071", open:"0.88280", high:"0.88301", low:"0.88190", close:"0.88214", label:"دلار / فرانک", symbol:"₣"},
    "AUD/USD": {price:"0.65872", change:"+0.31%  +0.00203", open:"0.65680", high:"0.65910", low:"0.65652", close:"0.65872", label:"دلار استرالیا", symbol:"A"},
    "USD/CAD": {price:"1.36791", change:"−0.16%  −0.00220", open:"1.37010", high:"1.37040", low:"1.36750", close:"1.36791", label:"دلار کانادا", symbol:"C"},
    "NZD/USD": {price:"0.61245", change:"+0.09%  +0.00055", open:"0.61180", high:"0.61280", low:"0.61155", close:"0.61245", label:"دلار نیوزیلند", symbol:"N"}
  };
  const frameNames = {"1m":"۱ دقیقه","5m":"۵ دقیقه","15m":"۱۵ دقیقه","30m":"۳۰ دقیقه","1H":"۱ ساعت","4H":"۴ ساعت","1D":"روزانه","1W":"هفتگی"};
  function notify(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
  }
  function selectPair(pair) {
    if (!pairs[pair]) return;
    activePair = pair;
    const p = pairs[pair];
    $("#activePair").textContent = pair;
    $("#chartPair").innerHTML = pair + ' <span class="live-dot"></span>';
    $("#price").textContent = p.price;
    $("#change").textContent = p.change;
    $("#change").className = p.change.startsWith("+") ? "positive" : "down";
    $("#openVal").textContent = p.open;
    $("#highVal").textContent = p.high;
    $("#lowVal").textContent = p.low;
    $("#closeVal").textContent = p.close;
    $$(".pair-row").forEach(row => row.classList.toggle("selected", row.dataset.pair === pair));
    drawChart();
  }
  $$(".pair-row").forEach(row => row.addEventListener("click", () => selectPair(row.dataset.pair)));
  $("#searchPairs").addEventListener("input", e => {
    const q = e.target.value.trim().toLowerCase();
    $$(".pair-row").forEach(row => row.hidden = !row.textContent.toLowerCase().includes(q));
  });
  $("#timeframes").addEventListener("click", e => {
    const btn = e.target.closest("button[data-frame]");
    if (!btn) return;
    activeFrame = btn.dataset.frame;
    $$("#timeframes button").forEach(b => b.classList.toggle("active", b === btn));
    $("#chartFrame").textContent = frameNames[activeFrame];
    drawChart();
  });
  $$(".tool").forEach(btn => btn.addEventListener("click", () => {
    activeTool = btn.dataset.tool;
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
  $("#indicatorsButton").addEventListener("click", () => notify("اندیکاتورها در نسخه نمایشی قابل مشاهده‌اند؛ تنظیمات بعداً اضافه می‌شود."));
  $("#symbolButton").addEventListener("click", () => {
    $("#searchPairs").focus();
    notify("برای تغییر نماد، یکی از جفت‌ارزهای فهرست سمت راست را انتخاب کن.");
  });

  function drawChart() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width, h = rect.height;
    ctx.clearRect(0, 0, w, h);
    const left = 12, right = 66, top = 18, bottom = 28;
    const cw = w - left - right, ch = h - top - bottom;
    const base = Number(pairs[activePair].price);
    const scale = activePair.includes("JPY") ? 0.075 : (base < 1 ? 0.00055 : 0.00075);
    const count = Math.max(35, Math.floor(cw / 10));
    let seed = activePair.split("").reduce((a,c) => a + c.charCodeAt(0), activeFrame.length * 41);
    const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const values = [];
    let value = base - scale * 3.2;
    for (let i=0;i<count;i++) {
      const drift = (rand() - .47) * scale * .72;
      const open = value;
      const close = open + drift;
      const high = Math.max(open,close) + rand()*scale*.28;
      const low = Math.min(open,close) - rand()*scale*.28;
      values.push({open,close,high,low});
      value = close;
    }
    const min = Math.min(...values.map(v=>v.low)) - scale*.3;
    const max = Math.max(...values.map(v=>v.high)) + scale*.3;
    const y = v => top + (max-v)/(max-min)*ch;
    const xStep = cw/count, bodyW = Math.max(3,Math.min(8,xStep*.58));
    ctx.font = '10px Vazirmatn, sans-serif';
    ctx.textAlign = 'left';
    for (let i=0;i<=5;i++) {
      const gy = top + ch*i/5;
      ctx.strokeStyle = "rgba(151,174,211,.10)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(left,gy); ctx.lineTo(w-right+4,gy); ctx.stroke();
      ctx.fillStyle = "#75849d";
      const val = max-(max-min)*i/5;
      ctx.fillText(val.toFixed(activePair.includes("JPY")?3:5),w-right+10,gy+3);
    }
    for (let i=0;i<=6;i++) {
      const gx = left + cw*i/6;
      ctx.strokeStyle = "rgba(151,174,211,.075)";
      ctx.beginPath(); ctx.moveTo(gx,top); ctx.lineTo(gx,top+ch); ctx.stroke();
      ctx.fillStyle="#75849d";
      const labels=["09:00","10:30","12:00","13:30","15:00","16:30","18:00"];
      ctx.fillText(labels[i],gx-16,h-8);
    }
    values.forEach((v,i)=>{
      const cx=left+i*xStep+xStep/2, up=v.close>=v.open, color=up?"#2bd4a0":"#ff7189";
      ctx.strokeStyle=color;ctx.lineWidth=1.15;ctx.beginPath();ctx.moveTo(cx,y(v.high));ctx.lineTo(cx,y(v.low));ctx.stroke();
      const yo=y(Math.max(v.open,v.close)), bh=Math.max(1.5,Math.abs(y(v.open)-y(v.close)));
      ctx.fillStyle=color;ctx.fillRect(cx-bodyW/2,yo,bodyW,bh);
    });
    const last=values[values.length-1].close, lastY=y(last);
    ctx.setLineDash([4,4]);ctx.strokeStyle="rgba(43,212,160,.55)";ctx.beginPath();ctx.moveTo(left,lastY);ctx.lineTo(w-right+4,lastY);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle="#1b9d7b";ctx.fillRect(w-right+5,lastY-9,58,18);
    ctx.fillStyle="#f1fff9";ctx.font="10px Vazirmatn";ctx.fillText(last.toFixed(activePair.includes("JPY")?3:5),w-right+8,lastY+4);
    if (activeTool === "crosshair") {
      const mx=left+cw*.62,my=top+ch*.43;
      ctx.setLineDash([3,4]);ctx.strokeStyle="rgba(188,201,255,.7)";
      ctx.beginPath();ctx.moveTo(mx,top);ctx.lineTo(mx,top+ch);ctx.moveTo(left,my);ctx.lineTo(w-right+4,my);ctx.stroke();ctx.setLineDash([]);
    }
  }
  function drawVolume() {
    const holder=$("#volumeBars");
    for(let i=0;i<34;i++){const bar=document.createElement("i");bar.style.height=(15+((i*17+13)%27))+"px";holder.appendChild(bar);}
  }
  drawVolume();
  if ("ResizeObserver" in window) new ResizeObserver(drawChart).observe(canvas.parentElement);
  else window.addEventListener("resize",drawChart);
  window.addEventListener("load",drawChart);
  setTimeout(drawChart,100);
})();