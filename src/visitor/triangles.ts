// A model's faces as plain triangles, and the height of one straight above or below a point: what the visitor's body is
// stopped by and stands on. Ported from Studio's resources/js/snow-cover.js, where the snow and the rain use them too.
import * as THREE from 'three'

export interface WorldTriangle {
    corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3]
    normal: THREE.Vector3
}

// Every triangle in the model in world space, with its face normal from the cross product: the GLB's vertex normals
// may be smoothed or split.
export function worldTriangles(model: THREE.Object3D): WorldTriangle[] {
    model.updateMatrixWorld(true)
    const triangles: WorldTriangle[] = []
    model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return
        const source = node.geometry as THREE.BufferGeometry
        const geometry = source.index ? source.toNonIndexed() : source
        const positions = geometry.attributes.position!
        for (let index = 0; index < positions.count; index += 3) {
            const corner = (offset: number) => new THREE.Vector3().fromBufferAttribute(positions, index + offset).applyMatrix4(node.matrixWorld)
            const corners: WorldTriangle['corners'] = [corner(0), corner(1), corner(2)]
            const [a, b, c] = corners
            const normal = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize()
            triangles.push({ corners, normal })
        }
        if (geometry !== source) geometry.dispose()
    })
    return triangles
}

// The height of a triangle straight above or below a point, or null when the point is outside its footprint.
export function heightAbove([a, b, c]: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3], point: THREE.Vector3): number | null {
    const determinant = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z)
    if (Math.abs(determinant) < 1e-9) return null
    const first = ((b.z - c.z) * (point.x - c.x) + (c.x - b.x) * (point.z - c.z)) / determinant
    const second = ((c.z - a.z) * (point.x - c.x) + (a.x - c.x) * (point.z - c.z)) / determinant
    const third = 1 - first - second
    if (first < -1e-4 || second < -1e-4 || third < -1e-4) return null
    return first * a.y + second * b.y + third * c.y
}
