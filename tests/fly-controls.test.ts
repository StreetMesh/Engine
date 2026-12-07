// Ported from Studio's resources/js/site/__tests__/fly-controls.test.mjs: the keys, the pointer, the wheel, the thumb
// stick and airplane mode move the camera as Studio's do. Node has no DOM, so each test stands up only the parts of
// FlyControls it needs, and hands it plain objects for events.
import { PerspectiveCamera, Ray, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { type Direction, EVERY_ABILITY, FlyControls, flightStep, meetLevel, nextSpeed, pullStep, stickLean, stickPace, walkingStep, zoomStep } from '../src/visitor/fly-controls.ts'

const close = (vector: Vector3, [x, y, z]: [number, number, number]) => Math.abs(vector.x - x) < 1e-9 && Math.abs(vector.y - y) < 1e-9 && Math.abs(vector.z - z) < 1e-9

// FlyControls without its constructor, which listens on the window: only the fields given.
const controlsWith = (fields: Record<string, unknown>) => Object.assign(Object.create(FlyControls.prototype) as FlyControls, { abilities: { ...EVERY_ABILITY } }, fields)
const pointer = (event: object) => event as PointerEvent
const key = (code: string) => ({ code, target: null, preventDefault() {} }) as unknown as KeyboardEvent
const levelBody = { groundAt: () => 0, move: (position: Vector3, step: Vector3) => position.add(step) }
const pageless = globalThis as { HTMLElement?: unknown; document?: unknown }

it('W flies the way the camera looks, which starts north', () => {
    expect(close(flightStep({ yaw: 0, pitch: 0 }, new Set(['forward']), 10, 1), [0, 0, -10])).toBe(true)
})

it('looking down, W dives towards the ground', () => {
    const step = flightStep({ yaw: 0, pitch: -Math.PI / 4 }, new Set(['forward']), 10, 1)
    expect(step.y < 0 && step.z < 0).toBe(true)
})

it('D slides right without climbing, and E rises straight up', () => {
    expect(close(flightStep({ yaw: 0, pitch: 0.5 }, new Set(['right']), 10, 1), [10, 0, 0])).toBe(true)
    expect(close(flightStep({ yaw: 1, pitch: 0.5 }, new Set(['up']), 10, 1), [0, 10, 0])).toBe(true)
})

it('two keys together fly no faster than one, and Shift flies faster', () => {
    expect(flightStep({ yaw: 0, pitch: 0 }, new Set(['forward', 'right']), 10, 1).length()).toBeCloseTo(10, 9)
    expect(flightStep({ yaw: 0, pitch: 0 }, new Set(['forward', 'fast']), 10, 1).length()).toBeCloseTo(40, 9)
})

it('scrolling up speeds up, within limits', () => {
    expect(nextSpeed(10, -100)).toBeGreaterThan(10)
    expect(nextSpeed(10, 100)).toBeLessThan(10)
    expect(nextSpeed(1, 100)).toBe(1)
})

it('a notch of the wheel zooms a fifth of the way in or out, and never all the way in', () => {
    expect(zoomStep(100, -100)).toBe(20)
    expect(zoomStep(100, 100)).toBe(-20)
    expect(zoomStep(100, -10000)).toBe(90)
})

it('airplane mode looks straight down, north up, only turns, and moves over the ground faster the higher it is', () => {
    const camera = new PerspectiveCamera()
    camera.rotation.order = 'YXZ'
    camera.position.set(0, 100, 0)
    const controls = controlsWith({
        camera, element: {}, yaw: 1, pitch: 0, speed: 10, held: new Set(['forward']), zooming: 0, walking: false, enabled: true, lookingWith: null, grabbing: null, fingers: new Map(), pinching: null,
        body: levelBody,
    })
    controls.setAirplane(true)

    const looking = new Vector3(0, 0, -1).applyEuler(camera.rotation)
    expect(looking.y, 'straight down').toBeLessThan(-0.99)
    const mouse = { button: 2, pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 }
    controls.pointerDown(pointer(mouse))
    controls.pointerMove(pointer({ ...mouse, clientX: 50, clientY: 300 }))
    controls.pointerUp(pointer(mouse))
    expect(controls.yaw, 'a right-drag turns it').toBeGreaterThan(0)
    expect(new Vector3(0, 0, -1).applyEuler(camera.rotation).y, 'still straight down').toBeLessThan(-0.99)
    controls.yaw = 0
    controls.applyLook()

    // 100 m up is four times the height the speed holds to, so forward goes three quarters of 40 m in a second, north
    // and level.
    controls.update(1)
    expect(close(camera.position, [0, 100, -30])).toBe(true)

    // E climbs and Q comes down, still looking straight down, at the same pace as the keys move over the ground.
    controls.held = new Set<Direction>(['up'])
    controls.update(1)
    expect(close(camera.position, [0, 130, -30])).toBe(true)
    controls.held = new Set<Direction>(['down'])
    controls.update(1)
    expect(camera.position.y, 'from 130 m up, a second of Q comes down 39 m').toBeCloseTo(91, 9)
    expect(new Vector3(0, 0, -1).applyEuler(camera.rotation).y).toBeLessThan(-0.99)

    controls.setAirplane(false)
    expect(new Vector3(0, 0, -1).applyEuler(camera.rotation).y).toBeGreaterThan(-0.99)
})

it('in airplane mode the left and right arrows turn rather than slide, and let go turn nothing', () => {
    const camera = new PerspectiveCamera()
    const controls = controlsWith({ camera, yaw: 0, pitch: 0, held: new Set(), airplane: true })
    // Node has no DOM, so nothing here is a field being typed into.
    pageless.HTMLElement ??= class {}

    controls.press(key('ArrowLeft'))
    expect([...controls.held]).toEqual(['turnLeft'])
    controls.turn(0.5)
    expect(controls.yaw, 'a quarter turn a second, to the left').toBeCloseTo(Math.PI / 4, 9)
    controls.release(key('ArrowLeft'))
    controls.turn(0.5)
    expect(controls.yaw).toBeCloseTo(Math.PI / 4, 9)

    controls.airplane = false
    controls.press(key('ArrowLeft'))
    expect([...controls.held]).toEqual(['left'])
})

it('walking, the left and right arrows turn where the walker stands rather than step sideways; flying, they slide', () => {
    const camera = new PerspectiveCamera()
    const controls = controlsWith({ camera, yaw: 0, pitch: 0, held: new Set(), walking: true, airplane: false })
    pageless.HTMLElement ??= class {}

    controls.press(key('ArrowRight'))
    expect([...controls.held]).toEqual(['turnRight'])
    controls.turn(1)
    expect(controls.yaw, 'a quarter turn a second, to the right').toBeCloseTo(-Math.PI / 2, 9)
    controls.release(key('ArrowRight'))

    controls.press(key('KeyA'))
    expect([...controls.held], 'A still steps to the left').toEqual(['left'])
    controls.release(key('KeyA'))

    controls.walking = false
    controls.press(key('ArrowRight'))
    expect([...controls.held]).toEqual(['right'])
})

it('a ray meets level ground ahead of it, but not behind, beside or too far off', () => {
    const down = new Ray(new Vector3(0, 10, 0), new Vector3(0, -1, 1).normalize())
    expect(close(meetLevel(down, 0)!, [0, 0, 10])).toBe(true)
    expect(meetLevel(down, 20)).toBeNull()
    expect(meetLevel(new Ray(new Vector3(0, 10, 0), new Vector3(0, 0, 1)), 0)).toBeNull()
    expect(meetLevel(new Ray(new Vector3(0, 10, 0), new Vector3(0, -0.001, 1).normalize()), 0)).toBeNull()
})

it('pulling a grabbed spot moves the camera level, by as much as the spot slid out from under the pointer', () => {
    const grabbed = new Vector3(0, 0, 10)
    const ray = new Ray(new Vector3(0, 10, 0), new Vector3(4, -10, 10).normalize())
    expect(close(pullStep(grabbed, ray)!, [-4, 0, 0])).toBe(true)
    expect(pullStep(grabbed, new Ray(new Vector3(0, 10, 0), new Vector3(0, 1, 0)))).toBeNull()
})

it('dragging with the wheel held down keeps the grabbed ground under the pointer', () => {
    const camera = new PerspectiveCamera(60, 1)
    camera.rotation.order = 'YXZ'
    camera.position.set(0, 50, 0)
    const element = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }), setPointerCapture() {} }
    const controls = controlsWith({
        camera, element, raycaster: new Raycaster(), yaw: 0, pitch: -1, enabled: true, walking: false, lookingWith: null, grabbing: null, fingers: new Map(), pinching: null,
        spotAlong: (ray: Ray) => meetLevel(ray, 0),
        body: levelBody,
    })
    controls.applyLook()
    camera.updateMatrixWorld()
    const wheel = { button: 1, pointerId: 3, pointerType: 'mouse', clientX: 200, clientY: 300, preventDefault() {} }

    controls.pointerDown(pointer(wheel))
    const grabbed = controls.grabbing!.spot.clone()
    controls.pointerMove(pointer({ ...wheel, clientX: 120, clientY: 220 }))
    camera.updateMatrixWorld()
    const under = meetLevel(controls.rayThrough({ clientX: 120, clientY: 220 }), 0)!
    expect(under.distanceTo(grabbed), 'the spot is still under the pointer').toBeLessThan(1e-6)
    expect(camera.position.y, 'level').toBe(50)
    expect(controls.lookingWith, 'the wheel no longer looks around').toBeNull()

    controls.pointerUp(pointer(wheel))
    expect(controls.grabbing).toBeNull()
})

it('a thumb stick leans as far as the finger is from its middle, up the screen forward, and no further than its rim', () => {
    expect(stickLean(15, -20, 50)).toEqual({ right: 0.3, forward: 0.4 })
    const pastTheRim = stickLean(0, 200, 50)
    expect(pastTheRim.forward).toBe(-1)
    expect(Math.hypot(...Object.values(stickLean(80, 80, 50)))).toBeCloseTo(1, 9)
})

it('a stick pushed most of the way goes at the usual speed, gently short of that, and four times as fast at its rim', () => {
    expect(stickPace(0.35)).toBe(0.5)
    expect(stickPace(0.7)).toBeCloseTo(1, 9)
    expect(stickPace(1)).toBe(4)
    expect(stickPace(3)).toBe(4)
})

it('the stick walks the way the walker faces, at its pace', () => {
    const step = walkingStep({ yaw: 0 }, new Set(), 1, { right: 0, forward: 0.35 })
    expect(close(step, [0, 0, -0.875])).toBe(true)
})

it('a walker goes 1.75 m a second, and runs at four times that', () => {
    expect(close(walkingStep({ yaw: 0 }, new Set(['forward']), 1), [0, 0, -1.75])).toBe(true)
    expect(close(walkingStep({ yaw: 0 }, new Set(['forward', 'fast']), 1), [0, 0, -7])).toBe(true)
})

it('in play mode a click takes the mouse, and then moving it looks around without a button held', () => {
    const camera = new PerspectiveCamera()
    camera.rotation.order = 'YXZ'
    const page = { pointerLockElement: null as unknown }
    const element = { requestPointerLock: () => (page.pointerLockElement = element) }
    pageless.document = page
    const controls = controlsWith({ camera, element, yaw: 0, pitch: 0, enabled: true, airplane: false, lookingWith: null, grabbing: null, fingers: new Map(), pinching: null, dragToLook: true })

    controls.pointerDown(pointer({ button: 0, pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 }))
    expect(controls.mouseLooking()).toBe(true)
    expect(controls.lookingWith).toBeNull()

    controls.pointerMove(pointer({ pointerId: 1, movementX: 100, movementY: 50, clientX: 100, clientY: 100 }))
    expect(controls.yaw < 0 && controls.pitch < 0, `yaw ${controls.yaw}, pitch ${controls.pitch}`).toBe(true)
    delete pageless.document
})

it('in play mode, where the browser will not give up the mouse, moving it aims all the same, with no button held', () => {
    const camera = new PerspectiveCamera()
    camera.rotation.order = 'YXZ'
    const element = { requestPointerLock() {}, setPointerCapture() {} }
    const controls = controlsWith({ camera, element, yaw: 0, pitch: 0, enabled: true, airplane: false, lookingWith: null, grabbing: null, fingers: new Map(), pinching: null, dragToLook: true, mouseRefused: true })

    controls.pointerDown(pointer({ button: 0, pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 }))
    expect(controls.lookingWith).toBeNull()
    controls.pointerMove(pointer({ pointerId: 1, pointerType: 'mouse', movementX: 100, movementY: 0, clientX: 200, clientY: 100 }))
    expect(controls.yaw, `yaw ${controls.yaw}`).toBeLessThan(0)
})

it('in play mode a finger dragged across looks around, and lifting it stops', () => {
    const camera = new PerspectiveCamera()
    camera.rotation.order = 'YXZ'
    const controls = controlsWith({ camera, element: {}, yaw: 0, pitch: 0, enabled: true, airplane: false, lookingWith: null, grabbing: null, fingers: new Map(), pinching: null, dragToLook: false })
    const finger = { button: 0, pointerId: 7, pointerType: 'touch', clientX: 100, clientY: 100, preventDefault() {} }

    controls.pointerDown(pointer(finger))
    expect(controls.lookingWith, 'not outside play mode').toBeNull()

    controls.dragToLook = true
    controls.pointerDown(pointer(finger))
    controls.pointerMove(pointer({ ...finger, pointerId: 8, clientX: 300 }))
    expect(controls.yaw, 'another finger turns nothing').toBe(0)
    controls.pointerMove(pointer({ ...finger, clientX: 150 }))
    expect(controls.yaw, 'dragged right, the view turns right, as a mouse turns it').toBeLessThan(0)
    controls.pointerUp(pointer(finger))
    expect(controls.lookingWith).toBeNull()
})

it('in play mode two fingers spread apart zoom in, pinched together zoom out, and stop the first finger looking', () => {
    const camera = new PerspectiveCamera()
    camera.rotation.order = 'YXZ'
    const controls = controlsWith({
        camera, element: {}, yaw: 0, pitch: 0, enabled: true, airplane: false, lookingWith: null, grabbing: null, fingers: new Map(), pinching: null, dragToLook: true, zooming: 0,
        spotAlong: () => null,
    })
    const one = { button: 0, pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 300 }
    const other = { ...one, pointerId: 2, clientX: 200 }

    controls.pointerDown(pointer(one))
    controls.pointerDown(pointer(other))
    expect(controls.lookingWith).toBeNull()
    controls.pointerMove(pointer({ ...other, clientX: 300 }))
    expect(controls.zooming, 'spread apart, in').toBeGreaterThan(0)
    expect(controls.yaw, 'and no looking round').toBe(0)

    controls.zooming = 0
    controls.pointerMove(pointer({ ...one, clientX: 250 }))
    expect(controls.zooming, 'pinched together, out').toBeLessThan(0)

    controls.pointerUp(pointer(other))
    expect(controls.pinching).toBeNull()
    controls.zooming = 0
    controls.pointerMove(pointer({ ...one, clientX: 100 }))
    expect(controls.zooming, 'one finger left pinches nothing').toBe(0)
})
