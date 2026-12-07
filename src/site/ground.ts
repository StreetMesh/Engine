// The ground under a Site: its measured square of heights, eased towards the edges to the level beyond and level from
// there to the horizon, with a pad cut for each placement that has one, sloping back to the ground around it. A pad's
// level is its placement's height, which the Site file has already worked out, so the Engine never needs Studio's rules
// for levelling a plot. The easing and the slopes are Studio's (resources/js/site/terrain.js), so the ground matches
// what its Site editor shows: tests/ground.test.ts pins both to the same numbers.
import * as THREE from 'three'

// How far in from the edges of the measured ground it eases to the level beyond.
const EDGE_EASING_M = 400
// How far a pad's sides slope back to the ground around it.
export const PAD_SLOPE_M = 12
// Looking for where a ray meets the ground, it steps a share of its height above it, between these.
const SHORTEST_STEP_M = 0.25
const LONGEST_STEP_M = 50
const STEP_SHARE = 0.4

export interface Pad {
    x: number
    z: number
    width: number
    depth: number
    // The turn about the vertical, in radians, as a placement's rotation gives it.
    turn: number
    level: number
}

export class Ground {
    readonly spacing: number
    // The level the measured ground eases to, and keeps beyond its square.
    readonly beyond: number
    // The highest the ground reaches, measured or cut, past which a ray going up can't meet it.
    readonly highest: number
    private readonly pads: (Pad & { reach: number })[]

    // heights: samples × samples, row by row from the north-west corner; size: metres across; null heights is flat.
    constructor(
        readonly heights: Float32Array | null,
        readonly size: number,
        readonly samples: number,
        pads: Pad[] = [],
    ) {
        this.spacing = samples > 1 ? size / (samples - 1) : 0
        this.beyond = heights ? edgeLevel(heights, samples) : 0
        this.pads = pads.map((pad) => ({ ...pad, reach: Math.hypot(pad.width, pad.depth) / 2 + PAD_SLOPE_M }))
        this.highest = Math.max(heights ? Math.max(this.beyond, highestOf(heights)) : 0, ...pads.map((pad) => pad.level))
    }

    get measured(): boolean {
        return this.heights !== null
    }

    // The ground as measured, before any pad.
    naturalAt(x: number, z: number): number {
        if (!this.heights) return 0
        const half = this.size / 2
        const outward = Math.max(Math.abs(x), Math.abs(z))
        if (outward >= half) return this.beyond
        const measured = this.sample(x + half, z + half)
        const easing = smoothstep(clamp((outward - (half - EDGE_EASING_M)) / EDGE_EASING_M, 0, 1))
        return measured + (this.beyond - measured) * easing
    }

    // The ground where it is, pads and all: the pad holding it most firmly wins.
    heightAt(x: number, z: number): number {
        const natural = this.naturalAt(x, z)
        let height = natural
        let strongest = 0
        for (const pad of this.pads) {
            const weight = padWeight(pad, x, z)
            if (weight <= strongest) continue
            strongest = weight
            height = natural + (pad.level - natural) * weight
        }
        return height
    }

    // Where a ray first meets the ground, or null if it never does before `far`. Ported from Studio's Terrain.raycast.
    raycast(ray: THREE.Ray, far: number): THREE.Vector3 | null {
        if (ray.direction.y >= 0 && ray.origin.y > this.highest) return null
        // Flat ground with every pad at its level is one plane.
        if (!this.measured && this.pads.every((pad) => pad.level === 0)) return ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())

        const point = new THREE.Vector3()
        let near = 0
        let above = ray.origin.y - this.heightAt(ray.origin.x, ray.origin.z)
        if (above <= 0) return ray.origin.clone()
        while (near < far) {
            const next = Math.min(far, near + clamp(above * STEP_SHARE, SHORTEST_STEP_M, LONGEST_STEP_M))
            ray.at(next, point)
            const nextAbove = point.y - this.heightAt(point.x, point.z)
            if (nextAbove <= 0) return this.homeIn(ray, near, next)
            if (ray.direction.y >= 0 && point.y > this.highest) return null
            near = next
            above = nextAbove
        }
        return null
    }

    // Halves the stretch of ray the ground crosses until the crossing is found to a centimetre.
    private homeIn(ray: THREE.Ray, above: number, below: number): THREE.Vector3 {
        const point = new THREE.Vector3()
        while (below - above > 0.01) {
            const middle = (above + below) / 2
            ray.at(middle, point)
            if (point.y > this.heightAt(point.x, point.z)) above = middle
            else below = middle
        }
        return ray.at(below, point)
    }

    // The measured height at a point from the north-west corner, blended from the four samples around it.
    private sample(east: number, south: number): number {
        const heights = this.heights!
        const last = this.samples - 1
        const column = clamp(east / this.spacing, 0, last)
        const row = clamp(south / this.spacing, 0, last)
        const left = Math.min(Math.floor(column), last - 1)
        const top = Math.min(Math.floor(row), last - 1)
        const across = column - left
        const down = row - top
        const at = (c: number, r: number) => heights[r * this.samples + c]!
        const upper = at(left, top) * (1 - across) + at(left + 1, top) * across
        const lower = at(left, top + 1) * (1 - across) + at(left + 1, top + 1) * across
        return upper * (1 - down) + lower * down
    }
}

// How much a pad holds the ground at a point: fully on it, easing to nothing a slope's width beyond it.
function padWeight(pad: Pad & { reach: number }, x: number, z: number): number {
    if (Math.abs(x - pad.x) > pad.reach || Math.abs(z - pad.z) > pad.reach) return 0
    const dx = x - pad.x
    const dz = z - pad.z
    const across = dx * Math.cos(pad.turn) - dz * Math.sin(pad.turn)
    const along = dx * Math.sin(pad.turn) + dz * Math.cos(pad.turn)
    const outside = Math.hypot(Math.max(0, Math.abs(across) - pad.width / 2), Math.max(0, Math.abs(along) - pad.depth / 2))
    return 1 - smoothstep(Math.min(1, outside / PAD_SLOPE_M))
}

// The average height round the square's edge, each corner counted twice, as Studio counts it.
function edgeLevel(heights: Float32Array, samples: number): number {
    let sum = 0
    const last = samples - 1
    for (let index = 0; index < samples; index++) {
        sum += heights[index]! + heights[last * samples + index]! + heights[index * samples]! + heights[index * samples + last]!
    }
    return sum / (samples * 4)
}

function highestOf(heights: Float32Array): number {
    let highest = -Infinity
    for (const height of heights) highest = Math.max(highest, height)
    return highest
}

function smoothstep(t: number): number {
    return t * t * (3 - 2 * t)
}

function clamp(value: number, low: number, high: number): number {
    return Math.min(high, Math.max(low, value))
}
