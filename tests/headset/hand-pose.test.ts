// Ported from Studio's resources/js/xr/__tests__/hand-pose.test.mjs.
import { expect, it } from 'vitest'
import { aimFrom, FistGate, type HandPose, isCurled } from '../../src/headset/hand-pose.ts'

// A hand pointing along -z with its wrist at the origin and knuckles 9.5 cm out. `reach` is each fingertip's distance
// from the wrist, as a multiple of the palm.
const PALM = 0.095
const hand = (reach: number, indexReach = reach): HandPose => ({
    wrist: { x: 0, y: 0, z: 0 },
    knuckle: { x: 0, y: 0, z: -PALM },
    index: { x: 0.02, y: 0, z: -indexReach * PALM },
    middle: { x: 0, y: 0, z: -reach * PALM },
    ring: { x: -0.02, y: 0, z: -reach * PALM },
    little: { x: -0.04, y: 0, z: -reach * PALM },
})

it('an open hand is not curled', () => expect(isCurled(hand(2))).toBe(false))
it('a tight fist is curled', () => expect(isCurled(hand(0.9))).toBe(true))
it('a relaxed curl counts, as Meta holds it', () => expect(isCurled(hand(1.3))).toBe(true))
it('a loose index finger with the thumb on it still counts', () => expect(isCurled(hand(1.2, 1.6))).toBe(true))
it('pointing with the index finger does not count', () => expect(isCurled(hand(1.2, 2))).toBe(false))

it('a pinch with the other fingers out does not count', () => {
    expect(isCurled({ ...hand(2), index: hand(1.2).index })).toBe(false)
})

// Fingertip reaches measured from the emulator's Quest hand poses (iwer's hand pose library).
const measured = (index: number, middle: number, ring: number, little: number): HandPose => ({
    ...hand(1, index),
    middle: { x: 0, y: 0, z: -middle * PALM },
    ring: { x: 0, y: 0, z: -ring * PALM },
    little: { x: 0, y: 0, z: -little * PALM },
})

it('the measured microgesture pose and fist count; open, pinch and point do not', () => {
    expect(isCurled(measured(1.46, 1.04, 0.94, 0.85)), 'microgesture').toBe(true)
    expect(isCurled(measured(0.74, 0.68, 0.71, 0.73)), 'fist').toBe(true)
    expect(isCurled(measured(1.92, 2.0, 1.88, 1.65)), 'open').toBe(false)
    expect(isCurled(measured(1.44, 1.92, 1.86, 1.65)), 'pinch').toBe(false)
    expect(isCurled(measured(1.91, 0.89, 0.72, 0.67)), 'point').toBe(false)
})

it('a hand on the line stays as it is, so it does not flicker', () => {
    expect(isCurled(hand(1.52), false)).toBe(false)
    expect(isCurled(hand(1.52), true)).toBe(true)
})

it('the fist has to be held a moment', () => {
    const gate = new FistGate()
    expect(gate.update(hand(1), 0)).toBe(false)
    expect(gate.update(hand(1), 100)).toBe(false)
    expect(gate.update(hand(1), 130)).toBe(true)
})

it('opening the hand ends it at once', () => {
    const gate = new FistGate()
    gate.update(hand(1), 0)
    gate.update(hand(1), 130)
    expect(gate.update(hand(2), 140)).toBe(false)
})

it('a moment of lost tracking does not end it, but a long one does', () => {
    const gate = new FistGate()
    gate.update(hand(1), 0)
    gate.update(hand(1), 130)
    expect(gate.update(null, 200)).toBe(true)
    expect(gate.update(null, 400)).toBe(false)
})

it('passing through a curl never starts one', () => {
    const gate = new FistGate()
    gate.update(hand(1), 0)
    expect(gate.update(hand(2), 60)).toBe(false)
    expect(gate.update(hand(1), 70)).toBe(false)
    expect(gate.update(hand(1), 150)).toBe(false)
    expect(gate.update(hand(1), 195)).toBe(true)
})

it('the aim leaves along the hand, lifted a little', () => {
    const { direction } = aimFrom(hand(1))
    expect(direction.z).toBeLessThan(-0.9)
    expect(direction.y > 0.3 && direction.y < 0.4, `lifted about 20°: ${direction.y}`).toBe(true)
    expect(Math.abs(Math.hypot(direction.x, direction.y, direction.z) - 1)).toBeLessThan(1e-9)
})

it('the aim runs through the middle of the fist, setting off level with the knuckles', () => {
    // Fingertips curled down under the knuckles, the index finger on one side and the little finger on the other.
    const fist: HandPose = {
        ...hand(1),
        index: { x: 0.03, y: -0.04, z: -0.07 },
        middle: { x: 0.01, y: -0.04, z: -0.07 },
        ring: { x: -0.01, y: -0.04, z: -0.07 },
        little: { x: -0.03, y: -0.04, z: -0.07 },
    }
    const { origin, direction } = aimFrom(fist)
    const fromKnuckle = { x: origin.x - fist.knuckle.x, y: origin.y - fist.knuckle.y, z: origin.z - fist.knuckle.z }
    expect(Math.abs(origin.x), 'centred side to side').toBeLessThan(1e-9)
    expect(origin.y, `below the knuckles, into the fist: ${origin.y}`).toBeLessThan(fist.knuckle.y - 0.02)
    const ahead = fromKnuckle.x * direction.x + fromKnuckle.y * direction.y + fromKnuckle.z * direction.z
    expect(Math.abs(ahead), `no nearer the hand than the knuckles: ${ahead}`).toBeLessThan(1e-9)
})
