const homeButton = document.getElementById('home-button');
const tabsElement = document.getElementById('interest-tabs');
const interestCount = document.getElementById('interest-count');
const addInterestButton = document.getElementById('add-interest-button');
const addInterestForm = document.getElementById('add-interest-form');
const newInterestName = document.getElementById('new-interest-name');
const cancelAddButton = document.getElementById('cancel-add-button');
const firstInterestButton = document.getElementById('first-interest-button');
const emptyStateElement = document.getElementById('empty-state');
const homepageElement = document.getElementById('homepage');
const homeNewInterestButton = document.getElementById('home-new-interest-button');
const spacesCount = document.getElementById('spaces-count');
const refreshHighlightsButton = document.getElementById('refresh-highlights-button');
const spacesGrid = document.getElementById('spaces-grid');
const workspaceElement = document.getElementById('interest-workspace');
const interestTitle = document.getElementById('interest-title');
const interestKicker = document.getElementById('interest-kicker');
const refreshButton = document.getElementById('refresh-button');
const lastRefresh = document.getElementById('last-refresh');
const latestFilterButton = document.getElementById('latest-filter');
const savedFilterButton = document.getElementById('saved-filter');
const savedCount = document.getElementById('saved-count');
const feedSearch = document.getElementById('feed-search');
const feedLoading = document.getElementById('feed-loading');
const feedError = document.getElementById('feed-error');
const feedErrorText = document.getElementById('feed-error-text');
const retryButton = document.getElementById('retry-button');
const feedEmpty = document.getElementById('feed-empty');
const feedEmptyTitle = document.getElementById('feed-empty-title');
const feedEmptyText = document.getElementById('feed-empty-text');
const storyList = document.getElementById('story-list');
const renameInterestButton = document.getElementById('rename-interest-button');
const deleteInterestButton = document.getElementById('delete-interest-button');
const renameInterestForm = document.getElementById('rename-interest-form');
const renameInterestInput = document.getElementById('rename-interest-input');
const cancelRenameButton = document.getElementById('cancel-rename-button');
const customFeedsPanel = document.getElementById('custom-feeds-panel');
const customFeedsCount = document.getElementById('custom-feeds-count');
const customFeedForm = document.getElementById('custom-feed-form');
const customFeedUrlInput = document.getElementById('custom-feed-url');
const addCustomFeedButton = document.getElementById('add-custom-feed-button');
const cancelCustomFeedButton = document.getElementById('cancel-custom-feed-button');
const customFeedsEmpty = document.getElementById('custom-feeds-empty');
const customFeedsList = document.getElementById('custom-feeds-list');
const toast = document.getElementById('toast');

const tabColors = ['#7cf5c8', '#f6d38b', '#a78bfa', '#f472b6', '#67e8f9'];
let state = { interests: [], activeId: null, savedStories: [] };
let currentView = 'home';
let activeFilter = 'latest';
let searchQuery = '';
const feedCache = new Map();

let toastTimer = null;

function activeInterest() {
  return state.interests.find((interest) => interest.id === state.activeId) ?? null;
}

function getFeedEntry(interestId) {
  if (!feedCache.has(interestId)) {
    feedCache.set(interestId, {
      stories: [],
      fetchedAt: null,
      loading: false,
      error: null,
      requestId: 0,
    });
  }
  return feedCache.get(interestId);
}

function savedStoriesForInterest(interestId) {
  const saved = Array.isArray(state.savedStories) ? state.savedStories : [];
  return saved.filter((story) => story.interestId === interestId);
}

function isStorySaved(interestId, url) {
  const saved = Array.isArray(state.savedStories) ? state.savedStories : [];
  return saved.some((story) => story.interestId === interestId && story.url === url);
}

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4500);
}

function formatRefreshTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return 'Not refreshed yet';
  return `Updated ${new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)}`;
}

function formatPublishedAt(value) {
  if (!value) return '';
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return '';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

function filterStories(stories, query) {
  const needle = String(query ?? '').trim().toLowerCase();
  if (!needle) return stories;
  return stories.filter((story) => {
    const haystack = `${story.title ?? ''} ${story.source ?? ''} ${story.description ?? ''}`.toLowerCase();
    return haystack.includes(needle);
  });
}

function renderTabs() {
  tabsElement.replaceChildren();
  state.interests.forEach((interest, index) => {
    const isSelected = currentView === 'feed' && interest.id === state.activeId;
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'interest-tab';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(isSelected));
    tab.tabIndex = isSelected || (currentView === 'home' && index === 0) ? 0 : -1;
    tab.style.setProperty('--tab-color', tabColors[index % tabColors.length]);
    tab.setAttribute('aria-label', `${interest.name} interest tab`);

    const dot = document.createElement('span');
    dot.className = 'tab-dot';
    dot.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = 'tab-name';
    name.textContent = interest.name;
    tab.append(dot, name);
    tab.addEventListener('click', () => activateInterest(interest.id));
    tabsElement.append(tab);
  });

  interestCount.textContent = state.interests.length === 1
    ? '1 space'
    : `${state.interests.length} spaces`;
}

function createStoryCard(story, interestId) {
  const card = document.createElement('article');
  card.className = 'story-card';
  card.setAttribute('role', 'listitem');

  const meta = document.createElement('div');
  meta.className = 'story-meta';

  const source = document.createElement('span');
  source.className = 'story-source';
  source.textContent = story.source || 'News';
  meta.append(source);

  const published = formatPublishedAt(story.publishedAt);
  if (published) {
    const separator = document.createElement('span');
    separator.className = 'story-meta-separator';
    separator.setAttribute('aria-hidden', 'true');
    separator.textContent = '·';

    const time = document.createElement('time');
    time.className = 'story-time';
    time.dateTime = story.publishedAt;
    time.textContent = published;
    meta.append(separator, time);
  }

  const titleButton = document.createElement('button');
  titleButton.type = 'button';
  titleButton.className = 'story-title-button';
  titleButton.textContent = story.title;
  titleButton.addEventListener('click', () => { void openStoryUrl(story.url); });

  const heading = document.createElement('h2');
  heading.className = 'story-title';
  heading.append(titleButton);

  card.append(meta, heading);

  if (story.description) {
    const description = document.createElement('p');
    description.className = 'story-description';
    description.textContent = story.description;
    card.append(description);
  }

  const actions = document.createElement('div');
  actions.className = 'story-actions';

  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.className = 'story-action-button story-open-button';
  openButton.textContent = 'Read story';
  openButton.addEventListener('click', () => { void openStoryUrl(story.url); });

  const saved = isStorySaved(interestId, story.url);
  const saveButton = document.createElement('button');
  saveButton.type = 'button';
  saveButton.className = saved ? 'story-action-button story-save-button is-saved' : 'story-action-button story-save-button';
  saveButton.setAttribute('aria-pressed', String(saved));
  if (activeFilter === 'saved') {
    saveButton.textContent = 'Remove';
  } else {
    saveButton.textContent = saved ? 'Saved' : 'Save';
  }
  saveButton.addEventListener('click', () => {
    void toggleSavedStory(interestId, story, saveButton);
  });

  actions.append(openButton, saveButton);
  card.append(actions);
  return card;
}

function renderFeed(interest) {
  const entry = getFeedEntry(interest.id);
  const interestSaved = savedStoriesForInterest(interest.id);

  savedCount.textContent = String(interestSaved.length);
  latestFilterButton.classList.toggle('is-active', activeFilter === 'latest');
  latestFilterButton.setAttribute('aria-pressed', String(activeFilter === 'latest'));
  savedFilterButton.classList.toggle('is-active', activeFilter === 'saved');
  savedFilterButton.setAttribute('aria-pressed', String(activeFilter === 'saved'));

  refreshButton.disabled = entry.loading;
  lastRefresh.textContent = entry.loading ? 'Refreshing…' : formatRefreshTime(entry.fetchedAt);

  if (activeFilter === 'saved') {
    feedLoading.hidden = true;
    feedError.hidden = true;

    const filtered = filterStories(interestSaved, searchQuery);
    storyList.replaceChildren();
    if (!filtered.length) {
      feedEmpty.hidden = false;
      if (searchQuery.trim()) {
        feedEmptyTitle.textContent = 'No matching saved stories';
        feedEmptyText.textContent = 'Try a different search term or clear the filter.';
      } else {
        feedEmptyTitle.textContent = 'No saved stories yet';
        feedEmptyText.textContent = 'Save stories from Latest to keep them handy here.';
      }
      return;
    }

    feedEmpty.hidden = true;
    storyList.append(...filtered.map((story) => createStoryCard(story, interest.id)));
    return;
  }

  feedLoading.hidden = !entry.loading;
  if (entry.error && !entry.loading) {
    feedError.hidden = false;
    feedErrorText.textContent = entry.error;
  } else {
    feedError.hidden = true;
  }

  if (entry.loading && !entry.stories.length) {
    feedEmpty.hidden = true;
    storyList.replaceChildren();
    return;
  }

  if (entry.error && !entry.stories.length) {
    feedEmpty.hidden = true;
    storyList.replaceChildren();
    return;
  }

  const filtered = filterStories(entry.stories, searchQuery);
  storyList.replaceChildren();
  if (!filtered.length && !entry.loading) {
    feedEmpty.hidden = false;
    if (searchQuery.trim()) {
      feedEmptyTitle.textContent = 'No matching stories';
      feedEmptyText.textContent = 'Try a different search term or clear the filter.';
    } else {
      feedEmptyTitle.textContent = 'No stories yet';
      feedEmptyText.textContent = 'Try refreshing this interest.';
    }
    return;
  }

  feedEmpty.hidden = true;
  storyList.append(...filtered.map((story) => createStoryCard(story, interest.id)));
}

function createSpaceCard(interest, index) {
  const entry = getFeedEntry(interest.id);
  const savedTotal = savedStoriesForInterest(interest.id).length;

  const card = document.createElement('article');
  card.className = 'space-card';
  card.setAttribute('role', 'listitem');
  card.style.setProperty('--tab-color', tabColors[index % tabColors.length]);

  const header = document.createElement('div');
  header.className = 'space-card-header';

  const identity = document.createElement('div');
  identity.className = 'space-card-identity';

  const dot = document.createElement('span');
  dot.className = 'tab-dot';
  dot.setAttribute('aria-hidden', 'true');

  const title = document.createElement('h3');
  title.className = 'space-card-title';
  title.textContent = interest.name;

  identity.append(dot, title);

  const savedBadge = document.createElement('span');
  savedBadge.className = 'space-saved-count';
  savedBadge.textContent = `${savedTotal} saved`;

  header.append(identity, savedBadge);

  const body = document.createElement('div');
  body.className = 'space-card-body';

  if (entry.loading) {
    const loading = document.createElement('div');
    loading.className = 'space-card-loading';

    const spinner = document.createElement('span');
    spinner.className = 'loading-spinner';
    spinner.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.textContent = entry.stories.length ? 'Refreshing highlight…' : 'Loading latest headline…';

    loading.append(spinner, label);
    body.append(loading);
  } else if (entry.error) {
    const errorBox = document.createElement('div');
    errorBox.className = 'space-card-error';

    const errorTitle = document.createElement('strong');
    errorTitle.textContent = 'Couldn’t load highlight';

    const errorText = document.createElement('p');
    errorText.textContent = entry.error;

    errorBox.append(errorTitle, errorText);
    body.append(errorBox);
  } else if (entry.stories.length > 0) {
    const latest = entry.stories[0];

    const headline = document.createElement('p');
    headline.className = 'space-card-headline';
    headline.textContent = latest.title;

    const meta = document.createElement('div');
    meta.className = 'space-card-meta';

    const source = document.createElement('span');
    source.className = 'story-source';
    source.textContent = latest.source || 'News';
    meta.append(source);

    const published = formatPublishedAt(latest.publishedAt);
    if (published) {
      const separator = document.createElement('span');
      separator.className = 'story-meta-separator';
      separator.setAttribute('aria-hidden', 'true');
      separator.textContent = '·';

      const time = document.createElement('time');
      time.className = 'story-time';
      time.dateTime = latest.publishedAt;
      time.textContent = published;
      meta.append(separator, time);
    }

    body.append(headline, meta);
  } else {
    const emptyBox = document.createElement('div');
    emptyBox.className = 'space-card-empty';

    const emptyTitle = document.createElement('strong');
    emptyTitle.textContent = 'No headlines yet';

    const emptyText = document.createElement('span');
    emptyText.textContent = 'Open the feed to refresh';

    emptyBox.append(emptyTitle, emptyText);
    body.append(emptyBox);
  }

  const actions = document.createElement('div');
  actions.className = 'space-card-actions';

  const openButton = document.createElement('button');
  openButton.type = 'button';
  openButton.className = 'space-open-button';
  openButton.setAttribute('aria-label', `Open feed for ${interest.name}`);
  openButton.textContent = 'Open feed ';
  const arrow = document.createElement('span');
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '→';
  openButton.append(arrow);
  openButton.addEventListener('click', () => { void activateInterest(interest.id); });

  actions.append(openButton);

  if (entry.error && !entry.loading) {
    const retryCardButton = document.createElement('button');
    retryCardButton.type = 'button';
    retryCardButton.className = 'quiet-button space-retry-button';
    retryCardButton.setAttribute('aria-label', `Retry loading ${interest.name}`);
    retryCardButton.textContent = 'Retry';
    retryCardButton.addEventListener('click', () => {
      void loadFeedForInterest(interest, { force: true });
    });
    actions.append(retryCardButton);
  }

  card.append(header, body, actions);
  card.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('button, a, input')) return;
    void activateInterest(interest.id);
  });

  return card;
}

function renderHomepage({ fetchMissing = false } = {}) {
  const countLabel = state.interests.length === 1
    ? '1 space'
    : `${state.interests.length} spaces`;
  spacesCount.textContent = countLabel;

  const anyLoading = state.interests.some((interest) => getFeedEntry(interest.id).loading);
  refreshHighlightsButton.disabled = state.interests.length === 0 || anyLoading;

  spacesGrid.replaceChildren(...state.interests.map((interest, index) => createSpaceCard(interest, index)));

  if (fetchMissing) {
    state.interests.forEach((interest) => {
      const entry = getFeedEntry(interest.id);
      if (!entry.fetchedAt && !entry.loading && !entry.error && !entry.stories.length) {
        void loadFeedForInterest(interest);
      }
    });
  }
}

function renderTopbar() {
  const hasInterests = state.interests.length > 0;
  homeButton.hidden = !hasInterests;
  const isHome = hasInterests && currentView === 'home';
  homeButton.classList.toggle('is-active', isHome);
  if (isHome) {
    homeButton.setAttribute('aria-current', 'page');
  } else {
    homeButton.removeAttribute('aria-current');
  }
}

function renderCustomFeeds(interest) {
  const feeds = Array.isArray(interest?.customFeeds) ? interest.customFeeds : [];
  customFeedsCount.textContent = String(feeds.length);
  customFeedsList.replaceChildren();
  customFeedsEmpty.hidden = feeds.length > 0;

  const atLimit = feeds.length >= 5;
  customFeedUrlInput.disabled = atLimit;
  addCustomFeedButton.disabled = atLimit;

  feeds.forEach((feed) => {
    const item = document.createElement('li');
    item.className = 'custom-feed-item';

    const urlText = document.createElement('span');
    urlText.className = 'custom-feed-url';
    urlText.textContent = feed.url;
    urlText.title = feed.url;

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'danger-button custom-feed-remove';
    removeButton.textContent = 'Remove';
    removeButton.addEventListener('click', () => {
      void removeCustomFeedForInterest(interest.id, feed.id, removeButton);
    });

    item.append(urlText, removeButton);
    customFeedsList.append(item);
  });
}

function renderWorkspace() {
  const interest = activeInterest();
  if (!interest) {
    interestTitle.textContent = '';
    customFeedsCount.textContent = '0';
    customFeedsList.replaceChildren();
    customFeedsEmpty.hidden = false;
    storyList.replaceChildren();
    feedLoading.hidden = true;
    feedError.hidden = true;
    feedEmpty.hidden = true;
    return;
  }

  interestTitle.textContent = interest.name;
  interestKicker.textContent = `LIVE INTEREST FEED  /  ${String(interest.name).toUpperCase()}`;

  renderCustomFeeds(interest);
  renderFeed(interest);

  const entry = getFeedEntry(interest.id);
  if (!entry.fetchedAt && !entry.loading && !entry.error) {
    void loadFeedForInterest(interest);
  }
}

function render() {
  renderTabs();
  renderTopbar();

  if (state.interests.length === 0) {
    emptyStateElement.hidden = false;
    homepageElement.hidden = true;
    workspaceElement.hidden = true;
    renderWorkspace();
    return;
  }

  if (currentView === 'home' || !activeInterest()) {
    currentView = 'home';
    emptyStateElement.hidden = true;
    homepageElement.hidden = false;
    workspaceElement.hidden = true;
    renderHomepage({ fetchMissing: true });
    return;
  }

  emptyStateElement.hidden = true;
  homepageElement.hidden = true;
  workspaceElement.hidden = false;
  renderWorkspace();
}

async function loadFeedForInterest(interest, { force = false } = {}) {
  if (!interest) return;
  const entry = getFeedEntry(interest.id);
  if (entry.loading && !force) return;

  const requestId = entry.requestId + 1;
  entry.requestId = requestId;
  entry.loading = true;
  entry.error = null;
  if (currentView === 'feed' && activeInterest()?.id === interest.id) renderFeed(interest);
  else if (currentView === 'home') renderHomepage();

  try {
    const customFeeds = Array.isArray(interest.customFeeds) ? interest.customFeeds : [];
    const stories = await window.yourOS.fetchNews(interest.name, customFeeds);
    if (entry.requestId !== requestId) return;
    entry.stories = Array.isArray(stories) ? stories : [];
    entry.fetchedAt = new Date();
    entry.error = null;
  } catch (error) {
    if (entry.requestId !== requestId) return;
    entry.error = error?.message || 'Check your connection and try again.';
  } finally {
    if (entry.requestId === requestId) {
      entry.loading = false;
      const current = activeInterest();
      if (currentView === 'feed' && current?.id === interest.id) renderFeed(current);
      else if (currentView === 'home') renderHomepage();
    }
  }
}

async function openStoryUrl(url) {
  try {
    await window.yourOS.openStory(url);
  } catch (error) {
    showToast(`Could not open story. ${error.message}`);
  }
}

async function toggleSavedStory(interestId, story, button) {
  button.disabled = true;
  try {
    if (isStorySaved(interestId, story.url)) {
      state = await window.yourOS.removeSavedStory(interestId, story.url);
    } else {
      state = await window.yourOS.saveStory(interestId, story);
    }
    const current = activeInterest();
    if (current) renderFeed(current);
  } catch (error) {
    showToast(`Could not update saved stories. ${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function removeCustomFeedForInterest(interestId, feedId, button) {
  button.disabled = true;
  try {
    state = await window.yourOS.removeCustomFeed(interestId, feedId);
    feedCache.delete(interestId);
    showToast('Custom feed removed.');
    render();
  } catch (error) {
    showToast(`Could not remove custom feed. ${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function submitCustomFeed(event) {
  event.preventDefault();
  const interest = activeInterest();
  if (!interest) return;
  const url = customFeedUrlInput.value.trim();
  if (!url) {
    customFeedUrlInput.focus();
    return;
  }

  addCustomFeedButton.disabled = true;
  try {
    state = await window.yourOS.addCustomFeed(interest.id, url);
    feedCache.delete(interest.id);
    customFeedUrlInput.value = '';
    showToast('Custom feed added.');
    render();
  } catch (error) {
    showToast(`Could not add custom feed. ${error.message}`);
    customFeedUrlInput.focus();
  } finally {
    addCustomFeedButton.disabled = (activeInterest()?.customFeeds?.length ?? 0) >= 5;
  }
}

function cancelCustomFeedForm() {
  customFeedUrlInput.value = '';
  customFeedsPanel.open = false;
}

function openRenameForm() {
  const interest = activeInterest();
  if (!interest) return;
  renameInterestInput.value = interest.name;
  renameInterestForm.hidden = false;
  renameInterestButton.setAttribute('aria-expanded', 'true');
  renameInterestInput.focus();
  renameInterestInput.select();
}

function closeRenameForm() {
  renameInterestForm.hidden = true;
  renameInterestButton.setAttribute('aria-expanded', 'false');
  renameInterestInput.value = '';
}

async function submitRename(event) {
  event.preventDefault();
  const interest = activeInterest();
  const name = renameInterestInput.value.trim();
  if (!interest) return;
  if (!name) {
    renameInterestInput.focus();
    return;
  }
  try {
    state = await window.yourOS.renameInterest(interest.id, name);
    if (interest.name !== name) {
      feedCache.delete(interest.id);
    }
    closeRenameForm();
    render();
  } catch (error) {
    showToast(`Could not rename this interest. ${error.message}`);
  }
}

async function deleteActiveInterest() {
  const interest = activeInterest();
  if (!interest) return;
  if (!window.confirm(`Delete “${interest.name}”? Saved stories from this interest will also be removed.`)) return;
  try {
    state = await window.yourOS.deleteInterest(interest.id);
    feedCache.delete(interest.id);
    currentView = 'home';
    activeFilter = 'latest';
    searchQuery = '';
    feedSearch.value = '';
    closeRenameForm();
    render();
  } catch (error) {
    showToast(`Could not delete this interest. ${error.message}`);
  }
}

function openComposer() {
  addInterestForm.hidden = false;
  addInterestButton.setAttribute('aria-expanded', 'true');
  newInterestName.focus();
}

function closeComposer() {
  addInterestForm.hidden = true;
  addInterestButton.setAttribute('aria-expanded', 'false');
  newInterestName.value = '';
}

async function activateInterest(id) {
  try {
    state = await window.yourOS.selectInterest(id);
    currentView = 'feed';
    closeRenameForm();
    render();
  } catch (error) {
    showToast(`Could not switch tabs. ${error.message}`);
  }
}

function goHome() {
  if (currentView === 'home') return;
  currentView = 'home';
  closeRenameForm();
  render();
}

homeButton.addEventListener('click', goHome);
homeNewInterestButton.addEventListener('click', openComposer);
refreshHighlightsButton.addEventListener('click', () => {
  state.interests.forEach((interest) => {
    void loadFeedForInterest(interest, { force: true });
  });
});

addInterestButton.addEventListener('click', () => {
  if (addInterestForm.hidden) openComposer();
  else newInterestName.focus();
});

firstInterestButton.addEventListener('click', openComposer);
cancelAddButton.addEventListener('click', closeComposer);
renameInterestButton.addEventListener('click', openRenameForm);
deleteInterestButton.addEventListener('click', deleteActiveInterest);
cancelRenameButton.addEventListener('click', closeRenameForm);
renameInterestForm.addEventListener('submit', submitRename);
customFeedForm.addEventListener('submit', submitCustomFeed);
cancelCustomFeedButton.addEventListener('click', cancelCustomFeedForm);

addInterestForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = newInterestName.value.trim();
  if (!name) {
    newInterestName.focus();
    return;
  }

  try {
    state = await window.yourOS.addInterest(name);
    currentView = 'home';
    activeFilter = 'latest';
    searchQuery = '';
    feedSearch.value = '';
    closeComposer();
    render();
  } catch (error) {
    showToast(`Could not add that interest. ${error.message}`);
    newInterestName.focus();
  }
});

newInterestName.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeComposer();
});

refreshButton.addEventListener('click', () => {
  const interest = activeInterest();
  if (interest) void loadFeedForInterest(interest, { force: true });
});

retryButton.addEventListener('click', () => {
  const interest = activeInterest();
  if (interest) void loadFeedForInterest(interest, { force: true });
});

latestFilterButton.addEventListener('click', () => {
  if (activeFilter === 'latest') return;
  activeFilter = 'latest';
  const interest = activeInterest();
  if (interest) renderFeed(interest);
});

savedFilterButton.addEventListener('click', () => {
  if (activeFilter === 'saved') return;
  activeFilter = 'saved';
  const interest = activeInterest();
  if (interest) renderFeed(interest);
});

feedSearch.addEventListener('input', () => {
  searchQuery = feedSearch.value;
  const interest = activeInterest();
  if (interest) renderFeed(interest);
});

feedSearch.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && feedSearch.value) {
    feedSearch.value = '';
    searchQuery = '';
    const interest = activeInterest();
    if (interest) renderFeed(interest);
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  const isEditable = target instanceof HTMLElement && (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
  if (isEditable || currentView !== 'feed' || workspaceElement.hidden) return;
  event.preventDefault();
  feedSearch.focus();
});

tabsElement.addEventListener('keydown', (event) => {
  const tabs = [...tabsElement.querySelectorAll('[role="tab"]')];
  if (!tabs.length) return;
  const activeIndex = tabs.indexOf(document.activeElement);
  let targetIndex = activeIndex;
  if (event.key === 'ArrowRight') targetIndex = (activeIndex + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') targetIndex = (activeIndex - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') targetIndex = 0;
  else if (event.key === 'End') targetIndex = tabs.length - 1;
  else return;
  event.preventDefault();
  tabs[targetIndex].focus();
  tabs[targetIndex].click();
});

const SPOTLIGHT_SELECTOR = '.space-card, .story-card, .homepage-hero, .notes-card, .custom-feeds-panel';
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let spotlightFrame = 0;
let pendingSpotlight = null;

function flushSpotlight() {
  spotlightFrame = 0;
  if (!pendingSpotlight) return;
  const { target, clientX, clientY } = pendingSpotlight;
  pendingSpotlight = null;
  if (reducedMotionQuery.matches || !target.isConnected) return;
  const rect = target.getBoundingClientRect();
  target.style.setProperty('--spot-x', `${clientX - rect.left}px`);
  target.style.setProperty('--spot-y', `${clientY - rect.top}px`);
}

document.addEventListener('pointermove', (event) => {
  if (reducedMotionQuery.matches || !(event.target instanceof Element)) return;
  const target = event.target.closest(SPOTLIGHT_SELECTOR);
  if (!target) return;
  pendingSpotlight = { target, clientX: event.clientX, clientY: event.clientY };
  if (!spotlightFrame) {
    spotlightFrame = window.requestAnimationFrame(flushSpotlight);
  }
}, { passive: true });

async function start() {
  try {
    state = await window.yourOS.loadState();
    render();
  } catch (error) {
    showToast(`Your OS could not load its local data. ${error.message}`);
  }
}

void start();
