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
import type { Snowfall } from '../weather/snow-cover.ts'
import { groundMeshes } from './scenery.ts'

const DEGREE = Math.PI / 180
// The planned area reaches this far past every placement, from a square this far round the middle, in whole steps.
const PLANNED_MARGIN_M = 60
const PLANNED_STEP_M = 50
const STARTING_HALF_M = 100

// The area a Site's placements are planned over, in its own metres: x from west to east, z from north to south.
export interface PlanArea {
    west: number
    east: number
    north: number
    south: number
}

// Builds the Site under its entity's object, keeping its ground and its map's blocks on the entity for the visitor to
// stand on and bump into, and its planned area for the rain to fall over, and returns the area its placements cover,
// for the sky to frame. snowfall: the snow lying on its ground.
export async function standSite(entity: Entity, world: World<Entity>, files: PinnedFiles, maxTexture: number, snowfall: Snowfall): Promise<Area> {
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
    if (options.terrain) object3d!.add(...groundMeshes(ground, painted, snowfall))
    world.addComponent(entity, 'ground', ground)
    world.addComponent(entity, 'plan', plannedArea(Object.values(site.placements)))
    if (map) {
        const blocks = buildingBlocks(map, ground, new Set(standing.flatMap(([, placement]) => placement.hides ?? [])))
        object3d!.add(blocks)
        world.addComponent(entity, 'blocks', blocks)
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

// As Studio's Site editor spreads its planned ground over the plots (resources/js/site/site-frame.js), with a
// placement that has no pad, such as a prop, reaching only the margin past its middle.
export function plannedArea(placements: Placement[]): PlanArea {
    const area = { west: -STARTING_HALF_M, east: STARTING_HALF_M, north: -STARTING_HALF_M, south: STARTING_HALF_M }
    for (const { transform, pad } of placements) {
        const [x, , z] = transform.position ?? [0, 0, 0]
        // Half the diagonal covers a pad however it's turned.
        const reach = (pad ? Math.hypot(pad.width, pad.depth) / 2 : 0) + PLANNED_MARGIN_M
        area.west = Math.min(area.west, x - reach)
        area.east = Math.max(area.east, x + reach)
        area.north = Math.min(area.north, z - reach)
        area.south = Math.max(area.south, z + reach)
    }
    return {
        west: Math.floor(area.west / PLANNED_STEP_M) * PLANNED_STEP_M,
        east: Math.ceil(area.east / PLANNED_STEP_M) * PLANNED_STEP_M,
        north: Math.floor(area.north / PLANNED_STEP_M) * PLANNED_STEP_M,
        south: Math.ceil(area.south / PLANNED_STEP_M) * PLANNED_STEP_M,
    }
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
