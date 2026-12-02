// Latest posts from Field Crop News (fieldcropnews.com), the Ontario field crop team's site: pest alerts,
// crop reports and seasonal summaries. The feed sends no CORS headers. Cached per isolate for 30 minutes.

import { cachedHandler, fetchFeed } from '../_lib/rss';

const FEED_URL = 'https://fieldcropnews.com/feed/';
const MAX_POSTS = 6;

export const onRequestGet: PagesFunction = cachedHandler(30 * 60_000, 900, async (signal) => {
  const posts = (await fetchFeed(FEED_URL, signal)).slice(0, MAX_POSTS).map((p) => ({
    title: p.title,
    link: p.link,
    date: p.date.toISOString(),
    summary: p.description.replace(/\s*(The post .*appeared first on.*|\[…\]|Continue reading.*)$/i, '').slice(0, 200),
  }));
  return { posts };
});
