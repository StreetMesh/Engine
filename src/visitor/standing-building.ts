// A model's triangles where it stands in the scene, and the solid the camera and walkers bump into, worked out from
// them when first asked for and kept until the model moves or its triangles change, so one model arriving or moving
// costs the others nothing. Ported from Studio's resources/js/site/standing-building.js, which names it for the
// buildings on a site but stands props the same way; the Engine has no rain yet, so it keeps no roofs.
import type * as THREE from 'three'
import { Solid } from './obstacles.ts'
import type { WorldTriangle } from './triangles.ts'

type Corners = Pick<WorldTriangle, 'corners'>

export class StandingBuilding {
    #solid: Solid | null = null
    readonly triangles: Corners[]

    // object: what stands the model in the scene; triangles: the model's own ({ corners }), in that object's frame.
    // Gives back kept, from the last call, while the model stands where it did then with the same triangles.
    static at(object: THREE.Object3D, triangles: Corners[], kept: StandingBuilding | null = null): StandingBuilding {
        object.updateMatrixWorld()
        const place = object.matrixWorld.elements.join()
        if (kept?.source === triangles && kept.place === place) return kept
        return new StandingBuilding(triangles, object.matrixWorld, place)
    }

    constructor(
        readonly source: Corners[],
        matrixWorld: THREE.Matrix4,
        readonly place: string,
    ) {
        this.triangles = source.map(({ corners }) => ({ corners: corners.map((corner) => corner.clone().applyMatrix4(matrixWorld)) as Corners['corners'] }))
    }

    get solid(): Solid {
        this.#solid ??= new Solid(this.triangles)
        return this.#solid
    }
}
