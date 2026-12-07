// WebXR reports buttons and sticks as state, not events, so these turn each frame's state into the moments that
// matter. Ported from Studio's resources/js/xr/controller-input.js, which follows OrchestrateXR's headset player.
//
// `xr-standard` gamepad layout: button 0 is the trigger, 1 the grip, 3 the stick press, 4 and 5 the face buttons;
// axes 2 and 3 are the stick.

// A gamepad as far as these read it, so a test can hand them a plain object.
export interface Pad {
    mapping?: string
    buttons?: readonly { pressed: boolean }[]
    axes?: readonly number[]
}

// A tracked hand's gamepad on a Quest (the `oculus-hand` input profile): 5 to 9 are Meta's microgestures, which the
// headset itself detects.
export const SWIPE_LEFT = [5]
export const SWIPE_RIGHT = [6]
export const SWIPE_FORWARD = [7]
export const SWIPE_BACKWARD = [8]
export const THUMB_TAP = [9]

export const STICK_THRESHOLD = 0.7
// Let go this far before the same direction can fire again.
export const STICK_RELEASE = 0.35

export type Flick = 'up' | 'down' | 'left' | 'right'

// Which of `indices` went down since the last call.
export class ButtonEdges {
    private readonly previous = new Map<number, boolean>()

    constructor(readonly indices: readonly number[]) {}

    pressed(gamepad: Pad | null | undefined): boolean {
        let pressed = false
        for (const index of this.indices) {
            const isDown = !!gamepad?.buttons?.[index]?.pressed
            if (isDown && !this.previous.get(index)) pressed = true
            this.previous.set(index, isDown)
        }
        return pressed
    }
}

// A stick pushed past the threshold, once per push: 'up', 'down', 'left', 'right' or null.
export class StickFlicks {
    armed = true

    flick(x: number, y: number): Flick | null {
        const magnitude = Math.max(Math.abs(x), Math.abs(y))
        if (!this.armed) {
            if (magnitude < STICK_RELEASE) this.armed = true
            return null
        }
        if (magnitude < STICK_THRESHOLD) return null
        this.armed = false
        if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left'
        // Pushing the stick forward reads as negative y.
        return y < 0 ? 'up' : 'down'
    }
}

export function stickAxes(gamepad: Pad | null | undefined): { x: number; y: number } {
    if (gamepad?.mapping !== 'xr-standard') return { x: 0, y: 0 }
    return { x: gamepad.axes?.[2] ?? 0, y: gamepad.axes?.[3] ?? 0 }
}
