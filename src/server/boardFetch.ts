import { LOTTO_SOURCES, SOCCER_LEAGUES } from '../lib/board'
import type { BoardResponse, LottoDraw, LottoSourceId, Match, MatchState, SoccerLeague, Team } from '../lib/board'
import { htmlToText } from '../lib/feed/parse'

/**
 * Reads the Lotto results and the soccer fixtures for the front page.
 * Shared by the /api/board endpoint and the snapshot script.
 *
 *   Lotto   the front page of LotteryResults.co.za, which lists the newest draw
 *           of every National Lottery number game; when that cannot be read,
 *           the latest-results page of Lottery.co.za
 *   Soccer  ESPN's public scoreboard, one request per match day, for the
 *           leagues in SOCCER_LEAGUES
 *
 * Neither needs a key. Nothing is filled in when a source cannot be read.
 */

// A plain browser signature: the fixtures source turns away anything else.
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
const DAY_MS = 24 * 60 * 60 * 1000

async function request(url: string, accept: string, timeoutMs = 9000): Promise<Response> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res
}

function describe(err: unknown): string {
  if (err instanceof Error) return err.name === 'TimeoutError' || err.name === 'AbortError' ? 'Timed out' : err.message.slice(0, 100)
  return 'Request failed'
}

const sastDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' })

/* ------------------------------- Lotto ------------------------------- */

/** The number games, in the order they are shown. Matchplay and the Raffle are not number draws and are left out. */
const LOTTO_GAMES = ['Lotto', 'Lotto Plus 1', 'Lotto Plus 2', 'Lotto 5 Max', 'PowerBall', 'PowerBall Plus', 'PowerBall XTRA', 'Daily Lotto', 'Daily Lotto Plus']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
/** A game whose newest draw is older than this is no longer being drawn. */
const LOTTO_MAX_AGE_DAYS = 8

/** "Wednesday, 9 December 2026" -> "2026-12-09" */
function drawDate(text: string): string | null {
  const m = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/.exec(text)
  if (!m) return null
  const month = MONTHS.indexOf(m[2].toLowerCase())
  const day = Number(m[1])
  const year = Number(m[3])
  if (month < 0 || day < 1 || day > 31) return null
  const date = new Date(Date.UTC(year, month, day))
  if (date.getUTCMonth() !== month) return null
  return date.toISOString().slice(0, 10)
}

const bonusLabel = (game: string) => (/powerball/i.test(game) ? 'PowerBall' : 'Bonus ball')
const inOrder = (draws: LottoDraw[]) => draws.sort((a, b) => LOTTO_GAMES.indexOf(a.game) - LOTTO_GAMES.indexOf(b.game))

/** Whether a draw on this day is recent enough to show. */
function isRecent(date: string, now: number): boolean {
  const age = (Date.parse(`${sastDay.format(now)}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS
  return age >= -1 && age <= LOTTO_MAX_AGE_DAYS
}

/**
 * LotteryResults.co.za still files three games under the names they had before
 * the 2026 changes to the National Lottery; these are the names they are drawn under now.
 */
const RESULTS_SITE_GAMES: Record<string, string> = {
  ZA_lotto: 'Lotto',
  ZA_lottoplus: 'Lotto Plus 1',
  ZA_lottoplus2: 'Lotto 5 Max',
  ZA_powerball: 'PowerBall',
  ZA_powerballplus: 'PowerBall XTRA',
  ZA_dailylotto: 'Daily Lotto',
}

/** The front page of LotteryResults.co.za: one card per game. */
export function parseResultsSite(html: string, now = Date.now()): LottoDraw[] {
  const draws: LottoDraw[] = []
  for (const chunk of html.split(/class="c-results-card c-results-card--/).slice(1)) {
    const game = RESULTS_SITE_GAMES[/^[\w-]+/.exec(chunk)?.[0] ?? '']
    if (!game || draws.some((d) => d.game === game)) continue
    // The card ends at its footer; whatever follows belongs to the rest of the page.
    const card = chunk.split('c-results-card__footer')[0]
    const dated = /c-results-card__date-date">\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(card)
    if (!dated) continue
    const date = `${dated[3]}-${dated[2]}-${dated[1]}`
    if (Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || !isRecent(date, now)) continue

    const balls: number[] = []
    let bonus: number | undefined
    for (const m of card.matchAll(/<div class="c-ball js-ball([^"]*)">\s*<span class="c-ball__text js-ball__text">\s*(\d{1,2})\s*<\/span>/g)) {
      const n = Number(m[2])
      if (n < 1) continue
      if (/-bonus\b/.test(m[1])) bonus ??= n
      else balls.push(n)
    }
    if (balls.length < 5 || balls.length > 7) continue
    // The site lists the balls as they were drawn; lowest first is how results are usually read.
    balls.sort((a, b) => a - b)
    draws.push({ game, date, balls, ...(bonus !== undefined ? { bonus, bonusLabel: bonusLabel(game) } : {}) })
  }
  return inOrder(draws)
}

/** The latest-results page of Lottery.co.za: one box per game. */
export function parseLotto(html: string, now = Date.now()): LottoDraw[] {
  const draws: LottoDraw[] = []
  for (const block of html.split(/class="resultBox\b/).slice(1)) {
    const heading = /<h2[^>]*>([\s\S]*?)<\/h2>/.exec(block)
    const game = heading ? htmlToText(heading[1]).replace(/\s+Results$/i, '') : ''
    if (!LOTTO_GAMES.includes(game) || draws.some((d) => d.game === game)) continue
    const dated = /class="smallerHeading"[^>]*>([^<]+)</.exec(block)
    const date = dated ? drawDate(dated[1]) : null
    if (!date || !isRecent(date, now)) continue

    const balls: number[] = []
    let bonus: number | undefined
    for (const m of block.matchAll(/<div class="result\b([^"]*)">\s*(\d{1,2})\s*<\/div>/g)) {
      const n = Number(m[2])
      if (n < 1 || n > 99) continue
      if (/bonus-ball|-powerball/.test(m[1])) bonus ??= n
      else if (/-ball\b/.test(m[1])) balls.push(n)
    }
    if (balls.length < 5 || balls.length > 7) continue
    const number = /Draw:\s*(\d{1,6})/.exec(block)
    balls.sort((a, b) => a - b)
    draws.push({ game, date, ...(number ? { draw: number[1] } : {}), balls, ...(bonus !== undefined ? { bonus, bonusLabel: bonusLabel(game) } : {}) })
  }
  return inOrder(draws)
}

const LOTTO_READERS: Array<{ id: LottoSourceId; parse: (html: string) => LottoDraw[] }> = [
  { id: 'lotteryresults', parse: parseResultsSite },
  { id: 'lottery', parse: parseLotto },
]

/** The first results site that answers with draws; the second is only asked when the first cannot be read. */
async function readLotto(): Promise<BoardResponse['lotto']> {
  let error = 'No results found'
  for (const { id, parse } of LOTTO_READERS) {
    try {
      const draws = parse(await (await request(LOTTO_SOURCES[id].home, 'text/html')).text())
      if (draws.length) return { ok: true, draws, source: id }
    } catch (err) {
      error = describe(err)
    }
  }
  return { ok: false, draws: [], error }
}

/* ------------------------------- Soccer ------------------------------- */

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const text = (v: unknown, max = 80): string => (typeof v === 'string' ? htmlToText(v).slice(0, max) : '')

const CALLED_OFF = /POSTPONED|CANCEL|ABANDON|SUSPENDED|FORFEIT/

function team(raw: unknown, scored: boolean): Team | null {
  const side = obj(raw)
  const club = obj(side.team)
  const name = text(club.displayName) || text(club.name)
  if (!name) return null
  // Crests are shown at 20px; ask the source's image service for a small copy instead of the 500px original.
  const crest = typeof club.logo === 'string' ? /^https:\/\/a\.espncdn\.com(\/i\/teamlogos\/[\w/-]+\.png)$/.exec(club.logo) : null
  const logo = crest ? `https://a.espncdn.com/combiner/i?img=${crest[1]}&h=48&w=48` : undefined
  const score = scored && /^\d{1,2}$/.test(String(side.score ?? '')) ? Number(side.score) : undefined
  return { name, ...(logo ? { logo } : {}), ...(score !== undefined ? { score } : {}) }
}

function toMatch(raw: unknown, league: SoccerLeague): Match | null {
  const event = obj(raw)
  const comp = obj(list(event.competitions)[0])
  const id = text(event.id, 24)
  const start = Date.parse(String(comp.date ?? event.date ?? ''))
  if (!id || Number.isNaN(start)) return null

  const status = obj(comp.status ?? event.status)
  const type = obj(status.type)
  const code = String(type.name ?? '')
  const state: MatchState = CALLED_OFF.test(code) ? 'off' : type.state === 'in' ? 'live' : type.state === 'post' ? 'done' : 'pre'
  const label =
    state === 'off'
      ? text(type.description, 20) || 'Postponed'
      : state === 'done'
        ? text(type.shortDetail, 12) || 'FT'
        : state === 'live'
          ? /HALFTIME/.test(code)
            ? 'HT'
            : text(status.displayClock, 10) || text(type.shortDetail, 12) || 'Live'
          : ''

  const sides = list(comp.competitors)
  const scored = state === 'live' || state === 'done'
  const home = team(sides.find((s) => obj(s).homeAway === 'home'), scored)
  const away = team(sides.find((s) => obj(s).homeAway === 'away'), scored)
  if (!home || !away) return null

  const ground = obj(comp.venue)
  const venue = text(ground.fullName)
  const city = text(obj(ground.address).city).replace(/,\s*South Africa$/i, '')
  return { id, league: league.id, start, state, status: label, home, away, ...(venue ? { venue } : {}), ...(city ? { city } : {}) }
}

/** How many match days to read either side of today. */
const DAYS_BACK = 2
const DAYS_AHEAD = 4

async function readLeague(league: SoccerLeague, now: number): Promise<Match[]> {
  const base = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.id}/scoreboard`
  const getJson = async (url: string) => obj(await (await request(url, 'application/json')).json())
  const first = await getJson(base)

  // The league's calendar lists every day with a match on it; read the ones nearest today.
  const days = list(obj(list(first.leagues)[0]).calendar)
    .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d))
    .map((d) => d.slice(0, 10))
  const today = sastDay.format(now)
  const wanted = [...days.filter((d) => d < today).slice(-DAYS_BACK), ...days.filter((d) => d >= today).slice(0, DAYS_AHEAD)]
  const pages = await Promise.all(wanted.map((day) => getJson(`${base}?dates=${day.replace(/-/g, '')}`).catch(() => null)))
  if (wanted.length > 0 && pages.every((p) => p === null)) throw new Error('Match days could not be read')

  const byId = new Map<string, Match>()
  // Day pages last: they are the fuller, newer answer for a match that is in both.
  for (const page of [first, ...pages]) {
    for (const event of list(page?.events)) {
      const match = toMatch(event, league)
      if (match) byId.set(match.id, match)
    }
  }
  return [...byId.values()].sort((a, b) => a.start - b.start)
}

async function readSoccer(now: number): Promise<BoardResponse['soccer']> {
  const results = await Promise.all(SOCCER_LEAGUES.map((league) => readLeague(league, now).catch((err: unknown) => describe(err))))
  const matches = results.flatMap((r) => (typeof r === 'string' ? [] : r))
  const failed = results.filter((r): r is string => typeof r === 'string')
  if (matches.length === 0) return { ok: false, matches: [], error: failed[0] ?? 'No fixtures found' }
  return { ok: true, matches, ...(failed.length ? { error: failed[0] } : {}) }
}

/** Read both at once. One that fails never holds back the other. */
export async function readBoard(): Promise<BoardResponse> {
  const now = Date.now()
  const [lotto, soccer] = await Promise.all([readLotto(), readSoccer(now)])
  return { generatedAt: now, lotto, soccer }
}
