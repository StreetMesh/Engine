/// <reference types="node" />
// The file formats in contracts/ check the worked example, and the example's files are the ones it pins.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import Ajv2020 from 'ajv/dist/2020.js'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '..')
const read = (...path: string[]) => readFileSync(join(ROOT, ...path), 'utf8')
const json = (...path: string[]) => JSON.parse(read(...path)) as Record<string, unknown>

const ajv = new Ajv2020({ allErrors: true, strict: false })
for (const name of ['scene', 'assets-lock', 'site']) ajv.addSchema(json('contracts', 'schema', `${name}.schema.json`))
const check = (id: string, document: unknown) => {
    const valid = ajv.getSchema(`https://streetmesh.com/schema/${id}.json`)!
    return valid(document) ? [] : (valid.errors ?? []).map((error) => `${error.instancePath} ${error.message}`)
}

const example = ['examples', 'old-town-mall']
const scene = json(...example, 'scenes', 'old-town-mall.json')
const lock = json(...example, 'assets.lock.json') as { assets: Record<string, { files: { sha256: string; bytes: number }[] }> }

describe('the worked example', () => {
    it('is a valid scene and lockfile', () => {
        expect(check('scene-1', scene)).toEqual([])
        expect(check('assets-lock-1', lock)).toEqual([])
    })

    it("pins a Site whose file is valid and is the one it pinned", () => {
        const [file] = lock.assets['old-town-mall']!.files
        const bytes = readFileSync(join(ROOT, ...example, 'assets', `${file!.sha256}.json`))
        expect(createHash('sha256').update(bytes).digest('hex')).toBe(file!.sha256)
        expect(bytes.length).toBe(file!.bytes)
        expect(check('site-1', JSON.parse(bytes.toString('utf8')))).toEqual([])
    })
})

describe('every example', () => {
    it.each(readdirSync(join(ROOT, 'examples')))('%s has a valid scene and lockfile, and names only assets it pins', (name) => {
        const pinned = json('examples', name, 'assets.lock.json') as { assets: Record<string, unknown> }
        expect(check('assets-lock-1', pinned)).toEqual([])
        for (const file of readdirSync(join(ROOT, 'examples', name, 'scenes'))) {
            const each = json('examples', name, 'scenes', file) as { entities: Record<string, { components: Record<string, { asset?: string }> }> }
            expect(check('scene-1', each)).toEqual([])
            const named = Object.values(each.entities).flatMap(({ components }) => [components.model?.asset, components.site?.asset]).filter((key) => key !== undefined)
            for (const key of named) expect(pinned.assets).toHaveProperty(key)
        }
    })
})

describe('the scene format', () => {
    it("refuses components it doesn't know, unless they're a script's, and other versions", () => {
        const withComponents = (components: object) => ({ ...scene, entities: { thing: { components } } })
        expect(check('scene-1', withComponents({ bogus: {} }))).not.toEqual([])
        expect(check('scene-1', withComponents({ 'chess/board': { size: 8 } }))).toEqual([])
        expect(check('scene-1', { ...scene, version: 2 })).not.toEqual([])
    })
})
