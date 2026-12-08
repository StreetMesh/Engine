// Ported from Studio's resources/js/xr/__tests__/hand-locomotion.test.mjs, less its tests of the turn arrows by the
// thumb, which are hints and so an Experience's to draw.
import { expect, it } from 'vitest'
import { type HandReading, LocomotionMode, MOST_ROLL, palmTilt } from '../../src/headset/hand-locomotion.ts'

const sideways = 0
const held = (changes: Partial<HandReading> = {}): HandReading => ({ held: true, tapped: false, swiped: null, tilt: sideways, ...changes })

it('a curled hand does nothing until the thumb taps, then a tap teleports', () => {
    const mode = new LocomotionMode()
    expect(mode.update(held())).toBe(null)
    expect(mode.update(held({ tapped: true }))).toBe('start')
    expect(mode.update(held())).toBe(null)
    expect(mode.update(held({ tapped: true }))).toBe('teleport')
    expect(mode.active, 'the arc stays up for the next teleport').toBe(true)
})

it('a tap with the hand open does nothing', () => {
    expect(new LocomotionMode().update(held({ held: false, tapped: true }))).toBe(null)
})

it('swipes turn and step once the arc is up, and not before', () => {
    const mode = new LocomotionMode()
    expect(mode.update(held({ swiped: 'left' }))).toBe(null)
    mode.update(held({ tapped: true }))
    expect(mode.update(held({ swiped: 'left' }))).toBe('turn-left')
    expect(mode.update(held({ swiped: 'right' }))).toBe('turn-right')
    expect(mode.update(held({ swiped: 'forward' }))).toBe('step-forward')
    expect(mode.update(held({ swiped: 'back' }))).toBe('step-back')
})

it('opening the hand puts the arc away', () => {
    const mode = new LocomotionMode()
    mode.update(held({ tapped: true }))
    expect(mode.update(held({ held: false }))).toBe('stop')
    expect(mode.update(held({ held: false }))).toBe(null)
})

it('rolling the wrist past 45 degrees from where it started puts the arc away, a little less does not', () => {
    const mode = new LocomotionMode()
    mode.update(held({ tapped: true, tilt: 0.1 }))
    expect(mode.update(held({ tilt: 0.1 + MOST_ROLL - 0.05 }))).toBe(null)
    expect(mode.update(held({ tilt: 0.1 - MOST_ROLL - 0.05 }))).toBe('stop')
})

it('a palm that cannot be seen for a moment does not count as rolled', () => {
    const mode = new LocomotionMode()
    mode.update(held({ tapped: true }))
    expect(mode.update(held({ tilt: null }))).toBe(null)
    expect(mode.active).toBe(true)
})

it('a palm facing straight down is tilted a quarter turn from sideways', () => {
    expect(Math.abs(palmTilt({ y: -1 }) + Math.PI / 2)).toBeLessThan(1e-9)
    expect(palmTilt({ y: 0 })).toBe(0)
})
