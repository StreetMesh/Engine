# StreetMesh contracts

The file formats that Studio, the StreetMesh Engine and StreetMesh Server use to talk to each other. They are meant to be
open: anyone can write a scene by hand or build assets in their own tools, and a venue can play them without Studio.
They live with the Engine, which reads them; Studio writes files that follow them.

| Contract | Spec | Schema | Status |
|---|---|---|---|
| Scene: one space in an Experience, as entities and their components | [scene.md](scene.md) | [scene.schema.json](schema/scene.schema.json) | Draft, version 1 |
| Asset lockfile: every asset an Experience uses, pinned to a version and by hash | [assets-lock.md](assets-lock.md) | [assets-lock.schema.json](schema/assets-lock.schema.json) | Draft, version 1 |
| Site: an environment anchored to a real place, one kind of asset | [site.md](site.md) | [site.schema.json](schema/site.schema.json) | Draft, version 1 |
| Model: what a building's GLB contains | Studio's README: [What a GLB contains](https://github.com/StreetMesh/Studio#what-a-glb-contains) and [levels of detail](https://github.com/StreetMesh/Studio#what-the-levels-of-detail-contain) | None yet | Described, not versioned |

[examples/old-town-mall](../examples/old-town-mall) is a worked example, which the Engine's dev page opens: a scene that places the Old Town Mall Site in
Winchester, Virginia.

## How they fit together

An Experience's repository holds its scenes and its lockfile in git. A scene places assets by key; the lockfile says
which version of what each key is, and pins its files by SHA-256. A building, a prop, a person and a Site are all
assets alike. A Site's own file pins its ground, its map and what stands on it.

The bytes don't go in git. Every file, a Site's included, sits at `assets/<sha256>.<extension>` beside the lockfile,
wherever the Experience is: in Studio's storage while it's being made, on the venue once it's published, or in the
repository itself after a full export.

```
my-experience/
  scenes/plaza.json      # entities and components
  assets.lock.json       # asset key -> type, version, files by hash
  assets/                # <sha256>.glb, .vrm, .json, .f32: not in git, unless fully exported
```

A scene refers to assets only by key, never by address. That's what lets the Engine play a scene without ever
fetching from Studio.
