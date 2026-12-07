// The visitor stands on a Site's ground wherever its entity's transform puts it, and on level ground at 0 without one.
import { Group, Ray, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { Ground } from '../src/site/ground.ts'
import { SiteGround } from '../src/visitor/site-ground.ts'

// Ground rising 1 m for every 10 m east of the Site's middle.
const samples = 201
const heights = new Float32Array(samples * samples)
for (let row = 0; row < samples; row++) for (let column = 0; column < samples; column++) heights[row * samples + column] = column - 100

it('is level at 0 with no Site', () => {
    const ground = new SiteGround()
    expect(ground.heightAt(123, -45)).toBe(0)
    expect(ground.raycast(new Ray(new Vector3(0, 10, 0), new Vector3(0, -1, 1).normalize()), 1000)!.z).toBeCloseTo(10, 9)
})

it('follows a Site moved, raised and turned in the scene', () => {
    // Turned a quarter to the left, the Site's east runs north (−z), and it stands 5 m up and 100 m east.
    const frame = new Group()
    frame.position.set(100, 5, 0)
    frame.rotation.y = Math.PI / 2
    const ground = new SiteGround(new Ground(heights, 2000, samples), frame)

    expect(ground.heightAt(100, 0)).toBeCloseTo(5, 6)
    expect(ground.heightAt(100, -50)).toBeCloseTo(10, 6)
    expect(ground.heightAt(150, 0)).toBeCloseTo(5, 6)

    const down = ground.raycast(new Ray(new Vector3(100, 50, -50), new Vector3(0, -1, 0)), 1000)!
    expect(down.y).toBeCloseTo(10, 1)
    expect(down.z).toBeCloseTo(-50, 6)
})
