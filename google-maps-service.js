/**
 * Google Maps Service (Isolated / Optional Module)
 * ------------------------------------------------
 * This module encapsulates ALL Google Maps JavaScript API & Distance Matrix
 * functionality so it remains completely separate from the core application.
 *
 * When APP_CONFIG.USE_GOOGLE_MAPS is false (or no API key is provided),
 * this module is never activated and the website runs 100% normally using
 * OSMMapService (Leaflet + OpenStreetMap + Nominatim).
 */
window.GoogleMapsService = (function () {
  let map = null;
  let markers = [];
  let polyline = null;
  let infoWindow = null;
  let sdkLoaded = false;

  function loadSDK(apiKey) {
    if (sdkLoaded && window.google && window.google.maps) {
      return Promise.resolve();
    }
    if (!apiKey || !apiKey.trim()) {
      return Promise.reject(new Error("Missing Google Maps API key."));
    }
    return new Promise((resolve, reject) => {
      const existing = document.getElementById("google-maps-sdk");
      if (existing) existing.remove();

      const script = document.createElement("script");
      script.id = "google-maps-sdk";
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
        apiKey.trim()
      )}&libraries=places`;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        sdkLoaded = true;
        resolve();
      };
      script.onerror = () => {
        reject(new Error("Failed to load Google Maps JavaScript SDK."));
      };
      document.head.appendChild(script);
    });
  }

  function initMap(containerEl, center, zoom, onMapClick) {
    if (!window.google || !window.google.maps) {
      throw new Error("Google Maps SDK not loaded.");
    }
    map = new google.maps.Map(containerEl, {
      center,
      zoom,
      mapTypeControl: true,
      streetViewControl: false,
      fullscreenControl: true
    });
    infoWindow = new google.maps.InfoWindow();

    if (typeof onMapClick === "function") {
      map.addListener("click", (event) => {
        onMapClick({
          lat: Number(event.latLng.lat().toFixed(6)),
          lng: Number(event.latLng.lng().toFixed(6)),
          name: ""
        });
      });
    }
    return map;
  }

  function clearLayers() {
    markers.forEach((m) => m.setMap(null));
    markers = [];
    if (polyline) {
      polyline.setMap(null);
      polyline = null;
    }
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
    if (!map || !window.google || !window.google.maps) return;
    clearLayers();

    if (!destinations || destinations.length === 0) return;

    const bounds = new google.maps.LatLngBounds();
    const path = [];

    destinations.forEach((dest, index) => {
      if (!hasValidCoords(dest)) return;
      const position = { lat: Number(dest.lat), lng: Number(dest.lng) };
      path.push(position);
      bounds.extend(position);

      const marker = new google.maps.Marker({
        position,
        map,
        label: {
          text: String(index + 1),
          color: "#ffffff",
          fontWeight: "700",
          fontSize: "12px"
        },
        title: dest.name
      });

      marker.addListener("click", () => {
        const html = `
          <div style="font-family: system-ui, sans-serif; min-width: 170px;">
            <strong>${index + 1}. ${escapeHtml(dest.name)}</strong><br/>
            <span style="color:#475569;font-size:12px;">${escapeHtml(dest.type)} • ${escapeHtml(dest.day)}</span>
            ${dest.notes ? `<p style="margin:6px 0 0;font-size:12px;">${escapeHtml(dest.notes)}</p>` : ""}
          </div>
        `;
        infoWindow.setContent(html);
        infoWindow.open(map, marker);
      });

      markers.push(marker);
    });

    if (path.length > 1) {
      polyline = new google.maps.Polyline({
        path,
        geodesic: true,
        strokeColor: "#0f766e",
        strokeOpacity: 0.85,
        strokeWeight: 3.5,
        map
      });
    }

    if (path.length === 1) {
      map.setCenter(path[0]);
      map.setZoom(13);
    } else if (path.length > 1) {
      map.fitBounds(bounds, 48);
    }
  }

  function focusDestination(dest) {
    if (!map || !hasValidCoords(dest)) return;
    const position = { lat: Number(dest.lat), lng: Number(dest.lng) };
    map.panTo(position);
    map.setZoom(14);
  }

  function resize() {
    if (map && window.google && window.google.maps) {
      google.maps.event.trigger(map, "resize");
    }
  }

  async function calculateLegs(destinations) {
    if (!destinations || destinations.length === 0) return [];
    const results = [{ distanceKm: 0, distanceText: "Start", durationMin: 0, durationText: "—", source: "Google Maps" }];

    if (destinations.length === 1) return results;

    if (!window.google || !window.google.maps) {
      return destinations.map((_, i) =>
        i === 0
          ? results[0]
          : { distanceKm: null, distanceText: "N/A", durationMin: null, durationText: "N/A", source: "Google Maps" }
      );
    }

    const service = new google.maps.DistanceMatrixService();

    for (let i = 1; i < destinations.length; i++) {
      if (!hasValidCoords(destinations[i - 1]) || !hasValidCoords(destinations[i])) {
        results.push({
          distanceKm: 0,
          distanceText: "Unpinned",
          durationMin: 0,
          durationText: "—",
          source: "No coordinates"
        });
        continue;
      }

      const origin = { lat: Number(destinations[i - 1].lat), lng: Number(destinations[i - 1].lng) };
      const destination = { lat: Number(destinations[i].lat), lng: Number(destinations[i].lng) };

      try {
        const leg = await new Promise((resolve) => {
          service.getDistanceMatrix(
            {
              origins: [origin],
              destinations: [destination],
              travelMode: google.maps.TravelMode.DRIVING,
              unitSystem: google.maps.UnitSystem.METRIC
            },
            (response, status) => {
              if (status === "OK" && response?.rows?.[0]?.elements?.[0]?.status === "OK") {
                const el = response.rows[0].elements[0];
                resolve({
                  distanceKm: Number((el.distance.value / 1000).toFixed(1)),
                  distanceText: el.distance.text,
                  durationMin: Math.round(el.duration.value / 60),
                  durationText: el.duration.text,
                  source: "Google Maps"
                });
              } else {
                resolve({
                  distanceKm: null,
                  distanceText: "Unavailable",
                  durationMin: null,
                  durationText: "Unavailable",
                  source: "Google Maps"
                });
              }
            }
          );
        });
        results.push(leg);
      } catch (_err) {
        results.push({
          distanceKm: null,
          distanceText: "Error",
          durationMin: null,
          durationText: "Error",
          source: "Google Maps"
        });
      }
    }

    return results;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  return {
    name: "Google Maps",
    loadSDK,
    initMap,
    renderDestinations,
    focusDestination,
    resize,
    calculateLegs
  };
})();
