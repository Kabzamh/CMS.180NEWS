import { Building2, CalendarDays, MapPin, Send, Ticket } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { ListingKind, NewsItem } from '../lib/feed/types'
import { clock, timeUntil } from '../lib/format'
import { LISTING_COPY, dateLabel, dayAhead, isCurrent, isOutside, linkParts, listingLine, sortListings } from '../lib/listings'
import { useNews } from '../lib/news/store'
import { SectionHeading } from './SectionHeading'

/** Text with any email address, web link or phone number in it made into a link. */
export function Linked({ text }: { text: string }) {
  return (
    <>
      {linkParts(text).map((part, i) =>
        part.href ? (
          <a
            key={i}
            href={part.href}
            {...(part.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            className="relative z-10 break-words font-bold text-navy underline underline-offset-[3px] hover:text-brand"
          >
            {part.text}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  )
}

/** The facts of a vacancy or gig, shown at the top of its page. */
export function ListingPanel({ item }: { item: NewsItem }) {
  const { now } = useNews()
  const listing = item.listing
  if (!listing) return null
  const kind: ListingKind = item.section === 'gigs' ? 'gigs' : 'vacancies'
  const copy = LISTING_COPY[kind]
  const current = isCurrent(item, now)
  const { who, where, when, how, until, allDay } = listing
  const outside = isOutside(item)

  const cells: Array<{ icon: LucideIcon; label: string; value: ReactNode; wide?: boolean }> = []
  if (who) cells.push({ icon: Building2, label: copy.who, value: who })
  if (where) cells.push({ icon: MapPin, label: 'Where', value: where })
  if (kind === 'gigs' && when) {
    cells.push({
      icon: CalendarDays,
      label: 'When',
      value: (
        <>
          <time dateTime={new Date(when).toISOString()}>
            {dateLabel(when, now)}
            {allDay ? '' : `, ${clock(when)}`}
          </time>
          {until && <> to {dateLabel(until, now)}</>}
          {allDay && outside && <span className="block text-[14px] font-semibold text-muted">Show times are on the source’s site.</span>}
        </>
      ),
    })
  }
  if (kind === 'vacancies' && !when && outside) {
    // A jobs source gives the day a post went up; the closing date is with the post itself.
    if (item.published) cells.push({ icon: CalendarDays, label: 'Posted', value: <time dateTime={new Date(item.published).toISOString()}>{dateLabel(item.published, now)}</time> })
  } else if (kind === 'vacancies') {
    cells.push({
      icon: CalendarDays,
      label: 'Closes',
      value: when ? (
        <>
          <time dateTime={new Date(when).toISOString()}>{dateLabel(when, now)}</time>
          {when > now && <span className="font-semibold text-muted"> · {timeUntil(when, now)}</span>}
        </>
      ) : (
        'Open until filled'
      ),
    })
  }
  if (how) cells.push({ icon: kind === 'gigs' ? Ticket : Send, label: copy.how, value: <Linked text={how} />, wide: kind === 'vacancies' })
  // An odd one out takes the full row, so the grid never ends on an empty cell.
  const narrow = cells.filter((cell) => !cell.wide)
  if (narrow.length % 2 === 1) narrow[narrow.length - 1].wide = true

  return (
    <section aria-label={`${copy.one} details`} className="mt-6">
      {!current && (
        <p role="status" className="mb-3 border-l-4 border-warn bg-[#fdf1d4] px-4 py-3 text-[15px] font-bold leading-snug text-[#6b4a00]">
          {copy.over}
        </p>
      )}
      <dl className="grid gap-px border border-line bg-line sm:grid-cols-2">
        {cells.map(({ icon: Icon, label, value, wide }) => (
          <div key={label} className={`flex gap-3 bg-paper p-4 ${wide ? 'sm:col-span-2' : ''}`}>
            <Icon size={19} strokeWidth={2.2} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[12px] font-black uppercase tracking-[0.06em] text-muted">{label}</dt>
              <dd className="mt-0.5 text-[17px] font-bold leading-snug text-ink">{value}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** A listing in a short list: its title, with who, where and when underneath. */
export function ListingHeadline({ item }: { item: NewsItem }) {
  const { now } = useNews()
  return (
    <div className="group relative">
      <h3 className="text-[17px] font-extrabold leading-[1.25]">
        <Link to={`/story/${item.id}`} className="decoration-brand decoration-2 underline-offset-[3px] after:absolute after:inset-0 after:content-[''] group-hover:underline">
          {item.title}
        </Link>
      </h3>
      <p className="mt-1 text-[13.5px] leading-5 text-muted">{listingLine(item, now)}</p>
    </div>
  )
}

function BandColumn({ kind, title, items }: { kind: ListingKind; title: string; items: NewsItem[] }) {
  return (
    <section aria-labelledby={`home-${kind}`}>
      <SectionHeading id={`home-${kind}`} title={title} to={`/section/${kind}`} moreLabel="See all" />
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.id} className="py-3.5 first:pt-0">
            <ListingHeadline item={item} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Front page: the next few vacancies and gigs, side by side. Left out while nothing is listed. */
export function ListingsBand({ className = '' }: { className?: string }) {
  const { bySection, now } = useNews()
  const vacancies = sortListings(bySection.vacancies.filter((item) => isCurrent(item, now)), now).slice(0, 4)
  const gigs = sortListings(bySection.gigs.filter((item) => isCurrent(item, now)), now).slice(0, 4)
  if (!vacancies.length && !gigs.length) return null
  return (
    <div className={`${className} grid gap-x-10 gap-y-12 ${vacancies.length && gigs.length ? 'md:grid-cols-2' : ''}`}>
      {vacancies.length > 0 && <BandColumn kind="vacancies" title="Vacancies" items={vacancies} />}
      {gigs.length > 0 && <BandColumn kind="gigs" title="Gig guide" items={gigs} />}
    </div>
  )
}
