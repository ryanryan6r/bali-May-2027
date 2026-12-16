/**
 * Bali Trip Itinerary Planner - Configuration
 * -------------------------------------------
 * The website works completely normally WITHOUT a Google Maps API key,
 * using OpenStreetMap (Leaflet) and built-in Bali route estimates.
 *
 * To enable Google Maps in the future:
 * 1. Set USE_GOOGLE_MAPS to true
 * 2. Add your Google Maps JavaScript API key to GOOGLE_MAPS_API_KEY
 *    (Enable "Maps JavaScript API" and "Distance Matrix API" in Google Cloud Console)
 */
window.APP_CONFIG = {
  TRIP_TITLE: "Bali Trip Itinerary Planner",
  TRIP_START_DATE: "2027-05-12",
  TRIP_END_DATE: "2027-05-17",

  // Keep false to run 100% without uploading any Google API key
  USE_GOOGLE_MAPS: false,
  GOOGLE_MAPS_API_KEY: "",

  // Default map center (Bali, Indonesia)
  DEFAULT_CENTER: { lat: -8.409518, lng: 115.188919 },
  DEFAULT_ZOOM: 10
};
