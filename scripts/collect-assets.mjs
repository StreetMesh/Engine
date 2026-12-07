// Copies the files an Experience pins into its assets/, from a folder of Studio's asset store, checking each one's
// hash: the lockfile's assets, and for a Site, its own file's ground, map and models.
//
//   node scripts/collect-assets.mjs <Studio's storage/app/public/assets> examples/old-town-mall
import { createHash } from 'node:crypto'
import { copyFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const EXTENSIONS = { building: 'glb', prop: 'glb', vehicle: 'glb', plant: 'glb', animal: 'glb', person: 'vrm', site: 'json' }
const [from, experience] = process.argv.slice(2)
if (!from || !experience) {
    console.error('Usage: node scripts/collect-assets.mjs <Studio asset folder> <Experience folder>')
    process.exit(1)
}

async function collect(file, extension) {
    const name = `${file.sha256}.${extension}`
    const bytes = await readFile(join(from, name))
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    if (sha256 !== file.sha256 || bytes.length !== file.bytes) throw new Error(`${name} isn't the file that was pinned`)
    await copyFile(join(from, name), join(experience, 'assets', name))
    return bytes
}

async function collectAssets(assets) {
    let count = 0
    for (const asset of Object.values(assets)) {
        for (const file of asset.files) {
            const bytes = await collect(file, EXTENSIONS[asset.type])
            count++
            if (asset.type !== 'site') continue
            const site = JSON.parse(bytes.toString('utf8'))
            if (site.terrain) count += !!(await collect(site.terrain, 'f32'))
            if (site.map) count += !!(await collect(site.map, 'json'))
            count += await collectAssets(site.assets)
        }
    }
    return count
}

const lock = JSON.parse(await readFile(join(experience, 'assets.lock.json'), 'utf8'))
console.log(`Collected ${await collectAssets(lock.assets)} files into ${join(experience, 'assets')}`)
