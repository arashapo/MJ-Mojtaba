import test from "node:test";
import assert from "node:assert/strict";
import { parseProviderTimestamp, aggregateCandles } from "../market-data.js";

test("provider timestamps support UTC, naive UTC and explicit offsets", () => {
  assert.equal(parseProviderTimestamp("2026-12-12 10:15:00"), Date.UTC(2026,11,12,10,15));
  assert.equal(parseProviderTimestamp("2026-12-12T10:15:00Z"), Date.UTC(2026,11,12,10,15));
  assert.equal(parseProviderTimestamp("2026-12-12T12:15:00+02:00"), Date.UTC(2026,11,12,10,15));
  assert.equal(parseProviderTimestamp("not-a-date"), NaN);
});

test("two-hour aggregation preserves OHLC order and sums volume", () => {
  const rows = [0,1,2].map((hour,index) => ({
    timestamp: Date.UTC(2026,0,1,hour),
    open: 1 + index, high: 1.5 + index, low: .5 + index, close: 1.2 + index, volume: 10
  }));
  const result = aggregateCandles(rows, "2h");
  assert.equal(result.length, 2);
  assert.equal(result[0].open, 1);
  assert.equal(result[0].close, 2.2);
  assert.equal(result[0].high, 2.5);
  assert.equal(result[0].low, .5);
  assert.equal(result[0].volume, 20);
});

test("monthly aggregation uses UTC calendar boundaries", () => {
  const rows = [
    { timestamp: Date.UTC(2026,0,31,23), open:1, high:2, low:.5, close:1.5, volume:3 },
    { timestamp: Date.UTC(2026,1,1,0), open:1.5, high:2.5, low:1, close:2, volume:4 }
  ];
  const result = aggregateCandles(rows, "1mth");
  assert.equal(result.length, 2);
  assert.equal(result[0].timestamp, Date.UTC(2026,0,1));
  assert.equal(result[1].timestamp, Date.UTC(2026,1,1));
});

test("weekly aggregation starts on Monday in UTC", () => {
  const rows = [
    { timestamp: Date.UTC(2026,0,5,0), open:1, high:1.2, low:.9, close:1.1, volume:2 },
    { timestamp: Date.UTC(2026,0,6,0), open:1.1, high:1.3, low:1, close:1.2, volume:3 },
    { timestamp: Date.UTC(2026,0,12,0), open:1.2, high:1.4, low:1.1, close:1.3, volume:4 }
  ];
  const result = aggregateCandles(rows, "1w");
  assert.equal(result.length, 2);
  assert.equal(result[0].timestamp, Date.UTC(2026,0,5));
  assert.equal(result[0].volume, 5);
  assert.equal(result[1].timestamp, Date.UTC(2026,0,12));
});
