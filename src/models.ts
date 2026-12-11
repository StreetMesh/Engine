// Models: each entity with a model loads every level of detail its asset pins, and shows the coarsest one whose error
// can't be seen from where the camera is (detail-levels.ts). Until the level wanted arrives, the nearest one loaded
// stands in for it, so a building appears as soon as any of its files has.
import type { World } from 'miniplex'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { PinnedFiles } from './assets.ts'
import { chooseLevel } from './detail-levels.ts'
import { EXTENSIONS, isLevelFile, type LevelFile } from './formats.ts'
import { presentModel } from './look.ts'
import { loadPerson } from './person.ts'
import type { Entity } from './world.ts'

const loader = new GLTFLoader()

export async function loadModel(entity: Entity, files: PinnedFiles, onLoaded: () => void): Promise<void> {
    const asset = entity.asset!
    entity.levels = { loaded: new Map(), shown: null }
    const extension = EXTENSIONS[asset.type]
    // Coarsest first, so a building shows as soon as its smallest file arrives.
    const levels = levelFiles(entity).toReversed()
    await Promise.all(
        levels.map(async (file) => {
            const model = await load(entity, await files.bytes(file, extension))
            model.visible = false
            entity.object3d!.add(model)
            entity.levels!.loaded.set(file.level, model)
            onLoaded()
        }),
    )
}

// A person is a VRM, shown as it comes; everything else is a GLB shown as Studio shows its models, with its window glass
// kept to light at night.
async function load(entity: Entity, bytes: ArrayBuffer): Promise<THREE.Object3D> {
    if (entity.asset!.type === 'person') return loadPerson(bytes)
    const { scene } = await loader.parseAsync(bytes, '')
    entity.windowGlass = [...(entity.windowGlass ?? []), ...presentModel(scene)]
    return scene
}

// A model's files as levels: a file pinned without one, such as a person's, is level 0.
function levelFiles(entity: Entity): LevelFile[] {
    return entity
        .asset!.files.map((file, index) => (isLevelFile(file) ? file : { ...file, level: index, geometric_error_m: 0 }))
        .sort((one, other) => one.level - other.level)
}

const where = new THREE.Vector3()
const scale = new THREE.Vector3()

// Shows each model at the level its distance calls for. pixelAngle: what a pixel spans, in radians.
export function showLevels(world: World<Entity>, camera: THREE.Camera, pixelAngle: number): boolean {
    let changed = false
    for (const entity of world.with('levels', 'object3d', 'asset')) {
        const { loaded, shown } = entity.levels
        if (loaded.size === 0) continue
        entity.object3d.getWorldPosition(where)
        entity.object3d.getWorldScale(scale)
        const metersPerPixel = where.distanceTo(camera.position) * pixelAngle
        const errors = levelFiles(entity).map((file) => file.geometric_error_m * Math.max(scale.x, scale.y, scale.z))
        const wanted = chooseLevel(errors, shown ?? errors.length - 1, metersPerPixel)
        const level = nearestLoaded(loaded, wanted)
        if (level === shown) continue
        if (shown !== null) loaded.get(shown)!.visible = false
        loaded.get(level)!.visible = true
        entity.levels.shown = level
        changed = true
    }
    return changed
}

function nearestLoaded(loaded: Map<number, THREE.Object3D>, wanted: number): number {
    return [...loaded.keys()].reduce((best, level) => (Math.abs(level - wanted) < Math.abs(best - wanted) ? level : best))
}
