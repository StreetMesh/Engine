// What an Experience switches off, its visitors can't do, and what they were doing with it stops at once.
import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { EVERY_ABILITY, FlyControls, STILL } from '../src/visitor/fly-controls.ts'
import { Visitor } from '../src/visitor/visitor.ts'
import { fakeHeadset } from './fake-headset.ts'

// Node has no DOM; the controls only ask whether a key's target is a field on the page.
const page = globalThis as { HTMLElement?: unknown }
page.HTMLElement ??= class {}

// FlyControls and a Visitor without their constructors, which listen on the window: only the fields given.
const controlsWith = (fields: Record<string, unknown> = {}): FlyControls =>
    Object.assign(Object.create(FlyControls.prototype) as FlyControls, {
        camera: new PerspectiveCamera(),
        abilities: { ...EVERY_ABILITY },
        held: new Set(),
        stick: STILL,
        zooming: 0,
        speed: 12,
        yaw: 0,
        pitch: 0,
        walking: false,
        airplane: false,
        enabled: true,
        element: null,
        lookingWith: null,
        grabbing: null,
        pinching: null,
        fingers: new Map(),
        body: { groundAt: () => 0, move: (position: Vector3, step: Vector3) => position.add(step), land: () => {}, jump: () => {} },
        onSpeed: () => {},
        spotAlong: () => null,
        ...fields,
    } as Record<string, unknown>)
const visitorWith = (controls: FlyControls): Visitor =>
    Object.assign(Object.create(Visitor.prototype) as Visitor, {
        controls,
        headset: fakeHeadset().headset,
        camera: controls.camera,
        modes: { walk: true, fly: true, airplane: true },
        onLocomotion: () => {},
        ground: { heightAt: () => 0, raycast: () => null },
    } as Record<string, unknown>)
const key = (code: string, shiftKey = false) => ({ code, shiftKey, target: null, preventDefault() {}, stopPropagation() {}, type: 'keydown' }) as unknown as KeyboardEvent
const wheel = (deltaY: number, shiftKey = false) => ({ deltaY, deltaX: 0, shiftKey, preventDefault() {} }) as unknown as WheelEvent

describe('switching abilities off', () => {
    it('stops W moving the visitor, and lets go of a key already held', () => {
        const controls = controlsWith()
        controls.press(key('KeyW'))
        controls.allow({ move: false })
        controls.press(key('KeyW'))
        controls.update(1)
        expect(controls.camera.position.length()).toBe(0)
    })

    it('stops the wheel zooming but leaves it changing the flying speed, and the other way round', () => {
        const controls = controlsWith()
        controls.allow({ zoom: false })
        controls.wheel(wheel(-100))
        expect(controls.zooming).toBe(0)
        controls.wheel(wheel(-100, true))
        expect(controls.speed).toBeGreaterThan(12)

        const other = controlsWith()
        other.allow({ changeSpeed: false })
        other.wheel(wheel(-100, true))
        expect(other.speed).toBe(12)
    })

    it('stops Shift running and Space jumping', () => {
        let jumps = 0
        const controls = controlsWith({ walking: true, body: { groundAt: () => 0, move: () => {}, jump: () => jumps++ } })
        controls.allow({ run: false, jump: false })
        controls.press(key('KeyW', true))
        controls.jump(key('Space'))
        expect(controls.held.has('fast')).toBe(false)
        expect(jumps).toBe(0)
    })

    it('stops a walker turning with the arrows when looking is off, but still lets them step', () => {
        const controls = controlsWith({ walking: true })
        controls.allow({ look: false })
        controls.press(key('ArrowLeft'))
        controls.press(key('KeyW'))
        expect([...controls.held]).toEqual(['forward'])
    })
})

describe('switching ways of getting about off', () => {
    it('refuses a way that is off, and moves a visitor using one to the first still allowed', () => {
        const visitor = visitorWith(controlsWith())
        visitor.allow({ airplane: false })
        expect(visitor.use('airplane')).toBe(false)
        expect(visitor.locomotion).toBe('fly')

        visitor.allow({ fly: false })
        expect(visitor.locomotion).toBe('walk')
        expect(visitor.switchFlyingAndWalking()).toBe(false)
        expect(visitor.allowed).toMatchObject({ walk: true, fly: false, airplane: false, zoom: true })
    })

    it("switches the headset's abilities with the same allow, and says which are on with the rest", () => {
        const visitor = visitorWith(controlsWith())
        visitor.allow({ teleport: false, wristLook: false, zoom: false })
        expect(visitor.headset.abilities).toMatchObject({ teleport: false, wristLook: false, snapTurn: true })
        expect(visitor.controls.abilities).toMatchObject({ zoom: false, move: true })
        expect(visitor.controls.abilities).not.toHaveProperty('teleport')
        expect(visitor.allowed).toMatchObject({ teleport: false, snapTurn: true, step: true, moveWithHands: true, wristLook: false, zoom: false, walk: true })
    })

    it('never leaves a visitor with no way of getting about', () => {
        const visitor = visitorWith(controlsWith())
        expect(() => visitor.allow({ walk: false, fly: false, airplane: false })).toThrow(/at least one way/)
        expect(visitor.allowed.walk).toBe(true)
    })
})
