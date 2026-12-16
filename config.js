/**
 * Bali Trip Itinerary Planner - Configuration
 * -------------------------------------------
 * Only Destination Name and Trip Date are required.
 * OpenStreetMap (Leaflet + Nominatim) handles interactive mapping and
 * destination auto-suggestions with ZERO API keys required.
 *
 * To enable Google Maps in the future:
 * 1. Set USE_GOOGLE_MAPS to true
 * 2. Add your Google Maps JavaScript API key to GOOGLE_MAPS_API_KEY
 */
window.APP_CONFIG = {
  TRIP_TITLE: "Bali Trip Itinerary Planner",
  TRIP_START_DATE: "2027-05-12",
  TRIP_END_DATE: "2027-05-17",

  // Keep false to run 100% without uploading any Google API key
  USE_GOOGLE_MAPS: false,
  GOOGLE_MAPS_API_KEY: "",

  // OpenStreetMap Nominatim search settings (no API key needed)
  OSM_SEARCH_COUNTRY_CODE: "id",
  OSM_BALI_VIEWBOX: "114.43,-8.90,115.75,-8.05",

  // Default map center (Bali, Indonesia)
  DEFAULT_CENTER: { lat: -8.409518, lng: 115.188919 },
  DEFAULT_ZOOM: 10
};
