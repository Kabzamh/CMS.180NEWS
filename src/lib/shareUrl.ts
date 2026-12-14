/**
 * Public news-app URL for sharing an article.
 *
 * The CMS stores article ids bare (e.g. 9155) but the news app addresses
 * newsroom articles as `my-cms<id>` — shares must use that form or the
 * link lands on the "story has moved on" page with no article meta.
 */
export function publicArticleId(id: number | string): string {
  const s = String(id);
  return s.startsWith('my-cms') ? s : `my-cms${s}`;
}

export function publicStoryUrl(id: number | string): string {
  return `https://www.180news.co.za/story/${publicArticleId(id)}`;
}
