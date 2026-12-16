"use strict";

/* Bali Itinerary Planner — core app (provider-agnostic).
   Works completely without a Google API key: by default it uses the free
   OpenStreetMap provider (map-provider-osm.js: Leaflet + Nominatim + OSRM).
   The Google Maps implementation lives separately in
   map-provider-google.js and is only loaded if USE_GOOGLE_MAPS is true in
   config.js (with automatic fallback to OpenStreetMap if it fails).
   State is saved in localStorage; export/import as JSON. */

const STORAGE_KEY = "bali-itinerary-2027";
const SAMPLE_PLACES = [
  "Ngurah Rai International Airport, Bali",
  "Tanjung Benoa Beach, Bali",
  "Nusa Dua Beach, Bali",
  "Garuda Wisnu Kencana Cultural Park, Bali",
  "Padang Padang Beach, Bali",
  "Uluwatu Temple, Bali",
  "Jimbaran Bay, Bali",
];

let provider = null;
let places = loadPlaces(); // [{name, address, lat, lng, placeId, day, type}]
let typeFilter = "all";
let suggestions = [];

const TYPES = {
  restaurant: { label: "Restaurant", icon: "🍽️" },
  sightseeing: { label: "Sightseeing", icon: "📸" },
  water: { label: "Water activities", icon: "🌊" },
  stay: { label: "Stay / villa", icon: "🏡" },
  shopping: { label: "Shopping", icon: "🛍️" },
  other: { label: "Other", icon: "📌" },
};

// Guess a destination type from the provider's raw type tags + name keywords.
function detectType(rawTypes, name) {
  const t = rawTypes || [];
  const n = (name || "").toLowerCase();
  if (t.includes("restaurant")) return "restaurant";
  if (t.includes("lodging") || /villa|hotel|resort/.test(n)) return "stay";
  if (t.includes("store")) return "shopping";
  if (/beach|surf|snorkel|dive|diving|water|rafting|jet ski|parasail|banana boat|sea walker|turtle/.test(n)) return "water";
  if (t.includes("tourist_attraction")) return "sightseeing";
  return "other";
}
function typeOf(p) { return TYPES[p.type] ? p.type : "other"; }

const $ = (id) => document.getElementById(id);
const els = {};

document.addEventListener("DOMContentLoaded", async () => {
  ["placeInput","daySelect","typeSelect","addBtn","modeSelect","trafficCheck","clearBtn","status",
   "emptyMsg","countBadge","legs","matrix","summary","sampleBtn","exportBtn","importFile",
   "typeFilters","destTable","suggestions","providerNote","saveBtn","saveState"].forEach((id) => (els[id] = $(id)));

  els.addBtn.addEventListener("click", addFromInput);
  els.placeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); addFromInput(); }
  });
  els.placeInput.addEventListener("input", debounce(showSuggestions, 450));
  document.addEventListener("click", (e) => {
    if (!els.suggestions.contains(e.target) && e.target !== els.placeInput) hideSuggestions();
  });
  els.modeSelect.addEventListener("change", refresh);
  els.trafficCheck.addEventListener("change", () => {
    if (provider && provider.setTraffic) provider.setTraffic(els.trafficCheck.checked);
    refresh();
  });
  els.clearBtn.addEventListener("click", () => {
    if (!places.length || confirm("Remove all destinations?")) {
      places = []; savePlaces(); refresh();
    }
  });
  els.sampleBtn.addEventListener("click", loadSamples);
  els.saveBtn.addEventListener("click", () => saveChanges(true));
  window.addEventListener("beforeunload", () => saveChanges(false));
  els.exportBtn.addEventListener("click", exportJson);
  els.importFile.addEventListener("change", importJson);

  renderList(); // table works even before the map loads
  updateSaveState(places.length ? `Loaded ${places.length} saved destination(s)` : "");
  provider = await pickProvider();
  els.providerNote.textContent = `Map data: ${provider.name}` +
    (provider.name === "OpenStreetMap" ? " (free, no API key)" : "");
  els.trafficCheck.closest("label").style.display =
    provider.setTraffic ? "" : "none"; // traffic estimate is Google-only
  await provider.init("map", { onMapClick: addFromMapClick });
  refresh();
});

async function pickProvider() {
  if (window.USE_GOOGLE_MAPS) {
    try {
      await loadScript("map-provider-google.js");
      const google = window.MapProviderGoogle;
      // Probe init happens in the caller; if it throws there we cannot easily
      // swap, so validate the key here and let init errors fall back below.
      if (!window.GOOGLE_MAPS_API_KEY || window.GOOGLE_MAPS_API_KEY === "YOUR_GOOGLE_MAPS_API_KEY") {
        throw new Error("no key");
      }
      return wrapWithFallback(google);
    } catch (e) {
      setStatus("Google Maps unavailable — using OpenStreetMap instead.", false);
    }
  }
  return window.MapProviderOSM;
}

// If Google init fails at runtime, transparently switch to OpenStreetMap.
function wrapWithFallback(google) {
  const osm = window.MapProviderOSM;
  let active = google;
  return {
    get name() { return active.name; },
    setTraffic: (v) => active.setTraffic && active.setTraffic(v),
    async init(el, cb) {
      try { await google.init(el, cb); }
      catch (e) {
        active = osm;
        els.providerNote.textContent = "Map data: OpenStreetMap (free, no API key)";
        els.trafficCheck.closest("label").style.display = "none";
        setStatus("Google Maps failed to load — using OpenStreetMap instead.", false);
        await osm.init(el, cb);
      }
    },
    renderMarkers: (...a) => active.renderMarkers(...a),
    drawRoute: (...a) => active.drawRoute(...a),
    clearRoute: () => active.clearRoute(),
    matrix: (...a) => active.matrix(...a),
    search: (...a) => active.search(...a),
    reverse: (...a) => active.reverse(...a),
    panTo: (...a) => active.panTo(...a),
  };
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
}

/* ---------- adding / editing places ---------- */

async function showSuggestions() {
  const q = els.placeInput.value.trim();
  if (q.length < 3 || !provider) { hideSuggestions(); return; }
  try {
    suggestions = await provider.search(q);
  } catch (e) { suggestions = []; }
  if (!suggestions.length) { hideSuggestions(); return; }
  els.suggestions.innerHTML = "";
  suggestions.forEach((s) => {
    const li = document.createElement("li");
    li.innerHTML = `<strong>${escapeHtml(s.name)}</strong><br><span class="place-meta">${escapeHtml(s.address)}</span>`;
    li.onclick = () => { addPlace(s); els.placeInput.value = ""; hideSuggestions(); };
    els.suggestions.appendChild(li);
  });
  els.suggestions.hidden = false;
}
function hideSuggestions() { els.suggestions.hidden = true; }

async function addFromInput() {
  const query = els.placeInput.value.trim();
  if (!query) { setStatus("Type a destination first.", true); return; }
  if (!provider) { setStatus("Map is still loading…", true); return; }
  hideSuggestions();
  setStatus(`Looking up “${query}”…`);
  let results = [];
  try { results = await provider.search(query); } catch (e) { /* handled below */ }
  if (!results.length) {
    setStatus(`Couldn't find “${query}” in Bali. Try a more specific name.`, true);
    return;
  }
  addPlace({ ...results[0], name: query });
  els.placeInput.value = "";
}

async function addFromMapClick(lat, lng) {
  let found = null;
  try { found = await provider.reverse(lat, lng); } catch (e) { /* pin fallback */ }
  addPlace(found || {
    name: `Dropped pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    address: "", lat, lng, placeId: null, detectedTypeRaw: [],
  });
}

function addPlace(p) {
  const chosen = els.typeSelect.value;
  const type = chosen !== "auto" ? chosen : detectType(p.detectedTypeRaw, p.name);
  const { detectedTypeRaw, ...rest } = p;
  places.push({ ...rest, day: els.daySelect.value, type });
  savePlaces();
  setStatus(`Added ${p.name} (${TYPES[type].label}).`);
  refresh();
}

async function loadSamples() {
  if (!provider) { setStatus("Map is still loading…", true); return; }
  setStatus("Loading sample places…");
  for (const q of SAMPLE_PLACES) {
    try {
      const r = await provider.search(q);
      if (r[0]) {
        const { detectedTypeRaw, ...rest } = r[0];
        places.push({
          ...rest, name: q.split(",")[0], day: els.daySelect.value,
          type: detectType(detectedTypeRaw, q),
        });
      }
    } catch (e) { /* skip */ }
    await sleep(1100); // be polite to the free Nominatim service
  }
  savePlaces();
  setStatus("Sample places loaded — reorder or delete as you like.");
  refresh();
}

function movePlace(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= places.length) return;
  [places[i], places[j]] = [places[j], places[i]];
  savePlaces(); refresh();
}
function removePlace(i) { places.splice(i, 1); savePlaces(); refresh(); }

/* ---------- rendering ---------- */

async function refresh() {
  renderList();
  if (!provider) return;
  provider.renderMarkers(places, typeFilter, typeOf, TYPES, formatDay, escapeHtml);
  await Promise.all([renderRouteAndLegs(), renderMatrix()]);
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
    if (key !== "all" && !counts[key]) return;
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${icon} ${label} (${counts[key] || 0})`;
    b.className = typeFilter === key ? "active" : "";
    b.onclick = () => {
      typeFilter = key; renderList();
      if (provider) provider.renderMarkers(places, typeFilter, typeOf, TYPES, formatDay, escapeHtml);
    };
    els.typeFilters.appendChild(b);
  });
}

function renderDestTable() {
  const rows = places.map((p, i) => ({ p, i }))
    .filter(({ p }) => typeFilter === "all" || typeOf(p) === typeFilter);
  if (!places.length) { els.destTable.innerHTML = ""; return; }
  let html = "<tr><th>#</th><th>Destination</th><th>Type</th><th>Day</th><th></th></tr>";
  if (!rows.length) html += `<tr><td colspan="5">No ${TYPES[typeFilter].label.toLowerCase()} destinations yet.</td></tr>`;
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
    tr.onclick = () => provider && provider.panTo(places[i].lat, places[i].lng);
  });
}

async function renderRouteAndLegs() {
  els.legs.innerHTML = "";
  els.summary.innerHTML = "";
  if (places.length < 2) {
    provider.clearRoute();
    if (places.length === 1) els.legs.innerHTML = '<p class="hint">Add at least one more destination to see distances.</p>';
    return;
  }
  let legs = null;
  try { legs = await provider.drawRoute(places, els.modeSelect.value); } catch (e) { /* below */ }
  if (!legs) {
    els.legs.innerHTML = `<p class="hint">No ${els.modeSelect.value.toLowerCase()} route found between these places.</p>`;
    return;
  }
  let totalMeters = 0, totalSeconds = 0;
  legs.forEach((leg, i) => {
    totalMeters += leg.meters; totalSeconds += leg.seconds;
    const div = document.createElement("div");
    div.className = "leg";
    div.innerHTML = `<span>${i + 1}. ${escapeHtml(places[i].name)} → ${i + 2}. ${escapeHtml(places[i + 1].name)}</span>
                     <span class="nums">${formatDistance(leg.meters)} · ${formatDuration(leg.seconds)}</span>`;
    els.legs.appendChild(div);
  });
  els.summary.innerHTML =
    `Whole route: <strong>${formatDistance(totalMeters)}</strong> · ` +
    `<strong>${formatDuration(totalSeconds)}</strong> of travel ` +
    `(${els.modeSelect.options[els.modeSelect.selectedIndex].textContent.trim()}).`;
}

async function renderMatrix() {
  els.matrix.innerHTML = "";
  if (places.length < 2) return;
  let m = null;
  try { m = await provider.matrix(places, els.modeSelect.value); } catch (e) { /* below */ }
  if (!m) {
    els.matrix.innerHTML = "<tr><td>Distance matrix unavailable right now.</td></tr>";
    return;
  }
  let html = "<tr><th>From \\ To</th>" +
    places.map((p, i) => `<th>${i + 1}. ${escapeHtml(shortName(p.name))}</th>`).join("") + "</tr>";
  places.forEach((p, i) => {
    html += `<tr><th>${i + 1}. ${escapeHtml(shortName(p.name))}</th>`;
    places.forEach((q, j) => {
      if (i === j) html += '<td class="diag">—</td>';
      else if (m.distances[i][j] != null && m.durations[i][j] != null) {
        html += `<td>${formatDistance(m.distances[i][j])}<br>${formatDuration(m.durations[i][j])}</td>`;
      } else html += "<td>n/a</td>";
    });
    html += "</tr>";
  });
  els.matrix.innerHTML = html;
}

/* ---------- storage / import / export ---------- */

function loadPlaces() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY + "-backup");
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}

// Every change autosaves immediately; the Save button forces a verified
// write (write, then read back and compare) so the user can confirm their
// destinations will survive a reload.
let saveTimer = null;
function savePlaces() {
  updateSaveState("Unsaved changes…", true);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveChanges(false), 250);
}
function saveChanges(explicit) {
  const payload = JSON.stringify(places);
  try {
    localStorage.setItem(STORAGE_KEY, payload);
    localStorage.setItem(STORAGE_KEY + "-backup", payload);
    const readBack = localStorage.getItem(STORAGE_KEY);
    if (readBack !== payload) throw new Error("read-back mismatch");
    const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    updateSaveState(`✓ Saved ${places.length} destination(s) at ${time}`);
    if (explicit) setStatus(`Saved. Your ${places.length} destination(s) will still be here after reloading.`);
    return true;
  } catch (e) {
    updateSaveState("⚠️ Could not save in this browser", true);
    if (explicit) {
      setStatus("Saving failed — this browser is blocking site storage (e.g. private/incognito mode). " +
                "Use Export JSON to keep a copy, or open the site in a normal window.", true);
    }
    return false;
  }
}
function updateSaveState(text, unsaved) {
  if (!els.saveState) return;
  els.saveState.textContent = text;
  els.saveState.className = "save-state" + (unsaved ? " unsaved" : "");
  if (els.saveBtn) els.saveBtn.classList.toggle("dirty", !!unsaved);
}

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
function formatDistance(meters) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}
function formatDuration(seconds) {
  const mins = Math.round(seconds / 60);
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h} hr ${m} min` : `${m} min`;
}
function shortName(name) { return name.length > 26 ? name.slice(0, 25) + "…" : name; }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function debounce(fn, ms) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
