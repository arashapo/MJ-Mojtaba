export const DEFAULT_FIBONACCI_LEVELS = Object.freeze([0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]);

export function normalizeFibonacciLevels(levels = DEFAULT_FIBONACCI_LEVELS) {
  if (!Array.isArray(levels)) throw new TypeError("Fibonacci levels must be an array");
  const normalized = [...new Set(levels.map(Number))]
    .filter(value => Number.isFinite(value) && value >= 0 && value <= 30)
    .sort((a, b) => a - b);
  if (!normalized.length) throw new RangeError("At least one valid Fibonacci level is required");
  return normalized;
}

export function calculateFibonacciLevels(startPrice, endPrice, levels = DEFAULT_FIBONACCI_LEVELS) {
  const start = Number(startPrice), end = Number(endPrice);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new TypeError("Fibonacci anchor prices must be finite numbers");
  }
  return normalizeFibonacciLevels(levels).map(ratio => ({
    ratio,
    percent: ratio * 100,
    price: start + (end - start) * ratio
  }));
}
