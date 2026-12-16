# Bali Itinerary Planner (12–17 May 2027)

A small static website for planning a Bali trip. **It works completely
without any Google API key** — by default everything runs on free
OpenStreetMap data. The Google Maps code is kept in a separate file for
future use and is not loaded unless you switch it on.

Add destinations (search with suggestions, type a name, or click the map),
assign each one a day and a type, reorder them, and the site shows:

- a table of all your destinations, filterable by type (restaurant,
  sightseeing, water activities, stay/villa, shopping, other) — types are
  auto-detected or chosen by you when adding;
- an interactive map with numbered markers and the route drawn through your
  destinations in list order;
- leg-by-leg distance and expected travel time between consecutive stops;
- a distance/time matrix between every pair of destinations;
- driving / walking / cycling modes;
- a separate itinerary-table panel beside the map panel;
- saving in your browser: changes autosave, and the **Save changes** button
  forces a verified save (write + read-back) with a saved-at indicator, so
  destinations remain after reloading; plus JSON export/import.

No build step and no backend.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure (loads Leaflet from CDN) |
| `style.css` | Styling |
| `app.js` | Core app — provider-agnostic, no Google code |
| `map-provider-osm.js` | **Default provider**: Leaflet + OpenStreetMap tiles, Nominatim search, OSRM routing. No key needed. |
| `map-provider-google.js` | Optional Google Maps provider, kept for future use. Not loaded unless enabled. |
| `config.js` | Provider switch + (optional) Google API key |

## Publish on GitHub Pages

1. Create a new repository on GitHub, e.g. `bali-itinerary-planner`.
2. Upload all the files above to the repository root
   (drag-and-drop in the GitHub web UI works, or use git):

   ```bash
   git init
   git add .
   git commit -m "Bali itinerary planner"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/bali-itinerary-planner.git
   git push -u origin main
   ```

3. In the repository, go to **Settings → Pages**, set
   **Source: Deploy from a branch**, branch **`main`**, folder **`/ (root)`**,
   and save.
4. After a minute your site is live at
   `https://YOUR-USERNAME.github.io/bali-itinerary-planner/`.
   That's it — no API key, no build step. Later updates redeploy
   automatically when you commit new files.

## Run locally (optional)

```bash
cd bali-itinerary-planner
python3 -m http.server 8000
# then open http://localhost:8000
```

## Optional: switch to Google Maps later

Only if you want Google data (Places autocomplete quality, live-traffic
driving times, transit mode):

1. In the [Google Cloud Console](https://console.cloud.google.com/), enable
   billing and these APIs: **Maps JavaScript API**, **Places API**,
   **Directions API**, **Distance Matrix API**, **Geocoding API**.
2. Create an API key and restrict it: HTTP referrers →
   `https://YOUR-USERNAME.github.io/*`; API restrictions → the five APIs.
3. In `config.js`, set `USE_GOOGLE_MAPS = true` and paste your key.
4. Commit and push. If Google fails to load for any reason, the site
   automatically falls back to OpenStreetMap.

## Notes

- OpenStreetMap/Nominatim/OSRM are free community services: search is
  rate-limited to about one request per second, which the site respects.
  Travel times are estimates without live traffic.
- Your destinations are stored only in your own browser (localStorage),
  so they persist across reloads on the same device/browser — but not in
  private/incognito windows, and not across devices. Use **Export JSON**
  to back them up or share them, and **Import JSON** to load them elsewhere.
- The sample places button loads a few south-Bali stops (airport, Tanjung
  Benoa, Nusa Dua, GWK, Padang Padang, Uluwatu Temple, Jimbaran).
