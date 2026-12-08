/// <reference types="node" />
// A venue plays an Experience from its own files: nothing in the Engine reaches out to another site while people are
// in it, and the controller and hand models it ships are all there.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { INPUT_PROFILES_PATH } from '../src/headset/hand-meshes.ts'

const ROOT = join(import.meta.dirname, '..')
// An address to another site in the code itself; one in a comment, as a source credited, doesn't count.
const OUTSIDE_ADDRESS = /^[^/]*['"`]https?:\/\//m

function sources(folder: string): string[] {
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const path = join(folder, entry.name)
        return entry.isDirectory() ? sources(path) : path.endsWith('.ts') ? [path] : []
    })
}

it('fetches nothing from another site', () => {
    const offending = sources(join(ROOT, 'src')).filter((path) => readFileSync(path, 'utf8').split('\n').some((line) => OUTSIDE_ADDRESS.test(line.trimStart())))
    expect(offending).toEqual([])
})

it('ships every controller and hand model its profiles list names, and points the headset at them', () => {
    const profiles = join(ROOT, 'assets', 'webxr-input-profiles', 'profiles')
    expect(new URL(INPUT_PROFILES_PATH).pathname).toBe(new URL(`file://${profiles}`).pathname)
    const listed = Object.keys(JSON.parse(readFileSync(join(profiles, 'profilesList.json'), 'utf8')) as Record<string, unknown>)
    expect(listed.length).toBeGreaterThan(0)
    for (const profile of listed) {
        for (const file of ['profile.json', 'left.glb', 'right.glb']) expect(existsSync(join(profiles, profile, file)), `${profile}/${file}`).toBe(true)
    }
    expect(existsSync(join(ROOT, 'assets', 'webxr-input-profiles', 'LICENSE.md'))).toBe(true)
})
