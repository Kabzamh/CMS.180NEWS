import { mkdirSync, writeFileSync } from 'node:fs'
import { LISTING_SOURCE_BY_ID } from '../src/lib/feed/sources'
import { readListings } from '../src/server/listingFetch'

/**
 * Saves a real copy of what the public job and event sources list right now to
 * public/listings.json. The app only falls back to it when /api/listings cannot
 * be reached; listings whose date has passed drop out on their own.
 */
const data = await readListings()

for (const [id, state] of Object.entries(data.sources)) {
  const name = (LISTING_SOURCE_BY_ID[id]?.name ?? id).padEnd(30)
  if (state.off) console.log(`off  ${name} needs an API key`)
  else if (state.ok) console.log(`ok   ${name} ${String(state.count).padStart(3)} listings`)
  else console.log(`FAIL ${name} ${state.error ?? ''}`)
}

if (data.items.length === 0) {
  console.log('\nNothing could be read; public/listings.json is left as it is.')
} else {
  mkdirSync('public', { recursive: true })
  writeFileSync('public/listings.json', JSON.stringify(data))
  console.log(`\nSaved ${data.items.length} listings to public/listings.json`)
}
