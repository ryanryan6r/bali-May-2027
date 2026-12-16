/**
 * Bali Trip Itinerary Planner - Core Application
 * ----------------------------------------------
 * - Only Destination Name and Trip Date are required
 * - Auto-suggestions via OpenStreetMap Nominatim while typing
 * - Handles destination CRUD, type/date filtering, and localStorage persistence
 *   via the "Save Changes" button
 * - Syncs separate/pop-out Map and Itinerary Table windows in real time
 */
(function () {
  const STORAGE_KEY = "bali_itinerary_2027_v1";
  const CHANNEL_NAME = "bali_itinerary_sync_v1";
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;

  const BALI_FALLBACK_PLACES = [
    { name: "Ngurah Rai International Airport (DPS)", area: "Tuban, Badung, Bali", lat: -8.748169, lng: 115.167172 },
    { name: "Seminyak Beach", area: "Seminyak, Badung, Bali", lat: -8.691306, lng: 115.154472 },
    { name: "Potato Head Beach Club", area: "Seminyak, Badung, Bali", lat: -8.679786, lng: 115.149481 },
    { name: "Tanah Lot Temple", area: "Tabanan, Bali", lat: -8.621213, lng: 115.086807 },
    { name: "Sacred Monkey Forest Sanctuary, Ubud", area: "Ubud, Gianyar, Bali", lat: -8.519268, lng: 115.260634 },
    { name: "Tegallalang Rice Terrace", area: "Tegallalang, Gianyar, Bali", lat: -8.431227, lng: 115.279263 },
    { name: "Waterbom Bali", area: "Kuta, Badung, Bali", lat: -8.728551, lng: 115.169412 },
    { name: "Tanjung Benoa Water Sports", area: "Tanjung Benoa, Badung, Bali", lat: -8.755679, lng: 115.221627 },
    { name: "Kelingking Beach, Nusa Penida", area: "Nusa Penida, Klungkung, Bali", lat: -8.750966, lng: 115.473712 },
    { name: "Uluwatu Temple", area: "Pecatu, Badung, Bali", lat: -8.829143, lng: 115.084907 },
    { name: "Jimbaran Bay Seafood", area: "Jimbaran, Badung, Bali", lat: -8.779497, lng: 115.164207 },
    { name: "Ubud Art Market", area: "Ubud, Gianyar, Bali", lat: -8.506757, lng: 115.262961 },
    { name: "Mount Batur", area: "Kintamani, Bangli, Bali", lat: -8.242347, lng: 115.375252 },
    { name: "Canggu Beach", area: "Canggu, Badung, Bali", lat: -8.659491, lng: 115.130124 },
    { name: "Nusa Dua Beach", area: "Nusa Dua, Badung, Bali", lat: -8.800541, lng: 115.232346 }
  ];

  const DEFAULT_ITINERARY = [
    {
      id: "dest-1",
      day: "2027-05-12",
      name: "Seminyak Beach",
      area: "Seminyak, Badung, Bali",
      type: "beach & relaxation",
      lat: -8.691306,
      lng: 115.154472,
      notes: "Check-in & sunset walk"
    },
    {
      id: "dest-2",
      day: "2027-05-13",
      name: "Tanah Lot Temple",
      area: "Tabanan, Bali",
      type: "sightseeing",
      lat: -8.621213,
      lng: 115.086807,
      notes: "Coastal temple visit"
    },
    {
      id: "dest-3",
      day: "2027-05-14",
      name: "Sacred Monkey Forest Sanctuary, Ubud",
      area: "Ubud, Gianyar, Bali",
      type: "sightseeing",
      lat: -8.519268,
      lng: 115.260634,
      notes: "Morning nature walk"
    },
    {
      id: "dest-4",
      day: "2027-05-15",
      name: "Tanjung Benoa Water Sports",
      area: "Tanjung Benoa, Badung, Bali",
      type: "water activities",
      lat: -8.755679,
      lng: 115.221627,
      notes: "Parasailing & snorkeling"
    },
    {
      id: "dest-5",
      day: "2027-05-16",
      name: "Jimbaran Bay Seafood",
      area: "Jimbaran, Badung, Bali",
      type: "restaurant",
      lat: -8.779497,
      lng: 115.164207,
      notes: "Sunset seafood dinner"
    }
  ];

  let destinations = [];
  let activeTypeFilter = "all";
  let activeDayFilter = "all";
  let hasUnsavedChanges = false;
  let mapService = window.OSMMapService;
  let selectedPlace = null;
  let searchDebounceTimer = null;
  let latestSearchId = 0;

  // DOM references
  const form = document.getElementById("destination-form");
  const nameInput = document.getElementById("dest-name");
  const searchDropdown = document.getElementById("search-dropdown");
  const searchStatusRow = document.getElementById("search-status-row");
  const addDestBtn = document.getElementById("add-dest-btn");
  const dayInput = document.getElementById("dest-day");
  const typeInput = document.getElementById("dest-type");
  const notesInput = document.getElementById("dest-notes");

  const tbody = document.getElementById("itinerary-tbody");
  const emptyState = document.getElementById("empty-state");
  const saveBtn = document.getElementById("save-changes-btn");
  const saveStatusEl = document.getElementById("save-status");
  const resetSampleBtn = document.getElementById("reset-sample-btn");
  const clearAllBtn = document.getElementById("clear-all-btn");
  const dayFilterSelect = document.getElementById("day-filter");
  const typeFilterPills = document.getElementById("type-filter-pills");
  const engineBadge = document.getElementById("engine-badge");
  const mapModePill = document.getElementById("map-mode-pill");
  const tableCountPill = document.getElementById("table-count-pill");

  const statStops = document.getElementById("stat-stops");
  const statDistance = document.getElementById("stat-distance");
  const statDuration = document.getElementById("stat-duration");

  async function init() {
    handlePopoutMode();
    loadFromStorage();
    await initActiveMapService();
    bindEvents();
    await refreshUI();
  }

  function handlePopoutMode() {
    const params = new URLSearchParams(window.location.search);
    const view = params.get("view");
    if (view === "map" || view === "table") {
      document.body.classList.add("popout-mode");
      const mapWin = document.getElementById("map-window");
      const tableWin = document.getElementById("table-window");
      if (view === "map" && tableWin) tableWin.style.display = "none";
      if (view === "table" && mapWin) mapWin.style.display = "none";

      document.querySelectorAll('[data-action="popout"]').forEach((btn) => {
        btn.style.display = "none";
      });
    }
  }

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          destinations = parsed;
          setSavedState(true, "Loaded from saved itinerary");
          return;
        }
      }
    } catch (err) {
      console.warn("Could not read saved itinerary:", err);
    }
    destinations = DEFAULT_ITINERARY.map((d) => ({ ...d }));
    setSavedState(true, "Sample itinerary loaded");
  }

  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(destinations));
      const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setSavedState(true, `Saved at ${timeStr}`);
      broadcastSync();
    } catch (err) {
      alert("Failed to save to browser storage: " + err.message);
    }
  }

  function setSavedState(isSaved, label) {
    hasUnsavedChanges = !isSaved;
    if (isSaved) {
      saveStatusEl.className = "save-status saved";
      saveStatusEl.textContent = label || "All changes saved";
    } else {
      saveStatusEl.className = "save-status unsaved";
      saveStatusEl.textContent = label || "Unsaved changes — click Save Changes";
    }
  }

  function broadcastSync() {
    if (channel) {
      channel.postMessage({
        type: "SYNC_STATE",
        destinations,
        activeTypeFilter,
        activeDayFilter
      });
    }
  }

  async function initActiveMapService() {
    const cfg = window.APP_CONFIG || {};
    const mapContainer = document.getElementById("map");
    if (!mapContainer) return;

    const onMapClick = (info) => {
      selectedPlace = {
        name: info.name || "Pinned Bali Location",
        area: "Selected on map",
        lat: info.lat,
        lng: info.lng
      };
      nameInput.value = selectedPlace.name;
      closeDropdown();
      setSearchStatus(`Pinned on map: ${selectedPlace.name}`, "resolved");
    };

    if (cfg.USE_GOOGLE_MAPS && cfg.GOOGLE_MAPS_API_KEY && window.GoogleMapsService) {
      try {
        await window.GoogleMapsService.loadSDK(cfg.GOOGLE_MAPS_API_KEY);
        window.GoogleMapsService.initMap(mapContainer, cfg.DEFAULT_CENTER, cfg.DEFAULT_ZOOM, onMapClick);
        mapService = window.GoogleMapsService;
        engineBadge.textContent = "Map: Google Maps API";
        mapModePill.textContent = "Google Maps";
        return;
      } catch (err) {
        console.warn("Google Maps failed to initialize, falling back to OpenStreetMap:", err);
      }
    }

    mapService = window.OSMMapService;
    mapService.initMap(mapContainer, cfg.DEFAULT_CENTER, cfg.DEFAULT_ZOOM, onMapClick);
    engineBadge.textContent = "Map & Search: OpenStreetMap";
    mapModePill.textContent = "OpenStreetMap";
  }

  async function searchPlaces(query) {
    const trimmed = String(query || "").trim();
    if (!trimmed) return [];

    const qLower = trimmed.toLowerCase();
    const localMatches = BALI_FALLBACK_PLACES.filter((p) =>
      p.name.toLowerCase().includes(qLower) || p.area.toLowerCase().includes(qLower)
    );

    try {
      const osmResults = await window.OSMMapService.searchDestination(trimmed, 6);
      if (osmResults.length > 0) {
        // Merge unique local matches first if any, then live OpenStreetMap results
        const seen = new Set(osmResults.map((r) => r.name.toLowerCase()));
        const merged = [...osmResults];
        localMatches.forEach((lm) => {
          if (!seen.has(lm.name.toLowerCase())) merged.push(lm);
        });
        return merged.slice(0, 7);
      }
    } catch (err) {
      console.warn("Nominatim search error, using local Bali index:", err);
    }

    return localMatches;
  }

  function renderDropdown(results) {
    searchDropdown.innerHTML = "";
    if (!results || results.length === 0) {
      closeDropdown();
      return;
    }

    results.forEach((place) => {
      const item = document.createElement("div");
      item.className = "search-option";
      item.setAttribute("role", "option");
      item.innerHTML = `
        <span class="search-option-name">${escapeHtml(place.name)}</span>
        <span class="search-option-area">${escapeHtml(place.area || "Bali, Indonesia")}</span>
      `;
      item.addEventListener("mousedown", (e) => {
        e.preventDefault();
        selectPlace(place);
      });
      searchDropdown.appendChild(item);
    });

    searchDropdown.classList.add("open");
  }

  function selectPlace(place) {
    selectedPlace = place;
    nameInput.value = place.name;
    closeDropdown();
    setSearchStatus(`Selected: ${place.name} (${place.area || "Bali"})`, "resolved");
  }

  function closeDropdown() {
    searchDropdown.classList.remove("open");
  }

  function setSearchStatus(message, mode = "default") {
    if (!searchStatusRow) return;
    if (mode === "resolved") {
      searchStatusRow.innerHTML = `<span class="resolved-pill">${escapeHtml(message)}</span>`;
    } else if (mode === "error") {
      searchStatusRow.innerHTML = `<span class="resolved-pill error">${escapeHtml(message)}</span>`;
    } else {
      searchStatusRow.innerHTML = `<span>${escapeHtml(message)}</span>`;
    }
  }

  function getFilteredDestinations() {
    return destinations.filter((d) => {
      const matchesType = activeTypeFilter === "all" || d.type === activeTypeFilter;
      const matchesDay = activeDayFilter === "all" || d.day === activeDayFilter;
      return matchesType && matchesDay;
    });
  }

  async function refreshUI() {
    const filtered = getFilteredDestinations();
    const legs = await mapService.calculateLegs(filtered);

    renderTable(filtered, legs);
    mapService.renderDestinations(filtered);
    updateStats(filtered, legs);
  }

  function renderTable(filtered, legs) {
    tbody.innerHTML = "";
    tableCountPill.textContent = `${filtered.length} destination${filtered.length === 1 ? "" : "s"}`;

    if (filtered.length === 0) {
      emptyState.style.display = "block";
      return;
    }
    emptyState.style.display = "none";

    filtered.forEach((dest, idx) => {
      const leg = legs[idx] || { distanceText: "—", durationText: "—" };
      const tr = document.createElement("tr");
      const typeClass = "type-" + dest.type.replace(/[^a-z0-9]+/g, "-");
      const hasCoords = dest.lat !== null && dest.lng !== null && !Number.isNaN(Number(dest.lat));

      tr.innerHTML = `
        <td><span class="order-badge">${idx + 1}</span></td>
        <td>${formatDateLabel(dest.day)}</td>
        <td>
          <strong>${escapeHtml(dest.name)}</strong>
          ${dest.area ? `<div style="font-size:0.75rem;color:var(--text-muted);">${escapeHtml(dest.area)}</div>` : ""}
        </td>
        <td><span class="type-badge ${typeClass}">${escapeHtml(dest.type)}</span></td>
        <td>${escapeHtml(leg.distanceText)}</td>
        <td>
          <span>${escapeHtml(leg.durationText)}</span>
          ${idx > 0 ? `<div style="font-size:0.7rem;color:var(--text-muted);">${escapeHtml(leg.source)}</div>` : ""}
        </td>
        <td>${escapeHtml(dest.notes || "—")}</td>
        <td>
          <div class="row-actions">
            <button class="btn btn-secondary btn-sm" data-row-action="focus" data-id="${dest.id}" title="Show on map" type="button" ${hasCoords ? "" : "disabled"}>Map</button>
            <button class="btn btn-secondary btn-sm" data-row-action="up" data-id="${dest.id}" title="Move up" type="button">↑</button>
            <button class="btn btn-secondary btn-sm" data-row-action="down" data-id="${dest.id}" title="Move down" type="button">↓</button>
            <button class="btn btn-secondary btn-sm" data-row-action="delete" data-id="${dest.id}" title="Remove" style="color:var(--danger);" type="button">✕</button>
          </div>
        </td>
      `;

      tbody.appendChild(tr);
    });
  }

  function updateStats(filtered, legs) {
    statStops.textContent = String(filtered.length);
    const totalKm = legs.reduce((sum, leg) => sum + (Number(leg.distanceKm) || 0), 0);
    const totalMin = legs.reduce((sum, leg) => sum + (Number(leg.durationMin) || 0), 0);

    statDistance.textContent = `${totalKm.toFixed(1)} km`;
    if (totalMin < 60) {
      statDuration.textContent = `${totalMin} min`;
    } else {
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      statDuration.textContent = m === 0 ? `${h} hr` : `${h} hr ${m} min`;
    }
  }

  function bindEvents() {
    nameInput.addEventListener("input", () => {
      selectedPlace = null;
      const query = nameInput.value.trim();

      if (searchDebounceTimer) clearTimeout(searchDebounceTimer);

      if (query.length < 2) {
        closeDropdown();
        setSearchStatus("Type a destination name for live OpenStreetMap suggestions (no coordinates or API key needed).");
        return;
      }

      setSearchStatus(`Searching OpenStreetMap for "${query}"...`);
      const searchId = ++latestSearchId;

      searchDebounceTimer = setTimeout(async () => {
        const results = await searchPlaces(query);
        if (searchId !== latestSearchId) return;

        if (results.length > 0) {
          renderDropdown(results);
          setSearchStatus(`Found ${results.length} OpenStreetMap suggestion${results.length === 1 ? "" : "s"} — select one or click Add Destination.`);
        } else {
          closeDropdown();
          setSearchStatus(`No OpenStreetMap suggestion for "${query}" yet — you can still add it by name.`);
        }
      }, 300);
    });

    nameInput.addEventListener("blur", () => {
      setTimeout(closeDropdown, 150);
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const typedName = nameInput.value.trim();
      if (!typedName) return;

      let placeToAdd = selectedPlace;

      // Auto-search OpenStreetMap if user didn't click a dropdown suggestion
      if (!placeToAdd) {
        addDestBtn.disabled = true;
        addDestBtn.textContent = "Searching...";
        setSearchStatus(`Searching OpenStreetMap for "${typedName}"...`);

        const results = await searchPlaces(typedName);
        addDestBtn.disabled = false;
        addDestBtn.textContent = "+ Add Destination";

        if (results && results.length > 0) {
          placeToAdd = results[0];
        } else {
          // Still allow adding with just Destination Name & Date
          placeToAdd = {
            name: typedName,
            area: "Unpinned location",
            lat: null,
            lng: null
          };
        }
      }

      destinations.push({
        id: "dest-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        day: dayInput.value,
        name: placeToAdd.name || typedName,
        area: placeToAdd.area || "",
        type: typeInput.value || "sightseeing",
        lat: placeToAdd.lat,
        lng: placeToAdd.lng,
        notes: notesInput.value.trim()
      });

      selectedPlace = null;
      form.reset();
      closeDropdown();
      setSearchStatus(
        placeToAdd.lat !== null
          ? `Added "${placeToAdd.name}" (${placeToAdd.area || "Bali"}) to your itinerary.`
          : `Added "${placeToAdd.name}" to your itinerary (no map coordinates found).`,
        "resolved"
      );
      setSavedState(false);
      broadcastSync();
      await refreshUI();
    });

    saveBtn.addEventListener("click", () => {
      saveToStorage();
    });

    resetSampleBtn.addEventListener("click", async () => {
      destinations = DEFAULT_ITINERARY.map((d) => ({ ...d }));
      setSavedState(false, "Sample loaded — click Save Changes to keep");
      broadcastSync();
      await refreshUI();
    });

    clearAllBtn.addEventListener("click", async () => {
      if (destinations.length === 0) return;
      destinations = [];
      setSavedState(false, "Cleared — click Save Changes to persist");
      broadcastSync();
      await refreshUI();
    });

    typeFilterPills.addEventListener("click", async (e) => {
      const btn = e.target.closest(".filter-pill");
      if (!btn) return;
      typeFilterPills.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      activeTypeFilter = btn.dataset.type;
      broadcastSync();
      await refreshUI();
    });

    dayFilterSelect.addEventListener("change", async () => {
      activeDayFilter = dayFilterSelect.value;
      broadcastSync();
      await refreshUI();
    });

    tbody.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-row-action]");
      if (!btn) return;
      const action = btn.dataset.rowAction;
      const id = btn.dataset.id;
      const idx = destinations.findIndex((d) => d.id === id);
      if (idx === -1) return;

      if (action === "focus") {
        mapService.focusDestination(destinations[idx]);
        return;
      }

      if (action === "delete") {
        destinations.splice(idx, 1);
      } else if (action === "up" && idx > 0) {
        [destinations[idx - 1], destinations[idx]] = [destinations[idx], destinations[idx - 1]];
      } else if (action === "down" && idx < destinations.length - 1) {
        [destinations[idx], destinations[idx + 1]] = [destinations[idx + 1], destinations[idx]];
      }

      setSavedState(false);
      broadcastSync();
      await refreshUI();
    });

    document.querySelectorAll(".window-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const action = btn.dataset.action;
        if (action === "popout") {
          const view = btn.dataset.view;
          const url = `${window.location.pathname}?view=${encodeURIComponent(view)}`;
          window.open(url, `bali_${view}_window`, "width=1050,height=740,resizable=yes,scrollbars=yes");
          return;
        }

        const targetWin = document.getElementById(btn.dataset.target);
        if (!targetWin) return;

        if (action === "minimize") {
          targetWin.classList.toggle("minimized");
          targetWin.classList.remove("maximized");
          btn.textContent = targetWin.classList.contains("minimized") ? "Restore" : "Minimize";
        } else if (action === "maximize") {
          targetWin.classList.toggle("maximized");
          targetWin.classList.remove("minimized");
          btn.textContent = targetWin.classList.contains("maximized") ? "Restore" : "Maximize";
        }

        mapService.resize();
      });
    });

    if (channel) {
      channel.onmessage = async (event) => {
        if (event.data && event.data.type === "SYNC_STATE") {
          destinations = event.data.destinations || [];
          activeTypeFilter = event.data.activeTypeFilter || "all";
          activeDayFilter = event.data.activeDayFilter || "all";
          await refreshUI();
        }
      };
    }

    window.addEventListener("beforeunload", (e) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  }

  function formatDateLabel(iso) {
    const map = {
      "2027-05-12": "12 May",
      "2027-05-13": "13 May",
      "2027-05-14": "14 May",
      "2027-05-15": "15 May",
      "2027-05-16": "16 May",
      "2027-05-17": "17 May"
    };
    return map[iso] || iso;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
