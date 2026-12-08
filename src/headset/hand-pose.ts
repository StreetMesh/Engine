// The hand held the way Meta's microgestures expect: curled, from a relaxed curl to a full fist, with the arm doing
// the aiming. Plain maths on joint positions, so it can be tested without a headset. Ported from Studio's
// resources/js/xr/hand-pose.js.
import type { Point } from './player-rig.ts'

// How far each fingertip is from the wrist, as a multiple of the wrist-to-knuckle length: about 2 with the hand open,
// 1.1 to 1.4 in a relaxed curl and under 1 in a tight fist. The index finger can stay looser, because the thumb rests
// on it. These come from hand proportions, not from measuring a headset, so they may need adjusting.
const CURLED_BELOW = 1.5
const OPEN_ABOVE = 1.6
const INDEX_CURLED_BELOW = 1.7
const INDEX_OPEN_ABOVE = 1.8

// Long enough that a hand passing through a curl on its way somewhere doesn't count as a fist.
const HOLD_MS = 120
// Hand tracking drops out for a moment when fingers hide each other, which a fist is prone to.
const TRACKING_LOSS_MS = 200

// Pitches the aim up from the back of the hand: a fist held comfortably points a little down.
const AIM_LIFT = Math.tan((20 * Math.PI) / 180)

export const POSE_JOINTS = {
    wrist: 'wrist',
    knuckle: 'middle-finger-phalanx-proximal',
    index: 'index-finger-tip',
    middle: 'middle-finger-tip',
    ring: 'ring-finger-tip',
    little: 'pinky-finger-tip',
} as const satisfies Record<string, XRHandJoint>

// Where each of POSE_JOINTS is.
export type HandPose = Record<keyof typeof POSE_JOINTS, Point>

export interface Aim {
    origin: Point
    direction: Point
}

function distance(a: Point, b: Point): number {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

export function isCurled({ wrist, knuckle, index, middle, ring, little }: HandPose, wasCurled = false): boolean {
    const palm = distance(wrist, knuckle)
    if (palm < 1e-3) return false
    const reach = (tip: Point) => distance(tip, wrist) / palm
    const limit = wasCurled ? OPEN_ABOVE : CURLED_BELOW
    const indexLimit = wasCurled ? INDEX_OPEN_ABOVE : INDEX_CURLED_BELOW
    return reach(middle) < limit && reach(ring) < limit && reach(little) < limit && reach(index) < indexLimit
}

// Whether the hand has settled into a curl. Pass null while the joints can't be read.
export class FistGate {
    active = false
    curledSince: number | null = null
    lastSeenCurled = -Infinity

    update(pose: HandPose | null, now: number): boolean {
        if (pose && isCurled(pose, this.active)) {
            this.curledSince ??= now
            this.lastSeenCurled = now
            if (now - this.curledSince >= HOLD_MS) this.active = true
            return this.active
        }
        // A hand that opened has really opened; only lost tracking gets the benefit of the doubt.
        if (pose || now - this.lastSeenCurled > TRACKING_LOSS_MS) {
            this.active = false
            this.curledSince = null
        }
        return this.active
    }
}

// Where a curled hand points: along the back of the hand, lifted a little. The aim runs through the middle of the
// fist, between the knuckles on top and the fingertips curled under them, rather than over the knuckles; it sets off
// level with the knuckles, so the arc starts no nearer the hand than they are.
export function aimFrom({ wrist, knuckle, index, middle, ring, little }: HandPose): Aim {
    const x = knuckle.x - wrist.x
    const y = knuckle.y - wrist.y
    const z = knuckle.z - wrist.z
    const size = Math.hypot(x, y, z) || 1
    const lifted = { x: x / size, y: y / size + AIM_LIFT, z: z / size }
    const length = Math.hypot(lifted.x, lifted.y, lifted.z)
    const direction = { x: lifted.x / length, y: lifted.y / length, z: lifted.z / length }

    const fist = middleOf([knuckle, index, middle, ring, little])
    const ahead = (knuckle.x - fist.x) * direction.x + (knuckle.y - fist.y) * direction.y + (knuckle.z - fist.z) * direction.z
    const origin = { x: fist.x + direction.x * ahead, y: fist.y + direction.y * ahead, z: fist.z + direction.z * ahead }
    return { origin, direction }
}

function middleOf(points: Point[]): Point {
    const sum = points.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y, z: total.z + point.z }), { x: 0, y: 0, z: 0 })
    return { x: sum.x / points.length, y: sum.y / points.length, z: sum.z / points.length }
}
