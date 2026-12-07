// Fetches an Experience's pinned files from assets/<sha256>.<extension> beside its lockfile, and refuses any whose bytes
// don't hash to the name they were pinned by: a pinned file can't change under the Experience that pinned it.
import type { PinnedFile } from './formats.ts'

export class PinnedFileMismatch extends Error {}

export class PinnedFiles {
    private readonly fetched = new Map<string, Promise<ArrayBuffer>>()

    // root: the Experience's address, ending in a slash, where assets.lock.json and assets/ sit.
    constructor(
        private readonly root: URL,
        private readonly fetcher: typeof fetch = (...args) => fetch(...args),
    ) {}

    addressOf(file: PinnedFile, extension: string): URL {
        return new URL(`assets/${file.sha256}.${extension}`, this.root)
    }

    // A file's bytes, fetched once however many things pin it.
    bytes(file: PinnedFile, extension: string): Promise<ArrayBuffer> {
        const key = `${file.sha256}.${extension}`
        let bytes = this.fetched.get(key)
        if (!bytes) {
            bytes = this.fetchChecked(file, extension)
            this.fetched.set(key, bytes)
        }
        return bytes
    }

    async json<T>(file: PinnedFile, extension = 'json'): Promise<T> {
        return JSON.parse(new TextDecoder().decode(await this.bytes(file, extension))) as T
    }

    // A file beside the lockfile that isn't pinned by hash, such as a scene or the lockfile itself.
    async plain<T>(path: string): Promise<T> {
        const response = await this.fetcher(new URL(path, this.root))
        if (!response.ok) throw new Error(`${path} didn't load (${response.status})`)
        return (await response.json()) as T
    }

    private async fetchChecked(file: PinnedFile, extension: string): Promise<ArrayBuffer> {
        const address = this.addressOf(file, extension)
        const response = await this.fetcher(address)
        if (!response.ok) throw new Error(`${address.pathname} didn't load (${response.status})`)
        const bytes = await response.arrayBuffer()
        const sha256 = await hashOf(bytes)
        if (sha256 !== file.sha256 || bytes.byteLength !== file.bytes) {
            throw new PinnedFileMismatch(`${address.pathname} isn't the file that was pinned: its bytes hash to ${sha256}`)
        }
        return bytes
    }
}

export async function hashOf(bytes: ArrayBuffer): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
