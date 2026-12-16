const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('yourOS', Object.freeze({
  loadState: () => ipcRenderer.invoke('your-os:load-state'),
  addInterest: (name) => ipcRenderer.invoke('your-os:add-interest', name),
  selectInterest: (id) => ipcRenderer.invoke('your-os:select-interest', id),
  renameInterest: (id, name) => ipcRenderer.invoke('your-os:rename-interest', id, name),
  deleteInterest: (id) => ipcRenderer.invoke('your-os:delete-interest', id),
  updateNotes: (id, notes) => ipcRenderer.invoke('your-os:update-notes', id, notes),
  fetchNews: (interestName, customFeeds) => ipcRenderer.invoke('your-os:fetch-news', interestName, customFeeds),
  addCustomFeed: (interestId, url) => ipcRenderer.invoke('your-os:add-custom-feed', interestId, url),
  removeCustomFeed: (interestId, feedId) => ipcRenderer.invoke('your-os:remove-custom-feed', interestId, feedId),
  saveStory: (interestId, story) => ipcRenderer.invoke('your-os:save-story', interestId, story),
  removeSavedStory: (interestId, url) => ipcRenderer.invoke('your-os:remove-saved-story', interestId, url),
  openStory: (url) => ipcRenderer.invoke('your-os:open-story', url),
}));
