// A headset for tests, without a browser: just enough of three.js's WebXRManager and of WebXR for the Headset to start a
// session, read a head, a controller's stick and a hand's joints, and move the room by offsetting its reference space.
import { EventDispatcher, Group, PerspectiveCamera, Scene, type WebGLRenderer } from 'three'
import { Headset, type HeadsetWorld } from '../src/headset/headset.ts'
import { Body } from '../src/visitor/body.ts'
import type { Point } from '../src/headset/player-rig.ts'

interface Offset {
    position: Point
    orientation: Point & { w: number }
}

class RigidTransform {
    constructor(
        readonly position: Point,
        readonly orientation: Point & { w: number },
    ) {}
}
;(globalThis as { XRRigidTransform?: unknown }).XRRigidTransform ??= RigidTransform

// A reference space, offset from the room's by each of `offsets` in turn.
class Space {
    constructor(readonly offsets: Offset[] = []) {}

    getOffsetReferenceSpace(offset: Offset): Space {
        return new Space([...this.offsets, offset])
    }

    get offset(): Offset | undefined {
        return this.offsets.at(-1)
    }
}

export interface Pad {
    mapping: string
    buttons: { pressed: boolean }[]
    axes: number[]
}

export const pad = (): Pad => ({ mapping: 'xr-standard', buttons: Array.from({ length: 10 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] })

class FakeXR extends EventDispatcher<{ sessionstart: object; sessionend: object }> {
    enabled = false
    isPresenting = false
    // The head in the room: standing in its middle at 1.6 m, looking along -z.
    head = { position: { x: 0, y: 1.6, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }
    // A hand's joints, by name, as the session's hand sees them.
    jointPoses = new Map<string, Point>()
    readonly base = new Space()
    space = this.base
    readonly session = { inputSources: [] as unknown[], end: async () => this.dispatchEvent({ type: 'sessionend' }) }
    private readonly slots = new Map<number, { controller: Group; grip: Group; hand: Group & { joints: Record<string, Group> } }>()

    private slot(index: number) {
        let slot = this.slots.get(index)
        if (!slot) {
            slot = { controller: new Group(), grip: new Group(), hand: Object.assign(new Group(), { joints: {} }) }
            this.slots.set(index, slot)
        }
        return slot
    }

    getController = (index: number) => this.slot(index).controller
    getControllerGrip = (index: number) => this.slot(index).grip
    getHand = (index: number) => this.slot(index).hand
    getSession = () => this.session
    getReferenceSpace = () => this.space
    setReferenceSpace = (space: Space) => (this.space = space)
    setReferenceSpaceType = () => {}
    getFrame = () => ({
        getViewerPose: () => ({ transform: this.head }),
        getJointPose: (joint: string) => {
            const position = this.jointPoses.get(joint)
            return position ? { transform: { position } } : undefined
        },
    })
}

export interface FakeHeadset {
    headset: Headset
    xr: FakeXR
    scene: Scene
    camera: PerspectiveCamera
    body: Body
    world: HeadsetWorld
    // Where the head is in the world, through the room's offset.
    headInWorld(): Point
    // Plugs in a controller, or a hand, in slot `index`, with its gamepad.
    connect(index: number, source: { handedness: XRHandedness; hand?: unknown }, gamepad?: Pad): { controller: Group; hand: Group & { joints: Record<string, Group> }; gamepad: Pad }
}

// A headset in a session, standing on level ground at the origin and facing north (-z), walking unless `flying`.
export function fakeHeadset({ flying = false, start = { x: 0, y: 0, z: 0, heading: 0 } } = {}): FakeHeadset {
    const xr = new FakeXR()
    const scene = new Scene()
    const camera = new PerspectiveCamera()
    const body = new Body()
    const world: HeadsetWorld = {
        start: () => start,
        ground: { heightAt: (x, z) => body.groundAt(x, z) },
        landing: () => [],
        reach: () => 40,
        body,
        walking: () => !flying,
        onStart: () => {},
        onEnd: () => {},
        onWristLook: () => {},
    }
    const renderer = { xr, shadowMap: { autoUpdate: false, needsUpdate: false } } as unknown as WebGLRenderer
    const headset = new Headset({ renderer, scene, camera, world })
    xr.dispatchEvent({ type: 'sessionstart' })
    return {
        headset,
        xr,
        scene,
        camera,
        body,
        world,
        headInWorld() {
            // Each offset's origin is given in the space before it; a point in the offset space is the inverse of it
            // applied, and the room's point is the world's through the inverse of them all.
            let point: Point = { ...xr.head.position }
            for (const { position, orientation } of [...(xr.space as Space).offsets].reverse()) {
                const yaw = 2 * Math.atan2(orientation.y, orientation.w)
                const [dx, dy, dz] = [point.x - position.x, point.y - position.y, point.z - position.z]
                const [cos, sin] = [Math.cos(-yaw), Math.sin(-yaw)]
                point = { x: dx * cos + dz * sin, y: dy, z: dz * cos - dx * sin }
            }
            return point
        },
        connect(index, source, gamepad = pad()) {
            const controller = xr.getController(index)
            const hand = xr.getHand(index)
            const data = { targetRayMode: 'tracked-pointer', gamepad, ...source }
            xr.session.inputSources.push(data)
            controller.dispatchEvent({ type: 'connected', data } as never)
            return { controller, hand, gamepad }
        },
    }
}
