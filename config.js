// Map provider switch.
// false (default): the site runs entirely on free OpenStreetMap data
//   (Leaflet map tiles + Nominatim search + OSRM routing). No API key needed.
// true: use Google Maps instead (map-provider-google.js). This requires a
//   valid Google Maps API key below; if the key is missing/invalid the site
//   automatically falls back to OpenStreetMap.
window.USE_GOOGLE_MAPS = false;

// Only needed if USE_GOOGLE_MAPS is true. Restrict this key in Google Cloud
// Console to your GitHub Pages domain (HTTP referrers).
window.GOOGLE_MAPS_API_KEY = "YOUR_GOOGLE_MAPS_API_KEY";
