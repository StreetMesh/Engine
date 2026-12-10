// The visitor as something solid. Flying, it's a ball at the eye that models stop. Walking, it's a person: eyes at
// standing height, feet on the ground or on whatever floor is under them, stepping up curbs and stairs, jumping,
// falling off anything higher, and stopped by walls at the knees and the head. Ported from Studio's
// resources/js/site/body.js. It knows nothing of keys or pointers, so a headset's locomotion can move it too.
import * as THREE from 'three'
import { Obstacles } from './obstacles.ts'

export const EYE_HEIGHT_M = 1.6
const RADIUS_M = 0.3
// The highest step taken in stride.
const STEP_UP_M = 0.45
const GRAVITY_M_S2 = 9.8
const FASTEST_FALL_M_S = 55
// How high a jump lifts the feet, enough to get onto a low wall or a loading dock.
const JUMP_M = 1
const JUMP_SPEED_M_S = Math.sqrt(2 * GRAVITY_M_S2 * JUMP_M)
// Flying never goes lower than this over the ground.
const LOWEST_M = 0.4
// Long moves are taken in pieces no longer than this, so nothing thin is jumped clean through.
const LONGEST_PIECE_M = RADIUS_M * 0.8
// Enough for the fastest flying in one frame.
const MOST_PIECES = 500
// Where a walker is checked against walls, over their feet: just above a step, and at the head.
const WALKER_CHECKS_M = [STEP_UP_M + RADIUS_M, EYE_HEIGHT_M - RADIUS_M]

export class Body {
    obstacles = new Obstacles()
    // The height of the ground under a spot, which the Site's ground gives.
    groundAt: (x: number, z: number) => number = () => 0
    // Downward speed, negative while rising from a jump.
    falling = 0
    // Whether a walker has their feet on something, so may jump.
    standing = false

    // position: the eye, moved in place; step: how far it means to go this frame.
    move(position: THREE.Vector3, step: THREE.Vector3, seconds: number, walking: boolean): void {
        if (walking) this.walk(position, step, seconds)
        else this.fly(position, step)
    }

    fly(position: THREE.Vector3, step: THREE.Vector3): void {
        this.falling = 0
        this.standing = false
        for (const piece of pieces(step)) {
            position.add(piece)
            this.obstacles.pushOut(position, RADIUS_M)
        }
        position.y = Math.max(this.groundAt(position.x, position.z) + LOWEST_M, position.y)
    }

    // Stands straight down on the first floor or roof under the eye, or else the ground, at once rather than falling.
    land(position: THREE.Vector3): void {
        this.falling = 0
        this.standing = true
        const ground = this.groundAt(position.x, position.z)
        position.y = Math.max(ground, this.obstacles.floorBelow(position.x, position.z, position.y) ?? ground) + EYE_HEIGHT_M
    }

    // Leaves the floor upwards, if standing on one; gravity brings the walker back down.
    jump(): void {
        if (!this.standing) return
        this.standing = false
        this.falling = -JUMP_SPEED_M_S
    }

    walk(position: THREE.Vector3, step: THREE.Vector3, seconds: number): void {
        const check = new THREE.Vector3()
        for (const piece of pieces(step)) {
            position.add(piece)
            for (const height of WALKER_CHECKS_M) {
                check.set(position.x, position.y - EYE_HEIGHT_M + height, position.z)
                this.obstacles.pushOut(check, RADIUS_M, { level: true })
                position.x = check.x
                position.z = check.z
            }
        }

        const feet = position.y - EYE_HEIGHT_M
        const ground = this.groundAt(position.x, position.z)
        const floor = Math.max(ground, this.obstacles.floorBelow(position.x, position.z, feet + STEP_UP_M) ?? ground)
        if (feet <= floor + 0.001 && this.falling >= 0) {
            this.falling = 0
            this.standing = true
            position.y = floor + EYE_HEIGHT_M
            return
        }
        this.standing = false
        this.falling = Math.min(FASTEST_FALL_M_S, this.falling + GRAVITY_M_S2 * seconds)
        position.y = Math.max(floor, feet - this.falling * seconds) + EYE_HEIGHT_M
    }
}

function pieces(step: THREE.Vector3): THREE.Vector3[] {
    const count = Math.min(MOST_PIECES, Math.ceil(step.length() / LONGEST_PIECE_M))
    return Array.from({ length: count }, () => step.clone().divideScalar(count))
}
