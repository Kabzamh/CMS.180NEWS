/**
 * The front page's Lotto results and soccer fixtures.
 *
 * Shapes shared by the /api/board endpoint, the saved copy that ships with the
 * site, and the front-page block that shows them.
 */

/** The winning numbers of one draw. */
export interface LottoDraw {
  /** "Lotto", "PowerBall", "Daily Lotto" … as the results source names it. */
  game: string
  /** The day of the draw, as YYYY-MM-DD. */
  date: string
  /** The draw number, when the source gives one. */
  draw?: string
  balls: number[]
  /** The bonus ball, or the PowerBall. */
  bonus?: number
  bonusLabel?: string
}

export interface Team {
  name: string
  /** Club crest, from the fixtures source. */
  logo?: string
  /** Goals, once the match is under way or over. */
  score?: number
}

/** Still to come, being played, finished, or called off (postponed, abandoned, cancelled). */
export type MatchState = 'pre' | 'live' | 'done' | 'off'

export interface Match {
  id: string
  /** A league id from SOCCER_LEAGUES. */
  league: string
  /** Kick-off, in epoch milliseconds. */
  start: number
  state: MatchState
  /** "FT", "HT", "67'", "Postponed" … empty for a match still to come. */
  status: string
  home: Team
  away: Team
  venue?: string
  city?: string
}

export interface SoccerLeague {
  /** The league's id at the fixtures source. */
  id: string
  name: string
  /** The league's own page at the source. */
  home: string
}

export const SOCCER_LEAGUES: SoccerLeague[] = [
  { id: 'rsa.1', name: 'SA Premiership', home: 'https://www.espn.com/soccer/league/_/name/rsa.1' },
  { id: 'eng.1', name: 'English Premier League', home: 'https://www.espn.com/soccer/league/_/name/eng.1' },
]

/** The two results sites the Lotto numbers can come from; the second is only asked when the first cannot be read. */
export const LOTTO_SOURCES = {
  lotteryresults: { name: 'LotteryResults.co.za', home: 'https://www.lotteryresults.co.za/' },
  lottery: { name: 'Lottery.co.za', home: 'https://www.lottery.co.za/results' },
} as const
export type LottoSourceId = keyof typeof LOTTO_SOURCES
export const SOCCER_SOURCE = { name: 'ESPN', home: 'https://www.espn.com/soccer/' }

export interface BoardResponse {
  generatedAt: number
  lotto: { ok: boolean; draws: LottoDraw[]; source?: LottoSourceId; error?: string }
  soccer: { ok: boolean; matches: Match[]; error?: string }
}

/** A match that is on, or kicks off within a quarter of an hour: the scores are worth re-reading every minute. */
export function isBusy(matches: Match[], now: number): boolean {
  return matches.some((m) => m.state === 'live' || (m.state === 'pre' && m.start - now < 15 * 60_000 && now - m.start < 3 * 60 * 60_000))
}
