// The ground the visitor stands on, in the scene's frame: a Site's Ground carried by its entity's transform, or level
// at 0 where there's no Site. A Site stands still once it's stood, so its transform is read once.
import * as THREE from 'three'
import { Ground } from '../site/ground.ts'

export class SiteGround {
    private readonly toScene = new THREE.Matrix4()
    private readonly toSite = new THREE.Matrix4()
    private readonly scale: number

    // ground: the Site's own, or else level ground at 0; frame: the object that stands the Site in the scene.
    constructor(
        private readonly ground = new Ground(null, 0, 0),
        frame: THREE.Object3D | null = null,
    ) {
        if (frame) {
            frame.updateMatrixWorld(true)
            this.toScene.copy(frame.matrixWorld)
            this.toSite.copy(frame.matrixWorld).invert()
        }
        this.scale = this.toScene.getMaxScaleOnAxis()
    }

    // The ground's height under a spot. A Site turned about the vertical, moved or scaled is exact; one tipped over
    // is followed only roughly, since the spot is taken straight across into its frame.
    heightAt(x: number, z: number): number {
        const spot = new THREE.Vector3(x, 0, z).applyMatrix4(this.toSite)
        spot.y = this.ground.heightAt(spot.x, spot.z)
        return spot.applyMatrix4(this.toScene).y
    }

    // Which way the ground faces under a spot, from its slope between neighbours this far either side, as Studio's
    // terrain.js has it: what a headset's teleport can land on.
    normalAt(x: number, z: number, step = 0.5): THREE.Vector3 {
        const eastward = this.heightAt(x + step, z) - this.heightAt(x - step, z)
        const southward = this.heightAt(x, z + step) - this.heightAt(x, z - step)
        return new THREE.Vector3(-eastward, 2 * step, -southward).normalize()
    }

    // Where a ray first meets the ground, or null if it never does before `far`.
    raycast(ray: THREE.Ray, far: number): THREE.Vector3 | null {
        const hit = this.ground.raycast(ray.clone().applyMatrix4(this.toSite), far / this.scale)
        return hit && hit.applyMatrix4(this.toScene)
    }
}
