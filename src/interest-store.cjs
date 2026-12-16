const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { isSafeArticleUrl } = require('./news-feed.cjs');

const MAX_CUSTOM_FEEDS_PER_INTEREST = 5;

function emptyState() {
  return { interests: [], activeId: null, savedStories: [] };
}

function addInterest(state, name, id = randomUUID()) {
  const cleanName = String(name ?? '').trim();
  if (!cleanName) throw new Error('Interest name cannot be empty.');
  if (state.interests.some((interest) => interest.id === id)) {
    throw new Error('Interest IDs must be unique.');
  }

  const interest = { id, name: cleanName, notes: '', customFeeds: [] };
  return {
    ...state,
    interests: [...state.interests, interest],
    activeId: id,
  };
}

function selectInterest(state, id) {
  if (!state.interests.some((interest) => interest.id === id)) {
    throw new Error('Selected interest does not exist.');
  }
  return { ...state, activeId: id };
}

function updateNotes(state, id, notes) {
  if (!state.interests.some((interest) => interest.id === id)) {
    throw new Error('Interest to update does not exist.');
  }
  return {
    ...state,
    interests: state.interests.map((interest) =>
      interest.id === id ? { ...interest, notes: String(notes ?? '') } : interest
    ),
  };
}

function renameInterest(state, id, name) {
  if (!state.interests.some((interest) => interest.id === id)) {
    throw new Error('Interest to rename does not exist.');
  }
  const cleanName = String(name ?? '').trim();
  if (!cleanName) throw new Error('Interest name cannot be empty.');
  if (state.interests.some((interest) => interest.id !== id && interest.name.toLowerCase() === cleanName.toLowerCase())) {
    throw new Error('Another interest already has that name.');
  }
  return {
    ...state,
    interests: state.interests.map((interest) =>
      interest.id === id ? { ...interest, name: cleanName } : interest
    ),
  };
}

function deleteInterest(state, id) {
  if (!state.interests.some((interest) => interest.id === id)) {
    throw new Error('Interest to delete does not exist.');
  }
  const interests = state.interests.filter((interest) => interest.id !== id);
  const savedStories = (Array.isArray(state.savedStories) ? state.savedStories : [])
    .filter((story) => story.interestId !== id);
  const activeId = state.activeId === id ? (interests[0]?.id ?? null) : state.activeId;
  return { ...state, interests, activeId, savedStories };
}

function saveStory(state, interestId, story) {
  if (!state.interests.some((interest) => interest.id === interestId)) {
    throw new Error('Interest for this story does not exist.');
  }
  const url = String(story?.url ?? '').trim();
  const title = String(story?.title ?? '').trim();
  if (!isSafeArticleUrl(url)) throw new Error('Only HTTPS stories can be saved.');
  if (!title) throw new Error('A story title is required.');

  const savedStories = Array.isArray(state.savedStories) ? state.savedStories : [];
  if (savedStories.some((saved) => saved.interestId === interestId && saved.url === url)) return state;
  const savedStory = {
    id: `${interestId}\u0000${url}`,
    url,
    title: title.slice(0, 400),
    source: String(story.source ?? '').slice(0, 120),
    description: String(story.description ?? '').slice(0, 1200),
    publishedAt: String(story.publishedAt ?? '').slice(0, 40),
    interestId,
  };
  return { ...state, savedStories: [...savedStories, savedStory] };
}

function removeSavedStory(state, interestId, url) {
  const savedStories = Array.isArray(state.savedStories) ? state.savedStories : [];
  return { ...state, savedStories: savedStories.filter((story) => story.interestId !== interestId || story.url !== url) };
}

function normalizeCustomFeedUrl(url) {
  if (typeof url !== 'string') {
    throw new Error('Custom feed URL must be a valid HTTPS URL.');
  }
  const cleanUrl = url.trim();
  if (!isSafeArticleUrl(cleanUrl)) {
    throw new Error('Custom feed URL must be a valid HTTPS URL without credentials.');
  }
  return new URL(cleanUrl).toString();
}

function normalizeCustomFeeds(rawFeeds) {
  if (!Array.isArray(rawFeeds)) return [];
  const seenIds = new Set();
  const seenUrls = new Set();
  const feeds = [];

  for (const feed of rawFeeds) {
    if (!feed || typeof feed.id !== 'string' || typeof feed.url !== 'string') continue;
    const id = feed.id.trim();
    const cleanUrl = feed.url.trim();
    if (!id || !isSafeArticleUrl(cleanUrl)) continue;
    const url = new URL(cleanUrl).toString();
    if (seenIds.has(id) || seenUrls.has(url)) continue;
    seenIds.add(id);
    seenUrls.add(url);
    feeds.push({ id, url });
    if (feeds.length >= MAX_CUSTOM_FEEDS_PER_INTEREST) break;
  }

  return feeds;
}

function addCustomFeed(state, interestId, url, feedId = randomUUID()) {
  if (typeof interestId !== 'string' || !state.interests.some((interest) => interest.id === interestId)) {
    throw new Error('Interest for this custom feed does not exist.');
  }
  const normalizedUrl = normalizeCustomFeedUrl(url);
  const targetInterest = state.interests.find((interest) => interest.id === interestId);
  const existingFeeds = Array.isArray(targetInterest.customFeeds) ? targetInterest.customFeeds : [];

  if (existingFeeds.some((feed) => feed.url === normalizedUrl)) {
    throw new Error('This custom feed is already added to this interest.');
  }
  if (existingFeeds.length >= MAX_CUSTOM_FEEDS_PER_INTEREST) {
    throw new Error(`You can add up to ${MAX_CUSTOM_FEEDS_PER_INTEREST} custom feeds per interest.`);
  }

  const nextFeed = { id: String(feedId), url: normalizedUrl };
  return {
    ...state,
    interests: state.interests.map((interest) =>
      interest.id === interestId
        ? { ...interest, customFeeds: [...existingFeeds, nextFeed] }
        : interest
    ),
  };
}

function removeCustomFeed(state, interestId, feedId) {
  if (typeof interestId !== 'string' || !state.interests.some((interest) => interest.id === interestId)) {
    throw new Error('Interest for this custom feed does not exist.');
  }
  if (typeof feedId !== 'string' || !feedId.trim()) {
    throw new Error('Custom feed ID is required.');
  }
  return {
    ...state,
    interests: state.interests.map((interest) => {
      if (interest.id !== interestId) return interest;
      const existingFeeds = Array.isArray(interest.customFeeds) ? interest.customFeeds : [];
      return {
        ...interest,
        customFeeds: existingFeeds.filter((feed) => feed.id !== feedId),
      };
    }),
  };
}

function normalizeState(value) {
  const rawInterests = Array.isArray(value?.interests) ? value.interests : [];
  const seenIds = new Set();
  const interests = rawInterests
    .filter((interest) => interest && typeof interest.id === 'string' && typeof interest.name === 'string')
    .map((interest) => ({
      id: interest.id,
      name: interest.name.trim(),
      notes: typeof interest.notes === 'string' ? interest.notes : '',
      customFeeds: normalizeCustomFeeds(interest.customFeeds),
    }))
    .filter((interest) => {
      if (!interest.id || !interest.name || seenIds.has(interest.id)) return false;
      seenIds.add(interest.id);
      return true;
    });
  const savedKeys = new Set();
  const savedStories = (Array.isArray(value?.savedStories) ? value.savedStories : [])
    .filter((story) => story && typeof story.url === 'string' && typeof story.title === 'string')
    .map((story) => ({
      id: `${typeof story.interestId === 'string' ? story.interestId : ''}\u0000${story.url}`,
      url: story.url,
      title: story.title.trim().slice(0, 400),
      source: typeof story.source === 'string' ? story.source.slice(0, 120) : '',
      description: typeof story.description === 'string' ? story.description.slice(0, 1200) : '',
      publishedAt: typeof story.publishedAt === 'string' ? story.publishedAt.slice(0, 40) : '',
      interestId: typeof story.interestId === 'string' ? story.interestId : '',
    }))
    .filter((story) => {
      if (!story.title || !isSafeArticleUrl(story.url)) return false;
      const key = `${story.interestId}\u0000${story.url}`;
      if (savedKeys.has(key)) return false;
      savedKeys.add(key);
      return true;
    });
  const activeId = interests.some((interest) => interest.id === value?.activeId)
    ? value.activeId
    : (interests[0]?.id ?? null);
  return { interests, activeId, savedStories };
}

async function loadState(filePath) {
  try {
    const contents = await fs.readFile(filePath, 'utf8');
    return normalizeState(JSON.parse(contents));
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    if (error instanceof SyntaxError) {
      const backup = `${filePath}.corrupt.${Date.now()}`;
      await fs.rename(filePath, backup).catch(() => {});
      return emptyState();
    }
    throw error;
  }
}

async function saveState(filePath, state) {
  const normalized = normalizeState(state);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(normalized, null, 2), 'utf8');
  await fs.rename(tempPath, filePath);
  return normalized;
}

module.exports = {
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
};
