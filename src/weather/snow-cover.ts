// Snow that builds up while it falls and melts once it stops, on the buildings and on the ground around them.
//
// One amount, 0 to 1, drives both. Coverage leads depth: the snow arrives as a dusting in patches, covers everything by
// about a quarter of the way, and only then thickens. The patches come from noise in world space, so they run smoothly
// across triangles instead of showing their shapes. Ported from Studio's resources/js/snow-cover.js, with its tuning.
import '../legacy-look.ts'
import * as THREE from 'three'
import type { Weather } from '../formats.ts'
import { heightAbove, type WorldTriangle } from '../visitor/triangles.ts'

export const SNOW_COLOUR = new THREE.Color(0xf5f8ff)

// Per second: the amount reaches 1 in about 50 seconds of snowfall.
const FALL_RATE = 0.02
// Per second at midday once the snow stops, by weather. The sun does the melting, so the rate follows its height
// through the day and nothing melts at night.
const MELT_RATE: Partial<Record<Weather, number>> = { clear: 0.01, rain: 0.014, overcast: 0.005, fog: 0.004 }
// Snow deeper than it takes to cover everything settles this many times faster, so bare patches open within seconds
// of the snow stopping instead of waiting for the full depth to go.
const SETTLING_SPEEDUP = 20
const WETTING_RATE = 0.1
const DRYING_RATE = { shade: 0.01, sun: 0.03 }
// Coverage is complete at about a quarter of the amount, and runs a little past 1 so the noise's highest values are
// covered too.
const COVER_PER_AMOUNT = 4.2
const FULLEST_COVER = 1.08
const DEEPEST_M = 0.16
// Less than this is too little to draw, so nothing is made for it.
const LYING = 0.002
// Snow is made for one model at a time, this long apart, so the work never piles into one frame. It settles slowly
// enough that the wait doesn't show.
const MAKING_SPACING_MS = 100

// Faces flatter than this can hold snow (about 70° from level); steeper ones shed it.
const HOLDS_SNOW = 0.34
// Ledges narrower than this, like the stone chips in a wall, hold no snow worth drawing.
const NARROWEST_LEDGE_M = 0.06
// The snow sits this far above the face it lies on, so the two never fight over the same depth.
const LIFT_M = 0.008
// A point counts as sheltered when another face is more than this far above it. Snow buries what stands lower, like
// the seams on a metal roof, rather than being kept off by it; and a face never shelters itself or its neighbour in
// the same plane.
const SHELTER_TOLERANCE_M = 0.12
const SHELTER_CELL_M = 0.3
// A roof is decided piece by piece, not triangle by triangle: a box standing on a big roof would otherwise leave the
// whole triangle under its middle bare, open sky and all. A piece this small whose corners and centre agree is kept or
// dropped whole; one that straddles a shelter's edge is split until it's the smallest worth drawing.
const SETTLED_PIECE_M = 4
const SMALLEST_PIECE_M = 0.5
// Corners are sampled this far in, so one lying exactly on a shelter's outline isn't taken as under it.
const SAMPLE_INSET_M = 0.02

const NOISE = /* glsl */ `
    varying vec3 vSnowWorld;
    uniform float uCover;
    float snowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float snowValueNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x), mix(snowHash(i + vec2(0, 1)), snowHash(i + vec2(1, 1)), f.x), f.y);
    }
    float snowPatches(vec2 p) {
        return snowValueNoise(p * 0.9) * 0.55 + snowValueNoise(p * 3.1) * 0.3 + snowValueNoise(p * 9.0) * 0.15;
    }
`

type Corners = WorldTriangle['corners']

interface SnowUniforms {
    [name: string]: THREE.IUniform
    uCover: THREE.IUniform<number>
    uDepth: THREE.IUniform<number>
    uWet: THREE.IUniform<number>
    uSnowColour: THREE.IUniform<THREE.Color>
}

// A piece of a face open to the sky that holds snow, and how flat that face is.
interface SnowTop {
    corners: Corners
    slope: number
}

// How much snow there is, and how wet the ground is, over time. Its uniforms are shared by the models' snow and the
// ground, so one step moves both.
export class Snowfall {
    amount = 0
    held = false
    wet = 0
    readonly uniforms: SnowUniforms = {
        uCover: { value: 0 },
        uDepth: { value: 0 },
        uWet: { value: 0 },
        uSnowColour: { value: SNOW_COLOUR },
    }

    get cover(): number {
        return Math.min(FULLEST_COVER, this.amount * COVER_PER_AMOUNT)
    }

    // Keeps this amount of snow, whatever the weather and the sun, until released.
    hold(amount: number): void {
        this.amount = THREE.MathUtils.clamp(amount, 0, 1)
        this.held = true
    }

    release(): void {
        this.held = false
    }

    // daylight: how high the sun stands, 0 from sunset to sunrise and 1 at midday.
    step(seconds: number, weather: Weather, daylight: number): void {
        if (!this.held) this.settle(seconds, weather, daylight)
        if (weather === 'rain') {
            this.wet = Math.min(1, this.wet + seconds * WETTING_RATE)
        } else {
            const sunshine = weather === 'clear' ? daylight : 0
            this.wet = Math.max(0, this.wet - seconds * THREE.MathUtils.lerp(DRYING_RATE.shade, DRYING_RATE.sun, sunshine))
        }

        this.uniforms.uCover.value = this.cover
        this.uniforms.uDepth.value = this.amount * DEEPEST_M
        // Snow lying on wet ground hides the wet.
        this.uniforms.uWet.value = this.wet * (1 - THREE.MathUtils.smoothstep(this.amount, 0.05, 0.3))
    }

    private settle(seconds: number, weather: Weather, daylight: number): void {
        if (weather === 'snow') {
            this.amount = Math.min(1, this.amount + seconds * FALL_RATE)
        } else {
            this.amount = Math.max(0, this.amount - seconds * this.meltRate(weather, daylight))
        }
    }

    private meltRate(weather: Weather, daylight: number): number {
        const rate = (MELT_RATE[weather] ?? 0) * daylight
        return this.amount * COVER_PER_AMOUNT > 1 ? rate * SETTLING_SPEEDUP : rate
    }
}

let lastMade = -Infinity

function mayMakeSnowNow(): boolean {
    return performance.now() - lastMade >= MAKING_SPACING_MS
}

// Patches of snow and wet darkening on the ground's material.
export function snowOnGround<Material extends THREE.MeshStandardMaterial>(material: Material, snowfall: Snowfall): Material {
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, snowfall.uniforms)
        shader.vertexShader = 'varying vec3 vSnowWorld;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n    vSnowWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        shader.fragmentShader =
            NOISE +
            'uniform float uWet;\nuniform vec3 uSnowColour;\n' +
            shader.fragmentShader
                .replace(
                    '#include <color_fragment>',
                    /* glsl */ `#include <color_fragment>
    float snowNoise = snowPatches(vSnowWorld.xz * 0.35);
    float snowLying = smoothstep(snowNoise - 0.06, snowNoise + 0.06, uCover * 1.15);
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.38 * uWet), uSnowColour, snowLying);`,
                )
                .replace(
                    '#include <roughnessmap_fragment>',
                    `#include <roughnessmap_fragment>
    roughnessFactor = mix(roughnessFactor * mix(1.0, 0.4, uWet), 0.85, snowLying);`,
                )
    }
    material.customProgramCacheKey = () => 'snow-on-ground'
    return material
}

// The snow lying on a model: a thin, open-bottomed prism on every face that is flat enough and open to the sky. The
// prisms start flat; the vertex shader raises their tops straight up as the snow deepens, less on steep roofs, so the
// tops stay level and neighbouring rows never part.
//
// It's made only once snow lies on the model while it shows. Finding which faces are open to the sky takes up to a
// second for a big model, and nothing draws meanwhile, so a model that never sees snow never pays for it, and no two
// models make theirs close enough together to stop the same frame.
export class SnowCover {
    // Stands in the model until the snow is made, so it can be placed and hidden from the start.
    readonly object = new THREE.Group()
    private mesh: THREE.Mesh | null = null
    private material: THREE.MeshStandardMaterial | null = null

    // triangles: gives the model's, from worldTriangles, when the snow is first needed.
    constructor(
        private readonly triangles: () => readonly WorldTriangle[],
        private readonly snowfall: Snowfall,
    ) {
        this.object.visible = false
    }

    // shown: whether the model is on screen, so its snow is wanted.
    update(shown = true): void {
        const lying = this.snowfall.amount > LYING
        if (lying && shown && !this.mesh && mayMakeSnowNow()) this.make()
        this.object.visible = lying && shown && this.mesh !== null
    }

    dispose(): void {
        this.object.parent?.remove(this.object)
        this.mesh?.geometry.dispose()
        this.material?.dispose()
    }

    private make(): void {
        const material = new THREE.MeshStandardMaterial({ color: SNOW_COLOUR, roughness: 0.9, flatShading: true, side: THREE.DoubleSide })
        const snowfall = this.snowfall
        material.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, snowfall.uniforms)
            shader.vertexShader =
                'attribute float aLift;\nattribute float aSlope;\nuniform float uDepth;\nvarying vec3 vSnowWorld;\n' +
                shader.vertexShader.replace(
                    '#include <begin_vertex>',
                    `#include <begin_vertex>
    transformed.y += ${LIFT_M} + aLift * uDepth * (0.3 + 0.7 * aSlope);
    vSnowWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
                )
            shader.fragmentShader =
                NOISE +
                shader.fragmentShader.replace(
                    '#include <clipping_planes_fragment>',
                    '#include <clipping_planes_fragment>\n    if (snowPatches(vSnowWorld.xz * 1.6 + vSnowWorld.y * 0.37) > uCover) discard;',
                )
        }
        material.customProgramCacheKey = () => 'snow-cover'
        this.material = material

        this.mesh = new THREE.Mesh(snowLayer(this.triangles()), material)
        // The shadow pass doesn't see the shader's lift, so the snow takes shadows but casts none. Its bounds don't
        // include the lift either.
        this.mesh.receiveShadow = true
        this.mesh.frustumCulled = false
        this.object.add(this.mesh)
        lastMade = performance.now()
    }
}

// The snow over a set of world-space triangles: a top on every open piece of a face that can hold snow, and a wall down
// from each edge of the snow's outline, so its edges show its depth.
export function snowLayer(triangles: readonly WorldTriangle[]): THREE.BufferGeometry {
    const tops = snowTops(triangles)
    const outline = outlineOf(tops)
    const positions: number[] = []
    const lifts: number[] = []
    const slopes: number[] = []
    const add = (corner: THREE.Vector3, lift: number, slope: number) => {
        positions.push(corner.x, corner.y, corner.z)
        lifts.push(lift)
        slopes.push(slope)
    }

    for (const { corners, slope } of tops) {
        for (const corner of corners) add(corner, 1, slope)
        for (const [from, to] of edgesOf(corners)) {
            if (!outline.has(edgeKey(from, to))) continue
            // Two triangles; the material is double-sided, so winding doesn't matter.
            const wall: [THREE.Vector3, number][] = [
                [from, 0],
                [to, 0],
                [to, 1],
                [from, 0],
                [to, 1],
                [from, 1],
            ]
            for (const [corner, lift] of wall) add(corner, lift, slope)
        }
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('aLift', new THREE.Float32BufferAttribute(lifts, 1))
    geometry.setAttribute('aSlope', new THREE.Float32BufferAttribute(slopes, 1))
    geometry.computeVertexNormals()
    return geometry
}

// The pieces of the faces that hold snow and are open to the sky, each with its face's slope.
export function snowTops(triangles: readonly WorldTriangle[]): SnowTop[] {
    const shelter = new Shelter(triangles)
    return triangles.flatMap(({ corners, normal }, index) => {
        if (normal.y < HOLDS_SNOW || narrowestWidth(corners) < NARROWEST_LEDGE_M) return []
        // A face never shelters itself, whichever piece of it is asked about.
        const isSheltered = (point: THREE.Vector3) => shelter.covers(point, index)
        return openPieces(corners, isSheltered).map((piece) => ({ corners: piece, slope: normal.y }))
    })
}

function openPieces(corners: Corners, isSheltered: (point: THREE.Vector3) => boolean, pieces: Corners[] = []): Corners[] {
    const centre = centreOf(corners)
    const longest = longestEdge(corners)

    if (longest <= SMALLEST_PIECE_M) {
        if (!isSheltered(centre)) pieces.push(corners)
        return pieces
    }

    if (longest <= SETTLED_PIECE_M) {
        const sheltered = samplesOf(corners, centre).map(isSheltered)
        if (sheltered.every((each) => each === sheltered[0])) {
            if (!sheltered[0]) pieces.push(corners)
            return pieces
        }
    }

    for (const half of halvesOf(corners)) openPieces(half, isSheltered, pieces)
    return pieces
}

function samplesOf(corners: Corners, centre: THREE.Vector3): THREE.Vector3[] {
    const inset = (corner: THREE.Vector3) => corner.clone().lerp(centre, Math.min(1, SAMPLE_INSET_M / Math.max(corner.distanceTo(centre), 1e-9)))
    return [...corners.map(inset), centre]
}

// Split across the longest edge, so a long, thin face is cut along its length into a few pieces rather than into
// slivers.
function halvesOf(corners: Corners): [Corners, Corners] {
    const lengths = edgesOf(corners).map(([from, to]) => from.distanceTo(to))
    const longest = lengths.indexOf(Math.max(...lengths))
    const [from, to, opposite] = [corners[longest]!, corners[(longest + 1) % 3]!, corners[(longest + 2) % 3]!]
    const middle = midpoint(from, to)
    return [
        [from, middle, opposite],
        [middle, to, opposite],
    ]
}

// The edges that only one piece of snow has. One two pieces share runs through the middle of the snow, and a wall
// there would show through as a line wherever the snow is patchy.
function outlineOf(tops: SnowTop[]): Set<string> {
    const uses = new Map<string, number>()
    for (const { corners } of tops) {
        for (const [from, to] of edgesOf(corners)) {
            const key = edgeKey(from, to)
            uses.set(key, (uses.get(key) ?? 0) + 1)
        }
    }
    return new Set([...uses].filter(([, count]) => count === 1).map(([key]) => key))
}

function edgesOf(corners: Corners): [THREE.Vector3, THREE.Vector3][] {
    return corners.map((corner, index) => [corner, corners[(index + 1) % corners.length]!])
}

// The same edge in either direction, to the millimetre.
function edgeKey(from: THREE.Vector3, to: THREE.Vector3): string {
    const [first, second] = [pointKey(from), pointKey(to)].sort()
    return `${first}|${second}`
}

function pointKey(point: THREE.Vector3): string {
    return [point.x, point.y, point.z].map((value) => Math.round(value * 1000)).join(',')
}

function midpoint(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 {
    return new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
}

function centreOf([a, b, c]: Corners): THREE.Vector3 {
    return new THREE.Vector3().add(a).add(b).add(c).divideScalar(3)
}

function longestEdge([a, b, c]: Corners): number {
    return Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
}

// Which faces have something above them. The rays only ever go straight up, so a grid over the ground plan stands in
// for a BVH: a ray checks only the triangles whose footprint overlaps its cell.
class Shelter {
    private readonly bounds = new THREE.Box3()
    private readonly columns: number
    private readonly rows: number
    private readonly cells: number[][]

    constructor(private readonly triangles: readonly WorldTriangle[]) {
        for (const { corners } of triangles) corners.forEach((corner) => this.bounds.expandByPoint(corner))
        this.columns = Math.max(1, Math.ceil((this.bounds.max.x - this.bounds.min.x) / SHELTER_CELL_M))
        this.rows = Math.max(1, Math.ceil((this.bounds.max.z - this.bounds.min.z) / SHELTER_CELL_M))
        this.cells = Array.from({ length: this.columns * this.rows }, () => [])

        triangles.forEach(({ corners, normal }, index) => {
            // A wall has no footprint to shelter anything with.
            if (Math.abs(normal.y) < 1e-3) return
            const xs = corners.map((corner) => this.column(corner.x))
            const zs = corners.map((corner) => this.row(corner.z))
            for (let row = Math.min(...zs); row <= Math.max(...zs); row++) {
                for (let column = Math.min(...xs); column <= Math.max(...xs); column++) {
                    this.cells[row * this.columns + column]!.push(index)
                }
            }
        })
    }

    covers(point: THREE.Vector3, self: number): boolean {
        for (const index of this.cells[this.row(point.z) * this.columns + this.column(point.x)]!) {
            if (index === self) continue
            const height = heightAbove(this.triangles[index]!.corners, point)
            if (height !== null && height > point.y + SHELTER_TOLERANCE_M) return true
        }
        return false
    }

    private column(x: number): number {
        return THREE.MathUtils.clamp(Math.floor((x - this.bounds.min.x) / SHELTER_CELL_M), 0, this.columns - 1)
    }

    private row(z: number): number {
        return THREE.MathUtils.clamp(Math.floor((z - this.bounds.min.z) / SHELTER_CELL_M), 0, this.rows - 1)
    }
}

// A triangle's height over its longest edge: how wide a strip of snow it can hold.
function narrowestWidth(corners: Corners): number {
    const [a, b, c] = corners
    const area = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() / 2
    return (2 * area) / longestEdge(corners)
}
