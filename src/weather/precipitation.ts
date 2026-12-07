// Rain as falling streaks and snow as drifting flakes, life size, around whoever is looking: on the page around the
// camera and in the headset around the head. The drops fill a ball around the eye, thinning out towards its edge and
// gone beyond it, so wherever the camera goes there are drops passing close by and others a little way off, and
// nothing further away to read as a layer around the building.
//
// Each drop's place is worked out in the vertex shader from the time, so tens of thousands of them cost the CPU
// nothing a frame. A drop is hidden once it is below the roof map: it lands on the building or the ground, and never
// falls inside or under a roof. Ported from Studio's resources/js/precipitation.js, with its tuning.
import * as THREE from 'three'
import { heightAbove, type WorldTriangle } from '../visitor/triangles.ts'

export type Downfall = 'rain' | 'snow'

interface Kind {
    count: number
    speed: number
    sway: number
    flake: number
    length: number
    colour: number
    opacity: number
}

// In metres and metres a second.
const KINDS: Record<Downfall, Kind> = {
    rain: { count: 15000, speed: 4, sway: 0, flake: 0, length: 0.3, colour: 0xaab6c2, opacity: 0.55 },
    snow: { count: 40000, speed: 0.45, sway: 0.25, flake: 0.04, length: 0, colour: 0xffffff, opacity: 0.9 },
}
// How far from the eye the drops reach. They fill a cube this far from the eye on every side, and fade out over the
// outer part of the ball inside it, so the cube's shape never shows.
const REACH_M = 20
const FADING_FROM = 0.6
// Drops this close to the eye fade away, so none fills the view as it passes the lens.
const CLOSEST_M = 0.4
// Kept between frames rather than made anew in each.
const turn = new THREE.Matrix4()
const step = new THREE.Matrix4()
const fromWorld = new THREE.Matrix4()
// A flake never draws smaller than this many pixels. One that would be smaller is drawn this size but fainter, down
// to this much of its opacity, so distance shows as faintness instead of the flakes vanishing.
const SMALLEST_FLAKE_PX = 2.5
const FAINTEST_FLAKE = 0.35
// The roof map's longer side, in cells.
const ROOF_MAP_CELLS = 256

type Corners = WorldTriangle['corners']

// The highest surface some triangles have over cells of a RoofMap, as lay() takes it.
export interface RoofPatch {
    cells: Uint32Array
    heights: Float32Array
}

interface DropUniforms {
    [name: string]: THREE.IUniform
    uPlacement: THREE.IUniform<THREE.Matrix4>
    uEye: THREE.IUniform<THREE.Vector3>
    uFall: THREE.IUniform<number>
    uSway: THREE.IUniform<THREE.Vector2>
    uRoofs: THREE.IUniform<THREE.Texture>
    uRoofArea: THREE.IUniform<THREE.Vector4>
    uGround: THREE.IUniform<number>
}

interface Seeds {
    places: number[]
    phases: number[]
}

export class Precipitation {
    readonly settings: Kind
    readonly object: THREE.LineSegments | THREE.Points
    // Where the drops sit in the world. It turns when the view swings round the building, so the weather stays still
    // around the camera while the building turns, as it would on a real turntable.
    readonly placement = new THREE.Matrix4()
    readonly uniforms: DropUniforms
    private time = 0
    private material!: THREE.LineBasicMaterial | THREE.PointsMaterial
    private sprite: THREE.Texture | null = null

    // roofs: the RoofMap the drops land on.
    constructor(
        readonly kind: Downfall,
        roofs: RoofMap,
    ) {
        this.settings = KINDS[kind]
        this.uniforms = {
            uPlacement: { value: this.placement },
            // The eye, in the drops' own frame.
            uEye: { value: new THREE.Vector3() },
            uFall: { value: 0 },
            uSway: { value: new THREE.Vector2() },
            uRoofs: { value: roofs.texture },
            uRoofArea: { value: roofs.area },
            uGround: { value: roofs.ground },
        }
        const seeds = randomSeeds(this.settings.count)
        this.object = kind === 'rain' ? this.streaks(seeds) : this.flakes(seeds)
        this.object.frustumCulled = false
    }

    private streaks(seeds: Seeds): THREE.LineSegments {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(atBothEnds(seeds.places, 3), 3))
        geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(atBothEnds(seeds.phases, 1), 1))
        // 0 for the drop itself, 1 for the top of its streak.
        geometry.setAttribute('aTail', new THREE.Float32BufferAttribute(seeds.phases.flatMap(() => [0, 1]), 1))
        const { colour, opacity } = this.settings
        const material = falling(new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity }), this.uniforms, this.settings)
        this.material = material
        return new THREE.LineSegments(geometry, material)
    }

    private flakes(seeds: Seeds): THREE.Points {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(seeds.places, 3))
        geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(seeds.phases, 1))
        const { colour, opacity, flake } = this.settings
        this.sprite = softDot()
        const material = falling(new THREE.PointsMaterial({ color: colour, map: this.sprite, size: flake, transparent: true, opacity, depthWrite: false }), this.uniforms, this.settings)
        this.material = material
        return new THREE.Points(geometry, material)
    }

    // Lets the drops land on other roofs, as when a building arrives or moves, without making the drops again.
    useRoofs(roofs: RoofMap): void {
        this.uniforms.uRoofs.value = roofs.texture
        this.uniforms.uRoofArea.value = roofs.area
        this.uniforms.uGround.value = roofs.ground
    }

    // eye: the camera's place in the world, or the headset's.
    fall(seconds: number, eye: THREE.Vector3): void {
        this.time += seconds
        this.uniforms.uEye.value.copy(eye).applyMatrix4(fromWorld.copy(this.placement).invert())
        // Taken modulo the cube here, in double precision, so the shader's float never grows large enough to judder.
        this.uniforms.uFall.value = (this.settings.speed * this.time) % (REACH_M * 2)
        this.uniforms.uSway.value.set((this.time * 0.9) % (Math.PI * 2), (this.time * 0.7) % (Math.PI * 2))
    }

    // The view swung this many radians round a vertical axis through pivot; the drops swing with it.
    swing(radians: number, pivot: THREE.Vector3): void {
        turn.makeTranslation(pivot.x, 0, pivot.z)
            .multiply(step.makeRotationY(radians))
            .multiply(fromWorld.makeTranslation(-pivot.x, 0, -pivot.z))
        this.placement.premultiply(turn)
    }

    dispose(): void {
        this.object.parent?.remove(this.object)
        this.object.geometry.dispose()
        this.material.dispose()
        this.sprite?.dispose()
    }
}

// The height of the highest surface over each spot of the ground plan, as a texture the drops read, and the ground's
// height everywhere else. Each building's roofs are worked out on their own, as a patch, and laid over the ground, so
// a site keeps the patches of the buildings that haven't moved and works out only those that have.
export class RoofMap {
    readonly cell: number
    readonly columns: number
    readonly rows: number
    readonly ground: number
    readonly origin: THREE.Vector2
    readonly area: THREE.Vector4
    // Maps with the same layout share their cells, so a patch made for one fits the other.
    readonly layout: string
    readonly heights: Float32Array
    readonly texture: THREE.DataTexture

    // The roofs of these world-space triangles over their frame.
    static over(triangles: readonly { corners: Corners }[], frame: THREE.Box3, groundAt: GroundAt | null = null): RoofMap {
        const map = new RoofMap(frame, groundAt)
        map.lay(map.patchOf(triangles))
        return map
    }

    // frame: the box the map covers, whose floor is the ground's height; groundAt, where the ground isn't level, gives
    // its height under each spot instead.
    constructor(frame: THREE.Box3, groundAt: GroundAt | null = null) {
        const width = frame.max.x - frame.min.x
        const depth = frame.max.z - frame.min.z
        this.cell = Math.max(width, depth) / ROOF_MAP_CELLS || 1
        this.columns = Math.max(1, Math.ceil(width / this.cell))
        this.rows = Math.max(1, Math.ceil(depth / this.cell))
        this.ground = frame.min.y
        this.origin = new THREE.Vector2(frame.min.x, frame.min.z)
        this.area = new THREE.Vector4(frame.min.x, frame.min.z, this.columns * this.cell, this.rows * this.cell)
        this.layout = [this.origin.x, this.origin.y, this.cell, this.columns, this.rows].join()
        this.heights = new Float32Array(this.columns * this.rows).fill(this.ground)
        if (groundAt) this.followGround(groundAt)

        this.texture = new THREE.DataTexture(this.heights, this.columns, this.rows, THREE.RedFormat, THREE.FloatType)
        this.texture.magFilter = THREE.NearestFilter
        this.texture.minFilter = THREE.NearestFilter
        this.texture.needsUpdate = true
    }

    // The highest surface the triangles have over each cell they stand over, for lay().
    patchOf(triangles: readonly { corners: Corners }[]): RoofPatch {
        const highest = new Map<number, number>()
        const raise = (column: number, row: number, height: number) => {
            const index = row * this.columns + column
            highest.set(index, Math.max(highest.get(index) ?? -Infinity, height))
        }
        for (const { corners } of triangles) this.cover(corners, raise)
        return { cells: Uint32Array.from(highest.keys()), heights: Float32Array.from(highest.values()) }
    }

    // Raises the map to a patch's roofs where they stand over it.
    lay({ cells, heights }: RoofPatch): void {
        cells.forEach((index, at) => (this.heights[index] = Math.max(this.heights[index]!, heights[at]!)))
        this.texture.needsUpdate = true
    }

    // The cell under a spot, clamped to the map's edges.
    column(x: number): number {
        return THREE.MathUtils.clamp(Math.floor((x - this.origin.x) / this.cell), 0, this.columns - 1)
    }

    row(z: number): number {
        return THREE.MathUtils.clamp(Math.floor((z - this.origin.y) / this.cell), 0, this.rows - 1)
    }

    dispose(): void {
        this.texture.dispose()
    }

    // Raises every cell whose centre the triangle lies over to its height there. Its corners count too, so a triangle
    // smaller than a cell, or a wall's top edge, still marks the cells it stands in.
    private cover(corners: Corners, raise: (column: number, row: number, height: number) => void): void {
        for (const corner of corners) raise(this.column(corner.x), this.row(corner.z), corner.y)

        const columns = corners.map((corner) => this.column(corner.x))
        const rows = corners.map((corner) => this.row(corner.z))
        const centre = new THREE.Vector3()
        for (let row = Math.min(...rows); row <= Math.max(...rows); row++) {
            for (let column = Math.min(...columns); column <= Math.max(...columns); column++) {
                centre.set(this.origin.x + (column + 0.5) * this.cell, 0, this.origin.y + (row + 0.5) * this.cell)
                const height = heightAbove(corners, centre)
                if (height !== null) raise(column, row, height)
            }
        }
    }

    private followGround(groundAt: GroundAt): void {
        for (let row = 0; row < this.rows; row++) {
            for (let column = 0; column < this.columns; column++) {
                this.heights[row * this.columns + column] = groundAt(this.origin.x + (column + 0.5) * this.cell, this.origin.y + (row + 0.5) * this.cell)
            }
        }
    }
}

export type GroundAt = (x: number, z: number) => number

// Each drop's seed: its place in a cube-sized tile of space, as fractions of the cube, and where its sway starts. Flat
// arrays, ready for the geometry.
function randomSeeds(count: number): Seeds {
    return {
        places: Array.from({ length: count * 3 }, () => Math.random()),
        phases: Array.from({ length: count }, () => Math.random() * Math.PI * 2),
    }
}

// Each drop's values twice over, once for each end of its streak.
function atBothEnds(values: number[], perDrop: number): number[] {
    const doubled: number[] = []
    for (let start = 0; start < values.length; start += perDrop) {
        const drop = values.slice(start, start + perDrop)
        doubled.push(...drop, ...drop)
    }
    return doubled
}

// The tile of seeds is repeated through all of space and falls through it, and the cube around the eye shows the part
// of it that's inside. Moving the cube moves the window, not the drops, so the snow stays still in the world as the
// eye carries the cube through it.
function falling<Material extends THREE.LineBasicMaterial | THREE.PointsMaterial>(material: Material, uniforms: DropUniforms, { sway, length }: Kind): Material {
    const streaks = material instanceof THREE.LineBasicMaterial
    const float = (value: number) => value.toFixed(4)
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader =
            /* glsl */ `
uniform mat4 uPlacement;
uniform vec3 uEye;
uniform float uFall;
uniform vec2 uSway;
uniform sampler2D uRoofs;
uniform vec4 uRoofArea;
uniform float uGround;
attribute float aPhase;
${streaks ? 'attribute float aTail;' : ''}
varying float vFade;

float roofUnder(vec2 place) {
    vec2 spot = (place - uRoofArea.xy) / uRoofArea.zw;
    if (any(lessThan(spot, vec2(0.0))) || any(greaterThan(spot, vec2(1.0)))) return uGround;
    return texture2D(uRoofs, spot).r;
}
` +
            shader.vertexShader
                .replace(
                    '#include <begin_vertex>',
                    /* glsl */ `
    vec3 span = vec3(${float(REACH_M * 2)});
    vec3 drop = position * span;
    drop.y -= uFall;
    drop.x += sin(uSway.x + aPhase) * ${float(sway)};
    drop.z += cos(uSway.y + aPhase * 1.7) * ${float(sway)};
    vec3 corner = uEye - span * 0.5;
    drop = corner + mod(drop - corner, span);
    float away = distance(drop, uEye);
    drop = (uPlacement * vec4(drop, 1.0)).xyz;
    vFade = smoothstep(${float(CLOSEST_M)}, ${float(CLOSEST_M * 2)}, away) * (1.0 - smoothstep(${float(REACH_M * FADING_FROM)}, ${float(REACH_M)}, away));
    vec3 transformed = drop;
    ${streaks ? `transformed.y += aTail * ${float(length)};` : ''}`,
                )
                .replace(
                    '#include <logdepthbuf_vertex>',
                    /* glsl */ `
    ${
        streaks
            ? ''
            : `// three.js sizes points as if every camera saw 90° from top to bottom; this scales them to the real view.
    gl_PointSize *= projectionMatrix[1][1];
    vFade *= clamp(gl_PointSize / ${float(SMALLEST_FLAKE_PX)}, ${float(FAINTEST_FLAKE)}, 1.0);
    gl_PointSize = max(gl_PointSize, ${float(SMALLEST_FLAKE_PX)});`
    }
    // Moved past the far plane, so it's clipped. A streak tests its drop, so both its ends go together.
    if (drop.y < roofUnder(drop.xz)) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    #include <logdepthbuf_vertex>`,
                )
        shader.fragmentShader = 'varying float vFade;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n    diffuseColor.a *= vFade;')
    }
    material.customProgramCacheKey = () => (streaks ? 'falling-streaks' : 'falling-flakes')
    return material
}

// A round flake that fades out at its edge, instead of the square a bare point draws.
function softDot(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const context = canvas.getContext('2d')!
    const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16)
    glow.addColorStop(0, 'rgba(255,255,255,1)')
    glow.addColorStop(0.5, 'rgba(255,255,255,0.8)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = glow
    context.fillRect(0, 0, 32, 32)
    return new THREE.CanvasTexture(canvas)
}
