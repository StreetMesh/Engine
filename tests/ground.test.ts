// Every expected number here is what Studio's Site editor (resources/js/site/terrain.js) gives for the same ground and
// plots, and what Studio's SiteGroundTest pins its own port to: the Engine's ground must stand where the editor's does.
import { Ray, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Ground, type Pad } from '../src/site/ground.ts'

const samples = 11
const heights = new Float32Array(samples * samples)
for (let row = 0; row < samples; row++) for (let column = 0; column < samples; column++) heights[row * samples + column] = ((column * 7 + row * 13) % 17) * 1.5 - 4

// Studio's plots as their placements carry them: a heading h becomes a turn of 180 − h degrees, and each pad's level is
// what the editor cuts it at.
const pad = (x: number, z: number, width: number, depth: number, heading: number, level: number): Pad => ({ x, z, width, depth, turn: ((180 - heading) * Math.PI) / 180, level })
const ground = new Ground(heights, 1000, samples, [pad(12, -34, 20, 30, 250, 11.126344590485978), pad(-200, 150, 8, 8, 90, 12.727442934909089)])

describe('the ground', () => {
    it('eases the measured heights to the level round their edge, as the editor does', () => {
        expect(ground.naturalAt(0, 0)).toBeCloseTo(18.5, 9)
        expect(ground.naturalAt(123.4, -56.7)).toBeCloseTo(9.346264340226979, 9)
        expect(ground.naturalAt(450, 30)).toBeCloseTo(8.27794744318182, 9)
        expect(ground.naturalAt(600, 0)).toBeCloseTo(8.068181818181818, 9)
    })

    it('cuts each pad at its level and slopes it back to the ground as the editor does', () => {
        expect(ground.heightAt(12, -34)).toBeCloseTo(11.126344590485978, 9)
        expect(ground.heightAt(27, -34)).toBeCloseTo(11.126344590485978, 9)
        expect(ground.heightAt(38, -31)).toBeCloseTo(10.029019925858199, 9)
        expect(ground.heightAt(-200, 157)).toBeCloseTo(12.726089102749999, 9)
        expect(ground.heightAt(300, 300)).toBeCloseTo(7.284090909090909, 9)
    })

    it('is level at zero on flat ground', () => {
        expect(new Ground(null, 0, 0).heightAt(5, 5)).toBe(0)
    })

    // From Studio's terrain tests: a slope rising 1 m for every 10 m east, 2,000 m across with a sample every 10 m.
    it('finds where a ray meets the ground, as the editor does', () => {
        const flat = new Ground(null, 0, 0).raycast(new Ray(new Vector3(0, 10, 0), new Vector3(0, -1, 1).normalize()), 1000)!
        expect(flat.z).toBeCloseTo(10, 9)
        expect(flat.y).toBe(0)

        const slopeSamples = 201
        const slopeHeights = new Float32Array(slopeSamples * slopeSamples)
        for (let row = 0; row < slopeSamples; row++) for (let column = 0; column < slopeSamples; column++) slopeHeights[row * slopeSamples + column] = column - 100
        const slope = new Ground(slopeHeights, 2000, slopeSamples)
        // The ray falls 1 m for each metre east; the ground rises 0.1 m: they meet where 100 − x = 0.1x.
        const hit = slope.raycast(new Ray(new Vector3(0, 100, 0), new Vector3(1, -1, 0).normalize()), 5000)!
        expect(Math.abs(hit.x - 100 / 1.1), `met at ${hit.x}`).toBeLessThan(0.02)
        expect(slope.raycast(new Ray(new Vector3(0, 100, 0), new Vector3(0, 1, 0)), 5000)).toBeNull()
    })
})
