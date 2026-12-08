// Moving with a hand, as Quest's own microgesture locomotion does it: hold the hand sideways with the fingers curled
// so the thumb rests on the side of the index finger, and tap the thumb there to bring up the arc. Aim with the arm,
// and tap again to go there. Swipe the thumb left or right along the finger to turn, forward or back to take a step.
// Opening the hand, pointing the index finger or rolling the wrist more than 45° puts the arc away. The headset
// recognises the taps and swipes itself; this decides what they mean. Plain maths, so it can be tested without a
// headset. Ported from Studio's resources/js/xr/hand-locomotion.js.
//
// https://developers.meta.com/horizon/design/locomotion-input-maps/
import type { Point } from './player-rig.ts'

// Rolling the wrist this far from where it was when the arc came up puts it away.
export const MOST_ROLL = (45 * Math.PI) / 180

export type Swipe = 'left' | 'right' | 'forward' | 'back'
export type HandRequest = 'start' | 'stop' | 'teleport' | 'turn-left' | 'turn-right' | 'step-forward' | 'step-back'

export interface HandReading {
    // Whether the hand is curled as microgestures need.
    held: boolean
    // The headset's thumb tap.
    tapped: boolean
    // Its swipe, or null.
    swiped: Swipe | null
    // The palm's tilt now (palmTilt), null while it can't be seen.
    tilt: number | null
}

// How far the palm faces up (positive) or down (negative) from facing sideways, in radians. palmNormal: a unit vector
// out of the palm.
export function palmTilt(palmNormal: Pick<Point, 'y'>): number {
    return Math.asin(Math.max(-1, Math.min(1, palmNormal.y)))
}

// Whether a hand is moving its owner, and what it asks for this frame, or null.
export class LocomotionMode {
    active = false
    tiltAtStart = 0

    update({ held, tapped, swiped, tilt }: HandReading): HandRequest | null {
        const rolled = this.active && tilt !== null && Math.abs(tilt - this.tiltAtStart) > MOST_ROLL
        if (!held || rolled) {
            if (!this.active) return null
            this.active = false
            return 'stop'
        }
        if (!this.active) {
            if (!tapped) return null
            this.active = true
            this.tiltAtStart = tilt ?? 0
            return 'start'
        }
        if (tapped) return 'teleport'
        if (swiped === 'left' || swiped === 'right') return `turn-${swiped}`
        if (swiped === 'forward' || swiped === 'back') return `step-${swiped}`
        return null
    }
}
