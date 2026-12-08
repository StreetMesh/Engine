// The visitor: whoever the camera is in an Experience. They arrive where the scene's spawn says, walking, flying or in
// airplane mode, and get about with FlyControls, standing on the Site's ground and stopped by every model in the scene
// and the map's blocks. Switching between walking, flying and airplane mode follows Studio's Site editor
// (resources/js/site/site-editor.js), less its planning tools: the Engine only plays, so it's always in play mode.
// In a headset they get about with the Headset instead, on the same ground and among the same models: walking, their
// feet on what's under them, or flying, holding the height they were at.
import type { World } from 'miniplex'
import * as THREE from 'three'
import type { SpawnComponent } from '../formats.ts'
import { EVERY_HEADSET_ABILITY, Headset, type HeadsetAbilities, type HeadsetWorld } from '../headset/headset.ts'
import { HORIZON_M } from '../site/scenery.ts'
import type { Entity } from '../world.ts'
import { EYE_HEIGHT_M, type Body } from './body.ts'
import { type Abilities, FlyControls } from './fly-controls.ts'
import { Obstacles } from './obstacles.ts'
import { SiteGround } from './site-ground.ts'
import { StandingBuilding } from './standing-building.ts'
import { worldTriangles, type WorldTriangle } from './triangles.ts'

export type Locomotion = SpawnComponent['mode']

// Everything an Experience may switch on or off for its visitors as it runs: each way of getting about, each ability
// the controls have (fly-controls.ts) and each the headset has (headset/headset.ts). All are on until the Experience
// says otherwise.
export type Allowance = Abilities & HeadsetAbilities & Record<Locomotion, boolean>

const HEADSET_ABILITIES = Object.keys(EVERY_HEADSET_ABILITY) as (keyof HeadsetAbilities)[]

// Where a visitor goes when the way they're getting about is switched off: the first of these still allowed.
const FALLBACK: Locomotion[] = ['walk', 'fly', 'airplane']

// The farthest ahead the camera looks for ground to rise over; past it, it rises over where it is.
const FARTHEST_PIVOT_M = 1000
// How high airplane mode takes the camera over what it was looking at, at least and at most.
const LOWEST_AIRPLANE_M = 40
const HIGHEST_AIRPLANE_M = 1500
// Models arrive a level of detail at a time; what the visitor bumps into is measured again once they settle.
const OBSTACLES_SETTLE_MS = 400
// How far a teleport aimed at 45° carries in a headset: across a street and a building or two, as in Studio's Site
// editor.
const HEADSET_REACH_M = 40
// A spawn faces its front, +z, as every entity does.
const FRONT = new THREE.Vector3(0, 0, 1)

// A model's triangles in the frame of what stands it in the scene, and where they stood when last asked.
interface Measured {
    triangles: WorldTriangle[]
    standing: StandingBuilding | null
}

export class Visitor {
    readonly controls: FlyControls
    // Moving about in a headset, once the Experience enters one (Engine.enterHeadset).
    readonly headset: Headset
    // Told each time the way of getting about changes, or is chosen again.
    onLocomotion: (mode: Locomotion) => void = () => {}
    // Told when the visitor, in a headset, looks at the back of a wrist as at a watch: an Experience may open a menu
    // of its own, say. The Engine opens nothing.
    onWristLook: () => void = () => {}
    private readonly modes: Record<Locomotion, boolean> = { walk: true, fly: true, airplane: true }
    private ground = new SiteGround()
    private readonly raycaster = new THREE.Raycaster()
    // By the model or blocks measured: a finer level arriving is a new model to measure.
    private readonly measured = new WeakMap<THREE.Object3D, Measured>()
    private remeasuring: ReturnType<typeof setTimeout> | undefined

    // The pointer looks around and moves on the renderer's canvas; a headset shows the scene through the renderer, and
    // draws its hands and arcs in the scene.
    constructor(
        readonly camera: THREE.PerspectiveCamera,
        renderer: THREE.WebGLRenderer,
        private readonly world: World<Entity>,
        scene: THREE.Scene,
    ) {
        this.controls = new FlyControls(camera, renderer.domElement, { spotAlong: (ray) => this.spotAlong(ray) })
        this.controls.dragToLook = true
        this.controls.body.groundAt = (x, z) => this.ground.heightAt(x, z)
        this.headset = new Headset({ renderer, scene, camera, world: this.headsetWorld() })
    }

    // What the visitor is, solid: a headset's locomotion moves this same body.
    get body(): Body {
        return this.controls.body
    }

    get locomotion(): Locomotion {
        return this.controls.airplane ? 'airplane' : this.controls.walking ? 'walk' : 'fly'
    }

    get allowed(): Readonly<Allowance> {
        return { ...this.modes, ...this.controls.abilities, ...this.headset.abilities }
    }

    // Switches ways of getting about and abilities on or off, such as { airplane: false, zoom: false }. A visitor whose
    // way of getting about is switched off moves to the first still allowed of walking, flying and airplane mode. At
    // least one must stay allowed.
    allow(changes: Partial<Allowance>): void {
        const { walk, fly, airplane, ...abilities } = changes
        const modes = { ...this.modes, ...Object.fromEntries(Object.entries({ walk, fly, airplane }).filter(([, on]) => on !== undefined)) }
        if (!FALLBACK.some((mode) => modes[mode])) throw new Error('A visitor needs at least one way of getting about: walk, fly or airplane.')
        Object.assign(this.modes, modes)
        const inHeadset = (name: string) => (HEADSET_ABILITIES as string[]).includes(name)
        this.headset.allow(Object.fromEntries(Object.entries(abilities).filter(([name]) => inHeadset(name))))
        this.controls.allow(Object.fromEntries(Object.entries(abilities).filter(([name]) => !inHeadset(name))))
        if (!this.modes[this.locomotion]) this.use(FALLBACK.find((mode) => this.modes[mode])!)
    }

    // Stands on the scene's Site, the first if there are several, and bumps into its map's blocks at once.
    standOnSite(): void {
        const site = this.world.with('ground', 'object3d').first
        this.ground = site ? new SiteGround(site.ground, site.object3d) : new SiteGround()
        this.remeasure()
    }

    // Puts the visitor where a spawn stands, facing its front, its rotation's x tipping their view up or down.
    // Walking, they stand on the first surface below it at eye height; flying or in airplane mode, they hold its
    // height. With no spawn, they arrive at the origin.
    arrive(place: THREE.Object3D | null, mode: Locomotion = 'fly'): void {
        const where = new THREE.Vector3()
        const facing = new THREE.Quaternion()
        if (place) {
            place.updateMatrixWorld(true)
            place.getWorldPosition(where)
            place.getWorldQuaternion(facing)
        }
        this.camera.position.copy(where)
        this.controls.walking = this.controls.airplane = false
        this.controls.lookAt(where.clone().add(FRONT.clone().applyQuaternion(facing)))
        if (mode === 'walk') {
            this.controls.walking = true
            this.body.land(this.camera.position)
        }
        // Looking straight down, the spawn's front stays at the top of the view.
        if (mode === 'airplane') {
            const { yaw } = this.controls
            this.controls.setAirplane(true)
            this.controls.yaw = yaw
            this.controls.applyLook()
        }
        this.headset.placeAgain()
        this.onLocomotion(mode)
    }

    // Flies to a spot, looking at another if given: for putting the camera somewhere, such as for a screenshot.
    lookFrom(from: THREE.Vector3, at: THREE.Vector3 | null = null): void {
        if (this.controls.airplane) this.leaveAirplane()
        this.controls.walking = false
        this.camera.position.copy(from)
        if (at) this.controls.lookAt(at)
        this.headset.placeAgain()
        this.onLocomotion('fly')
    }

    // Changes how the visitor gets about, unless that way is switched off; says whether it did.
    use(mode: Locomotion): boolean {
        if (!this.modes[mode]) return false
        if (mode === 'airplane') {
            if (!this.controls.airplane) this.riseIntoAirplane()
            return true
        }
        if (this.controls.airplane) this.leaveAirplane()
        if ((mode === 'walk') !== this.controls.walking) this.toggleWalking()
        else this.onLocomotion(this.locomotion)
        return true
    }

    // Flying to walking and back; out of airplane mode, back to flying, or walking where flying is switched off.
    switchFlyingAndWalking(): boolean {
        return this.use(this.locomotion === 'fly' ? 'walk' : 'fly')
    }

    // Into airplane mode, or out of it to flying, or walking where flying is switched off.
    toggleAirplane(): boolean {
        if (!this.controls.airplane) return this.use('airplane')
        return this.use(this.modes.fly ? 'fly' : 'walk')
    }

    // Walking keeps to the ground and the floors of buildings; flying goes anywhere outside them.
    private toggleWalking(): void {
        if (this.controls.airplane) this.leaveAirplane()
        this.controls.walking = !this.controls.walking
        // A walker lands at once on what's under them, and looks ahead rather than down at it; in a headset, the
        // head does its own looking.
        if (this.controls.walking && this.headset.presenting) this.headset.land()
        else if (this.controls.walking) {
            this.body.land(this.camera.position)
            this.controls.levelOut()
        }
        this.onLocomotion(this.locomotion)
    }

    // Airplane mode rises over whatever is in the middle of the view, as high as it was away, to look straight down.
    private riseIntoAirplane(): void {
        if (this.controls.walking) this.toggleWalking()
        const { position } = this.camera
        const ahead = this.camera.getWorldDirection(new THREE.Vector3())
        const spot = this.ground.raycast(new THREE.Ray(position.clone(), ahead), FARTHEST_PIVOT_M) ?? position.clone().setY(this.ground.heightAt(position.x, position.z))
        const height = THREE.MathUtils.clamp(spot.distanceTo(position), LOWEST_AIRPLANE_M, HIGHEST_AIRPLANE_M)
        position.set(spot.x, spot.y + height, spot.z)
        this.controls.setAirplane(true)
        this.onLocomotion(this.locomotion)
    }

    // A model arrived or moved: the visitor bumps into it once it settles.
    modelsChanged(): void {
        clearTimeout(this.remeasuring)
        this.remeasuring = setTimeout(() => this.remeasure(), OBSTACLES_SETTLE_MS)
    }

    update(seconds: number): void {
        if (this.headset.presenting) this.headset.update(performance.now())
        else this.controls.update(seconds)
    }

    // What the headset stands the visitor in: where they are now, the Site's ground, and the models and the map's
    // blocks, both to land on and, through the body, to step on and be stopped by. Entering, they keep their place and
    // heading, the floor of the room under their eyes: on the ground if walking, in the air if flying.
    private headsetWorld(): HeadsetWorld {
        return {
            start: () => {
                const { x, y, z } = this.camera.position
                return { x, y: y - EYE_HEIGHT_M, z, heading: this.controls.yaw }
            },
            ground: {
                heightAt: (x, z) => this.ground.heightAt(x, z),
                normalAt: (x, z) => this.ground.normalAt(x, z),
            },
            // As in Studio's Site editor: the placed models, not the map's blocks, which are one mesh over the whole
            // Site and would put every triangle of the town in every stretch of the arc.
            landing: () => this.shownModels().map((object) => ({ object, bounds: new THREE.Box3().setFromObject(object) })),
            reach: () => HEADSET_REACH_M,
            body: this.body,
            walking: () => this.controls.walking,
            onStart: () => {
                if (this.controls.mouseLooking()) document.exitPointerLock()
                this.controls.enabled = false
                this.controls.held.clear()
            },
            onEnd: () => (this.controls.enabled = true),
            onWristLook: () => this.onWristLook(),
        }
    }

    private leaveAirplane(): void {
        this.controls.setAirplane(false)
    }

    // What the visitor bumps into: every model's finest level loaded so far where it stands, and the map's blocks.
    // Models are found by their model component, which they have from the start, since their levels come later.
    private remeasure(): void {
        const solids: StandingBuilding[] = []
        for (const { object3d, levels } of this.world.with('model', 'object3d')) {
            const finest = levels && levels.loaded.get(Math.min(...levels.loaded.keys()))
            if (finest) solids.push(this.standing(object3d, finest))
        }
        for (const { object3d, blocks } of this.world.with('blocks', 'object3d')) solids.push(this.standing(object3d, blocks))
        this.body.obstacles = new Obstacles(solids.map((building) => building.solid))
    }

    // A model where its holder stands it now, measured once in the holder's frame so it moves with it.
    private standing(holder: THREE.Object3D, model: THREE.Object3D): StandingBuilding {
        let measured = this.measured.get(model)
        if (!measured) {
            holder.remove(model)
            measured = { triangles: worldTriangles(model), standing: null }
            holder.add(model)
            this.measured.set(model, measured)
        }
        measured.standing = StandingBuilding.at(holder, measured.triangles, measured.standing)
        return measured.standing
    }

    // The nearest model, block or ground a ray meets, or null when it meets only open sky.
    private spotAlong(ray: THREE.Ray): THREE.Vector3 | null {
        this.raycaster.ray.copy(ray)
        const blocks = [...this.world.with('blocks')].map(({ blocks }) => blocks)
        const [hit] = this.raycaster.intersectObjects([...this.shownModels(), ...blocks], true)
        const ground = this.ground.raycast(ray, HORIZON_M)
        if (!hit) return ground
        return ground && ground.distanceTo(ray.origin) < hit.distance ? ground : hit.point
    }

    // Only the level of each model that shows: a raycaster would meet the hidden ones too.
    private shownModels(): THREE.Object3D[] {
        const shown: THREE.Object3D[] = []
        for (const { levels } of this.world.with('model')) {
            const model = levels?.shown == null ? undefined : levels.loaded.get(levels.shown)
            if (model) shown.push(model)
        }
        return shown
    }
}
