"use strict";

/* Bali Itinerary Planner
   - Places Autocomplete + Geocoding to add destinations
   - Directions API for the route through destinations in list order
   - Distance Matrix API for distance/time between every pair
   State is saved in localStorage; export/import as JSON. */

const STORAGE_KEY = "bali-itinerary-2027";
const BALI_CENTER = { lat: -8.65, lng: 115.16 }; // south Bali, near the airport
const SAMPLE_PLACES = [
  "Ngurah Rai International Airport (DPS), Bali",
  "Tanjung Benoa Beach, Bali",
  "Nusa Dua Beach, Bali",
  "Garuda Wisnu Kencana Cultural Park, Bali",
  "Padang Padang Beach, Bali",
  "Uluwatu Temple, Bali",
  "Jimbaran Bay, Bali",
];

let map, autocomplete, geocoder, directionsService, directionsRenderer, distanceMatrix;
let markers = [];
let places = loadPlaces(); // [{name, address, lat, lng, placeId, day, type}]
let typeFilter = "all";

const TYPES = {
  restaurant: { label: "Restaurant", icon: "🍽️" },
  sightseeing: { label: "Sightseeing", icon: "📸" },
  water: { label: "Water activities", icon: "🌊" },
  stay: { label: "Stay / villa", icon: "🏡" },
  shopping: { label: "Shopping", icon: "🛍️" },
  other: { label: "Other", icon: "📌" },
};

// Guess a destination type from Google Places "types" (falls back to name keywords).
function detectType(placeTypes, name) {
  const t = placeTypes || [];
  const n = (name || "").toLowerCase();
  if (t.some((x) => ["restaurant","cafe","bar","bakery","food","meal_takeaway","meal_delivery"].includes(x))) return "restaurant";
  if (t.some((x) => ["lodging","hotel","resort_hotel","villa","guest_house","hostel"].includes(x)) ||
      /villa|hotel|resort/.test(n)) return "stay";
  if (t.some((x) => ["shopping_mall","store","supermarket","clothing_store","market"].includes(x))) return "shopping";
  if (/beach|surf|snorkel|dive|diving|water|rafting|jet ski|parasail|banana boat|sea walker|turtle/.test(n)) return "water";
  if (t.some((x) => ["tourist_attraction","museum","park","place_of_worship","hindu_temple","natural_feature","point_of_interest","establishment"].includes(x))) return "sightseeing";
  return "other";
}
function typeOf(p) { return TYPES[p.type] ? p.type : "other"; }
let pendingPlace = null;   // place chosen from autocomplete, not yet added

const $ = (id) => document.getElementById(id);
const els = {};

document.addEventListener("DOMContentLoaded", () => {
  ["placeInput","daySelect","typeSelect","addBtn","modeSelect","trafficCheck","clearBtn","status",
   "placeList","emptyMsg","countBadge","legs","matrix","summary","sampleBtn",
   "exportBtn","importFile","typeFilters","destTable"].forEach((id) => (els[id] = $(id)));

  els.addBtn.addEventListener("click", addFromInput);
  els.placeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); addFromInput(); }
  });
  els.modeSelect.addEventListener("change", refresh);
  els.trafficCheck.addEventListener("change", refresh);
  els.clearBtn.addEventListener("click", () => {
    if (!places.length || confirm("Remove all destinations?")) {
      places = []; savePlaces(); refresh();
    }
  });
  els.sampleBtn.addEventListener("click", loadSamples);
  els.exportBtn.addEventListener("click", exportJson);
  els.importFile.addEventListener("change", importJson);

  const key = window.GOOGLE_MAPS_API_KEY;
  if (!key || key === "YOUR_GOOGLE_MAPS_API_KEY") {
    setStatus("⚠️ Add your Google Maps API key in config.js first (see README.md).", true);
    renderList();
    return;
  }
  const script = document.createElement("script");
  script.src =
    "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(key) +
    "&libraries=places,marker&callback=initMap&loading=async";
  script.async = true;
  script.onerror = () => setStatus("Could not load Google Maps. Check your API key and internet connection.", true);
  document.head.appendChild(script);
});

window.initMap = function () {
  map = new google.maps.Map($("map"), {
    center: BALI_CENTER,
    zoom: 11,
    mapTypeControl: true,
    streetViewControl: false,
  });
  geocoder = new google.maps.Geocoder();
  directionsService = new google.maps.DirectionsService();
  distanceMatrix = new google.maps.DistanceMatrixService();
  directionsRenderer = new google.maps.DirectionsRenderer({
    map,
    suppressMarkers: true,
    polylineOptions: { strokeColor: "#0e7c7b", strokeWeight: 5, strokeOpacity: 0.85 },
  });

  // Bias autocomplete to Bali / Indonesia.
  autocomplete = new google.maps.places.Autocomplete(els.placeInput, {
    fields: ["place_id", "name", "formatted_address", "geometry", "types"],
    componentRestrictions: { country: "id" },
    bounds: new google.maps.LatLngBounds(
      { lat: -8.9, lng: 114.4 }, { lat: -8.0, lng: 115.8 }
    ),
    strictBounds: false,
  });
  autocomplete.addListener("place_changed", () => {
    const p = autocomplete.getPlace();
    if (p && p.geometry && p.geometry.location) {
      pendingPlace = {
        name: p.name || els.placeInput.value,
        address: p.formatted_address || "",
        lat: p.geometry.location.lat(),
        lng: p.geometry.location.lng(),
        placeId: p.place_id || null,
        detectedType: detectType(p.types, p.name),
      };
      addPlace(pendingPlace);
      pendingPlace = null;
      els.placeInput.value = "";
    }
  });

  map.addListener("click", (e) => {
    geocoder.geocode({ location: e.latLng }, (results, status) => {
      const name =
        status === "OK" && results[0]
          ? results[0].formatted_address
          : `Dropped pin (${e.latLng.lat().toFixed(4)}, ${e.latLng.lng().toFixed(4)})`;
      addPlace({
        name, address: name,
        lat: e.latLng.lat(), lng: e.latLng.lng(),
        placeId: status === "OK" && results[0] ? results[0].place_id : null,
      });
    });
  });

  refresh();
};

/* ---------- adding / editing places ---------- */

function addFromInput() {
  const query = els.placeInput.value.trim();
  if (!query) { setStatus("Type a destination first.", true); return; }
  if (!geocoder) { setStatus("Map is still loading…", true); return; }
  setStatus(`Looking up “${query}”…`);
  geocoder.geocode(
    { address: query + ", Bali, Indonesia", componentRestrictions: { country: "ID" } },
    (results, status) => {
      if (status !== "OK" || !results[0]) {
        setStatus(`Couldn't find “${query}” in Bali. Try a more specific name.`, true);
        return;
      }
      const r = results[0];
      addPlace({
        name: query,
        address: r.formatted_address,
        lat: r.geometry.location.lat(),
        lng: r.geometry.location.lng(),
        placeId: r.place_id,
      });
      els.placeInput.value = "";
    }
  );
}

function addPlace(p) {
  const chosen = els.typeSelect.value;
  const type = chosen !== "auto" ? chosen : (p.detectedType || detectType(null, p.name));
  const { detectedType, ...rest } = p;
  places.push({ ...rest, day: els.daySelect.value, type });
  savePlaces();
  setStatus(`Added ${p.name}.`);
  refresh();
}

async function loadSamples() {
  if (!geocoder) { setStatus("Map is still loading…", true); return; }
  setStatus("Loading sample places…");
  for (const q of SAMPLE_PLACES) {
    const found = await geocode(q);
    if (found) places.push({ ...found, day: els.daySelect.value });
  }
  savePlaces();
  setStatus("Sample places loaded — reorder or delete as you like.");
  refresh();
}

function geocode(address) {
  return new Promise((resolve) => {
    geocoder.geocode({ address }, (results, status) => {
      if (status !== "OK" || !results[0]) return resolve(null);
      const r = results[0];
      resolve({
        name: address.split(",")[0],
        address: r.formatted_address,
        lat: r.geometry.location.lat(),
        lng: r.geometry.location.lng(),
        placeId: r.place_id,
        detectedType: detectType(r.types, address),
      });
    });
  });
}

function movePlace(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= places.length) return;
  [places[i], places[j]] = [places[j], places[i]];
  savePlaces(); refresh();
}

function removePlace(i) {
  places.splice(i, 1);
  savePlaces(); refresh();
}

/* ---------- rendering ---------- */

function refresh() {
  renderList();
  if (!map) return;
  renderMarkers();
  renderRouteAndLegs();
  renderMatrix();
}

function renderList() {
  els.countBadge.textContent = places.length;
  els.emptyMsg.style.display = places.length ? "none" : "block";
  renderTypeFilters();
  renderDestTable();
}

function renderTypeFilters() {
  const counts = { all: places.length };
  places.forEach((p) => { counts[typeOf(p)] = (counts[typeOf(p)] || 0) + 1; });
  const chips = [{ key: "all", label: "All", icon: "🗂️" },
                 ...Object.entries(TYPES).map(([key, v]) => ({ key, ...v }))];
  els.typeFilters.innerHTML = "";
  chips.forEach(({ key, label, icon }) => {
    if (key !== "all" && !counts[key]) return; // hide empty types
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${icon} ${label} (${counts[key] || 0})`;
    b.className = typeFilter === key ? "active" : "";
    b.onclick = () => { typeFilter = key; renderList(); renderMarkers(); };
    els.typeFilters.appendChild(b);
  });
}

function renderDestTable() {
  const rows = places
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => typeFilter === "all" || typeOf(p) === typeFilter);
  if (!places.length) { els.destTable.innerHTML = ""; return; }
  let html = "<tr><th>#</th><th>Destination</th><th>Type</th><th>Day</th><th></th></tr>";
  if (!rows.length) {
    html += `<tr><td colspan="5">No ${TYPES[typeFilter].label.toLowerCase()} destinations yet.</td></tr>`;
  }
  rows.forEach(({ p, i }) => {
    const t = TYPES[typeOf(p)];
    html += `<tr data-i="${i}">
      <td><span class="pin">${i + 1}</span></td>
      <td><strong>${escapeHtml(p.name)}</strong><br><span class="place-meta">${escapeHtml(p.address || "")}</span></td>
      <td><span class="type-badge type-${typeOf(p)}">${t.icon} ${t.label}</span></td>
      <td>${formatDay(p.day)}</td>
      <td class="row-actions">
        <button title="Move up" data-act="up">↑</button>
        <button title="Move down" data-act="down">↓</button>
        <button title="Remove" data-act="del">✕</button>
      </td></tr>`;
  });
  els.destTable.innerHTML = html;
  els.destTable.querySelectorAll("tr[data-i]").forEach((tr) => {
    const i = Number(tr.dataset.i);
    tr.querySelector('[data-act="up"]').onclick = (e) => { e.stopPropagation(); movePlace(i, -1); };
    tr.querySelector('[data-act="down"]').onclick = (e) => { e.stopPropagation(); movePlace(i, 1); };
    tr.querySelector('[data-act="del"]').onclick = (e) => { e.stopPropagation(); removePlace(i); };
    tr.onclick = () => {
      if (map) { map.panTo({ lat: places[i].lat, lng: places[i].lng }); map.setZoom(14); }
    };
  });
}

function renderMarkers() {
  markers.forEach((m) => m.setMap(null));
  markers = places.map((p, i) => {
    const marker = new google.maps.Marker({
      map,
      position: { lat: p.lat, lng: p.lng },
      label: { text: String(i + 1), color: "#fff", fontWeight: "bold" },
      title: p.name,
      opacity: typeFilter === "all" || typeOf(p) === typeFilter ? 1 : 0.25,
    });
    const info = new google.maps.InfoWindow({
      content: `<strong>${escapeHtml(p.name)}</strong><br>${TYPES[typeOf(p)].icon} ${TYPES[typeOf(p)].label}<br>${escapeHtml(p.address || "")}<br>${formatDay(p.day)}`,
    });
    marker.addListener("click", () => info.open(map, marker));
    return marker;
  });
  if (places.length) {
    const bounds = new google.maps.LatLngBounds();
    places.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
    map.fitBounds(bounds, 60);
  }
}

function travelMode() { return google.maps.TravelMode[els.modeSelect.value]; }

function renderRouteAndLegs() {
  els.legs.innerHTML = "";
  els.summary.innerHTML = "";
  if (places.length < 2) {
    directionsRenderer.setDirections({ routes: [] });
    if (places.length === 1) els.legs.innerHTML = '<p class="hint">Add at least one more destination to see distances.</p>';
    return;
  }
  const request = {
    origin: { lat: places[0].lat, lng: places[0].lng },
    destination: { lat: places[places.length - 1].lat, lng: places[places.length - 1].lng },
    waypoints: places.slice(1, -1).map((p) => ({
      location: { lat: p.lat, lng: p.lng }, stopover: true,
    })),
    travelMode: travelMode(),
  };
  if (els.modeSelect.value === "DRIVING" && els.trafficCheck.checked) {
    request.drivingOptions = {
      departureTime: new Date(),
      trafficModel: google.maps.TrafficModel.BEST_GUESS,
    };
  }
  directionsService.route(request, (result, status) => {
    if (status !== "OK" || !result.routes[0]) {
      els.legs.innerHTML = `<p class="hint">No ${els.modeSelect.value.toLowerCase()} route found between these places (${status}).</p>`;
      directionsRenderer.setDirections({ routes: [] });
      return;
    }
    directionsRenderer.setDirections(result);
    const legs = result.routes[0].legs;
    let totalMeters = 0, totalSeconds = 0;
    legs.forEach((leg, i) => {
      const duration = leg.duration_in_traffic || leg.duration;
      totalMeters += leg.distance.value;
      totalSeconds += duration.value;
      const div = document.createElement("div");
      div.className = "leg";
      div.innerHTML = `<span>${i + 1}. ${escapeHtml(places[i].name)} → ${i + 2}. ${escapeHtml(places[i + 1].name)}</span>
                       <span class="nums">${leg.distance.text} · ${duration.text}</span>`;
      els.legs.appendChild(div);
    });
    els.summary.innerHTML =
      `Whole route: <strong>${(totalMeters / 1000).toFixed(1)} km</strong> · ` +
      `<strong>${formatDuration(totalSeconds)}</strong> of travel ` +
      `(${els.modeSelect.options[els.modeSelect.selectedIndex].textContent.trim()}` +
      `${els.modeSelect.value === "DRIVING" && els.trafficCheck.checked ? ", live traffic estimate" : ""}).`;
  });
}

function renderMatrix() {
  els.matrix.innerHTML = "";
  if (places.length < 2) return;
  const coords = places.map((p) => ({ lat: p.lat, lng: p.lng }));
  const request = {
    origins: coords,
    destinations: coords,
    travelMode: travelMode(),
    unitSystem: google.maps.UnitSystem.METRIC,
  };
  if (els.modeSelect.value === "DRIVING" && els.trafficCheck.checked) {
    request.drivingOptions = {
      departureTime: new Date(),
      trafficModel: google.maps.TrafficModel.BEST_GUESS,
    };
  }
  distanceMatrix.getDistanceMatrix(request, (response, status) => {
    if (status !== "OK" || !response) {
      els.matrix.innerHTML = `<tr><td>Distance matrix unavailable (${status}).</td></tr>`;
      return;
    }
    let html = "<tr><th>From \\ To</th>" +
      places.map((p, i) => `<th>${i + 1}. ${escapeHtml(shortName(p.name))}</th>`).join("") + "</tr>";
    response.rows.forEach((row, i) => {
      html += `<tr><th>${i + 1}. ${escapeHtml(shortName(places[i].name))}</th>`;
      row.elements.forEach((el, j) => {
        if (i === j) html += '<td class="diag">—</td>';
        else if (el.status === "OK") {
          const duration = el.duration_in_traffic || el.duration;
          html += `<td>${el.distance.text}<br>${duration.text}</td>`;
        } else html += "<td>n/a</td>";
      });
      html += "</tr>";
    });
    els.matrix.innerHTML = html;
  });
}

/* ---------- storage / import / export ---------- */

function loadPlaces() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}
function savePlaces() { localStorage.setItem(STORAGE_KEY, JSON.stringify(places)); }

function exportJson() {
  const blob = new Blob([JSON.stringify(places, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "bali-itinerary.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

function importJson(e) {
  const file = e.target.files[0];
  if (!file) return;
  file.text().then((text) => {
    try {
      const data = JSON.parse(text);
      if (!Array.isArray(data) || data.some((p) => typeof p.lat !== "number" || typeof p.lng !== "number")) {
        throw new Error("bad format");
      }
      places = data;
      savePlaces(); refresh();
      setStatus(`Imported ${places.length} destinations.`);
    } catch {
      setStatus("That file isn't a valid itinerary JSON export.", true);
    }
    e.target.value = "";
  });
}

/* ---------- helpers ---------- */

function setStatus(msg, isError) {
  els.status.textContent = msg;
  els.status.className = isError ? "error" : "";
}
function formatDay(iso) {
  if (!iso) return "";
  return new Date(iso + "T00:00:00").toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short",
  });
}
function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600), m = Math.round((seconds % 3600) / 60);
  return h ? `${h} hr ${m} min` : `${m} min`;
}
function shortName(name) { return name.length > 26 ? name.slice(0, 25) + "…" : name; }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
