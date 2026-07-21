import { formatCurrency } from "./format";

function trimTrailingZero(value: string) {
  return value.endsWith(".0") ? value.slice(0, -2) : value;
}

function withCommas(value: string) {
  const [whole, decimal] = value.split(".");
  const formattedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decimal ? `${formattedWhole}.${decimal}` : formattedWhole;
}

export function compactUsd(value?: number | null, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) return "N/A";

  const abs = Math.abs(value);
  if (abs < 1) return formatCurrency(value, 8);

  if (abs < 10_000) {
    return `$${withCommas(trimTrailingZero(value.toFixed(digits)))}`;
  }

  const units = [
    { value: 1_000_000_000_000, suffix: "T" },
    { value: 1_000_000_000, suffix: "B" },
    { value: 1_000_000, suffix: "M" },
    { value: 1_000, suffix: "K" }
  ];

  const unit = units.find((item) => abs >= item.value);
  if (!unit) return `$${withCommas(trimTrailingZero(value.toFixed(digits)))}`;

  const scaled = value / unit.value;
  const decimals = Math.abs(scaled) >= 100 ? 0 : 1;
  return `$${trimTrailingZero(scaled.toFixed(decimals))}${unit.suffix}`;
}
