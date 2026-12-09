// Opens the dev page on a Quest plugged in by USB, entering the headset at a tap. The Quest's localhost:5199 is forwarded
// to this machine's dev server, which a headset's browser allows WebXR on without HTTPS; run `npm run dev` first.
// Anything after `--` goes on the page's address: `npm run quest -- hour=20 weather=snow snow=0.6` opens
// /dev/?vr&hour=20&weather=snow&snow=0.6.
//
// The Quest's browser keeps the tab it has open when it's asked to open an address, so the page is sent there through
// the browser's own debugging connection, which goes to exactly the address given.
import { execFileSync } from 'node:child_process'

const DEBUGGING_PORT = 9223
const address = `http://localhost:5199/dev/?${['vr', ...process.argv.slice(2)].join('&')}`
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' })

adb('reverse', 'tcp:5199', 'tcp:5199')
adb('forward', `tcp:${DEBUGGING_PORT}`, 'localabstract:chrome_devtools_remote')
// Brings the browser up, with a tab, if it isn't already.
adb('shell', `am start -a android.intent.action.VIEW -d '${address}' com.oculus.browser`)

const tab = await firstTab()
const socket = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve)
    socket.addEventListener('error', reject)
})
socket.send(JSON.stringify({ id: 1, method: 'Page.navigate', params: { url: address } }))
await new Promise((resolve) => socket.addEventListener('message', resolve))
socket.close()
console.log(`Opened ${address} on the Quest. Put it on and tap to enter.`)

// The browser's first open page, waiting a few seconds for one if it's only just starting.
async function firstTab() {
    for (let attempt = 0; attempt < 20; attempt++) {
        const tabs = await fetch(`http://127.0.0.1:${DEBUGGING_PORT}/json`).then((response) => response.json(), () => [])
        const page = tabs.find((tab) => tab.type === 'page')
        if (page) return page
        await new Promise((resolve) => setTimeout(resolve, 500))
    }
    throw new Error("The Quest's browser didn't open a page. Is the Quest plugged in, awake and allowing USB debugging?")
}
