import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FIBONACCI_LEVELS, normalizeFibonacciLevels, calculateFibonacciLevels } from "../fibonacci.js";

test("default retracement levels include the standard seven ratios", () => {
  assert.deepEqual(DEFAULT_FIBONACCI_LEVELS, [0, .236, .382, .5, .618, .786, 1]);
});

test("calculates ascending and descending price levels", () => {
  assert.equal(calculateFibonacciLevels(100, 200)[4].price, 161.8);
  assert.equal(calculateFibonacciLevels(200, 100)[4].price, 138.2);
});

test("normalizes custom levels, removes duplicates and sorts", () => {
  assert.deepEqual(normalizeFibonacciLevels([1, .5, .5, 0, 31, -1]), [0, .5, 1]);
});

test("rejects invalid anchors and empty valid levels", () => {
  assert.throws(() => calculateFibonacciLevels("x", 100), TypeError);
  assert.throws(() => normalizeFibonacciLevels([NaN, -2, 31]), RangeError);
});
