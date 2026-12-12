import { ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import { LOTTO_SOURCES, SOCCER_LEAGUES, SOCCER_SOURCE } from '../lib/board'
import type { LottoDraw, Match, Team } from '../lib/board'
import { clock, dayHeading, dayKey, stamp } from '../lib/format'
import { dayAhead } from '../lib/listings'
import { useNews } from '../lib/news/store'
import { useBoard } from '../lib/useBoard'
import type { Board, BoardPart } from '../lib/useBoard'
import { SectionHeading } from './SectionHeading'

const HOUR_MS = 60 * 60_000
/** How many matches each list holds. */
const NEXT_GAMES = 7
const LATEST_RESULTS = 5

const sourceLink = 'inline-flex items-center gap-0.5 font-bold text-navy underline decoration-navy/40 underline-offset-[3px] hover:decoration-navy'

/** Where the figures come from and when they were read; says so when it is the saved copy. */
function Sourced({ lead, source, part, now }: { lead: string; source: { name: string; home: string }; part: BoardPart<unknown>; now: number }) {
  return (
    <p className="mt-4 text-[12.5px] leading-relaxed text-muted">
      {lead}{' '}
      <a href={source.home} target="_blank" rel="noopener noreferrer" className={sourceLink}>
        {source.name}
        <ArrowUpRight size={13} strokeWidth={2.4} aria-hidden="true" />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      {part.saved ? `. The source could not be reached just now: this is a saved copy from ${stamp(part.at, now)}.` : `, read ${stamp(part.at, now)}.`}
    </p>
  )
}

/* ------------------------------- Lotto ------------------------------- */

const ball = 'grid size-9 place-items-center rounded-full text-[15px] font-extrabold tabular-nums text-white'

function DrawRow({ draw, now }: { draw: LottoDraw; now: number }) {
  // Midday in South Africa on the day of the draw, so the day never slips either way.
  const day = Date.parse(`${draw.date}T12:00:00+02:00`)
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <h3 className="text-[17px] font-extrabold leading-tight">{draw.game}</h3>
        <p className="text-[13px] text-muted">
          <time dateTime={draw.date}>{dayHeading(day, now)}</time>
          {draw.draw && <> · Draw {draw.draw}</>}
        </p>
      </div>
      <ol aria-label={`${draw.game} winning numbers`} className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {draw.balls.map((n, i) => (
          <li key={i} className={`${ball} bg-navy`}>
            {n}
          </li>
        ))}
        {draw.bonus !== undefined && (
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="text-[15px] font-extrabold text-muted">
              +
            </span>
            <span className={`${ball} bg-brand`} title={draw.bonusLabel}>
              <span className="sr-only">{draw.bonusLabel}: </span>
              {draw.bonus}
            </span>
          </li>
        )}
      </ol>
    </li>
  )
}

function Lotto({ part, now, alone }: { part: NonNullable<Board['lotto']>; now: number; alone: boolean }) {
  const bonusNames = [...new Set(part.items.map((d) => d.bonusLabel).filter(Boolean))]
  return (
    <section aria-labelledby="home-lotto" className={alone ? 'max-w-2xl' : 'lg:col-span-5'}>
      <SectionHeading id="home-lotto" title="Lotto results" />
      <ul className="divide-y divide-line">
        {part.items.map((draw) => (
          <DrawRow key={draw.game} draw={draw} now={now} />
        ))}
      </ul>
      {bonusNames.length > 0 && (
        <p className="mt-4 flex items-center gap-2 text-[12.5px] text-muted">
          <span aria-hidden="true" className="size-3 shrink-0 rounded-full bg-brand" />
          The red ball is the {bonusNames.map((name) => (name === 'PowerBall' ? name : name?.toLowerCase())).join(' or the ')}.
        </p>
      )}
      <Sourced lead="Latest draw of each game, from" source={LOTTO_SOURCES[part.source]} part={part} now={now} />
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted">Check your ticket against the National Lottery’s official results before you claim.</p>
    </section>
  )
}

/* ------------------------------- Soccer ------------------------------- */

function Crest({ team }: { team: Team }) {
  const [failed, setFailed] = useState(false)
  if (!team.logo || failed) return <span aria-hidden="true" className="size-5 shrink-0 rounded-full bg-line" />
  return <img src={team.logo} alt="" width={20} height={20} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-5 shrink-0 object-contain" />
}

function TeamLine({ team, scored, behind, second }: { team: Team; scored: boolean; behind: boolean; second?: boolean }) {
  return (
    <p className={`flex items-center gap-2 text-[15px] leading-6 ${behind ? 'font-semibold text-body' : 'font-extrabold text-ink'}`}>
      <Crest team={team} />
      <span className="min-w-0 flex-1 break-words">
        {second && <span className="sr-only">against </span>}
        {team.name}
      </span>
      {scored && team.score !== undefined && <span className="shrink-0 tabular-nums">{team.score}</span>}
    </p>
  )
}

function MatchRow({ match }: { match: Match }) {
  const { home, away, state } = match
  const scored = state === 'live' || state === 'done'
  const decided = state === 'done' && home.score !== undefined && away.score !== undefined && home.score !== away.score
  const place = [match.venue, match.city].filter(Boolean).join(', ')
  return (
    <li className="flex gap-3 py-3">
      <p
        className={`w-[4.5rem] shrink-0 pt-0.5 font-extrabold tabular-nums ${
          state === 'live' ? 'text-[13.5px] text-brand' : state === 'pre' ? 'text-[13.5px] text-navy' : state === 'off' ? 'text-[12px] uppercase tracking-[0.02em] text-muted' : 'text-[13.5px] text-muted'
        }`}
      >
        {state === 'pre' ? (
          <time dateTime={new Date(match.start).toISOString()}>{clock(match.start)}</time>
        ) : (
          <>
            {state === 'live' && <span className="live-dot mr-1.5 inline-block size-2 rounded-full bg-brand align-middle [--pulse-color:var(--color-brand)]" aria-hidden="true" />}
            {state === 'live' && <span className="sr-only">Live, </span>}
            {match.status}
          </>
        )}
      </p>
      <div className="min-w-0 flex-1">
        <TeamLine team={home} scored={scored} behind={decided && (home.score ?? 0) < (away.score ?? 0)} />
        <TeamLine team={away} scored={scored} behind={decided && (away.score ?? 0) < (home.score ?? 0)} second />
        {place && state !== 'done' && <p className="mt-1 pl-7 text-[12.5px] leading-snug text-muted">{place}</p>}
      </div>
    </li>
  )
}

/** Matches under a heading for each day they fall on. */
function MatchDays({ matches, label }: { matches: Match[]; label: (ms: number) => string }) {
  const days: Array<{ key: string; start: number; matches: Match[] }> = []
  for (const match of matches) {
    // Matches being played now sit together at the top, whatever day they started.
    const key = match.state === 'live' ? 'live' : dayKey(match.start)
    const day = days.find((d) => d.key === key)
    if (day) day.matches.push(match)
    else days.push({ key, start: match.start, matches: [match] })
  }
  return (
    <div className="space-y-4">
      {days.map((day) => (
        <div key={day.key}>
          <h4 className={`text-[12.5px] font-black uppercase tracking-[0.05em] ${day.key === 'live' ? 'text-brand' : 'text-muted'}`}>{day.key === 'live' ? 'On now' : label(day.start)}</h4>
          <ul className="mt-1 divide-y divide-line border-t border-line">
            {day.matches.map((match) => (
              <MatchRow key={match.id} match={match} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function Soccer({ part, now, alone }: { part: BoardPart<Match>; now: number; alone: boolean }) {
  const lists = SOCCER_LEAGUES.map((league) => {
    const matches = part.items.filter((m) => m.league === league.id)
    const next = matches
      .filter((m) => m.state === 'live' || (m.state === 'pre' && m.start > now - 2.5 * HOUR_MS) || (m.state === 'off' && m.start > now - 12 * HOUR_MS))
      .sort((a, b) => Number(b.state === 'live') - Number(a.state === 'live') || a.start - b.start)
      .slice(0, NEXT_GAMES)
    const results = matches
      .filter((m) => m.state === 'done' && m.start > now - 14 * 24 * HOUR_MS)
      .sort((a, b) => b.start - a.start)
      .slice(0, LATEST_RESULTS)
    return { league, next, results }
  }).filter((l) => l.next.length > 0 || l.results.length > 0)

  const [chosen, setChosen] = useState<string | null>(null)
  const shown = lists.find((l) => l.league.id === chosen) ?? lists[0]
  if (!shown) return null
  const live = part.items.some((m) => m.state === 'live')
  const chip = (on: boolean) =>
    `inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-bold transition-colors ${
      on ? 'border-navy bg-navy text-white' : 'border-line bg-paper text-ink hover:border-navy hover:text-navy'
    }`

  return (
    <section aria-labelledby="home-soccer" className={alone ? '' : 'lg:col-span-7'}>
      <SectionHeading id="home-soccer" title="Soccer fixtures">
        {live && (
          <span className="mr-auto inline-flex items-center gap-2 text-[12.5px] font-extrabold uppercase tracking-[0.06em] text-brand">
            <span className="live-dot size-2 rounded-full bg-brand [--pulse-color:var(--color-brand)]" aria-hidden="true" />
            Live
          </span>
        )}
      </SectionHeading>

      {lists.length > 1 && (
        <div role="group" aria-label="Competition" className="mb-5 flex flex-wrap gap-2">
          {lists.map(({ league }) => (
            <button key={league.id} type="button" aria-pressed={league.id === shown.league.id} onClick={() => setChosen(league.id)} className={chip(league.id === shown.league.id)}>
              {league.name}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
        <div>
          <h3 className="mb-3 text-[17px] font-extrabold leading-tight">Next games</h3>
          {shown.next.length > 0 ? (
            <MatchDays matches={shown.next} label={(ms) => dayAhead(ms, now)} />
          ) : (
            <p className="text-[14.5px] leading-relaxed text-body">No {shown.league.name} games are scheduled for the coming match days.</p>
          )}
        </div>
        <div>
          <h3 className="mb-3 text-[17px] font-extrabold leading-tight">Latest results</h3>
          {shown.results.length > 0 ? (
            <MatchDays matches={shown.results} label={(ms) => dayHeading(ms, now)} />
          ) : (
            <p className="text-[14.5px] leading-relaxed text-body">No {shown.league.name} results from the past two weeks.</p>
          )}
        </div>
      </div>

      <Sourced lead="Kick-off times are South African time. Fixtures and scores from" source={{ name: SOCCER_SOURCE.name, home: shown.league.home }} part={part} now={now} />
    </section>
  )
}

/** Front page: the latest Lotto results beside the soccer fixtures and results. Left out when neither can be read. */
export function FrontBoard({ className = '' }: { className?: string }) {
  const { board, loading } = useBoard()
  const { now } = useNews()

  if (loading) {
    return (
      <div className={`${className} grid gap-x-10 gap-y-10 lg:grid-cols-12`} role="status" aria-label="Loading Lotto results and soccer fixtures">
        <div className="h-72 animate-pulse bg-line/60 motion-reduce:animate-none lg:col-span-5" />
        <div className="h-72 animate-pulse bg-line/60 motion-reduce:animate-none lg:col-span-7" />
      </div>
    )
  }
  const { lotto, soccer } = board
  if (!lotto && !soccer) return null
  const both = !!lotto && !!soccer
  return (
    <div className={`${className} ${both ? 'grid items-start gap-x-10 gap-y-12 lg:grid-cols-12' : ''}`}>
      {lotto && <Lotto part={lotto} now={now} alone={!both} />}
      {soccer && <Soccer part={soccer} now={now} alone={!both} />}
    </div>
  )
}
