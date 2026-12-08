// Ported from Studio's resources/js/xr/__tests__/controller-input.test.mjs.
import { expect, it } from 'vitest'
import { ButtonEdges, type Pad, StickFlicks, stickAxes, SWIPE_BACKWARD, SWIPE_FORWARD, SWIPE_LEFT, SWIPE_RIGHT, THUMB_TAP } from '../../src/headset/controller-input.ts'

const pad = (pressed: number[] = []): Pad => ({
    mapping: 'xr-standard',
    buttons: Array.from({ length: 10 }, (_, index) => ({ pressed: pressed.includes(index) })),
    axes: [0, 0, 0, 0],
})
// A controller's face buttons, A and B or X and Y.
const FACE_BUTTONS = [4, 5]

it('a face button fires once per press', () => {
    const edges = new ButtonEdges(FACE_BUTTONS)
    expect(edges.pressed(pad([4]))).toBe(true)
    expect(edges.pressed(pad([4]))).toBe(false)
    expect(edges.pressed(pad([]))).toBe(false)
    expect(edges.pressed(pad([5]))).toBe(true)
})

it('microgestures sit where the oculus-hand profile puts them', () => {
    expect([SWIPE_LEFT, SWIPE_RIGHT, SWIPE_FORWARD, SWIPE_BACKWARD, THUMB_TAP]).toEqual([[5], [6], [7], [8], [9]])
})

it('a hand with no microgestures on its gamepad never fires one', () => {
    const edges = new ButtonEdges(THUMB_TAP)
    expect(edges.pressed({ buttons: [{ pressed: true }] })).toBe(false)
    expect(edges.pressed(undefined)).toBe(false)
})

it('a stick flick fires once until the stick comes back', () => {
    const stick = new StickFlicks()
    expect(stick.flick(0, -0.5)).toBe(null)
    expect(stick.flick(0, -0.8)).toBe('up')
    expect(stick.flick(0, -0.9)).toBe(null)
    expect(stick.flick(0, 0.1)).toBe(null)
    expect(stick.flick(0.9, 0.2)).toBe('right')
    stick.flick(0, 0)
    expect(stick.flick(-0.9, 0.2)).toBe('left')
})

it('only an xr-standard gamepad has a stick to read', () => {
    expect(stickAxes({ mapping: '', axes: [0, 0, 1, 1] })).toEqual({ x: 0, y: 0 })
    expect(stickAxes({ mapping: 'xr-standard', axes: [0, 0, 0.3, -0.9] })).toEqual({ x: 0.3, y: -0.9 })
})
