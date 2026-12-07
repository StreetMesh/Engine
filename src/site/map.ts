// What stands around a Site, from its map file: streets, paths, railways and water painted onto the ground, and each
// building a plain block at its mapped height, so a place can be read at a glance. Ported from Studio's
// resources/js/site/surroundings.js, with its colours. Which buildings a placement stands in for is already in the
// Site file (`hides`), so the Engine leaves those out without working out any overlaps.
import * as THREE from 'three'
import type { SiteMap } from '../formats.ts'
import type { Ground } from './ground.ts'

// The ground's map is painted this many pixels across, under 1 m each over the whole square.
const MAP_PIXELS = 4096
const PAINT: Record<string, string> = {
    water: '#2b4558',
    stream: '#2b4558',
    path: '#4a514e',
    rail: '#5b5650',
    street: '#5e6562',
    main: '#7a817e',
    building: '#3c4340',
    buildingEdge: '#565e5a',
}
// Lines painted in this order, so main roads lie over the streets that join them.
const LINE_ORDER = ['stream', 'path', 'rail', 'street', 'main']
const RAIL_DASH_M = [4, 3]
const BLOCK = 0xc9cdca
// Blocks sink this far below the lowest ground round them, so none floats on a slope.
const SINK_M = 0.5

interface Point {
    x: number
    z: number
}

// The streets, paths, water and footprints as a texture over the map's square, row 0 at its north edge.
export function paintMap(map: SiteMap, maxPixels = MAP_PIXELS): THREE.CanvasTexture {
    const pixels = Math.min(MAP_PIXELS, maxPixels)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = pixels
    const context = canvas.getContext('2d')!
    context.translate(pixels / 2, pixels / 2)
    context.scale(pixels / map.size, pixels / map.size)
    context.lineCap = context.lineJoin = 'round'

    context.fillStyle = PAINT.water!
    for (const outline of map.water) fillOutline(context, outline)
    for (const kind of LINE_ORDER) {
        context.strokeStyle = PAINT[kind]!
        context.setLineDash(kind === 'rail' ? RAIL_DASH_M : [])
        for (const line of map.lines.filter((line) => line.kind === kind)) {
            context.lineWidth = line.width
            traceLine(context, line.points)
            context.stroke()
        }
    }
    context.setLineDash([])
    context.fillStyle = PAINT.building!
    context.strokeStyle = PAINT.buildingEdge!
    context.lineWidth = 0.4
    for (const { outline } of map.buildings) {
        fillOutline(context, outline)
        context.stroke()
    }

    const texture = new THREE.CanvasTexture(canvas)
    texture.flipY = false
    return texture
}

// The map's buildings as blocks in one mesh, each standing on the lowest ground round it, leaving out those hidden.
export function buildingBlocks(map: SiteMap, ground: Ground, hidden: Set<number>): THREE.Mesh {
    const positions: number[] = []
    const normals: number[] = []
    const indices: number[] = []
    const corner = (x: number, y: number, z: number, normal: THREE.Vector3) => {
        positions.push(x, y, z)
        normals.push(normal.x, normal.y, normal.z)
        return positions.length / 3 - 1
    }
    const up = new THREE.Vector3(0, 1, 0)

    map.buildings.forEach((building, index) => {
        if (hidden.has(index)) return
        const ring = outwardRing(pointsOf(building.outline))
        const grounds = ring.map(({ x, z }) => ground.naturalAt(x, z))
        const bottom = Math.min(...grounds) - SINK_M
        const top = Math.max(...grounds) + building.height

        ring.forEach((from, at) => {
            const to = ring[(at + 1) % ring.length]!
            const outward = new THREE.Vector3(from.z - to.z, 0, to.x - from.x).normalize()
            const [a, b, c, d] = [corner(from.x, bottom, from.z, outward), corner(to.x, bottom, to.z, outward), corner(to.x, top, to.z, outward), corner(from.x, top, from.z, outward)]
            indices.push(a, b, c, a, c, d)
        })

        const roof = ring.map(({ x, z }) => corner(x, top, z, up))
        for (const triangle of THREE.ShapeUtils.triangulateShape(ring.map(({ x, z }) => new THREE.Vector2(x, z)), [])) {
            const [a, b, c] = triangle as [number, number, number]
            // Facing up: going round from above, each triangle turns the same way as the ring.
            if (turn(ring[a]!, ring[b]!, ring[c]!) < 0) indices.push(roof[a]!, roof[b]!, roof[c]!)
            else indices.push(roof[a]!, roof[c]!, roof[b]!)
        }
    })

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
    geometry.setIndex(indices)
    geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: BLOCK, roughness: 1 }))
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
}

// A footprint's corners in the order that makes its walls face out.
function outwardRing(points: Point[]): Point[] {
    let twiceArea = 0
    points.forEach((point, index) => {
        const next = points[(index + 1) % points.length]!
        twiceArea += point.x * next.z - next.x * point.z
    })
    return twiceArea > 0 ? [...points].reverse() : points
}

function turn(a: Point, b: Point, c: Point): number {
    return (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)
}

function pointsOf(flat: number[]): Point[] {
    const points: Point[] = []
    for (let index = 0; index + 1 < flat.length; index += 2) points.push({ x: flat[index]!, z: flat[index + 1]! })
    return points
}

function traceLine(context: CanvasRenderingContext2D, points: number[]): void {
    context.beginPath()
    context.moveTo(points[0]!, points[1]!)
    for (let index = 2; index + 1 < points.length; index += 2) context.lineTo(points[index]!, points[index + 1]!)
}

function fillOutline(context: CanvasRenderingContext2D, outline: number[]): void {
    traceLine(context, outline)
    context.closePath()
    context.fill()
}
