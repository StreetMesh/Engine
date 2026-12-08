// The arc that shows where a teleport would land: a thrown ball's path from the hand until it hits something. It
// lands on anything flat enough to stand on, the ground or a roof, and turns red on anything too steep. Ported from
// Studio's resources/js/xr/teleport-arc.js.
import * as THREE from 'three'
import type { Point } from './player-rig.ts'

const GRAVITY = 9.8
// Enough for the ribbon to read as one smooth curve.
const SEGMENTS = 64
const WIDTH_M = 0.018
// A floor can slope this far from level: cos(45°).
const FLAT_ENOUGH = 0.7
const CAN_LAND = 0xffffff
const CANNOT_LAND = 0xff5a4f
const RETICLE_RADIUS_M = 0.28
// How far below the ground under the hand a throw may still come down, as where a hillside falls away.
const DEEPEST_DROP_M = 30
// How long the aim takes to catch up with the hand, most of the way: enough to steady a tracked hand's tremor, and to
// make the arc swing rather than jump. The ring on the ground trails the arc's end a little more, so it glides to a
// new spot, say from the street to a roof, rather than leaping there.
const AIM_LAG_S = 0.05
const RING_LAG_S = 0.1
// The arc starts this far ahead of the hand or the controller, rather than out of it.
const START_GAP_M = 0.12

// The ground's height under a spot, and its slope, which may be left out where it's level.
export interface ArcGround {
    heightAt(x: number, z: number): number
    normalAt?(x: number, z: number): Pick<Point, 'y'>
}

// Something a teleport may land on besides the ground, with its bounds in the world.
export interface Landing {
    object: THREE.Object3D
    bounds: THREE.Box3
}

export interface Throw {
    origin: THREE.Vector3
    direction: THREE.Vector3
    speed: number
    ground: ArcGround
    landing: readonly Landing[]
    eye: THREE.Vector3
    // Since the last update.
    seconds?: number
}

interface Hit {
    point: THREE.Vector3
    standable: boolean
    distance: number
}

// How fast to throw so that aiming at 45° carries this far.
export function throwSpeed(reach: number): number {
    return Math.sqrt(reach * GRAVITY)
}

// The point along a throw after `seconds`.
export function pointAlong<Into extends Point>(origin: Point, direction: Point, speed: number, seconds: number, into: Into = { x: 0, y: 0, z: 0 } as Into): Into {
    into.x = origin.x + direction.x * speed * seconds
    into.y = origin.y + direction.y * speed * seconds - (GRAVITY * seconds * seconds) / 2
    into.z = origin.z + direction.z * speed * seconds
    return into
}

// How long a throw takes to come down to the ground.
export function flightTime(origin: Point, direction: Point, speed: number, groundY: number): number {
    const rising = direction.y * speed
    return (rising + Math.sqrt(Math.max(0, rising * rising + 2 * GRAVITY * (origin.y - groundY)))) / GRAVITY
}

export function canStandOn(normal: Pick<Point, 'y'>): boolean {
    return normal.y >= FLAT_ENOUGH
}

const UP = { x: 0, y: 1, z: 0 }

// Where the stretch of a throw from `start` to `end` comes down through the ground, or null if it stays above it.
export function groundHit(start: Point, end: Point, ground: ArcGround): Hit | null {
    const above = start.y - ground.heightAt(start.x, start.z)
    const below = end.y - ground.heightAt(end.x, end.z)
    if (below > 0) return null
    const share = above <= 0 ? 0 : above / (above - below)
    const begin = new THREE.Vector3(start.x, start.y, start.z)
    const point = begin.clone().lerp(new THREE.Vector3(end.x, end.y, end.z), share)
    point.y = ground.heightAt(point.x, point.z)
    return { point, standable: canStandOn(ground.normalAt?.(point.x, point.z) ?? UP), distance: point.distanceTo(begin) }
}

const up = new THREE.Vector3(0, 1, 0)
const from = new THREE.Vector3()
const to = new THREE.Vector3()
const along = new THREE.Vector3()
const side = new THREE.Vector3()
const box = new THREE.Box3()
const raycaster = new THREE.Raycaster()
const normalMatrix = new THREE.Matrix3()

// The share of the way to close in `seconds`, to catch up most of the way in `lag`.
export function easing(seconds: number, lag: number): number {
    return 1 - Math.exp(-seconds / lag)
}

export class TeleportArc {
    valid = false
    readonly target = new THREE.Vector3()
    // The aim as the arc follows it, and the ring's place, each easing toward the hand's.
    readonly aimFrom = new THREE.Vector3()
    readonly aimAlong = new THREE.Vector3()
    readonly throwFrom = new THREE.Vector3()
    readonly ring = new THREE.Vector3()
    readonly points = Array.from({ length: SEGMENTS + 1 }, () => new THREE.Vector3())
    private following = false
    private ringShown = false
    private readonly material: THREE.MeshBasicMaterial
    private readonly ribbon: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
    private readonly reticle: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>

    constructor(private readonly scene: THREE.Object3D) {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 2 * 3), 3))
        const indices: number[] = []
        for (let segment = 0; segment < SEGMENTS; segment++) {
            const first = segment * 2
            indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2)
        }
        geometry.setIndex(indices)
        this.material = new THREE.MeshBasicMaterial({ color: CAN_LAND, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false })
        this.ribbon = new THREE.Mesh(geometry, this.material)
        // Laid out in world space every frame, so its bounds are never current.
        this.ribbon.frustumCulled = false

        this.reticle = new THREE.Mesh(
            new THREE.RingGeometry(RETICLE_RADIUS_M * 0.72, RETICLE_RADIUS_M, 40).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: CAN_LAND, transparent: true, opacity: 0.9, depthWrite: false, fog: false }),
        )
        this.hide()
        scene.add(this.ribbon, this.reticle)
    }

    // Starts the aim and the ring afresh from the hand, as after the person is moved: easing from where they stood
    // would drag the arc across the ground they just crossed.
    restart(): void {
        this.following = false
        this.ringShown = false
    }

    hide(): void {
        this.valid = false
        this.restart()
        this.ribbon.visible = false
        this.reticle.visible = false
    }

    // Throws from `origin` along `direction` and sees what it hits first: the ground (see groundHit), or one of
    // `landing`. `seconds` since the last update lets the aim and the ring ease after the hand; an arc just shown
    // starts where the hand is.
    update({ origin: handAt, direction: handAlong, speed, ground, landing, eye, seconds: elapsed = 0 }: Throw): void {
        const { origin, direction } = this.follow(handAt, handAlong, elapsed)
        const seconds = flightTime(origin, direction, speed, ground.heightAt(origin.x, origin.z) - DEEPEST_DROP_M)
        let last = SEGMENTS
        let hit: Hit | null = null
        pointAlong(origin, direction, speed, 0, this.points[0]!)
        for (let index = 1; index <= SEGMENTS; index++) {
            pointAlong(origin, direction, speed, (seconds * index) / SEGMENTS, this.points[index]!)
            hit = this.firstHit(this.points[index - 1]!, this.points[index]!, landing, ground)
            if (hit) {
                this.points[index]!.copy(hit.point)
                last = index
                break
            }
        }
        for (let index = last + 1; index <= SEGMENTS; index++) this.points[index]!.copy(this.points[last]!)

        // A throw that never comes down, off the edge of a cliff, lands nowhere.
        this.valid = hit ? hit.standable : false
        this.target.copy(this.points[last]!)

        const colour = this.valid ? CAN_LAND : CANNOT_LAND
        this.material.color.setHex(colour)
        this.reticle.material.color.setHex(colour)
        this.reticle.visible = this.valid
        if (this.reticle.visible && this.ringShown) this.ring.lerp(this.target, easing(elapsed, RING_LAG_S))
        else this.ring.copy(this.target)
        this.ringShown = this.reticle.visible
        this.reticle.position.copy(this.ring).addScaledVector(up, 0.01)
        this.bendTo(this.ring, last)
        this.layRibbon(eye)
        this.ribbon.visible = true
    }

    // Bends the arc so it comes down on the ring as the ring trails its true end: not at all where it leaves the
    // hand, all the way where it lands.
    private bendTo(end: THREE.Vector3, last: number): void {
        along.subVectors(end, this.points[last]!)
        if (along.lengthSq() === 0) return
        this.points.forEach((point, index) => {
            const share = Math.min(index, last) / last
            point.addScaledVector(along, share * share)
        })
    }

    private follow(handAt: THREE.Vector3, handAlong: THREE.Vector3, seconds: number): { origin: THREE.Vector3; direction: THREE.Vector3 } {
        if (!this.following) {
            this.aimFrom.copy(handAt)
            this.aimAlong.copy(handAlong)
            this.following = true
        } else {
            const share = easing(seconds, AIM_LAG_S)
            this.aimFrom.lerp(handAt, share)
            this.aimAlong.lerp(handAlong, share).normalize()
        }
        return { origin: this.throwFrom.copy(this.aimFrom).addScaledVector(this.aimAlong, START_GAP_M), direction: this.aimAlong }
    }

    private firstHit(start: THREE.Vector3, end: THREE.Vector3, landing: readonly Landing[], ground: ArcGround): Hit | null {
        const onThing = this.thingHit(start, end, landing)
        const onGround = groundHit(start, end, ground)
        if (!onThing || !onGround) return onThing ?? onGround
        return onThing.distance <= onGround.distance ? onThing : onGround
    }

    // Most of an arc is in open air, so only the stretches inside a thing's bounds test its triangles.
    private thingHit(start: THREE.Vector3, end: THREE.Vector3, landing: readonly Landing[]): Hit | null {
        box.makeEmpty().expandByPoint(start).expandByPoint(end)
        from.copy(start)
        to.subVectors(end, start)
        const reach = to.length()
        raycaster.set(from, to.normalize())
        raycaster.far = reach
        let nearest: Hit | null = null
        for (const { object, bounds } of landing) {
            if (!box.intersectsBox(bounds)) continue
            const [hit] = raycaster.intersectObject(object, true)
            if (!hit?.face || (nearest && nearest.distance <= hit.distance)) continue
            normalMatrix.getNormalMatrix(hit.object.matrixWorld)
            const normal = along.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize()
            nearest = { point: hit.point.clone(), standable: canStandOn(normal), distance: hit.distance }
        }
        return nearest
    }

    // A flat strip turned to face the eye, as WebGL lines are a pixel wide.
    private layRibbon(eye: THREE.Vector3): void {
        const position = this.ribbon.geometry.attributes.position!
        const final = this.points.length - 1
        this.points.forEach((point, index) => {
            along.subVectors(this.points[Math.min(index + 1, final)]!, this.points[Math.max(index - 1, 0)]!)
            side.subVectors(eye, point).cross(along)
            if (side.lengthSq() < 1e-10) side.set(WIDTH_M, 0, 0)
            side.normalize().multiplyScalar(WIDTH_M / 2)
            position.setXYZ(index * 2, point.x + side.x, point.y + side.y, point.z + side.z)
            position.setXYZ(index * 2 + 1, point.x - side.x, point.y - side.y, point.z - side.z)
        })
        position.needsUpdate = true
    }

    dispose(): void {
        this.scene.remove(this.ribbon, this.reticle)
        this.ribbon.geometry.dispose()
        this.material.dispose()
        this.reticle.geometry.dispose()
        this.reticle.material.dispose()
    }
}
