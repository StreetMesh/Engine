// The dev page: opens an Experience from examples/ and lets you get about it as a visitor does, walking, flying or in
// airplane mode. ?experience= names the folder under examples/ and ?scene= its scene; by default the Old Town Mall.
import * as THREE from 'three'
import { Engine, STILL, stickLean, type Locomotion } from '../src/index.ts'

const NOTICE_SHOWN_MS = 2500
const SAID: Record<Locomotion, string> = { walk: 'Walking', fly: 'Flying', airplane: 'Airplane mode: looking straight down · O to leave' }

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const status = document.querySelector<HTMLElement>('#status')!
const notice = document.querySelector<HTMLElement>('#notice')!
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-mode]')]
const stick = document.querySelector<HTMLElement>('#stick')!
const query = new URLSearchParams(location.search)
const experience = query.get('experience') ?? 'old-town-mall'
const scene = query.get('scene') ?? `scenes/${experience}.json`

const engine = new Engine(canvas)
const { visitor } = engine
const fit = () => engine.resize(canvas.clientWidth, canvas.clientHeight)
window.addEventListener('resize', fit)
fit()

let noticeTimer: ReturnType<typeof setTimeout> | undefined
const tell = (words: string) => {
    notice.textContent = words
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => (notice.textContent = ''), NOTICE_SHOWN_MS)
}
visitor.onLocomotion = (mode) => {
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
    tell(SAID[mode])
}
visitor.controls.onSpeed = (speed) => tell(`Flying at ${Math.round(speed)} m/s`)

try {
    await engine.open(`/examples/${experience}/`, scene)
    status.textContent = ''
} catch (failure) {
    status.textContent = failure instanceof Error ? failure.message : String(failure)
    throw failure
}

// ?from=x,y,z&at=x,y,z flies the camera somewhere else, looking at a point, such as from above for a screenshot.
const vector = (value: string | null) => (value ? new THREE.Vector3(...value.split(',').map(Number)) : null)
const [from, at] = [vector(query.get('from')), vector(query.get('at'))]
if (from || at) visitor.lookFrom(from ?? engine.camera.position.clone(), at)
engine.start()
Object.assign(window, { engine })

// Walk, fly and airplane, by button or, as in Studio, F between walking and flying and O in and out of airplane mode.
for (const button of modeButtons) {
    button.addEventListener('click', () => {
        visitor.use(button.dataset.mode as Locomotion)
        // Space and the arrows go back to moving, rather than pressing the button again.
        button.blur()
    })
}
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
