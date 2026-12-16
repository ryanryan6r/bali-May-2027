# Bali Trip Itinerary Planner (12 May 2027 – 17 May 2027)

A static, zero-build itinerary planner website ready to upload to **GitHub Pages**.

## Features

- **Only Destination Name & Date Required**: No latitude or longitude inputs. Simply type a destination name and choose a trip date.
- **OpenStreetMap Auto-Suggestions**: As you type in the **Destination Name** box, live suggestions are fetched from OpenStreetMap Nominatim (with a built-in Bali fallback index if offline). Clicking on the map also auto-fills the destination name.
- **Works 100% Without a Google API Key**: Uses **OpenStreetMap + Leaflet** (`osm-map-service.js`) for the interactive map and destination search, plus a road-adjusted Haversine estimator for distance and expected travel time between consecutive stops.
- **Isolated Google Maps Module**: All Google Maps & Distance Matrix code lives in `google-maps-service.js` and is completely separate from the core app.
- **Separate Map & Itinerary Table Windows**: Both the **Interactive Map Window** and **Itinerary Table Window** are independent window panels with Minimize, Maximize, and **Pop Out ↗** controls (popped-out browser windows stay synced in real time).
- **Destination Type & Date Filtering**: Filter destinations by **Sightseeing**, **Restaurant**, **Water Activities**, **Beach & Relaxation**, **Shopping**, or **Accommodation**, as well as by trip date (12–17 May 2027).
- **Save Changes Persistence**: Clicking **Save Changes** stores your itinerary in `localStorage` so all locations remain after reloading the page.

## How to Host on GitHub Pages

1. Create a new repository on GitHub (e.g., `bali-itinerary-planner`).
2. Upload all seven files (`index.html`, `styles.css`, `config.js`, `osm-map-service.js`, `google-maps-service.js`, `app.js`, `README.md`) to the root of the repository (overwrite existing files if updating).
3. Go to **Settings → Pages** in your GitHub repository.
4. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, and click **Save**.
5. Your website will be live at `https://<your-username>.github.io/bali-itinerary-planner/`.
