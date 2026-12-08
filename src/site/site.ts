// Stands a Site in a scene: its ground, its map, and an entity for everything placed on it, each holding the asset the
// Site file pins for it. The scene's site component says how much of it shows: the ground, the map, and whether empty
// plots clear the map's buildings under them, as Studio's Site editor shows them, or leave the map as it is.
import type { World } from 'miniplex'
import * as THREE from 'three'
import type { PinnedFiles } from '../assets.ts'
import type { Placement, Site, SiteMap } from '../formats.ts'
import type { Area } from '../sky.ts'
import { applyTransform, type Entity } from '../world.ts'
import { Ground, type Pad } from './ground.ts'
import { buildingBlocks, paintMap } from './map.ts'
import { groundMeshes } from './scenery.ts'

const DEGREE = Math.PI / 180

// Builds the Site under its entity's object, keeping its ground on the entity for the visitor to stand on, and returns
// the area its placements cover, for the sky to frame. The map's blocks are scenery, as in Studio's Site editor: nothing
// stands on them, bumps into them or lands on them.
export async function standSite(entity: Entity, world: World<Entity>, files: PinnedFiles, maxTexture: number): Promise<Area> {
    const { asset, object3d } = entity
    const options = { terrain: true, map: true, empty_plots: 'clear', ...entity.site }
    const [siteFile] = asset!.files
    const site = await files.json<Site>(siteFile!)

    // Empty plots keep their pads and hide what's under them only when they're cleared; built ones always do.
    const standing = Object.entries(site.placements).filter(([, placement]) => placement.asset !== undefined || options.empty_plots === 'clear')
    const ground = new Ground(
        site.terrain ? new Float32Array(await files.bytes(site.terrain, 'f32')) : null,
        site.terrain?.size ?? 0,
        site.terrain?.samples ?? 0,
        standing.flatMap(([, placement]) => padOf(placement)),
    )

    const map = options.map && site.map ? await files.json<SiteMap>(site.map) : null
    const painted = map ? { texture: paintMap(map, maxTexture), size: map.size } : null
    if (options.terrain) object3d!.add(...groundMeshes(ground, painted))
    world.addComponent(entity, 'ground', ground)
    if (map) {
        object3d!.add(buildingBlocks(map, ground, new Set(standing.flatMap(([, placement]) => placement.hides ?? []))))
    }

    for (const [id, placement] of Object.entries(site.placements)) {
        if (!placement.asset) continue
        const object = new THREE.Group()
        applyTransform(object, placement.transform)
        object3d!.add(object)
        world.add({ id: `${entity.id}/${id}`, name: placement.name, parent: entity, transform: placement.transform, model: { asset: placement.asset }, asset: site.assets[placement.asset], object3d: object })
    }

    return areaOf(Object.values(site.placements), object3d!)
}

function padOf(placement: Placement): Pad[] {
    if (!placement.pad) return []
    const [x, level, z] = placement.transform.position ?? [0, 0, 0]
    const turn = (placement.transform.rotation?.[1] ?? 0) * DEGREE
    return [{ x, z, level, turn, width: placement.pad.width, depth: placement.pad.depth }]
}

// The middle and span of everything placed, where the Site stands in the scene.
function areaOf(placements: Placement[], site: THREE.Object3D): Area {
    const box = new THREE.Box3()
    for (const placement of placements) box.expandByPoint(new THREE.Vector3(...(placement.transform.position ?? [0, 0, 0])))
    if (box.isEmpty()) box.expandByPoint(new THREE.Vector3())
    site.updateMatrixWorld(true)
    box.applyMatrix4(site.matrixWorld)
    const size = box.getSize(new THREE.Vector3())
    return { middle: box.getCenter(new THREE.Vector3()), span: Math.max(size.x, size.z, 50) }
}
