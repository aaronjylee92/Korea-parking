// Decides what to say about a spot. Pure functions, no browser APIs. Points are [lat, lng].

export const STATUS = {
  zone: "Known no-parking zone",
  lot: "Official parking here",
  none: "No data, check the curb",
};

const M_PER_LAT = 110950;
const MIN_BUFFER = 10; // metres; outlines and GPS are never exact, however confident the phone is
const MAX_ACCURACY = 100; // beyond this a reading cannot tell one street from the next
const LOT_RADIUS = 25; // lots are single points; wider than this swallows the streets around them
const LOT_MAX_ACCURACY = 30;
const STOP_RULE = 10; // metres from a bus stop sign, by law
const HYDRANT_RULE = 5;
const POINT_SLACK = 10; // stops and hydrants are single points, and so is a phone
const BROAD_AREA = 200000; // m2; an outline this big covers a neighbourhood, not a street

const mPerLng = (lat) => 111320 * Math.cos((lat * Math.PI) / 180);

export function distance(a, b) {
  return Math.hypot((a[0] - b[0]) * M_PER_LAT, (a[1] - b[1]) * mPerLng(a[0]));
}

// Even-odd across all rings, so a ring inside another is a hole.
export function inside([lat, lng], rings) {
  let hit = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [y1, x1] = ring[i];
      const [y2, x2] = ring[j];
      if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) hit = !hit;
    }
  }
  return hit;
}

export function distanceToZone(p, rings) {
  if (inside(p, rings)) return 0;
  const kx = mPerLng(p[0]);
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = (ring[j][1] - p[1]) * kx;
      const ay = (ring[j][0] - p[0]) * M_PER_LAT;
      const dx = (ring[i][1] - p[1]) * kx - ax;
      const dy = (ring[i][0] - p[0]) * M_PER_LAT - ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len)) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}

export function areaOf(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][1] * ring[i][0] - ring[i][1] * ring[j][0];
  }
  return (Math.abs(sum) / 2) * M_PER_LAT * mPerLng(ring[0][0]);
}

export function nearbyLots(p, lots, count = 3) {
  return lots
    .map((lot) => ({ ...lot, metres: distance(p, lot.at) }))
    .sort((a, b) => a.metres - b.metres)
    .slice(0, count);
}

/** true, false, or null when the list gives no hours. Hours are Korean time, whatever the phone is set to. */
export function openNow({ hours }, now = Date.now()) {
  if (!hours) return null;
  const korea = new Date(now + 9 * 3600000);
  const weekday = korea.getUTCDay();
  const [open, close] = hours[weekday === 0 ? 2 : weekday === 6 ? 1 : 0];
  const time = korea.toISOString().slice(11, 16);
  return open <= close ? time >= open && time <= close : time >= open || time <= close;
}

const plain = (text) => text.normalize("NFC").toLowerCase().replace(/\s+/g, "");

/** Lots matching a typed name or address and every chosen filter; nearest first when a point is known. */
export function findLots(lots, { query = "", official = false, free = false, street = false, open = false, point = null, count = 3, now } = {}) {
  const wanted = plain(query);
  const found = lots.filter((l) =>
    (!wanted || plain(`${l.name} ${l.address}`).includes(wanted)) &&
    (!official || l.public) && (!free || l.cost === "free") && (!street || l.street) && (!open || openNow(l, now)));
  return point ? nearbyLots(point, found, count) : found.slice(0, count);
}

const ROADSIDE = new Set(["street_side", "lane", "layby", "on_street"]);

/** OpenStreetMap places as lots. `public` stays false, so they can never give the "Official parking here" answer. */
export function mappedLots(places = []) {
  return places.map((p) => ({
    ...p, name: p.name || (ROADSIDE.has(p.type) ? "Unnamed roadside parking" : "Unnamed parking area"),
    address: "", public: false, street: false, mapped: true,
  }));
}

/** What sort of parking a lot is, in a few words. */
export function kindText(lot) {
  if (!lot.mapped) return lot.street ? "street parking" : lot.public ? "public lot" : "private lot";
  if (/customers|destination/.test(lot.access)) return "for customers or visitors";
  return /yes|permissive/.test(lot.access) ? "mapped as open to anyone" : "may be private";
}

/** A warning for lots whose own address appears in past ticket records. `beside` maps "lat,lng" to [count, from, to]. */
export function besideText(lot, beside) {
  const found = beside?.[lot.at.join()];
  if (!found) return "";
  const [count, from, to] = found;
  return `Careful: ${count} tickets were recorded at this address in ${from === to ? from : `${from}–${to}`}, so stay fully inside the ${lot.street ? "marked bays" : "lot"}.`;
}

const won = (n) => `₩${n.toLocaleString("en-US")}`;

export function feeText({ cost, fee }) {
  if (cost === "free") return "Free";
  if (cost === "mixed") return "Free at some times, paid at others";
  if (cost !== "paid") return "";
  if (!fee) return "Paid, see the sign for rates";
  const [first, price, step, stepPrice, dayMax] = fee;
  const start = price ? `${won(price)} for the first ${first} min` : `First ${first} min free`;
  return `${start}, then ${won(stepPrice)} per ${step} min${dayMax ? `, day pass ${won(dayMax)}` : ""}`;
}

export function hoursText({ hours }) {
  if (!hours) return "";
  const [week, sat, holiday] = hours.map(([a, b]) => (a === "00:00" && b >= "23:59" ? "24 hours" : `${a}–${b}`));
  if (week === sat && week === holiday) return week;
  if (sat === holiday) return `Weekdays ${week}, weekends and holidays ${sat}`;
  return `Weekdays ${week}, Sat ${sat}, Sun and holidays ${holiday}`;
}

/**
 * accuracy: radius in metres from the phone, or 0 for a spot picked on the map.
 * Returns { status, reason, certain, zone, broad, hazard, lot, district }.
 * A zone always wins over a lot; the lot is still returned so the screen can mention it.
 * places: { stops, hydrants }, optional lists of points. hazard is the closest one in range.
 * reason: "inside" | "edge" | "hazard" | "lot" | "rough" | "outside" | "unlisted"
 */
function closestHazard(p, { stops = [], hydrants = [] } = {}) {
  let best = null;
  for (const [kind, list, rule] of [["hydrant", hydrants, HYDRANT_RULE], ["stop", stops, STOP_RULE]]) {
    for (const at of list) {
      if (Math.abs(at[0] - p[0]) > 0.0003) continue; // about 33 m; skips most of the list cheaply
      const metres = distance(p, at);
      if (metres <= rule + POINT_SLACK && (!best || metres < best.metres)) best = { kind, metres };
    }
  }
  return best;
}

export function check(p, accuracy, { zones, lots, districts, places }) {
  const district = districts.find((d) => inside(p, d.rings)) ?? null;
  const result = { status: "none", reason: "unlisted", certain: false, zone: null, broad: false, hazard: null, lot: null, district };

  if (!Number.isFinite(accuracy) || accuracy > MAX_ACCURACY) return { ...result, reason: "rough" };

  // Private lots are listed nearby but never give the "official" answer: downtown is full of them.
  const [closest] = nearbyLots(p, lots.filter((l) => l.public), 1);
  const lot = closest && closest.metres <= LOT_RADIUS && accuracy <= LOT_MAX_ACCURACY ? closest : null;

  const buffer = Math.max(accuracy, MIN_BUFFER);
  const near = zones
    .map((zone) => ({ zone, metres: distanceToZone(p, zone.rings), area: areaOf(zone.rings[0]) }))
    .filter((z) => z.metres <= buffer)
    // Closest first; inside several, a school zone (higher fines) then the most specific outline.
    .sort((a, b) => a.metres - b.metres || (b.zone.kind === "school") - (a.zone.kind === "school") || a.area - b.area);
  const hazard = closestHazard(p, places);
  if (near.length) {
    const { zone, metres, area } = near[0];
    const certain = metres === 0;
    return { ...result, status: "zone", reason: certain ? "inside" : "edge", certain, zone, broad: area > BROAD_AREA, hazard, lot };
  }

  if (!district) return { ...result, reason: "outside" };

  if (hazard) return { ...result, status: "zone", reason: "hazard", hazard, lot };

  return lot ? { ...result, status: "lot", reason: "lot", lot } : result;
}
