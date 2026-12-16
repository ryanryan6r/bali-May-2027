"use strict";
/* Google Maps provider — OPTIONAL, kept for future use.
   The site does NOT need this file or a Google API key to work: by default
   (USE_GOOGLE_MAPS = false in config.js) everything runs on OpenStreetMap
   via map-provider-osm.js, and this file is never loaded.
   To switch: set USE_GOOGLE_MAPS = true and paste a valid key into
   config.js. If Google fails to load, app.js falls back to OpenStreetMap.
   Implements the same interface as map-provider-osm.js. */

window.MapProviderGoogle = (function () {
  const BALI_CENTER = { lat: -8.65, lng: 115.16 };
  let map = null, markers = [], geocoder, directionsService, directionsRenderer,
      distanceMatrix, placesService, onMapClick = null, useTraffic = true;

  function init(elementId, callbacks) {
    onMapClick = callbacks.onMapClick;
    return new Promise((resolve, reject) => {
      const key = window.GOOGLE_MAPS_API_KEY;
      if (!key || key === "YOUR_GOOGLE_MAPS_API_KEY") {
        reject(new Error("No Google Maps API key configured"));
        return;
      }
      window.__initGoogleProvider = () => {
        map = new google.maps.Map(document.getElementById(elementId), {
          center: BALI_CENTER, zoom: 11, streetViewControl: false,
        });
        geocoder = new google.maps.Geocoder();
        directionsService = new google.maps.DirectionsService();
        distanceMatrix = new google.maps.DistanceMatrixService();
        placesService = new google.maps.places.PlacesService(map);
        directionsRenderer = new google.maps.DirectionsRenderer({
          map, suppressMarkers: true,
          polylineOptions: { strokeColor: "#0e7c7b", strokeWeight: 5, strokeOpacity: 0.85 },
        });
        map.addListener("click", (e) => onMapClick && onMapClick(e.latLng.lat(), e.latLng.lng()));
        resolve();
      };
      const script = document.createElement("script");
      script.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(key) +
        "&libraries=places&callback=__initGoogleProvider&loading=async";
      script.async = true;
      script.onerror = () => reject(new Error("Google Maps failed to load"));
      document.head.appendChild(script);
    });
  }

  function renderMarkers(places, typeFilter, typeOf, TYPES, formatDay, escapeHtml) {
    markers.forEach((m) => m.setMap(null));
    markers = places.map((p, i) => {
      const marker = new google.maps.Marker({
        map, position: { lat: p.lat, lng: p.lng },
        label: { text: String(i + 1), color: "#fff", fontWeight: "bold" },
        title: p.name,
        opacity: typeFilter === "all" || typeOf(p) === typeFilter ? 1 : 0.25,
      });
      const info = new google.maps.InfoWindow({
        content: `<strong>${escapeHtml(p.name)}</strong><br>${TYPES[typeOf(p)].icon} ${TYPES[typeOf(p)].label}` +
                 `<br>${escapeHtml(p.address || "")}<br>${formatDay(p.day)}`,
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

  function drivingOptions(mode) {
    return mode === "DRIVING" && useTraffic
      ? { departureTime: new Date(), trafficModel: google.maps.TrafficModel.BEST_GUESS }
      : undefined;
  }

  function drawRoute(places, mode) {
    return new Promise((resolve) => {
      if (places.length < 2) { clearRoute(); resolve(null); return; }
      directionsService.route({
        origin: { lat: places[0].lat, lng: places[0].lng },
        destination: { lat: places[places.length - 1].lat, lng: places[places.length - 1].lng },
        waypoints: places.slice(1, -1).map((p) => ({ location: { lat: p.lat, lng: p.lng }, stopover: true })),
        travelMode: google.maps.TravelMode[mode],
        drivingOptions: drivingOptions(mode),
      }, (result, status) => {
        if (status !== "OK" || !result.routes[0]) { clearRoute(); resolve(null); return; }
        directionsRenderer.setDirections(result);
        resolve(result.routes[0].legs.map((leg) => ({
          meters: leg.distance.value,
          seconds: (leg.duration_in_traffic || leg.duration).value,
        })));
      });
    });
  }

  function clearRoute() {
    if (directionsRenderer) directionsRenderer.setDirections({ routes: [] });
  }

  function matrix(places, mode) {
    return new Promise((resolve) => {
      if (places.length < 2) { resolve(null); return; }
      const coords = places.map((p) => ({ lat: p.lat, lng: p.lng }));
      distanceMatrix.getDistanceMatrix({
        origins: coords, destinations: coords,
        travelMode: google.maps.TravelMode[mode],
        unitSystem: google.maps.UnitSystem.METRIC,
        drivingOptions: drivingOptions(mode),
      }, (response, status) => {
        if (status !== "OK" || !response) { resolve(null); return; }
        resolve({
          durations: response.rows.map((row) => row.elements.map((el) =>
            el.status === "OK" ? (el.duration_in_traffic || el.duration).value : null)),
          distances: response.rows.map((row) => row.elements.map((el) =>
            el.status === "OK" ? el.distance.value : null)),
        });
      });
    });
  }

  function search(query) {
    return new Promise((resolve) => {
      placesService.textSearch(
        { query: query + ", Bali, Indonesia" },
        (results, status) => {
          if (status !== google.maps.places.PlacesServiceStatus.OK || !results) {
            // Fall back to geocoding.
            geocoder.geocode({ address: query + ", Bali, Indonesia" }, (r, s) => {
              resolve(s === "OK" && r[0] ? [{
                name: query, address: r[0].formatted_address,
                lat: r[0].geometry.location.lat(), lng: r[0].geometry.location.lng(),
                placeId: r[0].place_id, detectedTypeRaw: r[0].types || [],
              }] : []);
            });
            return;
          }
          resolve(results.slice(0, 6).map((r) => ({
            name: r.name, address: r.formatted_address || "",
            lat: r.geometry.location.lat(), lng: r.geometry.location.lng(),
            placeId: r.place_id, detectedTypeRaw: r.types || [],
          })));
        }
      );
    });
  }

  function reverse(lat, lng) {
    return new Promise((resolve) => {
      geocoder.geocode({ location: { lat, lng } }, (results, status) => {
        if (status !== "OK" || !results[0]) { resolve(null); return; }
        resolve({
          name: results[0].formatted_address.split(",")[0],
          address: results[0].formatted_address, lat, lng,
          placeId: results[0].place_id, detectedTypeRaw: results[0].types || [],
        });
      });
    });
  }

  function panTo(lat, lng) { if (map) { map.panTo({ lat, lng }); map.setZoom(14); } }
  function setTraffic(v) { useTraffic = v; }

  return { name: "Google Maps", init, renderMarkers, drawRoute, clearRoute, matrix, search, reverse, panTo, setTraffic };
})();
