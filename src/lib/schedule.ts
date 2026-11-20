const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export function clockInZone(now: Date, timeZone: string) {
  const zone = timeZone.trim() || "Europe/Lisbon";
  try {
    return formatClock(now, zone);
  } catch {
    return formatClock(now, "Europe/Lisbon");
  }
}

function formatClock(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour === "24" ? "00" : hour}:${minute}`;
}

export function categoryIsOpen(
  availableFrom: string | null | undefined,
  availableUntil: string | null | undefined,
  now: Date,
  timeZone: string,
) {
  if (!availableFrom || !availableUntil) return true;
  if (!CLOCK.test(availableFrom) || !CLOCK.test(availableUntil)) return true;
  if (availableFrom === availableUntil) return true;
  const current = clockInZone(now, timeZone);
  if (availableFrom < availableUntil) return current >= availableFrom && current < availableUntil;
  return current >= availableFrom || current < availableUntil;
}

export type SalesRange = "today" | "week" | "month";

function zoneOffsetMs(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const bag = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = bag.hour === "24" ? "00" : bag.hour;
  const asUtc = Date.UTC(Number(bag.year), Number(bag.month) - 1, Number(bag.day), Number(hour), Number(bag.minute), Number(bag.second));
  return asUtc - date.getTime();
}

function zonedMidnight(year: number, month: number, day: number, timeZone: string) {
  const utc = new Date(Date.UTC(year, month - 1, day));
  return new Date(utc.getTime() - zoneOffsetMs(utc, timeZone));
}

export function dayKeyInZone(date: Date, timeZone: string) {
  const zone = timeZone.trim() || "Europe/Lisbon";
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function salesRangeStart(range: SalesRange, timeZone: string, now = new Date()) {
  const zone = timeZone.trim() || "Europe/Lisbon";
  const [year, month, day] = dayKeyInZone(now, zone).split("-").map(Number);
  const today = zonedMidnight(year, month, day, zone);
  if (range === "week") return new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000);
  if (range === "month") return zonedMidnight(year, month, 1, zone);
  return today;
}

export const LOW_STOCK_AT = 3;

export function availabilityOf(
  item: { soldOut: boolean; stockCount: number | null },
  categorySoldOut: boolean,
) {
  if (categorySoldOut || item.soldOut || item.stockCount === 0) return "out" as const;
  if (item.stockCount != null && item.stockCount <= LOW_STOCK_AT) return "low" as const;
  return "in" as const;
}
