export function parseProviderTimestamp(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return NaN;
  const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
  const withZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : normalized + "Z";
  return Date.parse(withZone);
}

export function aggregateCandles(rows, frame) {
  if (!Array.isArray(rows) || !rows.length || !["2h", "1w", "1mth"].includes(frame)) return rows || [];
  const groups = new Map();
  for (const row of rows) {
    const date = new Date(row.timestamp);
    const bucket = frame === "2h"
      ? Math.floor(row.timestamp / 7200000) * 7200000
      : frame === "1w"
        ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
        : Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
    const current = groups.get(bucket);
    if (!current) groups.set(bucket, { ...row, timestamp: bucket });
    else {
      current.high = Math.max(current.high, row.high);
      current.low = Math.min(current.low, row.low);
      current.close = row.close;
      current.volume = current.volume == null || row.volume == null ? null : current.volume + row.volume;
    }
  }
  return [...groups.values()].sort((a, b) => a.timestamp - b.timestamp);
}
