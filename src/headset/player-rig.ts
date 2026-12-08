// Where the person stands in the world. The headset reports the head relative to the floor of the real room;
// the rig is that room's place and heading in the world, so teleporting and turning move the room and walking
// around in it (6DoF) keeps working. Plain maths, so it can be tested without a headset. Ported from Studio's
// resources/js/xr/player-rig.js.
//
// A positive yaw turns the view to the left.

export interface Point {
    x: number
    y: number
    z: number
}

type Level = Pick<Point, 'x' | 'z'>

export function headingOf(forward: Level): number {
    return Math.atan2(-forward.x, -forward.z)
}

function turned({ x, z }: Level, yaw: number): Level {
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    return { x: x * cos + z * sin, z: z * cos - x * sin }
}

export class PlayerRig {
    position: Point = { x: 0, y: 0, z: 0 }
    yaw = 0

    // A point in the room, in the world.
    toWorld(inRoom: Point): Point {
        const { x, z } = turned(inRoom, this.yaw)
        return { x: x + this.position.x, y: inRoom.y + this.position.y, z: z + this.position.z }
    }

    // Puts the head above `target`, with the floor at its height, whatever part of the room the head is in.
    teleport(target: Point, head: Level): void {
        const { x, z } = turned(head, this.yaw)
        this.position = { x: target.x - x, y: target.y, z: target.z - z }
    }

    // Turns on the spot: the head stays where it is, rather than swinging around the middle of the room.
    turn(angle: number, head: Point): void {
        const before = this.toWorld(head)
        this.yaw += angle
        const { x, z } = turned(head, this.yaw)
        this.position = { x: before.x - x, y: this.position.y, z: before.z - z }
    }

    // Turns the room so the way the head is looking becomes `heading`.
    face(heading: number, headForward: Point, head: Point): void {
        this.turn(heading - headingOf(this.worldDirection(headForward)), head)
    }

    worldDirection(inRoom: Point): Point {
        const { x, z } = turned(inRoom, this.yaw)
        return { x, y: inRoom.y, z }
    }

    // The room's reference space offset by this gives the world: the inverse of the rig's own transform, as WebXR
    // expresses an offset space's origin in the space it comes from.
    originOffset(): { position: Point; orientation: Point & { w: number } } {
        const { x, z } = turned({ x: -this.position.x, z: -this.position.z }, -this.yaw)
        return {
            position: { x, y: -this.position.y, z },
            orientation: { x: 0, y: Math.sin(-this.yaw / 2), z: 0, w: Math.cos(-this.yaw / 2) },
        }
    }
}
