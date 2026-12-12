export function sma(values, period = 20) {
  if (!Number.isInteger(period) || period < 1) throw new RangeError("period must be a positive integer");
  const out = Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    const value = Number(values[i]?.close ?? values[i]);
    if (!Number.isFinite(value)) { sum = 0; continue; }
    sum += value;
    if (i >= period) sum -= Number(values[i - period]?.close ?? values[i - period]);
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values, period = 20) {
  if (!Number.isInteger(period) || period < 1) throw new RangeError("period must be a positive integer");
  const out = Array(values.length).fill(null);
  if (values.length < period) return out;
  const closes = values.map(item => Number(item?.close ?? item));
  if (closes.slice(0, period).some(value => !Number.isFinite(value))) return out;
  let current = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = current;
  const multiplier = 2 / (period + 1);
  for (let i = period; i < closes.length; i++) {
    if (!Number.isFinite(closes[i])) continue;
    current = (closes[i] - current) * multiplier + current;
    out[i] = current;
  }
  return out;
}

export function bollinger(values, period = 20, multiplier = 2) {
  if (!Number.isInteger(period) || period < 2) throw new RangeError("period must be an integer >= 2");
  if (!Number.isFinite(multiplier) || multiplier <= 0) throw new RangeError("multiplier must be positive");
  const middle = sma(values, period);
  return middle.map((mean, index) => {
    if (mean === null) return null;
    const window = values.slice(index - period + 1, index + 1).map(item => Number(item?.close ?? item));
    const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / period;
    const deviation = Math.sqrt(variance) * multiplier;
    return { middle: mean, upper: mean + deviation, lower: mean - deviation };
  });
}

export function macd(values, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  if (!(fastPeriod > 0 && slowPeriod > fastPeriod && signalPeriod > 0)) {
    throw new RangeError("MACD periods must satisfy 0 < fast < slow and signal > 0");
  }
  const fast = ema(values, fastPeriod);
  const slow = ema(values, slowPeriod);
  const line = fast.map((value, index) => value === null || slow[index] === null ? null : value - slow[index]);
  const validStart = line.findIndex(value => value !== null);
  const signalInput = line.slice(validStart).map(close => ({ close }));
  const signalTail = ema(signalInput, signalPeriod);
  const signal = Array(values.length).fill(null);
  signalTail.forEach((value, index) => { signal[validStart + index] = value; });
  const histogram = line.map((value, index) => value === null || signal[index] === null ? null : value - signal[index]);
  return { line, signal, histogram };
}
