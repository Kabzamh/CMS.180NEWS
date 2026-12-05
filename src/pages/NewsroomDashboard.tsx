import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Badge, Button, Card, CardHead, ErrorBox, PageHeader, Spinner, fmtDate, fmtNum, useToast } from '../components/ui';
import { NewsroomImage } from '../lib/newsroomImages';
import { ActivityTimeline } from '../components/ActivityTimeline';
import type { Article } from '../lib/types';

type ArticleResponse = { items: Article[]; counts: Record<string, number> };

/** Connected dashboard: show only data backed by the current newsroom APIs. */
export default function NewsroomDashboard() {
  const { member } = useAuth();
  const toast = useToast();
  const articles = useApi<ArticleResponse>(() => api('/api/articles'), []);
  const activity = useApi<{ items: any[] }>(() => api('/api/team?resource=desk&view=board'), []);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => { document.title = 'Dashboard · 180news Newsroom CMS'; }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await articles.reload();
      toast('Dashboard refreshed');
    } catch {
      toast('Refresh failed', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  if (articles.loading && !articles.data) return <Spinner label="Loading dashboard" />;
  if (articles.error && !articles.data) return <ErrorBox message={articles.error} onRetry={() => articles.reload()} />;
  if (!articles.data) return null;

  const { counts, items } = articles.data;
  const recent = [...items].sort((a, b) => {
    const aTime = Date.parse(a.updated_at || a.created_at || '') || 0;
    const bTime = Date.parse(b.updated_at || b.created_at || '') || 0;
    return bTime - aTime;
  }).slice(0, 10);
  const cards = [
    { key: 'total', label: 'Total articles', to: '/articles' },
    { key: 'draft', label: 'Drafts', to: '/articles?status=draft' },
    { key: 'review', label: 'In review', to: '/articles?status=review' },
    { key: 'published', label: 'Published', to: '/articles?status=published' },
    { key: 'scheduled', label: 'Scheduled', to: '/articles?status=scheduled' },
    { key: 'hidden', label: 'Hidden', to: '/articles?status=hidden' },
  ];
  const totalReads = items.reduce((sum, a) => sum + (a.views ?? 0), 0);
  return (
    <>
      <PageHeader eyebrow="Newsroom" title={`Welcome, ${(member?.name || 'Admin').split(' ')[0]}`} description="Your connected newsroom at a glance." />
      {articles.error && <p role="alert" className="mb-4 rounded border border-amber-400 bg-amber-50 p-3 text-sm">Refresh failed; the figures below may be out of date.</p>}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(card => <Link key={card.key} to={card.to} className="rounded-xl border border-line bg-paper p-4 hover:shadow-md">
          <span className="block text-sm font-bold text-muted">{card.label}</span>
          <span className="mt-2 block text-3xl font-extrabold text-ink">{fmtNum(counts[card.key] ?? 0)}</span>
        </Link>)}
        <Link to="/analytics" className="rounded-xl border border-line bg-paper p-4 hover:shadow-md">
          <span className="block text-sm font-bold text-muted">Public reads</span>
          <span className="mt-2 block text-3xl font-extrabold text-ink">{fmtNum(totalReads)}</span>
        </Link>
      </div>
      <Card>
        <CardHead title="Recently updated" note="Stories accessible to your account" />
        {recent.length === 0 ? <p className="p-5 text-sm text-muted">No stories yet.</p> : <ul className="divide-y divide-line">
          {recent.map(article => <li key={article.id} className="flex items-center gap-3 px-5 py-3">
            {article.image_url ? (
              <NewsroomImage src={article.image_url} alt="" className="h-12 w-16 shrink-0 rounded object-cover" />
            ) : (
              <div className="h-12 w-16 shrink-0 rounded bg-wash" />
            )}
            <Badge tone={article.status}>{article.status}</Badge>
            <Link to={`/articles/${article.id}`} className="flex-1 truncate font-bold text-ink hover:text-brand">{article.headline}</Link>
            <span className="shrink-0 text-sm font-bold tabular-nums text-navy" title="Public reads">{fmtNum(article.views ?? 0)} reads</span>
            <span className="shrink-0 text-sm text-muted">{fmtDate(article.updated_at || article.created_at)}</span>
          </li>)}
        </ul>}
      </Card>
      <Card className="mt-6">
        <CardHead title="Newsroom activity" note="Recent actions across the CMS" />
        {activity.loading && !activity.data ? <Spinner label="Loading activity" /> : !(activity.data?.items || []).length ? <p className="px-5 py-6 text-sm text-muted">No recent activity.</p> : <ActivityTimeline events={activity.data?.items || []} />}
      </Card>

      <p className="mt-4 text-sm text-muted">{import.meta.env.VITE_NEWSROOM_SCHEDULING_ENABLED === 'true' ? 'Traffic analytics and the breaking-news crawl are connected to your newsroom database. Scheduling is enabled; check scheduler health separately.' : 'Traffic analytics and the breaking-news crawl are connected to your newsroom database. Scheduled publication is currently disabled.'}</p>
      <div className="mt-2 flex flex-wrap gap-3">
        <Link to="/analytics" className="text-sm font-bold text-navy hover:underline">Open traffic analytics →</Link>
        <Link to="/breaking" className="text-sm font-bold text-navy hover:underline">Manage breaking-news crawl →</Link>
      </div>
      <Button className="mt-4" loading={refreshing} onClick={handleRefresh} icon={<RefreshCw className="h-4 w-4" />}>Refresh</Button>
    </>
  );
}
