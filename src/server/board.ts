import { isBusy } from '../lib/board'
import { readBoard } from './boardFetch'

/**
 * GET /api/board
 *
 * The latest Lotto results and the soccer fixtures and scores for the front
 * page, read server-side from their public sources and returned as one compact
 * answer. It takes no parameters, so it cannot be used to fetch anything else.
 * Bundled to api/board.js by `npm run build:api`.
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

  const body = await readBoard()
  const good = Number(body.lotto.ok) + Number(body.soccer.ok)
  // While a match is on, or about to start, hold the answer for a minute only.
  // Otherwise ten minutes; an answer with a gap only briefly, so the gap closes soon.
  res.setHeader(
    'Cache-Control',
    good === 0
      ? 'public, s-maxage=30'
      : isBusy(body.soccer.matches, body.generatedAt)
        ? 'public, s-maxage=60, stale-while-revalidate=30'
        : good === 2
          ? 'public, s-maxage=600, stale-while-revalidate=300'
          : 'public, s-maxage=120, stale-while-revalidate=120',
  )
  res.statusCode = 200
  res.end(JSON.stringify(body))
}
