// The weather on the ground: rain or snow falling round the eye, landing on the roofs of the models standing in the
// scene or on the Site's ground, and the snow that builds up on every model and the ground while it falls and melts
// with the daylight once it stops. Ported from Studio's resources/js/site/site-scenery.js and plot-view.js, which do
// this for a Site's plots; the Engine does it for every model in the scene, plot or prop.
import type { World } from 'miniplex'
import * as THREE from 'three'
import type { EnvironmentComponent, Weather } from '../formats.ts'
import { plannedArea } from '../site/site.ts'
import type { Sky } from '../sky.ts'
import { SiteGround } from '../visitor/site-ground.ts'
import { StandingBuilding } from '../visitor/standing-building.ts'
import { worldTriangles, type WorldTriangle } from '../visitor/triangles.ts'
import type { Entity } from '../world.ts'
import { type Downfall, Precipitation, RoofMap } from './precipitation.ts'
import { SNOW_COLOUR, SnowCover, Snowfall } from './snow-cover.ts'

// How far snow on the ground brightens the light bouncing up into the shadows.
const SNOW_BOUNCE = 0.5
// New models change where rain lands; the roofs are measured again once they settle.
const ROOFS_SETTLE_MS = 600

// A level of a model, measured off what stands it in the scene, so its triangles are in that frame and move with it.
interface Measured {
    holder: THREE.Object3D
    model: THREE.Object3D
    triangles: WorldTriangle[] | null
    standing: StandingBuilding | null
    snow: SnowCover
}

export class WeatherEffects {
    readonly snowfall = new Snowfall()
    private weather: Weather = 'clear'
    private precipitation: Precipitation | null = null
    private roofs: RoofMap | null = null
    private remeasuring: ReturnType<typeof setTimeout> | undefined
    // By each level's model: a finer level arriving is a new model to measure and cover.
    private readonly measured = new WeakMap<THREE.Object3D, Measured>()
    private readonly eye = new THREE.Vector3()

    constructor(
        private readonly scene: THREE.Scene,
        private readonly world: World<Entity>,
        private readonly sky: Sky,
    ) {}

    // Starts or stops the rain or snow for the sky as it has just been set. Under a flat colour nothing falls, and any
    // snow lying stays, since there's no sun to melt it.
    set(environment: EnvironmentComponent): void {
        this.weather = environment.sky === 'daylight' ? environment.weather : 'clear'
        const kind = this.sky.atmosphere?.precipitation ?? null
        if (this.precipitation?.kind === kind) return
        this.stopPrecipitating()
        if (kind) this.startPrecipitating(kind)
    }

    // A model arrived or changed: rain finds its roofs once things settle.
    modelsChanged(): void {
        if (!this.precipitation) return
        clearTimeout(this.remeasuring)
        this.remeasuring = setTimeout(() => this.useRoofs(this.roofMap()), ROOFS_SETTLE_MS)
    }

    // camera: whoever is looking, the rain and snow falling round where it is in the world, which in a headset is the
    // head.
    update(seconds: number, camera: THREE.Camera): void {
        this.precipitation?.fall(seconds, camera.getWorldPosition(this.eye))
        this.snowfall.step(seconds, this.weather, this.sky.atmosphere?.daylight ?? 0)
        this.sky.bounceOff(SNOW_COLOUR, Math.min(1, this.snowfall.cover) * SNOW_BOUNCE)
        for (const { object3d, levels } of this.world.with('levels', 'object3d')) {
            for (const model of levels.loaded.values()) this.measure(object3d, model).snow.update(model.visible)
        }
    }

    private startPrecipitating(kind: Downfall): void {
        this.roofs = this.roofMap()
        this.precipitation = new Precipitation(kind, this.roofs)
        this.scene.add(this.precipitation.object)
    }

    private stopPrecipitating(): void {
        clearTimeout(this.remeasuring)
        this.precipitation?.dispose()
        this.roofs?.dispose()
        this.precipitation = null
        this.roofs = null
    }

    private useRoofs(roofs: RoofMap): void {
        if (!this.precipitation) return roofs.dispose()
        this.precipitation.useRoofs(roofs)
        this.roofs?.dispose()
        this.roofs = roofs
    }

    // Every model's roofs over the Site's planned area, the first Site if there are several, as Studio's Site editor
    // lays them over its plan. Past the plan, rain falls to the level the measured ground eases to; with no Site, to
    // level ground at 0.
    private roofMap(): RoofMap {
        const site = this.world.with('plan', 'ground', 'object3d').first
        const { west, east, north, south } = site?.plan ?? plannedArea([])
        const beyond = site?.ground.beyond ?? 0
        site?.object3d.updateWorldMatrix(true, false)
        const toWorld = site?.object3d.matrixWorld ?? new THREE.Matrix4()
        const frame = new THREE.Box3().setFromPoints(
            [
                [west, north],
                [east, north],
                [east, south],
                [west, south],
            ].map(([x, z]) => new THREE.Vector3(x, beyond, z).applyMatrix4(toWorld)),
        )
        const ground = site ? new SiteGround(site.ground, site.object3d) : new SiteGround()
        const roofs = new RoofMap(frame, (x, z) => ground.heightAt(x, z))
        for (const building of this.standingBuildings()) roofs.lay(building.roofsOn(roofs))
        return roofs
    }

    // Every model's finest level loaded so far, where it stands now.
    private standingBuildings(): StandingBuilding[] {
        const standing: StandingBuilding[] = []
        for (const { object3d, levels } of this.world.with('levels', 'object3d')) {
            if (levels.loaded.size === 0) continue
            const measured = this.measure(object3d, levels.loaded.get(Math.min(...levels.loaded.keys()))!)
            measured.standing = StandingBuilding.at(object3d, trianglesOf(measured), measured.standing)
            standing.push(measured.standing)
        }
        return standing
    }

    // A level as the weather sees it, its snow made lazily: only once snow lies on it while it shows.
    private measure(holder: THREE.Object3D, model: THREE.Object3D): Measured {
        const measured = this.measured.get(model)
        if (measured) return measured
        const level: Measured = { holder, model, triangles: null, standing: null, snow: new SnowCover(() => trianglesOf(level), this.snowfall) }
        holder.add(level.snow.object)
        this.measured.set(model, level)
        return level
    }
}

// Measured once, off what stands it, so its triangles are in that frame.
function trianglesOf(level: Measured): WorldTriangle[] {
    if (level.triangles) return level.triangles
    level.holder.remove(level.model)
    level.triangles = worldTriangles(level.model)
    level.holder.add(level.model)
    return level.triangles
}
