// Ported from Studio's resources/js/site/__tests__/standing-building.test.mjs: a model's solid is worked out once and
// kept until it moves or its triangles change.
import { BoxGeometry, Group, Mesh } from 'three'
import { expect, it } from 'vitest'
import { StandingBuilding } from '../src/visitor/standing-building.ts'
import { worldTriangles } from '../src/visitor/triangles.ts'

function plotWithBox() {
    const triangles = worldTriangles(new Mesh(new BoxGeometry(4, 6, 4)))
    return { plot: new Group(), triangles }
}

it('a building that stays put keeps what was worked out for it', () => {
    const { plot, triangles } = plotWithBox()
    const first = StandingBuilding.at(plot, triangles)
    const again = StandingBuilding.at(plot, triangles, first)

    expect(again).toBe(first)
    expect(again.solid).toBe(first.solid)
})

it('a building that moves, or gets a new model, stands anew where it is', () => {
    const { plot, triangles } = plotWithBox()
    const first = StandingBuilding.at(plot, triangles)
    plot.position.x = 50
    const moved = StandingBuilding.at(plot, triangles, first)

    expect(moved).not.toBe(first)
    expect(moved.triangles.every(({ corners }) => corners.every((corner) => corner.x >= 48 - 1e-9))).toBe(true)
    expect(StandingBuilding.at(plot, [...triangles], moved)).not.toBe(moved)
})
