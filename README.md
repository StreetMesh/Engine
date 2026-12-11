# StreetMesh Engine

Plays StreetMesh Experiences in a browser or a headset, on plain three.js (r185). It reads the open file formats in
[`contracts/`](contracts/README.md): a scene of entities and components, the asset lockfile that pins every asset by
version and hash, and Sites, the real places Studio lays out. Studio writes files that follow them;
`tests/contracts.test.ts` checks the worked example, [`examples/old-town-mall`](examples/old-town-mall), against them.

The Engine never needs Studio to run: an Experience's files sit beside it at `assets/<sha256>.<extension>`, and the
Engine refuses any whose bytes don't hash to the name they were pinned by.

## What it does so far

- Opens a scene and its lockfile, and stands every entity where its transform says, parents first.
- **Sites:** the measured ground with every plot's pad cut into it, the map painted on it, the map's buildings as
  blocks with those under plots cleared, and every placed model. The scene's `site` component turns the ground and map
  on or off, and chooses whether empty plots clear the map.
- **Models:** every level of detail a model pins, coarsest first, switching by geometric error as Studio does.
- **People:** a VRM stands in the scene as any model does, at rest with arms at their sides until the Engine plays
  clips. [`examples/a-person`](examples/a-person) is the smallest scene with one.
- **Sky:** daylight at an hour in a kind of weather, with Studio's light and fog, or a flat color.
- **Rain and snow** (`src/weather/`): Studio's, falling round the eye and landing on every model's roofs or the
  ground, never inside. Snow builds up on the models' open, flat faces and on the ground while it falls and melts with
  the daylight after; rain wets the ground. `engine.snowfall.hold(amount)` keeps an amount of snow lying, from 0 to 1,
  such as for a scene that opens already snowy, and `release()` hands it back to the weather.
- **Arriving:** the visitor starts at the scene's `arrive_at` spawn, facing its front: walking, at eye height on the
  first surface below it, or flying or in airplane mode at its height. With no spawn, they arrive flying at the origin.
- **Walking and flying:** Studio's controls and tuning (`src/visitor/`). W A S D move, Q and E go down and up, Shift
  runs, Space jumps, a click takes the mouse to aim with and Esc lets it go; the wheel zooms, a finger looks round, two
  pinch, and a thumb stick moves on a touch screen. Airplane mode looks straight down, as on a map. The visitor's Body
  stands on the Site's ground and is stopped by every placed model (the map's blocks are scenery, as in Studio); it knows nothing of keys or
  pointers, so a headset can move it too. `engine.visitor` switches between walking, flying and airplane mode.
- **Headsets:** Studio's headset layer (`src/headset/`). `engine.enterHeadset()`, called from a tap or a click, stands
  the visitor in the scene life size where they were, walking on the ground at their own height or flying at the
  height they were at; `engine.leaveHeadset()` brings them back, and `engine.headsetAvailable()` says whether there's a
  headset to use. With controllers, push a stick forward to aim the arc and let go to land there, flick it left or
  right to turn 45° and back to step back. With hands, curl the hand and tap the thumb on the index finger to bring up
  the arc and again to go, and swipe the thumb along it to turn or step. Turns and teleports go about the head, and
  steps and landings use the visitor's own ground and models. Looking at the back of a wrist as at a watch tells the
  Experience, through `visitor.onWristLook`; the Engine opens nothing.
- **Switching abilities:** `engine.visitor.allow({ ... })` switches each way of getting about and each ability on or
  off as the Experience runs, and `visitor.allowed` says which are on. On screen: `walk`, `fly`, `airplane`, `move`,
  `look`, `jump`, `run`, `zoom`, `pull` and `changeSpeed`. In a headset: `teleport`, `snapTurn`, `step`,
  `moveWithHands` and `wristLook`. Switching one off stops whatever it was doing at once.

It renders as Studio did on three.js r147, so the two match: colors as written and light in r147's units. Retuning
for physically based light is a later, deliberate step.

Not yet: scripts.

The headset's controller and hand models are the Engine's own copy (`assets/webxr-input-profiles`, MIT), the ones a
Quest uses, so a venue never fetches anything from another site while people are in it. `tests/own-files.test.ts`
fails if the Engine's code ever addresses another site.

## Using it

```sh
npm install @streetmesh/engine three@0.185
```

```ts
import { Engine } from '@streetmesh/engine'

const engine = new Engine(canvas)
await engine.open('/my-experience/', 'scenes/plaza.json')
engine.start()
```

three.js is a peer dependency, so a page that uses three.js itself shares one copy with the Engine. The package is the
compiled `src/` with its types, the controller and hand models in `assets/`, and the file formats in `contracts/`.
When a bundler moves the Engine's code, serve `assets/webxr-input-profiles/profiles` yourself and point
`engine.visitor.headset.inputProfiles` at it.

## Running it

```sh
npm install
node scripts/collect-assets.mjs <Studio's storage/app/public/assets> examples/old-town-mall
npm run dev       # opens /dev/, the Old Town Mall, at http://localhost:5199/dev/
npm run quest     # with a Quest plugged in by USB: opens the dev page on it, entering the headset at a tap
npm run quest -- hour=20 weather=snow snow=0.6   # the same, with any of the dev page's options
npm test
npm run check     # types
npm run package   # compiles src/ into dist/, as publishing does
```

The dev page takes `?experience=` (a folder under `examples/`), `?scene=`, and `?from=x,y,z&at=x,y,z` to fly the
camera somewhere, looking at a point, for a screenshot; `?hour=12&weather=snow` shows another time and weather, and
`?snow=0.6` holds that much snow lying; `?off=teleport,zoom` switches abilities off, and `?vr` enters a headset at a
tap or a click. F and O, as in Studio, switch between walking, flying and airplane mode; the page shows no buttons or
hints, which are an Experience's to add.

A Quest pauses a page while the headset isn't worn, so nothing draws until it's put on.

The ground's heights follow Studio's Site editor exactly: `tests/ground.test.ts` pins the Engine to the same numbers as
Studio's `terrain.js` and its `SiteGroundTest`.

## License

MIT; see [LICENSE](LICENSE). The controller and hand models in `assets/webxr-input-profiles` carry their own MIT license,
beside them.
