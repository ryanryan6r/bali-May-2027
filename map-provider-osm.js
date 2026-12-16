"use strict";
/* OpenStreetMap provider — the default. No API key required.
   Map: Leaflet + OSM tiles. Search/geocoding: Nominatim.
   Routing, leg distances/times and the pairwise matrix: OSRM.
   Implements the same interface as map-provider-google.js:
     init(elementId, { onMapClick(lat,lng) })
     renderMarkers(places, typeFilter, typeOf, TYPES, formatDay, escapeHtml)
     drawRoute(places, mode)  -> Promise<legs|null>  legs: [{meters, seconds}]
     clearRoute()
     matrix(places, mode)     -> Promise<{durations, distances}|null> (seconds/metres, [i][j])
     search(query)            -> Promise<[{name,address,lat,lng,placeId,detectedTypeRaw}]>
     reverse(lat, lng)        -> Promise<{name,address,lat,lng,placeId}|null>
     panTo(lat, lng)
   Modes: "DRIVING" | "WALKING" | "BICYCLING" (transit is not available in OSRM;
   the app maps it to driving with a note). */

window.MapProviderOSM = (function () {
  const BALI_CENTER = [-8.65, 115.16];
  const PROFILES = { DRIVING: "driving", WALKING: "foot", BICYCLING: "bike", TRANSIT: "driving" };
  let map = null, markers = [], routeLine = null, onMapClick = null;

  function init(elementId, callbacks) {
    onMapClick = callbacks.onMapClick;
    map = L.map(elementId).setView(BALI_CENTER, 11);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    map.on("click", (e) => onMapClick && onMapClick(e.latlng.lat, e.latlng.lng));
    return Promise.resolve();
  }

  function renderMarkers(places, typeFilter, typeOf, TYPES, formatDay, escapeHtml) {
    markers.forEach((m) => m.remove());
    markers = places.map((p, i) => {
      const dim = typeFilter !== "all" && typeOf(p) !== typeFilter;
      const icon = L.divIcon({
        className: "num-marker-wrap",
        html: `<div class="num-marker${dim ? " dim" : ""}">${i + 1}</div>`,
        iconSize: [30, 30], iconAnchor: [15, 15],
      });
      const marker = L.marker([p.lat, p.lng], { icon, title: p.name }).addTo(map);
      marker.bindPopup(
        `<strong>${escapeHtml(p.name)}</strong><br>${TYPES[typeOf(p)].icon} ${TYPES[typeOf(p)].label}` +
        `<br>${escapeHtml(p.address || "")}<br>${formatDay(p.day)}`
      );
      return marker;
    });
    if (places.length) {
      map.fitBounds(L.latLngBounds(places.map((p) => [p.lat, p.lng])).pad(0.15));
    }
  }

  function coords(places) {
    return places.map((p) => `${p.lng},${p.lat}`).join(";");
  }

  async function drawRoute(places, mode) {
    clearRoute();
    if (places.length < 2) return null;
    const url = `https://router.project-osrm.org/route/v1/${PROFILES[mode]}/${coords(places)}` +
      `?overview=full&geometries=geojson&steps=false`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.code !== "Ok" || !data.routes || !data.routes[0]) return null;
    const route = data.routes[0];
    routeLine = L.geoJSON(route.geometry, {
      style: { color: "#0e7c7b", weight: 5, opacity: 0.85 },
    }).addTo(map);
    return route.legs.map((leg) => ({ meters: leg.distance, seconds: leg.duration }));
  }

  function clearRoute() {
    if (routeLine) { routeLine.remove(); routeLine = null; }
  }

  async function matrix(places, mode) {
    if (places.length < 2) return null;
    const url = `https://router.project-osrm.org/table/v1/${PROFILES[mode]}/${coords(places)}` +
      `?annotations=duration,distance`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.code !== "Ok") return null;
    return { durations: data.durations, distances: data.distances };
  }

  // Nominatim usage policy: max ~1 request/second, identify via Referer (automatic in browser).
  async function search(query) {
    const params = new URLSearchParams({
      q: query, format: "jsonv2", limit: "6", addressdetails: "1",
      countrycodes: "id", viewbox: "114.4,-8.0,115.8,-8.9", bounded: "0",
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
    const data = await res.json();
    return data.map((r) => ({
      name: r.name || r.display_name.split(",")[0],
      address: r.display_name,
      lat: parseFloat(r.lat), lng: parseFloat(r.lon),
      placeId: `osm:${r.osm_type}/${r.osm_id}`,
      detectedTypeRaw: osmTypeToRaw(r.category || r.class, r.type),
    }));
  }

  async function reverse(lat, lng) {
    const params = new URLSearchParams({ lat, lon: lng, format: "jsonv2", addressdetails: "1" });
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`);
      const r = await res.json();
      if (r && r.display_name) {
        return {
          name: r.name || r.display_name.split(",")[0],
          address: r.display_name, lat, lng,
          placeId: `osm:${r.osm_type}/${r.osm_id}`,
          detectedTypeRaw: osmTypeToRaw(r.category || r.class, r.type),
        };
      }
    } catch (e) { /* fall through */ }
    return null;
  }

  // Map OSM class/type onto the app's raw type vocabulary (see detectType in app.js).
  function osmTypeToRaw(cls, type) {
    if (cls === "amenity" && ["restaurant","cafe","bar","fast_food","food_court","pub"].includes(type)) return ["restaurant"];
    if (cls === "tourism" && ["hotel","resort","guest_house","hostel","apartment","villa","chalet"].includes(type)) return ["lodging"];
    if (cls === "shop" || (cls === "amenity" && type === "marketplace")) return ["store"];
    if (cls === "tourism" || cls === "historic" || cls === "leisure" ||
        (cls === "amenity" && type === "place_of_worship")) return ["tourist_attraction"];
    return [];
  }

  function panTo(lat, lng) { if (map) map.setView([lat, lng], Math.max(map.getZoom(), 14)); }

  return { name: "OpenStreetMap", init, renderMarkers, drawRoute, clearRoute, matrix, search, reverse, panTo };
})();
