import { STATUS, WALK, besideText, cheapestLots, check, distance, feeText, findLots, findPlaces, hoursText, kindText, mappedLots, nearestZone, priceText } from "./logic.js";
import { KINDS, addNote, clearParked, deleteNote, elapsed, exportNotes, getMarks, getNotes, getParked, importNotes, markOf, notesNear, setMark, setParked } from "./store.js";

const $ = (id) => document.getElementById(id);
const RED = "#c8202f";
const BLUE = "#1257b8";
const SCHOOL = "#8a4b00";
const GWANGJU = [35.1595, 126.8526];

const SIGNS = {
  zone: '<circle cx="30" cy="30" r="29" fill="#fff"/><circle cx="30" cy="30" r="24" fill="#1257b8" stroke="#c8202f" stroke-width="7"/><path d="M13.5 13.5l33 33" stroke="#c8202f" stroke-width="7"/>',
  lot: '<rect x="1" y="1" width="58" height="58" rx="8" fill="#1257b8" stroke="#fff" stroke-width="2"/><path d="M23 47V14h10a10 10 0 0 1 0 20H23" fill="none" stroke="#fff" stroke-width="7"/>',
  none: '<path d="M30 3l28 52H2z" fill="#ffcf33" stroke="#171b20" stroke-width="3" stroke-linejoin="round"/><path d="M30 21v17" stroke="#171b20" stroke-width="5"/><circle cx="30" cy="46" r="3" fill="#171b20"/>',
  idle: '<circle cx="30" cy="30" r="24" fill="none" stroke="#7b8794" stroke-width="4"/><circle cx="30" cy="30" r="7" fill="#7b8794"/><path d="M30 1v11M30 48v11M1 30h11M48 30h11" stroke="#7b8794" stroke-width="4"/>',
};

let data;
let watchId = null;
let following = false;
let marker;
let halo;
let current = null; // the spot on screen: { point, picked, place }
let noteAt = null; // fixed when the form opens, so walking away does not move the note
let carMarker = null;
let chosenLot = null; // the lot shown on the map from the list or a marker
let lotPin = null;
let names = null; // the place list, loaded when the destination box is first used
let redrawLots = () => {};
const DOOR = 50; // metres; a building's middle is this far from its street, more or less
const noteLayer = L.layerGroup();

const map = L.map("map", { zoomControl: false }).setView(GWANGJU, 12);
map.attributionControl.setPrefix(false);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);

const metres = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

function show(status, title, detail) {
  $("answer").dataset.status = status;
  $("sign").innerHTML = `<svg viewBox="0 0 60 60" width="60" height="60">${SIGNS[status]}</svg>`;
  $("title").textContent = title;
  $("detail").textContent = detail;
}

function clearResult() {
  $("limited").hidden = true;
  $("unplaced").hidden = true;
  $("enforcement").hidden = true;
  $("notes").hidden = true;
  $("actions").hidden = true;
  $("problem").hidden = true;
  current = null;
  renderParked(); // drops the distance, which is no longer known
}

// Safari can throw just for touching localStorage when storage is blocked.
const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const day = (time) => new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function saved(ok) {
  $("problem").hidden = ok;
  if (!ok) $("problem").textContent = "Couldn't save. This phone is blocking storage or is full.";
  else navigator.storage?.persist?.().catch(() => {});
  return ok;
}

function renderParked() {
  const car = getParked(storage);
  $("parked").hidden = !car;
  carMarker?.remove();
  carMarker = null;
  if (!car) return;
  const away = current && !current.picked ? distance(current.point, car.at) : null;
  const where = away === null ? "" : away < 20 ? " You're right by it." : ` It's ${metres(away)} away.`;
  $("parked-info").textContent = `Parked ${elapsed(Date.now() - car.time)}.${where}`;
  $("parked-walk").href = `https://map.naver.com/p/directions/-/${car.at[1]},${car.at[0]},My%20car/-/walk`;
  carMarker = L.marker(car.at, { interactive: false, keyboard: false, icon: L.divIcon({ className: "", iconSize: [34, 24], html: '<svg viewBox="0 0 34 24" width="34" height="24"><path d="M3 12l5-9h18l5 9v9H3z" fill="#171b20" stroke="#fff" stroke-width="2"/><circle cx="9" cy="16" r="2.5" fill="#fff"/><circle cx="25" cy="16" r="2.5" fill="#fff"/></svg>' }) }).addTo(map);
}

function renderNotes() {
  const notes = getNotes(storage);
  noteLayer.clearLayers();
  for (const n of notes) {
    L.circleMarker(n.at, { radius: 7, color: "#fff", weight: 2, fillColor: n.kind === "ok" ? "#1b7f4b" : RED, fillOpacity: 1, interactive: false }).addTo(noteLayer);
  }
  const near = current ? notesNear(current.point, notes) : [];
  $("notes").hidden = !near.length;
  $("note-list").replaceChildren(
    ...near.map((n) => {
      const li = document.createElement("li");
      const text = document.createElement("span");
      const kind = document.createElement("strong");
      kind.textContent = KINDS[n.kind];
      const info = document.createElement("span");
      info.textContent = [day(n.time), n.text].filter(Boolean).join(": ");
      text.append(kind, info);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "second";
      remove.textContent = "Delete";
      remove.setAttribute("aria-label", `Delete note from ${day(n.time)}`);
      remove.addEventListener("click", () => {
        if (confirm("Delete this note?") && saved(deleteNote(storage, n.id))) renderNotes();
      });
      li.append(text, remove);
      return li;
    }),
  );
}

function closeForm() {
  noteAt = null;
  $("note-form").reset();
  $("note-form").hidden = true;
  $("actions").hidden = !current;
}

function setUpNotesAndCar() {
  noteLayer.addTo(map);
  $("park").addEventListener("click", () => {
    if (getParked(storage) && !confirm("Replace your saved parking spot?")) return;
    if (saved(setParked(storage, current.point))) {
      renderParked();
      $("parked").scrollIntoView({ block: "nearest" });
    }
  });
  $("parked-clear").addEventListener("click", () => {
    if (saved(clearParked(storage))) renderParked();
  });
  $("note").addEventListener("click", () => {
    noteAt = current.point;
    $("actions").hidden = true;
    $("note-form").hidden = false;
    $("note-form").scrollIntoView({ block: "nearest" });
  });
  $("note-cancel").addEventListener("click", closeForm);
  $("note-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    if (saved(addNote(storage, { at: noteAt, kind: form.get("kind"), text: $("note-text").value }))) {
      closeForm();
      renderNotes();
    }
  });
  setInterval(renderParked, 60000);
  renderParked();
  renderNotes();
}

const zoneKind = (zone) => (zone.kind === "school" ? "a school zone, where fines are higher" : "an enforcement zone");

/** For a destination the question is the street outside, so this never says a spot is official parking. */
function describePlace(r, place, point) {
  if (r.reason === "outside") return "This app only covers Gwangju Metropolitan City.";
  if (r.reason === "hazard") return `${place} is right by ${r.hazard.kind === "stop" ? "a bus stop" : "a fire hydrant"}, where stopping is never allowed. Nothing else is mapped within ${DOOR} m.`;
  if (r.status !== "zone") {
    // The point is the middle of the place, so for a hospital or campus the street can be well beyond 50 m.
    const zone = nearestZone(point, data.zones);
    return `No no-parking zone is mapped within ${DOOR} m of ${place}.${zone < 500 ? ` The nearest is about ${metres(zone)} away.` : ""} That doesn't mean you can park on the street there.`;
  }
  if (r.broad) return `${place} is ${r.certain ? "in" : "next to"} a large enforcement area: ${r.zone.name}. Rules vary by street, so use a lot or check the curb.`;
  return r.certain ? `${place} is in ${zoneKind(r.zone)}: ${r.zone.name}.` : `The street by ${place} may be in ${zoneKind(r.zone)}: ${r.zone.name}.`;
}

function describe(r, accuracy, picked) {
  const you = picked ? "This spot is" : "You are";
  const may = picked ? "This spot may be" : "You may be";
  if (r.reason === "hazard") {
    const [what, rule] = r.hazard.kind === "stop" ? ["a bus stop", 10] : ["a fire hydrant", 5];
    return `${may} within ${rule} m of ${what}, where stopping is never allowed. Look for it before you park.`;
  }
  if (r.status === "zone") {
    const kind = zoneKind(r.zone);
    if (r.broad) return `${r.certain ? you : may} in a large enforcement area: ${r.zone.name}. Rules vary by street, so check the curb and signs.`;
    if (r.certain) return `${you} in ${kind}: ${r.zone.name}.`;
    return `${may} in ${kind}: ${r.zone.name}. It's too close to tell, so don't risk it.`;
  }
  if (r.status === "lot") {
    const place = r.lot.street ? "This is street parking: use only the marked bays." : "Park inside the lot, not on the street beside it.";
    return [`${r.lot.name}.`, besideText(r.lot, data.enforcement?.beside) || place].join(" ");
  }
  if (r.reason === "rough") return `Your location is only accurate to ${Number.isFinite(accuracy) ? metres(accuracy) : "an unknown distance"}, too rough to check a street. Move into the open and try again.`;
  if (r.reason === "outside") return "This app only covers Gwangju Metropolitan City.";
  return "Nothing is mapped at this spot. That doesn't mean you can park here.";
}

const searchLink = (text) => `https://map.naver.com/p/search/${encodeURIComponent(text)}`;

function rowText(title, lines) {
  const text = document.createElement("span");
  const name = document.createElement("strong");
  name.textContent = title;
  text.append(name);
  for (const words of lines.filter(Boolean)) {
    const line = document.createElement("span");
    line.className = "terms";
    line.textContent = words;
    text.append(line);
  }
  return text;
}

function naverRow(title, lines, href) {
  const li = document.createElement("li");
  const a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener";
  const go = document.createElement("span");
  go.className = "go";
  go.textContent = "Naver Map";
  a.append(rowText(title, lines), go);
  li.append(a);
  return li;
}

function lotLines(lot) {
  const away = lot.metres === undefined ? "" : lot.metres < 10 ? "right here" : `${metres(lot.metres)} ${current?.place ? "from there" : "away"}`;
  const facts = [away, kindText(lot), lot.spaces && `${lot.spaces} spaces`].filter(Boolean).join(", ");
  const price = lot.price === undefined ? "" : lot.price === null ? "Price unknown" : priceText(lot.price);
  return [price, facts[0].toUpperCase() + facts.slice(1), [lot.price === 0 ? "" : feeText(lot), lot.hours && hoursText(lot)].filter(Boolean).join(". ")];
}

function lotRow(lot) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lot";
  button.append(rowText(`${markOf(lot, getMarks(storage)) === "saved" ? "★ " : ""}${lot.name}`, lotLines(lot)));
  const go = document.createElement("span");
  go.className = "go";
  go.textContent = "Show on map";
  button.append(go);
  button.addEventListener("click", () => chooseLot(lot, true));
  li.append(button);
  return li;
}

/** Shows a lot on our own map. Naver Map only opens from the button on its card. */
function chooseLot(lot, move) {
  chosenLot = lot;
  const from = current?.point;
  const [, where, terms] = lotLines(from ? { ...lot, metres: distance(from, lot.at) } : lot);
  $("chosen-name").textContent = lot.name;
  $("chosen-where").textContent = [where, lot.address].filter(Boolean).join(". ");
  $("chosen-terms").textContent = terms;
  $("chosen-note").textContent = lot.mapped
    ? "From OpenStreetMap, which volunteers edit. It may be private or gone, so check the sign before you go in."
    : besideText(lot, data.enforcement?.beside) || "From the district list. Check the sign for fees and hours.";
  // Naver takes longitude first. On iPhone this hands over to the Naver Map app.
  $("chosen-naver").href = `https://map.naver.com/p/directions/-/${lot.at[1]},${lot.at[0]},${encodeURIComponent(lot.name.replaceAll(",", " "))}/-/car`;
  $("chosen-save").textContent = markOf(lot, getMarks(storage)) === "saved" ? "Unsave" : "Save";
  $("chosen-problem").hidden = true;
  $("chosen").hidden = false;
  $("panel").scrollTop = 0;
  lotPin ??= L.marker(lot.at, { interactive: false, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: "pin", iconSize: [40, 40] }) });
  lotPin.setLatLng(lot.at).addTo(map);
  if (!move) return;
  map.invalidateSize();
  // Show you and the lot together when that still reads as a street map.
  if (from && distance(from, lot.at) < 3000) map.fitBounds([from, lot.at], { padding: [48, 48], maxZoom: 17 });
  else map.setView(lot.at, 17);
}

function closeLot() {
  chosenLot = null;
  $("chosen").hidden = true;
  lotPin?.remove();
}

const visibleLots = () => {
  const marks = getMarks(storage).filter((m) => m.mark === "hidden");
  return marks.length ? data.lots.filter((l) => !markOf(l, marks)) : data.lots;
};

function markLot(lot, mark) {
  const ok = setMark(storage, lot, mark);
  $("chosen-problem").hidden = ok;
  if (!ok) $("chosen-problem").textContent = "Couldn't save. This phone is blocking storage or is full.";
  if (ok) marksChanged();
  return ok;
}

function marksChanged() {
  redrawLots();
  renderHidden();
  // A hidden lot no longer counts as official parking, so the answer may change too.
  if (current) render(current.point, current.accuracy, current.picked, current.place);
  else renderLots();
}

function renderHidden() {
  const hidden = getMarks(storage).filter((m) => m.mark === "hidden");
  $("hidden-lots").hidden = !hidden.length;
  $("hidden-title").textContent = `Hidden places (${hidden.length})`;
  $("hidden-list").replaceChildren(...hidden.map((lot) => {
    const li = document.createElement("li");
    li.className = "split";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "second";
    back.textContent = "Show again";
    back.addEventListener("click", () => markLot(lot, null));
    li.append(rowText(lot.name, []), back);
    return li;
  }));
}

async function findPlace(e) {
  e.preventDefault();
  $("place").blur(); // puts the keyboard away
  const text = $("place").value;
  $("place-list").replaceChildren();
  $("place-info").hidden = !text.trim();
  if (!text.trim()) return;
  $("place-info").textContent = "Looking…";
  try {
    if (!names) {
      const res = await fetch("data/names.json");
      if (!res.ok) throw new Error(res.status);
      names = await res.json();
      // Some big places are only on the map by their car park.
      for (const lot of data.lots) if (!lot.name.startsWith("Unnamed")) names.names.push([lot.name, "", ...lot.at, -1]);
    }
  } catch {
    $("place-info").textContent = "Couldn't load the place list. Check your connection and try again.";
    return;
  }
  const { exact, places } = findPlaces(text, names, current?.point);
  $("place-info").textContent = !places.length ? "Not found. Try a nearby landmark or a street address, or tap the map."
    : exact ? "Choose one:" : "No exact match. These are the closest:";
  $("place-list").replaceChildren(...places.map((place) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lot";
    const far = current && !current.place ? `${metres(distance(current.point, place.at))} away` : "";
    button.append(rowText(place.name, [[place.english, data.districts[place.district]?.name, far].filter(Boolean).join(", ")]));
    button.addEventListener("click", () => goTo(place));
    li.append(button);
    return li;
  }));
}

function goTo(place) {
  following = false;
  closeLot();
  stopWatching();
  $("locate").textContent = "Check my location";
  clearPlaces();
  render(place.at, DOOR, true, place.name);
  map.setView(place.at, 17);
  $("panel").scrollTop = 0;
}

function clearPlaces() {
  $("place-list").replaceChildren();
  $("place-info").hidden = true;
}

function drawPublic() {
  const layer = L.layerGroup().addTo(map);
  return () => {
    layer.clearLayers();
    for (const lot of visibleLots().filter((l) => l.public)) {
      L.marker(lot.at, { keyboard: false, icon: L.divIcon({ className: "", iconSize: [24, 24], html: `<svg viewBox="0 0 60 60" width="24" height="24">${SIGNS.lot}</svg>` }) }).on("click", () => chooseLot(lot, false)).addTo(layer);
    }
  };
}

function drawMapped(renderer) {
  const layer = L.layerGroup().addTo(map);
  const update = () => {
    layer.clearLayers();
    if (map.getZoom() < 15) return;
    const view = map.getBounds().pad(0.2);
    for (const lot of visibleLots()) {
      if (lot.public || !view.contains(lot.at)) continue;
      L.circleMarker(lot.at, { renderer, radius: 7, color: BLUE, weight: 2.5, fillColor: "#fff", fillOpacity: 1, bubblingMouseEvents: false })
        .on("click", () => chooseLot(lot, false)).addTo(layer);
    }
  };
  map.on("moveend", update);
  return update;
}

function renderLots() {
  const query = $("search").value.trim();
  const chosen = {};
  for (const chip of document.querySelectorAll(".chip")) chosen[chip.dataset.filter] = chip.getAttribute("aria-pressed") === "true";
  const narrowed = Boolean(query) || Object.values(chosen).some(Boolean);
  const ask = narrowed || current;
  const { saved: onlySaved, ...filters } = chosen;
  const marks = getMarks(storage);
  const pool = onlySaved ? visibleLots().filter((l) => markOf(l, marks) === "saved") : visibleLots();
  const minutes = Number($("stay").value);
  const point = current?.point ?? null;
  $("stay-info").hidden = !minutes;
  let lots = [];
  if (minutes && point) {
    const { known, unknown } = cheapestLots(point, findLots(pool, { query, ...filters, count: Infinity }), minutes);
    lots = [...known, ...unknown];
    $("stay-info").textContent = `${known.length ? "" : `No price is listed within ${metres(WALK)}. `}Estimates assume you pay for the whole stay, and may use a day pass. Check the opening hours and the sign.`;
  } else {
    if (minutes) $("stay-info").textContent = "Check your location or pick a destination to compare prices.";
    if (ask) lots = findLots(pool, { query, ...filters, point, count: narrowed ? 10 : 5 });
  }
  $("lots-title").textContent = narrowed ? "Matching lots" : current?.place ? `Parking near ${current.place}` : current ? "Nearest parking" : "Find parking";
  $("lot-list").replaceChildren(...lots.map(lotRow));
  $("lots-empty").hidden = !ask || lots.length > 0;
  $("lots-empty").textContent = onlySaved && !marks.some((m) => m.mark === "saved") ? "Nothing saved yet. Tap a place, then Save."
    : minutes && point ? `Nothing matches within ${metres(WALK)}. Try fewer filters.` : "No listed lot matches. Try fewer filters or a shorter name.";
}

// From district notices and news, so each carries its source. `null` means nothing was found.
const HOURS = {
  "Dong-gu": ["Each camera has its own hours, listed below. Many pause from 11:00 to 14:00, but not all.", "Dong-gu Office, page updated 25 Mar 2025."],
  "Seo-gu": ["Weekdays 08:00–20:00, once you've been parked 15 minutes. At hydrants, corners, bus stops, crosswalks, sidewalks and school zones, one minute is enough.", "Announced in July 2026 to start on 1 Aug 2026."],
  "Nam-gu": ["The district says fixed cameras run on weekdays 07:00–19:00 and patrol cars until 20:00. Its 2026 records also show fixed-camera tickets at weekends, and none from 11:00 to 14:00.", "News report, Jan 2026, and the district's ticket records."],
  "Buk-gu": ["No published hours found. Past fixed-camera tickets were nearly all from 08:00 to 20:00, including lunchtime and weekends.", "Worked out from the district's 2022–2023 ticket records."],
  "Gwangsan-gu": ["Fixed cameras 08:00–20:00, except near Songjeong Station. School zones 08:00–18:00.", "Announced in Apr 2025 to start on 1 May 2025."],
};
const LUNCH = { break: "pauses 11:00–14:00", on: "no lunch break", part: "lunch break on part of the street" };

function renderEnforcement(name) {
  const hours = HOURS[name];
  $("enforcement").hidden = !hours;
  if (!hours) return;
  $("enforcement-title").textContent = `Cameras and tickets in ${name}`;
  $("enforcement-hours").textContent = hours[0];
  $("enforcement-source").textContent = `${hours[1]} Buses with cameras also ticket on weekdays 07:00–22:00, pausing 11:00–14:00 (city website, undated).`;
  const tickets = data.enforcement?.tickets[name];
  $("tickets").hidden = !tickets;
  if (tickets) {
    $("tickets-dates").textContent = `Tickets with a named place, ${day(`${tickets.from}T00:00:00`)} to ${day(`${tickets.to}T00:00:00`)}.`;
    $("ticket-list").replaceChildren(...tickets.top.map(([place, n]) => naverRow(place, [`${n.toLocaleString("en-US")} tickets`], searchLink(`광주 ${tickets.korean} ${place}`))));
  }
  const cameras = name === "Dong-gu" ? data.enforcement?.cameras ?? [] : [];
  $("cameras").hidden = !cameras.length;
  $("camera-list").replaceChildren(...cameras.map((c) =>
    naverRow(c.name, [`Weekdays ${c.weekday}. Weekends ${c.weekend}. ${LUNCH[c.lunch][0].toUpperCase()}${LUNCH[c.lunch].slice(1)}.`], searchLink(`광주 동구 ${c.address}`))));
}

async function saveBackup() {
  const file = new File([exportNotes(storage)], `parking-notes-${new Date().toLocaleDateString("en-CA")}.json`, { type: "application/json" });
  // The share sheet offers Save to Files, which is the most reliable way out of a Home Screen app.
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      $("backup-result").textContent = "Done, if you chose where to save it.";
    } catch (error) {
      $("backup-result").textContent = error.name === "AbortError" ? "Not saved." : "Couldn't open the share sheet. Try again.";
    }
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  $("backup-result").textContent = "Saved to your downloads.";
}

async function restoreBackup(file) {
  const added = file.size > 5e6 ? null : importNotes(storage, await file.text());
  if (added === null) $("backup-result").textContent = "That file isn't a notes backup from this app.";
  else if (added === false) $("backup-result").textContent = "Couldn't save. This phone is blocking storage or is full.";
  else $("backup-result").textContent = added ? `Restored ${added} ${added === 1 ? "item" : "items"}.` : "Nothing new: everything in it is already here.";
  renderNotes();
  if (added) marksChanged();
}

function setUpFindAndBackup() {
  $("search").addEventListener("input", renderLots);
  $("stay").addEventListener("change", renderLots);
  for (const chip of document.querySelectorAll(".chip")) {
    chip.addEventListener("click", () => {
      chip.setAttribute("aria-pressed", String(chip.getAttribute("aria-pressed") !== "true"));
      renderLots();
    });
  }
  $("backup-save").addEventListener("click", saveBackup);
  $("backup-restore").addEventListener("click", () => $("backup-file").click());
  $("backup-file").addEventListener("change", (e) => {
    const [file] = e.target.files;
    if (file) restoreBackup(file);
    e.target.value = ""; // so the same file can be picked again
  });
}

function drawHazards(renderer) {
  const layer = L.layerGroup();
  const { stops = [], hydrants = [] } = data.places ?? {};
  // Thousands of points: only draw the ones on screen, and only when zoomed in.
  const update = () => {
    layer.clearLayers();
    if (map.getZoom() < 17) return;
    const view = map.getBounds().pad(0.2);
    for (const [list, fillColor] of [[stops, "#6b3fa0"], [hydrants, "#e07000"]]) {
      for (const at of list) if (view.contains(at)) L.circleMarker(at, { renderer, radius: 4, color: "#fff", weight: 1, fillColor, fillOpacity: 1, interactive: false }).addTo(layer);
    }
  };
  layer.addTo(map);
  map.on("moveend", update);
  update();
}

function render(point, accuracy, picked, place = null) {
  const r = check(point, accuracy, { ...data, lots: visibleLots() });
  current = { point, accuracy, picked, place };
  show(r.status, STATUS[r.status], place ? describePlace(r, place, point) : describe(r, accuracy, picked));

  if (r.zone && r.hazard) $("detail").textContent += ` ${r.hazard.kind === "stop" ? "A bus stop" : "A fire hydrant"} is close by too.`;
  if (r.status === "zone" && r.lot) {
    $("detail").textContent += ` There's also a listed lot here, ${r.lot.name}: park inside it, not on the street.`;
  }

  $("limited").hidden = !r.district?.limited;
  if (r.district?.limited) $("limited").textContent = `Limited data in ${r.district.name}. Many enforced streets here aren't on the map.`;

  renderLots();
  renderEnforcement(r.district?.name);
  $("unplaced").hidden = r.district?.name !== "Dong-gu" || !data.unplaced?.length;

  // Too rough to be worth saving.
  $("actions").hidden = r.reason === "rough" || place !== null || noteAt !== null;
  renderParked();
  renderNotes();

  marker ??= L.circleMarker(point, { radius: 8, color: "#fff", weight: 3, fillColor: "#171b20", fillOpacity: 1, interactive: false }).addTo(map);
  marker.setLatLng(point).bringToFront();
  halo ??= L.circle(point, { radius: 0, color: "#171b20", weight: 1, fillOpacity: 0.08, interactive: false }).addTo(map);
  halo.setLatLng(point).setRadius(Number.isFinite(accuracy) ? accuracy : 0);
}

function stopWatching() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  $("locate").disabled = false;
}

function locate() {
  if (!navigator.geolocation) return show("idle", "Location isn't available", "This browser can't share your location. Tap the map to check a spot.");
  stopWatching();
  clearResult();
  following = true;
  let centred = null;
  $("locate").disabled = true;
  show("idle", "Finding you…", "This can take a few seconds.");
  watchId = navigator.geolocation.watchPosition(
    ({ coords }) => {
      const point = [coords.latitude, coords.longitude];
      $("locate").disabled = false;
      $("locate").textContent = "Check again";
      remember();
      render(point, coords.accuracy, false);
      // Recentre at first and after real movement, so the map can still be dragged.
      if (!chosenLot && (!centred || distance(centred, point) > 50)) {
        map.setView(point, 17);
        centred = point;
      }
    },
    (error) => {
      const denied = error.code === error.PERMISSION_DENIED;
      // A lost signal often comes back, so only a refusal ends the watch.
      if (denied) stopWatching();
      $("locate").disabled = false;
      clearResult();
      show("idle", denied ? "Location is turned off" : "Couldn't find you", denied
        ? "Allow it in iPhone Settings → Privacy & Security → Location Services → Safari Websites, then try again. Or tap the map to check a spot."
        : "Still trying. Move into the open, or tap the map to check a spot.");
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  );
}

// Private browsing can block storage; the app only loses auto-start.
function remember() { try { localStorage.setItem("located", "1"); } catch {} }
function remembered() { try { return localStorage.getItem("located") === "1"; } catch { return false; } }

async function start() {
  show("idle", $("title").textContent, $("detail").textContent);
  $("locate").disabled = true;
  try {
    const get = async (f) => {
      const res = await fetch(`data/${f}.json`);
      if (!res.ok) throw new Error(`${f}: ${res.status}`);
      return res.json();
    };
    // The extras are useful but not essential, so the check still works without them.
    const extra = (f) => get(f).catch(() => undefined);
    const [main, districts, places, enforcement, osm] = await Promise.all([get("zones"), get("districts"), extra("places"), extra("enforcement"), extra("osm")]);
    data = { ...main, lots: [...main.lots, ...mappedLots(osm?.places)], osmDate: osm?.date, districts, places, enforcement };
  } catch {
    show("idle", "Couldn't load the zone data", "Check your connection, then close and reopen the app.");
    return;
  }

  const canvas = L.canvas({ padding: 0.3 });
  for (const zone of data.zones) {
    const color = zone.kind === "school" ? SCHOOL : RED;
    L.polygon(zone.rings, { renderer: canvas, color, weight: 1.5, fillOpacity: 0.28, interactive: false }).addTo(map);
  }
  $("unplaced-list").replaceChildren(
    ...(data.unplaced ?? []).map((lot) => naverRow(lot.name, [[feeText(lot), `${lot.spaces} spaces`].filter(Boolean).join(", ")], searchLink(lot.address))),
  );
  const fetched = day(`${data.fetched}T00:00:00`);
  const lotSource = data.lotDates?.length ? `Lots, fees and hours: the national parking list, last updated by the districts between ${data.lotDates.map((d) => day(`${d}T00:00:00`)).join(" and ")}, so check the sign.` : "";
  const mapSource = data.osmDate ? `Parking circled in blue: district lists of private lots, and OpenStreetMap contributors, ${day(`${data.osmDate}T00:00:00`)}.` : "";
  $("source").textContent = `Zones: Gwangju C-ITS via data.go.kr, downloaded ${fetched}. The city doesn't date its enforcement zones; school zones are from ${data.schoolYear}. ${lotSource} ${mapSource} Bus stops: Ministry of Land, Nov 2026. Hydrants: Gwangsan Fire Station, May 2026, so only Gwangsan-gu has them. Red is enforcement, brown is school, purple dots are bus stops and orange dots are hydrants. Your location is checked on this phone and never sent to us, and neither is what you search for. The curb and signs always win.`;

  drawHazards(canvas);
  const drawings = [drawPublic(), drawMapped(canvas)];
  redrawLots = () => drawings.forEach((draw) => draw());
  redrawLots();
  renderHidden();
  $("going").addEventListener("submit", findPlace);
  $("place").addEventListener("input", () => { if (!$("place").value) clearPlaces(); });
  $("chosen-save").addEventListener("click", () => {
    const lot = chosenLot;
    if (markLot(lot, markOf(lot, getMarks(storage)) === "saved" ? null : "saved")) chooseLot(lot, false);
  });
  $("chosen-hide").addEventListener("click", () => {
    if (markLot(chosenLot, "hidden")) closeLot();
  });
  $("chosen-close").addEventListener("click", closeLot);
  setUpFindAndBackup();
  renderLots();
  setUpNotesAndCar();
  $("locate").disabled = false;
  $("locate").addEventListener("click", () => {
    closeLot();
    clearPlaces();
    $("place").value = "";
    locate();
  });
  map.on("click", (e) => {
    following = false;
    closeLot();
    clearPlaces();
    $("place").value = "";
    stopWatching();
    $("locate").textContent = "Check my location";
    render([e.latlng.lat, e.latlng.lng], 0, true);
  });
  // An old answer must not survive the phone being pocketed and moved.
  document.addEventListener("visibilitychange", () => {
    if (!following) return;
    if (document.hidden) stopWatching();
    else locate();
  });
  if (remembered()) locate();
}

new ResizeObserver(() => map.invalidateSize()).observe($("map"));
start();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
