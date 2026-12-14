import { newsroomClient } from './newsroomReal';
import { publicArticleId, publicStoryUrl } from './shareUrl';

/**
 * Short link for a share: mints (or reuses — the RPC is idempotent) a
 * stable 6-character code through newsroom_short_mint and returns
 * `https://www.180news.co.za/s/<code>`. Whenever the newsroom is slow or
 * unreachable the full story URL comes back instead, so a share is never
 * blocked by the shortener.
 */
export async function shortArticleUrl(id: number | string): Promise<string> {
  const fallback = publicStoryUrl(id);
  try {
    const { data, error } = await newsroomClient().rpc('newsroom_short_mint', {
      p_article_id: publicArticleId(id),
    });
    if (error || typeof data !== 'string' || !/^[A-Za-z0-9]{6}$/.test(data)) return fallback;
    return `https://www.180news.co.za/s/${data}`;
  } catch {
    return fallback;
  }
}
