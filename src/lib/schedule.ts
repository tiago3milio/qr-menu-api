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

export const LOW_STOCK_AT = 3;

export function availabilityOf(
  item: { soldOut: boolean; stockCount: number | null },
  categorySoldOut: boolean,
) {
  if (categorySoldOut || item.soldOut || item.stockCount === 0) return "out" as const;
  if (item.stockCount != null && item.stockCount <= LOW_STOCK_AT) return "low" as const;
  return "in" as const;
}
