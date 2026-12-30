import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { areaOf, besideText, check, distance, distanceToZone, feeText, cheapestLots, findLots, findPlaces, hoursText, inside, kindText, mappedLots, nearbyLots, openNow, priceText, stayCost } from "../app/logic.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
const M = 1 / 110950; // one metre of latitude
const square = (lat, lng, d = 0.001) => [[lat, lng], [lat, lng + d], [lat + d, lng + d], [lat + d, lng]];
const zone = (id, kind, ...rings) => ({ id, name: id, kind, rings });
const world = {
  zones: [zone("street", "enforcement", square(35.15, 126.85))],
  lots: [{ id: "lot", name: "lot", public: true, at: [35.16, 126.86] }],
  districts: [{ name: "Test-gu", limited: false, rings: [square(35.1, 126.8, 0.1)] }],
};

test("inside a zone is a certain no-parking result", () => {
  const r = check([35.1505, 126.8505], 10, world);
  assert.deepEqual([r.status, r.reason, r.certain, r.zone.id], ["zone", "inside", true, "street"]);
});
test("outside a zone but within GPS error still warns, and says it is uncertain", () => {
  const p = [35.15 - 30 * M, 126.8505];
  assert.deepEqual([check(p, 35, world).status, check(p, 35, world).certain], ["zone", false]);
  assert.equal(check(p, 25, world).status, "none");
});
test("a perfect reading still gets a minimum buffer", () => {
  assert.equal(check([35.15 - 8 * M, 126.8505], 1, world).reason, "edge");
  assert.equal(check([35.15 - 12 * M, 126.8505], 1, world).reason, "unlisted");
});
test("poor or missing accuracy never gives a verdict", () => {
  for (const a of [101, 5000, NaN, undefined, null]) {
    assert.equal(check([35.1505, 126.8505], a, world).reason, "rough");
  }
});
test("lot needs a close, accurate reading", () => {
  assert.equal(check([35.16, 126.86], 10, world).status, "lot");
  assert.equal(check([35.16, 126.86], 31, world).status, "none");
  assert.equal(check([35.16 + 45 * M, 126.86], 10, world).status, "none");
});
test("a zone always beats a lot at the same spot", () => {
  const w = { ...world, lots: [{ id: "x", public: true, at: [35.1505, 126.8505] }] };
  const r = check([35.1505, 126.8505], 5, w);
  assert.deepEqual([r.status, r.lot.id], ["zone", "x"]);
});
test("overlap: school zone first, then the smaller outline", () => {
  const big = zone("big", "enforcement", square(35.149, 126.849, 0.02));
  const p = [35.1505, 126.8505];
  assert.equal(check(p, 5, { ...world, zones: [big, ...world.zones] }).zone.id, "street");
  const school = zone("school", "school", square(35.149, 126.849, 0.02));
  assert.equal(check(p, 5, { ...world, zones: [...world.zones, school] }).zone.id, "school");
  assert.equal(check([35.16, 126.86], 5, { ...world, zones: [big] }).broad, true);
});
test("holes are not part of a zone", () => {
  const rings = [square(35.15, 126.85, 0.01), square(35.153, 126.853, 0.004)];
  assert.equal(inside([35.151, 126.851], rings), true);
  assert.equal(inside([35.155, 126.855], rings), false);
  assert.ok(distanceToZone([35.155, 126.855], rings) > 100);
});
test("outside Gwangju says so", () => {
  assert.equal(check([37.5665, 126.978], 10, world).reason, "outside");
});
test("distance is right to within 1%", () => {
  // Gwangju station to Gwangju Songjeong station, about 11.2 km by haversine
  const h = (a, b) => {
    const r = Math.PI / 180, s = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(s));
  };
  const a = [35.1653, 126.9093], b = [35.1376, 126.7911];
  assert.ok(Math.abs(distance(a, b) / h(a, b) - 1) < 0.01);
});

// Shipped data
const real = { ...read("zones"), districts: read("districts") };
test("shipped data is complete and lies in Gwangju", () => {
  assert.ok(real.zones.filter((z) => z.kind === "enforcement").length >= 250);
  assert.ok(real.zones.filter((z) => z.kind === "school").length >= 400);
  assert.equal(real.districts.length, 5);
  for (const z of real.zones) for (const r of z.rings) for (const [lat, lng] of r) {
    assert.ok(lat > 35 && lat < 35.3 && lng > 126.6 && lng < 127.1, z.name);
  }
});
test("every shipped zone is found from its own edge, and never reported as parking", () => {
  for (const z of real.zones) for (const ring of z.rings) {
    assert.equal(check(ring[0], 5, real).status, "zone", z.name);
  }
});
test("districts resolve known places; coverage limits are flagged", () => {
  const at = (p) => check(p, 10, real).district;
  assert.deepEqual([at([35.1595, 126.8526]).name, at([35.1595, 126.8526]).limited], ["Seo-gu", true]); // City Hall
  assert.deepEqual([at([35.1376, 126.7911]).name, at([35.1376, 126.7911]).limited], ["Gwangsan-gu", false]); // Songjeong station
  assert.equal(at([35.1469, 126.9198]).name, "Dong-gu"); // Asia Culture Center
});
test("nearest lots are sorted", () => {
  const m = nearbyLots([35.15, 126.88], real.lots).map((l) => l.metres);
  assert.equal(m.length, 3);
  assert.deepEqual(m, [...m].sort((a, b) => a - b));
  assert.ok(areaOf(square(35.15, 126.85)) > 9000);
});

test("a private lot is listed but never gives the official answer", () => {
  const w = { ...world, lots: [{ name: "private", public: false, at: [35.16, 126.86] }] };
  assert.equal(check([35.16, 126.86], 5, w).status, "none");
  assert.equal(nearbyLots([35.16, 126.86], w.lots).length, 1);
});
test("fees and hours read clearly, and unknowns are not guessed", () => {
  assert.equal(feeText({ cost: "free" }), "Free");
  assert.equal(feeText({ cost: "paid" }), "Paid, see the sign for rates");
  assert.equal(feeText({ cost: "paid", fee: [30, 700, 15, 350, 8000] }), "₩700 for the first 30 min, then ₩350 per 15 min, day pass ₩8,000");
  assert.equal(feeText({ cost: "paid", fee: [30, 0, 15, 350, null] }), "First 30 min free, then ₩350 per 15 min");
  assert.equal(feeText({}), "");
  const all = ["00:00", "23:59"];
  assert.equal(hoursText({ hours: [all, all, all] }), "24 hours");
  assert.equal(hoursText({ hours: [["08:00", "22:00"], all, all] }), "Weekdays 08:00–22:00, weekends and holidays 24 hours");
  assert.equal(hoursText({}), "");
});
test("real lots: inside Gwangju, and no two share a point", () => {
  assert.ok(real.lots.length > 300);
  assert.equal(new Set(real.lots.map((l) => l.at.join())).size, real.lots.length);
  for (const l of real.lots) assert.ok(real.districts.some((d) => inside(l.at, d.rings)), l.name);
});
test("standing in the road 30 m from any real lot is never official parking", () => {
  for (const l of real.lots) {
    const p = [l.at[0] + 30 / 110950, l.at[1]];
    const others = real.lots.some((o) => o.public && distance(p, o.at) <= 25);
    if (!others) assert.notEqual(check(p, 5, real).status, "lot", l.name);
  }
});

test("bus stops and hydrants count as no-parking, only when close", () => {
  const w = { zones: [], lots: [], districts: real.districts, places: { stops: [[35.16, 126.86]], hydrants: [[35.17, 126.86]] } };
  const north = (lat, m) => [lat + m / 110950, 126.86];
  const at = (p) => { const r = check(p, 5, w); return [r.status, r.reason, r.hazard?.kind]; };
  assert.deepEqual(at(north(35.16, 18)), ["zone", "hazard", "stop"]);
  assert.deepEqual(at(north(35.16, 22)), ["none", "unlisted", undefined]);
  assert.deepEqual(at(north(35.17, 13)), ["zone", "hazard", "hydrant"]);
  assert.deepEqual(at(north(35.17, 17)), ["none", "unlisted", undefined]);
  const lot = { ...w, lots: [{ name: "lot", public: true, at: [35.16, 126.86] }] };
  assert.equal(check([35.16, 126.86], 5, lot).status, "zone");
});
test("open now uses Korean time and the right day", () => {
  const lot = { hours: [["08:00", "22:00"], ["09:00", "18:00"], ["22:00", "02:00"]] };
  const at = (iso) => openNow(lot, Date.parse(`${iso}+09:00`));
  assert.deepEqual(["2026-12-28T07:59", "2026-12-28T08:00", "2026-12-26T19:00", "2026-12-27T23:00", "2026-12-27T01:00", "2026-12-27T12:00"].map(at), [false, true, false, true, true, false]);
  assert.equal(openNow({}), null);
});
test("search and filters combine", () => {
  const all = [["00:00", "23:59"], ["00:00", "23:59"], ["00:00", "23:59"]];
  const lots = [
    { name: "대인시장 주차장", address: "대인동 1", cost: "free", street: true, hours: all, at: [35.15, 126.91] },
    { name: "궁동 주차장", address: "궁동 2", cost: "paid", street: false, at: [35.16, 126.92] },
  ];
  const names = (o) => findLots(lots, o).map((l) => l.name[0]);
  assert.deepEqual(names({ query: "대인 시장" }), ["대"]);
  assert.deepEqual(names({ query: "궁동".normalize("NFD") }), ["궁"]);
  assert.deepEqual(names({ query: "궁동", free: true }), []);
  assert.deepEqual(names({ open: true }), ["대"]);
  assert.deepEqual(names({ point: [35.16, 126.92] }), ["궁", "대"]);
});

test("lots with past tickets at their own address carry a warning", () => {
  const lot = { at: [35.1, 126.8], street: false };
  assert.match(besideText(lot, { "35.1,126.8": [94, "2022", "2023"] }), /94 tickets .* 2022–2023, so stay fully inside the lot/);
  assert.equal(besideText(lot, {}), "");
  assert.equal(besideText(lot, undefined), "");
  const { beside } = JSON.parse(readFileSync(new URL("../app/data/enforcement.json", import.meta.url)));
  assert.ok(real.lots.filter((l) => besideText(l, beside)).length >= 8);
});

test("OpenStreetMap places are listed but never answer official parking", () => {
  const lots = mappedLots(read("osm").places);
  assert.ok(lots.length > 1000);
  for (const lot of lots.filter((_, i) => i % 10 === 0)) assert.notEqual(check(lot.at, 5, { ...real, lots }).status, "lot");
  assert.equal(findLots(lots, { official: true }).length, 0);
  assert.equal(kindText(mappedLots([{ at: [35, 126], access: "" }])[0]), "may be private");
  assert.match(kindText({ mapped: true, access: "customers" }), /customers/);
  assert.equal(kindText({ public: true }), "public lot");
});

test("destinations are found by name, English name, nickname and street address", () => {
  const list = read("names");
  const first = (text) => findPlaces(text, list, [35.16, 126.85]).places[0]?.name;
  assert.equal(first("광주송정역"), "광주송정역");
  assert.equal(first("광주 송정역"), "광주송정역");
  assert.equal(first("전남대병원"), "전남대학교병원");
  assert.match(first("Asia Culture Center"), /문화전당/);
  assert.deepEqual([first("서구 내방로 111"), findPlaces("내방로 111", list).exact], ["내방로 111", true]);
  assert.equal(findPlaces("내방로 99999", list).exact, false);
  assert.equal(findPlaces("양동시장 없는지점", list).exact, false);
  assert.deepEqual(findPlaces("ㅋㅋㅋㅋ", list).places, []);
  assert.deepEqual(findPlaces("  ", list).places, []);
});

test("stay prices follow the listed rate, cap at the day pass, and stay unknown when unknown", () => {
  const paid = { cost: "paid", fee: [30, 700, 15, 350, 8000] };
  assert.deepEqual([10, 30, 31, 60, 120, 480].map((m) => stayCost(paid, m)), [700, 700, 1050, 1400, 2800, 8000]);
  assert.equal(stayCost({ cost: "free", public: true }, 60), 0);
  assert.equal(stayCost({ cost: "mixed" }, 60), null);
  assert.equal(stayCost({ cost: "paid" }, 60), null);
  assert.equal(stayCost({ mapped: true, access: "", cost: "free" }, 60), null);
  assert.equal(stayCost({ mapped: true, access: "yes", cost: "free" }, 60), 0);
  assert.deepEqual([priceText(0), priceText(2800)], ["Free", "About ₩2,800"]);
  const at = (m) => [35.15 + m * M, 126.9];
  const { known, unknown } = cheapestLots([35.15, 126.9], [{ ...paid, at: at(50) }, { cost: "free", at: at(400) }, { at: at(20) }, { cost: "free", at: at(2000) }], 60);
  assert.deepEqual(known.map((l) => l.price), [0, 1400]);
  assert.equal(unknown.length, 1);
});
