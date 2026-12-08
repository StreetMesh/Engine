// Runs dev/headset-smoke.html in headless Chrome against Meta's emulated Quest 3 (IWER), and says whether it passed.
// It serves the page itself, and reads the result from the page's title over Chrome's DevTools protocol: a headless
// page's virtual time runs ahead of a headset's frames, so Chrome's own --dump-dom can't wait for it.
//
//   node scripts/headset-smoke.mjs     (CHROME= names another Chrome)
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const DEBUGGING_PORT = 9339
const LONGEST_S = 120

const server = await createServer({ server: { port: 0, open: false }, logLevel: 'error' })
await server.listen()
const page = new URL('/dev/headset-smoke.html', server.resolvedUrls.local[0])
const profile = await mkdtemp(join(tmpdir(), 'headset-smoke-'))
const chrome = spawn(CHROME, ['--headless=new', `--user-data-dir=${profile}`, '--use-angle=metal', '--window-size=1400,860', `--remote-debugging-port=${DEBUGGING_PORT}`, 'about:blank'], { stdio: 'ignore' })

try {
    const result = await titleOnceDone(page)
    console.log(result.replaceAll('; ', '\n  '))
    process.exitCode = result.startsWith('pass') ? 0 : 1
} finally {
    chrome.kill()
    await server.close()
    // Chrome is still writing to its profile for a moment after it quits.
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}

async function titleOnceDone(url) {
    const target = await until(async () => (await fetch(`http://127.0.0.1:${DEBUGGING_PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json())
    const socket = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve) => socket.addEventListener('open', resolve))
    const replies = new Map()
    socket.addEventListener('message', ({ data }) => {
        const { id, result } = JSON.parse(data)
        replies.get(id)?.(result)
    })
    let asked = 0
    const title = () =>
        new Promise((resolve) => {
            replies.set(++asked, ({ result }) => resolve(result.value))
            socket.send(JSON.stringify({ id: asked, method: 'Runtime.evaluate', params: { expression: 'document.title' } }))
        })
    try {
        return await until(async () => {
            const now = await title()
            if (!/^(pass|fail)/.test(now)) throw new Error('not yet')
            return now
        })
    } finally {
        socket.close()
    }
}

// Tries again each second until it works or time runs out.
async function until(attempt) {
    const deadline = Date.now() + LONGEST_S * 1000
    for (;;) {
        try {
            return await attempt()
        } catch (failure) {
            if (Date.now() > deadline) throw failure
            await new Promise((resolve) => setTimeout(resolve, 1000))
        }
    }
}
