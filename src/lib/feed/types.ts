export type SectionId =
  | 'elections'
  | 'south-africa'
  | 'politics'
  | 'business'
  | 'sport'
  | 'world'
  | 'africa'
  | 'tech'
  | 'life'
  | 'opinion'
  | 'vacancies'
  | 'gigs'

/** The two sections that hold listings instead of news: posted by the team, or drawn from public job and event sources. */
export type ListingKind = 'vacancies' | 'gigs'

/** The details of a vacancy or a gig. */
export interface Listing {
  /** The employer, or the venue. */
  who: string
  /** Town or area. */
  where: string
  /** When a vacancy closes, or when a gig starts, in epoch milliseconds. */
  when?: number
  /** How to apply, or what it costs to get in. */
  how?: string
  /** A show that runs over several days: when it ends, in epoch milliseconds. */
  until?: number
  /** The source gives a date but no start time. */
  allDay?: boolean
}

/** A public jobs or events source that vacancies and gigs are drawn from. */
export interface ListingSource {
  id: string
  kind: ListingKind
  name: string
  home: string
  /** Only answers with an API key, which is set on the server. */
  needsKey?: boolean
  /** A credit line the source asks to have shown with its data. */
  credit?: string
}

/** How one source answered the last time it was asked. */
export interface ListingSourceState {
  ok: boolean
  count: number
  error?: string
  /** Switched off: it needs an API key and none is set. */
  off?: boolean
}

export interface ListingsResponse {
  generatedAt: number
  sources: Record<string, ListingSourceState>
  items: NewsItem[]
}

export interface SectionDef {
  id: SectionId
  label: string
}

export interface Publisher {
  id: string
  name: string
  home: string
}

export interface FeedDef {
  id: string
  url: string
  section: SectionId
  sourceId: string
  /** Correction added to every pubDate, for feeds that label local time as GMT. */
  dateFixMs?: number
  /** The publisher's image host refuses embedding on other sites, so don't try. */
  noImages?: boolean
  /** The feed's author field holds a staff login, not a byline, so leave it out. */
  noAuthors?: boolean
  /** How long a fetched copy is reused before asking the publisher again. */
  ttlSeconds?: number
}

export interface NewsItem {
  id: string
  title: string
  link: string
  summary: string
  image?: string
  author?: string
  category?: string
  /** Publication time in epoch milliseconds, or null when the feed gave none. */
  published: number | null
  feedId: string
  sourceId: string
  section: SectionId
  /** Full text. Only articles written in the app have it; feed stories link out instead. */
  body?: string
  /** Photos, video and audio attached to an article written in the app. */
  media?: MediaRef[]
  /** YouTube and Facebook links added to an article written in the app. */
  links?: string[]
  /** Topic tags on an article written in the app. */
  tags?: string[]
  /** Set on vacancies and gigs. */
  listing?: Listing
}

export type MediaKind = 'photo' | 'video' | 'audio'

/** Pointer to a file kept in this browser's media store. */
export interface MediaRef {
  id: string
  kind: MediaKind
  name: string
  type: string
  size: number
  /** Seconds, for video and audio, when the file says. */
  duration?: number
  caption?: string
}

export type FeedApiEntry = { ok: true; items: NewsItem[]; fetchedAt: number } | { ok: false; error: string }

export interface FeedApiResponse {
  generatedAt: number
  feeds: Record<string, FeedApiEntry>
}

export interface Snapshot {
  generatedAt: number
  feeds: Record<string, NewsItem[]>
}
