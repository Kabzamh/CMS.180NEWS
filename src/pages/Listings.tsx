import { Briefcase, Building2, CalendarDays, ExternalLink, Mail, MapPin, Music, Pencil, Phone, Plus, Ticket } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Linked } from '../components/ListingBits'
import { useAuth } from '../lib/auth'
import { telHref, useControl } from '../lib/control'
import { useTitle } from '../lib/extras'
import { LISTING_SOURCES, publisherName } from '../lib/feed/sources'
import type { ListingKind, NewsItem } from '../lib/feed/types'
import { clock, dayKey, fullDate, timeUntil } from '../lib/format'
import { LISTING_COPY, briefDate, dateLabel, dayAhead, gigAt, isCurrent, isOutside, isRunning, sortListings } from '../lib/listings'
import { useNews } from '../lib/news/store'

const SOON_MS = 3 * 24 * 60 * 60 * 1000
/** How many listings a page shows before "Show more". */
const PAGE = 30
/** How many town filters are offered: the towns with the most listings. */
const MAX_TOWNS = 10
const stretched = "decoration-brand decoration-2 underline-offset-[3px] after:absolute after:inset-0 after:content-[''] group-hover:underline"
const meta = 'inline-flex min-w-0 items-center gap-1.5'
const townKey = (item: NewsItem) => (item.listing?.where ?? '').trim().toLowerCase()

function EditLink({ item }: { item: NewsItem }) {
  return (
    <Link
      to={`/submit?edit=${item.id}`}
      aria-label={`Edit: ${item.title}`}
      className="relative z-10 mt-3 inline-flex h-11 items-center gap-1.5 rounded-full border border-line bg-paper px-3.5 text-[13.5px] font-bold text-ink hover:border-navy hover:text-navy"
    >
      <Pencil size={15} strokeWidth={2.3} aria-hidden="true" /> Edit
    </Link>
  )
}

/** Marks a listing that comes from a public source, not from the team. */
function Via({ item }: { item: NewsItem }) {
  return (
    <span className={`${meta} font-normal text-muted`}>
      <ExternalLink size={14} strokeWidth={2.2} className="shrink-0" aria-hidden="true" />
      <span>
        <span className="sr-only">Source: </span>via {publisherName(item.sourceId)}
      </span>
    </span>
  )
}

function VacancyRow({ item, now, editable }: { item: NewsItem; now: number; editable: boolean }) {
  const { who, where, when } = item.listing ?? { who: '', where: '' }
  const outside = isOutside(item)
  return (
    <li className="group relative py-5 first:pt-0">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="min-w-0 flex-1 basis-[17rem]">
          <h2 className="text-[21px] font-extrabold leading-[1.2] tracking-[-0.01em]">
            <Link to={`/story/${item.id}`} className={stretched}>
              {item.title}
            </Link>
          </h2>
          {(who || where) && (
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[14.5px] font-semibold text-body">
              {who && (
                <span className={meta}>
                  <Building2 size={15} strokeWidth={2.2} className="shrink-0 text-muted" aria-hidden="true" />
                  <span className="sr-only">Employer: </span>
                  {who}
                </span>
              )}
              {where && (
                <span className={meta}>
                  <MapPin size={15} strokeWidth={2.2} className="shrink-0 text-muted" aria-hidden="true" />
                  <span className="sr-only">Where: </span>
                  {where}
                </span>
              )}
              {outside && <Via item={item} />}
            </p>
          )}
          {item.summary && <p className="mt-2 line-clamp-2 max-w-[62ch] text-[15px] leading-relaxed text-body">{item.summary}</p>}
        </div>
        <p className="shrink-0 border-l-4 border-brand pl-3 text-[13.5px] leading-snug sm:w-[12.5rem]">
          <span className="block text-[12px] font-black uppercase tracking-[0.06em] text-muted">{when || !outside ? 'Closes' : 'Posted'}</span>
          {when ? (
            <>
              <time dateTime={new Date(when).toISOString()} className="block text-[15.5px] font-extrabold text-ink">
                {dayAhead(when, now)}
              </time>
              <span className={when - now < SOON_MS ? 'font-bold text-brand' : 'text-muted'}>{timeUntil(when, now)}</span>
            </>
          ) : outside ? (
            // A jobs source gives the day a post went up; its closing date is with the post itself.
            item.published ? (
              <time dateTime={new Date(item.published).toISOString()} className="block text-[15.5px] font-extrabold text-ink">
                {dateLabel(item.published, now)}
              </time>
            ) : (
              <span className="block text-[15.5px] font-extrabold text-ink">Recently</span>
            )
          ) : (
            <span className="block text-[15.5px] font-extrabold text-ink">Open until filled</span>
          )}
        </p>
      </div>
      {editable && <EditLink item={item} />}
    </li>
  )
}

function GigRow({ item, now, editable }: { item: NewsItem; now: number; editable: boolean }) {
  const { who, where, when, how, until, allDay } = item.listing ?? { who: '', where: '' }
  const place = [who, where].filter(Boolean).join(', ')
  const running = isRunning(item, now)
  // A source that gives only a date has no start time to show.
  const timed = !!when && !allDay && !running
  return (
    <li className="group relative flex gap-4 py-4 sm:gap-6">
      <p className="w-[4.1rem] shrink-0 pt-0.5">
        {when && timed && (
          <time dateTime={new Date(when).toISOString()} className="block text-[22px] font-black leading-none tabular-nums text-navy">
            {clock(when)}
          </time>
        )}
        {(running || (timed && !!when && when <= now)) && (
          <span className={`${timed ? 'mt-1.5 ' : ''}inline-block whitespace-nowrap rounded-full bg-brand px-1.5 py-0.5 text-[11px] font-extrabold uppercase tracking-[0.04em] text-white`}>On now</span>
        )}
        {when && !timed && !running && <span className="block pt-1 text-[12px] font-bold uppercase leading-tight tracking-[0.04em] text-muted">Time on site</span>}
      </p>
      <div className="min-w-0 flex-1">
        <h3 className="text-[19px] font-extrabold leading-[1.22] tracking-[-0.01em]">
          <Link to={`/story/${item.id}`} className={stretched}>
            {item.title}
          </Link>
        </h3>
        <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[14.5px] font-semibold text-body">
          {place && (
            <span className={meta}>
              <MapPin size={15} strokeWidth={2.2} className="shrink-0 text-muted" aria-hidden="true" />
              <span className="sr-only">Venue: </span>
              {place}
            </span>
          )}
          {how && (
            <span className={meta}>
              <Ticket size={15} strokeWidth={2.2} className="shrink-0 text-muted" aria-hidden="true" />
              <span className="sr-only">Entry: </span>
              <span className="min-w-0">
                <Linked text={how} />
              </span>
            </span>
          )}
          {until && (
            <span className={meta}>
              <CalendarDays size={15} strokeWidth={2.2} className="shrink-0 text-muted" aria-hidden="true" />
              {running ? 'On until' : 'Runs until'} {briefDate(until)}
            </span>
          )}
          {isOutside(item) && <Via item={item} />}
        </p>
        {editable && <EditLink item={item} />}
      </div>
    </li>
  )
}

/** The Vacancies page and the Gig guide: what the team has listed and what the public sources list, while it is still open or still to come. */
export default function Listings({ kind, label }: { kind: ListingKind; label: string }) {
  useTitle(label)
  const copy = LISTING_COPY[kind]
  const { bySection, now, listings } = useNews()
  const { settings, articles, readers } = useControl()
  const { status } = useAuth()
  const team = status === 'signed-in'
  const [town, setTown] = useState('all')
  const [limit, setLimit] = useState(PAGE)

  const items = bySection[kind]
  const current = useMemo(() => sortListings(items.filter((item) => isCurrent(item, now)), now), [items, now])
  // Only the team's own listings can be brought back; one from a source simply leaves when the source drops it.
  const past = useMemo(() => items.filter((item) => !isOutside(item) && !isCurrent(item, now)), [items, now])
  // Only a listing kept on this device can be edited here.
  const mine = useMemo(() => new Set(articles.map((a) => a.id)), [articles])
  const editable = (item: NewsItem) => team && mine.has(item.id)

  const towns = useMemo(() => {
    const names = new Map<string, { name: string; count: number }>()
    for (const item of current) {
      const key = townKey(item)
      if (!key) continue
      const entry = names.get(key)
      if (entry) entry.count += 1
      else names.set(key, { name: (item.listing?.where ?? '').trim(), count: 1 })
    }
    return [...names]
      .map(([key, entry]) => ({ key, ...entry }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, MAX_TOWNS)
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [current])
  const active = towns.some((t) => t.key === town) ? town : 'all'
  const shown = active === 'all' ? current : current.filter((item) => townKey(item) === active)
  const visible = useMemo(() => shown.slice(0, limit), [shown, limit])
  const pickTown = (key: string) => {
    setTown(key)
    setLimit(PAGE)
  }

  // Where the listings on this page come from, besides the team.
  const outside = listings.data
  const sourceRows = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of current) if (isOutside(item)) counts.set(item.sourceId, (counts.get(item.sourceId) ?? 0) + 1)
    return LISTING_SOURCES.filter((s) => s.kind === kind).map((s) => ({ ...s, count: counts.get(s.id) ?? 0, state: outside?.sources[s.id] }))
  }, [current, kind, outside])
  const delivering = sourceRows.filter((s) => s.count > 0)
  const unconnected = sourceRows.filter((s) => s.count === 0 && (s.state?.off || (s.needsKey && !s.state)))
  const silent = sourceRows.filter((s) => s.count === 0 && s.state && !s.state.off && !s.state.ok)

  const days = useMemo(() => {
    const groups: Array<{ key: string; when: number; items: NewsItem[] }> = []
    for (const item of visible) {
      const when = gigAt(item, now)
      const key = dayKey(when)
      const group = groups[groups.length - 1]
      if (group?.key === key) group.items.push(item)
      else groups.push({ key, when, items: [item] })
    }
    return groups
  }, [visible, now])

  const loading = (readers.state === 'loading' || !listings.ready) && items.length === 0
  const Icon = kind === 'gigs' ? Music : Briefcase
  const mailto = `mailto:${settings.email}?subject=${encodeURIComponent(copy.mailSubject)}&body=${encodeURIComponent(copy.mailBody)}`
  const chip = (on: boolean) =>
    `inline-flex h-11 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border px-4 text-sm font-bold transition-colors ${
      on ? 'border-navy bg-navy text-white' : 'border-line bg-paper text-ink hover:border-navy hover:text-navy'
    }`

  return (
    <div className="wrap pt-7 md:pt-10">
      <header className="relative border-t border-line pt-4 before:absolute before:-top-px before:left-0 before:h-1.5 before:w-24 before:bg-brand before:content-['']">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="text-4xl font-black uppercase leading-none tracking-[-0.02em] md:text-5xl">{label}</h1>
          {team && (
            <Link to={`/submit?list=${kind}`} className="inline-flex h-11 items-center gap-2 bg-brand px-5 text-[15px] font-extrabold text-white hover:bg-brand-strong">
              <Plus size={17} strokeWidth={2.6} aria-hidden="true" /> {copy.add}
            </Link>
          )}
        </div>
        <p className="mt-3 max-w-[64ch] text-[16px] leading-relaxed text-body">{copy.intro}</p>
        {current.length > 0 && (
          <p className="mt-1.5 text-[15px] font-bold text-ink" aria-live="polite">
            {kind === 'gigs'
              ? `${shown.length} ${shown.length === 1 ? 'gig' : 'gigs'} coming up`
              : `${shown.length} open ${shown.length === 1 ? 'vacancy' : 'vacancies'}`}
            {active !== 'all' ? ` in ${towns.find((t) => t.key === active)?.name}` : ''}
          </p>
        )}
      </header>

      {towns.length > 1 && (
        <div role="group" aria-label="Filter by town" className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" aria-pressed={active === 'all'} onClick={() => pickTown('all')} className={chip(active === 'all')}>
            Everywhere
          </button>
          {towns.map((t) => (
            <button key={t.key} type="button" aria-pressed={active === t.key} onClick={() => pickTown(t.key)} className={chip(active === t.key)}>
              {t.name}
            </button>
          ))}
        </div>
      )}

      <div className="mt-8 grid gap-x-12 gap-y-10 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {loading ? (
            <div role="status" aria-label={`Loading ${copy.many}`} className="space-y-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse bg-line/70 motion-reduce:animate-none" />
              ))}
            </div>
          ) : current.length === 0 ? (
            <div className="border border-dashed border-line bg-wash px-6 py-14 text-center">
              <Icon size={30} strokeWidth={2} className="mx-auto text-navy" aria-hidden="true" />
              <h2 className="mt-4 text-2xl font-extrabold tracking-tight">{copy.none}</h2>
              <p className="mx-auto mt-2 max-w-md text-[16px] leading-relaxed text-body">{copy.noneBody}</p>
              {team && (
                <Link to={`/submit?list=${kind}`} className="mt-6 inline-flex h-12 items-center gap-2 bg-brand px-6 text-[15px] font-extrabold text-white hover:bg-brand-strong">
                  <Plus size={17} strokeWidth={2.6} aria-hidden="true" /> {copy.add}
                </Link>
              )}
            </div>
          ) : kind === 'gigs' ? (
            <div className="space-y-9">
              {days.map((day) => {
                const name = dayAhead(day.when, now)
                const date = dateLabel(day.when, now)
                return (
                  <section key={day.key} aria-labelledby={`gigs-${day.key}`}>
                    <h2 id={`gigs-${day.key}`} className="border-b-2 border-ink pb-2 text-lg font-black uppercase leading-tight tracking-[-0.01em]">
                      {name}
                      {name !== date && <span className="font-bold normal-case tracking-normal text-muted"> · {date}</span>}
                    </h2>
                    <ul className="divide-y divide-line">
                      {day.items.map((item) => (
                        <GigRow key={item.id} item={item} now={now} editable={editable(item)} />
                      ))}
                    </ul>
                  </section>
                )
              })}
            </div>
          ) : (
            <ul className="divide-y divide-line border-b border-line">
              {visible.map((item) => (
                <VacancyRow key={item.id} item={item} now={now} editable={editable(item)} />
              ))}
            </ul>
          )}

          {!loading && shown.length > visible.length && (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => setLimit((n) => n + PAGE)}
                className="inline-flex h-12 cursor-pointer items-center border-2 border-navy px-7 text-[15px] font-extrabold text-navy transition-colors hover:bg-navy hover:text-white"
              >
                Show more {copy.many} ({shown.length - visible.length} left)
              </button>
            </div>
          )}

          {team && past.length > 0 && (
            <section aria-labelledby="listings-past" className="mt-10 border-l-4 border-navy bg-navy-tint p-5 sm:p-6">
              <h2 id="listings-past" className="text-[12.5px] font-black uppercase tracking-[0.06em] text-navy">
                No longer shown to readers
              </h2>
              <p className="mt-1.5 max-w-[60ch] text-[14.5px] leading-relaxed text-body">
                {kind === 'gigs' ? 'These gigs are over.' : 'These vacancies have closed.'} Edit one to give it a new date, or open it to delete it.
              </p>
              <ul className="mt-3 divide-y divide-navy/15">
                {past.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                    <Link to={`/story/${item.id}`} className="min-w-0 text-[15.5px] font-bold text-ink underline-offset-[3px] hover:underline">
                      {item.title}
                    </Link>
                    {mine.has(item.id) && (
                      <Link to={`/submit?edit=${item.id}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-navy hover:underline">
                        <Pencil size={15} strokeWidth={2.3} aria-hidden="true" /> Edit
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside aria-labelledby="listings-ask" className="lg:col-span-4">
          <div className="border-t-4 border-brand bg-wash p-6">
            <h2 id="listings-ask" className="text-[22px] font-extrabold leading-tight tracking-[-0.01em]">
              {copy.askTitle}
            </h2>
            <p className="mt-2 text-[15.5px] leading-relaxed text-body">{copy.askBody}</p>
            <a href={mailto} className="mt-4 inline-flex min-h-12 items-center gap-2.5 bg-navy px-5 py-2.5 text-[15px] font-extrabold text-white hover:bg-navy-deep">
              <Mail size={17} strokeWidth={2.3} className="shrink-0" aria-hidden="true" />
              Email the newsroom
            </a>
            <p className="mt-3 break-all text-[14.5px] font-semibold text-body">{settings.email}</p>
            <p className="mt-1">
              <a href={telHref(settings.phone)} className="inline-flex min-h-11 items-center gap-2 text-[15px] font-bold tabular-nums text-navy hover:underline">
                <Phone size={16} strokeWidth={2.3} className="shrink-0" aria-hidden="true" />
                <span className="sr-only">Phone: </span>
                {settings.phone}
              </a>
            </p>
          </div>

          {(delivering.length > 0 || (team && unconnected.length + silent.length > 0)) && (
            <section aria-labelledby="listings-sources" className="mt-6 border border-line p-6">
              <h2 id="listings-sources" className="text-[12.5px] font-black uppercase tracking-[0.06em] text-muted">
                Where these come from
              </h2>
              {delivering.length > 0 && (
                <>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-body">
                    Besides what the team lists, {copy.many} are drawn from these public sources. Each one opens on the source’s own site
                    {kind === 'vacancies' ? ', where you apply' : ', where you book'}.
                  </p>
                  <ul className="mt-3 divide-y divide-line border-y border-line">
                    {delivering.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3">
                        <a href={s.home} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 min-w-0 items-center text-[15px] font-bold text-navy underline-offset-[3px] hover:underline">
                          {s.name}
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                        <span className="shrink-0 text-[13.5px] tabular-nums text-muted">
                          {s.count} <span className="sr-only">{s.count === 1 ? copy.one : copy.many}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {delivering
                    .filter((s) => s.credit)
                    .map((s) => (
                      <p key={s.id} className="mt-3 text-[13px] leading-snug text-muted">
                        <a href={s.home} target="_blank" rel="noopener noreferrer" className="underline underline-offset-[3px] hover:text-navy">
                          {s.credit}
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      </p>
                    ))}
                  {outside && (
                    <p className="mt-3 text-[13px] leading-snug text-muted">
                      {outside.origin === 'live'
                        ? `Read from the sources on ${fullDate(outside.at)}.`
                        : `The sources could not be reached just now. This is the copy saved on ${fullDate(outside.at)}.`}
                    </p>
                  )}
                </>
              )}
              {team && silent.length > 0 && (
                <p className="mt-3 text-[13.5px] leading-snug text-body">
                  <span className="font-bold text-ink">Not answering right now:</span> {silent.map((s) => s.name).join(', ')}.
                </p>
              )}
              {team && unconnected.length > 0 && (
                <p className="mt-3 border-l-4 border-navy bg-navy-tint p-3 text-[13.5px] leading-snug text-body">
                  <span className="font-bold text-ink">Not connected yet:</span> {unconnected.map((s) => s.name).join(', ')}.{' '}
                  {unconnected.length === 1 ? 'It needs' : 'Each needs'} an API key set on the server before it can list here. Only the team sees this note.
                </p>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}
