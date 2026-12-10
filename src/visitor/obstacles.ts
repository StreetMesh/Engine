// What can't be walked or flown through: the models in a scene, each as its triangles filed by where they stand on
// the ground plan, so a body checks only the few near it rather than every one in the scene. Ported from Studio's
// resources/js/site/obstacles.js.
import * as THREE from 'three'
import { heightAbove, type WorldTriangle } from './triangles.ts'

const CELL_M = 4
// A face at least this level can be stood on (up to about 50° of slope).
const FLOOR_LEVELNESS = 0.64

export class Obstacles {
    // solids: each model's Solid. A model arriving or moving makes only its own solid again.
    constructor(readonly solids: Solid[] = []) {}

    near(x: number, z: number, reach: number): Set<THREE.Triangle> {
        const found = new Set<THREE.Triangle>()
        for (const solid of this.solids) solid.gather(x, z, reach, found)
        return found
    }

    // Moves a ball of this radius out of every face it's sunk into. Kept level, it's only pushed sideways: a wall
    // stops it, but a floor or a roof is left to the body's footing.
    pushOut(center: THREE.Vector3, radius: number, { level = false } = {}): void {
        const closest = new THREE.Vector3()
        const away = new THREE.Vector3()
        for (const triangle of this.near(center.x, center.z, radius)) {
            triangle.closestPointToPoint(center, closest)
            away.subVectors(center, closest)
            const distance = away.length()
            if (distance >= radius || distance < 1e-6) continue
            if (!level) {
                center.addScaledVector(away, (radius - distance) / distance)
                continue
            }
            // Sideways only, just far enough that the face is a radius away.
            const rise = away.y
            away.y = 0
            const across = away.length()
            if (across < 1e-6) continue
            center.addScaledVector(away, (Math.sqrt(radius * radius - rise * rise) - across) / across)
        }
    }

    // How far along a level ray the first face it meets is, or null if none is within `far`: a wall in the way of a
    // headset's step.
    firstAlong(ray: THREE.Ray, far: number): number | null {
        const middle = ray.at(far / 2, new THREE.Vector3())
        const hit = new THREE.Vector3()
        let nearest: number | null = null
        for (const { a, b, c } of this.near(middle.x, middle.z, far / 2)) {
            if (!ray.intersectTriangle(a, b, c, false, hit)) continue
            const distance = hit.distanceTo(ray.origin)
            if (distance <= far && (nearest === null || distance < nearest)) nearest = distance
        }
        return nearest
    }

    // The highest floor under a spot that's no higher than `highest`, or null over open ground.
    floorBelow(x: number, z: number, highest: number): number | null {
        const spot = new THREE.Vector3(x, 0, z)
        const normal = new THREE.Vector3()
        let floor: number | null = null
        for (const triangle of this.near(x, z, 0)) {
            if (Math.abs(triangle.getNormal(normal).y) < FLOOR_LEVELNESS) continue
            const height = heightAbove([triangle.a, triangle.b, triangle.c], spot)
            if (height !== null && height <= highest && (floor === null || height > floor)) floor = height
        }
        return floor
    }
}

// One model's faces, filed by the cells of the ground plan they stand over.
export class Solid {
    readonly triangles: THREE.Triangle[]
    private readonly firstColumn: number
    private readonly firstRow: number
    private readonly columns: number
    private readonly rows: number
    private readonly cells: THREE.Triangle[][]

    // triangles: the model's world-space { corners }.
    constructor(triangles: Pick<WorldTriangle, 'corners'>[]) {
        this.triangles = triangles.map(({ corners: [a, b, c] }) => new THREE.Triangle(a, b, c))
        const bounds = new THREE.Box3()
        for (const { a, b, c } of this.triangles) bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c)
        this.firstColumn = cell(bounds.min.x)
        this.firstRow = cell(bounds.min.z)
        this.columns = this.triangles.length ? cell(bounds.max.x) - this.firstColumn + 1 : 0
        this.rows = this.triangles.length ? cell(bounds.max.z) - this.firstRow + 1 : 0
        this.cells = Array.from({ length: this.columns * this.rows }, () => [])
        for (const triangle of this.triangles) {
            const { a, b, c } = triangle
            this.eachCell(Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x), Math.min(a.z, b.z, c.z), Math.max(a.z, b.z, c.z), (faces) => faces.push(triangle))
        }
    }

    // Adds the faces within reach of a spot on the ground plan to found.
    gather(x: number, z: number, reach: number, found: Set<THREE.Triangle>): void {
        this.eachCell(x - reach, x + reach, z - reach, z + reach, (faces) => {
            for (const face of faces) found.add(face)
        })
    }

    // Visits the model's cells that the stretch from west to east and north to south overlaps.
    private eachCell(west: number, east: number, north: number, south: number, visit: (faces: THREE.Triangle[]) => void): void {
        const firstColumn = Math.max(cell(west), this.firstColumn)
        const lastColumn = Math.min(cell(east), this.firstColumn + this.columns - 1)
        const firstRow = Math.max(cell(north), this.firstRow)
        const lastRow = Math.min(cell(south), this.firstRow + this.rows - 1)
        for (let row = firstRow; row <= lastRow; row++) {
            for (let column = firstColumn; column <= lastColumn; column++) {
                visit(this.cells[(row - this.firstRow) * this.columns + (column - this.firstColumn)]!)
            }
        }
    }
}

function cell(meters: number): number {
    return Math.floor(meters / CELL_M)
}
