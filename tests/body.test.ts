// Ported from Studio's resources/js/site/__tests__/body.test.mjs: the visitor's body walks and flies as Studio's does.
import { BoxGeometry, Mesh, Ray, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { Body, EYE_HEIGHT_M } from '../src/visitor/body.ts'
import { Obstacles, Solid } from '../src/visitor/obstacles.ts'
import { worldTriangles, type WorldTriangle } from '../src/visitor/triangles.ts'

// A box standing on the ground, centerd at x, z.
function box(width: number, height: number, depth: number, x = 0, z = 0): WorldTriangle[] {
    const mesh = new Mesh(new BoxGeometry(width, height, depth))
    mesh.position.set(x, height / 2, z)
    return worldTriangles(mesh)
}

function bodyAmong(...boxes: WorldTriangle[][]): Body {
    const body = new Body()
    body.obstacles = new Obstacles(boxes.map((triangles) => new Solid(triangles)))
    return body
}

it('flying into a building stops at its wall', () => {
    const body = bodyAmong(box(10, 20, 10))
    const eye = new Vector3(0, 10, 20)
    body.move(eye, new Vector3(0, 0, -30), 1, false)
    expect(eye.z, `stopped at ${eye.z}`).toBeGreaterThanOrEqual(5.29)
})

it('a walker stands on the ground and walks up a curb', () => {
    const body = bodyAmong(box(4, 0.3, 4, 0, -4))
    const eye = new Vector3(0, EYE_HEIGHT_M, 0)
    body.move(eye, new Vector3(0, 0, -4), 0.1, true)
    expect(Math.abs(eye.y - (0.3 + EYE_HEIGHT_M)), `eye at ${eye.y}`).toBeLessThan(1e-6)
})

it('a walker is stopped by a wall too high to step onto', () => {
    const body = bodyAmong(box(4, 3, 4, 0, -4))
    const eye = new Vector3(0, EYE_HEIGHT_M, 0)
    body.move(eye, new Vector3(0, 0, -4), 0.1, true)
    expect(eye.z >= -2 + 0.29 - 1e-6 && eye.y === EYE_HEIGHT_M, `at ${eye.z}, ${eye.y}`).toBe(true)
})

it('a walker off a roof falls to the ground', () => {
    const body = bodyAmong(box(4, 6, 4))
    const eye = new Vector3(5, 6 + EYE_HEIGHT_M, 0)
    for (let frame = 0; frame < 120; frame++) body.move(eye, new Vector3(), 1 / 60, true)
    expect(eye.y).toBe(EYE_HEIGHT_M)
})

it('a walker on a roof stays on it', () => {
    const body = bodyAmong(box(4, 6, 4))
    const eye = new Vector3(0, 6 + EYE_HEIGHT_M, 0)
    body.move(eye, new Vector3(), 1 / 60, true)
    expect(Math.abs(eye.y - (6 + EYE_HEIGHT_M))).toBeLessThan(1e-6)
})

it('a walker keeps to the ground as it rises, and a flyer stays over it', () => {
    const body = new Body()
    body.groundAt = (x) => x * 0.1
    const eye = new Vector3(0, EYE_HEIGHT_M, 0)
    for (let step = 0; step < 50; step++) body.move(eye, new Vector3(1, 0, 0), 1 / 60, true)
    expect(Math.abs(eye.y - (eye.x * 0.1 + EYE_HEIGHT_M))).toBeLessThan(1e-6)
    const flyer = new Vector3(100, 5, 0)
    body.move(flyer, new Vector3(0, -10, 0), 1 / 60, false)
    expect(flyer.y).toBeGreaterThanOrEqual(10.4 - 1e-9)
})

it('a walker set down lands at once on the roof under them, or else the ground', () => {
    const body = bodyAmong(box(4, 6, 4))
    const overRoof = new Vector3(0, 80, 0)
    body.land(overRoof)
    expect(Math.abs(overRoof.y - (6 + EYE_HEIGHT_M)), `eye at ${overRoof.y}`).toBeLessThan(1e-6)

    body.groundAt = () => 2
    const overGround = new Vector3(10, 80, 0)
    body.land(overGround)
    expect(overGround.y).toBe(2 + EYE_HEIGHT_M)
    expect(body.falling).toBe(0)
})

it('a walker jumps about a meter from the ground, comes back down, and cannot jump in mid-air', () => {
    const body = new Body()
    const eye = new Vector3(0, EYE_HEIGHT_M, 0)
    body.move(eye, new Vector3(), 1 / 60, true)
    body.jump()
    let highest = eye.y
    for (let frame = 0; frame < 30; frame++) {
        body.move(eye, new Vector3(), 1 / 60, true)
        if (frame === 5) body.jump()
        highest = Math.max(highest, eye.y)
    }
    expect(highest - EYE_HEIGHT_M, `rose to ${highest - EYE_HEIGHT_M}`).toBeGreaterThan(0.9)
    expect(highest - EYE_HEIGHT_M).toBeLessThan(1.05)
    for (let frame = 0; frame < 60; frame++) body.move(eye, new Vector3(), 1 / 60, true)
    expect(eye.y).toBe(EYE_HEIGHT_M)
    expect(body.standing).toBe(true)
})

it('a walker jumps onto a ledge too high to step onto', () => {
    const body = bodyAmong(box(4, 0.8, 4, 0, -2.5))
    const eye = new Vector3(0, EYE_HEIGHT_M, 0.5)
    body.move(eye, new Vector3(), 1 / 60, true)
    body.jump()
    for (let frame = 0; frame < 60; frame++) body.move(eye, new Vector3(0, 0, -0.05), 1 / 60, true)
    expect(Math.abs(eye.y - (0.8 + EYE_HEIGHT_M)), `eye at ${eye.y}`).toBeLessThan(1e-6)
})

it('a body is stopped by whichever building it meets, each filed on its own', () => {
    const body = bodyAmong(box(10, 20, 10), box(10, 20, 10, 100, 0))
    const eye = new Vector3(100, 10, 20)
    body.move(eye, new Vector3(0, 0, -30), 1, false)
    expect(eye.z, `stopped at ${eye.z}`).toBeGreaterThanOrEqual(5.29)
})

it("finds a wall in a headset's step, and nothing past the stride or over a curb", () => {
    const obstacles = new Obstacles([new Solid(box(4, 3, 1, 0, -1)), new Solid(box(4, 0.3, 4, 10, 0))])
    const chest = (x: number) => new Ray(new Vector3(x, 1.2, 0), new Vector3(0, 0, -1))
    expect(obstacles.firstAlong(chest(0), 0.8)).toBeCloseTo(0.5, 9)
    expect(obstacles.firstAlong(chest(0), 0.4)).toBe(null)
    expect(obstacles.firstAlong(chest(10), 0.8)).toBe(null)
})
