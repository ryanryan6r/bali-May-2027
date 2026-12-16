# Bali Itinerary Planner (12–17 May 2027)

A small static website for planning a Bali trip. Add destinations (search with
Google Places autocomplete, type a name, or click the map), assign each one a
day, reorder them, and the site shows:

- a table of all your destinations with a type for each one (restaurant,
  sightseeing, water activities, stay/villa, shopping, other) — auto-detected
  from Google Places data or chosen by you when adding — and filter buttons to
  show only one type at a time (non-matching map markers fade out);
- an interactive Google Map with numbered markers and the route drawn through
  your destinations in list order;
- leg-by-leg distance and expected travel time between consecutive stops
  (Directions API, with optional live-traffic estimate for driving);
- a distance/time matrix between every pair of destinations
  (Distance Matrix API);
- driving / walking / cycling / transit modes;
- saving in your browser (localStorage) plus JSON export/import.

No build step and no backend — just `index.html`, `style.css`, `app.js`,
and `config.js`.

## 1. Get a Google Maps API key

1. Go to the [Google Cloud Console](https://console.cloud.google.com/) and
   create (or pick) a project. You will need billing enabled on the project;
   Google Maps Platform includes a monthly free credit that easily covers
   personal use of this site.
2. Under **APIs & Services → Library**, enable these APIs:
   - **Maps JavaScript API**
   - **Places API**
   - **Directions API**
   - **Distance Matrix API**
   - **Geocoding API**
3. Under **APIs & Services → Credentials**, create an **API key**.
4. **Restrict the key** (important, because it sits in client-side code):
   - Application restrictions → **HTTP referrers (web sites)** → add your
     GitHub Pages address, e.g. `https://YOUR-USERNAME.github.io/*`
     (add `http://localhost:*` too if you test locally).
   - API restrictions → restrict to the five APIs listed above.
5. Paste the key into `config.js`:

   ```js
   window.GOOGLE_MAPS_API_KEY = "AIza...your key...";
   ```

## 2. Publish on GitHub Pages

1. Create a new repository on GitHub, e.g. `bali-itinerary-planner`.
2. Upload these files to the repository root:
   `index.html`, `style.css`, `app.js`, `config.js`, `README.md`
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
   Make sure that exact domain is allowed in your API key's HTTP referrer
   restrictions (step 1.4).

## 3. Run locally (optional)

Opening `index.html` directly from disk mostly works, but a tiny local server
is more reliable:

```bash
cd bali-itinerary-planner
python3 -m http.server 8000
# then open http://localhost:8000
```

Remember to allow `http://localhost:8000/*` in the API key restrictions.

## Notes

- Travel times are Google's estimates; with the traffic option on, driving
  times use current traffic conditions, not a forecast for May 2027.
- Your destinations are stored only in your own browser. Use **Export JSON**
  to back them up or share them, and **Import JSON** to load them elsewhere.
- The sample places button loads a few south-Bali stops (airport, Tanjung
  Benoa, Nusa Dua, GWK, Padang Padang, Uluwatu Temple, Jimbaran) as a
  starting point.
