# A person

The smallest scene with someone in it: a sky, a person at the origin and a place to arrive in front of them. There is no
Site, so there's no ground: a scene is plain 3D space, and the Engine draws only what it holds.

The [lockfile](assets.lock.json) pins one of a Studio's people, a VRM, by hash. Its file isn't in git; copy any Studio
person's VRM to `assets/<sha256>.vrm` and pin it to try your own. Open it on the dev page with `?experience=a-person`.

Until the Engine plays clips, a person stands at rest, arms at their sides.
