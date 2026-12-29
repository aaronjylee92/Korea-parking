import { STATUS, check, distance, nearbyLots } from "./logic.js";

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
  if (r.status === "lot") return `${r.lot.name}. Park inside the lot, not on the street beside it.`;
  if (r.reason === "rough") return `Your location is only accurate to ${Number.isFinite(accuracy) ? metres(accuracy) : "an unknown distance"}, too rough to check a street. Move into the open and try again.`;
  if (r.reason === "outside") return "This app only covers Gwangju Metropolitan City.";
  return "Nothing is mapped at this spot. That doesn't mean you can park here.";
}

function render(point, accuracy, picked) {
  const r = check(point, accuracy, data);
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
      info.textContent = `${lot.metres < 10 ? "Right here" : `${metres(lot.metres)} away`}, ${lot.spaces} spaces`;
      text.append(name, info);
      const go = document.createElement("span");
      go.className = "go";
      go.textContent = "Naver Map";
      a.append(text, go);
      li.append(a);
      return li;
    }),
  );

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
      stopWatching();
      clearResult();
      const denied = error.code === error.PERMISSION_DENIED;
      show("idle", denied ? "Location is turned off" : "Couldn't find you", denied
        ? "Allow it in iPhone Settings → Privacy & Security → Location Services → Safari Websites, then try again. Or tap the map to check a spot."
        : "Move into the open and try again, or tap the map to check a spot.");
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
  for (const lot of data.lots) {
    L.marker(lot.at, { interactive: false, keyboard: false, icon: L.divIcon({ className: "", iconSize: [24, 24], html: `<svg viewBox="0 0 60 60" width="24" height="24">${SIGNS.lot}</svg>` }) }).addTo(map);
  }
  const fetched = new Date(`${data.fetched}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  $("source").textContent = `Zones: Gwangju C-ITS via data.go.kr, downloaded ${fetched}. The city doesn't date its enforcement zones; school zones are from ${data.schoolYear}. Red is enforcement, brown is school. Your location is checked on this phone and never sent to us. The curb and signs always win.`;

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
