// Ported from Studio's resources/js/xr/__tests__/wrist-gesture.test.mjs.
import { expect, it } from 'vitest'
import { isWristGaze, palmTowardEyes, type WristGaze } from '../../src/headset/wrist-gesture.ts'

// Eyes at the origin looking down at a wrist held across the body, fingers pointing to the other side, palm down: the
// back of the hand faces the eyes. Either hand's thumb side, the index knuckle, is nearer the body.
function watchPose(handedness: 'left' | 'right', overrides: Partial<WristGaze> = {}): WristGaze {
    const across = handedness === 'left' ? 1 : -1
    const wrist = { x: 0, y: -0.15, z: -0.3 }
    return {
        handedness,
        cameraPosition: { x: 0, y: 0, z: 0 },
        cameraForward: { x: 0, y: -0.45, z: -0.9 },
        wrist,
        middleMetacarpal: { x: wrist.x + across * 0.07, y: wrist.y, z: wrist.z },
        indexMetacarpal: { x: wrist.x + across * 0.07, y: wrist.y, z: wrist.z + 0.01 },
        littleMetacarpal: { x: wrist.x + across * 0.06, y: wrist.y, z: wrist.z - 0.03 },
        ...overrides,
    }
}

it('checking a watch on either wrist counts', () => {
    expect(isWristGaze(watchPose('left'))).toBe(true)
    expect(isWristGaze(watchPose('right'))).toBe(true)
})

it('a hand too far away does not count', () => {
    expect(isWristGaze(watchPose('left', { wrist: { x: 0, y: -0.4, z: -0.8 } }))).toBe(false)
})

it('looking away from the wrist does not count', () => {
    expect(isWristGaze(watchPose('left', { cameraForward: { x: 1, y: 0, z: 0 } }))).toBe(false)
})

it('a palm facing the eyes is the other way round from a watch check', () => {
    const pose = watchPose('left')
    expect(palmTowardEyes(pose)).toBeLessThan(0)
    const flipped = watchPose('right')
    expect(palmTowardEyes({ ...flipped, handedness: 'left' })).toBeGreaterThan(0)
})
