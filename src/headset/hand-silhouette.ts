// Draws the hands as a flat, see-through silhouette with a light outline, the way Meta's system hands look and the way
// OrchestrateXR draws them (its handSilhouette.js, after OXRHandSilhouette in its Unity SDK), rather than as a lit
// model. Ported from Studio's resources/js/xr/hand-silhouette.js.
//
// Three passes over the one hand mesh, in this order:
//
//   depth    writes depth only, so the fill sees just the nearest surface of the hand;
//   fill     the translucent fill, one layer deep however the fingers overlap;
//   outline  back faces pushed out along their normals, and pushed back from the eye in depth alone, so they stay where
//            they are on screen. Wherever the hand covers them its nearest surface hides them, which leaves a rim
//            outside the silhouette and nothing inside it: without the push back, every bulge that turns away from the
//            viewer, like the base of the thumb, would draw a stray line.
//
// OrchestrateXR hides the inside of the outline with the stencil buffer instead. A headset's framebuffer is set up by
// three.js and the browser between them, and on a Quest the outline never showed that way, so this needs only depth.
import { BackSide, Color, FrontSide, MeshBasicMaterial, type Object3D, type SkinnedMesh } from 'three'

// After the scene's other see-through things.
export const HAND_RENDER_ORDER = 9000

const OUTLINE_WIDTH_M = 0.0015
// Thinner than a finger, so the hand hides the outline behind it; far less than the hand is from anything else.
const OUTLINE_BEHIND_M = 0.01

interface Passes {
    depth: MeshBasicMaterial
    fill: MeshBasicMaterial
    outline: MeshBasicMaterial
}

let materials: Passes | null = null

// The hands stand apart from the scene, so neither fog nor the sky's colour tints them.
function silhouetteMaterials(): Passes {
    materials ??= {
        depth: new MeshBasicMaterial({
            transparent: true,
            colorWrite: false,
            depthWrite: true,
            side: FrontSide,
            fog: false,
        }),
        fill: new MeshBasicMaterial({
            color: new Color(0.08, 0.08, 0.1),
            opacity: 0.55,
            transparent: true,
            depthWrite: false,
            side: FrontSide,
            fog: false,
        }),
        outline: pushedOut(
            new MeshBasicMaterial({
                color: new Color(0.85, 0.87, 0.92),
                opacity: 0.9,
                transparent: true,
                depthWrite: false,
                side: BackSide,
                fog: false,
            }),
            OUTLINE_WIDTH_M,
        ),
    }
    return materials
}

// Pushes each vertex out along its skinned normal, in world space, so the outline is the same width whatever scale the
// hand mesh was made at; then pushes its depth, and only its depth, away from the eye.
function pushedOut(material: MeshBasicMaterial, width: number): MeshBasicMaterial {
    material.onBeforeCompile = (shader) => {
        shader.uniforms.outlineWidth = { value: width }
        shader.uniforms.outlineBehind = { value: OUTLINE_BEHIND_M }
        shader.vertexShader = shader.vertexShader.replace('void main() {', 'uniform float outlineWidth;\nuniform float outlineBehind;\nvoid main() {').replace(
            '#include <project_vertex>',
            `
            vec4 worldPosition = modelMatrix * vec4( transformed, 1.0 );
            worldPosition.xyz += normalize( ( modelMatrix * vec4( objectNormal, 0.0 ) ).xyz ) * outlineWidth;
            vec4 mvPosition = viewMatrix * worldPosition;
            gl_Position = projectionMatrix * mvPosition;
            vec4 behind = projectionMatrix * vec4( mvPosition.xy, mvPosition.z - outlineBehind, 1.0 );
            gl_Position.z = behind.z / behind.w * gl_Position.w;
            `,
        )
    }
    material.customProgramCacheKey = () => 'hand-outline'
    return material
}

// Restyles a loaded hand model: its skinned mesh becomes the depth pass, and two copies sharing its geometry and
// skeleton draw the fill and the outline. Gives back whether there was a mesh to restyle.
export function drawAsSilhouette(object: Object3D): boolean {
    const mesh = object.getObjectByProperty('type', 'SkinnedMesh') as SkinnedMesh | undefined
    if (!mesh?.parent) return false
    const { depth, fill, outline } = silhouetteMaterials()
    for (const material of [mesh.material].flat()) material.dispose()
    mesh.castShadow = false
    mesh.receiveShadow = false
    ;[depth, fill, outline].forEach((material, index) => {
        const pass = index === 0 ? mesh : mesh.clone()
        pass.material = material
        pass.renderOrder = HAND_RENDER_ORDER + index
        if (pass !== mesh) mesh.parent!.add(pass)
    })
    return true
}
