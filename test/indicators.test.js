import test from "node:test";
import assert from "node:assert/strict";
import { sma, ema, bollinger, macd } from "../indicators.js";

const sample = [1,2,3,4,5,6,7,8,9,10].map(close => ({ close }));

test("SMA returns null warmup and correct rolling means", () => {
  assert.deepEqual(sma(sample, 3), [null,null,2,3,4,5,6,7,8,9]);
});

test("EMA uses SMA seed and exponential smoothing", () => {
  const values = ema(sample, 3);
  assert.deepEqual(values.slice(0, 2), [null, null]);
  assert.equal(values[2], 2);
  assert.ok(values[3] > values[2]);
  assert.ok(values[9] < 10 && values[9] > 9);
});

test("Bollinger bands are ordered and symmetric around SMA", () => {
  const result = bollinger(sample, 3, 2);
  assert.equal(result[1], null);
  assert.ok(result[2].upper > result[2].middle);
  assert.ok(result[2].lower < result[2].middle);
  assert.ok(Math.abs((result[2].upper - result[2].middle) - (result[2].middle - result[2].lower)) < 1e-12);
});

test("MACD returns line, signal and histogram with warmup", () => {
  const result = macd(sample, 3, 5, 2);
  assert.equal(result.line.length, sample.length);
  assert.equal(result.signal.length, sample.length);
  assert.equal(result.histogram.length, sample.length);
  assert.equal(result.line[3], null);
  assert.ok(Number.isFinite(result.line[4]));
  assert.ok(Number.isFinite(result.signal[5]));
  assert.ok(Number.isFinite(result.histogram[5]));
});

test("indicator periods are validated", () => {
  assert.throws(() => sma(sample, 0), RangeError);
  assert.throws(() => ema(sample, 1.5), RangeError);
  assert.throws(() => bollinger(sample, 1), RangeError);
  assert.throws(() => macd(sample, 26, 12, 9), RangeError);
});
