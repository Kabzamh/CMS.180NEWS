import type { FeedDef, ListingKind, ListingSource, Publisher, SectionDef, SectionId } from './types'

export const SECTIONS: SectionDef[] = [
  { id: 'elections', label: 'Elections' },
  { id: 'south-africa', label: 'South Africa' },
  { id: 'politics', label: 'Politics' },
  { id: 'business', label: 'Business' },
  { id: 'sport', label: 'Sport' },
  { id: 'world', label: 'World' },
  { id: 'africa', label: 'Africa' },
  { id: 'tech', label: 'Tech' },
  { id: 'life', label: 'Life' },
  { id: 'opinion', label: 'Opinions' },
  // Listings, not news: posted by the team or drawn from the sources in LISTING_SOURCES.
  { id: 'vacancies', label: 'Vacancies' },
  { id: 'gigs', label: 'Gig guide' },
]

export const isListingSection = (id: unknown): id is ListingKind => id === 'vacancies' || id === 'gigs'

export const SECTION_BY_ID: Record<SectionId, SectionDef> = Object.fromEntries(
  SECTIONS.map((s) => [s.id, s]),
) as Record<SectionId, SectionDef>

export const PUBLISHERS: Record<string, Publisher> = {
  iol: { id: 'iol', name: 'IOL', home: 'https://iol.co.za' },
  dm: { id: 'dm', name: 'Daily Maverick', home: 'https://www.dailymaverick.co.za' },
  citizen: { id: 'citizen', name: 'The Citizen', home: 'https://www.citizen.co.za' },
  sabc: { id: 'sabc', name: 'SABC News', home: 'https://www.sabcnews.com' },
  sanews: { id: 'sanews', name: 'SAnews', home: 'https://www.sanews.gov.za' },
  groundup: { id: 'groundup', name: 'GroundUp', home: 'https://groundup.org.za' },
  moneyweb: { id: 'moneyweb', name: 'Moneyweb', home: 'https://www.moneyweb.co.za' },
  sarugby: { id: 'sarugby', name: 'SA Rugby magazine', home: 'https://www.sarugbymag.co.za' },
  bbc: { id: 'bbc', name: 'BBC News', home: 'https://www.bbc.co.uk/news' },
  aljazeera: { id: 'aljazeera', name: 'Al Jazeera', home: 'https://www.aljazeera.com' },
  africanews: { id: 'africanews', name: 'Africanews', home: 'https://www.africanews.com' },
  techcentral: { id: 'techcentral', name: 'TechCentral', home: 'https://techcentral.co.za' },
  itweb: { id: 'itweb', name: 'ITWeb', home: 'https://www.itweb.co.za' },
}

/**
 * Daily Maverick stamps item dates with South African local time but labels
 * them GMT, which would put every story two hours in the future.
 */
const DM_DATE_FIX = -2 * 60 * 60 * 1000
const dm = { sourceId: 'dm', dateFixMs: DM_DATE_FIX } as const
/** IOL rate-limits aggressively, so its feeds are re-read less often. */
const iol = { sourceId: 'iol', ttlSeconds: 300 } as const
/** SABC's image host blocks embedding from other sites. */
const sabc = { sourceId: 'sabc', noImages: true } as const

export const FEEDS: FeedDef[] = [
  // Elections
  { id: 'citizen-elections', sourceId: 'citizen', section: 'elections', url: 'https://www.citizen.co.za/news/south-africa/elections/feed/' },
  { id: 'sabc-elections', ...sabc, section: 'elections', url: 'https://www.sabcnews.com/sabcnews/tag/elections/feed/' },
  // South Africa
  { id: 'iol-sa', ...iol, section: 'south-africa', url: 'https://iol.co.za/rss/iol/news/south-africa/' },
  { id: 'dm-main', ...dm, section: 'south-africa', url: 'https://www.dailymaverick.co.za/dmrss/' },
  { id: 'citizen-sa', sourceId: 'citizen', section: 'south-africa', url: 'https://www.citizen.co.za/news/south-africa/feed/' },
  { id: 'sabc-sa', ...sabc, section: 'south-africa', url: 'https://www.sabcnews.com/sabcnews/category/south-africa/feed/' },
  { id: 'groundup', sourceId: 'groundup', section: 'south-africa', url: 'https://groundup.org.za/sitenews/rss/' },
  // The government news agency. Its one feed carries all of its reports, and they are filed under South Africa.
  { id: 'sanews', sourceId: 'sanews', section: 'south-africa', noAuthors: true, ttlSeconds: 300, url: 'https://www.sanews.gov.za/rss.xml' },
  // Politics
  { id: 'dm-politics', ...dm, section: 'politics', url: 'https://www.dailymaverick.co.za/dmrss/?section=politics' },
  { id: 'citizen-politics', sourceId: 'citizen', section: 'politics', url: 'https://www.citizen.co.za/news/south-africa/politics/feed/' },
  { id: 'sabc-politics', ...sabc, section: 'politics', url: 'https://www.sabcnews.com/sabcnews/category/politics/feed/' },
  // Business
  { id: 'iol-business', ...iol, section: 'business', url: 'https://iol.co.za/rss/iol/business/' },
  { id: 'moneyweb', sourceId: 'moneyweb', section: 'business', url: 'https://www.moneyweb.co.za/feed/' },
  { id: 'dm-business', ...dm, section: 'business', url: 'https://www.dailymaverick.co.za/dmrss/?section=business-maverick' },
  { id: 'citizen-business', sourceId: 'citizen', section: 'business', url: 'https://www.citizen.co.za/business/feed/' },
  // Sport
  { id: 'iol-sport', ...iol, section: 'sport', url: 'https://iol.co.za/rss/iol/sport/' },
  { id: 'citizen-sport', sourceId: 'citizen', section: 'sport', url: 'https://www.citizen.co.za/sport/feed/' },
  { id: 'dm-sport', ...dm, section: 'sport', url: 'https://www.dailymaverick.co.za/dmrss/?section=sport' },
  { id: 'sarugby', sourceId: 'sarugby', section: 'sport', url: 'https://www.sarugbymag.co.za/feed/' },
  // World
  { id: 'bbc-world', sourceId: 'bbc', section: 'world', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { id: 'dm-world', ...dm, section: 'world', url: 'https://www.dailymaverick.co.za/dmrss/?section=world' },
  { id: 'aljazeera', sourceId: 'aljazeera', section: 'world', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
  // Africa
  { id: 'bbc-africa', sourceId: 'bbc', section: 'africa', url: 'https://feeds.bbci.co.uk/news/world/africa/rss.xml' },
  { id: 'africanews', sourceId: 'africanews', section: 'africa', url: 'https://www.africanews.com/feed/rss' },
  // Tech
  { id: 'techcentral', sourceId: 'techcentral', section: 'tech', ttlSeconds: 300, url: 'https://techcentral.co.za/feed/' },
  { id: 'itweb', sourceId: 'itweb', section: 'tech', ttlSeconds: 300, url: 'https://www.itweb.co.za/rss' },
  // Life
  { id: 'iol-lifestyle', ...iol, section: 'life', ttlSeconds: 600, url: 'https://iol.co.za/rss/iol/lifestyle/' },
  { id: 'iol-entertainment', ...iol, section: 'life', ttlSeconds: 600, url: 'https://iol.co.za/rss/iol/entertainment/' },
  { id: 'dm-life', ...dm, section: 'life', ttlSeconds: 600, url: 'https://www.dailymaverick.co.za/dmrss/?section=maverick-life' },
  { id: 'citizen-lifestyle', sourceId: 'citizen', section: 'life', ttlSeconds: 600, url: 'https://www.citizen.co.za/lifestyle/feed/' },
  // Opinions
  { id: 'dm-opinion', ...dm, section: 'opinion', ttlSeconds: 900, url: 'https://www.dailymaverick.co.za/dmrss/?section=opinionistas' },
  { id: 'citizen-opinion', sourceId: 'citizen', section: 'opinion', ttlSeconds: 900, url: 'https://www.citizen.co.za/news/opinion/feed/' },
  { id: 'iol-opinion', ...iol, section: 'opinion', ttlSeconds: 900, url: 'https://iol.co.za/rss/iol/opinion/' },
]

export const DEFAULT_TTL_SECONDS = 150

export function feedTtlSeconds(feed: FeedDef): number {
  return feed.ttlSeconds ?? DEFAULT_TTL_SECONDS
}

export const FEED_BY_ID: Record<string, FeedDef> = Object.fromEntries(FEEDS.map((f) => [f.id, f]))

export function feedsForSection(section: SectionId): FeedDef[] {
  return FEEDS.filter((f) => f.section === section)
}

/** Source id carried by articles written in the app itself. */
export const OWN_SOURCE = '180news'

/**
 * Public job and event sources behind Vacancies and the Gig guide. They are read
 * server-side by /api/listings. Those marked needsKey stay off until their key
 * is set on the server (see src/server/listingFetch.ts).
 */
export const LISTING_SOURCES: ListingSource[] = [
  {
    id: 'govposts',
    kind: 'vacancies',
    name: 'GovPosts',
    home: 'https://govposts.co.za/',
    // GovPosts asks for this line to be shown with its data, linked to its site.
    credit: 'Data: govposts.co.za, from DPSA Public Service Vacancy Circulars',
  },
  { id: 'dpsa', kind: 'vacancies', name: 'DPSA vacancy circular', home: 'https://www.dpsa.gov.za/newsroom/psvc/' },
  { id: 'smartrecruiters', kind: 'vacancies', name: 'SmartRecruiters', home: 'https://jobs.smartrecruiters.com/' },
  { id: 'greenhouse', kind: 'vacancies', name: 'Greenhouse', home: 'https://www.greenhouse.com/' },
  { id: 'jobicy', kind: 'vacancies', name: 'Jobicy', home: 'https://jobicy.com/' },
  { id: 'adzuna', kind: 'vacancies', name: 'Adzuna South Africa', home: 'https://www.adzuna.co.za/', needsKey: true },
  { id: 'artscape', kind: 'gigs', name: 'Artscape Theatre Centre', home: 'https://www.artscape.co.za/' },
  { id: 'statetheatre', kind: 'gigs', name: 'South African State Theatre', home: 'https://www.statetheatre.co.za/' },
  { id: 'stellenbosch', kind: 'gigs', name: 'Visit Stellenbosch', home: 'https://www.visitstellenbosch.org/' },
  { id: 'ticketmaster', kind: 'gigs', name: 'Ticketmaster South Africa', home: 'https://www.ticketmaster.co.za/', needsKey: true },
  { id: 'quicket', kind: 'gigs', name: 'Quicket', home: 'https://www.quicket.co.za/', needsKey: true },
]

export const LISTING_SOURCE_BY_ID: Record<string, ListingSource> = Object.fromEntries(LISTING_SOURCES.map((s) => [s.id, s]))

export function publisherName(sourceId: string): string {
  if (sourceId === OWN_SOURCE) return '180news'
  return PUBLISHERS[sourceId]?.name ?? LISTING_SOURCE_BY_ID[sourceId]?.name ?? 'Source'
}
