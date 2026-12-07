// The headset stands the visitor where they were, and moves them as Studio's does: teleports, snap turns and steps on
// the visitor's own ground and obstacles. What an Experience switches off, the headset stops doing at once.
import { BoxGeometry, Group, Mesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { Point } from '../../src/headset/player-rig.ts'
import { Obstacles, Solid } from '../../src/visitor/obstacles.ts'
import { worldTriangles } from '../../src/visitor/triangles.ts'
import { fakeHeadset, type FakeHeadset, type Pad } from '../fake-headset.ts'

const FRAME_MS = 16

// Runs the headset a frame at a time from `from`, giving back when it stopped.
function frames(rig: FakeHeadset, count: number, from: number): number {
    let now = from
    for (let frame = 0; frame < count; frame++) rig.headset.update((now += FRAME_MS))
    return now
}

// Pushes the stick to x, y for a frame, then lets it go for another.
function flick(rig: FakeHeadset, gamepad: Pad, x: number, y: number, now: number): number {
    gamepad.axes[2] = x
    gamepad.axes[3] = y
    now = frames(rig, 1, now)
    gamepad.axes[2] = gamepad.axes[3] = 0
    return frames(rig, 1, now)
}

// A box standing on the ground, centred at x, z.
function standBox(rig: FakeHeadset, width: number, height: number, depth: number, x: number, z: number): void {
    const mesh = new Mesh(new BoxGeometry(width, height, depth))
    mesh.position.set(x, height / 2, z)
    rig.body.obstacles = new Obstacles([...rig.body.obstacles.solids, new Solid(worldTriangles(mesh))])
}

const expectAt = (actual: Point, expected: Partial<Point>) => {
    for (const [axis, value] of Object.entries(expected) as [keyof Point, number][]) expect(actual[axis], axis).toBeCloseTo(value, 9)
}

const shown = (rig: FakeHeadset) => rig.scene.children.filter((child) => child instanceof Mesh && child.visible).length

// A controller in the right hand, held at chest height ahead of the head and pointing where the head looks.
function withController(rig: FakeHeadset) {
    const { controller, gamepad } = rig.connect(0, { handedness: 'right' })
    controller.position.set(0.2, 1.2, -0.3)
    controller.updateMatrixWorld(true)
    return gamepad
}

describe('entering', () => {
    it('stands the head over where the visitor was, at the height of the person in the room', () => {
        const rig = fakeHeadset({ start: { x: 5, y: 2, z: -3, heading: 0 } })
        rig.xr.head.position = { x: 0.7, y: 1.75, z: 0.4 }
        rig.headset.update(0)
        expectAt(rig.headInWorld(), { x: 5, y: 3.75, z: -3 })
    })

    it('faces the visitor the way they faced, whichever way they face in the room', () => {
        const rig = fakeHeadset({ start: { x: 0, y: 0, z: 0, heading: Math.PI / 2 } })
        // Looking along +x in the room; the world's heading of a quarter turn left is -x.
        rig.xr.head.orientation = { x: 0, y: Math.sin(-Math.PI / 4), z: 0, w: Math.cos(-Math.PI / 4) }
        rig.headset.update(0)
        const yaw = 2 * Math.atan2(rig.xr.space.offset!.orientation.y, rig.xr.space.offset!.orientation.w)
        // The room turns half a turn so that looking along +x in it looks along -x in the world.
        expect(Math.abs(Math.cos(yaw) + 1)).toBeLessThan(1e-9)
    })
})

describe('with a controller', () => {
    it('pushing the stick forward aims the arc, and letting it go lands there', () => {
        const rig = fakeHeadset()
        const gamepad = withController(rig)
        let now = frames(rig, 1, 0)
        gamepad.axes[3] = -0.9
        now = frames(rig, 2, now)
        expect(shown(rig), 'the arc and its ring').toBe(2)
        gamepad.axes[3] = 0
        frames(rig, 1, now)
        expect(rig.headInWorld().z, 'landed ahead').toBeLessThan(-5)
        expect(shown(rig)).toBe(0)
    })

    it('flicking the stick left or right turns about the head', () => {
        const rig = fakeHeadset()
        rig.xr.head.position = { x: 1, y: 1.6, z: 1 }
        const gamepad = withController(rig)
        let now = frames(rig, 1, 0)
        now = flick(rig, gamepad, 0.9, 0, now)
        const offset = rig.xr.space.offset!
        expect(2 * Math.atan2(offset.orientation.y, offset.orientation.w)).toBeCloseTo(Math.PI / 4, 9)
        expectAt(rig.headInWorld(), { x: 0, z: 0 })
    })

    it('flicking the stick back steps back a stride', () => {
        const rig = fakeHeadset()
        const gamepad = withController(rig)
        flick(rig, gamepad, 0, 0.9, frames(rig, 1, 0))
        expect(rig.headInWorld().z).toBeCloseTo(0.8, 9)
    })

    it('a step goes up a kerb, but never through a wall', () => {
        const kerb = fakeHeadset()
        standBox(kerb, 4, 0.3, 4, 0, 2.5)
        const gamepad = withController(kerb)
        flick(kerb, gamepad, 0, 0.9, frames(kerb, 1, 0))
        expect(kerb.headInWorld().y).toBeCloseTo(1.9, 6)

        const wall = fakeHeadset()
        standBox(wall, 4, 3, 1, 0, 1)
        const pad = withController(wall)
        flick(wall, pad, 0, 0.9, frames(wall, 1, 0))
        expect(wall.headInWorld().z).toBe(0)
    })

    it('flying, a step holds its height over the ground', () => {
        const rig = fakeHeadset({ flying: true, start: { x: 0, y: 20, z: 0, heading: 0 } })
        const gamepad = withController(rig)
        flick(rig, gamepad, 0, 0.9, frames(rig, 1, 0))
        expectAt(rig.headInWorld(), { y: 21.6, z: 0.8 })
    })
})

describe('switching abilities off', () => {
    it('puts an arc being aimed away at once, and letting go of the stick then goes nowhere', () => {
        const rig = fakeHeadset()
        const gamepad = withController(rig)
        let now = frames(rig, 1, 0)
        gamepad.axes[3] = -0.9
        now = frames(rig, 2, now)
        rig.headset.allow({ teleport: false })
        expect(shown(rig)).toBe(0)
        gamepad.axes[3] = 0
        now = frames(rig, 1, now)
        expect(rig.headInWorld().z).toBe(0)
        gamepad.axes[3] = -0.9
        frames(rig, 2, now)
        expect(shown(rig), 'nor can another be aimed').toBe(0)
    })

    it('stops snap turns and steps', () => {
        const rig = fakeHeadset()
        const gamepad = withController(rig)
        let now = frames(rig, 1, 0)
        const placed = rig.xr.space
        rig.headset.allow({ snapTurn: false, step: false })
        now = flick(rig, gamepad, 0.9, 0, now)
        now = flick(rig, gamepad, -0.9, 0, now)
        flick(rig, gamepad, 0, 0.9, now)
        expect(rig.xr.space).toBe(placed)
    })

    it('stops a hand moving its owner, and puts its arc away', () => {
        const rig = fakeHeadset()
        const { hand, gamepad } = rig.connect(1, { handedness: 'left', hand: new Map() })
        // A curled hand at chest height, held out ahead and pointing where the head looks.
        const curled = { wrist: [0, 1.2, -0.3], 'middle-finger-phalanx-proximal': [0, 1.2, -0.395], 'index-finger-tip': [0.02, 1.2, -0.395], 'middle-finger-tip': [0, 1.2, -0.395], 'ring-finger-tip': [-0.02, 1.2, -0.395], 'pinky-finger-tip': [-0.04, 1.2, -0.395] }
        for (const [name, [x, y, z]] of Object.entries(curled) as [string, number[]][]) {
            const joint = new Group()
            joint.position.set(x!, y!, z!)
            joint.updateMatrixWorld(true)
            hand.joints[name] = joint
        }
        const tap = (now: number) => {
            gamepad.buttons[9]!.pressed = true
            now = frames(rig, 1, now)
            gamepad.buttons[9]!.pressed = false
            return frames(rig, 1, now)
        }
        let now = frames(rig, 12, 0)
        now = tap(now)
        expect(shown(rig), 'a tap brings up the arc').toBe(2)

        rig.headset.allow({ moveWithHands: false })
        expect(shown(rig)).toBe(0)
        now = tap(now)
        expect(shown(rig), 'nor does a tap bring it up again').toBe(0)
        expect(rig.headInWorld().z).toBe(0)

        rig.headset.allow({ moveWithHands: true })
        now = tap(now)
        expect(shown(rig), 'until moving by hand is back').toBe(2)
        tap(now)
        expect(rig.headInWorld().z, 'and a second tap goes there').toBeLessThan(-5)
    })

    it('stops the wrist look telling the Experience', () => {
        const looks = (allowed: boolean) => {
            const rig = fakeHeadset()
            let told = 0
            rig.world.onWristLook = () => told++
            rig.headset.allow({ wristLook: allowed })
            // Eyes at the origin, looking down at the back of the left wrist held across the body.
            rig.camera.lookAt(new Vector3(0, -0.45, -0.9))
            rig.camera.updateMatrixWorld(true)
            const hand = new Map(['wrist', 'middle-finger-metacarpal', 'index-finger-metacarpal', 'pinky-finger-metacarpal'].map((name) => [name, name]))
            rig.xr.session.inputSources.push({ hand, handedness: 'left' })
            rig.xr.jointPoses = new Map([
                ['wrist', { x: 0, y: -0.15, z: -0.3 }],
                ['middle-finger-metacarpal', { x: 0.07, y: -0.15, z: -0.3 }],
                ['index-finger-metacarpal', { x: 0.07, y: -0.15, z: -0.29 }],
                ['pinky-finger-metacarpal', { x: 0.06, y: -0.15, z: -0.33 }],
            ])
            frames(rig, 150, 0)
            return told
        }
        expect(looks(true), 'held over two seconds, it tells once').toBe(1)
        expect(looks(false)).toBe(0)
    })
})
