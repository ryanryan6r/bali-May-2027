/**
 * Standalone OpenStreetMap (Leaflet) & Bali Route Estimator Service
 * ------------------------------------------------------------------
 * Works 100% client-side with ZERO API keys required.
 * Provides interactive map plotting, click-to-pick coordinates,
 * and road-adjusted Haversine distance & expected Bali travel time.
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
      map.on("click", (e) => {
        onMapClick({
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6))
        });
      });
    }

    return map;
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

  function renderDestinations(destinations) {
    if (!map || !markersLayer) return;
    clearLayers();

    if (!destinations || destinations.length === 0) return;

    const latLngs = [];

    destinations.forEach((dest, index) => {
      const lat = Number(dest.lat);
      const lng = Number(dest.lng);
      if (Number.isNaN(lat) || Number.isNaN(lng)) return;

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
    if (!map || !dest) return;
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

  /**
   * Haversine straight-line distance in km
   */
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

  /**
   * Estimates road distance and travel time in Bali without needing Google API.
   * Uses a 1.35x road-winding factor and Bali average speeds (~25-34 km/h).
   */
  async function calculateLegs(destinations) {
    if (!destinations || destinations.length === 0) return [];

    const legs = [
      {
        distanceKm: 0,
        distanceText: "Start",
        durationMin: 0,
        durationText: "—",
        source: "Estimated (Offline)"
      }
    ];

    for (let i = 1; i < destinations.length; i++) {
      const prev = destinations[i - 1];
      const curr = destinations[i];
      const straightKm = haversineKm(
        Number(prev.lat),
        Number(prev.lng),
        Number(curr.lat),
        Number(curr.lng)
      );

      // Bali roads wind around hills/coastlines; 1.35x approximates road distance
      const roadKm = Number((straightKm * 1.35).toFixed(1));
      const avgSpeedKmh = roadKm < 10 ? 24 : roadKm < 25 ? 30 : 35;
      const durationMin = Math.max(1, Math.round((roadKm / avgSpeedKmh) * 60));

      legs.push({
        distanceKm: roadKm,
        distanceText: `${roadKm} km`,
        durationMin,
        durationText: formatDuration(durationMin),
        source: "Estimated (Offline)"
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
    renderDestinations,
    focusDestination,
    resize,
    calculateLegs
  };
})();
