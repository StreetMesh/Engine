// The open file formats the Engine reads, as Studio's contracts/ define them: a scene, the asset lockfile, and a Site.
// These types follow version 1 of each; contracts/schema/ holds the JSON Schemas that check them.

export type Vector3Tuple = [number, number, number]

// Where something stands: meters, then degrees in three.js's YXZ order (positive y turns +z towards +x, positive x
// tips the front down), then a uniform or per-axis scale.
export interface Transform {
    position?: Vector3Tuple
    rotation?: Vector3Tuple
    scale?: number | Vector3Tuple
}

export interface ModelComponent {
    asset: string
}

export interface SiteComponent {
    asset: string
    terrain?: boolean
    map?: boolean
    empty_plots?: 'clear' | 'map'
}

export type Weather = 'clear' | 'overcast' | 'fog' | 'rain' | 'snow'

export type EnvironmentComponent = { sky: 'daylight'; hour: number; weather: Weather } | { sky: 'color'; color: string }

export interface SpawnComponent {
    mode: 'walk' | 'fly' | 'airplane'
}

export interface SceneComponents {
    transform?: Transform
    model?: ModelComponent
    site?: SiteComponent
    environment?: EnvironmentComponent
    spawn?: SpawnComponent
    // An Experience's own components, named with a slash, such as chess/board.
    [scripted: `${string}/${string}`]: unknown
}

export interface SceneEntity {
    name?: string
    parent?: string
    components: SceneComponents
}

export interface Scene {
    format: 'streetmesh-scene'
    version: 1
    name?: string
    arrive_at?: string
    entities: Record<string, SceneEntity>
}

export type AssetType = 'building' | 'prop' | 'vehicle' | 'plant' | 'animal' | 'person' | 'site'

export interface PinnedFile {
    sha256: string
    bytes: number
}

export interface LevelFile extends PinnedFile {
    level: number
    geometric_error_m: number
    triangles?: number
}

export interface Asset {
    type: AssetType
    title: string
    files: (PinnedFile | LevelFile)[]
    source?: { studio: string; id: string; version: number }
    attribution?: string
    license?: string
}

export interface AssetsLock {
    format: 'streetmesh-assets-lock'
    version: 1
    assets: Record<string, Asset>
}

export interface Placement {
    name?: string
    asset?: string
    transform: Transform
    pad?: { width: number; depth: number }
    hides?: number[]
}

export interface Site {
    format: 'streetmesh-site'
    version: 1
    name: string
    place?: { name: string; latitude: number; longitude: number; elevation_m: number }
    terrain?: PinnedFile & { size: number; samples: number; attribution?: string }
    map?: PinnedFile & { attribution?: string; license?: string }
    assets: Record<string, Asset>
    placements: Record<string, Placement>
}

// A map file, as Studio's survey writes it: lines along the ground, water outlines and building footprints, every
// point a flat list of x, z in the Site's meters.
export interface SiteMap {
    size: number
    lines: { kind: string; width: number; name: string | null; points: number[] }[]
    water: number[][]
    buildings: { name: string | null; height: number; outline: number[] }[]
}

// The extension each asset type's files take in assets/.
export const EXTENSIONS: Record<AssetType, string> = {
    building: 'glb',
    prop: 'glb',
    vehicle: 'glb',
    plant: 'glb',
    animal: 'glb',
    person: 'vrm',
    site: 'json',
}

export function isLevelFile(file: PinnedFile): file is LevelFile {
    return 'level' in file
}
