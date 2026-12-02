import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { api, errMsg } from '../lib/api';
import { PageHeader, Card, CardHead, Button, Badge, Spinner, ErrorBox, Toast, Input, Toggle, Select } from '../components/ui';
import type { Article } from '../lib/types';

interface CrawlSetting {
  enabled: boolean;
  speed: string;
  message: string;
}

export default function BreakingPage() {
  const list = useApi<{ items: Article[] }>(() => api('/api/articles?status=published'), []);
  const settings = useApi<Record<string, unknown>>(() => api('/api/settings'), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [editingHeadline, setEditingHeadline] = useState<number | null>(null);
  const [headlineDraft, setHeadlineDraft] = useState('');

  // Crawl message control
  const crawlData = (settings.data as { crawl?: CrawlSetting } | null)?.crawl || { enabled: false, speed: 'normal', message: '' };
  const crawlRev = (settings.data as { _revisions?: Record<string, number> } | null)?._revisions?.crawl;
  const [crawlDraft, setCrawlDraft] = useState<CrawlSetting>(crawlData);

  useEffect(() => {
    document.title = 'Breaking news · 180news Newsroom CMS';
  }, []);

  useEffect(() => {
    const c = (settings.data as { crawl?: CrawlSetting } | null)?.crawl;
    if (c) setCrawlDraft(c);
  }, [settings.data]);

  const setPlacement = async (a: Article, placement: string, msg: string) => {
    setBusy(`${placement}-${a.id}`);
    try {
      await api('/api/articles', { method: 'PUT', body: { id: a.id, revision: a.revision, placement } });
      setToast(msg);
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setBusy(null);
      setTimeout(() => setToast(null), 3000);
    }
  };

  const saveHeadline = async (a: Article) => {
    const trimmed = headlineDraft.trim();
    if (trimmed.length < 4) {
      setToast('Headline must be at least 4 characters.');
      setEditingHeadline(null);
      return;
    }
    setBusy(`headline-${a.id}`);
    try {
      await api('/api/articles', { method: 'PUT', body: { id: a.id, revision: a.revision, headline: trimmed } });
      setToast('Headline updated and synced to the news app.');
      setEditingHeadline(null);
      await list.reload(true);
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setBusy(null);
      setTimeout(() => setToast(null), 3000);
    }
  };

  const saveCrawl = async (patch: Partial<CrawlSetting>) => {
    const next = { ...crawlDraft, ...patch };
    setCrawlDraft(next);
    setBusy('crawl');
    try {
      const result = (await api('/api/settings', {
        method: 'PUT',
        body: { key: 'crawl', value: next, revision: crawlRev },
      })) as Record<string, unknown>;
      if (result?.key === 'crawl') {
        const rev = (result as Record<string, unknown>).revision as number;
        const val = (result as Record<string, unknown>).value;
        settings.setData((prev: Record<string, unknown> | null) => ({
          ...(prev || {}),
          crawl: val,
          _revisions: { ...((prev as { _revisions?: Record<string, number> } | null)?._revisions || {}), crawl: rev },
        }));
      }
      setToast('Crawl updated and synced to the news app.');
    } catch (e) {
      setToast(errMsg(e));
    } finally {
      setBusy(null);
      setTimeout(() => setToast(null), 3000);
    }
  };

  const items = [...(list.data?.items || [])].sort(
    (a, b) => new Date(b.publish_at || 0).getTime() - new Date(a.publish_at || 0).getTime()
  );
  const main = items.find((a) => a.placement === 'main');
  const headlines = items.filter((a) => a.placement === 'headline');
  const rest = items.filter((a) => a.placement === 'none' || !a.placement);

  return (
    <>
      <PageHeader
        eyebrow="Desk"
        title="Breaking news"
        description="Control the crawl line, choose the main headline and manage the headline strip."
      />

      {/* Crawl words control */}
      <Card className="mb-6 p-5">
        <CardHead title="Crawl line" note="Breaking words that scroll across the top of the news app" />
        <div className="space-y-3">
          <Toggle
            label="Show the crawl"
            description={crawlDraft.enabled ? 'The crawl line is visible on the news app.' : 'The crawl line is hidden on the news app.'}
            checked={!!crawlDraft.enabled}
            disabled={busy === 'crawl'}
            onChange={(v) => saveCrawl({ enabled: v })}
          />
          <Input
            label="Breaking words"
            optional
            maxLength={140}
            disabled={busy === 'crawl' || !crawlDraft.enabled}
            value={crawlDraft.message || ''}
            onChange={(e) => setCrawlDraft({ ...crawlDraft, message: e.target.value })}
            onBlur={() => saveCrawl({})}
            placeholder="For example: Results expected at 18:00"
          />
          <Select
            label="Speed"
            disabled={busy === 'crawl' || !crawlDraft.enabled}
            value={crawlDraft.speed || 'normal'}
            onChange={(e) => saveCrawl({ speed: e.target.value })}
          >
            <option value="slow">Slow</option>
            <option value="normal">Normal</option>
            <option value="fast">Fast</option>
          </Select>
        </div>
      </Card>

      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorBox message={list.error} onRetry={() => list.reload()} />
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHead title="Main headline" note="Leads the front page" />
            {main ? (
              <div className="flex flex-wrap items-start gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <Badge tone="brand">Main</Badge>
                  {editingHeadline === main.id ? (
                    <input
                      autoFocus
                      value={headlineDraft}
                      onChange={(e) => setHeadlineDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveHeadline(main);
                        if (e.key === 'Escape') setEditingHeadline(null);
                      }}
                      onBlur={() => saveHeadline(main)}
                      className="mt-1 w-full border border-navy bg-paper px-2 py-1 text-lg font-extrabold text-ink outline-none focus:ring-2 focus:ring-navy/20"
                    />
                  ) : (
                    <button
                      onClick={() => { setEditingHeadline(main.id); setHeadlineDraft(main.headline); }}
                      className="mt-1 block w-full text-left text-lg font-extrabold text-ink hover:text-brand"
                    >
                      {main.headline}
                    </button>
                  )}
                  <p className="text-sm text-muted">By {main.author_name}</p>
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
            <CardHead title="Headline news" note={`${headlines.length} stories`} />
            {headlines.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted">No headline strip stories yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {headlines.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    {editingHeadline === a.id ? (
                      <input
                        autoFocus
                        value={headlineDraft}
                        onChange={(e) => setHeadlineDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveHeadline(a);
                          if (e.key === 'Escape') setEditingHeadline(null);
                        }}
                        onBlur={() => saveHeadline(a)}
                        className="min-w-0 flex-1 border border-navy bg-paper px-2 py-1 font-bold text-ink outline-none focus:ring-2 focus:ring-navy/20"
                      />
                    ) : (
                      <button
                        onClick={() => { setEditingHeadline(a.id); setHeadlineDraft(a.headline); }}
                        className="min-w-0 flex-1 text-left font-bold text-ink hover:text-brand"
                      >
                        {a.headline}
                      </button>
                    )}
                    <Button size="sm" variant="outline" loading={busy === `main-${a.id}`} onClick={() => setPlacement(a, 'main', 'Set as main headline.')}>Make main</Button>
                    <Button size="sm" variant="ghost" loading={busy === `none-${a.id}`} onClick={() => setPlacement(a, 'none', 'Removed from headline news.')}>Remove</Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHead title="Published stories" note="Assign to the front page" />
            <ul className="divide-y divide-line">
              {rest.slice(0, 40).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  {editingHeadline === a.id ? (
                    <input
                      autoFocus
                      value={headlineDraft}
                      onChange={(e) => setHeadlineDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveHeadline(a);
                        if (e.key === 'Escape') setEditingHeadline(null);
                      }}
                      onBlur={() => saveHeadline(a)}
                      className="min-w-0 flex-1 border border-navy bg-paper px-2 py-1 font-bold text-ink outline-none focus:ring-2 focus:ring-navy/20"
                    />
                  ) : (
                    <button
                      onClick={() => { setEditingHeadline(a.id); setHeadlineDraft(a.headline); }}
                      className="min-w-0 flex-1 text-left font-bold text-ink hover:text-brand"
                    >
                      {a.headline}
                    </button>
                  )}
                  <Button size="sm" variant="navy" loading={busy === `main-${a.id}`} onClick={() => setPlacement(a, 'main', 'Set as main headline.')}>Main</Button>
                  <Button size="sm" variant="outline" loading={busy === `headline-${a.id}`} onClick={() => setPlacement(a, 'headline', 'Added to headline news.')}>Headline</Button>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
      {toast && <Toast message={toast} />}
    </>
  );
}
