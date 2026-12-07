// The dev page: opens an Experience from examples/ and lets you look round it. ?experience= names the folder under
// examples/ and ?scene= its scene; by default the Old Town Mall.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import * as THREE from 'three'
import { Engine, type Weather } from '../src/index.ts'

const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const status = document.querySelector<HTMLElement>('#status')!
const query = new URLSearchParams(location.search)
const experience = query.get('experience') ?? 'old-town-mall'
const scene = query.get('scene') ?? `scenes/${experience}.json`

const engine = new Engine(canvas)
// ?hour=21&weather=rain shows the scene at another time or in other weather than its own.
const hour = query.get('hour')
const fit = () => engine.resize(canvas.clientWidth, canvas.clientHeight)
window.addEventListener('resize', fit)
fit()

try {
    await engine.open(`/examples/${experience}/`, scene)
    if (hour !== null) engine.setEnvironment({ sky: 'daylight', hour: Number(hour), weather: (query.get('weather') ?? 'clear') as Weather })
    status.textContent = ''
} catch (failure) {
    status.textContent = failure instanceof Error ? failure.message : String(failure)
    throw failure
}

// Looks round the arrival point until the Engine has its own walking and flying.
const controls = new OrbitControls(engine.camera, canvas)
controls.target.copy(engine.camera.position).add(engine.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(10))
// ?from=x,y,z&at=x,y,z puts the camera somewhere else, looking at a point, such as from above for a screenshot.
const vector = (value: string | null) => (value ? new THREE.Vector3(...value.split(',').map(Number)) : null)
const [from, at] = [vector(query.get('from')), vector(query.get('at'))]
if (from) engine.camera.position.copy(from)
if (at) controls.target.copy(at)
controls.update()
engine.everyFrame(() => controls.update())
engine.start()
Object.assign(window, { engine })

// What has arrived, for checking the page from a script as well as by eye.
setInterval(() => {
    const models = [...engine.world.with('levels')]
    const shown = models.filter((model) => model.levels.shown !== null).length
    document.title = `StreetMesh Engine · ${shown}/${models.length} models shown · camera ${engine.camera.position.toArray().map((value) => value.toFixed(1)).join(', ')}`
}, 500)
