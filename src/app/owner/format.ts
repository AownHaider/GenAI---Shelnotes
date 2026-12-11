export const formatNumber = (value: number | null) => value === null ? "N/A" : value.toFixed(2);
export const formatPercent = (value: number | null) => value === null ? "N/A" : value.toFixed(1) + "%";
export const formatLatency = (value: number | null) => value === null ? "N/A" : (value / 1000).toFixed(1) + " s";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function formatDate(value: string, includeTime = false) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? "N/A" : (includeTime ? timeFormat : dateFormat).format(parsed);
}
