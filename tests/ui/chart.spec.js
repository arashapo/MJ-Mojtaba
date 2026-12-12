import { test, expect } from "@playwright/test";

const candles = Array.from({ length: 240 }, (_, index) => {
  const timestamp = Date.UTC(2025, 0, 1) + index * 15 * 60 * 1000;
  const open = 1.05 + Math.sin(index / 8) * 0.002;
  const close = open + Math.sin(index / 3) * 0.0008;
  return {
    timestamp,
    open,
    high: Math.max(open, close) + 0.0005,
    low: Math.min(open, close) - 0.0005,
    close,
    volume: 1 + (index % 9) / 10
  };
});

test.beforeEach(async ({ page }) => {
  page.on("pageerror", error => console.log("UI_PAGE_ERROR:", error.message));
  page.on("console", message => { if (message.type() === "error") console.log("UI_CONSOLE_ERROR:", message.text()); });
  page.on("requestfailed", request => console.log("UI_REQUEST_FAILED:", request.url(), request.failure()?.errorText));
  await page.route("**/api/candles**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ source: "UI fixture", pair: "EUR/USD", timeframe: "15m", candles })
  }));
  const dataResponse = page.waitForResponse(response => response.url().includes("/api/candles"));
  await page.goto("/");
  await dataResponse;
  await expect.poll(() => page.locator("#price").textContent()).not.toBe("—");
});

test("chart type, zoom and RSI period controls work", async ({ page }) => {
  await page.locator("#chartType").selectOption("line");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("mj-chart-type"))).toBe("line");
  await page.locator("#zoomIn").click();
  await page.locator("#zoomOut").click();
  await page.locator("#resetZoom").click();
  await page.locator("#rsiPeriod").selectOption("21");
  await expect(page.locator("#rsiPeriodLabel")).toHaveText("21");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("mj-rsi-period"))).toBe("21");
});

test("mouse independently zooms both scales and pans the chart", async ({ page }) => {
  const canvas = page.locator("#chartCanvas");
  const bounds = await canvas.boundingBox();

  await page.mouse.move(bounds.x + bounds.width * 0.45, bounds.y + bounds.height * 0.45);
  const beforeTimeZoom = await canvas.evaluate(el => el.toDataURL());
  await page.mouse.wheel(0, -240);
  await expect.poll(() => canvas.evaluate(el => el.toDataURL())).not.toBe(beforeTimeZoom);

  await page.mouse.move(bounds.x + bounds.width - 30, bounds.y + bounds.height * 0.45);
  const beforePriceZoom = await canvas.evaluate(el => el.toDataURL());
  await page.mouse.wheel(0, -240);
  await expect.poll(() => canvas.evaluate(el => el.toDataURL())).not.toBe(beforePriceZoom);

  await page.mouse.move(bounds.x + bounds.width - 30, bounds.y + bounds.height * 0.5);
  const beforePricePan = await canvas.evaluate(el => el.toDataURL());
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 30, bounds.y + bounds.height * 0.62);
  await page.mouse.up();
  await expect.poll(() => canvas.evaluate(el => el.toDataURL())).not.toBe(beforePricePan);

  await page.mouse.move(bounds.x + bounds.width * 0.5, bounds.y + bounds.height * 0.5);
  const beforeTimePan = await canvas.evaluate(el => el.toDataURL());
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.58, bounds.y + bounds.height * 0.5);
  await page.mouse.up();
  await expect.poll(() => canvas.evaluate(el => el.toDataURL())).not.toBe(beforeTimePan);

  const beforeReset = await canvas.evaluate(el => el.toDataURL());
  await page.locator("#resetZoom").click();
  await expect.poll(() => canvas.evaluate(el => el.toDataURL())).not.toBe(beforeReset);
});

test("settings tabs open and close correctly", async ({ page }) => {
  await page.locator("#openSettings").click();
  await expect(page.locator(".settings-modal")).toBeVisible();
  await page.locator('[data-settings-tab="scales"]').click();
  await expect(page.locator('[data-settings-page="scales"]')).toBeVisible();
  await page.locator("#closeSettings").click();
  await expect(page.locator("#settingsBackdrop")).not.toHaveClass(/open/);
});

test("drawing style changes persist per currency pair", async ({ page }) => {
  await page.locator('[data-tool="horizontal"]').click();
  const canvas = page.locator("#chartCanvas");
  const bounds = await canvas.boundingBox();
  await page.mouse.click(bounds.x + 180, bounds.y + 100);
  await expect(page.locator("#drawingStylebar")).toBeVisible();
  await page.locator("#drawingColor").fill("#3b82f6");
  await expect.poll(() => page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("mj-drawings-EUR/USD") || "[]");
    return items.at(-1)?.color;
  })).toBe("#3b82f6");
});

test("Dukascopy timeframe selection requests the chosen interval", async ({ page }) => {
  let requested = "";
  await page.route("**/api/candles**", async route => {
    requested = route.request().url();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ source: "UI fixture", pair: "EUR/USD", timeframe: "1H", candles })
    });
  });
  await page.locator('[data-frame="1H"]').click();
  await expect.poll(() => requested).toContain("timeframe=1h");
});


test("CSV import handles UTF-8 BOM and resamples larger intervals", async ({ page }) => {
  await page.locator("#dataProvider").selectOption("candl");
  const start = Date.UTC(2025, 0, 6);
  const rows = ["time,open,high,low,close,volume"];
  for (let i = 0; i < 16; i++) {
    const stamp = new Date(start + i * 15 * 60 * 1000).toISOString();
    const price = 1.07 + i * 0.0001;
    rows.push([stamp, price, price + 0.0004, price - 0.0003, price + 0.0001, 2].join(","));
  }
  const csv = "\uFEFF" + rows.join("\r\n");
  await page.locator("#candlCsvFile").setInputFiles({
    name: "candl-sample.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf8")
  });
  await expect(page.locator("#dataStatus")).toContainText("کندل");
  await page.locator('[data-frame="1H"]').click();
  await expect(page.locator("#chartFrame")).toHaveText("۱ ساعت");
  await expect(page.locator("#chartTooltip")).toContainText("Candl Replay");
});

test("browser mode explains server-side API key configuration", async ({ page }) => {
  await page.locator("#openSettings").click();
  await page.locator('[data-settings-tab="data"]').click();
  await expect(page.locator("#browserKeySettings")).toBeVisible();
});


test("drawing JSON import and export work", async ({ page }) => {
  const drawing = {
    type: "horizontal",
    x1: 0.1, y1: 0.4, x2: 0.9, y2: 0.4,
    color: "#22aa88", width: 2, visible: true, locked: false
  };
  await page.locator("#importDrawingFile").setInputFiles({
    name: "drawings.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, drawings: [drawing] }))
  });
  await expect.poll(() => page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("mj-drawings-EUR/USD") || "[]");
    return items.at(-1)?.color;
  })).toBe("#22aa88");
  await page.locator("#openDrawingObjects").click();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#exportDrawings").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain("MJ-drawings-EUR-USD");
});

test("SMA EMA Bollinger and MACD controls activate and persist", async ({ page }) => {
  const canvas = page.locator("#chartCanvas");
  const before = await canvas.evaluate(el => el.toDataURL());
  await page.locator("#showSma").check();
  await page.locator("#showEma").check();
  await page.locator("#showBollinger").check();
  await expect.poll(() => canvas.evaluate(el => el.toDataURL())).not.toBe(before);
  await page.locator("#showMacd").check();
  await expect(page.locator("#macdPanel")).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("mj-indicators") || "{}").macd)).toBe(true);
});

test("2H and monthly intervals are requested from Twelve Data", async ({ page }) => {
  let requested = "";
  await page.route("**/api/twelvedata/candles**", async route => {
    requested = route.request().url();
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({source:"Twelve fixture",candles})});
  });
  await page.locator("#dataProvider").selectOption("twelveData");
  await page.locator('[data-frame="2H"]').click();
  await expect.poll(() => requested).toContain("interval=2h");
  await page.locator('[data-frame="1M"]').click();
  await expect.poll(() => requested).toContain("interval=1month");
});

test("history range selector is sent to Dukascopy", async ({ page }) => {
  let requested = "";
  await page.route("**/api/candles**", async route => {
    requested = route.request().url();
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({source:"UI fixture",candles})});
  });
  await page.locator("#historyDays").selectOption("30");
  await expect.poll(() => requested).toContain("days=30");
});

test("watchlist refresh fetches independent quotes for listed pairs", async ({ page }) => {
  await page.locator("#refreshWatchlist").click();
  await expect(page.locator("#watchlistQuoteStatus")).toContainText("نماد به‌روزرسانی شد");
  await expect(page.locator("#pairList .pair-row strong").first()).not.toHaveText("—");
});

test("Fibonacci retracement and extension drawings can be edited and persisted", async ({ page }) => {
  const canvas = page.locator("#chartCanvas");
  const bounds = await canvas.boundingBox();
  await page.locator('[data-tool="fibonacci"]').click();
  await page.mouse.click(bounds.x + 180, bounds.y + 100);
  await page.mouse.click(bounds.x + 380, bounds.y + 190);
  await expect(page.locator("#drawingStylebar")).toBeVisible();
  await expect(page.locator("#drawingFibLevels")).toBeEnabled();
  await page.locator("#drawingFibLevels").fill("0,0.5,0.618,1");
  await page.locator("#drawingFibLevels").press("Tab");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("mj-drawings-EUR/USD") || "[]").at(-1)?.levels?.join(","))).toBe("0,0.5,0.618,1");
  await page.locator('[data-tool="fibonacciExtension"]').click();
  await page.mouse.click(bounds.x + 160, bounds.y + 120);
  await page.mouse.click(bounds.x + 320, bounds.y + 200);
  await page.mouse.click(bounds.x + 420, bounds.y + 140);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("mj-drawings-EUR/USD") || "[]").at(-1)?.type)).toBe("fibonacciExtension");
});

test("all drawing tools create and persist their supported object types", async ({ page }) => {
  const canvas = page.locator("#chartCanvas");
  const bounds = await canvas.boundingBox();
  const tools = [
    ["horizontal",1],["vertical",1],["horizontalRay",1],["text",1],
    ["trend",2],["ray",2],["arrow",2],["rectangle",2],["ellipse",2],
    ["fibonacciFan",2],["fibonacci",2],["measure",2],["channel",3],["fibonacciExtension",3]
  ];
  let offset = 0;
  for (const [tool,count] of tools) {
    await page.locator(`[data-tool="${tool}"]`).click();
    for (let point = 0; point < count; point++) {
      const x = bounds.x + 130 + ((offset + point) % 6) * 42;
      const y = bounds.y + 75 + ((offset + point) % 5) * 34;
      await page.mouse.click(x,y);
    }
    offset += count;
  }
  const types = await page.evaluate(() => JSON.parse(localStorage.getItem("mj-drawings-EUR/USD") || "[]").map(item => item.type));
  for (const [tool] of tools) expect(types).toContain(tool);
});

test("custom date range is sent to the historical data source", async ({ page }) => {
  let requested = "";
  await page.route("**/api/candles**", async route => {
    requested = route.request().url();
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({source:"UI fixture",candles})});
  });
  await page.locator("#historyFrom").fill("2026-01-01");
  await page.locator("#historyTo").fill("2026-01-31");
  await page.locator("#applyHistoryRange").click();
  await expect.poll(() => requested).toContain("from=2026-01-01");
  await expect.poll(() => requested).toContain("to=2026-01-31");
});
