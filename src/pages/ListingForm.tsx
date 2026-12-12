import { Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SignOutButton } from '../components/AdminGate'
import { LIMITS, LISTING_LIMITS, useControl } from '../lib/control'
import type { Article } from '../lib/control'
import { useAuth } from '../lib/auth'
import { useTitle } from '../lib/extras'
import { SECTION_BY_ID } from '../lib/feed/sources'
import type { ListingKind } from '../lib/feed/types'
import { LISTING_COPY, OPEN_ENDED_DAYS } from '../lib/listings'

const field = 'w-full border border-ink/35 bg-paper px-3.5 text-base text-ink placeholder:text-muted'
const label = 'block text-[15px] font-extrabold'
const hint = 'mt-1 text-[13px] leading-snug text-muted'
const errorText = 'mt-1.5 text-[13.5px] font-bold text-brand'

type Key = 'title' | 'who' | 'where' | 'date' | 'how' | 'about'
const ORDER: Key[] = ['title', 'who', 'where', 'date', 'how', 'about']
const EMPTY: Record<Key, string> = { title: '', who: '', where: '', date: '', how: '', about: '' }
const TWO_YEARS_MS = 2 * 366 * 24 * 60 * 60 * 1000

const pad = (n: number) => String(n).padStart(2, '0')
/** Epoch milliseconds -> the value a date field (or a date-and-time field) expects, in the device's own time. */
function toInput(ms: number, withTime: boolean): string {
  const d = new Date(ms)
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  return withTime ? `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}` : day
}

/** The short form for a vacancy or a gig. It is saved and published the same way as an article. */
export function ListingForm({ kind, editing }: { kind: ListingKind; editing?: Article }) {
  const copy = LISTING_COPY[kind]
  const sectionLabel = SECTION_BY_ID[kind].label
  const gig = kind === 'gigs'
  useTitle(editing ? `Edit ${copy.one}` : copy.add)
  const navigate = useNavigate()
  const { saveArticle, removeArticle } = useControl()
  const { user } = useAuth()

  const [fields, setFields] = useState<Record<Key, string>>(() =>
    editing
      ? {
          title: editing.title,
          who: editing.listing?.who ?? '',
          where: editing.listing?.where ?? '',
          date: editing.listing?.when ? toInput(editing.listing.when, gig) : '',
          how: editing.listing?.how ?? '',
          about: editing.body,
        }
      : EMPTY,
  )
  const [errors, setErrors] = useState<Partial<Record<Key | 'form', string>>>({})
  const [done, setDone] = useState<{ id: string; title: string } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [minDate] = useState(() => toInput(Date.now(), gig))
  const doneRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (done) doneRef.current?.focus()
  }, [done])

  const set = (key: Key) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFields((prev) => ({ ...prev, [key]: e.target.value }))
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const title = fields.title.trim()
    const who = fields.who.trim()
    const where = fields.where.trim()
    const how = fields.how.trim()
    const about = fields.about.trim()
    const now = Date.now()
    const next: typeof errors = {}

    if (title.length < LISTING_LIMITS.titleMin) next.title = gig ? 'Add the name of the gig or event.' : 'Add the job title.'
    if (!who) next.who = gig ? 'Add the venue.' : 'Add the employer.'
    if (!where) next.where = 'Add the town or area.'

    // A gig starts at a date and time; a vacancy closes at the end of its closing day.
    let when: number | undefined
    if (fields.date) {
      const ms = new Date(gig ? fields.date : `${fields.date}T23:59:59`).getTime()
      const unchanged = !!editing?.listing?.when && toInput(editing.listing.when, gig) === fields.date
      if (Number.isNaN(ms)) next.date = gig ? 'Choose the date and time the gig starts.' : 'Choose the closing date.'
      else if (ms < now && !unchanged) next.date = gig ? 'That time has already passed. Choose when the gig starts.' : 'That date has already passed. Choose a closing date from today on.'
      else if (ms > now + TWO_YEARS_MS) next.date = 'Choose a date within the next two years.'
      else when = unchanged ? editing?.listing?.when : ms
    } else if (gig) {
      next.date = 'Choose the date and time the gig starts.'
    }

    if (!gig && !how) next.how = 'Say how to apply: an email address, a web link or a phone number.'
    if (about.length < LISTING_LIMITS.aboutMin) next.about = `Write at least ${LISTING_LIMITS.aboutMin} characters — you have ${about.length}.`

    setErrors(next)
    const firstBad = ORDER.find((key) => next[key])
    if (firstBad) {
      document.getElementById(`listing-${firstBad}`)?.focus()
      return
    }

    const author = editing?.author ?? (user && !user.legacy ? user.name : '180news')
    const result = saveArticle(
      { title, summary: '', body: about, author, section: kind, listing: { who, where, ...(when ? { when } : {}), ...(how ? { how } : {}) }, headline: false, pinned: false },
      editing?.id,
    )
    if (!result.ok) {
      setErrors({ form: result.error.replace('Check the headline, name and text.', 'Check the details and try again.').replace(/\barticles?\b/g, (word) => (word === 'article' ? 'listing' : 'articles and listings')) })
      return
    }
    if (editing) {
      navigate(`/story/${result.id}`)
      return
    }
    setDone({ id: result.id, title })
    setFields(EMPTY)
  }

  const remove = () => {
    if (!editing) return
    removeArticle(editing.id)
    navigate(`/section/${kind}`)
  }

  const text = (key: 'title' | 'who' | 'where' | 'how', name: string, help: string, max: number, required = true) => (
    <div>
      <label htmlFor={`listing-${key}`} className={label}>
        {name}
        {!required && <span className="font-semibold text-muted"> (optional)</span>}
      </label>
      <input
        id={`listing-${key}`}
        type="text"
        value={fields[key]}
        onChange={set(key)}
        maxLength={max}
        autoComplete="off"
        aria-invalid={!!errors[key]}
        aria-describedby={`listing-${key}-help`}
        className={`${field} mt-2 h-12`}
      />
      <p id={`listing-${key}-help`} className={errors[key] ? errorText : hint}>
        {errors[key] ?? help}
      </p>
    </div>
  )

  return (
    <div className="wrap max-w-[860px] pt-7 md:pt-10">
      <header className="relative border-t border-line pt-4 before:absolute before:-top-px before:left-0 before:h-1.5 before:w-24 before:bg-brand before:content-['']">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="text-4xl font-black uppercase leading-none tracking-[-0.02em] md:text-5xl">{editing ? `Edit ${copy.one}` : copy.add}</h1>
          <SignOutButton />
        </div>
        <p className="mt-3 max-w-[64ch] text-[16px] leading-relaxed text-body">
          Saving puts the {copy.one} straight onto the{' '}
          <Link to={`/section/${kind}`} className="font-bold text-navy underline underline-offset-[3px]">
            {sectionLabel}
          </Link>{' '}
          page on this device. It reaches readers on other devices with the next site update, sent from the Admin page.
        </p>
      </header>

      {done && (
        <div ref={doneRef} tabIndex={-1} role="status" className="mt-6 border-l-4 border-navy bg-navy-tint p-5 outline-none sm:p-6">
          <h2 className="text-xl font-extrabold leading-snug">Listed: {done.title}</h2>
          <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-body">
            It is on the {sectionLabel} page on this device now. Readers on other devices see it after the next site update.
          </p>
          <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[15px] font-bold">
            <Link to={`/story/${done.id}`} className="inline-flex min-h-11 items-center text-navy underline underline-offset-[3px]">
              View it
            </Link>
            <Link to={`/section/${kind}`} className="inline-flex min-h-11 items-center text-navy underline underline-offset-[3px]">
              Open {sectionLabel}
            </Link>
            {(user?.role === 'owner' || user?.role === 'editor') && (
              <Link to="/admin#admin-readers" className="inline-flex min-h-11 items-center text-navy underline underline-offset-[3px]">
                Publish to all readers
              </Link>
            )}
          </p>
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-8 space-y-6">
        {done && <h2 className="text-2xl font-extrabold tracking-tight">Add another</h2>}
        {text('title', copy.title, copy.titleHint, LIMITS.titleMax)}
        <div className="grid gap-6 sm:grid-cols-2">
          {text('who', copy.who, copy.whoHint, LISTING_LIMITS.whoMax)}
          {text('where', copy.where, 'For example: Durban, Soweto, Mthatha.', LISTING_LIMITS.whereMax)}
        </div>

        <div className="max-w-sm">
          <label htmlFor="listing-date" className={label}>
            {copy.when}
            {!gig && <span className="font-semibold text-muted"> (optional)</span>}
          </label>
          <input
            id="listing-date"
            type={gig ? 'datetime-local' : 'date'}
            value={fields.date}
            onChange={set('date')}
            min={minDate}
            aria-invalid={!!errors.date}
            aria-describedby="listing-date-help"
            className={`${field} mt-2 h-12`}
          />
          <p id="listing-date-help" className={errors.date ? errorText : hint}>
            {errors.date ??
              (gig
                ? 'The gig leaves the guide a few hours after it starts.'
                : `Applications close at the end of this day. Left empty, the vacancy shows as “Open until filled” and comes off after ${OPEN_ENDED_DAYS} days.`)}
          </p>
        </div>

        {text('how', copy.how, copy.howHint, LISTING_LIMITS.howMax, !gig)}

        <div>
          <label htmlFor="listing-about" className={label}>
            {copy.about}
          </label>
          <textarea
            id="listing-about"
            value={fields.about}
            onChange={set('about')}
            rows={8}
            maxLength={LIMITS.bodyMax}
            aria-invalid={!!errors.about}
            aria-describedby="listing-about-help"
            className={`${field} mt-2 py-3 leading-relaxed`}
          />
          <p id="listing-about-help" className={errors.about ? errorText : hint}>
            {errors.about ?? `${copy.aboutHint} Leave an empty line between paragraphs.`}
          </p>
        </div>

        {errors.form && (
          <p role="alert" className="border-l-4 border-brand bg-brand-tint px-4 py-3 text-[15px] font-bold text-brand">
            {errors.form}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
          <button type="submit" className="inline-flex h-12 cursor-pointer items-center bg-brand px-7 text-[15px] font-extrabold text-white hover:bg-brand-strong">
            {editing ? 'Save changes' : `List this ${copy.one}`}
          </button>
          <Link to={editing ? `/story/${editing.id}` : `/section/${kind}`} className="inline-flex h-12 items-center border-2 border-navy px-6 text-[15px] font-extrabold text-navy hover:bg-navy hover:text-white">
            Cancel
          </Link>
          {editing &&
            (confirming ? (
              <span className="ml-auto flex flex-wrap items-center gap-2">
                <button type="button" onClick={remove} className="inline-flex h-12 cursor-pointer items-center bg-brand px-5 text-[15px] font-extrabold text-white hover:bg-brand-strong">
                  Delete for good
                </button>
                <button type="button" onClick={() => setConfirming(false)} className="inline-flex h-12 cursor-pointer items-center border border-line px-5 text-[15px] font-bold text-ink hover:border-navy hover:text-navy">
                  Keep it
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="ml-auto inline-flex h-12 cursor-pointer items-center gap-2 border border-line px-5 text-[15px] font-bold text-ink hover:border-brand hover:text-brand"
              >
                <Trash2 size={16} strokeWidth={2.3} aria-hidden="true" /> Delete this {copy.one}
              </button>
            ))}
        </div>
      </form>
    </div>
  )
}
