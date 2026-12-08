// The dev page: opens an Experience from examples/ and lets you get about it as a visitor does, walking, flying or in
// airplane mode. ?experience= names the folder under examples/ and ?scene= its scene; by default the Old Town Mall.
// It adds no hints or notices: those are an Experience's to give, if it wants them, not the Engine's.
import * as THREE from 'three'
import { Engine, STILL, stickLean, type Weather } from '../src/index.ts'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const status = document.querySelector<HTMLElement>('#status')!
const stick = document.querySelector<HTMLElement>('#stick')!
const query = new URLSearchParams(location.search)
const experience = query.get('experience') ?? 'old-town-mall'
const scene = query.get('scene') ?? `scenes/${experience}.json`

const engine = new Engine(canvas)
const { visitor } = engine
// ?hour=21&weather=rain shows the scene at another time or in other weather than its own.
const hour = query.get('hour')
const fit = () => engine.resize(canvas.clientWidth, canvas.clientHeight)
window.addEventListener('resize', fit)
fit()

try {
    await engine.open(`/examples/${experience}/`, scene)
    if (hour !== null) engine.setEnvironment({ sky: 'daylight', hour: Number(hour), weather: (query.get('weather') ?? 'clear') as Weather })
    // ?snow=0.6 holds that much snow lying, from 0 to 1, as an Experience can, such as for a screenshot.
    const snow = query.get('snow')
    if (snow !== null) engine.snowfall.hold(Number(snow))
} catch (failure) {
    status.textContent = failure instanceof Error ? failure.message : String(failure)
    throw failure
}

// ?from=x,y,z&at=x,y,z flies the camera somewhere else, looking at a point, such as from above for a screenshot.
const vector = (value: string | null) => (value ? new THREE.Vector3(...value.split(',').map(Number)) : null)
const [from, at] = [vector(query.get('from')), vector(query.get('at'))]
if (from || at) visitor.lookFrom(from ?? engine.camera.position.clone(), at)
// ?off=airplane,zoom switches ways of getting about or abilities off, as an Experience can (Visitor.allow).
const off = query.get('off')?.split(',').filter(Boolean) ?? []
if (off.length) visitor.allow(Object.fromEntries(off.map((name) => [name, false])))
engine.start()
Object.assign(window, { engine })

// ?vr stands you in the scene in a headset as a tap or a click anywhere is let go: a browser opens one only in answer to
// one. If it can't, the page says why. The wrist look is logged, for checking it in a headset's browser from its remote
// console.
if (query.has('vr')) {
    window.addEventListener('pointerup', () => void enterHeadset(), { capture: true })
    visitor.onWristLook = () => console.info('Wrist look')
}

async function enterHeadset() {
    if (engine.renderer.xr.isPresenting) return
    if (!(await engine.headsetAvailable())) {
        status.textContent = "This browser can't open a headset"
        return
    }
    status.textContent = (await engine.enterHeadset()) ? '' : "The headset didn't open; see the console for why"
}

// As in Studio, F switches between walking and flying, and O goes in and out of airplane mode. An Experience switches
// these, and any other ability, on or off with engine.visitor.allow(); the dev page leaves them all on.
window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
    if (event.code === 'KeyF') visitor.switchFlyingAndWalking()
    if (event.code === 'KeyO') visitor.toggleAirplane()
})

// On a touch screen, a thumb stick moves the visitor, leaning towards the finger on it.
let steering: number | null = null
const steer = (event: PointerEvent) => {
    if (event.pointerId !== steering) return
    const pad = stick.getBoundingClientRect()
    const reach = pad.width / 2
    visitor.controls.stick = stickLean(event.clientX - pad.left - reach, event.clientY - pad.top - reach, reach)
}
stick.addEventListener('pointerdown', (event) => {
    steering = event.pointerId
    stick.setPointerCapture(event.pointerId)
    steer(event)
})
stick.addEventListener('pointermove', steer)
for (const type of ['pointerup', 'pointercancel'] as const) {
    stick.addEventListener(type, (event) => {
        if (event.pointerId !== steering) return
        steering = null
        visitor.controls.stick = STILL
    })
}

// What has arrived, and where the camera is, for checking the page from a script as well as by eye.
setInterval(() => {
    const models = [...engine.world.with('levels')]
    const shown = models.filter((model) => model.levels.shown !== null).length
    const camera = engine.camera.position.toArray().map((value) => value.toFixed(1)).join(', ')
    document.title = `StreetMesh Engine · ${shown}/${models.length} models shown · ${visitor.locomotion} · camera ${camera}`
}, 500)
