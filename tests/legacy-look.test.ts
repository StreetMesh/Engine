// The look Studio was signed off with holds on this three.js; ported from Studio's legacy-look test.
import * as THREE from 'three'
import { expect, it } from 'vitest'
import { seenSharply, SOFT_SHADOWS_KEPT } from '../src/legacy-look.ts'

it('takes a color as written', () => {
    expect(THREE.ColorManagement.enabled).toBe(false)
    expect(new THREE.Color(0x808080).r).toBe(0x80 / 255)
})

it("keeps r147's soft edge on shadows", () => {
    expect(SOFT_SHADOWS_KEPT, 'three.js no longer samples shadows the way legacy-look.ts replaces').toBe(true)
    const sampling = THREE.ShaderChunk.shadowmap_pars_fragment
    const ofALightsMap = sampling.slice(sampling.indexOf('float getShadow( sampler2DShadow'), sampling.indexOf('SHADOWMAP_TYPE_VSM'))
    expect(ofALightsMap).toMatch(/shadow \/= 9\.0;/)
    expect(ofALightsMap).not.toMatch(/interleavedGradientNoise/)
})

it('shows what is behind a lens as it was drawn', () => {
    const lens = seenSharply(new THREE.MeshPhysicalMaterial({ transmission: 1 }))
    const shader = { fragmentShader: THREE.ShaderLib.physical.fragmentShader }
    lens.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer)
    expect(shader.fragmentShader).toMatch(/textureLod\( transmissionSamplerMap, fragCoord\.xy, lod \)/)
    expect(shader.fragmentShader).not.toMatch(/textureBicubic\( transmissionSamplerMap/)
})
