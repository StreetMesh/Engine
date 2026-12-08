# Scene, version 1

A scene is one space in an Experience: a town square, a room, a stretch of open space. It's data: entities, each with a
set of components, laid out in plain 3D space with no ground, place or sky built in. Studio's editor writes it, agents
may edit it, and the StreetMesh Engine loads it. Behaviour is code and lives elsewhere (`scripts/`, `rooms/`); a scene
never holds code, and placement is never generated as code, so the editor and agents edit the same file.

Whatever a scene shows comes from the Experience's assets, each pinned in its [asset lockfile](assets-lock.md): a
building, a prop, a person, or a [Site](site.md), which brings real ground and a map of the streets around it.

The schema is [schema/scene.schema.json](schema/scene.schema.json). [examples/old-town-mall](../examples/old-town-mall)
is a worked example.

## The file

One JSON object, UTF-8, in `scenes/<name>.json`:

```json
{
  "format": "streetmesh-scene",
  "version": 1,
  "name": "Old Town Mall",
  "arrive_at": "mall",
  "entities": {
    "winchester": { "components": { "site": { "asset": "old-town-mall", "terrain": true, "map": true } } },
    "sky": { "components": { "environment": { "sky": "daylight", "hour": 16 } } },
    "mall": { "components": { "transform": { "position": [11.4, 0.1, -36], "rotation": [0, 90, 0] }, "spawn": { "mode": "walk" } } }
  }
}
```

| Field | Required | What it is |
|---|---|---|
| `format` | yes | Always `streetmesh-scene` |
| `version` | yes | `1`. A reader refuses a version it doesn't know rather than guess |
| `name` | yes | What the scene is called, for people |
| `arrive_at` | no | The id of the entity with a `spawn` that visitors arrive at when nothing else says where. Absent, they arrive at the origin, flying |
| `entities` | yes | Every entity, by id |

## Space

Metres, **+y up**, right-handed, as in glTF. An asset's front faces **+z**, so an unturned building faces +z.

A rotation is three angles in degrees, `[x, y, z]`, applied as three.js's `YXZ` Euler order: the turn about the
vertical first, then the tilt about the entity's own x (positive tips its front down), then the lean about its own z.
A positive y turns the front from +z towards +x, so `[0, 90, 0]` faces +x. Three readable angles suit
people and agents editing a file better than a quaternion, and turning about the vertical first matches how things are
placed: facing a way, then tipped.

## Entities

`entities` is an object keyed by id. An id is lowercase letters, digits and hyphens (`courthouse`, `bench-3`), unique
in the scene, and stays the entity's for life: scripts, rooms and other entities refer to it. Keying by id puts every
entity in one place in the file, so two people's edits to different entities merge cleanly in git.

| Field | Required | What it is |
|---|---|---|
| `name` | no | A label for people, shown in the editor. Ids are for code |
| `parent` | no | Another entity's id. The entity's transform is then relative to that entity's, and moves with it. No cycles |
| `components` | yes | The entity's components, by name. An entity with none is allowed: a group, or a name for a script to find |

The order of entities in the file means nothing. Writers keep it stable (Studio writes them in the order they were
made) so diffs stay small.

## Components

A component is a named bundle of data. Version 1 defines the ones below. A name with a slash (`chess/board`) belongs
to an Experience's own scripts: the Engine keeps it on the entity for them and otherwise ignores it. Any other name
the Engine doesn't know is an error, so a typo is caught rather than silently dropped.

### `transform`

Where an entity is, relative to its parent or to the scene's origin. An entity with none sits at its parent's origin.

| Field | Default | What it is |
|---|---|---|
| `position` | `[0, 0, 0]` | `[x, y, z]` in metres |
| `rotation` | `[0, 0, 0]` | `[x, y, z]` in degrees, as above |
| `scale` | `1` | One factor for every axis, or `[x, y, z]`. Assets are made at real size, so anything but 1 is a choice to show one bigger or smaller |

### `model`

Shows a building, prop, vehicle, plant, animal or person from the lockfile. `asset` is its key. The asset's own file
says the rest: a building's levels of detail, which the Engine switches between by `geometric_error_m`, and its window
cells, which it lights at night; a person's skeleton and face.

```json
"model": { "asset": "frederick-county-courthouse" }
```

### `site`

Places a [Site](site.md): its ground, the map of what stands around it, and everything placed on it, at the real
heights its ground gives them. The Site's middle sits at the entity's origin, its north towards −z, unless the
entity's transform turns it. Like any other entity it can be moved, turned and scaled.

| Field | Default | What it is |
|---|---|---|
| `asset` | required | A key in the lockfile naming a `site` |
| `terrain` | `true` | Show the Site's ground. Off, its buildings keep their heights; there's just no ground under them |
| `map` | `true` | Show the streets, water and buildings around it, from the map |
| `empty_plots` | `clear` | What the Site's empty plots, those set aside for buildings not modelled yet, show. `clear`: level ground, the map's buildings there taken away, as Studio's Site editor shows them. `map`: the map's buildings stand there and the ground is left as it was |

### `environment`

The sky and the light the scene opens in. At most one entity has it. A scene with none is lit as `daylight` at noon.

| Field | Default | What it is |
|---|---|---|
| `sky` | `daylight` | `daylight`: the Engine's sun and sky. `color`: a plain background and even light, for a room or open space |
| `hour` | `12` | With `daylight`: the time of day, 0 to 24. The sun rises at 6 and sets at 18 |
| `weather` | `clear` | With `daylight`: `clear`, `overcast`, `fog`, `rain` or `snow` |
| `color` | `#000000` | With `color`: the background, as `#rrggbb` |

### `spawn`

Where a visitor appears, facing the entity's front: +z, turned by its rotation. The rotation's x tilts their view up
or down.

| Field | Default | What it is |
|---|---|---|
| `mode` | `walk` | `walk`: they stand on the first surface below the spawn, at eye height. `fly` or `airplane`: they hold its height |

A scene may have many spawns, one per door or team. `arrive_at` names the one used when nothing else says.

## Validity

A reader refuses a scene when:

- `format` or `version` isn't one it knows, or the file doesn't match the schema;
- an entity's `parent` isn't an entity, or parents run in a cycle;
- `arrive_at` isn't an entity with a `spawn`;
- more than one entity has an `environment`;
- a `model` or `site` names an asset the lockfile doesn't have, or one of the wrong type.

## Later versions

Scripts attach to entities through slash-named components first (`my-experience/door`). Version 2 is expected to add
the components the Engine runs itself: lights, colliders and triggers, sounds, and people who move.
Hub rules stay in rooms, never in the scene.
