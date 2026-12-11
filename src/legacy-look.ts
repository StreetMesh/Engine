// Keeps the look Studio was signed off with on three.js r147, on the three.js the Engine runs: colors are taken as
// written, shadows have r147's soft edge, and a lens shows what's behind it as r147 drew it. Studio's own viewers do the
// same (its legacy-look.js), so a model looks in an Experience as it does in Studio. Lights are scaled in sky.ts.
// Retuning to managed color and physically based light is a separate, deliberate step.
//
// Imported first by anything that makes a color as it loads: three.js converts a color as it's made, so one made
// before color management is switched off stays converted and comes out darker.
import { ColorManagement, ShaderChunk, type Material } from 'three'

ColorManagement.enabled = false

// r147's soft shadows, which r182 took away: nine filtered samples a texel apart, the same for every pixel. What
// three.js does in its place, five samples turned by noise that differs from one screen pixel to the next, leaves a
// grain along every shadow's edge. It goes into three.js's own shadow code, so it holds for every PCFShadowMap drawn
// with this three.js, Studio's included when the Engine runs in its pages.
const SOFT_EDGE = /* glsl */ `vec2 texelSize = vec2( 1.0 ) / shadowMapSize;

				shadow = 0.0;

				for ( int across = - 1; across <= 1; across ++ ) {

					for ( int down = - 1; down <= 1; down ++ ) {

						shadow += texture( shadowMap, vec3( shadowCoord.xy + vec2( across, down ) * texelSize, shadowCoord.z ) );

					}

				}

				shadow /= 9.0;`
// The sampling inside getShadow for a directional or spot light's map, as three.js r185 writes it.
const NOISY_EDGE = /vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;\s*float radius = shadowRadius \* texelSize\.x;\s*float phi = interleavedGradientNoise[\s\S]*?\) \* 0\.2;/

ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(NOISY_EDGE, SOFT_EDGE)

// Whether shadows have the soft edge: false after a three.js upgrade that changed the code this replaces, when the
// replacement needs writing again.
export const SOFT_SHADOWS_KEPT = ShaderChunk.shadowmap_pars_fragment.includes(SOFT_EDGE)

// Shows what's behind a lens as it was drawn. This three.js would soften it, reading the picture behind the lens
// through a blurring filter, and the eyes behind a pair of glasses would lose their crisp edge.
export function seenSharply<Lens extends Material>(lens: Lens): Lens {
    const sharp = ShaderChunk.transmission_pars_fragment.replace('textureBicubic( transmissionSamplerMap', 'textureLod( transmissionSamplerMap')
    lens.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <transmission_pars_fragment>', sharp)
    }
    lens.customProgramCacheKey = () => 'lens-seen-sharply'
    return lens
}
