// The area a Site's placements are planned over, as Studio's site-frame.test.mjs pins plannedArea: the rain finds roofs
// across it.
import { expect, it } from 'vitest'
import { plannedArea } from '../src/site/site.ts'

it('an empty site starts as the ground round its middle', () => {
    expect(plannedArea([])).toEqual({ west: -100, east: 100, north: -100, south: 100 })
})

it('the planned area grows in whole steps to take in a far placement and the room round it', () => {
    const area = plannedArea([{ transform: { position: [400, 0, -10], rotation: [0, 180, 0] }, pad: { width: 30, depth: 40 } }])
    // 400 + 25 (half the diagonal) + 60 of room = 485, out to 500.
    expect(area).toEqual({ west: -100, east: 500, north: -100, south: 100 })
})
