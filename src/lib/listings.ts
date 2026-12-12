import { adLink, isEmail, telHref } from './control'
import type { ListingKind, NewsItem } from './feed/types'
import { clock, dayKey } from './format'

/**
 * Vacancies and the Gig guide.
 *
 * Listings are posted by the team through their own short form, and stored and
 * published exactly like articles with a few details on top: who (employer or
 * venue), where, when (closing date or start time) and how (how to apply, or
 * what it costs to get in). Alongside them sit listings drawn from public job
 * and event sources, which link out to the source for the detail.
 */

const TZ = 'Africa/Johannesburg'
const dayFmt = new Intl.DateTimeFormat('en-ZA', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })
const dayYearFmt = new Intl.DateTimeFormat('en-ZA', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const briefFmt = new Intl.DateTimeFormat('en-ZA', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })

/** A gig stays in the guide until this long after it starts. */
const GIG_RUN_MS = 4 * 60 * 60 * 1000
/** A vacancy with no closing date comes off after this long. */
export const OPEN_ENDED_DAYS = 60
const DAY_MS = 24 * 60 * 60 * 1000

export interface ListingCopy {
  one: string
  many: string
  intro: string
  none: string
  noneBody: string
  add: string
  title: string
  titleHint: string
  who: string
  whoHint: string
  where: string
  when: string
  how: string
  howHint: string
  about: string
  aboutHint: string
  over: string
  askTitle: string
  askBody: string
  mailSubject: string
  mailBody: string
}

export const LISTING_COPY: Record<ListingKind, ListingCopy> = {
  vacancies: {
    one: 'vacancy',
    many: 'vacancies',
    intro: 'Jobs listed by the 180news team and vacancies drawn from public job sources, each marked with where it comes from. A vacancy comes off this page when it closes.',
    none: 'No vacancies are listed right now',
    noneBody: 'New vacancies appear here as soon as they are listed.',
    add: 'Add a vacancy',
    title: 'Job title',
    titleHint: 'For example: Junior reporter, Code 10 driver, Bookkeeper.',
    who: 'Employer',
    whoHint: 'The business or organisation that is hiring.',
    where: 'Town or area',
    when: 'Closing date',
    how: 'How to apply',
    howHint: 'An email address, a web link or a phone number, with anything applicants must send.',
    about: 'About the job',
    aboutHint: 'Duties, requirements, hours and pay, if they can be shared.',
    over: 'This vacancy has closed.',
    askTitle: 'Hiring?',
    askBody: 'Email the job title, employer, town, closing date and how to apply to the newsroom.',
    mailSubject: 'Vacancy for 180news',
    mailBody: 'Job title:\nEmployer:\nTown or area:\nClosing date:\nAbout the job:\nHow to apply:\n',
  },
  gigs: {
    one: 'gig',
    many: 'gigs',
    intro: 'Live music, shows and events listed by the 180news team and drawn from venue and event listings, soonest first. A gig comes off the guide once it is over.',
    none: 'No gigs are listed right now',
    noneBody: 'New gigs appear here as soon as they are listed.',
    add: 'Add a gig',
    title: 'Gig or event',
    titleHint: 'The act or the name of the event.',
    who: 'Venue',
    whoHint: 'Where it is happening.',
    where: 'Town or area',
    when: 'Date and start time',
    how: 'Entry',
    howHint: 'For example: Free, R80 at the door, or where to book. Leave empty if you do not know.',
    about: 'About the gig',
    aboutHint: 'Who is playing, the kind of music or show, and anything people should know before they come.',
    over: 'This gig is over.',
    askTitle: 'Putting on a show?',
    askBody: 'Email the name of the gig, the venue, town, date, start time and entry to the newsroom.',
    mailSubject: 'Gig for the 180news Gig guide',
    mailBody: 'Gig or event:\nVenue:\nTown or area:\nDate and start time:\nEntry:\nAbout the gig:\n',
  },
}

/** A listing drawn from a public job or event source, not written by the team. */
export const isOutside = (item: NewsItem): boolean => item.feedId !== 'own'

/** Whether a listing still belongs in front of readers. */
export function isCurrent(item: NewsItem, now: number): boolean {
  const { when, until, allDay } = item.listing ?? {}
  if (item.section === 'gigs') return !!when && (until ?? when + (allDay ? DAY_MS : GIG_RUN_MS)) > now
  if (when) return when > now
  // A vacancy from a jobs source is open for as long as the source lists it.
  return isOutside(item) || (item.published ?? now) + OPEN_ENDED_DAYS * DAY_MS > now
}

/** A show that started on an earlier day and is still running. */
export function isRunning(item: NewsItem, now: number): boolean {
  const { when, until } = item.listing ?? {}
  return !!when && !!until && when <= now && until > now
}

/** Where a gig sits in the guide: at its start, or under today while a run of several days is on. */
export function gigAt(item: NewsItem, now: number): number {
  return isRunning(item, now) ? now : (item.listing?.when ?? 0)
}

/**
 * Gigs by start time. Vacancies by closing date; those without one follow,
 * the team's own first and remote work last, newest first within each.
 */
export function sortListings(items: NewsItem[], now: number): NewsItem[] {
  const at = (item: NewsItem) => (item.section === 'gigs' ? gigAt(item, now) : (item.listing?.when ?? Infinity))
  const rank = (item: NewsItem) => (!isOutside(item) ? 0 : item.listing?.where === 'Remote' ? 2 : 1)
  return [...items].sort((a, b) => at(a) - at(b) || rank(a) - rank(b) || (b.published ?? 0) - (a.published ?? 0))
}

/** "Friday, 21 November", with the year when it is not this one. */
export function dateLabel(ms: number, now: number): string {
  return dayKey(ms).slice(0, 4) === dayKey(now).slice(0, 4) ? dayFmt.format(ms) : dayYearFmt.format(ms)
}

/** "Today", "Tomorrow" or the date. */
export function dayAhead(ms: number, now: number): string {
  const key = dayKey(ms)
  if (key === dayKey(now)) return 'Today'
  if (key === dayKey(now + DAY_MS)) return 'Tomorrow'
  return dateLabel(ms, now)
}

/** "Fri, 21 Nov" */
export function briefDate(ms: number): string {
  return briefFmt.format(ms)
}

/** One line under a listing's title in a compact list. */
export function listingLine(item: NewsItem, now: number): string {
  const { who, where, when, until, allDay } = item.listing ?? { who: '', where: '' }
  const place = [who, where].filter(Boolean).join(', ')
  if (item.section === 'gigs') {
    const time = !when
      ? ''
      : isRunning(item, now) && until
        ? `On now, until ${briefDate(until)}`
        : `${dayKey(when) === dayKey(now) ? 'Today' : briefDate(when)}${allDay ? '' : `, ${clock(when)}`}`
    return [time, place].filter(Boolean).join(' · ')
  }
  return [place, when ? `Closes ${briefDate(when)}` : ''].filter(Boolean).join(' · ')
}

const LINKABLE = /([^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,})|((?:https?:\/\/|www\.)[^\s<>()]+)|(\+?\d[\d ()-]{7,}\d)/gi

/** Split a line such as "Email your CV to jobs@example.co.za" into text and the addresses that can be links. */
export function linkParts(value: string): Array<{ text: string; href?: string }> {
  const out: Array<{ text: string; href?: string }> = []
  let last = 0
  for (const match of value.matchAll(LINKABLE)) {
    const start = match.index ?? 0
    // Punctuation that ends the sentence is not part of the address.
    const token = match[0].replace(/[.,;:!?]+$/, '')
    let href: string | undefined
    if (match[1]) href = isEmail(token) ? `mailto:${token}` : undefined
    else if (match[2]) href = adLink(token) || undefined
    else if (token.replace(/\D/g, '').length >= 9) href = telHref(token)
    if (!href) continue
    if (start > last) out.push({ text: value.slice(last, start) })
    out.push({ text: token, href })
    last = start + token.length
  }
  if (last < value.length) out.push({ text: value.slice(last) })
  return out
}
