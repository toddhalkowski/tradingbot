export function compactUsd(value?: number | null, maximumFractionDigits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) return "N/A";
  if (Math.abs(value) < 1) return `$${value.toFixed(8).replace(/0+$/, "").replace(/\.$/, "")}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(value) >= 10_000 ? "compact" : "standard",
    maximumFractionDigits
  }).format(value);
}

export function percent(value?: number | null) {
  if (value === null || value === undefined || Number.isNaN(value)) return "N/A";
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(1)}%`;
}

export function safeNumber(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
