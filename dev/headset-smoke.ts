// A smoke test of the headset in Meta's emulated Quest 3 (IWER): opens the Old Town Mall, enters the headset, aims a
// teleport with the right stick and lets it go, snap turns, and leaves. It writes what happened into the page's title,
// starting "pass" or "fail", for scripts/headset-smoke.mjs to read; the page shows only the scene.
import { metaQuest3, XRDevice } from 'iwer'
import * as THREE from 'three'
import { Engine } from '../src/index.ts'

const device = new XRDevice(metaQuest3)
// A browser with WebXR of its own, as Chrome has, would otherwise keep it.
device.installRuntime({ forceInstall: true })
const canvas = document.querySelector<HTMLCanvasElement>('#view')!
const engine = new Engine(canvas)
engine.resize(canvas.clientWidth, canvas.clientHeight)

// Waits about this long in the headset's own frames, at 72 a second, as a test page's timers may run ahead of them.
async function wait(ms: number): Promise<void> {
    for (let frame = 0; frame < ms / 14; frame++) {
        await new Promise((resolve) => {
            const session = engine.renderer.xr.getSession()
            if (session) session.requestAnimationFrame(resolve)
            else setTimeout(resolve, 14)
        })
    }
}

const facing = () => engine.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize()
const arcShown = () => engine.scene.children.some((child) => child instanceof THREE.Mesh && child.visible && !child.frustumCulled)
const checks: [string, boolean][] = []
const check = (name: string, passed: boolean) => checks.push([name, passed])

try {
    await engine.open('/examples/old-town-mall/', 'scenes/old-town-mall.json')
    engine.start()
    const onScreen = engine.camera.position.clone()
    check('a headset is available', await engine.headsetAvailable())
    check('it enters', await engine.enterHeadset())
    await wait(500)
    const standing = engine.camera.position.clone()
    check('it stands the head where the visitor was', Math.hypot(standing.x - onScreen.x, standing.z - onScreen.z) < 0.5)

    const right = device.controllers.right!
    right.updateAxes('thumbstick', 0, -0.9)
    await wait(500)
    check('pushing the stick forward shows the arc', arcShown())
    right.updateAxes('thumbstick', 0, 0)
    await wait(300)
    const landed = engine.camera.position.clone()
    check('letting it go teleports', landed.distanceTo(standing) > 2 && !arcShown())

    const before = facing()
    right.updateAxes('thumbstick', 0.9, 0)
    await wait(200)
    right.updateAxes('thumbstick', 0, 0)
    await wait(200)
    check('flicking it right turns 45° about the head', Math.abs(before.angleTo(facing()) - Math.PI / 4) < 0.05 && engine.camera.position.distanceTo(landed) < 0.05)

    await engine.leaveHeadset()
    await wait(300)
    check('leaving puts the camera back', !engine.renderer.xr.isPresenting && engine.camera.position.distanceTo(onScreen) < 1e-6)
} catch (failure) {
    check(failure instanceof Error ? failure.message : String(failure), false)
}
const failed = checks.filter(([, passed]) => !passed)
document.title = `${failed.length ? 'fail' : 'pass'}: ${checks.map(([name, passed]) => `${passed ? '✓' : '✗'} ${name}`).join('; ')}`
