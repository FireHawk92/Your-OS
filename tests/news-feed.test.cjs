const assert = require('node:assert/strict');
const test = require('node:test');
const {
  buildBingNewsUrl,
  buildGoogleNewsUrl,
  fetchFeed,
  fetchGoogleNews,
  fetchNews,
  isSafeArticleUrl,
  parseAtom,
  parseFeed,
  parseRss,
} = require('../src/news-feed.cjs');

test('Google News feed URLs encode the interest and keep the host fixed', () => {
  const url = new URL(buildGoogleNewsUrl('climate change & energy'));

  assert.equal(url.origin, 'https://news.google.com');
  assert.equal(url.pathname, '/rss/search');
  assert.equal(url.searchParams.get('q'), 'climate change & energy');
  assert.equal(url.searchParams.get('hl'), 'en-US');
  assert.equal(url.searchParams.get('gl'), 'US');
});

test('RSS parsing extracts safe story fields and strips markup from descriptions', () => {
  const xml = `<?xml version="1.0"?>
    <rss><channel><item>
      <title><![CDATA[Space & science]]></title>
      <link>https://example.com/story?id=3&amp;from=news</link>
      <description>&lt;p&gt;A short &amp;amp; useful summary.&lt;/p&gt;</description>
      <source url="https://example.com">Example News</source>
      <pubDate>Sun, 13 Dec 2026 11:00:00 GMT</pubDate>
    </item></channel></rss>`;

  assert.deepEqual(parseRss(xml), [{
    id: 'https://example.com/story?id=3&from=news',
    url: 'https://example.com/story?id=3&from=news',
    title: 'Space & science',
    source: 'Example News',
    description: 'A short & useful summary.',
    publishedAt: '2026-12-13T11:00:00.000Z',
  }]);
});

test('only HTTPS story links are considered safe to open', () => {
  assert.equal(isSafeArticleUrl('https://news.google.com/rss/articles/abc'), true);
  assert.equal(isSafeArticleUrl('http://example.com/story'), false);
  assert.equal(isSafeArticleUrl('javascript:alert(1)'), false);
  const credentialedStoryUrl = new URL('https://example.com/story');
  credentialedStoryUrl.username = 'fake-user';
  credentialedStoryUrl.password = 'x'.repeat(12);
  assert.equal(isSafeArticleUrl(credentialedStoryUrl.toString()), false);
});

test('parseRss skips unsafe links, deduplicates URLs, and falls back to hostname for source', () => {
  const xml = `<?xml version="1.0"?>
    <rss><channel>
      <item>
        <title>Unsafe HTTP</title>
        <link>http://example.com/insecure</link>
      </item>
      <item>
        <title>First valid</title>
        <link>https://www.science.example.org/post-1</link>
      </item>
      <item>
        <title>Duplicate URL</title>
        <link>https://www.science.example.org/post-1</link>
      </item>
    </channel></rss>`;

  assert.deepEqual(parseRss(xml), [{
    id: 'https://www.science.example.org/post-1',
    url: 'https://www.science.example.org/post-1',
    title: 'First valid',
    source: 'science.example.org',
    description: '',
    publishedAt: '',
  }]);
});

test('fetchGoogleNews fetches RSS XML and surfaces HTTP errors', async () => {
  const sampleXml = `<rss><channel><item><title>Orbit</title><link>https://example.com/orbit</link></item></channel></rss>`;
  let requestedUrl = '';
  const stories = await fetchGoogleNews('astronomy', {
    fetchImpl: async (url) => {
      requestedUrl = url;
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => sampleXml,
      };
    },
  });

  assert.match(requestedUrl, /^https:\/\/news\.google\.com\/rss\/search\?q=astronomy/);
  assert.equal(stories.length, 1);
  assert.equal(stories[0].title, 'Orbit');

  await assert.rejects(
    () => fetchGoogleNews('astronomy', {
      fetchImpl: async () => ({ ok: false, status: 503, headers: { get: () => null } }),
    }),
    /HTTP 503/
  );
});

test('Bing News feed URLs encode the interest and set format and count params', () => {
  const url = new URL(buildBingNewsUrl('modern art & design'));

  assert.equal(url.origin, 'https://www.bing.com');
  assert.equal(url.pathname, '/news/search');
  assert.equal(url.searchParams.get('q'), 'modern art & design');
  assert.equal(url.searchParams.get('format'), 'RSS');
  assert.equal(url.searchParams.get('count'), '20');
});

test('parseRss resolves Bing apiclick redirects, keeps only HTTPS targets, and reads News:Source', () => {
  const httpsTarget = 'https://artnews.example.com/gallery/opening?id=9';
  const httpTarget = 'http://insecure.example.com/story';
  const xml = `<?xml version="1.0"?>
    <rss xmlns:News="http://www.bing.com/schemas/news"><channel>
      <item>
        <title>Gallery Opening</title>
        <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=${encodeURIComponent(httpsTarget)}&amp;c=123</link>
        <description>Fresh exhibition details.</description>
        <News:Source>Art News</News:Source>
        <pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Insecure Target</title>
        <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=${encodeURIComponent(httpTarget)}</link>
        <News:Source>Insecure</News:Source>
      </item>
    </channel></rss>`;

  assert.deepEqual(parseRss(xml), [{
    id: httpsTarget,
    url: httpsTarget,
    title: 'Gallery Opening',
    source: 'Art News',
    description: 'Fresh exhibition details.',
    publishedAt: '2026-12-14T10:00:00.000Z',
  }]);
});

test('fetchNews falls back to Bing when Google returns 429', async () => {
  const bingTarget = 'https://museum.example.org/sculpture';
  const bingXml = `<rss><channel><item>
    <title>Sculpture Show</title>
    <link>http://www.bing.com/news/apiclick.aspx?url=${encodeURIComponent(bingTarget)}</link>
    <News:Source>Museum Daily</News:Source>
    <pubDate>Mon, 14 Dec 2026 09:00:00 GMT</pubDate>
  </item></channel></rss>`;

  const stories = await fetchNews('art', {
    fetchImpl: async (url) => {
      if (url.startsWith('https://news.google.com/')) {
        return { ok: false, status: 429, headers: { get: () => null } };
      }
      if (url.startsWith('https://www.bing.com/')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          text: async () => bingXml,
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    },
  });

  assert.equal(stories.length, 1);
  assert.equal(stories[0].title, 'Sculpture Show');
  assert.equal(stories[0].url, bingTarget);
  assert.equal(stories[0].source, 'Museum Daily');
});

test('fetchNews merges, deduplicates, and sorts stories when both sources succeed', async () => {
  const googleXml = `<rss><channel>
    <item>
      <title>Modern Art &amp; Architecture</title>
      <link>https://google-story.example.com/art-1</link>
      <source>Google Pick</source>
      <pubDate>Mon, 14 Dec 2026 08:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Undated Sketchbook</title>
      <link>https://google-story.example.com/sketch</link>
      <source>Sketch Monthly</source>
    </item>
  </channel></rss>`;

  const bingXml = `<rss><channel>
    <item>
      <title>  modern art &amp; architecture! </title>
      <link>https://bing-story.example.com/duplicate-title</link>
      <News:Source>Bing Duplicate</News:Source>
      <pubDate>Mon, 14 Dec 2026 12:00:00 GMT</pubDate>
    </item>
    <item>
      <title>New Ceramic Exhibit</title>
      <link>https://bing-story.example.com/ceramics</link>
      <News:Source>Craft Weekly</News:Source>
      <pubDate>Mon, 14 Dec 2026 11:30:00 GMT</pubDate>
    </item>
  </channel></rss>`;

  const stories = await fetchNews('art', {
    fetchImpl: async (url) => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => (url.startsWith('https://news.google.com/') ? googleXml : bingXml),
    }),
  });

  assert.deepEqual(
    stories.map((story) => ({ title: story.title, source: story.source, publishedAt: story.publishedAt })),
    [
      {
        title: 'New Ceramic Exhibit',
        source: 'Craft Weekly',
        publishedAt: '2026-12-14T11:30:00.000Z',
      },
      {
        title: 'Modern Art & Architecture',
        source: 'Google Pick',
        publishedAt: '2026-12-14T08:00:00.000Z',
      },
      {
        title: 'Undated Sketchbook',
        source: 'Sketch Monthly',
        publishedAt: '',
      },
    ]
  );
});

test('fetchNews rejects with a clear source-failure message when all sources fail', async () => {
  await assert.rejects(
    () => fetchNews('art', {
      fetchImpl: async (url) => {
        if (url.startsWith('https://news.google.com/')) {
          return { ok: false, status: 429, headers: { get: () => null } };
        }
        return { ok: false, status: 503, headers: { get: () => null } };
      },
    }),
    /Google News:.*HTTP 429.*Bing News:.*HTTP 503/
  );
});

test('parseAtom extracts entry fields, prefers rel=alternate, and falls back to hostname', () => {
  const atomXml = `<?xml version="1.0" encoding="utf-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Space Blog</title>
      <entry>
        <title>Exoplanet Discovery</title>
        <link rel="self" href="https://blog.example.org/self-link" />
        <link rel="alternate" type="text/html" href="https://blog.example.org/exoplanet?ref=atom&amp;id=1" />
        <summary>&lt;b&gt;New world&lt;/b&gt; found orbiting nearby star.</summary>
        <published>2026-12-14T15:00:00Z</published>
        <author><name>Dr. Vega</name></author>
      </entry>
      <entry>
        <title>Fallback Source Entry</title>
        <link href="https://www.cosmos.example.net/update" />
        <content>Updated mission timeline.</content>
        <updated>2026-12-14T13:00:00Z</updated>
      </entry>
      <entry>
        <title>Insecure Entry</title>
        <link rel="alternate" href="http://insecure.example.com/post" />
      </entry>
    </feed>`;

  assert.deepEqual(parseAtom(atomXml), [
    {
      id: 'https://blog.example.org/exoplanet?ref=atom&id=1',
      url: 'https://blog.example.org/exoplanet?ref=atom&id=1',
      title: 'Exoplanet Discovery',
      source: 'Dr. Vega',
      description: 'New world found orbiting nearby star.',
      publishedAt: '2026-12-14T15:00:00.000Z',
    },
    {
      id: 'https://www.cosmos.example.net/update',
      url: 'https://www.cosmos.example.net/update',
      title: 'Fallback Source Entry',
      source: 'cosmos.example.net',
      description: 'Updated mission timeline.',
      publishedAt: '2026-12-14T13:00:00.000Z',
    },
  ]);
  assert.equal(parseFeed(atomXml).length, 2);
});

test('fetchFeed auto-detects RSS and Atom from custom feed URLs', async () => {
  const atomXml = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Atom Story</title>
      <link rel="alternate" href="https://custom.example.com/atom-1" />
      <updated>2026-12-14T16:00:00Z</updated>
    </entry>
  </feed>`;

  const stories = await fetchFeed('https://custom.example.com/feed.atom', {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      text: async () => atomXml,
    }),
  });

  assert.equal(stories.length, 1);
  assert.equal(stories[0].title, 'Atom Story');
  assert.equal(stories[0].source, 'custom.example.com');
});

test('fetchFeed follows a single HTTPS redirect', async () => {
  const rssXml = `<rss><channel><item>
    <title>Redirect Story</title>
    <link>https://example.com/story</link>
  </item></channel></rss>`;

  const stories = await fetchFeed('https://feed.example.com/start', {
    fetchImpl: async (url) => {
      if (url === 'https://feed.example.com/start') {
        return {
          status: 302,
          ok: false,
          headers: { get: (name) => (String(name).toLowerCase() === 'location' ? 'https://feed.example.com/feed' : null) },
        };
      }
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => rssXml };
    },
  });

  assert.equal(stories.length, 1);
  assert.equal(stories[0].title, 'Redirect Story');
});

test('fetchFeed rejects redirects to insecure or internal URLs', async () => {
  await assert.rejects(
    fetchFeed('https://feed.example.com/start', {
      fetchImpl: async () => ({
        status: 302,
        ok: false,
        headers: { get: () => 'http://feed.example.com/feed' },
      }),
    }),
    /unsafe URL/i,
  );

  await assert.rejects(
    fetchFeed('https://169.254.169.254/feed', {
      fetchImpl: async () => {
        throw new Error('should not be called');
      },
    }),
    /internal/i,
  );
});

test('fetchFeed reads normal streaming bodies', async () => {
  const encoder = new TextEncoder();
  const chunks = [
    encoder.encode('<rss><channel><item><title>Streaming Story</title><link>https://example.com/stream</link></item></channel></rss>'),
  ];

  const stories = await fetchFeed('https://feed.example.com/stream', {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: {
        getReader() {
          let index = 0;
          return {
            read: async () => (index < chunks.length ? { done: false, value: chunks[index++] } : { done: true, value: undefined }),
            releaseLock: () => {},
          };
        },
      },
    }),
  });

  assert.equal(stories.length, 1);
  assert.equal(stories[0].title, 'Streaming Story');
});

test('fetchFeed rejects streaming responses larger than the feed limit', async () => {
  const chunks = [new Uint8Array(1_100_000), new Uint8Array(1_100_000)];
  let index = 0;

  await assert.rejects(
    fetchFeed('https://feed.example.com/big', {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: {
          getReader() {
            return {
              read: async () => (index < chunks.length ? { done: false, value: chunks[index++] } : { done: true, value: undefined }),
              releaseLock: () => {},
            };
          },
        },
      }),
    }),
    /too large/i,
  );
});

test('fetchNews merges custom feeds when Google and Bing fail, and tolerates custom feed failures', async () => {
  const atomXml = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Custom Atom Headline</title>
      <link rel="alternate" href="https://custom.example.org/story-1" />
      <published>2026-12-14T18:00:00Z</published>
      <author><name>Custom Source</name></author>
    </entry>
  </feed>`;

  const customOnly = await fetchNews('space', {
    customFeeds: [{ id: 'f1', url: 'https://custom.example.org/feed.atom' }],
    fetchImpl: async (url) => {
      if (url.startsWith('https://custom.example.org/')) {
        return { ok: true, status: 200, headers: { get: () => null }, text: async () => atomXml };
      }
      return { ok: false, status: 503, headers: { get: () => null } };
    },
  });

  assert.equal(customOnly.length, 1);
  assert.equal(customOnly[0].title, 'Custom Atom Headline');

  const googleXml = `<rss><channel><item>
    <title>Google Story</title>
    <link>https://google.example.com/story</link>
    <pubDate>Mon, 14 Dec 2026 17:00:00 GMT</pubDate>
  </item></channel></rss>`;

  const googleWithFailingCustom = await fetchNews('space', {
    customFeeds: ['https://broken.example.org/feed.xml'],
    fetchImpl: async (url) => {
      if (url.startsWith('https://news.google.com/')) {
        return { ok: true, status: 200, headers: { get: () => null }, text: async () => googleXml };
      }
      return { ok: false, status: 500, headers: { get: () => null } };
    },
  });

  assert.equal(googleWithFailingCustom.length, 1);
  assert.equal(googleWithFailingCustom[0].title, 'Google Story');
});
