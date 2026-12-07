// The Engine's entities: a scene's entities as its file gives them, plus what the Engine keeps on them while it runs.
// Every system reads and writes these through one miniplex world, so scripts and, later, the network see the same data.
import { World } from 'miniplex'
import * as THREE from 'three'
import type { Asset, EnvironmentComponent, ModelComponent, SiteComponent, SpawnComponent, Transform } from './formats.ts'
import type { Ground } from './site/ground.ts'
import type { PlanArea } from './site/site.ts'

export interface Entity {
    id: string
    name?: string
    parent?: Entity
    transform?: Transform
    model?: ModelComponent
    site?: SiteComponent
    environment?: EnvironmentComponent
    spawn?: SpawnComponent

    // What the Engine adds as it runs.
    object3d?: THREE.Object3D
    // The asset a model or site names, from the lockfile, or from its Site's own assets for what stands on a Site.
    asset?: Asset
    // The levels of detail loaded so far, by level, and the one shown.
    levels?: { loaded: Map<number, THREE.Object3D>; shown: number | null }
    // A Site's ground, in its own frame, and its map's buildings as blocks, when the map shows.
    ground?: Ground
    blocks?: THREE.Mesh
    // The area a Site's placements are planned over, in its own frame, which the rain finds roofs across.
    plan?: PlanArea
    // A model's window glass, which glows as the sky darkens.
    windowGlass?: THREE.MeshStandardMaterial[]
}

export function createWorld(): World<Entity> {
    return new World<Entity>()
}

const DEGREE = Math.PI / 180

// Places an object as a transform says: metres, degrees in YXZ order, and a scale.
export function applyTransform(object: THREE.Object3D, transform: Transform = {}): void {
    const [x, y, z] = transform.position ?? [0, 0, 0]
    const [pitch, turn, lean] = transform.rotation ?? [0, 0, 0]
    object.position.set(x, y, z)
    object.rotation.set(pitch * DEGREE, turn * DEGREE, lean * DEGREE, 'YXZ')
    const scale = transform.scale ?? 1
    if (typeof scale === 'number') object.scale.setScalar(scale)
    else object.scale.set(...scale)
}
