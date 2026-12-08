// A hand drawn in one of three.js's XR input slots. three.js gives a newly tracked input the first free slot, so a
// slot that held the left hand can hold the right one after tracking drops and returns. Its own XRHandModelFactory
// keeps the mesh of whichever hand connected first, and the right hand's joints then fold up a left-hand mesh until
// the session restarts. This keeps a mesh per side and draws the one that matches, as a silhouette (hand-silhouette.ts).
// Follows OrchestrateXR's player. Ported from Studio's resources/js/xr/hand-meshes.js.
import { Object3D, type XRHandSpace } from 'three'
import { XRHandMeshModel } from 'three/examples/jsm/webxr/XRHandMeshModel.js'
import { drawAsSilhouette } from './hand-silhouette.ts'

// Where the WebXR input profiles' models are found, as three.js's own XR helpers find them: the Engine's own copy of the
// ones a Quest uses (assets/webxr-input-profiles, MIT), beside its code, so a venue never fetches them from anywhere
// else while people are in it. An Experience that serves them elsewhere can point the headset there instead
// (Headset.inputProfiles).
export const INPUT_PROFILES_PATH = new URL('../../assets/webxr-input-profiles/profiles', import.meta.url).href

interface Side {
    holder: Object3D
    model: XRHandMeshModel
}

export class HandMeshes extends Object3D {
    private readonly sides: Partial<Record<XRHandedness, Side>> = {}
    private current: Side | null = null
    private readonly handleConnected = (event: { data: XRInputSource }) => this.show(event.data)

    constructor(
        private readonly hand: XRHandSpace,
        private readonly profiles = INPUT_PROFILES_PATH,
    ) {
        super()
        hand.addEventListener('connected', this.handleConnected)
    }

    show(inputSource: XRInputSource | undefined): void {
        const side = inputSource?.hand ? inputSource.handedness : null
        if (side && !this.sides[side]) {
            const holder = new Object3D()
            this.add(holder)
            // The model arrives lit and casting shadows, and is restyled as it arrives.
            const model = new XRHandMeshModel(holder, this.hand, `${this.profiles}/generic-hand/`, side, null, () => drawAsSilhouette(holder))
            this.sides[side] = { holder, model }
        }
        for (const [name, each] of Object.entries(this.sides)) each.holder.visible = name === side
        this.current = side ? (this.sides[side] ?? null) : null
    }

    override updateMatrixWorld(force?: boolean): void {
        super.updateMatrixWorld(force)
        this.current?.model.updateMesh()
    }

    dispose(): void {
        this.hand.removeEventListener('connected', this.handleConnected)
    }
}
