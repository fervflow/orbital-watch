/**
 * Builds worker/seed.json from live CelesTrak data.
 *
 * The seed guarantees the app renders a real catalog on a cold deploy, before
 * the first cron refresh. Re-run it whenever you want a fresher starting point:
 *
 *   pnpm seed
 */
import { writeFileSync } from 'node:fs'
import { buildCatalog } from '../shared/celestrak'

const started = Date.now()

const catalog = await buildCatalog(async (url) => {
  const group = new URL(url).searchParams.get('GROUP') ?? '?'
  try {
    const response = await fetch(url, {
      headers: {
        'user-agent': 'OrbitalWatch/1.0 (educational satellite-awareness project)',
        accept: 'text/csv',
      },
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) {
      console.warn(`  ! ${group}: HTTP ${response.status} (carrying forward if possible)`)
      return null
    }
    const text = await response.text()
    console.log(`  ✓ ${group}: ${(text.length / 1024).toFixed(1)} KB`)
    return text
  } catch (error) {
    console.warn(`  ! ${group}: ${error instanceof Error ? error.message : String(error)}`)
    return null
  }
})

if (catalog.objects.length === 0) {
  console.error('No objects fetched. CelesTrak may be rate-limiting; retry in a couple of hours.')
  process.exit(1)
}

if (!catalog.attribution.includes('CelesTrak')) {
  throw new Error('Attribution lost while building the catalog')
}

const target = new URL('../worker/seed.json', import.meta.url)
writeFileSync(target, JSON.stringify(catalog))

const epochs = catalog.objects.map((object) => Date.parse(object.omm.EPOCH)).filter(Number.isFinite)
const newest = new Date(Math.max(...epochs)).toISOString()
const groups = catalog.objects.reduce<Record<string, number>>((accumulator, object) => {
  accumulator[object.group] = (accumulator[object.group] ?? 0) + 1
  return accumulator
}, {})

console.log(`\nseed.json: ${catalog.objects.length} objects in ${Date.now() - started} ms`)
console.log('groups:', groups)
console.log('newest element epoch:', newest)
