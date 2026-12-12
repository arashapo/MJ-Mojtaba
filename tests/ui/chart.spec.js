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

test("mouse wheel independently zooms time and price scales", async ({ page }) => {
  const canvas = page.locator("#chartCanvas");
  const bounds = await canvas.boundingBox();
  await expect.poll(() => canvas.getAttribute("data-visible-candles")).not.toBeNull();
  const initialCount = Number(await canvas.getAttribute("data-visible-candles"));
  const initialMin = Number(await canvas.getAttribute("data-price-min"));
  const initialMax = Number(await canvas.getAttribute("data-price-max"));

  await page.mouse.move(bounds.x + bounds.width * 0.45, bounds.y + bounds.height * 0.45);
  await page.mouse.wheel(0, -240);
  await expect.poll(() => Number(canvas.getAttribute("data-visible-candles"))).toBeLessThan(initialCount);

  const beforePriceZoomMin = Number(await canvas.getAttribute("data-price-min"));
  const beforePriceZoomMax = Number(await canvas.getAttribute("data-price-max"));
  await page.mouse.move(bounds.x + bounds.width - 30, bounds.y + bounds.height * 0.45);
  await page.mouse.wheel(0, -240);
  const afterPriceZoomMin = Number(await canvas.getAttribute("data-price-min"));
  const afterPriceZoomMax = Number(await canvas.getAttribute("data-price-max"));
  expect(afterPriceZoomMax - afterPriceZoomMin).toBeLessThan(beforePriceZoomMax - beforePriceZoomMin);

  const panStartMin = afterPriceZoomMin;
  await page.mouse.move(bounds.x + bounds.width - 30, bounds.y + bounds.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 30, bounds.y + bounds.height * 0.62);
  await page.mouse.up();
  await expect.poll(() => Number(canvas.getAttribute("data-price-min"))).not.toBe(panStartMin);

  await page.locator("#resetZoom").click();
  await expect.poll(() => Number(canvas.getAttribute("data-price-min"))).not.toBe(afterPriceZoomMin);
  expect(initialMax).toBeGreaterThan(initialMin);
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
