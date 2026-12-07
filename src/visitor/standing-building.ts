// A model's triangles where it stands in the scene, and what's worked out from them: the solid the camera and walkers
// bump into, and the roofs that keep the rain off its floors. Each is worked out when first asked for and kept until
// the model moves or its triangles change, so one model arriving or moving costs the others nothing. Ported from
// Studio's resources/js/site/standing-building.js, which names it for the buildings on a site but stands props the
// same way.
import type * as THREE from 'three'
import type { RoofMap, RoofPatch } from '../weather/precipitation.ts'
import { Solid } from './obstacles.ts'
import type { WorldTriangle } from './triangles.ts'

type Corners = Pick<WorldTriangle, 'corners'>

export class StandingBuilding {
    #solid: Solid | null = null
    #roofs: { layout: string; patch: RoofPatch } | null = null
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

    // The model's patch of roofs for this RoofMap, kept for any map with the same layout.
    roofsOn(map: RoofMap): RoofPatch {
        if (this.#roofs?.layout !== map.layout) this.#roofs = { layout: map.layout, patch: map.patchOf(this.triangles) }
        return this.#roofs.patch
    }
}
