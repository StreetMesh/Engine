// Ported from Studio's resources/js/__tests__/precipitation.test.mjs: the roof map the rain and snow land on, and the
// drops staying still round a camera swinging round a building.
import * as THREE from 'three'
import { expect, it } from 'vitest'
import { StandingBuilding } from '../src/visitor/standing-building.ts'
import { Precipitation, RoofMap } from '../src/weather/precipitation.ts'

// A flat square face at a height, its corners in the order the toolkit's roofs use.
function square(minX: number, minZ: number, maxX: number, maxZ: number, height: number) {
    const corner = (x: number, z: number) => new THREE.Vector3(x, height, z)
    const up = new THREE.Vector3(0, 1, 0)
    return [
        { corners: [corner(minX, minZ), corner(maxX, maxZ), corner(maxX, minZ)] as [THREE.Vector3, THREE.Vector3, THREE.Vector3], normal: up },
        { corners: [corner(minX, minZ), corner(minX, maxZ), corner(maxX, maxZ)] as [THREE.Vector3, THREE.Vector3, THREE.Vector3], normal: up },
    ]
}

function heightAt(roofs: RoofMap, x: number, z: number): number | undefined {
    return roofs.heights[roofs.row(z) * roofs.columns + roofs.column(x)]
}

it('drops stop at the highest roof over a spot, and at the ground where nothing stands', () => {
    // A 10 m square plan: a porch roof at 3 m over all of it, and a tower 20 m tall over one corner.
    const triangles = [...square(0, 0, 10, 10, 3), ...square(0, 0, 4, 4, 20), ...square(0, 0, 10, 10, 0)]
    const frame = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 20, 10))
    const roofs = RoofMap.over(triangles, frame)

    expect(heightAt(roofs, 2, 2)).toBe(20)
    expect(heightAt(roofs, 7, 7)).toBe(3)
    expect(roofs.ground).toBe(0)
})

it('a courtyard open to the sky lets the drops reach the ground', () => {
    // Two wings with an open court between them, as in a complex of towers around a plaza.
    const triangles = [...square(0, 0, 10, 4, 30), ...square(0, 8, 10, 12, 30)]
    const frame = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 30, 12))
    const roofs = RoofMap.over(triangles, frame)

    expect(heightAt(roofs, 5, 2)).toBe(30)
    expect(heightAt(roofs, 5, 6)).toBe(0)
    expect(heightAt(roofs, 5, 10)).toBe(30)
})

it('roofs worked out building by building lay the same as all at once', () => {
    const porch = square(0, 0, 10, 10, 3)
    const tower = square(0, 0, 4, 4, 20)
    const frame = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 20, 10))
    const together = RoofMap.over([...porch, ...tower], frame)
    const apart = new RoofMap(frame)
    for (const building of [tower, porch]) apart.lay(apart.patchOf(building))

    expect(apart.heights).toEqual(together.heights)
    expect(apart.layout).toBe(together.layout)
})

it('a building keeps its roofs for any map laid out the same, and works them out again for one that is not', () => {
    const frame = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 20, 10))
    const building = StandingBuilding.at(new THREE.Group(), square(0, 0, 4, 4, 20))
    const patch = building.roofsOn(new RoofMap(frame))

    expect(building.roofsOn(new RoofMap(frame))).toBe(patch)
    expect(building.roofsOn(new RoofMap(new THREE.Box3(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 20, 10))))).not.toBe(patch)
})

it('the ground under the map follows the land where nothing stands', () => {
    const frame = new THREE.Box3(new THREE.Vector3(0, 2, 0), new THREE.Vector3(10, 20, 10))
    const roofs = RoofMap.over(square(0, 0, 4, 4, 20), frame, (x) => x)

    expect(heightAt(roofs, 2, 2)).toBe(20)
    expect(heightAt(roofs, 8, 8)).toBeCloseTo(8, 0)
    expect(roofs.ground).toBe(2)
})

it('the rain turns with a view swinging round the building, so the camera stays still among the drops', () => {
    const frame = new THREE.Box3(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 10, 5))
    const rain = new Precipitation('rain', RoofMap.over([], frame))
    const pivot = new THREE.Vector3(0, 5, 0)
    const camera = new THREE.Vector3(40, 20, 30)
    rain.fall(0, camera)
    const among = rain.uniforms.uEye.value.clone()

    for (let turn = 0; turn < 600; turn++) {
        camera.sub(pivot).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.01).add(pivot)
        rain.swing(0.01, pivot)
        rain.fall(1 / 60, camera)
    }

    expect(rain.uniforms.uEye.value.distanceTo(among)).toBeLessThan(1e-6)
})
