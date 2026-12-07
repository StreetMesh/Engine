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
- **Arriving:** the camera starts at the scene's `arrive_at` spawn, at eye height when walking.

It renders as Studio did on three.js r147, so the two match: colours as written and light in r147's units. Retuning
for physically based light is a later, deliberate step.

Not yet: walking and flying (the dev page orbits for now), headsets, lit windows, rain and snow, scripts.

## Running it

```sh
npm install
node scripts/collect-assets.mjs <Studio's storage/app/public/assets> examples/old-town-mall
npm run dev       # opens /dev/, the Old Town Mall
npm test
npm run check     # types
```

The dev page takes `?experience=` (a folder under `examples/`), `?scene=`, and `?from=x,y,z&at=x,y,z` to put the
camera somewhere for a screenshot.

The ground's heights follow Studio's Site editor exactly: `tests/ground.test.ts` pins the Engine to the same numbers as
Studio's `terrain.js` and its `SiteGroundTest`.
