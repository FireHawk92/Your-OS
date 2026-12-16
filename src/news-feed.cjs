const net = require('node:net');

const GOOGLE_NEWS_ORIGIN = 'https://news.google.com';
const BING_NEWS_ORIGIN = 'https://www.bing.com';
const MAX_STORIES = 30;
const MAX_FEED_BYTES = 2_000_000;
const REQUEST_TIMEOUT_MS = 12_000;

function requireCleanQuery(query) {
  const cleanQuery = String(query ?? '').trim();
  if (!cleanQuery) throw new Error('An interest name is required to search news.');
  return cleanQuery;
}

function buildGoogleNewsUrl(query) {
  const cleanQuery = requireCleanQuery(query);

  const url = new URL('/rss/search', GOOGLE_NEWS_ORIGIN);
  url.searchParams.set('q', cleanQuery);
  url.searchParams.set('hl', 'en-US');
  url.searchParams.set('gl', 'US');
  url.searchParams.set('ceid', 'US:en');
  return url.toString();
}

function buildBingNewsUrl(query) {
  const cleanQuery = requireCleanQuery(query);

  const url = new URL('/news/search', BING_NEWS_ORIGIN);
  url.searchParams.set('q', cleanQuery);
  url.searchParams.set('format', 'RSS');
  url.searchParams.set('count', '20');
  return url.toString();
}

function resolveArticleUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.toLowerCase().endsWith('bing.com') &&
      parsed.pathname.toLowerCase() === '/news/apiclick.aspx'
    ) {
      const target = parsed.searchParams.get('url');
      return target ? target.trim() : '';
    }
  } catch {
    return raw;
  }
  return raw;
}

function isSafeArticleUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isBlockedFeedHost(hostname) {
  const host = String(hostname ?? '').toLowerCase().replace(/\.$/, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }

  if (net.isIPv4(host)) {
    const parts = host.split('.').map(Number);
    const [a, b] = parts;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }

  if (net.isIPv6(host)) {
    return host === '::' || host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe8') || host.startsWith('ff');
  }

  return false;
}

function isSafeFeedUrl(value) {
  try {
    const url = new URL(String(value));
    return (
      url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      !isBlockedFeedHost(url.hostname)
    );
  } catch {
    return false;
  }
}

function decodeXmlEntities(value) {
  return String(value ?? '').replace(
    /<!\[CDATA\[([\s\S]*?)\]\]>|&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (match, cdata, entity) => {
      if (cdata !== undefined) return cdata;
      if (entity[0] === '#') {
        const isHex = entity[1]?.toLowerCase() === 'x';
        const codePoint = Number.parseInt(entity.slice(isHex ? 2 : 1), isHex ? 16 : 10);
        if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) return '';
        try { return String.fromCodePoint(codePoint); } catch { return ''; }
      }
      return {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'",
      }[entity.toLowerCase()];
    }
  );
}

function extractTag(xml, tagName) {
  const expression = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}\\s*>`, 'i');
  return expression.exec(xml)?.[1] ?? '';
}

function extractAttribute(attributesText, attrName) {
  const expression = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = expression.exec(attributesText);
  return match ? decodeXmlEntities(match[1] ?? match[2] ?? '').trim() : '';
}

function extractAtomLink(entryXml) {
  const linkTags = entryXml.match(/<link\b[^>]*>/gi) ?? [];
  let fallbackHref = '';
  let noRelHref = '';

  for (const tag of linkTags) {
    const href = extractAttribute(tag, 'href');
    if (!href) continue;
    const rel = extractAttribute(tag, 'rel').toLowerCase();
    if (rel === 'alternate') return href;
    if (!rel && !noRelHref) noRelHref = href;
    if (!fallbackHref) fallbackHref = href;
  }

  return noRelHref || fallbackHref;
}

function toPlainText(value) {
  const withoutMarkup = decodeXmlEntities(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  return decodeXmlEntities(withoutMarkup).replace(/\s+/g, ' ').trim();
}

function validateFeedXml(xml) {
  if (typeof xml !== 'string') throw new TypeError('Feed content must be text.');
  if (xml.length > 2_000_000) throw new Error('Feed response is too large.');
}

function buildStory({ rawUrl, title, source, description, rawDate }) {
  const timestamp = Date.parse(rawDate);
  return {
    id: rawUrl,
    url: rawUrl,
    title: title.slice(0, 400),
    source: (source || new URL(rawUrl).hostname.replace(/^www\./i, '')).slice(0, 120),
    description: description.slice(0, 1200),
    publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '',
  };
}

function parseRssItems(xml) {
  const stories = [];
  const seenUrls = new Set();
  const items = xml.match(/<item\b[^>]*>[\s\S]*?<\/item\s*>/gi) ?? [];
  for (const item of items) {
    const title = toPlainText(extractTag(item, 'title'));
    const rawLink = toPlainText(extractTag(item, 'link')) || toPlainText(extractTag(item, 'guid'));
    const rawUrl = resolveArticleUrl(rawLink);
    if (!title || !isSafeArticleUrl(rawUrl) || seenUrls.has(rawUrl)) continue;

    seenUrls.add(rawUrl);
    stories.push(buildStory({
      rawUrl,
      title,
      source: toPlainText(extractTag(item, 'source')) || toPlainText(extractTag(item, 'News:Source')),
      description: toPlainText(extractTag(item, 'description')),
      rawDate: toPlainText(extractTag(item, 'pubDate')),
    }));
    if (stories.length >= MAX_STORIES) break;
  }
  return stories;
}

function parseAtom(xml) {
  validateFeedXml(xml);
  const stories = [];
  const seenUrls = new Set();
  const entries = xml.match(/<entry\b[^>]*>[\s\S]*?<\/entry\s*>/gi) ?? [];
  for (const entry of entries) {
    const title = toPlainText(extractTag(entry, 'title'));
    const rawLink = extractAtomLink(entry);
    const rawUrl = resolveArticleUrl(rawLink);
    if (!title || !isSafeArticleUrl(rawUrl) || seenUrls.has(rawUrl)) continue;

    const authorXml = extractTag(entry, 'author');
    const source = toPlainText(extractTag(authorXml, 'name')) || toPlainText(authorXml);
    const description = toPlainText(extractTag(entry, 'summary')) || toPlainText(extractTag(entry, 'content'));
    const rawDate = toPlainText(extractTag(entry, 'published')) || toPlainText(extractTag(entry, 'updated'));

    seenUrls.add(rawUrl);
    stories.push(buildStory({ rawUrl, title, source, description, rawDate }));
    if (stories.length >= MAX_STORIES) break;
  }
  return stories;
}

function parseFeed(xml) {
  validateFeedXml(xml);
  if (/<item\b/i.test(xml)) return parseRssItems(xml);
  if (/<entry\b/i.test(xml)) return parseAtom(xml);
  return [];
}

function parseRss(xml) {
  return parseFeed(xml);
}

async function readFeedText(response) {
  if (typeof response.body?.getReader !== 'function') {
    return response.text();
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value?.byteLength ?? value?.length ?? 0;
      if (total > MAX_FEED_BYTES) {
        throw new Error('News response is too large.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }

  return new TextDecoder().decode(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))));
}

async function fetchFeed(url, options = {}) {
  if (!isSafeFeedUrl(url)) {
    throw new Error('Feed URL must be a valid HTTPS URL without credentials or internal addresses.');
  }
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('This runtime does not support fetching news.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  let current = url;

  try {
    for (let hop = 0; hop < 5; hop += 1) {
      const response = await fetchImpl(current, {
        signal: controller.signal,
        redirect: 'manual',
        headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
      });
      const status = Number(response.status);

      if (status >= 300 && status < 400) {
        const location = response.headers?.get?.('location');
        if (!location) throw new Error('News source returned an invalid redirect.');
        const next = new URL(location, current).toString();
        if (!isSafeFeedUrl(next)) throw new Error('News source redirected to an unsafe URL.');
        current = next;
        continue;
      }

      if (!response.ok) throw new Error(`News source returned HTTP ${response.status}.`);
      const contentLength = Number(response.headers?.get?.('content-length'));
      if (Number.isFinite(contentLength) && contentLength > MAX_FEED_BYTES) {
        throw new Error('News response is too large.');
      }
      return parseFeed(await readFeedText(response));
    }

    throw new Error('News source redirected too many times.');
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The news feed took too long to respond. Try again.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchGoogleNews(query, options = {}) {
  return fetchFeed(buildGoogleNewsUrl(query), options);
}

async function fetchBingNews(query, options = {}) {
  return fetchFeed(buildBingNewsUrl(query), options);
}

function normalizeTitle(title) {
  const normalized = String(title ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized || String(title ?? '').toLowerCase().trim();
}

function summarizeSourceError(error) {
  const message = String(error?.message ?? error ?? 'Unknown error')
    .replace(/\s+/g, ' ')
    .trim();
  if (!message) return 'Unknown error';
  return message.length > 120 ? `${message.slice(0, 117)}...` : message;
}

function normalizeCustomFeedInputs(customFeeds) {
  if (!Array.isArray(customFeeds)) return [];
  const seenUrls = new Set();
  const urls = [];
  for (const item of customFeeds) {
    const rawUrl = typeof item === 'string' ? item : item?.url;
    if (typeof rawUrl !== 'string') continue;
    const cleanUrl = rawUrl.trim();
    if (!isSafeFeedUrl(cleanUrl)) continue;
    const canonical = new URL(cleanUrl).toString();
    if (seenUrls.has(canonical)) continue;
    seenUrls.add(canonical);
    urls.push(canonical);
  }
  return urls;
}

function customFeedLabel(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return 'Custom feed';
  }
}

async function fetchNews(query, options = {}) {
  const customFeedUrls = normalizeCustomFeedInputs(options.customFeeds);
  const providers = [
    { name: 'Google News', fetch: () => fetchGoogleNews(query, options) },
    { name: 'Bing News', fetch: () => fetchBingNews(query, options) },
    ...customFeedUrls.map((url) => ({
      name: customFeedLabel(url),
      fetch: () => fetchFeed(url, options),
    })),
  ];

  const results = await Promise.allSettled(providers.map((provider) => provider.fetch()));
  const merged = [];
  const seenUrls = new Set();
  const seenTitles = new Set();
  const failures = [];

  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      failures.push({ name: providers[index].name, error: result.reason });
      return;
    }

    for (const story of result.value) {
      const titleKey = normalizeTitle(story.title);
      if (story.url && seenUrls.has(story.url)) continue;
      if (titleKey && seenTitles.has(titleKey)) continue;
      if (story.url) seenUrls.add(story.url);
      if (titleKey) seenTitles.add(titleKey);
      merged.push(story);
    }
  });

  if (merged.length === 0 && failures.length > 0) {
    const details = failures
      .map(({ name, error }) => `${name}: ${summarizeSourceError(error)}`)
      .join('; ');
    throw new Error(`Could not load news from any source (${details}).`);
  }

  merged.sort((a, b) => {
    const timeA = a.publishedAt ? Date.parse(a.publishedAt) : Number.NaN;
    const timeB = b.publishedAt ? Date.parse(b.publishedAt) : Number.NaN;
    const validA = Number.isFinite(timeA);
    const validB = Number.isFinite(timeB);
    if (validA && validB) return timeB - timeA;
    if (validA) return -1;
    if (validB) return 1;
    return 0;
  });

  return merged.slice(0, MAX_STORIES);
}

module.exports = {
  buildBingNewsUrl,
  buildGoogleNewsUrl,
  fetchBingNews,
  fetchFeed,
  fetchGoogleNews,
  fetchNews,
  isSafeArticleUrl,
  isSafeFeedUrl,
  parseAtom,
  parseFeed,
  parseRss,
};
