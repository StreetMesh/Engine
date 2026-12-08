// The Engine: opens an Experience's scene, stands its entities in a three.js scene, and draws it every frame.
//
// It renders as Studio's viewers did on three.js r147, so what Studio shows and what the Engine shows match: colours
// are taken as written (no colour management) and output as sRGB, and light intensities are scaled to r147's legacy
// units (sky.ts). Retuning to physically based light is a separate, deliberate step.
import type { World } from 'miniplex'
import * as THREE from 'three'
import { PinnedFiles } from './assets.ts'
import { pixelAngle } from './detail-levels.ts'
import type { AssetsLock, EnvironmentComponent, Scene } from './formats.ts'
import { lightWindows } from './look.ts'
import { loadModel, showLevels } from './models.ts'
import { standSite } from './site/site.ts'
import { HORIZON_M } from './site/scenery.ts'
import { Sky } from './sky.ts'
import { Visitor } from './visitor/visitor.ts'
import type { Snowfall } from './weather/snow-cover.ts'
import { WeatherEffects } from './weather/weather.ts'
import { applyTransform, createWorld, type Entity } from './world.ts'

THREE.ColorManagement.enabled = false

export class Engine {
    readonly renderer: THREE.WebGLRenderer
    readonly scene = new THREE.Scene()
    readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, HORIZON_M)
    readonly world: World<Entity> = createWorld()
    // Whoever the camera is: where they arrive and how they get about.
    readonly visitor: Visitor
    private readonly sky = new Sky(this.scene)
    private readonly weather = new WeatherEffects(this.scene, this.world, this.sky)
    private files: PinnedFiles | null = null
    private readonly onFrame = new Set<(seconds: number) => void>()

    constructor(canvas: HTMLCanvasElement) {
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        this.renderer.outputColorSpace = THREE.SRGBColorSpace
        this.renderer.shadowMap.enabled = true
        this.renderer.shadowMap.type = THREE.PCFShadowMap
        this.renderer.shadowMap.autoUpdate = false
        this.visitor = new Visitor(this.camera, this.renderer, this.world, this.scene)
    }

    // Opens a scene: root is the Experience's address, where assets.lock.json and assets/ sit; scene is its path there.
    async open(root: string | URL, scene: string): Promise<void> {
        const base = new URL(root, location.href)
        this.files = new PinnedFiles(base)
        const [lock, file] = await Promise.all([this.files.plain<AssetsLock>('assets.lock.json'), this.files.plain<Scene>(scene)])

        const entities = this.addEntities(file, lock)
        const environment = entities.find((entity) => entity.environment)?.environment ?? { sky: 'daylight', hour: 12, weather: 'clear' }
        this.sky.set(environment)

        for (const entity of entities.filter((each) => each.site)) {
            this.sky.fit(await standSite(entity, this.world, this.files, this.renderer.capabilities.maxTextureSize, this.snowfall))
        }
        this.weather.set(environment)
        this.visitor.standOnSite()
        const spawn = entities.find((entity) => entity.id === file.arrive_at)
        this.visitor.arrive(spawn?.object3d ?? null, spawn?.spawn?.mode)
        this.reshadow()

        // Models stream in after the scene opens; each one that arrives changes the shadows and what the visitor bumps into,
        // and its windows take the light as it is.
        for (const entity of this.world.with('model', 'asset', 'object3d')) {
            const arrived = () => {
                lightWindows(entity.windowGlass ?? [], this.sky.windows)
                this.reshadow()
                this.visitor.modelsChanged()
                this.weather.modelsChanged()
            }
            loadModel(entity, this.files, arrived).catch((failure) => console.error(`${entity.id} didn't load`, failure))
        }
    }

    // The snow lying on the scene. It builds up while snow falls and melts with the daylight after; an Experience can
    // hold(amount) it instead, from 0 to 1, such as to open already snowy, and release() it to the weather again.
    get snowfall(): Snowfall {
        return this.weather.snowfall
    }

    // Changes the sky as the scene runs, such as to another hour or kind of weather, and every window's glow and the
    // rain or snow with it.
    setEnvironment(environment: EnvironmentComponent): void {
        this.sky.set(environment)
        this.weather.set(environment)
        for (const entity of this.world.with('windowGlass')) lightWindows(entity.windowGlass, this.sky.windows)
        this.reshadow()
    }

    // Runs every frame from now on, with the seconds since the last.
    everyFrame(step: (seconds: number) => void): void {
        this.onFrame.add(step)
    }

    start(): void {
        const timer = new THREE.Timer()
        this.renderer.setAnimationLoop((time) => {
            timer.update(time)
            const seconds = Math.min(timer.getDelta(), 0.1)
            this.visitor.update(seconds)
            for (const step of this.onFrame) step(seconds)
            if (showLevels(this.world, this.camera, pixelAngle(this.camera, this.renderer))) this.reshadow()
            this.weather.update(seconds, this.camera)
            this.renderer.render(this.scene, this.camera)
        })
    }

    // Whether this browser has a headset to stand in.
    headsetAvailable(): Promise<boolean> {
        return this.visitor.headset.available()
    }

    // Stands the visitor in the scene in a headset, where they are, walking or flying as they were. Call it straight
    // from a click or a tap: a browser opens a headset only in answer to one. Says whether it did.
    enterHeadset(): Promise<boolean> {
        return this.visitor.headset.enter()
    }

    // Back to the screen, where the visitor was when they put the headset on.
    leaveHeadset(): Promise<void> {
        return this.visitor.headset.leave()
    }

    resize(width: number, height: number): void {
        // A headset sets its own size, and three.js won't change it while one is in use.
        if (this.renderer.xr.isPresenting) return
        this.renderer.setSize(width, height, false)
        this.camera.aspect = width / Math.max(1, height)
        this.camera.updateProjectionMatrix()
    }

    private reshadow(): void {
        this.renderer.shadowMap.needsUpdate = true
    }

    // Adds every entity in the scene, parents first, each with an object standing where its transform says.
    private addEntities(scene: Scene, lock: AssetsLock): Entity[] {
        const added = new Map<string, Entity>()
        const add = (id: string): Entity => {
            const existing = added.get(id)
            if (existing) return existing
            const source = scene.entities[id]
            if (!source) throw new Error(`The scene has no entity ${id}`)
            const parent = source.parent ? add(source.parent) : undefined
            const { transform, model, site, environment, spawn } = source.components
            const named = model?.asset ?? site?.asset
            const asset = named === undefined ? undefined : lock.assets[named]
            if (named !== undefined && !asset) throw new Error(`${id} names ${named}, which the lockfile doesn't have`)

            const object3d = new THREE.Group()
            applyTransform(object3d, transform)
            ;(parent?.object3d ?? this.scene).add(object3d)
            const entity = this.world.add({ id, name: source.name, parent, transform, model, site, environment, spawn, asset, object3d })
            added.set(id, entity)
            return entity
        }
        return Object.keys(scene.entities).map(add)
    }
}
