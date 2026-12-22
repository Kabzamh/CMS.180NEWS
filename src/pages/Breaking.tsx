import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Newspaper, Search } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api, errMsg } from '../lib/api';
import { PageHeader, Card, CardHead, Button, Badge, Spinner, ErrorBox, Toast, Select, Empty, Toggle } from '../components/ui';
import { timeAgo } from '../lib/format';
import type { Article, Section } from '../lib/types';

const PAGE = 40;
/** How many headline-strip stories the front page actually shows. */
const STRIP_SLOTS = 6;

interface CrawlSettings {
  enabled: boolean;
  speed: string;
  message: string;
}

export default function BreakingPage() {
  const list = useApi<{ items: Article[] }>(() => api('/api/articles?status=published'), []);
  const sections = useApi<Section[]>(() => api('/api/sections'), []);
  const settings = useApi<{ crawl?: Partial<CrawlSettings> }>(() => api('/api/settings'), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [section, setSection] = useState('');
  const [visible, setVisible] = useState(PAGE);
  const [draft, setDraft] = useState<CrawlSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    document.title = 'Breaking news · 180news Newsroom CMS';
  }, []);

  const applyFilter = (patch: { q?: string; section?: string }) => {
    if (patch.q !== undefined) setQ(patch.q);
    if (patch.section !== undefined) setSection(patch.section);
    setVisible(PAGE);
  };

  const serverCrawl = settings.data?.crawl;
  const crawl: CrawlSettings = draft ?? {
    enabled: serverCrawl?.enabled !== false,
    speed: serverCrawl?.speed || 'normal',
    message: serverCrawl?.message || '',
  };

  const saveCrawl = async (next: CrawlSettings, msg: string) => {
    setSaving(true);
    try {
      await api('/api/settings', { method: 'PUT', body: { key: 'crawl', value: next } });
      setToast(msg);
      setDraft(null);
      await settings.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 3500);
    }
  };

  const setPlacement = async (a: Article, placement: string, msg: string) => {
    setBusy(`${placement}-${a.id}`);
    try {
      await api('/api/articles', { method: 'PUT', body: { id: a.id, placement } });
      setToast(msg);
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setBusy(null);
      setTimeout(() => setToast(null), 3000);
    }
  };

  const clearStrip = async () => {
    setBusy('clear-strip');
    try {
      for (const a of headlines) {
        await api('/api/articles', { method: 'PUT', body: { id: a.id, placement: 'none' } });
      }
      setToast('Headline strip cleared.');
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setBusy(null);
      setTimeout(() => setToast(null), 3000);
    }
  };

  const items = useMemo(
    () =>
      [...(list.data?.items || [])].sort(
        (a, b) => new Date(b.publish_at || 0).getTime() - new Date(a.publish_at || 0).getTime()
      ),
    [list.data]
  );
  const main = items.find((a) => a.placement === 'main');
  const headlines = items.filter((a) => a.placement === 'headline');
  const rest = items.filter((a) => a.placement === 'none' || !a.placement);

  const needle = q.trim().toLowerCase();
  const filtered = rest.filter((a) => {
    if (section && a.section !== section) return false;
    if (!needle) return true;
    return [a.headline, a.summary, a.author_name].some((v) => String(v || '').toLowerCase().includes(needle));
  });
  const shown = filtered.slice(0, visible);
  const remaining = filtered.length - shown.length;

  return (
    <>
      <PageHeader
        eyebrow="Desk"
        title="Breaking news"
        description="Pick the main headline, build the headline strip, and preview the front page exactly as readers see it."
      />
      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorBox message={list.error} onRetry={() => list.reload()} />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHead title="Crawling words" note="The line at the head of the app's Latest ticker" />
            <div className="space-y-4 p-5">
              <label className="block">
                <span className="mb-1.5 block text-sm font-bold text-ink">Crawl line</span>
                <input
                  value={crawl.message}
                  onChange={(e) => setDraft({ ...crawl, message: e.target.value })}
                  maxLength={140}
                  placeholder="For example: Results expected at 18:00"
                  aria-label="Crawl line"
                  className="h-11 w-full border border-line-strong bg-paper px-3.5 text-base outline-none focus:border-navy focus:ring-2 focus:ring-navy/20"
                />
                <span className="mt-1 block text-[13px] text-muted">
                  Runs first in the crawl, ahead of the headlines — these are the words readers see crawling.
                </span>
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <Select label="Crawl speed" value={crawl.speed} onChange={(e) => setDraft({ ...crawl, speed: e.target.value })}>
                  <option value="slow">Slow</option>
                  <option value="normal">Normal</option>
                  <option value="fast">Fast</option>
                </Select>
                <div className="pb-1">
                  <Toggle
                    label="Show the ticker"
                    description="Off hides the crawling headline line on the app."
                    checked={crawl.enabled}
                    onChange={(v) => setDraft({ ...crawl, enabled: v })}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button loading={saving} onClick={() => saveCrawl(crawl, 'Crawl line saved. It runs first in the ticker.')}>
                  Save crawl line
                </Button>
                <Button variant="outline" loading={saving} onClick={() => saveCrawl({ ...crawl, message: '' }, 'Crawl line cleared.')}>
                  Clear
                </Button>
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="Front page preview" note="What readers see right now" />
            <div className="m-5 rounded-xl border border-line bg-wash p-4 sm:p-5">
              {main ? (
                <div className="mb-3 border-b border-line pb-3">
                  <Badge tone="brand">Main</Badge>
                  <p className="mt-2 text-lg leading-snug font-extrabold text-ink sm:text-xl">{main.headline}</p>
                  <p className="mt-1 text-xs text-muted">{timeAgo(main.publish_at)}</p>
                </div>
              ) : (
                <p className="mb-3 border-b border-line pb-3 text-sm text-muted">
                  No main headline set — the front page leads with the newest story instead.
                </p>
              )}
              {headlines.length > 0 ? (
                <>
                  <p className="mb-2 text-[11px] font-black tracking-wide text-muted uppercase">
                    Headline strip · showing {Math.min(headlines.length, STRIP_SLOTS)} of {headlines.length}
                  </p>
                  <ul className="space-y-1.5">
                    {headlines.slice(0, STRIP_SLOTS).map((a) => (
                      <li key={a.id} className="border-l-2 border-brand pl-3 text-sm font-bold text-ink">
                        {a.headline}
                      </li>
                    ))}
                  </ul>
                  {headlines.length > STRIP_SLOTS && (
                    <p className="mt-2 text-xs text-muted">
                      The app shows the newest {STRIP_SLOTS} strip stories — {headlines.length - STRIP_SLOTS} older one
                      {headlines.length - STRIP_SLOTS === 1 ? ' is' : 's are'} kept on the page but off the front.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted">No headline strip stories yet.</p>
              )}
            </div>
          </Card>

          <Card>
            <CardHead title="Main headline" note="Leads the front page" />
            {main ? (
              <div className="flex flex-wrap items-start gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <Badge tone="brand">Main</Badge>
                  <Link to={`/articles/${main.id}`} className="mt-1 block text-lg font-extrabold text-ink hover:text-brand">{main.headline}</Link>
                  <p className="text-sm text-muted">
                    {main.section && <span className="font-bold">{main.section}</span>} · {timeAgo(main.publish_at)} · by {main.author_name}
                  </p>
                </div>
                <Button size="sm" variant="outline" loading={busy === `none-${main.id}`} onClick={() => setPlacement(main, 'none', 'Cleared from main headline.')}>
                  Clear
                </Button>
              </div>
            ) : (
              <p className="px-5 py-6 text-sm text-muted">No main headline set. Pick one from the list below.</p>
            )}
          </Card>

          <Card>
            <CardHead
              title="Headline news"
              note={`${headlines.length} ${headlines.length === 1 ? 'story' : 'stories'} · the app shows the newest ${STRIP_SLOTS}`}
            />
            {headlines.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted">No headline strip stories yet.</p>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {headlines.map((a, i) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                      <span className="w-5 shrink-0 text-xs font-black text-off">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <Link to={`/articles/${a.id}`} className="block font-bold text-ink hover:text-brand">{a.headline}</Link>
                        <p className="text-xs text-muted">
                          {a.section && <span className="font-bold">{a.section}</span>} · {timeAgo(a.publish_at)}
                          {i >= STRIP_SLOTS && <span className="ml-1.5 font-bold">(off the front strip)</span>}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" loading={busy === `main-${a.id}`} onClick={() => setPlacement(a, 'main', 'Set as main headline.')}>Make main</Button>
                      <Button size="sm" variant="ghost" loading={busy === `none-${a.id}`} onClick={() => setPlacement(a, 'none', 'Removed from headline news.')}>Remove</Button>
                    </li>
                  ))}
                </ul>
                <div className="border-t border-line px-5 py-3">
                  <Button size="sm" variant="ghost" loading={busy === 'clear-strip'} onClick={clearStrip}>
                    Clear the whole strip
                  </Button>
                </div>
              </>
            )}
          </Card>

          <Card>
            <CardHead title="Published stories" note={`${filtered.length} of ${rest.length} stories`} />
            <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-end">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-off" />
                <input
                  value={q}
                  onChange={(e) => applyFilter({ q: e.target.value })}
                  placeholder="Search headlines, summaries, bylines…"
                  aria-label="Search published stories"
                  className="h-11 w-full border border-line-strong bg-paper pr-3 pl-10 outline-none focus:border-navy focus:ring-2 focus:ring-navy/20"
                />
              </div>
              <Select label="Category" value={section} onChange={(e) => applyFilter({ section: e.target.value })} className="sm:w-44">
                <option value="">All</option>
                {(sections.data ?? []).map((s) => (
                  <option key={s.slug} value={s.slug}>{s.label}</option>
                ))}
              </Select>
            </div>
            {rest.length === 0 ? (
              <Empty icon={<Newspaper className="h-8 w-8" />} title="No published stories yet.">
                Publish a story from the Articles page — it will show up here to feature on the front page.
              </Empty>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-10 text-center">
                <p className="text-[15px] font-bold text-ink">No stories match your search.</p>
                <div className="mt-3">
                  <Button size="sm" variant="outline" onClick={() => applyFilter({ q: '', section: '' })}>
                    Clear filters
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {shown.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <Link to={`/articles/${a.id}`} className="block font-bold text-ink hover:text-brand">{a.headline}</Link>
                        <p className="text-xs text-muted">
                          {a.section && <span className="font-bold">{a.section}</span>} · {timeAgo(a.publish_at)} · by {a.author_name}
                        </p>
                      </div>
                      <Button size="sm" variant="navy" loading={busy === `main-${a.id}`} onClick={() => setPlacement(a, 'main', 'Set as main headline.')}>Main</Button>
                      <Button size="sm" variant="outline" loading={busy === `headline-${a.id}`} onClick={() => setPlacement(a, 'headline', 'Added to headline news.')}>Headline</Button>
                    </li>
                  ))}
                </ul>
                {remaining > 0 && (
                  <div className="border-t border-line px-5 py-3">
                    <Button size="sm" variant="outline" onClick={() => setVisible((v) => v + PAGE)}>
                      Show {Math.min(PAGE, remaining)} more ({remaining} hidden)
                    </Button>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      )}
      {toast && <Toast message={toast} />}
    </>
  );
}
