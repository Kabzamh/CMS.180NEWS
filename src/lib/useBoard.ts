import { useEffect, useState } from 'react'
import { LOTTO_SOURCES, SOCCER_LEAGUES, isBusy } from './board'
import type { BoardResponse, LottoDraw, LottoSourceId, Match, Team } from './board'

/** One half of the board, with when it was read and whether it is the saved copy. */
export interface BoardPart<T> {
  items: T[]
  at: number
  saved: boolean
}

export interface Board {
  /** The Lotto draws, with the results site they were read from. */
  lotto: (BoardPart<LottoDraw> & { source: LottoSourceId }) | null
  soccer: BoardPart<Match> | null
}

const isCount = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max

function isDraw(value: unknown): value is LottoDraw {
  const d = value as Partial<LottoDraw> | null
  return (
    !!d &&
    typeof d.game === 'string' &&
    typeof d.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(d.date) &&
    Array.isArray(d.balls) &&
    d.balls.length >= 5 &&
    d.balls.every((n) => isCount(n, 99)) &&
    (d.bonus === undefined || isCount(d.bonus, 99)) &&
    (d.draw === undefined || typeof d.draw === 'string')
  )
}

function isTeam(value: unknown): value is Team {
  const t = value as Partial<Team> | null
  return !!t && typeof t.name === 'string' && t.name.length > 0 && (t.score === undefined || isCount(t.score, 99)) && (t.logo === undefined || (typeof t.logo === 'string' && t.logo.startsWith('https://a.espncdn.com/')))
}

function isMatch(value: unknown): value is Match {
  const m = value as Partial<Match> | null
  return (
    !!m &&
    typeof m.id === 'string' &&
    SOCCER_LEAGUES.some((l) => l.id === m.league) &&
    typeof m.start === 'number' &&
    (m.state === 'pre' || m.state === 'live' || m.state === 'done' || m.state === 'off') &&
    typeof m.status === 'string' &&
    isTeam(m.home) &&
    isTeam(m.away)
  )
}

async function getJson(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    // A missing endpoint behind the app's catch-all answers 200 with HTML.
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) throw new Error('Unexpected response')
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

function read(data: unknown, saved: boolean): Board | null {
  const raw = data as Partial<BoardResponse> | null
  if (!raw || typeof raw.generatedAt !== 'number') return null
  const at = Math.min(raw.generatedAt, Date.now())
  const draws = Array.isArray(raw.lotto?.draws) ? raw.lotto.draws.filter(isDraw) : []
  let matches = Array.isArray(raw.soccer?.matches) ? raw.soccer.matches.filter(isMatch) : []
  // In a saved copy, a match that had not finished when the copy was made has no known result:
  // once its kick-off has passed it is left out rather than shown as still to come.
  if (saved) matches = matches.filter((m) => m.state === 'done' || m.state === 'off' || m.start > Date.now())
  return {
    lotto: draws.length ? { items: draws, at, saved, source: raw.lotto?.source && raw.lotto.source in LOTTO_SOURCES ? raw.lotto.source : 'lotteryresults' } : null,
    soccer: matches.length ? { items: matches, at, saved } : null,
  }
}

/** Own endpoint first; whatever it could not give comes from the saved copy that ships with the site. */
async function loadBoard(): Promise<Board> {
  let board: Board = { lotto: null, soccer: null }
  try {
    board = read(await getJson('/api/board', 20_000), false) ?? board
  } catch {
    /* fall through to the saved copy */
  }
  if (!board.lotto || !board.soccer) {
    try {
      const saved = read(await getJson('/board.json', 15_000), true)
      board = { lotto: board.lotto ?? saved?.lotto ?? null, soccer: board.soccer ?? saved?.soccer ?? null }
    } catch {
      /* nothing saved either */
    }
  }
  return board
}

const QUIET_MS = 10 * 60_000
const BUSY_MS = 60_000

/** The board, re-read every ten minutes while the page is open, and every minute while a match is on. */
export function useBoard(): { board: Board; loading: boolean } {
  const [board, setBoard] = useState<Board>({ lotto: null, soccer: null })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    /** The next re-read came due while the tab was hidden. */
    let waiting = false

    const run = async () => {
      const next = await loadBoard()
      if (cancelled) return
      // A failed re-read keeps what is already on screen.
      setBoard((current) => ({ lotto: next.lotto ?? current.lotto, soccer: next.soccer ?? current.soccer }))
      setLoading(false)
      const busy = !!next.soccer && !next.soccer.saved && isBusy(next.soccer.items, Date.now())
      timer = setTimeout(() => {
        // A hidden tab waits; it catches up when the reader comes back.
        if (document.visibilityState === 'hidden') waiting = true
        else void run()
      }, busy ? BUSY_MS : QUIET_MS)
    }
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !waiting) return
      waiting = false
      void run()
    }

    void run()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return { board, loading }
}
