// Ported from Studio's resources/js/xr/__tests__/player-rig.test.mjs.
import { expect, it } from 'vitest'
import { headingOf, PlayerRig, type Point } from '../../src/headset/player-rig.ts'

const close = (actual: Partial<Point>, expected: Partial<Point>, label = '') => {
    for (const axis of Object.keys(expected) as (keyof Point)[]) {
        expect(Math.abs(actual[axis]! - expected[axis]!), `${label} ${axis}: ${actual[axis]} vs ${expected[axis]}`).toBeLessThan(1e-9)
    }
}

it('teleporting puts the head above the target, wherever it is in the room', () => {
    const rig = new PlayerRig()
    const head = { x: 1.5, y: 1.7, z: -0.5 }
    rig.teleport({ x: 10, y: 3, z: -20 }, head)
    close(rig.toWorld(head), { x: 10, y: 4.7, z: -20 })
})

it('teleporting after turning still lands the head on the target', () => {
    const rig = new PlayerRig()
    const head = { x: 1.5, y: 1.7, z: -0.5 }
    rig.turn(1.1, head)
    rig.teleport({ x: -4, y: 0, z: 8 }, head)
    close(rig.toWorld(head), { x: -4, y: 1.7, z: 8 })
})

it('turning keeps the head where it is, off-centre in the room', () => {
    const rig = new PlayerRig()
    const head = { x: 2, y: 1.6, z: 1 }
    rig.teleport({ x: 5, y: 0, z: 5 }, head)
    const before = rig.toWorld(head)
    rig.turn(Math.PI / 4, head)
    close(rig.toWorld(head), before)
})

it('a positive turn swings the view to the left', () => {
    const rig = new PlayerRig()
    rig.turn(Math.PI / 2, { x: 0, y: 1.6, z: 0 })
    close(rig.worldDirection({ x: 0, y: 0, z: -1 }), { x: -1, y: 0, z: 0 })
})

it('facing turns the way the head is looking to a heading', () => {
    const rig = new PlayerRig()
    const head = { x: 0.3, y: 1.6, z: 0.2 }
    const looking = { x: 0.6, y: 0, z: -0.8 }
    rig.face(headingOf({ x: -1, z: 0 }), looking, head)
    close(rig.worldDirection(looking), { x: -1, y: 0, z: 0 })
})

// What a headset does with the offset: a pose in the offset space is the offset's inverse applied to the room's pose.
function throughOffset({ position, orientation }: ReturnType<PlayerRig['originOffset']>, point: Point): Point {
    const yaw = 2 * Math.atan2(orientation.y, orientation.w)
    const dx = point.x - position.x
    const dy = point.y - position.y
    const dz = point.z - position.z
    const cos = Math.cos(-yaw)
    const sin = Math.sin(-yaw)
    return { x: dx * cos + dz * sin, y: dy, z: dz * cos - dx * sin }
}

it('the origin offset shows the headset the same world the rig describes', () => {
    const rig = new PlayerRig()
    const head = { x: 1.2, y: 1.65, z: -0.7 }
    rig.turn(0.8, head)
    rig.teleport({ x: 30, y: 12, z: -9 }, head)
    rig.turn(-0.3, head)
    close(throughOffset(rig.originOffset(), head), rig.toWorld(head))
    const hand = { x: 0.9, y: 1.1, z: -1 }
    close(throughOffset(rig.originOffset(), hand), rig.toWorld(hand))
})
