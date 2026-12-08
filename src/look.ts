// How a model from Studio is shown: flat-shaded, every face one colour cell of its palette atlas, casting and taking
// shadows, with the windows the pipeline marked as glass able to glow at night. Ported from Studio's building-look.js,
// with its colour and intensity, so a building looks in the Engine as it does on Studio's Site page.
import * as THREE from 'three'

const WINDOW_LIGHT = 0xffc46b
const WINDOW_LIGHT_INTENSITY = 1.6

// Prepares a loaded model and gives back its window glass, for lightWindows.
export function presentModel(model: THREE.Object3D): THREE.MeshStandardMaterial[] {
    const windowGlass: THREE.MeshStandardMaterial[] = []
    model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return
        node.castShadow = true
        node.receiveShadow = true
        const material = node.material as THREE.MeshStandardMaterial
        // Every face samples the middle of one flat colour cell, so the atlas must never blend cells.
        if (material.map) {
            material.map.magFilter = THREE.NearestFilter
            material.map.minFilter = THREE.NearestFilter
            material.map.generateMipmaps = false
            material.map.needsUpdate = true
        }
        const cells = node.userData.lit_atlas_cells as number[] | undefined
        if (cells) {
            material.emissiveMap = windowMask(cells, node.userData.atlas_cells_per_side as number)
            material.emissive = new THREE.Color(WINDOW_LIGHT)
            windowGlass.push(material)
        }
        material.flatShading = true
        material.needsUpdate = true
    })
    return windowGlass
}

// windows: how brightly they glow, from the sky: 0 by day, 1 at night.
export function lightWindows(windowGlass: THREE.MeshStandardMaterial[], windows: number): void {
    for (const material of windowGlass) material.emissiveIntensity = windows * WINDOW_LIGHT_INTENSITY
}

// One texel per atlas cell, white where the cell is window glass. glTF flips V, so the pipeline's bottom-up rows count
// down from the top here.
function windowMask(cells: number[], perSide: number): THREE.DataTexture {
    const texels = new Uint8Array(perSide * perSide * 4)
    for (const cell of cells) {
        const row = perSide - 1 - Math.floor(cell / perSide)
        texels.set([255, 255, 255, 255], (row * perSide + (cell % perSide)) * 4)
    }
    const texture = new THREE.DataTexture(texels, perSide, perSide)
    texture.magFilter = THREE.NearestFilter
    texture.minFilter = THREE.NearestFilter
    texture.needsUpdate = true
    return texture
}
