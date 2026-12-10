// Ported from Studio's resources/js/xr/__tests__/teleport-arc.test.mjs.
import { Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { canStandOn, easing, flightTime, groundHit, pointAlong, TeleportArc, throwSpeed } from '../../src/headset/teleport-arc.ts'

const at45 = { x: Math.SQRT1_2, y: Math.SQRT1_2, z: 0 }

it('a throw at 45 degrees carries about the reach it was given', () => {
    const origin = { x: 0, y: 0, z: 0 }
    const speed = throwSpeed(30)
    const landing = pointAlong(origin, at45, speed, flightTime(origin, at45, speed, 0))
    expect(Math.abs(landing.x - 30)).toBeLessThan(1e-6)
    expect(Math.abs(landing.y)).toBeLessThan(1e-6)
})

it('a throw comes down at ground level from hand height', () => {
    const origin = { x: 0, y: 1.2, z: 0 }
    const flat = { x: 0, y: 0, z: -1 }
    const speed = throwSpeed(10)
    expect(Math.abs(pointAlong(origin, flat, speed, flightTime(origin, flat, speed, 0)).y)).toBeLessThan(1e-6)
})

it('aiming straight down lands right below', () => {
    const origin = { x: 2, y: 1.2, z: 3 }
    const down = { x: 0, y: -1, z: 0 }
    const speed = throwSpeed(10)
    const landing = pointAlong(origin, down, speed, flightTime(origin, down, speed, 0))
    expect(Math.abs(landing.x - 2) < 1e-9 && Math.abs(landing.z - 3) < 1e-9 && Math.abs(landing.y) < 1e-6).toBe(true)
})

it('floors and gentle roofs can be stood on, walls and steep roofs cannot', () => {
    expect(canStandOn({ y: 1 })).toBe(true)
    expect(canStandOn({ y: 0.8 })).toBe(true)
    expect(canStandOn({ y: 0.5 })).toBe(false)
    expect(canStandOn({ y: 0 })).toBe(false)
    expect(canStandOn({ y: -1 })).toBe(false)
})

it('a throw comes down where it passes through rising ground, not where level ground would be', () => {
    // A hillside rising one meter for every two eastward.
    const hill = { heightAt: (x: number) => x / 2, normalAt: () => ({ x: -0.447, y: 0.894, z: 0 }) }
    const hit = groundHit({ x: 9, y: 6, z: 0 }, { x: 11, y: 4, z: 0 }, hill)!
    expect(Math.abs(hit.point.x - 10) < 1e-9 && Math.abs(hit.point.y - 5) < 1e-9, 'where the path meets the slope').toBe(true)
    expect(hit.standable, 'a gentle slope can be stood on').toBe(true)
    expect(groundHit({ x: 0, y: 6, z: 0 }, { x: 2, y: 4, z: 0 }, hill), 'still above the ground').toBe(null)
})

it('ground too steep to stand on turns the arc away', () => {
    const cliff = { heightAt: () => 0, normalAt: () => ({ x: -0.9, y: 0.436, z: 0 }) }
    expect(groundHit({ x: 0, y: 1, z: 0 }, { x: 1, y: -1, z: 0 }, cliff)!.standable).toBe(false)
})

it('level ground needs no slope', () => {
    const hit = groundHit({ x: 0, y: 2, z: 0 }, { x: 4, y: -2, z: 0 }, { heightAt: () => 0 })!
    expect(Math.abs(hit.point.x - 2) < 1e-9 && hit.standable).toBe(true)
})

it('the aim eases after the hand: most of the way in its lag, and none of it in no time', () => {
    expect(easing(0, 0.05)).toBe(0)
    expect(Math.abs(easing(0.05, 0.05) - (1 - Math.exp(-1)))).toBeLessThan(1e-12)
    expect(easing(1 / 72, 0.05) > 0.2 && easing(1 / 72, 0.05) < 0.3, 'about a quarter of the way in one Quest frame').toBe(true)
})

it('the beam starts a little ahead of the hand and always ends on the ring, even as the ring trails a swing', () => {
    const arc = new TeleportArc(new Scene())
    const hand = new Vector3(0, 1.2, 0)
    const aim = (direction: Vector3, seconds: number) => arc.update({ origin: hand, direction, speed: 12, ground: { heightAt: () => 0 }, landing: [], eye: new Vector3(0, 1.6, 0.2), seconds })
    aim(new Vector3(0, 0.5, -1).normalize(), 0)
    expect(Math.abs(arc.points[0]!.distanceTo(hand) - 0.12)).toBeLessThan(1e-9)
    for (let frame = 0; frame < 3; frame++) aim(new Vector3(0.4, 0.5, -1).normalize(), 1 / 72)
    expect(arc.ring.distanceTo(arc.target), 'the ring is still catching up').toBeGreaterThan(0.5)
    expect(arc.points.at(-1)!.distanceTo(arc.ring), 'and the beam comes down on it').toBeLessThan(1e-9)
})

it('after a teleport the beam starts from the new spot at once, rather than trailing over from the old one', () => {
    const arc = new TeleportArc(new Scene())
    const ahead = new Vector3(0, 0.5, -1).normalize()
    const aim = (hand: Vector3) => arc.update({ origin: hand, direction: ahead, speed: 12, ground: { heightAt: () => 0 }, landing: [], eye: hand, seconds: 1 / 72 })
    aim(new Vector3(0, 1.2, 0))
    arc.restart()
    const there = new Vector3(0, 1.2, -20)
    aim(there)
    expect(Math.abs(arc.points[0]!.distanceTo(there) - 0.12)).toBeLessThan(1e-9)
    expect(arc.points.at(-1)!.distanceTo(arc.target), 'with the ring on the arc, not trailing behind').toBeLessThan(1e-9)
})
