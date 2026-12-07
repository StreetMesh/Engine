# StreetMesh Engine

Plays StreetMesh Experiences in a browser or a headset, on plain three.js (r185). It reads the open file formats in
Studio's `contracts/`: a scene of entities and components, the asset lockfile that pins every asset by version and
hash, and Sites, the real places Studio lays out.

The Engine never needs Studio to run: an Experience's files sit beside it at `assets/<sha256>.<extension>`, and the
Engine refuses any whose bytes don't hash to the name they were pinned by.

## What it does so far

- Opens a scene and its lockfile, and stands every entity where its transform says, parents first.
- **Sites:** the measured ground with every plot's pad cut into it, the map painted on it, the map's buildings as
  blocks with those under plots cleared, and every placed model. The scene's `site` component turns the ground and map
  on or off, and chooses whether empty plots clear the map.
- **Models:** every level of detail a model pins, coarsest first, switching by geometric error as Studio does.
- **Sky:** daylight at an hour in a kind of weather, with Studio's light and fog, or a flat colour.
- **Rain and snow** (`src/weather/`): Studio's, falling round the eye and landing on every model's roofs or the
  ground, never inside. Snow builds up on the models' open, flat faces and on the ground while it falls and melts with
  the daylight after; rain wets the ground. `engine.snowfall.hold(amount)` keeps an amount of snow lying, from 0 to 1,
  such as for a scene that opens already snowy, and `release()` hands it back to the weather.
- **Arriving:** the visitor starts at the scene's `arrive_at` spawn, facing its front: walking, at eye height on the
  first surface below it, or flying or in airplane mode at its height. With no spawn, they arrive flying at the origin.
- **Walking and flying:** Studio's controls and tuning (`src/visitor/`). W A S D move, Q and E go down and up, Shift
  runs, Space jumps, a click takes the mouse to aim with and Esc lets it go; the wheel zooms, a finger looks round, two
  pinch, and a thumb stick moves on a touch screen. Airplane mode looks straight down, as on a map. The visitor's Body
  stands on the Site's ground and is stopped by every model and the map's blocks; it knows nothing of keys or
  pointers, so a headset can move it later. `engine.visitor` switches between walking, flying and airplane mode.

It renders as Studio did on three.js r147, so the two match: colours as written and light in r147's units. Retuning
for physically based light is a later, deliberate step.

Not yet: headsets, lit windows, scripts.

## Running it

```sh
npm install
node scripts/collect-assets.mjs <Studio's storage/app/public/assets> examples/old-town-mall
npm run dev       # opens /dev/, the Old Town Mall
npm test
npm run check     # types
```

The dev page takes `?experience=` (a folder under `examples/`), `?scene=`, and `?from=x,y,z&at=x,y,z` to fly the
camera somewhere, looking at a point, for a screenshot; `?hour=12&weather=snow` shows another time and weather, and
`?snow=0.6` holds that much snow lying. Its buttons, or F and O as in Studio, switch between walking,
flying and airplane mode.

The ground's heights follow Studio's Site editor exactly: `tests/ground.test.ts` pins the Engine to the same numbers as
Studio's `terrain.js` and its `SiteGroundTest`.
