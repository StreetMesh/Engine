// Ported from Studio's resources/js/__tests__/snow-cover.test.mjs: the snow building up and melting, held for a scene,
// and settling on a model's open, flat faces, made lazily and one model at a time.
import * as THREE from 'three'
import { expect, it } from 'vitest'
import type { WorldTriangle } from '../src/visitor/triangles.ts'
import { SnowCover, Snowfall, snowLayer, snowTops } from '../src/weather/snow-cover.ts'

const MIDDAY = 1

it('snow builds while it falls and melts once it stops', () => {
    const snowfall = new Snowfall()
    snowfall.step(10, 'snow', MIDDAY)
    const fallen = snowfall.amount
    expect(fallen).toBeGreaterThan(0)
    snowfall.step(10, 'clear', MIDDAY)
    expect(snowfall.amount).toBeLessThan(fallen)
})

it('snow that is held neither melts nor builds, and the scene follows it', () => {
    const snowfall = new Snowfall()
    snowfall.hold(0.5)

    snowfall.step(60, 'clear', MIDDAY)
    expect(snowfall.amount).toBe(0.5)
    snowfall.step(60, 'snow', MIDDAY)
    expect(snowfall.amount).toBe(0.5)

    expect(snowfall.uniforms.uDepth.value).toBeGreaterThan(0)
    expect(snowfall.uniforms.uCover.value).toBeGreaterThan(1)
})

it('holding no snow clears it at once', () => {
    const snowfall = new Snowfall()
    snowfall.step(20, 'snow', MIDDAY)
    snowfall.hold(0)
    snowfall.step(0.016, 'clear', MIDDAY)
    expect(snowfall.amount).toBe(0)
    expect(snowfall.uniforms.uCover.value).toBe(0)
})

it('released snow carries on from where it was held', () => {
    const snowfall = new Snowfall()
    snowfall.hold(0.5)
    snowfall.release()
    snowfall.step(5, 'snow', MIDDAY)
    expect(snowfall.amount).toBeGreaterThan(0.5)
})

it('an amount past either end is kept within them', () => {
    const snowfall = new Snowfall()
    snowfall.hold(1.5)
    expect(snowfall.amount).toBe(1)
    snowfall.hold(-1)
    expect(snowfall.amount).toBe(0)
})

it('nothing melts at night', () => {
    const snowfall = new Snowfall()
    snowfall.step(10, 'snow', MIDDAY)
    const fallen = snowfall.amount
    snowfall.step(60, 'clear', 0)
    expect(snowfall.amount).toBe(fallen)
})

// A face as the snow sees it, its normal from the cross product as the model's are.
function face(...points: [number, number, number][]): WorldTriangle {
    const corners = points.map(([x, y, z]) => new THREE.Vector3(x, y, z)) as WorldTriangle['corners']
    const [a, b, c] = corners
    const normal = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize()
    return { corners, normal }
}

// A flat square at the given height, as two faces facing up.
function square(fromX: number, fromZ: number, size: number, height: number): WorldTriangle[] {
    const [x1, z1, x2, z2] = [fromX, fromZ, fromX + size, fromZ + size]
    return [
        face([x1, height, z1], [x1, height, z2], [x2, height, z1]),
        face([x2, height, z1], [x1, height, z2], [x2, height, z2]),
    ]
}

const areaOf = ({ corners: [a, b, c] }: { corners: WorldTriangle['corners'] }) => new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() / 2
const centreOf = ({ corners: [a, b, c] }: { corners: WorldTriangle['corners'] }) => new THREE.Vector3().add(a).add(b).add(c).divideScalar(3)

it('a box standing on a big roof keeps snow off only the roof beneath it', () => {
    const roof = square(0, 0, 20, 10)
    // Over the middle of the roof's first face, which used to leave that whole face bare.
    const box = square(5.67, 5.67, 2, 12)
    expect(roof.every(({ normal }) => normal.y > 0.99)).toBe(true)

    const onRoof = snowTops([...roof, ...box]).filter(({ corners }) => corners.every((corner) => corner.y === 10))
    const underBox = onRoof.filter((top) => {
        const { x, z } = centreOf(top)
        return x > 5.67 && x < 7.67 && z > 5.67 && z < 7.67
    })
    const covered = onRoof.reduce((sum, top) => sum + areaOf(top), 0)

    expect(underBox).toHaveLength(0)
    // The roof is 400 m², the box standing on 4 m² of it.
    expect(covered).toBeGreaterThan(390)
    expect(covered).toBeLessThan(397)
})

it('snow on a roof shows its depth only around its outline, not along the seams between its pieces', () => {
    const size = 12
    const roof = square(0, 0, size, 3)
    const onEdge = (value: number) => value === 0 || value === size
    const onOutline = ([from, to]: THREE.Vector3[]) => (from!.x === to!.x && onEdge(from!.x)) || (from!.z === to!.z && onEdge(from!.z))

    const tops = snowTops(roof)
    const outlineEdges = tops.flatMap(({ corners }) => corners.map((corner, index) => [corner, corners[(index + 1) % 3]!])).filter(onOutline)
    const walls = (snowLayer(roof).attributes.position!.count - tops.length * 3) / 6

    expect(tops.length, 'a roof this big is drawn in pieces').toBeGreaterThan(2)
    expect(walls).toBe(outlineEdges.length)
})

it('a model makes its snow only once snow lies on it while it shows, and never two in the same moment', () => {
    const roof = [face([0, 3, 0], [0, 3, 4], [4, 3, 0])]
    const measured: string[] = []
    const snowfall = new Snowfall()
    const cover = new SnowCover(() => (measured.push('first'), roof), snowfall)
    const other = new SnowCover(() => (measured.push('second'), roof), snowfall)

    cover.update(true)
    expect(measured, 'a clear day makes nothing').toEqual([])

    snowfall.hold(0.5)
    cover.update(false)
    expect(measured, 'nor does a level not on screen').toEqual([])

    cover.update(true)
    other.update(true)
    expect(measured, 'the second waits for a later frame').toEqual(['first'])
    expect(cover.object.visible && !other.object.visible).toBe(true)

    snowfall.hold(0)
    cover.update(true)
    expect(cover.object.visible).toBe(false)
})

it('keeps the snow the colour it was written as, whatever loads first', async () => {
    const { SNOW_COLOUR } = await import('../src/weather/snow-cover.ts')
    expect(SNOW_COLOUR.getHex()).toBe(0xf5f8ff)
    expect(SNOW_COLOUR.r).toBeCloseTo(0xf5 / 255, 6)
})
