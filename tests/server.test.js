import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";

let child;
let baseUrl;

async function freePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

before(async () => {
  const port = await freePort();
  baseUrl = "http://127.0.0.1:" + port;
  child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), TWELVE_DATA_API_KEY: "" },
    stdio: "ignore"
  });

  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("Test server exited before becoming ready.");
    try {
      const response = await fetch(baseUrl + "/api/health");
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Test server did not become ready within 8 seconds.");
});

after(() => {
  if (child && child.exitCode === null) child.kill();
});

test("local API health and static UI respond", async () => {
  const health = await fetch(baseUrl + "/api/health");
  assert.equal(health.status, 200);
  const healthBody=await health.json();
  assert.equal(healthBody.ok, true);
  assert.deepEqual(healthBody.timeframes,["1m","5m","15m","30m","1h","2h","4h","1d","1w","1month"]);

  const page = await fetch(baseUrl + "/");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /MJ Mojtaba/);
});

test("invalid pair, side, and day ranges are rejected before provider access", async () => {
  const cases = [
    ["/api/candles?pair=not-a-pair", "unsupported pair"],
    ["/api/candles?pair=eurusd&side=mid", "unsupported price side"],
    ["/api/candles?pair=eurusd&days=0", "zero days"],
    ["/api/candles?pair=eurusd&days=367", "more than one year"],
    ["/api/candles?pair=eurusd&days=1.5", "fractional days"],
    ["/api/candles?pair=eurusd&days=abc", "non-numeric days"],
    ["/api/candles?pair=eurusd&timeframe=1q", "unsupported Dukascopy timeframe"]
  ];

  for (const [path, label] of cases) {
    const response = await fetch(baseUrl + path);
    assert.equal(response.status, 400, label);
    assert.equal(response.headers.get("access-control-allow-origin"), null, "local API must not publish wildcard CORS");
  }
});

test("Dukascopy accepts supported non-M15 timeframe before provider access", async () => {
  const response = await fetch(baseUrl + "/api/candles?pair=eurusd&timeframe=1h&days=0");
  const body = await response.json();
  assert.equal(response.status, 400);
  assert.match(body.error, /روز/);
  assert.doesNotMatch(body.error, /تایم‌فریم/);
});

test("GBP/JPY is accepted by server-side pair validation", async () => {
  const response = await fetch(baseUrl + "/api/candles?pair=gbpjpy&days=0");
  const body = await response.json();
  assert.equal(response.status, 400);
  assert.match(body.error, /روز/);
  assert.doesNotMatch(body.error, /پشتیبانی نمی‌شود/);
});

test("Dukascopy validates the new 2H and monthly intervals before provider access", async () => {
  for (const timeframe of ["2h", "1w", "1mth"]) {
    const response = await fetch(baseUrl + "/api/candles?pair=eurusd&timeframe=" + timeframe + "&days=0");
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.match(body.error, /روز/);
    assert.doesNotMatch(body.error, /تایم‌فریم/);
  }
});
test("custom Dukascopy date ranges reject reversed, invalid and oversized dates", async () => {
  const cases = [
    "from=2026-12-12&to=2026-12-11",
    "from=2026-02-30&to=2026-03-01",
    "from=2024-01-01&to=2025-01-01"
  ];
  for (const range of cases) {
    const response = await fetch(baseUrl + "/api/candles?pair=eurusd&" + range);
    assert.equal(response.status, 400, range);
  }
});

test("custom minute-level date ranges are capped at 5,000 candles", async () => {
  const dukascopy = await fetch(baseUrl + "/api/candles?pair=eurusd&timeframe=1m&from=2026-01-01&to=2026-01-31");
  assert.equal(dukascopy.status, 400);
  const twelve = await fetch(baseUrl + "/api/twelvedata/candles?pair=EUR%2FUSD&interval=1min&from=2026-01-01&to=2026-01-31");
  assert.equal(twelve.status, 400);
});
test("Twelve Data rejects reversed custom date ranges before provider access", async () => {
  const response = await fetch(baseUrl + "/api/twelvedata/candles?pair=EUR%2FUSD&interval=1day&from=2026-12-12&to=2026-12-11");
  assert.equal(response.status, 400);
});
test("Twelve Data endpoint requires a server-side API key", async () => {
  const response = await fetch(baseUrl + "/api/twelvedata/candles?pair=EUR%2FUSD&interval=15min");
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.match(body.error, /کلید Twelve Data/);
});
test("Twelve Data validates history range before checking provider credentials", async () => {
  const response = await fetch(baseUrl + "/api/twelvedata/candles?pair=EUR%2FUSD&interval=1day&days=367");
  assert.equal(response.status, 400);
});

test("malformed encoded static paths return 400 without terminating the server", async () => {
  const response = await fetch(baseUrl + "/%E0%A4%A");
  assert.equal(response.status, 400);
  const health = await fetch(baseUrl + "/api/health");
  assert.equal(health.status, 200);
});
test("Twelve Data endpoint validates timeframe before provider access", async () => {
  const response = await fetch(baseUrl + "/api/twelvedata/candles?pair=EUR%2FUSD&interval=unsupported");
  assert.equal(response.status, 400);
});
