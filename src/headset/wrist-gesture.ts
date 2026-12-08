// Looking at the back of a wrist the way you'd check a watch. After the pose holds a quarter second it counts in (beep,
// beep, bing) and fires on the bing; breaking the pose cancels. What firing does is the Experience's to say
// (Visitor.onWristLook): the Engine opens nothing. Ported from Studio's resources/js/xr/wrist-gesture.js, which follows
// OrchestrateXR's player, with its thresholds and timings; Studio's watch face on the wrist is left to the Experience.
import { Vector3, type Camera } from 'three'
import type { Point } from './player-rig.ts'

export const WRIST_GESTURE = {
    confirmHoldMs: 250,
    beepIntervalMs: 600,
    cooldownMs: 1000,
    trackingLossToleranceMs: 350,
    maxGazeOffAxisDegrees: 25,
    minWristBelowEyeLevelDegrees: 15,
    minWristDistance: 0.18,
    maxWristDistance: 0.55,
    minForearmGazeAngleDegrees: 75,
    maxHandFingersTiltDegrees: 25,
    minPalmAwayFromFaceDot: 0.3,
} as const

const BEEP = { frequency: 640, seconds: 0.16 }
const BING = { frequency: 1040, seconds: 0.45 }
const DEGREES = 180 / Math.PI

const subtract = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (a: Point, b: Point): Point => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 })
const length = (v: Point): number => Math.hypot(v.x, v.y, v.z)
const clamp = (value: number): number => Math.max(-1, Math.min(1, value))

function normalize(v: Point): Point {
    const size = length(v) || 1
    return { x: v.x / size, y: v.y / size, z: v.z / size }
}

function angleBetween(a: Point, b: Point): number {
    return Math.acos(clamp(dot(normalize(a), normalize(b)))) * DEGREES
}

// A hand's wrist and the knuckles across its palm, and which hand it is.
export interface Palm {
    wrist: Point
    indexMetacarpal: Point
    littleMetacarpal: Point
    handedness: XRHandedness
}

export interface WristGaze extends Palm {
    middleMetacarpal: Point
    cameraPosition: Point
    cameraForward: Point
}

// Whether a hand is in the watch-checking pose. Positions are in one space, y up.
export function isWristGaze({ wrist, middleMetacarpal, indexMetacarpal, littleMetacarpal, handedness, cameraPosition, cameraForward }: WristGaze): boolean {
    const limits = WRIST_GESTURE
    const toWrist = subtract(wrist, cameraPosition)
    const distance = length(toWrist)
    if (distance < limits.minWristDistance || distance > limits.maxWristDistance) return false

    const toWristDirection = normalize(toWrist)
    if (angleBetween(cameraForward, toWristDirection) > limits.maxGazeOffAxisDegrees) return false
    if (-Math.asin(clamp(toWristDirection.y)) * DEGREES < limits.minWristBelowEyeLevelDegrees) return false

    // Watch-checking holds the hand across the body: fingers at right angles to the gaze, and flat.
    const forearm = subtract(middleMetacarpal, wrist)
    if (length(forearm) < 1e-3) return false
    if (angleBetween(cameraForward, forearm) < limits.minForearmGazeAngleDegrees) return false
    if (Math.abs(Math.asin(clamp(normalize(forearm).y))) * DEGREES > limits.maxHandFingersTiltDegrees) return false

    // The palm faces away, so the back of the hand faces the eyes.
    return dot(palmNormal({ wrist, indexMetacarpal, littleMetacarpal, handedness }), normalize(cameraForward)) >= limits.minPalmAwayFromFaceDot
}

// The direction out of a hand's palm: across the knuckles crossed with toward them, mirrored between the hands.
export function palmNormal({ wrist, indexMetacarpal, littleMetacarpal, handedness }: Palm): Point {
    const across = subtract(littleMetacarpal, indexMetacarpal)
    const toward = subtract(midpoint(indexMetacarpal, littleMetacarpal), wrist)
    return normalize(handedness === 'left' ? cross(across, toward) : cross(toward, across))
}

// How squarely a palm faces the eyes: 1 straight at them, 0 side on, below 0 turned away.
export function palmTowardEyes({ cameraPosition, ...palm }: Palm & { cameraPosition: Point }): number {
    return dot(palmNormal(palm), normalize(subtract(cameraPosition, midpoint(palm.indexMetacarpal, palm.littleMetacarpal))))
}

const JOINTS = {
    wrist: 'wrist',
    middleMetacarpal: 'middle-finger-metacarpal',
    indexMetacarpal: 'index-finger-metacarpal',
    littleMetacarpal: 'pinky-finger-metacarpal',
} as const satisfies Record<string, XRHandJoint>

type State = 'idle' | 'confirming' | 'counting' | 'cooldown' | 'released'

const cameraPosition = new Vector3()
const cameraForward = new Vector3()

export interface WristGestureOptions {
    onFire: () => void
    playTone: (frequency: number, seconds: number) => void
}

export class WristGesture {
    state: State = 'idle'
    private heldSince: number | null = null
    private lastMatchAt = -Infinity
    private countStartedAt = 0
    private beats = 0
    private cooldownUntil = 0
    private readonly onFire: () => void
    private readonly playTone: (frequency: number, seconds: number) => void

    constructor({ onFire, playTone }: WristGestureOptions) {
        this.onFire = onFire
        this.playTone = playTone
    }

    // frame: null while the hands are busy moving their owner, which holds the gesture off.
    update(frame: XRFrame | null, referenceSpace: XRReferenceSpace | null, inputSources: Iterable<XRInputSource>, camera: Camera, now: number): void {
        if (this.state === 'cooldown') {
            if (now < this.cooldownUntil) return
            this.state = 'released'
        }

        camera.getWorldPosition(cameraPosition)
        camera.getWorldDirection(cameraForward)
        const match = frame && referenceSpace ? this.findPose(frame, referenceSpace, inputSources) : false

        // A pose still held after firing doesn't fire again, or it would fire over and over by itself.
        if (this.state === 'released') {
            if (!match) this.state = 'idle'
            return
        }
        if (match) this.lastMatchAt = now

        const inGrace = !match && this.heldSince !== null && now - this.lastMatchAt < WRIST_GESTURE.trackingLossToleranceMs
        if (!match && !inGrace) {
            this.cancel()
            return
        }

        this.heldSince ??= now
        if (this.state === 'counting') {
            this.advanceCount(now)
            return
        }
        this.state = 'confirming'
        if (now - this.heldSince >= WRIST_GESTURE.confirmHoldMs) {
            this.state = 'counting'
            this.countStartedAt = now
            this.beats = 0
            this.advanceCount(now)
        }
    }

    cancel(): void {
        this.state = 'idle'
        this.heldSince = null
    }

    private advanceCount(now: number): void {
        const beat = Math.floor((now - this.countStartedAt) / WRIST_GESTURE.beepIntervalMs)
        while (this.beats <= beat && this.beats < 3) {
            const tone = this.beats < 2 ? BEEP : BING
            this.playTone(tone.frequency, tone.seconds)
            this.beats++
            if (this.beats === 3) {
                this.fire(now)
                return
            }
        }
    }

    private fire(now: number): void {
        this.state = 'cooldown'
        this.cooldownUntil = now + WRIST_GESTURE.cooldownMs
        this.heldSince = null
        this.onFire()
    }

    // Whether either hand is in the pose.
    private findPose(frame: XRFrame, referenceSpace: XRReferenceSpace, inputSources: Iterable<XRInputSource>): boolean {
        for (const source of inputSources) {
            if (!source.hand || (source.handedness !== 'left' && source.handedness !== 'right')) continue
            const positions: Partial<Record<keyof typeof JOINTS, Point>> = {}
            for (const [key, name] of Object.entries(JOINTS) as [keyof typeof JOINTS, XRHandJoint][]) {
                const joint = source.hand.get(name)
                const pose = joint ? frame.getJointPose?.(joint, referenceSpace) : null
                if (pose) positions[key] = pose.transform.position
            }
            const { wrist, middleMetacarpal, indexMetacarpal, littleMetacarpal } = positions
            if (!wrist || !middleMetacarpal || !indexMetacarpal || !littleMetacarpal) continue
            if (isWristGaze({ wrist, middleMetacarpal, indexMetacarpal, littleMetacarpal, handedness: source.handedness, cameraPosition, cameraForward })) return true
        }
        return false
    }
}
