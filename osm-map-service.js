/**
 * Standalone OpenStreetMap (Leaflet + Nominatim) & Bali Route Estimator Service
 * ------------------------------------------------------------------------------
 * Works 100% client-side with ZERO API keys required.
 * - Interactive map plotting via Leaflet + OpenStreetMap tiles
 * - Auto-suggestions via OpenStreetMap Nominatim API
 * - Reverse geocoding when clicking on the map
 * - Road-adjusted Haversine distance & expected Bali travel time
 */
window.OSMMapService = (function () {
  let map = null;
  let markersLayer = null;
  let routeLine = null;
  let markerMap = new Map();

  function initMap(containerEl, center, zoom, onMapClick) {
    if (typeof L === "undefined") {
      throw new Error("Leaflet library failed to load.");
    }

    if (map) {
      map.remove();
      map = null;
    }

    map = L.map(containerEl).setView([center.lat, center.lng], zoom);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    markersLayer = L.layerGroup().addTo(map);

    if (typeof onMapClick === "function") {
      map.on("click", async (e) => {
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        const placeName = await reverseGeocode(lat, lng);
        onMapClick({ lat, lng, name: placeName });
      });
    }

    return map;
  }

  async function fetchNominatim(queryText, limit, useBaliBias) {
    const cfg = window.APP_CONFIG || {};
    const params = new URLSearchParams({
      format: "jsonv2",
      q: queryText,
      limit: String(limit),
      addressdetails: "1"
    });

    if (useBaliBias) {
      params.set("countrycodes", cfg.OSM_SEARCH_COUNTRY_CODE || "id");
      params.set("viewbox", cfg.OSM_BALI_VIEWBOX || "114.43,-8.90,115.75,-8.05");
      params.set("bounded", "0");
    }

    const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
    const response = await fetch(url, {
      headers: { Accept: "application/json" }
    });

    if (!response.ok) {
      throw new Error(`OpenStreetMap search failed (${response.status})`);
    }

    const data = await response.json();
    if (!Array.isArray(data)) return [];

    return data.map((item) => {
      const shortName = item.name || item.display_name.split(",")[0].trim();
      const addr = item.address || {};
      const areaParts = [
        addr.suburb || addr.village || addr.town || addr.city_district || addr.city,
        addr.county || addr.state
      ].filter(Boolean);

      return {
        name: shortName,
        displayName: item.display_name,
        area: areaParts.join(", ") || "Bali, Indonesia",
        lat: Number(parseFloat(item.lat).toFixed(6)),
        lng: Number(parseFloat(item.lon).toFixed(6))
      };
    });
  }

  /**
   * Search destinations using OpenStreetMap Nominatim API (no API key required).
   * Tries Bali-biased search first, then falls back to broader search if needed.
   */
  async function searchDestination(query, limit = 6) {
    const trimmed = String(query || "").trim();
    if (!trimmed) return [];

    const baliQuery = /bali|indonesia/i.test(trimmed) ? trimmed : `${trimmed}, Bali, Indonesia`;
    let results = await fetchNominatim(baliQuery, limit, true);

    if (results.length === 0) {
      results = await fetchNominatim(trimmed, limit, true);
    }
    if (results.length === 0) {
      results = await fetchNominatim(trimmed, limit, false);
    }

    return results;
  }

  async function reverseGeocode(lat, lng) {
    try {
      const params = new URLSearchParams({
        format: "jsonv2",
        lat: String(lat),
        lon: String(lng),
        zoom: "16",
        addressdetails: "1"
      });
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
        headers: { Accept: "application/json" }
      });
      if (!res.ok) return `Pinned Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
      const data = await res.json();
      if (data && data.name) return data.name;
      if (data && data.display_name) return data.display_name.split(",")[0].trim();
    } catch (_err) {
      // Ignore network errors
    }
    return `Pinned Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  }

  function clearLayers() {
    if (markersLayer) markersLayer.clearLayers();
    if (routeLine && map) {
      map.removeLayer(routeLine);
      routeLine = null;
    }
    markerMap.clear();
  }

  function getMarkerColor(type) {
    const colors = {
      restaurant: "#ea580c",
      sightseeing: "#0f766e",
      "water activities": "#0284c7",
      "beach & relaxation": "#d97706",
      shopping: "#9333ea",
      accommodation: "#475569"
    };
    return colors[type] || "#0f766e";
  }

  function hasValidCoords(dest) {
    return (
      dest &&
      dest.lat !== null &&
      dest.lng !== null &&
      dest.lat !== "" &&
      dest.lng !== "" &&
      !Number.isNaN(Number(dest.lat)) &&
      !Number.isNaN(Number(dest.lng))
    );
  }

  function renderDestinations(destinations) {
    if (!map || !markersLayer) return;
    clearLayers();

    if (!destinations || destinations.length === 0) return;

    const latLngs = [];

    destinations.forEach((dest, index) => {
      if (!hasValidCoords(dest)) return;

      const lat = Number(dest.lat);
      const lng = Number(dest.lng);
      const coords = [lat, lng];
      latLngs.push(coords);

      const bg = getMarkerColor(dest.type);
      const icon = L.divIcon({
        className: "custom-numbered-pin",
        html: `<div class="pin-badge" style="background:${bg};">${index + 1}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14]
      });

      const marker = L.marker(coords, { icon });
      marker.bindPopup(`
        <div class="map-popup">
          <strong>${index + 1}. ${escapeHtml(dest.name)}</strong>
          <div class="popup-meta">${escapeHtml(formatTypeLabel(dest.type))} • ${escapeHtml(dest.day)}</div>
          ${dest.notes ? `<div class="popup-notes">${escapeHtml(dest.notes)}</div>` : ""}
        </div>
      `);
      marker.addTo(markersLayer);
      markerMap.set(dest.id, marker);
    });

    if (latLngs.length > 1) {
      routeLine = L.polyline(latLngs, {
        color: "#0f766e",
        weight: 3.5,
        opacity: 0.8,
        dashArray: "7 6"
      }).addTo(map);
    }

    if (latLngs.length === 1) {
      map.setView(latLngs[0], 13);
    } else if (latLngs.length > 1) {
      map.fitBounds(L.latLngBounds(latLngs), { padding: [42, 42] });
    }
  }

  function focusDestination(dest) {
    if (!map || !hasValidCoords(dest)) return;
    const lat = Number(dest.lat);
    const lng = Number(dest.lng);
    map.setView([lat, lng], 14, { animate: true });
    const marker = markerMap.get(dest.id);
    if (marker) marker.openPopup();
  }

  function resize() {
    if (map) {
      setTimeout(() => map.invalidateSize(), 60);
    }
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  async function calculateLegs(destinations) {
    if (!destinations || destinations.length === 0) return [];

    const legs = [
      {
        distanceKm: 0,
        distanceText: "Start",
        durationMin: 0,
        durationText: "—",
        source: "Estimated (OSM)"
      }
    ];

    for (let i = 1; i < destinations.length; i++) {
      const prev = destinations[i - 1];
      const curr = destinations[i];

      if (!hasValidCoords(prev) || !hasValidCoords(curr)) {
        legs.push({
          distanceKm: 0,
          distanceText: "Unpinned",
          durationMin: 0,
          durationText: "—",
          source: "No coordinates"
        });
        continue;
      }

      const straightKm = haversineKm(
        Number(prev.lat),
        Number(prev.lng),
        Number(curr.lat),
        Number(curr.lng)
      );

      const roadKm = Number((straightKm * 1.35).toFixed(1));
      const avgSpeedKmh = roadKm < 10 ? 24 : roadKm < 25 ? 30 : 35;
      const durationMin = Math.max(1, Math.round((roadKm / avgSpeedKmh) * 60));

      legs.push({
        distanceKm: roadKm,
        distanceText: `${roadKm} km`,
        durationMin,
        durationText: formatDuration(durationMin),
        source: "Estimated (OSM)"
      });
    }

    return legs;
  }

  function formatDuration(minutes) {
    if (minutes < 60) return `${minutes} min`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
  }

  function formatTypeLabel(type) {
    return String(type || "")
      .split(" ")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  return {
    name: "OpenStreetMap (No API Key)",
    initMap,
    searchDestination,
    reverseGeocode,
    renderDestinations,
    focusDestination,
    resize,
    calculateLegs
  };
})();
