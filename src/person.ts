// People: a VRM avatar standing in a scene. A VRM rests in a T pose, so until the Engine plays clips a person stands at
// rest instead, arms at their sides. Loaded as Studio's person viewer loads them (person-viewer.js): the humanoid's core
// only, with the materials the file carries.
import { VRMCoreLoaderPlugin, type VRMCore } from '@pixiv/three-vrm-core'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { seenSharply } from './legacy-look.ts'

// How far each arm hangs below the T pose's level.
const ARMS_DOWN = (72 * Math.PI) / 180

const loader = new GLTFLoader()
loader.register((parser) => new VRMCoreLoaderPlugin(parser))

export async function loadPerson(bytes: ArrayBuffer): Promise<THREE.Object3D> {
    const gltf = await loader.parseAsync(bytes, '')
    const person = gltf.userData.vrmCore as VRMCore
    // VRM 0 models face −z; everything in a scene fronts +z, as VRM 1 does.
    if (person.meta?.metaVersion === '0') person.scene.rotation.y = Math.PI
    standAtRest(person)
    person.scene.traverse((part) => {
        part.castShadow = part.receiveShadow = true
        // A skinned figure's bounds are those of its rest pose, so a moved limb would be culled.
        part.frustumCulled = false
        // A lens is faintly see-through for apps that can't refract; here it refracts, which three.js does only for a
        // surface drawn solid.
        for (const material of [(part as THREE.Mesh).material ?? []].flat() as THREE.MeshPhysicalMaterial[]) {
            if (material.transmission > 0) Object.assign(seenSharply(material), { transparent: false, opacity: 1 })
        }
    })
    return person.scene
}

// Facing +z, the left arm reaches along +x and the right along −x; each turns about z to hang down.
function standAtRest(person: VRMCore): void {
    const left = person.humanoid.getNormalizedBoneNode('leftUpperArm')
    const right = person.humanoid.getNormalizedBoneNode('rightUpperArm')
    if (left) left.rotation.z = -ARMS_DOWN
    if (right) right.rotation.z = ARMS_DOWN
    person.humanoid.update()
}
