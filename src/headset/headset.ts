// Standing in an Experience in a headset, life size: walk around in your room, and teleport and turn to go further.
// With controllers, push a stick forward to aim the arc and let it go to land there, flick it left or right to turn and
// back to step back. Hands move the way Quest's own microgestures do (hand-locomotion.ts): curl the hand, tap the thumb
// on the side of the index finger to bring up the arc and again to go, and swipe the thumb along the finger to turn or
// step. Turns and teleports go about the head, wherever it is in the room. Looking at the back of a wrist as at a
// watch tells the Experience (wrist-gesture.ts). Each of these an Experience can switch off as it runs (allow).
//
// Ported from Studio's resources/js/xr/headset.js, which follows OrchestrateXR's headset player, less its menu of
// light and weather and its hints: the Engine draws no UI, so those are an Experience's to add.
//
// The world is moved by offsetting the reference space rather than by moving a rig the camera sits in, so the
// camera, the controllers, the hands and their joints all stay in world coordinates.
import * as THREE from 'three'
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js'
import type { Body } from '../visitor/body.ts'
import { ButtonEdges, STICK_RELEASE, StickFlicks, stickAxes, SWIPE_BACKWARD, SWIPE_FORWARD, SWIPE_LEFT, SWIPE_RIGHT, THUMB_TAP } from './controller-input.ts'
import { LocomotionMode, palmTilt, type HandRequest, type Swipe } from './hand-locomotion.ts'
import { HandMeshes, INPUT_PROFILES_PATH } from './hand-meshes.ts'
import { aimFrom, FistGate, POSE_JOINTS, type HandPose } from './hand-pose.ts'
import { PlayerRig, type Point } from './player-rig.ts'
import { TeleportArc, throwSpeed, type ArcGround, type Landing } from './teleport-arc.ts'
import { palmNormal, palmTowardEyes, WristGesture } from './wrist-gesture.ts'

// local-floor puts the floor of the real room at height zero, so standing on the ground feels right.
const SESSION_INIT: XRSessionInit = { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] }
const SNAP_TURN = (45 * Math.PI) / 180
// A step, forward or back, as Meta's own back step: about one stride.
const STEP_M = 0.8
// A step goes up a curb or a stair this high, and no higher.
const STEP_UP_M = 0.5
// Where a step looks for a wall in the way: about chest height.
const CHEST_M = 1.2
// Two hands and two controllers can be tracked at once.
const INPUT_SLOTS = 4
// Close enough for your own hands. Three.js takes this from the camera, whose flat-screen value is far too large.
const NEAR_M = 0.08

// A hand with its palm toward the eyes is making the headset's own menu gesture, not pointing. Two limits, so a hand
// near the line doesn't flicker.
const PALM_TOWARD_EYES = 0.5
const PALM_TURNED_AWAY = 0.3

const eye = new THREE.Vector3()
const ahead = new THREE.Vector3(0, 0, -1)

// What a visitor may do in a headset, each switched on or off by the Experience as it runs. All are on until it says
// otherwise.
export interface HeadsetAbilities {
    // Aiming the arc, with a stick or a hand, and landing where it comes down.
    teleport: boolean
    // Turning 45° at a flick of the stick or a swipe of the thumb.
    snapTurn: boolean
    // A stride forward or back, at a flick of the stick or a swipe of the thumb.
    step: boolean
    // Moving with tracked hands at all, as opposed to with controllers.
    moveWithHands: boolean
    // Looking at the back of a wrist as at a watch, which tells the Experience (Visitor.onWristLook).
    wristLook: boolean
}

export const EVERY_HEADSET_ABILITY: Readonly<HeadsetAbilities> = Object.freeze({ teleport: true, snapTurn: true, step: true, moveWithHands: true, wristLook: true })

// Where to stand: the floor's height under the head, and the heading to face, as PlayerRig measures it.
export interface Standing extends Point {
    heading: number
}

// What the headset asks of the world it stands the person in. The Visitor gives it, so a headset stands on the same
// ground, bumps into the same models and lands on the same things as walking does.
export interface HeadsetWorld {
    // Where to stand the person at first, and again whenever the visitor is put somewhere new.
    start(): Standing
    // The ground's height and slope, which the arc comes down on.
    ground: ArcGround
    // What a teleport can land on besides the ground.
    landing(): Landing[]
    // How far a teleport aimed at 45° carries, in meters.
    reach(): number
    // The visitor as something solid: what a step stands on and is stopped by.
    body: Body
    // Walking, a step lands on whatever is underfoot; flying, it holds its height unless something is in the way.
    walking(): boolean
    onStart(): void
    onEnd(): void
    onWristLook(): void
}

export interface HeadsetOptions {
    renderer: THREE.WebGLRenderer
    scene: THREE.Scene
    camera: THREE.PerspectiveCamera
    world: HeadsetWorld
}

interface Aim {
    origin: THREE.Vector3
    direction: THREE.Vector3
}

// A controller or a tracked hand, and what it's doing.
interface Input {
    controller: THREE.XRTargetRaySpace
    source: XRInputSource
    hand: THREE.XRHandSpace | null
    arc: TeleportArc
    locomotion: LocomotionMode
    fist: FistGate
    stick: StickFlicks
    tap: ButtonEdges
    swipes: Record<Swipe, ButtonEdges>
    aiming: boolean
    aim: Aim | null
    palmTowardEyes: boolean
}

// The camera as it was on the flat screen, put back on leaving.
interface Saved {
    position: THREE.Vector3
    quaternion: THREE.Quaternion
    near: number
    fov: number
}

export class Headset {
    readonly abilities: HeadsetAbilities = { ...EVERY_HEADSET_ABILITY }
    // Where the controllers' and hands' models are found; see INPUT_PROFILES_PATH.
    inputProfiles = INPUT_PROFILES_PATH
    private readonly renderer: THREE.WebGLRenderer
    private readonly scene: THREE.Scene
    private readonly camera: THREE.PerspectiveCamera
    private readonly world: HeadsetWorld
    private session: XRSession | null = null
    private baseSpace: XRReferenceSpace | null = null
    private readonly inputs = new Map<THREE.XRTargetRaySpace, Input>()
    private slots: (() => void)[] = []
    private rig = new PlayerRig()
    // Where to stand the person on the next frame, or null once they stand there. Taken from the world at once, as the
    // camera is the head's once the headset draws.
    private standAt: Standing | null = null
    private saved: Saved | null = null
    private shadowsFollowed = false
    private wristGesture: WristGesture | null = null
    private audio: AudioContext | null = null
    private frame = 0
    private movedInFrame = -1
    private lastUpdate: number | undefined
    private seconds = 0
    // What a teleport can land on, found once a frame and only while one is aimed.
    private landing: Landing[] | null = null
    private readonly handleSessionStart = () => this.start()
    private readonly handleSessionEnd = () => this.finish()

    constructor({ renderer, scene, camera, world }: HeadsetOptions) {
        this.renderer = renderer
        this.scene = scene
        this.camera = camera
        this.world = world
        renderer.xr.addEventListener('sessionstart', this.handleSessionStart)
        renderer.xr.addEventListener('sessionend', this.handleSessionEnd)
    }

    // Whether this browser has a headset to stand in.
    async available(): Promise<boolean> {
        try {
            return !!(await navigator.xr?.isSessionSupported('immersive-vr'))
        } catch {
            return false
        }
    }

    get presenting(): boolean {
        return this.session !== null
    }

    // Switches abilities on or off, putting away at once whatever one switched off was doing.
    allow(changes: Partial<HeadsetAbilities>): void {
        Object.assign(this.abilities, changes)
        const { teleport, moveWithHands, wristLook } = this.abilities
        for (const input of this.inputs.values()) {
            const handStopped = input.hand !== null && !moveWithHands
            if (handStopped) input.locomotion = new LocomotionMode()
            if (!teleport || handStopped) {
                input.aiming = false
                input.aim = null
                input.arc.hide()
            }
        }
        if (!wristLook) this.wristGesture?.cancel()
    }

    // Call straight from a click or a tap: a browser opens a session only inside a user gesture.
    async enter(): Promise<boolean> {
        if (!navigator.xr || this.session) return false
        // Sound can only start from a user gesture too.
        this.audio ??= new AudioContext()
        this.renderer.xr.enabled = true
        this.renderer.xr.setReferenceSpaceType('local-floor')
        try {
            const session = await navigator.xr.requestSession('immersive-vr', SESSION_INIT)
            await this.renderer.xr.setSession(session)
            return true
        } catch (error) {
            console.warn('Could not start a headset session', error)
            return false
        }
    }

    async leave(): Promise<void> {
        await this.session?.end().catch(() => {})
    }

    // Stands the person where the world's start says now, on the next frame, as when the visitor is put somewhere new.
    placeAgain(): void {
        this.standAt = this.world.start()
    }

    // Sets the person down on whatever is under them, as on landing from flying.
    land(): void {
        const head = this.headInRoom()
        if (this.standAt || !head) return
        const standing = this.rig.toWorld(head.position)
        this.teleportTo({ x: standing.x, y: this.floorUnder(standing.x, standing.z, this.rig.position.y), z: standing.z }, head)
    }

    // Per frame, before rendering.
    update(now: number): void {
        if (!this.session) return
        const head = this.headInRoom()
        if (!head) return
        if (this.standAt) {
            this.placeAt(this.standAt, head)
            return
        }
        this.camera.getWorldPosition(eye)
        this.frame++
        this.landing = null
        this.seconds = this.lastUpdate === undefined ? 0 : Math.min((now - this.lastUpdate) / 1000, 0.1)
        this.lastUpdate = now

        for (const input of this.inputs.values()) {
            if (input.hand) this.readHand(input, head, now)
            else this.readController(input, head)
            this.updateArc(input)
        }

        if (!this.abilities.wristLook) return
        const busy = [...this.inputs.values()].some((input) => input.aiming)
        this.wristGesture?.update(busy ? null : this.renderer.xr.getFrame(), this.renderer.xr.getReferenceSpace(), this.session.inputSources, this.camera, now)
    }

    dispose(): void {
        void this.leave()
        this.renderer.xr.removeEventListener('sessionstart', this.handleSessionStart)
        this.renderer.xr.removeEventListener('sessionend', this.handleSessionEnd)
    }

    private start(): void {
        this.session = this.renderer.xr.getSession()
        this.baseSpace = this.renderer.xr.getReferenceSpace()
        this.placeAgain()
        this.rig = new PlayerRig()
        this.saved = {
            position: this.camera.position.clone(),
            quaternion: this.camera.quaternion.clone(),
            near: this.camera.near,
            fov: this.camera.fov,
        }
        this.camera.near = NEAR_M
        this.camera.updateProjectionMatrix()
        // The buildings and the sun stand still in a headset, so the shadows only need drawing when the light changes.
        this.shadowsFollowed = this.renderer.shadowMap.autoUpdate
        this.renderer.shadowMap.autoUpdate = false
        this.renderer.shadowMap.needsUpdate = true

        this.wristGesture = new WristGesture({
            onFire: () => this.world.onWristLook(),
            playTone: (frequency, seconds) => this.playTone(frequency, seconds),
        })
        this.attachInputs()
        this.world.onStart()
    }

    private finish(): void {
        this.detachInputs()
        this.wristGesture = null
        this.session = null
        this.baseSpace = null
        this.lastUpdate = undefined
        this.renderer.shadowMap.autoUpdate = this.shadowsFollowed
        this.renderer.shadowMap.needsUpdate = true
        if (this.saved) {
            this.camera.position.copy(this.saved.position)
            this.camera.quaternion.copy(this.saved.quaternion)
            this.camera.near = this.saved.near
            this.camera.fov = this.saved.fov
            this.camera.updateProjectionMatrix()
        }
        this.world.onEnd()
    }

    private headInRoom(): XRRigidTransform | null {
        if (!this.baseSpace) return null
        return this.renderer.xr.getFrame()?.getViewerPose(this.baseSpace)?.transform ?? null
    }

    private placeAt(start: Standing, head: XRRigidTransform): void {
        this.rig = new PlayerRig()
        this.rig.face(start.heading, lookingAlong(head), head.position)
        this.rig.teleport(start, head.position)
        this.applyRig()
        this.standAt = null
    }

    private applyRig(): void {
        const { position, orientation } = this.rig.originOffset()
        this.renderer.xr.setReferenceSpace(this.baseSpace!.getOffsetReferenceSpace(new XRRigidTransform(position, orientation)))
        // The hands were read where the person stood before; the arc waits a frame for where they stand now.
        this.movedInFrame = this.frame
    }

    private teleportTo(target: Point, head: XRRigidTransform): void {
        this.rig.teleport(target, head.position)
        this.applyRig()
        this.playTone(880, 0.07)
    }

    private turn(angle: number, head: XRRigidTransform): void {
        this.rig.turn(angle, head.position)
        this.applyRig()
        this.playTone(520, 0.05)
    }

    private readHand(input: Input, head: XRRigidTransform, now: number): void {
        const gamepad = input.source.gamepad
        const positions = this.jointsAt(input.hand)
        const palm = this.watchPalm(input, positions)

        const held = input.fist.update(positions && !input.palmTowardEyes ? positions : null, now)

        // Read every frame so an edge can't be missed, nor one from while moving by hand was off be taken late.
        const tapped = input.tap.pressed(gamepad)
        const swipes = (Object.entries(input.swipes) as [Swipe, ButtonEdges][]).map(([way, edges]) => edges.pressed(gamepad) && way)
        const swiped = swipes.find((way) => way !== false) || null
        if (!this.abilities.moveWithHands) return

        const request = input.locomotion.update({ held, tapped, swiped, tilt: palm ? palmTilt(palm) : null })
        this.move(request, input, head)

        input.aiming = input.locomotion.active && this.abilities.teleport
        if (input.aiming && positions) {
            const { origin, direction } = aimFrom(positions)
            input.aim = { origin: new THREE.Vector3(origin.x, origin.y, origin.z), direction: new THREE.Vector3(direction.x, direction.y, direction.z) }
        }
    }

    private move(request: HandRequest | null, input: Input, head: XRRigidTransform): void {
        const { teleport, snapTurn, step } = this.abilities
        if (request === 'start') this.playTone(660, 0.06)
        if (request === 'stop') this.playTone(440, 0.06)
        if (request === 'teleport' && teleport && input.arc.valid) this.teleportTo(input.arc.target, head)
        if (request === 'turn-left' && snapTurn) this.turn(SNAP_TURN, head)
        if (request === 'turn-right' && snapTurn) this.turn(-SNAP_TURN, head)
        if (request === 'step-forward' && step) this.step(1, head)
        if (request === 'step-back' && step) this.step(-1, head)
    }

    // A stride the way the head faces, or back from it, onto whatever floor is there: up a curb, down off one, but
    // never through a wall.
    private step(sign: number, head: XRRigidTransform): void {
        const along = this.rig.worldDirection(lookingAlong(head))
        const level = new THREE.Vector3(along.x, 0, along.z)
        if (level.lengthSq() < 1e-6) return
        level.normalize().multiplyScalar(sign)
        const standing = this.rig.toWorld(head.position)
        const feet = this.rig.position.y

        const chest = new THREE.Ray(new THREE.Vector3(standing.x, feet + CHEST_M, standing.z), level)
        if (this.world.body.obstacles.firstAlong(chest, STEP_M) !== null) return this.playTone(220, 0.08)

        const to = { x: standing.x + level.x * STEP_M, z: standing.z + level.z * STEP_M }
        const floor = this.floorUnder(to.x, to.z, feet)
        this.teleportTo({ x: to.x, y: this.world.walking() ? floor : Math.max(feet, floor), z: to.z }, head)
    }

    // The highest floor or ground under a spot that a step from these feet can reach.
    private floorUnder(x: number, z: number, feet: number): number {
        const { body } = this.world
        const ground = body.groundAt(x, z)
        return Math.max(ground, body.obstacles.floorBelow(x, z, feet + STEP_UP_M) ?? ground)
    }

    // Each of the pose's joints' positions, or null while any of them can't be seen.
    private jointsAt(hand: THREE.XRHandSpace | null): HandPose | null {
        const positions: Partial<HandPose> = {}
        for (const [key, name] of Object.entries(POSE_JOINTS) as [keyof HandPose, XRHandJoint][]) {
            const position = jointAt(hand, name)
            if (!position) return null
            positions[key] = position
        }
        return positions as HandPose
    }

    // Notes whether the palm faces the eyes, and gives the direction out of it, or null while it can't be seen.
    private watchPalm(input: Input, positions: HandPose | null): Point | null {
        const indexMetacarpal = jointAt(input.hand, 'index-finger-metacarpal')
        const littleMetacarpal = jointAt(input.hand, 'pinky-finger-metacarpal')
        if (!positions || !indexMetacarpal || !littleMetacarpal) return null
        const hand = { wrist: positions.wrist, indexMetacarpal, littleMetacarpal, handedness: input.source.handedness }
        const facing = palmTowardEyes({ ...hand, cameraPosition: eye })
        input.palmTowardEyes = input.palmTowardEyes ? facing > PALM_TURNED_AWAY : facing > PALM_TOWARD_EYES
        return palmNormal(hand)
    }

    private readController(input: Input, head: XRRigidTransform): void {
        const gamepad = input.source.gamepad
        if (!gamepad) return
        const { teleport, snapTurn, step } = this.abilities

        const { x, y } = stickAxes(gamepad)
        if (input.aiming && y > -STICK_RELEASE) {
            // Letting the stick go is what teleports, as on a Quest's own home.
            input.aiming = false
            input.stick.flick(x, y)
            if (input.arc.valid) this.teleportTo(input.arc.target, head)
        } else if (!input.aiming) {
            const flick = input.stick.flick(x, y)
            if (flick === 'up' && teleport) input.aiming = true
            if (flick === 'left' && snapTurn) this.turn(SNAP_TURN, head)
            if (flick === 'right' && snapTurn) this.turn(-SNAP_TURN, head)
            if (flick === 'down' && step) this.step(-1, head)
        }
        // Read from the very frame the stick goes up: the aim left over from the last time was taken before that
        // teleport, where the person stood then, and the arc would start there and sweep across to them.
        input.aim = input.aiming ? controllerAim(input.controller) : null
    }

    private updateArc(input: Input): void {
        if (!input.aiming || !input.aim || this.movedInFrame === this.frame) {
            input.arc.hide()
            return
        }
        this.landing ??= this.world.landing()
        input.arc.update({
            origin: input.aim.origin,
            direction: input.aim.direction,
            speed: throwSpeed(this.world.reach()),
            ground: this.world.ground,
            landing: this.landing,
            eye,
            seconds: this.seconds,
        })
    }

    private playTone(frequency: number, seconds: number): void {
        if (!this.audio) return
        const oscillator = this.audio.createOscillator()
        const gain = this.audio.createGain()
        const now = this.audio.currentTime
        oscillator.frequency.value = frequency
        gain.gain.setValueAtTime(0.08, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + seconds)
        oscillator.connect(gain).connect(this.audio.destination)
        oscillator.start(now)
        oscillator.stop(now + seconds)
    }

    private attachInputs(): void {
        const controllerModels = new XRControllerModelFactory()
        controllerModels.path = this.inputProfiles

        for (let index = 0; index < INPUT_SLOTS; index++) {
            const grip = this.renderer.xr.getControllerGrip(index)
            const controllerModel = controllerModels.createControllerModel(grip)
            grip.add(controllerModel)
            const onGripConnected = (event: { data: XRInputSource }) => (controllerModel.visible = !event.data?.hand)
            grip.addEventListener('connected', onGripConnected)

            const hand = this.renderer.xr.getHand(index)
            const handModel = new HandMeshes(hand, this.inputProfiles)
            hand.add(handModel)

            const controller = this.renderer.xr.getController(index)
            // three.js tells this controller first and the grip and the hand after it, so a failure here must not
            // stop the hand being drawn.
            const onConnected = (event: { data: XRInputSource }) => {
                try {
                    this.connect(controller, event.data, hand)
                } catch (error) {
                    console.error('Could not take up a headset input', error)
                }
            }
            const onDisconnected = () => this.disconnect(controller)
            controller.addEventListener('connected', onConnected)
            controller.addEventListener('disconnected', onDisconnected)
            this.scene.add(grip, hand, controller)

            this.slots.push(() => {
                controller.removeEventListener('connected', onConnected)
                controller.removeEventListener('disconnected', onDisconnected)
                this.disconnect(controller)
                grip.removeEventListener('connected', onGripConnected)
                grip.remove(controllerModel)
                handModel.dispose()
                hand.remove(handModel)
                this.scene.remove(grip, hand, controller)
            })
        }
    }

    private detachInputs(): void {
        for (const detach of this.slots) detach()
        this.slots = []
    }

    private connect(controller: THREE.XRTargetRaySpace, source: XRInputSource, hand: THREE.XRHandSpace): void {
        this.disconnect(controller)
        if (source?.targetRayMode !== 'tracked-pointer') return
        this.inputs.set(controller, {
            controller,
            source,
            hand: source.hand ? hand : null,
            arc: new TeleportArc(this.scene),
            locomotion: new LocomotionMode(),
            fist: new FistGate(),
            stick: new StickFlicks(),
            tap: new ButtonEdges(THUMB_TAP),
            swipes: {
                left: new ButtonEdges(SWIPE_LEFT),
                right: new ButtonEdges(SWIPE_RIGHT),
                forward: new ButtonEdges(SWIPE_FORWARD),
                back: new ButtonEdges(SWIPE_BACKWARD),
            },
            aiming: false,
            aim: null,
            palmTowardEyes: false,
        })
    }

    private disconnect(controller: THREE.XRTargetRaySpace): void {
        const input = this.inputs.get(controller)
        if (!input) return
        input.arc.dispose()
        this.inputs.delete(controller)
    }
}

// The way the head looks, in the room.
function lookingAlong(head: XRRigidTransform): THREE.Vector3 {
    const { x, y, z, w } = head.orientation
    return ahead.clone().applyQuaternion(new THREE.Quaternion(x, y, z, w))
}

function jointAt(hand: THREE.XRHandSpace | null, name: XRHandJoint): THREE.Vector3 | null {
    const joint = hand?.joints[name]
    return joint?.visible ? joint.getWorldPosition(new THREE.Vector3()) : null
}

// Where a controller is and the way it points, as a teleport throws from it.
function controllerAim(controller: THREE.Object3D): Aim {
    return {
        origin: controller.getWorldPosition(new THREE.Vector3()),
        direction: controller.getWorldDirection(new THREE.Vector3()).negate(),
    }
}
