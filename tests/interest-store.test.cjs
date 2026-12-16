const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  MAX_CUSTOM_FEEDS_PER_INTEREST,
  addCustomFeed,
  addInterest,
  deleteInterest,
  emptyState,
  loadState,
  normalizeState,
  removeCustomFeed,
  removeSavedStory,
  renameInterest,
  saveState,
  saveStory,
  selectInterest,
  updateNotes,
} = require('../src/interest-store.cjs');

test('adding an interest trims its name and selects its new tab', () => {
  const initial = emptyState();
  const next = addInterest(initial, '  Astronomy  ', 'interest-1');

  assert.deepEqual(next, {
    interests: [{ id: 'interest-1', name: 'Astronomy', notes: '', customFeeds: [] }],
    activeId: 'interest-1',
    savedStories: [],
  });
  assert.deepEqual(initial, { interests: [], activeId: null, savedStories: [] });
});

test('switching interests activates the selected tab without changing either interest', () => {
  const first = addInterest(emptyState(), 'Art', 'art');
  const state = addInterest(first, 'Space', 'space');
  const selected = selectInterest(state, 'art');

  assert.equal(selected.activeId, 'art');
  assert.deepEqual(selected.interests, state.interests);
  assert.equal(state.activeId, 'space');
});

test('notes belong only to the interest whose tab is being edited', () => {
  const first = addInterest(emptyState(), 'Art', 'art');
  const second = addInterest(first, 'Space', 'space');
  const updated = updateNotes(second, 'art', 'Sketch ideas');

  assert.equal(updated.interests[0].notes, 'Sketch ideas');
  assert.equal(updated.interests[1].notes, '');
  assert.equal(second.interests[0].notes, '');
});

test('interests, notes, and saved stories survive saving and loading', async (t) => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'your-os-test-'));
  t.after(() => fs.rm(tempDir, { recursive: true, force: true }));
  const filePath = path.join(tempDir, 'interests.json');
  const stateWithNotes = updateNotes(addInterest(emptyState(), 'Birding', 'birds'), 'birds', 'Try the marsh trail');
  const state = saveStory(stateWithNotes, 'birds', {
    url: 'https://news.google.com/articles/birding',
    title: 'Bird migration begins',
    source: 'Example News',
    description: 'A saved story.',
    publishedAt: '2026-12-13T11:00:00.000Z',
  });

  await saveState(filePath, state);
  assert.deepEqual(await loadState(filePath), state);
});

test('saved stories can be removed without deleting their interest', () => {
  const state = addInterest(emptyState(), 'Astronomy', 'astro');
  const story = {
    id: 'https://news.google.com/articles/one',
    url: 'https://news.google.com/articles/one',
    title: 'A new space telescope',
    source: 'Example News',
    description: 'A short summary.',
    publishedAt: '2026-12-13T11:00:00.000Z',
  };

  const saved = saveStory(state, 'astro', story);
  assert.equal(saved.savedStories.length, 1);
  assert.equal(saved.savedStories[0].interestId, 'astro');
  const removed = removeSavedStory(saved, 'astro', story.url);
  assert.deepEqual(removed.savedStories, []);
  assert.equal(removed.interests[0].name, 'Astronomy');
});

test('renaming an interest updates its tab but not its saved stories', () => {
  const state = addInterest(addInterest(emptyState(), 'Art', 'art'), 'Astronomy', 'astro');
  const renamed = renameInterest(state, 'astro', '  Space science  ');
  const saved = saveStory(renamed, 'astro', {
    url: 'https://example.com/space',
    title: 'Space news',
  });

  assert.equal(renamed.interests.find((interest) => interest.id === 'astro').name, 'Space science');
  assert.equal(saved.savedStories[0].interestId, 'astro');
  assert.throws(() => renameInterest(state, 'astro', 'Art'), /already has that name/i);
  assert.throws(() => renameInterest(state, 'astro', ''), /cannot be empty/i);
});

test('deleting an interest removes its saved stories and clears its active tab', () => {
  const first = addInterest(emptyState(), 'Art', 'art');
  const second = addInterest(first, 'Space', 'space');
  const saved = saveStory(second, 'space', {
    url: 'https://example.com/space',
    title: 'Space news',
  });
  const deleted = deleteInterest(saved, 'space');

  assert.deepEqual(deleted.interests.map((interest) => interest.id), ['art']);
  assert.deepEqual(deleted.savedStories, []);
  assert.equal(deleted.activeId, 'art');
  assert.throws(() => deleteInterest(saved, 'missing'), /does not exist/i);
});

test('saved stories are independent per interest when the URL repeats', () => {
  const both = addInterest(addInterest(emptyState(), 'Art', 'art'), 'Space', 'space');
  const story = { url: 'https://example.com/same', title: 'Same article' };

  const savedForArt = saveStory(both, 'art', story);
  const savedForSpace = saveStory(savedForArt, 'space', story);
  assert.equal(savedForSpace.savedStories.length, 2);
  assert.deepEqual(savedForSpace.savedStories.map((saved) => saved.interestId), ['art', 'space']);

  const removed = removeSavedStory(savedForSpace, 'space', story.url);
  assert.equal(removed.savedStories.length, 1);
  assert.equal(removed.savedStories[0].interestId, 'art');
});

test('corrupt state files are backed up and replaced with an empty state', async (t) => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'your-os-test-'));
  t.after(() => fs.rm(tempDir, { recursive: true, force: true }));
  const filePath = path.join(tempDir, 'interests.json');
  await fs.writeFile(filePath, '{ this is not json', 'utf8');

  assert.deepEqual(await loadState(filePath), emptyState());
  const backups = (await fs.readdir(tempDir)).filter((name) => name.includes('.corrupt.'));
  assert.equal(backups.length, 1);
});

test('normalizeState preserves existing interests and notes when savedStories is absent', () => {
  const legacy = {
    interests: [
      { id: 'astro', name: '  Astronomy  ', notes: 'Check telescope times' },
      { id: 'astro', name: 'Duplicate', notes: 'Ignored' },
      { id: '', name: 'Invalid', notes: '' },
    ],
    activeId: 'missing-id',
  };

  assert.deepEqual(normalizeState(legacy), {
    interests: [{ id: 'astro', name: 'Astronomy', notes: 'Check telescope times', customFeeds: [] }],
    activeId: 'astro',
    savedStories: [],
  });
});

test('saveStory deduplicates per interest and rejects unsafe URLs or missing interests', () => {
  const both = addInterest(addInterest(emptyState(), 'Art', 'art'), 'Space', 'space');
  const story = {
    url: 'https://example.com/launch',
    title: 'Rocket launch',
    source: 'Space Wire',
  };

  const savedOnce = saveStory(both, 'art', story);
  const savedTwice = saveStory(savedOnce, 'art', story);
  assert.equal(savedTwice.savedStories.length, 1);

  const savedPerInterest = saveStory(savedTwice, 'space', story);
  assert.equal(savedPerInterest.savedStories.length, 2);
  assert.deepEqual(savedPerInterest.savedStories.map((saved) => saved.interestId), ['art', 'space']);

  assert.throws(() => saveStory(both, 'unknown', story), /does not exist/i);
  assert.throws(() => saveStory(both, 'art', { url: 'http://example.com/launch', title: 'Insecure' }), /HTTPS/i);
});

test('addCustomFeed validates HTTPS URLs, rejects duplicates and missing interests, and enforces limit', () => {
  let state = addInterest(emptyState(), 'Space', 'space');
  state = addCustomFeed(state, 'space', '  https://example.com/feed.xml  ', 'feed-1');

  assert.deepEqual(state.interests[0].customFeeds, [
    { id: 'feed-1', url: 'https://example.com/feed.xml' },
  ]);

  assert.throws(() => addCustomFeed(state, 'space', 'https://example.com/feed.xml'), /already added/i);
  assert.throws(() => addCustomFeed(state, 'space', 'http://example.com/feed.xml'), /HTTPS/i);
  const credentialedFeedUrl = new URL('https://example.com/feed.xml');
  credentialedFeedUrl.username = 'fake-user';
  credentialedFeedUrl.password = 'x'.repeat(12);
  assert.throws(() => addCustomFeed(state, 'space', credentialedFeedUrl.toString()), /HTTPS/i);
  assert.throws(() => addCustomFeed(state, 'space', 123), /HTTPS/i);
  assert.throws(() => addCustomFeed(state, 'missing', 'https://example.com/other.xml'), /does not exist/i);
  assert.throws(() => addCustomFeed(state, null, 'https://example.com/other.xml'), /does not exist/i);

  for (let i = 2; i <= MAX_CUSTOM_FEEDS_PER_INTEREST; i += 1) {
    state = addCustomFeed(state, 'space', `https://example.com/feed-${i}.xml`, `feed-${i}`);
  }
  assert.equal(state.interests[0].customFeeds.length, MAX_CUSTOM_FEEDS_PER_INTEREST);
  assert.throws(() => addCustomFeed(state, 'space', 'https://example.com/feed-6.xml'), /up to 5/i);
});

test('removeCustomFeed removes the matching feed and validates interestId', () => {
  let state = addInterest(emptyState(), 'Space', 'space');
  state = addCustomFeed(state, 'space', 'https://example.com/a.xml', 'feed-a');
  state = addCustomFeed(state, 'space', 'https://example.com/b.xml', 'feed-b');

  const updated = removeCustomFeed(state, 'space', 'feed-a');
  assert.deepEqual(updated.interests[0].customFeeds, [
    { id: 'feed-b', url: 'https://example.com/b.xml' },
  ]);
  assert.throws(() => removeCustomFeed(state, 'missing', 'feed-a'), /does not exist/i);
  assert.throws(() => removeCustomFeed(state, 'space', ''), /required/i);
});

test('normalizeState preserves valid customFeeds and drops invalid or duplicate entries', () => {
  const normalized = normalizeState({
    interests: [
      {
        id: 'space',
        name: 'Space',
        customFeeds: [
          { id: 'f1', url: 'https://example.com/rss.xml' },
          { id: 'f2', url: 'https://example.com/rss.xml' },
          { id: 'f1', url: 'https://example.com/other.xml' },
          { id: 'f3', url: 'http://insecure.example.com/rss.xml' },
          { id: '', url: 'https://example.com/no-id.xml' },
          { id: 'f4', url: 'https://example.com/atom.xml' },
        ],
      },
    ],
    activeId: 'space',
  });

  assert.deepEqual(normalized.interests[0].customFeeds, [
    { id: 'f1', url: 'https://example.com/rss.xml' },
    { id: 'f4', url: 'https://example.com/atom.xml' },
  ]);
});

test('customFeeds survive saving and loading', async (t) => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'your-os-custom-feeds-'));
  t.after(() => fs.rm(tempDir, { recursive: true, force: true }));
  const filePath = path.join(tempDir, 'interests.json');

  let state = addInterest(emptyState(), 'Space', 'space');
  state = addCustomFeed(state, 'space', 'https://example.com/space.atom', 'feed-1');

  await saveState(filePath, state);
  assert.deepEqual(await loadState(filePath), state);
});
