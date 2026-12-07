// Moving the visitor's camera from a keyboard and mouse, flying or walking. Flying: W and S along the way it looks,
// A and D sideways, Q and E straight down and up. Walking: W, A, S and D over the ground at walking pace, the left and
// right arrows turn where they stand, and Space jumps. Shift goes faster either way. Dragging with the right mouse
// button looks around. Dragging with the wheel held down grabs the world and pulls the camera along it: the spot
// grabbed stays under the pointer, over level ground at its height. The wheel zooms, towards or away from whatever is
// in the middle of the view; with Shift it changes the flying speed. Where the camera can actually go is up to its Body.
//
// In play mode, made for touch screens, dragging with a finger looks around too, two fingers pinch to zoom as the wheel
// does, and a thumb stick on screen moves the camera as the keys do: the further it's pushed, the faster. With a mouse,
// play mode aims as a first-person game does: the pointer is taken, and every movement of the mouse turns the view,
// with no button held, until Esc lets it go and a click takes it again. Where the browser won't give the pointer up,
// moving the mouse over the view aims all the same.
//
// In airplane mode the camera looks straight down from above, north up to start with, as on a map: the keys move it
// over the ground, Q and E down and up, faster the higher it is, and the wheel zooms towards the ground. The left and
// right arrows, or dragging with the right button, turn it round the middle of the view.
//
// Ported from Studio's resources/js/site/fly-controls.js, with its tuning.
import { type Camera, Ray, Raycaster, Vector2, Vector3 } from 'three'
import { Body } from './body.ts'

const LEFT_BUTTON = 0
const WHEEL_BUTTON = 1
const RIGHT_BUTTON = 2

export const DEFAULT_SPEED = 12
const MIN_SPEED = 1
const MAX_SPEED = 400
const SPEED_STEP = 1.2
const FAST = 4
// A brisk walk, in metres a second; Shift runs at FAST times it.
const WALKING_SPEED = 1.75
// A share of the distance to what's in view, for each unit the wheel turns.
const ZOOM_PER_WHEEL = 0.002
// Each pixel two fingers spread or close zooms as far as this much of the wheel: a pinch across a phone's screen, about
// as far as four notches.
const WHEEL_PER_PINCH_PX = 1.5
// Zooming towards the sky, the camera moves as if there were something this far ahead.
const OPEN_SKY_M = 50
// How quickly a zoom eases in: its share of what's left to go, each second.
const ZOOM_EASING = 12
// Radians turned per pixel dragged. A mouse and a finger both turn the view the way they move, and a finger crosses a
// small screen in one swipe.
const LOOK_RATE = 0.0035
const TOUCH_LOOK_RATE = 0.006
// Pushed this far, a thumb stick goes at the usual speed; further, up to four times as fast at its rim.
const STICK_CRUISING = 0.7
const STEEPEST = Math.PI / 2 - 0.01
// Leaving airplane mode, the camera tips up to look ahead and down at the ground it was over.
const AFTER_AIRPLANE_PITCH = -0.6
// In airplane mode, the flying speed holds up to this height over the ground, and grows with it above.
const AIRPLANE_SPEED_HEIGHT_M = 25
// Airplane mode goes at this share of the flying speed, slower to read the map by.
const AIRPLANE_PACE = 0.75
// Radians a second that walking and airplane mode turn, with an arrow key held.
const ARROW_TURN_RATE = Math.PI / 2
// A spot further than this is never grabbed or pulled to, so a pull near the horizon can't fling the camera off.
const FARTHEST_GRAB_M = 2000

export type Direction = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down' | 'fast' | 'turnLeft' | 'turnRight'

const KEYS: Record<string, Direction> = {
    KeyW: 'forward',
    ArrowUp: 'forward',
    KeyS: 'back',
    ArrowDown: 'back',
    KeyA: 'left',
    ArrowLeft: 'left',
    KeyD: 'right',
    ArrowRight: 'right',
    KeyE: 'up',
    KeyQ: 'down',
}
// Walking and in airplane mode, the left and right arrows turn instead.
const TURNING_KEYS: Record<string, Direction> = {
    ArrowLeft: 'turnLeft',
    ArrowRight: 'turnRight',
}

// How far a thumb stick leans right and forward, each from -1 to 1.
export interface Lean {
    right: number
    forward: number
}

export interface Look {
    yaw: number
    pitch: number
}

export const STILL: Lean = Object.freeze({ right: 0, forward: 0 })

// A thumb stick pushed from its middle by dx, dy pixels, y down the screen, with this reach: how far it leans right
// and forward, each from -1 to 1, and never further than its rim.
export function stickLean(dx: number, dy: number, reach: number): Lean {
    const lean = Math.hypot(dx, dy) / reach
    const share = lean > 1 ? 1 / lean : 1
    return { right: (dx / reach) * share, forward: (-dy / reach) * share }
}

// How fast a stick leaning this far goes, as a share of the usual speed.
export function stickPace(lean: number): number {
    const pushed = Math.min(1, lean)
    if (pushed <= STICK_CRUISING) return pushed / STICK_CRUISING
    return 1 + ((pushed - STICK_CRUISING) / (1 - STICK_CRUISING)) * (FAST - 1)
}

// How far to move this frame, given the way the camera faces, the directions held and the thumb stick.
export function flightStep({ yaw, pitch }: Look, held: Set<Direction>, speed: number, seconds: number, stick: Lean = STILL): Vector3 {
    const ahead = new Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
    const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const step = new Vector3()
    step.addScaledVector(ahead, (held.has('forward') ? 1 : 0) - (held.has('back') ? 1 : 0) + stick.forward)
    step.addScaledVector(right, (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0) + stick.right)
    step.y += (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0)
    if (step.lengthSq() === 0) return step
    const lean = Math.hypot(stick.right, stick.forward)
    const pace = (held.has('fast') ? FAST : 1) * (lean > 0 ? stickPace(lean) : 1)
    return step.normalize().multiplyScalar(speed * seconds * pace)
}

// Walking keeps to the ground, whichever way the camera looks.
export function walkingStep({ yaw }: Pick<Look, 'yaw'>, held: Set<Direction>, seconds: number, stick: Lean = STILL): Vector3 {
    const level = new Set([...held].filter((direction) => direction !== 'up' && direction !== 'down'))
    return flightStep({ yaw, pitch: 0 }, level, WALKING_SPEED, seconds, stick)
}

// How far a turn of the wheel moves the camera towards what's in the middle of the view, this far away: a notch of a
// mouse wheel goes a fifth of the way, and nothing ever goes all the way there.
export function zoomStep(distance: number, wheelDelta: number): number {
    return distance * Math.max(-1, Math.min(0.9, -wheelDelta * ZOOM_PER_WHEEL))
}

// Where a ray meets level ground at this height, or null when it doesn't within reach.
export function meetLevel(ray: Ray, height: number): Vector3 | null {
    const distance = (height - ray.origin.y) / ray.direction.y
    if (!(distance > 0) || distance > FARTHEST_GRAB_M) return null
    return ray.at(distance, new Vector3())
}

// How far to move the camera to bring a grabbed spot back under the pointer, whose ray this is, over level ground at
// the spot's height; null when the ray no longer meets that level within reach.
export function pullStep(grabbed: Vector3, ray: Ray): Vector3 | null {
    const reached = meetLevel(ray, grabbed.y)
    return reached && grabbed.clone().sub(reached).setY(0)
}

export function nextSpeed(speed: number, wheelDelta: number): number {
    const faster = wheelDelta < 0
    return Math.min(MAX_SPEED, Math.max(MIN_SPEED, faster ? speed * SPEED_STEP : speed / SPEED_STEP))
}

// Keys typed into a field on the page belong to the field.
function isTyping(event: Event): boolean {
    const target = event.target
    return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}

function inDialog(event: Event): boolean {
    return event.target instanceof HTMLElement && event.target.closest('dialog') !== null
}

interface Point {
    x: number
    y: number
}

type Listener = [EventTarget, string, (event: Event) => void, AddEventListenerOptions?]

// What a visitor may do, each switched on or off by the Experience as it runs. All are on until it says otherwise.
export interface Abilities {
    // W A S D, the arrows, Q and E, and the thumb stick.
    move: boolean
    // Turning the view: the mouse, a finger, or the arrows that turn a walker or airplane mode.
    look: boolean
    // Space, walking.
    jump: boolean
    // Shift, faster.
    run: boolean
    // The wheel and a two-finger pinch, towards what's in the middle of the view.
    zoom: boolean
    // Dragging with the wheel held down, pulling the world along.
    pull: boolean
    // Shift and the wheel, flying faster or slower.
    changeSpeed: boolean
}

export const EVERY_ABILITY: Readonly<Abilities> = Object.freeze({ move: true, look: true, jump: true, run: true, zoom: true, pull: true, changeSpeed: true })

export interface FlyControlsOptions {
    onSpeed?: (speed: number) => void
    // The nearest thing a ray meets, or null for open sky.
    spotAlong?: (ray: Ray) => Vector3 | null
}

export class FlyControls {
    readonly raycaster = new Raycaster()
    onSpeed: (speed: number) => void
    spotAlong: (ray: Ray) => Vector3 | null
    // Metres of zoom still to go, forward or back.
    zooming = 0
    speed = DEFAULT_SPEED
    yaw = 0
    pitch = 0
    held = new Set<Direction>()
    // How far the on-screen thumb stick leans; see stickLean.
    stick: Lean = STILL
    // The pointer looking around, with where it last was, or null.
    lookingWith: (Point & { pointer: number; rate: number }) | null = null
    // The pointer pulling the camera along, with the spot it grabbed, or null.
    grabbing: { pointer: number; spot: Vector3 } | null = null
    // In play mode, where each finger on the view is, and how far apart two of them were last, while pinching.
    fingers = new Map<number, Point>()
    pinching: number | null = null
    // Play mode: a finger or the left button looks around as well.
    dragToLook = false
    // Whether the browser has refused to let the mouse be taken, as one may in a frame or without the focus.
    mouseRefused = false
    enabled = true
    abilities: Abilities = { ...EVERY_ABILITY }
    walking = false
    airplane = false
    body = new Body()
    private readonly listeners: Listener[]

    constructor(
        readonly camera: Camera,
        readonly element: HTMLElement,
        { onSpeed = () => {}, spotAlong = () => null }: FlyControlsOptions = {},
    ) {
        this.onSpeed = onSpeed
        this.spotAlong = spotAlong
        camera.rotation.order = 'YXZ'

        this.listeners = [
            // Caught first, so Space jumps rather than pressing whichever button has the focus.
            [window, 'keydown', (event) => this.jump(event as KeyboardEvent), { capture: true }],
            [window, 'keyup', (event) => this.jump(event as KeyboardEvent), { capture: true }],
            [window, 'keydown', (event) => this.press(event as KeyboardEvent)],
            [window, 'keyup', (event) => this.release(event as KeyboardEvent)],
            [window, 'blur', () => this.held.clear()],
            [element, 'pointerdown', (event) => this.pointerDown(event as PointerEvent)],
            [window, 'pointermove', (event) => this.pointerMove(event as PointerEvent)],
            [window, 'pointerup', (event) => this.pointerUp(event as PointerEvent)],
            [window, 'pointercancel', (event) => this.pointerUp(event as PointerEvent)],
            [document, 'pointerlockerror', () => (this.mouseRefused = true)],
            [element, 'contextmenu', (event) => event.preventDefault()],
            [element, 'wheel', (event) => this.wheel(event as WheelEvent), { passive: false }],
        ]
        for (const [target, type, listener, options] of this.listeners) target.addEventListener(type, listener, options)
    }

    // Switches abilities on or off, letting go at once of whatever one switched off was doing.
    allow(changes: Partial<Abilities>): void {
        Object.assign(this.abilities, changes)
        const { move, look, run, zoom, pull } = this.abilities
        if (!move) {
            for (const direction of Object.values(KEYS)) this.held.delete(direction)
            this.stick = STILL
        }
        if (!run) this.held.delete('fast')
        if (!look) {
            this.held.delete('turnLeft')
            this.held.delete('turnRight')
            this.lookingWith = null
            if (this.mouseLooking()) document.exitPointerLock()
        }
        if (!zoom) [this.zooming, this.pinching] = [0, null]
        if (!pull) this.grabbing = null
    }

    dispose(): void {
        for (const [target, type, listener, options] of this.listeners) target.removeEventListener(type, listener, options)
    }

    // Into airplane mode, looking straight down with north up, or out of it, looking ahead and down.
    setAirplane(airplane: boolean): void {
        this.airplane = airplane
        if (airplane) [this.yaw, this.pitch] = [0, -STEEPEST]
        else this.pitch = AFTER_AIRPLANE_PITCH
        this.applyLook()
    }

    // Points the camera from where it stands towards a spot.
    lookAt(target: Vector3): void {
        const towards = target.clone().sub(this.camera.position)
        this.yaw = Math.atan2(-towards.x, -towards.z)
        this.pitch = Math.atan2(towards.y, Math.hypot(towards.x, towards.z))
        this.applyLook()
    }

    levelOut(): void {
        this.pitch = 0
        this.applyLook()
    }

    press(event: KeyboardEvent): void {
        if (isTyping(event) || event.metaKey || event.ctrlKey) return
        if (event.shiftKey && this.abilities.run) this.held.add('fast')
        const turning = this.turnsWithArrows() ? TURNING_KEYS[event.code] : undefined
        const direction = turning ?? KEYS[event.code]
        if (!direction || !(turning ? this.abilities.look : this.abilities.move)) return
        this.held.add(direction)
        event.preventDefault()
    }

    // Space, walking, jumps as it goes down, and the button with the focus is kept from it both ways. In a dialog, Space
    // is the dialog's.
    jump(event: KeyboardEvent): void {
        if (event.code !== 'Space' || !this.walking || !this.enabled || !this.abilities.jump || isTyping(event) || inDialog(event)) return
        event.preventDefault()
        event.stopPropagation()
        if (event.type === 'keydown' && !event.repeat) this.body.jump()
    }

    release(event: KeyboardEvent): void {
        if (!event.shiftKey) this.held.delete('fast')
        const [moving, turning] = [KEYS[event.code], TURNING_KEYS[event.code]]
        if (moving) this.held.delete(moving)
        if (turning) this.held.delete(turning)
    }

    pointerDown(event: PointerEvent): void {
        if (!this.enabled) return
        if (this.dragToLook && event.pointerType === 'touch') this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (this.fingers.size === 2) {
            if (this.abilities.zoom) this.startPinching()
            return
        }
        if (this.lookingWith || this.grabbing) return
        if (this.dragToLook && event.pointerType === 'mouse' && event.button === LEFT_BUTTON) {
            if (this.abilities.look) this.takeMouse()
            return
        }
        const looks = event.button === RIGHT_BUTTON || (this.dragToLook && event.button === LEFT_BUTTON)
        if (event.button === WHEEL_BUTTON && this.abilities.pull) this.startGrabbing(event)
        else if (looks && this.abilities.look) this.startLooking(event)
    }

    pointerMove(event: PointerEvent): void {
        if (this.fingers.has(event.pointerId)) this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (this.pinching !== null && this.fingers.has(event.pointerId)) {
            this.pinch()
            return
        }
        if (this.aimsWith(event)) {
            if (this.abilities.look) this.turnBy(event.movementX, event.movementY, LOOK_RATE)
            return
        }
        if (this.lookingWith?.pointer === event.pointerId) this.look(event)
        if (this.grabbing?.pointer === event.pointerId) this.pull(event)
    }

    pointerUp(event: PointerEvent): void {
        if (this.lookingWith?.pointer === event.pointerId) this.lookingWith = null
        if (this.grabbing?.pointer === event.pointerId) this.grabbing = null
        this.fingers.delete(event.pointerId)
        if (this.fingers.size < 2) this.pinching = null
    }

    // A second finger down stops the first looking round, and the two pinch to zoom as the wheel does.
    startPinching(): void {
        this.lookingWith = null
        this.pinching = this.spread()
    }

    pinch(): void {
        const spread = this.spread()
        this.zoomBy((this.pinching! - spread) * WHEEL_PER_PINCH_PX)
        this.pinching = spread
    }

    spread(): number {
        const [one, other] = [...this.fingers.values()] as [Point, Point]
        return Math.hypot(one.x - other.x, one.y - other.y)
    }

    // Takes the mouse to aim with in play mode, as a click or the press of a button that starts playing can.
    takeMouse(): void {
        if (!this.canTakeMouse() || this.mouseLooking()) return
        this.element.requestPointerLock()?.catch?.(() => (this.mouseRefused = true))
    }

    // Whether a movement of the pointer aims: the mouse taken or, where the browser refused it, the mouse in play mode.
    aimsWith(event: PointerEvent): boolean {
        if (this.mouseLooking()) return true
        return this.dragToLook && this.mouseRefused && event.pointerType === 'mouse' && !this.lookingWith
    }

    canTakeMouse(): boolean {
        return !this.mouseRefused && typeof this.element?.requestPointerLock === 'function'
    }

    // Whether the mouse has been taken to look around with, in play mode.
    mouseLooking(): boolean {
        return Boolean(this.element) && globalThis.document?.pointerLockElement === this.element
    }

    startLooking(event: PointerEvent): void {
        const rate = event.pointerType === 'touch' ? TOUCH_LOOK_RATE : LOOK_RATE
        this.lookingWith = { pointer: event.pointerId, x: event.clientX, y: event.clientY, rate }
        this.element.setPointerCapture?.(event.pointerId)
    }

    // Measured from where the pointer last was, since a finger's movementX isn't given everywhere.
    look(event: PointerEvent): void {
        const looking = this.lookingWith!
        this.turnBy(event.clientX - looking.x, event.clientY - looking.y, looking.rate)
        Object.assign(looking, { x: event.clientX, y: event.clientY })
    }

    // In airplane mode the camera keeps looking straight down, and only turns.
    turnBy(across: number, down: number, rate: number): void {
        this.yaw -= across * rate
        if (!this.airplane) this.pitch = Math.max(-STEEPEST, Math.min(STEEPEST, this.pitch - down * rate))
        this.applyLook()
    }

    // Grabs whatever is under the pointer or, over open sky, the ground below the camera's level.
    startGrabbing(event: PointerEvent): void {
        // Pressing the wheel would otherwise start the browser scrolling the page on its own.
        event.preventDefault()
        const ray = this.rayThrough(event)
        const { x, z } = this.camera.position
        const spot = this.spotAlong(ray) ?? meetLevel(ray, this.body.groundAt(x, z))
        if (!spot || spot.distanceTo(ray.origin) > FARTHEST_GRAB_M) return
        this.grabbing = { pointer: event.pointerId, spot }
        this.element.setPointerCapture?.(event.pointerId)
    }

    pull(event: PointerEvent): void {
        const step = pullStep(this.grabbing!.spot, this.rayThrough(event))
        if (step) this.body.move(this.camera.position, step, 0, this.walking)
    }

    rayThrough(event: Pick<PointerEvent, 'clientX' | 'clientY'>): Ray {
        const bounds = this.element.getBoundingClientRect()
        const pointer = new Vector2(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1)
        this.raycaster.setFromCamera(pointer, this.camera)
        return this.raycaster.ray.clone()
    }

    wheel(event: WheelEvent): void {
        if (!this.enabled) return
        event.preventDefault()
        // Holding Shift turns a mouse's wheel sideways on some systems.
        const delta = event.deltaY || event.deltaX
        if (!event.shiftKey) {
            if (this.abilities.zoom) this.zoomBy(delta)
            return
        }
        if (this.walking || !this.abilities.changeSpeed) return
        this.speed = nextSpeed(this.speed, delta)
        this.onSpeed(this.speed)
    }

    // Towards whatever is in the middle of the view, or away from it, by so much of a wheel's turn.
    zoomBy(wheelDelta: number): void {
        const spot = this.spotAlong(new Ray(this.camera.position.clone(), this.camera.getWorldDirection(new Vector3())))
        this.zooming += zoomStep(spot?.distanceTo(this.camera.position) ?? OPEN_SKY_M, wheelDelta)
    }

    applyLook(): void {
        this.camera.rotation.set(this.pitch, this.yaw, 0)
    }

    // Over the ground, as if level, whichever way the camera looks; faster the higher it is, so the map pans at the
    // same pace on screen.
    airplaneStep(seconds: number, stick: Lean = this.stick): Vector3 {
        const { x, y, z } = this.camera.position
        const height = y - this.body.groundAt(x, z)
        return flightStep({ yaw: this.yaw, pitch: 0 }, this.held, this.speed * AIRPLANE_PACE * Math.max(1, height / AIRPLANE_SPEED_HEIGHT_M), seconds, stick)
    }

    // This frame's share of the zoom still to go, along the way the camera looks; walking, along the ground.
    zoomPiece(seconds: number): Vector3 {
        const piece = Math.abs(this.zooming) < 0.01 ? this.zooming : this.zooming * Math.min(1, seconds * ZOOM_EASING)
        this.zooming -= piece
        const ahead = this.camera.getWorldDirection(new Vector3())
        if (this.walking) ahead.setY(0).normalize()
        return ahead.multiplyScalar(piece)
    }

    turnsWithArrows(): boolean {
        return this.walking || this.airplane
    }

    // A walker turns where they stand; airplane mode turns round the middle of the view, which is straight below.
    turn(seconds: number): void {
        const turning = (this.held.has('turnLeft') ? 1 : 0) - (this.held.has('turnRight') ? 1 : 0)
        if (turning === 0) return
        this.yaw += turning * ARROW_TURN_RATE * seconds
        this.applyLook()
    }

    update(seconds: number): void {
        if (!this.enabled) return
        if (this.turnsWithArrows() && this.abilities.look) this.turn(seconds)
        const stick = this.abilities.move ? this.stick : STILL
        const step = this.walking ? walkingStep(this, this.held, seconds, stick) : this.airplane ? this.airplaneStep(seconds, stick) : flightStep(this, this.held, this.speed, seconds, stick)
        step.add(this.zoomPiece(seconds))
        this.body.move(this.camera.position, step, seconds, this.walking)
    }
}
