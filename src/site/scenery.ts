// The ground a Site stands on: its measured square, shaped by its pads, and level ground from there to the horizon,
// with the map painted on it and any snow lying over both. Ported from Studio's resources/js/site/site-scenery.js, without the editor's planning
// grid; the sky and light are the Engine's (sky.ts), since a scene may have them with no Site at all.
import * as THREE from 'three'
import { snowOnGround, type Snowfall } from '../weather/snow-cover.ts'
import type { Ground } from './ground.ts'

const GROUND = 0x222725
// The ground runs out past anything the fog lets through.
export const HORIZON_M = 30000

export interface MapPaint {
    texture: THREE.Texture
    size: number
}

// The measured square and the ground beyond it, as meshes sharing one material.
export function groundMeshes(ground: Ground, map: MapPaint | null, snowfall: Snowfall): THREE.Mesh[] {
    const material = paintedGround(snowOnGround(new THREE.MeshStandardMaterial({ color: GROUND, roughness: 1 }), snowfall), map)
    const mesh = (geometry: THREE.BufferGeometry) => {
        const part = new THREE.Mesh(geometry, material)
        part.receiveShadow = true
        part.castShadow = ground.measured
        return part
    }
    const beyond = mesh(beyondGeometry(ground))
    beyond.position.y = ground.beyond
    return ground.measured ? [mesh(landGeometry(ground)), beyond] : [beyond]
}

// Paints the map over the ground's own surface, so it follows the terrain and never fights it for depth, and under any
// snow lying on it: the snow's hook runs first, and the map goes in straight after the ground's own colour, ahead of
// the snow's.
function paintedGround(material: THREE.MeshStandardMaterial, map: MapPaint | null): THREE.MeshStandardMaterial {
    if (!map) return material
    const snow = material.onBeforeCompile.bind(material)
    material.onBeforeCompile = (shader, renderer) => {
        snow(shader, renderer)
        Object.assign(shader.uniforms, { uMap: { value: map.texture }, uMapSize: { value: map.size } })
        shader.vertexShader = 'varying vec3 vGroundWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n    vGroundWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        shader.fragmentShader =
            'varying vec3 vGroundWorld;\nuniform sampler2D uMap;\nuniform float uMapSize;\n' +
            shader.fragmentShader.replace(
                '#include <color_fragment>',
                /* glsl */ `#include <color_fragment>
    vec2 mapSpot = vGroundWorld.xz / uMapSize + 0.5;
    float onMap = step(0.0, mapSpot.x) * step(mapSpot.x, 1.0) * step(0.0, mapSpot.y) * step(mapSpot.y, 1.0);
    vec4 mapped = texture2D(uMap, mapSpot);
    diffuseColor.rgb = mix(diffuseColor.rgb, mapped.rgb, mapped.a * onMap);`,
            )
    }
    material.customProgramCacheKey = () => 'site-ground-mapped'
    return material
}

// The measured square: a vertex for every sample, shaped by the ground, pads and all.
function landGeometry(ground: Ground): THREE.BufferGeometry {
    const { samples, size, spacing } = ground
    const half = size / 2
    const positions = new Float32Array(samples * samples * 3)
    for (let row = 0; row < samples; row++) {
        for (let column = 0; column < samples; column++) {
            const x = column * spacing - half
            const z = row * spacing - half
            positions.set([x, ground.heightAt(x, z), z], (row * samples + column) * 3)
        }
    }

    // Each normal leans away from the slope across its neighbours.
    const normals = new Float32Array(samples * samples * 3)
    const height = (column: number, row: number) => positions[(clamp(row, samples) * samples + clamp(column, samples)) * 3 + 1]!
    const normal = new THREE.Vector3()
    for (let row = 0; row < samples; row++) {
        for (let column = 0; column < samples; column++) {
            normal.set(height(column - 1, row) - height(column + 1, row), 2 * spacing, height(column, row - 1) - height(column, row + 1)).normalize()
            normals.set([normal.x, normal.y, normal.z], (row * samples + column) * 3)
        }
    }

    const indices = new Uint32Array((samples - 1) * (samples - 1) * 6)
    let next = 0
    for (let row = 0; row < samples - 1; row++) {
        for (let column = 0; column < samples - 1; column++) {
            const corner = row * samples + column
            indices.set([corner, corner + samples, corner + 1, corner + 1, corner + samples, corner + samples + 1], next)
            next += 6
        }
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    geometry.computeBoundingSphere()
    return geometry
}

// Level ground from the measured square's edges, or from the middle on flat ground, out to the horizon.
function beyondGeometry(ground: Ground): THREE.BufferGeometry {
    const outline = new THREE.Shape([
        new THREE.Vector2(-HORIZON_M, -HORIZON_M),
        new THREE.Vector2(HORIZON_M, -HORIZON_M),
        new THREE.Vector2(HORIZON_M, HORIZON_M),
        new THREE.Vector2(-HORIZON_M, HORIZON_M),
    ])
    if (ground.measured) {
        const half = ground.size / 2
        outline.holes.push(new THREE.Path([new THREE.Vector2(-half, -half), new THREE.Vector2(-half, half), new THREE.Vector2(half, half), new THREE.Vector2(half, -half)]))
    }
    return new THREE.ShapeGeometry(outline).rotateX(-Math.PI / 2)
}

function clamp(index: number, samples: number): number {
    return Math.min(samples - 1, Math.max(0, index))
}
