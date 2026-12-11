/// <reference types="node" />
// The dev page's debugging (?off=, ?from=, ?hour= and window.engine) belongs to dev/ alone, which never ships: the
// Engine an Experience runs must never take its settings from the page's address or hand itself to the page.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const SOURCE = join(import.meta.dirname, '..', 'src')
const READS_THE_ADDRESS = /URLSearchParams|location\.(search|hash)|searchParams|window\.engine|Object\.assign\(window/

function sources(folder: string): string[] {
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const path = join(folder, entry.name)
        return entry.isDirectory() ? sources(path) : path.endsWith('.ts') ? [path] : []
    })
}

it("never reads the page's address or puts itself on the page", () => {
    const offending = sources(SOURCE).filter((path) => READS_THE_ADDRESS.test(readFileSync(path, 'utf8')))
    expect(offending).toEqual([])
})

it('publishes only what it compiles from src/, never the dev page', () => {
    const { files } = JSON.parse(readFileSync(join(SOURCE, '..', 'package.json'), 'utf8')) as { files: string[] }
    const { include, compilerOptions } = JSON.parse(readFileSync(join(SOURCE, '..', 'tsconfig.package.json'), 'utf8')) as { include: string[]; compilerOptions: { rootDir: string } }
    expect(files).not.toContain('dev')
    expect(files).toContain('dist')
    expect(include).toEqual(['src'])
    expect(compilerOptions.rootDir).toBe('src')
})
