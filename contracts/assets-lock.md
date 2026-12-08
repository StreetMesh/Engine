# Asset lockfile, version 1

`assets.lock.json`, at the root of an Experience, says which files each asset key in its scenes means. Buildings,
props, people and Sites are all assets, each pinned to one version of what it came from and each file pinned by its
SHA-256, so the same Experience shows the same world wherever it's played. An asset says where it came from without
the Engine ever having to go there.

The schema is [schema/assets-lock.schema.json](schema/assets-lock.schema.json).

```json
{
  "format": "streetmesh-assets-lock",
  "version": 1,
  "assets": {
    "old-town-mall": {
      "type": "site",
      "title": "Old Town Mall — Loudoun & Boscawen",
      "source": { "studio": "https://studio.streetmesh.com", "id": "01m77zab9bfycb3fymszg61s8s", "version": 1 },
      "files": [{ "sha256": "…", "bytes": 2301 }]
    }
  }
}
```

## Where the bytes are

A file's bytes are at **`assets/<sha256>.<extension>`** beside the lockfile, the extension set by the asset's type.
That's the one rule, wherever the Experience is, and it covers every file a Site version pins too:

- **While it's being made**, `assets/` is not in git. Studio keeps the bytes in its own storage, by hash.
- **Published to a venue**, the bytes are copied into the venue's own storage at the same paths. The Engine fetches them
  from the venue, never from Studio, and a venue keeps working after Studio forgets the version or the account closes.
- **Fully exported**, every file is written into `assets/` and committed, so the repository runs with no Studio account
  at all. The lockfile stays as it was, so importing it again reconnects each asset to where it came from.

Whoever copies bytes into place checks them against `sha256` and `bytes`, and refuses a file that doesn't match.

## Assets

`assets` is an object keyed by the asset's key, which scenes use. A key is lowercase letters, digits and hyphens. Studio
makes it from the asset's title (`frederick-county-courthouse`, then `-2` for a second of the same name), and it never
changes when the asset is updated, so scenes don't either.

| Field | Required | What it is |
|---|---|---|
| `type` | yes | What it is (below) |
| `title` | yes | What it's called, for people |
| `files` | yes | Its files (below) |
| `source` | no | Where it came from (below). Absent, it was made by hand and its files are in the repository's `assets/` |
| `attribution` | no | Credit the Engine shows while the asset is in view, as its licence asks |
| `licence` | no | The SPDX identifier of its licence, when it isn't the Experience's own |

### Types

| Type | Extension | Files | What a file holds |
|---|---|---|---|
| `building`, `prop`, `vehicle`, `plant`, `animal` | `glb` | One per level of detail, level 0 first | A GLB as Studio's README describes it under [What a GLB contains](https://github.com/StreetMesh/Studio#what-a-glb-contains) |
| `person` | `vrm` | One | A rigged person, as VRM 1.0 |
| `site` | `json` | One | A [Site version](site.md), which pins its own ground, map, buildings and props |

### Files

| Field | Required | What it is |
|---|---|---|
| `sha256` | yes | The file's SHA-256, 64 lowercase hex digits |
| `bytes` | yes | The file's size |
| `level` | for a GLB | 0 for the model as built, then 1, 2… each coarser |
| `geometric_error_m` | for a GLB | How far the level's outline strays from level 0, in metres: 0 for level 0. The Engine shows a level once that error spans fewer than two pixels, so it can choose a level before fetching anything |
| `triangles` | no | The level's triangle count, for budgets |

### Sources

Every asset from Studio names the Studio, the thing it came from, and the version it's pinned at:

```json
"source": { "studio": "https://studio.streetmesh.com", "id": "01m6fk14ysv257m7ztn4xyn17p", "version": 1 }
```

For a building, prop or person the `id` is its project and the `version` a round. For a Site it's the Site and one of
its saved versions. The source is provenance, never an address the Engine uses. **An update is available** when a
newer version exists: a later preferred round, or a newer saved Site. Taking it rewrites the asset's `source` and
`files`, and is a commit like any other change.
