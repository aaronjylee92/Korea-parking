import { STATUS, check, distance, feeText, hoursText, nearbyLots } from "./logic.js";
import { KINDS, addNote, clearParked, deleteNote, elapsed, getNotes, getParked, notesNear, setParked } from "./store.js";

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
let current = null; // the spot on screen: { point, picked }
let noteAt = null; // fixed when the form opens, so walking away does not move the note
let carMarker = null;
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
  $("lots").hidden = true;
  $("unplaced").hidden = true;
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

function describe(r, accuracy, picked) {
  const you = picked ? "This spot is" : "You are";
  const may = picked ? "This spot may be" : "You may be";
  if (r.status === "zone") {
    const kind = r.zone.kind === "school" ? "a school zone, where fines are higher" : "an enforcement zone";
    if (r.broad) return `${r.certain ? you : may} in a large enforcement area: ${r.zone.name}. Rules vary by street, so check the curb and signs.`;
    if (r.certain) return `${you} in ${kind}: ${r.zone.name}.`;
    return `${may} in ${kind}: ${r.zone.name}. It's too close to tell, so don't risk it.`;
  }
  if (r.status === "lot") return r.lot.street
    ? `${r.lot.name}. This is street parking: use only the marked bays.`
    : `${r.lot.name}. Park inside the lot, not on the street beside it.`;
  if (r.reason === "rough") return `Your location is only accurate to ${Number.isFinite(accuracy) ? metres(accuracy) : "an unknown distance"}, too rough to check a street. Move into the open and try again.`;
  if (r.reason === "outside") return "This app only covers Gwangju Metropolitan City.";
  return "Nothing is mapped at this spot. That doesn't mean you can park here.";
}

function render(point, accuracy, picked) {
  const r = check(point, accuracy, data);
  current = { point, picked };
  show(r.status, STATUS[r.status], describe(r, accuracy, picked));

  if (r.status === "zone" && r.lot) {
    $("detail").textContent += ` There's also a listed lot here, ${r.lot.name}: park inside it, not on the street.`;
  }

  $("limited").hidden = !r.district?.limited;
  if (r.district?.limited) $("limited").textContent = `Limited data in ${r.district.name}. Many enforced streets here aren't on the map.`;

  $("lots").hidden = r.reason === "outside";
  $("lot-list").replaceChildren(
    ...nearbyLots(point, data.lots).map((lot) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      // Naver takes longitude first. On iPhone this hands over to the Naver Map app.
      a.href = `https://map.naver.com/p/directions/-/${lot.at[1]},${lot.at[0]},${encodeURIComponent(lot.name.replaceAll(",", " "))}/-/car`;
      a.target = "_blank";
      a.rel = "noopener";
      const text = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = lot.name;
      const info = document.createElement("span");
      const kind = lot.street ? "street parking" : lot.public ? "public lot" : "private lot";
      const spaces = lot.spaces ? `, ${lot.spaces} spaces` : "";
      info.textContent = `${lot.metres < 10 ? "Right here" : `${metres(lot.metres)} away`}, ${kind}${spaces}`;
      text.append(name, info);
      const terms = [feeText(lot), hoursText(lot)].filter(Boolean).join(". ");
      if (terms) {
        const line = document.createElement("span");
        line.className = "terms";
        line.textContent = terms;
        text.append(line);
      }
      const go = document.createElement("span");
      go.className = "go";
      go.textContent = "Naver Map";
      a.append(text, go);
      li.append(a);
      return li;
    }),
  );

  $("unplaced").hidden = r.district?.name !== "Dong-gu" || !data.unplaced?.length;

  // Too rough to be worth saving.
  $("actions").hidden = r.reason === "rough" || noteAt !== null;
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
      if (!centred || distance(centred, point) > 50) {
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
    const [main, districts] = await Promise.all([get("zones"), get("districts")]);
    data = { ...main, districts };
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
    ...(data.unplaced ?? []).map((lot) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `https://map.naver.com/p/search/${encodeURIComponent(lot.address)}`;
      a.target = "_blank";
      a.rel = "noopener";
      const text = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = lot.name;
      const info = document.createElement("span");
      info.textContent = [feeText(lot), `${lot.spaces} spaces`].filter(Boolean).join(", ");
      text.append(name, info);
      const go = document.createElement("span");
      go.className = "go";
      go.textContent = "Naver Map";
      a.append(text, go);
      li.append(a);
      return li;
    }),
  );
  for (const lot of data.lots.filter((l) => l.public)) {
    L.marker(lot.at, { interactive: false, keyboard: false, icon: L.divIcon({ className: "", iconSize: [24, 24], html: `<svg viewBox="0 0 60 60" width="24" height="24">${SIGNS.lot}</svg>` }) }).addTo(map);
  }
  const fetched = day(`${data.fetched}T00:00:00`);
  const lotSource = data.lotDates?.length ? `Lots, fees and hours: the national parking list, last updated by the districts between ${data.lotDates.map((d) => day(`${d}T00:00:00`)).join(" and ")}, so check the sign.` : "";
  $("source").textContent = `Zones: Gwangju C-ITS via data.go.kr, downloaded ${fetched}. The city doesn't date its enforcement zones; school zones are from ${data.schoolYear}. ${lotSource} Red is enforcement, brown is school. Your location is checked on this phone and never sent to us. The curb and signs always win.`;

  setUpNotesAndCar();
  $("locate").disabled = false;
  $("locate").addEventListener("click", locate);
  map.on("click", (e) => {
    following = false;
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
