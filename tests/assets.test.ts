import { describe, expect, it } from 'vitest'
import { hashOf, PinnedFileMismatch, PinnedFiles } from '../src/assets.ts'

const bytes = new TextEncoder().encode('glTF courthouse').buffer as ArrayBuffer

// A server that answers every address with these bytes, counting what it's asked for.
function serving(body: ArrayBuffer) {
    const asked: string[] = []
    const fetcher = (async (address: URL) => {
        asked.push(address.pathname)
        return new Response(body)
    }) as typeof fetch
    return { asked, files: new PinnedFiles(new URL('https://venue.example/my-experience/'), fetcher) }
}

describe('pinned files', () => {
    it('fetches a file from assets/ by its hash, once however many things pin it', async () => {
        const pin = { sha256: await hashOf(bytes), bytes: bytes.byteLength }
        const { asked, files } = serving(bytes)

        await Promise.all([files.bytes(pin, 'glb'), files.bytes(pin, 'glb')])

        expect(asked).toEqual([`/my-experience/assets/${pin.sha256}.glb`])
    })

    it("refuses a file whose bytes aren't the ones that were pinned", async () => {
        const pin = { sha256: await hashOf(new TextEncoder().encode('another model').buffer as ArrayBuffer), bytes: bytes.byteLength }

        await expect(serving(bytes).files.bytes(pin, 'glb')).rejects.toBeInstanceOf(PinnedFileMismatch)
    })
})
