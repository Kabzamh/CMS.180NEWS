import { readListings } from './listingFetch'

/**
 * GET /api/listings
 *
 * Vacancies and gigs from the public job and event sources in LISTING_SOURCES,
 * read server-side (most send no CORS headers, and the keyed ones must not
 * expose their keys) and returned as one compact list. It takes no parameters,
 * so it cannot be used to fetch anything else.
 * Bundled to api/listings.js by `npm run build:api`.
 */

interface Req {
  method?: string
}
interface Res {
  statusCode: number
  setHeader(name: string, value: string): void
  end(body?: string): void
}

export default async function handler(req: Req, res: Res): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')

  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET, HEAD')
    res.end(JSON.stringify({ error: 'Method not allowed' }))
    return
  }

  const body = await readListings()
  const states = Object.values(body.sources).filter((s) => !s.off)
  const failures = states.filter((s) => !s.ok).length
  // Listings change a few times a day at most. Hold a full answer for half an
  // hour; one with gaps only briefly, so a source that hiccupped comes back soon.
  res.setHeader(
    'Cache-Control',
    failures === 0
      ? 'public, s-maxage=1800, stale-while-revalidate=7200'
      : failures < states.length
        ? 'public, s-maxage=300, stale-while-revalidate=900'
        : 'public, s-maxage=30',
  )
  res.statusCode = 200
  res.end(JSON.stringify(body))
}
