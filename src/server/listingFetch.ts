import { decodeEntities, hashId, htmlToText, safeUrl } from '../lib/feed/parse'
import { LISTING_SOURCES } from '../lib/feed/sources'
import type { Listing, ListingKind, ListingSourceState, ListingsResponse, NewsItem } from '../lib/feed/types'

/**
 * Reads the public job and event sources behind Vacancies and the Gig guide and
 * turns what they return into the same listing shape the team's own listings use.
 * Shared by the /api/listings endpoint and the snapshot script.
 *
 * Open sources (no key):
 *   govposts        GovPosts: single posts from the DPSA circular. Its RSS feeds need no key. With
 *                   GOVPOSTS_API_KEY set (free, https://govposts.co.za/developers) its JSON API is
 *                   asked first, and the feeds only when the API does not answer.
 *   dpsa            the latest Public Service Vacancy Circular, one entry per department and province
 *   smartrecruiters SmartRecruiters Posting API, postings in South Africa for the employers below
 *   greenhouse      Greenhouse Job Board API, South African posts on the boards below
 *   jobicy          Jobicy remote jobs open to applicants anywhere
 *   artscape, statetheatre, stellenbosch
 *                   The Events Calendar REST API on each site
 *
 * Sources that need a key, set as environment variables on the server. Without
 * the key a source is reported as off and nothing is requested from it:
 *   adzuna          ADZUNA_APP_ID and ADZUNA_APP_KEY   https://developer.adzuna.com
 *   ticketmaster    TICKETMASTER_API_KEY               https://developer.ticketmaster.com
 *   quicket         QUICKET_API_KEY                    https://developer.quicket.co.za
 */

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 180news/1.0 (+https://180news.co.za)'

/** Employers on SmartRecruiters with posts in South Africa. */
const SMARTRECRUITERS = ['SGS', 'AccorHotel', 'AbbVie', 'Experian', 'Wise']
/** Greenhouse boards with posts in South Africa. */
const GREENHOUSE: Array<{ board: string; name: string }> = [
  { board: 'luno', name: 'Luno' },
  { board: 'entersekt', name: 'Entersekt' },
  { board: 'offerzen', name: 'OfferZen' },
  { board: '2u', name: '2U' },
]
const SA_TOWNS = ['Cape Town', 'Johannesburg', 'Durban', 'Pretoria', 'Stellenbosch', 'Sandton', 'Midrand', 'Centurion', 'Gqeberha', 'Bloemfontein']
const PROVINCES: Record<string, string> = {
  'eastern cape': 'Eastern Cape',
  'free state': 'Free State',
  gauteng: 'Gauteng',
  'kwazulu natal': 'KwaZulu-Natal',
  'kwazulu-natal': 'KwaZulu-Natal',
  limpopo: 'Limpopo',
  mpumalanga: 'Mpumalanga',
  'northern cape': 'Northern Cape',
  'north west': 'North West',
  'western cape': 'Western Cape',
}

type Json = Record<string, unknown>

const env = (name: string): string => (process.env[name] ?? '').trim()
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string => (typeof v === 'string' ? htmlToText(v) : typeof v === 'number' ? String(v) : '')

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return `${cut.slice(0, space > max * 0.6 ? space : max).replace(/[\s,;:.–—-]+$/, '')}…`
}

function time(v: unknown): number | null {
  const ms = typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(ms) && ms > 0 ? ms : null
}

/** "2026-12-11 19:30:00" as South African time. */
function sast(local: unknown): number | null {
  if (typeof local !== 'string') return null
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?/.exec(local.trim())
  return m ? time(`${m[1]}T${m[2]}${m[3] ?? ':00'}+02:00`) : null
}

const sastDay = (ms: number) => new Date(ms + 2 * 3600_000).toISOString().slice(0, 10)
const sastHour = (ms: number) => new Date(ms + 2 * 3600_000).getUTCHours()

async function request(url: string, timeoutMs: number, accept: string): Promise<Response> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res
}

async function getJson(url: string, timeoutMs = 8000): Promise<unknown> {
  const res = await request(url, timeoutMs, 'application/json')
  if (!(res.headers.get('content-type') ?? '').includes('json')) throw new Error('Unexpected response')
  return res.json()
}

interface Draft {
  title: string
  link: unknown
  summary?: string
  image?: unknown
  published?: number | null
  listing: Listing
}

function make(sourceId: string, kind: ListingKind, draft: Draft): NewsItem | null {
  const title = clip(draft.title.trim(), 160)
  const link = safeUrl(typeof draft.link === 'string' ? draft.link : undefined)
  if (!title || !link) return null
  const image = safeUrl(typeof draft.image === 'string' ? draft.image : undefined)
  const published = draft.published && draft.published > 0 ? Math.min(draft.published, Date.now()) : null
  const { who, where, when, how, until, allDay } = draft.listing
  return {
    id: hashId(`${sourceId}|${link}|${when ?? ''}`),
    title,
    link,
    summary: clip((draft.summary ?? '').trim(), 280),
    ...(image ? { image } : {}),
    published,
    feedId: `list-${sourceId}`,
    sourceId,
    section: kind,
    listing: {
      who: clip(who.trim(), 90),
      where: clip(where.trim(), 60),
      ...(when ? { when } : {}),
      ...(how ? { how: clip(how.trim(), 120) } : {}),
      ...(until && when && until > when ? { until } : {}),
      ...(allDay ? { allDay: true } : {}),
    },
  }
}

/** A post that has sat on an employer's board for longer than this is a standing call for CVs, not a vacancy. */
const MAX_POST_AGE_MS = 120 * 24 * 60 * 60 * 1000

const keep = (items: Array<NewsItem | null>, limit: number, maxAgeMs = Infinity): NewsItem[] => {
  const seen = new Set<string>()
  const out: NewsItem[] = []
  const oldest = Date.now() - maxAgeMs
  for (const item of items) {
    if (!item || seen.has(item.id) || (item.published ?? Infinity) < oldest) continue
    seen.add(item.id)
    out.push(item)
  }
  return out.slice(0, limit)
}

/** Run several requests for one source; it only fails when every one of them does. */
async function gather<T>(jobs: Array<Promise<T[]>>): Promise<T[]> {
  const settled = await Promise.allSettled(jobs)
  const good = settled.filter((r): r is PromiseFulfilledResult<T[]> => r.status === 'fulfilled')
  if (!good.length) throw (settled[0] as PromiseRejectedResult | undefined)?.reason ?? new Error('Request failed')
  return good.flatMap((r) => r.value)
}

/* ---------------------------------------------------------------- vacancies */

/** Department of Public Service and Administration: the weekly circular of public service posts. */
async function dpsa(): Promise<NewsItem[]> {
  const base = 'https://www.dpsa.gov.za'
  const index = await (await request(`${base}/newsroom/psvc/`, 4500, 'text/html')).text()
  let latest: { path: string; number: number; year: number } | null = null
  for (const m of index.matchAll(/href=["'](\/newsroom\/psvc\/circular-(\d+)-of-(\d{4})\/?)["']/g)) {
    const found = { path: m[1], number: Number(m[2]), year: Number(m[3]) }
    // The page lists the newest circular first; never step back to an older one further down.
    if (!latest || found.year > latest.year) latest = found
  }
  if (!latest) throw new Error('No circular found')

  const page = await (await request(base + latest.path, 4500, 'text/html')).text()
  const circular = `Public Service Vacancy Circular ${latest.number} of ${latest.year}`
  const posted = /Posting Date:\s*(?:<[^>]+>\s*)*(\d{1,2} [A-Za-z]+ \d{4})/.exec(page)?.[1]
  const published = posted ? time(`${posted} 08:00 GMT+0200`) : null
  const summary = `Posts advertised in ${circular}${posted ? `, posted on ${posted}` : ''}. The closing date and how to apply are given with each post in the document.`

  const items: Array<NewsItem | null> = []
  for (const m of page.matchAll(/<a[^>]+href=["'](https?:\/\/www\.dpsa\.gov\.za\/dpsa2g\/documents\/vacancies\/\d{4}\/\d+\/[a-z]+\.(?:pdf|docx?))["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const name = htmlToText(m[2])
    if (!name) continue
    const province = PROVINCES[name.toLowerCase()]
    const body = name.charAt(0).toUpperCase() + name.slice(1)
    items.push(
      make('dpsa', 'vacancies', {
        title: province ? `Public service posts: ${province} provincial administration` : `Public service posts: ${body}`,
        link: m[1],
        summary,
        published,
        listing: { who: province ? `${province} provincial administration` : body, where: province ?? 'National' },
      }),
    )
  }
  if (!items.length) throw new Error('Circular has no departments')
  return keep(items, 60)
}

/* GovPosts: every post in the DPSA circular on its own, with its closing date. */

const GOVPOSTS = 'https://govposts.co.za'
/** The provinces GovPosts files posts under. Each is asked separately so that no one province fills the list. */
const GOVPOSTS_PROVINCES: Record<string, string> = {
  national: 'National',
  gauteng: 'Gauteng',
  'kwazulu-natal': 'KwaZulu-Natal',
  'western-cape': 'Western Cape',
  'eastern-cape': 'Eastern Cape',
  limpopo: 'Limpopo',
  mpumalanga: 'Mpumalanga',
  'free-state': 'Free State',
  'north-west': 'North West',
  'northern-cape': 'Northern Cape',
}
const GOVPOSTS_PER_PROVINCE = 6
const GOVPOSTS_PER_DEPARTMENT = 2
const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const SMALL_WORDS = new Set(['of', 'and', 'the', 'for', 'in', 'on', 'to'])

/** "PROVINCIAL ADMINISTRATION: GAUTENG PROVINCIAL TREASURY" -> "Gauteng Provincial Treasury". Names already in mixed case are left alone. */
function departmentName(raw: string): string {
  const name = raw.replace(/^PROVINCIAL ADM\w*:\s*/i, '').trim()
  if (name !== name.toUpperCase()) return name
  return name
    .toLowerCase()
    .replace(/[a-z][a-z']*/g, (word, at: number) => (at > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .replace(/\bKwazulu\b/g, 'KwaZulu')
}

interface GovPost {
  title: string
  link: unknown
  department: string
  centre: string
  salary: string
  /** When the post closes, in epoch milliseconds. */
  closes: number | null
  published: number | null
}

/** A few posts from one province, spread over its departments, as vacancies. */
function govPostsFrom(posts: GovPost[], province: string): Array<NewsItem | null> {
  const perDepartment = new Map<string, number>()
  const chosen: GovPost[] = []
  for (const post of posts) {
    if (chosen.length >= GOVPOSTS_PER_PROVINCE) break
    // Open posts only: one without a closing date, or already closed, is left out.
    if (!post.title || !post.closes || post.closes < Date.now()) continue
    const taken = perDepartment.get(post.department) ?? 0
    if (taken >= GOVPOSTS_PER_DEPARTMENT) continue
    perDepartment.set(post.department, taken + 1)
    chosen.push(post)
  }
  return chosen.map((post) =>
    make('govposts', 'vacancies', {
      title: post.title,
      link: post.link,
      // Some circulars run the reference number into the centre; keep it short so the salary still shows.
      summary: [clip(post.centre, 90), post.salary].filter(Boolean).join(' · '),
      published: post.published,
      listing: { who: post.department || 'Public service', where: province, when: post.closes ?? undefined },
    }),
  )
}

/** The JSON API, with a key. */
async function govPostsApi(key: string, slug: string): Promise<GovPost[]> {
  const res = await fetch(`${GOVPOSTS}/api/v1/jobs?province=${slug}&limit=30`, {
    headers: { 'User-Agent': UA, Accept: 'application/json', Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return arr(obj(await res.json()).data).map((raw) => {
    const job = obj(raw)
    const day = typeof job.closing_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(job.closing_date) ? job.closing_date : ''
    const hour = typeof job.closing_time === 'string' && /^\d{2}:\d{2}$/.test(job.closing_time) ? job.closing_time : '23:59'
    return {
      title: str(job.title),
      link: job.url,
      department: departmentName(str(job.department)),
      centre: str(job.centre),
      salary: str(job.salary),
      closes: day ? time(`${day}T${hour}:00+02:00`) : null,
      published: null,
    }
  })
}

/** The RSS feed, which needs no key. Each description reads "DEPARTMENT · centre, Province · salary · Closes Monday 21 December 2026". */
async function govPostsFeed(slug: string, province: string): Promise<GovPost[]> {
  const xml = await (await request(`${GOVPOSTS}/feeds/province/${slug}.xml`, 8000, 'application/rss+xml, application/xml')).text()
  const tag = (block: string, name: string) => htmlToText(decodeEntities(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(block)?.[1] ?? ''))
  const posts: GovPost[] = []
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const parts = tag(m[1], 'description').split(' · ').map((part) => part.trim())
    const closing = /^Closes\s+(?:[A-Za-z]+\s+)?(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(parts.find((part) => part.startsWith('Closes ')) ?? '')
    const month = closing ? MONTH_NAMES.indexOf(closing[2].toLowerCase()) : -1
    posts.push({
      title: tag(m[1], 'title'),
      // The guid is the job's own page; the link carries tracking tags.
      link: tag(m[1], 'guid') || tag(m[1], 'link').split('?')[0],
      department: departmentName(parts[0] ?? ''),
      centre: (parts[1] ?? '').replace(new RegExp(`,\\s*${province}$`, 'i'), '').replace(/[.,\s]+$/, ''),
      salary: parts.find((part) => /^R\s?\d/.test(part)) ?? '',
      // The feed gives the day only: the post is open until the end of it, South African time.
      closes: closing && month >= 0 ? Date.UTC(Number(closing[3]), month, Number(closing[1]), 21, 59, 59) : null,
      published: time(tag(m[1], 'pubDate')),
    })
  }
  return posts
}

async function govPosts(): Promise<NewsItem[]> {
  const key = env('GOVPOSTS_API_KEY')
  const items = await gather(
    Object.entries(GOVPOSTS_PROVINCES).map(async ([slug, province]) => {
      const posts = await (key ? govPostsApi(key, slug).catch(() => govPostsFeed(slug, province)) : govPostsFeed(slug, province))
      return govPostsFrom(posts, province)
    }),
  )
  return keep(items.sort((a, b) => (a?.listing?.when ?? 0) - (b?.listing?.when ?? 0)), 60)
}

async function smartRecruiters(): Promise<NewsItem[]> {
  const items = await gather(
    SMARTRECRUITERS.map(async (company) => {
      const data = obj(await getJson(`https://api.smartrecruiters.com/v1/companies/${company}/postings?country=za&limit=40`))
      return arr(data.content).map((raw) => {
        const p = obj(raw)
        const location = obj(p.location)
        const id = str(p.id)
        const employer = obj(p.company)
        const facts = [obj(p.typeOfEmployment).label, obj(p.department).label, obj(p.experienceLevel).label].map(str).filter(Boolean)
        return make('smartrecruiters', 'vacancies', {
          title: str(p.name),
          link: id ? `https://jobs.smartrecruiters.com/${encodeURIComponent(str(employer.identifier) || company)}/${encodeURIComponent(id)}` : undefined,
          summary: facts.join(' · '),
          published: time(p.releasedDate),
          listing: {
            who: str(employer.name) === 'AccorHotel' ? 'Accor' : str(employer.name) || company,
            where: location.remote === true ? 'Remote' : str(location.city) || str(location.region) || 'South Africa',
          },
        })
      })
    }),
  )
  return keep(items.sort((a, b) => (b?.published ?? 0) - (a?.published ?? 0)), 70, MAX_POST_AGE_MS)
}

async function greenhouse(): Promise<NewsItem[]> {
  const items = await gather(
    GREENHOUSE.map(async ({ board, name }) => {
      const data = obj(await getJson(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs`))
      return arr(data.jobs).map((raw) => {
        const job = obj(raw)
        const place = str(obj(job.location).name)
        const town = SA_TOWNS.find((t) => place.includes(t))
        if (!town && !/South Africa|Gauteng|Western Cape|KwaZulu/i.test(place)) return null
        return make('greenhouse', 'vacancies', {
          title: str(job.title),
          link: job.absolute_url,
          summary: place && place !== town ? `Based in ${place}.` : '',
          published: time(job.first_published) ?? time(job.updated_at),
          listing: { who: name, where: town ?? 'South Africa' },
        })
      })
    }),
  )
  return keep(items.sort((a, b) => (b?.published ?? 0) - (a?.published ?? 0)), 40, MAX_POST_AGE_MS)
}

/** Remote jobs that take applicants from anywhere, South Africa included. */
async function jobicy(): Promise<NewsItem[]> {
  const data = obj(await getJson('https://jobicy.com/api/jobs?count=30&geo=anywhere'))
  const items = arr(data.jobs).map((raw) => {
    const job = obj(raw)
    if (!/anywhere|worldwide|south africa|\bafrica\b|\bemea\b/i.test(str(job.jobGeo))) return null
    const kind = arr(job.jobType).map(str).filter(Boolean).join(', ')
    return make('jobicy', 'vacancies', {
      title: str(job.jobTitle),
      link: job.url,
      summary: [kind ? `${kind}, remote.` : 'Remote.', str(job.jobExcerpt)].filter(Boolean).join(' '),
      published: time(job.pubDate),
      listing: { who: str(job.companyName), where: 'Remote' },
    })
  })
  return keep(items, 12)
}

async function adzuna(): Promise<NewsItem[]> {
  const query = new URLSearchParams({ app_id: env('ADZUNA_APP_ID'), app_key: env('ADZUNA_APP_KEY'), results_per_page: '50', sort_by: 'date', 'content-type': 'application/json' })
  const data = obj(await getJson(`https://api.adzuna.com/v1/api/jobs/za/search/1?${query}`))
  const items = arr(data.results).map((raw) => {
    const job = obj(raw)
    const location = obj(job.location)
    const area = arr(location.area).map(str).filter(Boolean)
    return make('adzuna', 'vacancies', {
      title: str(job.title),
      link: job.redirect_url,
      summary: str(job.description),
      published: time(job.created),
      listing: { who: str(obj(job.company).display_name), where: area[area.length - 1] ?? (str(location.display_name).split(',')[0] || 'South Africa') },
    })
  })
  return keep(items, 50)
}

/* --------------------------------------------------------------------- gigs */

interface TribeSite {
  id: string
  host: string
  /** Used when an event names no venue or town of its own. */
  venue: string
  town: string
  /** The site's venue records name the hall inside one building, so the town is always the same. */
  fixedTown?: boolean
  /** A tourism calendar lists far more than shows; keep what reads like one. */
  only?: RegExp
}

const SHOWS = /music|concert|live\b|band\b|jazz|choir|carols|orchestra|opera|festival|comedy|\bdj\b|party|entertainment|cinema|film|theatre|dance|ballet|show\b/i
const NOT_SHOWS = /\b(hike|trail|walk|run|workshop|tasting)\b/i

const TRIBE: TribeSite[] = [
  { id: 'artscape', host: 'www.artscape.co.za', venue: 'Artscape Theatre Centre', town: 'Cape Town', fixedTown: true },
  { id: 'statetheatre', host: 'www.statetheatre.co.za', venue: 'South African State Theatre', town: 'Pretoria', fixedTown: true },
  { id: 'stellenbosch', host: 'www.visitstellenbosch.org', venue: '', town: 'Stellenbosch', only: SHOWS },
]

/** A site running The Events Calendar, read through its public REST API. */
async function tribe(site: TribeSite): Promise<NewsItem[]> {
  const data = obj(await getJson(`https://${site.host}/wp-json/tribe/events/v1/events?per_page=50&start_date=now`))
  const items = arr(data.events).map((raw) => {
    const e = obj(raw)
    const title = str(e.title)
    const categories = arr(e.categories).map((c) => str(obj(c).name)).filter(Boolean)
    if (site.only && (!site.only.test(`${title} ${categories.join(' ')}`) || NOT_SHOWS.test(title))) return null
    const when = sast(e.start_date)
    if (!when) return null
    const end = sast(e.end_date)
    const venue = obj(e.venue)
    const hall = str(venue.venue)
    // Some venue records carry a road where the town belongs.
    const city = /\d/.test(str(venue.city)) ? '' : str(venue.city)
    // Many sites enter a show with office hours or midnight as its start: that is a date, not a start time.
    const allDay = e.all_day === true || sastHour(when) < 9
    return make(site.id, 'gigs', {
      title,
      link: e.url,
      summary: clip(str(e.excerpt) || str(e.description), 240) || categories.join(' · '),
      image: obj(e.image).url,
      published: time(typeof e.date_utc === 'string' ? `${e.date_utc.replace(' ', 'T')}Z` : undefined),
      listing: {
        who: site.fixedTown ? [site.venue, hall].filter(Boolean).join(', ') : hall || site.venue,
        where: site.fixedTown ? site.town : city || site.town,
        when,
        how: str(e.cost),
        ...(end && sastDay(end) > sastDay(when) ? { until: end } : {}),
        allDay,
      },
    })
  })
  return keep(items, 40)
}

async function ticketmaster(): Promise<NewsItem[]> {
  const query = new URLSearchParams({ apikey: env('TICKETMASTER_API_KEY'), countryCode: 'ZA', size: '100', sort: 'date,asc' })
  const data = obj(await getJson(`https://app.ticketmaster.com/discovery/v2/events.json?${query}`))
  const items = arr(obj(data._embedded).events).map((raw) => {
    const e = obj(raw)
    const start = obj(obj(e.dates).start)
    const noTime = start.noSpecificTime === true || start.timeTBA === true || !start.localTime
    const when = noTime ? sast(`${str(start.localDate)} 00:00`) : (time(start.dateTime) ?? sast(`${str(start.localDate)} ${str(start.localTime)}`))
    if (!when) return null
    const venue = obj(arr(obj(e._embedded).venues)[0])
    const price = obj(arr(e.priceRanges)[0])
    const min = typeof price.min === 'number' ? price.min : null
    const max = typeof price.max === 'number' ? price.max : null
    const rand = (n: number) => `R${Math.round(n)}`
    const kind = obj(arr(e.classifications)[0])
    const picture = arr(e.images)
      .map(obj)
      .filter((i) => typeof i.url === 'string' && typeof i.width === 'number')
      .sort((a, b) => Math.abs((a.width as number) - 800) - Math.abs((b.width as number) - 800))[0]
    return make('ticketmaster', 'gigs', {
      title: str(e.name),
      link: e.url,
      summary: [str(obj(kind.segment).name), str(obj(kind.genre).name)].filter((s) => s && s !== 'Undefined').join(' · '),
      image: picture?.url,
      listing: {
        who: str(venue.name),
        where: str(obj(venue.city).name) || 'South Africa',
        when,
        how: min === null ? '' : max !== null && max > min ? `${rand(min)} – ${rand(max)}` : rand(min),
        allDay: noTime,
      },
    })
  })
  return keep(items, 100)
}

async function quicket(): Promise<NewsItem[]> {
  const query = new URLSearchParams({ api_key: env('QUICKET_API_KEY'), pageSize: '100' })
  const data = obj(await getJson(`https://api.quicket.co.za/api/events?${query}`))
  const local = (v: unknown) => (typeof v === 'string' && /(?:Z|[+-]\d{2}:?\d{2})$/.test(v.trim()) ? time(v) : sast(v))
  const items = arr(data.results).map((raw) => {
    const e = obj(raw)
    const when = local(e.startDate)
    if (!when) return null
    const end = local(e.endDate)
    const venue = obj(e.venue)
    const locality = obj(e.locality)
    const country = str(locality.levelOne)
    if (country && !/south africa/i.test(country)) return null
    const prices = arr(e.tickets)
      .map((t) => obj(t).price)
      .filter((p): p is number => typeof p === 'number')
    const low = prices.length ? Math.min(...prices) : null
    return make('quicket', 'gigs', {
      title: str(e.name),
      link: e.url,
      summary: clip(str(e.description), 240),
      image: e.imageUrl,
      listing: {
        who: str(venue.name),
        where: str(locality.levelThree) || str(venue.addressLine2) || str(locality.levelTwo) || 'South Africa',
        when,
        how: low === null ? '' : low === 0 ? 'Free' : `From R${Math.round(low)}`,
        ...(end && sastDay(end) > sastDay(when) ? { until: end } : {}),
      },
    })
  })
  return keep(items.sort((a, b) => (a?.listing?.when ?? 0) - (b?.listing?.when ?? 0)), 100)
}

/* ------------------------------------------------------------------ running */

interface Reader {
  /** Environment variables that must all be set for the source to be asked. */
  keys?: string[]
  read: () => Promise<NewsItem[]>
}

const READERS: Record<string, Reader> = {
  govposts: { read: govPosts },
  dpsa: { read: dpsa },
  smartrecruiters: { read: smartRecruiters },
  greenhouse: { read: greenhouse },
  jobicy: { read: jobicy },
  adzuna: { keys: ['ADZUNA_APP_ID', 'ADZUNA_APP_KEY'], read: adzuna },
  ticketmaster: { keys: ['TICKETMASTER_API_KEY'], read: ticketmaster },
  quicket: { keys: ['QUICKET_API_KEY'], read: quicket },
  ...Object.fromEntries(TRIBE.map((site) => [site.id, { read: () => tribe(site) }])),
}

function describe(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return 'Timed out'
    return err.message.slice(0, 120)
  }
  return 'Request failed'
}

/* A warm instance keeps each source's last good answer: listings move slowly,
   so a source is asked at most once in FRESH_MS, and its last answer covers
   for it for a while when a later request fails. */
const FRESH_MS = 30 * 60_000
const KEEP_ON_ERROR_MS = 12 * 60 * 60_000
const RETRY_MS = 5 * 60_000
const memory = new Map<string, { at: number; items: NewsItem[] }>()
const failed = new Map<string, { at: number; error: string }>()

async function readSource(id: string): Promise<{ state: ListingSourceState; items: NewsItem[] }> {
  const reader = READERS[id]
  if (!reader) return { state: { ok: false, count: 0, error: 'No reader' }, items: [] }
  if (reader.keys?.some((name) => !env(name))) return { state: { ok: false, count: 0, off: true }, items: [] }

  const kept = memory.get(id)
  if (kept && Date.now() - kept.at < FRESH_MS) return { state: { ok: true, count: kept.items.length }, items: kept.items }
  const lastFailure = failed.get(id)
  let error = lastFailure && Date.now() - lastFailure.at < RETRY_MS ? lastFailure.error : ''
  if (!error) {
    try {
      const items = await reader.read()
      memory.set(id, { at: Date.now(), items })
      failed.delete(id)
      return { state: { ok: true, count: items.length }, items }
    } catch (err) {
      error = describe(err)
      failed.set(id, { at: Date.now(), error })
    }
  }
  if (kept && Date.now() - kept.at < KEEP_ON_ERROR_MS) return { state: { ok: true, count: kept.items.length, error }, items: kept.items }
  return { state: { ok: false, count: 0, error }, items: [] }
}

/** Ask every source at once. One that fails or is switched off never holds back the others. */
export async function readListings(): Promise<ListingsResponse> {
  const out: ListingsResponse = { generatedAt: Date.now(), sources: {}, items: [] }
  const results = await Promise.all(LISTING_SOURCES.map((source) => readSource(source.id)))
  LISTING_SOURCES.forEach((source, i) => {
    out.sources[source.id] = results[i].state
    out.items.push(...results[i].items)
  })
  return out
}
