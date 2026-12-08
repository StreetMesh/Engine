# Site, version 1

A Site is an environment anchored to a real place: the ground measured there, a map of the streets, water and
buildings around it, and the buildings and props someone has placed on it. Studio's Site editor builds it. An
Experience uses it the way it uses a building or a person: as a versioned [asset](assets-lock.md), placed in a
[scene](scene.md) by an entity with a `site` component, which also says whether its ground and map show.

A Site version is one JSON file, its type `site` in the lockfile. Its ground and map are files of their own, and its
buildings and props are assets of their own, each pinned in the Site file by hash. Pinning a Site version pins
everything on it.

The schema is [schema/site.schema.json](schema/site.schema.json).

```json
{
  "format": "streetmesh-site",
  "version": 1,
  "name": "Old Town Mall — Loudoun & Boscawen",
  "place": { "name": "Loudoun St & Boscawen St, Winchester, Virginia", "latitude": 39.18406, "longitude": -78.16565, "elevation_m": 214.3 },
  "terrain": { "sha256": "9deabd23…", "bytes": 1444804, "size": 3000, "samples": 601 },
  "map": { "sha256": "f83ca485…", "bytes": 1013694, "attribution": "Map data © OpenStreetMap contributors", "licence": "ODbL-1.0" },
  "assets": { "frederick-county-courthouse": { "type": "building", … } },
  "placements": {
    "frederick-county-courthouse": { "asset": "frederick-county-courthouse", "transform": { "position": [67.5, 1.268, -36], "rotation": [0, -106.3, 0], "scale": 1.2234 }, "pad": { "width": 17.5, "depth": 30.5 }, "hides": [2749] },
    "135-n-loudoun-st": { "transform": { "position": [10.71, 1.38, -157.81], "rotation": [0, 73.7, 0] }, "pad": { "width": 8.75, "depth": 56.75 }, "hides": [2419] }
  }
}
```

## Space

A scene's axes (+y up, an asset's front +z), with the Site's own meaning: its middle is the place, at its height,
**+x is east and −z is north**. A building whose front faces a compass bearing `b` is turned `180 − b` degrees about
the vertical.

Every height is already worked out: a building's position is where it stands, on its pad on the ground. That's why a
Site's buildings stay where they belong when its ground is hidden, and why the Engine never has to know how Studio
levels a plot.

## Fields

| Field | Required | What it is |
|---|---|---|
| `format` | yes | Always `streetmesh-site` |
| `version` | yes | `1`: the format's version, not the Site's. The Site's own version is in the lockfile's `source` |
| `name` | yes | What the Site is called |
| `place` | no | Where its middle is: `latitude` and `longitude` in degrees (WGS 84), `elevation_m` above sea level, and a `name`. Absent, the Site is nowhere in particular: flat ground, with no `terrain` or `map` |
| `terrain` | no | Its ground (below). Absent, the Site is flat at height 0 |
| `map` | no | What stands around it, from the map (below) |
| `assets` | yes | The buildings and props on it, keyed and pinned exactly as an Experience's lockfile pins its assets |
| `placements` | yes | What stands where, by id (below) |

### Terrain

A square of heights centred on the Site's middle.

| Field | What it is |
|---|---|
| `sha256`, `bytes` | The file holding them: `samples × samples` little-endian 32-bit floats, row by row from the north-west corner, west to east in a row and north to south row by row, each in metres above the Site's middle |
| `size` | Metres from one side of the square to the other |
| `samples` | Heights to a side |
| `attribution` | Credit the elevation data asks for, naming the sources actually used. Terrain Tiles names each tile's sources in its `x-amz-meta-x-imagery-sources` header, and Tilezen's [attribution list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) gives each source's line: in the United States, `3DEP data courtesy of the U.S. Geological Survey` |

Over its last 400 m the ground eases to the average height of its edge, and beyond the square it stays at that height
to the horizon. Each placement's pad is cut into it.

### Map

The streets, paths, railways, water and buildings around the Site, drawn as simple lines and blocks.

| Field | What it is |
|---|---|
| `sha256`, `bytes` | The file holding them: JSON, in the Site's metres, as Studio's survey writes it |
| `attribution`, `licence` | What the map data's licence asks for, and its SPDX identifier |

The map is one way to show the Site's surroundings. Studio's Site editor may later dress them with textures instead;
that's the Site's business, and a scene still only turns its map on or off.

### Placements

`placements` is keyed by id, as a scene's entities are.

| Field | Required | What it is |
|---|---|---|
| `name` | no | A label for people: a plot's name, such as an address |
| `asset` | no | A key in this Site's `assets`. Absent, it's an empty plot: ground set aside for a building not modelled yet |
| `transform` | yes | Where it stands, as a scene's `transform` |
| `pad` | no | Ground set aside for it: a level rectangle `width` across its front and `depth` front to back, centred on it, turned with it, and cut into the terrain at the placement's height, sloping back to the ground around it over 12 m |
| `hides` | no | The map's buildings it stands in for, by their place in the map's list |

An empty plot has a pad and hides the map's buildings under it, as Studio's Site editor shows it. Whoever places the
Site in a scene chooses whether empty plots stay that way or give the ground back to the map (the scene's
[`site`](scene.md#site) component, `empty_plots`).

## From Studio's Site editor

A Site version is a snapshot of a Site as its editor shows it. Studio saves one when its owner asks, and once a day
when the Site has changed since its last version. Plots keep the sizes their owner drew and models the scale their owner
set:

| Site editor | Site version |
|---|---|
| Where the Site is, and its ground | `place` and `terrain` |
| The streets and buildings from the map | `map` |
| A plot with a project on it | A placement with an `asset` and a `pad`: the plot's middle at the level Studio cuts its pad, its width and depth, its heading as a turn, the scale the plot shows the model at, and the map buildings it overlaps |
| A plot with nothing on it | The same, with no `asset` |
| A placed prop | A placement with no pad: its position, lift added to the ground there, and its turn |
| Each project's preferred round | An entry in `assets` pinned to that round |
