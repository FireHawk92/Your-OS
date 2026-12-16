const { app, BrowserWindow, ipcMain, screen, shell } = require('electron');
const path = require('node:path');
const {
  MAX_CUSTOM_FEEDS_PER_INTEREST,
  addCustomFeed,
  addInterest,
  deleteInterest,
  emptyState,
  loadState,
  removeCustomFeed,
  removeSavedStory,
  renameInterest,
  saveState,
  saveStory,
  selectInterest,
  updateNotes,
} = require('./interest-store.cjs');
const { fetchNews, isSafeArticleUrl } = require('./news-feed.cjs');

app.setName('Your OS');

let currentState = emptyState();
let stateReady;
let saveQueue = Promise.resolve();

function stateFilePath() {
  return path.join(app.getPath('userData'), 'interests.json');
}

async function persist(nextState) {
  currentState = nextState;
  saveQueue = saveQueue.catch(() => {}).then(() => saveState(stateFilePath(), nextState));
  await saveQueue;
  return currentState;
}

ipcMain.handle('your-os:load-state', async () => {
  await stateReady;
  return currentState;
});

ipcMain.handle('your-os:add-interest', async (_event, name) => {
  await stateReady;
  return persist(addInterest(currentState, name));
});

ipcMain.handle('your-os:select-interest', async (_event, id) => {
  await stateReady;
  return persist(selectInterest(currentState, id));
});

ipcMain.handle('your-os:update-notes', async (_event, id, notes) => {
  await stateReady;
  return persist(updateNotes(currentState, id, notes));
});

ipcMain.handle('your-os:fetch-news', async (_event, interestName, customFeeds = []) => {
  await stateReady;
  const query = String(interestName ?? '').trim();
  if (!query || query.length > 40) throw new Error('Choose an interest name up to 40 characters.');
  const safeCustomFeeds = Array.isArray(customFeeds)
    ? customFeeds.slice(0, MAX_CUSTOM_FEEDS_PER_INTEREST)
    : [];
  return fetchNews(query, { customFeeds: safeCustomFeeds });
});

ipcMain.handle('your-os:add-custom-feed', async (_event, interestId, url) => {
  await stateReady;
  return persist(addCustomFeed(currentState, interestId, url));
});

ipcMain.handle('your-os:remove-custom-feed', async (_event, interestId, feedId) => {
  await stateReady;
  return persist(removeCustomFeed(currentState, interestId, feedId));
});

ipcMain.handle('your-os:save-story', async (_event, interestId, story) => {
  await stateReady;
  return persist(saveStory(currentState, interestId, story));
});

ipcMain.handle('your-os:remove-saved-story', async (_event, interestId, url) => {
  await stateReady;
  return persist(removeSavedStory(currentState, String(interestId ?? ''), String(url ?? '')));
});

ipcMain.handle('your-os:rename-interest', async (_event, interestId, name) => {
  await stateReady;
  return persist(renameInterest(currentState, String(interestId ?? ''), String(name ?? '')));
});

ipcMain.handle('your-os:delete-interest', async (_event, interestId) => {
  await stateReady;
  return persist(deleteInterest(currentState, String(interestId ?? '')));
});

ipcMain.handle('your-os:open-story', async (_event, url) => {
  const safeUrl = String(url ?? '');
  if (!isSafeArticleUrl(safeUrl)) throw new Error('Only secure HTTPS story links can be opened.');
  await shell.openExternal(safeUrl);
  return true;
});

function initialWindowBounds() {
  const { workArea } = screen.getPrimaryDisplay();
  const minWidth = Math.min(760, Math.max(480, Math.floor(workArea.width * 0.6)));
  const minHeight = Math.min(560, Math.max(360, Math.floor(workArea.height * 0.6)));
  const width = Math.min(workArea.width, Math.max(minWidth, Math.round(workArea.width * 0.92)));
  const height = Math.min(workArea.height, Math.max(minHeight, Math.round(workArea.height * 0.92)));

  return {
    x: Math.round(workArea.x + (workArea.width - width) / 2),
    y: Math.round(workArea.y + (workArea.height - height) / 2),
    width,
    height,
    minWidth,
    minHeight,
  };
}

function createWindow() {
  const window = new BrowserWindow({
    ...initialWindowBounds(),
    title: 'Your OS',
    backgroundColor: '#101522',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(async () => {
  stateReady = loadState(stateFilePath()).then((savedState) => {
    currentState = savedState;
  });
  await stateReady;
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
