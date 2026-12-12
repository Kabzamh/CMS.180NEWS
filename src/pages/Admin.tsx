import { ArrowRight, Bookmark, Briefcase, CalendarClock, Info, Music, PenLine, Search, SlidersHorizontal, Tags } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { AdminAccount, SignOutButton } from '../components/AdminGate'
import { AdsControl } from '../components/AdsControl'
import { ReadersPublishing } from '../components/ReadersPublishing'
import { useAuth } from '../lib/auth'
import { tagsInUse, useControl } from '../lib/control'
import { useTitle } from '../lib/extras'
import { PUBLISHERS, SECTIONS } from '../lib/feed/sources'
import { stamp } from '../lib/format'
import { isCurrent } from '../lib/listings'
import { useNews } from '../lib/news/store'
import { useSaved } from '../lib/saved'

interface Tool {
  to: string
  icon: LucideIcon
  title: string
  about: string
  /** What is there right now. */
  state: string
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** One place for running 180news: each tool, what it is for and where it stands. */
export default function Admin() {
  useTitle('Admin')
  const { articles, liveAt, sections, settings } = useControl()
  const { all, bySection, status, now } = useNews()
  const { saved } = useSaved()
  const { user } = useAuth()

  const upcoming = articles.map((a) => a.publishAt ?? 0).filter((t) => t > liveAt)
  const tags = tagsInUse(articles)
  const tagged = articles.filter((a) => a.tags?.length).length
  const newsrooms = Object.keys(PUBLISHERS).length
  const listed = (kind: 'vacancies' | 'gigs', one: string, many: string) => {
    const n = bySection[kind].filter((item) => isCurrent(item, now)).length
    return n === 0 ? `No ${many} listed` : `${plural(n, one, many)} listed now`
  }

  const groups: Array<{ id: string; title: string; columns: string; tools: Tool[] }> = [
    {
      id: 'admin-publishing',
      title: 'Publishing and listings',
      columns: 'lg:grid-cols-4',
      tools: [
        {
          to: '/admin/scheduled',
          icon: CalendarClock,
          title: 'Scheduled posts',
          about: 'See what is waiting to go live and when. Publish early, change the time, or delete.',
          state: upcoming.length === 0 ? 'Nothing scheduled' : `${upcoming.length} scheduled · next ${stamp(Math.min(...upcoming), now)}`,
        },
        {
          to: '/admin/tags',
          icon: Tags,
          title: 'Categories and tags',
          about: 'See every tag in use, rename one everywhere it appears, or take it off all articles.',
          state: tags.length === 0 ? 'No tags yet' : `${plural(tags.length, 'tag', 'tags')} on ${plural(tagged, 'article', 'articles')}`,
        },
        {
          to: '/submit?list=vacancies',
          icon: Briefcase,
          title: 'Add a vacancy',
          about: 'List a job with its employer, town, closing date and how to apply. It comes off the Vacancies page when it closes.',
          state: listed('vacancies', 'vacancy', 'vacancies'),
        },
        {
          to: '/submit?list=gigs',
          icon: Music,
          title: 'Add a gig',
          about: 'List a show with its venue, town, date, time and entry. It comes off the Gig guide once it is over.',
          state: listed('gigs', 'gig', 'gigs'),
        },
      ],
    },
    {
      id: 'admin-site',
      title: 'Site',
      columns: 'lg:grid-cols-4',
      tools: [
        {
          to: '/control',
          icon: SlidersHorizontal,
          title: 'Control panel',
          about: 'Choose the sections and newsrooms shown, set the headline crawl and contact details, back up, and manage every article.',
          state: `${sections.length} of ${SECTIONS.length} sections on · ${newsrooms - settings.hiddenSources.length} of ${newsrooms} newsrooms on`,
        },
        {
          to: '/about',
          icon: Info,
          title: 'About & feed status',
          about: 'See how 180news works and whether each newsroom’s feed is live right now.',
          state:
            status.kind === 'live'
              ? `${status.live} of ${status.total} feeds live`
              : status.kind === 'loading'
                ? 'Checking feeds…'
                : status.kind === 'saved'
                  ? 'Live feeds unreachable — showing saved copies'
                  : 'Feeds unreachable',
        },
        {
          to: '/saved',
          icon: Bookmark,
          title: 'Saved stories',
          about: 'The stories bookmarked on this device, kept even after they leave the live feeds.',
          state: saved.length === 0 ? 'Nothing saved yet' : `${plural(saved.length, 'story', 'stories')} saved`,
        },
        {
          to: '/search',
          icon: Search,
          title: 'Search',
          about: 'Find current headlines and articles by topic, name, place, tag or newsroom.',
          state: all.length === 0 ? 'No headlines loaded yet' : `${plural(all.length, 'headline', 'headlines')} to search`,
        },
      ],
    },
  ]

  // A writer's account covers articles only, so this page is just their account.
  if (user?.role === 'writer') {
    return (
      <div className="wrap max-w-[1040px] pt-7 md:pt-10">
        <header className="relative border-t border-line pt-4 before:absolute before:-top-px before:left-0 before:h-1.5 before:w-24 before:bg-brand before:content-['']">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <h1 className="text-4xl font-black uppercase leading-none tracking-[-0.02em] md:text-5xl">Your account</h1>
            <SignOutButton />
          </div>
          <p className="mt-3 max-w-[66ch] text-[16px] leading-relaxed text-body">
            You are signed in as a writer. You can write, edit and schedule your articles. The admin tools are for editors and the owner.
          </p>
        </header>
        <Link to="/submit" className="mt-6 inline-flex h-12 items-center gap-2 bg-brand px-6 text-[15px] font-extrabold text-white hover:bg-brand-strong">
          <PenLine size={17} strokeWidth={2.4} aria-hidden="true" /> Write an article
        </Link>
        <AdminAccount />
      </div>
    )
  }

  return (
    <div className="wrap pt-7 md:pt-10">
      <header className="relative border-t border-line pt-4 before:absolute before:-top-px before:left-0 before:h-1.5 before:w-24 before:bg-brand before:content-['']">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="text-4xl font-black uppercase leading-none tracking-[-0.02em] md:text-5xl">Admin</h1>
          <SignOutButton />
        </div>
        <p className="mt-3 max-w-[66ch] text-[16px] leading-relaxed text-body">
          Everything for running 180news, in one place. What you change here is stored in this browser, so it applies on this device.
        </p>
      </header>

      {/* The article form is reached from here: it is not offered in the header or on the public pages. */}
      <Link to="/submit" className="mt-6 inline-flex h-12 items-center gap-2 bg-brand px-6 text-[15px] font-extrabold text-white hover:bg-brand-strong">
        <PenLine size={17} strokeWidth={2.4} aria-hidden="true" /> Write an article
      </Link>

      <ReadersPublishing />

      {groups.map((group) => (
        <Fragment key={group.id}>
          <section aria-labelledby={group.id} className="mt-9">
            <h2 id={group.id} className="text-sm font-black uppercase tracking-[0.06em] text-navy">
              {group.title}
            </h2>
            <ul className={`mt-3 grid gap-5 sm:grid-cols-2 ${group.columns}`}>
              {group.tools.map(({ to, icon: Icon, title, about, state }) => (
                <li key={to} className="group relative flex flex-col border border-line bg-paper p-5 transition-colors hover:border-navy">
                  <span className="grid size-11 place-items-center bg-navy-tint text-navy" aria-hidden="true">
                    <Icon size={21} strokeWidth={2.2} />
                  </span>
                  <h3 className="mt-4 text-xl font-extrabold leading-tight tracking-tight">
                    <Link
                      to={to}
                      className="decoration-brand decoration-2 underline-offset-[3px] after:absolute after:inset-0 after:content-[''] group-hover:underline"
                    >
                      {title}
                    </Link>
                  </h3>
                  <p className="mt-1.5 grow text-[15px] leading-relaxed text-body">{about}</p>
                  <p
                    className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3 text-[13.5px] font-bold leading-snug text-navy"
                    aria-live="polite"
                  >
                    <span>{state}</span>
                    <ArrowRight size={17} strokeWidth={2.5} className="shrink-0" aria-hidden="true" />
                  </p>
                </li>
              ))}
            </ul>
          </section>
          {group.id === 'admin-publishing' && <AdsControl />}
        </Fragment>
      ))}
      <AdminAccount />
    </div>
  )
}
