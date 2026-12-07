// The sky over a scene and the light it gives: daylight at an hour in a kind of weather, as Studio shows its Sites, or a
// flat colour. The values are Studio's, tuned on three.js r147 without physical light units; the Engine multiplies
// intensities by π to light a scene as r147 did (engine.ts keeps r147's colour handling too).
import * as THREE from 'three'
import { atmosphere, type Atmosphere } from './atmosphere.ts'
import type { EnvironmentComponent } from './formats.ts'

// r155 and later light in physical units; r147's legacy lights were π times weaker for the same number.
const LEGACY_LIGHT = Math.PI
// Shadows sharp enough to read stop paying off across a very large area.
const SHADOWED_HALF_EXTENT_M = 250

export interface Area {
    middle: THREE.Vector3
    span: number
}

export class Sky {
    readonly hemisphere = new THREE.HemisphereLight()
    readonly sun = new THREE.DirectionalLight()
    private light: Atmosphere | null = null
    private area: Area = { middle: new THREE.Vector3(), span: 200 }

    constructor(private readonly scene: THREE.Scene) {
        scene.fog = new THREE.Fog(0xffffff)
        this.sun.castShadow = true
        this.sun.shadow.mapSize.set(4096, 4096)
        this.sun.shadow.bias = -0.0004
        scene.add(this.hemisphere, this.sun, this.sun.target)
    }

    // How brightly windows glow under the sky as it is: 0 by day, 1 at night, and 0 under a flat colour.
    get windows(): number {
        return this.light?.windows ?? 0
    }

    // The light under a daylight sky, or null under a flat colour.
    get atmosphere(): Atmosphere | null {
        return this.light
    }

    // Lightens the light bouncing up from the ground towards a colour lying on it, such as snow, by a share of 0 to 1.
    bounceOff(colour: THREE.Color, share: number): void {
        if (this.light) this.hemisphere.groundColor.set(this.light.groundLight).lerp(colour, share)
    }

    set(environment: EnvironmentComponent): void {
        if (environment.sky === 'color') {
            this.light = null
            this.scene.background = new THREE.Color(environment.color)
            this.scene.fog = null
            this.hemisphere.intensity = LEGACY_LIGHT
            this.sun.intensity = 0
            return
        }

        const light = atmosphere(environment.hour, environment.weather)
        this.light = light
        this.scene.background = new THREE.Color(light.sky)
        this.scene.fog = new THREE.Fog(light.sky)
        this.hemisphere.color.set(light.skyLight)
        this.hemisphere.groundColor.set(light.groundLight)
        this.hemisphere.intensity = light.ambient * LEGACY_LIGHT
        this.sun.color.set(light.sunColour)
        this.sun.intensity = light.sunIntensity * LEGACY_LIGHT
        this.fit(this.area)
    }

    // Aims the sun's shadows at an area and thins the air over a distance that suits its size, as Studio does for a
    // Site's plan.
    fit(area: Area): void {
        this.area = area
        const light = this.light
        if (!light || !(this.scene.fog instanceof THREE.Fog)) return
        const fog = light.fog ?? { near: 1.5, far: 5 + 600 / area.span }
        this.scene.fog.near = area.span * fog.near
        this.scene.fog.far = area.span * fog.far

        const reach = Math.min(area.span / 2, SHADOWED_HALF_EXTENT_M) * 1.2
        this.sun.target.position.copy(area.middle)
        this.sun.position.copy(light.direction).multiplyScalar(reach * 2).add(area.middle)
        Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 5 })
        this.sun.shadow.camera.updateProjectionMatrix()
    }
}
